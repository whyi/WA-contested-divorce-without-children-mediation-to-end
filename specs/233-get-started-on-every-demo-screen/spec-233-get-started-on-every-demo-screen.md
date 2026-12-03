# Spec 233: Get Started on Every Demo Screen

- **Issue:** [#492](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/issues/492)
- **Amends:** [Spec 213: Try the Demo in the Top Header](../../213-demo-header-all-pages/spec-213-demo-header-all-pages.md), [Spec 215: Stable Signed-Out Demo Header](../../215-stable-signed-out-demo-header/spec-215-stable-signed-out-demo-header.md), and [Spec 221: Immutable Demo Header](../../221-immutable-demo-header/spec-221-immutable-demo-header.md)

## Requirements

- Every signed-out demo route must show `Get started` in the shared top header.
- Demo route coverage includes `/demo` attempt and asset-overview screens,
  `/demo/wizard`, `/demo/start`, `/demo/settlement-completion`, and
  `/demo/rejection-completion`.
- Demo routes with `attempt` and `demo_case_id` query parameters receive the
  same signed-out header behavior as base demo routes.
- `Pricing`, `Try the demo`, `Log in`, and `Get started` remain visible for
  signed-out users on desktop and narrow layouts.
- Signed-in demo routes hide `Log in` and `Get started` and retain Account,
  Your case, and Log out.

## Verification

- Add Playwright coverage that opens signed-out demo routes and verifies the
  complete public header on each route.
- Include attempt, wizard, accepted-completion, and rejected-completion demo
  states in the same visibility contract.
- Add signed-in demo-route coverage for each demo surface.
