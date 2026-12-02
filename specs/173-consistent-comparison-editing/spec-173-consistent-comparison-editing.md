# Spec 173: Consistent comparison editing and entered-value trends

This additive specification amends Specs 145, 159, 167 and 172. Preserve all
historical specifications and frozen attempt snapshots.

- Show a selected comparison date as `YYYY-MM-DD (Milestone name)`. Join names
  for shared dates with commas. Ordinary dates have no suffix. Apply the label
  to the visible date, caption and slider accessible value without changing
  underlying dates or navigation.
- Match Information gathering: Type (Asset or Debt), Category, Description,
  optional Acquisition / transaction date, optional Acquisition method,
  Names on title or account, and optional Title status. Asset-only fields stay
  hidden for debts. Use the same options as Information gathering, preserving
  legacy free-text owners until explicitly replaced. Do not expose technical
  asset type, holding status, amount basis or observation-date controls.
- Preserve entered category, description and transaction/acquisition dates.
  Derive the row name from description or category, limiting only that display
  name to 200 characters. Keep internal metadata and original source evidence.
  Comparison saves record observations at the selected date, independently of
  the acquisition/transaction date, without rewriting earlier observations.
- For known sole-party ownership and a known account role, initialize that
  party's allocation to 100%. Joint ownership/title defaults to 50:50, with an
  odd cent assigned to Other party. Unknown or third-party ownership does not
  imply an allocation. Preserve explicit saved allocation overrides.
- Editing You or Other party adjusts the other amount to keep their sum equal
  to Combined. Editing Combined proportionally rescales the current allocation,
  rounding You to the nearest cent (ties away from zero) and assigning the exact
  remainder to Other party. For a zero previous total, use ownership defaults
  or an even split when both previous allocations were known. Keep unknown
  allocations unknown when no default is supported.
- Display debts as negative amounts while storing their source amount as a
  positive magnitude. Validate cents and supported ranges before arithmetic and
  saving; do not silently save an invalid allocation.
- Remove the information/evidence icon and every metadata, provenance or
  carried-value annotation beneath individual asset names. Removing this display
  does not remove saved evidence, source observations or user edits.
- Asset trend and comparison net totals use the same per-date carried-forward
  allocations. Include fully allocated user-entered estimates and negative
  debts, not only legacy category snapshots. Do not invent dates, use future
  observations, count unknown/conflicting/unreviewed values as known, or double
  count mixed category and individual rows. Scenario export eligibility remains
  unchanged.

Verify date labels/navigation, owner defaults and exact odd cents, intake-field
parity, signed debts, complementary edits, proportional scaling, zero totals,
range-error recovery, save/reload/retry, trend rendering, hidden annotations,
preserved original sources and historical-date/attempt isolation.
