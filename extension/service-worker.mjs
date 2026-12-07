import { detectProduct } from "./marketplaces.mjs";

const PRODUCTION_ORIGIN = "https://reviewtrust-theta.vercel.app";
const SESSION_KEY = "reviewtrustExtensionSession";
const JOB_KEY = "reviewtrustActiveAnalysis";
const RESULT_KEY = "reviewtrustLatestAnalysis";
const AUTH_ERROR_KEY = "reviewtrustAuthError";
const AUTH_TRANSACTION_KEY = "reviewtrustAuthTransaction";
const AUTH_TRANSACTION_TTL_MS = 2 * 60 * 1000;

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
    if (session) {
      await chrome.storage.local.remove(SESSION_KEY);
      await saveAuthError("session_expired");
    }
    return null;
  }
  return session;
}

function authFailureMessage(stage, status, error) {
  const stages = {
    authorization_window: "the ReviewTrust approval window",
    callback_validation: "the sign-in response",
    token_exchange: "the secure token exchange",
    session_validation: "extension session validation",
    session_expired: "your extension session",
    transaction_expired: "the sign-in approval",
  };
  const stageLabel = stages[stage] || "ReviewTrust sign-in";
  if (stage === "session_validation" && status === 403) {
    return "ReviewTrust denied extension session validation (HTTP 403). Your session was retained. Check the installed extension and retry; the request may have been rejected by origin or permission policy.";
  }
  if (stage === "session_validation" && status === 401) {
    return "Your ReviewTrust extension session is invalid or expired (HTTP 401). Sign in again.";
  }
  if (stage === "session_expired") {
    return "Your ReviewTrust extension session expired. Sign in again.";
  }
  if (stage === "transaction_expired") {
    return "ReviewTrust sign-in took too long before the extension session was saved. Start sign-in again.";
  }
  if (stage === "callback_validation") {
    if (error?.message === "ReviewTrust sign-in state did not match.") {
      return "ReviewTrust sign-in state did not match. Restart sign-in; no extension session was saved.";
    }
    if (error?.message === "ReviewTrust sign-in was not approved.") {
      return "ReviewTrust account access was not approved. Restart sign-in when you are ready.";
    }
    return "The sign-in response did not pass security validation. Restart sign-in; no extension session was saved.";
  }
  if (status === 403) {
    return `ReviewTrust denied ${stageLabel} (HTTP 403). No unverified session was saved. Confirm the official extension is installed, then retry.`;
  }
  if (status === 401) {
    return `ReviewTrust rejected ${stageLabel} (HTTP 401). Restart sign-in and approve access again.`;
  }
  if (status) return `ReviewTrust sign-in failed during ${stageLabel} (HTTP ${status}). Please retry.`;
  return `ReviewTrust sign-in could not complete ${stageLabel}. Check your connection and retry.`;
}

async function saveAuthError(stage, error = null) {
  const status = Number.isInteger(error?.status) ? error.status : null;
  const diagnostic = {
    stage,
    status,
    occurredAt: Date.now(),
    message: authFailureMessage(stage, status, error),
  };
  await chrome.storage.local.set({ [AUTH_ERROR_KEY]: diagnostic });
  return diagnostic;
}

async function authTransaction() {
  const values = await chrome.storage.session.get(AUTH_TRANSACTION_KEY);
  const transaction = values[AUTH_TRANSACTION_KEY];
  if (!transaction) return null;
  const redirectUri = chrome.identity.getRedirectURL();
  if (!/^[A-Za-z0-9_-]{43}$/.test(transaction.verifier || "")
      || !/^[A-Za-z0-9_-]{43}$/.test(transaction.state || "")
      || transaction.redirectUri !== redirectUri
      || !Number.isInteger(transaction.createdAt)
      || Date.now() - transaction.createdAt >= AUTH_TRANSACTION_TTL_MS) {
    await chrome.storage.session.remove(AUTH_TRANSACTION_KEY);
    if (transaction && Date.now() - transaction.createdAt >= AUTH_TRANSACTION_TTL_MS) {
      await saveAuthError("transaction_expired");
    }
    return null;
  }
  return transaction;
}

async function authorize() {
  let stage = "authorization_window";
  let transaction = await authTransaction();
  if (!transaction) {
    const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
    transaction = {
      verifier,
      state: base64Url(crypto.getRandomValues(new Uint8Array(32))),
      redirectUri: chrome.identity.getRedirectURL(),
      createdAt: Date.now(),
    };
    await chrome.storage.session.set({ [AUTH_TRANSACTION_KEY]: transaction });
  }
  await chrome.storage.local.remove(AUTH_ERROR_KEY);
  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(transaction.verifier));
    const challenge = base64Url(new Uint8Array(digest));
    const url = new URL("/extension/authorize", await siteOrigin());
    url.searchParams.set("code_challenge", challenge);
    url.searchParams.set("state", transaction.state);
    url.searchParams.set("redirect_uri", transaction.redirectUri);

    const callback = await chrome.identity.launchWebAuthFlow({ url: url.href, interactive: true });
    if (!callback) throw new Error("ReviewTrust sign-in was cancelled.");
    stage = "callback_validation";
    const result = new URL(callback);
    if (result.origin !== new URL(transaction.redirectUri).origin
        || result.pathname !== new URL(transaction.redirectUri).pathname) {
      throw new Error("The ReviewTrust sign-in response was not for this extension.");
    }
    if (result.searchParams.get("state") !== transaction.state) {
      throw new Error("ReviewTrust sign-in state did not match.");
    }
    if (result.searchParams.has("error")) throw new Error("ReviewTrust sign-in was not approved.");
    const code = result.searchParams.get("code");
    if (!/^[a-f0-9]{64}$/.test(code || "")) throw new Error("The ReviewTrust sign-in response was incomplete.");

    stage = "token_exchange";
    const tokenResult = await request("auth/extension/token", {
      method: "POST",
      body: { code, code_verifier: transaction.verifier, redirect_uri: transaction.redirectUri },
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
    await chrome.storage.session.remove(AUTH_TRANSACTION_KEY);
    return session;
  } catch (error) {
    if (stage === "callback_validation") await chrome.storage.session.remove(AUTH_TRANSACTION_KEY);
    const diagnostic = await saveAuthError(stage, error);
    throw new Error(diagnostic.message);
  }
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
  const savedError = await localStorageValue(AUTH_ERROR_KEY);
  let authError = savedError?.message || null;
  if (session) {
    try {
      ({ user } = await request("extension/session", { token: session.accessToken }));
      if (user) {
        authError = null;
        await chrome.storage.local.remove(AUTH_ERROR_KEY);
        await chrome.storage.session.remove(AUTH_TRANSACTION_KEY);
      }
    } catch (error) {
      authError = (await saveAuthError("session_validation", error)).message;
      if (error.status === 401) await chrome.storage.local.remove(SESSION_KEY);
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
  } else {
    const transaction = await authTransaction();
    if (transaction && !authError) {
      authError = "Sign-in has not finished in the extension yet. Complete the ReviewTrust approval window, or click Sign in to resume.";
    }
    if (!transaction && !authError) {
      authError = (await localStorageValue(AUTH_ERROR_KEY))?.message || null;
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
  await chrome.storage.local.remove([SESSION_KEY, JOB_KEY, RESULT_KEY, AUTH_ERROR_KEY]);
  await chrome.storage.session.remove(AUTH_TRANSACTION_KEY);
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
