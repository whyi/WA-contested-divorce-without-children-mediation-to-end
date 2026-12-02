# Spec 176: Plot known dated balances

This specification amends the Asset trend eligibility in Spec 173. It does not
change the balance-sheet totals, scenario eligibility, or stored values.

- Plot known dated amounts at their observation date and carry them forward to
  later milestones. Do not plot undated amounts or backfill earlier dates.
- Plot Combined even when a party split is missing. Omit a series at dates
  where its value cannot be calculated from the included rows; do not treat
  unknown amounts as zero. Explain that plotted balances can be partial.
- Prefer eligible individual rows to category balances for the same date to
  avoid double counting. Do not connect a line across a change of source or a
  missing point. When no dated figures can be plotted, explain what to enter.
