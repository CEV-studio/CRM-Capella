import {SalesPage} from '@/components/atlas/sales-page';
import { PipelineTabs } from '@/components/pipeline-tabs';
import { hasPermission } from '@/lib/permissions';
import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { KpiTile } from "@/components/ui";
import { AFFAIRE_STAGES, stageColor } from "@/lib/domain/stages";
import { fmtEuros } from "@/lib/format";
import { Carte, type CarteAffaire } from "./carte";
import { chargerApporteurs } from "@/lib/referentiels";
import type { Affaire } from "@/lib/domain/database.types";

export const metadata={title:"Demandes de cotation — Capella CRM"};
export const dynamic="force-dynamic";
const ETAPES_COMMERCIALES=AFFAIRE_STAGES.filter(s=>s.label!=="Signé");

export default async function ConversionPage({searchParams}:{searchParams:Promise<{vue?:string;etape?:string}>}){
 const params=await searchParams;

 if(params.vue==='detail')return <FullView/>;
 return <SalesPage section="conversion" vue={params.vue} group={Number(params.etape)}/>;
}
async function FullView(){
 const profil=await requireProfile();
 const supabase=await createClient();
 const affairesBrutes:Affaire[]=[];
 const apporteurs=await chargerApporteurs();
 let error=null;
 for(let offset=0;;offset+=500){
  const result=await supabase.from("affaires").select("id, ref, commercial_id, apporteur_id, raison_sociale, type_energie, stage, date_signature, date_relance, commission").is("deleted_at",null).eq("commercial_id",profil.id).order("date_entree",{ascending:false}).order("id").range(offset,offset+499);
  if(result.error){error=result.error;break;}
  affairesBrutes.push(...result.data as Affaire[]);
  if(result.data.length<500)break;
 }
 const nomApporteur=new Map(apporteurs.map(a=>[a.id,a.name]));
 const affaires:CarteAffaire[]=((affairesBrutes??[]) as Affaire[]).map(a=>({...a,commercial:profil.full_name,apporteur:a.apporteur_id?(nomApporteur.get(a.apporteur_id)??null):null}));
 const parEtape=new Map<string,CarteAffaire[]>(ETAPES_COMMERCIALES.map(s=>[s.label,[]]));
 const validesAdv:CarteAffaire[]=[];
 for(const a of affaires){if(a.stage==="Signé")validesAdv.push(a);else parEtape.get(a.stage)?.push(a);}
 const globalValide=validesAdv.reduce((s,a)=>s+Number(a.commission??0),0);
 const maCommission=globalValide*Number(profil.commission_rate??0);
 const enCours=affaires.filter(a=>a.stage!=="Signé"&&a.stage!=="KO");
 const taux=affaires.length?validesAdv.length/affaires.length:0;

 return <main className="w-full px-6 py-8">
  <header className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><h1 className="font-display text-2xl font-bold text-navy-800">Pipeline commercial</h1></div><Link href="/prospection" className="text-sm font-semibold text-star-700">Prospection →</Link></header><PipelineTabs active="affaires"/>
  <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><KpiTile label="Validés ADV" value={String(validesAdv.length)}/>{hasPermission(profil,'administration') && <KpiTile label="Ma commission validée" value={fmtEuros(maCommission)} hint={`Taux ${(Number(profil.commission_rate)*100).toFixed(0)} %`}/>}<KpiTile label="En cours" value={String(enCours.length)}/><KpiTile label="Taux de validation" value={`${(taux*100).toFixed(1).replace(".",",")} %`}/></div>
  {error?<p className="text-sm text-red-700">Lecture impossible : {error.message}</p>:null}
  <div className="scroll-slim overflow-x-auto pb-3"><div className="flex min-w-max gap-4">
   {ETAPES_COMMERCIALES.map(etape=>{const cartes=parEtape.get(etape.label)??[];return <section key={etape.label} className="w-64 shrink-0"><header className="flex items-center justify-between rounded-t-lg px-3 py-2" style={{backgroundColor:stageColor(etape.label,"affaire")}}><h2 className="text-sm font-semibold text-navy-800">{etape.label}</h2><span className="tabular rounded-full bg-white/70 px-2 py-0.5 text-xs font-bold text-navy-800">{cartes.length}</span></header><ul className="min-h-24 space-y-2 rounded-b-lg border border-navy-100 bg-navy-50 p-2">{cartes.length===0?<li className="px-2 py-6 text-center text-xs text-grey-brand">Aucune cotation</li>:cartes.map(a=><Carte key={a.id} a={hasPermission(profil,'administration') ? a : {...a,commission:0}} afficherCommercial={false} commissionRate={hasPermission(profil,'administration') ? Number(profil.commission_rate) : 0}/>)}</ul></section>;})}
   <section className="w-64 shrink-0"><header className="flex items-center justify-between rounded-t-lg bg-green-100 px-3 py-2"><h2 className="text-sm font-semibold text-green-900">Validé ADV</h2><span className="tabular rounded-full bg-white/70 px-2 py-0.5 text-xs font-bold text-green-900">{validesAdv.length}</span></header><ul className="min-h-24 space-y-2 rounded-b-lg border border-green-100 bg-green-50 p-2">{validesAdv.length===0?<li className="px-2 py-6 text-center text-xs text-grey-brand">Aucun dossier validé</li>:validesAdv.map(a=><Carte key={a.id} a={hasPermission(profil,'administration') ? a : {...a,commission:0}} afficherCommercial={false} commissionRate={hasPermission(profil,'administration') ? Number(profil.commission_rate) : 0}/>)}</ul></section>
  </div></div>
 </main>;
}
