const $ = (id) => document.getElementById(id);
let current = null;
let pollTimer = null;

function show(element, visible = true) {
  if (element) element.classList.toggle("hidden", !visible);
}

function send(type, payload = {}) {
  return chrome.runtime.sendMessage({ type, ...payload }).then((response) => {
    if (!response?.ok) throw new Error(response?.error || "ReviewTrust could not complete this request.");
    return response.value;
  });
}

function setStatus(text, { tone = "neutral", pulse = false } = {}) {
  $("status").textContent = text;
  const banner = $("status-banner");
  if (banner) {
    banner.dataset.tone = tone;
    banner.dataset.pulse = pulse ? "true" : "false";
  }
}

function setPrimary(label, action, { disabled = false, variant = "primary" } = {}) {
  const button = $("primary-action");
  button.textContent = label;
  button.disabled = disabled;
  button.className = variant;
  button.onclick = action;
  show(button);
}

function renderProgress(stage, detail) {
  const box = $("progress");
  box.replaceChildren();
  const head = document.createElement("div");
  head.className = "progress-head";
  const label = document.createElement("strong");
  label.textContent = "Active analysis job";
  const pill = document.createElement("span");
  pill.className = "stage-pill";
  pill.textContent = stage;
  head.append(label, pill);

  const message = document.createElement("p");
  message.className = "status";
  message.textContent = detail || progressText(stage);

  const note = document.createElement("p");
  note.className = "progress-note";
  note.textContent = "You can close this popup — your job continues safely in History.";

  box.append(head, message, note);
  show(box);
}

function renderResult(result) {
  const box = $("result");
  const dashboard = $("dashboard");
  if (!result) {
    show(box, false);
    show(dashboard, false);
    return;
  }

  const counts = result.classificationCounts || {};
  const coverage = result.languageCoverage || {};
  const analyzed =
    result.totalReviews ??
    (Number(counts.likelyGenuine || 0) + Number(counts.uncertain || 0) + Number(counts.suspicious || 0));

  box.replaceChildren();

  const head = document.createElement("div");
  head.className = "result-head";
  const title = document.createElement("h2");
  title.textContent = result.productName || `${result.marketplace || "Product"} analysis`;
  const savedBadge = document.createElement("span");
  savedBadge.className = "state-tag";
  savedBadge.textContent = result.marketplace || "Saved";
  head.append(title, savedBadge);

  const scoreRow = document.createElement("div");
  scoreRow.className = "score-row";
  const score = document.createElement("p");
  score.className = "score";
  score.textContent = result.trustScore == null ? "Unavailable" : Number(result.trustScore).toFixed(1);
  scoreRow.append(score);
  if (result.trustScore != null) {
    const scale = document.createElement("span");
    scale.className = "score-scale";
    scale.textContent = "/ 100";
    scoreRow.append(scale);
  }

  const caption = document.createElement("p");
  caption.className = "score-caption";
  caption.textContent = "Experimental Product Trust Score";

  const bar = document.createElement("div");
  bar.className = "ratio-bar";
  const genuinePct = Number(counts.likelyGenuinePct || 0);
  const uncertainPct = Number(counts.uncertainPct || 0);
  const suspiciousPct = Number(counts.suspiciousPct || 0);
  for (const [cls, pct] of [
    ["ratio-genuine", genuinePct],
    ["ratio-uncertain", uncertainPct],
    ["ratio-suspicious", suspiciousPct],
  ]) {
    if (pct > 0) {
      const slice = document.createElement("div");
      slice.className = cls;
      slice.style.width = `${Math.max(0, Math.min(100, pct))}%`;
      bar.append(slice);
    }
  }

  const metrics = document.createElement("div");
  metrics.className = "metrics";
  const values = [
    [analyzed, "Reviews analyzed", ""],
    [
      counts.likelyGenuinePct == null ? "—" : `${Number(counts.likelyGenuinePct).toFixed(1)}%`,
      "Likely genuine",
      "metric-positive",
    ],
    [
      counts.suspiciousPct == null ? "—" : `${Number(counts.suspiciousPct).toFixed(1)}%`,
      "Likely deceptive",
      "metric-negative",
    ],
  ];
  for (const [value, captionText, extraClass] of values) {
    const item = document.createElement("div");
    item.className = extraClass ? `metric ${extraClass}` : "metric";
    const strong = document.createElement("strong");
    strong.textContent = String(value);
    const detail = document.createElement("span");
    detail.textContent = captionText;
    item.append(strong, detail);
    metrics.append(item);
  }

  box.append(head, scoreRow, caption, bar, metrics);

  const metaParts = [];
  if (coverage.received != null) {
    const assessed = Number(coverage.direct || 0) + Number(coverage.translated || 0);
    metaParts.push(
      coverage.unassessed
        ? `${assessed} / ${coverage.received} assessed (${coverage.unassessed} unassessed)`
        : `${assessed} / ${coverage.received} assessed`,
    );
  }
  const acquisition = result.reviewAcquisition || {};
  if (acquisition.provider) metaParts.push(acquisition.provider);
  if (acquisition.listingRating != null) metaParts.push(`Listed ${acquisition.listingRating}/5`);
  if (result.analysisDate) metaParts.push(new Date(result.analysisDate).toLocaleDateString());

  if (metaParts.length > 0) {
    const foot = document.createElement("p");
    foot.className = "meta-foot";
    foot.textContent = metaParts.join(" · ");
    box.append(foot);
  }

  show(box);
  show(dashboard, Boolean(result.id));
}

function render(value) {
  current = value;
  const product = value.product || {};

  // Product card & unsupported list
  if (product.supportedHost) {
    $("marketplace").textContent = product.name || "Marketplace";
    $("product-badge").textContent = product.validProductPath ? "Product URL" : "Non-product path";
    $("product-url").textContent = value.availability?.productUrl || value.tabUrl || "";
    show($("product"));
    show($("supported-empty"), false);
  } else {
    show($("product"), false);
    show($("supported-empty"), !value.pending && !value.result);
  }

  // Single account header pill
  const accountChip = $("account-chip");
  accountChip.textContent = value.user ? value.user.name : "";
  accountChip.title = value.user ? `Signed in as ${value.user.name}` : "";
  show(accountChip, Boolean(value.user));
  $("logout").classList.toggle("hidden", !value.user);

  // Auth diagnostic alert
  const diagnostic = value.logoutWarning || (!value.user ? value.authError : null);
  $("auth-diagnostic").textContent = diagnostic || "";
  show($("auth-diagnostic"), Boolean(diagnostic && !value.pending));

  // State machine presentation
  show($("progress"), false);

  if (value.pending && value.user) {
    const stage = value.job?.stage || "queued";
    if (stage === "complete" && value.result) {
      setStatus("Analysis saved to your ReviewTrust history.", { tone: "positive" });
      renderResult(value.result);
      setPrimary("Analyze Again", () => void runAction("START_ANALYSIS", { url: value.resultUrl }), {
        variant: "secondary",
      });
    } else if (stage === "submission-unknown") {
      setStatus(value.job.detail, { tone: "warning" });
      renderResult(null);
      setPrimary("Retry Safely", () => void runAction("START_ANALYSIS", { url: value.pending.productUrl }), {
        variant: "primary",
      });
    } else if (stage === "failed" || stage === "cancelled") {
      setStatus(value.job.detail || "The analysis did not complete.", { tone: "negative" });
      renderResult(null);
      if (!value.job.reconciliationRequired) {
        setPrimary("Retry Analysis", () => void runAction("START_ANALYSIS", { url: value.pending.productUrl }), {
          variant: "primary",
        });
      } else {
        show($("primary-action"), false);
      }
    } else {
      setStatus(value.job?.detail || progressText(stage), { tone: "accent", pulse: true });
      renderProgress(stage, value.job?.detail);
      renderResult(null);
      setPrimary("Analysis in progress…", () => {}, { disabled: true, variant: "secondary" });
    }
  } else if (value.result && value.recentResult) {
    setStatus("Showing your recent saved analysis; no provider request was made.", { tone: "positive" });
    renderResult(value.result);
    setPrimary("Analyze Again", () => void runAction("START_ANALYSIS", { url: value.resultUrl }), {
      variant: "secondary",
    });
  } else if (!product.supportedHost) {
    setStatus("Open a supported product page to check review analysis availability.", { tone: "neutral" });
    renderResult(null);
    show($("primary-action"), false);
  } else if (!product.validProductPath) {
    setStatus(
      product.name
        ? `This ${product.name} page is not a recognized product URL.`
        : "This URL is not a supported product link.",
      { tone: "warning" },
    );
    renderResult(null);
    show($("primary-action"), false);
  } else if (!value.user) {
    setStatus("Sign in with your existing ReviewTrust account to check availability and analyze.", { tone: "accent" });
    setPrimary("Sign in", () => void runAction("SIGN_IN"), { variant: "primary" });
    renderResult(null);
  } else if (value.availability?.available) {
    setStatus("Ready when you are. Retrieval starts only after you click Analyze Product.", { tone: "positive" });
    renderResult(null);
    setPrimary("Analyze Product", () => void runAction("START_ANALYSIS", { url: value.availability.productUrl }), {
      variant: "primary",
    });
  } else {
    setStatus(value.availability?.detail || "Review analysis is unavailable for this marketplace.", {
      tone: "warning",
    });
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
    if (value.pending && !pollTimer) {
      pollTimer = window.setInterval(() => void poll(), 1400);
    }
  } catch (error) {
    setStatus(error.message, { tone: "negative" });
    button.disabled = false;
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
    setStatus(error.message, { tone: "negative" });
  }
}

async function poll() {
  try {
    const value = await send("POLL");
    render(value);
    if (!value.pending && pollTimer) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  } catch (error) {
    setStatus(error.message, { tone: "negative" });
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

void send("GET_THEME")
  .then(({ theme }) => {
    document.documentElement.dataset.theme =
      theme === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : theme;
  })
  .catch(() => {});
void refresh();
