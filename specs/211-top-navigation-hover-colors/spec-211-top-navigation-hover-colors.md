# Spec 211: Top Navigation Hover Colors

- **Issue:** [#441](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/issues/441)
- **Amends:** Top header presentation specifications. Preserve existing navigation destinations and control order.

## Requirements

- The Casework brand, Theme selector, and every visible top-navigation control
  must change color on mouse hover.
- Keep each control's existing pointer cursor.
- Hover feedback must apply consistently in light and dark themes.
- Desktop and narrow/mobile layouts must preserve the existing navigation
  layout without layout shift.
- Navigation destinations and keyboard focus behavior remain unchanged.

## Regression verification

- Hover the brand and top navigation controls at desktop and 320px widths.
- Verify hover feedback in light and dark themes.
- Verify each control retains `pointer` cursor behavior.
