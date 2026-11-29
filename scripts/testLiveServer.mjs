import assert from "node:assert/strict";

const origin = process.env.REVIEWTRUST_TEST_ORIGIN || "http://127.0.0.1:3000";

for (const route of ["/", "/analyze", "/processing", "/dashboard", "/compare", "/review/manual-1", "/history", "/evaluation",
  "/login", "/register", "/profile"]) {
  const response = await fetch(new URL(route, origin));
  assert.equal(response.status, 200, route);
  await response.body.cancel();
  console.log(`OK ${route}`);
}

const health = await fetch(new URL("/api/reviewtrust/health", origin));
assert.equal(health.status, 200);
assert.deepEqual(await health.json(), { modelReady: true, mongoReady: true });

const evaluation = await fetch(new URL("/api/reviewtrust/evaluation", origin));
assert.equal(evaluation.status, 200);
assert.equal((await evaluation.json()).models.length, 5);

const history = await fetch(new URL("/api/reviewtrust/analyses", origin));
assert.equal(history.status, 401);
assert.equal(history.headers.get("cache-control"), "private, no-store");
assert.equal((await fetch(new URL("/api/reviewtrust/analyses/comparison/options", origin))).status, 401);
const session = await fetch(new URL("/api/reviewtrust/auth/session", origin));
assert.equal(session.status, 200);
assert.equal((await session.json()).user, null);
console.log("OK FastAPI proxy, trained evaluation, anonymous session and protected history");
