"use client";

import { useEffect, useId, useRef } from "react";
import { buttonStyles } from "@/components/ui/Button";

export default function ConfirmDialog({ title, description, action, pending, destructive = false, onClose, onConfirm }: {
  title: string;
  description: string;
  action: string;
  pending: boolean;
  destructive?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      aria-describedby={`${id}-description`}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md overscroll-contain rounded-xl border border-border bg-surface p-6 text-foreground backdrop:bg-black/60"
    >
      <h2 id={id} className="text-base font-semibold tracking-tight text-foreground">{title}</h2>
      <p id={`${id}-description`} className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          autoFocus
          onClick={onClose}
          disabled={pending}
          className={buttonStyles({ variant: "secondary", size: "md" })}
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={pending}
          className={buttonStyles({ variant: destructive ? "danger" : "primary", size: "md" })}
        >
          {pending ? "Working…" : action}
        </button>
      </div>
    </dialog>
  );
}
