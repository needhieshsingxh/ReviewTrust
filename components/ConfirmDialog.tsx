"use client";

import { useEffect, useId, useRef } from "react";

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
    <dialog ref={dialog} aria-labelledby={id} aria-describedby={id + "-description"}
      onCancel={(event) => { event.preventDefault(); if (!pending) onClose(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-border bg-card p-6 text-foreground shadow-lg backdrop:bg-black/50">
      <h2 id={id} className="text-lg font-semibold">{title}</h2>
      <p id={id + "-description"} className="mt-2 text-sm text-muted-foreground">{description}</p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" autoFocus onClick={onClose} disabled={pending}
          className="rounded-md border border-border px-4 py-2 text-sm hover:bg-muted disabled:opacity-50">Cancel</button>
        <button type="button" onClick={onConfirm} disabled={pending}
          className={`rounded-md px-4 py-2 text-sm font-semibold disabled:opacity-50 ${
            destructive ? "bg-rose-700 text-white hover:bg-rose-800" : "bg-primary text-primary-foreground hover:bg-primary-hover"
          }`}>{pending ? "Working…" : action}</button>
      </div>
    </dialog>
  );
}
