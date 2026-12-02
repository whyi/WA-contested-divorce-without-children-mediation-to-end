# Spec 203: Editable information gathering after reopening

This additive specification supersedes the read-only requirement for reopened
cases in Spec 202 and amends Spec 156's restriction on editing accepted cases
for reopened cases only. The permanent attempt locks in Spec 201 are unchanged.

- A reopened case permits adding, editing and removing information-gathering
  entries, regardless of its prior response or attempt lock.
- Save changes to the case before navigating to attempts or case files; surface
  save failures and keep the user on the information-gathering page.
- Closed cases remain read-only. Reopening does not unlock negotiation attempts,
  alter their snapshots or authorize creation of another attempt.
- Retain existing authorization, draft revision checks and input validation.
