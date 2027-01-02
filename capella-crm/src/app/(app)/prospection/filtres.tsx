"use client";

import { LoaderCircle, Search, SlidersHorizontal, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { PROSPECTION_STAGES } from "@/lib/domain/stages";
import { modifierVuesRapides } from "./actions";
import type { ActionResult } from "@/lib/action-result";

type Option = { value: string; label: string };
const FILTRES = ["q", "etape", "categorie", "commercial", "source", "historique"];

export function Filtres({ commerciaux, sources, vuesRapides, peutPersonnaliser }: {
  commerciaux: Option[]; sources: Option[]; vuesRapides: string[]; peutPersonnaliser: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [enCours, startTransition] = useTransition();
  const searchRef = useRef<HTMLInputElement>(null);
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recherche = params.get("q") ?? "";
  const etapeActive = params.get("etape") ?? "";
  const hasFilters = FILTRES.some((key) => params.has(key));
  const classeSelect = "h-9 min-w-0 max-w-full px-2.5 text-[13px] text-navy-700";
  const SearchIcon = enCours ? LoaderCircle : Search;

  useEffect(() => {
    if (!minuteur.current && searchRef.current) searchRef.current.value = recherche;
  }, [recherche]);
  useEffect(() => () => { if (minuteur.current) clearTimeout(minuteur.current); }, []);

  function navigate(update: (next: URLSearchParams) => void, search = false) {
    if (minuteur.current) clearTimeout(minuteur.current);
    minuteur.current = null;
    const next = new URLSearchParams(params);
    const query = searchRef.current?.value.trim();
    if (query) next.set("q", query);
    else next.delete("q");
    update(next);
    next.delete("page");
    if (!enCours && next.toString() === params.toString()) return;
    const url = next.size ? `/prospection?${next}` : "/prospection";
    startTransition(() => search ? router.replace(url, { scroll: false }) : router.push(url, { scroll: false }));
  }

  function majParam(cle: string, valeur: string) {
    navigate((next) => {
      if (valeur) next.set(cle, valeur);
      else next.delete(cle);
      if (cle === "etape") next.delete("categorie");
    });
  }

  return <div className="crm-prospect-filters relative px-4 py-3" aria-busy={enCours}>
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
      <div className="relative col-span-2 min-w-0 sm:min-w-[220px] sm:flex-1">
        <SearchIcon size={16} className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-navy-500 ${enCours ? "motion-safe:animate-spin" : ""}`} aria-hidden />
        <input ref={searchRef} type="search" aria-label="Rechercher des prospects" defaultValue={recherche}
          onChange={() => { if (minuteur.current) clearTimeout(minuteur.current); minuteur.current = setTimeout(() => navigate(() => {}, true), 230); }}
          onKeyDown={e => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing && minuteur.current) {
              e.preventDefault();
              navigate(() => {}, true);
            }
          }}
          placeholder="Nom, société, téléphone…" className="h-9 w-full pl-9 pr-3 text-[13px] placeholder:text-navy-500" />
      </div>
      <select aria-label="Filtrer par étape" className={classeSelect} value={etapeActive} onChange={e => majParam("etape", e.currentTarget.value)}><option value="">Étape</option>{PROSPECTION_STAGES.map(s => <option key={s.label} value={s.label}>{s.label}</option>)}</select>
      {commerciaux.length > 0 ? <select aria-label="Filtrer par commercial" className={classeSelect} value={params.get("commercial") ?? ""} onChange={e => majParam("commercial", e.currentTarget.value)}><option value="">Commercial</option><option value="reservoir">Réservoir (non attribués)</option>{commerciaux.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}</select> : null}
      <select aria-label="Filtrer par source" className={classeSelect} value={params.get("source") ?? ""} onChange={e => majParam("source", e.currentTarget.value)}><option value="">Source</option>{sources.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
      <select aria-label="Filtrer par statut historique" className={classeSelect} value={params.get("historique") ?? ""} onChange={e => majParam("historique", e.currentTarget.value)}><option value="">Historique</option>{["PROSPECTION","Rappels","Demande de facture","Demande ACD","KO","Pas intéressé"].map(label => <option key={label} value={label}>{label}</option>)}</select>
    </div>
    {(vuesRapides.length > 0 || peutPersonnaliser || hasFilters) && (
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {(vuesRapides.length > 0 || peutPersonnaliser) && <span className="mr-1 text-xs font-medium text-grey-brand">Vues rapides</span>}
        {vuesRapides.length > 0 && <button type="button" onClick={() => majParam("etape", "")} aria-pressed={!etapeActive && !params.has("categorie")} className="crm-filter-chip">Tout</button>}
        {vuesRapides.map(label => <button key={label} type="button" onClick={() => majParam("etape", label)} aria-pressed={etapeActive === label} className="crm-filter-chip">{label}</button>)}
        {peutPersonnaliser && <Personnaliser actives={vuesRapides} />}
        {hasFilters && (
          <button type="button" onClick={() => {
            if (searchRef.current) searchRef.current.value = "";
            navigate((next) => FILTRES.forEach((key) => next.delete(key)));
          }} className="ml-auto inline-flex items-center gap-1.5 rounded px-2 py-1.5 text-xs font-medium text-navy-600 hover:bg-navy-50 hover:text-navy-900">
            <X size={13} aria-hidden /> Effacer les filtres
          </button>
        )}
      </div>
    )}
  </div>;
}

function Personnaliser({ actives }: { actives: string[] }) {
  const [ouvert, setOuvert] = useState(false);
  const [etat, action, enCours] = useActionState<ActionResult | null, FormData>(modifierVuesRapides, null);
  return <div className="sm:relative">
    <button type="button" aria-expanded={ouvert} onClick={() => setOuvert(o => !o)} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-navy-600 hover:bg-navy-50 hover:text-navy-900"><SlidersHorizontal size={13} aria-hidden /> Personnaliser</button>
    {ouvert ? <form action={action} className="absolute right-3 z-20 mt-2 w-64 rounded-xl border border-navy-200 bg-white p-4 shadow-[var(--crm-shadow-hover)] sm:right-auto">
      <div className="mb-3 flex items-start justify-between gap-3"><div><p className="text-sm font-bold text-navy-800">Vues rapides</p></div><button type="button" onClick={() => setOuvert(false)} className="rounded-lg p-1 text-grey-brand hover:bg-navy-50 hover:text-navy-800" aria-label="Fermer"><X size={15}/></button></div>
      <div className="max-h-64 space-y-1 overflow-y-auto">{PROSPECTION_STAGES.map(s => <label key={s.label} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-navy-50"><input type="checkbox" name="etapes" value={s.label} defaultChecked={actives.includes(s.label)} className="h-4 w-4 accent-[var(--color-star-500)]" />{s.label}</label>)}</div>
      <div className="mt-3 flex items-center gap-2 border-t border-navy-100 pt-3"><button type="submit" disabled={enCours} className="inline-flex h-9 items-center rounded-xl bg-star-500 px-3 text-xs font-semibold text-white shadow-sm hover:bg-star-600">{enCours ? "Enregistrement…" : "Enregistrer"}</button>{etat ? <span className="text-xs text-navy-700">{etat.message}</span> : null}</div>
    </form> : null}
  </div>;
}
