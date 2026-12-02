# Spec 150: Cross-document asset consolidation

## Amendments

This additive specification amends Spec 145 (document assets to comparison) and
Spec 149 (petition party owner mapping). Earlier specifications remain unchanged.

## Requirements

- Consolidate repeated observations of the same property using its street
  number, normalized direction, street name and suffix, and available unit.
  Ignore surrounding title/parcel descriptions. Never identify an asset by
  amount alone. A missing unit may use a unique observed unit, not one of
  several different units.
- Keep house assets and mortgage liabilities separate. Distinct known lenders
  or loan/account identifiers remain separate. Do not silently combine different
  valuation bases or different dated amounts.
- Repeated prices across source dates are one amount, not a sum. Show multiple
  source dates instead of inventing one transaction date. Retain every original
  source observation, value, date, ownership statement, status and exact quote.
- Resolve equivalent owner wording through the existing petition identity
  matcher. A prior/title owner with an unknown status is not a contradictory
  proposed buyer. Preserve the selected observation's holding status; merging
  does not establish closing, legal ownership or a joint allocation.
- Flag genuinely conflicting amounts or same-status owners for review. Keep
  source evidence available beside the comparison row.
- Preserve manual row values and allocations, anchoring a merged row to its
  existing manually edited ID. Independently edited rows remain separate.
- Consolidate existing saved observations locally when reading the working
  screen, without modifying saved metadata or requesting new AI processing.
  Revisioned saves and later analysis persist consolidated rows. Retries are
  idempotent. Historical attempt profiles remain frozen.
- Deleting one document removes its evidence, not surviving documents'
  observations. Rebuild automatic values from surviving evidence, preserve
  accepted manual values, and retain snapshot-redaction digest guarantees.

## Verification

Cover address aliases, units and missing-unit ambiguity, equal-priced unrelated
assets, separate lenders/accounts, multiple bases/dates, manual overrides,
non-anchor retries, surviving evidence after deletion, role mapping, multiple
source evidence in the browser, and immutable historical views.
