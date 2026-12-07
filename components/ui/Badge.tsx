import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

export type BadgeTone = "neutral" | "accent" | "positive" | "warning" | "negative";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "border-border bg-elevated text-foreground",
  accent: "border-accent/30 bg-primary-soft text-primary-text",
  positive: "border-positive-border bg-positive-bg text-positive-text",
  warning: "border-warning-border bg-warning-bg text-warning-text",
  negative: "border-negative-border bg-negative-bg text-negative-text",
};

export function Badge({
  tone = "neutral",
  className,
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium leading-tight",
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}
