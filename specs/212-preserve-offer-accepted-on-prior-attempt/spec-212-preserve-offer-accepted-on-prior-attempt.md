# Spec 212: Preserve Offer Accepted on Prior Attempt Review

- **Issue:** [#437](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/issues/437)
- **Amends:** Spec 210. Spec 210's prior-attempt hiding rule is superseded for
  closed-case and read-only attempt review.
- **Preserves:** Specs 106, 141, and 209 historical attempt requirements.

## Requirements

- In a closed case with accepted-offer completion, selecting an earlier numbered
  attempt must retain the final `Offer Accepted` timeline circle.
- The circle must remain visible after direct navigation and reload.
- The viewed earlier attempt remains read-only and highlighted.
- The completion page and `Back to attempt #N` navigation retain their existing
  accepted-offer destinations.
- Apply the same retention rule to real-case workspaces and the multi-attempt
  demo.

## Regression verification

- Review attempts 0 -> 1 -> 2 -> Offer Accepted in a closed case.
- Select 1st Attempt and verify the accepted circle remains the final step.
- Reload and verify the circle remains visible.
- Verify the 1st Attempt is highlighted and read-only.
