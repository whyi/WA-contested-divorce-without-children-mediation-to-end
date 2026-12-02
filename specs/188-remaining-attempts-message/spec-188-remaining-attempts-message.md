# Spec 188: Remaining Attempts Message

This specification amends the rejected-offer plan-limit copy in Specs 102 and
183. Show the plan's total and the remaining number of attempts, calculated as
the plan limit minus the latest case attempt ordinal and never less than zero.
Use singular wording for one remaining attempt. Historical, closed, and
otherwise read-only views do not imply that the plan limit has been reached
when unused attempts remain. Attempt creation and read-only rules are
unchanged.
