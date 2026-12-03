# Spec 214: Stable Repeated Try the Demo Navigation

- **Issue:** [#444](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/issues/444)
- **Amends:** Spec 213. Preserve the all-page Try the demo header behavior
  without signed-out session-header flashes.

## Requirements

- Signed-out users may click Try the demo repeatedly without Get started
  disappearing and reappearing.
- Cache the verified signed-out public-header state across homepage, Pricing,
  and demo-page reloads.
- Preserve signed-in session checks and account navigation.
- Keep Try the demo and Pricing order unchanged.

## Regression verification

- Start signed out on the homepage.
- Click Try the demo.
- Verify Get started remains visible on the demo page.
- Click Try the demo again.
- Verify Get started remains visible without a disappearance or refresh flash.
