# Spec 183: Account Attempt Limits

This specification amends Spec 36's unlimited-attempt requirement and the
exhaustion notices in Specs 101, 102, and 113. Other finalization and credit
rules remain unchanged.

- Each account has an explicitly assigned Free, Essential, or Pro plan.
  Their per-case attempt limits are 1, 3, and 10 respectively.
- Existing accounts default to Free until manually assigned a plan. Credit
  purchases, grants, or balances do not automatically determine a plan.
  Purchasing credits does not upgrade the plan; plan-payment integration is
  outside this change.
- Both continuation endpoints enforce the limit before creating an attempt.
  Retries that return an already-created attempt remain idempotent.
- Existing attempts beyond a newly assigned limit remain accessible and
  unchanged, but no additional attempts may be created until allowed by the
  assigned plan. No credits, history, files, or case data are removed.
- At the limit, Essential users can choose whether to visit Account for a
  manual Pro upgrade. Pro users can go to Account to manage their case.
  The existing one-case-per-account rule remains unchanged; closing a case
  does not make another case available. Free users can visit Account for
  manual upgrade information. Canceling preserves the current work.
- The entitlement endpoint exposes the plan and attempt limit independently
  of the existing purchase-history status. The Account page identifies the
  assigned plan and its limit; credit packages are presented separately.
