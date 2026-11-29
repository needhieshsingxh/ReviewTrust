import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const origin = process.env.REVIEWTRUST_TEST_ORIGIN || "http://127.0.0.1:3000";
const { chromium } = await import(process.env.REVIEWTRUST_PLAYWRIGHT_MODULE || "playwright-core");
const browser = await chromium.launch({ executablePath: process.env.REVIEWTRUST_CHROME || "/usr/bin/google-chrome" });
const api = origin + "/api/reviewtrust/";
const password = "Temporary release verification password";
const product = "https://www.amazon.com/dp/B01LSUQSB0";

try {
  for (const [mode, viewport] of [["desktop", { width: 1440, height: 900 }], ["mobile", { width: 375, height: 812 }]]) {
    const context = await browser.newContext({ viewport, isMobile: mode === "mobile", hasTouch: mode === "mobile", acceptDownloads: true });
    const page = await context.newPage();
    const email = `release-controls-${mode}-${Date.now()}@example.com`;
    const home = await page.goto(origin);
    assert.match(home.headers()["content-security-policy"], /frame-ancestors 'none'/);
    assert.equal(home.headers()["x-content-type-options"], "nosniff");
    await page.getByLabel("Product URL", { exact: true }).fill(product);
    await page.getByRole("button", { name: "Continue to Analysis", exact: true }).click();
    await page.getByRole("link", { name: "Sign in", exact: true }).last().click();
    await page.getByRole("link", { name: "Create an account", exact: true }).click();
    await page.getByLabel("Name", { exact: true }).fill("Release controls test");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await page.waitForURL((url) => url.pathname === "/analyze" && url.searchParams.get("url") === product);
    await page.waitForFunction((expected) => document.querySelector('input[type="url"]')?.value === expected, product);
    assert.equal(await page.getByLabel("Product URL", { exact: true }).inputValue(), product);
    assert.ok((await context.cookies()).some((cookie) => cookie.name === "reviewtrust_session" && cookie.httpOnly));

    for (const productName of ["Delete single", "Delete bulk 1", "Delete bulk 2", "Clear history"]) {
      const response = await page.request.post(api + "analyze/manual", { headers: { Origin: origin }, data: {
        productName, reviews: [{ review_text: "The cable works well with my monitor.", rating: 4 }],
      } });
      assert.equal(response.status(), 201, await response.text());
    }
    await page.goto(origin + "/history");
    await page.getByRole("button", { name: "Open report" }).first().waitFor();
    await page.getByRole("searchbox").fill("Delete single");
    await page.locator('select[name="marketplace"]').selectOption("Manual Input");
    const date = new Date().toISOString().slice(0, 10);
    for (const name of ["start", "end"]) await page.locator(`input[name="${name}"]`).fill(date);
    await page.getByRole("button", { name: "Apply filters" }).click();
    await page.getByRole("button", { name: "Download CSV for Delete single" }).waitFor();
    await page.getByRole("button", { name: "Open report" }).first().waitFor();
    assert.equal(await page.getByRole("button", { name: "Open report" }).count(), 1);

    for (const format of ["CSV", "PDF"]) {
      const event = page.waitForEvent("download");
      await page.getByRole("button", { name: `Download ${format} for Delete single` }).click();
      const contents = await readFile(await (await event).path());
      assert.ok(format === "CSV" ? contents.toString().includes("translation_status") : contents.subarray(0, 5).toString() === "%PDF-");
    }
    await page.getByRole("button", { name: "Delete Delete single", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Cancel", exact: true }).click();
    await page.getByRole("button", { name: "Delete Delete single", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByText("No analyses match these filters.").waitFor();

    await page.goto(origin + "/history");
    for (const index of [1, 2]) await page.getByRole("checkbox", { name: "Select Delete bulk " + index }).check();
    await page.getByRole("button", { name: "Delete selected", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByRole("button", { name: "Delete Delete bulk 1", exact: true }).waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Clear all history", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Clear all history", exact: true }).click();
    await page.getByText("No saved reports yet.").waitFor();

    await page.goto(origin + "/profile");
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await page.goto(origin + "/history");
    await page.getByRole("heading", { name: "Sign in to ReviewTrust", exact: true }).waitFor();
    await page.getByRole("link", { name: "Sign in", exact: true }).last().click();
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByText("No saved reports yet.").waitFor();
    console.log(mode, "URL handoff, registration, logout/login, origin policy, filter, PDF/CSV and deletion controls passed");
    await context.close();
  }
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(origin + "/login");
  const oauth = await page.request.get(api + "auth/session");
  if ((await oauth.json()).googleEnabled) {
    const start = await page.request.post(api + "auth/google/start", { headers: { Origin: origin } });
    assert.equal(start.status(), 200);
    const body = await start.json();
    const google = new URL(Object.values(body).find((value) => typeof value === "string" && value.startsWith("https://accounts.google.com/")));
    assert.equal(google.hostname, "accounts.google.com");
    assert.equal(google.searchParams.get("redirect_uri"), api + "auth/google/callback");
    assert.match(google.searchParams.get("code_challenge_method"), /^S256$/);
    console.log("Configured Google OAuth start returned the Google authorization URL, exact callback, and PKCE");
  }
  await context.close();
} finally {
  await browser.close();
}
