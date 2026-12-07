import Link from "next/link";
import { Download, ExternalLink, Puzzle, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { buttonStyles } from "@/components/ui/Button";

const marketplaces = [
  "Amazon India",
  "Flipkart",
  "AliExpress",
  "Walmart",
  "Target",
  "Wayfair",
  "Meesho",
  "Nykaa",
];

const features = [
  [
    "You stay in control",
    "The extension detects the active product page but never starts retrieval until you click Analyze Product.",
  ],
  [
    "Your account, your history",
    "Sign in with your existing ReviewTrust account. Successful extension analyses appear in the same private history and support comparison and report exports.",
  ],
  [
    "Clear availability",
    "Marketplace support is checked against the backend's current provider configuration. Detected pages can still be unavailable when authorized live retrieval is disabled.",
  ],
  [
    "Continue on the website",
    "Open the exact saved report in your dashboard without starting another provider request.",
  ],
];

export default function ExtensionPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6 lg:px-8">
      {/* Hero with Raycast-style popup preview */}
      <Card className="p-6 sm:p-8 lg:p-10">
        <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="space-y-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-elevated px-3 py-1 text-xs font-medium text-muted-foreground">
              <Puzzle className="h-3.5 w-3.5 text-primary-text" aria-hidden="true" />
              <span>ReviewTrust Browser Extension · v1.0.1</span>
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              ReviewTrust Browser Extension
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
              Check a product page, verify whether review retrieval is available, and save an explicitly requested analysis
              to your existing ReviewTrust account.
            </p>
            <div className="flex flex-wrap gap-3">
              <a
                href="/downloads/reviewtrust-extension-1.0.1.zip"
                download
                className={buttonStyles({ variant: "primary", size: "lg" })}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Download for Brave / Chrome</span>
              </a>
              <Link href="/analyze" className={buttonStyles({ variant: "secondary", size: "lg" })}>
                Analyze on the website
              </Link>
            </div>
            <p className="font-mono text-xs text-muted-foreground">
              Chromium Manifest V3 · Brave & Google Chrome · v1.0.1 · Unpacked ZIP bundle
            </p>
          </div>

          {/* Popup Preview matching redesigned compact Raycast interface */}
          <div
            className="mx-auto w-full max-w-[360px] rounded-xl border border-border bg-background p-4"
            aria-label="Extension popup preview"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2 font-semibold text-sm text-foreground">
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-accent text-white">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>ReviewTrust</span>
              </div>
              <Badge tone="neutral">v1.0.1</Badge>
            </div>

            <div className="mt-3 flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs text-muted-foreground">
              <span className="h-2 w-2 rounded-full bg-accent shrink-0" aria-hidden="true" />
              <span>Ready to check marketplace availability</span>
            </div>

            <div className="mt-2.5 rounded-lg border border-border bg-surface p-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">Amazon India</span>
                <Badge tone="accent">Product detected</Badge>
              </div>
              <p className="break-all font-mono text-[11px] text-muted-foreground">
                amazon.in/dp/••••••••••
              </p>
            </div>

            <div className="mt-3 rounded-lg bg-primary py-2.5 text-center text-xs font-semibold text-primary-foreground">
              Analyze Product
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5 text-[11px] text-muted-foreground">
              <span>View History</span>
              <span>Open Website</span>
            </div>
          </div>
        </div>
      </Card>

      {/* Capabilities */}
      <section aria-label="Extension highlights" className="grid gap-4 sm:grid-cols-2">
        {features.map(([title, detail]) => (
          <Card key={title} className="p-5">
            <h2 className="text-sm font-semibold text-foreground">{title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{detail}</p>
          </Card>
        ))}
      </section>

      {/* Marketplaces and Privacy */}
      <section className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5 sm:p-6 space-y-4">
          <h2 className="text-lg font-semibold text-foreground">Supported marketplaces</h2>
          <ul className="grid grid-cols-2 gap-2 text-xs font-medium sm:grid-cols-4 lg:grid-cols-2">
            {marketplaces.map((marketplace) => (
              <li
                key={marketplace}
                className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-foreground"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-accent shrink-0" aria-hidden="true" />
                <span>{marketplace}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
            Product detection does not guarantee live retrieval. The extension asks ReviewTrust whether an authorized
            provider is configured for the current product. Meesho and Nykaa live retrieval are disabled in production;
            they are detected but shown as unavailable unless the backend confirms otherwise.
          </p>
        </Card>

        <Card className="p-5 sm:p-6 space-y-4">
          <h2 className="text-lg font-semibold text-foreground">Privacy and permissions</h2>
          <ul className="list-disc space-y-2 pl-5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
            <li>
              <strong className="text-foreground">Active tab:</strong> reads the current tab URL only when you open the popup.
            </li>
            <li>
              <strong className="text-foreground">Identity:</strong> opens the ReviewTrust website for explicit sign-in approval.
            </li>
            <li>
              <strong className="text-foreground">Storage:</strong> keeps the scoped extension session and active job state locally, plus short-lived PKCE retry state in browser session storage.
            </li>
            <li>
              <strong className="text-foreground">Website host:</strong> connects only to ReviewTrust for authentication, analysis status, and saved results.
            </li>
          </ul>
          <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
            No browsing-history permission, marketplace scraping, automatic retrieval, remote executable code, or unrelated
            browsing data collection. Provider credentials and database access remain on the backend.
          </p>
        </Card>
      </section>

      {/* Install & Troubleshooting */}
      <Card className="p-5 sm:p-7">
        <div className="grid gap-8 lg:grid-cols-2">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Install in Brave or Chrome</h2>
            <ol className="mt-4 list-decimal space-y-2 pl-5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
              <li>Download the extension ZIP and extract it.</li>
              <li>
                Open <code className="font-mono text-foreground">brave://extensions/</code> or{" "}
                <code className="font-mono text-foreground">chrome://extensions/</code>.
              </li>
              <li>
                Enable <strong className="text-foreground">Developer mode</strong>.
              </li>
              <li>
                Click <strong className="text-foreground">Load unpacked</strong> and select the extracted{" "}
                <code className="font-mono text-foreground">extension</code> directory.
              </li>
              <li>Pin ReviewTrust, open a supported product page, and click the extension icon.</li>
              <li>
                Choose <strong className="text-foreground">Sign in</strong>, approve access on ReviewTrust, then analyze only when ready.
              </li>
            </ol>
            <p className="mt-3 text-xs text-muted-foreground">
              Loading unpacked is the supported installation method; this extension is not published to either web store.
            </p>
          </div>

          <div>
            <h2 className="text-lg font-semibold text-foreground">Troubleshooting</h2>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
              <li>
                <strong className="text-foreground">Unavailable:</strong> retrieval may be disabled or no authorized provider may be configured. No request is started.
              </li>
              <li>
                <strong className="text-foreground">Sign-in did not return:</strong> keep the extension installed and allow the ReviewTrust authorization window to finish. If interrupted, reopen the popup and retry; authentication errors remain visible with a sanitized stage and HTTP status.
              </li>
              <li>
                <strong className="text-foreground">Analysis still running:</strong> reopen the popup; its job state is retained and status polling resumes.
              </li>
              <li>
                <strong className="text-foreground">Backend unavailable:</strong> check the ReviewTrust website and retry later. Do not retry an ambiguous provider attempt until its status is resolved.
              </li>
            </ul>
            <Link
              href="/history"
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-primary-text hover:underline"
            >
              <span>Open analysis history</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </Card>
    </div>
  );
}
