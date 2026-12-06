import assert from "node:assert/strict";
import test from "node:test";
import { detectProduct, supportedMarketplaces } from "../marketplaces.mjs";

const products = [
  ["https://www.amazon.in/dp/B08N5WRWNW", "amazon.in"],
  ["https://www.flipkart.com/sample/p/itm12345678?pid=KIT12345678", "flipkart.com"],
  ["https://www.aliexpress.com/item/1005001234567890.html", "aliexpress.com"],
  ["https://www.walmart.com/ip/sample/123456", "walmart.com"],
  ["https://www.target.com/p/sample/-/A-12345678", "target.com"],
  ["https://www.wayfair.com/brand/pdp/sample-abcd1234.html", "wayfair.com"],
  ["https://www.meesho.com/sample/p/1a2b3c", "meesho.com"],
  ["https://www.nykaa.com/sample/p/1234567?skuId=7654321", "nykaa.com"],
];

test("detects product URLs from the eight supported marketplace adapters", () => {
  assert.equal(supportedMarketplaces.length, 8);
  for (const [url, site] of products) {
    assert.deepEqual(
      { supportedHost: detectProduct(url).supportedHost, validProductPath: detectProduct(url).validProductPath, site: detectProduct(url).site },
      { supportedHost: true, validProductPath: true, site },
    );
  }
});

test("rejects non-product paths, unsafe schemes, and lookalike domains", () => {
  for (const url of [
    "https://www.amazon.in/",
    "http://www.amazon.in/dp/B08N5WRWNW",
    "https://www.amazon.in.attacker.invalid/dp/B08N5WRWNW",
    "https://user:password@www.amazon.in/dp/B08N5WRWNW",
    "https://www.amazon.in:8443/dp/B08N5WRWNW",
    "not a URL",
  ]) {
    const result = detectProduct(url);
    assert.ok(!result.supportedHost || !result.validProductPath, url);
  }
});

test("recognizes approved share-link hosts without claiming retrieval is available", () => {
  const result = detectProduct("https://amzn.in/d/fixture");
  assert.equal(result.supportedHost, true);
  assert.equal(result.validProductPath, true);
  assert.equal(result.shortLink, true);
  assert.equal(result.site, "amazon.in");
});
