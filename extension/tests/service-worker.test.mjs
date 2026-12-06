import assert from "node:assert/strict";
import test from "node:test";

const sessionKey = "reviewtrustExtensionSession";
const jobKey = "reviewtrustActiveAnalysis";
const latestKey = "reviewtrustLatestAnalysis";
const origin = "https://reviewtrust-theta.vercel.app";
const redirect = "https://jnidcblgjlgpekhpjgeljhfnifikjagd.chromiumapp.org/";
const storage = {};
const createdTabs = [];
const calls = [];
let currentTab = { url: "https://www.amazon.in/dp/B08N5WRWNW" };
let messageListener;
let nextJob = { id: "c".repeat(32), stage: "running" };
let analysisResult = { id: "d".repeat(32), productName: "Fixture product", marketplace: "Amazon", trustScore: 82 };
let availability = { available: true, marketplace: "Amazon", productUrl: "https://www.amazon.in/dp/B08N5WRWNW", provider: "Fixture", reviewLimit: 5 };
let authCallbackMode = "valid";
let sessionUserId = "account-1";
let revokeFailure = false;

function storageGet(keys) {
  if (typeof keys === "string") return { [keys]: storage[keys] };
  if (Array.isArray(keys)) return Object.fromEntries(keys.map((key) => [key, storage[key]]));
  return { ...storage };
}

globalThis.chrome = {
  runtime: {
    id: "reviewtrust-test-extension",
    getURL: (path) => `chrome-extension://reviewtrust-test-extension/${path}`,
    onMessage: { addListener: (listener) => { messageListener = listener; } },
  },
  storage: {
    local: {
      get: async (keys) => storageGet(keys),
      set: async (values) => Object.assign(storage, values),
      remove: async (keys) => {
        for (const key of Array.isArray(keys) ? keys : [keys]) delete storage[key];
      },
    },
  },
  tabs: {
    query: async () => [currentTab],
    create: async (tab) => { createdTabs.push(tab); },
  },
  identity: {
    getRedirectURL: () => redirect,
    launchWebAuthFlow: async ({ url }) => {
      const state = new URL(url).searchParams.get("state");
      const callback = new URL(redirect);
      callback.searchParams.set("code", "a".repeat(64));
      callback.searchParams.set("state", authCallbackMode === "valid" ? state : "b".repeat(43));
      return callback.href;
    },
  },
};

globalThis.fetch = async (url, options = {}) => {
  const target = new URL(url);
  calls.push({ path: target.pathname, method: options.method || "GET", headers: options.headers });
  assert.equal(target.origin, origin);
  assert.equal(options.credentials, "omit");
  if (target.pathname.endsWith("/auth/extension/token")) {
    return Response.json({ access_token: "e".repeat(64), expires_in: 3600 });
  }
  if (target.pathname.endsWith("/auth/extension/revoke")) {
    return revokeFailure
      ? Response.json({ detail: "Server is unavailable." }, { status: 503 })
      : new Response(null, { status: 204 });
  }
  if (target.pathname.endsWith("/extension/session")) {
    return Response.json({ user: { id: sessionUserId, name: "Fixture User", email: "fixture@example.test" } });
  }
  if (target.pathname.endsWith("/extension/availability")) return Response.json(availability);
  if (target.pathname.endsWith("/analyze/url/live")) return Response.json(nextJob);
  if (target.pathname.endsWith(`/extension/jobs/${"c".repeat(32)}`)) return Response.json(nextJob);
  if (target.pathname.endsWith(`/extension/analyses/${"d".repeat(32)}`)) return Response.json(analysisResult);
  throw new Error(`Unexpected mocked request: ${options.method || "GET"} ${target.pathname}`);
};

await import("../service-worker.mjs");

async function message(type, payload = {}) {
  return new Promise((resolve) => {
    messageListener(
      { type, ...payload },
      { id: chrome.runtime.id, url: chrome.runtime.getURL("popup.html") },
      resolve,
    );
  });
}

test("opening the popup detects the active product without starting retrieval", async () => {
  const response = await message("GET_STATE");
  assert.equal(response.ok, true, response.error);
  assert.equal(response.value.product.site, "amazon.in");
  assert.equal(response.value.product.validProductPath, true);
  assert.equal(calls.length, 0);
});

test("sign-in checks callback state and stores only the short-lived extension session", async () => {
  authCallbackMode = "wrong-state";
  const rejected = await message("SIGN_IN");
  assert.equal(rejected.ok, false);
  assert.match(rejected.error, /state did not match/i);
  assert.equal(storage[sessionKey], undefined);
  assert.equal(calls.length, 0);

  authCallbackMode = "valid";
  const accepted = await message("SIGN_IN");
  assert.equal(accepted.ok, true);
  assert.equal(accepted.value.user.name, "Fixture User");
  assert.equal(storage[sessionKey].accessToken, "e".repeat(64));
  assert.equal(calls.filter((call) => call.path.endsWith("/auth/extension/token")).length, 1);
});

test("explicit analysis persists its job and does not create another submission while it runs", async () => {
  const started = await message("START_ANALYSIS", { url: currentTab.url });
  assert.equal(started.ok, true, started.error);
  assert.equal(started.value.pending.jobId, "c".repeat(32));
  assert.equal(storage[jobKey].requestId.length, 32);
  assert.equal(calls.filter((call) => call.path.endsWith("/analyze/url/live")).length, 1);

  const duplicate = await message("START_ANALYSIS", { url: currentTab.url });
  assert.equal(duplicate.ok, false);
  assert.match(duplicate.error, /already has an analysis in progress/i);
  assert.equal(calls.filter((call) => call.path.endsWith("/analyze/url/live")).length, 1);

  const reopened = await message("POLL");
  assert.equal(reopened.ok, true);
  assert.equal(reopened.value.pending.jobId, "c".repeat(32));
  assert.equal(calls.filter((call) => call.path.endsWith("/analyze/url/live")).length, 1);
});

test("completion loads the saved result and dashboard navigation uses its exact ID", async () => {
  nextJob = { ...nextJob, stage: "complete", analysisId: "d".repeat(32) };
  const completed = await message("POLL");
  assert.equal(completed.ok, true);
  assert.equal(completed.value.result.id, "d".repeat(32));
  assert.equal(storage[jobKey], undefined);
  assert.equal(storage[latestKey].result.productName, "Fixture product");

  const dashboard = await message("OPEN_DASHBOARD", { analysisId: "d".repeat(32) });
  assert.equal(dashboard.ok, true);
  assert.equal(createdTabs.at(-1).url, `${origin}/dashboard?analysis=${"d".repeat(32)}`);
});

test("cached analysis is visible only to the account that owns it", async () => {
  assert.equal(storage[latestKey].accountId, "account-1");
  sessionUserId = "account-2";
  const otherAccount = await message("GET_STATE");
  assert.equal(otherAccount.ok, true, otherAccount.error);
  assert.equal(otherAccount.value.result, null);
  assert.equal(otherAccount.value.recentResult, false);
  sessionUserId = "account-1";
});

test("logout revokes and clears the extension session", async () => {
  storage[jobKey] = { requestId: "f".repeat(32), accountId: "account-1" };
  const result = await message("LOGOUT");
  assert.equal(result.ok, true);
  assert.equal(storage[sessionKey], undefined);
  assert.equal(storage[jobKey], undefined);
  assert.equal(storage[latestKey], undefined);
  assert.equal(calls.filter((call) => call.path.endsWith("/auth/extension/revoke")).length, 1);
});

test("logout clears local credentials and reports an unconfirmed server revocation", async () => {
  storage[sessionKey] = { accessToken: "e".repeat(64), expiresAt: Date.now() + 60_000 };
  storage[latestKey] = { accountId: "account-1", result: analysisResult };
  revokeFailure = true;
  const result = await message("LOGOUT");
  assert.equal(result.ok, true);
  assert.match(result.value.logoutWarning, /server revocation could not be confirmed/i);
  assert.equal(storage[sessionKey], undefined);
  assert.equal(storage[latestKey], undefined);
});

test("expired extension credentials are removed before any authenticated request", async () => {
  storage[sessionKey] = { accessToken: "e".repeat(64), expiresAt: Date.now() - 1 };
  const before = calls.length;
  const state = await message("GET_STATE");
  assert.equal(state.ok, true, state.error);
  assert.equal(state.value.user, null);
  assert.equal(storage[sessionKey], undefined);
  assert.equal(calls.slice(before).some((call) => call.path.endsWith("/extension/session")), false);
});
