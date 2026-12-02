# Spec 209: Remove file uploads

This additive specification amends Specs 146, 152, 157, 164, 166 and 182
where they require upload controls, file management, or uploading files to
record a mediation response. Historical specifications remain unchanged.

- Remove file upload controls and case-file management from real and demo
  screens. Do not expose server endpoints that accept uploaded case materials,
  proposal attachments, counteroffers, conversion inputs, or templates.
- Legacy document-entry and file-management links lead to the corresponding
  manual case or demo workspace without deleting case data.
- Preserve manual information gathering, editable proposal and counteroffer
  values, attempt snapshots, proposal downloads, delivery confirmation, case
  export, and existing lifecycle and authorization protections. Downloading
  does not deliver a proposal; the user reports delivery to the mediator.
- Delivery confirmation requires the current proposal documents to be
  downloaded, not reuploaded. Counteroffer details are entered manually.
- Do not automatically delete files or derived case data belonging to other
  accounts. Actual deletion is restricted to the explicitly authorized local
  test account; generated proposals and saved financial values are retained.
- Test that multipart upload endpoints and file controls are unavailable,
  that manual flows remain usable, and that delivery confirmation does not
  depend on uploaded attachments.
