"use client";

import Link from "next/link";
import { useActionState } from "react";
import { enregistrerAdv } from "./actions";
import type { ActionResult } from "@/lib/action-result";
import { AFFAIRE_STAGES } from "@/lib/domain/stages";
import { fmtEuros, fmtDate } from "@/lib/format";
import { ProspectFichePopup } from "@/components/prospect-fiche-popup";

type AdvData={verificationAvailable?:boolean;verificationCalls?:boolean;partnerDossierId?:string;id:string;ref:string|null;raison_sociale:string;stage:string;commercial:string;taux:number;commission:number;date_signature:string|null;date_relance:string|null;ko_reason:string|null;prospectId:string|null;aujourdhui:string};


export function AdvRow({a}:{a:AdvData}){
 const [etat,action,enCours]=useActionState<ActionResult|null,FormData>(enregistrerAdv,null);
 const due=Number(a.commission||0)*Number(a.taux||0);
 const valide=a.stage==="Signé";
 const ko=a.stage==="KO";
 const etapesAdv=AFFAIRE_STAGES.filter(s=>s.label!=="KO");

 return <article className="rounded-xl border border-navy-100 bg-white p-4 shadow-sm">
  <div className="flex items-start justify-between gap-3">
   <div className="min-w-0"><div className="truncate font-semibold text-navy-800">{a.raison_sociale}</div><div className="mt-0.5 text-xs text-grey-brand">{a.ref} · {a.commercial} · {(a.taux*100).toFixed(0)} %</div></div>
   <span className={valide?"shrink-0 rounded-full bg-green-100 px-2.5 py-1 text-xs font-semibold text-green-800":ko?"shrink-0 rounded-full bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-800":"shrink-0 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800"}>{valide?"Signé":ko?"KO":a.stage}</span>
  </div>

  {a.prospectId?<ProspectFichePopup prospectId={a.prospectId} prospectLabel={a.raison_sociale} className="mt-3 text-xs font-semibold text-star-700">Voir la fiche</ProspectFichePopup>:null}

  {a.date_relance&&a.stage!=="Signé"&&a.stage!=="KO"?<p className={`mt-3 rounded-lg px-3 py-2 text-xs ${a.date_relance<a.aujourdhui?"bg-red-50 font-semibold text-red-800":"bg-navy-50 text-navy-700"}`}>Relance {a.date_relance<a.aujourdhui?"en retard · ":"prévue le "}{fmtDate(a.date_relance)}</p>:null}

  {ko?<div className="mt-3 rounded-lg border border-red-100 bg-red-50 p-3"><div className="text-[10px] font-semibold uppercase tracking-wide text-red-700">Motif KO — commercial</div><p className="mt-1 text-sm text-red-900">{a.ko_reason||"Aucun motif renseigné sur cet ancien dossier."}</p></div>:null}

  {!ko?<>
   <div className="mt-4 grid grid-cols-2 gap-3">
    <div className="rounded-lg bg-navy-50 p-3"><div className="text-[10px] font-semibold uppercase tracking-wide text-grey-brand">Commission Capella</div><div className="mt-1 text-lg font-bold text-navy-800">{fmtEuros(a.commission)}</div></div>
    <div className="rounded-lg bg-star-50 p-3"><div className="text-[10px] font-semibold uppercase tracking-wide text-grey-brand">Part commercial</div><div className="mt-1 text-lg font-bold text-star-600">{fmtEuros(due)}</div></div>
   </div>
   {valide&&a.date_signature?<div className="mt-3 text-xs text-green-700">Comptabilisé le {fmtDate(a.date_signature)}</div>:a.commission>0?<div className="mt-3 text-xs text-amber-700">Commission renseignée · validation finale à faire</div>:<div className="mt-3 text-xs text-grey-brand">Commission à renseigner</div>}
  </>:null}

  <Link href={`/adv/${a.id}`} className="mt-3 block text-sm underline">Informations et documents</Link>
  {a.partnerDossierId?<Link href={`/adv/apporteurs/dossiers/${a.partnerDossierId}?onglet=cotations`} className="mt-3 inline-block text-sm text-sky-capella-700 underline">Dossier apporteur · dates, compteurs, documents et messages</Link>:null}
  {!ko?<details className="mt-4 border-t border-navy-100 pt-3">
   <summary className="cursor-pointer select-none text-xs font-semibold text-navy-700">Modifier le dossier</summary>
   <form action={action} className="mt-3 space-y-3">
    <input type="hidden" name="id" value={a.id}/>
    {a.verificationAvailable?<><input type="hidden" name="verification_enabled" value="1"/><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="verification_calls" defaultChecked={a.verificationCalls}/>Appels de vérification</label></>:null}
    <div className="grid gap-3 sm:grid-cols-3">
     <label className="text-xs font-medium text-navy-700">Statut<select name="stage" defaultValue={a.stage} className="mt-1 h-9 w-full rounded-lg border border-navy-200 bg-white px-2 text-xs">{etapesAdv.map(s=><option key={s.label} value={s.label}>{s.label}</option>)}</select></label>
     <label className="text-xs font-medium text-navy-700">Commission globale (€)<input name="commission" type="number" min="0" step="0.01" defaultValue={a.commission||""} className="mt-1 h-9 w-full rounded-lg border border-navy-200 px-2 text-sm"/></label>
     <label className="text-xs font-medium text-navy-700">Date de signature<input name="date_signature" type="date" defaultValue={a.date_signature??""} className="mt-1 h-9 w-full rounded-lg border border-navy-200 px-2 text-xs"/></label>
     <label className="text-xs font-medium text-navy-700">Prochaine relance<input name="date_relance" type="date" defaultValue={a.date_relance??""} className="mt-1 h-9 w-full rounded-lg border border-navy-200 px-2 text-xs"/></label>
    </div>
    <div className="flex flex-wrap items-center gap-2">
     <button name="intention" value="enregistrer" disabled={enCours} className="h-9 rounded-lg border border-navy-200 bg-white px-3 text-xs font-semibold text-navy-800">{enCours?"…":"Enregistrer"}</button>
     {!valide?<button name="intention" value="signer" disabled={enCours} className="h-9 rounded-lg bg-navy-800 px-3 text-xs font-semibold text-white">Valider signé</button>:null}
     {etat?<span className={etat.ok?"text-xs text-green-700":"text-xs text-red-700"}>{etat.message}</span>:null}
    </div>
   </form>
  </details>:null}
 </article>;
}
