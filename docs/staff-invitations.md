# Courier and dispatcher invitations

Administrators can create courier and dispatcher accounts from **User Management →
Create staff account**. They enter a name, email, mobile number and one of those
two roles. The administrator does not choose or receive the staff member's password.

## Behaviour

- The account initially uses the existing `PENDING_APPROVAL` state, shown as
  **Awaiting setup** for staff in the user list. It has no usable password.
- A courier profile is created in the same transaction as its user account.
- The invitation email contains a 24-hour, one-use setup link. The recipient sets
  their password, which verifies ownership of the email address and activates the account.
- The recipient then signs in through the normal login screen and reaches the
  existing courier or dispatcher workspace.
- **Resend invitation** replaces outstanding staff setup links. It does not reset
  an already active user's password or convert existing customers/merchants.
- If SMTP rejects delivery, the account remains pending and the admin sees an
  explicit warning with the option to resend. SMTP acceptance is not proof of
  delivery to the recipient's inbox.
- Suspended accounts cannot be activated by an invitation. Removing a suspension
  from a staff account that still has no password returns it to pending setup.

## Storage and boundaries

No new tables, columns, roles or account-state enum values are required. Existing
`users`, `couriers` and `email_verification_tokens` storage is reused. Invitation
records contain a purpose-prefixed SHA-256 hash; raw setup tokens are sent only in
the email and are never returned to the administrator. The link uses a URL fragment
so its token is not part of the frontend HTTP request URL. The setup page clears
the fragment after loading and submits the token in the acceptance request body.

Customer/merchant signup, normal email verification and password reset retain
their existing endpoints and service implementations. Public signup still cannot
assign a courier, dispatcher or admin role. Only authenticated admins can create accounts or force a resend. Staff can request
a replacement after expiry; acceptance requires possession of a valid invitation.

| Endpoint | Access |
| --- | --- |
| `POST /api/v1/admin/staff-invitations` | Admin only |
| `POST /api/v1/admin/staff-invitations/{userId}/resend` | Admin only |
| `POST /api/v1/auth/staff-invitations/accept` | Invitation token and valid new password |

## Configuration

The feature uses the existing Spring SMTP configuration. Set
`STAFF_INVITATION_FRONTEND_URL` to the browser URL staff can actually reach; it
defaults to `http://localhost:5173` for local Vite development. For example, a
deployed frontend needs its deployed HTTPS origin here, not localhost. The setting
is a public URL, not a credential. No RabbitMQ consumer is needed for invitations.
No Kubernetes, Compose or existing database records are modified by this feature.

## Manual acceptance checklist

Use an isolated local database and Mailpit/local SMTP capture before shared-data testing.

1. Sign in as Admin and open **Create staff account**. Check the only role choices
   are Courier and Dispatcher and that there is no password field.
2. Create a courier with a synthetic email. Confirm **Awaiting setup** appears.
3. Open the invitation in the local inbox. Set matching valid passwords and sign
   in with that email. Confirm the existing courier deliveries page opens.
4. Repeat for a dispatcher; confirm the dispatch queue opens and admin pages are denied.
5. Try duplicate email creation, malformed phone input and mismatched/weak passwords.
6. Resend a pending invitation. Confirm the old link fails and the newest link works.
7. Reopen an already used link; it must not reset the account or issue another login.
8. With SMTP unavailable, confirm the admin sees delivery failure and the account
   remains pending, ready for resend after configuration is restored.
9. Recheck existing customer login, merchant approval/reapproval, reports and notifications.

Automated tests use H2, synthetic records and mocked mail. No real invitations are
sent during the test suite. The Postman collection adds anonymous security checks
and malformed-link validation; it does not automatically create or email staff.

Staff can select **Request a new invitation** on `/staff/setup` and enter their email.
The public request sends only when an outstanding staff invitation has expired and
its local courier/dispatcher account is still awaiting setup without a password.
A valid invitation is left unchanged. A replacement lasts 24 hours, invalidates
expired links and prevents repeated public sends while valid. Unknown, active,
suspended and non-staff accounts receive the same neutral response without email.
Admin resend remains available for delivery failures or correcting an invitation.
No schema changes are required.

The setup page checks the invitation without consuming it. Valid links show only
the password form. Expired links show an explicit expiry message and the replacement
request form. Used, replaced or unavailable links do not display a password form.

Account suspension is enforced against the current user record on each JWT-authenticated
HTTP request. Previously issued tokens cannot access protected endpoints while the
account is suspended. The existing refresh endpoint also refuses suspended accounts;
the frontend clears the session when that refresh fails. Public endpoints remain
available, and restoring the account permits normal sign-in again. No schema change
is needed.
