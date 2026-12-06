package com.swiftdrop.backend.modules.auth.service;

import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Properties;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class EmailServiceTest {

    @Test
    void sendEmailVerification_usesConfiguredFrontendUrl() throws Exception {
        JavaMailSender mailSender = mock(JavaMailSender.class);
        MimeMessage mimeMessage = new MimeMessage(Session.getInstance(new Properties()));
        when(mailSender.createMimeMessage()).thenReturn(mimeMessage);

        EmailService emailService = new EmailService(mailSender);
        ReflectionTestUtils.setField(emailService, "senderEmail", "no-reply@swiftdrop.test");
        ReflectionTestUtils.setField(emailService, "frontendUrl", "https://d2h0qllnsxx4oy.cloudfront.net/");

        boolean sent = emailService.sendEmailVerification("user+1@example.test", "Test User", "123456");

        assertThat(sent).isTrue();
        ArgumentCaptor<MimeMessage> captor = ArgumentCaptor.forClass(MimeMessage.class);
        verify(mailSender).send(captor.capture());

        String rawHtml = extractText(captor.getValue().getContent());
        assertThat(rawHtml).contains("https://d2h0qllnsxx4oy.cloudfront.net/verify-email?email=user%2B1%40example.test&code=123456");
        assertThat(rawHtml).doesNotContain("http://localhost:5173");
    }

    private String extractText(Object content) throws Exception {
        if (content instanceof String s) {
            return s;
        }
        if (content instanceof jakarta.mail.Multipart mp) {
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < mp.getCount(); i++) {
                sb.append(extractText(mp.getBodyPart(i).getContent()));
            }
            return sb.toString();
        }
        return "";
    }
}
