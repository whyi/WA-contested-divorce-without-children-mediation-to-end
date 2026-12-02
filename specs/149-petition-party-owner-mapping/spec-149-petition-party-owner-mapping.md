# Spec 149: Petition Party Names and Asset Owner Mapping

## Amendments

This additive specification amends Spec 145's unassigned document-asset drafts.
Historical specifications remain unchanged.

## Requirements

- Extract explicit Petitioner/Respondent caption names locally from existing
  case text, retaining source ID, digest, exact quote and nullable physical page.
  Do not retransmit source documents to an AI provider for name matching.
- Match complete source-named owners/buyers/borrowers, including surname-first
  spelling and omitted middle initials. Reject surname-only and ambiguous
  matches; conflicting captions must not silently overwrite party identities.
- Show the identified party, original source amount and caption evidence in the
  comparison table and adjacent information disclosure. These are editable
  source-named drafts, not title or marital-property legal determinations.
- Reuse the wizard role. If missing, show both names and a one-time "Which party
  are you?" selection above the table; do not guess the user's side. Save it with
  asset optimistic concurrency and increment the wizard revision.
- Map known single-party amounts to You/Other, using negative liabilities.
  Joint owners are not automatically split, unknown amounts stay unknown,
  conflicts remain visible and manual overrides are never overwritten.
- Existing rows resolve on workspace reload without uploads or provider calls.
  Newly analyzed petitions also refresh earlier rows even when the provider
  returns no asset records. Do not modify frozen, closed or finalized attempts.
- Permanently removing a supporting petition removes derived matching evidence
  and automatic amounts, including snapshot redaction, while preserving manual
  allocations and independent asset sources.

## Verification

Test caption provenance and case isolation, single/joint/ambiguous owners,
conflicts, missing role, liability signs, late petitions, manual edits, deletion,
role save/reload and historical snapshots. Real sample verification is local;
runtime/provider tests use fictional data only.
