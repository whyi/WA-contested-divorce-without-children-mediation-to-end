# Spec 189: Viewed-Attempt Remaining Message

This specification amends Spec 188: the rejected-offer remaining-attempt
message uses the ordinal of the attempt being viewed, not the latest attempt
in the case. For Pro, attempt 1 shows 9 more attempts and attempt 2 shows 8.
Clamp the result at zero. Historical attempts remain read-only and the actual
server-enforced account limit is unchanged.
