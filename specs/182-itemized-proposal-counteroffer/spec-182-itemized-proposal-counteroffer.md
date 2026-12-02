# Spec 182: Itemized proposal and counteroffer

This additive specification amends Specs 92, 93, 113–116, 175, 180 and 181
for the real asset-mediation workflow.

- Use the saved individual comparison rows at the selected comparison date as
  the proposal. Both party amounts must be known. Word and Excel identify every
  row, its allocation, and the sum of those allocations as the itemized
  proposal. The date-range scenario remains illustrative only; it does not
  alter or replace the actual itemized proposal. Preserve the selected date
  and rows with the attempt.
- Under Counteroffer received, show a separate copy of the saved proposal.
  Edit one response row at a time using **Enter the counter offer details**.
  Show the unchanged facts as text, the original owner and title in disabled
  dropdowns, and the original amounts as text. Provide separate editable
  counteroffer owner and title dropdowns, three amount inputs, and a
  **Counter offer allocation** slider. Preserve cent-accurate signed
  allocations and save only the counteroffer row, never the original.
- Counteroffer details are optional: Next must not require notes, an
  attachment, or saved row edits. Confirm before discarding an active draft.
  Retain existing lifecycle, authorization, read-only and retry protections.
  Remove the notes and attachment entry controls from this real-case panel,
  but do not delete previously stored notes or files.
- For older attempts that did not save itemized proposal rows, label the
  frozen comparison as a reference rather than a delivered itemized offer.
  Retain its reference basis with any new counteroffer edits.
- When a source material is permanently deleted, remove its copied proposal
  and counteroffer data from case metadata and attempt snapshots and mark the
  itemized proposal as redacted rather than treating it as complete.
