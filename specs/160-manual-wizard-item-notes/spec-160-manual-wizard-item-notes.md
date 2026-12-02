# Spec 160: Manual wizard and item-linked notes

This additive specification amends Specs 153–156, 158 and 159. Historical
specifications and existing saved values remain unchanged.

- Use a bordered, theme-aware workspace card consistent with attempt pages.
  Keep the case-progress circles and place the wizard heading, explanation and
  contents inside the card.
- Show three top-level sections: Case and relationship dates, Assets and debts,
  and Counteroffer (optional). Keep the existing required-date, role, saving and
  completion rules. Do not require a counteroffer, issue or agreement.
- The wizard is manual-only. Petition and asset/debt uploads save files but must
  not parse captions/dates, infer roles, call analysis APIs, obtain provider
  consent, apply results or resume an old analysis. Preserve previously saved
  values and source links. Analysis features outside the wizard are unchanged.
- Support multiple uploaded source files, retrying only failed remaining uploads,
  and unlinking without deleting case materials. Preserve existing file-size
  and attachment quotas and browser-local optional supporting files.
- Under each asset/debt, allow optional issues/goals and known agreements,
  including existing note fields and supporting files. Store each association as
  `finance_id` using the stable financial-entry ID. Validate non-null references.
  Proposal terms retain the associated asset/debt name.
- Keep legacy unassigned notes visible inside Assets and debts until the user
  explicitly assigns them. Do not guess their parent or discard their content.
  Deleting a financial entry removes its linked draft notes, not notes belonging
  to other items or independently saved case materials.
- Preserve associations, manual edits, file links and the selected section across
  saving, reload, logout/login and another authenticated browser. Map retired
  Issues/Agreements/Review section positions to Assets and debts.

Verification covers manual-only uploads and reload with an old analysis key,
per-item note persistence and deletion, legacy assignment, upload retry and
10 MiB boundaries, responsive layout, completion and saved-section recovery.
