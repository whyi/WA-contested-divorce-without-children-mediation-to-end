# Spec 147: Legacy Word Document Support

## Amendments

This additive specification amends the PDF/DOCX-only restrictions in Specs 07,
42 and FR-46-02/06. Historical specifications remain unchanged.

## Requirements

- Accept genuine Word 97-2003 binary `.doc` case materials and received offers,
  alongside PDF and DOCX. Validate the OLE Word stream; renaming another format
  to `.doc` does not make it valid.
- Preserve original filenames, bytes, digests and `application/msword` MIME.
  Existing 2 MiB limits, Free 20/paid 100 quotas, overwrite protection, case
  ownership and historical-attempt locks remain in force.
- Convert only a temporary local copy using LibreOffice Writer with an isolated
  profile and the existing conversion timeout, then extract Word text. Install
  `olefile` for OLE validation. Do not use an external conversion service.
- Word evidence has exact extracted quotes and a null physical page number.
  No PDF page cap applies to DOC; layout fidelity and OCR are not promised.
- Password-protected, malformed and empty documents require attention. Missing
  converters, timeouts and process failures remain explicit retryable failures
  under the existing extraction budget.
- Completed DOC extraction uses existing consent, quote verification and editable
  asset/liability projection. Upload alone never starts provider analysis.
- Upload selectors and validation include DOC for case materials and received
  counteroffers. Generated/modified/final DOCX-only contracts stay DOCX-only.

## Verification

The fictional Word 97 fixture in `tests/fixtures/legacy-word.doc` exercises real
conversion and original-byte storage. Tests cover invalid/protected documents,
conversion failures, worker persistence, received counteroffers and browser
selection through AI-consent readiness, alongside existing PDF/DOCX behavior.
