# Spec 174: Responsive comparison editing and bounded allocations

This additive specification amends Spec 173 without modifying historical specs
or frozen attempt data.

- Use full-width comparison edit cards, aligned labels and consistently sized
  controls. Show paired detail fields and a three-column allocation section on
  desktop; stack controls on narrow screens without horizontal form overflow.
  Keep the description full-width and preserve existing field options.
- Bound each party's allocation between zero and the combined amount. Attempts
  to exceed the total stop at the total, leaving the other allocation zero.
  Attempts to cross zero stop at zero. Apply the same rule to legacy category
  rows and individual assets, typed input and number-control increments.
- Preserve signed debt accounting: debt allocations lie between the negative
  total and zero. They cannot turn positive or exceed the total debt magnitude.
  Combined changes still proportionally scale allocations with exact cents,
  bounded to this valid interval.
- Show missing comparison amounts as zero in cells, edit controls and net totals,
  rather than Unknown, Unavailable or role-selection text. Clearing a numeric
  control yields zero. Merely displaying zero or changing descriptive fields
  must not replace unknown source data with a confirmed zero valuation.
  Trend and scenario eligibility continue to require their existing valid data.

Verify desktop/mobile geometry and screenshots, missing-value display and
metadata-only saves, both parties' upper/lower bounds, negative debt signs,
proportional scaling, exact cents, saving/reloading and earlier-date isolation.
