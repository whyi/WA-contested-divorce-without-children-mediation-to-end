# Spec 155: Wizard asset source analysis

## Status and amendments

This additive specification amends the guided intake established by Specs 152,
153 and 154 for Assets and debts only. Prior specifications remain unchanged.
Existing authenticated document upload, extraction, AI disclosure/consent,
analysis jobs and source-backed comparison projection remain authoritative.

## Behavior

- Each asset/debt entry starts with a source-file panel before Type, accepting
  one PDF, DOCX or DOC through a picker or drag/drop. Reuse existing case-file
  size, quota and replacement rules.
- Show the filename beside Analyze with AI. Upload alone never invokes AI.
  Display the current provider disclosure and require affirmative consent.
- Use existing real asynchronous analysis, with preparation/processing/failure
  feedback and editable manual input even when AI is unavailable.
- Fill supported, evidenced description, type, amount, acquisition date,
  acquisition method and title fields. Preserve unknown/unsupported fields.
  Require independent acquisition/title evidence: a statement date is not an
  acquisition date, and proposed holding status is not title status.
- Autofill one result after new analysis; require selection for multiple results.
  Allow a selected result to become another entry without reupload/reanalysis.
  Never merge a house and its mortgage.
- Expose explanations, uncertainties, quotes and source access. Preserve edits
  made while processing and all subsequent overrides. Reviewing saved analysis
  does not automatically overwrite fields.
- Persist the source-document ID, filename and idempotent request key in the
  versioned draft. Resume/retry the same request after reload or failure.
- Source replacement/deletion clears linked source references, not entered
  values. Reconcile only source-cleanup revisions; reject unrelated concurrent
  changes and refresh affected source panels.
- Keep the existing bottom Supporting files section browser-local and unchanged.

## Acceptance

Browser coverage verifies placement, consent, autofill/overrides, multiple
results, pending edits, retry/resume, drag/drop, unavailable AI and replacement.
Backend coverage verifies source ownership/persistence/deletion and shared
evidence-backed asset projection.
