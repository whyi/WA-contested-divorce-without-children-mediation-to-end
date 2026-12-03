# Spec 225: Asset Overview Top Spacing

This additive specification supersedes the attempt-page spacing behavior around
the case progress navigation.

## Objective

Match the gap below the progress navigation divider to the content start on
Information gathering, attempt, and demo attempt pages.

## Functional requirements

- `Asset Overview` must use the case progress navigation's existing bottom
  margin as its only gap to the next content.
- The first `asset-analysis` block must not add a second top margin beneath
  `#case-assets-view`.
- The spacing rule applies to demo and real attempt workspaces.
- Desktop, tablet, and mobile layouts must preserve the same divider-to-content
  relationship.

## Verification

- The wizard's `Case preparation` eyebrow and attempt's first `Asset Overview`
  eyebrow have the same distance below their progress navigation divider.
