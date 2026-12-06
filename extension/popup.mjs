const $ = (id) => document.getElementById(id);
let current = null;
let pollTimer = null;

function show(element, visible = true) {
  element.classList.toggle("hidden", !visible);
}

function send(type, payload = {}) {
  return chrome.runtime.sendMessage({ type, ...payload }).then((response) => {
    if (!response?.ok) throw new Error(response?.error || "ReviewTrust could not complete this request.");
    return response.value;
  });
}

function setStatus(text) {
  $("status").textContent = text;
}

function setPrimary(label, action, disabled = false) {
  const button = $("primary-action");
  button.textContent = label;
  button.disabled = disabled;
  button.onclick = action;
  show(button);
}

function renderResult(result) {
  if (!result) {
    show($("result"), false);
    show($("dashboard"), false);
    return;
  }
  const counts = result.classificationCounts || {};
  const coverage = result.languageCoverage || {};
  const analyzed = Number(counts.likelyGenuine || 0) + Number(counts.uncertain || 0) + Number(counts.suspicious || 0);
  $("result").replaceChildren();
  const title = document.createElement("h2");
  title.textContent = result.productName || `${result.marketplace || "Product"} analysis`;
  const score = document.createElement("p");
  score.className = "score";
  score.textContent = result.trustScore == null ? "Unavailable" : `${Number(result.trustScore).toFixed(1)} / 100`;
  const label = document.createElement("p");
  label.className = "url";
  label.textContent = "Experimental Product Trust Score";
  const metrics = document.createElement("div");
  metrics.className = "metrics";
  const values = [
    [analyzed, "Reviews analyzed"],
    [counts.likelyGenuinePct == null ? "—" : `${Number(counts.likelyGenuinePct).toFixed(1)}%`, "Likely genuine"],
    [counts.suspiciousPct == null ? "—" : `${Number(counts.suspiciousPct).toFixed(1)}%`, "Likely deceptive"],
  ];
  for (const [value, caption] of values) {
    const item = document.createElement("div");
    item.className = "metric";
    const strong = document.createElement("strong");
    strong.textContent = String(value);
    const detail = document.createElement("span");
    detail.textContent = caption;
    item.append(strong, detail);
    metrics.append(item);
  }
  $("result").append(title, score, label, metrics);
  show($("result"));
  show($("dashboard"), Boolean(result.id));

  const warnings = [];
  if (coverage.unassessed) warnings.push(`${coverage.unassessed} reviews were not assessed; percentages use assessed reviews only.`);
  const acquisition = result.reviewAcquisition || {};
  if (acquisition.partial) warnings.push("The provider returned a partial review sample.");
  if (acquisition.providerReviewRows != null && acquisition.retrievedCount != null
      && acquisition.retrievedCount < acquisition.providerReviewRows) {
    warnings.push(`${acquisition.providerReviewRows - acquisition.retrievedCount} provider rows were unusable.`);
  }
  $("warning").textContent = warnings.join(" ");
  show($("warning"), warnings.length > 0);
}

function render(value) {
  current = value;
  const product = value.product || {};
  if (product.supportedHost) {
    $("marketplace").textContent = product.name || "Marketplace";
    $("product-url").textContent = value.availability?.productUrl || value.tabUrl || "";
    show($("product"));
  } else {
    show($("product"), false);
  }
  $("account").textContent = value.user ? `Signed in as ${value.user.name}` : "";
  show($("account"), Boolean(value.user));
  $("logout").classList.toggle("hidden", !value.user);
  $("availability").textContent = value.availability?.available
    ? `Review analysis is available via ${value.availability.provider}. Up to ${value.availability.reviewLimit} reviews.`
    : value.availability?.detail || "";
  show($("availability"), Boolean(product.supportedHost && value.user && value.availability));

  if (value.pending && value.user) {
    const stage = value.job?.stage || "queued";
    if (stage === "complete" && value.result) {
      setStatus("Analysis saved to your ReviewTrust history.");
      renderResult(value.result);
      setPrimary("Analyze Again", () => void runAction("START_ANALYSIS", { url: value.resultUrl }), false);
    } else if (stage === "submission-unknown") {
      setStatus(value.job.detail);
      renderResult(null);
      setPrimary("Retry Safely", () => void runAction("START_ANALYSIS", { url: value.pending.productUrl }));
    } else if (stage === "failed" || stage === "cancelled") {
      setStatus(value.job.detail || "The analysis did not complete.");
      renderResult(null);
      if (!value.job.reconciliationRequired) {
        setPrimary("Retry Analysis", () => void runAction("START_ANALYSIS", { url: value.pending.productUrl }));
      } else {
        show($("primary-action"), false);
      }
    } else {
      setStatus(value.job?.detail || progressText(stage));
      renderResult(null);
      setPrimary("Analysis in progress…", () => {}, true);
    }
  } else if (value.result && value.recentResult) {
    setStatus("Showing your recent saved analysis; no provider request was made.");
    renderResult(value.result);
    setPrimary("Analyze Again", () => void runAction("START_ANALYSIS", { url: value.resultUrl }));
  } else if (!product.supportedHost) {
    setStatus("Open a supported product page to check review analysis availability.");
    renderResult(null);
    show($("primary-action"), false);
  } else if (!product.validProductPath) {
    setStatus(product.name ? `This ${product.name} page is not a recognized product URL.` : "This URL is not a supported product link.");
    renderResult(null);
    show($("primary-action"), false);
  } else if (!value.user) {
    setStatus(value.logoutWarning || value.authError || "Sign in with your existing ReviewTrust account to check availability and analyze.");
    setPrimary("Sign in", () => void runAction("SIGN_IN"));
    renderResult(null);
  } else if (value.availability?.available) {
    setStatus("Ready when you are. Retrieval starts only after you click Analyze Product.");
    renderResult(null);
    setPrimary("Analyze Product", () => void runAction("START_ANALYSIS", { url: value.availability.productUrl }));
  } else {
    setStatus(value.availability?.detail || "Review analysis is unavailable for this marketplace.");
    renderResult(null);
    show($("primary-action"), false);
  }
}

function progressText(stage) {
  const messages = {
    queued: "Analysis queued. Waiting for the backend…",
    starting: "Preparing an authorized review retrieval…",
    running: "The review provider is processing the request…",
    retrieving: "Receiving the provider review sample…",
    cached: "Reusing an eligible recent authorized sample…",
    screening: "Screening reviews with the released model…",
    saving: "Saving the report to your account…",
  };
  return messages[stage] || "Analysis is in progress…";
}

async function runAction(type, payload) {
  const button = $("primary-action");
  button.disabled = true;
  try {
    const value = await send(type, payload);
    render(value);
  } catch (error) {
    setStatus(error.message);
    button.disabled = false;
    void refresh();
  }
}

async function refresh() {
  try {
    const value = await send("GET_STATE");
    render(value);
    if (value.pending && !pollTimer) {
      pollTimer = window.setInterval(() => void poll(), 1400);
    }
    if (!value.pending && pollTimer) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  } catch (error) {
    setStatus(error.message);
  }
}

async function poll() {
  try {
    render(await send("POLL"));
  } catch (error) {
    setStatus(error.message);
  }
}

$("dashboard").addEventListener("click", () => {
  if (current?.result?.id) void send("OPEN_DASHBOARD", { analysisId: current.result.id });
});
$("history").addEventListener("click", () => void send("OPEN_HISTORY"));
$("website").addEventListener("click", () => void send("OPEN_WEBSITE"));
$("logout").addEventListener("click", () => void runAction("LOGOUT"));
$("theme-toggle").addEventListener("click", async () => {
  const value = await send("TOGGLE_THEME");
  document.documentElement.dataset.theme = value.theme;
});

void send("GET_THEME").then(({ theme }) => {
  document.documentElement.dataset.theme = theme === "system"
    ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
    : theme;
}).catch(() => {});
void refresh();
