# Spec 218: Complete Demo Header on First Render

- **Issue:** [#444](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/issues/444)
- **Amends:** Specs 213 through 216. Demo navigation must reserve the complete
  public-header state during the initial render.

## Requirements

- Navigating from Pricing or another public page to a demo must not briefly
  show a header missing Try the demo.
- First paint on demo routes includes Pricing, Try the demo, Log in, and
  Get started for signed-out users.
- Repeated demo clicks keep the demo state and URL without reload.
- Signed-in demo pages replace anonymous controls after verified session data.

## Cross-document transition

- Enable a short cross-document View Transition for public-to-demo navigation.
- Use the shared top header as a persistent view-transition group.
- Header controls must not transition independently or disappear during the
  cross-document navigation frame.
