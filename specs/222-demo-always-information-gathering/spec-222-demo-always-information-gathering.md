# Spec 222: Try the Demo Always Starts at Information Gathering

- **Issue:** [#457](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/issues/457)
- **Amends:** Specs 216, 217, 220. `Try the demo` always enters the guided demo
  at step 0 instead of preserving or redirecting to the current demo location.

## Requirements

- Activating `Try the demo` on any public or authenticated page must navigate to
  `/demo/wizard?source=demo1&demo_case_id=<demo-case-id>`.
- The destination must show the `Information gathering demo` heading.
- Step 0 must be the current progress circle and remain labeled
  `Information gathering`.
- Existing browser-local demo draft and case state must be preserved.
- `/demo/start?source=demo1` must resume the existing demo case in the wizard;
  it must not redirect a case with completed intake to the asset overview.
- A verified signed-out user must always see `Log in` and `Get started`
  throughout normal `Try the demo` navigation.
- Activating `Try the demo` must not hide or mutate the signed-out `Get started`
  control while entering or loading the demo wizard.
- Modified-link behavior (for example Ctrl+click or opening in a new tab) remains
  native header-link behavior.

## Verification

- Unit-test the header click handler and `/demo/start` destination.
- UAT-test signed-out entry from the homepage, Pricing, and the demo wizard.
- Assert `Get started` is visible before and after signed-out demo entry.
- UAT-test signed-in entry and verify demo wizard content plus authenticated
  account controls remain visible.
- Verify repeated activation returns to step 0 without clearing demo state.
