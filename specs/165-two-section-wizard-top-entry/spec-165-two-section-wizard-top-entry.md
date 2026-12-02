# Spec 165: Two-section wizard and top-of-page entry

This additive specification amends Specs 156, 160, 163 and 164.

The wizard contains only Case and dates and Assets and debts. Remove all
per-asset/debt issue/goal and agreement controls, including old-note assignment
controls. Remove the Counteroffer section and do not load or embed its form.
Preserve previously saved notes, agreements, offers, values and materials;
removing these controls is not a request to delete stored case data. Keep manual
financial fields, optional browser-local supporting files and case-progress
circles. Counteroffer workflows outside the wizard remain unchanged.

Place Clear saved draft and Next on the same row at desktop, tablet and mobile
widths, preserving confirmation and save/continue behavior.

Every wizard entry and reload starts at vertical scroll position zero, including
returning after login and loading a URL with a section fragment. Do not scroll
or move focus to a saved section. Preserve saved answers and metadata; suppress
browser scroll restoration only for wizard pages. Normal manual scrolling and
editing remain available.
