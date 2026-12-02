# Spec 213: Try the Demo in the Top Header

- **Issue:** [#444](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/issues/444)
- **Amends:** Header navigation presentation requirements. Preserve existing
  account, login, logout, Pricing, Theme, and responsive behavior.

## Requirements

- Every page in the public and authenticated experience must show `Try the demo`
  in the top header.
- `Try the demo` appears immediately after `Pricing`.
- Visibility does not depend on sign-in state.
- Existing account controls remain in their established positions.
- Desktop and narrow layouts preserve pointer cursor and no header overlap.

## Regression verification

- Verify signed-out and signed-in headers on the homepage and Pricing page.
- Verify demo, account, case, and other shared-header pages.
- Verify desktop and 320px widths.
