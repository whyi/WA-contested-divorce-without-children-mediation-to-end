# Spec 195: Excel chart Y-axis endpoints

This additive specification amends the timeline-chart axis requirements in
Specs 192 and 193.

- Show dollar labels on the vertical axis. Set the lower bound to zero or the
  lowest negative plotted value, whichever is lower, and the upper bound to
  zero or the highest plotted value, whichever is higher.
- Divide the range into readable intervals that include both endpoints. For an
  all-zero chart, use a $0 to $1 range so the axis remains visible. Include
  proposal markers when determining the bounds.
