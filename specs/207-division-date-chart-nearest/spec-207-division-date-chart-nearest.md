# Spec 207: Division-date chart values

This spec amends Spec 206's chart behavior for unsaved division and current
dates without changing the independently editable values of saved dates.

- Plot an unsaved division date or the current-date endpoint using the nearest
  saved comparison date with a known chart value. Prefer the earlier date when
  distances are equal; preserve unavailable series as unavailable.
- Never show an asset before its known acquisition date. When a later point
  would introduce such an asset, use another eligible comparison point.
- Keep saved date points and case data unchanged. This is a chart display
  approximation; scenario calculations continue to use their selected dates.
- Update the chart when the division date is typed or dragged.
