package com.swiftdrop.backend.modules.staff.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record RequestStaffInvitationRequest(@NotBlank @Email @Size(max = 255) String email) {}
