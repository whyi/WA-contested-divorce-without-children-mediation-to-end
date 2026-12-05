# Spec 231: Counteroffer Choice Flow

- **Status:** Implemented
- **Related specifications:** [Spec 25: Accepted Offer Completion Page](../25-accepted-offer-completion-page/spec-25-accepted-offer-completion-page.md), [Spec 37: Mediator Offer Outcome Workflow](../37-mediator-offer-outcome-workflow/spec-37-mediator-offer-outcome-workflow.md), [Spec 54: Demo Counteroffer Visibility](../54-demo-counteroffer-visibility/spec-54-demo-counteroffer-visibility.md)

## Objective

Selecting `Counteroffer received` must not immediately reveal counteroffer details. It must first show two explicit choices for the authenticated workflow and fictional demo.

## Required Flow

- When `Counteroffer received` is selected, show:
  - Heading: `What would you like to do about the counter offer?`
  - `I'll accept the counter offer`
  - `Enter counteroffer details`
- The existing `Offer from the other party` details panel stays hidden until `Enter counteroffer details` is selected.
- Selecting `I'll accept the counter offer` records acceptance and opens the existing offer-accepted completion workflow.
- The completion page retains its existing content and legal guidance, but its page title becomes `Accepted the counter offer` for this counteroffer-acceptance route.
- Selecting `Enter counteroffer details` reveals the existing itemized counteroffer values and editing controls.
- This behavior applies to authenticated selection workflows, authenticated asset/case workflows, and the public demo.

## Acceptance Criteria

1. Selecting `Counteroffer received` alone does not reveal counteroffer details.
2. Both choice buttons are visible under the requested heading.
3. `I'll accept the counter offer` navigates to the completion page and shows `Accepted the counter offer`.
4. `Enter counteroffer details` reveals the existing counteroffer details and no details are shown before it is selected.
5. Rejection, ordinary offer acceptance, and next-attempt behavior remain unchanged.
