package com.swiftdrop.backend.modules.staff.dto;

import com.swiftdrop.backend.modules.auth.dto.UserProfileDto;
import java.time.LocalDateTime;

/** Never returns a password or invitation token to the administrator. */
public record StaffInvitationResponse(UserProfileDto user, boolean invitationEmailSent, LocalDateTime expiresAt) {}
