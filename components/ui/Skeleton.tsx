import { cn } from "@/lib/cn";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse motion-reduce:animate-none rounded-md bg-elevated", className)}
    />
  );
}

export function PanelSkeleton({ label, lines = 3 }: { label: string; lines?: number }) {
  return (
    <div role="status" className="space-y-3 rounded-xl border border-border bg-surface p-5">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="space-y-2">
        {Array.from({ length: lines }, (_, index) => (
          <Skeleton key={index} className={cn("h-3.5", index === 0 ? "w-2/3" : index === lines - 1 ? "w-1/2" : "w-full")} />
        ))}
      </div>
    </div>
  );
}
