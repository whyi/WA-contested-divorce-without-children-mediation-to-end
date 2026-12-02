# Spec 201: Reopened case returns to the last attempt

This additive specification amends Specs 110, 136 and 156. It supersedes
Spec 136's persistent accepted-circle and accepted-entry requirements for
reopened cases.

- Reopening a closed case returns to its latest saved attempt. Sign-in, Your
  case, and the Account action must also enter that attempt instead of the
  previously accepted completion. An old completion URL redirects there too.
- Remove Offer Accepted from reopened-case attempt, file, and information
  gathering progress, including after reload. Keep the saved accepted outcome,
  documents, credits, and permanent attempt locks intact.
- Explicitly choosing Next on the accepted response can still open its
  completion page; that page identifies its selected completion step. Open
  never-closed accepted cases and closed-case review keep their existing
  acceptance navigation.
- A reopened case without a saved attempt can still resume information
  gathering. Verify reopened lifecycle responses before navigating.
