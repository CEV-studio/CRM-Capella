"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function DemanderCotationButton({ prospectId }: { prospectId: string }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function envoyer() {
    setSaving(true); setError(null);
    const response = await fetch(`/api/prospects/${prospectId}/stage`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ stage: "Demande de cotation" }),
    }).catch(() => null);
    const data = await response?.json().catch(() => ({})) as { error?: string };
    if (!response?.ok) { setError(data?.error || "Envoi impossible."); setSaving(false); return; }
    setSaving(false);
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => void envoyer()} disabled={saving} className="inline-flex h-9 items-center justify-center rounded-xl bg-star-500 px-4 text-xs font-bold text-white hover:bg-star-600 disabled:opacity-60">
        {saving ? "Envoi…" : "Envoyer en demande de cotation"}
      </button>
      {error ? <span className="text-xs text-red-600">{error}</span> : null}
    </div>
  );
}
