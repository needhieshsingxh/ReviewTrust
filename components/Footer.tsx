import Link from "next/link";

export function Footer() {
  return (
    <footer className="mt-auto border-t border-border bg-surface">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-8 gap-y-3 px-4 py-5 sm:px-6 lg:px-8">
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-foreground">ReviewTrust · Product Review Screening</p>
          <p className="text-xs text-muted-foreground">
            Screening flags highlight reviews for closer inspection. Establishing fraud requires independent evidence.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs">
          <Link href="/extension" className="font-medium text-muted-foreground hover:text-foreground">
            Browser Extension
          </Link>
          <Link href="/evaluation" className="font-medium text-primary-text underline-offset-4 hover:underline">
            Model Performance
          </Link>
        </div>
      </div>
    </footer>
  );
}
