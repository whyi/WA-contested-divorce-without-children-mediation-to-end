# Spec 146: Free attachment allowance increased to twenty

This additive specification amends Spec 42's five-attachment Free-tier requirement.
Existing specifications remain unchanged.

Free cases can retain twenty attachments. Paid cases retain the one-hundred-file
allowance and every file remains limited to 2 MiB. Apply the same case-wide limit
to all upload routes and report it through the materials configuration API.
Retries remain idempotent at capacity, overflow is explicit without silent
truncation, and successful file deletion immediately frees a slot.

The local API deployment must load the updated quota module; changing only a
test fixture or frontend label is insufficient. Companion backend Spec 108 and
attachment-limit regressions define the exact twenty/twenty-one boundary.
