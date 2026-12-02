"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { PROSPECT_STAGES, stageColor } from "@/lib/domain/stages";

export function ProspectStageEditor({ prospectId, stage }: { prospectId: string; stage: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState(stage);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string|null>(null);
  const [koReason, setKoReason] = useState("");
  const [koOpen, setKoOpen] = useState(false);
  const [koDraft, setKoDraft] = useState("");

  async function appliquer(next: string, reason: string) {
    const previous = draft;
    setDraft(next);
    setSaving(true); setError(null);
    const response = await fetch(`/api/prospects/${prospectId}/stage`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ stage: next, koReason: reason }),
    }).catch(() => null);
    const data = await response?.json().catch(() => ({})) as { error?: string } | undefined;
    if (!response?.ok) { setDraft(previous); setError(data?.error || "Enregistrement impossible."); setSaving(false); return; }
    setSaving(false); router.refresh();
  }

  function selectStage(next: string) {
    if (next === "Demande ACD") {
      window.dispatchEvent(new CustomEvent("open-acd-request"));
      return;
    }
    if (next === "KO") {
      setKoDraft(koReason);
      setKoOpen(true);
      return;
    }
    setKoReason("");
    void appliquer(next, "");
  }

  function confirmerKo() {
    const reason = koDraft.trim();
    if (!reason) return;
    setKoReason(reason);
    setKoOpen(false);
    void appliquer("KO", reason);
  }

  return (
    <>
      <div className="inline-flex flex-col items-start gap-1">
        <label className="relative inline-flex h-8 items-center rounded-full pl-3 pr-8 shadow-sm ring-1 ring-navy-900/5" style={{ backgroundColor: stageColor(draft, "prospect") }}>
          <span className="text-xs font-semibold whitespace-nowrap text-navy-800">{draft}</span>
          <ChevronDown size={13} className="pointer-events-none absolute right-2.5 text-navy-700/60" />
          <select
            value={draft}
            onChange={(event) => selectStage(event.currentTarget.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
            aria-label="Modifier l’étape du prospect"
          >
            {PROSPECT_STAGES.map((item) => <option key={item.label} value={item.label}>{item.label}</option>)}
          </select>
        </label>
        {saving ? <span className="text-[9px] font-medium text-star-600">Enregistrement…</span> : <span className="text-[9px] font-medium text-green-700">Enregistré automatiquement</span>}
        {error ? <span className="max-w-72 text-[9px] font-medium text-red-600">{error}</span> : null}
        {draft === "KO" && koReason ? <span className="max-w-52 truncate text-[9px] text-navy-400" title={koReason}>{koReason}</span> : null}
      </div>

      {koOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-900/40 p-4" role="dialog" aria-modal="true" aria-label="Motif du KO">
          <div className="w-full max-w-md rounded-2xl border border-navy-100 bg-white p-5 shadow-[var(--crm-shadow-hover)]">
            <h3 className="font-display text-base font-semibold text-navy-900">Pourquoi ce dossier est-il KO ?</h3>
            <p className="mt-1 text-xs text-grey-brand">Le motif sera visible dans le CRM et côté ADV.</p>
            <textarea autoFocus value={koDraft} onChange={(e) => setKoDraft(e.target.value)} rows={3} className="mt-3 w-full rounded-xl border border-navy-200 px-3 py-2 text-sm focus:border-star-500 focus:outline-none focus:ring-2 focus:ring-star-500/15" placeholder="Motif du KO…" />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setKoOpen(false)} className="h-9 rounded-lg border border-navy-200 bg-white px-4 text-sm font-semibold text-navy-700 hover:bg-navy-50">Annuler</button>
              <button type="button" onClick={confirmerKo} disabled={!koDraft.trim()} className="h-9 rounded-lg bg-star-500 px-4 text-sm font-semibold text-white hover:bg-star-600 disabled:opacity-60">Confirmer</button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
