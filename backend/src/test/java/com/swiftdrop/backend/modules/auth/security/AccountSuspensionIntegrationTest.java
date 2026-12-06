package com.swiftdrop.backend.modules.auth.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import com.swiftdrop.backend.modules.auth.entity.*;
import com.swiftdrop.backend.modules.auth.repository.UserRepository;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest(properties = {"app.messaging.outbox.publisher-enabled=false", "management.health.mail.enabled=false"})
@AutoConfigureMockMvc
@Transactional
class AccountSuspensionIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder passwords;
    @Autowired JsonMapper json;
    @MockitoBean org.springframework.mail.javamail.JavaMailSender mail;
    private static final String PASSWORD = "Synthetic!7Pass";

    private User account(Role role) {
        return users.saveAndFlush(User.builder().email(UUID.randomUUID()+"@example.test")
                .fullName("Synthetic Account").passwordHash(passwords.encode(PASSWORD))
                .role(role).status(AccountStatus.ACTIVE).provider(AuthProvider.LOCAL).emailVerified(true).build());
    }

    private tools.jackson.databind.JsonNode login(User user) throws Exception {
        var response = mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("email", user.getEmail(), "password", PASSWORD))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return json.readTree(response);
    }

    @ParameterizedTest
    @EnumSource(value = Role.class, names = {"ROLE_CUSTOMER", "ROLE_COURIER", "ROLE_DISPATCHER"})
    void suspensionImmediatelyBlocksPreviouslyIssuedJwtAndRefreshButRestorationAllowsLogin(Role role) throws Exception {
        User admin = account(Role.ROLE_ADMIN);
        User target = account(role);
        String adminJwt = login(admin).get("accessToken").asText();
        var session = login(target);
        String jwt = session.get("accessToken").asText();
        mvc.perform(get("/api/v1/users/me").header("Authorization", "Bearer "+jwt)).andExpect(status().isOk());
        mvc.perform(patch("/api/v1/admin/users/"+target.getId()+"/status").param("status", "SUSPENDED")
                .header("Authorization", "Bearer "+adminJwt)).andExpect(status().isOk());
        assertThat(users.findById(target.getId()).orElseThrow().getStatus()).isEqualTo(AccountStatus.SUSPENDED);
        mvc.perform(get("/api/v1/users/me").header("Authorization", "Bearer "+jwt)).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/notifications").header("Authorization", "Bearer "+jwt)).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("email", target.getEmail(), "password", PASSWORD))))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/auth/refresh").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("refreshToken", session.get("refreshToken").asText()))))
                .andExpect(status().isForbidden());
        // Public reads remain available even if the browser still holds the suspended token.
        mvc.perform(get("/api/v1/zones").header("Authorization", "Bearer "+jwt)).andExpect(status().isOk());
        mvc.perform(patch("/api/v1/admin/users/"+target.getId()+"/status").param("status", "ACTIVE")
                .header("Authorization", "Bearer "+adminJwt)).andExpect(status().isOk());
        String restoredJwt = login(target).get("accessToken").asText();
        mvc.perform(get("/api/v1/users/me").header("Authorization", "Bearer "+restoredJwt)).andExpect(status().isOk());
    }
}
