package com.swiftdrop.backend.modules.staff.dto;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
public record CheckStaffInvitationRequest(@NotBlank @Pattern(regexp = "[A-Za-z0-9_-]{43}") String token) {}
