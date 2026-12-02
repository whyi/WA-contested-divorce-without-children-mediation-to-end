# Spec 152: Wizard-only case entry

## Amendments

This additive specification amends Spec 65's new-case entry choice and Specs 84,
85 and 87's start-page and preparation-path selection requirements. Historical
specifications remain unchanged.

- New cases always start with Guided case wizard at `/onboarding/wizard`.
  Remove the real-account documents-or-wizard chooser, not merely its visibility.
- The wizard entry verifies the signed-in account before creating a case. Reuse
  an existing case; otherwise create one with `workflow_mode: "wizard"` and
  replace the URL with its case ID. Refresh and retry must not duplicate cases.
- API case creation and material-import case creation also use wizard mode.
  Existing answers, documents, offers, manual edits and credits are preserved.
- Legacy root `start_path` URLs redirect to the wizard while retaining case and
  recovery parameters. No live links point to the removed page.
- Document intake Back returns directly to the same case's wizard, without a
  mode switch, discard confirmation, reset or deletion. The wizard has no Back
  button pointing to the removed chooser.
- Existing started workspaces and accepted-offer destinations keep their
  established resume behavior. Document management and consented analysis remain
  available within existing cases; fictional demo previews remain separate.
- Preserve the onboarding legal-boundary disclosure on the wizard itself.
- Failed creation remains explicit and retryable. If creation committed but its
  response failed, retry must discover and reopen that case instead of creating
  another one.

Verification covers signed-out gating, fresh-account creation, reload, failed
and committed-response retries, legacy URLs, saved wizard answers, document Back,
existing workspace resume, disclosures and server-side wizard defaults.
