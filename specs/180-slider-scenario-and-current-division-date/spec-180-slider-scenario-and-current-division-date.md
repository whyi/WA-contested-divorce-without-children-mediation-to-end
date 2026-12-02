# Spec 180: Slider scenario and current division date

This specification amends Specs 90 and 92: replace the three fixed scenario
choices and latest-date default with the following.

- In real cases, default the End Date (Division Date) to the current local
  calendar date. Preserve the dates and share of saved downloaded or historical
  attempts. Demo dates remain within their fictional timeline.
- Display a single accessible slider for the user's share of the net change,
  ranging from 0% to 100% in 0.01% increments. Initially select 50% and display
  "Even proposed share" over the thumb; update the percentage and both
  illustrative balances while moving it. Do not require a separate selection.
- Apply the chosen share consistently to scenario calculations and Word/Excel
  exports. Round to the nearest cent with ties toward positive infinity.
- Carry known dated balances forward to the selected date, never backward.
  Preserve unknown-allocation checks and the missing-category rules in Spec 179.
  A carried-forward balance is not a new valuation.
