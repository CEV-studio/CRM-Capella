"use client";

import Link from "next/link";
import { memo, useCallback, useMemo, useState, useTransition } from "react";
import { ArrowDown, ArrowDownUp, ArrowUp, SearchX } from "lucide-react";
import { Ligne, type LigneProspect } from "./ligne";
import { mettreCorbeilleEnMasse } from "../admin/corbeille/actions";
import { PROSPECT_STAGES } from "@/lib/domain/stages";
import { nomComplet } from "@/lib/domain/noms";
import { AcdStagePortal } from "@/components/acd-stage-portal";

const TH = "px-3 py-2.5 text-left text-xs font-semibold";
const LigneMemo = memo(Ligne);
type EtapeOption = { readonly label:string; readonly color:string; readonly category?:string };
type Tri = "societe" | "etape" | "relance" | "action";

function EnteteTri({ libelle, href, actif, croissant }: { libelle: string; href: string; actif: boolean; croissant: boolean }) {
  const Icon = actif ? (croissant ? ArrowUp : ArrowDown) : ArrowDownUp;
  return (
    <th scope="col" className={TH} aria-sort={actif ? (croissant ? "ascending" : "descending") : undefined}>
      <Link prefetch={false} href={href} className="inline-flex items-center gap-1.5 rounded hover:text-star-700">
        {libelle}<Icon size={13} className={actif ? "text-star-700" : "text-navy-500"} aria-hidden />
      </Link>
    </th>
  );
}

export function ListeProspects({ lignes, afficherCommercial, peutSupprimer, triLiens, triActif, triCroissant, messageErreur, etapes = PROSPECT_STAGES, libelleVide = "Aucun prospect ne correspond." }: {
  lignes:LigneProspect[]; afficherCommercial:boolean; peutSupprimer:boolean; triLiens:Record<Tri,string>; triActif:Tri; triCroissant:boolean; messageErreur?:string; etapes?:readonly EtapeOption[]; libelleVide?:string;
}) {
  const [selection,setSelection]=useState<Set<string>>(new Set());
  const [enCours,startTransition]=useTransition();
  const [message,setMessage]=useState<string|null>(null);
  const basculer = useCallback((id: string) => {
    setSelection((selected) => {
      const next = new Set(selected);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);
  const selectionVisible = lignes.filter((ligne) => selection.has(ligne.id)).map((ligne) => ligne.id);
  const toutCoche = lignes.length > 0 && selectionVisible.length === lignes.length;
  const navigation = useMemo(() => lignes.map(p => ({ id:p.id, label:p.raison_sociale || nomComplet(p.nom,p.prenom) })), [lignes]);
  function supprimer(){const ids=selectionVisible;if(!ids.length || !confirm(`Mettre ${ids.length} fiche(s) à la corbeille ?`))return;setMessage(null);startTransition(async()=>{const r=await mettreCorbeilleEnMasse("prospect",ids);setMessage(r.message);if(r.ok)setSelection(new Set());});}
  return <>
    <AcdStagePortal/>
    {peutSupprimer&&selectionVisible.length>0?<div className="flex flex-wrap items-center gap-3 border-t border-navy-200 bg-star-50 px-4 py-2.5"><span className="text-sm font-semibold text-navy-800">{selectionVisible.length} sélectionné{selectionVisible.length>1?"s":""}</span><button type="button" onClick={supprimer} disabled={enCours} className="crm-action crm-action-secondary">{enCours?"Suppression…":"Mettre à la corbeille"}</button><button type="button" onClick={()=>setSelection(new Set())} className="text-sm text-grey-brand underline">Tout décocher</button></div>:null}
    {message && <p role="status" className="border-t border-navy-200 px-4 py-2.5 text-sm text-navy-800">{message}</p>}
    {messageErreur ? (
      <p role="alert" className="border-t border-navy-200 bg-red-50 px-4 py-5 text-sm text-red-800">Impossible de charger les prospects. Actualisez la page pour réessayer.</p>
    ) : lignes.length === 0 ? (
      <div className="border-t border-navy-200 px-4 py-11 text-center">
        <SearchX size={25} className="mx-auto mb-2 text-navy-500" aria-hidden />
        <p className="text-sm font-semibold text-navy-700">{libelleVide}</p>
      </div>
    ) : (
      <div role="region" aria-label="Tableau des prospects" tabIndex={0} className="crm-prospect-table scroll-slim overflow-x-auto border-t border-navy-200">
        <table className={`w-full table-fixed border-collapse text-sm ${afficherCommercial ? "min-w-[67rem]" : "min-w-[60rem]"}`}>
          <colgroup>
            {peutSupprimer && <col className="w-10" />}
            <col className="w-[15%]" />
            <col className="w-[15%]" />
            <col className="w-[13%]" />
            <col />
            <col className="w-36" />
            <col className="w-29" />
            {afficherCommercial && <col className="w-27" />}
            <col className="w-24" />
          </colgroup>
          <thead><tr>
            {peutSupprimer && <th scope="col" className="px-3 py-2.5"><input type="checkbox" aria-label="Sélectionner tous les prospects affichés" checked={toutCoche} onChange={e=>setSelection(e.currentTarget.checked?new Set(lignes.map(l=>l.id)):new Set())} className="h-4 w-4 accent-[var(--color-star-500)]"/></th>}
            <EnteteTri libelle="Société" href={triLiens.societe} actif={triActif === "societe"} croissant={triCroissant} />
            <th scope="col" className={TH}>Contact</th>
            <EnteteTri libelle="Étape" href={triLiens.etape} actif={triActif === "etape"} croissant={triCroissant} />
            <th scope="col" className={TH}>Notes</th>
            <EnteteTri libelle="Prochaine action" href={triLiens.relance} actif={triActif === "relance"} croissant={triCroissant} />
            <EnteteTri libelle="Dernière action" href={triLiens.action} actif={triActif === "action"} croissant={triCroissant} />
            {afficherCommercial && <th scope="col" className={TH}>Commercial</th>}
            <th scope="col" className={TH}>Source</th>
          </tr></thead>
          <tbody>{lignes.map(p=><LigneMemo key={p.id} p={p} navigation={navigation} afficherCommercial={afficherCommercial} selectionnable={peutSupprimer} coche={selection.has(p.id)} onToggle={basculer} etapes={etapes}/>)}</tbody>
        </table>
      </div>
    )}
  </>;
}
