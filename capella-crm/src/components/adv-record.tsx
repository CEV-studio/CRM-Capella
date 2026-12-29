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
 const [{data:pieces},{data:meters},{data:dossier},{data:contacts},{data:contracts},{data:acd},people,quote]=await Promise.all([
  db.from('pieces_jointes').select('*').or(filter).order('created_at'),
  prospectId?db.from('prospect_compteurs').select('*').eq('prospect_id',prospectId):Promise.resolve({data:[]}),
  prospectId?db.from('partner_dossiers').select('id,terrain_at').eq('prospect_id',prospectId).maybeSingle():Promise.resolve({data:null}),
  prospectId?db.from('prospect_contacts').select('*').eq('prospect_id',prospectId):Promise.resolve({data:[]}),
  typeof row.entreprise_id==='string'?db.from('contrats_energie').select('*').eq('entreprise_id',row.entreprise_id).is('archived_at',null):Promise.resolve({data:[]}),
  prospectId?db.from('acd_requests').select('siret,signatory_first_name,signatory_last_name,signatory_email,signatory_phone,status').eq('prospect_id',prospectId).order('submitted_at',{ascending:false}).limit(1).maybeSingle():Promise.resolve({data:null}),
  db.rpc('adv_directory'),
  scope==='affaire'?db.from('partner_quotes').select('quote_date,comment,is_regie,offer_market,offer_other').eq('affaire_id',id).maybeSingle():Promise.resolve({data:null,error:null}),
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
 const pricing=scope==='affaire'&&['Demande de cotation','Comparatif','RDV'].includes(String(row.stage));
 const requested=quote.data?.quote_date;
 const docs=(pieces??[]) as PieceJointe[];
 const currentPdf=[...docs].reverse().find(p=>p.type==='Offre'&&p.affaire_id===id);
 return <main className="mx-auto max-w-6xl space-y-6 px-6 py-8"><Link href={pricing?'/adv?vue=cotations':'/adv'} className="text-sm underline">← {pricing?'Demandes de cotation':'Dossiers ADV'}</Link><h1 className="text-2xl font-bold">{String(row.raison_sociale??row.ref??'Dossier')}</h1>{pricing&&
  <section className="space-y-3 rounded-xl border border-sky-capella-100 bg-white p-5">
   <h2 className="font-semibold">{currentPdf?'Comparatif transmis':'Demande de cotation à traiter'}</h2>
   <p>{[row.ref,owner,typeof row.created_at==='string'&&new Date(row.created_at).toLocaleDateString('fr-FR',{timeZone:'Europe/Paris'})].filter(Boolean).join(' · ')}</p>
   <p>ACD {acd?.status==='terminee'?'signée':'à vérifier'} · Cotation souhaitée {requested?'le '+requested.split('-').reverse().join('/'):'à préciser'}</p>
   {!row.date_debut&&<p>Début du contrat à confirmer avec le responsable du dossier.</p>}
   {quote.error&&<p role="alert">Détail de la demande indisponible.</p>}
   {quote.data&&<p>{[quote.data.is_regie&&'Régie',quote.data.offer_market&&'Marché',quote.data.offer_other&&'Autre',quote.data.comment].filter(Boolean).join(' · ')}</p>}
   <div className="flex flex-wrap gap-3">{docs.filter(p=>p.type!=='Offre').map(p=><a target="_blank" rel="noopener" className="text-sm underline" key={p.id} href={'/pieces/'+p.id}>{p.type} · {p.file_name}</a>)}</div>
   <p className="text-sm">Après traitement auprès du fournisseur, déposez le comparatif généré dans le CRM externe.</p>
   <ComparisonUpload key={id} deal={id} company={String(row.raison_sociale||row.ref)} owner={owner} pdf={currentPdf}/>
  </section>}<dl className="grid gap-4 rounded-xl bg-white p-5 sm:grid-cols-2">{Object.entries(fields).filter(([key])=>row[key]!==null&&row[key]!==undefined&&row[key]!=='').map(([key,label])=><div key={key}><dt className="text-xs text-grey-brand">{label}</dt><dd className="whitespace-pre-wrap text-sm">{String(row[key])}</dd></div>)}</dl>{dossier&&!dossier.terrain_at?<Link className="block underline" href={`/adv/apporteurs/dossiers/${dossier.id}`}>Dossier apporteur</Link>:null}{scope==='affaire'&&prospectId?<Link className="block underline" href={`/adv/${prospectId}?vue=contact`}>Informations et compteurs du client</Link>:null}{(meters??[]).length?<section className="rounded-xl bg-white p-5"><h2 className="font-bold">Compteurs</h2>{(meters??[]).map(m=><p key={m.id} className="mt-2 text-sm">{m.type_energie} · {m.numero}{m.siret?' · SIRET '+m.siret:''} · {m.adresse} {m.code_postal} {m.ville} · {m.date_echeance}</p>)}</section>:null}{(contacts??[]).length?<section className="rounded-xl bg-white p-5"><h2 className="font-bold">Contacts</h2>{(contacts??[]).map(c=><p key={c.id} className="mt-2 text-sm">{c.prenom} {c.nom} · {c.fonction} · {c.email} · {c.telephone}</p>)}</section>:null}{(contracts??[]).length?<section className="rounded-xl bg-white p-5"><h2 className="font-bold">Contrats d’énergie</h2>{(contracts??[]).map(c=><p key={c.id} className="mt-2 text-sm">{c.fournisseur} · {c.reference_contrat} · {c.date_debut} → {c.date_fin} · {c.prix} {c.unite_prix} · {c.consommation_mwh} MWh · {c.notes}</p>)}</section>:null}<PiecesJointes scope={scope} parentId={id} pieces={docs.filter(p=>scope==='prospect'?p.prospect_id===id:p.affaire_id===id)} heritees={docs.filter(p=>scope==='affaire'&&p.affaire_id!==id)}/></main>;
}
