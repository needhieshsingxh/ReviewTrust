"use client";

import { useState } from "react";
import type { LanguageCoverage, LanguageProcessing } from "@/types/analysis";

const labels: Record<string, string> = {
  en: "English", hi: "Hindi", "hi-Latn": "Hinglish / Romanized Hindi", bn: "Bengali",
  ta: "Tamil", te: "Telugu", mr: "Marathi", gu: "Gujarati", pa: "Punjabi",
  ml: "Malayalam", kn: "Kannada", und: "Undetermined",
};

function languageName(code: string) {
  return labels[code] ?? new Intl.DisplayNames(["en"], { type: "language", fallback: "code" }).of(code) ?? code;
}

export function LanguageBadge({ processing }: { processing?: LanguageProcessing }) {
  if (!processing) return null;
  return <span className="inline-block rounded border border-border bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
    {languageName(processing.language)}{processing.status === "translated" ? " · Translated" : processing.status === "unassessed" ? " · Unassessed" : ""}
  </span>;
}

export function ReviewText({ original, translated, processing }: {
  original: string; translated?: string; processing?: LanguageProcessing;
}) {
  const [showTranslated, setShowTranslated] = useState(false);
  const english = Boolean(translated && showTranslated);
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center gap-2">
      <LanguageBadge processing={processing} />
      {translated && <div role="group" aria-label="Review text language" className="flex flex-wrap gap-1">
        <button type="button" aria-pressed={!english} onClick={() => setShowTranslated(false)}
          className="rounded-md border border-border px-2 py-1 text-xs aria-pressed:bg-muted">Original</button>
        <button type="button" aria-pressed={english} onClick={() => setShowTranslated(true)}
          className="rounded-md border border-border px-2 py-1 text-xs aria-pressed:bg-muted">English translation</button>
      </div>}
    </div>
    <p data-testid="review-language-text" lang={english ? "en" : processing?.language}
      className="whitespace-pre-wrap break-words rounded-md border border-border bg-muted/30 p-4 text-sm leading-relaxed">
      {english ? translated : original}
    </p>
    {processing?.status === "translated" && <p className="break-words text-xs text-muted-foreground">
      {processing.provider} · {processing.modelVersion}
    </p>}
  </div>;
}

export function LanguageCoveragePanel({ coverage }: { coverage: LanguageCoverage }) {
  const assessed = coverage.direct + coverage.translated;
  const items = Object.entries(coverage.languages).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return <section aria-label="Language and screening coverage" className="space-y-3 rounded-lg border border-border bg-card p-4 sm:p-5">
    <div className="space-y-1">
      <h2 className="text-lg font-semibold">Language and screening coverage</h2>
      <p className="text-sm text-muted-foreground">{assessed} of {coverage.received} reviews assessed. Scores and ratings use the assessed sample.</p>
      <p className="text-xs text-muted-foreground">The classifier was trained on English. Multilingual generalization remains experimentally unvalidated.</p>
    </div>
    <dl className="grid grid-cols-3 gap-2 text-center">
      {([["Directly assessed", coverage.direct], ["Translated", coverage.translated], ["Unassessed", coverage.unassessed]] as const).map(([label, count]) => (
        <div key={label} className="rounded-md border border-border p-2">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-1 text-lg font-semibold">{count}</dd>
        </div>
      ))}
    </dl>
    {!!items.length && <div className="space-y-2">
      <h3 className="text-sm font-semibold">Detected languages</h3>
      <ul className="space-y-2">
        {items.map(([code, count]) => <li key={code} className="space-y-1">
          <div className="flex justify-between text-sm"><span>{languageName(code)}</span><span>{count}</span></div>
          <div aria-hidden="true" className="h-1.5 rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary" style={{ width: `${100 * count / (coverage.received || 1)}%` }} />
          </div>
        </li>)}
      </ul>
    </div>}
    {Object.entries(coverage.translators).map(([name, count]) => <p key={name} className="break-words text-xs text-muted-foreground">{name} · {count} translated</p>)}
  </section>;
}
