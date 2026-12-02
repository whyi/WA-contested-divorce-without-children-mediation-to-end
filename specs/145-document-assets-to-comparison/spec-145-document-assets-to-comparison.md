# Spec 145: Source-backed document rows in Asset Overview

This additive specification amends Spec 143's separate flat-fact review behavior
for newly structured asset/liability analysis; Specs 143 and 144 remain unchanged.

After explicit transmission consent, source-verified grouped records appear
directly in the actual Asset and liability comparison table. Each row exposes
type, amount basis, source date, named ownership and holding status. An accessible
adjacent `i` disclosure shows original values, exact quotes/pages, a short
source-based explanation and uncertainty, never internal model thinking.

The existing Edit/Save workflow supports row names, types, dates, ownership,
amounts, holding status and both party allocations. Saving preserves source
records, manual snapshots and milestones; failed saves retain the draft.
Liabilities display negative values, unknowns remain unknown, and ownership
names do not imply a You/Other allocation. Allocations, when complete, must
match the signed total.

Draft, proposed, purchase-price and incomplete values do not become current net
assets. Reviewed, owned, same-date market-value/balance rows can form an isolated
document-only table total. Do not sum potentially overlapping manual categories
and document rows. Existing charts and scenario exports continue using saved
dated snapshots. Historical attempts render their own immutable profiles.

Completed structured analysis needs no per-field adoption screen. Existing flat
results keep the legacy review path; obtaining grouped records from them requires
an explicit new, consented analysis, not a silent retransmission.

The companion backend Spec 107 defines nested source verification, atomic
projection, idempotency, conflict preservation, bounded sources/rows, read-only
guards and permanent-deletion purging. Browser regressions cover the actual
comparison table, evidence, exact cents, retry/reload, historical profiles and
the analysis-to-table transition.
