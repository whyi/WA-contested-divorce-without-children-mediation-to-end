# Spec 148: RTF-Based DOC Compatibility

## Amendment

This additive specification amends Spec 147's binary-only DOC requirement.
Historical specifications remain unchanged.

## Requirements

- Accept RTF documents distributed with a `.doc` extension, in addition to
  existing Word binary DOC. Detect the RTF version header from source bytes,
  not browser MIME or filename alone.
- Preserve original uploaded bytes, filename, digest, extension and MIME.
  Existing size, quota, ownership, consent and extraction-retry guards apply.
- Use a temporary `.rtf` copy and LibreOffice's Rich Text Format import filter
  for detected RTF. Retain the Word 97 import path and password checks for
  binary DOC. RTF must not be interpreted as an OLE stream.
- Validate the converted DOCX before extracting text. Do not mask conversion
  failures, invent physical page numbers, or initiate AI analysis on upload.
- Arbitrary text, renamed PDFs/DOCX and non-Word OLE documents remain rejected.
  This change does not add HTML-based DOC or a standalone `.rtf` upload option.

## Verification

Fictional RTF fixtures must pass upload validation, original-byte storage,
real local conversion and worker persistence. Existing binary/password-protected
DOC and PDF/DOCX regressions remain covered. Real attached samples may be checked
locally without copying them into the repository or sending them to AI providers.
