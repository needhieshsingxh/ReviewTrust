import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";

const origin = process.env.REVIEWTRUST_TEST_ORIGIN || "http://127.0.0.1:3000";
const { chromium } = await import(process.env.REVIEWTRUST_PLAYWRIGHT_MODULE || "playwright-core");
const browser = await chromium.launch({ executablePath: process.env.REVIEWTRUST_CHROME || "/usr/bin/google-chrome" });
const api = "/api/reviewtrust/";
const content = "ai-summary-content";

async function downloadReport(page, label, type, expected) {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: label, exact: true }).click();
  const path = await (await pending).path();
  const contents = type === "pdf" ? execFileSync("pdftotext", [path, "-"], { encoding: "utf8" })
    : await readFile(path, "utf8");
  assert.match(contents, expected);
  if (type === "pdf") assert.match(contents, /gemini-/);
}

async function checkSummary(page, heading, create) {
  const panel = page.getByRole("region", { name: heading, exact: true });
  await panel.getByRole("button", { name: "Open " + heading.toLowerCase(), exact: true }).click();
  let response;
  if (create) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const pending = page.waitForResponse((reply) => reply.url().includes("/ai-summary") && reply.request().method() === "POST");
      await panel.getByRole("button", { name: "Generate " + heading.toLowerCase(), exact: true }).click();
      response = await pending;
      if (response.status() !== 504 || attempt === 1) break;
      await panel.getByRole("alert").filter({ hasText: "Gemini timed out" }).waitFor();
      console.log(heading, "provider timed out and the recovery state was displayed. Retrying once.");
    }
    assert.equal(response.status(), 200, await response.text());
  }
  await panel.getByTestId(content).waitFor();
  return response ? (await response.json()).summary : null;
}

try {
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await desktop.newPage();
  page.setDefaultTimeout(65000);
  await page.goto(origin + "/register?next=%2Fhistory");
  await page.getByLabel("Name", { exact: true }).fill("AI summary browser check");
  await page.getByLabel("Email", { exact: true }).fill(`reviewtrust-ai-${Date.now()}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("Temporary browser check password");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.waitForURL("**/history");

  const createAnalysis = async (path, options = {}) => {
    const response = await page.request.post(origin + api + path, { ...options, headers: { Origin: origin } });
    assert.equal(response.status(), 201, await response.text());
    return response.json();
  };
  const demo = await createAnalysis("analyze/demo");
  const manual = await createAnalysis("analyze/manual", { data: { productName: "Comparison test sample", reviews: [
    { review_text: "The hinges stayed smooth after several uses.", rating: 4 },
    { review_text: "The charging cable stopped working this week.", rating: 2 },
  ] } });
  const dashboard = new URL("/dashboard?analysis=" + demo.id, origin).href;
  const comparison = new URL("/compare?left=" + demo.id + "&right=" + manual.id, origin).href;
  const singleUrl = origin + api + "analyses/" + demo.id + "/ai-summary";
  const pairUrl = origin + api + "analyses/comparison/ai-summary?left=" + manual.id + "&right=" + demo.id;

  await page.goto(dashboard);
  const summary = await checkSummary(page, "AI review summary", true);
  assert.equal(summary.mode, "demo-excerpts");
  assert.ok(summary.advantages.length > 0 && summary.disadvantages.length > 0);
  console.log("Live dashboard Gemini usage", summary.model, summary.usage);
  await downloadReport(page, "Download PDF", "pdf", /AI-generated review summary/);
  await downloadReport(page, "Download CSV", "csv", /ai_summary_json/);

  await page.goto(comparison);
  const pair = await checkSummary(page, "AI comparison summary", true);
  assert.equal(pair.mode, "aggregates");
  assert.ok(pair.observations.length > 0);
  console.log("Live comparison Gemini usage", pair.model, pair.usage);
  await downloadReport(page, "Download comparison PDF", "pdf", /Comparison observations/);
  await downloadReport(page, "Download comparison CSV", "csv", /Comparison observations/);
  const savedSingle = await (await page.request.get(singleUrl)).json();
  const savedReverse = await (await page.request.get(pairUrl)).json();
  assert.equal(savedSingle.summary.generatedAt, summary.generatedAt);
  assert.equal(savedReverse.summary.generatedAt, pair.generatedAt);

  const archive = await createAnalysis("analyze/url/archive", { form: { url: "https://www.amazon.com/dp/B01LSUQSB0" } });
  await page.goto(new URL("/dashboard?analysis=" + archive.id, origin).href);
  await page.getByRole("button", { name: "Open ai review summary", exact: true }).click();
  await page.getByText("AI summaries are unavailable for historical archive analyses. The archive is processed locally.").waitFor();

  const mobile = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true,
    hasTouch: true, acceptDownloads: true, storageState: await desktop.storageState() });
  const phone = await mobile.newPage();
  let generationCalls = 0;
  phone.on("request", (request) => {
    if (request.url().includes("/ai-summary") && request.method() === "POST") generationCalls++;
  });
  await phone.goto(dashboard);
  await checkSummary(phone, "AI review summary", false);
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await downloadReport(phone, "Download PDF", "pdf", /AI-generated review summary/);
  await phone.goto(comparison);
  await checkSummary(phone, "AI comparison summary", false);
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await downloadReport(phone, "Download comparison CSV", "csv", /Comparison observations/);
  assert.equal(generationCalls, 0);

  const removal = await page.request.delete(origin + api + "analyses/" + demo.id, { headers: { Origin: origin } });
  assert.equal(removal.status(), 200);
  assert.equal((await page.request.get(singleUrl)).status(), 404);
  assert.equal((await page.request.get(pairUrl)).status(), 404);
  console.log("Desktop and mobile summaries, cache reuse, reports, archive restriction and deletion passed");
  await mobile.close();
  await desktop.close();
} finally {
  await browser.close();
}
