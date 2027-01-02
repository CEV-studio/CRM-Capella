import {hasPermission} from '@/lib/permissions';
import Link from 'next/link';
import {partnerContext} from '@/lib/partners/server';
import {acdLabels,acdStatusColor,type Dossier,type Quote} from '@/lib/partners/types';
import {fmtDate} from '@/lib/format';
function quoteStatusClass(status:string){
 const value=status.toLowerCase();
 if(value.includes('sign')||value.includes('valid'))return 'bg-emerald-100 text-emerald-800';
 if(value==='ko'||value.includes('annul')||value.includes('refus'))return 'bg-rose-100 text-rose-800';
 if(value.includes('comparatif')||value.includes('cours'))return 'bg-sky-capella-100 text-sky-capella-800';
 if(value.includes('demande')||value.includes('attente'))return 'bg-amber-100 text-amber-800';
 return 'bg-navy-50 text-navy-700';
}
export type PartnerSearch={q?:string;page?:string;vue?:string};
export async function PartnerList({mode,search,base='/partenaires'}:{mode:'opportunites'|'portefeuille'|'cotations';search:PartnerSearch;base?:string}){
 const {db,profile}=await partnerContext();const personal=base==='/partenaires';const page=Math.max(1,Math.min(10000,Number(search.page)||1));const size=25;
 const q=(search.q??'').replace(/[%_,().]/g,' ').trim().slice(0,100);
 const url=(p:number)=>`${base}/${mode}?${new URLSearchParams({q:search.q??'',page:String(p),vue:personal?'personnel':'traitement'})}`;
 const title={opportunites:'Opportunités',cotations:'Demandes de cotation',portefeuille:'Portefeuille clients'}[mode];
 if(mode==='cotations'){
  let query=db.from('partner_quotes').select('id,dossier_id,created_at,start_date,end_date,quote_date,meters,status,dossier:partner_dossiers!inner(id,company_name,siret,owner_id)',{count:'exact'}).order('created_at',{ascending:false}).order('id');
  if(personal)query=query.eq('dossier.owner_id',profile.id);
  if(q)query=query.or(`company_name.ilike.%${q}%,siret.ilike.%${q}%`,{referencedTable:'dossier'});
  type RequestRow=Pick<Quote,'id'|'dossier_id'|'created_at'|'start_date'|'end_date'|'quote_date'|'meters'|'status'>&{
   dossier:Pick<Dossier,'id'|'company_name'|'siret'|'owner_id'>;
  };
  const {data:requests,error,count}=await query.range((page-1)*size,page*size-1).overrideTypes<RequestRow[],{merge:false}>();
  return <main className="mx-auto max-w-7xl space-y-6 px-6 py-8">
   <header><h1 className="text-2xl font-bold text-navy-900">{title}</h1></header>
   <form className="flex gap-2"><input type="hidden" name="vue" value={personal?"personnel":"traitement"}/><input name="q" type="search" defaultValue={search.q} placeholder="Raison sociale ou SIRET" aria-label="Rechercher" className="w-full rounded-lg border border-navy-200 bg-white px-3 py-2"/><button className="rounded-lg bg-navy-800 px-4 text-white">Rechercher</button></form>
   {error?<p role="alert" className="rounded-lg bg-red-50 p-4 text-red-800">Impossible de charger les demandes de cotation.</p>:null}
   <div className="overflow-x-auto rounded-xl border border-navy-100 bg-white"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-navy-800 text-white"><tr><th className="p-4">Demande reçue</th><th className="p-4">Entreprise</th><th className="p-4">Période demandée</th><th className="p-4">Cotation souhaitée</th><th className="p-4">Compteurs</th><th className="p-4">Statut</th><th className="p-4">Suivi</th></tr></thead><tbody className="divide-y divide-navy-100">{(requests??[]).map((request)=><tr key={request.id}><td className="p-4 whitespace-nowrap">{fmtDate(request.created_at)}</td><td className="p-4"><Link className="font-semibold text-sky-capella-700" href={`${base}/dossiers/${request.dossier.id}?onglet=cotations`}>{request.dossier.company_name}</Link><div className="text-xs text-grey-brand">{request.dossier.siret}</div></td><td className="p-4 whitespace-nowrap">{fmtDate(request.start_date)} → {fmtDate(request.end_date)}</td><td className="p-4 whitespace-nowrap">{fmtDate(request.quote_date)}</td><td className="p-4">{(request.meters??[]).map((meter)=><div key={meter.identifier} className="text-xs">{meter.energy_type==='gaz'?'PCE':'PDL'} {meter.identifier}</div>)}</td><td className="p-4"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${quoteStatusClass(request.status)}`}>{request.status}</span></td><td className="p-4"><Link className="whitespace-nowrap text-sky-capella-700 underline" href={`${base}/dossiers/${request.dossier.id}?onglet=cotations`}>Voir le suivi</Link></td></tr>)}</tbody></table>
   {!requests?.length&&!error?<div className="p-8 text-center"><p className="font-semibold text-navy-800">Aucune demande de cotation pour le moment.</p><Link href={`${base}/portefeuille`} className="mt-4 inline-flex rounded-lg bg-navy-800 px-4 py-2 text-sm font-semibold text-white">Ouvrir mon portefeuille clients</Link></div>:null}</div>
   <div className="flex justify-between text-sm">{page>1?<Link href={url(page-1)}>← Précédent</Link>:<span/>}<span>Page {page} · {count??0} demande(s)</span>{page*size<(count??0)?<Link href={url(page+1)}>Suivant →</Link>:<span/>}</div>
  </main>;
 }
 let query=db.from('partner_dossiers').select('id,created_at,company_name,siret,details,acd_status',{count:'exact'}).order('created_at',{ascending:false}).order('id');
 if(mode==='opportunites')query=query.in('acd_status',personal?['archivee','en_preparation','envoyee']:['en_preparation','envoyee']);
 if(mode==='portefeuille')query=query.eq('acd_status','signee');
 if(personal)query=query.eq('owner_id',profile.id);
 if(q)query=query.or(`company_name.ilike.%${q}%,siret.ilike.%${q}%`);
 const {data:rows,error,count}=await query.range((page-1)*size,page*size-1);
 const ids=(rows??[]).map((d)=>d.id);
 const {data:quotes,error:quoteError}=mode==='portefeuille'&&ids.length?await db.from('partner_quotes').select('id,dossier_id,status,start_date,end_date').in('dossier_id',ids).order('created_at',{ascending:false}).order('id'):{data:[],error:null};
 const byDossier=new Map<string,Pick<Quote,'id'|'dossier_id'|'status'|'start_date'|'end_date'>[]>();
 for(const quote of quotes??[]){
  const group=byDossier.get(quote.dossier_id)??[];
  group.push(quote);
  byDossier.set(quote.dossier_id,group);
 }
 return <main className="mx-auto max-w-7xl space-y-6 px-6 py-8"><div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold text-navy-900">{title}</h1></div>{hasPermission(profile,'apporteur')&&base==='/partenaires'?<Link className="rounded-lg bg-star-500 px-4 py-2 text-sm font-semibold text-white" href={`${base}/opportunites/nouvelle`}>+ Nouvelle opportunité</Link>:null}</div><form className="flex gap-2"><input type="hidden" name="vue" value={personal?"personnel":"traitement"}/><input name="q" type="search" defaultValue={search.q} placeholder="Raison sociale ou SIRET" aria-label="Rechercher" className="w-full rounded-lg border border-navy-200 bg-white px-3 py-2"/><button className="rounded-lg bg-navy-800 px-4 text-white">Rechercher</button></form>{error||quoteError?<p role="alert" className="rounded-lg bg-red-50 p-4 text-red-800">Impossible de charger le parcours apporteur. Vérifiez que la migration de base a été appliquée.</p>:null}<div className="overflow-x-auto rounded-xl border border-navy-100 bg-white"><table className="w-full text-left text-sm"><thead className="border-b border-navy-200 bg-navy-50"><tr><th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-navy-600">Ajout</th><th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-navy-600">Raison sociale / SIRET</th><th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-navy-600">Énergie · Compteurs</th><th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-navy-600">Statut / Contrat</th><th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-navy-600">Action</th></tr></thead><tbody className="divide-y divide-navy-100">{(rows??[]).map((d)=>{const dq=byDossier.get(d.id)??[];return <tr key={d.id}><td className="p-4">{fmtDate(d.created_at)}</td><td className="p-4"><Link className="font-semibold text-sky-capella-700" href={`${base}/dossiers/${d.id}`}>{d.company_name}</Link><div className="text-xs text-grey-brand">{d.siret}</div></td><td className="p-4">{(d.details.meters??[]).map((m,i:number)=><div key={i}><Link href={`${base}/dossiers/${d.id}?onglet=contrats&compteur=${m.identifier}`} className="underline">{m.energy_type==='gaz'?'Gaz · PCE':'Élec · PDL'} {m.identifier}</Link></div>)}</td><td className="p-4"><span className={`rounded-full px-2 py-1 text-xs ${acdStatusColor[d.acd_status as string] ?? 'bg-navy-50 text-navy-700'}`}>{acdLabels[d.acd_status as keyof typeof acdLabels] ?? d.acd_status}</span>{dq.map((c)=><div key={c.id} className="mt-2 text-xs">{c.status} · {fmtDate(c.start_date)} → {fmtDate(c.end_date)}</div>)}</td><td className="p-4"><Link className="text-sky-capella-700 underline" href={`${base}/dossiers/${d.id}?onglet=informations`}>{d.acd_status==='archivee'?'Demander l’ACD':'Ouvrir'}</Link></td></tr>;})}</tbody></table>{!rows?.length&&!error?<p className="p-8 text-center text-grey-brand">Aucun dossier pour le moment.</p>:null}</div><div className="flex justify-between text-sm">{page>1?<Link href={url(page-1)}>← Précédent</Link>:<span/>}<span>Page {page} · {count??0} dossier(s)</span>{page*size<(count??0)?<Link href={url(page+1)}>Suivant →</Link>:<span/>}</div></main>;
}
