# Spec 223: Fresh Demo Progress and Attempt Circles

- **Issue:** [#457](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/issues/457)
- **Amends:** Specs 216 and 222.

## Requirements

- Activating `Try the demo` with a normal click clears saved demo case data,
  demo wizard drafts, and demo file-manager state before entering the demo.
- The normal demo entry destination always starts at one `Information gathering`
  progress circle.
- The demo attempt timeline shows only attempts created so far:
  `1st Attempt` appears at attempt 1, and attempt 2 appears only after entering
  attempt 2. It never displays uncreated future attempt circles.
- A viewed attempt timeline includes the visited attempt's current or read-only
  state and all earlier created attempts.
- Directly reusing an existing demo browser draft must not restore it after
  normal `Try the demo` activation.
- Modified-link behavior remains native header-link behavior.

## Verification

- UAT verifies normal `Try the demo` activation clears demo local storage and
  IndexedDB state and opens information gathering with only step 0.
- UAT verifies attempt progress contains exactly the created attempts and no
  future placeholders.
