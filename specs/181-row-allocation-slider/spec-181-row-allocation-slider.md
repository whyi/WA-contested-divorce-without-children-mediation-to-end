# Spec 181: Row allocation slider

This additive specification amends Specs 174 and 175.

- Highlight only the row currently being edited in light and dark themes.
  Remove the highlight after saving or canceling; leave other rows unchanged.
- Below You, Other party and Combined, provide an accessible 0–100% slider
  for You's share in 0.01% increments on individual and legacy category rows.
  Show both parties' selected percentages. Sliding updates both amounts
  immediately, rounding You's share to the nearest cent with ties away from
  zero; Other party receives the remainder. Apply the same rule to debts.
- Keep both amounts and Combined directly editable. Synchronize the slider
  after edits and ownership changes. Disable it for zero or invalid totals.
  Opening or saving an untouched row must not confirm unknown allocations.
- Preserve the row-scoped save, cancel, retry and read-only rules in Spec 175.
