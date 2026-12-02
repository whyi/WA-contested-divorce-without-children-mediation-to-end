# Spec 144: Explain Blocked Document Analysis Selections

## Amendment

This additive specification amends the analysis-entry controls in Spec 143.
Prior specifications, including the encrypted-PDF and no-OCR policies in
Spec 46, remain unchanged.

## Requirements

- Show a visible explanation adjacent to **Analyze selected documents** whenever
  it is disabled. Associate that explanation with the button for assistive
  technology. Update it when readiness, selection or consent changes.
- Distinguish pending local text preparation, unavailable configuration,
  unavailable files, empty selection, the 50-document request limit, unusable
  source text and missing explicit consent.
- Explain password-protected files in ordinary language and request an
  unprotected copy. Do not bypass encryption or add password submission.
- Allow users to uncheck unavailable files and analyze the remaining ready
  documents. Keep excluded materials saved to the case; never silently drop
  selected files or automatically change the selection.
- Changing the selection clears transmission consent. Require fresh consent
  before creating a request containing exactly the explicitly selected files.
- Preserve existing authentication, source validation, retries, provider
  failure handling, review/adoption and manual continuation.

## Verification

Desktop and mobile browser regressions reproduce one ready PDF selected with
three password-protected PDFs. They verify the disabled explanation and
per-file remedy, explicit exclusion without premature analysis, fresh consent,
and an analysis request containing only the remaining ready document.
