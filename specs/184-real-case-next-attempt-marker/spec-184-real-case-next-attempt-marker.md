# Spec 184: Real Case Next Attempt Marker

This specification clarifies Spec 79's real-case navigation and amends
Spec 183's plan-limit display: plan limits restrict creation, not the number
of future circles shown.

- Show the current preparation attempt and every saved attempt for the case.
- Before acceptance, show at most one disabled future marker: the next attempt
  when the current ordinal is below the account's plan limit.
- Do not add a future marker at or beyond the plan limit. Preserve previously
  saved attempts beyond that limit, including their navigation and snapshots.
- Accepted timelines continue to show their saved attempts and the Offer
  Accepted step without future markers. Demo navigation is unchanged.
