# Spec 230: Demo Counteroffer Itemized Editing Parity

- **Tracking issue:** [#474](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/issues/474)
- **Amends:** Spec 224 (workspace layout parity) and Spec 225 (demo attempt
  workspace parity), only for the fictional demo counteroffer editor.
- Preserve existing production specifications and historical demo snapshots.

## Requirements

1. In the private demo, when **Counteroffer received** is selected, show each
   saved asset/debt category as an itemized counteroffer card rather than a
   category-only numeric form.
2. Match the production counteroffer editor: separate the original offer and
   counteroffer in a table, expose You, Other party, and Combined values, and
   provide an allocation slider plus row-scoped Save changes and Cancel actions.
3. Allow editable names on title/account and title status for the counteroffer
   independently of the saved offer. Keep the original proposal unchanged.
4. Permit only one active demo counteroffer row editor. Save updates only that
   row, persist the values and reload the saved values, and preserve unrelated
   rows and attempts.
5. Protect unsaved edits when changing the response or continuing to another
   demo attempt. Frozen, historical, and closed demo views remain read-only.
6. Keep all demo values and documents fictional, retain existing Next and
   attempt-limit behavior, and do not change production APIs or persistence.

## Regression coverage

- Desktop and mobile Chromium verify itemized cards, original/counteroffer
  tables, title fields, allocation calculations, save/cancel/reload, response
  changes, Next with unsaved edits, and read-only historical attempts.
