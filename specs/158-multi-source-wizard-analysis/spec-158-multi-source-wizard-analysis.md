# Spec 158: Multi-source wizard analysis and processing locks

## Amendments

This additive specification amends Spec 155's single-source restriction and
editable-during-processing behavior, and Spec 150's acquisition fact
consolidation. Historical specifications remain unchanged. Specs 156 and 157
continue to govern wizard resume and the 10 MB per-file limit.

## Requirements

- Each asset/debt entry accepts multiple PDF, DOCX and DOC files through its
  top picker or drag/drop. Show every selected filename and allow unlinking
  without deleting the case file or entered values. Preserve legacy single-file
  references. An entry supports up to 50 sources, matching the existing analysis
  request limit; existing case attachment allowances still apply.
- Persist each successful upload and its link before proceeding to the next.
  Retry only unfinished uploads with stable per-file identities. Replacement
  and deletion remove only affected references, update compatibility aliases,
  invalidate the analysis key and preserve other sources and manual values.
- Upload alone never starts provider processing. Require current disclosure and
  affirmative consent for new requests, including an explicit fresh analysis.
  Resume/review does not create another request or overwrite manual values.
- Submit all selected files in one idempotent request. Each file is analyzed
  independently; combine only compatible, verified source observations locally.
  Do not describe this as joint-context model inference.
- Return only observations from successful jobs in that exact case/request,
  matched to the current source hash and analysis job. Exclude stale results
  from earlier or failed jobs. Older untagged results require an explicit fresh
  analysis to produce request-specific candidates. Preserve saved wizard values.
- Keep separate assets and liabilities selectable. Preserve every source's
  identity, page and quote. Surface partial failures even after applying a good
  result. Do not silently select conflicting amounts, owners or acquisition
  facts; leave conflicting fields unchanged and expose source evidence.
- Purchase agreements may establish purchase as the acquisition method and
  identify named buyers, borrowers, account holders or proposed insureds with
  their roles, without establishing completed acquisition or verified title.
- Prefer an evidenced completed acquisition date. Otherwise permit an explicitly
  evidenced agreement, proposed-closing, closing or recorded date, retaining its
  basis in the draft and visibly labeling it for review. Never substitute a
  generic statement/signature date. A manual date edit clears the AI basis note.
- While an entry uploads, prepares, analyzes or applies results, show an
  accessible spinner/status and disable its input fields, bottom Supporting
  files controls and removal. Disable Finish and Clear during processing.
  Wait for every selected job, not just the first. Restore editable controls
  after a known terminal result or failure. An uncertain running request remains
  locked and resumable; reload checks the saved request without starting AI.
- Bottom Supporting files remain browser-local, unchanged and excluded from AI.

## Verification

Focused backend and browser regressions cover multi-source ownership and
persistence, complementary facts, conflicts, job/hash provenance, partial
deletion, partial upload retry, independent job completion, processing locks,
reload, partial failures, date provenance, explicit fresh requests and manual
overrides. Use fictional material for provider checks.
