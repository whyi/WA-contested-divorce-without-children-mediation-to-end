# Spec 191: Excel chart compatibility

This additive specification amends the Excel timeline-chart export accompanying
Spec 182.

- Preserve the timeline chart, its source data, and date markers on every Excel
  sheet. Chart series line properties must use mutually exclusive fill settings
  so that marker-only series do not contain both a line color and no-fill.
- Existing downloaded files are unchanged; download a new workbook after the fix.
