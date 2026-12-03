# Washington Divorce Mediation Workspace

A workspace for reviewing property information and preparing settlement proposals for Washington divorce cases without children.

[![Tests](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/actions/workflows/test.yml)
[![Coverage](coverage.svg)](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/actions)
[![Python 3.11+](https://img.shields.io/badge/python-3.11%2B-blue)](https://www.python.org/)
[![MIT License](https://img.shields.io/badge/license-MIT-green)](LICENSE)

[Project board](https://github.com/users/whyi/projects) · [Roadmap](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/milestones) · [Issues](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/issues)

> **Important:** This is an organizational tool, not legal advice. It does not determine legal rights or guarantee an outcome. Use fictional information in tests; do not submit real case information to unverified deployments.

## What it does

New cases open directly in Information gathering (`/onboarding/wizard`), without a
starting-point chooser. Legacy start links and document-intake Back lead to the
same information form without resetting saved work. See
[Spec 152](specs/152-wizard-only-case-entry/spec-152-wizard-only-case-entry.md).
Information gathering does not show the legacy proposal-comparison shortcut.
Petitioner or Respondent is the first question; there is no filing-status
question or Yes/No gate. Date inputs follow the role question directly, with no
petition uploader or section-jump buttons. Enter your role and dates manually.
Marriage and petition filing have no unknown-date checkbox and remain required.
The case-progress circles remain available, but the form has no file inputs.
See [Spec 166](specs/166-remove-wizard-supporting-files/spec-166-remove-wizard-supporting-files.md).

Each Assets and debts entry starts directly with manual fields, without a
source-file upload or drag-and-drop area at the top. Existing source references
and uploaded case materials are preserved; see
[Spec 164](specs/164-remove-wizard-source-upload/spec-164-remove-wizard-source-upload.md).
Enter all values manually. Information gathering contains only Case and dates and Assets
and debts, with no issue/goal, agreement, counteroffer or supporting-file controls.
Previously saved notes, offers, source references and local attachments are preserved.
The form does not call analysis APIs or resume older analyses. See
[Spec 165](specs/165-two-section-wizard-top-entry/spec-165-two-section-wizard-top-entry.md).

Saved intake dates also populate Manage milestone dates. Balance sheets use the
latest known value on or before each selected date, with an explicit carried-from
date, never a future value or invented growth. Later dated edits preserve earlier
observations. See
[Spec 159](specs/159-intake-milestones-and-carried-balances/spec-159-intake-milestones-and-carried-balances.md).

Unfinished information gathering returns to the form with saved answers after signing in or
choosing Your case, but every load and reload starts at the top without
section-scroll or focus jumps. The case-progress circles include Information gathering
before the attempts; only explicit Next finishes intake. Clear saved draft and
Next share one action row. See
[Spec 165](specs/165-two-section-wizard-top-entry/spec-165-two-section-wizard-top-entry.md).

Local-test attempt grants can remain on an account without a case and are
assigned transactionally when its owner creates one. Two granted credits plus
the existing free first finalization allow three attempts; see
[Spec 151](specs/151-account-only-attempt-grants/spec-151-account-only-attempt-grants.md).

Repeated property observations now consolidate locally across documents, including
street-direction/suffix variants and repeated prices across dates. House and
mortgage rows remain separate; original values, dates and quotes stay in the
adjacent evidence panel. Manual edits and historical attempts are preserved.
See [Spec 150](specs/150-cross-document-asset-consolidation/spec-150-cross-document-asset-consolidation.md).

Petition caption names now identify source-named asset owners. Existing analyses
are reused locally; choose your Petitioner/Respondent role once if it was not
saved, then review editable You/Other drafts and the adjacent caption evidence.
Joint shares and legal ownership are not inferred. See
[Spec 149](specs/149-petition-party-owner-mapping/spec-149-petition-party-owner-mapping.md).

- File uploads and Case file management are no longer available. Existing case
  data is not automatically deleted for other accounts.
- Helps users review property facts and compare settlement scenarios.
- Prepares editable proposal documents for users to review.

Legacy document analysis and source evidence remain available for existing data,
but the current information-gathering workflow uses manual entry and does not
offer file upload or start document analysis. AI features are disabled by default
and require explicit configuration and purpose-specific consent. The repository
does not establish provider-side data handling or legal approval.

## Architecture

```mermaid
flowchart LR
    U[Case member] --> W[Web app]
    W --> API[FastAPI]
    API <--> DB[(PostgreSQL)]
    API <--> S3[(S3-compatible storage)]
    API -->|authorized jobs| DB
    DB --> X[Document extraction worker]
    X --> S3
    X --> DB
    DB -. "optional; enabled + consented jobs" .-> AI[AI analysis worker]
    AI --> B[Configured provider: Amazon Bedrock or Anthropic API]
    AI -->|verified suggestions| DB
    DB --> API
```

Local development uses Docker Compose, PostgreSQL, and a local S3-compatible service. AWS ECS/Fargate is the planned deployment direction.

## Project status

Planning and delivery are tracked in [GitHub Projects](https://github.com/users/whyi/projects), with work grouped into repository milestones and linked issues and pull requests.

| Track | Focus | Status |
|---|---|---|
| [v0.2 core implementation](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/milestone/2) | Core workflows, legal/product boundaries, and foundation | In progress |
| [Pre-launch readiness](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/milestone/3) | Usability, security, payments, release checks, and beta readiness | In progress |
| [Owner-only beta / UAT](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/issues/209) | Isolated AWS environment and repeatable synthetic-case testing | In progress |

Recent delivery: [AWS UAT infrastructure](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/pull/216), [guarded test-data reset](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/pull/219), [repeatable UAT suite](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/pull/221), and [operational alarms and runbook](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/pull/222).

Browse work by type: [all open issues](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/issues?q=is%3Aissue+is%3Aopen), [bugs](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/issues?q=is%3Aissue+is%3Aopen+label%3Abug), [enhancements](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/issues?q=is%3Aissue+is%3Aopen+label%3Aenhancement), and [specification work](https://github.com/whyi/WA-contested-divorce-without-children-mediation-to-end/issues?q=is%3Aissue+is%3Aopen+label%3Aspecification).

## Run locally

```sh
docker compose up --build
```

The current Compose configuration publishes the app at `http://192.168.1.17:8001`; API documentation is available at `/docs`.

With the default local-only demo configuration, sign in using username `demo` and password `demo`. These credentials are for the fictional demo only; real case-data APIs remain disabled. Do not provision this demo user in production or enable demo mode on a deployed environment.

For login over the LAN address (including Remote SSH development), use the optional local HTTPS proxy; plain-HTTP LAN connections cannot retain secure authentication cookies:

```sh
mkdir -p .local-tls
openssl req -x509 -newkey rsa:2048 -nodes -days 30 \
  -keyout .local-tls/key.pem -out .local-tls/cert.pem \
  -subj "/CN=192.168.1.17" -addext "subjectAltName=IP:192.168.1.17"
chmod 600 .local-tls/key.pem
docker compose -f docker-compose.yml -f docker-compose.local-https.yml up -d local-https
```

Open `https://192.168.1.17:8443` and accept the self-signed certificate warning only for this local preview, or trust this certificate on your development device. The private key stays in the ignored `.local-tls/` directory. This is not a production TLS setup; do not reuse this certificate for deployment.

### Persistent fictional test account

To test actual case creation and saving, use the separate local-test project rather than enabling case APIs in demo mode. It uses its own PostgreSQL volume and Moto buckets, secure cookies, no AI, and a local-only Mailpit inbox instead of external email delivery. Existing Compose data is not changed. Use fictional data only.

After generating the local TLS certificate above, generate local credentials once (do not regenerate them while retaining the test database):

```sh
umask 077
printf 'AUTH_JWT_SECRET=%s\nAUTH_ENCRYPTION_KEY=%s\n' \
  "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > .local-tls/local-test.env
openssl rand -hex 24 > .local-tls/local-test-password
docker compose -f docker-compose.local-test.yml up -d --build
docker compose -f docker-compose.local-test.yml run --rm seed-account
```

Open `https://192.168.1.17:8444/?auth=login`, accept only the local certificate warning, enter `local-test@example.com`, select Continue, then sign in with the password in `.local-tls/local-test-password`. The same seed also provisions `essential-test@localhost.invalid` and `essential-preview@example.com` with that same password, separate cases, paid/Essential entitlements and five local test credits each. Each one-time grant is explicitly synthetic, not a Stripe payment; rerunning does not refill spent credits or change existing work or passwords. These addresses are fictional test identifiers with verified seeded accounts. The reserved `.invalid` login is accepted only in the isolated local-test database.

For the `https://192.168.1.17:8002` persistent preview environment, use
`essential-preview@example.com` with `essential-preview-test-password`. This
fictional account has its own case and five Essential test credits.
The persistent preview environment also provides `pro-preview@example.com`
with `pro-preview-test-password` and `preview@example.com` with
`preview-test-password`. All three preview accounts use demo intake prefill
for newly created cases.

New email signup uses Verify email beside the address and a five-minute token before account creation. Local verification messages appear at `http://127.0.0.1:8026` on the Docker host; use VS Code port forwarding for remote development. This inbox is deliberately not exposed to the LAN, and messages do not reach real email addresses. Hosted deployments need working SMTP settings.

The compact login/signup entry has no preview copy or account tabs. Continue follows login or signup intent without querying whether an email has an account; the next form can switch between those actions. Google first requires site consent, and declining sends no provider request and creates no account/link. Only Google is supported and it still requires configured OIDC credentials. Email signup requires verified email, both names, password and explicit agreement; it establishes a session and opens Account. Returning sign-ins preserve their case destination. Authenticated navigation includes Log out beside Account, including on signed-in home. The shared accepted page starts higher with no generic section spacer. Terms and Privacy Notice are draft account notices requiring counsel review before launch. See [spec 97](specs/97-email-first-signup-and-logout/spec-97-email-first-signup-and-logout.md).

The account starts with Free entitlement and a single preparation attempt.
Enter case information manually, then review the Asset Overview and prepare a
proposal. The app does not accept uploaded files; legacy document-intake and
file-management links return to the corresponding manual workspace.

Claude's adaptive-thinking metadata is separate from its final answer. The integration reads only final text as analysis results and never saves reasoning metadata as case facts. Unknown/tool content, missing final text, refusals and incomplete responses remain failures.

Word and Excel drafts include the individual saved comparison rows at the
selected comparison date as the itemized proposal. Both party allocations must
be known. The date-range slider and its totals are illustrative only; they do
not override those itemized allocations. Draft downloads do not send a proposal.
Each Excel tab includes a dated net-asset chart and its source table. Start,
division, and itemized proposal dates are marked separately. The scenario tab
explains its calculation, and the itemized tab lists observed dates when saved.
The chart labels only the earliest and latest timeline dates, with space from the
vertical axis. Its legend sits below those dates with a separate gap. The source
table lists every date. The dollar axis labels zero or the lowest negative value
at the bottom and the highest plotted value at the top, with intervals between.
An all-zero chart uses $0 to $1 so the axis remains visible.
See [Spec 182](specs/182-itemized-proposal-counteroffer/spec-182-itemized-proposal-counteroffer.md).
Download a fresh Excel draft to obtain charts fixed for spreadsheet compatibility;
previously downloaded files are not changed.

After both current drafts are downloaded, **I reviewed and sent the final
documents** records mediator delivery and freezes the proposal. For a received
counteroffer, review the original and saved counteroffer side by side, with
ownership, title status, and amounts in the same positions as the editor.
Edit and save each counteroffer row separately from the original proposal.
In the next attempt's asset comparison, saved amounts from the immediately
preceding counteroffer appear next to matching You and Other party amounts,
shown in parentheses and identified in the balance-sheet caption. They do
not change the saved balances or totals.
The Next action does not require counteroffer details. Previously saved notes and attachments
remain stored, although their entry controls are no longer shown here. Older
attempts without itemized proposals show their saved comparison as a reference,
not as a delivered itemized proposal. See
[Spec 182](specs/182-itemized-proposal-counteroffer/spec-182-itemized-proposal-counteroffer.md).

Asset Overview has no extra Snapshot date input, and real/demo screens have no floating attempt banner; the normal attempt navigation remains.
In the case workspace header, the current-attempt message appears directly below **Active case**.
The information-gathering header uses the same left-aligned case status and
progress area, including on narrow screens. See
[Spec 186](specs/186-information-gathering-header-alignment/spec-186-information-gathering-header-alignment.md).
Real-case progress shows the current attempt and saved earlier attempts, never
future placeholders. During unfinished initial information gathering, only that
step is shown. See
[Spec 187](specs/187-wizard-asset-and-attempt-progress/spec-187-wizard-asset-and-attempt-progress.md).
On desktop, Information gathering and Attempts 1–5 appear alongside **Active
case**. Attempt 6 starts the next row directly under Information gathering.
On narrow screens the timeline can wrap earlier.
Return arrows connect wrapped rows, including the Offer Accepted step.
After offer acceptance, **Information gathering** remains available from case
progress for read-only review of the saved case information.
Reopened cases allow editing, adding and removing information from this step,
regardless of the saved response; past negotiation attempts remain read-only.
See [Spec 203](specs/203-reopened-information-gathering-editing/spec-203-reopened-information-gathering-editing.md).
After reopening, a rejected or counteroffer response can continue to a new
attempt within the account's plan limit; existing attempts remain locked.
See [Spec 205](specs/205-reopened-attempt-continuation/spec-205-reopened-attempt-continuation.md).
An accepted offer on that new attempt opens and retains its completion page;
the accepted progress step and case entry point lead back to that page.
See [Spec 208](specs/208-reopened-new-attempt-acceptance/spec-208-reopened-new-attempt-acceptance.md).
The current attempt's asset comparison links to editable information gathering.
For a frozen current attempt, the link explains that its saved snapshot does not
change. See [Spec 204](specs/204-comparison-intake-guidance/spec-204-comparison-intake-guidance.md).
When the case is closed, the same closed-case read-only notice shown on the
other case screens appears above Information gathering's navigation. See
[Spec 197](specs/197-closed-information-gathering-notice/spec-197-closed-information-gathering-notice.md).
Closed-case Information gathering hides its editing buttons and uses a normal
cursor below the case navigation; navigation links remain available. See
[Spec 198](specs/198-closed-information-gathering-controls/spec-198-closed-information-gathering-controls.md).
Its selected Information gathering circle uses the same gray as closed-case
attempts, with an outline to identify the viewed step. See
[Spec 199](specs/199-closed-information-gathering-circle/spec-199-closed-information-gathering-circle.md).
Reopening a closed case opens its latest attempt and removes the previous Offer
Accepted from attempt and file navigation, while retaining the accepted response
and attempt locks. A user can still explicitly open the previous accepted
completion from the response. A newly accepted subsequent attempt shows its own
Offer Accepted step.
See [Spec 201](specs/201-reopened-case-last-attempt/spec-201-reopened-case-last-attempt.md).

Starting-point pages use the document page's large heading and unboxed layout. Guided onboarding begins directly with the wizard's own introduction, without the extra preparation preamble or negotiation navigation; questionnaire saving and optional offer entry remain available.

Wizard completion becomes available after selecting a role, entering marriage
and petition-filing dates, and saving at least one asset. A debt alone does not
satisfy the asset requirement. Clearing required input disables completion
again; partial drafts still autosave. See
[Spec 187](specs/187-wizard-asset-and-attempt-progress/spec-187-wizard-asset-and-attempt-progress.md).

Home's **Your case**, sign-in, and direct entry resume saved case progress without clearing attempts or asset snapshots.

Real case/onboarding and acceptance/rejection pages require a verified active session even when their URLs are entered directly. Logged-out or expired sessions return to `/` before working-page HTML is served; restored browser-history pages also recheck authentication. The homepage, public demos and authentication/recovery endpoints remain available without signing in. See [spec 96](specs/96-working-page-session-gate/spec-96-working-page-session-gate.md).

The current-attempt circle on Asset Overview is noninteractive in real cases and demos. Saved archive circles remain selectable; from an archive, the current circle can return to the working attempt.

Guided intake saves manual answers and preserves completed attempt snapshots.

Real Asset Trend supports clicking or dragging the start/division dates, snapping
to saved dates. Scenario ideas always display the shared three cards: complete
saved endpoint balances produce real-data comparisons; missing values display
Unavailable with disabled options rather than fictional or inferred amounts.

The API and extraction worker share the Moto service's network namespace so storage remains on loopback without relaxing application endpoint validation. Bootstrap applies migrations and initializes the deletion ledger only when missing, using the repository's tombstone-aware initializer. Only the HTTPS proxy is LAN-published; the local mail inbox is bound to host loopback. PostgreSQL case data persists; Moto document objects and Mailpit messages are in-memory and do not survive replacement of those containers. Run subsequent local-test commands with `-f docker-compose.local-test.yml`; use `stop`, not volume deletion, to preserve test cases.

### Direct Anthropic analysis

The legacy document-analysis worker and settlement-scenario ranking can
use the Anthropic Messages API directly, without Bedrock. Set `AI_PROVIDER=anthropic`,
`ANTHROPIC_MODEL_ID=claude-sonnet-5-5`, and inject `ANTHROPIC_API_KEY` into the API
and analysis-worker process environments. An unscoped key also requires
`ANTHROPIC_WORKSPACE_ID`; a workspace-scoped key does not. The integration uses
the existing `httpx` dependency, not a separate SDK. Bedrock remains the default
for existing deployments; no automatic fallback sends data to another provider.

Anthropic document extraction uses `output_config.format` with a JSON schema
derived from the proposal model, rather than relying on JSON-only prompting.
API-unsupported length and numeric bounds are described in the schema and still
enforced locally, together with exact quote/page checks. Invalid or truncated
responses remain failed, retryable jobs; schema diagnostics log only validation
error types, never document text or provider output.

New document analysis groups source-backed assets and liabilities instead of
emitting disconnected contract facts. Every populated financial/date/ownership
field needs verified page/quote evidence. The Asset Overview integration projects
these records into editable comparison rows, retaining original evidence and
manual work. Unknown ownership is never split automatically; a purchase price is
not current equity and proposed financing is not a funded liability. See
[Spec 107](specs/107-document-assets-to-comparison/spec-107-document-assets-to-comparison.md).
Existing flat results need an explicit new analysis to obtain grouped rows;
documents are never silently retransmitted.

The Messages response may include `thinking` or `redacted_thinking` metadata.
Only final `text` blocks are parsed as analysis output; reasoning metadata is
never treated as evidence, logged or saved as proposals. Unknown/tool blocks,
missing final text, refusals and truncated responses still fail explicitly.
Document extraction allows up to 16,384 output tokens, including adaptive
thinking; settlement ranking retains its 8,192-token limit. The limit is a ceiling,
not a requirement to generate that many tokens, and truncated JSON is never saved.

PDF extraction distinguishes encryption metadata from an opening-password
requirement. Files readable with an empty opening password are extracted normally;
the service never requests or guesses a non-empty password. The legacy extraction
retry API uses the existing retry budget and does not start AI processing or change
consent. The current UI no longer offers file-management or recheck controls.

AI still requires `AI_ANALYSIS_ENABLED=true`, an authenticated case and
material access, `AI_ANALYSIS_NOTICE_VERSION`, and non-empty
`AI_ANALYSIS_DATA_HANDLING_NOTICE` and `SETTLEMENT_PLANNING_DATA_HANDLING_NOTICE`.
Use a new notice version and notices describing Anthropic rather than Bedrock.
Do not claim AWS-region-restricted processing, zero retention, or reviewed legal
approval. Existing readiness and provider/counsel review gates remain unchanged.
For an isolated synthetic-data test, state clearly in both notices that provider
handling is not yet verified. Never enable real-data use merely to test connectivity.

Restart/recreate the API and analysis worker after setting their environment.
For Compose, rebuild/recreate `api` and `analysis-worker`; exporting a key in a
terminal does not update an already-running container. Keep secrets out of source
files, screenshots, logs, and `docker compose config` output.

Users must consent separately to document analysis and settlement ranking.
Provider, model, processing-location disclosure, or handling-notice changes
invalidate prior consent before any new provider call. Source quotes/pages and
scenario/fact/authority IDs remain validated; monetary calculations stay on the
server. HTTP errors, timeouts, malformed responses, and truncated output are
explicit failures, not empty successful analyses.

Run the test suite with:

```sh
bash harness/validate.sh
```

## Tech

Python 3.11+, FastAPI, PostgreSQL, S3-compatible object storage, and Docker Compose.

## Project links

- [Deployment notes](deploy/aws/owner-beta/README.md)
- [Owner-only UAT runbook](deploy/aws/owner-beta/uat-runbook.md)
- [Specifications](specs/)
- [License](LICENSE)

## Information gathering

The information form matches the attempt card's 1000px maximum width, responsive alignment,
and navigation-to-card spacing on desktop and mobile.

The card header includes Active case and case-progress circles above a shared divider.

Information gathering has only Case and dates and Assets and debts. It does not show
per-item issue/goal or agreement controls, or a Counteroffer section, and does
not load the counteroffer form. Existing stored notes and offers remain intact.
All answers are manual, with no file inputs or AI analysis. Initial entry and
reload stay at the top; Clear saved draft and Next are on one row. See
[Spec 166](specs/166-remove-wizard-supporting-files/spec-166-remove-wizard-supporting-files.md).

New manual assets and debts are not added until **Save entry** validates the case
role, category (preset or custom), acquisition/transaction date, nonnegative
amount as of that date, and Petitioner, Respondent, or Joint title/account
ownership. Zero is accepted when actually known. Existing records are not
rewritten; debt is optional. Saving a dated entry does not backfill earlier
scenario dates. See
[Spec 178](specs/178-required-manual-finance-fields/spec-178-required-manual-finance-fields.md).

Use Information gathering in the heading, case-progress labels, accessible names,
status messages and account continuation action instead of Guided intake or
wizard wording. Existing routes, storage keys and APIs remain unchanged. See
[Spec 171](specs/171-information-gathering-labels/spec-171-information-gathering-labels.md).

Manual assets and debts from Information gathering appear as individual rows in
the attempt comparison, without requiring document analysis. A dated entry first
appears on its entered date and carries the same value to later milestones until
a newer dated value is saved. Later comparison edits preserve the original
baseline and earlier dates; historical attempts retain their own snapshots.
See
[Spec 172](specs/172-manual-intake-comparison-rows/spec-172-manual-intake-comparison-rows.md).

Comparison editing uses Information gathering fields and title-owner options.
Known sole-party ownership defaults to 100% for that party; Joint defaults to
50:50. Party amounts complement each other, and editing Combined preserves their
current ratio with exact cent rounding. Selected dates include milestone names.
Individual rows show no information icon or metadata beneath their names, while
stored evidence remains intact. Asset trend carries known dated amounts forward
to later milestones and can show Combined without a saved party split. Missing
amounts are not plotted as zero. The chart favors individual rows over category
balances where both exist to avoid double counting. See
[Spec 173](specs/173-consistent-comparison-editing/spec-173-consistent-comparison-editing.md)
and [Spec 176](specs/176-partial-dated-asset-trend/spec-176-partial-dated-asset-trend.md).
The chart lines match the legend in both themes: solid green for You, dashed
amber for Other party, and dotted blue for Combined.
Selecting a milestone keeps that option selected, moves the comparison to
its date, and marks the date on the chart even when no balances are plotted.

Comparison editing uses full-width, responsive field cards. Party allocations
cannot cross zero or exceed the combined amount; signed debts follow the same
magnitude limits. Missing amounts display as zero without inventing confirmed
source values. See
[Spec 174](specs/174-bounded-comparison-editor/spec-174-bounded-comparison-editor.md).

Each balance-sheet row has Edit values in an Actions column after Combined.
Only one row is editable at a time, with its own Save changes and Cancel.
The former shared buttons below the table are removed. Saves preserve every
other asset/debt or category, including categories at the same date. See
[Spec 175](specs/175-row-scoped-comparison-editing/spec-175-row-scoped-comparison-editing.md).
Amount-only intake rows can be saved under their existing display name.
Successful saves are confirmed, and save errors are brought into view without
discarding the draft.
The editing row is highlighted. Its allocation slider adjusts You and Other
party as percentages of the combined amount, with amounts rounded to cents;
direct amount edits remain available. A zero combined amount disables the
slider, and opening an editor does not confirm missing allocations. See
[Spec 181](specs/181-row-allocation-slider/spec-181-row-allocation-slider.md).

Financial-entry date controls stay compact and top-aligned beside descriptions.
Category offers Home equity, Retirement accounts, Cash and savings, Vehicles,
and Custom. Custom shows a free-text field for other categories and preserves
previously saved names, including the former Debt category. The Asset / Debt
sliding toggle sets the type independently of category, amount, and date.
Scenarios and draft downloads use saved category snapshots or dated Information
gathering entries and their saved overrides. A category absent at a selected
date contributes zero for calculation only; no zero balance is saved and no
missing-category warning is shown. Debt is optional; when entered, its signed
allocations are included. Dated values are prefilled from available earlier
entries, never before acquisition. Editing a comparison amount changes only
the selected date. Later changes to an Information gathering amount update the
latest comparison date while preserving earlier dated values.
See [Spec 206](specs/206-independent-dated-comparison-values/spec-206-independent-dated-comparison-values.md).
For an unsaved division-date or current-date chart point, the trend uses the
nearest saved comparison date without changing saved values or scenario
calculations. Equidistant dates prefer the earlier date; assets are not shown
before acquisition. See
[Spec 207](specs/207-division-date-chart-nearest/spec-207-division-date-chart-nearest.md).
Undated entries and unknown or conflicting party allocations still need review.
See [Spec 179](specs/179-scenario-absent-categories/spec-179-scenario-absent-categories.md).
The scenario explanation shows the selected dates' combined net difference and
clarifies that the percentages apply to that change, not total assets; a higher
percentage of a loss leaves the user with less.
The real-case division date defaults to the user's current local date, while a
saved download selection retains its dates and share. One slider adjusts the
user's share from 0% to 100%, in 0.01% increments, with 50% as the initial
selection. Scenario calculations and downloads carry saved balances forward,
not backward; carried-forward values are not new valuations. See
[Spec 180](specs/180-slider-scenario-and-current-division-date/spec-180-slider-scenario-and-current-division-date.md).
Real-case attempt creation is limited by the explicitly assigned account plan:
Free allows 1, Essential 3, and Pro 10 attempts per case. Plan upgrades are
manual; purchasing credits does not change the plan. Existing credits and
historical attempts are retained. The rejected-offer notice shows the remaining
attempts as of the attempt being viewed, using past tense for earlier attempts. The
separate legacy finalization credit
policy remains in place. See
[Spec 190](specs/190-historical-attempt-message-tense/spec-190-historical-attempt-message-tense.md).
Names on title or account offers Petitioner, Respondent, Joint and Someone else;
previously entered names remain intact until explicitly changed. See
[Spec 167](specs/167-wizard-title-owner-dropdown/spec-167-wizard-title-owner-dropdown.md).

In Manage milestone dates, Marriage and Petition filing have no Remove button.
The list always displays all milestones in ascending date order, including after
adding or editing dates and after reload; equal-date entries retain their order.
During editing, their names appear as plain text, not input controls; only their
dates can change. Custom milestones show a red Remove button directly beside
Edit, with both buttons on the same line. See
[Spec 169](specs/169-required-milestone-text-labels/spec-169-required-milestone-text-labels.md).
Cancel discards only that milestone's edit; other open milestone drafts and
their unsaved values remain intact.
When the case is closed, attempts show saved milestone and asset values without
milestone editing, the custom-date entry form, or asset editing controls.
Date navigation remains available. See
[Spec 200](specs/200-closed-attempt-read-only-controls/spec-200-closed-attempt-read-only-controls.md).

The attempt comparison omits the AI document analysis and reviewed facts panel,
including its analysis link, status, fact list and retry control. Existing
comparison data and document-analysis workflows elsewhere remain unchanged. See
[Spec 170](specs/170-remove-attempt-ai-facts-panel/spec-170-remove-attempt-ai-facts-panel.md).
