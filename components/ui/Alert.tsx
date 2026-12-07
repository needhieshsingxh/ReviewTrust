import type { HTMLAttributes, ReactNode } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { cn } from "@/lib/cn";

export type AlertTone = "info" | "positive" | "warning" | "negative";

const TONE_CLASSES: Record<AlertTone, string> = {
  info: "border-accent/25 bg-primary-soft text-foreground",
  positive: "border-positive-border bg-positive-bg text-positive-text",
  warning: "border-warning-border bg-warning-bg text-warning-text",
  negative: "border-negative-border bg-negative-bg text-negative-text",
};

const TONE_ICONS: Record<AlertTone, typeof Info> = {
  info: Info,
  positive: CheckCircle2,
  warning: AlertTriangle,
  negative: AlertCircle,
};

export function Alert({
  tone = "info",
  title,
  role,
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement> & {
  tone?: AlertTone;
  title?: string;
  children: ReactNode;
}) {
  const Icon = TONE_ICONS[tone];
  const resolvedRole = role ?? (tone === "negative" ? "alert" : "status");
  return (
    <div
      role={resolvedRole}
      className={cn(
        "flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-xs leading-relaxed",
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    >
      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", tone === "info" && "text-primary-text")} aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title && <p className="font-semibold text-foreground">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}
