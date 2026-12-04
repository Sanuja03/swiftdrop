package com.swiftdrop.backend.modules.auth.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import com.swiftdrop.backend.modules.auth.entity.*;
import com.swiftdrop.backend.modules.auth.repository.UserRepository;

class JwtAuthenticationFilterTest {
    private final JwtTokenProvider jwt = mock(JwtTokenProvider.class);
    private final UserRepository users = mock(UserRepository.class);
    private final JwtAuthenticationFilter filter = new JwtAuthenticationFilter(jwt, users);
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    private void request() throws Exception {
        var request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer synthetic-token");
        when(jwt.validateToken("synthetic-token")).thenReturn(true);
        when(jwt.getEmailFromToken("synthetic-token")).thenReturn("synthetic@example.test");
        when(jwt.getRoleFromToken("synthetic-token")).thenReturn("ROLE_CUSTOMER");
        filter.doFilter(request, new MockHttpServletResponse(), (req, res) -> {});
    }

    @ParameterizedTest
    @EnumSource(value = AccountStatus.class, mode = EnumSource.Mode.EXCLUDE, names = "ACTIVE")
    void nonActiveAccountsCannotAuthenticateWithAnOtherwiseValidToken(AccountStatus status) throws Exception {
        when(users.findByEmail("synthetic@example.test")).thenReturn(Optional.of(User.builder().status(status).build()));
        request();
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
    }

    @Test void activeAccountRemainsAuthenticated() throws Exception {
        when(users.findByEmail("synthetic@example.test")).thenReturn(Optional.of(User.builder().status(AccountStatus.ACTIVE).build()));
        request();
        assertThat(SecurityContextHolder.getContext().getAuthentication().getName()).isEqualTo("synthetic@example.test");
    }

    @Test void removedAccountCannotUseOldToken() throws Exception {
        when(users.findByEmail("synthetic@example.test")).thenReturn(Optional.empty());
        request();
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
    }
}
