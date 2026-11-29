import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";

const origin = process.env.REVIEWTRUST_TEST_ORIGIN || "http://127.0.0.1:3000";
const { chromium } = await import(process.env.REVIEWTRUST_PLAYWRIGHT_MODULE || "playwright-core");
const browser = await chromium.launch({ executablePath: process.env.REVIEWTRUST_CHROME || "/usr/bin/google-chrome" });
const fixtures = JSON.parse(await readFile(new URL("../backend/tests/fixtures/multilingual_reviews.json", import.meta.url), "utf8"));
const api = "/api/reviewtrust/";
const quote = (text) => '"' + text.replaceAll('"', '""') + '"';
const csv = "review_id,review_text,rating\n" + fixtures.map((row) => [row.id, quote(row.review), row.rating].join(",")).join("\n");

async function checkCoverage(page) {
  const details = page.getByRole("region", { name: "Language and screening coverage", exact: true }).first();
  await details.getByText("15 of 16 reviews assessed.", { exact: false }).waitFor();
  for (const label of ["Hinglish / Romanized Hindi", "Marathi", "Bengali", "Tamil", "Telugu", "Gujarati", "Punjabi", "Malayalam", "Kannada"]) {
    await details.getByText(label, { exact: true }).waitFor();
  }
  await details.getByText("Multilingual generalization remains experimentally unvalidated.", { exact: false }).waitFor();
}

async function viewReview(page, id, translation) {
  await page.locator('a[href="/review/' + id + '"]').first().click();
  const original = fixtures.find((row) => row.id === id).review;
  const review = page.getByTestId("review-language-text");
  await review.waitFor();
  assert.equal(await review.textContent(), original);
  if (translation) {
    await page.getByRole("button", { name: "English translation", exact: true }).click();
    assert.equal(await review.textContent(), translation);
    assert.equal(await review.getAttribute("lang"), "en");
    await page.getByRole("button", { name: "Original", exact: true }).click();
    assert.equal(await review.textContent(), original);
  } else {
    await page.getByRole("heading", { name: "Unassessed review", exact: true }).waitFor();
    await page.getByText("This review has no screening score.", { exact: false }).waitFor();
  }
  await page.getByRole("link", { name: "Back to Dashboard", exact: true }).click();
}

async function download(page, label, format, expected) {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: label, exact: true }).click();
  const path = await (await pending).path();
  const body = format === "pdf" ? execFileSync("pdftotext", [path, "-"], { encoding: "utf8" }).replace(/\s+/g, " ")
    : await readFile(path, "utf8");
  for (const value of expected) assert.ok(body.includes(value), `Missing report value ${value}`);
}

try {
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await desktop.newPage();
  page.setDefaultTimeout(105000);
  await page.goto(origin + "/register?next=%2Fanalyze");
  await page.getByLabel("Name", { exact: true }).fill("Multilingual browser verification");
  await page.getByLabel("Email", { exact: true }).fill(`multilingual-${Date.now()}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("Temporary multilingual testing password");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.waitForURL("**/analyze");

  await page.getByRole("button", { name: /CSV Upload/ }).click();
  const file = { name: "multilingual-functional-fixture.csv", mimeType: "text/csv", buffer: Buffer.from(csv) };
  await page.locator('input[type="file"]').setInputFiles(file);
  const pending = page.waitForResponse((response) => response.url().endsWith(api + "analyze/csv") && response.request().method() === "POST");
  const start = Date.now();
  await page.getByRole("button", { name: "Analyze CSV Dataset", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Translating eligible reviews into English" }).waitFor();
  const response = await pending;
  assert.equal(response.status(), 201, await response.text());
  const analysis = await response.json();
  console.log("Chrome CSV end-to-end seconds", (Date.now() - start) / 1000, analysis.languageCoverage);
  assert.equal(analysis.languageCoverage.translated, 12);
  assert.equal(analysis.screening.threshold, 49);
  assert.equal(analysis.unassessedReviews[0].review_id, "unknown");
  assert.ok(!("mlScore" in analysis.unassessedReviews[0]));
  assert.ok(analysis.analyzedReviews.every((review) => review.languageProcessing.provider !== "Gemini"));
  const analog = analysis.analyzedReviews.find((review) => review.review_id === "hinglish-negative");

  await page.waitForURL("**/dashboard");
  await checkCoverage(page);
  await viewReview(page, "hinglish-negative", analog.translatedText);
  await page.getByText("Unassessed reviews (1)", { exact: true }).click();
  await viewReview(page, "unknown", null);
  await checkCoverage(page);

  const summaryPanel = page.getByRole("region", { name: "AI review summary", exact: true });
  await summaryPanel.getByRole("button", { name: "Open ai review summary", exact: true }).click();
  const summaryResponse = page.waitForResponse((item) => item.url().endsWith("/ai-summary") && item.request().method() === "POST");
  await summaryPanel.getByRole("button", { name: "Generate ai review summary", exact: true }).click();
  const generated = await summaryResponse;
  assert.equal(generated.status(), 200, await generated.text());
  const summary = (await generated.json()).summary;
  assert.equal(summary.mode, "aggregates");
  assert.match(summary.overall, /15 reviews/);
  console.log("Aggregate-only Gemini summary", summary.model, summary.usage);
  await summaryPanel.getByTestId("ai-summary-content").waitFor();
  await download(page, "Download CSV", "csv", ["translation_model_version", "ai_summary_json", analog.translatedText, "Unassessed", "ಈ ಬ್ಯಾಟರಿ"]);
  await download(page, "Download PDF", "pdf", ["Translation provenance", "IndicTrans2", "English translation", "AI-generated review summary"]);

  const otherResponse = await page.request.post(origin + api + "analyze/manual", {
    headers: { Origin: origin }, data: { productName: "English functional reference", reviews: fixtures.filter((item) => item.english).map((item) => ({
      review_id: item.id, review_text: item.english, rating: item.rating,
    })) },
  });
  assert.equal(otherResponse.status(), 201, await otherResponse.text());
  const reference = await otherResponse.json();
  const comparison = "/compare?left=" + analysis.id + "&right=" + reference.id;
  await page.goto(origin + comparison);
  await checkCoverage(page);
  await page.getByText("Translation or assessment coverage differs by at least 25 percentage points.", { exact: true }).waitFor();
  await download(page, "Download comparison CSV", "csv", ["Translated and assessed,12,0", "Translation provenance"]);
  await download(page, "Download comparison PDF", "pdf", ["Translated and assessed", "IndicTrans2"]);

  const mobile = await browser.newContext({
    viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, acceptDownloads: true,
    storageState: await desktop.storageState(),
  });
  const phone = await mobile.newPage();
  const mutations = [];
  phone.on("request", (request) => { if (request.method() === "POST" && request.url().includes(api)) mutations.push(request.url()); });
  await phone.goto(origin + "/history");
  const history = phone.getByRole("listitem").filter({ hasText: "CSV Review Analysis" });
  await history.getByRole("button", { name: /Open report/ }).click();
  await checkCoverage(phone);
  await viewReview(phone, "hinglish-negative", analog.translatedText);
  const mobileSummary = phone.getByRole("region", { name: "AI review summary", exact: true });
  await mobileSummary.getByRole("button", { name: "Open ai review summary", exact: true }).click();
  await mobileSummary.getByTestId("ai-summary-content").waitFor();
  await download(phone, "Download CSV", "csv", ["translated_review_text", analog.translatedText]);
  await phone.goto(origin + comparison);
  await checkCoverage(phone);
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  assert.deepEqual(mutations, []);
  console.log("Desktop and mobile language coverage, original/translation, unassessed detail, summary cache, history, comparison and exports passed");
  await mobile.close();
  await desktop.close();
} finally {
  await browser.close();
}
