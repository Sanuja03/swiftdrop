package com.swiftdrop.backend.modules.staff.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import com.swiftdrop.backend.modules.auth.dto.UserProfileDto;
import com.swiftdrop.backend.modules.auth.entity.*;
import com.swiftdrop.backend.modules.auth.repository.UserRepository;
import com.swiftdrop.backend.modules.auth.repository.RefreshTokenRepository;
import com.swiftdrop.backend.modules.courier.entity.Courier;
import com.swiftdrop.backend.modules.courier.repository.CourierRepository;
import com.swiftdrop.backend.modules.staff.dto.*;
import com.swiftdrop.backend.modules.staff.repository.StaffInvitationRepository;

@Service
public class StaffInvitationService {
    public static final String PREFIX = "staff-invite:";
    private static final Set<Role> ROLES = Set.of(Role.ROLE_COURIER, Role.ROLE_DISPATCHER);
    private final UserRepository users;
    private final CourierRepository couriers;
    private final StaffInvitationRepository tokens;
    private final RefreshTokenRepository refreshTokens;
    private final PasswordEncoder passwords;
    private final StaffInvitationMailer mail;
    private final EntityManager em;
    private final Clock clock;
    private final TransactionTemplate transaction;

    public StaffInvitationService(UserRepository users, CourierRepository couriers, StaffInvitationRepository tokens,
            RefreshTokenRepository refreshTokens, PasswordEncoder passwords, StaffInvitationMailer mail,
            EntityManager em, Clock clock, PlatformTransactionManager manager) {
        this.users = users;
        this.couriers = couriers;
        this.tokens = tokens;
        this.refreshTokens = refreshTokens;
        this.passwords = passwords;
        this.mail = mail;
        this.em = em;
        this.clock = clock;
        this.transaction = new TransactionTemplate(manager);
    }

    public StaffInvitationResponse create(CreateStaffRequest request) {
        if (request.role() == null || !ROLES.contains(request.role())) {
            throw error(HttpStatus.BAD_REQUEST, "Only courier and dispatcher accounts can be invited");
        }
        String email = request.email().strip().toLowerCase(Locale.ROOT);
        Pending invitation;
        try {
            invitation = Objects.requireNonNull(transaction.execute(status -> {
                if (users.existsByEmail(email)) throw error(HttpStatus.CONFLICT, "An account already uses this email address");
                var user = users.saveAndFlush(User.builder().fullName(request.fullName().strip()).email(email)
                        .phone(request.phone().strip()).role(request.role()).provider(AuthProvider.LOCAL)
                        .status(AccountStatus.PENDING_APPROVAL).emailVerified(false).passwordHash(null).build());
                if (user.getRole() == Role.ROLE_COURIER) couriers.saveAndFlush(new Courier(user.getId()));
                return issue(user);
            }));
        } catch (DataIntegrityViolationException ex) {
            // A simultaneous request may have claimed the same unique email.
            if (users.existsByEmail(email)) throw error(HttpStatus.CONFLICT, "An account already uses this email address");
            throw ex;
        }
        return deliver(invitation);
    }

    public StaffInvitationResponse resend(UUID userId) {
        var invitation = Objects.requireNonNull(transaction.execute(status -> {
            User user = em.find(User.class, userId, LockModeType.PESSIMISTIC_WRITE);
            if (user == null) throw error(HttpStatus.NOT_FOUND, "Staff account not found");
            requirePendingStaff(user);
            tokens.findByUser_IdAndTokenStartingWithAndVerifiedFalse(userId, PREFIX)
                    .forEach(token -> token.setVerified(true));
            return issue(user);
        }));
        return deliver(invitation);
    }

    public void requestReplacement(String email) {
        Pending invitation = transaction.execute(status -> {
            var account = users.findByEmail(email.strip().toLowerCase(Locale.ROOT));
            if (account.isEmpty()) return null;
            User user = em.find(User.class, account.get().getId(), LockModeType.PESSIMISTIC_WRITE);
            em.refresh(user);
            if (!ROLES.contains(user.getRole()) || user.getProvider() != AuthProvider.LOCAL
                    || user.getStatus() != AccountStatus.PENDING_APPROVAL || user.getPasswordHash() != null) return null;
            var outstanding = tokens.findByUser_IdAndTokenStartingWithAndVerifiedFalse(user.getId(), PREFIX);
            // A valid invitation remains usable. Issuing a replacement also prevents repeated public sends.
            if (outstanding.isEmpty() || outstanding.stream()
                    .anyMatch(token -> token.getExpiryDate().isAfter(LocalDateTime.now(clock)))) return null;
            outstanding.forEach(token -> token.setVerified(true));
            return issue(user);
        });
        if (invitation != null) deliver(invitation);
    }

    public java.util.Map<String, Object> check(String raw) {
        return transaction.execute(status -> {
            var found = tokens.findByTokenAndVerifiedFalse(hash(raw));
            if (found.isEmpty()) return java.util.Map.of("status", "INVALID");
            var token = found.get();
            User user = token.getUser();
            if (!ROLES.contains(user.getRole()) || user.getProvider() != AuthProvider.LOCAL
                    || user.getStatus() != AccountStatus.PENDING_APPROVAL || user.getPasswordHash() != null)
                return java.util.Map.of("status", "INVALID");
            if (!token.getExpiryDate().isAfter(LocalDateTime.now(clock)))
                return java.util.Map.of("status", "EXPIRED");
            return java.util.Map.of("status", "VALID", "expiresAt", token.getExpiryDate().atOffset(java.time.ZoneOffset.UTC).toString());
        });
    }

    public UserProfileDto accept(AcceptStaffInvitationRequest request) {
        return transaction.execute(status -> {
            var token = tokens.findByTokenAndVerifiedFalse(hash(request.token()))
                    .orElseThrow(StaffInvitationService::invalidLink);
            // Serialise acceptance and resends for this account, then re-read token validity.
            User user = em.find(User.class, token.getUser().getId(), LockModeType.PESSIMISTIC_WRITE);
            em.refresh(token);
            if (token.isVerified() || !token.getExpiryDate().isAfter(LocalDateTime.now(clock))) throw invalidLink();
            requirePendingStaff(user);
            user.setPasswordHash(passwords.encode(request.password()));
            user.setEmailVerified(true);
            user.setStatus(AccountStatus.ACTIVE);
            token.setVerified(true);
            refreshTokens.deleteByUser(user);
            users.saveAndFlush(user);
            return UserProfileDto.fromEntity(user);
        });
    }

    private Pending issue(User user) {
        byte[] bytes = new byte[32];
        new SecureRandom().nextBytes(bytes);
        String raw = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        LocalDateTime expiry = LocalDateTime.now(clock).plusHours(24);
        tokens.saveAndFlush(EmailVerificationToken.builder().user(user).token(hash(raw))
                .expiryDate(expiry).verified(false).build());
        return new Pending(UserProfileDto.fromEntity(user), raw, expiry);
    }

    private StaffInvitationResponse deliver(Pending pending) {
        // This is outside the account transaction: a failed delivery leaves an account the admin can resend for.
        boolean sent = mail.send(pending.user().getEmail(), pending.user().getFullName(),
                pending.user().getRole().name().replace("ROLE_", ""), pending.raw());
        return new StaffInvitationResponse(pending.user(), sent, pending.expiry());
    }

    private static void requirePendingStaff(User user) {
        if (user == null || !ROLES.contains(user.getRole()) || user.getProvider() != AuthProvider.LOCAL
                || user.getStatus() != AccountStatus.PENDING_APPROVAL) {
            throw error(HttpStatus.CONFLICT, "This account is not awaiting staff setup. Contact your administrator.");
        }
    }

    private static String hash(String raw) {
        try {
            return PREFIX + HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(raw.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }

    private static ResponseStatusException invalidLink() {
        return error(HttpStatus.BAD_REQUEST, "This invitation is invalid, expired or already used. Ask your administrator to resend it.");
    }
    private static ResponseStatusException error(HttpStatus status, String message) {
        return new ResponseStatusException(status, message);
    }
    private record Pending(UserProfileDto user, String raw, LocalDateTime expiry) {}
}
