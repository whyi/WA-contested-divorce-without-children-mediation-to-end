# Spec 224: Workspace Layout Parity

This additive specification defines shared layout behavior for Information
gathering, attempt, and Offer Accepted pages.

## Objective

Keep the case progress navigation and workspace shell visually consistent across
the Information gathering, attempt, and Offer Accepted views.

## Functional requirements

- Information gathering, attempt, and Offer Accepted use the same outer
  workspace padding at desktop and mobile breakpoints.
- The case progress navigation remains inside the same shared workspace shell
  and is not given page-specific outer spacing.
- Progress circles and labels retain the shared size and typography from the
  Information gathering page.
- Desktop, tablet, and mobile layouts must not introduce horizontal overflow.
- The Offer Accepted page must match the attempt workspace shell and top gap.

## Verification

- At desktop, tablet, and mobile widths, the wizard shell and attempt dashboard
  panel have matching width, horizontal position, and top gap.
- The attempt and Offer Accepted panels use the same shell padding and progress
  navigation styles.
