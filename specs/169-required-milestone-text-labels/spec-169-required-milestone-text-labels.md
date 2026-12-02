# Spec 169: Required milestone names as text, without Remove controls

This additive specification supersedes Spec 168's read-only name inputs and
disabled Remove controls. Historical specifications remain unchanged.

- For Marriage and Petition filing, omit the Remove button entirely rather
  than rendering a disabled or hidden button.
- In Edit mode, render the milestone name as plain text, not an input, textarea
  or content-editable control. Keep the date editable.
- Saving a changed date preserves the existing name and intake key. Preserve
  save/reload behavior and existing attempt read-only protections.
- Other milestones retain their existing name/date editing and removal.

Verify both required milestones have no Remove button in the DOM, render their
names as visible text with only a date input during editing, and retain saved
dates after reload. Verify custom milestone renaming and removal still work.
