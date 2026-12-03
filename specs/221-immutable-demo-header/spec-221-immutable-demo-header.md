# Spec 221: Immutable Demo Header

- **Issue:** [#452](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/issues/452)
- **Amends:** [Spec 218: First-Render Demo Header](../../218-first-render-demo-header/spec-218-first-render-demo-header.md) and [Spec 220: Signed-In Demo Content](../../220-signed-in-demo-content/spec-220-signed-in-demo-content.md)

## Requirements

- Clicking `Try the demo` must not change, hide, show, reorder, or resize any shared-header button on any source page.
- Header state must be represented in the demo page's initial server-rendered HTML for both verified signed-in and verified signed-out sessions.
- Demo header state must remain immutable after navigation: demo initialization must not fetch or apply a second session state.
- The signed-in header must show Account, Your case, and Log out while hiding Log in and Get started.
- The signed-out header must show Log in and Get started while hiding Account, Your case, and Log out.
- Repeated demo clicks must not reload or mutate the current demo page.
- Desktop and mobile regression coverage must verify first paint and every mutation until demo initialization completes.
