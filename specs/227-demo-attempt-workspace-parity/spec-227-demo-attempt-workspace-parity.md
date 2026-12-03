# Spec 227: Demo Attempt Workspace Parity

This additive specification supersedes demo-only attempt-view presentation
where it differs from the production attempt workspace.

## Objective

Keep demo attempt workspaces visually and structurally aligned with production
attempt workspaces.

## Functional requirements

- Demo and production attempt pages must place the current-step or read-only
  status message in the left section of the shared case progress navigation.
- Demo attempt pages must not render a separate "Viewing <ordinal> Attempt —
  current attempt" or "Viewing <ordinal> Attempt — read-only snapshot" banner
  above Asset Overview.
- The "Manage milestone dates" disclosure must use the same active text,
  typography, and contrast as the shared production milestone control.
- Read-only attempt messages must remain visible in the shared progress status
  instead of an added Asset Overview banner.

## Verification

- The demo current-attempt page contains no extra view banner.
- The demo read-only attempt page contains no extra view banner.
- Demo and production milestone disclosures have the same summary color,
  font weight, font size, and active appearance.
- Information gathering and attempt status messages remain in the left side of
  the shared case progress navigation.
