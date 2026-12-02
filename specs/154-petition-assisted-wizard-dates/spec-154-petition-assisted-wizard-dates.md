# Spec 154: Petition-assisted wizard dates

This additive specification amends Spec 153. Existing specifications remain
unchanged. Party identification still uses only the first physical page;
relationship and case dates may appear on later pages.

- Read PDF, DOCX and DOC locally, preserving existing authentication, upload
  limits, encryption restrictions, physical-page boundaries and no-OCR policy.
  Render Word once, then read the caption and date-bearing pages.
- Fill blank cohabitation, marriage, separation and petition filing dates when
  the petition explicitly labels a unique, valid calendar date for that event.
  Support numeric US dates, ISO dates, named months and court filing stamps.
- Never infer filing from a signature date, filename, separation date or an
  unchecked "the date this Petition is filed" option. Conflicting or absent
  required dates receive an explicit manual-entry notice.
- Preserve existing dates, optional unknown selections, edits made while parsing,
  and manual overrides on reload. Save populated dates through the existing
  versioned wizard draft; do not charge credits or create analysis records.
- Remove "I don't know yet" for Marriage and Petition filing. Both inputs remain
  editable, including for drafts previously saved with those unknown flags.
  Keep the optional cohabitation and separation unknown controls.
