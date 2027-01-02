import {Suspense} from 'react';
import {FollowUp,followUpSummary} from '@/components/atlas/follow-up';
import {Prospection} from '@/components/atlas/prospection';
import {paris} from '@/components/atlas/sales-data';
import { hasPermission } from '@/lib/permissions';
import Link from "next/link";
import { cookies } from "next/headers";
import { ChevronLeft, ChevronRight, Columns3, List, Plus } from "lucide-react";
import { peutGerer, peutSupprimer, requireProfile, voitTout } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Card, WorkspaceHeader } from "@/components/ui";
import { PROSPECTION_STAGES } from "@/lib/domain/stages";
import { fmtNombre, normalizeDigits } from "@/lib/format";
import { Filtres } from "./filtres";
import { type LigneProspect } from "./ligne";
import { ListeProspects } from "./liste-prospects";
import { KanbanProspection } from "./kanban";
import { MemoVue } from "./memo-vue";
import { chargerSources, chargerEtapesProspect } from "@/lib/referentiels";
import type { Prospect, Profile } from "@/lib/domain/database.types";

export const metadata = { title: "Prospection — Capella CRM" };
export const dynamic = "force-dynamic";
const PAR_PAGE=50;
const TRIS={societe:{colonne:"raison_sociale",croissant:true,libelle:"Société"},action:{colonne:"last_action_at",croissant:false,libelle:"Dernière action"},relance:{colonne:"next_action_date",croissant:true,libelle:"Prochaine action"},etape:{colonne:"stage",croissant:true,libelle:"Étape"}} as const;
type CleTri=keyof typeof TRIS;
type Recherche={status?:string;q?:string;groupe?:string;lot?:string;etape?:string;categorie?:string;commercial?:string;source?:string;historique?:string;tri?:string;page?:string;vue?:string};

export default async function ProspectionPage({searchParams}:{searchParams:Promise<Recherche>}){
  const [filtres,supabase]=await Promise.all([searchParams,createClient()]);
  if(Object.keys(filtres).every(k=>['q','groupe','lot'].includes(k))){
   const scope=Math.max(0,Math.min(6,Number(filtres.groupe)||0))|0;
   const page=Math.min(100000,Math.max(1,Number(filtres.lot)||1))|0;
   const query=String(filtres.q||'').slice(0,160);
   // Both RPCs scope their own reads to the active session. Keep the profile
   // check on the critical path, but do not serialize three independent reads.
   const summary=followUpSummary();
   const [,{data,error}]=await Promise.all([
    requireProfile(),supabase.rpc('atlas_roster',{p_group:scope,p_page:page,p_search:query})
   ]);
   if(error||!data)throw Error('Chargement des prospects impossible.');
   return <><Suspense fallback={null}><FollowUp summary={summary}/></Suspense><Prospection leads={data.items} scope={scope} page={data.page} counts={data.counts} due={data.due} today={paris()} query={query}/></>;
  }
  const profil=await requireProfile(); const estAdmin=hasPermission(profil,'administration'); const db=supabase;
  if(filtres.vue==='suivi')return <FollowUp status={filtres.status} page={filtres.page}/>;
  const cleTri:CleTri=(filtres.tri??"action") in TRIS?(filtres.tri as CleTri)??"action":"action"; const tri=TRIS[cleTri]; const page=Math.max(1,Number(filtres.page??1)||1);
  let requete=db.from("prospects").select("id, ref, raison_sociale, nom, prenom, mail, tel_mobile, tel_fixe, siren, stage, next_action, next_action_date, notes, last_action_at, assigned_to, source_id, date_fin_contrat, legacy_sheet",{count:"exact"}).is("deleted_at",null).is("became_client_at",null);
  if(!voitTout(profil) && !peutGerer(profil)) requete=requete.eq("assigned_to",profil.id);
  if(filtres.etape) requete=requete.eq("stage",filtres.etape); else if(filtres.categorie){const etapes=PROSPECTION_STAGES.filter(s=>s.category===filtres.categorie).map(s=>s.label);if(etapes.length)requete=requete.in("stage",etapes);}
  if(estAdmin&&filtres.commercial){if(filtres.commercial==="reservoir")requete=requete.is("assigned_to",null);else requete=requete.eq("assigned_to",filtres.commercial);} if(filtres.source)requete=requete.eq("source_id",filtres.source); if(filtres.historique)requete=requete.eq("legacy_sheet",filtres.historique);
  const q=(filtres.q??"").trim(); if(q){
    // `or()` reçoit la syntaxe PostgREST brute : neutraliser ses séparateurs
    // évite qu'une recherche contenant une virgule ou des parenthèses casse la requête.
    const mot=q.replace(/[,%()]/g," ").replace(/\s+/g," ").trim();
    const chiffres=normalizeDigits(q);
    const motifs=[
      "ref","raison_sociale","nom","prenom","mail","tel_mobile","tel_fixe",
      "siren","naf","code_postal","segment","pdl","pce","puissance",
      "option_tarifaire","fournisseur_electricite","fournisseur_gaz","stage",
      "next_action","notes","ko_reason","legacy_sheet","legacy_stage",
    ].map(champ=>`${champ}.ilike.%${mot}%`);
    if(chiffres)motifs.push(`siren_norm.like.%${chiffres}%`,`mobile_norm.like.%${chiffres}%`,`pdl_norm.like.%${chiffres}%`,`pce_norm.like.%${chiffres}%`);
    if(/^\d+(?:[.,]\d+)?$/.test(q)){
      const nombre=q.replace(",",".");
      motifs.push(`score.eq.${nombre}`,`score_ellipro.eq.${nombre}`,`nb_sites.eq.${nombre}`,`car_electricite.eq.${nombre}`,`car_gaz.eq.${nombre}`);
    }
    if(/^\d{4}-\d{2}-\d{2}$/.test(q))motifs.push(`date_fin_contrat.eq.${q}`,`next_action_date.eq.${q}`);
    requete=requete.or(motifs.join(","));
  }
  const debut=(page-1)*PAR_PAGE;
  const [{data,count,error},{data:profils},sources,etapes]=await Promise.all([requete.order(tri.colonne,{ascending:tri.croissant,nullsFirst:false}).order("id").range(debut,debut+PAR_PAGE-1),estAdmin?supabase.from("profiles").select("id, full_name").order("full_name"):Promise.resolve({data:[] as Pick<Profile,"id"|"full_name">[]}),chargerSources(),chargerEtapesProspect()]);
  const autorisees=new Set<string>(PROSPECTION_STAGES.map(s=>s.label)); const vuesRapides=etapes.filter(s=>s.quick_filter&&autorisees.has(s.label)).map(s=>s.label);
  const nomParCommercial=new Map((profils??[]).map(p=>[p.id,p.full_name])); const nomParSource=new Map(sources.map(s=>[s.id,s.name]));
  const lignes:LigneProspect[]=((data??[]) as Prospect[]).map(p=>({...p,commercial:p.assigned_to?(nomParCommercial.get(p.assigned_to)??"—"):null,source:p.source_id?(nomParSource.get(p.source_id)??null):null}));
  const total=count??0; const nbPages=Math.max(1,Math.ceil(total/PAR_PAGE)); const vuePreferee=(await cookies()).get("prospection_vue")?.value; const kanban=filtres.vue!==undefined?filtres.vue==="kanban":vuePreferee==="kanban";
  function lienVue(vue:"liste"|"kanban"){const p=new URLSearchParams(Object.entries(filtres).filter(([,v])=>v) as [string,string][]);p.set("vue",vue);p.delete("page");return `/prospection?${p.toString()}`;} function lienTri(cle:CleTri){const p=new URLSearchParams(Object.entries(filtres).filter(([,v])=>v) as [string,string][]);p.set("tri",cle);p.delete("page");return `/prospection?${p.toString()}`;} function lienPage(n:number){const p=new URLSearchParams(Object.entries(filtres).filter(([,v])=>v) as [string,string][]);p.set("page",String(n));return `/prospection?${p.toString()}`;}
  return (
    <main className="mx-auto w-full max-w-[1760px] px-4 py-6 sm:px-6 lg:px-7 lg:py-8">
      <MemoVue vue={kanban ? "kanban" : "liste"} />
      <WorkspaceHeader title="Prospection" description="Suivez vos prospects et organisez vos prochaines actions."
        actions={<Link prefetch={false} href="/prospection/nouveau" className="crm-action crm-action-primary"><Plus size={17} aria-hidden />Nouveau prospect</Link>}
      />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-navy-200 px-4 py-3">
          <h2 className="font-display text-[15px] font-semibold text-navy-900">
            {error ? "Prospects" : <><span className="tabular">{fmtNombre(total)}</span> prospect{total === 1 ? "" : "s"}</>}
          </h2>
          <nav aria-label="Affichage des prospects" className="crm-view-switch inline-flex gap-0.5 rounded-lg p-0.5">
            <Link prefetch={false} href={lienVue("liste")} aria-current={!kanban ? "true" : undefined} className="crm-view-option"><List size={15} aria-hidden />Liste</Link>
            <Link prefetch={false} href={lienVue("kanban")} aria-current={kanban ? "true" : undefined} className="crm-view-option"><Columns3 size={15} aria-hidden />Kanban</Link>
          </nav>
        </div>
        <Filtres commerciaux={(profils ?? []).map((p) => ({ value: p.id, label: p.full_name }))}
          sources={sources.filter((s) => s.is_active).map((s) => ({ value: s.id, label: s.name }))}
          vuesRapides={vuesRapides} peutPersonnaliser={peutGerer(profil)}
        />
        {kanban && !error ? (
          <div className="border-t border-navy-200 p-3 sm:p-4"><KanbanProspection lignes={lignes} afficherCommercial={estAdmin} etapes={PROSPECTION_STAGES} /></div>
        ) : (
          <ListeProspects key={JSON.stringify(filtres)} lignes={lignes} afficherCommercial={estAdmin} peutSupprimer={peutSupprimer(profil)}
            etapes={PROSPECTION_STAGES} triLiens={{ societe: lienTri("societe"), etape: lienTri("etape"), relance: lienTri("relance"), action: lienTri("action") }}
            triActif={cleTri} triCroissant={tri.croissant} messageErreur={error?.message}
          />
        )}
        {!error && nbPages > 1 && (
          <nav aria-label="Pagination des prospects" className="flex flex-wrap items-center justify-between gap-2 border-t border-navy-200 px-4 py-3 text-sm">
            <span className="tabular text-grey-brand">Page {fmtNombre(page)} sur {fmtNombre(nbPages)}</span>
            <div className="flex gap-1">
              {page > 1 && <Link prefetch={false} href={lienPage(page - 1)} className="crm-action crm-action-secondary"><ChevronLeft size={16} aria-hidden />Précédent</Link>}
              {page < nbPages && <Link prefetch={false} href={lienPage(page + 1)} className="crm-action crm-action-secondary">Suivant<ChevronRight size={16} aria-hidden /></Link>}
            </div>
          </nav>
        )}
      </Card>
    </main>
  );
}
