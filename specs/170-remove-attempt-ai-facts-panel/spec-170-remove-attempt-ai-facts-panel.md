# Spec 170: Remove the attempt AI reviewed-facts panel

This additive specification amends the comparison-page presentation associated
with Spec 145. Historical specifications remain unchanged.

- Remove the entire AI document analysis and reviewed facts panel from the
  attempt comparison, including its heading, explanation, analysis link,
  processing/status text, reviewed-fact list and retry button.
- Remove the panel renderer and its load invocation. Do not fetch profile facts
  solely to populate the removed panel when entering or reloading a comparison.
- Preserve saved facts and document-derived comparison rows, evidence controls,
  manual balances, milestone editing, scenarios and document-analysis workflows
  elsewhere. Do not delete case data or remove backend analysis functionality.

Verify the panel and its controls are absent after entry and reload, no
panel-only fact request is made, and comparison editing and evidence still work.
