# Spec 175: Row-scoped balance-sheet editing

This additive specification amends Specs 173 and 174. Preserve historical
specifications and already frozen attempt snapshots.

- Add an Actions column immediately after Combined in the selected-date balance
  sheet. Each individual asset/debt and legacy category row has its own Edit
  values button. Remove the shared controls beneath the production table.
- Only the selected row enters editing. Keep its existing responsive fields,
  allocation limits and zero display. Show Save changes and Cancel in that
  row's Actions cell; keep all other rows in display mode. Permit one active
  editor at a time and prevent date changes while it contains a draft.
- Saving updates only that row at the selected date. Preserve every unrelated
  individual row and original source record. A legacy category save must merge
  into the selected-date snapshot without dropping or overwriting other
  categories. Preserve earlier observations and intake baselines.
- Keep failed saves editable and retryable. Cancel discards only the selected
  draft and makes no write. Frozen, historical and closed views keep all row
  edit actions disabled. Existing chart and export eligibility is unchanged.

Verify action-column placement and absence of shared controls, one active editor,
unmodified neighboring rows and categories, retry/cancel/reload, responsive
alignment and read-only/historical behavior.
