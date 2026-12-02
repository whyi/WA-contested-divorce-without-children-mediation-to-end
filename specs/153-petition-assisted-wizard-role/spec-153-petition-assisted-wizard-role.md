# Spec 153: Petition-assisted wizard role selection

This additive specification amends the guided intake behavior in Spec 152.
Existing specifications remain unchanged.

- In a signed-in case wizard, answering Yes to the filed-case question reveals
  an optional file control beside Yes: "Upload a copy of the petition here."
- Accept PDF, DOCX and DOC through existing authenticated case-material imports,
  retaining their size, attachment quota, deletion and retry protections.
- Read only the first physical page for caption identification. Render Word
  documents locally to preserve cover-page boundaries; do not apply the PDF
  page-count cap to Word documents. No OCR or external AI service is used.
- Match both account first and last names against a unique petitioner or
  respondent caption identity. Normalize case, punctuation, comma-ordered names
  and intervening middle names, but do not guess from a surname or ambiguous match.
- On a match, select that role and show "(According to the petition, you appear
  to be the petitioner/respondent.)" beside its selected option.
- Without a match, show "We could not determine if you are the petitioner or
  respondent given your name \"first name, last name\". Please choose below."
  immediately above the role question. Explain explicitly if the account name
  is missing. Do not select a guessed role.
- Without an upload, show neither inference nor mismatch messages and preserve
  the existing manual role-selection flow.
- Manual choices remain editable and survive reload. A delayed parsing response
  must not replace a choice made while it was pending.
- Persist the petition document reference and selected role in the versioned
  wizard draft. Restore the annotation without automatically reselecting a role.
- Parsing errors are explicit and retryable; retry uses the saved original file.
  Keep other answers and manual role selection available. Parsing consumes no
  attempt credits and must not store a cover as a complete document extraction.
- Deleting the petition clears its wizard reference without erasing other
  answers. Validate document ownership before parsing or saving its reference.
- Replacing a petition through the existing material-overwrite flow must retain
  other wizard answers and save the new source reference. Reconcile only the
  source-reference cleanup revision; reject unrelated concurrent case changes.
