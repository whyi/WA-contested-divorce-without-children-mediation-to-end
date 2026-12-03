# Spec 216: Account-Persistent Attempt Usage

This additive specification supersedes the case-resetting behavior implied by
the existing account attempt-limit implementation.

## Objective

Prevent users from resetting attempt usage by deleting a case and creating a
new case.

## Definitions

- Attempt: An attempt created successfully in a case.
- Attempts used: The total number of attempts successfully created by the
  account across the account's lifetime.
- Attempts remaining: The account attempt limit minus attempts used.

## Functional requirements

- Track attempt usage at account scope.
- Attempt usage must survive close, reopen, and permanent case deletion.
- Creating a new attempt must atomically reserve one account attempt.
- Failed attempt creation must not consume an attempt.
- Retry of an already-created attempt must remain idempotent.
- The account's cumulative usage must be enforced at every next-attempt
  creation endpoint.
- Existing attempts remain accessible without retroactive removal.
- Account deletion may permanently remove account usage data.
- A case deletion must not reset or refund account attempts.
- Migration must backfill cumulative usage for existing accounts without
  overstating historical usage.
- The Account page must display:
  - Account plan
  - Attempts used
  - Attempt limit
  - Attempts remaining
- The permanent Delete Case confirmation must display:
  - attempts used in this case
  - total attempts used by the account
  - attempts remaining after deletion
- "X remaining attempts after deletion" must mean the account total remains
  unchanged by case deletion.

## Delete Case confirmation example

"You've used X of Y account attempts. This case used Z attempts. Permanently
deleting this case does not refund or reset attempts. You will have R attempts
remaining after deletion."

## Migration requirements

- Preserve existing case and attempt records.
- Calculate a conservative baseline for existing accounts.
- Reconcile account usage against existing attempt ordinal values.
- Do not double-count reopened attempts or existing successor attempts.
- Do not alter purchased attempt-credit balances.

## Verification

- Delete and recreate a case cannot reset attempt usage.
- Closing and reopening a case does not consume an attempt.
- Parallel next-attempt requests consume exactly one attempt.
- Attempt creation failure leaves usage unchanged.
- Account and deletion dialogs show identical server-calculated values.
- Historical accounts are migrated and reconcile correctly.
- Free, Essential, and Pro all enforce cumulative account usage.
