# Spec 172: Manual intake rows in attempt comparisons

This additive specification amends Specs 145, 159 and 171. Historical
specifications and already frozen attempt snapshots remain unchanged.

- Project saved Information gathering assets and debts into individual manual
  comparison rows, including drafts saved before this update, without uploads
  or AI analysis. Keep stable entry identities and distinguish debt signs.
- Store manual rows separately from source-backed document rows. Do not invent
  document evidence, weaken extracted-record validation or label manual values
  as AI results. Do not duplicate an entry already linked to a matching document
  row. Unknown values and ownership allocations remain unknown.
- Use the entered acquisition/transaction date as the baseline date. Show that
  baseline on and after its date, carrying its unchanged value to each later
  milestone until an explicit newer observation supersedes it. Never backfill
  it into earlier dates. An absent date stays explicitly unknown.
- Editing the comparison records an override separately from the intake
  baseline. A later dated override must not rewrite earlier dated values or
  existing balance snapshots. Preserve edit/save/reload and debt sign validation.
- Capture projected manual baselines in new attempt/frozen profiles, including
  older saved drafts. Historical views read their own profiles, not current
  intake values; never rewrite existing frozen snapshots.

Verify saved draft projection through the workspace response, exact cents and
debt signs, no fabricated sources, stable/idempotent synchronization, linked-row
deduplication, before/on/after dates, milestone carry-forward, later overrides,
reload and historical snapshot isolation.
