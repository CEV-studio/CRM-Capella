"use client";

import { useActionState, useRef, useState } from "react";
import { Phone, StickyNote } from "lucide-react";
import { changerEtape, enregistrerProchaineAction } from "./actions";
import type { ActionResult } from "@/lib/action-result";
import { MenuEtape } from "@/components/menu-etape";
import { PROSPECT_STAGES, stageColor } from "@/lib/domain/stages";
import { ProspectNoteEditor } from "@/components/prospect-note-editor";
import { nomComplet } from "@/lib/domain/noms";
import { fmtDate, fmtDateHeure } from "@/lib/format";
import type { Prospect } from "@/lib/domain/database.types";
import { cn } from "@/lib/utils";
import { telephone } from "@/lib/telephone";
import { ProspectFichePopup } from "@/components/prospect-fiche-popup";

export type LigneProspect = Prospect & { commercial?: string | null; source?: string | null };
type EtapeOption = { readonly label: string; readonly color: string; readonly category?: string };
const CELL = "px-3 py-2.5 align-middle";

export function Ligne({ p, afficherCommercial, selectionnable = false, coche = false, onToggle, navigation, etapes = PROSPECT_STAGES }: {
  p: LigneProspect; afficherCommercial: boolean; selectionnable?: boolean; coche?: boolean; onToggle?: (id: string) => void; navigation?: { id: string; label: string }[]; etapes?: readonly EtapeOption[];
}) {
  const [etatEtape, actionEtape] = useActionState<ActionResult | null, FormData>(changerEtape, null);
  const [etatAction, actionProchaine] = useActionState<ActionResult | null, FormData>(enregistrerProchaineAction, null);
  const [notesOuvertes, setNotesOuvertes] = useState(false);
  const [apercuNotes, setApercuNotes] = useState(p.notes);
  const formAction = useRef<HTMLFormElement>(null);
  const erreur = (!etatEtape?.ok && etatEtape?.message) || (!etatAction?.ok && etatAction?.message);
  const colSpan = (afficherCommercial ? 8 : 7) + (selectionnable ? 1 : 0);
  const prospectLabel = p.raison_sociale || nomComplet(p.nom, p.prenom);
  const numero = telephone(p.tel_mobile || p.tel_fixe);

  return <>
    <tr className={cn("border-b border-navy-100 hover:bg-navy-50", coche && "bg-star-50", notesOuvertes && "bg-navy-50")}>
      {selectionnable ? <td className={cn(CELL,"w-10")}><input type="checkbox" checked={coche} onChange={() => onToggle?.(p.id)} className="h-4 w-4 accent-[var(--color-star-500)]" aria-label={`Sélectionner ${p.raison_sociale ?? "ce prospect"}`} /></td> : null}
      <td className={CELL}><ProspectFichePopup navigation={navigation} prospectId={p.id} prospectLabel={prospectLabel} className="block w-full truncate text-left font-semibold text-navy-800 hover:text-star-600" ariaLabel={`Ouvrir la fiche de ${prospectLabel}`}>{prospectLabel}</ProspectFichePopup><div className="truncate tabular text-[11px] text-grey-brand">{[p.ref, p.siren].filter(Boolean).join(" · ")}</div></td>
      <td className={cn(CELL,"text-navy-700")}><div className="truncate font-medium">{nomComplet(p.nom,p.prenom,"—")}</div>{p.mail&&<div className="truncate text-[11px] text-grey-brand" title={p.mail}>{p.mail}</div>}{numero&&<a href={numero.href} className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-capella-700 hover:underline" aria-label={`Appeler ${prospectLabel} au ${numero.label}`}><Phone size={12} aria-hidden />{numero.label}{!p.tel_mobile&&<span className="font-normal text-grey-brand">(fixe)</span>}</a>}</td>
      <td className={CELL}><MenuEtape id={p.id} etapeEnBase={p.stage} etapes={etapes} couleur={(e)=>stageColor(e,"prospect")} action={actionEtape} resultat={etatEtape} libelle={`Étape de ${p.raison_sociale ?? "ce prospect"}`} className="max-w-full [&>span]:truncate" />{p.legacy_sheet?<div title={p.legacy_sheet} className="mt-1 truncate text-[11px] font-medium text-grey-brand">Ancien · {p.legacy_sheet}</div>:null}</td>
      <td className={CELL}><button type="button" aria-expanded={notesOuvertes} onClick={()=>setNotesOuvertes(v=>!v)} className="flex w-full items-center gap-2 rounded-md py-1.5 text-left text-navy-600 hover:text-star-700"><StickyNote size={14} className="shrink-0" aria-hidden /><span className="min-w-0 flex-1">{apercuNotes?<span className="block truncate text-xs leading-5" title={apercuNotes}>{apercuNotes}</span>:<span className="text-xs">Ajouter une note</span>}</span></button></td>
      <td className={CELL}><form ref={formAction} action={actionProchaine} className="grid gap-1">
        <input type="hidden" name="id" value={p.id}/>
        <input name="next_action" aria-label={`Prochaine action pour ${prospectLabel}`} title={p.next_action ?? undefined}
          defaultValue={p.next_action??""} onBlur={e=>{
            if(e.currentTarget.value.trim()!==(p.next_action??"").trim())formAction.current?.requestSubmit();
          }} placeholder="À faire…" className="crm-table-input h-7 w-full min-w-0 px-2 text-xs"/>
        <input type="date" name="next_action_date" aria-label={`Date de la prochaine action pour ${prospectLabel}`}
          defaultValue={p.next_action_date??""} onChange={()=>formAction.current?.requestSubmit()}
          className="crm-table-input tabular h-7 w-full min-w-0 px-1.5 text-xs"/>
      </form></td>
      <td className={cn(CELL,"tabular text-xs leading-5 text-grey-brand")}>{fmtDateHeure(p.last_action_at)}</td>
      {afficherCommercial ? <td className={cn(CELL,"text-xs text-navy-700")}>{p.commercial ?? <span className="text-star-700">Réservoir</span>}</td> : null}
      <td className={cn(CELL,"break-words text-xs text-grey-brand")}>{p.source??"—"}{p.date_fin_contrat?<div className="tabular">Fin le {fmtDate(p.date_fin_contrat)}</div>:null}</td>
    </tr>
    {notesOuvertes ? <tr className="border-b border-navy-100 bg-navy-50/70"><td colSpan={colSpan} className="px-4 py-3"><div className="ml-auto max-w-3xl rounded-xl border border-navy-100 bg-white p-3 shadow-sm"><div className="mb-2 flex items-center justify-between gap-3"><div className="text-xs font-semibold text-navy-800">Note — {p.raison_sociale || nomComplet(p.nom,p.prenom)}</div><button type="button" onClick={()=>setNotesOuvertes(false)} className="text-xs text-grey-brand underline">Fermer</button></div><ProspectNoteEditor prospectId={p.id} initialNotes={p.notes} compact onNotesChange={notes=>setApercuNotes(notes[0]?.body || null)} /></div></td></tr> : null}
    {erreur ? <tr><td colSpan={colSpan} className="px-3 pb-2"><p role="alert" className="rounded-lg px-3 py-1.5 text-xs text-navy-800" style={{backgroundColor:"var(--color-status-perdu)"}}>{erreur}</p></td></tr> : null}
  </>;
}
