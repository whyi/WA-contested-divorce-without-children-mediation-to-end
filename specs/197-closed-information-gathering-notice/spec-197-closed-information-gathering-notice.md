# Spec 197: Closed information gathering notice

This additive specification amends Spec 105's closed-case read-only view and
Spec 186's information-gathering header.

- Show the existing closed-case read-only notice above the case navigation in
  Information gathering when the saved case is closed.
- Keep saved information read-only and do not show the closed notice for an
  open case, including an accepted or reopened case.
- For an explicit closed-case view, verify the saved closure against the
  authenticated closed-case record before showing the notice or case data.
