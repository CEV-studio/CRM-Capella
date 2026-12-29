import {SupplierTracking} from '@/components/atlas/supplier-tracking';
import {QuoteRecap} from '@/components/atlas/quote-recap';
import {quoteLabels,quoteStep,quoteHref,quoteTabs} from '@/lib/domain/supplier-quote';
import {ComparisonUpload} from '@/components/atlas/comparison-upload';
import {requireAdv} from '@/lib/auth';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { PiecesJointes } from '@/components/pieces-jointes';
import type { PieceJointe } from '@/lib/domain/database.types';

/** Operational detail without sales, assignment or administration controls. */
export async function AdvRecord({id,scope}:{id:string;scope:'prospect'|'affaire'}){
 await requireAdv();
 const db=await createClient();
 const {data:record}=await db.from(scope==='prospect'?'prospects':'affaires').select('*').eq('id',id).is('deleted_at',null).maybeSingle();
 if(!record)notFound();
 const row=record as Record<string,unknown>;
 const prospectId=scope==='prospect'?id:row.prospect_id as string|null;
 const filter=scope==='prospect'?`prospect_id.eq.${id}`:prospectId?`affaire_id.eq.${id},prospect_id.eq.${prospectId}`:`affaire_id.eq.${id}`;
 const pricing=scope==='affaire'&&['Demande de cotation','Comparatif','RDV'].includes(String(row.stage));
 const [{data:pieces},{data:meters},{data:dossier},{data:contacts},{data:contracts},{data:acd},people,quote,followup,lead]=await Promise.all([
  db.from('pieces_jointes').select('*').or(filter).order('created_at'),
  prospectId?db.from('prospect_compteurs').select('*').eq('prospect_id',prospectId):Promise.resolve({data:[]}),
  prospectId?db.from('partner_dossiers').select('id,terrain_at').eq('prospect_id',prospectId).maybeSingle():Promise.resolve({data:null}),
  prospectId?db.from('prospect_contacts').select('*').eq('prospect_id',prospectId):Promise.resolve({data:[]}),
  typeof row.entreprise_id==='string'?db.from('contrats_energie').select('*').eq('entreprise_id',row.entreprise_id).is('archived_at',null):Promise.resolve({data:[]}),
  prospectId?db.from('acd_requests').select('id,siret,signatory_first_name,signatory_last_name,signatory_email,signatory_phone,signatory_role,company_address,company_postal_code,company_city,status').eq('prospect_id',prospectId).order('submitted_at',{ascending:false}).limit(1).maybeSingle():Promise.resolve({data:null}),
  db.rpc('adv_directory'),
  scope==='affaire'?db.from('partner_quotes').select('quote_date,start_date,end_date,meters,comment,is_regie,offer_market,offer_other').eq('affaire_id',id).maybeSingle():Promise.resolve({data:null,error:null}),
  pricing?db.from('atlas_quote_followup').select('state,revision,changed_at').eq('affaire_id',id).maybeSingle():Promise.resolve({data:null,error:null}),
  pricing&&prospectId?db.from('prospects').select('puissance,option_tarifaire,fournisseur_electricite,fournisseur_gaz,date_fin_contrat,car_electricite,car_gaz').eq('id',prospectId).is('deleted_at',null).maybeSingle():Promise.resolve({data:null,error:null}),
 ]);
 const fields:Record<string,string>={ref:'Référence',siret:'SIRET',stage:'Statut',siren:'SIREN',nom:'Nom',prenom:'Prénom',mail:'Email',telephone:'Téléphone',tel_mobile:'Mobile',tel_fixe:'Téléphone fixe',adresse_entreprise:'Adresse',adresse_conso:'Adresse de consommation',code_postal:'Code postal',ville:'Ville',pdl:'PDL',pce:'PCE',pdl_elec:'PDL',pce_gaz:'PCE',fournisseur:'Fournisseur',fournisseur_electricite:'Fournisseur électricité',fournisseur_gaz:'Fournisseur gaz',date_fin_contrat:'Fin de contrat',date_debut:'Début de contrat',date_echeance:'Échéance',date_signature:'Signature',date_relance:'Relance',commission:'Commission',notes:'Notes'};
 if(acd){
   row.siret=acd.siret;
   row.nom ||= acd.signatory_last_name;
   row.prenom ||= acd.signatory_first_name;
   row.mail ||= acd.signatory_email;
   row.telephone ||= acd.signatory_phone;
 }
 const owner=people.data?.find(p=>p.id===(row.commercial_id||row.assigned_to))?.full_name||'';
 const request=quote.data;
 const docs=(pieces??[]) as PieceJointe[];
 const currentPdf=[...docs].reverse().find(p=>p.type==='Offre'&&p.affaire_id===id);
 const status=quoteStep(currentPdf,followup.data);
 const recap:[string,string][]=[];
 if(pricing){
  const show=(v:unknown)=>typeof v==='string'||typeof v==='number'?String(v).trim():'';
  const date=(v:unknown)=>show(v).slice(0,10).split('-').reverse().join('/');
  const add=(label:string,value:unknown)=>recap.push([label,show(value)]);
  const active=(meters||[]).filter(m=>!m.archived_at);
  const energy=lead.data;
  add('Entreprise',row.raison_sociale);
  add('SIRET',acd?.siret||active.find(m=>m.siret)?.siret);
  add('Siège',[acd?.company_address,acd?.company_postal_code,acd?.company_city].filter(Boolean).join(' '));
  add('Signataire',[acd?.signatory_first_name||row.prenom,acd?.signatory_last_name||row.nom,acd?.signatory_role].filter(Boolean).join(' '));
  add('Téléphone',acd?.signatory_phone||row.telephone);
  add('E-mail',acd?.signatory_email||row.mail);
  add('Énergie',row.type_energie);
  const chosen=request?.meters?.length?request.meters.map(m=>m.identifier):
   [row.pdl_elec,row.pce_gaz].flatMap(v=>show(v).split(/[,;]+/).map(x=>x.trim()).filter(Boolean));
  const points=[...new Set(chosen.length?chosen:active.map(m=>m.numero))];
  if(!points.length)add('PDL / PCE','');
  for(const key of points){
   const meter=active.find(m=>m.numero===key);
   const fromRequest=request?.meters?.find(m=>m.identifier===key);
   const gas=fromRequest?.energy_type==='gaz'||meter?.type_energie==='gaz'||show(row.pce_gaz).includes(key);
   add(gas?'PCE':'PDL',key);
   add('Site',[meter?.adresse,meter?.code_postal,meter?.ville].filter(Boolean).join(' ')||row.adresse_conso);
   add('Échéance actuelle',date(meter?.date_echeance||(points.length===1?energy?.date_fin_contrat:null)));
  }
  add('Fournisseur actuel',row.fournisseur||[energy?.fournisseur_electricite,energy?.fournisseur_gaz].filter(Boolean).join(' / '));
  if(row.pdl_elec||active.some(m=>m.type_energie==='electricite')){
   add('Puissance',energy?.puissance);
   add('Option tarifaire',energy?.option_tarifaire);
  }
  add('Consommation annuelle (MWh)',row.car_mwh??[energy?.car_electricite,energy?.car_gaz].filter(n=>n!=null).join(' / '));
  add('Début du nouveau contrat',date(request?.start_date||row.date_debut));
  add(request?.end_date?'Fin du nouveau contrat':'Échéance de l’affaire à confirmer',date(request?.end_date||row.date_echeance));
  add('Cotation souhaitée le',date(request?.quote_date));
  add('Options demandées',[request?.is_regie&&'Régie',request?.offer_market&&'Marché',request?.offer_other&&'Autre'].filter(Boolean).join(' · ')||(request?'Aucune option cochée':''));
  add('Commentaire de la demande',request?.comment);
  add('ACD',acd?.status==='terminee'?'Signature confirmée dans Atlas':'À vérifier');
  add('Factures jointes',docs.filter(p=>p.type==='Facture').length);
  delete fields.stage;
 }

 return <main className="mx-auto max-w-6xl space-y-6 px-6 py-8"><Link href={pricing?quoteHref(status):'/adv'} className="text-sm underline">← {pricing?quoteTabs.find(tab=>tab.step===status)?.title:'Dossiers ADV'}</Link><h1 className="text-2xl font-bold">{String(row.raison_sociale??row.ref??'Dossier')}</h1>{pricing&&
  <section className="space-y-3 rounded-xl border border-sky-capella-100 bg-white p-5">
   <h2 className="font-semibold">{followup.error||!pieces?'Suivi indisponible':quoteLabels[status]}</h2>
   <p>{[row.ref,owner,typeof row.created_at==='string'&&new Date(row.created_at).toLocaleDateString('fr-FR',{timeZone:'Europe/Paris'})].filter(Boolean).join(' · ')}</p>
   {(lead.error||quote.error||!pieces||!meters)&&<p role="alert">Certaines informations ne sont pas disponibles. Vérifiez la fiche avant la demande.</p>}
   {status==='waiting'&&followup.data&&<p>Envoi confirmé le {new Date(followup.data.changed_at).toLocaleString('fr-FR',{timeZone:'Europe/Paris',dateStyle:'short',timeStyle:'short'})}.</p>}
   {pieces&&!followup.error&&(status==='waiting'||status==='shared')&&<ComparisonUpload key={id} deal={id} company={String(row.raison_sociale||row.ref)} owner={owner} pdf={currentPdf}/>}
   <QuoteRecap entries={recap}/>
   <div className="flex flex-wrap gap-3">{docs.filter(p=>p.type!=='Offre').map(p=><a target="_blank" rel="noopener" className="text-sm underline" key={p.id} href={'/pieces/'+p.id}>{p.type} · {p.file_name}</a>)}</div>
   {status==='new'&&pieces&&!followup.error&&<p>Faites la demande sur la plateforme fournisseur, puis confirmez-la ci-dessous.</p>}
   {!currentPdf&&!followup.error&&pieces&&<SupplierTracking key={id+'-'+followup.data?.revision} id={id} tracking={followup.data}/>}
  </section>}<dl className="grid gap-4 rounded-xl bg-white p-5 sm:grid-cols-2">{Object.entries(fields).filter(([key])=>row[key]!==null&&row[key]!==undefined&&row[key]!=='').map(([key,label])=><div key={key}><dt className="text-xs text-grey-brand">{label}</dt><dd className="whitespace-pre-wrap text-sm">{String(row[key])}</dd></div>)}</dl>{dossier&&!dossier.terrain_at?<Link className="block underline" href={`/adv/apporteurs/dossiers/${dossier.id}`}>Dossier apporteur</Link>:null}{scope==='affaire'&&prospectId?<Link className="block underline" href={`/adv/${prospectId}?vue=contact`}>Informations et compteurs du client</Link>:null}{(meters??[]).length?<section className="rounded-xl bg-white p-5"><h2 className="font-bold">Compteurs</h2>{(meters??[]).map(m=><p key={m.id} className="mt-2 text-sm">{m.type_energie} · {m.numero}{m.siret?' · SIRET '+m.siret:''} · {m.adresse} {m.code_postal} {m.ville} · {m.date_echeance}</p>)}</section>:null}{(contacts??[]).length?<section className="rounded-xl bg-white p-5"><h2 className="font-bold">Contacts</h2>{(contacts??[]).map(c=><p key={c.id} className="mt-2 text-sm">{c.prenom} {c.nom} · {c.fonction} · {c.email} · {c.telephone}</p>)}</section>:null}{(contracts??[]).length?<section className="rounded-xl bg-white p-5"><h2 className="font-bold">Contrats d’énergie</h2>{(contracts??[]).map(c=><p key={c.id} className="mt-2 text-sm">{c.fournisseur} · {c.reference_contrat} · {c.date_debut} → {c.date_fin} · {c.prix} {c.unite_prix} · {c.consommation_mwh} MWh · {c.notes}</p>)}</section>:null}<PiecesJointes scope={scope} parentId={id} pieces={docs.filter(p=>scope==='prospect'?p.prospect_id===id:p.affaire_id===id)} heritees={docs.filter(p=>scope==='affaire'&&p.affaire_id!==id)}/></main>;
}
