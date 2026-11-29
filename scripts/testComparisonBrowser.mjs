import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const origin = process.env.REVIEWTRUST_TEST_ORIGIN || "http://127.0.0.1:3000";
const { chromium } = await import(process.env.REVIEWTRUST_PLAYWRIGHT_MODULE || "playwright-core");
const browser = await chromium.launch({ executablePath: process.env.REVIEWTRUST_CHROME || "/usr/bin/google-chrome" });
const prefix = "/api/reviewtrust/";
const products = ["B01LSUQSB0", "B076F5P28T"];
const url = (asin) => "https://www.amazon.com/dp/" + asin;
const labels = ["Product A", "Product B"];

try {
  const anonymous = await browser.newPage();
  await anonymous.goto(origin + "/compare");
  await anonymous.getByRole("heading", { name: "Sign in to ReviewTrust" }).waitFor();
  assert.equal((await anonymous.request.get(origin + prefix + "analyses/comparison/options")).status(), 401);
  await anonymous.close();

  let desktopIds;
  for (const mobile of [false, true]) {
    const mode = mobile ? "mobile" : "desktop";
    const context = await browser.newContext({
      viewport: mobile ? { width: 375, height: 812 } : { width: 1440, height: 900 },
      isMobile: mobile, hasTouch: mobile, acceptDownloads: true,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(135000);
    const requests = [], external = [], errors = [], archiveResponses = [];
    page.on("request", (request) => {
      const target = new URL(request.url());
      if (target.origin !== origin) external.push(target.hostname);
      if (target.pathname.startsWith(prefix)) requests.push(request.method() + " " + target.pathname.slice(prefix.length));
    });
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("response", (response) => {
      if (response.url().endsWith("/analyze/url/archive") && response.request().method() === "POST") archiveResponses.push(response);
    });

    await page.goto(origin + "/register?next=%2Fcompare");
    await page.getByLabel("Name", { exact: true }).fill("Comparison " + mode);
    await page.getByLabel("Email", { exact: true }).fill(`compare-${mode}-${Date.now()}@example.com`);
    await page.getByLabel("Password", { exact: true }).fill("Temporary comparison browser test password");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL("**/compare");
    const inputA = page.getByLabel("Product A URL", { exact: true });
    const inputB = page.getByLabel("Product B URL", { exact: true });
    const analyze = page.getByRole("button", { name: "Analyze and compare" });
    const insight = page.getByRole("heading", { name: "Comparison insight" });
    const cards = labels.map((label) => page.getByRole("article", { name: label + " results" }));
    const chooseSaved = async (index, id) => {
      const label = labels[index];
      await page.getByLabel(label + " input", { exact: true }).selectOption("saved");
      await page.getByLabel(label + " saved analysis", { exact: true }).selectOption(id);
    };

    await inputA.fill(url(products[0]));
    if (!mobile) {
      await inputB.fill("https://example.org/dp/" + products[1]);
      await analyze.click();
      await page.getByRole("alert").filter({ hasText: "Enter a full HTTPS" }).waitFor();
      await inputB.fill("https://amazon.com/example/gp/product/" + products[0] + "?tag=test");
      await analyze.click();
      await page.getByRole("alert").filter({ hasText: "Both URLs identify the same listing" }).waitFor();
      assert.equal(requests.filter((request) => request.startsWith("POST analyze/")).length, 0);
    }
    await inputB.fill(url(products[1]));
    await analyze.click();
    await page.waitForFunction(() => document.querySelectorAll("article[aria-label$='results']").length === 2 ||
      [...document.querySelectorAll('[role="alert"]')].some((item) => item.closest("fieldset")));
    const inputErrors = page.locator("fieldset").getByRole("alert");
    assert.equal(await inputErrors.count(), 0, (await inputErrors.allTextContents()).join("\n"));
    await insight.waitFor();
    assert.equal(archiveResponses.length, 2);
    const byAsin = new Map();
    for (const response of archiveResponses) {
      assert.equal(response.status(), 201, await response.text());
      const result = await response.json();
      byAsin.set(result.productId, result);
    }
    const pair = products.map((asin) => byAsin.get(asin));
    const flagShares = pair.map((result) => 100 * result.classificationCounts.suspicious / result.totalReviews);
    const ids = pair.map((result) => result.id);
    if (!mobile) desktopIds = ids;
    for (const [index, result] of pair.entries()) {
      assert.equal(result.totalReviews, index === 0 ? 48 : 50);
      assert.equal(result.languageCoverage.received, 50);
      assert.equal(result.screening.threshold, 49);
      const card = cards[index];
      await card.getByRole("heading", { name: result.productName, exact: true }).waitFor();
      await card.getByText("Historical archive", { exact: true }).waitFor();
      await card.getByText(/June 15, 2020/).waitFor();
      await card.getByText(`${result.classificationCounts.suspicious} (${flagShares[index].toFixed(1)}%)`, { exact: true }).waitFor();
      await card.getByText(result.reviewArchive.reviewDateFrom + " to " + result.reviewArchive.reviewDateThrough).waitFor();
      for (const heading of ["Sentiment distribution", "Positive topics", "Negative topics", "Suspicious pattern analytics", "Model and review data"]) {
        await card.getByRole("heading", { name: heading, exact: true }).waitFor();
      }
      assert.equal(await card.getByText("Unavailable in aggregate-only archive").count(), 2);
    }
    console.log(mode, JSON.stringify(pair.map((r) => [r.productId, r.totalReviews, r.trustScore, r.originalRating, r.adjustedRating, r.classificationCounts.suspicious])));
    const [first, second] = await Promise.all(cards.map((card) => card.boundingBox()));
    assert.ok(mobile ? second.y > first.y + first.height : second.x > first.x + first.width);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));

    for (const format of ["PDF", "CSV"]) {
      const pending = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download comparison " + format }).click();
      const download = await pending;
      assert.equal(download.suggestedFilename(), "reviewtrust-comparison." + format.toLowerCase());
      const content = (await readFile(await download.path())).toString("utf8");
      if (format === "PDF") assert.ok(content.startsWith("%PDF-"));
      else {
        assert.ok(content.includes(flagShares.map((pct) => pct.toFixed(2) + "%").join(",")) && products.every((product) => content.includes(product)));
        assert.ok(!content.includes("review_text"));
      }
    }

    for (const [index, label] of labels.entries()) {
      await page.getByRole("link", { name: `Open ${label} dashboard` }).click();
      await page.getByRole("heading", { name: pair[index].productName, exact: true }).waitFor();
      await page.getByRole("link", { name: "Compare product", exact: true }).click();
      await cards[0].getByRole("heading", { name: pair[index].productName, exact: true }).waitFor();
      await chooseSaved(1, ids[1 - index]);
      await insight.waitFor();
    }

    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "History" }).click();
    for (const result of pair) await page.getByRole("checkbox", { name: "Select " + result.productName, exact: true }).check();
    const historyRequests = requests.length;
    await page.getByRole("link", { name: "Compare selected" }).click();
    await insight.waitFor();
    assert.deepEqual(requests.slice(historyRequests), ["GET analyses/comparison/options"]);

    await page.goto(origin + "/compare");
    await page.getByLabel("Product A input", { exact: true }).selectOption("saved");
    await page.getByLabel("Product A saved analysis", { exact: true }).locator(`option[value="${ids[0]}"]`).waitFor({ state: "attached" });
    const savedRequests = requests.length;
    await chooseSaved(0, ids[0]);
    await chooseSaved(1, ids[1]);
    await page.getByText(`${Math.abs(flagShares[0] - flagShares[1]).toFixed(1)} percentage point higher flagged share`, { exact: false }).waitFor();
    assert.deepEqual(requests.slice(savedRequests), []);

    if (mobile) {
      await page.goto(origin + "/compare?left=" + desktopIds[0] + "&right=" + ids[1]);
      await page.getByRole("alert").filter({ hasText: "unavailable in your private history" }).waitFor();
      assert.equal(await cards[0].count(), 0);
      const foreign = "?left=" + desktopIds[0] + "&right=" + ids[1] + "&format_name=pdf";
      assert.equal((await page.request.get(origin + prefix + "analyses/comparison/report" + foreign)).status(), 404);
      await page.goto(origin + "/dashboard?analysis=" + desktopIds[0]);
      await page.getByRole("heading", { name: "Analysis unavailable" }).waitFor();
    } else {
      await page.getByLabel("Product B input", { exact: true }).selectOption("url");
      await inputB.fill(url("ZZZZZZZZZZ"));
      await page.getByRole("button", { name: "Analyze remaining product" }).click();
      await page.getByRole("alert").filter({ hasText: "Historical reviews are unavailable for ASIN ZZZZZZZZZZ" }).waitFor();
      await cards[0].waitFor();
      await chooseSaved(1, ids[1]);
      await insight.waitFor();
      assert.equal(requests.filter((request) => request === "POST analyze/url/archive").length, 3);

      const fixture = await page.request.post(origin + prefix + "analyze/url", {
        headers: { Origin: origin },
        multipart: {
          url: "https://www.flipkart.com/example/p/itm12345678?pid=MOB123456789",
          file: { name: "regression-fixture.csv", mimeType: "text/csv", buffer: Buffer.from("review_text,rating\nFixture for mixed source comparison,4\n") },
        },
      });
      assert.equal(fixture.status(), 201, await fixture.text());
      await page.goto(origin + "/compare?left=" + ids[0] + "&right=" + (await fixture.json()).id);
      await cards[1].getByText("Product B · Flipkart", { exact: true }).waitFor();
      await page.getByText(/The review sources differ/).waitFor();
      await page.getByText(/Sample coverage differs substantially/).waitFor();
      assert.equal(await page.getByText(/percentage point higher flagged share/).count(), 0);
    }
    assert.deepEqual(external, []);
    assert.deepEqual(errors, []);
    assert.equal(requests.filter((request) => /analyze\/url\/live|marketplace\/jobs/.test(request)).length, 0);
    console.log(`${mode} comparison, reports, dashboard links and private history passed with zero external or live requests`);
    await context.close();
  }
} finally {
  await browser.close();
}
