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
