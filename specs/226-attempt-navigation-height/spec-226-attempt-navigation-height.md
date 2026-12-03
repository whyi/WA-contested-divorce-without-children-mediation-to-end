# Spec 226: Attempt Navigation Height

This additive specification supersedes attempt-page progress status placement
and navigation height behavior.

## Objective

Make the attempt progress navigation and the vertical gap before content match
Information gathering.

## Functional requirements

- The attempt progress status belongs in the left case navigation context.
- The attempt status must not add height inside the progress circles container.
- The attempt and Information gathering navigation bars must use the same
  height and divider position at desktop widths.
- The divider-to-content gap must match for Asset Overview and Case
  preparation.
- Preserve the layout on demo, real-case, tablet, and mobile pages.

## Verification

- At desktop, tablet, and mobile widths, the attempt navigation height matches
  the Information gathering navigation height within 1 px.
- The attempt status remains visible under Active or Closed case status.
