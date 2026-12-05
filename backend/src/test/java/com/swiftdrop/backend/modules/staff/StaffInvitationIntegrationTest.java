package com.swiftdrop.backend.modules.staff;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDateTime;
import java.util.*;
import java.util.regex.Pattern;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.MailSendException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import com.swiftdrop.backend.modules.auth.entity.*;
import com.swiftdrop.backend.modules.auth.repository.UserRepository;
import com.swiftdrop.backend.modules.courier.repository.CourierRepository;
import com.swiftdrop.backend.modules.staff.dto.*;
import com.swiftdrop.backend.modules.staff.repository.StaffInvitationRepository;
import com.swiftdrop.backend.modules.staff.service.StaffInvitationService;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest(properties = {"spring.mail.username=staff-tests@example.test",
        "app.messaging.outbox.publisher-enabled=false", "management.health.mail.enabled=false"})
@AutoConfigureMockMvc
class StaffInvitationIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired java.time.Clock clock;
    @Autowired StaffInvitationService invitations;
    @Autowired UserRepository users;
    @Autowired com.swiftdrop.backend.modules.auth.service.AuthService auth;
    @Autowired CourierRepository couriers;
    @Autowired StaffInvitationRepository tokens;
    @Autowired PasswordEncoder encoder;
    @Autowired JdbcTemplate jdbc;
    @Autowired JsonMapper json;
    @MockitoBean JavaMailSender mail;
    private final List<UUID> created = new ArrayList<>();
    private final List<SimpleMailMessage> sent = new ArrayList<>();
    private static final String PASSWORD = "Synthetic!7Pass";

    @BeforeEach void captureMail() {
        doAnswer(call -> { sent.add(call.getArgument(0)); return null; }).when(mail).send(any(SimpleMailMessage.class));
    }

    @AfterEach void cleanOwnRecords() {
        for (UUID id : created) {
            jdbc.update("DELETE FROM email_verification_tokens WHERE user_id = ?", id);
            jdbc.update("DELETE FROM password_reset_tokens WHERE user_id = ?", id);
            jdbc.update("DELETE FROM refresh_tokens WHERE user_id = ?", id);
            jdbc.update("DELETE FROM couriers WHERE user_id = ?", id);
            jdbc.update("DELETE FROM users WHERE id = ?", id);
        }
    }

    private CreateStaffRequest details(Role role) {
        return new CreateStaffRequest("Synthetic Staff", UUID.randomUUID()+"@example.test", "0770000000", role);
    }

    private StaffInvitationResponse invite(Role role) {
        var result = invitations.create(details(role));
        created.add(result.user().getId());
        return result;
    }

    private String latestToken() {
        var match = Pattern.compile("#token=([A-Za-z0-9_-]{43})").matcher(sent.getLast().getText());
        assertThat(match.find()).isTrue();
        return match.group(1);
    }

    @ParameterizedTest
    @ValueSource(strings = {"ROLE_COURIER", "ROLE_DISPATCHER"})
    void invitationSetsPasswordVerifiesEmailAndAllowsRoleLoginOnce(String role) throws Exception {
        var result = invite(Role.valueOf(role));
        var user = users.findById(result.user().getId()).orElseThrow();
        assertThat(result.invitationEmailSent()).isTrue();
        assertThat(user.getStatus()).isEqualTo(AccountStatus.PENDING_APPROVAL);
        assertThat(user.isEmailVerified()).isFalse();
        assertThat(user.getPasswordHash()).isNull();
        assertThat(couriers.findByUserId(user.getId()).isPresent()).isEqualTo(role.equals("ROLE_COURIER"));
        String raw = latestToken();
        var stored = tokens.findByUser_IdAndTokenStartingWithAndVerifiedFalse(user.getId(), StaffInvitationService.PREFIX).getFirst();
        assertThat(stored.getToken()).startsWith(StaffInvitationService.PREFIX).doesNotContain(raw);
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("email", user.getEmail(), "password", PASSWORD))))
                .andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/auth/staff-invitations/accept").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(new AcceptStaffInvitationRequest(raw, PASSWORD))))
                .andExpect(status().isOk());
        user = users.findById(user.getId()).orElseThrow();
        assertThat(user.getStatus()).isEqualTo(AccountStatus.ACTIVE);
        assertThat(user.isEmailVerified()).isTrue();
        assertThat(encoder.matches(PASSWORD, user.getPasswordHash())).isTrue();
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("email", user.getEmail(), "password", PASSWORD))))
                .andExpect(status().isOk());
        mvc.perform(post("/api/v1/auth/staff-invitations/accept").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(new AcceptStaffInvitationRequest(raw, PASSWORD))))
                .andExpect(status().isBadRequest());
    }

    @Test void adminCreationReturnsNoInvitationSecret() throws Exception {
        var details = details(Role.ROLE_COURIER);
        var response = mvc.perform(post("/api/v1/admin/staff-invitations").with(user("admin").roles("ADMIN"))
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(details)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        created.add(users.findByEmail(details.email()).orElseThrow().getId());
        assertThat(response).doesNotContain(latestToken()).doesNotContain("passwordHash");
    }

    @ParameterizedTest
    @ValueSource(strings = {"CUSTOMER", "MERCHANT", "COURIER", "DISPATCHER"})
    void otherRolesCannotInviteOrResend(String role) throws Exception {
        mvc.perform(post("/api/v1/admin/staff-invitations").with(user("other").roles(role))
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(details(Role.ROLE_COURIER))))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/admin/staff-invitations/{id}/resend", UUID.randomUUID())
                .with(user("other").roles(role))).andExpect(status().isForbidden());
        verifyNoInteractions(mail);
    }

    @Test void unauthenticatedCreationAndNonStaffRolesAreRejected() throws Exception {
        mvc.perform(post("/api/v1/admin/staff-invitations").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(details(Role.ROLE_COURIER)))).andExpect(status().isUnauthorized());
        for (Role role : new Role[]{Role.ROLE_ADMIN, Role.ROLE_CUSTOMER, Role.ROLE_MERCHANT}) {
            mvc.perform(post("/api/v1/admin/staff-invitations").with(user("admin").roles("ADMIN"))
                    .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(details(role))))
                    .andExpect(status().isBadRequest());
        }
        verifyNoInteractions(mail);
    }

    @Test void duplicatesAreNotConvertedOrOverwritten() throws Exception {
        var invited = invite(Role.ROLE_DISPATCHER);
        mvc.perform(post("/api/v1/admin/staff-invitations").with(user("admin").roles("ADMIN"))
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(new CreateStaffRequest(
                        "Replacement", invited.user().getEmail().toUpperCase(Locale.ROOT), "0770000000", Role.ROLE_COURIER))))
                .andExpect(status().isConflict());
        var stored = users.findById(invited.user().getId()).orElseThrow();
        assertThat(stored.getRole()).isEqualTo(Role.ROLE_DISPATCHER);
        assertThat(stored.getFullName()).isEqualTo("Synthetic Staff");
        assertThat(sent).hasSize(1);
    }

    @Test void resendReplacesOldLinkAndExpiredLinksDoNotActivate() {
        var invited = invite(Role.ROLE_COURIER);
        String first = latestToken();
        invitations.resend(invited.user().getId());
        String next = latestToken();
        assertThat(next).isNotEqualTo(first);
        assertThatThrownBy(() -> invitations.accept(new AcceptStaffInvitationRequest(first, PASSWORD)))
                .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
        var row = tokens.findByUser_IdAndTokenStartingWithAndVerifiedFalse(invited.user().getId(), StaffInvitationService.PREFIX).getFirst();
        row.setExpiryDate(LocalDateTime.now().minusDays(2));
        tokens.saveAndFlush(row);
        assertThatThrownBy(() -> invitations.accept(new AcceptStaffInvitationRequest(next, PASSWORD)))
                .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
        assertThat(users.findById(invited.user().getId()).orElseThrow().getStatus()).isEqualTo(AccountStatus.PENDING_APPROVAL);
    }

    @Test void failedMailLeavesPendingAccountThatCanBeResent() {
        doThrow(new MailSendException("Synthetic SMTP failure")).when(mail).send(any(SimpleMailMessage.class));
        var invited = invite(Role.ROLE_COURIER);
        assertThat(invited.invitationEmailSent()).isFalse();
        assertThat(couriers.findByUserId(invited.user().getId())).isPresent();
        doNothing().when(mail).send(any(SimpleMailMessage.class));
        assertThat(invitations.resend(invited.user().getId()).invitationEmailSent()).isTrue();
    }

    @Test void suspendedAccountsCannotBeActivatedByInvitation() {
        var invited = invite(Role.ROLE_DISPATCHER);
        String raw = latestToken();
        var user = users.findById(invited.user().getId()).orElseThrow();
        user.setStatus(AccountStatus.SUSPENDED);
        users.saveAndFlush(user);
        assertThatThrownBy(() -> invitations.accept(new AcceptStaffInvitationRequest(raw, PASSWORD)))
                .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
        assertThat(users.findById(user.getId()).orElseThrow().getStatus()).isEqualTo(AccountStatus.SUSPENDED);
    }

    @Test void genericAccountControlsPreservePendingSetupAndDoNotStrandSuspendedInvitees() {
        var invited = invite(Role.ROLE_COURIER);
        UUID id = invited.user().getId();
        String raw = latestToken();
        assertThatThrownBy(() -> auth.updateUserStatus(id, AccountStatus.ACTIVE))
                .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
        auth.updateUserStatus(id, AccountStatus.SUSPENDED);
        assertThat(auth.updateUserStatus(id, AccountStatus.ACTIVE).getStatus()).isEqualTo(AccountStatus.PENDING_APPROVAL);
        assertThat(invitations.accept(new AcceptStaffInvitationRequest(raw, PASSWORD)).getStatus()).isEqualTo(AccountStatus.ACTIVE);
    }

    @Test void publicReplacementOnlySendsAfterExpiryAndReplacesOldLink() throws Exception {
        var invited = invite(Role.ROLE_DISPATCHER);
        String original = latestToken();
        String email = invited.user().getEmail();
        invitations.requestReplacement(email);
        assertThat(sent).hasSize(1);
        var row = tokens.findByUser_IdAndTokenStartingWithAndVerifiedFalse(invited.user().getId(), StaffInvitationService.PREFIX).getFirst();
        row.setExpiryDate(LocalDateTime.now(clock).minusMinutes(1));
        tokens.saveAndFlush(row);
        mvc.perform(post("/api/v1/auth/staff-invitations/request").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("email", email.toUpperCase(Locale.ROOT)))))
                .andExpect(status().isOk());
        assertThat(sent).hasSize(2);
        invitations.requestReplacement(email);
        assertThat(sent).hasSize(2);
        assertThatThrownBy(() -> invitations.accept(new AcceptStaffInvitationRequest(original, PASSWORD)))
                .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
        invitations.accept(new AcceptStaffInvitationRequest(latestToken(), PASSWORD));
        invitations.requestReplacement(email);
        assertThat(sent).hasSize(2);
    }

    @Test void publicReplacementDoesNotSendForUnknownSuspendedOrOtherRoles() throws Exception {
        var invited = invite(Role.ROLE_COURIER);
        var row = tokens.findByUser_IdAndTokenStartingWithAndVerifiedFalse(invited.user().getId(), StaffInvitationService.PREFIX).getFirst();
        row.setExpiryDate(LocalDateTime.now(clock).minusMinutes(1));
        tokens.saveAndFlush(row);
        var account = users.findById(invited.user().getId()).orElseThrow();
        account.setStatus(AccountStatus.SUSPENDED);
        users.saveAndFlush(account);
        invitations.requestReplacement(account.getEmail());
        account.setStatus(AccountStatus.PENDING_APPROVAL);
        account.setRole(Role.ROLE_MERCHANT);
        users.saveAndFlush(account);
        invitations.requestReplacement(account.getEmail());
        mvc.perform(post("/api/v1/auth/staff-invitations/request").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("email", "unknown@example.test"))))
                .andExpect(status().isOk());
        assertThat(sent).hasSize(1);
        mvc.perform(post("/api/v1/auth/staff-invitations/request").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("email", "invalid"))))
                .andExpect(status().isBadRequest());
    }

    @Test void checkDistinguishesValidExpiredAndUsedLinksWithoutChangingThem() throws Exception {
        var invited = invite(Role.ROLE_COURIER);
        String raw = latestToken();
        mvc.perform(post("/api/v1/auth/staff-invitations/check").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(new CheckStaffInvitationRequest(raw))))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.status").value("VALID"));
        assertThat(invitations.check(raw)).containsKey("expiresAt");
        var row = tokens.findByUser_IdAndTokenStartingWithAndVerifiedFalse(invited.user().getId(), StaffInvitationService.PREFIX).getFirst();
        row.setExpiryDate(LocalDateTime.now(clock).minusMinutes(1));
        tokens.saveAndFlush(row);
        assertThat(invitations.check(raw)).containsEntry("status", "EXPIRED");
        invitations.requestReplacement(invited.user().getEmail());
        assertThat(invitations.check(raw)).containsEntry("status", "INVALID");
        String replacement = latestToken();
        invitations.accept(new AcceptStaffInvitationRequest(replacement, PASSWORD));
        assertThat(invitations.check(replacement)).containsEntry("status", "INVALID");
    }

    @Test void malformedLinksAndWeakPasswordsAreRejected() throws Exception {
        mvc.perform(post("/api/v1/auth/staff-invitations/accept").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(new AcceptStaffInvitationRequest("not-a-link", PASSWORD))))
                .andExpect(status().isBadRequest());
        var invited = invite(Role.ROLE_COURIER);
        mvc.perform(post("/api/v1/auth/staff-invitations/accept").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(new AcceptStaffInvitationRequest(latestToken(), "weak"))))
                .andExpect(status().isBadRequest());
        assertThat(users.findById(invited.user().getId()).orElseThrow().getStatus()).isEqualTo(AccountStatus.PENDING_APPROVAL);
    }
}
