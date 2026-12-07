import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { cn } from "@/lib/cn";

export function fieldControlClass(className?: string) {
  return cn(
    "block w-full min-h-9 rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/75 transition-ui focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/35 disabled:cursor-not-allowed disabled:opacity-50",
    className,
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={fieldControlClass(className)} {...props} />;
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={fieldControlClass(cn("pr-8 bg-surface", className))} {...props}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={fieldControlClass(cn("min-h-[4.5rem] py-2 leading-relaxed", className))} {...props} />;
}

export function FieldLabel({
  htmlFor,
  label,
  hint,
  className,
  children,
}: {
  htmlFor?: string;
  label: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label htmlFor={htmlFor} className={cn("block space-y-1.5 text-xs font-medium text-muted-foreground", className)}>
      <span className="block text-foreground">{label}</span>
      {children}
      {hint && <span className="block text-[11px] font-normal text-muted-foreground">{hint}</span>}
    </label>
  );
}
