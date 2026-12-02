# Spec 206: Independent dated comparison values

This spec amends earlier requirements that carry a newly edited comparison
value forward to later dates, including Specs 159, 181, and 179 where they
conflict with this requirement. Existing historical observations remain intact.

- Show an asset or liability only on or after its known acquisition date.
  Prefill eligible dates from the available earlier values.
- Saving a combined amount or party allocation in the comparison changes only
  the selected date. Other dates and other rows remain unchanged.
- When an Information gathering amount changes, use the new amount on the
  latest comparison date and preserve earlier displayed values, including both
  automatic prefills and manual overrides.
- Store dated values with the case and use them after reload in comparison
  totals, charts, applicable intake/category scenarios, and itemized proposal
  drafts. Preserve frozen attempt snapshots and keep closed and historical
  attempts read-only.
- Preserve validation, signed liability amounts, explicit unknown allocations,
  revision checks, and existing error handling.
