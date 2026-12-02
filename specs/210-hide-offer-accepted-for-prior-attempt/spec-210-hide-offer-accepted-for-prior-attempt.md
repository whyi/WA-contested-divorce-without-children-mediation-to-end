# Spec 210: Hide Offer Accepted for Prior Attempt Review

- **Issue:** [#437](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/issues/437)
- **Amends:** Specs 106, 141, and 209. Preserve their historical requirements.

## Requirements

- While an accepted offer belongs to the latest attempt, retain the `Offer Accepted`
  timeline step on that latest attempt and on the accepted-completion page.
- When the user selects an earlier numbered attempt from the timeline, hide the
  `Offer Accepted` step until the latest attempt is selected again.
- Apply the same rule to real-case workspaces and the multi-attempt demo.
- Preserve the viewed-attempt highlight, read-only snapshot behavior, reload,
  file navigation, and existing accepted-completion navigation.
- Existing `Back to attempt #N` behavior must return to the matching attempt
  without leaving an accepted-offer timeline step visible in an earlier attempt.

## Regression verification

- Review a prior attempt after an offer was accepted and verify that
  `Offer Accepted` has no matching timeline button.
- Verify the current/latest attempt and accepted-completion page retain the step.
- Cover desktop/mobile widths and reload behavior.
