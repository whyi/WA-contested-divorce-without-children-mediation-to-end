# Spec 223: Test-Account Demo Intake Prefill

- **Issue:** TBD
- **Amends:** Test account provisioning and new-case guided intake behavior.
- **Adds:** Automatic demo information-gathering prefill for fictional local test accounts.

## Requirements

- This behavior applies only to the seeded Free and Essential test accounts:
  - `local-test@example.com`
  - `essential-test@localhost.invalid`
  - `essential-preview@example.com`
  - `pro-preview@example.com`
  - `preview@example.com`
- The account is eligible only when the application database host is
  `local-test-db`.
- When an eligible test account creates a new Your Case in guided intake mode,
  initialize the wizard draft with the same fictional values used by the demo:
  - Petitioner role
  - Cohabitation date: `2020-09-01`
  - Marriage date: `2023-09-01`
  - Separation date: `2026-04-01`
  - Petition filing date: `2026-10-01`
  - Home equity
  - Retirement account
  - Joint savings
  - Vehicle
  - Outstanding debt
- Users can edit or clear every prefilled value.
- The prefill does not apply to real accounts or other local accounts.
- The prefill does not apply outside the isolated local-test database.
- The prefill is added only during new-case creation; it does not overwrite an
  existing case draft.
