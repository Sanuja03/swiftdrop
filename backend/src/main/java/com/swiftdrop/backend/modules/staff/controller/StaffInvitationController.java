package com.swiftdrop.backend.modules.staff.controller;

import java.util.UUID;
import jakarta.validation.Valid;
import org.springframework.http.*;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import com.swiftdrop.backend.modules.auth.dto.UserProfileDto;
import com.swiftdrop.backend.modules.staff.dto.*;
import com.swiftdrop.backend.modules.staff.service.StaffInvitationService;
import lombok.RequiredArgsConstructor;

@RestController
@RequiredArgsConstructor
public class StaffInvitationController {
    private final StaffInvitationService invitations;

    @PostMapping("/api/v1/admin/staff-invitations")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<StaffInvitationResponse> create(@Valid @RequestBody CreateStaffRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(invitations.create(request));
    }

    @PostMapping("/api/v1/admin/staff-invitations/{userId}/resend")
    @PreAuthorize("hasRole('ADMIN')")
    public StaffInvitationResponse resend(@PathVariable UUID userId) {
        return invitations.resend(userId);
    }

    @PostMapping("/api/v1/auth/staff-invitations/accept")
    public UserProfileDto accept(@Valid @RequestBody AcceptStaffInvitationRequest request) {
        return invitations.accept(request);
    }

    @PostMapping("/api/v1/auth/staff-invitations/request")
    public java.util.Map<String, String> requestReplacement(@Valid @RequestBody RequestStaffInvitationRequest request) {
        invitations.requestReplacement(request.email());
        return java.util.Map.of("message", "If your account is eligible, a new invitation will be emailed to you.");
    }

    @PostMapping("/api/v1/auth/staff-invitations/check")
    public java.util.Map<String, Object> check(@Valid @RequestBody CheckStaffInvitationRequest request) {
        return invitations.check(request.token());
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ProblemDetail handle(ResponseStatusException ex) {
        return ProblemDetail.forStatusAndDetail(ex.getStatusCode(), ex.getReason());
    }
}
