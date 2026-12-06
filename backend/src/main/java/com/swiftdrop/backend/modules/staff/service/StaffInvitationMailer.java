package com.swiftdrop.backend.modules.staff.service;

import java.net.URI;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;
import lombok.extern.slf4j.Slf4j;

@Service
@Slf4j
public class StaffInvitationMailer {
    private final JavaMailSender mail;
    private final String sender;
    private final String frontend;

    public StaffInvitationMailer(JavaMailSender mail, @Value("${spring.mail.username:}") String sender,
            @Value("${app.staff-invitations.frontend-url:http://localhost:5173}") String frontend) {
        this.mail = mail;
        this.sender = sender;
        URI uri = URI.create(frontend);
        if (!("http".equals(uri.getScheme()) || "https".equals(uri.getScheme())) || uri.getHost() == null
                || uri.getRawUserInfo() != null || uri.getRawQuery() != null || uri.getRawFragment() != null) {
            throw new IllegalArgumentException("Configure a valid staff invitation frontend URL");
        }
        this.frontend = frontend.replaceAll("/+$", "");
    }

    public boolean send(String email, String fullName, String role, String token) {
        if (sender == null || sender.isBlank()) return false;
        var message = new SimpleMailMessage();
        String trimmedSender = sender.trim();
        message.setFrom(trimmedSender.contains("<") ? trimmedSender : "SwiftDrop Delivery Services <" + trimmedSender + ">");
        message.setTo(email);
        message.setSubject("SwiftDrop - Set up your " + role.toLowerCase(java.util.Locale.ROOT) + " account");
        // The fragment is not transmitted to the frontend web server in request URLs.
        message.setText("Hello " + fullName + ",\n\nAn administrator invited you to SwiftDrop as a "
                + role.toLowerCase(java.util.Locale.ROOT) + ". Set your own password using this link:\n\n"
                + frontend + "/staff/setup#token=" + token
                + "\n\nThis link expires in 24 hours and can be used once. A newer invitation replaces it."
                + "\nIf you were not expecting this invitation, contact your administrator.\n");
        try {
            mail.send(message);
            return true; // SMTP acceptance is not a guarantee of inbox delivery.
        } catch (MailException ex) {
            log.warn("Staff invitation email was not accepted by SMTP ({})", ex.getClass().getSimpleName());
            return false;
        }
    }
}
