import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";

const origin = process.env.REVIEWTRUST_TEST_ORIGIN || "http://127.0.0.1:3000";
const { chromium } = await import(process.env.REVIEWTRUST_PLAYWRIGHT_MODULE || "playwright-core");
const browser = await chromium.launch({ executablePath: process.env.REVIEWTRUST_CHROME || "/usr/bin/google-chrome" });
const prefix = origin + "/api/reviewtrust/";
const testAsins = [
  ["B01LSUQSB0", "B076F5P28T", "B07B7K7N3P", "B01H3MTVE8", "B07L4Q8913"],
  ["B0725C3RJX", "B0062IWQVU", "B07S7DVT33", "B014SG66UO", "B083P1HY43"],
];
const variants = [
  asin => `https://www.amazon.com/dp/${asin}`,
  asin => `https://amazon.com/Product-Name/dp/${asin.toLowerCase()}/ref=share?tag=tracking&th=1#detail`,
  asin => `https://www.amazon.com/gp/product/${asin}?ref_=test`,
  asin => `https://www.amazon.com/gp/aw/d/${asin.toLowerCase()}?psc=1`,
  asin => `https://www.amazon.com/product-reviews/${asin}?ie=UTF8`,
];

try {
  const guest = await browser.newContext();
  assert.equal((await guest.request.get(prefix + "archive/products")).status(), 401);
  await guest.close();

  for (const [index, windowAsins] of testAsins.entries()) {
    const mobile = index === 1;
    const mode = mobile ? "mobile" : "desktop";
    const context = await browser.newContext({
      viewport: mobile ? { width: 375, height: 812 } : { width: 1440, height: 900 },
      isMobile: mobile, hasTouch: mobile, acceptDownloads: true,
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const page = await context.newPage();
    page.setDefaultTimeout(120000);
    const external = [], unexpected = [], pageErrors = [];
    page.on("request", (request) => {
      const target = new URL(request.url());
      if (target.origin !== origin) external.push(target.hostname);
      if (target.pathname.endsWith("/analyze/url/live")) unexpected.push(target.pathname);
    });
    page.on("pageerror", error => pageErrors.push(error.message));

    await page.goto(origin + "/register?next=%2Fanalyze");
    await page.getByLabel("Name", { exact: true }).fill("Archive Catalog Test");
    await page.getByLabel("Email", { exact: true }).fill(`archive-catalog-${mode}-${Date.now()}@example.com`);
    await page.getByLabel("Password", { exact: true }).fill("Temporary ReviewTrust archive test password");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL("**/analyze");

    const catalog = page.getByRole("region", { name: "Supported Amazon.com products" });
    const search = catalog.getByRole("searchbox");
    const productUrl = page.getByLabel("Product URL", { exact: true });
    const submit = page.getByRole("button", { name: "Analyze Product", exact: true });
    await catalog.getByText("3,388 matching products", { exact: false }).waitFor();
    assert.equal(await catalog.getByRole("listitem").count(), 25);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));

    if (!mobile) {
      await catalog.getByRole("button", { name: "Next", exact: true }).click();
      await catalog.getByText("Showing 26–50", { exact: false }).waitFor();
      await catalog.getByRole("button", { name: "Previous", exact: true }).click();
      await catalog.getByText("Showing 1–25", { exact: false }).waitFor();
      await search.fill("revlon one-step");
      await catalog.getByRole("button", { name: "Select URL for B01LSUQSB0" }).waitFor();
      assert((await catalog.getByRole("listitem").count()) < 25);
    }

    await search.fill(variants[2](windowAsins[0]));
    const select = catalog.getByRole("button", { name: "Select URL for " + windowAsins[0] });
    await select.waitFor();
    assert.equal(await catalog.getByRole("listitem").count(), 1);
    const canonical = variants[0](windowAsins[0]);
    await catalog.getByRole("button", { name: "Copy URL for " + windowAsins[0] }).click();
    await catalog.getByText("Copied the URL for " + windowAsins[0] + ".").waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), canonical);
    await select.click();
    assert.equal(await productUrl.inputValue(), canonical);

    const records = [];
    for (const [offset, asin] of windowAsins.entries()) {
      if (offset) await productUrl.fill(variants[offset](asin));
      const pending = page.waitForResponse(r => r.url() === prefix + "analyze/url/archive" && r.request().method() === "POST", { timeout: 120000 });
      const started = performance.now();
      await submit.click();
      const response = await pending;
      const text = await response.text();
      assert.equal(response.status(), 201, text);
      const result = JSON.parse(text);
      assert.equal(result.productId, asin);
      assert.equal(result.reviewArchive.productUrl, variants[0](asin));
      assert.equal(result.screening.threshold, 49);
      assert.equal(result.languageCoverage.received, 50);
      assert(result.totalReviews > 0);
      assert.deepEqual(result.analyzedReviews, []);
      await page.getByRole("heading", { name: "Historical Amazon.com review analysis" }).waitFor();
      records.push({ id: result.id, asin, assessed: result.totalReviews,
        archiveCount: result.reviewArchive.archivedReviewCount, milliseconds: Math.round(performance.now() - started) });

      if (offset === 0) {
        for (const format of ["PDF", "CSV"]) {
          const pendingDownload = page.waitForEvent("download");
          await page.getByRole("button", { name: "Download " + format }).click();
          const report = await pendingDownload;
          const content = await readFile(await report.path());
          if (format === "PDF") assert(content.toString("utf8", 0, 5) === "%PDF-");
          else {
            assert(content.toString().includes("archive_source"));
            assert(!content.toString().includes("review_text"));
          }
        }
      }
      await page.goto(origin + "/analyze");
    }

    const unknown = "https://www.amazon.com/dp/ZZZZZZZZZZ?tag=tracking";
    await search.fill("ZZZZZZZZZZ");
    await catalog.getByText("No historical products match this search.").waitFor();
    await productUrl.fill(unknown);
    const unavailable = page.waitForResponse(r => r.url() === prefix + "analyze/url/archive" && r.request().method() === "POST");
    await submit.click();
    assert.equal((await unavailable).status(), 404);
    await page.getByRole("alert").filter({ hasText: "Historical reviews are unavailable for ASIN ZZZZZZZZZZ" }).waitFor();
    assert.equal(await productUrl.inputValue(), unknown);

    const saved = await context.request.get(prefix + "analyses");
    assert.equal(saved.status(), 200);
    assert.deepEqual(new Set((await saved.json()).entries.map(entry => entry.id)), new Set(records.map(row => row.id)));
    await page.goto(origin + "/dashboard?analysis=" + records[0].id);
    await page.getByRole("heading", { name: "Historical Amazon.com review analysis" }).waitFor();
    assert.deepEqual(unexpected, []);
    assert.deepEqual(external, []);
    assert.deepEqual(pageErrors, []);
    console.log(mode, JSON.stringify(records.map(({ id, ...result }) => result)));
    await context.close();
  }
} finally {
  await browser.close();
}
