import Link from "next/link";
import { ArrowRight, FileText, GitCompareArrows, Link2, ShieldCheck } from "lucide-react";

export default function HomePage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-16 lg:px-8">
      <section className="grid items-center gap-8 rounded-2xl border border-border bg-card p-5 sm:p-9 lg:grid-cols-2 lg:p-12">
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-primary">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" /> ReviewTrust research project
          </div>
          <h1 className="max-w-2xl text-3xl font-bold leading-tight tracking-tight sm:text-5xl">Screen product reviews before you buy</h1>
          <p className="max-w-xl text-base leading-relaxed text-muted-foreground">
            Analyze a product’s review sample, inspect the evidence behind screening flags, and compare saved results.
          </p>
        </div>
        <form action="/analyze" className="space-y-3 rounded-xl border border-border bg-background p-4 sm:p-6">
          <label className="flex items-center gap-2 text-base font-semibold" htmlFor="home-product-url">
            <Link2 className="h-5 w-5 text-primary" aria-hidden="true" /> Product URL
          </label>
          <input id="home-product-url" name="url" type="url" required maxLength={2048}
            placeholder="https://www.amazon.com/dp/…"
            className="min-h-11 w-full rounded-md border border-border bg-card px-3 py-2 text-sm" />
          <p className="text-sm text-muted-foreground">Amazon and Flipkart require an authorized source. The local demo includes historical Amazon.com data.</p>
          <button type="submit" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover sm:w-auto">
            Continue to Analysis <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
      </section>
      <section className="mt-6 grid gap-4 sm:grid-cols-3" aria-label="Other review workflows">
        {[
          { href: "/analyze?demo=1", title: "Open synthetic demo", description: "Explore a report without sharing review data.", icon: FileText },
          { href: "/compare", title: "Compare products", description: "Review metrics and source coverage side by side.", icon: GitCompareArrows },
          { href: "/evaluation", title: "Inspect model evaluation", description: "See validation, observed metrics, and research limitations.", icon: ShieldCheck },
        ].map(({ href, title, description, icon: Icon }) => (
          <Link key={href} href={href} className="flex items-start gap-3 rounded-xl border border-border bg-card p-4 hover:border-primary/50 sm:p-5">
            <Icon aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
            <span><span className="block font-semibold">{title}</span><span className="mt-1 block text-sm text-muted-foreground">{description}</span></span>
          </Link>
        ))}
      </section>
    </div>
  );
}
