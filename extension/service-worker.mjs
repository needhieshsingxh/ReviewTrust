import { detectProduct } from "./marketplaces.mjs";

const PRODUCTION_ORIGIN = "https://reviewtrust-theta.vercel.app";
const SESSION_KEY = "reviewtrustExtensionSession";
const JOB_KEY = "reviewtrustActiveAnalysis";
const RESULT_KEY = "reviewtrustLatestAnalysis";

async function siteOrigin() {
  const configured = await localStorageValue("reviewtrustSiteOrigin");
  if (configured === PRODUCTION_ORIGIN || configured === "http://127.0.0.1:3000") return configured;
  return PRODUCTION_ORIGIN;
}

function localStorageValue(key) {
  return chrome.storage.local.get(key).then((values) => values[key]);
}

async function apiUrl(path) {
  return new URL(`/api/reviewtrust/${path}`, await siteOrigin()).href;
}

async function request(path, { method = "GET", body, token, requestId } = {}) {
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (requestId) headers.set("X-ReviewTrust-Request-ID", requestId);
  if (body && !(body instanceof FormData)) headers.set("Content-Type", "application/json");
  const response = await fetch(await apiUrl(path), {
    method,
    headers,
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    credentials: "omit",
    cache: "no-store",
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    const failure = new Error(typeof error?.detail === "string" ? error.detail : `ReviewTrust returned HTTP ${response.status}.`);
    failure.status = response.status;
    throw failure;
  }
  return response.status === 204 ? null : response.json();
}

async function storedSession() {
  const values = await chrome.storage.local.get(SESSION_KEY);
  const session = values[SESSION_KEY];
  if (!session?.accessToken || session.expiresAt <= Date.now()) {
    if (session) await chrome.storage.local.remove(SESSION_KEY);
    return null;
  }
  return session;
}

async function authorize() {
  const verifierBytes = crypto.getRandomValues(new Uint8Array(32));
  const verifier = base64Url(verifierBytes);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = base64Url(new Uint8Array(digest));
  const state = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const redirectUri = chrome.identity.getRedirectURL();
  const url = new URL("/extension/authorize", await siteOrigin());
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("state", state);
  url.searchParams.set("redirect_uri", redirectUri);

  const callback = await chrome.identity.launchWebAuthFlow({ url: url.href, interactive: true });
  if (!callback) throw new Error("ReviewTrust sign-in was cancelled.");
  const result = new URL(callback);
  if (result.origin !== new URL(redirectUri).origin || result.pathname !== new URL(redirectUri).pathname) {
    throw new Error("The ReviewTrust sign-in response was not for this extension.");
  }
  if (result.searchParams.get("state") !== state) throw new Error("ReviewTrust sign-in state did not match.");
  if (result.searchParams.has("error")) throw new Error("ReviewTrust sign-in was not approved.");
  const code = result.searchParams.get("code");
  if (!/^[a-f0-9]{64}$/.test(code || "")) throw new Error("The ReviewTrust sign-in response was incomplete.");
  const tokenResult = await request("auth/extension/token", {
    method: "POST",
    body: { code, code_verifier: verifier, redirect_uri: redirectUri },
  });
  if (!/^[a-f0-9]{64}$/.test(tokenResult.access_token || "")
      || !Number.isInteger(tokenResult.expires_in)
      || tokenResult.expires_in <= 0
      || tokenResult.expires_in > 8 * 60 * 60) {
    throw new Error("ReviewTrust returned an invalid extension session.");
  }
  const session = {
    accessToken: tokenResult.access_token,
    expiresAt: Date.now() + tokenResult.expires_in * 1000,
  };
  await chrome.storage.local.set({ [SESSION_KEY]: session });
  return session;
}

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab || {};
}

async function currentContext({ checkAvailability = true } = {}) {
  const tab = await getActiveTab();
  const product = detectProduct(tab.url || "");
  const session = await storedSession();
  let user = null;
  let availability = null;
  let authError = null;
  if (session) {
    try {
      ({ user } = await request("extension/session", { token: session.accessToken }));
    } catch (error) {
      authError = error.message;
      if (error.status === 401 || error.status === 403) await chrome.storage.local.remove(SESSION_KEY);
      user = null;
    }
    if (checkAvailability && user && product.supportedHost && product.validProductPath) {
      try {
        availability = await request(
          `extension/availability?url=${encodeURIComponent(tab.url)}`,
          { token: session.accessToken },
        );
      } catch (error) {
        availability = { available: false, detail: error.message };
      }
    }
  }

  const values = await chrome.storage.local.get([JOB_KEY, RESULT_KEY]);
  const pending = values[JOB_KEY] || null;
  const recent = values[RESULT_KEY] || null;
  const accountResult = recent && user && recent.accountId === user.id ? recent : null;
  return {
    tabUrl: tab.url || "",
    product,
    user,
    authError,
    availability,
    pending,
    result: accountResult && accountResult.productUrl === availability?.productUrl ? accountResult.result : null,
    resultUrl: accountResult && accountResult.productUrl === availability?.productUrl ? accountResult.productUrl : null,
    recentResult: Boolean(accountResult && accountResult.productUrl === availability?.productUrl
      && Date.now() - recent.savedAt < 60 * 60 * 1000),
  };
}

async function getJobState() {
  const values = await chrome.storage.local.get(JOB_KEY);
  const pending = values[JOB_KEY];
  if (!pending) return currentContext();
  const context = await currentContext({ checkAvailability: false });
  if (!context.user) return { ...context, job: null };
  if (pending.accountId && pending.accountId !== context.user.id) {
    await chrome.storage.local.remove(JOB_KEY);
    return currentContext();
  }
  const session = await storedSession();
  if (!session) return { ...context, job: null };
  let job;
  try {
    job = pending.jobId
      ? await request(`extension/jobs/${encodeURIComponent(pending.jobId)}`, { token: session.accessToken })
      : await request(`extension/requests/${encodeURIComponent(pending.requestId)}`, { token: session.accessToken });
  } catch (error) {
    if (!pending.jobId && error.status === 404) {
      return {
        ...(await currentContext()), pending,
        job: { stage: "submission-unknown", detail: "Submission was not confirmed. Retrying will reuse the same request ID." },
      };
    }
    throw error;
  }
  if (job.stage === "complete" && job.analysisId) {
    const result = await request(`extension/analyses/${encodeURIComponent(job.analysisId)}`, { token: session.accessToken });
    await chrome.storage.local.set({
      [RESULT_KEY]: {
        result, productUrl: pending.productUrl, accountId: pending.accountId, savedAt: Date.now(),
      },
    });
    await chrome.storage.local.remove(JOB_KEY);
    return {
      ...(await currentContext()), pending: null, job, result, resultUrl: pending.productUrl, recentResult: true,
    };
  }
  if (job.stage === "failed" || job.stage === "cancelled") {
    await chrome.storage.local.set({ [JOB_KEY]: { ...pending, terminal: job } });
  }
  return { ...context, pending: { ...pending, productUrl: pending.productUrl }, job };
}

async function startAnalysis(url) {
  const session = await storedSession();
  if (!session) throw new Error("Sign in to ReviewTrust before analyzing a product.");
  const context = await currentContext();
  if (!context.product.supportedHost || !context.product.validProductPath) {
    throw new Error("Open a supported product page before starting an analysis.");
  }
  if (!context.user) throw new Error(context.authError || "Sign in to ReviewTrust before analyzing a product.");
  const availability = await request(`extension/availability?url=${encodeURIComponent(url)}`, {
    token: session.accessToken,
  });
  if (!availability.available) throw new Error(availability.detail || "Review analysis is unavailable for this product.");

  const values = await chrome.storage.local.get(JOB_KEY);
  let currentJob = values[JOB_KEY];
  if (currentJob?.terminal?.reconciliationRequired) {
    throw new Error("A provider request needs reconciliation. Check its status before starting another analysis.");
  }
  if (currentJob && !currentJob.terminal) {
    if (currentJob.productUrl !== availability.productUrl) {
      throw new Error("Another ReviewTrust analysis is still running. Reopen the extension to check its progress.");
    }
    if (currentJob.jobId) {
      throw new Error("This product already has an analysis in progress. Reopen the extension to check its status.");
    }
  }

  const requestId = currentJob?.requestId && !currentJob.jobId && !currentJob.terminal
    ? currentJob.requestId
    : crypto.randomUUID().replaceAll("-", "");
  const pending = currentJob?.requestId === requestId
    ? currentJob
    : {
      requestId, productUrl: availability.productUrl, jobId: null,
      accountId: context.user.id, startedAt: Date.now(),
    };
  await chrome.storage.local.set({ [JOB_KEY]: pending });
  const form = new FormData();
  form.append("url", availability.productUrl);
  try {
    const job = await request("analyze/url/live", {
      method: "POST", body: form, token: session.accessToken, requestId,
    });
    const next = { ...pending, jobId: job.id, terminal: null };
    await chrome.storage.local.set({ [JOB_KEY]: next });
    if (job.stage === "complete" && job.analysisId) return getJobState();
    return { ...(await currentContext()), pending: next, job };
  } catch (error) {
    if (error.status && error.status < 500 && error.status !== 409) {
      await chrome.storage.local.set({ [JOB_KEY]: { ...pending, terminal: { stage: "failed", detail: error.message } } });
    }
    throw error;
  }
}

async function logout() {
  const session = await storedSession();
  let logoutWarning = null;
  if (session) {
    try {
      await request("auth/extension/revoke", { method: "POST", token: session.accessToken });
    } catch (error) {
      logoutWarning = `Signed out on this device, but server revocation could not be confirmed: ${error.message}`;
    }
  }
  await chrome.storage.local.remove([SESSION_KEY, JOB_KEY, RESULT_KEY]);
  return { ...(await currentContext()), logoutWarning };
}

async function handle(message) {
  switch (message.type) {
    case "GET_STATE": return getJobState();
    case "POLL": return getJobState();
    case "SIGN_IN": await authorize(); return currentContext();
    case "LOGOUT": return logout();
    case "START_ANALYSIS": return startAnalysis(message.url);
    case "GET_THEME": {
      const values = await chrome.storage.local.get("reviewtrustTheme");
      return { theme: values.reviewtrustTheme || "system" };
    }
    case "TOGGLE_THEME": {
      const values = await chrome.storage.local.get("reviewtrustTheme");
      const theme = values.reviewtrustTheme === "dark" ? "light" : "dark";
      await chrome.storage.local.set({ reviewtrustTheme: theme });
      return { theme };
    }
    case "OPEN_DASHBOARD":
      if (!/^[a-f0-9]{32}$/.test(message.analysisId || "")) throw new Error("The saved analysis ID is invalid.");
      await chrome.tabs.create({ url: new URL(`/dashboard?analysis=${encodeURIComponent(message.analysisId)}`, await siteOrigin()).href });
      return {};
    case "OPEN_HISTORY":
      await chrome.tabs.create({ url: new URL("/history", await siteOrigin()).href });
      return {};
    case "OPEN_WEBSITE":
      await chrome.tabs.create({ url: new URL("/extension", await siteOrigin()).href });
      return {};
    default: throw new Error("Unknown ReviewTrust extension action.");
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL("popup.html"))) return false;
  void handle(message).then(
    (value) => sendResponse({ ok: true, value }),
    (error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "ReviewTrust could not complete this request." }),
  );
  return true;
});
