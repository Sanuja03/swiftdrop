package com.swiftdrop.backend.modules.staff.dto;

import com.swiftdrop.backend.modules.auth.dto.SignUpRequest;
import com.swiftdrop.backend.modules.auth.entity.Role;
import jakarta.validation.constraints.*;

public record CreateStaffRequest(
        @NotBlank @Size(max = 150) String fullName,
        @NotBlank @Email @Size(max = 255) String email,
        @NotBlank @Pattern(regexp = SignUpRequest.MOBILE_REGEX, message = "Enter a valid Sri Lankan mobile number") String phone,
        @NotNull Role role) {}
