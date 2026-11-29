"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { errorMessage, getAnalysis, submitAnalysis, type AnalysisInput, type AnalysisProgress } from "@/lib/api";
import { useAccount } from "@/context/AccountContext";
import type { AnalysisResult } from "@/types/analysis";

type Status = "restoring" | "idle" | "submitting" | "ready" | "error";

interface AnalysisContextType {
  analysisResult: AnalysisResult | null;
  status: Status;
  error: string | null;
  retrievalProgress: AnalysisProgress | null;
  startAnalysis: (input: AnalysisInput) => void;
  openAnalysis: (id: string, signal?: AbortSignal) => Promise<void>;
  forgetAnalysis: (target: "all" | string[]) => void;
}

const AnalysisContext = createContext<AnalysisContextType | null>(null);


export function AnalysisProvider({ children }: { children: ReactNode }) {
  const { user } = useAccount();
  return <AccountAnalyses key={user?.id ?? "signed-out"} userId={user?.id}>{children}</AccountAnalyses>;
}

function AccountAnalyses({ children, userId }: { children: ReactNode; userId?: string }) {
  const storageKey = userId ? `reviewtrust.active-analysis.v2.${userId}` : null;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [status, setStatus] = useState<Status>("restoring");
  const [error, setError] = useState<string | null>(null);
  const [retrievalProgress, setAnalysisProgress] = useState<AnalysisProgress | null>(null);
  const restoration = useRef<AbortController | null>(null);
  const submitting = useRef(false);

  const activate = useCallback((result: AnalysisResult) => {
    if (!mounted.current) return;
    setAnalysisResult(result);
    setError(null);
    setStatus("ready");
    if (result.id && storageKey) {
      try {
        sessionStorage.setItem(storageKey, result.id);
      } catch {
        // The current result stays available. MongoDB retains the history.
      }
    }
  }, [storageKey]);

  useEffect(() => {
    const controller = new AbortController();
    restoration.current = controller;
    let id: string | null = null;
    try {
      id = storageKey ? sessionStorage.getItem(storageKey) : null;
    } catch {
      // History can still be opened from the navigation.
    }
    if (id) {
      void getAnalysis(id, controller.signal).then(activate).catch((failure) => {
        if (!controller.signal.aborted) {
          setError(errorMessage(failure));
          setStatus("error");
        }
      });
    } else {
      setStatus("idle");
    }
    return () => controller.abort();
  }, [activate, storageKey]);

  const startAnalysis = useCallback((input: AnalysisInput) => {
    if (submitting.current) return;
    restoration.current?.abort();
    submitting.current = true;
    setError(null);
    setStatus("submitting");
    setAnalysisProgress(null);
    void submitAnalysis(input, (progress) => {
      if (mounted.current) setAnalysisProgress(progress);
    }).then(activate).catch((failure) => {
      if (!mounted.current) return;
      setError(errorMessage(failure));
      setStatus("error");
    }).finally(() => {
      submitting.current = false;
    });
  }, [activate]);

  const openAnalysis = useCallback(async (id: string, signal?: AbortSignal) => {
    if (submitting.current) throw new Error("Wait for the current analysis to finish.");
    const result = await getAnalysis(id, signal);
    if (signal?.aborted) return;
    restoration.current?.abort();
    activate(result);
  }, [activate]);

  const forgetAnalysis = useCallback((target: "all" | string[]) => {
    if (target !== "all" && (!analysisResult?.id || !target.includes(analysisResult.id))) return;
    restoration.current?.abort();
    if (storageKey) {
      try { sessionStorage.removeItem(storageKey); } catch { /* Browser storage is optional. */ }
    }
    setAnalysisResult(null);
    setError(null);
    setStatus("idle");
  }, [analysisResult, storageKey]);

  return (
    <AnalysisContext.Provider value={{ analysisResult, status, error, retrievalProgress, startAnalysis, openAnalysis, forgetAnalysis }}>
      {children}
    </AnalysisContext.Provider>
  );
}

export function useAnalysis() {
  const context = useContext(AnalysisContext);
  if (!context) throw new Error("useAnalysis must be used within AnalysisProvider.");
  return context;
}
