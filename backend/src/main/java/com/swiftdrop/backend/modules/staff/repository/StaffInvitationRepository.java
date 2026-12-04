package com.swiftdrop.backend.modules.staff.repository;

import com.swiftdrop.backend.modules.auth.entity.EmailVerificationToken;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.UUID;

/** Purpose-prefixed hashes share existing verification storage without changing normal verification. */
public interface StaffInvitationRepository extends JpaRepository<EmailVerificationToken, UUID> {
    List<EmailVerificationToken> findByUser_IdAndTokenStartingWithAndVerifiedFalse(UUID userId, String prefix);
    java.util.Optional<EmailVerificationToken> findByTokenAndVerifiedFalse(String token);
}
