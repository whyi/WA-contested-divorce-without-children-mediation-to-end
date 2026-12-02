# Spec 143: Document Analysis Between Upload and Asset Overview

## Amendments

This additive specification amends the direct upload-to-Asset-Overview transition
in specs 81, 83 and 87. It restores the consent and evidence review capabilities
of specs 08 and 09 without restoring the removed technical negotiation planner
from spec 76. Prior specifications remain unchanged.

## Flow

- Documents **Next** saves the selected files and checked offer, then opens a
  document analysis step. It does not silently navigate past AI analysis.
- Show the actual configured provider, model, processing location, purpose,
  selected data sent, handling notice and notice version. Require a fresh,
  unchecked consent checkbox and an explicit **Analyze selected documents**
  action before creating any external-provider analysis request.
- Prepare selected stored files using the existing local extraction queue.
  Extraction is not an external AI call. Show per-file readiness, unsupported
  or empty/scanned content, processing errors and the existing bounded retries.
- Poll the existing analysis job API and show per-file progress, failures and
  partial results. A status/network failure stops polling with an explicit
  refresh action, not an endless unlabelled spinner. Preserve request identity
  for retries and reloads. Revocation cancels queued work without claiming to
  recall provider calls already in flight.
- Before consent, allow an explicit **Continue without AI analysis** action.
  Unavailable provider configuration must be visible, not silently skipped.
- Present verifiable suggestions with original values, exact quotes, source
  links, PDF pages or truthful DOCX page unavailability, confidence and uncertainty.
  Users may accept, edit or reject independently. Unsupported sources cannot
  be accepted or adopted.
- Review decisions alone do not modify case facts. Show the exact selected
  accepted/edited values and sources, require a separate confirmation, and use
  the existing revision-checked, idempotent adoption API.
- Continue to Asset Overview after review, including an explicit choice not to
  adopt any suggestions. Keep adopted facts visible there, separately from
  editable asset snapshots; never silently overwrite financial/date entries.
- Existing uploaded cases have an **Analyze case documents** entry from Asset
  Overview so the feature does not require re-uploading files.
- Preserve authentication, CSRF, closed-case restrictions, source verification,
  file identities, consent freshness, provider failure handling and existing
  billing/credit behavior. Do not send documents in tests without an explicit
  consent action. Use synthetic data for local verification.

## Verification

Focused browser tests cover Next-to-consent, no premature analysis, extraction
readiness, job progress, reload/idempotent retry, source review, explicit selective
adoption, failure/revocation, unavailable analysis and manual continuation.
Backend tests cover authorized, source-scoped, idempotent extraction preparation
and prevention of writes to closed cases. Existing analysis/review/worker tests
remain authoritative for provider output and evidence validation.
