import React from "react";
import Link from "next/link";
import { ShieldCheck, Info } from "lucide-react";

export function Footer() {
  return (
    <footer className="w-full border-t border-border bg-card mt-auto text-sm text-muted-foreground">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="md:col-span-2 space-y-3">
            <div className="flex items-center gap-2 text-foreground font-semibold">
              <ShieldCheck className="w-5 h-5 text-primary" />
              <span>AI-Based Detection & Analysis of Deceptive Product Reviews</span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed max-w-lg">
              A final-year B.Tech CSE project prototype designed to identify anomalous patterns in e-commerce product reviews and calculate an explainable Product Trust Score.
            </p>
            <div className="flex items-start gap-2 p-3 rounded-md bg-muted/60 border border-border text-xs text-muted-foreground">
              <Info className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
              <span>
                <strong>Academic Disclaimer:</strong> The prototype identifies suspicious heuristic patterns and provides decision-support indicators. It does not constitute definitive proof that an individual review is deceptive or inorganic.
              </span>
            </div>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground mb-3">Navigation</h4>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/" className="hover:text-foreground transition-colors">Home</Link>
              </li>
              <li>
                <Link href="/analyze" className="hover:text-foreground transition-colors">Analyze Reviews</Link>
              </li>
              <li>
                <Link href="/dashboard" className="hover:text-foreground transition-colors">Analysis Dashboard</Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground mb-3">Project Specs</h4>
            <ul className="space-y-1.5 text-xs">
              <li><span className="text-foreground">Phase:</span> Prototype / Pre-Approval MVP</li>
              <li><span className="text-foreground">Stack:</span> Next.js, TypeScript, Tailwind</li>
              <li><span className="text-foreground">Engine:</span> Deterministic Heuristics (Stage 1)</li>
              <li><span className="text-foreground">Dataset:</span> 169 Synthetic Demo Reviews</li>
            </ul>
          </div>
        </div>

        <div className="mt-8 pt-6 border-t border-border flex flex-col sm:flex-row items-center justify-between text-xs text-muted-foreground gap-4">
          <p>© {new Date().getFullYear()} Final Year B.Tech CSE Project Team. All rights reserved.</p>
          <p className="text-xs font-mono">Prototype v1.0.0-stage1</p>
        </div>
      </div>
    </footer>
  );
}
