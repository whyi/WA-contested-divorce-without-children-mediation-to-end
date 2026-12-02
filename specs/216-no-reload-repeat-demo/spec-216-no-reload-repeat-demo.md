# Spec 216: No Reload on Repeated Demo Header Navigation

- **Issue:** [#444](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/issues/444)
- **Amends:** Specs 213, 214, and 215. Repeated Try the demo clicks must not
  reload the current demo page.

## Requirements

- The first Try the demo click may navigate from a non-demo page to the demo.
- Clicking Try the demo again while already in demo1 or demo2 must not reload,
  replace the URL, or reset demo state.
- Signed-out Log in and Get started remain continuously visible.
- Signed-in account controls continue to follow session verification.

## Verification

- Start on the signed-out homepage.
- Click Try the demo once and enter the demo.
- Click Try the demo again.
- Verify the URL and navigation entry count remain unchanged.
