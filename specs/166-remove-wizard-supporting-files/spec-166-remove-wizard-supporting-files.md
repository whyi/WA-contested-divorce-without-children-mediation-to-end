# Spec 166: Remove wizard supporting files

This additive specification amends Specs 164 and 165. Remove the Optional
supporting files label, file picker, attachment list and attachment-related help
from each wizard financial entry. The wizard has no file inputs; keep manual
financial fields, case dates and the existing action row.

Do not delete previously stored browser-local attachments or case materials,
or clear existing source references when saving manual changes. Update active
wizard status/help text so it no longer advertises supporting-file controls.
Separate case-file management and explicit draft-clear behavior are unchanged.
