# Spec 225: Preserve Demo Progress from Information Gathering

- **Issue:** [#473](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/issues/473)
- **Amends:** Spec 217 and Spec 223.

## Requirements

- Selecting Information gathering from a demo attempt timeline must preserve
  the complete created-attempt timeline on the demo wizard.
- The Information gathering view must show step 0 plus every created
  1st/2nd/3rd/4th attempt circle.
- The timeline must not add future attempt circles.
- A normal `Try the demo` activation must still clear saved demo browser state
  and enter one fresh Information gathering step 0.
- Existing demo attempt navigation and read-only snapshots must remain
  unchanged.

## Verification

- Create one or more demo attempts.
- Open Information gathering from an attempt or from the shared demo progress.
- Verify Information gathering and all created attempts remain visible.
- Activate `Try the demo` normally and verify the demo resets to only step 0.
