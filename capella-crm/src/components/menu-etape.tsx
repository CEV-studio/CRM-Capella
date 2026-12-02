"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";

/** Pastille d'étape modifiable en un clic. */
export function MenuEtape({
  id,
  etapeEnBase,
  etapes,
  couleur,
  action,
  resultat,
  libelle,
  className,
  libelleEtape,
}: {
  id: string;
  etapeEnBase: string;
  etapes: readonly { label: string }[];
  couleur: (etape: string) => string;
  action: (formData: FormData) => void;
  resultat: ActionResult | null;
  libelle: string;
  className?: string;
  libelleEtape?: (etape: string) => string;
}) {
  const form = useRef<HTMLFormElement>(null);
  const motifKo = useRef<HTMLInputElement>(null);
  const [koOpen, setKoOpen] = useState(false);
  const [koDraft, setKoDraft] = useState("");

  const [etape, setEtape] = useState(etapeEnBase);
  const [dernierEtatConnu, setDernierEtatConnu] = useState({ etape: etapeEnBase, reponse: resultat });

  if (dernierEtatConnu.etape !== etapeEnBase || dernierEtatConnu.reponse !== resultat) {
    setDernierEtatConnu({ etape: etapeEnBase, reponse: resultat });
    setEtape(etapeEnBase);
  }

  const texte = libelleEtape?.(etape) ?? etape;

  function confirmerKo() {
    const raison = koDraft.trim();
    if (!raison) return;
    if (motifKo.current) motifKo.current.value = raison;
    setEtape("KO");
    setKoOpen(false);
    form.current?.requestSubmit();
  }

  return (
    <>
      <form ref={form} action={action}>
        <input type="hidden" name="id" value={id} />
        <input ref={motifKo} type="hidden" name="ko_reason" defaultValue="" />
        <div
          className={cn(
            "relative inline-flex h-8 items-center rounded-full pl-3 pr-7",
            "focus-within:ring-2 focus-within:ring-star-500/40",
            className,
          )}
          style={{ backgroundColor: couleur(etape) }}
        >
          <span className="text-xs font-semibold whitespace-nowrap text-navy-800">{texte}</span>
          <svg viewBox="0 0 12 12" aria-hidden="true" className="pointer-events-none absolute right-2.5 h-2.5 w-2.5 text-navy-800/60">
            <path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.6" fill="none" />
          </svg>
          <select
            name="stage"
            value={etape}
            onChange={(e) => {
              const prochaine = e.currentTarget.value;
              if (prochaine === "Demande ACD") {
                e.currentTarget.value = etape;
                window.dispatchEvent(new CustomEvent("open-acd-request-from-list", { detail: { prospectId: id } }));
                return;
              }
              if (prochaine === "KO") {
                e.currentTarget.value = etape;
                setKoDraft("");
                setKoOpen(true);
                return;
              }
              if (motifKo.current) motifKo.current.value = "";
              setEtape(prochaine);
              form.current?.requestSubmit();
            }}
            className="absolute inset-0 cursor-pointer opacity-0"
            aria-label={libelle}
          >
            {etapes.map((s) => <option key={s.label} value={s.label}>{libelleEtape?.(s.label) ?? s.label}</option>)}
          </select>
        </div>
        {resultat?.ok ? <p role="status" className="mt-1 max-w-64 text-[11px] text-green-700">{resultat.message}{resultat.affaireId ? <> <Link className="font-semibold underline" href={`/conversion/${resultat.affaireId}`}>Ouvrir le dossier →</Link></> : null}</p> : null}
      </form>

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
