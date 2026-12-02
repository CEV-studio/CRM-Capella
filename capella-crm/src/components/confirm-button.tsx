"use client";

import { useState } from "react";

/** Bouton qui ouvre une confirmation en modale avant d'exécuter une action. */
export function ConfirmButton({ message, onConfirm, children, className, disabled, title, confirmLabel = "Confirmer", cancelLabel = "Annuler" }: {
  message: string;
  onConfirm: () => void;
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" title={title} aria-label={title} disabled={disabled} onClick={() => setOpen(true)} className={className}>{children}</button>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-900/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-2xl border border-navy-100 bg-white p-5 shadow-[var(--crm-shadow-hover)]">
            <p className="text-sm text-navy-800">{message}</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="h-9 rounded-lg border border-navy-200 bg-white px-4 text-sm font-semibold text-navy-700 hover:bg-navy-50">{cancelLabel}</button>
              <button type="button" onClick={() => { setOpen(false); onConfirm(); }} className="h-9 rounded-lg bg-navy-800 px-4 text-sm font-semibold text-white hover:bg-navy-700">{confirmLabel}</button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
