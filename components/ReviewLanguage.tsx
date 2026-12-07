"use client";

import { useState } from "react";
import { Languages } from "lucide-react";
import type { LanguageCoverage, LanguageProcessing } from "@/types/analysis";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { cn } from "@/lib/cn";

const labels: Record<string, string> = {
  en: "English",
  hi: "Hindi",
  "hi-Latn": "Hinglish / Romanized Hindi",
  bn: "Bengali",
  ta: "Tamil",
  te: "Telugu",
  mr: "Marathi",
  gu: "Gujarati",
  pa: "Punjabi",
  ml: "Malayalam",
  kn: "Kannada",
  und: "Undetermined",
};

function languageName(code: string) {
  return labels[code] ?? new Intl.DisplayNames(["en"], { type: "language", fallback: "code" }).of(code) ?? code;
}

export function LanguageBadge({ processing }: { processing?: LanguageProcessing }) {
  if (!processing) return null;
  const tone =
    processing.status === "unassessed"
      ? "warning"
      : processing.status === "translated"
        ? "accent"
        : "neutral";
  return (
    <Badge tone={tone}>
      {languageName(processing.language)}
      {processing.status === "translated"
        ? " · Translated"
        : processing.status === "unassessed"
          ? " · Unassessed"
          : ""}
    </Badge>
  );
}

export function ReviewText({
  original,
  translated,
  processing,
}: {
  original: string;
  translated?: string;
  processing?: LanguageProcessing;
}) {
  const [showTranslated, setShowTranslated] = useState(false);
  const english = Boolean(translated && showTranslated);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <LanguageBadge processing={processing} />
        {translated && (
          <div
            role="group"
            aria-label="Review text language"
            className="inline-flex rounded-md border border-border bg-elevated p-0.5 text-xs"
          >
            <button
              type="button"
              aria-pressed={!english}
              onClick={() => setShowTranslated(false)}
              className={cn(
                "rounded px-2.5 py-1 font-medium transition-ui",
                !english
                  ? "bg-surface text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Original
            </button>
            <button
              type="button"
              aria-pressed={english}
              onClick={() => setShowTranslated(true)}
              className={cn(
                "rounded px-2.5 py-1 font-medium transition-ui",
                english
                  ? "bg-surface text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              English translation
            </button>
          </div>
        )}
      </div>
      <p
        data-testid="review-language-text"
        lang={english ? "en" : processing?.language}
        className="whitespace-pre-wrap break-words rounded-lg border border-border bg-background p-4 text-sm leading-relaxed text-foreground"
      >
        {english ? translated : original}
      </p>
      {processing?.status === "translated" && (
        <p className="break-words font-mono text-[11px] text-muted-foreground">
          {processing.provider} · {processing.modelVersion}
        </p>
      )}
    </div>
  );
}

export function LanguageCoveragePanel({ coverage }: { coverage: LanguageCoverage }) {
  const assessed = coverage.direct + coverage.translated;
  const items = Object.entries(coverage.languages).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  return (
    <Card>
      <section aria-label="Language and screening coverage">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Languages className="h-4 w-4 text-primary-text" aria-hidden="true" />
            <CardTitle>Language and screening coverage</CardTitle>
          </div>
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {assessed} / {coverage.received} assessed
          </span>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="space-y-1">
            <p className="text-sm text-foreground">
              {assessed} of {coverage.received} reviews assessed. Scores and ratings use the assessed sample.
            </p>
            <p className="text-xs text-muted-foreground">
              The classifier was trained on English. Multilingual generalization remains experimentally unvalidated.
            </p>
          </div>

          <dl className="grid grid-cols-3 gap-2.5">
            {(
              [
                ["Directly assessed", coverage.direct],
                ["Translated", coverage.translated],
                ["Unassessed", coverage.unassessed],
              ] as const
            ).map(([label, count]) => (
              <div key={label} className="rounded-lg border border-border bg-elevated/50 px-3 py-2.5">
                <dt className="text-[11px] text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums text-foreground">{count}</dd>
              </div>
            ))}
          </dl>

          {!!items.length && (
            <div className="space-y-2.5 pt-1">
              <h3 className="text-xs font-semibold text-foreground">Detected languages</h3>
              <ul className="space-y-2">
                {items.map(([code, count]) => (
                  <li key={code} className="space-y-1">
                    <div className="flex justify-between gap-2 text-xs">
                      <span className="text-foreground">{languageName(code)}</span>
                      <span className="font-mono tabular-nums text-muted-foreground">{count}</span>
                    </div>
                    <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-elevated">
                      <div
                        className="h-full rounded-full bg-accent transition-ui"
                        style={{ width: `${(100 * count) / (coverage.received || 1)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {Object.entries(coverage.translators).map(([name, count]) => (
            <p key={name} className="break-words border-t border-border pt-2.5 font-mono text-[11px] text-muted-foreground">
              {name} · {count} translated
            </p>
          ))}
        </CardContent>
      </section>
    </Card>
  );
}
