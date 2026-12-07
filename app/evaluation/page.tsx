"use client";

import { useEffect, useState } from "react";
import { BarChart3 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  errorMessage,
  getEvaluation,
  type Evaluation,
  type EvaluationStudy,
  type Metrics,
  type ScreeningStudy,
} from "@/lib/api";
import { ChartTooltip } from "@/components/charts/ChartParts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { Select } from "@/components/ui/Input";
import { PanelSkeleton } from "@/components/ui/Skeleton";

const percent = (value: number) => `${(100 * value).toFixed(2)}%`;

const headlineMetrics = [
  { key: "accuracy", label: "Accuracy" },
  { key: "precision", label: "Precision" },
  { key: "recall", label: "Recall" },
  { key: "f1", label: "F1 score" },
] as const;

function PerformanceOverview({ evaluation, split }: { evaluation: Evaluation; split: "validation" | "test" }) {
  const selected = evaluation.models.find((model) => model.name === evaluation.selectedModel);
  const comparisonChart = evaluation.models.map((model) => ({
    model: model.name,
    accuracy: Number((model[split].accuracy * 100).toFixed(2)),
    precision: Number((model[split].precision * 100).toFixed(2)),
    recall: Number((model[split].recall * 100).toFixed(2)),
    f1: Number((model[split].f1 * 100).toFixed(2)),
  }));

  return (
    <section className="space-y-4" aria-labelledby="performance-overview">
      <div className="space-y-1">
        <h2 id="performance-overview" className="text-lg font-semibold text-foreground">
          {split === "test" ? "Held-out test performance" : "Validation performance"}
        </h2>
        <p className="text-xs tabular-nums text-muted-foreground sm:text-sm">
          {evaluation.dataset} · {evaluation.splits[split].reviews.toLocaleString()} reviews · Positive label:{" "}
          {evaluation.positiveLabel}
        </p>
      </div>

      {selected && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xs font-semibold text-foreground sm:text-sm">
              Selected model · {selected.name}
            </h3>
            <Badge tone="accent">Selected classifier</Badge>
          </div>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {headlineMetrics.map(({ key, label }) => (
              <Card key={key} className="p-4">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-foreground">
                  {percent(selected[split][key])}
                </dd>
              </Card>
            ))}
          </dl>
        </div>
      )}

      {comparisonChart.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Classifier metric overview ({split})</CardTitle>
            <CardDescription>Measured percentage across evaluated baselines</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-60 min-w-0">
              <ResponsiveContainer width="100%" height={240} minWidth={0} initialDimension={{ width: 720, height: 240 }}>
                <BarChart data={comparisonChart} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis
                    dataKey="model"
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<ChartTooltip valueSuffix="%" />} />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Bar name="Accuracy" dataKey="accuracy" fill="var(--muted-foreground)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                  <Bar name="Precision" dataKey="precision" fill="var(--positive)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                  <Bar name="Recall" dataKey="recall" fill="var(--warning)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                  <Bar name="F1" dataKey="f1" fill="var(--accent)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {headlineMetrics.map(({ key, label }) => (
          <Card key={key} className="p-4" aria-labelledby={`model-chart-${key}`}>
            <h3 id={`model-chart-${key}`} className="text-sm font-semibold text-foreground">
              {label} by model
            </h3>
            <ul className="mt-3 space-y-2.5">
              {evaluation.models.map((model) => {
                const isSelected = model.name === evaluation.selectedModel;
                return (
                  <li key={model.name} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-3 text-xs">
                      <span className={isSelected ? "font-semibold text-foreground" : "text-muted-foreground"}>
                        {model.name}
                      </span>
                      <span className="shrink-0 font-mono tabular-nums text-foreground">
                        {percent(model[split][key])}
                      </span>
                    </div>
                    <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-elevated">
                      <div
                        className={isSelected ? "h-full rounded-full bg-accent" : "h-full rounded-full bg-muted-foreground/50"}
                        style={{ width: percent(model[split][key]) }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
            <div aria-hidden="true" className="mt-2.5 flex justify-between font-mono text-[10px] text-muted-foreground">
              <span>0%</span>
              <span>100%</span>
            </div>
          </Card>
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
    <div className="overflow-x-auto rounded-xl border border-border bg-surface" tabIndex={0}>
      <table className="w-full whitespace-nowrap text-left text-xs">
        <thead className="border-b border-border bg-elevated text-muted-foreground">
          <tr>
            {columns.map((heading) => (
              <th key={heading} scope="col" className="px-4 py-3 font-medium">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map(({ name, metrics, selected, threshold }) => (
            <tr key={name} className={selected ? "bg-primary-soft/50" : "hover:bg-elevated/40"}>
              <th scope="row" className="px-4 py-3 font-medium text-foreground">
                <span>{name}</span>
                {selected && (
                  <Badge tone="accent" className="ml-2">
                    Selected
                  </Badge>
                )}
              </th>
              {hasCutoff && <td className="px-4 py-3 font-mono tabular-nums">{threshold ?? "—"}</td>}
              {[metrics.accuracy, metrics.precision, metrics.recall, metrics.f1].map((metric, index) => (
                <td key={index} className="px-4 py-3 font-mono tabular-nums text-foreground">
                  {percent(metric)}
                </td>
              ))}
              {hasAP && (
                <td className="px-4 py-3 font-mono tabular-nums text-foreground">
                  {metrics.averagePrecision === undefined ? "—" : percent(metrics.averagePrecision)}
                </td>
              )}
              {hasBrier && (
                <td className="px-4 py-3 font-mono tabular-nums text-foreground">
                  {metrics.brier?.toFixed(4) ?? "—"}
                </td>
              )}
              {metrics.confusionMatrix.flat().map((value, index) => (
                <td key={index} className="px-4 py-3 font-mono tabular-nums text-muted-foreground">
                  {value}
                </td>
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
      <div className="space-y-1">
        <h2 className="text-lg font-semibold text-foreground">Screening operating point</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {policy && `Active model uses ML-only screening at ${policy.threshold}/100 (${policy.source}). `}
          The Amazon comparison used {study.validation.reviews} validation reviews. The previously examined holdout was
          excluded from fitting and selection. Heuristics support explanation. The learned fusion's ranking gain was
          inconclusive in paired product resampling.
        </p>
        <p className="text-xs text-muted-foreground">{study.selectionRule}</p>
      </div>
      <MetricsTable
        rows={[
          { name: "Original 65/35 (validation)", threshold: 70, metrics: study.legacyAt70 },
          ...study.methods.map((method) => ({ ...method, selected: method.method === study.selected.method })),
        ]}
      />
      <details className="rounded-xl border border-border bg-surface p-4 space-y-3">
        <summary className="cursor-pointer text-sm font-medium text-foreground">
          Precision and recall at other ML cutoffs
        </summary>
        <MetricsTable rows={study.mlTradeoff.map((point) => ({ name: `ML at ${point.threshold}`, ...point }))} />
      </details>
      {study.external && (
        <div className="space-y-3">
          <h3 className="text-base font-semibold text-foreground">Untouched external transfer check</h3>
          <p className="text-sm text-muted-foreground">
            {study.external.dataset} · {study.external.reviews} reviews · Positive label is {study.external.positiveLabel}.{" "}
            {study.external.scope}{" "}
            <a href={study.external.source} className="font-medium text-primary-text underline">
              Source study
            </a>
          </p>
          <MetricsTable
            rows={[
              { name: "Frozen release rule", threshold: study.external.threshold, metrics: study.external.metrics },
              { name: "Reference ML at 50", threshold: 50, metrics: study.external.referenceMlAt50 },
            ]}
          />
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
    void getEvaluation(study, controller.signal)
      .then((report) => {
        if (controller.signal.aborted) return;
        setEvaluation(report);
        if (report.availableStudies) setAvailableStudies(report.availableStudies);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(errorMessage(failure));
      });
    return () => controller.abort();
  }, [study]);

  const amazon = evaluation?.study === "amazon";
  const selectedAP = evaluation?.models.find((model) => model.name === evaluation.selectedModel)?.validation.averagePrecision;
  const ottAP = evaluation?.ottOnAmazonValidation?.averagePrecision;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            <BarChart3 className="h-6 w-6 shrink-0 text-primary-text" aria-hidden="true" />
            <span>Model Performance</span>
          </h1>
          <p className="text-sm text-muted-foreground">
            Validation, held-out performance and cross-domain comparison.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {availableStudies?.length === 2 && (
            <label className="flex items-center gap-2 text-xs font-medium text-foreground">
              <span>Research dataset</span>
              <Select
                value={study}
                onChange={(event) => setStudy(event.target.value as EvaluationStudy)}
                className="w-auto min-h-8 py-1 text-xs"
              >
                <option value="active">Active deployment</option>
                <option value="amazon">Amazon product study</option>
                <option value="ott">Ott hotel baseline</option>
              </Select>
            </label>
          )}
          <label className="flex items-center gap-2 text-xs font-medium text-foreground">
            <span>Data split</span>
            <Select
              value={split}
              onChange={(event) => setSplit(event.target.value === "test" ? "test" : "validation")}
              className="w-auto min-h-8 py-1 text-xs"
            >
              <option value="test">Test</option>
              <option value="validation">Validation</option>
            </Select>
          </label>
        </div>
      </header>

      {error && <Alert tone="negative">{error}</Alert>}
      {!evaluation && !error && <PanelSkeleton label="Loading model results…" lines={5} />}

      {evaluation && (
        <>
          <PerformanceOverview evaluation={evaluation} split={split} />

          <Card className="p-5 space-y-3">
            <h2 className="text-base font-semibold text-foreground">{evaluation.dataset}</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {amazon ? (
                <>
                  The study matches five-star reviews for the same Amazon products around the first observed recruitment
                  campaign. Positives are recruitment-linked reviewer proxies. Comparison reviews come from screened
                  reviewers before the observed campaign.
                  {selectedAP !== undefined && ottAP !== undefined && (
                    <>
                      {" "}
                      {evaluation.selectedModel} led the product classifiers at {percent(selectedAP)} validation average
                      precision. The Ott classifier scored {percent(ottAP)} on the same product validation set.
                      {evaluation.recommendedForDeployment
                        ? " The product classifier passed the deployment comparison."
                        : " The Ott baseline remains the default."}
                    </>
                  )}
                </>
              ) : (
                <>
                  {evaluation.selectedModel} was selected by validation F1, with accuracy as a tie-breaker. Hotels are
                  disjoint across splits. The Ott labels distinguish instructed deceptive writing from hotel-site
                  reviews.
                </>
              )}
            </p>

            <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
              {Object.entries(evaluation.splits).map(([name, data]) => (
                <div key={name} className="rounded-lg border border-border bg-elevated/60 p-3">
                  <dt className="font-semibold capitalize text-foreground">{name}</dt>
                  <dd className="mt-1 tabular-nums text-muted-foreground">
                    {data.reviews.toLocaleString()} reviews ·{" "}
                    {data.hotels
                      ? `${data.hotels.length} hotels`
                      : `${data.productCount} products · ${data.reviewerCount} reviewers`}
                  </dd>
                </div>
              ))}
            </dl>

            <p className="font-mono text-[11px] tabular-nums text-muted-foreground">
              Seed {evaluation.seed} · scikit-learn {evaluation.sklearnVersion} · {evaluation.removedRows} rows removed
              in deduplication and text checks
              {evaluation.datasetSource && (
                <>
                  {" "}
                  ·{" "}
                  <a className="text-primary-text hover:underline" href={evaluation.datasetSource}>
                    Dataset release
                  </a>
                </>
              )}
            </p>
          </Card>

          {evaluation.screeningStudy && (
            <ScreeningResults study={evaluation.screeningStudy} policy={evaluation.activeScreening} />
          )}

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-foreground">
              {split === "test" ? "Original classifier test results" : "Original classifier validation results"}
            </h2>
            <MetricsTable
              rows={evaluation.models.map((model) => ({
                name: model.name,
                metrics: model[split],
                selected: model.name === evaluation.selectedModel,
              }))}
            />
            <p className="text-xs text-muted-foreground">
              Positive class is {evaluation.positiveLabel}. Confusion matrix label order is{" "}
              {evaluation.labelOrder.join(", ")}.
            </p>
          </section>

          {evaluation.crossDomain && (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-foreground">Cross-domain transfer</h2>
              <p className="text-sm text-muted-foreground">
                Each model was scored on both holdouts without refitting. The Amazon and Ott positive labels describe
                different outcomes.
              </p>
              <MetricsTable
                rows={evaluation.crossDomain.map((row) => ({
                  name: `${row.trainDomain} → ${row.testDomain} (${row.reviews} reviews)`,
                  metrics: row.metrics,
                }))}
              />
            </section>
          )}

          {evaluation.hybrid && (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-foreground">Historical 65/35 hybrid</h2>
              <p className="text-sm text-muted-foreground">
                {evaluation.hybrid.status} on {evaluation.hybrid.reviews.toLocaleString()} held-out reviews with a score
                threshold of {evaluation.hybrid.threshold}. {evaluation.hybrid.limitations}
              </p>
              <MetricsTable rows={evaluation.hybrid.methods} />
              <p className="text-xs text-muted-foreground">
                At threshold 50, the 65/35 hybrid had {percent(evaluation.hybrid.hybridAt50.f1)} F1 against the same
                proxies. This table preserves the original result on the previously examined Amazon holdout.
              </p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
