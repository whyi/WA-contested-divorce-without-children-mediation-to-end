# Spec 159: Intake milestones and carried-forward balances

This additive specification amends Specs 155, 156 and 158 for the authenticated
asset comparison. Existing specifications and frozen attempt data remain unchanged.

- Carry saved cohabitation, marriage, separation and petition filing dates into
  Manage milestone dates and the comparison timeline. Existing intake/profile
  dates must appear without requiring another upload or analysis.
- Saving intake synchronizes standard milestone dates and relationship profile
  dates transactionally. Editing a linked milestone updates intake and profile
  dates. Preserve custom labels, custom milestones, balance observations and
  optimistic revisions. Required marriage/filing dates can be edited, not removed.
- At a selected date, show the latest observation on or before that date.
  Never borrow future values, interpolate, assume growth or convert missing
  balances to zero. Resolve category snapshots independently; an explicitly
  unknown newer value remains unknown instead of reviving an older value.
- For document rows, retain original source history and use a stable item identity
  across dates; keep different assets, accounts and liabilities separate.
  An unpriced source does not erase the latest earlier known amount; ownership
  observations are selected independently without borrowing future information.
  Same-date conflicts remain explicit rather than arbitrarily selecting a value.
- An unambiguously linked wizard entry can provide its entered acquisition/date
  baseline and amount. Label it as a user-entered baseline, not an independently
  verified historical valuation. Explicit dated comparison edits take precedence.
- Label carried-forward values with their originating date and state that they
  are not new valuations. Preserve unknown ownership and existing safeguards for
  purchase prices, proposed financing, totals and scenario exports.
- Saving a changed value on a later date creates a new dated observation without
  changing the earlier dated observation. Undated entries remain editable.
  Historical/finalized attempt views remain read-only and use their own snapshots.

Verification covers date synchronization and editing, legacy profile dates,
same-value manual history, acquisition-to-marriage-to-filing carry-forward,
intervening observations, explicit unknowns, no future borrowing, source
provenance and history-preserving edits.
