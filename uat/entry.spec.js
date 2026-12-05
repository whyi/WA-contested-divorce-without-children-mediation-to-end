import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

const origin = "https://casework-regression.invalid";
const html = readFileSync(new URL("../src/app/static/index.html", import.meta.url), "utf8");
const caseId = "00000000-0000-4000-8000-000000000071";
const homepageImageNames = [
  "information-gathering",
  "attempt-1",
  "counteroffer",
  "word-preview",
  "excel-preview",
  "attempt-2",
  "accepted-choice",
  "offer-accepted",
];
const homepageImages = new Map(
  homepageImageNames.flatMap(name => [
    [`/homepage-preview/${name}.png`, readFileSync(new URL(`../src/app/static/homepage-preview-${name}.png`, import.meta.url))],
    [`/homepage-preview/${name}-light.png`, readFileSync(new URL(`../src/app/static/homepage-preview-${name}-light.png`, import.meta.url))],
    [`/homepage-preview/${name}-dark.png`, readFileSync(new URL(`../src/app/static/homepage-preview-${name}-dark.png`, import.meta.url))],
  ]),
);
const closedAt = "2026-10-25T18:30:00Z";
const eligibleCounterofferNotes = "N".repeat(150);
const workspace = {
  case: {
    id: caseId, status: "draft", metadata_json: { case_title: "Synthetic regression case" },
    closed_at: null, closed_reason: null, attempts_locked_at: null,
    property_assets: [], relationship_milestones: {}, asset_liability_inventory: {},
  },
  intake: { finances: [], dates: {} },
  attempts: [],
  documents: [],
  asset_overview: { revision: 0, overview: { snapshots: [], milestones: [] } },
};

function documentAssetRows() {
  const asset = {
    kind:"asset", asset_type:"house", name:"Fictional home", identity:"100 Fictional Lane",
    amount_cents:50000000, amount_basis:"purchase_price", as_of_date:null, ownership:null,
    holding_status:"unknown", explanation:"The agreement states the purchase price, not current equity.",
    uncertainty:"Closing and ownership are not established.",
    evidence:[{ field:"identity", source_quote:"Property: 100 Fictional Lane.",
      source_page_number:1 }, { field:"amount", source_quote:"Purchase price: $500,000.",
      source_page_number:2 }],
  };
  return [asset, { ...asset, kind:"liability", asset_type:"mortgage", name:"Fictional mortgage",
    amount_cents:35000000, amount_basis:"balance" }].map((item, index) => ({
    ...item, id:`00000000-0000-4000-8000-00000000009${index}`,
    you_cents:null, other_cents:null, conflict:false, user_edited:false,
    sources:[{ document_id:caseId, source_sha256:"a".repeat(64), asset:structuredClone(item) }],
  }));
}

test("demo counteroffer received matches itemized production editing", async ({ page }) => {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height:900 });
    const fixture = await installFixtures(page);
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));
    await page.goto(`${origin}/demo/start?source=demo1`);
    await page.locator("#wizard-finish").click();
    await page.locator("#settlement-demo-mark-sent").click();
    await page.locator('#settlement-demo-response-files input[value="counteroffer"]').check();
    await expect(page.locator("#settlement-demo-counteroffer-choice")).toBeVisible();
    await expect(page.locator("#settlement-demo-counteroffer-panel")).toBeHidden();
    await page.locator("#settlement-demo-counteroffer-details").click();
    const panel = page.locator("#settlement-demo-counteroffer-panel");
    await expect(panel).toBeVisible();
    if (pageErrors.length) throw new Error(pageErrors.join("\n"));
    const home = panel.getByRole("region", { name:"Home equity counter offer" });
    await expect(home).toBeVisible();
    await expect(home.getByRole("table", { name:"Home equity offer amounts" })).toBeVisible();
    await expect(home.getByText("No counter offer saved")).toBeVisible();
    await home.getByRole("button", { name:"Enter the counter offer details" }).click();
    await home.getByLabel("Home equity — Counter offer — Names on title or account")
      .selectOption("Respondent");
    await home.getByLabel("Home equity — Counter offer — Title status")
      .selectOption("individual");
    await home.getByLabel("Home equity — Counter offer — Combined", { exact:true }).fill("400000");
    await home.getByRole("button", { name:"Save changes" }).click();
    await expect(panel.locator("#settlement-demo-counteroffer-edit-status"))
      .toHaveText("Counter offer changes saved.");
    await expect(home.getByText("Respondent", { exact:true })).toBeVisible();
    await expect(home.getByText("Individually titled", { exact:true })).toBeVisible();
    await page.reload();
    await expect(page.locator("#settlement-demo-counteroffer-choice")).toBeVisible();
    await page.locator("#settlement-demo-counteroffer-accept").click();
    await expect(page).toHaveURL(/\/demo\/settlement-completion\?.*counteroffer=1/);
    await expect(page.locator("#settlement-completion-title")).toHaveText("Accepted the counter offer");
    fixture.verify();
  }
});

test("guided demo starts with information gathering", async ({ page }) => {
  const fixture = await installFixtures(page);
  await page.goto(`${origin}/demo/start?source=demo1`);
  await expect(page).toHaveURL(/\/demo\/wizard\?source=demo1&demo_case_id=/);
  await expect(page.locator("#wizard-demo")).toBeVisible();
  await expect(page.locator("#demo2-entry")).toHaveCount(0);
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await expect(page.locator("#wizard-finish")).toBeEnabled();
  await page.locator("#wizard-finish").click();
  await expect(page).toHaveURL(/\/demo\?source=demo1&demo_case_id=/);
  for (const [index, share] of [65, 60, 57, 55].entries()) {
    await expect(page.locator('#settlement-scenario-results input[type="range"]')).toHaveValue(String(share * 100));
    await page.locator("#settlement-demo-mark-sent").click();
    const outcome = index < 3 ? "counteroffer" : "accepted";
    await page.locator(`#settlement-demo-response-files input[value="${outcome}"]`).check();
    await expect(page.locator(`#settlement-demo-response-files input[value="${outcome}"]`)).toBeChecked();
    if (index < 3) await page.locator("#settlement-demo-add-counteroffer").click();
    else await page.locator("#settlement-demo-response-next").click();
  }
  await expect(page).toHaveURL(/\/demo\/settlement-completion/);
  await page.getByRole("button", { name: "Information gathering", exact: true }).click();
  await expect(page).toHaveURL(/\/demo\/wizard\?source=demo1&demo_case_id=/);
  await expect(page.getByRole("button", { name: "Offer Accepted", exact: true })).toBeVisible();
  fixture.verify();
});

test("demo response Next transitions reset the viewport to the top", async ({ page }) => {
  const fixture = await installFixtures(page);
  await page.setViewportSize({ width: 390, height: 900 });

  await page.goto(`${origin}/demo/start?source=demo1`);
  await page.locator("#wizard-finish").click();
  await page.locator("#settlement-demo-mark-sent").click();
  await page.locator("#settlement-demo-response-files").evaluate(element => element.scrollIntoView({ block:"end" }));
  await page.locator('#settlement-demo-response-files input[value="counteroffer"]').check();
  await page.locator("#settlement-demo-add-counteroffer").click();
  await expect(page).toHaveURL(/\/demo\?source=demo1&demo_case_id=/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

  await page.locator("#settlement-demo-mark-sent").click();
  await page.locator("#settlement-demo-response-files").evaluate(element => element.scrollIntoView({ block:"end" }));
  await page.locator('#settlement-demo-response-files input[value="rejected"]').check();
  await page.locator("#settlement-demo-next-attempt").click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

  await page.locator("#settlement-demo-mark-sent").click();
  await page.locator("#settlement-demo-response-files").evaluate(element => element.scrollIntoView({ block:"end" }));
  await page.locator('#settlement-demo-response-files input[value="accepted"]').check();
  await page.locator("#settlement-demo-response-next").click();
  await expect(page).toHaveURL(/\/demo\/settlement-completion\?source=demo1&demo_case_id=/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  fixture.verify();
});

const missingWizardAttempt = {
  status: "needs_information",
  attempt_exists: false,
  needs: ["A separation date."],
  report: null,
};

async function installFixtures(page, { mode = null, hasCase = true, authenticated = false, dashboardStatus = 200, dashboardDelay = 0, loginStatus = 200, loginResponse = null, workspaceStarted = false, intake = {}, wizardAttempt = missingWizardAttempt, extraReads = {}, mutationHandler = null, previewMembershipLock = false } = {}) {
  let signedIn = authenticated;
  const unexpected = [];
  const requests = [];
  const scriptErrors = [];
  const nativeDialogs = [];
  page.on("pageerror", (error) => scriptErrors.push(error.message));
  page.on("dialog", (dialog) => {
    nativeDialogs.push(`${dialog.type()}: ${dialog.message()}`);
    void dialog.dismiss();
  });
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) {
      await route.abort("blockedbyclient");
      return;
    }
    const path = url.pathname;
    requests.push(`${request.method()} ${path}`);
    if (request.isNavigationRequest()) {
      let responseHtml = signedIn
        ? html
          .replace('<html lang="en">', '<html lang="en" data-header-session="verified">')
          .replace('id="account-tools-link" href="/?view=account" hidden', 'id="account-tools-link" href="/?view=account"')
          .replace('id="your-case-entry" href="/?view=case" hidden', 'id="your-case-entry" href="/?view=case"')
          .replace('id="logout-button" type="button" hidden', 'id="logout-button" type="button"')
          .replace('id="login-entry" href="/?auth=login"', 'id="login-entry" href="/?auth=login" hidden')
        : html;
      if (previewMembershipLock) {
        responseHtml = responseHtml.replace(
          '<html lang="en"',
          '<html lang="en" data-preview-membership-lock="true"',
        );
      }
      if (!signedIn && path.startsWith("/demo/")) {
        responseHtml = responseHtml
          .replace('<html lang="en">', '<html lang="en" data-header-signed-out="true">')
          .replace('id="account-entry" href="/?auth=signup" hidden', 'id="account-entry" href="/?auth=signup"');
      }
      await route.fulfill({ contentType: "text/html", body: responseHtml });
      return;
    }
    if (request.method() === "GET" && homepageImages.has(path)) {
      await route.fulfill({ contentType: "image/png", body: homepageImages.get(path) });
      return;
    }
    let status = 200;
    let body;
    if (path === "/api/auth/login" && request.method() === "POST") {
      if (loginResponse) {
        await route.fulfill(loginResponse);
        return;
      }
      status = loginStatus;
      signedIn = status === 200;
      body = signedIn ? { mfa_required: false } : { detail: "Invalid email or password." };
    } else if (path === `/cases/${caseId}/workspace-entry` && request.method() === "POST") {
      if (request.postDataJSON()?.screen !== "wizard") workspaceStarted = true;
      body = { workspace_started: workspaceStarted };
    } else if (path === "/cases" && request.method() === "POST" && !mutationHandler) {
      expect(request.postDataJSON()).toEqual({ workflow_mode:"wizard" });
      hasCase = true;
      mode = "wizard";
      status = 201;
      body = { id:caseId };
    } else if (request.method() !== "GET" && mutationHandler) {
      const result = await mutationHandler(request);
      if (!result) {
        unexpected.push(`${request.method()} ${path}`);
        await route.abort("blockedbyclient");
        return;
      }
      await route.fulfill({ status: result.status || 200, headers: result.headers, contentType: result.contentType || "application/json", body: typeof result.body === "string" ? result.body : JSON.stringify(result.body) });
      return;
    } else if (request.method() !== "GET") {
      unexpected.push(`${request.method()} ${path}`);
      await route.abort("blockedbyclient");
      return;
    } else if (path === "/demo/exports/docx") {
      await route.fulfill({
        status: 200,
        contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        body: Buffer.from("fixed-demo-docx"),
        headers: { "Content-Disposition": 'attachment; filename="fictional-demo-cr2a-proposal.docx"' },
      });
      return;
    } else if (path === "/demo/exports/xlsx") {
      await route.fulfill({
        status: 200,
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        body: Buffer.from("fixed-demo-xlsx"),
        headers: { "Content-Disposition": 'attachment; filename="fictional-demo-property-schedule.xlsx"' },
      });
      return;
    } else if (path === "/api/v1/dashboard/status") {
      if (dashboardDelay) await new Promise(resolve => setTimeout(resolve, dashboardDelay));
      status = signedIn ? dashboardStatus : 401;
      body = status === 200 ? {
        data: {
          has_cases: hasCase,
          case_count: hasCase ? 1 : 0,
          active_case_count: hasCase ? 1 : 0,
          cases: hasCase ? [{ id: caseId, title: "Synthetic regression case", workflow_mode: mode, workspace_started: workspaceStarted }] : [],
        },
      } : { detail: status === 401 ? "Sign in required." : "Regression service unavailable." };
    } else {
      const fixtures = {
        [`/cases/${caseId}/workspace`]: { ...workspace, intake: { ...workspace.intake, ...intake } },
        "/api/auth/providers": { google: false },
        "/api/auth/account": {
          email: "synthetic@example.invalid",
          first_name: "Synthetic",
          last_name: "User",
          attempt_plan: "free",
          attempts_used: 0,
          attempt_limit: 1,
          attempts_remaining: 1,
        },
        "/api/v1/closed-cases": { cases: [] },
        "/api/v1/support/config": { contact_url: null, preview_membership_lock: previewMembershipLock },
        "/api/billing/packages": { packages: [] },
        "/api/billing/account/entitlement": { status: "free" },
        [`/api/billing/cases/${caseId}/purchases`]: { purchases: [] },
        [`/cases/${caseId}/settlement-planning`]: { consented: false, profile_revision: 0, settlement_revision: 0 },
        [`/cases/${caseId}/profile-facts`]: { profile_revision:0, facts: [] },
        [`/cases/${caseId}/analysis/options`]: {
          disclosure: { available:false, provider:null, model_id:null, region:null,
            notice_version:null, purpose:"Extract candidate facts.", data_sent:"Selected extracted text.",
            data_handling_notice:null },
          documents:[],
        },
        [`/cases/${caseId}/settlement-planning/ledger-events`]: [],
        [`/cases/${caseId}/settlement-planning/document-credits`]: {
          remaining: 1, free_first_finalization_available: true,
        },
        [`/cases/${caseId}/settlement-planning/disclosure`]: {
          available: false, provider: "disabled", data_sent: "No AI configured.",
        },
        [`/cases/${caseId}/settlement-planning/offer-responses`]: [],
        [`/cases/${caseId}/wizard-intake`]: { revision: 1, draft: intake },
        [`/cases/${caseId}/existing-offer`]: { exists: false, notes: null, document_ids: [], documents: [], assets: [], asset_terms: [] },
        [`/cases/${caseId}/onboarding-state`]: { workflow_mode: mode, has_work: false, reset_pending: false },
        [`/cases/${caseId}/wizard-attempt`]: wizardAttempt,
        ...extraReads,
      };
      if (path.startsWith("/api/v1/materials/config")) {
        body = { import_enabled: true, max_upload_bytes: 10485760, supported_extensions: [".pdf", ".docx"], max_attachments: 20, attachment_count: 0, max_pdf_pages: 200 };
        await route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
        return;
      }
      if (/\/asset-mediation\/\d+$/.test(path) && !Object.hasOwn(fixtures, path)) {
        const ordinal = Number(path.split("/").at(-1));
        body = { revision:0, attempt_ordinal:ordinal, attempt_limit:1, sent:false,
          outcome:null, notes:"", document_ids:[], sent_filenames:[], selection:null,
          downloaded_formats:[], stopped:false, completed:false, accepted_document_ids:[] };
        await route.fulfill({ contentType:"application/json", body:JSON.stringify(body) });
        return;
      }
      if (/^\/cases\/[^/]+\/permanent-deletion$/.test(path) && !Object.hasOwn(fixtures, path)) {
        body = {
          plan: "essential",
          attempts_used: 2,
          attempt_limit: 3,
          attempts_remaining: 1,
          case_attempts_used: 1,
          attempts_remaining_after_deletion: 1,
        };
        await route.fulfill({ contentType:"application/json", body:JSON.stringify(body) });
        return;
      }
      if (!Object.hasOwn(fixtures, path)) {
        unexpected.push(`${request.method()} ${path}`);
        await route.abort("blockedbyclient");
        return;
      }
      body = fixtures[path];
      if (path === "/api/billing/account/entitlement" && !body.plan) {
        body = { ...body, plan:body.status === "paid" ? "essential" : "free",
          attempt_limit:body.status === "paid" ? 3 : 1 };
      }
    }
    await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  });
  return {
    requests,
    signIn: () => { signedIn = true; },
    signOut: () => { signedIn = false; },
    setHasCase: value => { hasCase = value; },
    verify: () => {
      expect(unexpected, "Unexpected API requests must not be silently mocked").toEqual([]);
      expect(scriptErrors, "Full application script must execute without errors").toEqual([]);
      expect(nativeDialogs, "Application flows must never show browser-native dialogs").toEqual([]);
    },
  };
}

async function signIn(page) {
  await page.goto(origin);
  await page.locator("#login-entry").click();
  await page.locator("#entry-email").fill("synthetic@example.invalid");
  await page.locator("#email-entry-form button[type=submit]").click();
  await page.locator("#login-password").fill("synthetic-password-not-a-secret");
  await page.locator("#login-form button[type=submit]").click();
}

test("sign-in reports a retryable service error for a non-JSON response", async ({ page }) => {
  const fixture = await installFixtures(page, {
    loginResponse: { status: 500, contentType: "text/plain", body: "Internal Server Error" },
  });
  await signIn(page);
  await expect(page.locator("#account-status")).toHaveText("The service could not complete this request. Please try again.");
  await expect(page.locator("#account-status")).toHaveAttribute("data-kind", "error");
  await expect(page.locator('#login-form button[type="submit"]')).toBeEnabled();
  fixture.verify();
});

test("homepage carousel supports direct navigation and pauses for reduced motion", async ({ page }) => {
  const fixture = await installFixtures(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await page.goto(origin);
  await page.getByRole("combobox", { name: "Theme" }).selectOption({ label: "Light" });
  const image = page.locator("#homepage-product-screenshot");
  await expect(image).toHaveAttribute("src", "/homepage-preview/information-gathering-light.png");
  await expect(page.getByRole("button", { name: "Play slideshow" })).toBeVisible();
  await page.clock.fastForward(13000);
  await expect(image).toHaveAttribute("src", "/homepage-preview/information-gathering-light.png");
  await page.getByRole("button", { name: "Show slide 4: Word draft preview" }).click();
  await expect(image).toHaveAttribute("src", "/homepage-preview/word-preview-light.png");
  await page.getByRole("button", { name: "Previous screenshot" }).click();
  await expect(image).toHaveAttribute("src", "/homepage-preview/counteroffer-light.png");
  await page.getByRole("button", { name: "Show slide 5: Excel schedule preview" }).click();
  await expect(image).toHaveAttribute("src", "/homepage-preview/excel-preview-light.png");
  await page.getByRole("combobox", { name: "Theme" }).selectOption({ label: "Dark" });
  await expect(image).toHaveAttribute("src", "/homepage-preview/excel-preview-dark.png");
  await page.getByRole("button", { name: "Show slide 8: Offer accepted" }).click();
  await expect(image).toHaveAttribute("src", "/homepage-preview/offer-accepted-dark.png");
  fixture.verify();
});

async function expectButtonOnlyCloseDialog(page) {
  const dialog = page.locator("#app-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("#app-dialog-title")).toHaveText("Close your case?");
  await expect(dialog.locator("#app-dialog-description")).toHaveText(
    "Close this Casework case? Every negotiation attempt will become permanently read-only, even if you later reopen the case. Your case data is not deleted; you can reopen it for review and export. This does not resolve your divorce case, file documents, or change its legal status.",
  );
  await expect(dialog.locator("#app-dialog-input-wrap")).toBeHidden();
  await expect(dialog.locator("#app-dialog-copy-wrap")).toBeHidden();
  await expect(dialog.locator("input:visible, textarea:visible, select:visible")).toHaveCount(0);
  await expect(dialog.getByRole("button")).toHaveText(["Cancel", /Close/i]);
}

test.describe("Account entry does not flash the homepage", () => {
  for (const width of [1280, 390, 320]) {
    test(`pending session, repeat click, and reload at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.context().addCookies([{ name: "auth_csrf", value: "synthetic-account-hint", url: origin }]);
      const fixture = await installFixtures(page, { authenticated: true, hasCase: false });
      await page.goto(`${origin}/pricing`);
      await expect(page.locator("body")).not.toHaveAttribute("data-navigation-pending");
      let release;
      let pending = new Promise((resolve) => { release = resolve; });
      await page.route("**/api/v1/dashboard/status", async (route) => {
        await pending;
        await route.fallback();
      });
      try {
        await page.locator("#account-tools-link").click();
        await expect(page).toHaveURL(`${origin}/?view=account`);
        await expect(page.locator(".hero")).toBeHidden();
        await expect(page.locator("#dashboard-loading")).toBeVisible();
        await expect(page.locator("#account-tools-link")).toBeVisible();
        release();
        await expect(page.locator("#account-profile")).toBeVisible();
        const requestCount = fixture.requests.length;
        await page.locator("#account-tools-link").click();
        await expect(page.locator("#account-profile")).toBeVisible();
        expect(fixture.requests).toHaveLength(requestCount);
        pending = new Promise((resolve) => { release = resolve; });
        await page.reload();
        await expect(page.locator(".hero")).toBeHidden();
        await expect(page.locator("#dashboard-loading")).toBeVisible();
        release();
        await expect(page.locator("#account-profile")).toBeVisible();
      } finally {
        release();
      }
      fixture.verify();
    });
  }

  for (const status of [401, 503]) {
    test(`Account session ${status} leaves no hidden-content gate`, async ({ page }) => {
      const fixture = await installFixtures(page, { authenticated: true, dashboardStatus: status });
      await page.goto(`${origin}/?view=account`);
      await expect(page.locator("html")).not.toHaveAttribute("data-session-checking");
      if (status === 401) await expect(page.locator(".hero")).toBeVisible();
      else {
        await expect(page.locator("#dashboard-error")).toBeVisible();
        await expect(page.locator(".hero")).toBeHidden();
      }
      fixture.verify();
    });
  }
});

test("top navigation controls change color on hover without changing the pointer cursor", async ({ page }) => {
  const fixture = await installFixtures(page);
  await page.goto(origin);

  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ["light", "dark"]) {
      await page.locator("#theme-select").selectOption(theme);

      const controls = [
        page.locator("#brand-link"),
        page.locator("#theme-select"),
        page.locator("#pricing-entry"),
        page.locator("#login-entry"),
        page.locator("#account-entry"),
      ];

      for (const control of controls) {
        await expect(control).toBeVisible();
        const before = await control.evaluate(el => {
          const target = el.id === "brand-link" ? el.querySelector(".brand-mark") : el;
          const style = getComputedStyle(target);
          return {
            background: style.backgroundColor,
            color: style.color,
            border: style.borderColor,
          };
        });
        await control.hover();
        await page.waitForTimeout(220);
        await expect(control).toHaveCSS("cursor", "pointer");
        const after = await control.evaluate(el => {
          const target = el.id === "brand-link" ? el.querySelector(".brand-mark") : el;
          const style = getComputedStyle(target);
          return {
            background: style.backgroundColor,
            color: style.color,
            border: style.borderColor,
          };
        });
        expect(after).not.toEqual(before);
      }
    }
  }

  fixture.verify();
});

test("attempt navigation highlights only the circle on hover", async ({ page }) => {
  const fixture = await installFixtures(page);
  await page.goto(`${origin}/demo/start?source=demo1`);
  await page.locator("#wizard-finish").click();

  const attemptButton = page.locator("#demo-attempt-progress-list button").first();
  const circle = attemptButton.locator(".demo-attempt-circle");
  await expect(attemptButton).toBeEnabled();
  await expect(attemptButton).toBeVisible();

  const before = await circle.evaluate(element => {
    const style = getComputedStyle(element);
    return { background: style.backgroundColor, border: style.borderColor };
  });
  await attemptButton.hover();
  await page.waitForTimeout(220);
  const after = await circle.evaluate(element => {
    const style = getComputedStyle(element);
    return { background: style.backgroundColor, border: style.borderColor };
  });

  await expect(attemptButton).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  expect(after.background).not.toBe(before.background);
  expect(after.border).not.toBe(before.border);
  fixture.verify();
});

test("public landing contains only supported sections and working local links", async ({ page }) => {
  const fixture = await installFixtures(page);
  await page.goto(origin);
  await expect(page.locator("#account-entry")).toBeVisible();
  await expect(page.locator("#account-entry")).toHaveAccessibleName("Get started");
  for (const width of [1280, 800, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator("#theme-select"), `${width}px: theme selector`).toBeVisible();
    await expect(page.locator("#theme-select"), `${width}px: theme selector accessible name`).toHaveAccessibleName("Theme");
  }
  expect(await page.locator("main > section").evaluateAll((sections) =>
    sections.map((section) => section.id || section.className)
  )).toEqual([
    "wizard-demo", "hero", "pricing-page", "homepage-expectations",
    "account", "account-dashboard", "closing",
    "settlement-completion-page", "rejection-completion-page",
  ]);
  for (const link of await page.locator('a[href^="#"]').all()) {
    const href = await link.getAttribute("href");
    if (href.length > 1) await expect(page.locator(href)).toHaveCount(1);
  }
  fixture.verify();
});

test.describe("logo always opens the homepage", () => {
  for (const authenticated of [false, true]) {
    for (const path of ["/pricing", "/?view=account", `/onboarding/upload?case_id=${caseId}`, "/demo/start?source=demo1"]) {
      test(`${authenticated ? "signed-in" : "signed-out"} logo from ${path} before session verification`, async ({ page }) => {
        const fixture = await installFixtures(page, { authenticated, hasCase: false });
        let release;
        const pending = new Promise((resolve) => { release = resolve; });
        let held = false;
        await page.route("**/api/v1/dashboard/status", async (route) => {
          if (!held) {
            held = true;
            await pending;
          }
          await route.fallback();
        });
        try {
          await page.goto(`${origin}${path}`);
          const logo = page.getByRole("link", { name: "Casework home", exact: true });
          await expect(logo).toHaveAttribute("href", "/?view=home");
          await logo.click();
          await expect(page).toHaveURL(`${origin}/?view=home`);
        } finally {
          release();
        }
        await expect(page.locator(".hero")).toBeVisible();
        if (authenticated) await expect(page.locator("body")).toHaveClass(/signed-in-home/);
        else await expect(page.locator("#account-entry")).toBeVisible();
        await expect(page.locator("#case-create-page")).toBeHidden();
        await expect(page.locator("#account-profile")).toBeHidden();
        fixture.verify();
      });
    }
  }
});

test("dedicated pricing page shows one-time tiers and inert buy buttons", async ({ page }) => {
  const fixture = await installFixtures(page);
  await page.goto(origin);
  await expect(page.locator("#pricing-entry")).toBeVisible();
  await page.locator("#pricing-entry").click();
  await expect(page).toHaveURL(`${origin}/pricing`);
  await expect(page).toHaveTitle("Pricing | Casework");
  await expect(page.locator("#pricing-page")).toBeVisible();
  await expect(page.locator("#account-entry")).toBeVisible();
  await expect(page.locator("#hero-title")).toBeHidden();
  await expect(page.locator("#pricing-page")).toContainText("1 attempt");
  await expect(page.locator("#pricing-page")).toContainText("$5");
  await expect(page.locator("#pricing-page")).toContainText("Up to 3 attempts");
  await expect(page.locator("#pricing-page")).toContainText("$10");
  await expect(page.locator("#pricing-page")).toContainText("Up to 10 attempts");
  await expect(page.locator("#essential-buy-now")).toHaveAttribute("href", "#");
  await expect(page.locator("#pro-buy-now")).toHaveAttribute("href", "#");
  await expect(page.locator("#pricing-page")).toContainText("No subscriptions");
  await expect(page.locator("#pricing-page")).toContainText("Need more than 10 attempts? Contact us");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("#pricing-page")).toBeVisible();
  await expect(page.locator("#essential-buy-now")).toBeVisible();
  fixture.verify();
});

test.describe("signed-out public header navigation stays stable", () => {
  test("keeps the header geometry through Pricing and authentication navigation", async ({ page }) => {
    const fixture = await installFixtures(page);
    await page.setViewportSize({ width: 390, height: 844 });
    let dashboardGate = null;
    await page.route("**/api/v1/dashboard/status", async (route) => {
      const currentGate = dashboardGate;
      if (currentGate) await currentGate.promise;
      await route.fallback();
    });
    const holdDashboard = () => {
      let release;
      const gate = { promise: new Promise((resolve) => { release = resolve; }), release: null };
      gate.release = release;
      dashboardGate = gate;
      return () => {
        if (dashboardGate === gate) dashboardGate = null;
        gate.release();
      };
    };
    const geometry = () => page.locator(
      "#theme-select, #pricing-entry, #login-entry, #account-entry",
    ).evaluateAll((controls) => controls.map((control) => {
      const { x, y, width, height } = control.getBoundingClientRect();
      return { id: control.id, x, y, width, height };
    }));

    let releaseDashboard = holdDashboard();
    await page.goto(`${origin}/pricing`);
    await expect(page.locator("#account-entry")).toBeHidden();
    const pendingGeometry = await geometry();
    releaseDashboard();
    await expect(page.locator("#account-entry")).toBeVisible();
    const stableGeometry = await geometry();
    expect(stableGeometry).toEqual(pendingGeometry);

    for (const [selector, destination] of [
      ["#login-entry", "/?auth=login"],
      ["#account-entry", "/?auth=signup"],
      ["#brand-link", "/?view=home"],
      ["#pricing-entry", "/pricing"],
    ]) {
      releaseDashboard = holdDashboard();
      const dashboardResponse = page.waitForResponse((response) =>
        response.url().endsWith("/api/v1/dashboard/status"));
      await page.locator(selector).click();
      await expect(page).toHaveURL(`${origin}${destination}`);
      await expect(page.locator("#account-entry")).toBeVisible();
      expect(await geometry()).toEqual(stableGeometry);
      releaseDashboard();
      await dashboardResponse;
    }
    fixture.verify();
  });

  for (const width of [1280, 390]) {
    test(`keeps stable geometry across all public route pairs at ${width}px`, async ({ page }) => {
      const fixture = await installFixtures(page);
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      let dashboardGate = null;
      await page.route("**/api/v1/dashboard/status", async (route) => {
        const currentGate = dashboardGate;
        if (currentGate) await currentGate.promise;
        await route.fallback();
      });
      const holdDashboard = () => {
        let release;
        const gate = { promise: new Promise((resolve) => { release = resolve; }), release: null };
        gate.release = release;
        dashboardGate = gate;
        return () => {
          if (dashboardGate === gate) dashboardGate = null;
          gate.release();
        };
      };
      const geometry = () => page.locator(
        "#theme-select, #pricing-entry, #login-entry, #account-entry",
      ).evaluateAll((controls) => controls.map((control) => {
        const { x, y, width, height } = control.getBoundingClientRect();
        return { id: control.id, x, y, width, height };
      }));
      const routes = [
        ["/?view=home", "#brand-link"],
        ["/pricing", "#pricing-entry"],
        ["/?auth=login", "#login-entry"],
        ["/?auth=signup", "#account-entry"],
      ];

      const releaseInitialDashboard = holdDashboard();
      const initialDashboardRequest = page.waitForRequest((request) =>
        request.url().endsWith("/api/v1/dashboard/status"));
      await page.goto(`${origin}/pricing`);
      await initialDashboardRequest;
      await expect(page.locator("#account-entry")).toBeHidden();
      const pendingGeometry = await geometry();
      releaseInitialDashboard();
      await expect(page.locator("#account-entry")).toBeVisible();
      const stableGeometry = await geometry();
      expect(stableGeometry).toEqual(pendingGeometry);

      for (const [source] of routes) {
        for (const [destination, selector] of routes) {
          if (destination === source) continue;
          await page.goto(`${origin}${source}`);
          await expect(page.locator("#account-entry")).toBeVisible();
          expect(await geometry(), `${source} before navigating to ${destination}`).toEqual(stableGeometry);

          const releaseDashboard = holdDashboard();
          const dashboardRequest = page.waitForRequest((request) =>
            request.url().endsWith("/api/v1/dashboard/status"));
          const dashboardResponse = page.waitForResponse((response) =>
            response.url().endsWith("/api/v1/dashboard/status"));
          await page.locator(selector).click();
          await expect(page).toHaveURL(`${origin}${destination}`);
          await dashboardRequest;
          await expect(page.locator("#account-entry")).toBeVisible();
          expect(await geometry(), `${source} to ${destination} while session status is pending`)
            .toEqual(stableGeometry);
          releaseDashboard();
          await dashboardResponse;
        }
      }
      fixture.verify();
    });
  }

  test("public header positions match at desktop widths", async ({ page }) => {
    const fixture = await installFixtures(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${origin}/?view=home`);
    await expect(page.locator("#account-entry")).toBeVisible();
    const homepageGeometry = await headerControlBoxes(page);
    for (const path of ["/pricing", "/?auth=login", "/?auth=signup"]) {
      await page.goto(`${origin}${path}`);
      await expect(page.locator("#account-entry")).toBeVisible();
      expect(await headerControlBoxes(page)).toEqual(homepageGeometry);
    }
    fixture.verify();
  });

  for (const [path, selector] of [
    ["/?view=home", "#brand-link"],
    ["/pricing", "#pricing-entry"],
    ["/?auth=login", "#login-entry"],
    ["/?auth=signup", "#account-entry"],
  ]) {
    test(`${path} does not reload when its current header link is clicked`, async ({ page }) => {
      const fixture = await installFixtures(page);
      await page.goto(`${origin}${path}`);
      await expect(page.locator("#account-entry")).toBeVisible();
      let mainFrameNavigations = 0;
      page.on("framenavigated", (frame) => {
        if (frame === page.mainFrame()) mainFrameNavigations++;
      });
      await page.locator(selector).click();
      await expect(page).toHaveURL(`${origin}${path}`);
      expect(mainFrameNavigations).toBe(0);
      const modifiedClickPrevented = await page.locator(selector).evaluate((link) => {
        const event = new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          button: 0,
          ctrlKey: true,
        });
        link.dispatchEvent(event);
        return event.defaultPrevented;
      });
      expect(modifiedClickPrevented).toBe(false);
      await expect(page.locator("#account-entry")).toBeVisible();
      fixture.verify();
    });
  }

  test("a verified signed-in session overrides a cached signed-out header", async ({ page }) => {
    const fixture = await installFixtures(page, { authenticated: true, hasCase: false });
    await page.addInitScript(() => {
      sessionStorage.setItem("casework-public-header-session", "signed-out");
    });
    await page.goto(`${origin}/pricing`);
    await expect(page.locator("#logout-button")).toBeVisible();
    await expect(page.locator("#account-entry")).toBeHidden();
    expect(await page.evaluate(() => sessionStorage.getItem("casework-public-header-session"))).toBeNull();
    fixture.verify();
  });
});

test("signed-in account can navigate to and view the pricing page", async ({ page }) => {
  const fixture = await installFixtures(page, { hasCase: false });
  await signIn(page);
  await expect(page.locator("#wizard-demo")).toBeVisible();
  const headerControls = [
    "#theme-select", "#account-tools-link", "#your-case-entry", "#logout-button",
    "#pricing-entry", "#login-entry", "#account-entry", "#demo1-entry", "#demo2-entry",
  ].join(", ");
  const visibleHeader = async () => page.locator(headerControls).evaluateAll((controls) =>
    controls.flatMap((control) => {
      const rect = control.getBoundingClientRect();
      const style = window.getComputedStyle(control);
      return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0
        ? [{ id: control.id, x: rect.x, y: rect.y, width: rect.width, height: rect.height }]
        : [];
    }),
  );
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${origin}/?view=home`);
    await expect(page.locator("body")).toHaveClass(/signed-in-home/);
    await expect(page.locator("#logout-button")).toBeVisible();
    const homeHeader = await visibleHeader();
    expect(homeHeader.map(({ id }) => id)).toEqual([
      "theme-select", "pricing-entry", "demo1-entry", "account-tools-link", "your-case-entry", "logout-button",
    ]);

    await page.locator("#pricing-entry").click();
    await expect(page).toHaveURL(`${origin}/pricing`);
    await expect(page.locator("#pricing-page")).toBeVisible();
    await expect(page.locator("#pricing-title")).toBeVisible();
    expect(await visibleHeader(), `${width}px signed-in Pricing header matches homepage`).toEqual(homeHeader);
    await expect(page.locator("#essential-buy-now")).toBeVisible();
  }
  fixture.verify();
});

test("pricing remains open after navigating from a signed-in case and refreshing", async ({ page }) => {
  const fixture = await installFixtures(page, { authenticated: true, mode: "upload", workspaceStarted: true, dashboardDelay: 200 });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  await expect(page.locator("#pricing-entry")).toBeVisible();
  await expect(page.locator("#logout-button")).toBeVisible();
  await expect(page.locator("#case-assets-view")).toBeVisible();

  const visited = [];
  page.on("framenavigated", frame => {
    if (frame === page.mainFrame()) visited.push(new URL(frame.url()).pathname);
  });
  const dashboardResponse = page.waitForResponse(response => response.url().endsWith("/api/v1/dashboard/status"));
  await page.locator("#pricing-entry").click();
  await dashboardResponse;
  await page.waitForTimeout(500);
  await expect(page.locator("body")).toHaveClass(/signed-in-home/);
  await expect(page).toHaveURL(`${origin}/pricing`);
  await expect(page.locator("#pricing-page")).toBeVisible();
  const reloadResponse = page.waitForResponse(response => response.url().endsWith("/api/v1/dashboard/status"));
  await page.reload();
  await reloadResponse;
  await page.waitForTimeout(500);
  await expect(page.locator("body")).toHaveClass(/signed-in-home/);
  await expect(page).toHaveURL(`${origin}/pricing`);
  await expect(page.locator("#pricing-title")).toBeVisible();
  expect(visited).toEqual(["/pricing", "/pricing"]);
  await page.locator("#your-case-entry").click();
  await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}&attempt=1`);
  await expect(page.locator("#case-assets-view")).toBeVisible();
  fixture.verify();
});

test("direct signed-in pricing does not start case creation when there is no case", async ({ page }) => {
  const fixture = await installFixtures(page, { authenticated: true, hasCase: false });
  await page.goto(`${origin}/pricing`);
  await expect(page.locator("body")).toHaveClass(/signed-in-home/);
  await expect(page.locator("#pricing-page")).toBeVisible();
  await expect(page.locator("#wizard-demo")).toBeHidden();
  expect(fixture.requests).not.toContain("GET /api/v1/closed-cases");
  fixture.verify();
});

test.describe("immediate session navigation", () => {
  const accountControls = ["account-tools-link", "your-case-entry", "logout-button"];
  const sessionHint = { name: "auth_csrf", value: "synthetic-navigation-hint", url: origin };

  test("stale CSRF cookie never shows account controls on logo navigation or refresh", async ({ page }) => {
    await page.context().addCookies([sessionHint]);
    const fixture = await installFixtures(page);
    await page.addInitScript(() => {
      window.accountHeaderFlashes = [];
      const observer = new MutationObserver(() => {
        const logout = document.getElementById("logout-button");
        if (logout && !logout.hidden) window.accountHeaderFlashes.push("logout-shown");
      });
      observer.observe(document, { subtree: true, attributes: true, childList: true });
    });
    let release;
    const pending = new Promise((resolve) => { release = resolve; });
    await page.route("**/api/v1/dashboard/status", async (route) => {
      await pending;
      await route.fallback();
    });
    try {
      await page.goto(`${origin}/pricing`);
      await expect(page.locator("#logout-button")).toBeHidden();
      await page.locator("#brand-link").click();
      await expect(page).toHaveURL(`${origin}/?view=home`);
      await expect(page.locator("#logout-button")).toBeHidden();
      expect(await page.evaluate(() => window.accountHeaderFlashes)).toEqual([]);
      await page.reload();
      await expect(page.locator("#logout-button")).toBeHidden();
      expect(await page.evaluate(() => window.accountHeaderFlashes)).toEqual([]);
      release();
      await expect(page.locator("#account-entry")).toBeVisible();
      expect(await page.evaluate(() => window.accountHeaderFlashes)).toEqual([]);
    } finally { release(); }
    fixture.verify();
  });

  test("header renders before the main application script executes", async ({ page }) => {
    await page.context().addCookies([sessionHint]);
    const mainScriptStart = html.lastIndexOf("<script>");
    const mainScriptEnd = html.indexOf("</script>", mainScriptStart) + "</script>".length;
    const headerOnlyHtml = `${html.slice(0, mainScriptStart)}${html.slice(mainScriptEnd)}`
      .replace('<html lang="en">', '<html lang="en" data-header-session="verified">');
    await page.route("**/*", (route) => route.fulfill({ contentType: "text/html", body: headerOnlyHtml }));
    await page.goto(origin);
    for (const id of accountControls) await expect(page.locator(`#${id}`)).toBeVisible();
    await expect(page.locator("#login-entry")).toHaveCSS("display", "none");
    await expect(page.locator("#account-entry")).toHaveCSS("display", "none");
    await expect(page.locator("body")).not.toHaveClass(/authenticated-view/);
  });

  for (const width of [1280, 800, 390, 320]) {
    for (const path of ["/?view=home", "/pricing"]) {
      test(`account controls render before verification and remain stable on refresh at ${path} ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.context().addCookies([sessionHint]);
        const fixture = await installFixtures(page, { authenticated: true, hasCase: false });
        let release;
        const pending = new Promise((resolve) => { release = resolve; });
        await page.route("**/api/v1/dashboard/status", async (route) => {
          await pending;
          await route.fallback();
        });
        await page.goto(`${origin}${path}`);
        const controlBounds = async () => Promise.all(accountControls.map((id) => page.locator(`#${id}`).boundingBox()));
        try {
          for (const id of accountControls) await expect(page.locator(`#${id}`)).toBeVisible();
          await expect(page.locator("body")).toHaveAttribute("data-navigation-pending", "true");
          await expectGetStartedHidden(page);
          await expect(page.locator("#login-entry")).toBeHidden();
          const before = await controlBounds();
          await page.reload();
          for (const id of accountControls) await expect(page.locator(`#${id}`)).toBeVisible();
          expect(await controlBounds()).toEqual(before);
          release();
          await expect(page.locator("body")).not.toHaveAttribute("data-navigation-pending");
          expect(await controlBounds()).toEqual(before);
        } finally {
          release();
        }
        fixture.verify();
      });
    }
  }

  for (const failure of ["expired", "unavailable", "network", "malformed"]) {
    test(`a ${failure} session clears provisional account controls`, async ({ page }) => {
      await page.context().addCookies([sessionHint]);
      const fixture = await installFixtures(page, { authenticated: true });
      let release;
      const pending = new Promise((resolve) => { release = resolve; });
      await page.route("**/api/v1/dashboard/status", async (route) => {
        await pending;
        if (failure === "network") await route.abort("failed");
        else await route.fulfill({
          status: failure === "expired" ? 401 : failure === "malformed" ? 200 : 503,
          contentType: "application/json",
          body: JSON.stringify(failure === "malformed" ? { data: {} } : { detail: "Session unavailable." }),
        });
      });
      await page.goto(`${origin}/?view=home`);
      try {
        await expect(page.locator("#logout-button")).toBeVisible();
      } finally {
        release();
      }
      for (const id of accountControls) await expect(page.locator(`#${id}`)).toBeHidden();
      await expect(page.locator("#login-entry")).toBeVisible();
      if (failure === "expired") await expect(page.locator("#account-entry")).toBeVisible();
      else await expect(page.locator("#dashboard-error")).toBeVisible();
      fixture.verify();
    });
  }

  test("navigation hint never reveals protected working content before verification", async ({ page }) => {
    await page.context().addCookies([sessionHint]);
    const fixture = await installFixtures(page, { authenticated: true });
    let release;
    const pending = new Promise((resolve) => { release = resolve; });
    await page.route("**/api/v1/dashboard/status", async (route) => {
      await pending;
      await route.fallback();
    });
    await page.goto(`${origin}/case/assets?case_id=${caseId}`);
    try {
      for (const id of accountControls) await expect(page.locator(`#${id}`)).toBeVisible();
      await expect(page.locator("main")).toBeHidden();
      expect(fixture.requests.some((request) => request.includes(`/cases/${caseId}/`))).toBe(false);
    } finally {
      release();
    }
    await expect(page.locator("html")).not.toHaveAttribute("data-session-checking");
    await expect(page.locator("#case-assets-view")).toBeVisible();
    fixture.verify();
  });

  test("successful logout removes the hint and keeps account controls hidden after refresh", async ({ page }) => {
    await page.context().addCookies([sessionHint]);
    const fixture = await installFixtures(page, { authenticated: true, hasCase: false });
    await page.route("**/api/auth/logout", async (route) => {
      fixture.signOut();
      await route.fulfill({
        contentType: "application/json",
        headers: { "Set-Cookie": "auth_csrf=; Max-Age=0; Path=/" },
        body: "{}",
      });
    });
    await page.goto(`${origin}/?view=home`);
    await expect(page.locator("body")).not.toHaveAttribute("data-navigation-pending");
    await page.locator("#logout-button").click();
    await expect(page).toHaveURL(`${origin}/`);
    await expect(page.locator("#account-entry")).toBeVisible();
    await page.reload();
    for (const id of accountControls) await expect(page.locator(`#${id}`)).toBeHidden();
    await expect(page.locator("#login-entry")).toBeVisible();
    await expect(page.locator("#account-entry")).toBeVisible();
    fixture.verify();
  });
});

test.describe("shared header control order", () => {
  for (const authenticated of [false, true]) {
    for (const path of ["/?view=home", "/pricing"]) {
      test(`${authenticated ? "signed-in" : "signed-out"} order at ${path}`, async ({ page }) => {
        const fixture = await installFixtures(page, { authenticated, hasCase: false });
        const expected = authenticated
          ? ["theme-select", "pricing-entry", "demo1-entry", "account-tools-link", "your-case-entry", "logout-button"]
          : ["theme-select", "pricing-entry", "demo1-entry", "login-entry", "account-entry"];
        for (const width of [1280, 800, 390, 320]) {
          await page.setViewportSize({ width, height: 900 });
          await page.goto(`${origin}${path}`);
          await expect(page.locator(authenticated ? "#logout-button" : "#login-entry")).toBeVisible();
          if (!authenticated && path === "/?view=home") await expect(page.locator("#account-entry")).toBeVisible();
          const controls = await page.locator("header nav a:visible, header nav button:visible, header nav select:visible").evaluateAll((elements) =>
            elements.map((element) => {
              const { x, y, height } = element.getBoundingClientRect();
              return { id: element.id, x, center: y + height / 2 };
            }),
          );
          expect(controls.map(({ id }) => id)).toEqual(expected);
          expect([...controls].sort((a, b) => Math.abs(a.center - b.center) < 1 ? a.x - b.x : a.center - b.center)
            .map(({ id }) => id)).toEqual(expected);
          await page.locator("#theme-select").focus();
          for (const id of expected) {
            await expect(page.locator(`#${id}`)).toBeFocused();
            await page.keyboard.press("Tab");
          }
        }
        fixture.verify();
      });
    }
  }
});

test("cross-page Try the demo navigation renders the complete header on first paint", async ({ page }) => {
  const fixture = await installFixtures(page);
  await page.goto(`${origin}/pricing`);
  await expect(page.locator(".topbar")).toHaveCSS("view-transition-name", "shared-header");
  await page.addInitScript(() => {
    window.__demoHeaderSnapshots = [];
    const capture = () => {
      if (!document.querySelector("#demo1-entry")) return;
      const ids = ["pricing-entry", "demo1-entry", "login-entry", "account-entry"];
      window.__demoHeaderSnapshots.push({
        demoPage: document.documentElement.dataset.demoHeader === "true",
        visible: Object.fromEntries(ids.map(id => {
          const element = document.getElementById(id);
          const style = getComputedStyle(element);
          const rect = element.getBoundingClientRect();
          return [id, !element.hidden && style.display !== "none" && rect.width > 0];
        })),
      });
    };
    document.addEventListener("readystatechange", () => {
      capture();
      requestAnimationFrame(capture);
      setTimeout(capture, 50);
    });
  });

  await page.goto(`${origin}/pricing`);
  await page.locator("#demo1-entry").click();
  await page.waitForURL(url => new URL(url).pathname.startsWith("/demo/"));
  await expect(page.locator("#pricing-entry")).toBeVisible();
  await expect(page.locator("#demo1-entry")).toBeVisible();
  await expect(page.locator("#login-entry")).toBeVisible();
  await expect(page.locator("#account-entry")).toBeVisible();

  const snapshots = await page.evaluate(() => window.__demoHeaderSnapshots);
  const partial = snapshots.filter(snapshot => snapshot.demoPage
    && (!snapshot.visible["pricing-entry"]
      || !snapshot.visible["demo1-entry"]
      || !snapshot.visible["login-entry"]
      || !snapshot.visible["account-entry"]));
  expect(partial).toEqual([]);
  fixture.verify();
});

test("signed-in Try the demo navigation never flashes sign-out controls", async ({ page }) => {
  const fixture = await installFixtures(page, {
    authenticated: true,
    hasCase: true,
    mode: "wizard",
  });
  await page.addInitScript(() => {
    window.__signedInDemoHeaderSnapshots = [];
    const capture = () => {
      if (!document.querySelector("#demo1-entry")) return;
      const visible = id => {
        const element = document.getElementById(id);
        if (!element) return false;
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return !element.hidden && style.display !== "none"
          && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
      };
      window.__signedInDemoHeaderSnapshots.push({
        signedIn: document.documentElement.dataset.headerSignedIn === "true",
        loginVisible: visible("login-entry"),
        accountVisible: visible("account-entry"),
        accountToolsVisible: visible("account-tools-link"),
        yourCaseVisible: visible("your-case-entry"),
        logoutVisible: visible("logout-button"),
      });
    };
    document.addEventListener("readystatechange", () => {
      capture();
      requestAnimationFrame(capture);
      setTimeout(capture, 50);
    });
  });

  for (const [width, sourcePath] of [
    [1280, "/?view=home"],
    [390, "/?view=account"],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${origin}${sourcePath}`);
    await expect(page.locator("#logout-button")).toBeVisible();
    await page.locator("#demo1-entry").click();
    await page.waitForURL(url => new URL(url).pathname.startsWith("/demo/"));
    await expect(page.locator("#wizard-demo")).toBeVisible();
    await expect(page.locator("#login-entry")).toBeHidden();
    await expect(page.locator("#account-entry")).toBeHidden();
  }

  const snapshots = await page.evaluate(() => window.__signedInDemoHeaderSnapshots);
  expect(snapshots.filter(snapshot => snapshot.loginVisible || snapshot.accountVisible)).toEqual([]);
  fixture.verify();
});

test("Try the demo never performs a second demo-header session mutation", async ({ page }) => {
  for (const authenticated of [false, true]) {
    const fixture = await installFixtures(page, {
      authenticated,
      hasCase: true,
      mode: "wizard",
      dashboardDelay: 250,
    });

    await page.goto(`${origin}/pricing`);
    const demoStatusCountBefore = fixture.requests.filter(request =>
      request === "GET /api/v1/dashboard/status",
    ).length;
    await page.locator("#demo1-entry").click();
    await page.waitForURL(url => new URL(url).pathname.startsWith("/demo/"));
    await expect(page.locator("#wizard-demo")).toBeVisible();
    await page.waitForTimeout(400);

    const demoStatusCountAfter = fixture.requests.filter(request =>
      request === "GET /api/v1/dashboard/status",
    ).length;
    expect(demoStatusCountAfter).toBe(demoStatusCountBefore);

    if (authenticated) {
      await expect(page.locator("#login-entry")).toBeHidden();
      await expect(page.locator("#account-entry")).toBeHidden();
      await expect(page.locator("#your-case-entry")).toBeVisible();
      await expect(page.locator("#logout-button")).toBeVisible();
    } else {
      await expect(page.locator("#login-entry")).toBeVisible();
      await expect(page.locator("#account-entry")).toBeVisible();
      await expect(page.locator("#your-case-entry")).toBeHidden();
      await expect(page.locator("#logout-button")).toBeHidden();
    }
    fixture.verify();
  }
});

test("Try the demo always enters Information gathering step 0", async ({ page }) => {
  const fixture = await installFixtures(page);
  for (const path of [
    "/",
    "/pricing",
    "/demo/wizard?source=demo1&demo_case_id=synthetic",
  ]) {
    await page.goto(`${origin}${path}`);
    await page.evaluate(() => {
      window.localStorage.setItem("casework-demo-case-v2:demo1", JSON.stringify({
        id: "demo-old",
        title: "Old demo",
        attempt_ordinal: 4,
        intake_complete: true,
        attempt_snapshots: { 1: { sent: true }, 2: { sent: true }, 3: { sent: true } },
        current_draft: { ordinal: 4, sent: true, outcome: "accepted" },
      }));
    });
    await expect(page.locator("#demo1-entry")).toBeVisible();
    await page.locator("#demo1-entry").click();
    await page.waitForURL(url => new URL(url).pathname === "/demo/wizard");
    await expect(page).toHaveURL(/\/demo\/wizard\?source=demo1&demo_case_id=/);
    await expect(page.locator("#wizard-demo-title")).toHaveText("Information gathering demo");
    await expect(page.locator("#wizard-case-progress-list")).toContainText("0");
    await expect(page.locator("#wizard-case-progress-list")).toContainText("Information gathering");
    await expect(page.locator("#wizard-case-progress-list button")).toHaveCount(1);
    const freshDemo = await page.evaluate(() =>
      JSON.parse(window.localStorage.getItem("casework-demo-case-v2:demo1")),
    );
    expect(freshDemo).toMatchObject({
      title: "Sam and Alex's fictional case",
      attempt_ordinal: 1,
      intake_complete: false,
    });
    expect(freshDemo.attempt_snapshots).toBeUndefined();
    expect(freshDemo.current_draft).toBeUndefined();
    await expect(page.locator("#login-entry")).toBeVisible();
    await expect(page.locator("#account-entry")).toBeVisible();
    await expect(page.locator("#account-entry")).toHaveAttribute("href", "/?auth=signup");
  }
  fixture.verify();
});

test("demo Information gathering retains created attempt circles", async ({ page }) => {
  const fixture = await installFixtures(page);
  await page.goto(`${origin}/demo/wizard?source=demo1&demo_case_id=demo-progress`);
  await page.evaluate(() => {
    window.localStorage.setItem("casework-demo-case-v2:demo1", JSON.stringify({
      id: "demo-progress",
      title: "Sam and Alex's fictional case",
      attempt_ordinal: 2,
      intake_complete: true,
      attempt_snapshots: {
        1: { ordinal: 1, sent: true, outcome: "counteroffer" },
        2: { ordinal: 2, sent: false },
      },
      current_draft: { ordinal: 2, sent: false },
    }));
  });
  await page.reload();
  await expect(page.locator("#wizard-case-progress-list")).toContainText("Information gathering");
  await expect(page.locator("#wizard-case-progress-list button")).toHaveCount(3);
  await expect(page.locator("#wizard-case-progress-list button")).toHaveText([
    "0Information gathering",
    "11st Attempt",
    "22nd Attempt",
  ]);
  await expect(page.locator("#wizard-case-progress-list [aria-current=\"step\"]"))
    .toHaveAttribute("aria-label", "Information gathering");
  await expect(page.locator('#wizard-case-progress-list [aria-label="Information gathering"] [data-intake-label="true"] span'))
    .toHaveText(["Information", "gathering"]);
  await expect(page.locator('#wizard-case-progress-list button[data-ordinal="1"]'))
    .toHaveAttribute("data-state", "past");
  await expect(page.locator('#wizard-case-progress-list button[data-ordinal="2"]'))
    .toHaveAttribute("data-state", "past");
  await expect(page.locator("#wizard-case-progress-list [data-state=\"current\"]"))
    .toHaveCount(1);
  fixture.verify();
});

test("Try the demo stays beside Pricing on every shared-header page", async ({ page }) => {
  for (const authenticated of [false, true]) {
    const fixture = await installFixtures(page, {
      authenticated,
      hasCase: false,
    });
    for (const path of [
      "/?view=home",
      "/pricing",
      "/demo/start?source=demo1",
      "/demo/wizard?source=demo1",
    ]) {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(`${origin}${path}`);
      await expect(page.locator("#pricing-entry")).toBeAttached();
      await expect(page.locator("#demo1-entry")).toBeVisible();
      const followsPricing = await page.locator("#pricing-entry").evaluate(element =>
        element.nextElementSibling?.id === "demo1-entry",
      );
      expect(followsPricing).toBe(true);
    }
    fixture.verify();
  }
});

test("Get started stays hidden until a public-page session check confirms sign-out", async ({ page }) => {
  const fixture = await installFixtures(page, { dashboardDelay: 250 });
  await page.goto(origin);
  await expect(page.locator("#account-entry")).toBeHidden();
  await expect(page.locator("#account-entry")).toBeVisible();
  for (const path of ["/pricing", "/?auth=login", "/?auth=signup"]) {
    await page.goto(`${origin}${path}`);
    await expect(page.locator("#account-entry")).toBeVisible();
    const alignment = await page.locator("#account-entry").evaluate((entry) => {
      const text = entry.firstChild;
      const arrow = entry.querySelector(".arrow");
      const textRect = document.createRange();
      textRect.selectNodeContents(text);
      const textBox = textRect.getBoundingClientRect();
      const arrowBox = arrow.getBoundingClientRect();
      return {
        textCenter: textBox.y + textBox.height / 2,
        arrowCenter: arrowBox.y + arrowBox.height / 2,
      };
    });
    expect(Math.abs(alignment.textCenter - alignment.arrowCenter)).toBeLessThanOrEqual(1);
  }
  fixture.verify();
});

test("signed-out demo pages show Get started after session verification", async ({ page }) => {
  const fixture = await installFixtures(page);
  for (const path of [
    "/demo/start?source=demo1",
    "/demo/start?source=demo2",
    "/demo/wizard?source=demo1&demo_case_id=demo-regression",
    "/demo?source=demo1&demo_case_id=demo-regression&attempt=1",
    "/demo/settlement-completion?source=demo1&demo_case_id=demo-regression",
    "/demo/rejection-completion?source=demo1&demo_case_id=demo-regression",
  ]) {
    await page.goto(`${origin}${path}`);
    await expect(page.locator("#account-entry")).toBeVisible();
    await expect(page.locator("#account-entry")).toHaveAttribute("href", "/?auth=signup");
    await expect(page.locator("#login-entry")).toBeVisible();
    await expect(page.locator("#pricing-entry")).toBeVisible();
    await expect(page.locator("#demo1-entry")).toBeVisible();
  }
  fixture.verify();
});

test("signed-in Your case navigation to demo keeps demo wizard content visible", async ({ page }) => {
  const fixture = await installFixtures(page, {
    authenticated: true,
    hasCase: true,
    mode: "wizard",
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  await expect(page.locator("#account-tools-link")).toBeVisible();
  await expect(page.locator("#your-case-entry")).toBeVisible();
  await expect(page.locator("#logout-button")).toBeVisible();

  await page.locator("#demo1-entry").click();
  await page.waitForURL(url => new URL(url).pathname.startsWith("/demo/"));
  await expect(page.locator("#wizard-demo")).toBeVisible();
  await expect(page.locator("#wizard-demo-title")).toHaveText("Information gathering demo");
  await expect(page.locator("#account-tools-link")).toBeVisible();
  await expect(page.locator("#your-case-entry")).toBeVisible();
  await expect(page.locator("#logout-button")).toBeVisible();
  fixture.verify();
});

test("signed-in demo pages keep Get started hidden", async ({ page }) => {
  const fixture = await installFixtures(page, { authenticated: true });
  for (const path of [
    "/demo/start?source=demo1",
    "/demo/wizard?source=demo1&demo_case_id=demo-regression",
    "/demo?source=demo1&demo_case_id=demo-regression&attempt=1",
    "/demo/settlement-completion?source=demo1&demo_case_id=demo-regression",
    "/demo/rejection-completion?source=demo1&demo_case_id=demo-regression",
  ]) {
    await page.goto(`${origin}${path}`);
    await expectGetStartedHidden(page);
    await expect(page.locator("#login-entry")).toBeHidden();
    await expect(page.locator("#account-tools-link")).toBeVisible();
    await expect(page.locator("#your-case-entry")).toBeVisible();
    await expect(page.locator("#logout-button")).toBeVisible();
  }
  fixture.verify();
});


async function expectGetStartedHidden(page) {
  const entry = page.locator("#account-entry");
  await expect(entry).toBeHidden();
  await entry.evaluate((element) => element.focus());
  await expect(entry).not.toBeFocused();
  await expect(page.getByRole("link", { name: /^Get started\b/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Get started\b/i })).toHaveCount(0);
}

test.describe("Get started visibility contract", () => {
  for (const width of [1280, 390, 320]) {
    test(`legacy hash authentication shows signup after sign-out at ${width}px`, async ({ page }) => {
      const fixture = await installFixtures(page);
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${origin}/#account`);
      await expect(page.locator("#email-entry-form")).toBeVisible();
      await expect.poll(() => fixture.requests).toContain("GET /api/v1/dashboard/status");
      await page.waitForLoadState("networkidle");
      await expect(page.locator("#account-entry")).toBeVisible();
      fixture.verify();
    });
  }

  for (const failure of ["unconfigured", "unavailable", "server error", "malformed", "network"]) {
    test(`session verification ${failure} never enables signup`, async ({ page }) => {
      const fixture = await installFixtures(page);
      await page.route("**/api/v1/dashboard/status", async (route) => {
        if (failure === "network") {
          await route.abort("failed");
          return;
        }
        await route.fulfill({
          status: failure === "malformed" ? 200 : failure === "server error" ? 500 : 503,
          contentType: "application/json",
          body: JSON.stringify(failure === "malformed" ? { data: {} } : {
            detail: failure === "unconfigured"
              ? "Authentication is not configured." : "Session verification unavailable.",
          }),
        });
      });
      await page.goto(origin);
      await page.waitForLoadState("networkidle");
      await expectGetStartedHidden(page);
      if (failure !== "unconfigured") await expect(page.locator("#dashboard-error")).toBeVisible();
      fixture.verify();
    });
  }

  for (const authenticated of [false, true]) {
    test(`pending session stays hidden before ${authenticated ? "signed-in" : "signed-out"} result`, async ({ page }) => {
      const fixture = await installFixtures(page, { authenticated });
      let release;
      const pending = new Promise((resolve) => { release = resolve; });
      await page.route("**/api/v1/dashboard/status", async (route) => {
        await pending;
        await route.fallback();
      });
      await page.goto(`${origin}/?view=home`);
      await expectGetStartedHidden(page);
      release();
      if (authenticated) {
        await expect(page.locator("#logout-button")).toBeVisible();
        await expectGetStartedHidden(page);
      } else {
        await expect(page.locator("#account-entry")).toBeVisible();
        await expect(page.locator("#account-entry")).toHaveAttribute("href", "/?auth=signup");
        await page.locator("#account-entry").focus();
        await expect(page.locator("#account-entry")).toBeFocused();
        await page.locator("#account-entry").click();
        await expect(page).toHaveURL(`${origin}/?auth=signup`);
        await expect(page.locator("#account-entry")).toBeVisible();
      }
      fixture.verify();
    });
  }

  test("successful login keeps signup hidden through homepage, reload, and Account navigation", async ({ page }) => {
    const fixture = await installFixtures(page, { hasCase: false });
    await signIn(page);
    await expect(page.locator("#wizard-demo")).toBeVisible();
    await expectGetStartedHidden(page);
    await page.goto(`${origin}/?view=home`);
    await expect(page.locator("#logout-button")).toBeVisible();
    await expectGetStartedHidden(page);
    await page.reload();
    await expect(page.locator("#logout-button")).toBeVisible();
    await expectGetStartedHidden(page);
    await page.locator("#account-tools-link").click();
    await expect(page.locator("#account-profile")).toBeVisible();
    await expectGetStartedHidden(page);
    fixture.verify();
  });

  test("failed logout never restores the signup CTA", async ({ page }) => {
    await page.context().addCookies([{ name: "auth_csrf", value: "synthetic-navigation-hint", url: origin }]);
    const fixture = await installFixtures(page, {
      authenticated: true,
      mutationHandler: async (request) => new URL(request.url()).pathname === "/api/auth/logout"
        ? { status: 503, body: { detail: "Logout unavailable." } } : null,
    });
    await page.goto(`${origin}/?view=home`);
    await page.locator("#logout-button").click();
    await expect(page.locator("#app-dialog")).toBeVisible();
    await expect(page.locator("#app-dialog-description")).toHaveText("Log out failed. Please retry.");
    await expectGetStartedHidden(page);
    await page.locator("#app-dialog-confirm").click();
    await expect(page.locator("#logout-button")).toBeEnabled();
    fixture.verify();
  });
});
async function expectCaseStatusOnly(page, closed = false) {
  const navigation = page.locator("#demo-case-navigation");
  const status = navigation.locator(".demo-case-nav-context > #demo-current-case-status");
  await expect(status).toHaveText(closed ? "Closed case" : "Active case");
  await expect(status).toBeVisible();
  await expect(navigation.locator("#demo-current-case-title, .demo-case-nav-mark")).toHaveCount(0);
}

async function expectViewedAttemptHighlight(page, ordinal) {
  const selected = page.locator(`#demo-attempt-progress-list button[data-ordinal="${ordinal}"]`);
  await expect(selected).toHaveAttribute("aria-current", "step");
  await expect(selected).toHaveAttribute("data-state", "current");
  const greenOrdinals = await page.locator("#demo-attempt-progress-list button[data-ordinal]").evaluateAll(buttons => {
    const sample = document.createElement("span");
    sample.style.backgroundColor = "var(--green)";
    buttons[0].append(sample);
    const green = getComputedStyle(sample).backgroundColor;
    sample.remove();
    return buttons.filter(button =>
      getComputedStyle(button.querySelector(".demo-attempt-circle")).backgroundColor === green,
    ).map(button => Number(button.dataset.ordinal));
  });
  expect(greenOrdinals).toEqual([ordinal]);
}

async function expectAcceptedCompletionProgress(page) {
  const progress = page.locator("#settlement-completion-page #demo-attempt-progress");
  await expect(progress).toBeVisible();
  const selected = progress.locator('[aria-current="step"]');
  await expect(selected).toHaveCount(1);
  await expect(selected).toHaveAccessibleName("Offer Accepted");
  await expect(selected).toHaveAttribute("data-state", "current");
  await expect(selected).toBeDisabled();
  await expect(selected).toBeInViewport();
  const geometry = await selected.locator(".demo-attempt-circle").evaluate(circle => {
    const style = getComputedStyle(circle);
    const green = document.createElement("span");
    green.style.backgroundColor = "var(--green)";
    circle.append(green);
    const expectedGreen = getComputedStyle(green).backgroundColor;
    green.remove();
    const nav = circle.closest("#demo-case-navigation").getBoundingClientRect();
    const card = document.querySelector("#settlement-completion-content").getBoundingClientRect();
    const circleBounds = circle.getBoundingClientRect();
    const progressBounds = circle.closest("#demo-attempt-progress").getBoundingClientRect();
    return {
      background: style.backgroundColor, expectedGreen, outline: style.outlineStyle,
      outlineWidth: style.outlineWidth, navBottom: nav.bottom, cardTop: card.top,
      viewportWidth: document.documentElement.clientWidth, documentWidth: document.documentElement.scrollWidth,
      circleTop: circleBounds.top, circleRight: circleBounds.right, circleBottom: circleBounds.bottom,
      circleLeft: circleBounds.left, progressTop: progressBounds.top, progressRight: progressBounds.right,
      progressBottom: progressBounds.bottom, progressLeft: progressBounds.left,
    };
  });
  expect(geometry.background).toBe(geometry.expectedGreen);
  expect(geometry.outline).toBe("solid");
  expect(geometry.outlineWidth).toBe("3px");
  expect(geometry.navBottom).toBeLessThanOrEqual(geometry.cardTop);
  expect(geometry.documentWidth).toBeLessThanOrEqual(geometry.viewportWidth);
  expect(geometry.circleTop - 6).toBeGreaterThanOrEqual(geometry.progressTop);
  expect(geometry.circleLeft - 6).toBeGreaterThanOrEqual(geometry.progressLeft);
  expect(geometry.circleRight + 6).toBeLessThanOrEqual(geometry.progressRight);
  expect(geometry.circleBottom + 6).toBeLessThanOrEqual(geometry.progressBottom);
  await expect(progress.locator('[data-state="future"]')).toHaveCount(0);
  for (const attempt of await progress.locator("button[data-ordinal]").all()) {
    await expect(attempt).toHaveAttribute("data-state", "past");
  }
}

async function expectClosedCompletionActions(page) {
  const actions = page.locator("#settlement-completion-page .settlement-completion-actions > :visible");
  await expect(actions).toHaveCount(1);
  const returnTarget = await page.locator("#settlement-completion-back-to-cases").getAttribute("href");
  const latestOrdinal = new URL(returnTarget, origin).searchParams.get("attempt");
  await expect(actions).toHaveText([`Reopen your case and back to attempt #${latestOrdinal}`]);
  await expect(page.locator("#settlement-completion-open-case")).toBeEnabled();
  await expect(page.locator("#settlement-completion-close-case")).toBeHidden();
  await expect(page.locator("#settlement-completion-back-to-cases")).toBeHidden();
  const banner = page.locator("#settlement-completion-page #closed-case-view-banner");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("Closed case · Read-only");
  await expect(banner.locator("a")).toHaveCount(0);
  await expect(banner).toContainText("is closed. You can review saved information and files. Negotiation attempts remain permanently read-only, even after reopening for review and export.");
  const positions = await banner.evaluate(element => ({
    bannerBottom: element.getBoundingClientRect().bottom,
    progressTop: document.querySelector("#demo-case-navigation").getBoundingClientRect().top,
  }));
  expect(positions.bannerBottom).toBeLessThanOrEqual(positions.progressTop);
}

for (const kind of ["asset", "selection", "locked-asset", "locked-selection"]) {
  for (const ordinal of [1, 3]) {
    for (const width of [1280, 320]) {
      test(`Your case resumes accepted or reopened case: ${kind}, attempt ${ordinal}, ${width}px`, async ({ page }) => {
        const selectionId = "00000000-0000-4000-8000-000000000076";
        const locked = kind.startsWith("locked-");
        const completionUrl = `/settlement-completion?case_id=${caseId}&${kind.endsWith("asset") ? `asset_attempt=${ordinal}` : `selection_id=${selectionId}`}${locked ? "&review=reopened" : ""}`;
        const fixture = await installFixtures(page, {
          authenticated: true, mode: "upload", workspaceStarted: true,
          extraReads: {
            [`/cases/${caseId}/workspace`]: {
              ...workspace, case: { ...workspace.case, attempts_locked_at: locked ? closedAt : null },
              accepted_offer_url: completionUrl,
              attempts: Array.from({ length: ordinal }, (_, index) => ({
                ordinal: index + 1, frozen: true, profile: { ...workspace.case, metadata: {} },
              })),
            },
            [`/cases/${caseId}/asset-mediation/${ordinal}`]: {
              revision: 1, attempt_ordinal: ordinal, attempt_limit: 3, sent: true, outcome: "accepted",
              completed: locked, attempts_locked: locked,
              sent_filenames: [], document_ids: [], downloaded_formats: [],
            },
            [`/cases/${caseId}/settlement-planning/selections/${selectionId}/offer-response`]: {
              outcome: "accepted", sent_confirmed: true, sent_documents_complete: true,
              completed: locked, attempts_locked: locked,
            },
          },
        });
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${origin}${completionUrl}`);
        await expectAcceptedCompletionProgress(page);
        if (locked) await expect(page.locator("#settlement-completion-status")).toContainText("All attempts remain locked");
        await page.locator("#your-case-entry").click();
        const destination = locked ? `/case/assets?case_id=${caseId}&attempt=${ordinal}` : completionUrl;
        await expect(page).toHaveURL(`${origin}${destination}`);
        if (!locked) await expectAcceptedCompletionProgress(page);
        await page.reload();
        if (!locked) {
          await expectAcceptedCompletionProgress(page);
          await page.locator(`#demo-attempt-progress-list button[data-ordinal="${ordinal}"]`).click();
        }
        await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}&attempt=${ordinal}`);
        await expect(page.locator("#case-assets-view")).toBeVisible();
        await page.locator("#your-case-entry").click();
        await expect(page).toHaveURL(`${origin}${destination}`);
        await page.goto(`${origin}/?view=account`);
        await page.locator("#your-case-entry").click();
        await expect(page).toHaveURL(`${origin}${destination}`);
        await page.goto(`${origin}/?view=home`);
        await page.locator("#your-case-entry").click();
        await expect(page).toHaveURL(`${origin}${destination}`);
        expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
        fixture.verify();
      });
    }
  }
}

for (const closed of [false, true]) {
  for (const kind of ["asset", "selection", "attempt"]) {
    for (const width of [1280, 390]) {
      test(`password login opens final case step: closed=${closed}, ${kind}, ${width}px`, async ({ page }) => {
        const selectionId = "00000000-0000-4000-8000-000000000076";
        const accepted = kind !== "attempt";
        const completionUrl = `/settlement-completion?case_id=${caseId}&${kind === "asset"
          ? "asset_attempt=3" : `selection_id=${selectionId}`}`;
        const fixture = await installFixtures(page, {
          hasCase: !closed, mode: "upload", workspaceStarted: true,
          extraReads: {
            [`/cases/${caseId}/workspace`]: {
              ...workspace,
              case: { ...workspace.case, attempts_locked_at: accepted ? closedAt : null,
                closed_at: closed ? closedAt : null,
                closed_reason: closed ? accepted ? "accepted" : "stopped" : null },
              accepted_offer_url: accepted ? completionUrl : null,
              attempts: [1, 2, 3].map(ordinal => ({ ordinal, frozen: true,
                profile: { metadata: { asset_overview: workspace.asset_overview } } })),
            },
            "/api/v1/closed-cases": { cases: closed ? [{
              id: caseId, title: "Closed case", closed_at: closedAt,
              closed_reason: accepted ? "accepted" : "stopped",
            }] : [] },
            [`/cases/${caseId}/asset-mediation/3`]: {
              revision: 1, attempt_ordinal: 3, attempt_limit: 3, sent: true,
              outcome: accepted ? "accepted" : "rejected", completed: accepted,
              attempts_locked: accepted, notes: "", document_ids: [], sent_filenames: [], downloaded_formats: [],
            },
            [`/cases/${caseId}/settlement-planning/selections/${selectionId}/offer-response`]: {
              outcome: "accepted", sent_confirmed: true, sent_documents_complete: true,
              completed: true, attempts_locked: true,
            },
          },
        });
        await page.setViewportSize({ width, height: 900 });
        await signIn(page);
        const target = accepted && closed ? `${completionUrl}&view=closed`
          : accepted ? `/case/assets?case_id=${caseId}&attempt=3`
          : `/case/assets?case_id=${caseId}${closed ? "&attempt=3&view=closed" : ""}`;
        await expect(page).toHaveURL(`${origin}${target}`);
        if (accepted && closed) await expectAcceptedCompletionProgress(page);
        else await expect(page.locator('#demo-attempt-progress-list button[aria-current="step"]')).toContainText("3rd Attempt");
        if (closed) await expect(page.locator("#closed-case-view-banner")).toBeVisible();
        await expect(page.locator("#account-tools")).toBeHidden();
        await page.goto(origin);
        await expect(page).toHaveURL(`${origin}${target}`);
        await expect(page.locator("#account-tools")).toBeHidden();
        expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual(["POST /api/auth/login"]);
        fixture.verify();
      });
    }
  }
}

for (const outcome of ["rejected", "counteroffer"]) {
  test(`Your case preserves reopened locked attempt entry with ${outcome} response`, async ({ page }) => {
    const fixture = await installFixtures(page, {
      authenticated: true, workspaceStarted: true,
      extraReads: {
        [`/cases/${caseId}/workspace`]: {
          ...workspace, case: { ...workspace.case, attempts_locked_at: closedAt },
          accepted_offer_url: outcome === "accepted" ? `/settlement-completion?case_id=${caseId}&asset_attempt=1` : null,
        },
        [`/cases/${caseId}/asset-mediation/1`]: {
          revision: 1, attempt_ordinal: 1, attempt_limit: 1, sent: true, outcome,
          completed: true, attempts_locked: true, sent_filenames: [], document_ids: [], downloaded_formats: [],
        },
      },
    });
    await page.goto(`${origin}/?view=account`);
    await page.locator("#your-case-entry").click();
    await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}&attempt=1`);
    await expect(page.locator("#settlement-demo-response-next-case")).toBeEnabled();
    await expect(page.getByRole("button", { name: "Offer Accepted", exact: true })).toHaveCount(0);
    fixture.verify();
  });
}

for (const invalid of ["lookup", "identity", "foreign", "wrong-case", "missing-offer", "closed"]) {
  test(`password login rejects invalid accepted entry: ${invalid}`, async ({ page }) => {
    const fixture = await installFixtures(page, {
      workspaceStarted: true,
      extraReads: {
        [`/cases/${caseId}/workspace`]: {
          ...workspace,
          case: { ...workspace.case, id: invalid === "identity" ? "another-case" : caseId,
            attempts_locked_at: null,
            closed_at: invalid === "closed" ? closedAt : null },
          accepted_offer_url: `${invalid === "foreign" ? "https://example.invalid" : ""}/settlement-completion?case_id=${invalid === "wrong-case" ? "another-case" : caseId}${invalid === "missing-offer" ? "" : "&asset_attempt=1"}`,
        },
      },
    });
    if (invalid === "lookup") {
      await page.route(`**/cases/${caseId}/workspace`, route => route.fulfill({
        status: 503, contentType: "application/json", body: JSON.stringify({ detail: "Workspace unavailable. Retry." }),
      }));
    }
    await signIn(page);
    await expect(page.locator("#dashboard-error")).toBeVisible();
    await expect(page.locator("#dashboard-error-message")).toContainText(
      invalid === "lookup" ? "Workspace unavailable." : "could not be verified",
    );
    await expect(page).toHaveURL(`${origin}/`);
    expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual(["POST /api/auth/login"]);
    fixture.verify();
  });
}
for (const closed of [false, true]) {
  for (const accepted of [false, true]) {
    for (const width of [1280, 320]) {
      test(`homepage Your case opens final circle: closed=${closed}, accepted=${accepted} at ${width}px`, async ({ page }) => {
        const completionUrl = `/settlement-completion?case_id=${caseId}&asset_attempt=3`;
        const saved = { ...workspace, case:{ ...workspace.case,
          ...(closed ? { closed_at:closedAt, closed_reason:accepted ? "accepted" : "stopped" } : {}) },
          attempts:[3, 1, 2].map(ordinal => ({ ordinal, frozen:true,
            profile:{ metadata:{ asset_overview:workspace.asset_overview } } })),
          accepted_offer_url:accepted ? completionUrl : null,
        };
        const fixture = await installFixtures(page, {
          authenticated:true, hasCase:!closed, workspaceStarted:true,
          extraReads:{
            [`/cases/${caseId}/workspace`]:saved,
            "/api/v1/closed-cases":{ cases:closed ? [{
              id:caseId, title:"Closed final case", status:"settlement", closed_at:closedAt,
              closed_reason:accepted ? "accepted" : "stopped",
            }] : [] },
            [`/cases/${caseId}/asset-mediation/3`]:{ revision:1, attempt_ordinal:3, attempt_limit:3,
              sent:true, outcome:accepted ? "accepted" : "rejected", completed:closed && accepted,
              attempts_locked:closed && accepted, stopped:false, notes:"", document_ids:[],
              sent_filenames:[], downloaded_formats:[] },
          },
        });
        await page.setViewportSize({ width, height:1000 });
        await page.goto(`${origin}/?view=home`);
        await page.locator("#your-case-entry").click();
        const target = accepted ? `${completionUrl}${closed ? "&view=closed" : ""}`
          : `/case/assets?case_id=${caseId}&attempt=3${closed ? "&view=closed" : ""}`;
        await expect(page).toHaveURL(`${origin}${target}`);
        await expect(page.locator("#account-tools")).toBeHidden();
        if (accepted) await expectAcceptedCompletionProgress(page);
        else await expect(page.locator('#demo-attempt-progress-list button[aria-current="step"]')).toContainText("3rd Attempt");
        await page.reload();
        await expect(page).toHaveURL(`${origin}${target}`);
        await page.locator("#your-case-entry").click();
        await expect(page).toHaveURL(`${origin}${target}`);
        expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
        fixture.verify();
      });
    }
  }
}

test("Your case does not reload the current closed asset attempt", async ({ page }) => {
  const currentUrl = `/case/assets?case_id=${caseId}&attempt=3&view=closed`;
  const fixture = await installFixtures(page, {
    authenticated:true, hasCase:false, workspaceStarted:true,
    extraReads:{
      [`/cases/${caseId}/workspace`]:{
        ...workspace, case:{ ...workspace.case, closed_at:closedAt, closed_reason:"stopped" },
        attempts:[1, 2, 3].map(ordinal => ({ ordinal, frozen:true,
          profile:{ metadata:{ asset_overview:workspace.asset_overview } } })),
      },
      "/api/v1/closed-cases":{ cases:[{
        id:caseId, title:"Closed final case", status:"settlement", closed_at:closedAt,
        closed_reason:"stopped",
      }] },
      [`/cases/${caseId}/asset-mediation/3`]:{ revision:1, attempt_ordinal:3, attempt_limit:3,
        sent:true, outcome:"rejected", completed:false, attempts_locked:false, stopped:false,
        notes:"", document_ids:[], sent_filenames:[], downloaded_formats:[] },
    },
  });
  await page.goto(`${origin}${currentUrl}`);
  await expect(page.locator("#case-assets-view")).toBeVisible();
  await expect(page.locator("#closed-case-view-banner")).toBeVisible();
  let mainFrameNavigations = 0;
  page.on("framenavigated", frame => {
    if (frame === page.mainFrame()) mainFrameNavigations++;
  });
  await page.locator("#your-case-entry").click();
  await page.waitForTimeout(100);
  expect(mainFrameNavigations).toBe(0);
  await expect(page).toHaveURL(`${origin}${currentUrl}`);
  expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
  fixture.verify();
});

test("Your case does not reload the current closed accepted completion", async ({ page }) => {
  const currentUrl = `/settlement-completion?case_id=${caseId}&asset_attempt=3&view=closed`;
  const fixture = await installFixtures(page, {
    authenticated:true, hasCase:false, workspaceStarted:true,
    extraReads:{
      [`/cases/${caseId}/workspace`]:{
        ...workspace, case:{ ...workspace.case, closed_at:closedAt, closed_reason:"accepted" },
        accepted_offer_url:`/settlement-completion?case_id=${caseId}&asset_attempt=3`,
        attempts:[1, 2, 3].map(ordinal => ({ ordinal, frozen:true,
          profile:{ metadata:{ asset_overview:workspace.asset_overview } } })),
      },
      "/api/v1/closed-cases":{ cases:[{
        id:caseId, title:"Closed accepted case", status:"settlement", closed_at:closedAt,
        closed_reason:"accepted",
      }] },
      [`/cases/${caseId}/asset-mediation/3`]:{ revision:1, attempt_ordinal:3, attempt_limit:3,
        sent:true, outcome:"accepted", completed:true, attempts_locked:true,
        notes:"", document_ids:[], sent_filenames:[], downloaded_formats:[] },
    },
  });
  await page.goto(`${origin}${currentUrl}`);
  await expectAcceptedCompletionProgress(page);
  await expect(page.locator("#settlement-completion-status")).toContainText("This case is closed");
  let mainFrameNavigations = 0;
  page.on("framenavigated", frame => {
    if (frame === page.mainFrame()) mainFrameNavigations++;
  });
  await page.locator("#your-case-entry").click();
  await page.waitForTimeout(100);
  expect(mainFrameNavigations).toBe(0);
  await expect(page).toHaveURL(`${origin}${currentUrl}`);
  expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
  fixture.verify();
});

for (const failure of ["foreign-target", "wrong-case", "stale-closure", "lookup"]) {
  test(`Your case rejects unverified closed final circle: ${failure}`, async ({ page }) => {
    let fail = true;
    const saved = { ...workspace, case:{ ...workspace.case, closed_at:closedAt },
      attempts:[{ ordinal:3, frozen:true, profile:{ metadata:{} } }] };
    const fixture = await installFixtures(page, { authenticated:true, hasCase:false,
      extraReads:{ "/api/v1/closed-cases":{ cases:[{ id:caseId, title:"Closed case",
        closed_at:closedAt, closed_reason:"stopped" }] } },
    });
    await page.route(`**/cases/${caseId}/workspace`, route => {
      if (fail && failure === "lookup") return route.fulfill({ status:503, json:{ detail:"Final circle unavailable." } });
      return route.fulfill({ json:{ ...saved,
        case:{ ...saved.case,
          ...(fail && failure === "wrong-case" ? { id:"wrong-case" } : {}),
          ...(fail && failure === "stale-closure" ? { closed_at:"2020-01-01T00:00:00Z" } : {}) },
        accepted_offer_url:fail && failure === "foreign-target"
          ? `https://foreign.invalid/settlement-completion?case_id=${caseId}&asset_attempt=3` : null,
      } });
    });
    await page.goto(`${origin}/?view=home`);
    await page.locator("#your-case-entry").click();
    await expect(page.locator("#dashboard-error")).toBeVisible();
    await expect(page.locator("#account-tools")).toBeHidden();
    await expect(page).toHaveURL(`${origin}/?view=case`);
    fail = false;
    await page.locator("#dashboard-retry").click();
    await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}&attempt=3&view=closed`);
    expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
    fixture.verify();
  });
}

test("closed-case Account actions place Delete after View, Reopen, and Export", async ({ page }) => {
  const fixture = await installFixtures(page, {
    authenticated: true,
    hasCase: false,
    extraReads: {
      "/api/v1/closed-cases": { cases: [{
        id: caseId, title: "Synthetic closed case", status: "finalized",
        closed_at: closedAt, closed_reason: "accepted",
      }] },
    },
  });
  await page.goto(`${origin}/?view=account`);
  await expect(page.locator("#account-profile #closed-cases-title")).toHaveText("Your case");
  await expect(page.locator("#account-active-case-section")).toBeHidden();
  await expect(page.getByRole("button", { name:"Active Case", exact:true })).toHaveCount(0);
  await expect(page.getByText("You have no active case.", { exact:true })).toHaveCount(0);
  const row = page.locator("#closed-case-list .closed-case-item");
  await expect(row).not.toContainText("Synthetic closed case");
  const actions = row.locator(".closed-case-actions button");
  await expect(actions).toHaveText(["View", "Reopen", "Export data", "Delete"]);
  await expect(actions.nth(0)).toHaveAccessibleName("View your case read-only");
  await expect(actions.nth(1)).toHaveAccessibleName("Reopen your case");
  await expect(actions.nth(2)).toHaveAccessibleName("Export all case data");
  await expect(actions.nth(3)).toHaveClass(/danger/);
  fixture.verify();
});

test("Account Your case header opens a closed case without loading the redirect page", async ({ page }) => {
  const closedCase = {
    id: caseId, title: "Synthetic closed case", status: "stopped",
    closed_at: closedAt, closed_reason: "stopped",
  };
  const fixture = await installFixtures(page, {
    authenticated:true,
    hasCase:false,
    extraReads:{
      "/api/v1/closed-cases":{ cases:[closedCase] },
      [`/cases/${caseId}/workspace`]:{ ...workspace,
        case:{ ...workspace.case, status:"stopped", closed_at:closedAt, closed_reason:"stopped" },
        accepted_offer_url:null,
        attempts:[{ ordinal:3, frozen:true, profile:{ metadata:{} } }] },
    },
  });
  await page.goto(`${origin}/?view=account`);
  await expect(page.locator("#your-case-entry")).toHaveAttribute("href", "/?view=case");
  const navigations = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) navigations.push(frame.url());
  });
  await page.locator("#your-case-entry").click();
  const destination = `/case/assets?case_id=${caseId}&attempt=3&view=closed`;
  await expect(page).toHaveURL(`${origin}${destination}`);
  expect(navigations).toEqual([`${origin}${destination}`]);
  expect(fixture.requests).not.toContain("GET /?view=case");
  fixture.verify();
});

for (const width of [1280, 320]) {
  for (const ordinal of [1, 3]) {
    test(`Account Active case card opens latest attempt #${ordinal} at ${width}px`, async ({ page }) => {
      const attempts = ordinal === 1 ? [] : [3, 1, 2].map(ordinal => ({ ordinal, frozen:true,
        profile:{ metadata:{ asset_overview:workspace.asset_overview } } }));
      const fixture = await installFixtures(page, {
        authenticated:true, mode:"wizard", workspaceStarted:true,
        extraReads:{
          [`/cases/${caseId}/workspace`]:{ ...workspace,
            attempts, accepted_offer_url:null },
          [`/cases/${caseId}/asset-mediation/${ordinal}`]:{ revision:1, sent:true, outcome:"accepted",
            completed:false, attempts_locked:false, attempt_ordinal:ordinal, attempt_limit:3,
            notes:"", document_ids:[], sent_filenames:[], downloaded_formats:[] },
        },
      });
      await page.setViewportSize({ width, height:1000 });
      await page.goto(`${origin}/?view=account`);
      await expect(page.locator("#account-profile #account-active-case-title")).toHaveText("Your case");
      await expect(page.locator("#closed-cases")).toBeHidden();
      await expect(page.locator("#account-active-case-section")).toHaveClass("account-case-row");
      const row = page.locator("#account-active-case-list .closed-case-item");
      await expect(row).not.toContainText("Synthetic regression case");
      await expect(row.locator(".closed-case-actions button")).toHaveText(["Export data", "Close case", `Go to attempt #${ordinal}`]);
      await expect(page.locator("#active-case-management, #settlement-case-delete")).toHaveCount(0);
      await expect(row.getByRole("button", { name:"Close case", exact:true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await expect(page.locator("#account-active-case")).toHaveCount(0);
      await expect(page.getByText("You have no active case.", { exact:true })).toHaveCount(0);
      await page.reload();
      const button = page.getByRole("button", { name:`Go to attempt #${ordinal}`, exact:true });
      await expect(button).toBeVisible();
      await expect(button).toBeEnabled();
      await button.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}&attempt=${ordinal}`);
      expect(fixture.requests.filter(request => request.startsWith("POST "))).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      fixture.verify();
    });
  }
}

test("Account Your case header navigates directly without loading a redirect page", async ({ page }) => {
  const fixture = await installFixtures(page, {
    authenticated:true,
    mode:"wizard",
    workspaceStarted:true,
    extraReads:{
      [`/cases/${caseId}/workspace`]:{ ...workspace,
        attempts:[{ ordinal:1, frozen:false, profile:{ metadata:{ asset_overview:workspace.asset_overview } } }],
        accepted_offer_url:null },
      [`/cases/${caseId}/asset-mediation/1`]:{ revision:1, sent:false, outcome:null,
        completed:false, attempts_locked:false, attempt_ordinal:1, attempt_limit:3,
        notes:"", document_ids:[], sent_filenames:[], downloaded_formats:[] },
    },
  });
  await page.goto(`${origin}/?view=account`);
  const destination = `/case/assets?case_id=${caseId}&attempt=1`;
  await expect(page.locator("#your-case-entry")).toHaveAttribute("href", destination);
  const navigations = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) navigations.push(frame.url());
  });
  await page.locator("#your-case-entry").click();
  await expect(page).toHaveURL(`${origin}${destination}`);
  expect(navigations).toEqual([`${origin}${destination}`]);
  expect(fixture.requests).not.toContain("GET /?view=case");
  fixture.verify();
});

test("signed-in Your case header opens a case directly from a non-case page", async ({ page }) => {
  const fixture = await installFixtures(page, {
    authenticated:true,
    mode:"wizard",
    workspaceStarted:true,
    extraReads:{
      [`/cases/${caseId}/workspace`]:{ ...workspace,
        attempts:[{ ordinal:1, frozen:false, profile:{ metadata:{ asset_overview:workspace.asset_overview } } }],
        accepted_offer_url:null },
      [`/cases/${caseId}/asset-mediation/1`]:{ revision:1, sent:false, outcome:null,
        completed:false, attempts_locked:false, attempt_ordinal:1, attempt_limit:3,
        notes:"", document_ids:[], sent_filenames:[], downloaded_formats:[] },
    },
  });
  await page.goto(`${origin}/pricing`);
  await expect(page.locator("#your-case-entry")).toBeVisible();
  await expect(page.locator("#your-case-entry")).toHaveAttribute("href", "/?view=case");
  const navigations = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) navigations.push(frame.url());
  });
  await page.locator("#your-case-entry").click();
  const destination = `/case/assets?case_id=${caseId}&attempt=1`;
  await expect(page).toHaveURL(`${origin}${destination}`);
  expect(navigations).toEqual([`${origin}${destination}`]);
  expect(fixture.requests).not.toContain("GET /?view=case");
  fixture.verify();
});

for (const width of [1280, 320]) {
  for (const kind of ["asset", "selection", "reopened", "reopened-selection"]) {
    test(`Account accepted card destination: ${kind} at ${width}px`, async ({ page }) => {
      const selectionId = "00000000-0000-4000-8000-000000000076";
      const reopened = kind.startsWith("reopened");
      const completionUrl = `/settlement-completion?case_id=${caseId}&${kind.includes("selection")
        ? `selection_id=${selectionId}` : "asset_attempt=3"}`;
      const saved = { ...workspace, case:{ ...workspace.case,
        attempts_locked_at:reopened ? closedAt : null },
        attempts:[1, 2, 3].map(ordinal => ({ ordinal, frozen:true,
          profile:{ metadata:{ asset_overview:workspace.asset_overview } } })),
        accepted_offer_url:completionUrl,
      };
      const fixture = await installFixtures(page, {
        authenticated:true, workspaceStarted:true,
        extraReads:{
          [`/cases/${caseId}/workspace`]:saved,
          [`/cases/${caseId}/asset-mediation/3`]:{ revision:1, attempt_ordinal:3, attempt_limit:3,
            sent:true, outcome:"accepted", notes:"", document_ids:[], sent_filenames:[],
            downloaded_formats:[], completed:reopened, attempts_locked:reopened },
          [`/cases/${caseId}/settlement-planning/selections/${selectionId}/offer-response`]:{
            outcome:"accepted", sent_confirmed:true, sent_documents_complete:true,
            attempts_locked:reopened,
          },
        },
      });
      await page.setViewportSize({ width, height:1000 });
      await page.goto(`${origin}/?view=account`);
      const label = reopened ? "Go to attempt #3" : "Go to offer accepted page";
      const actions = page.locator("#account-active-case-list .closed-case-actions button");
      await expect(actions).toHaveText(["Export data", "Close case", label]);
      await page.reload();
      const go = page.getByRole("button", { name:label, exact:true });
      await expect(go).toBeEnabled();
      await go.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${origin}${reopened ? `/case/assets?case_id=${caseId}&attempt=3` : completionUrl}`);
      if (reopened) {
        expect(saved.case.attempts_locked_at).toBe(closedAt);
        await expect(page.getByRole("button", { name:"Offer Accepted", exact:true })).toHaveCount(0);
      } else await expectAcceptedCompletionProgress(page);
      expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
      fixture.verify();
    });
  }
}

for (const outcome of ["rejected", "counteroffer"]) {
  test(`Account reopened ${outcome} without accepted target keeps latest attempt`, async ({ page }) => {
    const saved = { ...workspace, case:{ ...workspace.case, attempts_locked_at:closedAt },
      attempts:[{ ordinal:3, frozen:true, profile:{ metadata:{ asset_overview:workspace.asset_overview } } }],
      accepted_offer_url:null };
    const fixture = await installFixtures(page, { authenticated:true,
      extraReads:{
        [`/cases/${caseId}/workspace`]:saved,
        [`/cases/${caseId}/asset-mediation/3`]:{ revision:1, attempt_ordinal:3, attempt_limit:3,
          sent:true, outcome, completed:true, attempts_locked:true, stopped:false,
          notes:"", document_ids:[], sent_filenames:[], downloaded_formats:[] },
      } });
    await page.goto(`${origin}/?view=account`);
    await expect(page.getByRole("button", { name:"Go to offer accepted page", exact:true })).toHaveCount(0);
    await page.getByRole("button", { name:"Go to attempt #3", exact:true }).click();
    await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}&attempt=3`);
    await expect(page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first()).toBeDisabled();
    expect(saved.case.attempts_locked_at).toBe(closedAt);
    expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
    fixture.verify();
  });
}

for (const failure of ["foreign", "identity", "missing-context"]) {
  test(`Account accepted card rejects ${failure} target and permits retry`, async ({ page }) => {
    const saved = { ...workspace, accepted_offer_url:failure === "foreign"
      ? `https://foreign.invalid/settlement-completion?case_id=${caseId}&asset_attempt=1`
      : failure === "identity" ? "/settlement-completion?case_id=wrong&asset_attempt=1"
        : `/settlement-completion?case_id=${caseId}` };
    const fixture = await installFixtures(page, { authenticated:true,
      extraReads:{ [`/cases/${caseId}/workspace`]:saved,
        [`/cases/${caseId}/asset-mediation/1`]:{ revision:1, attempt_ordinal:1, attempt_limit:1,
          sent:true, outcome:"accepted", notes:"", document_ids:[], sent_filenames:[], downloaded_formats:[] } } });
    await page.goto(`${origin}/?view=account`);
    await expect(page.locator("#account-active-case-status")).toContainText("could not be verified");
    const retry = page.getByRole("button", { name:"Retry latest attempt", exact:true });
    await expect(retry).toBeEnabled();
    await expect(page).toHaveURL(`${origin}/?view=account`);
    saved.accepted_offer_url = `/settlement-completion?case_id=${caseId}&asset_attempt=1`;
    await retry.click();
    await expect(page).toHaveURL(`${origin}${saved.accepted_offer_url}`);
    expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
    fixture.verify();
  });
}

for (const acceptedAtLoad of [false, true]) {
  test(`Account card rechecks acceptance on activation: acceptedAtLoad=${acceptedAtLoad}`, async ({ page }) => {
    const completionUrl = `/settlement-completion?case_id=${caseId}&asset_attempt=1`;
    const saved = { ...workspace, accepted_offer_url:acceptedAtLoad ? completionUrl : null };
    const fixture = await installFixtures(page, { authenticated:true, workspaceStarted:true,
      extraReads:{ [`/cases/${caseId}/workspace`]:saved,
        [`/cases/${caseId}/asset-mediation/1`]:{ revision:1, attempt_ordinal:1, attempt_limit:1,
          sent:true, outcome:"accepted", notes:"", document_ids:[], sent_filenames:[], downloaded_formats:[] } } });
    await page.goto(`${origin}/?view=account`);
    const actions = page.locator("#account-active-case-list .closed-case-actions button");
    await expect(actions).toHaveText(["Export data", "Close case", acceptedAtLoad ? "Go to offer accepted page" : "Go to attempt #1"]);
    saved.accepted_offer_url = acceptedAtLoad ? null : completionUrl;
    await actions.nth(2).click();
    await expect(page).toHaveURL(`${origin}${acceptedAtLoad
      ? `/case/assets?case_id=${caseId}&attempt=1` : completionUrl}`);
    expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
    fixture.verify();
  });
}

for (const failure of ["closed", "finalized", "identity", "server", "attempts"]) {
  test(`Account Active case card blocks ${failure} workspace and allows retry`, async ({ page }) => {
    let fail = true;
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    const fixture = await installFixtures(page, { authenticated:true, workspaceStarted:true });
    await page.goto(`${origin}/?view=account`);
    await expect(page.getByRole("button", { name:"Go to attempt #1", exact:true })).toBeVisible();
    await expect(page.getByRole("button", { name:"Go to attempt #1", exact:true })).toBeEnabled();
    await page.route(`**/cases/${caseId}/workspace`, async route => {
      if (fail) {
        await pending;
        if (failure === "server") return route.fulfill({ status:503, json:{ detail:"Active case unavailable. Retry." } });
        return route.fulfill({ json:{ ...workspace,
          attempts:failure === "attempts" ? [{ ordinal:"3" }] : [],
          case:{ ...workspace.case,
          ...(failure === "closed" ? { closed_at:closedAt } : {}),
          ...(failure === "finalized" ? { status:"finalized" } : {}),
          ...(failure === "identity" ? { id:"wrong-case" } : {}),
        } } });
      }
      return route.fulfill({ json:workspace });
    });
    const button = page.locator("#account-active-case-list .closed-case-actions button").nth(2);
    await button.click();
    await expect(button).toBeDisabled();
    release();
    await expect(page.locator("#account-active-case-status")).toHaveAttribute("data-kind", "error");
    await expect(button).toBeEnabled();
    await expect(page.locator("#account-tools")).toBeVisible();
    await expect(page).toHaveURL(`${origin}/?view=account`);
    await expect(button).toHaveText("Retry latest attempt");
    fail = false;
    await button.click();
    await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}&attempt=1`);
    expect(fixture.requests.filter(request => request.startsWith("POST "))).toEqual([]);
    fixture.verify();
  });
}

test("Account with no case hides both case cards without an empty active message", async ({ page }) => {
  const fixture = await installFixtures(page, { authenticated:true, hasCase:false });
  await page.goto(`${origin}/?view=account`);
  await expect(page.locator("#account-active-case-section")).toBeHidden();
  await expect(page.locator("#closed-cases")).toBeHidden();
  await expect(page.locator("#account-active-case")).toHaveCount(0);
  await expect(page.getByText("You have no active case.", { exact:true })).toHaveCount(0);
  await expect(page).toHaveURL(`${origin}/?view=account`);
  expect(fixture.requests.filter(request => request.startsWith("POST "))).toEqual([]);
  fixture.verify();
});

test("Account card rechecks and opens a newly added latest attempt", async ({ page }) => {
  const saved = { ...workspace, attempts:[{ ordinal:1, frozen:true, profile:{ metadata:{} } }] };
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:saved } });
  await page.goto(`${origin}/?view=account`);
  const go = page.getByRole("button", { name:"Go to attempt #1", exact:true });
  await expect(go).toBeEnabled();
  saved.attempts.push({ ordinal:3, frozen:false, profile:{ metadata:{} } });
  await go.click();
  await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}&attempt=3`);
  fixture.verify();
});

test("Account card initial lookup and export failures remain explicit and retryable", async ({ page }) => {
  let lookupFails = true;
  let exportFails = true;
  const saved = { ...workspace, attempts:[{ ordinal:3, frozen:false, profile:{ metadata:{} } }] };
  const fixture = await installFixtures(page, { authenticated:true });
  await page.route(`**/cases/${caseId}/workspace`, route => lookupFails
    ? route.fulfill({ status:503, json:{ detail:"Latest attempt lookup unavailable." } })
    : route.fulfill({ json:saved }));
  await page.route(`**/cases/${caseId}/export`, route => exportFails
    ? route.fulfill({ status:503, json:{ detail:"Export unavailable. Please retry." } })
    : route.fulfill({ contentType:"application/zip", body:"PK-test-export" }));
  await page.goto(`${origin}/?view=account`);
  const row = page.locator("#account-active-case-list");
  await expect(page.locator("#account-active-case-status")).toHaveText("Latest attempt lookup unavailable.");
  await expect(row.getByRole("button", { name:"Retry latest attempt", exact:true })).toBeEnabled();
  await expect(row.getByRole("button", { name:/Go to attempt/ })).toHaveCount(0);
  const exportButton = row.getByRole("button", { name:"Export all case data", exact:true });
  await exportButton.click();
  await expect(page.locator("#account-active-case-status")).toHaveText("Export unavailable. Please retry.");
  await expect(exportButton).toBeEnabled();
  exportFails = false;
  const downloading = page.waitForEvent("download");
  await exportButton.click();
  expect((await downloading).suggestedFilename()).toBe(`case-${caseId}-export.zip`);
  lookupFails = false;
  await row.getByRole("button", { name:"Retry latest attempt", exact:true }).click();
  await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}&attempt=3`);
  fixture.verify();
});

test.describe("Your case entry never flashes the homepage", () => {
  test("initial HTML hides homepage before application execution", async ({ page }) => {
    const firstScriptOnly = html.replace(/<script>[\s\S]*?<\/script>/g, (script, offset) =>
      offset === html.indexOf("<script>") ? script : "");
    await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: firstScriptOnly }));
    await page.goto(`${origin}/?view=case`);
    await expect(page.locator("html")).toHaveAttribute("data-session-checking", "true");
    await expect(page.locator(".hero")).toBeHidden();
  });

  for (const width of [1280, 320]) {
    test(`different final destination keeps the gated entry at ${width}px`, async ({ page }) => {
      const fixture = await installFixtures(page, {
        authenticated: true,
        extraReads: {
          [`/cases/${caseId}/workspace`]: {
            ...workspace,
            attempts: [1, 2].map(ordinal => ({ ordinal, frozen: true,
              profile: { metadata: { asset_overview: workspace.asset_overview } } })),
          },
        },
      });
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(() => {
        window.homepageFrames = [];
        const check = () => {
          const hero = document.querySelector(".hero");
          if (new URLSearchParams(location.search).get("view") === "case" && hero
            && getComputedStyle(hero).visibility === "visible" && hero.getBoundingClientRect().height > 0) {
            window.homepageFrames.push("homepage");
          }
          requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      });
      await page.goto(`${origin}/case/assets?case_id=${caseId}&attempt=1`);
      await expect(page.locator("#your-case-entry")).toBeVisible();
      let releaseDashboard;
      let releaseWorkspace;
      let workspaceRequested = false;
      const dashboardPending = new Promise(resolve => { releaseDashboard = resolve; });
      const workspacePending = new Promise(resolve => { releaseWorkspace = resolve; });
      await page.route("**/api/v1/dashboard/status", async route => {
        await dashboardPending;
        await route.fallback();
      });
      await page.route(`**/cases/${caseId}/workspace`, async route => {
        workspaceRequested = true;
        await workspacePending;
        await route.fallback();
      });
      try {
        await page.locator("#your-case-entry").click();
        await expect(page).toHaveURL(`${origin}/?view=case`);
        await expect(page.locator("#dashboard-loading")).toBeVisible();
        await expect(page.locator(".hero")).toBeHidden();
        await page.waitForTimeout(100);
        expect(await page.evaluate(() => window.homepageFrames)).toEqual([]);
        await page.reload();
        await expect(page.locator("#dashboard-loading")).toBeVisible();
        await expect(page.locator(".hero")).toBeHidden();
        releaseDashboard();
        await expect.poll(() => workspaceRequested).toBe(true);
        await page.waitForTimeout(100);
        await expect(page.locator(".hero")).toBeHidden();
        expect(await page.evaluate(() => window.homepageFrames)).toEqual([]);
        releaseWorkspace();
        await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}&attempt=2`);
      } finally {
        releaseDashboard();
        releaseWorkspace();
      }
      fixture.verify();
    });
  }

  for (const state of ["signed-out", "unavailable", "no-case"]) {
    test(`${state} resolves without a stuck render gate`, async ({ page }) => {
      const fixture = await installFixtures(page, {
        authenticated: state !== "signed-out", hasCase: false,
        dashboardStatus: state === "unavailable" ? 503 : 200,
      });
      await page.goto(`${origin}/?view=case`);
      if (state === "signed-out") await expect(page.locator(".hero")).toBeVisible();
      else if (state === "unavailable") await expect(page.locator("#dashboard-error")).toBeVisible();
      else await expect(page.locator("#wizard-demo")).toBeVisible();
      await expect(page.locator("html")).not.toHaveAttribute("data-session-checking");
      if (state !== "signed-out") await expect(page.locator(".hero")).toBeHidden();
      fixture.verify();
    });
  }
});

test("homepage Your case with no saved case opens information gathering", async ({ page }) => {
  const fixture = await installFixtures(page, { authenticated:true, hasCase:false });
  await page.goto(`${origin}/?view=home`);
  await page.locator("#your-case-entry").click();
  await expect(page.locator("#wizard-demo")).toBeVisible();
  await expect(page.locator("#account-tools")).toBeHidden();
  expect(fixture.requests).toContain("POST /cases");
  fixture.verify();
});

test("View opens a closed case read-only without reopening or mutating it", async ({ page }) => {
  const closedWorkspace = {
    ...workspace,
    case: {
      ...workspace.case,
      status: "finalized",
      closed_at: closedAt,
      closed_reason: "stopped",
      attempts_locked_at: closedAt,
      metadata_json: { case_title: "Synthetic closed case" },
    },
    attempts: [{ ordinal: 1, frozen: false, profile: null }],
  };
  const fixture = await installFixtures(page, {
    authenticated: true,
    hasCase: false,
    extraReads: {
      "/api/v1/closed-cases": { cases: [{
        id: caseId, title: "Synthetic closed case", status: "finalized",
        closed_at: closedAt, closed_reason: "stopped",
      }] },
      [`/cases/${caseId}/workspace`]: closedWorkspace,
    },
  });
  await page.goto(`${origin}/?view=account`);
  await page.getByRole("button", { name: "View your case read-only" }).click();
  await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}&view=closed`);
  await expect(page.locator("#closed-case-view-banner")).toBeVisible();
  await expect(page.locator("#closed-case-view-banner")).toContainText("Closed case");
  await expect(page.locator("#closed-case-view-banner")).toContainText("Read-only");
  await expect(page.locator("#closed-case-view-status")).toContainText(
    "Negotiation attempts remain permanently read-only, even after reopening for review and export.",
  );
  await expect(page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true })).toHaveCount(0);
  await expect(page.locator("#case-asset-layout .settlement-export-actions")).toBeHidden();
  await expect(page.locator("#demo-file-management-link")).toHaveCount(0);
  expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
  await expect(page.locator("#closed-case-view-banner a")).toHaveCount(0);
  await page.locator("#account-tools-link").click();
  await expect(page).toHaveURL(`${origin}/?view=account`);
  await expect(page.locator("#closed-case-list .closed-case-item")).toHaveCount(1);
  fixture.verify();
});

test("Account reopen opens the last attempt and hides accepted progress on later visits", async ({ page }) => {
  const completionUrl = `/settlement-completion?case_id=${caseId}&asset_attempt=3`;
  const saved = { ...workspace, accepted_offer_url:completionUrl,
    case:{ ...workspace.case, status:"finalized", closed_at:closedAt, closed_reason:"accepted",
      attempts_locked_at:closedAt, metadata_json:{ workflow_mode:"wizard", wizard_completed:true, resume_stage:"wizard" } },
    attempts:[1, 2, 3].map(ordinal => ({ ordinal, frozen:true,
      profile:{ metadata:{ asset_overview:workspace.asset_overview } } })),
  };
  let fixture;
  fixture = await installFixtures(page, {
    authenticated:true, hasCase:false, mode:"wizard", workspaceStarted:true,
    extraReads:{
      "/api/v1/closed-cases":{ cases:[{ id:caseId, title:"Synthetic case", closed_at:closedAt, closed_reason:"accepted" }] },
      [`/cases/${caseId}/workspace`]:saved,
      [`/cases/${caseId}/asset-mediation/3`]:{ revision:1, attempt_ordinal:3, attempt_limit:3, sent:true,
        outcome:"accepted", completed:true, attempts_locked:true, notes:"", document_ids:[], sent_filenames:[], downloaded_formats:[] },
    },
    mutationHandler:request => {
      expect(new URL(request.url()).pathname).toBe(`/cases/${caseId}/reopen`);
      saved.case = { ...saved.case, status:"settlement", closed_at:null, closed_reason:null };
      fixture.setHasCase(true);
      return { body:{ id:caseId, status:"settlement", closed_at:null, closed_reason:null } };
    },
  });
  await page.goto(`${origin}/?view=account`);
  await page.getByRole("button", { name:"Reopen your case", exact:true }).click();
  const latest = `${origin}/case/assets?case_id=${caseId}&attempt=3`;
  await expect(page).toHaveURL(latest);
  await expect(page.locator('#demo-attempt-progress-list button[data-ordinal="3"]')).toHaveAttribute("aria-current", "step");
  await expect(page.getByRole("button", { name:"Offer Accepted", exact:true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name:"Offer Accepted", exact:true })).toHaveCount(0);
  await page.goto(`${origin}/?view=account`);
  await expect(page.getByRole("button", { name:"Go to attempt #3", exact:true })).toBeVisible();
  await page.locator("#your-case-entry").click();
  await expect(page).toHaveURL(latest);
  await expect(page.locator("#demo-file-management-link")).toHaveCount(0);
  await expect(page.getByRole("button", { name:"Offer Accepted", exact:true })).toHaveCount(0);
  for (const oldCompletion of [completionUrl, `/settlement-completion?case_id=${caseId}&selection_id=00000000-0000-4000-8000-000000000076`]) {
    await page.goto(`${origin}${oldCompletion}`);
    await expect(page).toHaveURL(latest);
    await expect(page.getByRole("button", { name:"Offer Accepted", exact:true })).toHaveCount(0);
  }
  expect(saved.accepted_offer_url).toBe(completionUrl);
  expect(saved.case.attempts_locked_at).toBe(closedAt);
  expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([`POST /cases/${caseId}/reopen`]);
  fixture.verify();
});

test("Account reopen without saved attempts returns to information gathering", async ({ page }) => {
  const saved = { ...workspace, case:{ ...workspace.case, status:"finalized", closed_at:closedAt,
    closed_reason:"stopped", attempts_locked_at:closedAt, metadata_json:{ workflow_mode:"wizard", resume_stage:"wizard" } } };
  let fixture;
  fixture = await installFixtures(page, {
    authenticated:true, hasCase:false, mode:"wizard",
    extraReads:{
      "/api/v1/closed-cases":{ cases:[{ id:caseId, title:"Synthetic case", closed_at:closedAt, closed_reason:"stopped" }] },
      [`/cases/${caseId}/workspace`]:saved,
    },
    mutationHandler:() => {
      saved.case = { ...saved.case, status:"draft", closed_at:null, closed_reason:null };
      fixture.setHasCase(true);
      return { body:{ id:caseId, status:"draft", closed_at:null, closed_reason:null } };
    },
  });
  await page.goto(`${origin}/?view=account`);
  await page.getByRole("button", { name:"Reopen your case", exact:true }).click();
  await expect(page).toHaveURL(`${origin}/onboarding/wizard?case_id=${caseId}`);
  await expect(page.locator("#wizard-save-status")).toContainText("Restored the draft saved to your case");
  await expect(page.locator("#wizard-draft-fields")).toBeEnabled();
  await expect(page.getByRole("button", { name:"Offer Accepted", exact:true })).toHaveCount(0);
  expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([
    `POST /cases/${caseId}/reopen`, `POST /cases/${caseId}/workspace-entry`,
  ]);
  fixture.verify();
});

test("Account rejects an unverified reopen response without navigating", async ({ page }) => {
  const fixture = await installFixtures(page, {
    authenticated:true, hasCase:false,
    extraReads:{ "/api/v1/closed-cases":{ cases:[{
      id:caseId, title:"Synthetic case", closed_at:closedAt, closed_reason:"stopped",
    }] } },
    mutationHandler:() => ({ body:{ id:"wrong-case", status:"draft", closed_at:null, closed_reason:null } }),
  });
  await page.goto(`${origin}/?view=account`);
  await page.getByRole("button", { name:"Reopen your case", exact:true }).click();
  await expect(page).toHaveURL(`${origin}/?view=account`);
  await expect(page.locator("#closed-cases-status")).toContainText("reopened case could not be verified");
  await expect(page.getByRole("button", { name:"Reopen your case", exact:true })).toBeEnabled();
  fixture.verify();
});

for (const state of ["open", "closed", "closed-direct"]) {
  test(`case attempt milestone and asset controls reflect ${state} case state`, async ({ page }) => {
    const closed = state !== "open";
    const overview = { revision:1, overview:{
      snapshots:[{ date:"2025-01-01", balances:[
        { category:"Synthetic balance", you_cents:8000, other_cents:2000 },
      ] }], document_assets:documentAssetRows(),
      milestones:[
        { label:"Marriage", date:"2025-01-01", intake_key:"marriage" },
        { label:"Synthetic custom date", date:"2026-01-01" },
      ],
    } };
    const saved = { ...workspace, case:{ ...workspace.case,
      ...(closed ? { closed_at:closedAt, closed_reason:"stopped", attempts_locked_at:closedAt } : {}),
    }, asset_overview:overview, attempts:[1, 2].map(ordinal => ({
      ordinal, frozen:ordinal === 1,
      profile:{ metadata:{ asset_overview:overview } },
    })) };
    const fixture = await installFixtures(page, {
      authenticated:true, hasCase:!closed,
      extraReads:{
        [`/cases/${caseId}/workspace`]:saved,
        "/api/v1/closed-cases":{ cases:closed ? [{
          id:caseId, closed_at:closedAt, closed_reason:"stopped",
        }] : [] },
      },
    });
    for (const ordinal of closed ? [1, 2] : [2]) {
      await page.goto(`${origin}/case/assets?case_id=${caseId}&attempt=${ordinal}${state === "closed" ? "&view=closed" : ""}`);
      await page.locator("#milestone-manager-case summary").click();
      const milestones = page.locator("#standard-milestone-list-case");
      await expect(milestones).toContainText("Marriage · 2025-01-01");
      await expect(milestones).toContainText("Synthetic custom date · 2026-01-01");
      const rows = page.locator("#asset-table-rows-case");
      await expect(rows).toContainText("Fictional home");
      await expect(rows).toContainText("Synthetic balance");
      if (closed) {
        await expect(milestones.locator("button:visible")).toHaveCount(0);
        await expect(page.locator("#custom-milestone-form-case")).toBeHidden();
        await expect(page.locator("#milestone-manager-case").getByText("Custom dates", { exact:true })).toBeHidden();
        await expect(page.locator("#milestone-manager-case").getByText("Add any case-specific dates you want to see on the timeline.")).toBeHidden();
        await expect(rows.getByRole("button", { name:"Edit values", exact:true })).toHaveCount(0);
        await expect(page.locator("#case-asset-layout th.asset-row-actions")).toBeHidden();
        await expect(page.locator("#asset-milestone-selector-case")).toBeEnabled();
        await page.locator("#asset-milestone-selector-case").selectOption("2025-01-01");
        await expect(page.locator("#asset-milestone-status-case")).toContainText("Marriage (2025-01-01)");
      } else {
        await expect(milestones.getByRole("button", { name:"Edit", exact:true })).toHaveCount(2);
        await expect(milestones.getByRole("button", { name:"Remove", exact:true })).toHaveCount(1);
        await expect(page.locator("#custom-milestone-form-case")).toBeVisible();
        await expect(rows.getByRole("button", { name:"Edit values", exact:true }).first()).toBeEnabled();
      }
    }
    expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
    fixture.verify();
  });
}

for (const kind of ["asset", "selection"]) {
  for (const closed of [false, true]) {
    test(`accepted progress remains available without file management: ${kind}, ${closed ? "closed" : "open"}`, async ({ page }) => {
      const selectionId = "00000000-0000-4000-8000-000000000076";
      const completionUrl = `/settlement-completion?case_id=${caseId}&${kind === "asset" ? "asset_attempt=3" : `selection_id=${selectionId}`}`;
      const fixture = await installFixtures(page, {
        authenticated: true, hasCase: !closed,
        extraReads: {
          "/api/billing/account/entitlement": { status: "paid" },
          "/api/v1/closed-cases": { cases: closed ? [{
            id: caseId, title: "Synthetic closed case", closed_at: closedAt, closed_reason: "accepted",
          }] : [] },
          [`/cases/${caseId}/workspace`]: {
            ...workspace, accepted_offer_url: completionUrl,
            case: { ...workspace.case, status: closed ? "finalized" : "settlement",
              closed_at: closed ? closedAt : null, closed_reason: closed ? "accepted" : null,
              attempts_locked_at: closed ? closedAt : null },
            attempts: [1, 2, 3].map(ordinal => ({
              ordinal, frozen: true, profile: { ...workspace.case, metadata: {} },
            })),
          },
          [`/cases/${caseId}/asset-mediation/3`]: {
            revision: 1, attempt_ordinal: 3, attempt_limit: 3, sent: true, outcome: "accepted",
            notes: "", document_ids: [], sent_filenames: [], downloaded_formats: [],
            stopped: false, completed: true, attempts_locked: closed,
          },
          [`/cases/${caseId}/settlement-planning/selections/${selectionId}/offer-response`]: {
            outcome: "accepted", sent_confirmed: true, sent_documents_complete: true, attempts_locked: closed,
          },
        },
      });
      await page.goto(`${origin}${completionUrl}${closed ? "&view=closed" : ""}`);
      await expectAcceptedCompletionProgress(page);
      await expect(page.getByRole("link", { name: "Asset Overview", exact: true })).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Case file management", exact: true })).toHaveCount(0);
      const accepted = page.getByRole("button", { name: "Offer Accepted", exact: true });
      await expect(accepted).toHaveAttribute("aria-current", "step");
      await expect(accepted).toHaveAttribute("data-state", "current");
      await expect(accepted).toBeDisabled();
      await expect(page.locator('#demo-attempt-progress-list button[data-ordinal="3"]')).toHaveAttribute("data-state", "past");
      await expect(page.locator('#demo-attempt-progress-list [aria-current="step"]')).toHaveCount(1);
      await page.reload();
      await expect(accepted).toHaveAttribute("aria-current", "step");
      await expect(page).toHaveURL(`${origin}${completionUrl}${closed ? "&view=closed" : ""}`);
      await page.locator('#demo-attempt-progress-list button[data-ordinal="1"]').click();
      await expect(page.locator("#case-assets-view")).toBeVisible();
      await expect(page.getByRole("link", { name: "Asset Overview", exact: true })).toHaveCount(0);
      await expect(page.locator('#demo-attempt-progress-list button[data-ordinal="1"]')).toHaveAttribute("aria-current", "step");
      await page.reload();
      await expect(page.locator('#demo-attempt-progress-list button[data-ordinal="1"]')).toHaveAttribute("aria-current", "step");
      await page.locator('#demo-attempt-progress-list button[data-ordinal="3"]').click();
      await expect(page.locator("#case-assets-view")).toBeVisible();
      await expect(page.locator('#demo-attempt-progress-list button[data-ordinal="3"]')).toHaveAttribute("aria-current", "step");
      expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
      fixture.verify();
    });
  }
}

for (const kind of ["asset", "selection"]) {
  for (const width of [1280, 390, 320]) {
    test(`Account View opens closed accepted completion directly: ${kind} at ${width}px`, async ({ page }) => {
      const selectionId = "00000000-0000-4000-8000-000000000076";
      const completionUrl = `/settlement-completion?case_id=${caseId}&${kind === "asset" ? "asset_attempt=2" : `selection_id=${selectionId}`}`;
      const fixture = await installFixtures(page, {
        authenticated: true, hasCase: false,
        extraReads: {
          "/api/v1/closed-cases": { cases: [{
            id: caseId, title: "Accepted regression case", status: "finalized",
            closed_at: closedAt, closed_reason: "accepted",
          }] },
          [`/cases/${caseId}/workspace`]: {
            ...workspace, accepted_offer_url: completionUrl,
            case: { ...workspace.case, status: "finalized", closed_at: closedAt, closed_reason: "accepted" },
          },
          [`/cases/${caseId}/asset-mediation/2`]: {
            revision: 1, attempt_ordinal: 2, attempt_limit: 3, sent: true,
            outcome: "accepted", completed: true, attempts_locked: true,
          },
          [`/cases/${caseId}/settlement-planning/selections/${selectionId}/offer-response`]: {
            outcome: "accepted", sent_confirmed: true, sent_documents_complete: true, attempts_locked: true,
          },
        },
      });
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${origin}/?view=account`);
      await page.getByRole("button", { name: "View your case read-only" }).click();
      await expect(page).toHaveURL(`${origin}${completionUrl}&view=closed`);
      await expect(page.locator("#settlement-completion-demo-content")).toBeVisible();
      await expectClosedCompletionActions(page);
      await expectAcceptedCompletionProgress(page);
      expect(fixture.requests.filter(request => request.includes("/case/assets"))).toEqual([]);
      expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
      fixture.verify();
    });
  }
}

for (const invalid of ["missing-target", "wrong-case", "reopened", "stale-closure", "foreign-target"]) {
  test(`Account View reports an unverifiable accepted case: ${invalid}`, async ({ page }) => {
    const fixture = await installFixtures(page, {
      authenticated: true, hasCase: false,
      extraReads: {
        "/api/v1/closed-cases": { cases: [{
          id: caseId, title: "Unverifiable accepted case", status: "finalized",
          closed_at: closedAt, closed_reason: "accepted",
        }] },
        [`/cases/${caseId}/workspace`]: {
          ...workspace,
          accepted_offer_url: invalid === "missing-target" ? null
            : `${invalid === "foreign-target" ? "https://example.invalid" : ""}/settlement-completion?case_id=${caseId}&asset_attempt=1`,
          case: {
            ...workspace.case, id: invalid === "wrong-case" ? "another-case" : caseId,
            closed_at: invalid === "reopened" ? null : invalid === "stale-closure" ? "2026-10-26T18:30:00Z" : closedAt,
            closed_reason: "accepted",
          },
        },
      },
    });
    await page.goto(`${origin}/?view=account`);
    const view = page.getByRole("button", { name: "View your case read-only" });
    await view.click();
    await expect(page.locator("#closed-cases-status")).toContainText("could not be verified");
    await expect(page).toHaveURL(`${origin}/?view=account`);
    await expect(view).toBeEnabled();
    expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
    fixture.verify();
  });
}

test("Account accepted View reports lookup failure and allows retry", async ({ page }) => {
  const fixture = await installFixtures(page, {
    authenticated: true, hasCase: false,
    extraReads: {
      "/api/v1/closed-cases": { cases: [{
        id: caseId, title: "Unavailable accepted case", status: "finalized",
        closed_at: closedAt, closed_reason: "accepted",
      }] },
    },
  });
  let lookups = 0;
  await page.route(`**/cases/${caseId}/workspace`, (route) => {
    lookups += 1;
    return route.fulfill({ status: 503, contentType: "application/json",
      body: JSON.stringify({ detail: "Accepted case unavailable. Please retry." }) });
  });
  await page.goto(`${origin}/?view=account`);
  const view = page.getByRole("button", { name: "View your case read-only" });
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    await view.click();
    await expect(page.locator("#closed-cases-status")).toHaveText("Accepted case unavailable. Please retry.");
    await expect(view).toBeEnabled();
    expect(lookups).toBe(attempt);
    await expect(page).toHaveURL(`${origin}/?view=account`);
  }
  fixture.verify();
});

for (const reason of ["accepted", "stopped"]) {
  test(`closed ${reason} case uses past-attempt styling without a closed-view parameter`, async ({ page }) => {
    const fixture = await installFixtures(page, {
      authenticated: true,
      extraReads: {
        [`/cases/${caseId}/workspace`]: {
          ...workspace,
          case: { ...workspace.case, status: "finalized", closed_at: closedAt, closed_reason: reason },
        },
      },
    });
    await page.goto(`${origin}/case/assets?case_id=${caseId}`);
    const attempt = page.locator('#demo-attempt-progress-list button[data-ordinal="1"]');
    await expect(attempt).toHaveAttribute("data-state", "past");
    await expect(attempt).toHaveAccessibleName("1st Attempt, read-only");
    await expect(page.locator("#demo-attempt-progress-status")).toHaveText("All attempts are read-only. This case is closed.");
    fixture.verify();
  });
}

for (const width of [1280, 390, 320]) {
  for (const ordinal of [1, 2]) {
    test(`closed accepted case has a read-only completion shortcut: attempt ${ordinal} at ${width}px`, async ({ page }) => {
      const state = {
        revision: 1, attempt_ordinal: ordinal, attempt_limit: 3, sent: true,
        outcome: "accepted", notes: "", document_ids: [], sent_filenames: ["proposal.docx", "schedule.xlsx"],
        selection: null, downloaded_formats: ["docx", "xlsx"], stopped: false, completed: true,
        accepted_document_ids: [], attempts_locked: true,
      };
      const completionUrl = `/settlement-completion?case_id=${caseId}&asset_attempt=${ordinal}`;
      const closedWorkspace = {
        ...workspace,
        accepted_offer_url: completionUrl,
        case: { ...workspace.case, status: "finalized", closed_at: closedAt,
          closed_reason: "accepted", attempts_locked_at: closedAt },
        attempts: Array.from({ length: ordinal }, (_, index) => ({
          ordinal: index + 1, frozen: true, profile: { ...workspace.case, metadata: {} },
        })),
      };
      const fixture = await installFixtures(page, {
        authenticated: true, hasCase: false,
        extraReads: {
          "/api/billing/account/entitlement": { status: ordinal === 1 ? "free" : "paid" },
          "/api/v1/closed-cases": { cases: [{
            id: caseId, title: "Synthetic accepted case", status: "finalized",
            closed_at: closedAt, closed_reason: "accepted",
          }] },
          [`/cases/${caseId}/workspace`]: closedWorkspace,
          [`/cases/${caseId}/asset-mediation/${ordinal}`]: state,
        },
      });
      await page.setViewportSize({ width, height: 900 });
      const assetsUrl = `/case/assets?case_id=${caseId}&view=closed`;
      await page.goto(`${origin}${assetsUrl}`);
      const status = page.locator("#settlement-demo-response-status-case");
      const next = page.locator("#settlement-demo-response-next-case");
      await expect(status).toHaveText("The offer was accepted. You are viewing a closed case.");
      await expect(next).toBeVisible();
      await expect(next).toBeDisabled();
      await next.dispatchEvent("click");
      await expect(page).toHaveURL(`${origin}${assetsUrl}`);
      const accepted = page.getByRole("button", { name: "Offer Accepted", exact: true });
      await expect(accepted).toBeEnabled();
      await expect(accepted.locator(".demo-attempt-circle")).toBeVisible();
      await expect(page.locator("#demo-attempt-progress-list li").last()).toContainText("Offer Accepted");
      await expect(page.locator("#demo-attempt-progress-list button")).toHaveCount(ordinal + 2);
      const lastAttempt = page.locator(`#demo-attempt-progress-list button[data-ordinal="${ordinal}"]`);
      await expect(lastAttempt).toHaveAttribute("data-state", "past");
      await expect(lastAttempt).toHaveAccessibleName(`${ordinal === 1 ? "1st" : "2nd"} Attempt, read-only`);
      await expect(page.locator("#demo-attempt-progress-status")).toHaveText("All attempts are read-only. This case is closed.");
      if (ordinal > 1) {
        const colors = await page.locator("#demo-attempt-progress-list button[data-ordinal] .demo-attempt-circle").evaluateAll(
          circles => circles.map(circle => {
            const style = getComputedStyle(circle);
            return [style.backgroundColor, style.borderColor, style.color];
          }),
        );
        expect(colors[1]).toEqual(colors[0]);
        await page.getByRole("button", { name: "1st Attempt, read-only", exact: true }).click();
        await expect(page).toHaveURL(`${origin}${assetsUrl}&attempt=1`);
        await expect(accepted).toBeEnabled();
      }
      await expect(page.locator("#demo-file-management-link")).toHaveCount(0);
      await expect(accepted).toBeEnabled();
      await expect(lastAttempt).toHaveAttribute("data-state", "past");
      await page.reload();
      await expect(accepted).toBeEnabled();
      await accepted.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${origin}${completionUrl}&view=closed`);
      await expect(page.locator("#settlement-completion-demo-content")).toBeVisible();
      await expectClosedCompletionActions(page);
      await expectAcceptedCompletionProgress(page);
      await page.reload();
      await expectAcceptedCompletionProgress(page);
      if (ordinal > 1) {
        await page.getByRole("button", { name: "1st Attempt, read-only", exact: true }).click();
        await expect(page).toHaveURL(`${origin}${assetsUrl}&attempt=1`);
        await accepted.click();
        await expectAcceptedCompletionProgress(page);
      }
      await page.locator("#settlement-completion-close-case").dispatchEvent("click");
      await page.getByRole("button", { name: `${ordinal === 1 ? "1st" : "2nd"} Attempt, read-only`, exact: true }).click();
      await expect(page).toHaveURL(`${origin}${assetsUrl}&attempt=${ordinal}`);
      await expect(status).toHaveText("The offer was accepted. You are viewing a closed case.");
      await expect(next).toBeDisabled();
      expect(fixture.requests.filter((request) => !request.startsWith("GET "))).toEqual([]);
      fixture.verify();
    });
  }
}

for (const kind of ["asset", "selection"]) {
  for (const lifecycle of ["open", "reopened"]) {
    for (const width of [1280, 320]) {
      test(`accepted progress follows case lifecycle while reviewing attempts: ${kind}, ${lifecycle}, ${width}px`, async ({ page }) => {
        const selectionId = "00000000-0000-4000-8000-000000000076";
        const completionUrl = `/settlement-completion?case_id=${caseId}&${kind === "asset" ? "asset_attempt=3" : `selection_id=${selectionId}`}${lifecycle === "reopened" ? "&review=reopened" : ""}`;
        const fixture = await installFixtures(page, {
          authenticated: true,
          extraReads: {
            "/api/billing/account/entitlement": { status: "paid" },
            [`/cases/${caseId}/workspace`]: {
              ...workspace, accepted_offer_url: completionUrl,
              case: { ...workspace.case, attempts_locked_at: lifecycle === "reopened" ? closedAt : null },
              attempts: [1, 2, 3].map(ordinal => ({
                ordinal, frozen: true, profile: { ...workspace.case, metadata: {} },
              })),
            },
            [`/cases/${caseId}/asset-mediation/3`]: {
              revision: 1, attempt_ordinal: 3, attempt_limit: 3, sent: true, outcome: "accepted",
              notes: "", document_ids: [], sent_filenames: [], downloaded_formats: [],
              stopped: false, completed: true, attempts_locked: lifecycle === "reopened",
            },
            [`/cases/${caseId}/settlement-planning/selections/${selectionId}/offer-response`]: {
              outcome: "accepted", sent_confirmed: true, sent_documents_complete: true,
              attempts_locked: lifecycle === "reopened",
            },
          },
        });
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${origin}${completionUrl}`);
        await expectAcceptedCompletionProgress(page);
        for (const ordinal of [3, 2, 1]) {
          await page.locator(`#demo-attempt-progress-list button[data-ordinal="${ordinal}"]`).click();
          await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}&attempt=${ordinal}`);
          const accepted = page.getByRole("button", { name: "Offer Accepted", exact: true });
          for (const refresh of [false, true]) {
            if (refresh) await page.reload();
            if (lifecycle === "reopened") {
              await expect(accepted).toHaveCount(0);
            } else {
              await expect(accepted).toBeVisible();
              await expect(accepted).toBeEnabled();
              await expect(accepted).toHaveAttribute("data-state", "current");
              await expect(accepted).not.toHaveAttribute("aria-current");
            }
            await expect(page.locator(`#demo-attempt-progress-list button[data-ordinal="${ordinal}"]`))
              .toHaveAttribute("aria-current", "step");
            await expectViewedAttemptHighlight(page, ordinal);
            if (ordinal < 3) await expect(page.locator("#demo-attempt-progress-status"))
              .toHaveText(`Viewing ${ordinal === 1 ? "1st" : "2nd"} Attempt read-only.`);
            if (lifecycle === "open") {
              expect(await accepted.locator(".demo-attempt-circle").evaluate(circle => {
                const style = getComputedStyle(circle);
                const sample = document.createElement("span");
                sample.style.backgroundColor = "var(--green)";
                circle.append(sample);
                const expected = getComputedStyle(sample).backgroundColor;
                sample.remove();
                return style.backgroundColor === expected;
              })).toBe(true);
            }
          }
          await expect(page.locator("#demo-file-management-link")).toHaveCount(0);
          await expectViewedAttemptHighlight(page, ordinal);
          await page.reload();
          await expectViewedAttemptHighlight(page, ordinal);
          if (ordinal < 3) await expect(page.locator("#demo-attempt-progress-status"))
            .toHaveText(`Viewing ${ordinal === 1 ? "1st" : "2nd"} Attempt read-only.`);
          if (lifecycle === "open") await accepted.click();
          else await page.goto(`${origin}${completionUrl}`);
          await expect(page).toHaveURL(`${origin}${completionUrl}`);
          await expectAcceptedCompletionProgress(page);
        }
        expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
        fixture.verify();
      });
    }
  }
}

test("long case progress wraps attempt six and connects Offer Accepted across rows", async ({ page }) => {
  const completionUrl = `/settlement-completion?case_id=${caseId}&asset_attempt=5`;
  const saved = { ...workspace, accepted_offer_url:null,
    attempts:[1, 2, 3, 4, 5, 6].map(ordinal => ({
      ordinal, frozen:true, profile:{ ...workspace.case, metadata:{} },
    })),
  };
  const fixture = await installFixtures(page, {
    authenticated:true,
    extraReads:{
      [`/cases/${caseId}/workspace`]:saved,
      [`/cases/${caseId}/asset-mediation/5`]:{ revision:1, attempt_ordinal:5, sent:true,
        outcome:"accepted", completed:false, sent_filenames:[], downloaded_formats:[] },
    },
  });
  const nav = page.locator("#demo-case-navigation");
  const circle = ordinal => nav.locator(`[data-ordinal="${ordinal}"] .demo-attempt-circle`);
  const paths = nav.locator(".case-progress-arrows path");
  async function expectReturnArrow(from, to) {
    const [start, end, frame] = await Promise.all([
      from.boundingBox(), to.boundingBox(), nav.locator("#demo-attempt-progress").boundingBox(),
    ]);
    expect(end.x).toBeLessThan(start.x);
    expect(end.y).toBeGreaterThan(start.y);
    const tip = end.y - frame.y - 4;
    const targetX = end.x + end.width / 2 - frame.x;
    await expect.poll(() => paths.evaluateAll(nodes => nodes.map(node => node.getAttribute("d"))))
      .toEqual(expect.arrayContaining([expect.stringContaining(`H ${targetX} V ${tip}`)]));
  }
  await page.setViewportSize({ width:390, height:900 });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  await expect(circle(6)).toBeVisible();
  await expect(nav.getByRole("link", { name:"Case file management" })).toHaveCount(0);
  const intake = nav.getByRole("button", { name:"Information gathering" }).locator(".demo-attempt-circle");
  await expect.poll(() => paths.count()).toBeGreaterThan(1);
  expect((await circle(5).boundingBox()).y).toBeGreaterThan((await circle(1).boundingBox()).y);
  const steps = [intake, ...[1, 2, 3, 4, 5, 6].map(circle)];
  for (let index = 1; index < steps.length; index += 1) {
    if ((await steps[index].boundingBox()).y > (await steps[index - 1].boundingBox()).y) {
      await expectReturnArrow(steps[index - 1], steps[index]);
    }
  }
  saved.attempts.pop();
  saved.accepted_offer_url = completionUrl;
  await page.setViewportSize({ width:390, height:900 });
  await page.goto(`${origin}${completionUrl}`);
  await expectAcceptedCompletionProgress(page);
  const accepted = nav.getByRole("button", { name:"Offer Accepted" }).locator(".demo-attempt-circle");
  await expect(accepted).toBeVisible();
  fixture.verify();
});

test("demo attempt workspace matches production attempt status and milestone styling", async ({ page }) => {
  const fixture = await installFixtures(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${origin}/demo/start?source=demo1`);
  await page.locator("#wizard-finish").click();
  await expect(page.locator("#demo-attempt-view-status")).toHaveCount(0);
  await expect(page.locator("#demo-attempt-progress-status")).toHaveText("1st Attempt is current.");
  const milestoneSummary = page.locator("#milestone-manager summary");
  await expect(milestoneSummary).toHaveCSS("font-size", "14px");
  await expect(milestoneSummary).toHaveCSS("font-weight", "750");
  await expect(milestoneSummary).toHaveCSS("text-align", "left");
  await expect(milestoneSummary).toHaveCSS("opacity", "1");
  await milestoneSummary.click();
  const list = page.locator("#standard-milestone-list");
  const marriage = list.locator("li").filter({ hasText:"Marriage" });
  const petition = list.locator("li").filter({ hasText:"Petition filing" });
  await expect(marriage.getByRole("button", { name:"Remove", exact:true, includeHidden:true })).toHaveCount(0);
  await expect(petition.getByRole("button", { name:"Remove", exact:true, includeHidden:true })).toHaveCount(0);
  await expect(list.getByRole("button", { name:"Remove", exact:true, includeHidden:true })).toHaveCount(2);
  await page.locator("#custom-milestone-label").fill("Move date");
  await page.locator("#custom-milestone-date").fill("2027-01-01");
  await page.locator("#custom-milestone-form button[type=submit]").click();
  const custom = page.locator("#custom-milestone-list").locator("li").filter({ hasText:"Move date" });
  await expect(custom.getByRole("button", { name:"Remove", exact:true, includeHidden:true })).toHaveCount(1);
  await expect(list.getByRole("button", { name:"Remove", exact:true, includeHidden:true })).toHaveCount(2);
  await expect(page.locator("#custom-milestone-list").getByRole("button", { name:"Remove", exact:true, includeHidden:true })).toHaveCount(1);
  fixture.verify();
});

test("demo accepted timeline moves the green attempt highlight to each viewed snapshot", async ({ page }) => {
  const fixture = await installFixtures(page);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`${origin}/demo/start?source=demo1`);
  await page.locator("#wizard-finish").click();
  const query = new URL(page.url()).search;
  for (const ordinal of [1, 2, 3]) {
    await page.locator("#settlement-demo-mark-sent").click();
    await page.locator("#settlement-demo-add-counteroffer").click();
    await expectViewedAttemptHighlight(page, ordinal + 1);
  }
  await page.locator("#settlement-demo-mark-sent").click();
  await page.locator("#settlement-demo-response-next").click();
  const accepted = page.getByRole("button", { name: "Offer Accepted", exact: true });
  await expectAcceptedCompletionProgress(page);
  for (const ordinal of [2, 1, 4]) {
    await page.locator(`#demo-attempt-progress-list button[data-ordinal="${ordinal}"]`).click();
    await expect(page).toHaveURL(`${origin}/demo${query}&attempt=${ordinal}`);
    await expectViewedAttemptHighlight(page, ordinal);
    await page.reload();
    await expectViewedAttemptHighlight(page, ordinal);
    await accepted.click();
    await expectAcceptedCompletionProgress(page);
  }
  expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
  fixture.verify();
});

for (const kind of ["asset", "selection"]) {
  for (const lifecycle of ["open", "reopened"]) {
    for (const width of [1280, 390, 320]) {
      test(`accepted completion progress: ${kind}, ${lifecycle}, third attempt at ${width}px`, async ({ page }) => {
        const selectionId = "00000000-0000-4000-8000-000000000076";
        const completionUrl = `/settlement-completion?case_id=${caseId}&${kind === "asset" ? "asset_attempt=3" : `selection_id=${selectionId}`}${lifecycle === "reopened" ? "&review=reopened" : ""}`;
        const saved = {
          ...workspace, accepted_offer_url: completionUrl,
          case: { ...workspace.case, attempts_locked_at: lifecycle === "reopened" ? closedAt : null },
          attempts: [1, 2, 3].map(ordinal => ({
            ordinal, frozen: true, profile: { ...workspace.case, metadata: {} },
          })),
        };
        const mediation = {
          revision: 1, attempt_ordinal: 3, attempt_limit: 3,
          sent: true, outcome: "accepted", attempts_locked: lifecycle === "reopened",
          notes: "Retained response notes", document_ids: [], sent_filenames: ["sent.docx", "sent.xlsx"],
          downloaded_formats: ["docx", "xlsx"], completed: lifecycle === "reopened", stopped: false,
        };
        const offer = {
          attempt_revision: 4, attempt_ordinal: 3, outcome: "accepted",
          sent_confirmed: true, sent_documents_complete: true, attempts_locked: lifecycle === "reopened",
        };
        let release;
        const pending = new Promise(resolve => { release = resolve; });
        const resetPath = kind === "asset"
          ? `/cases/${caseId}/asset-mediation`
          : `/cases/${caseId}/settlement-planning/selections/${selectionId}/offer-response/reset`;
        const fixture = await installFixtures(page, {
          authenticated: true,
          extraReads: {
            [`/cases/${caseId}/workspace`]: saved,
            [`/cases/${caseId}/asset-mediation/3`]: mediation,
            [`/cases/${caseId}/settlement-planning/selections/${selectionId}/offer-response`]: offer,
          },
          mutationHandler: async request => {
            expect(new URL(request.url()).pathname).toBe(resetPath);
            expect(request.method()).toBe("POST");
            expect(request.postDataJSON()).toEqual(kind === "asset"
              ? { action: "reset_response", attempt_ordinal: 3, expected_revision: 1 }
              : { expected_attempt_revision: 4 });
            await pending;
            mediation.outcome = null;
            mediation.revision += 1;
            offer.outcome = null;
            offer.attempt_revision += 1;
            saved.accepted_offer_url = null;
            return { body: kind === "asset" ? mediation : offer };
          },
        });
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${origin}${completionUrl}`);
        await expectAcceptedCompletionProgress(page);
        await expect(page.locator("#demo-attempt-progress-list button")).toHaveCount(5);
        await expect(page.locator("#settlement-completion-close-case")).toBeEnabled();
        await expect(page.locator("#settlement-completion-page .settlement-completion-actions > :visible"))
          .toHaveText(["Back to attempt #3", "Close your case"]);
        await expect(page.locator("#closed-case-view-banner")).toBeHidden();
        const back = page.getByRole("link", { name: "Back to attempt #3", exact: true });
        await back.click();
        await expect(back).toHaveAttribute("aria-disabled", "true");
        await expect(page.locator("#settlement-completion-close-case")).toBeDisabled();
        await back.dispatchEvent("click");
        await expect(page).toHaveURL(`${origin}${completionUrl}`);
        release();
        await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}&attempt=3`);
        for (const reload of [false, true]) {
          if (reload) await page.reload();
          await expectViewedAttemptHighlight(page, 3);
          await expect(page.getByRole("button", { name: "Offer Accepted", exact: true })).toHaveCount(0);
          const outcomes = page.locator('#settlement-demo-response-files-case input[type="radio"]');
          await expect(outcomes).toHaveCount(3);
          for (const radio of await outcomes.all()) {
            await expect(radio).not.toBeChecked();
            await expect(radio).toBeEnabled();
          }
          await expect(page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first()).toBeDisabled();
          expect(saved.case.attempts_locked_at).toBe(lifecycle === "reopened" ? closedAt : null);
        }
        expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([`POST ${resetPath}`]);
        fixture.verify();
      });
    }
  }
}

for (const failure of ["save-error", "stale", "invalid-confirmation"]) {
  test(`Back to attempt preserves accepted completion on ${failure}`, async ({ page }) => {
    const completionUrl = `/settlement-completion?case_id=${caseId}&asset_attempt=1`;
    const fixture = await installFixtures(page, {
      authenticated: true,
      extraReads: {
        [`/cases/${caseId}/workspace`]: { ...workspace, accepted_offer_url: completionUrl },
        [`/cases/${caseId}/asset-mediation/1`]: {
          revision: 2, attempt_ordinal: 1, sent: true, outcome: "accepted",
        },
      },
      mutationHandler: async request => {
        expect(request.postDataJSON()).toEqual({
          action: "reset_response", attempt_ordinal: 1, expected_revision: 2,
        });
        return failure === "invalid-confirmation"
          ? { body: { outcome: "accepted", attempt_ordinal: 1 } }
          : { status: failure === "stale" ? 409 : 503, body: { detail: "Response was not cleared. Reload and retry." } };
      },
    });
    await page.goto(`${origin}${completionUrl}`);
    const back = page.getByRole("link", { name: "Back to attempt #1", exact: true });
    await back.click();
    await expect(page.locator("#settlement-completion-status")).toHaveAttribute("data-kind", "error");
    await expect(page.locator("#settlement-completion-status")).toContainText(
      failure === "invalid-confirmation" ? "cancellation could not be verified" : "Response was not cleared",
    );
    await expect(page).toHaveURL(`${origin}${completionUrl}`);
    await expect(back).not.toHaveAttribute("aria-disabled");
    await expect(page.locator("#settlement-completion-close-case")).toBeEnabled();
    const accepted = page.getByRole("button", { name: "Offer Accepted", exact: true });
    await expect(accepted).toHaveAttribute("aria-current", "step");
    await expect(accepted).toHaveAttribute("data-state", "current");
    expect(fixture.requests.filter(request => !request.startsWith("GET ")))
      .toEqual([`POST /cases/${caseId}/asset-mediation`]);
    fixture.verify();
  });
}

for (const kind of ["asset", "selection"]) {
  for (const width of [1280, 390, 320]) {
    for (const closedQuery of [false, true]) {
      test(`Open your case reopens and selects latest locked attempt: ${kind}, ${width}px, closed query ${closedQuery}`, async ({ page }) => {
        const selectionId = "00000000-0000-4000-8000-000000000076";
        const completionUrl = `/settlement-completion?case_id=${caseId}&${kind === "asset" ? "asset_attempt=3" : `selection_id=${selectionId}`}`;
        const saved = {
          ...workspace, accepted_offer_url: completionUrl,
          case: { ...workspace.case, status: "finalized", closed_at: closedAt, closed_reason: "accepted",
            attempts_locked_at: closedAt, metadata_json: { case_title: "Synthetic closed accepted case" } },
          attempts: [1, 2, 3].map(ordinal => ({
            ordinal, frozen: true, profile: { ...workspace.case, metadata: {} },
          })),
        };
        let reopenRequests = 0;
        const fixture = await installFixtures(page, {
          authenticated: true, hasCase: false,
          extraReads: {
            "/api/v1/closed-cases": { cases: [{
              id: caseId, title: "Synthetic closed accepted case", closed_at: closedAt, closed_reason: "accepted",
            }] },
            [`/cases/${caseId}/workspace`]: saved,
            [`/cases/${caseId}/asset-mediation/3`]: {
              revision: 3, attempt_ordinal: 3, attempt_limit: 3, sent: true, outcome: "accepted",
              notes: "", document_ids: [], sent_filenames: [], downloaded_formats: [],
              completed: true, attempts_locked: true,
            },
            [`/cases/${caseId}/settlement-planning/selections/${selectionId}/offer-response`]: {
              outcome: "accepted", sent_confirmed: true, sent_documents_complete: true, attempts_locked: true,
            },
          },
          mutationHandler: async request => {
            expect(new URL(request.url()).pathname).toBe(`/cases/${caseId}/reopen`);
            expect(request.method()).toBe("POST");
            expect(request.headers()["x-csrf-token"]).toBe("synthetic-csrf-token");
            reopenRequests += 1;
            saved.case = { ...saved.case, status: "settlement", closed_at: null, closed_reason: null };
            return { body: { id: caseId, status: "settlement", closed_at: null, closed_reason: null,
              attempt_credit_balance: 0 } };
          },
        });
        await page.context().addCookies([{
          name: "auth_csrf", value: "synthetic-csrf-token", url: origin, secure: true,
        }]);
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${origin}${completionUrl}${closedQuery ? "&view=closed" : ""}`);
        await expectClosedCompletionActions(page);
        await expectAcceptedCompletionProgress(page);
        const bannerText = await page.locator("#closed-case-view-banner").innerText();
        await page.getByRole("button", { name: "3rd Attempt, read-only", exact: true }).click();
        await expect(page.locator("#closed-case-view-banner")).toHaveText(bannerText);
        await page.getByRole("button", { name: "Offer Accepted", exact: true }).click();
        await expectClosedCompletionActions(page);
        expect(reopenRequests).toBe(0);
        await page.getByRole("button", { name: "Reopen your case and back to attempt #3", exact: true }).click();
        await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}&attempt=3`);
        expect(reopenRequests).toBe(1);
        const latest = page.locator('#demo-attempt-progress-list button[data-ordinal="3"]');
        await expect(latest).toHaveAttribute("aria-current", "step");
        await expect(latest).toHaveAttribute("data-state", "current");
        await expect(page.getByRole("button", { name: "Offer Accepted", exact: true })).toHaveCount(0);
        await expect(page.locator("#settlement-demo-response-next-case")).toBeEnabled();
        await expect(page.locator('#settlement-demo-response-files-case input[value="accepted"]')).toBeEnabled();
        await expect(page.locator("#closed-case-view-banner")).toBeHidden();
        await page.reload();
        await expect(latest).toHaveAttribute("aria-current", "step");
        await expect(page.getByRole("button", { name: "Offer Accepted", exact: true })).toHaveCount(0);
        await expect(page.locator("#demo-file-management-link")).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Offer Accepted", exact: true })).toHaveCount(0);
        await page.reload();
        await expect(page.getByRole("button", { name: "Offer Accepted", exact: true })).toHaveCount(0);
        expect(saved.case.attempts_locked_at).toBe(closedAt);
        expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([
          `POST /cases/${caseId}/reopen`,
        ]);
        fixture.verify();
      });
    }
  }
}

for (const failure of ["unavailable", "still-closed", "wrong-case"]) {
  test(`completion reopen handles ${failure} explicitly and permits retry`, async ({ page }) => {
    let attempts = 0;
    const completionUrl = `/settlement-completion?case_id=${caseId}&asset_attempt=1`;
    const fixture = await installFixtures(page, {
      authenticated: true, hasCase: false,
      extraReads: {
        "/api/v1/closed-cases": { cases: [{
          id: caseId, title: "Closed case", closed_at: closedAt, closed_reason: "accepted",
        }] },
        [`/cases/${caseId}/workspace`]: {
          ...workspace, accepted_offer_url: completionUrl,
          case: { ...workspace.case, status: "finalized", closed_at: closedAt, closed_reason: "accepted" },
        },
        [`/cases/${caseId}/asset-mediation/1`]: { sent: true, outcome: "accepted", attempts_locked: true },
      },
      mutationHandler: async request => {
        expect(new URL(request.url()).pathname).toBe(`/cases/${caseId}/reopen`);
        attempts += 1;
        if (failure === "unavailable") return { status: 503, body: { detail: "Reopening unavailable. Please retry." } };
        return { body: { id: failure === "wrong-case" ? "another-case" : caseId,
          status: failure === "still-closed" ? "finalized" : "settlement",
          closed_at: failure === "still-closed" ? closedAt : null, closed_reason: null } };
      },
    });
    await page.goto(`${origin}${completionUrl}&view=closed`);
    const open = page.getByRole("button", { name: "Reopen your case and back to attempt #1", exact: true });
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      await open.click();
      await expect(page.locator("#settlement-completion-status")).toHaveAttribute("data-kind", "error");
      await expect(page.locator("#settlement-completion-status")).toContainText(
        failure === "unavailable" ? "Reopening unavailable." : "reopened case could not be verified",
      );
      await expect(open).toBeEnabled();
      await expect(page).toHaveURL(`${origin}${completionUrl}&view=closed`);
      expect(attempts).toBe(attempt);
    }
    fixture.verify();
  });
}

test("completion prevents duplicate reopening while its lifecycle request is pending", async ({ page }) => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  let requests = 0;
  const fixture = await installFixtures(page, {
    authenticated: true,
    extraReads: {
      [`/cases/${caseId}/workspace`]: {
        ...workspace, case: { ...workspace.case, status: "finalized", closed_at: closedAt },
      },
      [`/cases/${caseId}/asset-mediation/1`]: { sent: true, outcome: "accepted" },
    },
    mutationHandler: async () => {
      requests += 1;
      await pending;
      return { status: 503, body: { detail: "Reopen not confirmed. Please retry." } };
    },
  });
  await page.goto(`${origin}/settlement-completion?case_id=${caseId}&asset_attempt=1`);
  const open = page.getByRole("button", { name: "Reopen your case and back to attempt #1", exact: true });
  await open.click();
  await expect(open).toBeDisabled();
  await open.dispatchEvent("click");
  expect(requests).toBe(1);
  release();
  await expect(open).toBeEnabled();
  await expect(page.locator("#settlement-completion-status")).toHaveText("Reopen not confirmed. Please retry.");
  fixture.verify();
});

for (const closed of [false, true]) {
  test(`selection-based accepted timeline opens the correct completion (${closed ? "closed" : "open"})`, async ({ page }) => {
    const selectionId = "00000000-0000-4000-8000-000000000076";
    const completionUrl = `/settlement-completion?case_id=${caseId}&selection_id=${selectionId}`;
    const fixture = await installFixtures(page, {
      authenticated: true, hasCase: !closed,
      extraReads: {
        "/api/v1/closed-cases": { cases: closed ? [{
          id: caseId, title: "Closed legacy case", closed_at: closedAt, closed_reason: "accepted",
        }] : [] },
        [`/cases/${caseId}/workspace`]: {
          ...workspace, accepted_offer_url: completionUrl,
          case: { ...workspace.case, closed_at: closed ? closedAt : null, closed_reason: closed ? "accepted" : null },
        },
        [`/cases/${caseId}/settlement-planning/selections/${selectionId}/offer-response`]: {
          outcome: "accepted", sent_confirmed: true, sent_documents_complete: true, attempts_locked: closed,
        },
      },
    });
    await page.goto(`${origin}/case/assets?case_id=${caseId}${closed ? "&view=closed" : ""}`);
    await expect(page.locator('#demo-attempt-progress-list button[data-ordinal="1"]'))
      .toHaveAttribute("data-state", closed ? "past" : "current");
    await page.getByRole("button", { name: "Offer Accepted", exact: true }).click();
    await expect(page).toHaveURL(`${origin}${completionUrl}${closed ? "&view=closed" : ""}`);
    await expect(page.locator("#settlement-completion-demo-content")).toBeVisible();
    await expectAcceptedCompletionProgress(page);
    if (closed) await expectClosedCompletionActions(page);
    else await expect(page.locator("#settlement-completion-close-case")).toBeEnabled();
    expect(fixture.requests.filter((request) => !request.startsWith("GET "))).toEqual([]);
    fixture.verify();
  });
}

for (const reopened of [false, true]) {
  test(`accepting a ${reopened ? "new attempt after reopening" : "normal attempt"} stays on the completion page`, async ({ page }) => {
    const ordinal = reopened ? 2 : 1;
    const completionUrl = `/settlement-completion?case_id=${caseId}&asset_attempt=${ordinal}`;
    const state = { revision:2, attempt_ordinal:ordinal, attempt_limit:10, sent:true, outcome:null,
      notes:"", document_ids:[], sent_filenames:[], downloaded_formats:[], stopped:false,
      completed:false, attempts_locked:false };
    const saved = { ...workspace, accepted_offer_url:null,
      case:{ ...workspace.case, status:"settlement", attempts_locked_at:reopened ? closedAt : null,
        metadata_json:{ workflow_mode:"wizard", wizard_completed:true,
          ...(reopened ? { reopened_attempt_floor:2 } : {}) } },
      attempts:Array.from({ length:ordinal }, (_, index) => ({ ordinal:index + 1, frozen:true,
        profile:{ metadata:{ asset_overview:workspace.asset_overview } } })) };
    const fixture = await installFixtures(page, { authenticated:true,
      extraReads:{ [`/cases/${caseId}/workspace`]:saved,
        [`/cases/${caseId}/asset-mediation/${ordinal}`]:state,
        "/api/billing/account/entitlement":{ status:"paid", attempt_limit:10 } },
      mutationHandler:request => {
        expect(new URL(request.url()).pathname).toBe(`/cases/${caseId}/asset-mediation`);
        const payload = request.postDataJSON();
        if (payload.action === "complete") {
          expect(payload).toEqual({ action:"complete", attempt_ordinal:ordinal,
            expected_revision:state.revision, confirm:true });
          state.completed = true;
          state.attempts_locked = true;
        } else {
          expect(payload.action).toBe("response");
          expect(payload.outcome).toBe("accepted");
          state.outcome = payload.outcome;
          saved.accepted_offer_url = completionUrl;
        }
        state.revision++;
        return { body:state };
      },
    });
    await page.goto(`${origin}/case/assets?case_id=${caseId}&attempt=${ordinal}`);
    await page.locator('#settlement-demo-response-files-case input[value="accepted"]').check();
    await expect.poll(() => state.outcome).toBe("accepted");
    await expect(page.getByRole("button", { name:"Offer Accepted", exact:true })).toBeVisible();
    await page.locator("#settlement-demo-response-next-case").click();
    await expect(page.locator("#settlement-completion-demo-content")).toBeVisible();
    await expect(page).toHaveURL(`${origin}${completionUrl}`);
    await expect(page.getByRole("button", { name:"Close your case", exact:true })).toBeVisible();
    await page.reload();
    await expect(page.locator("#settlement-completion-demo-content")).toBeVisible();
    await expect(page).toHaveURL(`${origin}${completionUrl}`);
    await page.goto(`${origin}/?view=case`);
    await expect(page).toHaveURL(`${origin}${completionUrl}`);
    await expect(page.locator("#settlement-completion-demo-content")).toBeVisible();
    if (reopened) {
      await page.goto(`${origin}/settlement-completion?case_id=${caseId}&asset_attempt=1`);
      await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}&attempt=2`);
      await page.goto(`${origin}${completionUrl}`);
      await expect(page.locator("#settlement-completion-demo-content")).toBeVisible();
    }
    await page.getByRole("button", { name:"Close your case", exact:true }).click();
    await page.locator("#app-dialog-confirm").click();
    await expect(page).toHaveURL(`${origin}/?view=account`);
    expect(state.completed).toBe(true);
    expect(state.attempts_locked).toBe(true);
    fixture.verify();
  });
}

test("reopened case accepts only its latest selection completion without redirecting", async ({ page }) => {
  const selection = "00000000-0000-4000-8000-000000000076";
  const oldSelection = "00000000-0000-4000-8000-000000000077";
  const completionUrl = `/settlement-completion?case_id=${caseId}&selection_id=${selection}`;
  const saved = { ...workspace, accepted_offer_url:completionUrl,
    case:{ ...workspace.case, status:"settlement", attempts_locked_at:closedAt,
      metadata_json:{ workflow_mode:"wizard", reopened_attempt_floor:2 } },
    attempts:[1, 2].map(ordinal => ({ ordinal, frozen:true,
      profile:{ metadata:{ asset_overview:workspace.asset_overview } } })) };
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:saved,
      [`/cases/${caseId}/settlement-planning/selections/${selection}/offer-response`]:{
        outcome:"accepted", sent_confirmed:true, sent_documents_complete:true, attempts_locked:false,
      },
      [`/cases/${caseId}/asset-mediation/2`]:{ revision:1, attempt_ordinal:2, attempt_limit:10,
        sent:true, outcome:"accepted", notes:"", document_ids:[], sent_filenames:[], downloaded_formats:[],
        stopped:false, completed:false, attempts_locked:false },
      "/api/billing/account/entitlement":{ status:"paid", attempt_limit:10 } },
  });
  await page.goto(`${origin}${completionUrl}`);
  await expect(page.locator("#settlement-completion-demo-content")).toBeVisible();
  await expect(page).toHaveURL(`${origin}${completionUrl}`);
  await page.goto(`${origin}/settlement-completion?case_id=${caseId}&selection_id=${oldSelection}`);
  await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}&attempt=2`);
  fixture.verify();
});

test("closed case preserves Offer Accepted when reviewing a prior attempt", async ({ page }) => {
  const completionUrl = `/settlement-completion?case_id=${caseId}&asset_attempt=2`;
  const fixture = await installFixtures(page, {
    authenticated: true,
    extraReads: {
      "/api/v1/closed-cases": {
        cases: [{
          id: caseId,
          title: "Synthetic closed case",
          status: "finalized",
          closed_at: "2026-12-01T12:00:00Z",
          closed_reason: "accepted",
        }],
      },
      [`/cases/${caseId}/workspace`]: {
        ...workspace,
        accepted_offer_url: completionUrl,
        case: {
          ...workspace.case,
          closed_at: "2026-12-01T12:00:00Z",
          closed_reason: "accepted",
          status: "finalized",
        },
        attempts: [1, 2].map(ordinal => ({
          ordinal,
          frozen: true,
          profile: { metadata: { asset_overview: workspace.asset_overview } },
        })),
      },
      [`/cases/${caseId}/asset-mediation/1`]: {
        revision: 1,
        attempt_ordinal: 1,
        attempt_limit: 3,
        sent: true,
        outcome: "accepted",
        notes: "",
        document_ids: [],
        sent_filenames: [],
        downloaded_formats: [],
      },
      [`/cases/${caseId}/asset-mediation/2`]: {
        revision: 1,
        attempt_ordinal: 2,
        attempt_limit: 3,
        sent: true,
        outcome: "accepted",
        notes: "",
        document_ids: [],
        sent_filenames: [],
        downloaded_formats: [],
      },
    },
  });

  await page.goto(`${origin}/case/assets?case_id=${caseId}&attempt=2`);
  await expect(page.getByRole("button", { name: "Offer Accepted", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "1st Attempt, read-only", exact: true }).click();
  await expect(page).toHaveURL(url => {
    const parsed = new URL(url);
    return parsed.pathname === "/case/assets"
      && parsed.searchParams.get("case_id") === caseId
      && parsed.searchParams.get("attempt") === "1"
      && parsed.searchParams.get("view") === "closed";
  });
  await expect(page.getByRole("button", { name: "1st Attempt, read-only", exact: true })).toHaveAttribute("aria-current", "step");
  await expect(page.getByRole("button", { name: "Offer Accepted", exact: true })).toBeVisible();
  await expect(page.locator("#demo-attempt-progress-status")).toHaveText("All attempts are read-only. This case is closed.");
  await page.reload();
  await expect(page.getByRole("button", { name: "Offer Accepted", exact: true })).toBeVisible();
  expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
  fixture.verify();
});

test("open accepted attempt keeps Next enabled and the original guidance", async ({ page }) => {
  const fixture = await installFixtures(page, {
    authenticated: true,
    extraReads: {
      [`/cases/${caseId}/workspace`]: {
        ...workspace, accepted_offer_url: `/settlement-completion?case_id=${caseId}&asset_attempt=1`,
      },
      [`/cases/${caseId}/asset-mediation/1`]: {
        revision: 1, attempt_ordinal: 1, attempt_limit: 1, sent: true, outcome: "accepted",
        notes: "", document_ids: [], sent_filenames: [], downloaded_formats: [], stopped: false,
      },
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  await expect(page.locator("#settlement-demo-response-status-case")).toHaveText(
    "The offer was accepted. Select Next to open the completion page.");
  await expect(page.locator("#settlement-demo-response-next-case")).toBeEnabled();
  await page.getByRole("button", { name: "Offer Accepted", exact: true }).click();
  await expect(page.locator("#settlement-completion-close-case")).toBeEnabled();
  expect(fixture.requests.filter((request) => !request.startsWith("GET "))).toEqual([]);
  fixture.verify();
});

test("reopened accepted attempt enables response-only controls without an accepted timeline circle", async ({ page }) => {
  const fixture = await installFixtures(page, {
    authenticated: true,
    extraReads: {
      [`/cases/${caseId}/workspace`]: {
        ...workspace,
        case: { ...workspace.case, closed_at: null, status: "settlement", attempts_locked_at: closedAt },
        accepted_offer_url: `/settlement-completion?case_id=${caseId}&asset_attempt=1`,
      },
      [`/cases/${caseId}/asset-mediation/1`]: {
        revision: 3, attempt_ordinal: 1, attempt_limit: 1, sent: true, outcome: "accepted",
        notes: "", document_ids: [], sent_filenames: [], downloaded_formats: [],
        stopped: false, completed: true, attempts_locked: true,
      },
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const next = page.locator("#settlement-demo-response-next-case");
  await expect(next).toBeEnabled();
  await expect(page.locator("#settlement-demo-response-status-case")).toContainText("Proposal values and sent documents remain read-only.");
  await expect(page.locator('#settlement-demo-response-files-case input[value="accepted"]')).toBeEnabled();
  await expect(page.getByRole("button", { name: "Offer Accepted", exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "Offer Accepted", exact: true })).toHaveCount(0);
  await next.click();
  await expect(page).toHaveURL(`${origin}/settlement-completion?case_id=${caseId}&asset_attempt=1&review=reopened`);
  await expect(page.locator("#settlement-completion-close-case")).toBeEnabled();
  await expect(page.locator("#settlement-completion-status")).toContainText("This case is open for read-only review.");
  await expectAcceptedCompletionProgress(page);
  expect(fixture.requests.filter((request) => !request.startsWith("GET "))).toEqual([]);
  fixture.verify();
});

for (const plan of ["free", "paid"]) {
  for (const width of [1280, 320]) {
    test(`reopened outcome persists before continuation: ${plan} at ${width}px`, async ({ page }) => {
      const state = {
        revision: 3, attempt_ordinal: 2, attempt_limit: 3, sent: true, outcome: "accepted",
        notes: eligibleCounterofferNotes, document_ids: [], sent_filenames: ["sent.docx", "sent.xlsx"],
        downloaded_formats: ["docx", "xlsx"], completed: true, attempts_locked: true,
      };
      const completionUrl = `/settlement-completion?case_id=${caseId}&asset_attempt=2`;
      const saved = {
        ...workspace, accepted_offer_url: completionUrl,
        case: { ...workspace.case, status: "settlement", attempts_locked_at: closedAt },
        attempts: [1, 2].map(ordinal => ({
          ordinal, frozen: true, profile: { ...workspace.case, metadata: {} },
        })),
      };
      let saves = 0;
      const fixture = await installFixtures(page, {
        authenticated: true,
        extraReads: {
          "/api/billing/account/entitlement": { status: plan },
          [`/cases/${caseId}/workspace`]: saved,
          [`/cases/${caseId}/asset-mediation/2`]: state,
        },
        mutationHandler: async request => {
          expect(new URL(request.url()).pathname).toBe(`/cases/${caseId}/asset-mediation`);
          const payload = request.postDataJSON();
          expect(payload).toEqual({
            action: "response_outcome", attempt_ordinal: 2,
            expected_revision: state.revision, outcome: payload.outcome,
          });
          state.outcome = payload.outcome;
          state.revision += 1;
          saved.accepted_offer_url = state.outcome === "accepted" ? completionUrl : null;
          saves += 1;
          return { body: state };
        },
      });
      await page.setViewportSize({ width, height: 900 });
      const attemptUrl = `${origin}/case/assets?case_id=${caseId}&attempt=2`;
      await page.goto(attemptUrl);
      let next = page.locator("#settlement-demo-response-next-case");
      const outcomes = page.locator("#settlement-demo-response-files-case");
      await expect(next).toBeEnabled();
      await expect(page.getByRole("button", { name: "Offer Accepted", exact: true })).toHaveCount(0);
      await expect(page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first()).toBeDisabled();
      await expect(page.locator("#settlement-demo-mark-sent-case")).toBeDisabled();
      await page.goto(`${origin}/case/assets?case_id=${caseId}&attempt=1`);
      await expect(page.locator('#settlement-demo-response-files-case input[type="radio"]').first()).toBeDisabled();
      await expect(next).toBeDisabled();
      await page.goto(attemptUrl);
      for (const outcome of ["rejected", "counteroffer"]) {
        await outcomes.locator(`input[value="${outcome}"]`).check();
        next = page.locator(outcome === "counteroffer"
          ? "#settlement-demo-add-counteroffer-case" : "#settlement-demo-next-attempt-case");
        await expect.poll(() => state.outcome).toBe(outcome);
        await expect(next).toBeEnabled();
        await page.reload();
        await expect(outcomes.locator(`input[value="${outcome}"]`)).toBeChecked();
        await expect(next).toBeVisible();
        await expect(next).toBeEnabled();
        if (outcome === "counteroffer") {
          expect(await next.evaluate(element =>
            element.parentElement.id === "settlement-demo-counteroffer-panel-case"
              && element === element.parentElement.lastElementChild
          )).toBe(true);
          await expect(page.locator("#settlement-demo-response-next-case")).toBeHidden();
        } else {
          await expect(next).toHaveText("Try another attempt");
          await expect(page.locator("#settlement-demo-stop-case")).toHaveText("Close Case");
          await expect(page.locator("#settlement-demo-response-next-case")).toBeHidden();
          expect(await next.evaluate(element =>
            element.parentElement.id === "settlement-demo-rejection-choices-case"
          )).toBe(true);
        }
        await expect(page.locator("#settlement-demo-counteroffer-panel-case textarea, #settlement-demo-counteroffer-panel-case input[type=file]")).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Offer Accepted", exact: true })).toHaveCount(0);
      }
      await outcomes.locator('input[value="accepted"]').check();
      next = page.locator("#settlement-demo-response-next-case");
      await expect.poll(() => state.outcome).toBe("accepted");
      await expect(next).toBeEnabled();
      await expect(page.getByRole("button", { name: "Offer Accepted", exact: true })).toHaveCount(0);
      await page.reload();
      await expect(outcomes.locator('input[value="accepted"]')).toBeChecked();
      await expect(page.getByRole("button", { name: "Offer Accepted", exact: true })).toHaveCount(0);
      const beforeNext = saves;
      await next.click();
      await expect(page).toHaveURL(`${origin}${completionUrl}&review=reopened`);
      await expect(page.locator("#settlement-completion-close-case")).toBeEnabled();
      expect(saves).toBe(beforeNext);
      expect(state.notes).toBe(eligibleCounterofferNotes);
      fixture.verify();
    });
  }
}

for (const outcome of ["rejected", "counteroffer"]) {
  for (const remaining of [true, false]) {
    test(`reopened ${outcome} continuation respects remaining attempts=${remaining}`, async ({ page }) => {
      const state = { revision:3, attempt_ordinal:1, attempt_limit:remaining ? 3 : 1,
        sent:true, outcome, notes:"", document_ids:[], sent_filenames:[],
        downloaded_formats:["docx", "xlsx"], completed:true, stopped:false, attempts_locked:true };
      const saved = { ...workspace, case:{ ...workspace.case, attempts_locked_at:closedAt,
        metadata_json:{ workflow_mode:"wizard", wizard_completed:true } },
        attempts:[{ ordinal:1, frozen:true, profile:{ metadata:{ asset_overview:workspace.asset_overview } } }],
      };
      const nextState = { revision:1, attempt_ordinal:2, attempt_limit:3, sent:false,
        outcome:null, notes:"", document_ids:[], sent_filenames:[], downloaded_formats:[],
        completed:false, stopped:false, attempts_locked:false };
      let continuations = 0;
      const fixture = await installFixtures(page, {
        authenticated:true, extraReads:{
          [`/cases/${caseId}/workspace`]:saved,
          [`/cases/${caseId}/asset-mediation/1`]:state,
          [`/cases/${caseId}/asset-mediation/2`]:nextState,
        },
        mutationHandler:request => {
          expect(request.postDataJSON()).toEqual({ action:"continue", attempt_ordinal:1, expected_revision:3 });
          continuations++;
          saved.case.metadata_json.reopened_attempt_floor = 2;
          saved.attempts.push({ ordinal:2, frozen:false });
          return { body:nextState };
        },
      });
      await page.goto(`${origin}/case/assets?case_id=${caseId}&attempt=1`);
      await page.locator(outcome === "rejected" ? "#settlement-demo-next-attempt-case" : "#settlement-demo-add-counteroffer-case").click();
      if (remaining) {
        await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}`);
        await expect(page.locator('#demo-attempt-progress-list button[data-ordinal="2"]')).toHaveAttribute("aria-current", "step");
        await expect(page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first()).toBeEnabled();
        expect(continuations).toBe(1);
      } else {
        await expect(page.locator("#app-dialog-title")).toHaveText("Attempt limit reached");
        expect(continuations).toBe(0);
      }
      fixture.verify();
    });
  }
}

test("reopened outcome save failure preserves the saved selection and permits retry", async ({ page }) => {
  let failSave = true;
  const state = {
    revision: 3, attempt_ordinal: 1, attempt_limit: 1, sent: true, outcome: "accepted",
    notes: "", document_ids: [], sent_filenames: [], downloaded_formats: [],
    completed: true, attempts_locked: true,
  };
  const fixture = await installFixtures(page, {
    authenticated: true,
    extraReads: {
      [`/cases/${caseId}/workspace`]: {
        ...workspace, case: { ...workspace.case, attempts_locked_at: closedAt },
      },
      [`/cases/${caseId}/asset-mediation/1`]: state,
    },
    mutationHandler: async request => {
      const payload = request.postDataJSON();
      expect(payload.action).toBe("response_outcome");
      if (failSave) return { status:503, body:{ detail:"Response was not saved. Retry." } };
      state.outcome = payload.outcome;
      state.revision++;
      return { body:state };
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const outcomes = page.locator("#settlement-demo-response-files-case");
  await outcomes.locator('input[value="rejected"]').check();
  await expect(page.locator("#settlement-demo-response-status-case")).toHaveText("Response was not saved. Retry.");
  await expect(outcomes.locator('input[value="accepted"]')).toBeChecked();
  await expect(outcomes.locator('input[value="rejected"]')).toBeEnabled();
  await expect(page.locator("#settlement-demo-response-next-case")).toBeEnabled();
  await expect(page.locator("#settlement-demo-rejection-choices-case")).toBeHidden();
  failSave = false;
  await outcomes.locator('input[value="rejected"]').check();
  await expect(outcomes.locator('input[value="rejected"]')).toBeChecked();
  await expect.poll(() => state.outcome).toBe("rejected");
  await expect(page.locator("#settlement-demo-response-next-case")).toBeHidden();
  await expect(page.locator("#settlement-demo-next-attempt-case")).toBeEnabled();
  await expect(page.locator("#settlement-demo-stop-case")).toBeEnabled();
  fixture.verify();
});

test("reopened outcome save disables response and Next until persistence finishes", async ({ page }) => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  let saves = 0;
  const state = {
    revision: 3, attempt_ordinal: 1, attempt_limit: 1, sent: true, outcome: "accepted",
    notes: "", document_ids: [], sent_filenames: [], downloaded_formats: [],
    completed: true, attempts_locked: true,
  };
  const fixture = await installFixtures(page, {
    authenticated: true,
    extraReads: {
      [`/cases/${caseId}/workspace`]: {
        ...workspace, case: { ...workspace.case, attempts_locked_at: closedAt },
      },
      [`/cases/${caseId}/asset-mediation/1`]: state,
    },
    mutationHandler: async request => {
      expect(request.postDataJSON().action).toBe("response_outcome");
      saves += 1;
      await pending;
      return { body: { ...state, revision: 4, outcome: "rejected" } };
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const rejected = page.locator('#settlement-demo-response-files-case input[value="rejected"]');
  const next = page.locator("#settlement-demo-response-next-case");
  await rejected.check();
  await expect(rejected).toBeDisabled();
  await expect(next).toBeDisabled();
  await expect(page.locator("#settlement-demo-next-attempt-case")).toBeDisabled();
  await expect(page.locator("#settlement-demo-stop-case")).toBeDisabled();
  await next.dispatchEvent("click");
  await expect(page.locator("#app-dialog")).toBeHidden();
  await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}`);
  release();
  await expect(rejected).toBeEnabled();
  await expect(rejected).toBeChecked();
  await expect(next).toBeHidden();
  await expect(page.locator("#settlement-demo-next-attempt-case")).toBeEnabled();
  await expect(page.locator("#settlement-demo-stop-case")).toBeEnabled();
  expect(saves).toBe(1);
  fixture.verify();
});

for (const backend of ["asset-attempt", "offer-response"]) {
  test(`actually closed ${backend} exposes only Open your case without a closed-view parameter`, async ({ page }) => {
    const selectionId = "00000000-0000-4000-8000-000000000076";
    const fixture = await installFixtures(page, {
      authenticated: true,
      extraReads: {
        [`/cases/${caseId}/workspace`]: {
          ...workspace, case: { ...workspace.case, status: "finalized", closed_at: closedAt, attempts_locked_at: closedAt },
        },
        [`/cases/${caseId}/asset-mediation/1`]: { revision: 1, sent: true, outcome: "accepted", attempts_locked: true, completed: true },
        [`/cases/${caseId}/settlement-planning/selections/${selectionId}/offer-response`]: {
          outcome: "accepted", sent_confirmed: true, sent_documents_complete: true, attempts_locked: true,
        },
      },
    });
    await page.goto(`${origin}/settlement-completion?case_id=${caseId}&${backend === "asset-attempt" ? "asset_attempt=1" : `selection_id=${selectionId}`}`);
    const close = page.locator("#settlement-completion-close-case");
    await expectClosedCompletionActions(page);
    await expect(page.locator("#settlement-completion-status")).toContainText("This case is closed.");
    await close.dispatchEvent("click");
    await expect(page.locator("#app-dialog")).not.toBeVisible();
    await expect(page.locator("#settlement-completion-back-to-cases")).toBeHidden();
    expect(fixture.requests.filter((request) => !request.startsWith("GET "))).toEqual([]);
    fixture.verify();
  });
}

test("completion reports lifecycle lookup failure instead of enabling an unverified close action", async ({ page }) => {
  const fixture = await installFixtures(page, { authenticated: true });
  await page.route(`**/cases/${caseId}/workspace`, (route) =>
    route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ detail: "Case lifecycle unavailable. Reload and retry." }) }));
  await page.goto(`${origin}/settlement-completion?case_id=${caseId}&asset_attempt=1`);
  await expect(page.locator("#settlement-completion-status")).toHaveText("Case lifecycle unavailable. Reload and retry.");
  await expect(page.locator("#settlement-completion-status")).toHaveAttribute("data-kind", "error");
  await expect(page.locator("#settlement-completion-close-case")).toBeHidden();
  await expect(page.locator("#settlement-completion-page #demo-attempt-progress")).toHaveCount(0);
  expect(fixture.requests.filter((request) => !request.startsWith("GET "))).toEqual([]);
  fixture.verify();
});

test("saving an accepted response adds the timeline shortcut immediately and removes it if changed", async ({ page }) => {
  const saved = {
    revision: 1, attempt_ordinal: 1, attempt_limit: 3, sent: true, outcome: null,
    notes: "", document_ids: [], sent_filenames: [], downloaded_formats: [], stopped: false,
  };
  const fixture = await installFixtures(page, {
    authenticated: true,
    extraReads: {
      "/api/billing/account/entitlement": { status: "paid" },
      [`/cases/${caseId}/asset-mediation/1`]: saved,
    },
    mutationHandler: async (request) => {
      if (new URL(request.url()).pathname !== `/cases/${caseId}/asset-mediation`) return null;
      const payload = request.postDataJSON();
      expect(payload.action).toBe("response");
      saved.outcome = payload.outcome;
      saved.revision++;
      return { body: saved };
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const accepted = page.getByRole("button", { name: "Offer Accepted", exact: true });
  await expect(accepted).toHaveCount(0);
  const outcomes = page.locator("#settlement-demo-response-files-case");
  await outcomes.locator('input[value="accepted"]').check();
  await expect(accepted).toBeEnabled();
  await expect(page.locator("#demo-attempt-progress-list button")).toHaveCount(3);
  await outcomes.locator('input[value="rejected"]').check();
  await expect(accepted).toHaveCount(0);
  await expect(page.locator("#demo-attempt-progress-list button")).toHaveCount(2);
  fixture.verify();
});

  test("demo1 accepted timeline shortcut persists after reload without real-case mutations", async ({ page }) => {
    const fixture = await installFixtures(page);
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(`${origin}/demo/start?source=demo1`);
    await page.locator("#wizard-finish").click();
    const query = new URL(page.url()).search;
    const accepted = page.getByRole("button", { name: "Offer Accepted", exact: true });
    for (let index = 0; index < 3; index += 1) {
      await expect(accepted).toHaveCount(0);
      await page.locator("#settlement-demo-mark-sent").click();
      await page.locator("#settlement-demo-add-counteroffer").click();
    }
    await page.locator("#settlement-demo-mark-sent").click();
    await expect(accepted).toBeEnabled();
    await page.reload();
    await expect(accepted).toBeEnabled();
    await accepted.click();
    await expect(page).toHaveURL(`${origin}/demo/settlement-completion${query}`);
    await expect(page.locator("#settlement-completion-demo-content")).toBeVisible();
    await expect(page.locator("#settlement-completion-close-case")).toBeHidden();
    await expectAcceptedCompletionProgress(page);
    await page.reload();
    await expectAcceptedCompletionProgress(page);
    await expect(page.getByRole("link", { name: "Asset Overview", exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Case file management", exact: true })).toHaveCount(0);
    await expect(accepted).toHaveAttribute("aria-current", "step");
    await expect(accepted).toHaveAttribute("data-state", "current");
    await expect(accepted).toBeDisabled();
    await page.reload();
    await expect(accepted).toHaveAttribute("aria-current", "step");
    await expectAcceptedCompletionProgress(page);
    await page.locator('#demo-attempt-progress-list button[data-ordinal="1"]').click();
    await expect(page).toHaveURL(`${origin}/demo${query}&attempt=1`);
    const attempt = page.locator('#demo-attempt-progress-list button[data-ordinal="1"]');
    await expect(attempt).toHaveAttribute("aria-current", "step");
    await page.reload();
    await expect(attempt).toHaveAttribute("aria-current", "step");
    await expect(page).toHaveURL(`${origin}/demo${query}&attempt=1`);
    expect(fixture.requests.filter((request) => !request.startsWith("GET "))).toEqual([]);
    fixture.verify();
  });

for (const outcome of [null, "counteroffer", "rejected"]) {
  test(`nonaccepted ${outcome || "pending"} case has no accepted timeline step`, async ({ page }) => {
    const fixture = await installFixtures(page, {
      authenticated: true,
      extraReads: {
        [`/cases/${caseId}/asset-mediation/1`]: {
          revision: 1, attempt_ordinal: 1, attempt_limit: 1, sent: true, outcome,
          notes: "", document_ids: [], sent_filenames: [], downloaded_formats: [], stopped: false,
        },
      },
    });
    await page.goto(`${origin}/case/assets?case_id=${caseId}`);
    await expect(page.locator("#settlement-demo-response-status-case")).not.toContainText("Loading");
    await expect(page.getByRole("button", { name: "Offer Accepted", exact: true })).toHaveCount(0);
    fixture.verify();
  });
}

test("unidentified completion keeps its safe return link", async ({ page }) => {
  const fixture = await installFixtures(page, { authenticated: true });
  await page.goto(`${origin}/settlement-completion`);
  await expect(page.locator("#settlement-completion-status")).toContainText("could not be identified");
  await expect(page.locator("#settlement-completion-back-to-cases")).toBeHidden();
  fixture.verify();
});

for (const invalid of ["missing", "reopened", "other-offer", "unconfirmed"]) {
  test(`closed completion rejects ${invalid} context without showing guidance`, async ({ page }) => {
    const fixture = await installFixtures(page, {
      authenticated: true, hasCase: false,
      extraReads: {
        "/api/v1/closed-cases": { cases: invalid === "missing" ? [] : [{
          id: caseId, title: "Closed case", closed_at: closedAt, closed_reason: "accepted",
        }] },
        [`/cases/${caseId}/workspace`]: {
          ...workspace,
          case: { ...workspace.case, closed_at: invalid === "reopened" ? null : closedAt, closed_reason: "accepted" },
          accepted_offer_url: invalid === "unconfirmed" ? null
            : `/settlement-completion?case_id=${caseId}&asset_attempt=${invalid === "other-offer" ? 2 : 1}`,
        },
      },
    });
    await page.goto(`${origin}/settlement-completion?case_id=${caseId}&asset_attempt=1&view=closed`);
    await expect(page.locator("#settlement-completion-status")).toHaveAttribute("data-kind", "error");
    await expect(page.locator("#settlement-completion-status")).toContainText("Return to My Account.");
    await expect(page.locator("#settlement-completion-demo-content")).toBeHidden();
    await expect(page.locator("#settlement-completion-close-case")).toBeHidden();
    await expect(page.locator("#settlement-completion-page #demo-attempt-progress")).toHaveCount(0);
    expect(fixture.requests.filter((request) => !request.startsWith("GET "))).toEqual([]);
    fixture.verify();
  });
}

test("direct closed-case view rejects a case that is no longer listed as closed", async ({ page }) => {
  const fixture = await installFixtures(page, { authenticated: true, hasCase: false });
  await page.goto(`${origin}/case/assets?case_id=${caseId}&view=closed`);
  await expect(page.locator("#dashboard-error")).toContainText("not currently listed as closed");
  expect(fixture.requests).not.toContain(`GET /cases/${caseId}/workspace`);
  expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
  fixture.verify();
});

test("preview membership lock shows the banner and disables login and signup controls", async ({ page }) => {
  const fixture = await installFixtures(page, { previewMembershipLock: true });
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["/?auth=login", "/?auth=signup", "/?auth=reset"]) {
      await page.goto(`${origin}${path}`);
      await expect(page.locator('[data-preview-membership-banner]:visible')).toContainText(
        "Preview version does not support membership",
      );
      const controls = page.locator(
        "#account .account-form:visible input, "
        + "#account .account-form:visible button, "
        + "#google-signin",
      );
      expect(await controls.count()).toBeGreaterThan(0);
      for (let index = 0; index < await controls.count(); index += 1) {
        await expect(controls.nth(index)).toBeDisabled();
      }
    }
  }
  fixture.verify();
});

test("public authentication pages keep the theme selector and verified signup action visible", async ({ page }) => {
  const fixture = await installFixtures(page);
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["/?auth=login", "/?auth=signup", "/?auth=verify", "/?auth=reset"]) {
      await page.goto(`${origin}${path}`);
      await expect(page.locator("#theme-select"), `${path}: theme selector`).toBeVisible();
      await expect(page.locator("#theme-select"), `${path}: theme selector accessible name`).toHaveAccessibleName("Theme");
      await expect(page.locator("#account-entry"), `${path}: verified signed-out signup action`).toBeVisible();
    }
  }
  fixture.verify();
});

test("signed-in header offers Account, Your case and the existing logout action", async ({ page }) => {
  const fixture = await installFixtures(page, { authenticated: true });
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["/", "/?view=home", "/?view=account"]) {
      await page.goto(`${origin}${path}`);
      await expect(page.locator("#theme-select"), `${path}: theme selector`).toBeVisible();
      await expect(page.locator("#theme-select"), `${path}: theme selector accessible name`).toHaveAccessibleName("Theme");
      await expect(page.locator("#account-tools-link")).toBeVisible();
      await expect(page.locator("#your-case-entry")).toBeVisible();
      await expect(page.locator("#logout-button")).toBeVisible();
      await expect(page.locator("#account-entry"), `${path}: authenticated users do not see Get started`).toBeHidden();
      if (path === "/?view=account") {
        await expect(page.locator("#your-case-entry")).toHaveAttribute(
          "href",
          `/onboarding/wizard?case_id=${caseId}`,
        );
      } else {
        await expect(page.locator("#your-case-entry")).toHaveAttribute("href", "/?view=case");
      }
    }
  }
  fixture.verify();
});

async function headerControlBoxes(page) {
  return page.locator("header.topbar .nav > :not(.account-navigation):visible, header.topbar .account-navigation > *:visible").evaluateAll((controls) =>
    controls.map((control) => {
      const { x, y, width, height } = control.getBoundingClientRect();
      return { id: control.id || control.className, x, y, width, height };
    }).sort((a, b) => a.y + a.height / 2 - b.y - b.height / 2 || a.x - b.x)
  );
}

async function expectHomepageNavigationSpacing(page, referenceGap, signedIn) {
  await expect(page.locator("#theme-select")).toBeVisible();
  for (const selector of ["#account-tools-link", "#your-case-entry", "#logout-button"]) {
    if (signedIn) await expect(page.locator(selector)).toBeVisible();
    else await expect(page.locator(selector)).toBeHidden();
  }
  const header = await page.locator("header.topbar").boundingBox();
  expect(header.x).toBeGreaterThanOrEqual(0);
  expect(header.x + header.width).toBeLessThanOrEqual(page.viewportSize().width);
  const controls = await headerControlBoxes(page);
  expect(controls[0].id, "Theme is visually first on every page").toBe("theme-control");
  expect(controls.length).toBeGreaterThan(1);
  for (const control of controls) {
    expect(control.x, `${control.id}: left boundary`).toBeGreaterThanOrEqual(header.x - 0.5);
    expect(control.x + control.width, `${control.id}: right boundary`).toBeLessThanOrEqual(header.x + header.width + 0.5);
    expect(control.y, `${control.id}: top boundary`).toBeGreaterThanOrEqual(header.y - 0.5);
    expect(control.y + control.height, `${control.id}: bottom boundary`).toBeLessThanOrEqual(header.y + header.height + 0.5);
  }
  const rows = [];
  for (const control of controls) {
    const center = control.y + control.height / 2;
    let row = rows.find((items) => Math.abs(items[0].y + items[0].height / 2 - center) < 1);
    if (!row) rows.push(row = []);
    row.push(control);
  }
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    for (let index = 1; index < row.length; index++) {
      expect(row[index].x - row[index - 1].x - row[index - 1].width,
        `${row[index - 1].id} to ${row[index].id}: rendered gap`).toBeCloseTo(referenceGap, 0);
    }
    const last = row.at(-1);
    expect(last.x + last.width, "navigation row is right-aligned").toBeCloseTo(header.x + header.width, 0);
  }
  for (let index = 1; index < rows.length; index++) {
    const previousBottom = Math.max(...rows[index - 1].map((control) => control.y + control.height));
    const nextTop = Math.min(...rows[index].map((control) => control.y));
    expect(nextTop - previousBottom, "wrapped row gap").toBeCloseTo(referenceGap, 0);
  }
  if (signedIn) {
    const accountControls = ["account-tools-link", "your-case-entry", "logout-button"]
      .map((id) => controls.find((control) => control.id === id));
    for (let index = 1; index < accountControls.length; index++) {
      const previous = accountControls[index - 1];
      const current = accountControls[index];
      expect(current.y + current.height / 2, "account actions stay on one row")
        .toBeCloseTo(previous.y + previous.height / 2, 0);
      expect(current.x - previous.x - previous.width, "adjacent account action gap")
        .toBeCloseTo(referenceGap, 0);
    }
  }
}

for (const width of [1280, 901, 900, 851, 850, 601, 600, 421, 420, 390, 320]) {
  for (const mode of ["anonymous", "no-case", "upload", "wizard", "demo1"]) {
    test(`homepage navigation spacing: ${mode} at ${width}px`, async ({ page }) => {
      const signedIn = ["no-case", "upload", "wizard"].includes(mode);
      const fixture = await installFixtures(page, {
        authenticated: signedIn,
        hasCase: mode !== "no-case",
        mode: ["upload", "wizard"].includes(mode) ? mode : null,
        extraReads: {
          [`/cases/${caseId}/asset-mediation/1`]: {
            revision: 1, attempt_ordinal: 1, sent: true, outcome: "accepted", completed: false,
          },
        },
      });
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${origin}/?view=home`);
      if (signedIn) await expect(page.locator("#logout-button")).toBeVisible();
      else await expect(page.locator("#login-entry")).toBeVisible();
      const homepageControls = await headerControlBoxes(page);
      const [first, second] = homepageControls;
      const referenceGap = second.x - first.x - first.width;
      expect(referenceGap, "unchanged homepage reference").toBeCloseTo(width > 850 ? 10 : 8, 0);
      let paths;
      if (mode.startsWith("demo")) {
        await page.goto(`${origin}/demo/start?source=${mode}`);
        await expect(page.locator("#wizard-demo")).toBeVisible();
        await expectHomepageNavigationSpacing(page, referenceGap, false);
        const query = new URL(page.url()).search;
        paths = ["/demo", "/demo/wizard"]
          .map((path) => `${path}${query}`);
      } else if (signedIn) {
        paths = ["/", "/?view=home", "/?view=account",
          `/onboarding/wizard?case_id=${caseId}`,
          `/case/assets?case_id=${caseId}`,
          `/settlement-completion?case_id=${caseId}&asset_attempt=1`,
          `/rejection-completion?case_id=${caseId}`,
          "/settlement-completion", "/rejection-completion"];
        if (mode === "no-case") paths = ["/", "/?view=home", "/?view=account"];
      } else {
        paths = ["/", "/?auth=login", "/?auth=signup", "/?auth=verify", "/?auth=reset",
          "/settlement-completion", "/rejection-completion"];
      }
      for (const path of paths) {
        await test.step(path, async () => {
          await page.goto(`${origin}${path}`);
          await expectHomepageNavigationSpacing(page, referenceGap, signedIn);
          let expectedPath = path === "/" && ["no-case", "upload", "wizard"].includes(mode)
            ? `/onboarding/wizard?case_id=${caseId}`
            : path.replace("/demo/start?", "/demo?");
          if (mode === "anonymous" && ["/settlement-completion", "/rejection-completion"].includes(path)) {
            expectedPath = "/";
          }
          await expect(page).toHaveURL(`${origin}${expectedPath}`);
          if (!signedIn && (
            expectedPath === "/" || expectedPath === "/?view=home"
            || expectedPath.startsWith("/?auth=") || expectedPath.startsWith("/demo")
          )) {
            await expect(page.locator("#account-entry")).toBeVisible();
          } else {
            await expectGetStartedHidden(page);
          }
          if (path.startsWith(`/settlement-completion?case_id=`)) {
            await expect(page.locator("#settlement-completion-demo-content")).toBeVisible();
          }
        });
      }
      fixture.verify();
    });
  }
}

test("login locks the entered account and permits an explicit account change", async ({ page }) => {
  const fixture = await installFixtures(page, { loginStatus: 401 });
  await signIn(page);
  await expect(page.locator("#account-status")).toHaveText("Invalid email or password.");
  await expect(page.locator("#login-email")).toHaveAttribute("readonly", "");
  await expect(page.locator("#login-email")).toHaveValue("synthetic@example.invalid");
  await page.getByRole("button", { name: "Use a different account", exact: true }).click();
  await expect(page.locator("#email-entry-form")).toBeVisible();
  await expect(page.locator("#login-password")).toHaveValue("");
  await expect(page.locator("#login-form")).toBeHidden();
  fixture.verify();
});

test("password recovery verifies codes, waits five minutes for resend, and updates matching passwords", async ({ page }) => {
  let verifyAttempts = 0;
  const mutations = [];
  const fixture = await installFixtures(page, {
    loginStatus: 401,
    mutationHandler: async (request) => {
      const path = new URL(request.url()).pathname;
      mutations.push({ path, body: request.postDataJSON() });
      if (path.endsWith("/forgot")) return {
        status: 202, body: { message: "If the account exists, password reset instructions will be sent." },
      };
      if (path.endsWith("/verify")) {
        verifyAttempts++;
        return verifyAttempts === 1
          ? { status: 400, body: { detail: "Invalid or expired code. Please try again." } }
          : { body: { message: "Code verified. Enter your new password." } };
      }
      if (path.endsWith("/reset")) return { body: { message: "Password reset complete." } };
      return null;
    },
  });
  await page.clock.install();
  await signIn(page);
  await expect(page.locator("#account-status")).toHaveText("Invalid email or password.");
  await page.locator("#forgot-password").click();
  await expect(page).toHaveURL(`${origin}/?auth=reset`);
  await expect(page.locator("#reset-email")).toHaveValue("synthetic@example.invalid");
  await expect(page.locator("#reset-email")).toHaveAttribute("readonly", "");
  await expect(page.locator("#reset-code")).toBeVisible();
  await expect(page.locator("#reset-password")).toBeHidden();
  await expect(page.locator("#reset-resend")).toBeDisabled();
  await page.locator("#reset-code").fill("incorrect-verification-code");
  await page.locator("#reset-verify").click();
  await expect(page.locator("#account-status")).toHaveText(/Invalid or expired code/);
  await expect(page.locator("#account-status")).toHaveAttribute("data-kind", "error");
  await page.clock.fastForward(299_000);
  await expect(page.locator("#reset-resend")).toBeDisabled();
  await page.clock.fastForward(1_000);
  await expect(page.locator("#reset-resend")).toBeEnabled();
  await page.locator("#reset-resend").click();
  await expect(page.locator("#reset-code")).toHaveValue("");
  await expect(page.locator("#reset-resend")).toBeDisabled();
  await page.locator("#reset-code").fill("correct-verification-code");
  await page.locator("#reset-verify").click();
  await expect(page.locator("#reset-password")).toBeVisible();
  await expect(page.locator("#reset-update")).toBeDisabled();
  await page.locator("#reset-password").fill("A matching recovery password!");
  await page.locator("#reset-confirm").fill("A different recovery password!");
  await expect(page.locator("#reset-update")).toBeDisabled();
  await page.locator("#reset-confirm").fill("A matching recovery password!");
  await expect(page.locator("#reset-update")).toBeEnabled();
  await page.locator("#reset-update").click();
  await expect(page).toHaveURL(`${origin}/`);
  expect(mutations.filter(({ path }) => path.endsWith("/forgot"))).toHaveLength(2);
  expect(mutations.find(({ path }) => path.endsWith("/reset")).body.token).toBe("correct-verification-code");
  fixture.verify();
});

test("editing a verified recovery code hides and clears the password fields", async ({ page }) => {
  const fixture = await installFixtures(page, {
    mutationHandler: async (request) => {
      const path = new URL(request.url()).pathname;
      if (path.endsWith("/forgot")) return { status: 202, body: { message: "Check your email." } };
      if (path.endsWith("/verify")) return { body: { message: "Code verified." } };
      return null;
    },
  });
  await page.goto(`${origin}/?auth=reset`);
  await page.locator("#reset-email").fill("synthetic@example.invalid");
  await page.locator("#reset-send").click();
  await page.locator("#reset-code").fill("correct-verification-code");
  await page.locator("#reset-verify").click();
  await expect(page.locator("#reset-password")).toBeVisible();
  await page.locator("#reset-password").fill("A matching recovery password!");
  await page.locator("#reset-confirm").fill("A matching recovery password!");
  await expect(page.locator("#reset-update")).toBeEnabled();
  await page.locator("#reset-code").fill("changed-verification-code");
  await expect(page.locator("#reset-password")).toBeHidden();
  await expect(page.locator("#reset-password")).toHaveValue("");
  await expect(page.locator("#reset-confirm")).toHaveValue("");
  await expect(page.locator("#reset-update")).toBeDisabled();
  fixture.verify();
});

test("password recovery delivery and password-policy failures remain retryable", async ({ page }) => {
  let sends = 0;
  let updates = 0;
  const fixture = await installFixtures(page, {
    mutationHandler: async (request) => {
      const path = new URL(request.url()).pathname;
      if (path.endsWith("/forgot")) {
        sends++;
        return sends === 1
          ? { status: 503, body: { detail: "Delivery unavailable. Please try again." } }
          : { status: 202, body: { message: "Check your email." } };
      }
      if (path.endsWith("/verify")) return { body: { message: "Code verified." } };
      if (path.endsWith("/reset")) {
        updates++;
        return updates === 1
          ? { status: 422, body: { detail: "Password is too common." } }
          : { body: { message: "Password reset complete." } };
      }
      return null;
    },
  });
  await page.goto(`${origin}/?auth=reset`);
  await page.locator("#reset-email").fill("synthetic@example.invalid");
  await page.locator("#reset-send").click();
  await expect(page.locator("#account-status")).toHaveAttribute("data-kind", "error");
  await expect(page.locator("#reset-send")).toBeEnabled();
  await expect(page.locator("#reset-email")).toBeEditable();
  await page.locator("#reset-send").click();
  await page.locator("#reset-code").fill("valid-verification-code");
  await page.locator("#reset-verify").click();
  await expect(page.locator("#reset-password")).toBeVisible();
  await page.locator("#reset-password").fill("A retryable recovery password!");
  await page.locator("#reset-confirm").fill("A retryable recovery password!");
  await page.locator("#reset-update").click();
  await expect(page.locator("#account-status")).toHaveText("Password is too common.");
  await expect(page.locator("#reset-password")).toHaveValue("A retryable recovery password!");
  await expect(page.locator("#reset-update")).toBeEnabled();
  await page.locator("#reset-update").click();
  await expect(page).toHaveURL(`${origin}/`);
  fixture.verify();
});

for (const backend of ["asset", "selection"]) {
  for (const closed of [false, true]) {
    test(`accepted layout matches the attempt workspace: ${backend}, ${closed ? "closed" : "open"}`, async ({ page }) => {
      const selectionId = "00000000-0000-4000-8000-000000000076";
      const completionUrl = `/settlement-completion?case_id=${caseId}&${backend === "asset" ? "asset_attempt=3" : `selection_id=${selectionId}`}`;
      const fixture = await installFixtures(page, {
        authenticated: true, hasCase: !closed,
        extraReads: {
          "/api/billing/account/entitlement": { status: "paid" },
          "/api/v1/closed-cases": { cases: closed ? [{
            id: caseId, title: "Layout regression case", closed_at: closedAt, closed_reason: "accepted",
          }] : [] },
          [`/cases/${caseId}/workspace`]: {
            ...workspace, accepted_offer_url: completionUrl,
            case: { ...workspace.case, status: closed ? "finalized" : "settlement",
              closed_at: closed ? closedAt : null, closed_reason: closed ? "accepted" : null },
            attempts: [1, 2, 3].map(ordinal => ({
              ordinal, frozen: true, profile: { ...workspace.case, metadata: {} },
            })),
          },
          [`/cases/${caseId}/asset-mediation/3`]: {
            revision: 1, attempt_ordinal: 3, attempt_limit: 3, sent: true, outcome: "accepted",
            completed: closed, attempts_locked: closed, sent_filenames: [], document_ids: [],
          },
          [`/cases/${caseId}/settlement-planning/selections/${selectionId}/offer-response`]: {
            outcome: "accepted", sent_confirmed: true, sent_documents_complete: true, attempts_locked: closed,
          },
        },
      });
      const measure = completion => page.evaluate(isCompletion => {
        const root = document.querySelector(isCompletion ? "#settlement-completion-page" : "#account-dashboard");
        const panel = root.querySelector(".dashboard-panel");
        const content = root.querySelector(isCompletion ? "#settlement-completion-content" : "#case-asset-layout");
        const nav = root.querySelector("#demo-case-navigation");
        const header = content.querySelector(".asset-analysis-header");
        const heading = header.querySelector(isCompletion ? "h1" : "h2");
        const style = element => {
          const value = getComputedStyle(element);
          return Object.fromEntries([
            "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "backgroundColor",
            "borderTopWidth", "borderTopColor", "borderRadius", "boxShadow",
          ].map(key => [key, value[key]]));
        };
        const bounds = panel.getBoundingClientRect();
        const navBounds = nav.getBoundingClientRect();
        const titleStyle = getComputedStyle(heading);
        return {
          shell: style(panel), section: style(root),
          x: bounds.x, width: bounds.width,
          topGap: bounds.top - document.querySelector(".topbar").getBoundingClientRect().bottom,
          navX: navBounds.x, navWidth: navBounds.width, navOffset: navBounds.top - bounds.top,
          navGrid: getComputedStyle(nav).gridTemplateColumns, navStyle: style(nav),
          headerX: header.getBoundingClientRect().x, headerWidth: header.getBoundingClientRect().width,
          heading: Object.fromEntries(["fontFamily", "fontSize", "fontWeight", "letterSpacing", "lineHeight", "color"]
            .map(key => [key, titleStyle[key]])),
          overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        };
      }, completion);
      for (const width of [1280, 880, 850, 768, 600, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${origin}/case/assets?case_id=${caseId}${closed ? "&view=closed" : ""}`);
        await expect(page.locator("#case-asset-layout")).toBeVisible();
        await expectCaseStatusOnly(page, closed);
        const attemptLayout = await measure(false);
        await page.goto(`${origin}${completionUrl}${closed ? "&view=closed" : ""}`);
        await expectAcceptedCompletionProgress(page);
        await expectCaseStatusOnly(page, closed);
        expect(await measure(true), `matching workspace at ${width}px`).toEqual(attemptLayout);
        await expect(page.locator("#settlement-completion-page .settlement-completion-card")).toHaveCount(0);
        await expect(page.locator("#settlement-completion-workspace > #settlement-completion-content")).toBeVisible();
        const guidanceLayout = await page.locator("#settlement-completion-demo-content").evaluate(element => {
          const root = element.parentElement;
          const typography = target => {
            const style = getComputedStyle(target);
            return ["fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "color"]
              .map(key => style[key]);
          };
          const style = getComputedStyle(element);
          return {
            borders: ["Top", "Right", "Bottom", "Left"].map(side => style[`border${side}Width`]),
            padding: ["Top", "Right", "Bottom", "Left"].map(side => style[`padding${side}`]),
            background: style.backgroundColor,
            shadow: style.boxShadow,
            x: element.getBoundingClientRect().x,
            headerX: root.querySelector(".asset-analysis-header").getBoundingClientRect().x,
            headings: [...element.querySelectorAll("h2")].map(typography),
            outerHeading: typography(root.querySelector("h1")),
            body: [...element.querySelectorAll("p, li, a")].map(typography),
            outerBody: typography(root.querySelector(".asset-analysis-intro")),
          };
        });
        expect(guidanceLayout.borders).toEqual(["0px", "0px", "0px", "0px"]);
        expect(guidanceLayout.padding).toEqual(["0px", "0px", "0px", "0px"]);
        expect(guidanceLayout.background).toBe("rgba(0, 0, 0, 0)");
        expect(guidanceLayout.shadow).toBe("none");
        expect(guidanceLayout.x).toBe(guidanceLayout.headerX);
        for (const heading of guidanceLayout.headings) expect(heading).toEqual(guidanceLayout.outerHeading);
        for (const body of guidanceLayout.body) expect(body).toEqual(guidanceLayout.outerBody);
        await expect(page.locator("#settlement-completion-workspace #settlement-completion-demo-content a")).toHaveCount(4);
        await expect(page.locator("#settlement-completion-workspace")).toContainText("Check any judgment and deadlines");
        await expect(page.locator("#settlement-completion-workspace")).toContainText("does not provide legal advice");
        if (closed) await expectClosedCompletionActions(page);
        else await expect(page.locator("#settlement-completion-workspace .settlement-completion-actions > :visible"))
          .toHaveText(["Back to attempt #3", "Close your case"]);
      }
      await expect(page.getByRole("link", { name:"Case file management", exact:true })).toHaveCount(0);
      expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
      fixture.verify();
    });
  }
}

for (const width of [1280, 320]) {
  test(`offer preparation introduces scenarios below the asset trend at ${width}px`, async ({ page }) => {
    const fixture = await installFixtures(page, { authenticated: true });
    await page.setViewportSize({ width, height: 900 });
    for (const mode of ["case", "demo1"]) {
      if (mode === "case") {
        await page.goto(`${origin}/case/assets?case_id=${caseId}`);
      } else {
        await page.goto(`${origin}/demo/start?source=${mode}`);
        await page.locator("#wizard-finish").click();
      }
      const layout = page.locator(mode === "case" ? "#case-asset-layout" : "#asset-analysis-view");
      if (mode !== "case") {
        await expect(layout.locator("#settlement-scenario-difference")).toContainText(
          "The following options show what percentage of that difference you would take, not a percentage of the total assets.",
        );
        for (const card of await layout.locator(".settlement-scenario-card").all()) {
          await expect(card).not.toContainText("Combined net-asset change");
        }
      }
      const header = layout.locator(".offer-preparation-header");
      await expect(header).toBeVisible();
      await expect(header.locator(".eyebrow")).toHaveText("Offer preparation");
      await expect(header.getByRole("heading", { level: 2 })).toHaveText(
        mode === "case" ? "Review an illustrative scenario" : "Choose a scenario for your offer",
      );
      await expect(header.locator(".asset-analysis-intro")).toHaveText(
        mode === "case"
          ? "Your proposal uses the itemized comparison above. Use the scenario below for reference; it does not change those allocations."
          : "These scenarios are based on the asset information above. Select a scenario, download the drafts, and modify them if needed.",
      );
      const geometry = await header.evaluate(element => {
        const previous = element.previousElementSibling;
        const next = element.nextElementSibling;
        const heading = getComputedStyle(element.querySelector("h2"));
        const overview = getComputedStyle(element.parentElement.querySelector(".asset-analysis-header h2"));
        return {
          previousIsTrend: Boolean(previous.querySelector('[id^="asset-chart-heading"]')),
          nextIsScenarios: next.id.startsWith("settlement-scenarios-preview"),
          previousBottom: previous.getBoundingClientRect().bottom,
          top: element.getBoundingClientRect().top,
          bottom: element.getBoundingClientRect().bottom,
          nextTop: next.getBoundingClientRect().top,
          headingStyle: [heading.fontFamily, heading.fontSize, heading.fontWeight],
          overviewStyle: [overview.fontFamily, overview.fontSize, overview.fontWeight],
          documentWidth: document.documentElement.scrollWidth,
          viewportWidth: document.documentElement.clientWidth,
        };
      });
      expect(geometry.previousIsTrend).toBe(true);
      expect(geometry.nextIsScenarios).toBe(true);
      expect(geometry.top - geometry.previousBottom).toBeGreaterThanOrEqual(24);
      expect(geometry.nextTop).toBeGreaterThan(geometry.bottom);
      expect(geometry.headingStyle).toEqual(geometry.overviewStyle);
      expect(geometry.documentWidth).toBeLessThanOrEqual(geometry.viewportWidth);
    }
    expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
    fixture.verify();
  });
}

test("accepted offer page uses the attempt page's workspace shell at every breakpoint", async ({ page }) => {
  const measureTopGap = async (width, mode) => {
    await page.setViewportSize({ width, height: 900 });
    await page.setContent(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ""));
    return page.evaluate((pageMode) => {
      const targetId = pageMode === "attempt" ? "account-dashboard" : "settlement-completion-page";
      for (const section of document.querySelector("main").children) {
        section.hidden = section.id !== targetId;
      }
      if (pageMode === "attempt") {
        document.body.classList.add("authenticated-view");
      } else {
        document.body.dataset.settlementCompletionPage = "true";
      }
      const target = pageMode === "attempt"
        ? document.querySelector("#account-dashboard .dashboard-panel")
        : document.querySelector("#settlement-completion-page .dashboard-panel");
      return target.getBoundingClientRect().top - document.querySelector(".topbar").getBoundingClientRect().bottom;
    }, mode);
  };

  for (const width of [1280, 768, 390]) {
    const attemptGap = await measureTopGap(width, "attempt");
    const acceptedGap = await measureTopGap(width, "accepted");
    expect(acceptedGap, `accepted page gap at ${width}px`).toBeCloseTo(attemptGap, 1);
  }
});

test("login entry shows only email-first entry and Google, without old tabs or preview copy", async ({ page }) => {
  const fixture = await installFixtures(page);
  await page.goto(`${origin}/?auth=login`);
  await expect(page.locator("#account-title")).toHaveText("Log in or sign up for free");
  await expect(page.locator("#email-entry-form")).toBeVisible();
  await expect(page.locator("#google-signin")).toBeVisible();
  await expect(page.locator("#signup-form")).toBeHidden();
  await expect(page.locator("#login-form")).toBeHidden();
  await expect(page.locator("#verify-form")).toBeHidden();
  for (const selector of [".theme-status"]) {
    await expect(page.locator(selector)).toBeHidden();
  }
  await expect(page.locator(".preview-bar")).toBeVisible();
  await expect(page.locator(".topbar")).toBeVisible();
  await expect(page.locator("footer")).toBeVisible();
  await expect(page.locator("#account")).toBeVisible();
  await expect(page.locator("#signup-tab, #login-tab, #verify-tab, .account-copy")).toHaveCount(0);
  await expect(page.locator("#logout-button")).toBeHidden();
  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  fixture.verify();
});

test("Google consent refusal never starts authentication, sends personal data, or links an account", async ({ page }) => {
  const fixture = await installFixtures(page, { extraReads: { "/api/auth/providers": { google: true } } });
  await page.goto(`${origin}/?auth=login`);
  await page.locator("#google-signin").click();
  await expect(page.locator("#google-consent")).toBeVisible();
  await expect(page.locator("#email-entry-form button")).toBeDisabled();
  await page.locator("#google-consent-cancel").click();
  await expect(page.locator("#google-consent")).toBeHidden();
  await expect(page.locator("#google-signin")).toBeVisible();
  await expect(page.locator("#email-entry-form button")).toBeEnabled();
  expect(fixture.requests.filter(value => value.startsWith("POST "))).toEqual([]);
  expect(page.url()).toBe(`${origin}/?auth=login`);
  fixture.verify();
});

test("Account connects Google with CSRF and reauthentication, preserving retry on failure", async ({ page }) => {
  const posted = [];
  let success = false;
  const fixture = await installFixtures(page, {
    authenticated: true,
    extraReads: { "/api/auth/providers": { google: true } },
    mutationHandler: async request => {
      if (new URL(request.url()).pathname !== "/api/auth/oidc/google/link/start") return null;
      posted.push({ body: request.postDataJSON(), csrf: request.headers()["x-csrf-token"] });
      return success
        ? { body: { authorization_url: "https://accounts.google.com/o/oauth2/v2/auth?synthetic=1" } }
        : { status: 401, body: { detail: "Recent account verification is required." } };
    },
  });
  await page.context().addCookies([{ name: "auth_csrf", value: "synthetic-csrf", url: origin }]);
  await page.route("https://accounts.google.com/**", route => route.fulfill({ contentType: "text/html", body: "<h1>Synthetic Google consent</h1>" }));
  await page.goto(`${origin}/?view=account`);
  await expect(page.locator("#google-link-form")).toBeVisible();
  await page.locator("#google-link-password").fill("synthetic-password");
  await page.locator("#google-link-submit").click();
  await expect(page.locator("#google-link-status")).toHaveText("Recent account verification is required.");
  await expect(page.locator("#google-link-password")).toHaveValue("");
  await expect(page.locator("#google-link-submit")).toBeEnabled();
  success = true;
  await page.locator("#google-link-password").fill("synthetic-password");
  await page.locator("#google-link-totp").fill("123456");
  await page.locator("#google-link-submit").click();
  await expect(page).toHaveURL("https://accounts.google.com/o/oauth2/v2/auth?synthetic=1");
  expect(posted).toEqual([
    { body: { password: "synthetic-password", totp_code: null }, csrf: "synthetic-csrf" },
    { body: { password: "synthetic-password", totp_code: "123456" }, csrf: "synthetic-csrf" },
  ]);
  fixture.verify();
});

test("Account hides Google linking when the provider is unavailable", async ({ page }) => {
  const fixture = await installFixtures(page, { authenticated: true });
  await page.goto(`${origin}/?view=account`);
  await expect(page.locator("#account-profile")).toBeVisible();
  await expect(page.locator("#google-link-section")).toBeHidden();
  fixture.verify();
});

test("Google only starts after explicit agreement", async ({ page }) => {
  const posted = [];
  const fixture = await installFixtures(page, {
    extraReads: { "/api/auth/providers": { google: true } },
    mutationHandler: async request => {
      posted.push({ path: new URL(request.url()).pathname, body: request.postDataJSON() });
      return { status: 503, body: { detail: "Synthetic provider unavailable." } };
    },
  });
  await page.goto(`${origin}/?auth=login`);
  await page.locator("#google-signin").click();
  expect(posted).toEqual([]);
  await page.locator("#google-consent-agree").click();
  await expect(page.locator("#account-status")).toHaveText("Synthetic provider unavailable.");
  expect(posted).toEqual([{ path: "/api/auth/oidc/google/start", body: { terms_accepted: true } }]);
  await expect(page.locator("#google-consent-cancel")).toBeEnabled();
  fixture.verify();
});

for (const width of [1280, 390, 320]) {
  test(`Get started opens the complete signup form without Back at ${width}px`, async ({ page }) => {
    const fixture = await installFixtures(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto(origin);
    await page.locator("#account-entry").click();
    await expect(page).toHaveURL(`${origin}/?auth=signup`);
    for (const refresh of [false, true]) {
      if (refresh) await page.reload();
      await expect(page.locator("#account-title")).toHaveText("Sign up for Casework");
      await expect(page.locator("#email-entry-form")).toBeHidden();
      await expect(page.locator("#signup-form")).toBeVisible();
      await expect(page.locator("#auth-back")).toBeHidden();
      for (const id of ["signup-email", "signup-first-name", "signup-last-name", "signup-password", "signup-verify-email", "signup-submit"]) {
        await expect(page.locator(`#${id}`)).toBeVisible();
      }
      await expect(page.locator("#signup-submit")).toBeDisabled();
    }
    fixture.verify();
  });
}

test("signup from login preserves Back and the entered email", async ({ page }) => {
  const fixture = await installFixtures(page);
  await page.goto(`${origin}/?auth=login`);
  await page.locator("#entry-email").fill("new@example.com");
  await page.locator("#email-entry-form button").click();
  await page.locator("#auth-create-account").click();
  await expect(page.locator("#account-title")).toHaveText("Sign up for Casework");
  await expect(page.locator("#signup-email")).toHaveValue("new@example.com");
  await expect(page.locator("#auth-back")).toBeVisible();
  await page.locator("#auth-back").click();
  await expect(page.locator("#email-entry-form")).toBeVisible();
  fixture.verify();
});

test("direct signup can switch to login before entering an email", async ({ page }) => {
  const fixture = await installFixtures(page);
  await page.goto(`${origin}/?auth=signup`);
  await page.locator("#auth-use-login").click();
  await expect(page.locator("#email-entry-form")).toBeVisible();
  await page.locator("#entry-email").fill("existing@example.com");
  await page.locator("#email-entry-form button").click();
  await expect(page.locator("#login-form")).toBeVisible();
  await expect(page.locator("#login-email")).toHaveValue("existing@example.com");
  fixture.verify();
});

test("email signup requires verified five-minute token and all fields, then opens Account", async ({ page }) => {
  const posted = [];
  const fixture = await installFixtures(page, {
    mutationHandler: async request => {
      const path = new URL(request.url()).pathname;
      const body = request.postDataJSON();
      posted.push({ path, body });
      if (path === "/api/auth/signup/email/start") return { body: { challenge_id: "synthetic-challenge", expires_in: 300 } };
      if (path === "/api/auth/signup/email/verify") return body.token === "synthetic-correct-token"
        ? { body: { verification_token: "synthetic-verified-proof", expires_at: new Date(Date.now() + 300000).toISOString() } }
        : { status: 400, body: { detail: "Verification token is invalid or expired." } };
      if (path === "/api/auth/signup") return { status: 503, body: { detail: "Synthetic signup response." } };
      return null;
    },
  });
  await page.goto(`${origin}/?auth=signup`);
  await page.locator("#signup-email").fill("new@example.com");
  await expect(page.locator("#signup-form")).toBeVisible();
  await expect(page.locator("#signup-email")).toHaveValue("new@example.com");
  await page.locator("#signup-first-name").fill("Synthetic");
  await page.locator("#signup-last-name").fill("User");
  await page.locator("#signup-password").fill("synthetic-password-not-a-secret");
  await expect(page.locator("#signup-submit")).toBeDisabled();
  await page.locator("#signup-verify-email").click();
  await expect(page.locator("#signup-verification")).toContainText("expires in 5 minutes");
  await page.locator("#signup-token").fill("wrong-token");
  await page.locator("#signup-confirm-token").click();
  await expect(page.locator("#account-status")).toContainText("invalid or expired");
  await expect(page.locator("#signup-submit")).toBeDisabled();
  await page.locator("#signup-token").fill("synthetic-correct-token");
  await page.locator("#signup-confirm-token").click();
  await expect(page.locator("#signup-submit")).toBeEnabled();
  await page.locator("#signup-first-name").fill("  ");
  await expect(page.locator("#signup-submit")).toBeDisabled();
  await page.locator("#signup-first-name").fill("Synthetic");
  await page.locator("#signup-submit").click();
  await expect(page.locator("#account-status")).toHaveText("Synthetic signup response.");
  expect(posted.at(-1)).toEqual({ path: "/api/auth/signup", body: {
    email: "new@example.com", first_name: "Synthetic", last_name: "User",
    password: "synthetic-password-not-a-secret", challenge_id: "synthetic-challenge",
    verification_token: "synthetic-verified-proof", terms_accepted: true,
  } });
  await page.route("**/api/auth/signup", async route => {
    fixture.signIn();
    await route.fulfill({ contentType:"application/json", body:JSON.stringify({ session_id:"synthetic" }) });
  });
  await page.locator("#signup-submit").click();
  await expect(page).toHaveURL(`${origin}/?view=account`);
  await expect(page.locator("#account-tools")).toBeVisible();
  fixture.verify();
});

test("changing verified email or waiting past expiry disables signup again", async ({ page }) => {
  const fixture = await installFixtures(page, {
    mutationHandler: async request => {
      const path = new URL(request.url()).pathname;
      if (path.endsWith("/start")) return { body: { challenge_id: "synthetic-challenge", expires_in: 300 } };
      if (path.endsWith("/verify")) return { body: { verification_token: "synthetic-proof", expires_at: new Date(Date.now() + 300000).toISOString() } };
      return null;
    },
  });
  await page.clock.install();
  await page.goto(`${origin}/?auth=signup`);
  await page.locator("#signup-email").fill("new@example.com");
  await page.locator("#signup-first-name").fill("Test");
  await page.locator("#signup-last-name").fill("User");
  await page.locator("#signup-password").fill("synthetic-password-not-a-secret");
  const verify = async () => {
    await page.locator("#signup-verify-email").click();
    await page.locator("#signup-token").fill("synthetic-correct-token");
    await page.locator("#signup-confirm-token").click();
    await expect(page.locator("#signup-submit")).toBeEnabled();
  };
  await verify();
  await page.locator("#signup-email").fill("changed@example.com");
  await expect(page.locator("#signup-submit")).toBeDisabled();
  await verify();
  await page.clock.fastForward(300001);
  await expect(page.locator("#signup-submit")).toBeDisabled();
  await expect(page.locator("#signup-verification-status")).toContainText("expired");
  fixture.verify();
});

test("top navigation logout revokes session with CSRF and returns to signed-out home", async ({ page }) => {
  let fixture;
  let loggedOut = false;
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  const posted = [];
  fixture = await installFixtures(page, {
    authenticated: true,
    mutationHandler: async request => {
      if (new URL(request.url()).pathname !== "/api/auth/logout") return null;
      posted.push(request.headers()["x-csrf-token"]);
      fixture.signOut();
      loggedOut = true;
      return {
        status: 204,
        headers: { "Set-Cookie": "auth_csrf=; Max-Age=0; Path=/" },
        body: "",
      };
    },
  });
  await page.route("**/api/v1/dashboard/status", async (route) => {
    if (loggedOut) await pending;
    await route.fallback();
  });
  await page.context().addCookies([{ name:"auth_csrf", value:"synthetic-csrf", url:origin }]);
  await page.goto(`${origin}/?view=home`);
  await expect(page.locator("#account-tools-link")).toBeVisible();
  await expect(page.locator("#logout-button")).toBeVisible();
  await expect(page.locator("#login-entry")).toBeHidden();
  await expect(page.locator("#account-entry")).toBeHidden();
  await page.locator("#logout-button").click();
  await expect(page).toHaveURL(`${origin}/`);
  expect((await page.context().cookies(origin)).some(cookie => cookie.name === "auth_csrf")).toBe(false);
  await expect(page.locator("#login-entry")).toBeVisible();
  await expect(page.locator("#account-entry")).toBeVisible();
  release();
  await expect(page.locator("#account-entry")).toBeVisible();
  await expect(page.locator("#logout-button")).toBeHidden();
  expect(posted).toEqual(["synthetic-csrf"]);
  fixture.verify();
});

for (const paid of [false, true]) {
  test(`Account settings use single rows and Buy credits for ${paid ? "paid" : "free"} accounts`, async ({ page }) => {
    const fixture = await installFixtures(page, {
      authenticated: true, hasCase: false,
      extraReads: {
        "/api/auth/account": {
          email: "long-synthetic-account-address-for-layout@example.invalid",
          first_name: "Synthetic", last_name: "User",
          attempt_plan: paid ? "essential" : "free",
          attempts_used: 1,
          attempt_limit: paid ? 3 : 1,
          attempts_remaining: paid ? 2 : 0,
        },
        "/api/billing/account/entitlement": { status: paid ? "paid" : "free" },
      },
    });
    for (const width of [1280, 800, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${origin}/?view=account`);
      await expect(page.locator("#account-profile-first-name")).toHaveText("Synthetic");
      await expect(page.locator("#plan-name")).toHaveText(paid ? "Essential plan" : "Free plan");
      await expect(page.locator("#plan-action")).toHaveText("Buy credits");
      await expect(page.locator("#account-profile h3")).toHaveCount(0);
      const rows = page.locator("#account-profile dl > div:visible");
      await expect(rows.locator("dt")).toHaveText([
        "First name", "Last name", "Email", "Password",
        "Attempts used", "Attempt limit", "Attempts remaining", "Your plan",
      ]);
      await expect(page.locator("#account-profile-attempts-used")).toHaveText("1");
      await expect(page.locator("#account-profile-attempt-limit")).toHaveText(paid ? "3" : "1");
      await expect(page.locator("#account-profile-attempts-remaining")).toHaveText(paid ? "2" : "0");
      await expect(page.locator("#account-profile-password")).toHaveText("Not displayed for security");
      let previousBottom = 0;
      for (const row of await rows.all()) {
        const bounds = await row.boundingBox();
        const value = await row.locator("dd").boundingBox();
        expect(bounds.y).toBeGreaterThanOrEqual(previousBottom);
        expect(value.x + value.width).toBeCloseTo(bounds.x + bounds.width, 0);
        previousBottom = bounds.y + bounds.height;
      }
      const label = await page.locator("#plan-card dt").boundingBox();
      const plan = await page.locator("#plan-name").boundingBox();
      const action = await page.locator("#plan-action").boundingBox();
      expect(label.x + label.width).toBeLessThanOrEqual(plan.x);
      expect(action.y).toBeGreaterThan(plan.y + plan.height);
      expect(action.x + action.width).toBeCloseTo(plan.x + plan.width, 0);
      for (const selector of ["#plan-name", "#plan-action", "#plan-card dt"]) {
        expect(await page.locator(selector).evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return range.getClientRects().length;
        })).toBe(1);
      }
      await expect(page.locator("#plan-summary")).toContainText(
        paid ? "3 cumulative account attempts" : "1 cumulative account attempt",
      );
      await expect(page.locator("#account-tools > .plan-card")).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.locator("#plan-action").click();
      await expect(page.locator("#plan-packages")).toBeVisible();
      await expect(page.locator("#plan-packages-note")).toContainText("Create your case first");
      await page.locator("#plan-action").click();
      await expect(page.locator("#plan-packages")).toBeHidden();
    }
    fixture.verify();
  });
}

test.describe("Account inline rows and deletion dialog", () => {
  for (const width of [1280, 390, 320]) {
    test(`consolidated rows, unnamed case, and cancellable danger dialog at ${width}px`, async ({ page }) => {
      const fixture = await installFixtures(page, {
        authenticated: true, hasCase: false,
        extraReads: { "/api/v1/closed-cases": { cases: [{
          id: caseId, title: "Essential test case", status: "finalized",
          closed_at: closedAt, closed_reason: "stopped",
        }] } },
      });
      await page.setViewportSize({ width, height: 1000 });
      await page.goto(`${origin}/?view=account`);
      await expect(page.locator("#closed-cases-title")).toHaveText("Your case");
      await expect(page.locator("#closed-case-list")).not.toContainText("Essential test case");
      const state = await page.locator("#closed-case-list .case-tile-meta").boundingBox();
      const actions = await page.locator("#closed-case-list .closed-case-actions").boundingBox();
      expect(actions.y).toBeGreaterThan(state.y + state.height);
      expect(actions.x + actions.width).toBeCloseTo(state.x + state.width, 0);
      await expect(page.locator("#account-profile dl > div:visible > dt")).toHaveText([
        "First name", "Last name", "Email", "Password",
        "Attempts used", "Attempt limit", "Attempts remaining",
        "Your plan", "Your case",
      ]);
      await expect(page.locator("#account-tools > section:not(#google-link-section)")).toHaveCount(1);
      await expect(page.locator("#google-link-section")).toBeHidden();
      await expect(page.locator("#account-permanent-deletion")).toHaveCount(0);
      await expect(page.locator("#account-profile #closed-cases")).toBeVisible();
      expect(await page.locator("#closed-cases").evaluate((el) => getComputedStyle(el).borderRadius)).toBe("0px");
      expect(await page.locator("#account-profile dl > div").first()
        .evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("0px");
      await expect(page.locator("#account-tools > #account-delete-open")).toHaveText("Permanently delete my account");
      const profile = await page.locator("#account-profile").boundingBox();
      const deleteButton = await page.locator("#account-delete-open").boundingBox();
      expect(deleteButton.y).toBeGreaterThanOrEqual(profile.y + profile.height);
      await expect(page.locator("#account-delete-password")).toBeHidden();
      await page.locator("#account-delete-open").click();
      const dialog = page.locator("#account-delete-dialog");
      await expect(dialog).toBeVisible();
      await expect(page.locator("#account-delete-password")).toBeFocused();
      await expect(dialog.locator("button")).toHaveText(["Permanently Delete", "Cancel"]);
      const red = await page.locator("#account-delete-open").evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(await page.locator("#account-permanent-delete-submit")
        .evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(red);
      await page.locator("#account-delete-password").fill("synthetic-not-a-secret");
      await page.locator("#account-delete-cancel").click();
      await expect(dialog).toBeHidden();
      await expect(page.locator("#account-delete-open")).toBeFocused();
      await page.locator("#account-delete-open").click();
      await expect(page.locator("#account-delete-password")).toHaveValue("");
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      expect(fixture.requests.filter((r) => r.startsWith("DELETE"))).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      fixture.verify();
    });
  }

  test("active case stays in the last Account information row", async ({ page }) => {
    const fixture = await installFixtures(page, { authenticated: true });
    await page.goto(`${origin}/?view=account`);
    await expect(page.locator("#account-profile #account-active-case-section")).toBeVisible();
    await expect(page.locator("#closed-cases")).toBeHidden();
    await expect(page.locator("#account-profile dl > div:visible > dt")).toHaveText([
      "First name", "Last name", "Email", "Password",
      "Attempts used", "Attempt limit", "Attempts remaining",
      "Your plan", "Your case",
    ]);
    await expect(page.locator("#account-active-case-list")).toContainText("Active");
    await expect(page.locator("#account-active-case-list")).not.toContainText("Synthetic regression case");
    await expect(page.locator("#account-active-case-list button")).toHaveText([
      "Export data", "Close case", "Continue information gathering",
    ]);
    const state = await page.locator("#account-active-case-list .case-tile-meta").boundingBox();
    const actions = await page.locator("#account-active-case-list .closed-case-actions").boundingBox();
    expect(actions.y).toBeGreaterThan(state.y + state.height);
    fixture.verify();
  });

  test("plan loading failures remain visible in the inline row", async ({ page }) => {
    const fixture = await installFixtures(page, {
      authenticated: true, hasCase: false,
    });
    await page.route("**/api/billing/account/entitlement", route => route.fulfill({
      status: 503, contentType: "application/json", body: JSON.stringify({ detail: "Unavailable" }),
    }));
    await page.goto(`${origin}/?view=account`);
    await expect(page.locator("#plan-name")).toHaveText("Plan unavailable");
    await expect(page.locator("#plan-summary")).toBeVisible();
    await expect(page.locator("#plan-summary")).toContainText("could not be loaded");
    await expect(page.locator("#plan-action")).toBeHidden();
    fixture.verify();
  });

  test("deletion validates, blocks duplicate requests, reports failure and retries successfully", async ({ page }) => {
    let response = "failure";
    let release;
    let calls = 0;
    const pending = new Promise((resolve) => { release = resolve; });
    const fixture = await installFixtures(page, {
      authenticated: true, hasCase: false,
      mutationHandler: async (request) => {
        if (new URL(request.url()).pathname !== "/api/v1/account/permanent-deletion") return null;
        expect(request.method()).toBe("DELETE");
        expect(request.postDataJSON()).toEqual({
          confirmation: "DELETE MY ACCOUNT", password: "synthetic-password", totp_code: "123456",
        });
        calls++;
        if (response === "failure") {
          await pending;
          return { status: 503, body: { detail: "Deletion incomplete. Please retry." } };
        }
        fixture.signOut();
        return { status: 200, body: {} };
      },
    });
    await page.goto(`${origin}/?view=account`);
    await page.locator("#account-delete-open").click();
    await page.locator("#account-permanent-delete-submit").click();
    expect(calls).toBe(0);
    await page.locator("#account-delete-password").fill("synthetic-password");
    await page.locator("#account-delete-totp").fill("123456");
    await page.locator("#account-delete-confirmation").fill("incorrect");
    await page.locator("#account-permanent-delete-submit").click();
    await expect(page.locator("#account-permanent-deletion-status")).toContainText('Type "DELETE MY ACCOUNT"');
    expect(calls).toBe(0);
    await page.locator("#account-delete-confirmation").fill("DELETE MY ACCOUNT");
    try {
      await page.locator("#account-permanent-delete-submit").click();
      await expect.poll(() => calls).toBe(1);
      await expect(page.locator("#account-permanent-delete-submit")).toBeDisabled();
      await expect(page.locator("#account-delete-cancel")).toBeDisabled();
      await page.keyboard.press("Escape");
      await expect(page.locator("#account-delete-dialog")).toBeVisible();
    } finally { release(); }
    await expect(page.locator("#account-permanent-deletion-status")).toHaveText("Deletion incomplete. Please retry.");
    await expect(page.locator("#account-permanent-delete-submit")).toBeEnabled();
    response = "success";
    await page.locator("#account-permanent-delete-submit").click();
    await expect(page.locator("#account-delete-dialog")).toBeHidden();
    await expect(page.locator("#email-entry-form")).toBeVisible();
    expect(calls).toBe(2);
    fixture.verify();
  });
});

test("Account shows the signed-in email and names and labels paid entitlement Essential", async ({ page }) => {
  const fixture = await installFixtures(page, {
    authenticated: true,
    extraReads: {
      "/api/auth/account": {
        email: "essential@example.invalid",
        first_name: "Essential",
        last_name: "Tester",
        attempt_plan: "essential",
        attempts_used: 2,
        attempt_limit: 3,
        attempts_remaining: 1,
      },
      "/api/billing/account/entitlement": { status: "paid" },
    },
  });
  await page.goto(`${origin}/?view=account`);
  await expect(page.locator("#account-profile")).toBeVisible();
  await expect(page.locator("#account-profile-email")).toHaveText("essential@example.invalid");
  await expect(page.locator("#account-profile-first-name")).toHaveText("Essential");
  await expect(page.locator("#account-profile-last-name")).toHaveText("Tester");
  await expect(page.locator("#account-profile-attempts-used")).toHaveText("2");
  await expect(page.locator("#account-profile-attempt-limit")).toHaveText("3");
  await expect(page.locator("#account-profile-attempts-remaining")).toHaveText("1");
  await expect(page.locator("#plan-name")).toHaveText("Essential plan");
  await expect(page.locator("#plan-name")).not.toHaveText("Free plan");
  fixture.verify();
});

test("Account profile fields support cancel and strong-password validation", async ({ page }) => {
  const mutations = [];
  const fixture = await installFixtures(page, {
    authenticated: true,
    mutationHandler: request => {
      const path = new URL(request.url()).pathname;
      mutations.push([request.method(), path, request.postDataJSON()]);
      if (path === "/api/auth/account/names") {
        return { body: {
          email:"synthetic@example.invalid",
          first_name:"Updated", last_name:"Synthetic",
          attempt_plan:"free", attempts_used:0, attempt_limit:1, attempts_remaining:1,
        } };
      }
      if (path === "/api/auth/account/password") {
        return { body: { message:"Password updated. Sign in again." } };
      }
      return null;
    },
  });
  await page.goto(`${origin}/?view=account`);
  await expect(page.locator('[data-account-edit="first-name"]')).toBeVisible();

  await page.locator('[data-account-edit="first-name"]').click();
  await page.locator('[data-account-edit-row="first-name"] input').fill("Discarded");
  await page.locator('[data-account-edit-row="first-name"] .account-edit-cancel').click();
  await expect(page.locator("#account-profile-first-name")).toHaveText("Synthetic");

  await page.locator('[data-account-edit="first-name"]').click();
  await page.locator('[data-account-edit-row="first-name"] input').fill("Updated");
  await page.locator('[data-account-edit-row="first-name"] .account-edit-ok').click();
  await expect(page.locator("#account-profile-first-name")).toHaveText("Synthetic");

  await page.locator('[data-account-edit="password"]').click();
  await page.locator('[data-account-edit-row="password"] input').nth(0).fill("CurrentPassword123!");
  await page.locator('[data-account-edit-row="password"] input').nth(1).fill("weak");
  await page.locator('[data-account-edit-row="password"] .account-edit-ok').click();
  await expect(page.locator("#account-profile-status")).toContainText("16+ characters");

  await page.locator('[data-account-edit-row="password"] input').nth(1).fill("StrongUpdatedPassword123!");
  await page.locator('[data-account-edit-row="password"] input').nth(2).fill("DifferentPassword123!");
  await page.locator('[data-account-edit-row="password"] .account-edit-ok').click();
  await expect(page.locator("#account-profile-status")).toHaveText("The new passwords do not match.");

  await page.locator('[data-account-edit-row="password"] input').nth(2).fill("StrongUpdatedPassword123!");
  await page.locator('[data-account-edit-row="password"] .account-edit-ok').click();
  await expect(page.locator("#account-profile-status")).toHaveText("Password updated.");

  await expect(page.locator('[data-account-edit-row="email"] [data-account-edit]')).toHaveCount(0);

  expect(mutations.map(([method, path]) => `${method} ${path}`)).toEqual([
    "PATCH /api/auth/account/names",
    "POST /api/auth/account/password",
  ]);
  fixture.verify();
});

for (const path of [
  `/settlement-completion?case_id=${caseId}&asset_attempt=1`,
  `/rejection-completion?case_id=${caseId}`,
  `/case/assets?case_id=${caseId}`, `/case/files?case_id=${caseId}`,
  `/onboarding/upload?case_id=${caseId}`, `/onboarding/wizard?case_id=${caseId}`,
]) {
  test(`anonymous direct working URL returns to bare home: ${path.split("?")[0]}`, async ({ page }) => {
    const fixture = await installFixtures(page);
    await page.goto(`${origin}${path}`);
    await expect(page).toHaveURL(`${origin}/`);
    await expect(page.locator(".hero")).toBeVisible();
    expect(fixture.requests.filter(request => request.startsWith("GET /cases/"))).toEqual([]);
    await expect(page.locator("#settlement-completion-page")).toBeHidden();
    await expect(page.locator("#rejection-completion-page")).toBeHidden();
    await fixture.verify();
  });
}

test("restored working page rechecks a signed-out session before showing its saved content", async ({ page }) => {
  const fixture = await installFixtures(page, { authenticated:true, extraReads:{
    [`/cases/${caseId}/asset-mediation/1`]:{ revision:1, attempt_ordinal:1, sent:true, outcome:"accepted", completed:false },
  } });
  await page.goto(`${origin}/settlement-completion?case_id=${caseId}&asset_attempt=1`);
  await expect(page.locator("#settlement-completion-demo-content")).toBeVisible();
  fixture.signOut();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted:true })));
  await expect(page).toHaveURL(`${origin}/`);
  await expect(page.locator(".hero")).toBeVisible();
  await fixture.verify();
});

test("pending wizard creation cannot be submitted again before the case URL is confirmed", async ({ page }) => {
  let finishCreation;
  const fixture = await installFixtures(page, { authenticated:true, hasCase:false,
    mutationHandler:request => new URL(request.url()).pathname === "/cases"
      ? new Promise(resolve => { finishCreation = resolve; })
      : null,
  });
  await page.goto(`${origin}/onboarding/wizard`);
  await expect.poll(() => typeof finishCreation).toBe("function");
  await expect(page.locator("#dashboard-retry")).toBeHidden();
  await expect(page.locator("#new-case-start")).toBeHidden();
  expect(fixture.requests.filter(request => request === "POST /cases")).toHaveLength(1);
  finishCreation({ status:201, body:{ id:caseId } });
  await expect(page).toHaveURL(`${origin}/onboarding/wizard?case_id=${caseId}`);
  await expect(page.getByRole("heading", { name:"Information gathering", exact:true })).toBeVisible();
  await expect(page.locator("#wizard-case-progress-list button")).toHaveCount(1);
  await expect(page.locator("#wizard-case-progress-list button")).toHaveAttribute("aria-label", "Information gathering");
  expect(fixture.requests.filter(request => request === "POST /cases")).toHaveLength(1);
  fixture.verify();
});

test("wizard creation failure remains visible and retry goes directly to guided intake", async ({ page }) => {
  let creations = 0;
  const fixture = await installFixtures(page, { authenticated:true, hasCase:false,
    mutationHandler:request => {
      if (new URL(request.url()).pathname !== "/cases") return null;
      expect(request.postDataJSON()).toEqual({ workflow_mode:"wizard" });
      creations += 1;
      return creations === 1
        ? { status:503, body:{ detail:"Synthetic case creation unavailable." } }
        : { status:201, body:{ id:caseId } };
    },
  });
  await page.goto(`${origin}/onboarding/wizard`);
  await expect(page.locator("#dashboard-error")).toContainText("Synthetic case creation unavailable.");
  await page.locator("#dashboard-retry").click();
  await expect(page).toHaveURL(`${origin}/onboarding/wizard?case_id=${caseId}`);
  await expect(page.getByRole("heading", { name:"Information gathering", exact:true })).toBeVisible();
  await page.reload();
  expect(creations).toBe(2);
  fixture.verify();
});

test("wizard entry resumes a committed creation after response failure without creating twice", async ({ page }) => {
  let created = false;
  let creations = 0;
  const fixture = await installFixtures(page, { authenticated:true, hasCase:false,
    mutationHandler:request => {
      if (new URL(request.url()).pathname !== "/cases") return null;
      created = true; creations += 1;
      return { status:503, body:{ detail:"Synthetic creation response lost." } };
    },
  });
  await page.route("**/api/v1/dashboard/status", route => route.fulfill({ json:{ data:{
    has_cases:created, case_count:Number(created), active_case_count:Number(created),
    cases:created ? [{ id:caseId, workflow_mode:"wizard" }] : [],
  } } }));
  await page.goto(`${origin}/onboarding/wizard`);
  await expect(page.locator("#dashboard-error")).toContainText("Synthetic creation response lost.");
  await page.locator("#dashboard-retry").click();
  await expect(page).toHaveURL(`${origin}/onboarding/wizard?case_id=${caseId}`);
  await expect(page.getByRole("heading", { name:"Information gathering", exact:true })).toBeVisible();
  expect(creations).toBe(1);
  fixture.verify();
});

test("no case: login starts the guided wizard once and refresh does not create another case", async ({ page }) => {
  const fixture = await installFixtures(page, { hasCase: false });
  await signIn(page);
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await expect(page).toHaveURL(`${origin}/onboarding/wizard?case_id=${caseId}`);
    await expect(page.getByRole("heading", { name:"Information gathering", exact:true })).toBeVisible();
    await expect(page.locator("#wizard-case-progress-list button")).toHaveCount(1);
    await expect(page.locator("#wizard-case-progress-list button")).toHaveAttribute("aria-label", "Information gathering");
    await expect(page.locator("#case-create-page, #case-create-dialog, #start-path-page")).toHaveCount(0);
    expect(await page.locator("dialog:modal").count()).toBe(0);
    await expect(page.locator("#settlement-planner")).toBeHidden();
  }
  expect(fixture.requests.filter(request => request === "POST /cases")).toHaveLength(1);
  fixture.verify();
});

for (const query of ["start_path=1", `start_path=1&case_id=${caseId}&local_draft=1`]) {
  test(`legacy start link opens the wizard without a chooser or data reset: ${query}`, async ({ page }) => {
    const fixture = await installFixtures(page, { authenticated:true, mode:"upload" });
    await page.goto(`${origin}/?${query}`);
    await expect(page).toHaveURL(`${origin}/onboarding/wizard?${query.includes("local_draft") ? `case_id=${caseId}&local_draft=1` : `case_id=${caseId}`}`);
    await expect(page.getByRole("heading", { name:"Information gathering", exact:true })).toBeVisible();
    await expect(page.locator("#start-path-page, #case-create-page, #mode-discard-dialog")).toHaveCount(0);
    expect(fixture.requests.filter(request => request.startsWith("POST") || request.startsWith("DELETE")))
      .toEqual([`POST /cases/${caseId}/workspace-entry`]);
    fixture.verify();
  });
}

for (const [label, mode, intake] of [
  ["no preparation mode", null, {}],
  ["documents preparation", "upload", {}],
  ["incomplete wizard", "wizard", { filed: "", role: "" }],
  ["unfiled wizard", "wizard", { filed: "no", role: "" }],
  ["complete wizard", "wizard", { filed: "yes", role: "petitioner" }],
]) {
  test(`active case (${label}): proposal planning remains opt-in`, async ({ page }) => {
    const fixture = await installFixtures(page, { mode, intake });
    await signIn(page);
    for (const reload of [false, true]) {
      if (reload) await page.reload();
      await expect(page.locator("#settlement-planner")).toBeHidden();
      await expect(page.locator("#case-create-page")).toBeHidden();
      await expect(page).toHaveURL(`${origin}/onboarding/wizard?case_id=${caseId}`);
      await expect(page.locator("#preparation-view")).toBeVisible();
      await expect(page.locator("#open-proposal-workspace")).toBeHidden();
    }
    expect(fixture.requests.filter((path) => path.startsWith("POST") && path.endsWith("/wizard-attempt"))).toEqual([]);
    expect(fixture.requests.filter((path) => /settlement-planning|profile-facts|wizard-attempt/.test(path))).toEqual([]);
    fixture.verify();
  });
}

test("failed dashboard after login stays an explicit error, not a start or attempt", async ({ page }) => {
  const fixture = await installFixtures(page, { dashboardStatus: 503 });
  await signIn(page);
  await expect(page.locator("#dashboard-error")).toBeVisible();
  await expect(page.locator("#dashboard-error")).toContainText("Regression service unavailable.");
  await expect(page.locator("#case-create-page")).toBeHidden();
  await expect(page.locator("#settlement-planner")).toBeHidden();
  fixture.verify();
});

test("expired session does not show cached case information on refresh", async ({ page }) => {
  const fixture = await installFixtures(page, { authenticated: true, mode: "upload" });
  await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}`);
  await expect(page.locator("#wizard-draft-fields")).toBeEnabled();
  await expect(page.locator("#account-dashboard")).toBeHidden();
  fixture.signOut();
  await page.reload();
  await expect(page.locator("#account-dashboard")).toBeHidden();
  await expect(page.locator("#login-entry")).toBeVisible();
  await page.locator("#login-entry").click();
  await expect(page.locator("#email-entry-form")).toBeVisible();
  await expect(page.locator("#login-form")).toBeHidden();
  await expect(page.locator("#case-create-page")).toBeHidden();
  fixture.verify();
});

async function installDocumentsFixtures(page, offer, { startCase = false, creationStatuses = [200], creationGate = null } = {}) {
  const state = { ...offer };
  let hasCase = !startCase;
  const unexpected = [];
  const creations = [];
  const puts = [];
  const scriptErrors = [];
  page.on("pageerror", (error) => scriptErrors.push(error.message));
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) {
      await route.abort("blockedbyclient");
      return;
    }
    if (request.isNavigationRequest()) {
      await route.fulfill({ contentType: "text/html", body: html });
      return;
    }
    const path = url.pathname;
    let body;
    if (startCase && path === "/cases" && request.method() === "POST") {
      creations.push(JSON.parse(request.postData() || "{}"));
      if (creationGate) await creationGate;
      const status = creationStatuses[Math.min(creations.length - 1, creationStatuses.length - 1)];
      if (status === 200) hasCase = true;
      await route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(status === 200 ? { id: caseId } : { detail: "Case creation unavailable. Please retry." }),
      });
      return;
    } else if (path === `/cases/${caseId}/existing-offer` && request.method() === "PUT") {
      const sent = JSON.parse(request.postData() || "{}");
      puts.push(sent);
      Object.assign(state, {
        exists: sent.exists,
        notes: sent.notes,
        document_ids: sent.document_ids || [],
      });
      body = state;
    } else if (request.method() !== "GET") {
      unexpected.push(`${request.method()} ${path}`);
      await route.abort("blockedbyclient");
      return;
    } else if (path === `/cases/${caseId}/existing-offer`) {
      body = state;
    } else {
      const fixtures = {
        [`/cases/${caseId}/workspace`]: workspace,
        "/api/auth/providers": { google: false },
        "/api/v1/closed-cases": { cases: [] },
        "/api/v1/support/config": { contact_url: null },
        "/api/billing/packages": { packages: [] },
        "/api/billing/account/entitlement": { status: "free" },
        "/api/v1/dashboard/status": {
          data: {
            has_cases: hasCase,
            case_count: hasCase ? 1 : 0,
            active_case_count: hasCase ? 1 : 0,
            cases: hasCase ? [{ id: caseId, title: "Synthetic documents case", workflow_mode: "upload" }] : [],
          },
        },
      };
      if (path.startsWith("/api/v1/materials/config")) {
        body = {
          import_enabled: true,
          max_upload_bytes: 2097152,
          supported_extensions: [".pdf", ".docx"],
          max_attachments: 20,
          attachment_count: 0,
          max_pdf_pages: 200,
        };
      } else if (Object.hasOwn(fixtures, path)) {
        body = fixtures[path];
      } else {
        unexpected.push(`${request.method()} ${path}`);
        await route.abort("blockedbyclient");
        return;
      }
    }
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
  return {
    puts,
    creations,
    verify: () => {
      expect(unexpected, "Unexpected API requests must not be silently mocked").toEqual([]);
      expect(scriptErrors, "Full application script must execute without errors").toEqual([]);
    },
  };
}

const noOffer = { exists: null, notes: null, document_ids: [], documents: [], assets: [], asset_terms: [] };

for (const { plan, limit } of [
  { plan:"free", limit:1 }, { plan:"essential", limit:3 }, { plan:"pro", limit:10 },
]) {
  test(`unfinished ${plan} wizard shows only information gathering`, async ({ page }) => {
    const fixture = await installFixtures(page, { authenticated:true, mode:"wizard",
      extraReads:{ "/api/billing/account/entitlement":{ status:"free", plan, attempt_limit:limit } },
    });
    await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}`);
    const progress = page.locator("#wizard-case-progress-list");
    await expect(progress.locator("button")).toHaveCount(1);
    await expect(progress.getByRole("button", { name:"Information gathering", exact:true })).toHaveAttribute("aria-current", "step");
    await expect(progress.locator("button[data-ordinal]")).toHaveCount(0);
    await page.reload();
    await expect(progress.locator("button")).toHaveCount(1);
    fixture.verify();
  });
}

test("wizard retains existing attempt navigation without a completion marker", async ({ page }) => {
  const savedWorkspace = { ...workspace,
    case:{ ...workspace.case, metadata_json:{ workflow_mode:"wizard" } },
    attempts:[1, 2].map(ordinal => ({ ordinal, frozen:true, profile:{ ...workspace.case } })),
  };
  const fixture = await installFixtures(page, { authenticated:true, mode:"wizard",
    extraReads:{ [`/cases/${caseId}/workspace`]:savedWorkspace,
      "/api/billing/account/entitlement":{ status:"free", plan:"pro", attempt_limit:10 } },
  });
  await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}`);
  const progress = page.locator("#wizard-case-progress-list");
  await expect(progress.getByRole("button", { name:"Information gathering", exact:true })).toHaveAttribute("aria-current", "step");
  const attempts = progress.locator("button[data-ordinal]");
  await expect(attempts).toHaveCount(2);
  await expect(attempts.nth(0)).toBeEnabled();
  await expect(attempts.nth(1)).toBeEnabled();
  fixture.verify();
});

for (const { plan, limit } of [
  { plan:"free", limit:1 }, { plan:"essential", limit:3 }, { plan:"pro", limit:10 },
]) {
  for (const path of ["/onboarding/wizard", "/case/assets", "/case/files"]) {
    test(`${plan} case shows no future attempts on ${path}`, async ({ page }) => {
      const saved = { ...workspace, case:{ ...workspace.case,
        metadata_json:{ workflow_mode:"wizard", wizard_completed:true } } };
      const fixture = await installFixtures(page, { authenticated:true, mode:"wizard",
        extraReads:{ "/api/billing/account/entitlement":{ status:"free", plan, attempt_limit:limit },
          [`/cases/${caseId}/workspace`]:saved },
      });
      await page.goto(`${origin}${path}?case_id=${caseId}`);
      const progress = page.locator(path === "/onboarding/wizard" ? "#wizard-case-progress-list" : "#demo-attempt-progress-list");
      const attempts = progress.locator("button[data-ordinal]");
      await expect(attempts).toHaveCount(1);
      await expect(attempts.first()).toHaveAttribute("data-ordinal", "1");
      await expect(progress.locator('[data-state="future"]')).toHaveCount(0);
      await page.reload();
      await expect(attempts).toHaveCount(1);
      fixture.verify();
    });
  }
}

for (const { ordinal, expected } of [
  { ordinal:3, expected:[1, 2, 3] },
  { ordinal:10, expected:[1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
  { ordinal:11, expected:[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
]) {
  test(`Pro timeline preserves saved attempts through ${ordinal} without extra placeholders`, async ({ page }) => {
    const attempts = Array.from({ length:ordinal }, (_, index) => ({
      ordinal:index + 1, frozen:index + 1 !== ordinal, profile:{ ...workspace.case },
    }));
    const fixture = await installFixtures(page, { authenticated:true, extraReads:{
      "/api/billing/account/entitlement":{ status:"free", plan:"pro", attempt_limit:10 },
      [`/cases/${caseId}/workspace`]:{ ...workspace, attempts },
    } });
    await page.goto(`${origin}/case/assets?case_id=${caseId}`);
    const buttons = page.locator("#demo-attempt-progress-list button[data-ordinal]");
    await expect(buttons).toHaveCount(expected.length);
    expect(await buttons.evaluateAll(elements => elements.map(element => Number(element.dataset.ordinal)))).toEqual(expected);
    await expect(page.locator('#demo-attempt-progress-list [data-state="future"]')).toHaveCount(0);
    if (ordinal > 1) {
      await buttons.first().click();
      await expect(page).toHaveURL(new RegExp(`attempt=1$`));
      await expect(buttons).toHaveCount(expected.length);
    }
    fixture.verify();
  });
}

test("current attempt comparison links to editable information gathering", async ({ page }) => {
  const fixture = await installFixtures(page, {
    authenticated:true, mode:"wizard",
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, case:{ ...workspace.case,
      metadata_json:{ workflow_mode:"wizard", wizard_completed:true } },
      asset_overview:{ revision:0, overview:{ snapshots:[{ date:"2026-01-01",
        balances:[{ category:"Cash and savings", you_cents:10000, other_cents:0 }] }], milestones:[] } } } },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const hint = page.locator("#asset-intake-help-case");
  await expect(hint).toBeVisible();
  await expect(hint).toContainText("your changes will automatically be reflected here");
  const link = hint.getByRole("link", { name:"information gathering step" });
  await expect(link).toHaveAttribute("href", `/onboarding/wizard?case_id=${caseId}`);
  await page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first().click();
  await link.click();
  await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}`);
  await expect(page.locator("#demo-attempt-progress-status")).toContainText("Save or cancel your asset edits");
  await page.locator("#asset-edit-cancel-case").click();
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height:900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await link.click();
  await expect(page).toHaveURL(`${origin}/onboarding/wizard?case_id=${caseId}`);
  await expect(page.locator("#wizard-draft-fields")).toBeEnabled();
  fixture.verify();
});

for (const state of ["frozen", "historical", "closed", "upload", "accepted"]) {
  test(`comparison intake guidance respects ${state} case state`, async ({ page }) => {
    const frozen = state === "frozen";
    const saved = { ...workspace, case:{ ...workspace.case,
      status:state === "accepted" ? "finalized" : "draft",
      closed_at:state === "closed" ? closedAt : null,
      attempts_locked_at:frozen || state === "closed" ? closedAt : null,
      metadata_json:{ workflow_mode:state === "upload" ? "upload" : "wizard", wizard_completed:true },
    }, attempts:[1, 2].map(ordinal => ({ ordinal, frozen:ordinal === 1 || frozen,
      profile:{ metadata:{ asset_overview:workspace.asset_overview } } })),
      accepted_offer_url:frozen || state === "accepted" ? `/settlement-completion?case_id=${caseId}` : null,
    };
    const fixture = await installFixtures(page, {
      authenticated:true, mode:"wizard", extraReads:{ [`/cases/${caseId}/workspace`]:saved },
    });
    await page.goto(`${origin}/case/assets?case_id=${caseId}${state === "historical" ? "&attempt=1" : "&attempt=2"}`);
    await expect(page.locator("#case-assets-view")).toBeVisible();
    if (state === "upload") {
      await expect(page.locator("#asset-intake-help-case")).toBeVisible();
      await expect(page.locator("#asset-intake-help-case a")).toHaveAttribute("href", `/onboarding/wizard?case_id=${caseId}`);
    } else {
      await expect(page.locator("#asset-intake-help-case")).toBeHidden();
    }
    const frozenHelp = page.locator("#asset-intake-frozen-help-case");
    if (frozen) {
      await expect(frozenHelp).toBeVisible();
      await expect(frozenHelp).toContainText("this saved attempt remains read-only");
      await frozenHelp.getByRole("link", { name:"information gathering step" }).click();
      await expect(page).toHaveURL(`${origin}/onboarding/wizard?case_id=${caseId}`);
      await expect(page.locator("#wizard-draft-fields")).toBeEnabled();
    } else {
      await expect(frozenHelp).toBeHidden();
    }
    fixture.verify();
  });
}

test("real case navigation uses saved assets without file management or fictional figures", async ({ page }) => {
  const fixture = await installFixtures(page, {
    authenticated: true, mode: "wizard",
    mutationHandler:request => new URL(request.url()).pathname === `/cases/${caseId}/wizard-intake`
      ? { body:{ revision:request.postDataJSON().expected_revision + 1, draft:request.postDataJSON().draft } }
      : null,
    extraReads: {
      [`/cases/${caseId}/workspace`]: {
        ...workspace,
        case: {
          ...workspace.case,
          property_assets: [{ name: "<Saved property>", title_status: "individual", acquisition_date: "2019-02-03" }],
          asset_liability_inventory: { loans: { car: 7500 } },
        },
        intake: {
          dates: { marriage: { date: "2020-04-05" } },
          finances: [
            { kind: "asset", description: "Saved retirement balance", amount: "1234.56", owners: "User" },
            { kind: "debt", description: "Unknown loan", amount: null },
          ],
        },
        documents: [{ id: caseId, extension: "pdf", size_bytes: 1024, created_at: "2026-01-01T00:00:00Z" }],
      },
    },
  });
  await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}`);
  await expect(page.getByRole("navigation", { name: "Case navigation", exact: true })).toBeVisible();
  await expect(page.locator("#wizard-file-management-link")).toHaveCount(0);
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  await expect(page.getByRole("navigation", { name: "Case navigation", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "1st Attempt, current", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "1st Attempt, current", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "2nd Attempt, future", exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}`);
  await expect(page.locator("#case-assets-view")).toBeVisible();
  await expect(page.locator("#asset-table-rows-case")).toContainText("$0");
  await expect(page.locator("#case-assets-rows, #case-assets-context, #case-information-link")).toHaveCount(0);
  await expect(page.locator("#case-assets-view")).not.toContainText("$1,234.56");
  await expect(page.locator("#demo-attempt-progress-status")).toHaveText("1st Attempt is current.");
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height:900 });
    const [active, attempt] = await Promise.all([
      page.locator("#demo-current-case-status").boundingBox(),
      page.locator("#demo-attempt-progress-status").boundingBox(),
    ]);
    expect(attempt.x).toBeCloseTo(active.x);
    expect(attempt.y - (active.y + active.height)).toBeGreaterThanOrEqual(0);
    expect(attempt.y - (active.y + active.height)).toBeLessThan(8);
  }
  await expect(page.locator("#asset-analysis-view")).toBeHidden();
  await expect(page.getByRole("link", { name: "Asset Overview", exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.locator("#asset-table-rows-case")).toContainText("$0");
  await expect(page.getByRole("link", { name: "Case file management", exact: true })).toHaveCount(0);
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  fixture.verify();
});

for (const width of [1280, 768, 390]) {
  test(`wizard and attempt card widths and alignment match at ${width}px`, async ({ page }) => {
    const fixture = await installFixtures(page, { authenticated:true, mode:"wizard" });
    await page.setViewportSize({ width, height:900 });
    await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}`);
    await expect(page.locator("#wizard-case-navigation")).toBeVisible();
    const wizard = await page.locator("#wizard-demo .wizard-shell").boundingBox();
    const wizardTopbar = await page.locator(".topbar").boundingBox();
    const wizardDividerGap = await page.evaluate(() => {
      const nav = document.querySelector("#wizard-case-navigation").getBoundingClientRect();
      const eyebrow = document.querySelector("#wizard-demo .eyebrow").getBoundingClientRect();
      return eyebrow.top - nav.bottom;
    });
    const wizardNavigationHeight = await page.locator("#wizard-case-navigation").evaluate(element =>
      element.getBoundingClientRect().height
    );
    const wizardPadding = await page.locator("#wizard-demo .wizard-shell").evaluate(() => {
      const style = getComputedStyle(document.querySelector("#wizard-demo .wizard-shell"));
      return [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft];
    });
    await page.goto(`${origin}/case/assets?case_id=${caseId}`);
    await expect(page.locator("#case-assets-view")).toBeVisible();
    const attempt = await page.locator("#account-dashboard > .dashboard-panel").boundingBox();
    const attemptTopbar = await page.locator(".topbar").boundingBox();
    const attemptNavigationHeight = await page.locator("#demo-case-navigation").evaluate(element =>
      element.getBoundingClientRect().height
    );
    const attemptDividerGap = await page.evaluate(() => {
      const nav = document.querySelector("#demo-case-navigation").getBoundingClientRect();
      const eyebrow = document.querySelector("#case-asset-layout .eyebrow").getBoundingClientRect();
      return eyebrow.top - nav.bottom;
    });
    expect(Math.abs(wizard.width - attempt.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(wizard.x - attempt.x)).toBeLessThanOrEqual(1);
    expect(Math.abs((wizard.y - wizardTopbar.y - wizardTopbar.height)
      - (attempt.y - attemptTopbar.y - attemptTopbar.height))).toBeLessThanOrEqual(1);
    expect(Math.abs(wizardDividerGap - attemptDividerGap)).toBeLessThanOrEqual(1);
    expect(Math.abs(wizardNavigationHeight - attemptNavigationHeight)).toBeLessThanOrEqual(1);
    const attemptPreparationGap = await page.evaluate(() => {
      const preparation = document.querySelector("#preparation-view");
      const assets = document.querySelector("#case-assets-view");
      const analysis = assets?.querySelector(":scope > .asset-analysis");
      return {
        preparationPaddingTop: getComputedStyle(preparation).paddingTop,
        assetsMarginTop: getComputedStyle(assets).marginTop,
        analysisMarginTop: getComputedStyle(analysis).marginTop,
      };
    });
    expect(attemptPreparationGap).toEqual({
      preparationPaddingTop: "0px",
      assetsMarginTop: "0px",
      analysisMarginTop: "0px",
    });
    const attemptPadding = await page.locator("#account-dashboard > .dashboard-panel").evaluate(() => {
      const style = getComputedStyle(document.querySelector("#account-dashboard > .dashboard-panel"));
      return [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft];
    });
    expect(attemptPadding).toEqual(wizardPadding);
    await expect(page.locator("#demo-attempt-progress .demo-attempt-circle").first()).toHaveCSS("width", "38px");
    await expect(page.locator("#demo-attempt-progress .demo-attempt-circle").first()).toHaveCSS("height", "38px");
    fixture.verify();
  });
}

test("saved attempt resumes at Asset Overview after login even without a saved starting mode", async ({ page }) => {
  const fixture = await installFixtures(page, { workspaceStarted: true });
  await signIn(page);
  await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}`);
  await expect(page.locator("#case-assets-view")).toBeVisible();
  fixture.verify();
});

test("petition names identify asset owners and selecting your role replaces unknown allocations without reanalysis", async ({ page }) => {
  const source = { document_id:caseId, source_sha256:"b".repeat(64), petitioner:"MORGAN CASE",
    respondent:"TAYLOR M. EXAMPLE", source_quote:"Petitioner:\nMORGAN CASE\nAnd Respondent:\nTAYLOR M. EXAMPLE",
    source_page_number:null };
  const assets = documentAssetRows();
  assets[0].ownership = "Buyer / Proposed Insured: Morgan Case";
  assets[0].party_match = { role:"petitioner", name:"MORGAN CASE", sources:[source] };
  assets[1].ownership = "Borrower: Taylor Example";
  assets[1].party_match = { role:"respondent", name:"TAYLOR M. EXAMPLE", sources:[source] };
  const overview = { revision:1, overview:{ snapshots:[], milestones:[], document_assets:assets },
    party_context:{ your_role:null, petitioner:source.petitioner, respondent:source.respondent,
      sources:[source], conflict:false } };
  let saves = 0;
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:overview } },
    mutationHandler:request => {
      if (!request.url().endsWith("/asset-overview")) return null;
      const payload = request.postDataJSON();
      expect(payload.your_role).toBe("respondent");
      expect(payload.expected_revision).toBe(overview.revision);
      overview.revision += 1;
      overview.party_context.your_role = "respondent";
      assets[0].you_cents = 0; assets[0].other_cents = 50000000;
      assets[1].you_cents = -35000000; assets[1].other_cents = 0;
      saves += 1;
      return { body:overview };
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const home = page.locator("#asset-table-rows-case tr").first();
  await expect(page.locator("#case-party-names")).toContainText("Petitioner: MORGAN CASE");
  await expect(home.locator("td").first()).toHaveText("$0");
  await page.locator("#case-party-role").selectOption("respondent");
  await expect(home.locator("td").first()).toHaveText("$0");
  await expect(home.locator("td").nth(1)).toHaveText("$500,000");
  await expect(home.locator("details, .document-asset-description")).toHaveCount(0);
  await expect(page.locator("#asset-table-total-case")).toContainText("$0");
  await page.reload();
  await expect(page.locator("#case-party-role")).toHaveValue("respondent");
  await expect(home.locator("td").nth(1)).toHaveText("$500,000");
  expect(saves).toBe(1);
  fixture.verify();
});

test("consolidated document assets count the price once without row annotations", async ({ page }) => {
  const assets = documentAssetRows();
  const home = assets[0];
  home.sources[0].asset.as_of_date = "2025-01-01";
  home.sources.push({ document_id:"00000000-0000-4000-8000-000000000033",
    source_sha256:"b".repeat(64), asset:{ ...structuredClone(home.sources[0].asset),
      identity:"100 Fictional Ln", as_of_date:"2025-02-01",
      ownership:"Buyer: Morgan Case", evidence:[{
        field:"ownership", source_quote:"Buyer: Morgan Case", source_page_number:3,
      }] } });
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace,
      asset_overview:{ revision:1, overview:{ snapshots:[], milestones:[], document_assets:assets } } } },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const rows = page.locator("#asset-table-rows-case tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.first().locator("td").nth(2)).toHaveText("$500,000");
  await expect(rows.first().locator("details, .document-asset-description")).toHaveCount(0);
  fixture.verify();
});

test("document assets have clean comparison rows and editable values that survive retry and reload", async ({ page }) => {
  const overview = { revision:1, overview:{ snapshots:[], milestones:[],
    document_assets:documentAssetRows() } };
  let failed = false;
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:overview } },
    mutationHandler:request => {
      if (!request.url().endsWith("/asset-overview")) return null;
      const payload = request.postDataJSON();
      expect(payload.expected_revision).toBe(overview.revision);
      if (!failed) { failed = true; return { status:503, body:{ detail:"Synthetic asset save failed." } }; }
      Object.assign(overview, { revision:overview.revision + 1, overview:payload.overview });
      return { body:overview };
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const rows = page.locator("#asset-table-rows-case");
  await expect(rows.locator("tr")).toHaveCount(2);
  const home = rows.locator("tr").first(), mortgage = rows.locator("tr").last();
  await expect(home.locator("td").nth(2)).toHaveText("$500,000");
  await expect(mortgage.locator("td").nth(2)).toHaveText("-$350,000");
  await expect(page.locator("#asset-table-total-case")).toContainText("$0");
  await expect(home.locator("details, .document-asset-description")).toHaveCount(0);
  await page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first().click();
  await home.getByLabel("Fictional home — Acquisition / transaction date, if known", { exact:true }).fill("2026-03-01");
  await home.getByLabel("Fictional home — Names on title or account", { exact:true }).selectOption("Someone else");
  await home.getByLabel("Fictional home — Estimated value (USD)", { exact:true }).fill("500000.13");
  await home.getByLabel("Fictional home — You", { exact:true }).fill("250000.06");
  await home.getByLabel("Fictional home — Other party", { exact:true }).fill("250000.07");
  await page.locator("#asset-edit-save-case").click();
  await expect(page.locator("#asset-edit-error-case")).toHaveText("Synthetic asset save failed.");
  await expect(home.getByLabel("Fictional home — Names on title or account", { exact:true })).toHaveValue("Someone else");
  await page.locator("#asset-edit-save-case").click();
  await expect(page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first()).toBeVisible();
  expect(overview.overview.snapshots).toEqual([]);
  expect(overview.overview.document_assets[0].amount_cents).toBe(50000000);
  expect(Object.values(overview.overview.document_assets[0].comparison_values))
    .toContainEqual({ amount_cents:50000013, you_cents:25000006, other_cents:25000007 });
  expect(overview.overview.document_assets[0].sources[0].asset.amount_cents).toBe(50000000);
  await page.reload();
  await expect(home.locator("td").nth(2)).toHaveText("$500,000.13");
  await expect(home.locator("details, .document-asset-description")).toHaveCount(0);
  expect(overview.overview.document_assets[0].ownership).toBe("Someone else");
  fixture.verify();
});

function manualIntakeAssetRows() {
  const base = { ...documentAssetRows()[0], asset_type:"other", amount_basis:"estimate",
    holding_status:"unknown", sources:[], evidence:[], user_edited:true, intake_baseline:true,
    party_match:null, you_cents:null, other_cents:null, acquisition_date:null,
    transaction_date:null, ownership:"Petitioner" };
  return [
    { ...base, id:"00000000-0000-4000-8000-000000000081", finance_id:"savings",
      kind:"asset", identity:"savings", name:"Manual savings", category:"", description:"Manual savings",
      amount_cents:12345, as_of_date:"2024-01-01" },
    { ...base, id:"00000000-0000-4000-8000-000000000082", finance_id:"loan",
      kind:"liability", identity:"loan", name:"Manual loan", category:"", description:"Manual loan",
      amount_cents:5000, as_of_date:"2024-06-01" },
  ];
}

test("comparison amount edits affect only the selected date and survive reload", async ({ page }) => {
  const asset = { ...manualIntakeAssetRows()[0], you_cents:12345, other_cents:0 };
  const overview = { revision:1, overview:{ snapshots:[], document_assets:[], intake_assets:[asset],
    milestones:[{ label:"Before acquisition", date:"2023-01-01" },
      { label:"Middle", date:"2025-01-01" }, { label:"Latest", date:"2026-01-01" }] } };
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:overview } },
    mutationHandler:request => {
      if (!request.url().endsWith("/asset-overview")) return null;
      const payload = request.postDataJSON();
      Object.assign(overview, { revision:overview.revision + 1, overview:payload.overview });
      return { body:overview };
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const selector = page.locator("#asset-milestone-selector-case");
  const row = page.locator("#asset-table-rows-case tr").filter({ hasText:"Manual savings" });
  await selector.selectOption("2023-01-01");
  await expect(row).toHaveCount(0);
  await selector.selectOption("2025-01-01");
  await expect(row.locator("td").nth(2)).toHaveText("$123.45");
  await row.getByRole("button", { name:"Edit values" }).click();
  await row.getByLabel("Manual savings — Estimated value (USD)", { exact:true }).fill("80");
  await row.getByRole("button", { name:"Save changes" }).click();
  await expect(row.locator("td").nth(2)).toHaveText("$80");
  await expect(page.locator("#asset-table-total-case")).toContainText("$80");
  await expect(page.locator('#asset-chart-lines-case [data-chart-series="combined"][aria-label="Combined: $80 on 2025-01-01"]')).toHaveCount(1);
  await selector.selectOption("2026-01-01");
  await expect(row.locator("td").nth(2)).toHaveText("$123.45");
  await expect(page.locator("#asset-table-total-case")).toContainText("$123.45");
  await page.reload();
  await selector.selectOption("2025-01-01");
  await expect(row.locator("td").nth(2)).toHaveText("$80");
  await selector.selectOption("2026-01-01");
  await expect(row.locator("td").nth(2)).toHaveText("$123.45");
  fixture.verify();
});

test("document asset amount edits do not change another date", async ({ page }) => {
  const asset = documentAssetRows()[0];
  asset.as_of_date = "2024-01-01";
  asset.sources[0].asset.as_of_date = "2024-01-01";
  const overview = { revision:1, overview:{ snapshots:[], document_assets:[asset], intake_assets:[],
    milestones:[{ label:"Middle", date:"2025-01-01" }, { label:"Latest", date:"2026-01-01" }] } };
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:overview } },
    mutationHandler:request => {
      if (!request.url().endsWith("/asset-overview")) return null;
      Object.assign(overview, { revision:overview.revision + 1, overview:request.postDataJSON().overview });
      return { body:overview };
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const selector = page.locator("#asset-milestone-selector-case");
  const row = page.locator("#asset-table-rows-case tr").filter({ hasText:"Fictional home" });
  await selector.selectOption("2025-01-01");
  await row.getByRole("button", { name:"Edit values" }).click();
  await row.getByLabel("Fictional home — Estimated value (USD)", { exact:true }).fill("400000");
  await row.getByRole("button", { name:"Save changes" }).click();
  await expect(row.locator("td").nth(2)).toHaveText("$400,000");
  await selector.selectOption("2026-01-01");
  await expect(row.locator("td").nth(2)).toHaveText("$500,000");
  await page.reload();
  await selector.selectOption("2025-01-01");
  await expect(row.locator("td").nth(2)).toHaveText("$400,000");
  fixture.verify();
});

test("category comparison edits do not carry to a later date", async ({ page }) => {
  const overview = { revision:1, overview:{
    snapshots:[{ date:"2024-01-01", balances:[{ category:"Home equity", you_cents:10000, other_cents:0 }] }],
    milestones:[{ label:"Middle", date:"2025-01-01" }, { label:"Latest", date:"2026-01-01" }],
  } };
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:overview } },
    mutationHandler:request => {
      if (!request.url().endsWith("/asset-overview")) return null;
      Object.assign(overview, { revision:overview.revision + 1, overview:request.postDataJSON().overview });
      return { body:overview };
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const selector = page.locator("#asset-milestone-selector-case");
  const row = page.locator("#asset-table-rows-case tr").filter({ hasText:"Home equity" });
  await selector.selectOption("2025-01-01");
  await row.getByRole("button", { name:"Edit values" }).click();
  await row.getByLabel("Home equity — Estimated value (USD)", { exact:true }).fill("80");
  await row.getByRole("button", { name:"Save changes" }).click();
  await expect(row.locator("td").nth(2)).toHaveText("$80");
  await selector.selectOption("2026-01-01");
  await expect(row.locator("td").nth(2)).toHaveText("$100");
  await page.reload();
  await selector.selectOption("2025-01-01");
  await expect(row.locator("td").nth(2)).toHaveText("$80");
  fixture.verify();
});

for (const missingUuid of [false, true]) {
  test(`comparison saves ${missingUuid ? "without randomUUID" : "an amount-only intake row"}`, async ({ page }) => {
    if (missingUuid) await page.addInitScript(() => {
      Object.defineProperty(globalThis.crypto, "randomUUID", { value:undefined });
    });
    const asset = { ...manualIntakeAssetRows()[0],
      ...(missingUuid ? {} : { name:"Asset 1", category:"", description:"" }),
      you_cents:12345, other_cents:0,
    };
    const overview = { revision:1, overview:{ snapshots:[], document_assets:[], intake_assets:[asset],
      milestones:[{ label:"Petition filing", date:"2026-01-01", intake_key:"petition" }] } };
    const fixture = await installFixtures(page, { authenticated:true,
      extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:overview } },
      mutationHandler:request => {
        if (!request.url().endsWith("/asset-overview")) return null;
        const payload = request.postDataJSON();
        const [baseline] = payload.overview.intake_assets;
        expect(payload.overview.intake_assets).toHaveLength(1);
        expect(baseline).toMatchObject({ ...asset, comparison_values:{
          "2026-01-01":{ amount_cents:20000, you_cents:20000, other_cents:0 },
        } });
        Object.assign(overview, { revision:overview.revision + 1, overview:payload.overview });
        return { body:overview };
      },
    });
    await page.goto(`${origin}/case/assets?case_id=${caseId}`);
    const row = page.locator("#asset-table-rows-case > tr").first();
    await row.getByRole("button", { name:"Edit values" }).click();
    await row.getByLabel(`${asset.name} — Estimated value (USD)`, { exact:true }).fill("200");
    await row.getByRole("button", { name:"Save changes" }).click();
    await expect(page.locator("#asset-edit-status-case")).toHaveText("Changes saved.");
    await expect(row.locator("td").nth(2)).toHaveText("$200");
    await page.reload();
    await expect(row.locator("td").nth(2)).toHaveText("$200");
    fixture.verify();
  });
}

test("comparison row actions edit, retry and cancel one asset without saving other rows", async ({ page }) => {
  const assets = manualIntakeAssetRows();
  Object.assign(assets[0], { you_cents:12345, other_cents:0 });
  Object.assign(assets[1], { you_cents:-5000, other_cents:0 });
  const original = structuredClone(assets);
  const overview = { revision:1, overview:{ snapshots:[], document_assets:[], intake_assets:assets,
    milestones:[{ label:"Petition filing", date:"2026-01-01", intake_key:"petition" }] } };
  let saves = 0;
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:overview } },
    mutationHandler:request => {
      if (!request.url().endsWith("/asset-overview")) return null;
      saves += 1;
      if (saves === 1) return { status:503, body:{ detail:"Synthetic row save failed." } };
      const payload = request.postDataJSON();
      expect(payload.overview.intake_assets).toHaveLength(3);
      expect(payload.overview.intake_assets[0]).toMatchObject({ ...original[0], comparison_values:{
        "2026-01-01":{ amount_cents:20000, you_cents:20000, other_cents:0 },
      } });
      expect(payload.overview.intake_assets[1]).toEqual(original[1]);
      expect(payload.overview.intake_assets[2]).toMatchObject({
        finance_id:"savings", description:"Edited savings", amount_cents:12345,
      });
      Object.assign(overview, { revision:overview.revision + 1, overview:payload.overview });
      return { body:overview };
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const table = page.locator("#asset-year-panel-case table");
  await expect(table.locator("thead th")).toHaveText(["Asset or liability", "You", "Other party", "Combined", "Actions"]);
  await expect(page.locator("#case-asset-layout .asset-table-actions, #asset-edit-start-case")).toHaveCount(0);
  const rows = page.locator("#asset-table-rows-case > tr");
  await expect(rows).toHaveCount(2);
  for (const row of await rows.all()) {
    await expect(row.locator("td").last().getByRole("button", { name:"Edit values", exact:true })).toBeVisible();
  }
  await rows.first().getByRole("button", { name:"Edit values", exact:true }).click();
  await expect(table.locator(".document-asset-editor")).toHaveCount(1);
  const background = row => row.locator("th").evaluate(cell => getComputedStyle(cell).backgroundColor);
  expect(await background(rows.first())).not.toBe(await background(rows.last()));
  await expect(rows.last().locator("input, select, textarea")).toHaveCount(0);
  await expect(rows.last().getByRole("button", { name:"Edit values", exact:true })).toBeDisabled();
  await rows.first().getByLabel("Manual savings — Description", { exact:true }).fill("Edited savings");
  await rows.first().getByLabel("Manual savings — Estimated value (USD)", { exact:true }).fill("200");
  await rows.first().getByRole("button", { name:"Save changes", exact:true }).click();
  await expect(page.locator("#asset-edit-error-case")).toHaveText("Synthetic row save failed.");
  await expect(rows.first().getByLabel("Manual savings — Description", { exact:true })).toHaveValue("Edited savings");
  await rows.first().getByRole("button", { name:"Save changes", exact:true }).click();
  await expect(table.locator(".document-asset-editor")).toHaveCount(0);
  expect(await background(rows.first())).toBe(await background(rows.last()));
  await expect(rows.first()).toContainText("Edited savings");
  await expect(rows.last().locator("td").nth(2)).toHaveText("-$50");
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await rows.last().getByRole("button", { name:"Edit values", exact:true }).click();
  expect(await background(rows.last())).not.toBe(await background(rows.first()));
  await rows.last().getByLabel("Manual loan — Estimated balance (USD)", { exact:true }).fill("-75");
  await rows.last().getByRole("button", { name:"Cancel", exact:true }).click();
  expect(await background(rows.last())).toBe(await background(rows.first()));
  await expect(rows.last().locator("td").nth(2)).toHaveText("-$50");
  expect(saves).toBe(2);
  await page.reload();
  await expect(rows.first()).toContainText("Edited savings");
  await expect(rows.last().locator("td").nth(2)).toHaveText("-$50");
  fixture.verify();
});

for (const width of [1280, 390]) {
  test(`comparison editor aligns responsive fields and shows missing amounts as zero at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height:1000 });
    const asset = { ...manualIntakeAssetRows()[0], amount_cents:null, you_cents:null, other_cents:null };
    const overview = { revision:1, overview:{ snapshots:[], document_assets:[], intake_assets:[asset],
      milestones:[{ label:"Petition filing", date:"2026-01-01", intake_key:"petition" }] } };
    const fixture = await installFixtures(page, { authenticated:true,
      extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:overview } },
      mutationHandler:request => {
        if (!request.url().endsWith("/asset-overview")) return null;
        const payload = request.postDataJSON();
        Object.assign(overview, { revision:overview.revision + 1, overview:payload.overview });
        return { body:overview };
      },
    });
    await page.goto(`${origin}/case/assets?case_id=${caseId}`);
    const row = page.locator("#asset-table-rows-case tr").first();
    await expect(row.locator("td:not(.asset-row-actions)")).toHaveText(["$0", "$0", "$0"]);
    await page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first().click();
    await expect(row.locator('input[type="number"]')).toHaveCount(3);
    for (const input of await row.locator('input[type="number"]').all()) await expect(input).toHaveValue("0");
    const layout = await row.locator(".document-asset-editor").evaluate(editor => {
      const bounds = node => { const { x, y, width, height } = node.getBoundingClientRect(); return { x, y, width, height }; };
      return { overflow:editor.scrollWidth > editor.clientWidth,
        controls:[...editor.querySelectorAll("input, select, textarea")].map(bounds),
        type:bounds(editor.querySelector('[data-asset-field="kind"]')),
        category:bounds(editor.querySelector('[data-asset-field="category"]')),
        amounts:[...editor.querySelectorAll('input[type="number"]')].map(bounds),
        slider:bounds(editor.querySelector('[data-allocation-slider]')) };
    });
    expect(layout.overflow).toBe(false);
    expect(layout.controls.every(control => control.height >= 44)).toBe(true);
    expect(layout.slider.y).toBeGreaterThanOrEqual(Math.max(...layout.amounts.map(control => control.y + control.height)));
    if (width > 640) {
      expect(layout.type.y).toBe(layout.category.y);
      expect(layout.type.x).toBeLessThan(layout.category.x);
      expect(new Set(layout.amounts.map(control => control.y)).size).toBe(1);
    } else {
      expect(layout.type.x).toBe(layout.category.x);
      expect(layout.type.y + layout.type.height).toBeLessThan(layout.category.y);
      expect(new Set(layout.amounts.map(control => control.x)).size).toBe(1);
    }
    await row.scrollIntoViewIfNeeded();
    await page.screenshot({ path:testInfo.outputPath(`comparison-editor-${width}.png`), fullPage:true });
    await row.getByLabel("Manual savings — Category", { exact:true }).fill("Updated category");
    await page.locator("#asset-edit-save-case").click();
    await expect(page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first()).toBeVisible();
    const saved = overview.overview.intake_assets.at(-1);
    expect([saved.amount_cents, saved.you_cents, saved.other_cents]).toEqual([null, null, null]);
    await expect(row.locator("td:not(.asset-row-actions)")).toHaveText(["$0", "$0", "$0"]);
    fixture.verify();
  });
}

for (const kind of ["asset", "liability"]) {
  test(`comparison ${kind} editing matches intake, balances amounts and draws the saved trend`, async ({ page }) => {
    const sign = kind === "liability" ? -1 : 1;
    const asset = { ...manualIntakeAssetRows()[0], kind, category:"Cash and savings",
      description:"Manual savings", acquisition_date:"2024-01-01", amount_cents:10000,
      ownership:"Petitioner", title_status:"individual", you_cents:10000 * sign, other_cents:0 };
    const overview = { revision:1, overview:{ snapshots:[], document_assets:[], intake_assets:[asset],
      milestones:[{ label:"Marriage", date:"2025-01-01", intake_key:"marriage" },
        { label:"Petition filing", date:"2026-01-01", intake_key:"petition" }] } };
    const fixture = await installFixtures(page, { authenticated:true,
      extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace,
        intake:{ role:"petitioner", finances:[] }, asset_overview:overview } },
      mutationHandler:request => {
        if (!request.url().endsWith("/asset-overview")) return null;
        const payload = request.postDataJSON();
        Object.assign(overview, { revision:overview.revision + 1, overview:payload.overview });
        return { body:overview };
      },
    });
    await page.goto(`${origin}/case/assets?case_id=${caseId}`);
    const row = page.locator("#asset-table-rows-case tr").first();
    const lines = page.locator("#asset-chart-lines-case polyline");
    await expect(lines).toHaveCount(3);
    const before = await lines.first().getAttribute("points");
    await expect(row.locator("details, .document-asset-description")).toHaveCount(0);
    await page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first().click();
    await expect(row.getByLabel("Manual savings — Category", { exact:true })).toHaveValue("Cash and savings");
    await expect(row.getByLabel("Manual savings — Description", { exact:true })).toHaveValue("Manual savings");
    await expect(row.getByLabel("Manual savings — Acquisition / transaction date, if known", { exact:true })).toHaveValue("2024-01-01");
    await expect(row.locator('[data-asset-field="amount_basis"], [data-asset-field="holding_status"], [data-asset-field="asset_type"]')).toHaveCount(0);
    const owners = row.getByLabel("Manual savings — Names on title or account", { exact:true });
    await expect(owners.locator("option")).toHaveText(["Select if known", "Petitioner", "Respondent", "Joint", "Someone else"]);
    await owners.selectOption("Joint");
    const you = row.getByLabel("Manual savings — You", { exact:true });
    const other = row.getByLabel("Manual savings — Other party", { exact:true });
    const total = row.getByLabel(`Manual savings — Estimated ${kind === "liability" ? "balance" : "value"} (USD)`, { exact:true });
    const slider = row.getByRole("slider", { name:"Manual savings — You allocation percentage" });
    const moveSlider = async value => slider.evaluate((element, next) => {
      element.value = String(next);
      element.dispatchEvent(new Event("input", { bubbles:true }));
    }, value);
    await expect(you).toHaveValue(String(50 * sign));
    await expect(other).toHaveValue(String(50 * sign));
    await expect(slider).toHaveValue("5000");
    await you.fill(String(60 * sign));
    await expect(other).toHaveValue(String(40 * sign));
    await expect(slider).toHaveValue("6000");
    await other.fill(String(25 * sign));
    await expect(you).toHaveValue(String(75 * sign));
    await expect(slider).toHaveValue("7500");
    await total.fill(String(200 * sign));
    await expect(you).toHaveValue(String(150 * sign));
    await expect(other).toHaveValue(String(50 * sign));
    await total.fill(String(100.01 * sign));
    await expect(you).toHaveValue(String(75.01 * sign));
    await expect(other).toHaveValue(String(25 * sign));
    await moveSlider(0);
    await expect(you).toHaveValue("0");
    await expect(other).toHaveValue(String(100.01 * sign));
    await moveSlider(10000);
    await expect(you).toHaveValue(String(100.01 * sign));
    await expect(other).toHaveValue("0");
    await moveSlider(3333);
    await expect(you).toHaveValue(String(33.33 * sign));
    await expect(other).toHaveValue(String(66.68 * sign));
    await expect(row.locator("[data-allocation-output]")).toContainText("You: 33.33% · Other party: 66.67%");
    await total.fill(String(0.01 * sign));
    await moveSlider(5000);
    await expect(you).toHaveValue(String(0.01 * sign));
    await expect(other).toHaveValue("0");
    await total.fill("0");
    await expect(you).toHaveValue("0");
    await expect(other).toHaveValue("0");
    await expect(slider).toBeDisabled();
    await total.fill(String(100.01 * sign));
    await expect(you).toHaveValue(String(50 * sign));
    await expect(other).toHaveValue(String(50.01 * sign));
    await you.fill(String(120 * sign));
    await expect(you).toHaveValue(String(100.01 * sign));
    await expect(other).toHaveValue("0");
    await you.fill(String(-1 * sign));
    await expect(you).toHaveValue("0");
    await expect(other).toHaveValue(String(100.01 * sign));
    await other.fill(String(120 * sign));
    await expect(other).toHaveValue(String(100.01 * sign));
    await expect(you).toHaveValue("0");
    await other.fill(String(-1 * sign));
    await expect(other).toHaveValue("0");
    await expect(you).toHaveValue(String(100.01 * sign));
    await other.fill(String(25 * sign));
    await total.fill(String(1000000000001 * sign));
    await page.locator("#asset-edit-save-case").click();
    await expect(page.locator("#asset-edit-error-case")).toContainText("outside the supported amount range");
    await total.fill(String(100.01 * sign));
    await page.locator("#asset-edit-save-case").click();
    await expect(page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first()).toBeVisible();
    await expect(row.locator("td").first()).toHaveText(kind === "liability" ? "-$75.01" : "$75.01");
    await expect(row.locator("td").nth(2)).toHaveText(kind === "liability" ? "-$100.01" : "$100.01");
    await expect(lines).toHaveCount(3);
    expect(await lines.first().getAttribute("points")).not.toBe(before);
    expect(await lines.first().getAttribute("points")).not.toContain("NaN");
    await page.reload();
    await expect(row.locator("td").first()).toHaveText(kind === "liability" ? "-$75.01" : "$75.01");
    await expect(lines).toHaveCount(3);
    await page.locator("#asset-milestone-selector-case").selectOption("2025-01-01");
    await expect(row.locator("td").first()).toHaveText(kind === "liability" ? "-$100" : "$100");
    fixture.verify();
  });
}

test("comparison allocation slider leaves unknown shares untouched until moved", async ({ page }) => {
  const asset = { ...manualIntakeAssetRows()[0], amount_cents:10001, you_cents:null, other_cents:null, ownership:"" };
  const overview = { revision:1, overview:{ snapshots:[], document_assets:[], intake_assets:[asset],
    milestones:[{ label:"Petition filing", date:"2026-01-01", intake_key:"petition" }] } };
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:overview } },
    mutationHandler:request => {
      if (!request.url().endsWith("/asset-overview")) return null;
      Object.assign(overview, { revision:overview.revision + 1, overview:request.postDataJSON().overview });
      return { body:overview };
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const row = page.locator("#asset-table-rows-case tr").first();
  await row.getByRole("button", { name:"Edit values" }).click();
  let slider = row.getByRole("slider", { name:"Manual savings — You allocation percentage" });
  await expect(slider).toHaveAttribute("aria-valuetext", "Allocation not set");
  await row.getByRole("button", { name:"Save changes" }).click();
  expect(overview.overview.intake_assets.at(-1)).toMatchObject({ you_cents:null, other_cents:null });
  await row.getByRole("button", { name:"Edit values" }).click();
  slider = row.getByRole("slider", { name:"Manual savings — You allocation percentage" });
  await slider.press("End");
  await expect(row.getByLabel("Manual savings — You", { exact:true })).toHaveValue("100.01");
  await expect(row.getByLabel("Manual savings — Other party", { exact:true })).toHaveValue("0");
  await row.getByRole("button", { name:"Save changes" }).click();
  expect(overview.overview.intake_assets[0].comparison_values["2026-01-01"])
    .toMatchObject({ you_cents:10001, other_cents:0 });
  fixture.verify();
});

for (const width of [1280, 390, 320]) {
  test(`itemized counteroffer edits only the response and persists at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height:900 });
    const assets = manualIntakeAssetRows();
    Object.assign(assets[0], { amount_cents:10001, you_cents:5000, other_cents:5001,
      category:"Cash and savings", ownership:"Joint", title_status:"joint" });
    Object.assign(assets[1], { amount_cents:5000, you_cents:-2500, other_cents:-2500,
      category:"Vehicles", ownership:"Petitioner", title_status:"individual" });
    const overview = { revision:1, overview:{ snapshots:[], document_assets:[], intake_assets:assets,
      milestones:[{ label:"Petition filing", date:"2026-01-01", intake_key:"petition" }] } };
    const proposalRows = assets.map(asset => ({
      key:`document:${asset.id}`, name:asset.name, kind:asset.kind, category:asset.category,
      description:asset.description, observed_date:asset.as_of_date, acquisition_method:null,
      ownership:asset.ownership, title_status:asset.title_status, you_cents:asset.you_cents,
      other_cents:asset.other_cents, amount_cents:asset.you_cents + asset.other_cents,
    }));
    const original = structuredClone(proposalRows);
    const selection = { expected_revision:1, attempt_ordinal:1, start_date:"2024-01-01",
      end_date:"2026-01-01", community_share_bps:5500, proposal_date:"2026-01-01", proposal_rows:proposalRows };
    const state = { revision:3, attempt_ordinal:1, attempt_limit:null, sent:true, outcome:"counteroffer",
      notes:"Previously saved notes", document_ids:[], sent_filenames:["sent.docx", "sent.xlsx"],
      downloaded_formats:["docx", "xlsx"], stopped:false, completed:false, attempts_locked:false,
      selection, counteroffer_basis:[], counteroffer_rows:[] };
    const frozen = { ...workspace.case, metadata:{ asset_overview:overview } };
    const savedWorkspace = { ...workspace, asset_overview:overview,
      attempts:[{ ordinal:1, frozen:true, profile:frozen }] };
    let failed = false, continued = false;
    const fixture = await installFixtures(page, { authenticated:true,
      extraReads:{ [`/cases/${caseId}/workspace`]:savedWorkspace,
        [`/cases/${caseId}/asset-mediation/1`]:state },
      mutationHandler:request => {
        if (!request.url().endsWith("/asset-mediation")) return null;
        const payload = request.postDataJSON();
        if (payload.action === "continue") {
          continued = true;
          return { status:503, body:{ detail:"Synthetic continuation failure" } };
        }
        expect(payload.action).toBe("counteroffer_row");
        expect(payload.expected_revision).toBe(state.revision);
        if (!failed) { failed = true; return { status:503, body:{ detail:"Synthetic save failure" } }; }
        state.counteroffer_rows = state.counteroffer_rows.filter(row => row.key !== payload.counteroffer_row.key);
        state.counteroffer_rows.push(payload.counteroffer_row);
        state.revision += 1;
        return { body:state };
      },
    });
    await page.goto(`${origin}/case/assets?case_id=${caseId}`);
    const panel = page.locator("#settlement-demo-counteroffer-panel-case");
    const next = panel.getByRole("button", { name:"Next", exact:true });
    await expect(next).toBeEnabled();
    await expect(panel.getByRole("heading", { name:"What would you like to do about the counter offer?" })).toBeVisible();
    await panel.getByRole("button", { name:"Enter counteroffer details", exact:true }).click();
    await expect(panel.locator("textarea, input[type=file]")).toHaveCount(0);
    const savings = panel.getByRole("region", { name:"Manual savings counter offer" });
    const loan = panel.getByRole("region", { name:"Manual loan counter offer" });
    await expect(savings).toContainText("Cash and savings");
    if (width === 390) await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
    const amounts = savings.getByRole("table", { name:"Manual savings offer amounts" });
    const originalAmounts = amounts.getByRole("row", { name:/^Our offer/ }).getByRole("cell");
    const counterAmounts = amounts.getByRole("row", { name:/^Counter offer/ }).getByRole("cell");
    await expect(amounts.getByRole("columnheader")).toHaveText(["You", "Other party", "Combined"]);
    await expect(originalAmounts).toHaveText(["$50", "$50.01", "$100.01"]);
    await expect(counterAmounts).toHaveText(["—", "—", "—"]);
    await expect(savings.getByText("No counter offer saved")).toBeVisible();
    await expect(savings.locator("select, input")).toHaveCount(0);
    const columnPositions = () => originalAmounts.evaluateAll(cells => cells.map(cell => cell.getBoundingClientRect().x));
    const readPositions = await columnPositions();
    await savings.getByRole("button", { name:"Enter the counter offer details" }).click();
    expect(await columnPositions()).toEqual(readPositions);
    expect(await savings.locator(".document-asset-editor").evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await expect(loan.getByRole("button", { name:"Enter the counter offer details" })).toBeDisabled();
    await expect(savings.getByLabel("Manual savings — Our offer — Names on title or account")).toBeDisabled();
    await expect(savings.getByLabel("Manual savings — Our offer — Title status")).toBeDisabled();
    await savings.getByLabel("Manual savings — Counter offer — Names on title or account").selectOption("Respondent");
    await savings.getByLabel("Manual savings — Counter offer — Title status").selectOption("individual");
    const you = savings.getByLabel("Manual savings — Counter offer — You", { exact:true });
    const other = savings.getByLabel("Manual savings — Counter offer — Other party", { exact:true });
    const total = savings.getByLabel("Manual savings — Counter offer — Combined", { exact:true });
    const slider = savings.getByRole("slider", { name:"Manual savings — Counter offer allocation percentage" });
    await slider.evaluate(element => { element.value = "2500"; element.dispatchEvent(new Event("input", { bubbles:true })); });
    await expect(you).toHaveValue("25");
    await expect(other).toHaveValue("75.01");
    await total.fill("200.02");
    await expect(you).toHaveValue("50");
    await expect(other).toHaveValue("150.02");
    await savings.getByRole("button", { name:"Save changes" }).click();
    await expect(panel.locator("#case-counteroffer-edit-status-case")).toHaveText("Synthetic save failure");
    await expect(you).toHaveValue("50");
    await expect(savings.getByLabel("Manual savings — Counter offer — Names on title or account")).toHaveValue("Respondent");
    await savings.getByRole("button", { name:"Save changes" }).click();
    await expect(panel.locator("#case-counteroffer-edit-status-case")).toHaveText("Counter offer changes saved.");
    expect(state.counteroffer_rows[0]).toMatchObject({ you_cents:5000, other_cents:15002,
      amount_cents:20002, ownership:"Respondent", title_status:"individual" });
    expect(selection.proposal_rows).toEqual(original);
    await page.reload();
    await expect(counterAmounts).toHaveText(["$50", "$150.02", "$200.02"]);
    await expect(originalAmounts).toHaveText(["$50", "$50.01", "$100.01"]);
    await expect(savings.getByText("Individually titled", { exact:true })).toBeVisible();
    await expect(savings.getByText("Jointly titled", { exact:true })).toBeVisible();
    expect(await amounts.evaluate(table => table.scrollWidth <= table.clientWidth)).toBe(true);
    await loan.getByRole("button", { name:"Enter the counter offer details" }).click();
    await loan.getByRole("slider", { name:"Manual loan — Counter offer allocation percentage" })
      .evaluate(element => { element.value = "7500"; element.dispatchEvent(new Event("input", { bubbles:true })); });
    await expect(loan.getByLabel("Manual loan — Counter offer — You", { exact:true })).toHaveValue("-37.5");
    await expect(loan.getByLabel("Manual loan — Counter offer — Other party", { exact:true })).toHaveValue("-12.5");
    await expect(next).toBeEnabled();
    await next.click();
    await expect(page.locator("#app-dialog-title")).toHaveText("Unsaved counteroffer");
    await page.locator("#app-dialog-cancel").click();
    await expect(loan.getByLabel("Manual loan — Counter offer — You", { exact:true })).toHaveValue("-37.5");
    await next.click();
    await page.locator("#app-dialog-confirm").click();
    await expect.poll(() => continued).toBe(true);
    await expect(page.locator("#settlement-demo-response-status-case")).toHaveText("Synthetic continuation failure");
    expect(state.notes).toBe("Previously saved notes");
    fixture.verify();
  });
}

test("legacy counteroffer labels the saved comparison as a reference and persists a separate basis", async ({ page }) => {
  const overview = { revision:1, overview:{ snapshots:[{ date:"2025-01-01",
    balances:[{ category:"Home equity", you_cents:5000, other_cents:5000 }] }], milestones:[] } };
  const selection = { expected_revision:1, attempt_ordinal:1, start_date:"2025-01-01",
    end_date:"2025-01-01", community_share_bps:5000 };
  const state = { revision:2, attempt_ordinal:1, attempt_limit:null, sent:true, outcome:"counteroffer",
    notes:"Older note", document_ids:["old-file"], sent_filenames:[], downloaded_formats:[],
    stopped:false, completed:false, attempts_locked:false, selection };
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:overview,
      attempts:[{ ordinal:1, frozen:true, profile:{ ...workspace.case, metadata:{ asset_overview:overview } } }] },
      [`/cases/${caseId}/asset-mediation/1`]:state },
    mutationHandler:request => {
      if (!request.url().endsWith("/asset-mediation")) return null;
      const payload = request.postDataJSON();
      expect(payload.action).toBe("counteroffer_row");
      state.counteroffer_basis = payload.counteroffer_basis;
      state.counteroffer_rows = [payload.counteroffer_row];
      state.revision++;
      return { body:state };
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const panel = page.locator("#settlement-demo-counteroffer-panel-case");
  await expect(panel).toContainText("not as the delivered proposal");
  const row = panel.getByRole("region", { name:"Home equity counter offer" });
  await row.getByRole("button", { name:"Enter the counter offer details" }).click();
  await row.getByLabel("Home equity — Counter offer — You", { exact:true }).fill("75");
  await row.getByRole("button", { name:"Save changes" }).click();
  expect(state.counteroffer_basis.find(item => item.key === "category:Home equity")).toMatchObject({
    you_cents:5000, other_cents:5000,
  });
  expect(state.counteroffer_rows[0]).toMatchObject({ you_cents:7500, other_cents:2500 });
  expect(state.selection).toEqual(selection);
  expect(state.notes).toBe("Older note");
  expect(state.document_ids).toEqual(["old-file"]);
  await page.reload();
  await expect(row.getByRole("row", { name:/^Counter offer/ }).getByRole("cell")).toHaveText(["$75", "$25", "$100"]);
  fixture.verify();
});

test("itemized proposal downloads use the selected comparison rows, not the illustrative scenario", async ({ page }) => {
  const assets = manualIntakeAssetRows();
  Object.assign(assets[0], { category:"Cash and savings", acquisition_date:"2024-01-01",
    you_cents:10000, other_cents:2345, ownership:"Joint", title_status:"joint" });
  Object.assign(assets[1], { category:"Vehicles", acquisition_date:"2024-06-01",
    you_cents:-3000, other_cents:-2000, ownership:"Petitioner", title_status:"individual" });
  const overview = { revision:1, overview:{ snapshots:[], document_assets:[], intake_assets:assets,
    milestones:[{ label:"Petition filing", date:"2026-01-01", intake_key:"petition" }] } };
  const state = { revision:0, attempt_ordinal:1, attempt_limit:null, sent:false, outcome:null,
    notes:"", document_ids:[], sent_filenames:[], selection:null, downloaded_formats:[],
    stopped:false, completed:false, attempts_locked:false };
  const exports = [];
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:overview },
      [`/cases/${caseId}/asset-mediation/1`]:state },
    mutationHandler:request => {
      if (!request.url().includes("/asset-overview/exports/")) return null;
      state.selection = request.postDataJSON();
      state.downloaded_formats.push(request.url().split("/").at(-1));
      state.revision++;
      exports.push(structuredClone(state.selection));
      return { body:"PK-synthetic-download", contentType:"application/octet-stream" };
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  await page.getByRole("slider", { name:"Percentage of net change allocated to you" }).fill("3700");
  await expect(page.locator("#settlement-scenario-status-case")).toContainText("scenario does not change those allocations");
  for (const name of ["Download CR 2A Word draft", "Download property schedule Excel"]) {
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name, exact:true }).click();
    await download;
  }
  expect(exports[0]).toEqual(exports[1]);
  expect(exports[0].proposal_date).toBe("2026-01-01");
  expect(exports[0].community_share_bps).toBe(3700);
  expect(exports[0].proposal_rows).toMatchObject([
    { name:"Manual savings", category:"Cash and savings", ownership:"Joint", title_status:"joint",
      you_cents:10000, other_cents:2345, amount_cents:12345 },
    { name:"Manual loan", category:"Vehicles", kind:"liability",
      you_cents:-3000, other_cents:-2000, amount_cents:-5000 },
  ]);
  await expect(page.getByRole("button", { name:"I reviewed and sent the final documents" })).toBeEnabled();
  await page.reload();
  await expect(page.getByRole("button", { name:"I reviewed and sent the final documents" })).toBeEnabled();
  fixture.verify();
});

test("manual intake assets and debts carry forward only after their entered dates and retain earlier values on edit", async ({ page }) => {
  const overview = { revision:1, overview:{ document_assets:[], intake_assets:manualIntakeAssetRows(),
    snapshots:[{ date:"2023-01-01", balances:[{ category:"Existing earlier balance", you_cents:8000, other_cents:0 }] }],
    milestones:[{ label:"Earlier", date:"2023-01-01" },
      { label:"Marriage", date:"2025-01-01", intake_key:"marriage" },
      { label:"Petition filing", date:"2026-01-01", intake_key:"petition" }],
  } };
  const earlier = structuredClone(overview.overview.snapshots);
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:overview } },
    mutationHandler:request => {
      if (!request.url().endsWith("/asset-overview")) return null;
      const payload = request.postDataJSON();
      expect(payload.expected_revision).toBe(overview.revision);
      Object.assign(overview, { revision:overview.revision + 1, overview:payload.overview });
      return { body:overview };
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const rows = page.locator("#asset-table-rows-case");
  const savings = rows.locator("tr").filter({ hasText:"Manual savings" });
  const loan = rows.locator("tr").filter({ hasText:"Manual loan" });
  const selector = page.locator("#asset-milestone-selector-case");
  for (const date of ["2025-01-01", "2026-01-01"]) {
    await selector.selectOption(date);
    await expect(savings.locator("td").nth(2)).toHaveText("$123.45");
    await expect(loan.locator("td").nth(2)).toHaveText("-$50");
    await expect(savings.locator("details, .document-asset-description")).toHaveCount(0);
    await expect(savings).not.toContainText("AI draft");
  }
  await selector.selectOption("2023-01-01");
  await expect(savings).toHaveCount(0);
  await expect(loan).toHaveCount(0);
  await expect(rows).toContainText("$80");
  await page.locator("#asset-year-range-case").press("ArrowRight");
  await expect(savings.locator("td").nth(2)).toHaveText("$123.45");
  await expect(loan).toHaveCount(0);
  await selector.selectOption("2026-01-01");
  await savings.getByRole("button", { name:"Edit values", exact:true }).click();
  await savings.getByLabel("Manual savings — Estimated value (USD)", { exact:true }).fill("200.00");
  await page.locator("#asset-edit-save-case").click();
  await expect(page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first()).toBeVisible();
  await expect(savings.locator("td").nth(2)).toHaveText("$200");
  expect(overview.overview.snapshots.find(item => item.date === "2023-01-01")).toEqual(earlier[0]);
  expect(overview.overview.intake_assets.find(item => item.finance_id === "savings" && item.intake_baseline).amount_cents).toBe(12345);
  await page.reload();
  await selector.selectOption("2025-01-01");
  await expect(savings.locator("td").nth(2)).toHaveText("$123.45");
  await selector.selectOption("2026-01-01");
  await expect(savings.locator("td").nth(2)).toHaveText("$200");
  fixture.verify();
});

test("historical document asset rows use the frozen profile and cannot be edited", async ({ page }) => {
  const frozen = { revision:1, overview:{ snapshots:[], milestones:[], document_assets:documentAssetRows(),
    intake_assets:manualIntakeAssetRows() } };
  const current = structuredClone(frozen);
  current.overview.document_assets[0].name = "Current-only property";
  current.overview.intake_assets[0].name = "Current-only manual asset";
  const fixture = await installFixtures(page, { authenticated:true, extraReads:{
    [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:current,
      attempts:[{ ordinal:1, frozen:true, profile:{ metadata:{ asset_overview:frozen } } },
        { ordinal:2, frozen:false, profile:{ metadata:{ asset_overview:current } } }] },
    "/api/billing/account/entitlement":{ status:"paid" },
  } });
  await page.goto(`${origin}/case/assets?case_id=${caseId}&attempt=1`);
  await expect(page.locator("#asset-table-rows-case")).toContainText("Fictional home");
  await expect(page.locator("#asset-table-rows-case")).not.toContainText("Current-only property");
  await expect(page.locator("#asset-table-rows-case")).toContainText("Manual savings");
  await expect(page.locator("#asset-table-rows-case")).not.toContainText("Current-only manual asset");
  await expect(page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first()).toBeDisabled();
  fixture.verify();
});

test("attempt comparison has no AI reviewed-facts panel or panel-only fact requests", async ({ page }) => {
  const fixture = await installFixtures(page, { authenticated:true });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  await expect(page.locator("#asset-table-rows-case")).toBeVisible();
  await expect(page.getByRole("heading", { name:"AI document analysis and reviewed facts", exact:true, includeHidden:true })).toHaveCount(0);
  await expect(page.locator("#case-reviewed-document-facts, #case-analyze-documents, #case-reviewed-document-retry")).toHaveCount(0);
  await page.reload();
  await expect(page.locator("#asset-table-rows-case")).toBeVisible();
  await expect(page.locator("#case-reviewed-document-facts")).toHaveCount(0);
  expect(fixture.requests).not.toContain(`GET /cases/${caseId}/profile-facts`);
  fixture.verify();
});

test("actual Asset Overview edits persist, failure keeps the draft, and reload uses only saved values", async ({ page }) => {
  const overview = { revision:0, overview:{ snapshots:[{ date:"2026-01-01",
    balances:["Home equity", "Retirement accounts", "Cash and savings", "Vehicles", "Debt"]
      .map(category => ({ category, you_cents:0, other_cents:0 })),
  }], milestones:[] } };
  const untouched = structuredClone(overview.overview.snapshots[0].balances.slice(1));
  let failed = false;
  const fixture = await installFixtures(page, {
    authenticated: true,
    extraReads: { [`/cases/${caseId}/workspace`]: { ...workspace, asset_overview: overview } },
    mutationHandler: async request => {
      if (!new URL(request.url()).pathname.endsWith("/asset-overview")) return null;
      const sent = request.postDataJSON();
      expect(sent.expected_revision).toBe(overview.revision);
      if (!failed) {
        failed = true;
        return { status: 503, body: { detail: "Synthetic save failed." } };
      }
      Object.assign(overview, { revision: overview.revision + 1, overview: sent.overview });
      return { body: overview };
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  await expect(page.locator("#asset-table-rows-case")).toContainText("$0");
  await expect(page.locator("#settlement-start-date-case")).toHaveValue("2026-01-01");
  await page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first().click();
  await expect(page.locator("#case-snapshot-date")).toHaveCount(0);
  const inputs = page.locator("#asset-table-rows-case input[data-category]");
  await page.locator("#asset-table-rows-case tr").first().locator('[data-asset-field="amount_cents"]').fill("123.45");
  await inputs.first().fill("123.45");
  await page.locator("#asset-edit-save-case").click();
  await expect(page.locator("#asset-edit-error-case")).toHaveText("Synthetic save failed.");
  await expect(inputs.first()).toHaveValue("123.45");
  await page.locator("#asset-edit-save-case").click();
  await expect(page.locator("#asset-table-total-case")).toContainText("$123.45");
  await expect(page.locator("#asset-chart-lines-case circle")).toHaveCount(3);
  await expect(page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first()).toBeVisible();
  await page.reload();
  await expect(page.locator("#asset-table-total-case")).toContainText("$123.45");
  expect(overview.overview.dated_category_values["2026-01-01"][0].you_cents).toBe(12345);
  expect(overview.overview.snapshots[0].balances.slice(1)).toEqual(untouched);
  await page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first().click();
  const first = page.locator("#asset-table-rows-case tr").first();
  const you = first.locator('[data-asset-field="you_cents"]');
  const other = first.locator('[data-asset-field="other_cents"]');
  const combined = first.locator('[data-asset-field="amount_cents"]');
  await combined.fill("246.90");
  await expect(you).toHaveValue("246.9");
  await expect(other).toHaveValue("0");
  await you.fill("100");
  await expect(other).toHaveValue("146.9");
  await other.fill("200");
  await expect(you).toHaveValue("46.9");
  const slider = first.getByRole("slider", { name:"Home equity — You allocation percentage" });
  await expect(slider).toHaveValue("1900");
  const sliderBounds = await slider.boundingBox();
  for (const input of await first.locator('input[type="number"]').all()) {
    const bounds = await input.boundingBox();
    expect(sliderBounds.y).toBeGreaterThanOrEqual(bounds.y + bounds.height);
  }
  await slider.evaluate(element => {
    element.value = "2500";
    element.dispatchEvent(new Event("input", { bubbles:true }));
  });
  await expect(you).toHaveValue("61.73");
  await expect(other).toHaveValue("185.17");
  await combined.fill("0");
  await expect(slider).toBeDisabled();
  await combined.fill("100");
  await expect(you).toHaveValue("50");
  await expect(other).toHaveValue("50");
  await slider.evaluate(element => {
    element.value = "6250";
    element.dispatchEvent(new Event("input", { bubbles:true }));
  });
  await expect(you).toHaveValue("62.5");
  await expect(other).toHaveValue("37.5");
  await page.locator("#asset-edit-save-case").click();
  await expect(page.locator("#asset-table-total-case")).toContainText("$100");
  expect(overview.overview.dated_category_values["2026-01-01"][0]).toMatchObject({ you_cents:6250, other_cents:3750 });
  await page.reload();
  await expect(page.locator("#asset-table-rows-case tr").first().locator("td").first()).toHaveText("$62.5");
  fixture.verify();
});

test("division date chart uses the nearest saved comparison date without changing saved values", async ({ page }) => {
  await page.clock.install({ time:new Date("2028-01-01T12:00:00Z") });
  const asset = { ...manualIntakeAssetRows()[0], you_cents:12345, other_cents:0,
    comparison_values:{
      "2025-01-01":{ amount_cents:20000, you_cents:20000, other_cents:0 },
      "2026-01-01":{ amount_cents:80000, you_cents:80000, other_cents:0 },
    } };
  const overview = { revision:1, overview:{ snapshots:[], document_assets:[], intake_assets:[asset],
    milestones:[{ label:"Start", date:"2025-01-01" }, { label:"Later", date:"2026-01-01" }] } };
  const original = structuredClone(overview);
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:overview } },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const line = page.locator("#asset-chart-lines-case polyline.chart-series-combined");
  const circle = date => page.locator(`#asset-chart-lines-case circle[data-chart-series="combined"][aria-label$="on ${date}"]`);
  const lastY = async () => Number((await line.getAttribute("points")).trim().split(/\s+/).at(-1).split(",")[1]);
  await expect(circle("2026-01-01")).toHaveCount(1);
  expect(await lastY()).toBeCloseTo(Number(await circle("2026-01-01").getAttribute("cy")));
  const end = page.locator("#settlement-end-date-case");
  const yAtDate = async date => {
    const [points, bounds] = await Promise.all([
      line.getAttribute("points"),
      page.locator("#asset-chart-labels-case").locator("text").allTextContents(),
    ]);
    const first = bounds.find(text => /^\d{4}-\d\d-\d\d$/.test(text));
    const x = 76 + (Date.parse(date) - Date.parse(first)) / (Date.parse("2028-01-01") - Date.parse(first)) * 624;
    return Number(points.trim().split(/\s+/).map(item => item.split(",").map(Number))
      .find(([pointX]) => Math.abs(pointX - x) < 0.001)[1]);
  };
  await end.fill("2025-11-01");
  await end.dispatchEvent("change");
  expect(await yAtDate("2025-11-01")).toBeCloseTo(Number(await circle("2026-01-01").getAttribute("cy")));
  await end.fill("2025-02-01");
  await end.dispatchEvent("change");
  expect(await yAtDate("2025-02-01")).toBeCloseTo(Number(await circle("2025-01-01").getAttribute("cy")));
  await end.fill("2024-07-02");
  await end.dispatchEvent("change");
  expect(await yAtDate("2024-07-02")).toBeCloseTo(Number(await circle("2024-01-01").getAttribute("cy")));
  await end.fill("2025-01-01");
  await end.dispatchEvent("change");
  await expect(circle("2025-01-01")).toHaveAttribute("aria-label", "Combined: $200 on 2025-01-01");
  expect(overview).toEqual(original);
  fixture.verify();
});

test("Asset trend plots known combined amounts at later milestones without inventing allocations or double-counting", async ({ page }) => {
  const [savings, loan] = manualIntakeAssetRows();
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:{ revision:1, overview:{
      snapshots:[{ date:"2023-01-01", balances:[{ category:"Cash and savings", you_cents:8000, other_cents:2000 }] }],
      document_assets:[], intake_assets:[savings, loan],
      milestones:[{ label:"Marriage", date:"2022-01-01", intake_key:"marriage" },
        { label:"Petition filing", date:"2026-01-01", intake_key:"petition" }],
    } } } },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const points = page.locator("#asset-chart-lines-case circle");
  await expect(points).toHaveCount(6);
  await expect(page.getByRole("button", { name:"Combined: $73.45 on 2026-01-01" })).toHaveCount(1);
  await expect(page.getByRole("button", { name:"Combined: $100 on 2023-01-01" })).toHaveCount(1);
  await expect(page.getByRole("button", { name:/^(You|Other party): .* on 2026-01-01$/ })).toHaveCount(0);
  await expect(page.locator('#asset-chart-lines-case circle[aria-label$="on 2022-01-01"]')).toHaveCount(0);
  await expect(page.locator("#settlement-scenario-results-case")).toContainText("Unavailable");
  await page.getByRole("button", { name:"Combined: $123.45 on 2024-01-01" }).click();
  await expect(page.locator("#asset-selected-year-case")).toHaveText("2024-01-01");
  fixture.verify();
});

test("Asset trend explains why milestone dates without dated amounts do not produce a line", async ({ page }) => {
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:{ revision:1, overview:{
      snapshots:[], document_assets:[], intake_assets:[{ ...manualIntakeAssetRows()[0], as_of_date:null }],
      milestones:[{ label:"Marriage", date:"2022-01-01", intake_key:"marriage" },
        { label:"Petition filing", date:"2026-01-01", intake_key:"petition" }],
    } } } },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  await expect(page.locator("#asset-chart-lines-case circle")).toHaveCount(0);
  await expect(page.locator("#asset-chart-labels-case")).toContainText("Add a dated asset or debt amount");
  fixture.verify();
});

test("scenario selection counts categories absent at either date as zero without a warning", async ({ page }) => {
  const categories = ["Retirement accounts", "Home equity"];
  const assets = categories.map((category, index) => ({
    ...manualIntakeAssetRows()[0],
    id:`00000000-0000-4000-8000-00000000009${index}`, finance_id:`asset-${index}`,
    category, name:category, amount_cents:10000, you_cents:10000, other_cents:0,
    as_of_date:index === 1 ? "2025-06-24" : "2010-01-10",
  }));
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:{ revision:1, overview:{
      snapshots:[], document_assets:[], intake_assets:assets,
      milestones:[{ label:"Start", date:"2010-01-10" }, { label:"Division", date:"2025-06-24" }],
    } } } },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const status = page.locator("#settlement-scenario-status-case");
  const card = page.locator("#settlement-scenario-results-case .settlement-scenario-card");
  const slider = page.getByRole("slider", { name:"Percentage of net change allocated to you" });
  await expect(page.locator("#settlement-scenarios-preview-title-case + #settlement-scenario-status-case")).toBeVisible();
  await expect(slider).toBeEnabled();
  await expect(status).toHaveAttribute("data-blocked", "false");
  await expect(status).not.toContainText("missing categories");
  await expect(slider).toHaveValue("5000");
  await expect(card).toContainText("Illustrative net to you: $150");
  await expect(page.locator("#settlement-demo-xlsx-download-case")).toBeEnabled();
  await page.locator("#settlement-start-date-case").fill("2025-06-24");
  await expect(card).toContainText("Illustrative net to you: $200");
  fixture.verify();
});

test("scenario difference explains a loss, gain, and zero as selected dates change", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-19T12:00:00Z"));
  const snapshot = (date, amount) => ({
    date, balances:[{ category:"Home equity", you_cents:amount, other_cents:0 }],
  });
  const fixture = await installFixtures(page, {
    authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:{ revision:1, overview:{
      snapshots:[snapshot("2010-01-10", 150000000), snapshot("2025-06-24", 125000000),
        snapshot("2026-01-01", 175000000)],
      milestones:[],
    } } } },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const end = page.locator("#settlement-end-date-case");
  const explanation = page.locator("#settlement-scenario-difference-case");
  const card = page.locator("#settlement-scenario-results-case .settlement-scenario-card");
  const slider = page.getByRole("slider", { name:"Percentage of net change allocated to you" });
  await expect(card).toHaveCount(1);
  await expect(card).not.toContainText("Combined net-asset change");
  await expect(end).toHaveValue("2026-11-19");
  await expect(explanation).toContainText("from 2010-01-10 to 2026-11-19 is +$250,000");
  await expect(slider).toHaveValue("5000");
  await expect(page.locator("#settlement-scenario-results-case [data-scenario-title]")).toHaveText("Even proposed share");
  const [sliderBox, titleBox] = await Promise.all([
    slider.boundingBox(), page.locator("#settlement-scenario-results-case [data-scenario-title]").boundingBox(),
  ]);
  expect(Math.abs(sliderBox.x + sliderBox.width / 2 - titleBox.x - titleBox.width / 2)).toBeLessThan(2);
  for (const [theme, background, color] of [
    ["light", "rgb(229, 240, 231)", "rgb(36, 53, 43)"],
    ["dark", "rgb(28, 49, 32)", "rgb(209, 220, 213)"],
  ]) {
    await page.locator("#theme-select").selectOption(theme);
    await expect(explanation).toHaveCSS("background-color", background);
    await expect(explanation).toHaveCSS("color", color);
    await expect(explanation).toHaveCSS("font-weight", "700");
    await expect(explanation).toHaveCSS("font-size", "15px");
  }
  await expect(explanation).toContainText("A higher percentage means you receive more of the increase.");
  await end.fill("2025-06-24");
  await expect(explanation).toContainText("from 2010-01-10 to 2025-06-24 is -$250,000");
  await expect(explanation).toContainText("A higher percentage means you take on more of the loss, leaving you with less.");
  await slider.fill("5500");
  await expect(card).toContainText("55% of the net change allocated to you");
  await expect(card).toContainText("Illustrative net to you: $1,362,500");
  await slider.fill("4500");
  await expect(card).toContainText("Illustrative net to you: $1,387,500");
  await slider.fill("3725");
  await expect(card).toContainText("37.25% of the net change allocated to you");
  await expect(card).toContainText("Illustrative net to you: $1,406,875");
  await slider.focus();
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("3726");
  await expect(slider).toBeFocused();
  await slider.fill("0");
  await expect(card).toContainText("0% of the net change allocated to you");
  await expect(card).toContainText("Illustrative net to you: $1,500,000");
  await expect(page.locator("#settlement-demo-xlsx-download-case")).toBeEnabled();
  await slider.fill("10000");
  await expect(card).toContainText("Illustrative net to you: $1,250,000");
  await expect(page.locator("#settlement-scenario-results-case input[type=radio]")).toHaveCount(0);
  await end.fill("2010-01-10");
  await expect(explanation).toContainText("is $0.");
  await expect(explanation).toContainText("There is no change to allocate");
  fixture.verify();
});

test("demo slider updates the preview but downloads fixed files without an export payload", async ({ page }) => {
  const fixture = await installFixtures(page, {});
  await page.goto(`${origin}/demo/start?source=demo1`);
  await page.locator("#wizard-finish").click();
  await expect(page.locator("#settlement-demo-counteroffer-rows")).toBeAttached();
  const slider = page.getByRole("slider", { name:"Percentage of net change allocated to you" });
  await expect(slider).toHaveValue("6500");
  await slider.fill("3725");
  await expect(page.locator("#settlement-scenario-results")).toContainText("37.25% of the net change allocated to you");
  const download = page.waitForEvent("download");
  await page.locator("#settlement-demo-docx-download").click();
  await download;
  expect(fixture.requests.some(request => request === "POST /demo/exports/docx")).toBe(false);
  expect(fixture.requests.some(request => request === "GET /demo/exports/docx")).toBe(true);
  fixture.verify();
});

test("saved sent scenario restores its dates and fractional share as read-only", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-19T12:00:00Z"));
  const saved = { revision:1, overview:{
    snapshots:[
      { date:"2020-01-01", balances:[{ category:"Home equity", you_cents:10000, other_cents:0 }] },
      { date:"2023-01-01", balances:[{ category:"Home equity", you_cents:20000, other_cents:0 }] },
    ], milestones:[],
  } };
  const selection = { expected_revision:1, attempt_ordinal:1, start_date:"2020-01-01",
    end_date:"2023-01-01", community_share_bps:3725 };
  const state = { revision:1, attempt_ordinal:1, attempt_limit:null, sent:true, outcome:null,
    notes:"", document_ids:[], sent_filenames:[], selection, downloaded_formats:["docx","xlsx"],
    stopped:false, completed:false, accepted_document_ids:[], attempts_locked:false };
  const fixture = await installFixtures(page, { authenticated:true, extraReads:{
    [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:saved },
    [`/cases/${caseId}/asset-mediation/1`]:state,
  } });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const slider = page.getByRole("slider", { name:"Percentage of net change allocated to you" });
  await expect(page.locator("#settlement-end-date-case")).toHaveValue("2023-01-01");
  await expect(slider).toHaveValue("3725");
  await expect(slider).toBeDisabled();
  await page.reload();
  await expect(page.locator("#settlement-end-date-case")).toHaveValue("2023-01-01");
  await expect(slider).toHaveValue("3725");
  fixture.verify();
});

test("actual Asset Trend selects dates and recalculates the slider scenario", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-19T12:00:00Z"));
  const categories = ["Home equity", "Retirement accounts", "Cash and savings", "Vehicles", "Debt"];
  const snapshot = (date, you, other) => ({
    date, balances: categories.map((category, index) => ({
      category, you_cents: index === 0 ? you : 0, other_cents: index === 0 ? other : 0,
    })),
  });
  const fixture = await installFixtures(page, {
    authenticated: true,
    extraReads: { [`/cases/${caseId}/workspace`]: {
      ...workspace, asset_overview: { revision: 1, overview: {
        snapshots: [
          snapshot("2020-01-01", 10000, 20000),
          snapshot("2021-01-01", 20000, 30000),
          snapshot("2022-01-01", 30000, 40000),
          snapshot("2023-01-01", 40000, 50000),
        ], milestones: [],
      } },
    } },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const start = page.locator("#settlement-start-date-case");
  const end = page.locator("#settlement-end-date-case");
  const card = page.locator("#settlement-scenario-results-case .settlement-scenario-card");
  const slider = page.getByRole("slider", { name:"Percentage of net change allocated to you" });
  await expect(start).toHaveValue("2020-01-01");
  await expect(end).toHaveValue("2026-11-19");
  const chartLines = page.locator("#asset-chart-lines-case polyline");
  await expect(chartLines).toHaveCount(3);
  for (const [theme, colors] of [
    ["light", ["rgb(47, 102, 82)", "rgb(156, 106, 44)", "rgb(88, 116, 156)"]],
    ["dark", ["rgb(131, 199, 162)", "rgb(228, 185, 121)", "rgb(154, 187, 234)"]],
  ]) {
    await page.locator("#theme-select").selectOption(theme);
    for (const [index, label] of ["You", "Other party", "Combined"].entries()) {
      await expect(chartLines.nth(index)).toHaveCSS("stroke", colors[index]);
      await expect(chartLines.nth(index)).toHaveCSS("stroke-dasharray", ["none", "5px, 3px", "2px, 3px"][index]);
      await expect(page.getByRole("button", { name:new RegExp(`^${label}: .* on 2020-01-01$`) }))
        .toHaveCSS("fill", colors[index]);
    }
  }
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("Illustrative net to you: $400");
  await expect(card).toContainText("Illustrative net to other party: $500");
  const position = async date => page.locator("#asset-timeline-chart-case").evaluate((chart, date) => {
    const fraction = (Date.parse(date) - Date.parse("2020-01-01")) / (Date.parse("2026-11-19") - Date.parse("2020-01-01"));
    const point = new DOMPoint(76 + fraction * 624, 60).matrixTransform(chart.getScreenCTM());
    return { x: point.x, y: point.y };
  }, date);
  await page.locator("#asset-timeline-chart-case").scrollIntoViewIfNeeded();
  let point = await position("2021-01-01");
  await page.mouse.click(point.x, point.y);
  await expect(start).toHaveValue("2021-01-01");
  point = await position("2026-11-19");
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  point = await position("2022-01-01");
  await page.mouse.move(point.x, point.y, { steps: 5 });
  await page.mouse.up();
  await expect(end).toHaveValue("2022-01-01");
  await expect(card).toContainText("Illustrative net to you: $300");
  await expect(card).toContainText("Illustrative net to other party: $400");
  await slider.fill("5500");
  await expect(card).toContainText("Illustrative net to you: $310");
  await slider.fill("4500");
  await expect(card).toContainText("Illustrative net to you: $290");
  await expect(page.locator("#settlement-date-range-overlay-case .settlement-date-line")).toHaveCount(2);
  await slider.fill("5500");
  await page.locator("#asset-timeline-chart-case").scrollIntoViewIfNeeded();
  point = await position("2021-01-01");
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  point = await position("2020-01-01");
  await page.mouse.move(point.x, point.y, { steps: 5 });
  await page.mouse.up();
  await expect(start).toHaveValue("2020-01-01");
  await expect(slider).toHaveValue("5500");
  await start.fill("2026-11-19");
  await start.dispatchEvent("change");
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("Unavailable");
  await expect(page.locator("#settlement-scenario-difference-case")).toBeHidden();
  await expect(slider).toBeDisabled();
  expect(fixture.requests.filter(request => request.startsWith("PUT") || request.startsWith("POST"))).toEqual([]);
  fixture.verify();
});

test("actual scenario shows an unavailable slider when no dated balances exist", async ({ page }) => {
  const fixture = await installFixtures(page, { authenticated: true });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const card = page.locator("#settlement-scenario-results-case .settlement-scenario-card");
  await expect(card).toHaveCount(1);
  await expect(page.getByRole("slider", { name:"Percentage of net change allocated to you" })).toBeDisabled();
  await expect(card).toContainText("Unavailable");
  await expect(page.locator("#settlement-scenario-status-case")).toContainText("Add dated balances");
  await expect(page.getByRole("button", { name: "Download CR 2A Word draft", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Download property schedule Excel", exact: true })).toBeDisabled();
  await expect(page.locator("#settlement-start-date-case")).toBeDisabled();
  fixture.verify();
});

test("actual scenario selection enables demo-style Word and Excel downloads with real dates and retryable errors", async ({ page }) => {
  const categories = ["Home equity", "Retirement accounts", "Cash and savings", "Vehicles", "Debt"];
  const dated = (date, you, other) => ({
    date, balances: categories.map((category, index) => ({
      category, you_cents:index ? 0 : you, other_cents:index ? 0 : other,
    })),
  });
  const exports = [];
  const fixture = await installFixtures(page, {
    authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]: {
      ...workspace, asset_overview:{ revision:3, overview:{
        snapshots:[dated("2020-01-01", 10000, 20000), dated("2023-01-01", 40000, 50000)],
        milestones:[],
      } },
    } },
    mutationHandler:request => {
      if (!request.url().includes(`/cases/${caseId}/asset-overview/exports/`)) return null;
      exports.push({ format:request.url().split("/").at(-1), ...request.postDataJSON() });
      if (exports.length === 1) return { status:503, body:{ detail:"Draft download failed. Your work is unchanged; retry." } };
      return { body:"PK-synthetic-download", contentType:"application/octet-stream" };
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  await page.locator("#settlement-end-date-case").fill("2023-01-01");
  await page.getByRole("slider", { name:"Percentage of net change allocated to you" }).fill("3700");
  const word = page.getByRole("button", { name:"Download CR 2A Word draft", exact:true });
  const excel = page.getByRole("button", { name:"Download property schedule Excel", exact:true });
  await expect(word).toBeVisible();
  await expect(excel).toBeVisible();
  await expect(word).toBeEnabled();
  await word.click();
  await expect(page.locator("#settlement-demo-export-status-case")).toContainText("Your work is unchanged; retry.");
  await expect(word).toBeEnabled();
  for (const [button, filename] of [[word, "cr2a-proposal-draft.docx"], [excel, "property-schedule-draft.xlsx"]]) {
    const downloaded = page.waitForEvent("download");
    await button.click();
    const file = await downloaded;
    expect(file.suggestedFilename()).toBe(filename);
    expect(await file.failure()).toBeNull();
    await expect(page.locator("#settlement-demo-export-status-case")).toContainText("Your attempt remains editable");
  }
  await page.getByRole("slider", { name:"Percentage of net change allocated to you" }).fill("0");
  const zeroDownload = page.waitForEvent("download");
  await excel.click();
  await zeroDownload;
  expect(exports.map(item => item.format)).toEqual(["docx", "docx", "xlsx", "xlsx"]);
  for (const { format, ...payload } of exports.slice(0, 3)) {
    expect(payload).toMatchObject({
      expected_revision:3, attempt_ordinal:1, start_date:"2020-01-01",
      end_date:"2023-01-01", community_share_bps:3700, proposal_date:"2023-01-01",
    });
    expect(payload.proposal_rows).toHaveLength(5);
    expect(payload.proposal_rows[0]).toMatchObject({
      key:"category:Home equity", you_cents:40000, other_cents:50000, amount_cents:90000,
    });
  }
  expect(exports[3].community_share_bps).toBe(0);
  expect(fixture.requests.some(request => request.startsWith("POST /demo/exports/"))).toBe(false);
  await fixture.verify();
});

for (const outcome of ["accepted", "rejected"]) {
  test(`actual sent confirmation, optional counteroffer and ${outcome} completion persist`, async ({ page }) => {
    const categories = ["Home equity", "Retirement accounts", "Cash and savings", "Vehicles", "Debt"];
    const saved = { revision:1, overview:{ snapshots:[
      { date:"2020-01-01", balances:categories.map(category => ({ category, you_cents:10000, other_cents:20000 })) },
      { date:"2023-01-01", balances:categories.map(category => ({ category, you_cents:20000, other_cents:30000 })) },
    ], milestones:[] } };
    const currentWorkspace = { ...workspace, asset_overview:saved, attempts:[], documents:[] };
    const state = { revision:0, attempt_ordinal:1, attempt_limit:1, sent:false, outcome:null,
      notes:"", document_ids:[], sent_filenames:[], selection:null, downloaded_formats:[],
      stopped:false, completed:false, accepted_document_ids:[] };
    const closed = { cases:[] };
    const mutations = [];
    let failedResponse = false;
    const fixture = await installFixtures(page, {
      authenticated:true,
      extraReads:{
        [`/cases/${caseId}/workspace`]:currentWorkspace,
        [`/cases/${caseId}/asset-mediation/1`]:state,
        "/api/v1/closed-cases":closed,
      },
      mutationHandler:request => {
        if (request.url().includes("/asset-overview/exports/")) {
          state.selection = request.postDataJSON();
          state.downloaded_formats.push(request.url().split("/").at(-1));
          state.revision++;
          return { body:"PK-test-document", contentType:"application/octet-stream" };
        }
        if (request.url().endsWith(`/cases/${caseId}/close`)) {
          expect(request.postDataJSON()).toEqual({ reason:"stopped" });
          expect(state.outcome).toBe("rejected");
          currentWorkspace.case = { ...currentWorkspace.case, closed_at:closedAt, closed_reason:"stopped" };
          fixture.setHasCase(false);
          closed.cases.push({ id:caseId, title:"Closed rejected case",
            status:currentWorkspace.case.status, closed_at:closedAt, closed_reason:"stopped" });
          return { body:currentWorkspace.case };
        }
        if (!request.url().endsWith("/asset-mediation")) return null;
        const payload = request.postDataJSON();
        mutations.push(payload);
        expect(payload.expected_revision).toBe(state.revision);
        if (payload.action === "sent") {
          expect(payload.confirm).toBe(true);
          expect(payload.selection).toEqual(state.selection);
          expect(new Set(state.downloaded_formats)).toEqual(new Set(["docx", "xlsx"]));
          state.sent = true;
          state.sent_filenames = ["cr2a-proposal-draft.docx", "property-schedule-draft.xlsx"];
          currentWorkspace.attempts.push({ ordinal:1, frozen:true, profile:{ metadata:{ asset_overview:saved } } });
        } else if (payload.action === "response") {
          if (!failedResponse) {
            failedResponse = true;
            return { status:503, body:{ detail:"Mediation response was not saved. Retry." } };
          }
          state.outcome = payload.outcome;
          state.notes = payload.notes;
        } else if (payload.action === "complete") {
          expect(state.outcome).toBe("accepted");
          state.completed = true;
        } else if (payload.action === "reset_response") {
          expect(state.outcome).toBe("accepted");
          state.outcome = null;
        }
        state.revision++;
        return { body:state };
      },
    });
    await page.goto(`${origin}/case/assets?case_id=${caseId}`);
    const sent = page.getByRole("button", { name:"I reviewed and sent the final documents", exact:true });
    await expect(sent).toBeVisible();
    await expect(sent).toBeDisabled();
    await expect(page.locator("#settlement-demo-response-preview-case")).not.toContainText("fictional");
    for (const name of ["Download CR 2A Word draft", "Download property schedule Excel"]) {
      const downloading = page.waitForEvent("download");
      await page.getByRole("button", { name, exact:true }).click();
      await downloading;
    }
    await expect(sent).toBeEnabled();
    await sent.click();
    await expect(page.locator("#app-dialog")).toBeVisible();
    await expect(page.locator("#app-dialog-title")).toHaveText("Confirm proposal delivery");
    await page.locator("#app-dialog-confirm").click();
    await expect(page.locator("#settlement-demo-response-files-case")).toBeVisible();
    await expect(sent).toBeDisabled();
    await expect(page.locator("#settlement-start-date-case")).toBeDisabled();
    await expect(page.getByRole("slider", { name:"Percentage of net change allocated to you" })).toBeDisabled();
    const counteroffer = page.locator('#settlement-demo-response-files-case input[value="counteroffer"]');
    await counteroffer.click();
    await expect(page.locator("#settlement-demo-response-status-case")).toContainText("not saved");
    await counteroffer.check();
    await expect(page.locator("#settlement-demo-counteroffer-panel-case")).toBeVisible();
    await expect(page.locator("#settlement-demo-counteroffer-panel-case textarea, #settlement-demo-counteroffer-panel-case input[type=file]")).toHaveCount(0);
    await expect(page.locator("#settlement-demo-counteroffer-limit-case")).toBeHidden();
    const counterofferNext = page.locator("#settlement-demo-add-counteroffer-case");
    await expect(counterofferNext).toBeVisible();
    await expect(counterofferNext).toBeEnabled();
    await expect(page.locator("#settlement-demo-response-status-case")).toHaveText("");
    const mutationCount = mutations.length;
    const nextUrl = page.url();
    await counterofferNext.scrollIntoViewIfNeeded();
    const nextBounds = await counterofferNext.boundingBox();
    expect(nextBounds).not.toBeNull();
    await page.mouse.click(nextBounds.x + nextBounds.width / 2, nextBounds.y + nextBounds.height / 2);
    await expect(page.locator("#app-dialog")).toBeVisible();
    await expect(page.locator("#app-dialog-title")).toHaveText("Attempt limit reached");
    await expect(page.locator("#app-dialog-description")).toContainText("free attempt");
    await page.locator("#app-dialog-cancel").click();
    await counterofferNext.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#app-dialog")).toBeVisible();
    await page.locator("#app-dialog-cancel").click();
    expect(mutations.length).toBe(mutationCount);
    expect(page.url()).toBe(nextUrl);
    await page.reload();
    await expect(counterofferNext).toBeVisible();
    await expect(counterofferNext).toHaveAttribute("aria-disabled", "false");
    await expect(sent).toBeDisabled();
    await page.locator(`#settlement-demo-response-files-case input[value="${outcome}"]`).check();
    if (outcome === "accepted") {
      await page.locator("#settlement-demo-response-next-case").click();
      await expect(page).toHaveURL(new RegExp("/settlement-completion\\?case_id="));
      await expect(page.locator("#settlement-completion-demo-content")).toBeVisible();
      await expect(page.locator("#settlement-completion-status")).toContainText("Your accepted offer is confirmed");
      await expect(page.locator("#settlement-completion-page input[type=file]")).toHaveCount(0);
      await expect(page.locator("#settlement-completion-page .settlement-completion-actions > :visible")).toHaveCount(2);
      await expect(page.getByRole("button", { name:"Close your case", exact:true })).toBeVisible();
      await page.getByRole("link", { name:"Back to attempt #1", exact:true }).click();
      await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}&attempt=1`);
      expect(state.completed).toBe(false);
      expect(state.outcome).toBeNull();
      expect(state.notes).toBe("");
      await expect(page.getByRole("button", { name: "Offer Accepted", exact: true })).toHaveCount(0);
    } else {
      await expect(page.locator("#settlement-demo-next-attempt-case")).toHaveAttribute("aria-disabled", "false");
      await page.locator("#settlement-demo-stop-case").click();
      await expect(page.locator("#app-dialog")).toBeVisible();
      await expect(page.locator("#app-dialog-title")).toHaveText("Close your case?");
      await expectButtonOnlyCloseDialog(page);
      await page.locator("#app-dialog-confirm").click();
      await expect(page).toHaveURL(`${origin}/?view=account`);
      await expect(page.locator("#closed-case-list")).toContainText("stopped");
      expect(state.stopped).toBe(false);
    }
    expect(mutations.some(item => item.action === "continue")).toBe(false);
    await fixture.verify();
  });
}

for (const { plan, limit, current, viewing, closed, stopped, finalized, remaining } of [
  { plan:"pro", limit:10, current:1, viewing:1, closed:false, remaining:9 },
  { plan:"pro", limit:10, current:2, viewing:2, closed:false, remaining:8 },
  { plan:"pro", limit:10, current:9, viewing:9, closed:false, remaining:1 },
  { plan:"pro", limit:10, current:10, viewing:10, closed:false, remaining:0 },
  { plan:"pro", limit:10, current:11, viewing:11, closed:false, remaining:0 },
  { plan:"essential", limit:3, current:2, viewing:2, closed:false, remaining:1 },
  { plan:"free", limit:1, current:1, viewing:1, closed:false, remaining:0 },
  { plan:"pro", limit:10, current:3, viewing:1, closed:false, remaining:9 },
  { plan:"pro", limit:10, current:10, viewing:2, closed:false, remaining:8 },
  { plan:"pro", limit:10, current:3, viewing:3, closed:true, remaining:7 },
  { plan:"pro", limit:10, current:3, viewing:3, stopped:true, remaining:7 },
  { plan:"pro", limit:10, current:3, viewing:3, finalized:true, remaining:7 },
]) {
  test(`rejection shows ${remaining} remaining for ${plan}, current ${current}, viewing ${viewing}, closed ${Boolean(closed)}, stopped ${Boolean(stopped)}, finalized ${Boolean(finalized)}`, async ({ page }) => {
    const state = { revision:1, attempt_ordinal:viewing, attempt_limit:limit, sent:true, outcome:"rejected",
      notes:"", document_ids:[], sent_filenames:[], selection:null, downloaded_formats:[],
      stopped:Boolean(stopped), completed:false, accepted_document_ids:[] };
    const saved = { ...workspace,
      case:{ ...workspace.case, ...(closed ? { closed_at:"2026-01-01T00:00:00Z" } : {}),
        ...(finalized ? { status:"finalized" } : {}) },
      attempts:[...new Set([viewing, current])].map(ordinal => ({ ordinal, frozen:true,
        profile:{ ...workspace.case, metadata:{ asset_overview:workspace.asset_overview } } })),
    };
    const fixture = await installFixtures(page, { authenticated:true, extraReads:{
      "/api/billing/account/entitlement":{ status:"free", plan, attempt_limit:limit },
      [`/cases/${caseId}/workspace`]:saved,
      [`/cases/${caseId}/asset-mediation/${viewing}`]:state,
    } });
    await page.goto(`${origin}/case/assets?case_id=${caseId}&attempt=${viewing}`);
    const label = plan[0].toUpperCase() + plan.slice(1);
    const message = `Your ${label} plan allows ${limit} attempt${limit === 1 ? "" : "s"}. You ${viewing < current ? "had" : "have"} ${remaining} more attempt${remaining === 1 ? "" : "s"}.`;
    for (let load = 0; load < 2; load++) {
      if (load) await page.reload();
      await expect(page.locator("#settlement-demo-rejection-limit-case")).toHaveText(message);
      if (closed || stopped || finalized || viewing !== current) await expect(page.locator("#settlement-demo-next-attempt-case")).toBeDisabled();
    }
    fixture.verify();
  });
}

for (const { ordinal, limit, closed } of [
  { ordinal:1, limit:1, closed:false },
  { ordinal:3, limit:3, closed:false },
  { ordinal:2, limit:3, closed:false },
  { ordinal:2, limit:3, closed:true },
]) {
  test(`counteroffer footer reflects actual quota at ${ordinal}/${limit}, closed=${closed}`, async ({ page }) => {
    const state = { revision:1, attempt_ordinal:ordinal, attempt_limit:limit, sent:true, outcome:"counteroffer",
      notes:"Saved counteroffer", document_ids:[], sent_filenames:[], selection:null, downloaded_formats:[],
      stopped:false, completed:false, accepted_document_ids:[] };
    const currentWorkspace = { ...workspace,
      case:{ ...workspace.case, ...(closed ? { closed_at:"2026-01-01T00:00:00Z" } : {}) },
      attempts:[{ ordinal, frozen:true, profile:{ metadata:{ asset_overview:workspace.asset_overview } } }],
    };
    const fixture = await installFixtures(page, {
      authenticated:true,
      extraReads:{
        [`/cases/${caseId}/workspace`]:currentWorkspace,
        [`/cases/${caseId}/asset-mediation/${ordinal}`]:state,
      },
    });
    await page.goto(`${origin}/case/assets?case_id=${caseId}`);
    for (let load = 0; load < 2; load++) {
      if (load) await page.reload();
      await expect(page.locator("#settlement-demo-counteroffer-limit-case")).toBeHidden();
      await expect(page.locator("#settlement-demo-counteroffer-panel-case textarea, #settlement-demo-counteroffer-panel-case input[type=file]")).toHaveCount(0);
      if (closed) await expect(page.locator("#settlement-demo-add-counteroffer-case")).toBeDisabled();
      else await expect(page.locator("#settlement-demo-add-counteroffer-case")).toBeEnabled();
      expect(state.notes).toBe("Saved counteroffer");
      if (ordinal >= limit) {
        await expect(page.locator("#settlement-demo-rejection-choices-case")).toBeHidden();
        await expect(page.locator("#settlement-demo-response-status-case")).toHaveText("");
      }
    }
    fixture.verify();
  });
}

for (const { plan, limit, outcome } of [
  { plan:"essential", limit:3, outcome:"counteroffer" },
  { plan:"essential", limit:3, outcome:"rejected" },
  { plan:"pro", limit:10, outcome:"counteroffer" },
  { plan:"pro", limit:10, outcome:"rejected" },
]) {
  test(`${plan} limit prompts without creating an attempt after ${outcome}`, async ({ page }) => {
    const state = { revision:1, attempt_ordinal:limit, attempt_limit:limit, sent:true, outcome,
      notes:"Retained", document_ids:[], sent_filenames:[], downloaded_formats:[],
      stopped:false, completed:false, accepted_document_ids:[] };
    const fixture = await installFixtures(page, { authenticated:true,
      extraReads:{
        "/api/billing/account/entitlement":{ status:"paid", plan, attempt_limit:limit },
        [`/cases/${caseId}/workspace`]:{ ...workspace,
          attempts:[{ ordinal:limit, frozen:true, profile:{ ...workspace.case,
            metadata:{ asset_overview:workspace.asset_overview } } }] },
        [`/cases/${caseId}/asset-mediation/${limit}`]:state,
      },
    });
    await page.goto(`${origin}/case/assets?case_id=${caseId}`);
    const next = outcome === "counteroffer"
      ? page.locator("#settlement-demo-add-counteroffer-case")
      : page.locator("#settlement-demo-next-attempt-case");
    await next.click();
    await expect(page.locator("#app-dialog-title")).toHaveText("Attempt limit reached");
    await expect(page.locator("#app-dialog-description")).toContainText(
      plan === "pro" ? "Go to Account to manage your case" : "Would you like to upgrade to Pro?",
    );
    if (plan === "essential") {
      await page.locator("#app-dialog-cancel").click();
      await expect(next).toBeVisible();
      await next.click();
    }
    await expect(page.locator("#app-dialog-confirm")).toHaveText("Go to Account");
    await page.locator("#app-dialog-confirm").click();
    await expect(page).toHaveURL(`${origin}/?view=account`);
    expect(fixture.requests.filter(request => request.startsWith("POST ") && request.endsWith("/asset-mediation"))).toEqual([]);
    fixture.verify();
  });
}

test("cross-case cumulative Essential limit shows popup when Next is pressed", async ({ page }) => {
  const row = { key:"document:test", name:"Fictional home", kind:"asset", category:"Home equity",
    description:"Fictional home", observed_date:"2026-01-01", acquisition_method:null,
    ownership:"Joint", title_status:"joint", you_cents:5000, other_cents:5000, amount_cents:10000 };
  const state = { revision:1, attempt_ordinal:2, attempt_limit:3,
    attempts_used:3, attempts_remaining:0, sent:true, outcome:"counteroffer",
    notes:"", document_ids:[], sent_filenames:[], downloaded_formats:[], stopped:false, completed:false,
    selection:{ expected_revision:1, attempt_ordinal:2, start_date:"2024-01-01", end_date:"2026-01-01",
      community_share_bps:5000, proposal_date:"2026-01-01", proposal_rows:[row] },
    counteroffer_basis:[], counteroffer_rows:[] };
  const fixture = await installFixtures(page, { authenticated:true, extraReads:{
    "/api/billing/account/entitlement":{ status:"paid", plan:"essential", attempt_limit:3,
      attempts_used:3, attempts_remaining:0 },
    [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:{
      revision:1, overview:{ snapshots:[{ date:"2026-01-01", balances:[{
        category:"Home equity", you_cents:5000, other_cents:5000,
      }]}], document_assets:[], intake_assets:[] } },
      attempts:[{ ordinal:2, frozen:true, profile:{ ...workspace.case } }] },
    [`/cases/${caseId}/asset-mediation/2`]:state,
  } });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  await page.locator("#settlement-demo-add-counteroffer-case").click();
  await expect(page.locator("#app-dialog")).toBeVisible();
  await expect(page.locator("#app-dialog-title")).toHaveText("Attempt limit reached");
  await expect(page.locator("#app-dialog-description")).toContainText("3 Essential account attempts");
  await page.locator("#app-dialog-cancel").click();
  fixture.verify();
});

test("attempt limit account navigation protects unsaved counteroffer edits", async ({ page }) => {
  const asset = manualIntakeAssetRows()[0];
  Object.assign(asset, { amount_cents:10000, you_cents:5000, other_cents:5000,
    category:"Cash and savings", ownership:"Joint", title_status:"joint" });
  const overview = { revision:1, overview:{ snapshots:[], document_assets:[], intake_assets:[asset],
    milestones:[{ label:"Petition filing", date:"2026-01-01", intake_key:"petition" }] } };
  const row = { key:`document:${asset.id}`, name:asset.name, kind:asset.kind, category:asset.category,
    description:asset.description, observed_date:asset.as_of_date, acquisition_method:null,
    ownership:asset.ownership, title_status:asset.title_status, you_cents:5000, other_cents:5000, amount_cents:10000 };
  const state = { revision:1, attempt_ordinal:3, attempt_limit:3, sent:true, outcome:"counteroffer",
    notes:"", document_ids:[], sent_filenames:[], downloaded_formats:[], stopped:false, completed:false,
    selection:{ expected_revision:1, attempt_ordinal:3, start_date:"2024-01-01", end_date:"2026-01-01",
      community_share_bps:5000, proposal_date:"2026-01-01", proposal_rows:[row] },
    counteroffer_basis:[], counteroffer_rows:[] };
  const fixture = await installFixtures(page, { authenticated:true, extraReads:{
    "/api/billing/account/entitlement":{ status:"paid", plan:"essential", attempt_limit:3 },
    [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:overview,
      attempts:[{ ordinal:3, frozen:true, profile:{ ...workspace.case, metadata:{ asset_overview:overview } } }] },
    [`/cases/${caseId}/asset-mediation/3`]:state,
  } });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const savings = page.getByRole("region", { name:"Manual savings counter offer" });
  await savings.getByRole("button", { name:"Enter the counter offer details" }).click();
  const amount = savings.getByLabel("Manual savings — Counter offer — You", { exact:true });
  await amount.fill("42");
  await page.locator("#settlement-demo-add-counteroffer-case").click();
  await page.locator("#app-dialog-confirm").click();
  await expect(page.locator("#app-dialog-title")).toHaveText("Unsaved counteroffer");
  await page.locator("#app-dialog-cancel").click();
  await expect(amount).toHaveValue("42");
  await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}`);
  fixture.verify();
});

test("counteroffer can open the next attempt without notes or attachments", async ({ page }) => {
  const categories = ["Home equity", "Retirement accounts", "Cash and savings", "Vehicles", "Debt"];
  const loan = { ...manualIntakeAssetRows()[1], as_of_date:"2023-01-01", you_cents:-2500, other_cents:-2500 };
  const saved = { revision:1, overview:{ snapshots:[
    { date:"2020-01-01", balances:categories.map(category => ({ category, you_cents:10000, other_cents:20000 })) },
    { date:"2023-01-01", balances:categories.map(category => ({ category, you_cents:20000, other_cents:30000 })) },
  ], milestones:[], intake_assets:[loan] } };
  const selection = { expected_revision:1, attempt_ordinal:1, start_date:"2020-01-01", end_date:"2023-01-01", community_share_bps:5000 };
  const state = { revision:1, attempt_ordinal:1, attempt_limit:3, sent:true, outcome:"counteroffer",
    notes:"", document_ids:[], sent_filenames:["cr2a-proposal-draft.docx", "property-schedule-draft.xlsx"],
    selection, downloaded_formats:["docx", "xlsx"], stopped:false, completed:false, accepted_document_ids:[],
    counteroffer_rows:[
      { key:"category:Home equity", you_cents:12500, other_cents:37500, amount_cents:50000 },
      { key:`document:${loan.id}`, you_cents:0, other_cents:-5000, amount_cents:-5000 },
      { key:"document:unmatched", you_cents:10000, other_cents:10000, amount_cents:20000 },
    ] };
  const nextState = { ...state, revision:0, attempt_ordinal:2, sent:false, outcome:null,
    sent_filenames:[], selection:null, downloaded_formats:[], counteroffer_rows:[] };
  const currentWorkspace = { ...workspace, asset_overview:saved,
    attempts:[{ ordinal:1, frozen:true, profile:{ metadata:{ asset_overview:saved } } }], documents:[] };
  const fixture = await installFixtures(page, {
    authenticated:true,
    extraReads:{
      "/api/billing/account/entitlement":{ status:"paid" },
      [`/cases/${caseId}/workspace`]:currentWorkspace,
      [`/cases/${caseId}/asset-mediation/1`]:state,
      [`/cases/${caseId}/asset-mediation/2`]:nextState,
    },
    mutationHandler:request => {
      if (request.url().endsWith("/asset-mediation")) {
        const payload = request.postDataJSON();
        expect(payload.expected_revision).toBe(state.revision);
        if (payload.action === "response") {
          state.notes = payload.notes;
          state.revision++;
          return { body:state };
        }
        if (payload.action === "continue") {
          nextState.notes = state.notes;
          nextState.document_ids = [...state.document_ids];
          currentWorkspace.attempts.push({ ordinal:2, frozen:false, profile:{ metadata:{ asset_overview:saved } } });
          return { body:nextState };
        }
      }
      return null;
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const timeline = page.locator("#demo-attempt-progress-list button[data-ordinal]");
  await expect(timeline).toHaveCount(1);
  await expect(timeline.first()).toHaveAttribute("data-ordinal", "1");
  await expect(page.locator("#settlement-demo-add-counteroffer-case")).toBeVisible();
  await expect(page.locator("#settlement-demo-add-counteroffer-case")).toHaveAttribute("aria-disabled", "false");
  await page.locator("#settlement-demo-add-counteroffer-case").click();
  await expect(page.locator('#demo-attempt-progress-list button[aria-current="step"]')).toContainText("2nd Attempt");
  await expect(timeline).toHaveCount(2);
  expect(await timeline.evaluateAll(buttons => buttons.map(button => Number(button.dataset.ordinal)))).toEqual([1, 2]);
  await expect(page.locator("#settlement-demo-mark-sent-case")).toBeDisabled();
  await expect(page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first()).toBeEnabled();
  await expect(page.locator("#settlement-start-date-case")).toBeEnabled();
  await expect(page.locator("#settlement-demo-response-files-case")).toBeHidden();
  const comparison = page.locator("#asset-table-rows-case");
  const caption = page.locator("#asset-year-caption-case");
  const legend = caption.getByText("($) : Counter offer from 1st attempt", { exact:true });
  const home = comparison.getByRole("row", { name:/^Home equity/ });
  const loanRow = comparison.getByRole("row", { name:/^Manual loan/ });
  await expect(home.getByRole("cell").nth(0)).toHaveText(/\$200\s*\(\$125\)/);
  await expect(home.getByRole("cell").nth(1)).toHaveText(/\$300\s*\(\$375\)/);
  await expect(home.getByRole("cell").nth(2)).toHaveText("$500");
  await expect(loanRow.locator(".case-counteroffer-amount-note")).toHaveText(["($0)", "(-$50)"]);
  const notes = comparison.locator(".case-counteroffer-amount-note");
  await expect(notes).toHaveCount(4);
  await expect(notes.first()).toHaveCSS("font-weight", "400");
  await expect(legend).toHaveCSS("font-weight", "400");
  await expect(page.locator("#asset-table-total-case").locator(".case-counteroffer-amount-note")).toHaveCount(0);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height:900 });
    await expect(legend).toBeVisible();
    const [titleBox, legendBox, panelBox] = await Promise.all([
      caption.getByText("Balance sheet as of 2023-01-01", { exact:true }).boundingBox(),
      legend.boundingBox(), page.locator("#asset-year-panel-case").boundingBox(),
    ]);
    expect(legendBox.x).toBeGreaterThanOrEqual(titleBox.x + titleBox.width);
    expect(legendBox.x + legendBox.width).toBeLessThanOrEqual(panelBox.x + panelBox.width);
    expect(Math.abs(legendBox.y - titleBox.y)).toBeLessThan(2);
  }
  await page.reload();
  await expect(legend).toBeVisible();
  currentWorkspace.attempts.push({ ordinal:3, frozen:false, profile:{ metadata:{ asset_overview:saved } } });
  await page.goto(`${origin}/case/assets?case_id=${caseId}&attempt=3`);
  await expect(page.locator("#demo-attempt-progress-status")).toHaveText("3rd Attempt is current.");
  await expect(comparison.locator(".case-counteroffer-amount-note")).toHaveCount(0);
  await expect(caption).not.toContainText("Counter offer from");
  fixture.verify();
});

for (const { ordinal, limit } of [{ ordinal:1, limit:1 }, { ordinal:3, limit:3 }, { ordinal:2, limit:3 }, { ordinal:3, limit:null }]) {
  test(`rejected offer continuation uses quota dialog only when exhausted at ${ordinal}/${limit}`, async ({ page }) => {
    const state = { revision:1, attempt_ordinal:ordinal, attempt_limit:limit, sent:true, outcome:"rejected",
      notes:"Saved response", document_ids:[], sent_filenames:[], selection:null, downloaded_formats:[],
      stopped:false, completed:false, accepted_document_ids:[] };
    const nextState = { ...state, revision:0, attempt_ordinal:ordinal + 1, sent:false, outcome:null };
    const currentWorkspace = { ...workspace,
      attempts:[{ ordinal, frozen:true, profile:{ metadata:{ asset_overview:workspace.asset_overview } } }],
    };
    const mutations = [];
    const fixture = await installFixtures(page, {
      authenticated:true,
      extraReads:{
        [`/cases/${caseId}/workspace`]:currentWorkspace,
        [`/cases/${caseId}/asset-mediation/${ordinal}`]:state,
        [`/cases/${caseId}/asset-mediation/${ordinal + 1}`]:nextState,
      },
      mutationHandler:request => {
        if (!request.url().endsWith("/asset-mediation")) return null;
        const payload = request.postDataJSON();
        mutations.push(payload.action);
        if (payload.action === "response") {
          state.revision++;
          return { body:state };
        }
        if (payload.action === "continue") {
          currentWorkspace.attempts.push({ ordinal:ordinal + 1, frozen:false,
            profile:{ metadata:{ asset_overview:workspace.asset_overview } } });
          return { body:nextState };
        }
        return null;
      },
    });
    await page.goto(`${origin}/case/assets?case_id=${caseId}`);
    const next = page.locator("#settlement-demo-next-attempt-case");
    await expect(next).toBeVisible();
    if (limit != null && ordinal >= limit) {
      await expect(next).toHaveAttribute("aria-disabled", "false");
      const currentUrl = page.url();
      await next.scrollIntoViewIfNeeded();
      const bounds = await next.boundingBox();
      await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
      await expect(page.locator("#app-dialog-title")).toHaveText("Attempt limit reached");
      await expect(page.locator("#app-dialog-description")).toContainText(
        limit === 3 ? "3 Essential attempts" : "free attempt",
      );
      await page.locator("#app-dialog-cancel").click();
      await page.reload();
      await expect(next).toBeVisible();
      await expect(next).toHaveAttribute("aria-disabled", "false");
      await expect(next).toHaveJSProperty("disabled", false);
      await next.focus();
      await expect(next).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.locator("#app-dialog")).toBeVisible();
      await expect(page.locator("#app-dialog-title")).toHaveText("Attempt limit reached");
      await page.locator("#app-dialog-cancel").click();
      expect(mutations).toEqual([]);
      expect(page.url()).toBe(currentUrl);
    } else {
      await expect(next).toHaveAttribute("aria-disabled", "false");
      if (limit == null) {
        await expect(page.locator("#settlement-demo-rejection-limit-case"))
          .toContainText("Preparing another attempt does not use a credit.");
      }
      await next.click();
      await expect(page.locator('#demo-attempt-progress-list button[aria-current="step"]'))
        .toContainText(ordinal === 3 ? "4th Attempt" : "3rd Attempt");
      expect(mutations).toEqual(["response", "continue"]);
      await expect(page.locator("#app-dialog")).not.toBeVisible();
    }
    fixture.verify();
  });
}

for (const inactive of ["stopped", "closed", "finalized", "historical"]) {
  test(`rejected offer continuation remains disabled for ${inactive} cases`, async ({ page }) => {
    const state = { revision:1, attempt_ordinal:1, attempt_limit:1, sent:true, outcome:"rejected",
      notes:"", document_ids:[], sent_filenames:[], selection:null, downloaded_formats:[],
      stopped:inactive === "stopped", completed:false, accepted_document_ids:[] };
    const currentWorkspace = { ...workspace,
      case:{ ...workspace.case,
        ...(inactive === "closed" ? { closed_at:"2026-01-01T00:00:00Z" } : {}),
        ...(inactive === "finalized" ? { status:"finalized" } : {}),
      },
      attempts:[{ ordinal:1, frozen:true, profile:{ metadata:{ asset_overview:workspace.asset_overview } } },
        ...(inactive === "historical" ? [{ ordinal:2, frozen:false }] : [])],
    };
    const fixture = await installFixtures(page, {
      authenticated:true,
      extraReads:{
        [`/cases/${caseId}/workspace`]:currentWorkspace,
        [`/cases/${caseId}/asset-mediation/1`]:state,
      },
    });
    await page.goto(`${origin}/case/assets?case_id=${caseId}${inactive === "historical" ? "&attempt=1" : ""}`);
    await expect(page.locator("#settlement-demo-next-attempt-case")).toBeDisabled();
    const close = page.locator("#settlement-demo-stop-case");
    await expect(close).toBeDisabled();
    await close.dispatchEvent("click");
    await expect(page.locator("#app-dialog")).not.toBeVisible();
    fixture.verify();
  });
}

for (const reopened of [false, true]) {
  for (const width of [1280, 320]) {
    test(`final rejected offer retry and reversible closure: reopened=${reopened} at ${width}px`, async ({ page }) => {
      const state = {
        revision:3, attempt_ordinal:3, attempt_limit:3, sent:true, outcome:"rejected",
        notes:"Retained counteroffer notes", document_ids:[], sent_filenames:["sent.docx", "sent.xlsx"],
        selection:null, downloaded_formats:["docx", "xlsx"], stopped:false,
        completed:reopened, attempts_locked:reopened,
      };
      const saved = { ...workspace, case:{ ...workspace.case,
        attempts_locked_at:reopened ? closedAt : null },
        attempts:[1, 2, 3].map(ordinal => ({ ordinal, frozen:true,
          profile:{ metadata:{ asset_overview:workspace.asset_overview } } })),
      };
      const closedCases = { cases:[] };
      const closures = [];
      let response = "failure";
      let releaseClose;
      const fixture = await installFixtures(page, {
        authenticated:true,
        extraReads:{
          [`/cases/${caseId}/workspace`]:saved,
          [`/cases/${caseId}/asset-mediation/3`]:state,
          "/api/v1/closed-cases":closedCases,
        },
        mutationHandler:async request => {
          expect(new URL(request.url()).pathname).toBe(`/cases/${caseId}/close`);
          expect(request.postDataJSON()).toEqual({ reason:"stopped" });
          closures.push(request.postDataJSON());
          if (response === "failure") return { status:503, body:{ detail:"Closure unavailable. Please retry." } };
          if (response === "unverified") return { body:{ status:"settlement", closed_at:null } };
          if (response === "wrong-case") return { body:{ id:"another-case", closed_at:closedAt } };
          await new Promise(resolve => { releaseClose = resolve; });
          saved.case = { ...saved.case, closed_at:closedAt, closed_reason:"stopped" };
          fixture.setHasCase(false);
          closedCases.cases.push({ id:caseId, title:"Closed rejected case",
            status:saved.case.status, closed_at:closedAt, closed_reason:"stopped" });
          return { body:saved.case };
        },
      });
      await page.setViewportSize({ width, height:1000 });
      const attemptUrl = `${origin}/case/assets?case_id=${caseId}&attempt=3`;
      await page.goto(attemptUrl);
      const retry = page.locator("#settlement-demo-next-attempt-case");
      const close = page.locator("#settlement-demo-stop-case");
      const status = page.locator("#settlement-demo-response-status-case");
      await expect(page.locator("#settlement-demo-response-next-case")).toBeHidden();
      await expect(retry).toHaveText("Try another attempt");
      await expect(close).toHaveText("Close Case");
      await expect(retry).toBeEnabled();
      await expect(close).toBeEnabled();
      const a = await retry.boundingBox();
      const b = await close.boundingBox();
      expect(Math.abs(a.y - b.y)).toBeLessThan(1);
      expect(a.x + a.width).toBeLessThanOrEqual(b.x);
      expect(b.x + b.width).toBeLessThanOrEqual(width);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await retry.focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("#app-dialog-title")).toHaveText("Attempt limit reached");
      await page.locator("#app-dialog-cancel").click();
      await close.click();
      await expectButtonOnlyCloseDialog(page);
      await expect(page.locator("#app-dialog-description")).toContainText("reopen");
      await page.locator("#app-dialog-cancel").click();
      expect(closures).toHaveLength(0);
      for (const mode of ["failure", "unverified", "wrong-case"]) {
        response = mode;
        const beforeClose = closures.length;
        await close.click();
        await page.locator("#app-dialog-confirm").click();
        await expect.poll(() => closures.length).toBe(beforeClose + 1);
        await expect(status).toContainText(mode === "failure" ? "Closure unavailable" : "closure could not be verified");
        await expect(status).toHaveAttribute("data-kind", "error");
        await expect(page).toHaveURL(attemptUrl);
        await expect(close).toBeEnabled();
        await expect(retry).toBeEnabled();
      }
      response = "success";
      await close.click();
      await page.locator("#app-dialog-confirm").click();
      await expect.poll(() => Boolean(releaseClose)).toBe(true);
      await expect(close).toBeDisabled();
      await expect(retry).toBeDisabled();
      await expect(page.locator('#settlement-demo-response-files-case input[value="accepted"]')).toBeDisabled();
      releaseClose();
      await expect(page).toHaveURL(`${origin}/?view=account`);
      await expect(page.locator("#closed-case-list")).toContainText("stopped");
      expect(saved.case.attempts_locked_at).toBe(reopened ? closedAt : null);
      expect(state.notes).toBe("Retained counteroffer notes");
      expect(state.stopped).toBe(false);
      expect(closures).toHaveLength(4);
      fixture.verify();
    });
  }
}

test("comparison selected dates include matching milestone names without changing date selection", async ({ page }) => {
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:{
      revision:1, overview:{
        snapshots:[{ date:"2024-01-01", balances:[] }],
        milestones:[
          { label:"Marriage", date:"2025-01-01", intake_key:"marriage" },
          { label:"Petition filing", date:"2026-01-01", intake_key:"petition" },
          { label:"Custom review", date:"2026-01-01" },
        ],
      },
    } } },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const selected = page.locator("#asset-selected-year-case");
  const caption = page.locator("#asset-year-caption-case");
  const range = page.locator("#asset-year-range-case");
  await expect(selected).toHaveText("2026-01-01 (Petition filing, Custom review)");
  await expect(caption).toHaveText("Balance sheet as of 2026-01-01 (Petition filing, Custom review)");
  await expect(range).toHaveAttribute("aria-valuetext", "2026-01-01 (Petition filing, Custom review)");
  const milestone = page.locator("#asset-milestone-selector-case");
  const marker = page.locator("#asset-chart-milestones-case line");
  await milestone.selectOption({ label:"Custom review" });
  await expect(milestone.locator("option:checked")).toHaveText("Custom review");
  await expect(page.locator("#asset-milestone-status-case")).toHaveText("Highlighted: Custom review (2026-01-01)");
  await expect(marker).toHaveCount(1);
  expect(await marker.evaluate(line => line.getTotalLength())).toBeGreaterThan(0);
  await expect(marker).toHaveCSS("stroke-width", "2px");
  const laterX = await marker.getAttribute("x1");
  await milestone.selectOption("2025-01-01");
  await expect(milestone).toHaveValue("2025-01-01");
  await expect(selected).toHaveText("2025-01-01 (Marriage)");
  await expect(marker).not.toHaveAttribute("x1", laterX);
  await milestone.selectOption("");
  await expect(milestone).toHaveValue("");
  await expect(marker).toHaveCount(0);
  await expect(selected).toHaveText("2025-01-01 (Marriage)");
  await page.locator("#asset-year-previous-case").click();
  await expect(selected).toHaveText("2024-01-01");
  await expect(caption).toHaveText("Balance sheet as of 2024-01-01");
  await expect(range).toHaveAttribute("aria-valuetext", "2024-01-01");
  await range.press("ArrowRight");
  await expect(selected).toHaveText("2025-01-01 (Marriage)");
  fixture.verify();
});

test("case milestone balance sheets carry the latest earlier category value without borrowing future values", async ({ page }) => {
  const overview = { revision:1, overview:{
    milestones:[
      { label:"Before acquisition", date:"2023-01-01" },
      { label:"Marriage", date:"2025-01-01", intake_key:"marriage" },
      { label:"Petition filing", date:"2026-01-01", intake_key:"petition" },
    ],
    snapshots:[
      { date:"2024-01-01", balances:[{ category:"Cash and savings", you_cents:100000, other_cents:0 }] },
      { date:"2025-06-01", balances:[{ category:"Cash and savings", you_cents:150000, other_cents:null }] },
      { date:"2027-01-01", balances:[{ category:"Cash and savings", you_cents:999999, other_cents:0 }] },
    ],
  } };
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:overview } },
    mutationHandler:request => {
      if (!request.url().endsWith("/asset-overview")) return null;
      const payload = request.postDataJSON();
      expect(payload.overview.milestones.find(item => item.intake_key === "marriage").date).toBe("2025-02-01");
      Object.assign(overview, { revision:overview.revision+1, overview:payload.overview });
      return { body:overview };
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const selector = page.locator("#asset-milestone-selector-case");
  await selector.selectOption("2025-01-01");
  const cash = page.locator("#asset-table-rows-case tr").filter({ hasText:"Cash and savings" });
  await expect(cash.locator("td").first()).toHaveText("$1,000");
  await expect(cash).toContainText("Carried forward from 2024-01-01");
  await selector.selectOption("2026-01-01");
  await expect(cash.locator("td").first()).toHaveText("$1,500");
  await expect(cash.locator("td").nth(1)).toHaveText("$0");
  await selector.selectOption("2023-01-01");
  await expect(cash.locator("td").first()).toHaveText("$0");
  await page.locator("#milestone-manager-case summary").click();
  const marriage = page.locator("#standard-milestone-list-case li").filter({ hasText:"Marriage" });
  await expect(marriage.getByRole("button", { name:"Remove", exact:true, includeHidden:true })).toHaveCount(0);
  await marriage.getByRole("button", { name:"Edit", exact:true }).click();
  await page.getByLabel("Milestone date", { exact:true }).fill("2025-02-01");
  await page.getByRole("button", { name:"Save date", exact:true }).click();
  await expect(page.locator("#standard-milestone-list-case")).toContainText("2025-02-01");
  expect(overview.overview.snapshots[0].balances[0].you_cents).toBe(100000);
  fixture.verify();
});

test("case document history uses the nearest earlier observation and saves carried edits as a new date", async ({ page }) => {
  const base = documentAssetRows()[0];
  const assets = [
    { ...structuredClone(base), acquisition_date:"2024-01-01" },
    { ...structuredClone(base), id:"00000000-0000-4000-8000-000000000092", as_of_date:"2025-06-01", amount_cents:60000000 },
    { ...structuredClone(base), id:"00000000-0000-4000-8000-000000000093", as_of_date:"2027-01-01", amount_cents:90000000 },
    { ...structuredClone(base), id:"00000000-0000-4000-8000-000000000094", as_of_date:"2025-12-01", amount_cents:null, ownership:"Buyer: Morgan Case" },
  ];
  for (const asset of assets) Object.assign(asset.sources[0].asset, {
    amount_cents:asset.amount_cents, as_of_date:asset.as_of_date, acquisition_date:asset.acquisition_date, ownership:asset.ownership,
  });
  const overview = { revision:1, history_keys:Object.fromEntries(assets.map(asset => [asset.id, "same-home"])),
    overview:{ snapshots:[], document_assets:assets, milestones:[
      { label:"Marriage", date:"2025-01-01", intake_key:"marriage" },
      { label:"Petition filing", date:"2026-01-01", intake_key:"petition" },
    ] } };
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:overview,
      intake:{ finances:[{ id:"wizard-home", description:"100 Fictional Lane", amount:"510000", owners:"",
        acquired_date:"2024-01-01", source_documents:[{ document_id:caseId, filename:"synthetic.pdf" }] }] } } },
    mutationHandler:request => {
      if (!request.url().endsWith("/asset-overview")) return null;
      const payload = request.postDataJSON();
      Object.assign(overview, { revision:overview.revision+1, overview:payload.overview,
        history_keys:Object.fromEntries(payload.overview.document_assets.map(asset => [asset.id, "same-home"])) });
      return { body:overview };
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const selector = page.locator("#asset-milestone-selector-case");
  await selector.selectOption("2025-01-01");
  let home = page.locator("#asset-table-rows-case tr[data-document-asset]");
  await expect(home).toHaveCount(1);
  await expect(home.locator("td").nth(2)).toHaveText("$510,000");
  await expect(home.locator("details, .document-asset-description")).toHaveCount(0);
  await selector.selectOption("2026-01-01");
  await expect(home.locator("td").nth(2)).toHaveText("$600,000");
  await page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first().click();
  await expect(home.locator('[data-asset-field="as_of_date"]')).toHaveCount(0);
  await home.locator('[data-asset-field="amount_cents"]').fill("650000");
  await page.locator("#asset-edit-save-case").click();
  await expect(home.locator("td").nth(2)).toHaveText("$650,000");
  expect(overview.overview.document_assets).toHaveLength(5);
  expect(overview.overview.document_assets[0].amount_cents).toBe(50000000);
  expect(overview.overview.document_assets[1].amount_cents).toBe(60000000);
  await selector.selectOption("2025-01-01");
  await expect(home.locator("td").nth(2)).toHaveText("$510,000");
  fixture.verify();
});

test("required case milestones cannot be removed or renamed but their dates remain editable", async ({ page }) => {
  const overview = { revision:1, overview:{ snapshots:[], milestones:[
    { label:"Marriage", date:"2025-01-01", intake_key:"marriage" },
    { label:"Petition filing", date:"2026-01-01", intake_key:"petition" },
  ] } };
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:overview } },
    mutationHandler:request => {
      if (!request.url().endsWith("/asset-overview")) return null;
      const payload = request.postDataJSON();
      expect(payload.expected_revision).toBe(overview.revision);
      expect(payload.overview.milestones.map(item => [item.intake_key, item.label]))
        .toEqual([["marriage", "Marriage"], ["petition", "Petition filing"]]);
      Object.assign(overview, { revision:overview.revision + 1, overview:payload.overview });
      return { body:overview };
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const list = page.locator("#standard-milestone-list-case");
  for (const [index, [label, date]] of [["Marriage", "2025-02-01"], ["Petition filing", "2026-02-01"]].entries()) {
    await page.locator("#milestone-manager-case summary").click();
    const item = list.locator("li").nth(index);
    await expect(item.getByRole("button", { name:"Remove", exact:true, includeHidden:true })).toHaveCount(0);
    await item.getByRole("button", { name:"Edit", exact:true }).click();
    await expect(item.getByRole("textbox", { name:"Milestone label", exact:true })).toHaveCount(0);
    await expect(item.getByText(label, { exact:true })).toBeVisible();
    await expect(item.locator("input")).toHaveCount(1);
    await item.getByLabel("Milestone date", { exact:true }).fill(date);
    await item.getByRole("button", { name:"Save date", exact:true }).click();
    await expect(item).toContainText(date);
    await page.reload();
  }
  await page.locator("#milestone-manager-case summary").click();
  await expect(list).toContainText("Marriage · 2025-02-01");
  await expect(list).toContainText("Petition filing · 2026-02-01");
  await expect(list.getByRole("button", { name:"Remove", exact:true, includeHidden:true })).toHaveCount(0);
  fixture.verify();
});

test("canceling a milestone edit leaves the other milestone drafts open and unchanged", async ({ page }) => {
  const milestones = [
    { label:"Synthetic milestone", date:"2024-01-01" },
    { label:"Marriage", date:"2025-01-01", intake_key:"marriage" },
    { label:"Petition filing", date:"2026-01-01", intake_key:"petition" },
  ];
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace,
      asset_overview:{ revision:1, overview:{ snapshots:[], milestones } } } },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  await page.locator("#milestone-manager-case summary").click();
  const items = page.locator("#standard-milestone-list-case li");
  for (let canceled = 0; canceled < milestones.length; canceled += 1) {
    for (let index = 0; index < milestones.length; index += 1) {
      const item = items.nth(index);
      await item.getByRole("button", { name:"Edit", exact:true }).click();
      await item.getByLabel("Milestone date", { exact:true }).fill("2027-02-01");
      if (!milestones[index].intake_key) await item.getByLabel("Milestone label", { exact:true }).fill("Unsaved custom name");
    }
    await items.nth(canceled).getByRole("button", { name:"Cancel", exact:true }).click();
    await expect(items.nth(canceled).getByRole("button", { name:"Edit", exact:true })).toBeVisible();
    await expect(items.nth(canceled)).toContainText(`${milestones[canceled].label} · ${milestones[canceled].date}`);
    for (let index = 0; index < milestones.length; index += 1) {
      if (index === canceled) continue;
      const item = items.nth(index);
      await expect(item.getByRole("button", { name:"Cancel", exact:true })).toBeVisible();
      await expect(item.getByLabel("Milestone date", { exact:true })).toHaveValue("2027-02-01");
      if (!milestones[index].intake_key) await expect(item.getByLabel("Milestone label", { exact:true })).toHaveValue("Unsaved custom name");
    }
    await items.nth(canceled).getByRole("button", { name:"Edit", exact:true }).click();
    await expect(items.nth(canceled).getByLabel("Milestone date", { exact:true })).toHaveValue(milestones[canceled].date);
    for (let index = 0; index < milestones.length; index += 1) {
      await items.nth(index).getByRole("button", { name:"Cancel", exact:true }).click();
    }
  }
  expect(fixture.requests.filter(request => request.startsWith("PUT "))).toEqual([]);
  fixture.verify();
});

test("case milestones stay chronological on load, edits, additions and reload", async ({ page }) => {
  const overview = { revision:0, overview:{ snapshots:[], milestones:[
    { label:"Petition filing", date:"2026-01-01", intake_key:"petition" },
    { label:"Custom event", date:"2025-01-01" },
    { label:"Marriage", date:"2024-01-01", intake_key:"marriage" },
    { label:"Same-date event", date:"2025-01-01" },
  ] } };
  const fixture = await installFixtures(page, { authenticated:true,
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, asset_overview:overview } },
    mutationHandler:request => {
      if (!request.url().endsWith("/asset-overview")) return null;
      const payload = request.postDataJSON();
      Object.assign(overview, { revision:overview.revision + 1, overview:payload.overview });
      return { body:overview };
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  await page.locator("#milestone-manager-case summary").click();
  const items = page.locator("#standard-milestone-list-case > li");
  const labels = async () => items.evaluateAll(rows =>
    rows.map(row => row.firstChild.textContent));
  expect(await labels()).toEqual([
    "Marriage · 2024-01-01", "Custom event · 2025-01-01",
    "Same-date event · 2025-01-01", "Petition filing · 2026-01-01",
  ]);
  const custom = items.filter({ hasText:"Custom event" });
  await custom.getByRole("button", { name:"Edit", exact:true }).click();
  await page.getByLabel("Milestone date", { exact:true }).fill("2027-01-01");
  await page.getByRole("button", { name:"Save date", exact:true }).click();
  await expect(items.last()).toContainText("Custom event · 2027-01-01");
  await page.locator("#custom-milestone-label-case").fill("Earlier event");
  await page.locator("#custom-milestone-date-case").fill("2023-01-01");
  await page.locator("#custom-milestone-form-case button[type=submit]").click();
  await expect(items.first()).toContainText("Earlier event · 2023-01-01");
  const savedOrder = await labels();
  await page.reload();
  await page.locator("#milestone-manager-case summary").click();
  await expect(items).toHaveCount(5);
  expect(await labels()).toEqual(savedOrder);
  expect(overview.overview.milestones[0].label).toBe("Petition filing");
  fixture.verify();
});

test("case milestone add, edit and removal persist without resetting saved balances", async ({ page }) => {
  const overview = { revision: 0, overview: { snapshots: [], milestones: [] } };
  const fixture = await installFixtures(page, {
    authenticated: true,
    extraReads: { [`/cases/${caseId}/workspace`]: { ...workspace, asset_overview: overview } },
    mutationHandler: async request => {
      if (!new URL(request.url()).pathname.endsWith("/asset-overview")) return null;
      const sent = request.postDataJSON();
      Object.assign(overview, { revision: overview.revision + 1, overview: sent.overview });
      return { body: overview };
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  await page.locator("#milestone-manager-case summary").click();
  await page.locator("#custom-milestone-label-case").fill("Synthetic milestone");
  await page.locator("#custom-milestone-date-case").fill("2024-01-01");
  await page.locator("#custom-milestone-form-case button[type=submit]").click();
  const list = page.locator("#standard-milestone-list-case");
  await expect(list).toContainText("Synthetic milestone");
  const edit = list.getByRole("button", { name:"Edit", exact:true });
  const remove = list.getByRole("button", { name:"Remove", exact:true });
  await expect(remove).toHaveCSS("background-color", "rgb(161, 38, 34)");
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height:900 });
    const [left, right] = await Promise.all([edit.boundingBox(), remove.boundingBox()]);
    expect(right.y).toBeCloseTo(left.y, 0);
    expect(right.x - (left.x + left.width)).toBeGreaterThan(0);
    expect(right.x - (left.x + left.width)).toBeLessThanOrEqual(10);
  }
  await edit.click();
  await list.getByLabel("Milestone label", { exact:true }).fill("Renamed milestone");
  await list.getByLabel("Milestone date").fill("2024-02-01");
  await list.getByRole("button", { name: "Save date", exact: true }).click();
  await expect(list).toContainText("Renamed milestone");
  await expect(list).toContainText("2024-02-01");
  await page.reload();
  await page.locator("#milestone-manager-case summary").click();
  await expect(list).toContainText("Renamed milestone");
  await expect(list).toContainText("2024-02-01");
  await remove.click();
  await expect(list.locator("li")).toHaveCount(0);
  expect(overview.revision).toBe(3);
  expect(overview.overview.snapshots).toEqual([]);
  fixture.verify();
});

test("older real attempts show only their saved profile and never current wizard balances", async ({ page }) => {
  const fixture = await installFixtures(page, {
    authenticated: true,
    extraReads: {
      [`/cases/${caseId}/workspace`]: {
        ...workspace,
        asset_overview: { revision: 1, overview: {
          snapshots: [{ date: "2025-01-01", balances: [{ category: "Current saved balance", you_cents: 22200, other_cents: 0 }] }],
          milestones: [],
        } },
        intake: { dates: {}, finances: [{ description: "Current confidential balance", amount: "999.00" }] },
        attempts: [
          { ordinal: 1, frozen: true, profile: {
            property_assets: [{ name: "Historical property" }],
            metadata: { asset_overview: { revision: 1, overview: {
              snapshots: [{ date: "2024-01-01", balances: [{ category: "Historical saved balance", you_cents: 11100, other_cents: 0 }] }],
              milestones: [],
            } } },
          } },
          { ordinal: 2, frozen: false, profile: {} },
        ],
      },
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  await expect(page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first()).toBeEnabled();
  await expect(page.locator("#asset-table-rows-case")).toContainText("Current saved balance");
  await expect(page.getByRole("button", { name: "2nd Attempt, current", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "1st Attempt, read-only", exact: true }).click();
  await expect(page.locator("#asset-edit-status-case")).toContainText("read-only");
  await expect(page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first()).toBeDisabled();
  await expect(page.locator("#case-snapshot-date")).toHaveCount(0);
  await expect(page.locator("#case-assets-view")).not.toContainText("Current confidential balance");
  await expect(page.locator("#asset-table-rows-case")).toContainText("Historical saved balance");
  await expect(page.locator("#asset-table-rows-case")).not.toContainText("Current saved balance");
  await page.reload();
  await expect(page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first()).toBeDisabled();
  await expect(page.locator("#asset-table-rows-case")).toContainText("$111");
  await page.getByRole("button", { name: "2nd Attempt, current", exact: true }).click();
  await expect(page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first()).toBeEnabled();
  await expect(page.getByRole("button", { name: "2nd Attempt, current", exact: true })).toBeDisabled();
  fixture.verify();
});

test("latest finalized attempt also remains read-only instead of showing live case changes", async ({ page }) => {
  const fixture = await installFixtures(page, {
    authenticated: true,
    extraReads: {
      [`/cases/${caseId}/workspace`]: {
        ...workspace,
        case: { ...workspace.case, property_assets: [{ name: "Later case change" }] },
        attempts: [{ ordinal: 1, frozen: true, profile: { property_assets: [{ name: "Finalized property" }] } }],
      },
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  await expect(page.locator("#asset-edit-status-case")).toContainText("read-only");
  await expect(page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first()).toBeDisabled();
  await expect(page.locator("#case-assets-view")).not.toContainText("Later case change");
  fixture.verify();
});

test("unavailable workspace and invalid attempt remain explicit errors", async ({ page }) => {
  const fixture = await installFixtures(page, { authenticated: true });
  await page.goto(`${origin}/case/assets?case_id=${caseId}&attempt=8`);
  await expect(page.locator("#dashboard-error")).toContainText("The requested attempt is unavailable.");
  await expect(page.locator("#case-assets-view")).toBeHidden();
  await expect(page.locator("#demo-case-navigation")).toBeHidden();
  await page.route(`**/cases/${caseId}/workspace`, (route) => route.fulfill({
    status: 503, contentType: "application/json", body: JSON.stringify({ detail: "Workspace unavailable. Retry." }),
  }));
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  await expect(page.locator("#dashboard-error")).toContainText("Workspace unavailable. Retry.");
  await expect(page.locator("#case-assets-view")).toBeHidden();
  fixture.verify();
});

for (const mode of ["real", "demo"]) {
  test(`${mode} wizard requires an asset and dates before Next, including after reload`, async ({ page }) => {
    const savedIntake = { revision: 1, draft: {} };
    const fixture = await installFixtures(page, {
      authenticated: mode === "real",
      mode: "wizard",
      extraReads: { [`/cases/${caseId}/wizard-intake`]: savedIntake },
      mutationHandler: async request => {
        if (new URL(request.url()).pathname !== `/cases/${caseId}/wizard-intake`) return null;
        const sent = request.postDataJSON();
        savedIntake.revision = sent.expected_revision + 1;
        savedIntake.draft = sent.draft;
        return { body: savedIntake };
      },
    });
    const url = mode === "real"
      ? `${origin}/onboarding/wizard?case_id=${caseId}`
      : `${origin}/demo/start?source=demo1`;
    await page.goto(url);
    if (mode === "demo") {
      await expect(page.locator("#wizard-finish")).toBeEnabled();
      await page.locator("#wizard-clear").click();
      await page.locator("#wizard-clear-confirm").click();
    }
    await expect(page.locator("#wizard-save-status")).not.toContainText("Loading");
    const finish = page.locator("#wizard-finish");
    const hint = page.locator("#wizard-finish-hint");
    await expect(hint).toContainText("Add and save at least one asset");
    await expect(page.locator("#wizard-dates fieldset").first()).toHaveAttribute("id", "wizard-role-question");
    await expect(page.locator('[name="wizard-filed"], #wizard-filed-question, #wizard-filed-dialog')).toHaveCount(0);
    await page.locator('[name="wizard-role"][value="respondent"]').check();
    await expect(finish).toBeDisabled();
    await page.locator("#wizard-date-marriage").fill("2020-01-01");
    await page.locator("#wizard-date-petition").fill("2024-01-01");
    await expect(finish).toBeDisabled();
    await page.locator('[data-wizard-add="finance"]').click();
    await expect(finish).toBeDisabled();
    const description = page.locator('[data-wizard-field="description"]').first();
    await description.fill("Premarital savings");
    await expect(finish).toBeDisabled();
    await page.getByRole("button", { name:"Save entry" }).click();
    await expect(page.locator("[data-wizard-finance-error]")).toContainText(/category.*date.*amount.*names on title/);
    await description.fill("   ");
    await expect(finish).toBeDisabled();
    await page.locator("[data-wizard-category-choice]").first().selectOption("Cash and savings");
    await saveManualFinance(page.locator("#wizard-finance-list > .wizard-entry").first(), "Cash and savings");
    await expect(finish).toBeEnabled();
    await expect(hint).toBeHidden();
    await expect(page.locator('[data-wizard-unknown="marriage"], [data-wizard-unknown="petition"]')).toHaveCount(0);
    await page.locator("#wizard-date-marriage").fill("");
    await expect(finish).toBeDisabled();
    await page.locator("#wizard-date-marriage").fill("2020-01-01");
    await expect(finish).toBeEnabled();
    await page.locator("#wizard-date-petition").fill("");
    await expect(finish).toBeDisabled();
    await page.locator("#wizard-date-petition").fill("2024-01-01");
    await expect(finish).toBeEnabled();
    await page.locator('[data-wizard-remove-entry="finances"]').click();
    await expect(finish).toBeDisabled();
    await page.locator('[data-wizard-add="finance"]').click();
    await page.locator('[data-wizard-field="description"]').first().fill("Loan balance");
    const loan = page.locator("#wizard-finance-list > .wizard-entry").first();
    await loan.getByRole("radio", { name:"Debt", exact:true }).check();
    await saveManualFinance(loan, "Home equity");
    await expect(finish).toBeDisabled();
    await expect(hint).toBeVisible();
    await expect(page.locator("#wizard-save-status")).toContainText(
      mode === "demo" ? "Saved in this browser" : "Saved to your case");
    await page.reload();
    await expect(finish).toBeDisabled();
    await expect(page.locator('[data-wizard-field="description"]').first()).toHaveValue("Loan balance");
    await expectWizardAtTop(page);
    await page.locator('[data-wizard-add="finance"]').click();
    const asset = page.locator("#wizard-finance-list > .wizard-entry").last();
    await saveManualFinance(asset, "Cash and savings");
    await expect(finish).toBeEnabled();
    await expect(hint).toBeHidden();
    if (mode === "demo") {
      await finish.click();
      await expect(page).toHaveURL(/\/demo\?source=demo1/);
    } else {
      await finish.click();
      await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}`);
    }
    fixture.verify();
  });
}

async function installManualWizardFixtures(page, { draft = {}, failUpload = 0 } = {}) {
  const saved = { revision:1, draft:{ filed:null, role:"respondent", finances:[],
    dates:{ marriage:{ date:"2020-01-01" }, petition:{ date:"2025-01-01" } }, ...draft } };
  const reads = { [`/cases/${caseId}/wizard-intake`]:saved };
  let uploads = 0;
  const fixture = await installFixtures(page, {
    authenticated:true, mode:"wizard", extraReads:reads,
    mutationHandler:async request => {
      const path = new URL(request.url()).pathname;
      if (path === `/cases/${caseId}/wizard-intake`) {
        const payload = request.postDataJSON();
        expect(payload.expected_revision).toBe(saved.revision);
        Object.assign(saved, { revision:saved.revision + 1, draft:payload.draft });
        return { body:saved };
      }
      if (path.startsWith("/api/v1/materials/imports/")) {
        uploads += 1;
        if (uploads === failUpload) {
          reads[path.split("/files/")[0]] = { items:[] };
          return { status:503, body:{ detail:"Upload unavailable. Retry the remaining files." } };
        }
        return { status:201, body:{ case_id:caseId,
          document:{ id:`00000000-0000-4000-8000-${String(80 + uploads).padStart(12, "0")}` } } };
      }
      return null;
    },
  });
  return { ...fixture, saved, uploads:() => uploads,
    analyses:() => fixture.requests.filter(request => /analysis|petition-role/.test(request)).length };
}

async function saveManualFinance(entry, category) {
  await entry.locator("[data-wizard-category-choice]").selectOption(category);
  await entry.locator('[data-wizard-field="acquiredDate"]').fill("2022-01-02");
  await entry.locator('[data-wizard-field="amount"]').fill("0");
  await entry.locator('[data-wizard-field="owners"]').selectOption("Joint");
  await entry.getByRole("button", { name:"Save entry" }).click();
}

for (const width of [1280, 768, 390]) {
  test(`wizard acquisition date stays compact and aligned at ${width}px`, async ({ page }) => {
    const fixture = await installManualWizardFixtures(page, { draft:{
      finances:[
        { id:"home", kind:"asset", description:"Synthetic home", acquired_date:"2020-03-04" },
        { id:"loan", kind:"debt", description:"Synthetic loan", acquired_date:"2021-04-05", acquired_date_basis:"agreement" },
      ],
    } });
    await page.setViewportSize({ width, height:900 });
    await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}`);
    for (const id of ["home", "loan"]) {
      const entry = page.locator(`[data-wizard-entry="${id}"]`);
      const [date, category, description] = await Promise.all([
        entry.locator('[data-wizard-field="acquiredDate"]').boundingBox(),
        entry.locator("[data-wizard-category-choice]").boundingBox(),
        entry.locator('[data-wizard-field="description"]').boundingBox(),
      ]);
      expect(Math.abs(date.height - category.height)).toBeLessThanOrEqual(1);
      if (width > 600) expect(Math.abs(date.y - description.y)).toBeLessThanOrEqual(1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    fixture.verify();
  });
}

test("wizard category presets and custom names persist independently of type, amount and date", async ({ page }) => {
  const categories = ["Home equity", "Retirement accounts", "Cash and savings", "Vehicles"];
  const fixture = await installManualWizardFixtures(page, { draft:{
    finances:[{ id:"custom", kind:"asset", category:"Debt", amount:"125.00", acquired_date:"2021-06-01" }],
  } });
  await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}`);
  const category = page.getByLabel("Category", { exact:true });
  const custom = page.getByLabel("Custom category", { exact:true });
  const type = page.getByRole("radiogroup", { name:"Type", exact:true });
  const asset = type.getByRole("radio", { name:"Asset", exact:true });
  const debt = type.getByRole("radio", { name:"Debt", exact:true });
  await expect(category).toHaveValue("__custom__");
  await expect(custom).toHaveValue("Debt");
  await expect(category.locator("option")).toHaveText(["Select a category", ...categories, "Custom"]);
  for (const [index, label] of categories.entries()) {
    const kind = index % 2 ? "debt" : "asset";
    await category.selectOption(label);
    await (kind === "asset" ? asset : debt).check();
    await expect(custom).toBeHidden();
    await expect.poll(() => fixture.saved.draft.finances[0]).toMatchObject({
      category:label, kind, amount:"125.00", acquired_date:"2021-06-01",
    });
  }
  await page.reload();
  await expect(category).toHaveValue("Vehicles");
  await expect(debt).toBeChecked();
  await expect.poll(() => type.evaluate(toggle => getComputedStyle(toggle, "::before").transform)).not.toBe("none");
  await category.selectOption({ label:"Custom" });
  await debt.press("ArrowLeft");
  await expect(asset).toBeChecked();
  await expect(asset).toBeFocused();
  await asset.press("ArrowRight");
  await expect(debt).toBeChecked();
  await expect(custom).toBeVisible();
  await custom.fill("Collectibles");
  await page.getByLabel("Estimated balance (USD)").fill("50.25");
  await page.getByLabel("Acquisition / transaction date, if known").fill("2022-01-02");
  await expect.poll(() => fixture.saved.draft.finances[0]).toMatchObject({
    category:"Collectibles", kind:"debt", amount:"50.25", acquired_date:"2022-01-02",
  });
  await page.reload();
  await expect(category).toHaveValue("__custom__");
  await expect(custom).toHaveValue("Collectibles");
  await expect(debt).toBeChecked();
  fixture.verify();
});

test("wizard title owner dropdown saves all four choices and preserves legacy names until replaced", async ({ page }) => {
  const fixture = await installManualWizardFixtures(page, { draft:{
    finances:[{ id:"home", kind:"asset", description:"Synthetic home", owners:"Previously recorded owner" }],
  } });
  await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}`);
  const owner = page.locator('select[data-wizard-field="owners"]');
  await expect(owner).toHaveValue("Previously recorded owner");
  await page.locator('[data-wizard-field="amount"]').fill("125.00");
  await expect(page.locator("#wizard-save-status")).toContainText("Saved to your case");
  expect(fixture.saved.draft.finances[0].owners).toBe("Previously recorded owner");
  await page.reload();
  await expect(owner).toHaveValue("Previously recorded owner");
  for (const value of ["Petitioner", "Respondent", "Joint", "Someone else"]) {
    await owner.selectOption({ label:value });
    await expect.poll(() => fixture.saved.draft.finances[0].owners).toBe(value);
    await expect(page.locator("#wizard-save-status")).toContainText("Saved to your case");
    await page.reload();
    await expect(owner).toHaveValue(value);
    await expect(owner.locator("option")).toHaveText(["Select if known", "Petitioner", "Respondent", "Joint", "Someone else"]);
  }
  await page.getByRole("radio", { name:"Debt", exact:true }).check();
  await expect(owner).toHaveValue("Someone else");
  await owner.selectOption("Joint");
  await expect.poll(() => fixture.saved.draft.finances[0].owners).toBe("Joint");
  await expect(page.locator("#wizard-save-status")).toContainText("Saved to your case");
  await page.reload();
  await expect(owner).toHaveValue("Joint");
  await owner.selectOption("");
  await expect.poll(() => fixture.saved.draft.finances[0].owners).toBe("");
  await expect(page.locator("#wizard-save-status")).toContainText("Saved to your case");
  await page.reload();
  await expect(owner).toHaveValue("");
  fixture.verify();
});

for (const width of [1920, 1280, 768, 390, 320]) {
  test(`wizard case header aligns its status and progress at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height:900 });
    const fixture = await installFixtures(page, { authenticated:true, mode:"wizard",
      extraReads:{ "/api/billing/account/entitlement":{ status:"free", plan:"pro", attempt_limit:10 } },
    });
    await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}`);
    const nav = page.locator("#wizard-case-navigation");
    const active = nav.locator("#wizard-current-case-status");
    const status = nav.locator("#wizard-case-progress-status");
    const progress = nav.locator("#wizard-case-progress");
    const link = nav.locator("#wizard-file-management-link");
    await expect(status).toHaveText("Information gathering is the current step.");
    await expect(progress.locator("button")).toHaveCount(1);
    if (width === 320) await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
    const [frame, caseBox, statusBox, progressBox] = await Promise.all([
      nav.boundingBox(), active.boundingBox(), status.boundingBox(), progress.boundingBox(),
    ]);
    await expect(link).toHaveCount(0);
    expect(caseBox.x).toBeCloseTo(frame.x, 0);
    expect(statusBox.x).toBeCloseTo(caseBox.x, 0);
    expect(statusBox.y).toBeGreaterThanOrEqual(caseBox.y + caseBox.height);
    expect(statusBox.y).toBeLessThan(caseBox.y + caseBox.height + 8);
    expect(progressBox.x).toBeGreaterThanOrEqual(frame.x);
    expect(progressBox.x + progressBox.width).toBeLessThanOrEqual(frame.x + frame.width + 1);
    if (width >= 721) {
      expect(statusBox.x + statusBox.width).toBeLessThanOrEqual(progressBox.x);
    } else {
      expect(progressBox.y).toBeGreaterThanOrEqual(statusBox.y + statusBox.height);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    fixture.verify();
  });
}

test("blank legacy asset does not unlock Next and editing it updates eligibility", async ({ page }) => {
  const fixture = await installManualWizardFixtures(page, { draft:{ finances:[
    { id:"legacy-asset", kind:"asset", category:"", description:"  ", amount:"0" },
    { id:"saved-debt", kind:"debt", category:"Loan", description:"Debt" },
  ] } });
  await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}`);
  const finish = page.locator("#wizard-finish");
  const asset = page.locator('[data-wizard-entry="legacy-asset"]');
  await expect(asset).toBeVisible();
  await expect(finish).toBeDisabled();
  await asset.locator('[data-wizard-field="description"]').fill("Savings");
  await expect(finish).toBeEnabled();
  await asset.locator('[data-wizard-field="description"]').fill(" ");
  await expect(finish).toBeDisabled();
  fixture.verify();
});

test("manual wizard has two sections, no note or counteroffer controls, and aligned actions", async ({ page }) => {
  const fixture = await installManualWizardFixtures(page);
  await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}`);
  const shell = page.locator("#wizard-demo .wizard-shell");
  await expect(shell.getByRole("heading", { name:"Information gathering", exact:true })).toBeVisible();
  await expect(shell.locator("#wizard-case-progress [aria-current=step]")).toContainText("Information gathering");
  const header = shell.locator("#wizard-case-navigation");
  await expect(header.locator("#wizard-current-case-status")).toHaveText("Active case");
  await expect(header.locator("#wizard-case-progress")).toBeVisible();
  await expect(header.getByRole("link", { name:"Case file management", exact:true })).toHaveCount(0);
  const [left, circles] = await Promise.all([
    header.locator("#wizard-current-case-status").boundingBox(),
    header.locator("#wizard-case-progress").boundingBox(),
  ]);
  expect(left.x + left.width).toBeLessThanOrEqual(circles.x);
  expect(await header.evaluate(element => getComputedStyle(element).borderBottomStyle)).toBe("solid");
  await expect(shell.locator("section.wizard-section")).toHaveCount(2);
  await expect(shell.locator('[data-wizard-add="issue"], [data-wizard-add="agreement"], .wizard-item-notes, #wizard-counteroffer, #existing-offer-panel')).toHaveCount(0);
  await expect(page.getByRole("navigation", { name:"Wizard sections", exact:true })).toHaveCount(0);
  await expect(page.locator(".wizard-progress, #wizard-petition-upload, #wizard-petition-file")).toHaveCount(0);
  expect(await page.locator("#wizard-role-question").evaluate(element => element.nextElementSibling?.id)).toBe("wizard-gated-content");
  await expect(page.locator("#wizard-date-marriage")).toBeEnabled();
  await expect(page.locator("#wizard-date-petition")).toBeEnabled();
  await expect(page.locator("#wizard-issues, #wizard-agreements, #wizard-review, [data-wizard-ai-action]")).toHaveCount(0);
  await page.locator('[data-wizard-add="finance"]').click();
  const cards = page.locator("#wizard-finance-list > .wizard-entry");
  const home = cards.nth(0);
  await expect(home.locator("[data-wizard-source-panel], [data-wizard-source-drop], [data-wizard-source-file]")).toHaveCount(0);
  expect(await home.locator(".wizard-entry-head").first().evaluate(element =>
    element.nextElementSibling?.matches("[data-wizard-finance-fields]"))).toBe(true);
  await home.locator('[data-wizard-field="description"]').fill("Family home");
  await home.getByRole("button", { name:"Save entry" }).click();
  await expect(home.locator("[data-wizard-finance-error]")).toBeVisible();
  expect(fixture.saved.draft.finances).toEqual([]);
  await saveManualFinance(home, "Home equity");
  await page.locator('[data-wizard-add="finance"]').click();
  const loan = cards.nth(1);
  await loan.getByRole("radio", { name:"Debt", exact:true }).check();
  await loan.locator('[data-wizard-field="description"]').fill("Home loan");
  await saveManualFinance(loan, "Home equity");
  await expect.poll(() => fixture.saved.draft.finances?.[1]?.description).toBe("Home loan");
  await expect(page.locator("#wizard-save-status")).toContainText("Saved to your case");
  await page.reload();
  await expect(home.locator('[data-wizard-field="description"]')).toHaveValue("Family home");
  await expect(loan.locator('[data-wizard-field="description"]')).toHaveValue("Home loan");
  await expect(home.locator('[data-wizard-field="summary"]')).toHaveCount(0);
  await expect(loan.locator('[data-wizard-field="topic"]')).toHaveCount(0);
  await home.locator('[data-wizard-remove-entry="finances"]').click();
  await expect.poll(() => fixture.saved.draft.finances.length).toBe(1);
  expect(fixture.saved.draft.issues).toEqual([]);
  expect(fixture.saved.draft.agreements).toEqual([]);
  for (const width of [1280, 768, 390]) {
    await page.setViewportSize({ width, height:844 });
    const [clear, next] = await Promise.all([
      page.locator("#wizard-clear").boundingBox(), page.locator("#wizard-finish").boundingBox(),
    ]);
    expect(Math.abs(clear.y + clear.height / 2 - next.y - next.height / 2)).toBeLessThanOrEqual(1);
    expect(clear.x + clear.width).toBeLessThanOrEqual(next.x);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  expect(fixture.analyses()).toBe(0);
  expect(fixture.requests).not.toContain(`GET /cases/${caseId}/existing-offer`);
  fixture.verify();
});

test("manual wizard preserves existing linked and unassigned notes without showing note controls", async ({ page }) => {
  const fixture = await installManualWizardFixtures(page, { draft:{
    active_section:"issues", filed:"no",
    finances:[{ id:"home", kind:"asset", description:"Family home" }, { id:"loan", kind:"debt", description:"Home loan" }],
    issues:[{ id:"old-note", topic:"Residence", outcome:"Keep the home" },
      { id:"linked-note", finance_id:"home", topic:"Home", outcome:"Discuss later" }],
    agreements:[{ id:"loan-agreement", finance_id:"loan", summary:"Pay the loan at closing" }],
  } });
  await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}`);
  await expect(page.locator("#wizard-unassigned-notes, .wizard-item-notes")).toHaveCount(0);
  await page.locator('[data-wizard-entry="home"] [data-wizard-field="amount"]').fill("125.00");
  await expect(page.locator("#wizard-save-status")).toContainText("Saved to your case");
  await page.reload();
  await expect(page.locator('[data-wizard-entry="home"] [data-wizard-field="amount"]')).toHaveValue("125.00");
  await expect(page.locator('[data-wizard-entry="loan"] [data-wizard-field="outcome"]')).toHaveCount(0);
  expect(fixture.saved.draft.issues).toEqual(expect.arrayContaining([
    expect.objectContaining({ id:"old-note", finance_id:null, outcome:"Keep the home" }),
    expect.objectContaining({ id:"linked-note", finance_id:"home", outcome:"Discuss later" }),
  ]));
  expect(fixture.saved.draft.agreements[0]).toMatchObject({ finance_id:"loan", summary:"Pay the loan at closing" });
  await page.locator('[data-wizard-entry="home"] [data-wizard-remove-entry="finances"]').click();
  await expect.poll(() => fixture.saved.draft.issues.length).toBe(1);
  expect(fixture.saved.draft.issues[0].id).toBe("old-note");
  expect(fixture.saved.draft.agreements[0].summary).toBe("Pay the loan at closing");
  fixture.verify();
});

test("manual wizard has no file controls and preserves saved sources and manual values", async ({ page }) => {
  const sources = [{ document_id:caseId, filename:"existing-source.pdf" }];
  const fixture = await installManualWizardFixtures(page, { draft:{
    finances:[{ id:"home", kind:"asset", description:"Family home", amount:"125.00",
      source_document_id:caseId, source_filename:"existing-source.pdf", source_documents:sources, analysis_key:caseId }],
  } });
  await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}`);
  const home = page.locator('[data-wizard-entry="home"]');
  await expect(home.locator("[data-wizard-source-panel], [data-wizard-source-drop], [data-wizard-source-file]")).toHaveCount(0);
  await expect(page.locator('#wizard-demo input[type="file"], #wizard-demo .wizard-attachments')).toHaveCount(0);
  await expect(page.locator("#wizard-demo").getByText("Optional supporting files", { exact:false })).toHaveCount(0);
  await home.locator('[data-wizard-field="amount"]').fill("150.00");
  await expect(page.locator("#wizard-save-status")).toContainText("Saved to your case");
  expect(fixture.saved.draft.finances[0].source_documents).toEqual(sources);
  expect(fixture.uploads()).toBe(0);
  expect(fixture.analyses()).toBe(0);
  await page.reload();
  await expect(home.locator('[data-wizard-field="amount"]')).toHaveValue("150.00");
  await expect(home.locator('[data-wizard-field="amount"]')).toBeEnabled();
  await expect(page.locator('#wizard-demo input[type="file"], #wizard-demo .wizard-attachments')).toHaveCount(0);
  expect(fixture.saved.draft.finances[0].source_documents).toEqual(sources);
  expect(fixture.requests.some(request => request.startsWith("DELETE "))).toBe(false);
  expect(fixture.uploads()).toBe(0);
  expect(fixture.analyses()).toBe(0);
  fixture.verify();
});

test("manual case screens do not offer file uploads or case file management", async ({ page }) => {
  const fixture = await installManualWizardFixtures(page);
  await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}`);
  await expect(page.locator("#wizard-demo")).toBeVisible();
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Case file management" })).toHaveCount(0);
  fixture.verify();
});



























for (const role of ["petitioner", "respondent"]) {
  test(`wizard saves manual ${role} role and dates without petition controls or losing existing files`, async ({ page }) => {
    const filed = role === "petitioner" ? null : "no";
    const fixture = await installManualWizardFixtures(page, { draft:{
      filed, role:null, dates:{}, petition_document_id:caseId,
    } });
    await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}`);
    await expect(page.locator("#wizard-dates fieldset").first()).toHaveAttribute("id", "wizard-role-question");
    await expect(page.locator('[id^="wizard-petition"], .wizard-progress')).toHaveCount(0);
    await page.locator(`[name="wizard-role"][value="${role}"]`).check();
    await page.locator("#wizard-date-marriage").fill("2020-01-01");
    await page.locator("#wizard-date-petition").fill("2025-01-01");
    await expect(page.locator("#wizard-save-status")).toContainText("Saved to your case");
    await page.reload();
    await expect(page.locator(`[name="wizard-role"][value="${role}"]`)).toBeChecked();
    await expect(page.locator("#wizard-date-marriage")).toHaveValue("2020-01-01");
    await expect(page.locator("#wizard-date-petition")).toHaveValue("2025-01-01");
    expect(fixture.saved.draft.filed).toBe(filed);
    expect(fixture.saved.draft.petition_document_id).toBe(caseId);
    expect(fixture.uploads()).toBe(0);
    expect(fixture.analyses()).toBe(0);
    fixture.verify();
  });
}











async function expectWizardAtTop(page) {
  const positions = await page.evaluate(() => new Promise(resolve => {
    const samples = [], deadline = performance.now() + 200;
    function sample() {
      samples.push(window.scrollY);
      if (performance.now() < deadline) requestAnimationFrame(sample);
      else resolve(samples);
    }
    requestAnimationFrame(sample);
  }));
  expect(Math.max(...positions)).toBe(0);
}

for (const [width, section, hash] of [[1280, "finances", ""], [390, "counteroffer", "#wizard-finances"]]) {
  test(`wizard loads and reloads at the top with saved ${section} at ${width}px`, async ({ page }) => {
    const fixture = await installManualWizardFixtures(page, { draft:{
      active_section:section,
      finances:[{ id:"saved-home", kind:"asset", description:"Saved home", amount:"125.00" }],
    } });
    await page.setViewportSize({ width, height:800 });
    await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}${hash}`);
    await expect(page.locator("#wizard-save-status")).toContainText("Restored the draft");
    await expectWizardAtTop(page);
    await page.evaluate(() => window.scrollTo({ top:document.documentElement.scrollHeight, behavior:"instant" }));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await page.reload();
    await expect(page.locator("#wizard-save-status")).toContainText("Restored the draft");
    await expectWizardAtTop(page);
    await expect(page.locator('[data-wizard-entry="saved-home"] [data-wizard-field="amount"]')).toHaveValue("125.00");
    expect(fixture.saved.draft.active_section).toBe(section);
    fixture.verify();
  });
}

test("real wizard cannot finish when its saved draft failed to load even with complete browser-local data", async ({ page }) => {
  const fixture = await installFixtures(page, {
    authenticated: true, mode: "wizard",
  });
  await page.route(`**/cases/${caseId}/wizard-intake`, route =>
    route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ detail: "Draft storage unavailable." }) }));
  await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}`);
  await expect(page.locator("#wizard-save-status")).toContainText("Draft storage unavailable.");
  await page.locator('[name="wizard-role"][value="petitioner"]').check();
  await page.locator("#wizard-date-marriage").fill("2020-01-01");
  await page.locator("#wizard-date-petition").fill("2024-01-01");
  await page.locator('[data-wizard-add="finance"]').click();
  await page.locator('[data-wizard-field="description"]').first().fill("Loan");
  await expect(page.locator("#wizard-finish")).toBeDisabled();
  fixture.verify();
});

for (const success of [true, false]) {
  test(`wizard Next ${success ? "opens assets" : "preserves its editable draft on failure"}`, async ({ page }) => {
    let completed = false;
    const savedWorkspace = { ...workspace, case:{ ...workspace.case,
      metadata_json:{ workflow_mode:"wizard" } } };
    const fixture = await installFixtures(page, {
      authenticated: true,
      mode: "wizard",
      extraReads:{ [`/cases/${caseId}/workspace`]:savedWorkspace },
      intake: {
        filed: "yes", role: "petitioner",
        dates: { marriage: { date: "2020-01-01", unknown: false }, petition: { date: "2024-01-01", unknown: false } },
        finances: [{ id: caseId, kind: "asset", category: "Savings", description: "", amount: null }],
        issues: [], agreements: [],
      },
      mutationHandler: async (request) => {
        if (new URL(request.url()).pathname !== `/cases/${caseId}/wizard-intake` || request.method() !== "PUT") return null;
        const sent = request.postDataJSON();
        return success
          ? { body: { revision: sent.expected_revision + 1, draft: sent.draft } }
          : { status: 503, body: { detail: "Synthetic wizard save unavailable." } };
      },
    });
    await page.route(`**/cases/${caseId}/workspace-entry`, async route => {
      if (route.request().postDataJSON()?.complete_wizard === true) {
        completed = true;
        savedWorkspace.case.metadata_json.wizard_completed = true;
      }
      await route.fallback();
    });
    const url = `${origin}/onboarding/wizard?case_id=${caseId}`;
    await page.goto(url);
    await expect(page.locator("#wizard-case-progress-list button")).toHaveCount(1);
    await expect(page.locator("#wizard-case-progress-list button")).toHaveAttribute("aria-label", "Information gathering");
    await expect(page.locator("#wizard-finish")).toBeEnabled();
    await page.locator("#wizard-finish").click();
    if (success) {
      await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}`);
      await expect(page.locator('#demo-attempt-progress button[data-ordinal="1"]')).toHaveAttribute("aria-current", "step");
      await page.goto(url);
      await expect(page.locator('#wizard-case-progress button[data-ordinal="1"]')).toBeEnabled();
    }
    else {
      await expect(page.locator("#wizard-save-status")).toContainText("Synthetic wizard save unavailable.");
      await expect(page).toHaveURL(url);
    }
    expect(fixture.requests).toContain(`PUT /cases/${caseId}/wizard-intake`);
    expect(completed).toBe(success);
    expect(fixture.requests.filter((request) => /wizard-attempt|settlement-planning/.test(request))).toEqual([]);
    fixture.verify();
  });
}

test("unfinished wizard restores saved assets at the top after logout, login, Your case and a fresh browser", async ({ page, browser }) => {
  const saved = { revision:3, draft:{
    filed:"yes", role:"petitioner", active_section:"finances",
    finances:[{ id:"resume-asset", kind:"asset", description:"Synthetic saved home", amount:"1000.25" }],
  } };
  const savedWorkspace = { ...workspace, intake:saved.draft,
    case:{ ...workspace.case, metadata_json:{ workflow_mode:"wizard", workspace_started:true } },
    documents:[{ id:"synthetic-source" }],
    asset_overview:{ revision:1, overview:{ snapshots:[{ date:"2025-01-01", values:{} }], milestones:[] } },
  };
  const fixture = await installFixtures(page, {
    authenticated:true, mode:"wizard", workspaceStarted:false,
    extraReads:{ [`/cases/${caseId}/wizard-intake`]:saved, [`/cases/${caseId}/workspace`]:savedWorkspace },
    mutationHandler:async request => {
      const path = new URL(request.url()).pathname;
      if (path === "/api/auth/logout") { fixture.signOut(); return { body:{} }; }
      if (path !== `/cases/${caseId}/wizard-intake`) return null;
      const sent = request.postDataJSON();
      saved.revision = sent.expected_revision + 1; saved.draft = sent.draft;
      return { body:saved };
    },
  });
  await page.goto(`${origin}/?view=case`);
  const wizardUrl = `${origin}/onboarding/wizard?case_id=${caseId}`;
  await expect(page).toHaveURL(wizardUrl);
  const amount = page.locator('[data-wizard-field="amount"]').first();
  await expect(amount).toHaveValue("1000.25");
  await expectWizardAtTop(page);
  await expect(page.locator("#wizard-case-progress [aria-current=step]")).toContainText("Information gathering");
  await expect(page.locator('#wizard-case-progress button[data-ordinal]')).toHaveCount(0);
  await amount.fill("1234.56");
  await expect.poll(() => saved.draft.finances[0].amount).toBe("1234.56");
  await page.locator("#wizard-date-marriage").fill("2020-01-01");
  await expect.poll(() => saved.draft.active_section).toBe("dates");
  await amount.fill("2345.67");
  await expect.poll(() => saved.draft.active_section).toBe("finances");
  await page.locator("#logout-button").click();
  await expect(page).toHaveURL(`${origin}/`);
  await expect(page.locator("#login-entry")).toBeVisible();
  await signIn(page);
  await expect(page).toHaveURL(wizardUrl);
  await expect(amount).toHaveValue("2345.67");
  await expectWizardAtTop(page);
  await page.locator("#your-case-entry").click();
  await expect(page).toHaveURL(wizardUrl);
  await expectWizardAtTop(page);
  await page.goto(`${origin}/?view=account`);
  await page.getByRole("button", { name:"Continue information gathering", exact:true }).click();
  await expect(page).toHaveURL(wizardUrl);
  await expectWizardAtTop(page);
  await page.setViewportSize({ width:390, height:844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  fixture.verify();
  const fresh = await browser.newContext();
  try {
    const anotherPage = await fresh.newPage();
    const restored = await installFixtures(anotherPage, {
      authenticated:true, mode:"wizard", workspaceStarted:false,
      extraReads:{ [`/cases/${caseId}/wizard-intake`]:saved },
    });
    await anotherPage.goto(origin);
    await expect(anotherPage).toHaveURL(wizardUrl);
    await expect(anotherPage.locator('[data-wizard-field="amount"]').first()).toHaveValue("2345.67");
    await expectWizardAtTop(anotherPage);
    restored.verify();
  } finally { await fresh.close(); }
});

test("case progress opens information gathering from a working attempt without creating another attempt", async ({ page }) => {
  const savedWorkspace = {
    ...workspace, case:{ ...workspace.case, metadata_json:{ workflow_mode:"wizard", wizard_completed:true } },
  };
  const fixture = await installFixtures(page, {
    authenticated:true, mode:"wizard", workspaceStarted:true,
    intake:{ filed:"yes", role:"petitioner", active_section:"finances", finances:[{ id:"saved-asset", kind:"asset", description:"Synthetic savings" }] },
    extraReads:{ [`/cases/${caseId}/workspace`]:savedWorkspace },
    mutationHandler:async request => {
      if (new URL(request.url()).pathname !== `/cases/${caseId}/wizard-intake`) return null;
      const sent = request.postDataJSON();
      return { body:{ revision:sent.expected_revision + 1, draft:sent.draft } };
    },
  });
  await page.route(`**/cases/${caseId}/workspace-entry`, async route => {
    savedWorkspace.case.metadata_json.resume_stage = route.request().postDataJSON()?.screen === "wizard" ? "wizard" : "attempt";
    await route.fallback();
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  const intake = page.locator("#demo-attempt-progress").getByRole("button", { name:"Information gathering", exact:true });
  await expect(intake).toBeEnabled();
  await expect(page.locator('#demo-attempt-progress button[data-ordinal="1"]')).toHaveAttribute("aria-current","step");
  await intake.click();
  await expect(page).toHaveURL(`${origin}/onboarding/wizard?case_id=${caseId}`);
  await expect(page.locator("#wizard-case-progress [aria-current=step]")).toContainText("Information gathering");
  await expect(page.locator("#wizard-case-progress [aria-current=step]")).toHaveAttribute("data-state", "current");
  await expect(page.locator("#wizard-draft-fields [data-wizard-remove-entry]")).toBeVisible();
  await expect(page.locator('#wizard-draft-fields [data-wizard-add="finance"]')).toHaveCSS("cursor", "pointer");
  await expect(page.locator('#wizard-case-progress button[data-ordinal="1"]')).toBeEnabled();
  await expect.poll(() => savedWorkspace.case.metadata_json.resume_stage).toBe("wizard");
  await page.goto(`${origin}/?view=case`);
  await expect(page).toHaveURL(`${origin}/onboarding/wizard?case_id=${caseId}`);
  expect(fixture.requests.filter(request => request.startsWith("POST") && request.includes("wizard-attempt"))).toEqual([]);
  await expect(page.locator('#wizard-case-progress button[data-ordinal="1"]')).toBeEnabled();
  await page.locator('#wizard-case-progress button[data-ordinal="1"]').click();
  await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}&attempt=1`);
  expect(savedWorkspace.case.metadata_json.resume_stage).toBe("attempt");
  fixture.verify();
});

for (const closed of [false, true]) {
  test(`accepted case opens read-only information gathering (${closed ? "closed" : "open"})`, async ({ page }) => {
    const completionUrl = `/settlement-completion?case_id=${caseId}&asset_attempt=1`;
    const caseRecord = { ...workspace.case,
      metadata_json:{ workflow_mode:"wizard", wizard_completed:true },
      ...(closed ? { closed_at:closedAt, closed_reason:"accepted", attempts_locked_at:closedAt } : {}),
    };
    const fixture = await installFixtures(page, {
      authenticated:true, mode:"wizard",
      intake:{ role:"petitioner", finances:[
        { id:"saved-asset", kind:"asset", description:"Synthetic savings" },
        { id:"saved-debt", kind:"debt", description:"Synthetic debt" },
      ] },
      extraReads:{
        [`/cases/${caseId}/workspace`]:{ ...workspace, case:caseRecord, accepted_offer_url:completionUrl,
          attempts:[{ ordinal:1, frozen:true, profile:{ ...caseRecord, metadata:{} } }] },
        [`/cases/${caseId}/asset-mediation/1`]:{ revision:1, attempt_ordinal:1, sent:true, outcome:"accepted",
          completed:closed, attempts_locked:closed, document_ids:[], sent_filenames:[], downloaded_formats:[] },
        "/api/v1/closed-cases":{ cases:closed ? [{ id:caseId, title:"Synthetic case", status:caseRecord.status,
          closed_at:closedAt, closed_reason:"accepted" }] : [] },
      },
    });
    await page.goto(`${origin}${completionUrl}${closed ? "&view=closed" : ""}`);
    await page.locator("#demo-attempt-progress").getByRole("button", { name:"Information gathering", exact:true }).click();
    await expect(page).toHaveURL(`${origin}/onboarding/wizard?case_id=${caseId}`);
    await expect(page.locator("#wizard-save-status")).toContainText("This view is read-only");
    const intakeStep = page.locator("#wizard-case-progress").getByRole("button", { name:"Information gathering", exact:true });
    await expect(intakeStep).toHaveAttribute("aria-current", "step");
    await expect(intakeStep).toHaveAttribute("data-state", closed ? "past" : "current");
    const intakeCircle = intakeStep.locator(".demo-attempt-circle");
    const attemptCircle = page.locator('#wizard-case-progress button[data-ordinal="1"] .demo-attempt-circle');
    const circleColors = circle => circle.evaluate(element => {
      const style = getComputedStyle(element);
      return [style.backgroundColor, style.borderColor, style.color];
    });
    const intakeColors = await circleColors(intakeCircle);
    const attemptColors = await circleColors(attemptCircle);
    if (closed) {
      expect(intakeColors).toEqual(attemptColors);
      await expect(intakeCircle).toHaveCSS("outline-style", "solid");
      await expect(intakeCircle).toHaveCSS("outline-width", "3px");
      await expect(intakeCircle).toHaveCSS("border-radius", "50%");
    } else {
      expect(intakeColors[0]).not.toBe(attemptColors[0]);
    }
    const closedBanner = page.locator("#closed-case-view-banner");
    if (closed) {
      await expect(closedBanner).toBeVisible();
      await expect(closedBanner).toContainText("Closed case · Read-only");
      await expect(closedBanner.locator("#closed-case-view-status")).toHaveText(
        "This case is closed. You can review saved information and files. Negotiation attempts remain permanently read-only, even after reopening for review and export.",
      );
      const positions = await closedBanner.evaluate(element => ({
        bannerBottom: element.getBoundingClientRect().bottom,
        navigationTop: document.querySelector("#wizard-case-navigation").getBoundingClientRect().top,
      }));
      expect(positions.bannerBottom).toBeLessThanOrEqual(positions.navigationTop);
      await expect(page.locator("#wizard-draft-fields [data-wizard-remove-entry]")).toHaveCount(2);
      await expect(page.locator("#wizard-draft-fields button:visible")).toHaveCount(0);
      await expect(page.locator('#wizard-draft-fields [data-wizard-add="finance"]')).toBeHidden();
      const nonDefaultCursors = await page.locator("#wizard-demo .wizard-shell").evaluate(shell => {
        const eyebrow = shell.querySelector(".eyebrow");
        const content = [...shell.children].slice([...shell.children].indexOf(eyebrow) + 1);
        return content.flatMap(element => [element, ...element.querySelectorAll("*")])
          .filter(element => element.getClientRects().length && getComputedStyle(element).cursor !== "default")
          .map(element => `${element.tagName}.${element.className}: ${getComputedStyle(element).cursor}`);
      });
      expect(nonDefaultCursors).toEqual([]);
      await expect(page.locator("#wizard-draft-fields textarea").first()).toHaveCSS("resize", "none");
      await expect(page.locator("#wizard-file-management-link")).toHaveCount(0);
    } else {
      await expect(closedBanner).toBeHidden();
      await expect(page.locator("#wizard-draft-fields [data-wizard-remove-entry]:visible")).toHaveCount(2);
      await expect(page.locator('#wizard-draft-fields [data-wizard-add="finance"]')).toBeVisible();
    }
    const fields = page.locator("#wizard-draft-fields");
    await expect(fields.locator('[data-wizard-field="description"]').first()).toHaveValue("Synthetic savings");
    await expect(fields.locator("input:enabled, select:enabled, textarea:enabled, button:enabled")).toHaveCount(0);
    await expect(fields.getByRole("button", { name:"Clear saved draft" })).toBeHidden();
    await page.locator("#wizard-case-progress").getByRole("button", { name:"Offer Accepted", exact:true }).click();
    await expect(page).toHaveURL(`${origin}${completionUrl}${closed ? "&view=closed" : ""}`);
    expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
    fixture.verify();
  });
}

for (const stale of [false, true]) {
  test(`closed-case information gathering verifies the closed record (${stale ? "stale" : "current"})`, async ({ page }) => {
    await page.setViewportSize({ width:320, height:844 });
    const fixture = await installFixtures(page, {
      authenticated:true, hasCase:false,
      extraReads:{
        "/api/v1/closed-cases":{ cases:[{
          id:caseId, closed_at:closedAt, closed_reason:"stopped",
        }] },
        [`/cases/${caseId}/workspace`]:{ ...workspace, case:{
          ...workspace.case, closed_at:closedAt, closed_reason:stale ? "accepted" : "stopped",
          attempts_locked_at:closedAt,
        } },
      },
    });
    await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}&view=closed`);
    const banner = page.locator("#closed-case-view-banner");
    if (stale) {
      await expect(page.locator("#wizard-case-progress-status")).toContainText("This case is no longer closed.");
      await expect(banner).toBeHidden();
    } else {
      await expect(banner).toBeVisible();
      await expect(banner.locator("#closed-case-view-status")).toContainText("Synthetic regression case is closed.");
      await expect(page.locator("#wizard-save-status")).toContainText("This view is read-only");
      await expect(page.locator("#wizard-case-progress [aria-current=step]")).toHaveAttribute("data-state", "past");
      await expect(page.locator("#wizard-case-progress [aria-current=step] .demo-attempt-circle")).toHaveCSS("outline-width", "3px");
      await expect(page.locator("#wizard-draft-fields input:enabled, #wizard-draft-fields select:enabled, #wizard-draft-fields textarea:enabled, #wizard-draft-fields button:enabled")).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
    fixture.verify();
  });
}

for (const outcome of ["rejected", "counteroffer", "accepted"]) {
  test(`reopened ${outcome} case can edit information gathering from each attempt`, async ({ page }) => {
    const saved = { ...workspace, case:{ ...workspace.case, attempts_locked_at:closedAt,
      metadata_json:{ workflow_mode:"wizard", wizard_completed:true } },
      attempts:[1, 2].map(ordinal => ({ ordinal, frozen:true,
        profile:{ metadata:{ asset_overview:workspace.asset_overview } } })),
      accepted_offer_url:outcome === "accepted" ? `/settlement-completion?case_id=${caseId}&asset_attempt=2` : null,
    };
    const fixture = await installFixtures(page, {
      authenticated:true, mode:"wizard",
      intake:{ role:"petitioner", finances:[{ id:"asset-1", kind:"asset", description:"Synthetic savings" }] },
      extraReads:{
        [`/cases/${caseId}/workspace`]:saved,
        [`/cases/${caseId}/asset-mediation/2`]:{ revision:1, attempt_ordinal:2, attempt_limit:3, sent:true,
          outcome, stopped:false, completed:true, attempts_locked:true, notes:"",
          document_ids:[], sent_filenames:[], downloaded_formats:[] },
      },
    });
    for (const path of [`/case/assets?case_id=${caseId}&attempt=1`, `/case/assets?case_id=${caseId}&attempt=2`]) {
      await page.goto(`${origin}${path}`);
      const progress = page.locator("#demo-attempt-progress");
      const intake = progress.getByRole("button", { name:"Information gathering", exact:true });
      await expect(intake).toBeEnabled();
      await expect(intake).toHaveAttribute("data-state", "past");
      const color = await intake.locator(".demo-attempt-circle").evaluate(element => getComputedStyle(element).backgroundColor);
      const pastColor = await progress.locator('button[data-state="past"][data-ordinal] .demo-attempt-circle').first()
        .evaluate(element => getComputedStyle(element).backgroundColor);
      expect(color).toBe(pastColor);
      await intake.click();
      await expect(page).toHaveURL(`${origin}/onboarding/wizard?case_id=${caseId}`);
      await expect(page.locator("#wizard-save-status")).toContainText("Restored the draft saved to your case");
      await expect(page.locator('[data-wizard-field="description"]').first()).toHaveValue("Synthetic savings");
      await expect(page.locator('[data-wizard-field="description"]').first()).toBeEnabled();
      await expect(page.locator('[data-wizard-add="finance"]')).toBeEnabled();
      await expect(page.locator("#wizard-case-progress [aria-current=step]")).toHaveAttribute("data-state", "current");
    }
    expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual(
      Array(2).fill(`POST /cases/${caseId}/workspace-entry`));
    fixture.verify();
  });
}

test("reopened case information gathering is editable without a closed notice", async ({ page }) => {
  const fixture = await installFixtures(page, {
    authenticated:true, mode:"wizard",
    extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, case:{
      ...workspace.case, attempts_locked_at:closedAt,
    } } },
  });
  await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}`);
  await expect(page.locator("#wizard-save-status")).toContainText("Restored the draft saved to your case");
  await expect(page.locator("#closed-case-view-banner")).toBeHidden();
  await expect(page.locator("#wizard-case-progress [aria-current=step]")).toHaveAttribute("data-state", "current");
  await expect(page.locator('#wizard-draft-fields [data-wizard-add="finance"]')).toBeVisible();
  await expect(page.locator('#wizard-draft-fields [data-wizard-add="finance"]')).toHaveCSS("cursor", "pointer");
  await expect(page.locator("#wizard-draft-fields")).toBeEnabled();
  expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([`POST /cases/${caseId}/workspace-entry`]);
  fixture.verify();
});

test("reopened intake edits and additions persist and Next saves before navigation", async ({ page }) => {
  const saved = { revision:1, draft:{
    role:"petitioner", dates:{ marriage:{ date:"2020-01-01" }, petition:{ date:"2025-01-01" } },
    finances:[{ id:"asset-1", kind:"asset", category:"Cash and savings", description:"Original savings" }],
  } };
  const fixture = await installFixtures(page, {
    authenticated:true, mode:"wizard",
    extraReads:{
      [`/cases/${caseId}/workspace`]:{ ...workspace, case:{ ...workspace.case,
        attempts_locked_at:closedAt, metadata_json:{ workflow_mode:"wizard", wizard_completed:true } },
        attempts:[{ ordinal:1, frozen:true, profile:{ metadata:{ asset_overview:workspace.asset_overview } } }],
      },
      [`/cases/${caseId}/wizard-intake`]:saved,
    },
    mutationHandler:request => {
      if (new URL(request.url()).pathname !== `/cases/${caseId}/wizard-intake`) return null;
      const payload = request.postDataJSON();
      expect(payload.expected_revision).toBe(saved.revision);
      Object.assign(saved, { revision:saved.revision + 1, draft:payload.draft });
      return { body:saved };
    },
  });
  await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}`);
  const original = page.locator('[data-wizard-entry="asset-1"]');
  await original.locator('[data-wizard-field="description"]').fill("Updated savings");
  await page.locator('[data-wizard-add="finance"]').click();
  const added = page.locator("#wizard-finance-list > .wizard-entry").last();
  await added.locator('[data-wizard-field="description"]').fill("New asset");
  await saveManualFinance(added, "Cash and savings");
  await expect.poll(() => saved.draft.finances.length).toBe(2);
  await expect(page.locator("#wizard-save-status")).toContainText("Saved to your case");
  await page.reload();
  await expect(original.locator('[data-wizard-field="description"]')).toHaveValue("Updated savings");
  await expect(page.locator("#wizard-finance-list > .wizard-entry")).toHaveCount(2);
  await page.locator("#wizard-finance-list > .wizard-entry").last().locator('[data-wizard-remove-entry="finances"]').click();
  await expect.poll(() => saved.draft.finances.length).toBe(1);
  await original.locator('[data-wizard-field="description"]').fill("Final savings");
  await page.locator("#wizard-finish").click();
  await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}`);
  expect(saved.draft.finances[0].description).toBe("Final savings");
  await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}`);
  await original.locator('[data-wizard-field="description"]').fill("Saved before attempt");
  await page.locator('#wizard-case-progress-list button[data-ordinal="1"]').click();
  await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}&attempt=1`);
  expect(saved.draft.finances[0].description).toBe("Saved before attempt");
  await expect(page.locator("#wizard-file-management-link")).toHaveCount(0);
  fixture.verify();
});

for (const destination of ["attempt", "next"]) {
  test(`reopened intake blocks ${destination} navigation when saving fails`, async ({ page }) => {
    const fixture = await installFixtures(page, {
      authenticated:true, mode:"wizard",
      intake:{
        role:"petitioner", dates:{ marriage:{ date:"2020-01-01" }, petition:{ date:"2025-01-01" } },
        finances:[{ id:"asset-1", kind:"asset", category:"Cash and savings", description:"Savings" }],
      },
      extraReads:{ [`/cases/${caseId}/workspace`]:{ ...workspace, case:{ ...workspace.case,
        attempts_locked_at:closedAt, metadata_json:{ workflow_mode:"wizard", wizard_completed:true } },
        attempts:[{ ordinal:1, frozen:true, profile:{ metadata:{ asset_overview:workspace.asset_overview } } }],
      } },
      mutationHandler:() => ({ status:503, body:{ detail:"Saving unavailable." } }),
    });
    await page.goto(`${origin}/onboarding/wizard?case_id=${caseId}`);
    await page.locator('[data-wizard-field="description"]').first().fill("Unsaved savings");
    if (destination === "attempt") await page.locator('#wizard-case-progress-list button[data-ordinal="1"]').click();
    else await page.locator("#wizard-finish").click();
    await expect(page.locator("#wizard-save-status")).toContainText("Saving unavailable");
    await expect(page).toHaveURL(`${origin}/onboarding/wizard?case_id=${caseId}`);
    fixture.verify();
  });
}

test("reopened ordinary case retains read-only assets and permits continuation", async ({ page }) => {
  const fixture = await installFixtures(page, {
    authenticated: true,
    extraReads: {
      [`/cases/${caseId}/workspace`]: {
        ...workspace, case: { ...workspace.case, attempts_locked_at: closedAt },
      },
      [`/cases/${caseId}/asset-mediation/1`]: {
        revision: 1, attempt_ordinal: 1, attempt_limit: 1, sent: true,
        outcome: "rejected", stopped: false, completed: false, attempts_locked: true,
        notes: "Retained response", document_ids: [], sent_filenames: [], downloaded_formats: [],
      },
    },
  });
  await page.goto(`${origin}/case/assets?case_id=${caseId}`);
  await expect(page.locator("#asset-table-rows-case").getByRole("button", { name:"Edit values", exact:true }).first()).toBeDisabled();
  for (const radio of await page.locator('#settlement-demo-response-files-case input[type="radio"]').all()) {
    await expect(radio).toBeDisabled();
  }
  await expect(page.locator("#settlement-demo-next-attempt-case")).toBeEnabled();
  await expect(page.locator("#settlement-demo-stop-case")).toBeEnabled();
  expect(fixture.requests.filter(request => !request.startsWith("GET "))).toEqual([]);
  fixture.verify();
});

for (const width of [1280, 320]) {
  test(`Account inline close refreshes to Closed case at ${width}px`, async ({ page }) => {
    let fixture;
    fixture = await installFixtures(page, {
      authenticated:true,
      extraReads:{ "/api/v1/closed-cases":{ cases:[{
        id:caseId, title:"Synthetic regression case", status:"draft",
        closed_at:closedAt, closed_reason:"stopped",
      }] } },
      mutationHandler:async request => {
        if (new URL(request.url()).pathname !== `/cases/${caseId}/close`) return null;
        expect(request.method()).toBe("POST");
        expect(request.postDataJSON()).toEqual({ reason:"stopped" });
        fixture.setHasCase(false);
        return { body:{ id:caseId, closed_at:closedAt, closed_reason:"stopped" } };
      },
    });
    await page.setViewportSize({ width, height:1000 });
    await page.goto(`${origin}/?view=account`);
    const actions = page.locator("#account-active-case-list .closed-case-actions");
    await expect(actions.locator("button")).toHaveText(["Export data", "Close case", "Continue information gathering"]);
    await actions.getByRole("button", { name:"Close case", exact:true }).click();
    await expect(page.locator("#app-dialog")).toContainText("Your case data is not deleted");
    await expectButtonOnlyCloseDialog(page);
    await expect(page.locator("#app-dialog-confirm")).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(page.locator("#app-dialog-cancel")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#app-dialog-confirm")).toBeFocused();
    await page.locator("#app-dialog-confirm").click();
    await expect(page.locator("#account-active-case-section")).toBeHidden();
    await expect(page.locator("#closed-case-list .closed-case-actions button")).toHaveText(["View", "Reopen", "Export data", "Delete"]);
    expect(fixture.requests.filter(request => request.startsWith("POST "))).toEqual([`POST /cases/${caseId}/close`]);
    expect(fixture.requests.filter(request => request.startsWith("DELETE "))).toEqual([]);
    fixture.verify();
  });
}

test("Account inline close preserves export, cancellation and explicit failure recovery without deletion", async ({ page }) => {
  const fixture = await installFixtures(page, {
    authenticated: true,
    mode: "upload",
    extraReads: { [`/cases/${caseId}/export`]: {} },
    mutationHandler: async (request) => {
      const path = new URL(request.url()).pathname;
      if (path === `/cases/${caseId}/close`) {
        return { status: 503, body: { detail: "Synthetic case action unavailable." } };
      }
      return null;
    },
  });
  await page.goto(`${origin}/?view=account`);
  const actions = page.locator("#account-active-case-section");
  await expect(actions).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await actions.getByRole("button", { name: "Export all case data", exact:true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(`case-${caseId}-export.zip`);
  await expect(page.locator("#active-case-management, #settlement-case-delete")).toHaveCount(0);
  await actions.getByRole("button", { name: "Close case", exact: true }).click();
  await page.locator("#app-dialog-cancel").click();
  expect(fixture.requests.filter(request => request.startsWith("POST "))).toEqual([]);
  await expect(page.locator("#settlement-case-close")).toBeEnabled();
  await actions.getByRole("button", { name: "Close case", exact: true }).click();
  await expect(page.locator("#app-dialog")).toBeVisible();
  await expectButtonOnlyCloseDialog(page);
  await page.locator("#app-dialog-confirm").click();
  await expect(page.locator("#account-active-case-status")).toHaveText("Synthetic case action unavailable.");
  await expect(page.locator("#settlement-case-close")).toBeEnabled();
  expect(fixture.requests).toContain(`POST /cases/${caseId}/close`);
  expect(fixture.requests.filter(request => request.startsWith("DELETE "))).toEqual([]);
  fixture.verify();
});

for (const accepted of [true, false]) {
  test(`existing completion ${accepted ? "accepted" : "unconfirmed"} remains separate from the hidden planner`, async ({ page }) => {
    const selectionId = "00000000-0000-4000-8000-000000000076";
    const fixture = await installFixtures(page, {
      authenticated:true,
      extraReads: {
        [`/cases/${caseId}/settlement-planning/selections/${selectionId}/offer-response`]: {
          outcome: accepted ? "accepted" : null,
          sent_confirmed: accepted,
          sent_documents_complete: accepted,
          attachments: [],
          frozen: true,
        },
      },
    });
    await page.goto(`${origin}/settlement-completion?case_id=${caseId}&selection_id=${selectionId}`);
    if (accepted) {
      await expect(page.locator("#settlement-completion-demo-content")).toBeVisible();
      await expect(page.locator("#settlement-completion-page input[type=file]")).toHaveCount(0);
      await expect(page.locator("#settlement-completion-page .settlement-completion-actions > :visible")).toHaveCount(2);
      await expect(page.locator("#settlement-completion-page")).toHaveCSS("margin-top", "0px");
      await expect(page.getByRole("link", { name:"Back to attempt #1", exact:true })).toHaveAttribute("href", `/case/assets?case_id=${caseId}&attempt=1`);
      await expect(page.getByRole("button", { name:"Close your case", exact:true })).toBeVisible();
    } else {
      await expect(page.locator("#settlement-completion-status")).toHaveText("This completion page is only available for an accepted, confirmed offer.");
      await expect(page.locator("#settlement-completion-demo-content")).toBeHidden();
    }
    await expect(page.locator("#settlement-planner")).toBeHidden();
    fixture.verify();
  });
}

test("accepted real page matches demo guidance and timeline review stays read-only", async ({ page }) => {
  const fixture = await installFixtures(page, {
    authenticated:true,
    extraReads:{ [`/cases/${caseId}/asset-mediation/1`]:{
      revision:1, attempt_ordinal:1, sent:true, outcome:"accepted", completed:false,
    } },
  });
  const guidance = () => page.locator("#settlement-completion-demo-content").evaluate(section => {
    const copy = section.cloneNode(true);
    copy.querySelector("#settlement-completion-demo-notice").remove();
    return copy.innerHTML;
  });
  await page.goto(`${origin}/demo/start?source=demo1`);
  await expect(page.locator("#theme-select")).toBeVisible();
  await page.locator("#wizard-finish").click();
  for (let index = 0; index < 4; index += 1) {
    await page.locator("#settlement-demo-mark-sent").click();
    if (index < 3) await page.locator("#settlement-demo-add-counteroffer").click();
    else await page.locator("#settlement-demo-response-next").click();
  }
  await expect(page.locator("#theme-select")).toBeVisible();
  await expect(page.locator("#settlement-completion-demo-content")).toBeVisible();
  await expectCaseStatusOnly(page);
  const demoGuidance = await guidance();
  await page.goto(`${origin}/settlement-completion?case_id=${caseId}&asset_attempt=1`);
  await expect(page.locator("#theme-select")).toBeVisible();
  await expect(page.locator("#settlement-completion-demo-content")).toBeVisible();
  expect(await guidance()).toBe(demoGuidance);
  await expect(page.locator("#settlement-completion-demo-notice")).toBeHidden();
  await expect(page.locator("#settlement-completion-page input[type=file]")).toHaveCount(0);
  await expect(page.getByRole("link", { name:"Back to mediation", exact:true })).toHaveCount(0);
  await expect(page.locator("#settlement-completion-page .settlement-completion-actions > :visible")).toHaveCount(2);
  await expect(page.getByRole("button", { name:"Close your case", exact:true })).toBeVisible();
  await page.locator('#demo-attempt-progress-list button[data-ordinal="1"]').click();
  await expect(page).toHaveURL(`${origin}/case/assets?case_id=${caseId}&attempt=1`);
  expect(fixture.requests.filter(request => request.startsWith("POST "))).toEqual([]);
  fixture.verify();
});

for (const [backend, reopened] of [
  ["asset-attempt", false], ["offer-response", false],
  ["asset-attempt", true], ["offer-response", true],
]) {
  test(`accepted completion closes the ${reopened ? "reopened" : "new"} case and locks attempts through ${backend}`, async ({ page }) => {
    const selectionId = "00000000-0000-4000-8000-000000000076";
    const expectedPath = backend === "asset-attempt"
      ? `/cases/${caseId}/asset-mediation`
      : `/cases/${caseId}/settlement-planning/selections/${selectionId}/offer-response/complete`;
    const fixture = await installFixtures(page, {
      authenticated: true,
      extraReads: {
        [`/cases/${caseId}/workspace`]: {
          ...workspace, case: { ...workspace.case, closed_at: null,
            attempts_locked_at: reopened ? closedAt : null, status: "settlement" },
        },
        ...(backend === "asset-attempt"
        ? { [`/cases/${caseId}/asset-mediation/1`]: {
          revision: 3, attempt_ordinal: 1, sent: true, outcome: "accepted", completed: reopened,
          attempts_locked: reopened,
        } }
        : { [`/cases/${caseId}/settlement-planning/selections/${selectionId}/offer-response`]: {
          outcome: "accepted", sent_confirmed: true, sent_documents_complete: true,
          attempts_locked: reopened, attachments: [],
        } }),
      },
      mutationHandler: async (request) => {
        expect(new URL(request.url()).pathname).toBe(expectedPath);
        if (backend === "asset-attempt") {
          expect(await request.postDataJSON()).toEqual({
            expected_revision: 3, attempt_ordinal: 1, action: "complete", confirm: true,
          });
          return { body: {
            revision: 4, attempt_ordinal: 1, sent: true, outcome: "accepted",
            completed: true, attempts_locked: true,
          } };
        }
        return { body: { status: "finalized", attempts_locked: true } };
      },
    });
    const url = backend === "asset-attempt"
      ? `${origin}/settlement-completion?case_id=${caseId}&asset_attempt=1`
      : `${origin}/settlement-completion?case_id=${caseId}&selection_id=${selectionId}`;
    await page.goto(`${url}${reopened ? "&review=reopened" : ""}`);
    await page.getByRole("button", { name: "Close your case", exact: true }).click();
    await expect(page.locator("#app-dialog-title")).toHaveText("Close your case?");
    await expect(page.locator("#app-dialog")).toContainText("permanently read-only");
    await expectButtonOnlyCloseDialog(page);
    await page.locator("#app-dialog-confirm").click();
    await expect(page).toHaveURL(`${origin}/?view=account`);
    expect(fixture.requests).toContain(`POST ${expectedPath}`);
    fixture.verify();
  });
}

test("accepted completion does not report closure when locking fails", async ({ page }) => {
  const selectionId = "00000000-0000-4000-8000-000000000076";
  const fixture = await installFixtures(page, {
    authenticated: true,
    extraReads: { [`/cases/${caseId}/settlement-planning/selections/${selectionId}/offer-response`]: {
      outcome: "accepted", sent_confirmed: true, sent_documents_complete: true,
      attempts_locked: false, attachments: [],
    } },
    mutationHandler: async () => ({ status: 503, body: { detail: "The case could not be marked as completed. Please try again." } }),
  });
  await page.goto(`${origin}/settlement-completion?case_id=${caseId}&selection_id=${selectionId}`);
  await page.getByRole("button", { name: "Close your case", exact: true }).click();
  await page.locator("#app-dialog-confirm").click();
  await expect(page.locator("#settlement-completion-status")).toHaveText(
    "The case could not be marked as completed. Please try again.",
  );
  await expect(page.getByRole("button", { name: "Close your case", exact: true })).toBeEnabled();
  expect(fixture.requests).toContain(
    `POST /cases/${caseId}/settlement-planning/selections/${selectionId}/offer-response/complete`,
  );
  fixture.verify();
});

for (const source of ["demo1"]) {
  test(`${source}: real attempt design matches demo at desktop, tablet and mobile widths`, async ({ page }) => {
    const fixture = await installFixtures(page, { authenticated: true, extraReads: { "/api/billing/account/entitlement": { status: source === "demo1" ? "free" : "paid" } } });
    await page.goto(`${origin}/demo/start?source=${source}`);
    await page.locator("#wizard-finish").click();
    await expect(page).toHaveURL(/\/demo\?source=demo1&demo_case_id=/);
    const query = new URL(page.url()).search;
    const styles = async () => {
      const selectors = [
        "body", "#demo-case-navigation",
        "#demo-attempt-progress", ".demo-attempt-progress button",
        ".demo-attempt-circle", ".demo-attempt-progress-label",
      ];
      const result = [];
      for (const selector of selectors) {
        result.push(await page.locator(selector).first().evaluate(element => {
          const style = getComputedStyle(element);
          return Object.fromEntries([
            "position", "paddingTop", "paddingBottom", "paddingLeft", "paddingRight",
            "minHeight", "fontSize", "fontWeight", "color", "backgroundColor",
            "borderRadius", "boxShadow", "gap", "gridTemplateColumns", "gridColumn",
          ].map(property => [property, style[property]]));
        }));
      }
      return result;
    };
    for (const width of [1280, 880, 800, 600, 480, 350]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${origin}/demo${query}`);
      await expectCaseStatusOnly(page);
      const demoCurrent = page.getByRole("button", { name: "1st Attempt, current", exact: true });
      await expect(demoCurrent).toBeDisabled();
      expect(await demoCurrent.evaluate(element => getComputedStyle(element).cursor)).toBe("default");
      await demoCurrent.dispatchEvent("click");
      await expect(page).toHaveURL(`${origin}/demo${query}`);
      await expect(page.locator("#settlement-demo-attempt-status")).toHaveCount(0);
      const demoStyles = await styles();
      await page.goto(`${origin}/case/assets?case_id=${caseId}`);
      await expectCaseStatusOnly(page);
      await expect(page.locator("#case-attempt-banner")).toHaveCount(0);
      const actual = await styles();
      // Grid placement differs between demo and real-case navigation.
      delete demoStyles[1].gridTemplateColumns;
      delete actual[1].gridTemplateColumns;
      delete demoStyles[1].gap;
      delete actual[1].gap;
      for (const style of [demoStyles[2], actual[2]]) {
        delete style.gridColumn;
        delete style.position;
      }
      expect(actual, `Shared attempt design at ${width}px`).toEqual(demoStyles);
      expect(actual[0].paddingTop).toBe("0px");
    }
    fixture.verify();
  });

  test(`${source}: demo starts with information gathering`, async ({ page }) => {
    const fixture = await installFixtures(page);
    await page.goto(`${origin}/demo/start?source=${source}`);
    await expect(page.locator("#wizard-demo")).toBeVisible();
    await expect(page.getByRole("button", { name: "Information gathering", exact: true })).toBeVisible();
    await expect(page.locator("#demo-case-documents-link")).toHaveCount(0);
    await expect(page.locator("#demo-workspace-header")).toBeHidden();
    await expect(page.locator("#dashboard-header, #dashboard-title, #dashboard-intro")).toHaveCount(0);
    await page.locator("#wizard-finish").click();
    await expect(page).toHaveURL(/\/demo\?source=demo1&demo_case_id=/);
    await expect(page.getByRole("button", { name: "Information gathering", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "1st Attempt, current", exact: true })).toBeVisible();
    await expect(page.locator("#demo-attempt-progress-list button[data-ordinal]")).toHaveCount(1);
    await expect(page.locator("#demo-attempt-progress-list [data-state=\"future\"]")).toHaveCount(0);
    fixture.verify();
  });

  test(`${source}: fictional asset scenarios and completion survive planner removal`, async ({ page }) => {
    const fixture = await installFixtures(page);
    await page.goto(`${origin}/demo/start?source=${source}`);
    await page.locator("#wizard-finish").click();
    await expect(page).toHaveURL(/\/demo\?source=demo1&demo_case_id=/);
    const query = new URL(page.url()).search;
    await expect(page.locator("#asset-analysis-view")).toBeVisible();
    await expect(page.locator("#settlement-scenario-results")).toBeVisible();
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await page.locator("#settlement-demo-mark-sent").click();
      await page.locator(attempt < 3 ? "#settlement-demo-add-counteroffer" : "#settlement-demo-response-next").click();
      await expect(page.locator("#demo-attempt-progress-list button[data-ordinal]")).toHaveCount(attempt < 3 ? attempt + 2 : 4);
      await expect(page.locator("#demo-attempt-progress-list [data-state=\"future\"]")).toHaveCount(0);
    }
    await expect(page).toHaveURL(`${origin}/demo/settlement-completion${query}`);
    await expect(page.locator("#settlement-completion-status")).toContainText("Fictional demo only");
    await expect(page.locator("#settlement-completion-page .settlement-completion-actions > :visible")).toHaveCount(1);
    await expect(page.getByRole("button", { name:"Close your case", exact:true })).toBeHidden();
    await expect(page.getByRole("link", { name:"Back to your case", exact:true })).toHaveAttribute("href", new RegExp("/demo\\?"));
    fixture.verify();
  });
}
