# Spec 208: Acceptance of a new attempt after reopening

This specification amends Spec 201's reopened-case navigation for the new
attempts permitted by Spec 205. Previous attempts remain read-only.

- If the latest new attempt is accepted, Next opens its accepted completion
  page and stays there, including after reload.
- Show the current Offer Accepted step and route case entry to that completion
  page. Allow the user to close the case using the existing confirmation.
- Reopening alone must not restore the former accepted step. Continue to route
  stale completion links to the latest attempt, while preserving explicit
  review of the previously locked accepted response.
