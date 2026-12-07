"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Clock, LoaderCircle } from "lucide-react";
import { useAnalysis } from "@/context/AnalysisContext";
import { retrievalMessage } from "@/lib/api";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { buttonStyles } from "@/components/ui/Button";

export default function ProcessingPage() {
  const router = useRouter();
  const { status, error, retrievalProgress } = useAnalysis();

  useEffect(() => {
    if (status === "ready") router.replace("/dashboard");
  }, [router, status]);

  if (status === "idle" || status === "error") {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
        <Card>
          <CardContent className="space-y-4 p-6 text-center sm:p-8">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-border bg-elevated text-warning-text">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-semibold tracking-tight text-foreground">
                {status === "error" ? "Analysis could not be completed" : "No analysis in progress"}
              </h1>
              {error ? (
                <Alert tone="negative" className="mt-3 text-left">
                  {error}
                </Alert>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Start a new review analysis or reopen a saved report from your history.
                </p>
              )}
            </div>
            <div className="flex flex-wrap justify-center gap-2.5 pt-2">
              <Link className={buttonStyles({ variant: "primary", size: "md" })} href="/analyze">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Back to input</span>
              </Link>
              <Link className={buttonStyles({ variant: "secondary", size: "md" })} href="/history">
                <Clock className="h-4 w-4" aria-hidden="true" />
                <span>Open history</span>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const stageLabel = retrievalProgress?.stage;

  return (
    <div role="status" className="mx-auto max-w-xl px-4 py-16 sm:px-6">
      <Card>
        <CardContent className="space-y-4 p-6 text-center sm:p-8">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-border bg-elevated text-accent">
            <LoaderCircle className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            {stageLabel && <Badge tone="accent">{stageLabel}</Badge>}
            <h1 className="text-lg font-semibold tracking-tight text-foreground">
              {status === "submitting" ? "Analyzing reviews" : "Opening analysis"}
            </h1>
            {status === "submitting" && (
              <p className="text-sm leading-relaxed text-muted-foreground">
                {retrievalProgress ? retrievalMessage(retrievalProgress) : "Preparing the review input."}
              </p>
            )}
          </div>
          <p className="border-t border-border pt-4 text-xs text-muted-foreground">
            Saved jobs remain accessible in your History while processing runs on the backend.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
