import assert from "assert";

async function runLiveServerTests() {
  console.log("==================================================");
  console.log("TESTING LIVE SERVER ROUTES (http://localhost:3000)");
  console.log("==================================================");

  const baseUrl = "http://localhost:3000";

  // Test 1: Home Page
  {
    const res = await fetch(`${baseUrl}/`);
    assert.strictEqual(res.status, 200, "Home page should return HTTP 200");
    const html = await res.text();
    assert(html.includes("AI-Based Detection and Analysis of Deceptive Product Reviews"), "Home page must contain the title");
    assert(html.includes("Analyze a Product"), "Home page must contain primary CTA");
    assert(html.includes("Product Trust Score"), "Home page must contain sample preview card");
    console.log("  ✓ PASSED: 1. Home Page Route (HTTP 200, Hero & Preview present)");
  }

  // Test 2: Analyze Page
  {
    const res = await fetch(`${baseUrl}/analyze`);
    assert.strictEqual(res.status, 200, "Analyze page should return HTTP 200");
    const html = await res.text();
    assert(html.includes("Analyze Product Reviews"), "Analyze page must contain header");
    assert(html.includes("Manual Reviews"), "Analyze page must contain Manual tab");
    assert(html.includes("CSV Upload"), "Analyze page must contain CSV tab");
    assert(html.includes("Product URL"), "Analyze page must contain URL tab");
    console.log("  ✓ PASSED: 2. Analyze Page Route (HTTP 200, All 3 tabs present)");
  }

  // Test 3: Processing Page
  {
    const res = await fetch(`${baseUrl}/processing`);
    assert.strictEqual(res.status, 200, "Processing page should return HTTP 200");
    const html = await res.text();
    assert(html.includes("Processing Review Signals") || html.includes("Deterministic Analysis Pipeline"), "Processing page must contain pipeline header");
    console.log("  ✓ PASSED: 3. Processing Page Route (HTTP 200, Pipeline UI present)");
  }

  // Test 4: Dashboard Page (Empty state fallback)
  {
    const res = await fetch(`${baseUrl}/dashboard`);
    assert.strictEqual(res.status, 200, "Dashboard page should return HTTP 200");
    const html = await res.text();
    // In SSR without storage, dashboard renders the initial HTML
    console.log("  ✓ PASSED: 4. Dashboard Page Route (HTTP 200)");
  }

  // Test 5: Review Details Page
  {
    const res = await fetch(`${baseUrl}/review/REV_1001`);
    assert.strictEqual(res.status, 200, "Review detail page should return HTTP 200");
    const html = await res.text();
    console.log("  ✓ PASSED: 5. Review Details Dynamic Route (HTTP 200)");
  }

  console.log("\n==================================================");
  console.log("ALL LIVE SERVER ROUTE TESTS PASSED!");
  console.log("==================================================\n");
}

runLiveServerTests().catch((err) => {
  console.error("Server test failure:", err);
  process.exit(1);
});
