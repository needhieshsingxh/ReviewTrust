import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

const origin = process.env.REVIEWTRUST_TEST_ORIGIN || "http://127.0.0.1:3000";
const screenshotDir = process.env.REVIEWTRUST_SCREENSHOT_DIR;
const { chromium } = await import(process.env.REVIEWTRUST_PLAYWRIGHT_MODULE || "playwright-core");
const browser = await chromium.launch({ executablePath: process.env.REVIEWTRUST_CHROME || "/usr/bin/google-chrome" });
if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
const issues = [];

async function inspect(page, path, label, device, locator) {
  const response = await page.goto(origin + path);
  assert.equal(response.status(), 200, path);
  await locator.waitFor();
  const metrics = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth,
    width: document.documentElement.scrollWidth, actions: document.querySelectorAll("main button, main a[href]").length }));
  console.log(device, label, metrics);
  if (metrics.width > metrics.viewport) issues.push(`${device} ${label} overflow ${metrics.width - metrics.viewport}px`);
  if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/${device}-${label}.png`, fullPage: true, animations: "disabled" });
}

try {
  for (const [device, viewport] of [["desktop", { width: 1440, height: 900 }],
    ["tablet", { width: 768, height: 1024 }], ["mobile", { width: 375, height: 812 }]]) {
    const context = await browser.newContext({ viewport, isMobile: device === "mobile", hasTouch: device !== "desktop" });
    const page = await context.newPage();
    page.on("pageerror", (error) => issues.push(`${device} ${new URL(page.url()).pathname} ${error.message}`));
    const main = page.getByRole("main");
    const heading = (name) => main.getByRole("heading", { name, exact: true }).first();
    const api = "/api/reviewtrust/";
    for (const [path, label, title] of [
      ["/", "home", "Screen product reviews before you buy"], ["/evaluation", "evaluation", "Model Performance"],
      ["/login", "login", "Sign in to ReviewTrust"], ["/register", "register", "Create your account"],
    ]) {
      await inspect(page, path, label, device, heading(title));
      if (label === "home") {
        const skip = page.getByRole("link", { name: "Skip to content" });
        await skip.focus();
        await skip.press("Enter");
        await page.waitForURL((url) => url.hash === "#main-content");
        const theme = page.getByRole("button", { name: "Toggle Dark/Light Mode" });
        const initial = await theme.getAttribute("title");
        await theme.press("Space");
        await page.waitForFunction((value) => document.querySelector('button[aria-label="Toggle Dark/Light Mode"]')?.title !== value, initial);
      }
      if (label === "evaluation") {
        await heading("Held-out test performance").waitFor();
        await heading("F1 score by model").waitFor();
        await page.locator("main select").first().selectOption("ott");
        await main.getByRole("heading", { name: /Corpus.*Ott/i }).waitFor();
        await page.locator("main select").nth(1).selectOption("validation");
        await heading("Original classifier validation results").waitFor();
        await heading("Validation performance").waitFor();
      }
    }
    const register = await page.request.post(origin + api + "auth/register", {
      headers: { Origin: origin }, data: { name: "Release route verification", email: `release-${device}-${Date.now()}@example.com`,
        password: "Temporary release verification password" },
    });
    assert.equal(register.status(), 201, await register.text());
    for (const [path, label, title] of [
      ["/analyze", "analyze", "Analyze Product Reviews"], ["/history", "history", "Analysis history"],
      ["/compare", "compare", "Compare products"], ["/processing", "processing", "No analysis in progress"],
      ["/profile", "profile", "Your profile"],
    ]) {
      await inspect(page, path, label, device, heading(title));
      if (label === "analyze") {
        assert.equal(await main.getByLabel("Review source", { exact: true }).count(), 0);
        const marketplaces = main.getByRole("list", { name: "Marketplace availability" });
        await marketplaces.waitFor();
        assert.equal(await marketplaces.getByRole("listitem").count(), 8);
        assert.equal(await marketplaces.getByText(/Amazon US|Myntra/).count(), 0);
        await main.getByRole("button", { name: "Manual Reviews" }).click();
        await main.getByRole("heading", { name: "Manual Review Input" }).waitFor();
        await main.getByRole("button", { name: "CSV Upload" }).click();
        await main.getByRole("button", { name: "Analyze CSV Dataset" }).waitFor();
        await main.getByRole("button", { name: "Product URL" }).click();
        await main.getByLabel("Product URL", { exact: true }).fill("https://example.com/unsupported");
        const submitted = page.waitForResponse((result) => result.url().endsWith("/analyze/url/live") && result.request().method() === "POST");
        await main.getByRole("button", { name: "Analyze Product", exact: true }).click();
        assert.equal((await submitted).status(), 422);
        await main.getByRole("alert").waitFor();
      }
    }
    const response = await page.request.post(origin + api + "analyze/demo", { headers: { Origin: origin } });
    assert.equal(response.status(), 201, await response.text());
    const result = await response.json();
    await inspect(page, "/dashboard?analysis=" + result.id, "dashboard", device,
      page.getByRole("heading", { name: result.productName, exact: true }));
    await inspect(page, "/review/" + result.analyzedReviews[0].review_id, "review", device, page.getByText("Review Content", { exact: true }));
    await context.close();
  }
} finally {
  await browser.close();
}
if (issues.length) {
  console.error(issues.join("\n"));
  process.exitCode = 1;
}
