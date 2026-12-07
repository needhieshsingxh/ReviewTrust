import Link from "next/link";
import { Download, ExternalLink, ShieldCheck } from "lucide-react";

const marketplaces = [
  "Amazon India", "Flipkart", "AliExpress", "Walmart",
  "Target", "Wayfair", "Meesho", "Nykaa",
];

const features = [
  ["You stay in control", "The extension detects the active product page but never starts retrieval until you click Analyze Product."],
  ["Your account, your history", "Sign in with your existing ReviewTrust account. Successful extension analyses appear in the same private history and support comparison and report exports."],
  ["Clear availability", "Marketplace support is checked against the backend's current provider configuration. Detected pages can still be unavailable when authorized live retrieval is disabled."],
  ["Continue on the website", "Open the exact saved report in your dashboard without starting another provider request."],
];

export default function ExtensionPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-12 px-4 py-10 sm:px-6 lg:py-14">
      <section className="grid items-center gap-8 rounded-2xl border border-border bg-card p-6 sm:p-10 lg:grid-cols-[1.15fr_.85fr]">
        <div className="space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1 text-xs font-semibold text-muted-foreground">
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" /> ReviewTrust Browser Extension · v1.0.1
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">ReviewTrust Browser Extension</h1>
          <p className="max-w-2xl text-base leading-7 text-muted-foreground">
            Check a product page, see whether review analysis is available, and save an explicitly requested analysis
            to your existing ReviewTrust account.
          </p>
          <div className="flex flex-wrap gap-3">
            <a href="/downloads/reviewtrust-extension-1.0.1.zip" download
              className="inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">
              <Download className="h-4 w-4" aria-hidden="true" /> Download for Brave / Chrome
            </a>
            <Link href="/analyze" className="inline-flex min-h-11 items-center rounded-md border border-border px-4 py-2 text-sm font-semibold hover:bg-muted">
              Analyze on the website
            </Link>
          </div>
          <p className="text-xs text-muted-foreground">
            Chromium Manifest V3 · Brave and Google Chrome · v1.0.1 · ZIP contains the unpacked extension files.
          </p>
        </div>

        <div className="mx-auto w-full max-w-sm rounded-xl border border-border bg-background p-4 shadow-lg" aria-label="Extension popup preview">
          <div className="flex items-center gap-2 border-b border-border pb-3 font-semibold">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-xs text-primary-foreground">✓</span>
            ReviewTrust
          </div>
          <div className="mt-4 rounded-lg border border-border bg-card p-3">
            <p className="text-xs font-bold">Amazon India</p>
            <p className="mt-1 break-all text-[10px] text-muted-foreground">amazon.in/dp/••••••••••</p>
          </div>
          <p className="my-4 text-xs text-muted-foreground">Sign in to check whether review analysis is currently available.</p>
          <div className="rounded-md bg-primary px-3 py-2 text-center text-xs font-semibold text-primary-foreground">Analyze Product</div>
          <div className="mt-3 flex justify-center gap-4 text-[10px] text-muted-foreground">View History <span>Open Website</span></div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        {features.map(([title, detail]) => (
          <article key={title} className="rounded-xl border border-border bg-card p-5">
            <h2 className="font-semibold">{title}</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{detail}</p>
          </article>
        ))}
      </section>

      <section className="grid gap-8 lg:grid-cols-2">
        <div className="space-y-3">
          <h2 className="text-xl font-bold">Supported marketplaces</h2>
          <ul className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
            {marketplaces.map((marketplace) => (
              <li key={marketplace} className="rounded-md border border-border bg-card px-3 py-2">{marketplace}</li>
            ))}
          </ul>
          <p className="text-sm leading-6 text-muted-foreground">
            Product detection does not guarantee live retrieval. The extension asks ReviewTrust whether an authorized
            provider is configured for the current product. Meesho and Nykaa live retrieval are disabled in production;
            they are detected but shown as unavailable unless the backend confirms otherwise.
          </p>
        </div>
        <div className="space-y-3">
          <h2 className="text-xl font-bold">Privacy and permissions</h2>
          <ul className="list-disc space-y-2 pl-5 text-sm leading-6 text-muted-foreground">
            <li><strong className="text-foreground">Active tab:</strong> reads the current tab URL only when you open the popup.</li>
            <li><strong className="text-foreground">Identity:</strong> opens the ReviewTrust website for explicit sign-in approval.</li>
            <li><strong className="text-foreground">Storage:</strong> keeps the scoped extension session and active job state locally, plus short-lived PKCE retry state in browser session storage.</li>
            <li><strong className="text-foreground">Website host:</strong> connects only to ReviewTrust for authentication, analysis status, and saved results.</li>
          </ul>
          <p className="text-sm leading-6 text-muted-foreground">
            No browsing-history permission, marketplace scraping, automatic retrieval, remote executable code, or unrelated
            browsing data collection. Provider credentials and database access remain on the backend.
          </p>
        </div>
      </section>

      <section className="grid gap-8 rounded-xl border border-border bg-card p-5 sm:p-7 lg:grid-cols-2">
        <div>
          <h2 className="text-xl font-bold">Install in Brave or Chrome</h2>
          <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm leading-6 text-muted-foreground">
            <li>Download the extension ZIP and extract it.</li>
            <li>Open <code>brave://extensions/</code> or <code>chrome://extensions/</code>.</li>
            <li>Enable <strong className="text-foreground">Developer mode</strong>.</li>
            <li>Click <strong className="text-foreground">Load unpacked</strong> and select the extracted <code>extension</code> directory.</li>
            <li>Pin ReviewTrust, open a supported product page, and click the extension icon.</li>
            <li>Choose <strong className="text-foreground">Sign in</strong>, approve access on ReviewTrust, then analyze only when ready.</li>
          </ol>
          <p className="mt-3 text-xs text-muted-foreground">
            Loading unpacked is the supported installation method; this extension is not published to either web store.
          </p>
        </div>
        <div>
          <h2 className="text-xl font-bold">Troubleshooting</h2>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-6 text-muted-foreground">
            <li><strong className="text-foreground">Unavailable:</strong> retrieval may be disabled or no authorized provider may be configured. No request is started.</li>
            <li><strong className="text-foreground">Sign-in did not return:</strong> keep the extension installed and allow the ReviewTrust authorization window to finish. If interrupted, reopen the popup and retry; authentication errors remain visible with a sanitized stage and HTTP status.</li>
            <li><strong className="text-foreground">Analysis still running:</strong> reopen the popup; its job state is retained and status polling resumes.</li>
            <li><strong className="text-foreground">Backend unavailable:</strong> check the ReviewTrust website and retry later. Do not retry an ambiguous provider attempt until its status is resolved.</li>
          </ul>
          <Link href="/history" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
            Open analysis history <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  );
}
