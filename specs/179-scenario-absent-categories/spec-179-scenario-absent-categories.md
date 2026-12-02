# Spec 179: Zero contribution for absent scenario categories

This specification supersedes Spec 177's requirement that each scenario date
include all four preset asset categories.

- A category absent at a selected date contributes zero to both parties'
  totals, without a warning. Apply this to scenario cards and Word/Excel
  drafts. Do not write inferred zero balances to the case.
- Do not carry balances backward or replace a stored entry's unknown or
  conflicting allocation with zero. Keep existing intake validation and
  optional debt behavior.
