# Spec 232: Fixed Demo Attempt Downloads

This additive specification supersedes dynamic demo export behavior for demo
attempt workspaces.

## Objective

Make demo attempt downloads deterministic and independent of edited demo values.

## Functional requirements

- Demo attempt exports provide exactly two fixed documents:
  - `fictional-demo-cr2a-proposal.docx`
  - `fictional-demo-property-schedule.xlsx`
- The fixed files are stored in `src/app/static`.
- Changing dates, party values, scenario shares, or counteroffers does not
  change either downloaded file.
- Demo DOCX and XLSX downloads use GET-only fixed-file routes.
- Demo UI download requests send no case or scenario payload.
- Real-case settlement exports and finalization remain unchanged.

## Verification

- Each fixed route returns only its configured filename.
- Repeated downloads are byte-identical.
