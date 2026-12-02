# Spec 156: Resume guided intake and show case progress

## Amendments

This additive specification amends wizard-only entry (Spec 152), asset source
analysis (Spec 155) and prior direct-entry/timeline requirements. Prior
specifications remain unchanged.

## Requirements

- Login, Your case and the Account shortcut resume unfinished guided intake,
  never infer completion from an uploaded petition, asset source or AI snapshot.
- Persist `resume_stage` independently from completion. Visiting/saving intake
  remembers the wizard even after a prior Next; returning to an attempt remembers
  that stage again. Save pending intake changes before logging out.
- Persist optional `active_section` in intake JSON, restricted to dates,
  finances, issues, agreements and review. Restore the selected section and its
  focus/scroll position without adding an entry. Legacy drafts with finance
  entries resume Finances. Browser-local evidence remains local.
- Only a successful explicit Next records `wizard_completed`. Passive workspace
  loading does not set this marker. Failure leaves the wizard editable/retryable.
  Real attempts and accepted/closed destinations retain their existing priority.
- Legacy wizard cases with no real attempts and no explicit completion marker
  resume intake despite the old ambiguous workspace-started flag. Preserve all
  saved comparison data; Next reopens it without creating an attempt.
- Reuse real case progress rendering on the wizard. Put Guided intake, circle 0,
  before attempt circles. Intake alone is current on this screen, and unfinished
  intake cannot jump to future attempts.
- Include the same intake circle on real attempt and accepted timelines.
  Editable cases may return to intake; accepted/closed cases gain no new editing
  path. Require saving/canceling active asset edits before leaving them.
- Timeline loading creates no attempts, consumes no credits and performs no AI
  processing. Progress errors are visible without disabling manual intake.

## Verification

Test dashboard stage derivation, explicit completion, section persistence,
logout/login, Your case, fresh-browser restoration, timeline navigation,
mobile layout and preservation of existing accepted/closed behavior.
