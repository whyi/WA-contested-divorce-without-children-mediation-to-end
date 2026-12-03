# Spec 229: Read-only Account Email

This additive specification supersedes the editable-email behavior proposed in
Spec 228.

## Functional requirements

- The Account page displays the account email as read-only identity information.
- The Account page must not provide an Edit control or update flow for email.
- The Account page allows first name and last name updates.
- Password updates require the account's current password.
- Password updates require the new password twice and reject mismatched values.
- The password update endpoint rejects missing or incorrect current passwords.
- Strong-password validation remains 16 or more characters with lowercase,
  uppercase, numeric, and special characters.

## API behavior

- There are no account email change, verification, or update endpoints.
- Password updates remain protected by authentication and CSRF validation.
