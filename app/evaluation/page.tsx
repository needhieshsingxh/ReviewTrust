"use client";

import { useEffect, useState } from "react";
import { errorMessage, getEvaluation, type Evaluation, type EvaluationStudy, type Metrics, type ScreeningStudy } from "@/lib/api";

const percent = (value: number) => `${(100 * value).toFixed(2)}%`;

const headlineMetrics = [
  { key: "accuracy", label: "Accuracy" },
  { key: "precision", label: "Precision" },
  { key: "recall", label: "Recall" },
  { key: "f1", label: "F1 score" },
] as const;

function PerformanceOverview({ evaluation, split }: { evaluation: Evaluation; split: "validation" | "test" }) {
  const selected = evaluation.models.find((model) => model.name === evaluation.selectedModel);
  return (
    <section className="space-y-4" aria-labelledby="performance-overview">
      <div>
        <h2 id="performance-overview" className="text-lg font-semibold">{split === "test" ? "Held-out test" : "Validation"} performance</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {evaluation.dataset} · {evaluation.splits[split].reviews.toLocaleString()} reviews · Positive label: {evaluation.positiveLabel}
        </p>
      </div>
      {selected && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Selected model · {selected.name}</h3>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {headlineMetrics.map(({ key, label }) => (
              <div key={key} className="rounded-lg border border-border bg-card p-4">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-xl font-semibold tabular-nums sm:text-2xl">{percent(selected[split][key])}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {headlineMetrics.map(({ key, label }) => (
          <section key={key} className="min-w-0 rounded-lg border border-border bg-card p-4" aria-labelledby={`model-chart-${key}`}>
            <h3 id={`model-chart-${key}`} className="text-sm font-semibold">{label} by model</h3>
            <ul className="mt-3 space-y-3">
              {evaluation.models.map((model) => (
                <li key={model.name} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-xs">
                    <span>{model.name}</span>
                    <span className="shrink-0 tabular-nums">{percent(model[split][key])}</span>
                  </div>
                  <div aria-hidden="true" className="h-2 rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: percent(model[split][key]) }} />
                  </div>
                </li>
              ))}
            </ul>
            <div aria-hidden="true" className="mt-2 flex justify-between text-xs text-muted-foreground">
              <span>0%</span><span>100%</span>
            </div>
          </section>
        ))}
      </div>
    </section>
  );
}

interface MetricRow {
  name: string;
  metrics: Metrics;
  selected?: boolean;
  threshold?: number;
}

function MetricsTable({ rows }: { rows: MetricRow[] }) {
  const hasAP = rows.some(({ metrics }) => metrics.averagePrecision !== undefined);
  const hasBrier = rows.some(({ metrics }) => metrics.brier !== undefined);
  const hasCutoff = rows.some(({ threshold }) => threshold !== undefined);
  const columns = ["Model or method"];
  if (hasCutoff) columns.push("Cutoff");
  columns.push("Accuracy", "Precision", "Recall", "F1");
  if (hasAP) columns.push("Avg. precision");
  if (hasBrier) columns.push("Brier");
  columns.push("TN", "FP", "FN", "TP");

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card" tabIndex={0}>
      <table className="w-full whitespace-nowrap text-left text-sm">
        <thead className="bg-muted">
          <tr>{columns.map((heading) => <th key={heading} scope="col" className="px-4 py-3">{heading}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map(({ name, metrics, selected, threshold }) => (
            <tr key={name} className="border-t border-border">
              <th scope="row" className="px-4 py-3 font-medium">
                {name}{selected && <span className="ml-2 text-xs text-primary">Selected</span>}
              </th>
              {hasCutoff && <td className="px-4 py-3 tabular-nums">{threshold ?? "—"}</td>}
              {[metrics.accuracy, metrics.precision, metrics.recall, metrics.f1].map((metric, index) => (
                <td key={index} className="px-4 py-3 tabular-nums">{percent(metric)}</td>
              ))}
              {hasAP && <td className="px-4 py-3 tabular-nums">
                {metrics.averagePrecision === undefined ? "—" : percent(metrics.averagePrecision)}
              </td>}
              {hasBrier && <td className="px-4 py-3 tabular-nums">{metrics.brier?.toFixed(4) ?? "—"}</td>}
              {metrics.confusionMatrix.flat().map((value, index) => (
                <td key={index} className="px-4 py-3 tabular-nums">{value}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ScreeningResults({ study, policy }: { study: ScreeningStudy; policy: Evaluation["activeScreening"] }) {
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Screening operating point</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {policy && `Active model uses ML-only screening at ${policy.threshold}/100 (${policy.source}). `}
          The Amazon comparison used {study.validation.reviews} validation reviews. The previously examined holdout was excluded from fitting and selection.
          Heuristics support explanation. The learned fusion's ranking gain was inconclusive in paired product resampling.
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{study.selectionRule}</p>
      </div>
      <MetricsTable rows={[
        { name: "Original 65/35 (validation)", threshold: 70, metrics: study.legacyAt70 },
        ...study.methods.map((method) => ({ ...method, selected: method.method === study.selected.method })),
      ]} />
      <details className="rounded-lg border border-border bg-card p-4 space-y-3">
        <summary className="cursor-pointer text-sm font-medium">Precision and recall at other ML cutoffs</summary>
        <MetricsTable rows={study.mlTradeoff.map((point) => ({ name: `ML at ${point.threshold}`, ...point }))} />
      </details>
      {study.external && (
        <div className="space-y-3">
          <h3 className="text-base font-semibold">Untouched external transfer check</h3>
          <p className="text-sm text-muted-foreground">
            {study.external.dataset} · {study.external.reviews} reviews · Positive label is {study.external.positiveLabel}.
            {" "}{study.external.scope} <a href={study.external.source} className="text-primary underline">Source study</a>
          </p>
          <MetricsTable rows={[
            { name: "Frozen release rule", threshold: study.external.threshold, metrics: study.external.metrics },
            { name: "Reference ML at 50", threshold: 50, metrics: study.external.referenceMlAt50 },
          ]} />
        </div>
      )}
    </section>
  );
}

export default function ModelPerformance() {
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);
  const [availableStudies, setAvailableStudies] = useState<Evaluation["availableStudies"]>();
  const [study, setStudy] = useState<EvaluationStudy>("active");
  const [error, setError] = useState<string | null>(null);
  const [split, setSplit] = useState<"validation" | "test">("test");

  useEffect(() => {
    const controller = new AbortController();
    setEvaluation(null);
    setError(null);
    void getEvaluation(study, controller.signal).then((report) => {
      if (controller.signal.aborted) return;
      setEvaluation(report);
      if (report.availableStudies) setAvailableStudies(report.availableStudies);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(errorMessage(failure));
    });
    return () => controller.abort();
  }, [study]);

  const amazon = evaluation?.study === "amazon";
  const selectedAP = evaluation?.models.find((model) => model.name === evaluation.selectedModel)
    ?.validation.averagePrecision;
  const ottAP = evaluation?.ottOnAmazonValidation?.averagePrecision;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Model Performance</h1>
          <p className="mt-1 text-sm text-muted-foreground">Validation, held-out performance and cross-domain comparison.</p>
        </div>
        {availableStudies?.length === 2 && (
          <label className="text-sm">Research dataset
            <select value={study} onChange={(event) => setStudy(event.target.value as EvaluationStudy)}
              className="ml-2 rounded-md border border-border bg-card px-2 py-1">
              <option value="active">Active deployment</option>
              <option value="amazon">Amazon product study</option>
              <option value="ott">Ott hotel baseline</option>
            </select>
          </label>
        )}
        <label className="text-sm">Data split
          <select value={split} onChange={(event) => setSplit(event.target.value === "test" ? "test" : "validation")}
            className="ml-2 rounded-md border border-border bg-card px-2 py-1">
            <option value="test">Test</option>
            <option value="validation">Validation</option>
          </select>
        </label>
      </header>
      {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      {!evaluation && !error && <p role="status">Loading model results…</p>}
      {evaluation && (
        <>
          <PerformanceOverview evaluation={evaluation} split={split} />
          <section className="rounded-lg border border-border bg-card p-5 space-y-3">
            <h2 className="text-lg font-semibold">{evaluation.dataset}</h2>
            <p className="text-sm text-muted-foreground">
              {amazon ? (
                <>
                  The study matches five-star reviews for the same Amazon products around the first observed
                  recruitment campaign. Positives are recruitment-linked reviewer proxies. Comparison reviews
                  come from screened reviewers before the observed campaign.
                  {selectedAP !== undefined && ottAP !== undefined && (
                    <> {evaluation.selectedModel} led the product classifiers at {percent(selectedAP)} validation average precision.
                      The Ott classifier scored {percent(ottAP)} on the same product validation set.
                      {evaluation.recommendedForDeployment
                        ? " The product classifier passed the deployment comparison."
                        : " The Ott baseline remains the default."}</>
                  )}
                </>
              ) : (
                <>
                  {evaluation.selectedModel} was selected by validation F1, with accuracy as a tie-breaker.
                  Hotels are disjoint across splits. The Ott labels distinguish instructed deceptive writing from hotel-site reviews.
                </>
              )}
            </p>
            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
              {Object.entries(evaluation.splits).map(([name, data]) => (
                <div key={name} className="bg-muted rounded-md p-3">
                  <dt className="capitalize font-medium">{name}</dt>
                  <dd>{data.reviews.toLocaleString()} reviews · {data.hotels
                    ? `${data.hotels.length} hotels`
                    : `${data.productCount} products · ${data.reviewerCount} reviewers`}</dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-muted-foreground">
              Seed {evaluation.seed} · scikit-learn {evaluation.sklearnVersion} · {evaluation.removedRows} rows removed in deduplication and text checks
              {evaluation.datasetSource && (
                <> · <a className="text-primary hover:underline" href={evaluation.datasetSource}>Dataset release</a></>
              )}
            </p>
          </section>

          {evaluation.screeningStudy && <ScreeningResults study={evaluation.screeningStudy} policy={evaluation.activeScreening} />}

          <section className="space-y-3">
            <h2 className="text-lg font-semibold">{split === "test" ? "Original classifier test results" : "Original classifier validation results"}</h2>
            <MetricsTable rows={evaluation.models.map((model) => ({
              name: model.name, metrics: model[split], selected: model.name === evaluation.selectedModel,
            }))} />
            <p className="text-xs text-muted-foreground">
              Positive class is {evaluation.positiveLabel}. Confusion matrix label order is {evaluation.labelOrder.join(", ")}.
            </p>
          </section>

          {evaluation.crossDomain && (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold">Cross-domain transfer</h2>
              <p className="text-sm text-muted-foreground">
                Each model was scored on both holdouts without refitting. The Amazon and Ott positive labels describe different outcomes.
              </p>
              <MetricsTable rows={evaluation.crossDomain.map((row) => ({
                name: `${row.trainDomain} → ${row.testDomain} (${row.reviews} reviews)`,
                metrics: row.metrics,
              }))} />
            </section>
          )}

          {evaluation.hybrid && (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold">Historical 65/35 hybrid</h2>
              <p className="text-sm text-muted-foreground">
                {evaluation.hybrid.status} on {evaluation.hybrid.reviews.toLocaleString()} held-out reviews
                with a score threshold of {evaluation.hybrid.threshold}. {evaluation.hybrid.limitations}
              </p>
              <MetricsTable rows={evaluation.hybrid.methods} />
              <p className="text-xs text-muted-foreground">
                At threshold 50, the 65/35 hybrid had {percent(evaluation.hybrid.hybridAt50.f1)} F1 against the same proxies.
                This table preserves the original result on the previously examined Amazon holdout.
              </p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
