# Spec 167: Wizard title-owner dropdown and compact dates

This additive specification amends the manual financial-entry UI retained by
Specs 160 and 166. Historical specifications remain unchanged.

- Replace Names on title or account free-text entry with an optional dropdown
  for both assets and debts: Petitioner, Respondent, Joint and Someone else.
  Keep an empty Select if known choice.
- Preserve existing free-text owner values and show them as a selected,
  disabled Previously entered option until the user explicitly replaces or
  clears them. Do not guess which party an existing name represents.
- Save the selected label through the existing owners string field and restore
  it after reload. Do not infer legal shares or change the separate title-status
  field, proposal mapping or other ownership editors.
- Keep Acquisition / transaction date optional, editable and compact like the
  other single-line inputs. Align field contents at the top so a neighboring
  description textarea cannot stretch the date control or displace its label.
  Preserve historical date-provenance guidance and responsive stacking.

Verify desktop, tablet and mobile date geometry for assets and debts, all four
owner choices across save/reload, and legacy-name preservation and replacement.
