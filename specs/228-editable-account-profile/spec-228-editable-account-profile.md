# Spec 228: Editable Account Profile

This additive specification extends the existing Account page.

## Functional requirements

- Users can edit first name and last name.
- Users can edit the account email address only after verifying a code sent to the new address.
- Users can update the password after confirming the current password.
- Each editable field uses an Edit button that reveals inline controls.
- OK/Enter applies the value and Cancel discards the edit.
- Account and action buttons use theme-consistent hover colors.

## Password requirements

Passwords must contain:

- At least 16 characters
- Lowercase and uppercase letters
- A number
- A special character

## Email verification

- Sending a verification code does not change the account email.
- The code must be verified before the email address is updated.
- The verification code expires after five minutes.
- The new email must not already belong to another active account.

## API behavior

- Name changes use the account profile update endpoint.
- Email verification starts and completes through dedicated account email endpoints.
- Password updates require the current password and validate the new password server-side.
- Failed updates leave the account profile unchanged.
