# Spec 231: Sitewide Button Hover Colors

## Status

Additive product and interface specification.

## Requirement

- Every button, clickable control, and button-like link across all public, demo, signed-in, wizard, account, and settlement pages must have a visible color change on mouse hover.
- The hover treatment must use the existing green visual language.
- The existing dedicated primary, danger, navigation, and brand hover treatments must remain intact.
- Disabled controls must not gain an enabled hover treatment.
- On attempt navigation, only the circular step marker changes on hover; the surrounding button area must remain transparent.
- The hover change must include at least one visible property, such as background color, text color, or border color.
- The behavior must apply in both light and dark themes and at desktop and mobile widths.
- Reduced-motion preferences must not remove the hover color change.

## Acceptance Criteria

- The public landing, pricing, account, demo, wizard, case workspace, settlement, and dialog surfaces contain no enabled plain button or button-like link that remains visually identical while hovered.
- Existing dedicated hover styles continue to meet their intended primary, danger, navigation, or brand behavior.
- Automated entry coverage checks representative controls for a computed hover color change.
