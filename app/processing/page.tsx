"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, LoaderCircle } from "lucide-react";
import { useAnalysis } from "@/context/AnalysisContext";
import { retrievalMessage } from "@/lib/api";

export default function ProcessingPage() {
  const router = useRouter();
  const { status, error, retrievalProgress } = useAnalysis();

  useEffect(() => {
    if (status === "ready") router.replace("/dashboard");
  }, [router, status]);

  if (status === "idle" || status === "error") {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <AlertCircle className="w-8 h-8 mx-auto text-amber-500" />
        <h1 className="text-xl font-semibold">{status === "error" ? "Analysis could not be completed" : "No analysis in progress"}</h1>
        {error && <p role="alert" className="text-sm text-muted-foreground">{error}</p>}
        <Link className="inline-block rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm" href="/analyze">
          Back to input
        </Link>
      </div>
    );
  }

  return (
    <div role="status" className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
      <LoaderCircle className="w-8 h-8 mx-auto text-primary animate-spin motion-reduce:animate-none" />
      <h1 className="text-xl font-semibold">{status === "submitting" ? "Analyzing reviews" : "Opening analysis"}</h1>
      {status === "submitting" && (
        <p className="text-sm text-muted-foreground">{retrievalProgress ? retrievalMessage(retrievalProgress) : "Preparing the review input."}</p>
      )}
    </div>
  );
}
