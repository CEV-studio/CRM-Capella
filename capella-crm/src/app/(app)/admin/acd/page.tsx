import {AdvQueue} from '@/components/atlas/adv-queue';
import Link from "next/link";
import { requireAdv } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fmtDateHeure } from "@/lib/format";
import { ProspectFichePopup } from "@/components/prospect-fiche-popup";
import { AcdRequestStatus } from "@/components/acd-request-status";

export const dynamic="force-dynamic";
type RequestRow={id:string;prospect_id:string;requested_by:string|null;status:string;raison_sociale:string;siren:string;siret:string;company_address:string;company_postal_code:string;company_city:string;signatory_first_name:string;signatory_last_name:string;signatory_email:string;signatory_phone:string;signatory_capacity:string;signatory_role:string;notes:string|null;submitted_at:string};
type MeterRow={id:string;request_id:string;energy_type:string;identifier:string;contract_expiry:string;address:string;postal_code:string;city:string;position:number};

export default async function AcdATraiterPage({searchParams}:{searchParams:Promise<{fiche?:string;vue?:string;q?:string}>}){
  const params=await searchParams;
  await requireAdv();
  if(!params.fiche&&params.vue!=='detail')return <AdvQueue vue="acd" query={params.q}/>;
  const supabase=await createClient();const db=supabase;
  const acds=db.from("acd_requests").select("*").order("submitted_at",{ascending:false});
  const metersQuery=db.from("acd_request_meters").select("*").order("position");
  const [{data:requests,error},{data:meters},{data:profiles},{data:legacy}]=await Promise.all([
    params.fiche?acds.eq("id",params.fiche):acds,
    params.fiche?metersQuery.eq("request_id",params.fiche):metersQuery,
    supabase.rpc("adv_directory"),
    supabase.from("prospects").select("id, raison_sociale, ref, assigned_to").eq("stage","Demande ACD").is("deleted_at",null),
  ]);
  const {data:partnerDossiers}=await supabase.from("partner_dossiers").select("id,acd_request_id");
  const partnerMap=new Map((partnerDossiers??[]).map(d=>[d.acd_request_id,d.id]));
  const allRows=(requests??[]) as RequestRow[];const rows=params.fiche?allRows.filter(r=>r.id===params.fiche):allRows;const meterRows=(meters??[]) as MeterRow[];const names=new Map<string,string>((profiles??[]).map((p:{id:string;full_name:string})=>[p.id,p.full_name]));const requestedProspects=new Set(allRows.map(r=>r.prospect_id));const incomplete=params.fiche?[]:(legacy??[]).filter(p=>!requestedProspects.has(p.id));
  return <main className="mx-auto w-full max-w-7xl px-6 py-8">
    <h1 className="font-display text-2xl font-bold text-navy-800">Demandes d&apos;ACD</h1>
    <p className="my-2 text-sm">L’envoi au client et la signature se font dans le CRM externe. Le changement de statut met uniquement à jour le suivi dans Atlas.</p>
    {error?<div className="mt-6 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">Impossible de charger les demandes : {error.message}</div>:null}
    {incomplete.length?<section className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4"><h2 className="text-sm font-bold text-amber-900">Anciennes demandes à compléter</h2><div className="mt-3 flex flex-wrap gap-2">{incomplete.map(p=><ProspectFichePopup key={p.id} prospectId={p.id} prospectLabel={p.raison_sociale||p.ref||"Prospect"} className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-amber-900">{p.raison_sociale||p.ref||"Prospect"} · {p.assigned_to?names.get(p.assigned_to)||"Commercial inconnu":"Sans attribution"}</ProspectFichePopup>)}</div></section>:null}
    <div className="mt-6 space-y-4">{rows.length===0?<div className="rounded-xl border border-navy-100 bg-white p-5 text-sm text-grey-brand">Aucune nouvelle demande à traiter.</div>:rows.map(row=>{const requestMeters=meterRows.filter(m=>m.request_id===row.id);return <article key={row.id} className={`rounded-2xl border bg-white p-5 shadow-[var(--crm-shadow-sm)] ${["terminee","annulee"].includes(row.status)?"border-navy-100 opacity-75":"border-star-200"}`}>
      <div className="flex flex-wrap items-start justify-between gap-4"><div><Link href={`/adv/${row.prospect_id}?vue=contact`} className="font-display text-lg font-bold text-navy-900 hover:text-sky-capella-700">{row.raison_sociale}</Link><div className="mt-1 text-xs text-grey-brand">Demandée par {row.requested_by?names.get(row.requested_by)||"Commercial inconnu":"Compte supprimé"} · {fmtDateHeure(row.submitted_at)}</div></div><AcdRequestStatus requestId={row.id} initial={row.status}/></div>
      <Link href={`/adv/${row.prospect_id}?vue=contact`} className="mr-4 text-sm font-semibold underline">Pièces et coordonnées</Link>
      {row.status!=="annulee"&&<a href={`/api/acd/${row.prospect_id}/telecharger?demande=${row.id}`} target="_blank" rel="noopener noreferrer" className="mt-3 mr-4 inline-block text-sm font-semibold underline">Télécharger l’ACD</a>}
      {partnerMap.has(row.id)?<Link href={`/adv/apporteurs/dossiers/${partnerMap.get(row.id)}?onglet=documents`} className="mt-3 inline-block text-sm font-semibold text-sky-capella-700 underline">Ouvrir le dossier apporteur et ses factures</Link>:null}
      <div className="mt-4 grid gap-4 md:grid-cols-2"><div className="rounded-xl bg-navy-50/60 p-4"><h3 className="text-xs font-bold uppercase tracking-wide text-navy-500">Entreprise</h3><dl className="mt-2 grid grid-cols-[100px_1fr] gap-x-3 gap-y-1.5 text-sm"><dt className="text-grey-brand">SIREN</dt><dd className="font-semibold text-navy-900">{row.siren}</dd><dt className="text-grey-brand">SIRET</dt><dd className="font-semibold text-navy-900">{row.siret}</dd><dt className="text-grey-brand">Siège</dt><dd className="font-semibold text-navy-900">{row.company_address}, {row.company_postal_code} {row.company_city}</dd></dl></div><div className="rounded-xl bg-navy-50/60 p-4"><h3 className="text-xs font-bold uppercase tracking-wide text-navy-500">Signataire</h3><div className="mt-2 text-sm font-semibold text-navy-900">{row.signatory_first_name} {row.signatory_last_name}</div><div className="text-xs text-grey-brand">{row.signatory_role} · {row.signatory_capacity==="representant_legal"?"Représentant légal":"Mandataire"}</div><div className="mt-1 text-xs text-grey-brand">{row.signatory_email} · {row.signatory_phone}</div></div></div>
      <div className="mt-4 overflow-x-auto rounded-xl border border-navy-100"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-navy-50 text-xs uppercase tracking-wide text-grey-brand"><tr><th className="px-3 py-2.5">Énergie</th><th className="px-3 py-2.5">PDL / PCE</th><th className="px-3 py-2.5">Échéance</th><th className="px-3 py-2.5">Adresse</th></tr></thead><tbody className="divide-y divide-navy-100">{requestMeters.map(m=><tr key={m.id}><td className="px-3 py-3 font-semibold text-navy-800">{m.energy_type==="electricite"?"Électricité":"Gaz"}</td><td className="px-3 py-3 font-mono text-xs text-navy-800">{m.identifier}</td><td className="px-3 py-3 text-navy-800">{new Intl.DateTimeFormat("fr-FR").format(new Date(`${m.contract_expiry}T12:00:00`))}</td><td className="px-3 py-3 text-grey-brand">{m.address}, {m.postal_code} {m.city}</td></tr>)}</tbody></table></div>
      {row.notes?<div className="mt-4 rounded-xl border border-star-200 bg-star-50 px-4 py-3 text-sm text-navy-800"><span className="font-bold">Note : </span>{row.notes}</div>:null}
    </article>})}</div>
  </main>
}
