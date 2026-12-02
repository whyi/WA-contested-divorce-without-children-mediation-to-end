# Spec 205: Continue attempts after reopening

This additive specification supersedes the prohibition on new attempts after
reopening in Specs 100, 110, 112, 113, 117, 201 and 203. It preserves their
requirements that existing attempt snapshots remain read-only.

- A reopened case can continue from its latest sent attempt's rejected or
  counteroffer response, including a previously stopped response.
- Enforce the account's existing Free, Essential or Pro attempt limit before
  creating the next numbered attempt. An exhausted plan shows the usual plan
  limit notice; continuation consumes no credit.
- Preserve the predecessor's snapshot, saved response, attachments and lock.
  The new attempt is editable; previously locked attempts remain read-only.
- Closing the case again locks the then-existing attempts. After a later reopen,
  continuing requires the same response and plan-limit checks.
- Maintain owner authorization, revision checks, idempotent retries and closed
  case protections. Do not start checkout or alter existing purchase records.
