# Spec 168: Fixed names for required relationship milestones

This additive specification amends Spec 159's milestone editing behavior.
Historical specifications and saved milestone identities remain unchanged.

- In the attempt's Manage milestone dates, milestones linked to the marriage
  and petition intake keys cannot be removed or renamed.
- Keep Edit available for editable attempts. Display each required milestone's
  name in a read-only input and allow its date to be changed. Saving a date must
  retain its existing name and intake key.
- Continue to allow custom milestone names and dates to be edited and custom
  milestones to be removed. Other relationship milestones are unchanged.
- Preserve existing save/reload behavior, date synchronization, dated balances,
  and read-only protections for closed, historical and finalized attempts.

Verify both required milestones have disabled Remove controls and read-only
names while their date edits survive reload. Verify custom milestone renaming,
date editing and removal still work.
