import Link from "next/link";

export function Footer() {
  return (
    <footer className="mt-auto border-t border-border bg-card">
      <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-x-8 gap-y-4 px-4 py-6 sm:px-6 lg:px-8">
        <div className="space-y-1">
          <p className="text-sm font-semibold">ReviewTrust · Final-year B.Tech CSE research</p>
          <p className="text-sm text-muted-foreground">Screening flags identify reviews for closer inspection. Establishing fraud requires independent evidence.</p>
        </div>
        <Link href="/evaluation" className="self-start rounded text-sm font-semibold text-primary underline-offset-4 hover:underline">Research and limitations</Link>
      </div>
    </footer>
  );
}
