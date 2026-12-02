# Spec 187: Wizard Asset and Attempt Progress

This specification amends Specs 86, 184, and 185:

- Information gathering's Next button remains disabled until there is at
  least one saved asset entry with a category or description. A debt alone
  does not satisfy this requirement. New entries use the existing save
  validation; existing saved entries and imported assets remain intact.
  Existing role, date, and draft-availability requirements remain in effect.
- Real-case navigation shows the current attempt and saved earlier attempts,
  never an uncreated future attempt. Unfinished initial information gathering
  still shows only Information gathering. Accepted timelines retain their
  Offer Accepted step, and existing attempts beyond plan limits remain
  accessible. The fictional demo timeline is unchanged.
- Disabling Next or hiding future circles does not delete or create case data.
