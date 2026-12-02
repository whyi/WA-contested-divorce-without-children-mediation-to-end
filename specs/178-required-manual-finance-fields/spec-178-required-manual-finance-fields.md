# Spec 178: Required fields for new manual finance entries

This specification amends the manual entry flow in Spec 166 and enforces the
per-entry data needed by Spec 177 before a new manual entry is added.

- Keep a new asset or debt separate from saved entries until **Save entry**.
  Show which requirements are missing on an invalid save; **Cancel** discards
  only that new entry. **Next** stays disabled while the new entry is open.
- Require a case role, a preset or nonblank custom category, a valid
  acquisition/transaction date, a nonnegative amount as of that date with up
  to two decimal places, and Petitioner, Respondent, or Joint title/account
  ownership. An explicit zero amount is valid. Description, acquisition method,
  and title status remain optional.
- Enforce required fields on the case intake API for new manual entries.
  Preserve existing entries and historical attempts. Debt remains optional and
  a later balance does not count toward an earlier scenario date.
