package com.swiftdrop.backend.modules.staff.dto;

import com.swiftdrop.backend.modules.auth.dto.SignUpRequest;
import jakarta.validation.constraints.*;

public record AcceptStaffInvitationRequest(
        @NotBlank @Pattern(regexp = "[A-Za-z0-9_-]{43}", message = "Invalid invitation link") String token,
        @NotBlank @Size(min = 8, max = 16)
        @Pattern(regexp = SignUpRequest.PASSWORD_REGEX,
                message = "Use 8–16 characters with uppercase, lowercase, a number and a symbol") String password) {}
