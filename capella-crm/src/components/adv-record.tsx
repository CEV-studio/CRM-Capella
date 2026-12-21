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
 const [{data:pieces},{data:meters},{data:dossier},{data:contacts},{data:contracts},{data:acd}]=await Promise.all([
  db.from('pieces_jointes').select('*').or(filter).order('created_at'),
  prospectId?db.from('prospect_compteurs').select('*').eq('prospect_id',prospectId):Promise.resolve({data:[]}),
  prospectId?db.from('partner_dossiers').select('id').eq('prospect_id',prospectId).maybeSingle():Promise.resolve({data:null}),
  prospectId?db.from('prospect_contacts').select('*').eq('prospect_id',prospectId):Promise.resolve({data:[]}),
  typeof row.entreprise_id==='string'?db.from('contrats_energie').select('*').eq('entreprise_id',row.entreprise_id).is('archived_at',null):Promise.resolve({data:[]}),
  prospectId?db.from('acd_requests').select('siret,signatory_first_name,signatory_last_name,signatory_email,signatory_phone,status').eq('prospect_id',prospectId).order('submitted_at',{ascending:false}).limit(1).maybeSingle():Promise.resolve({data:null}),
 ]);
 const fields:Record<string,string>={ref:'Référence',siret:'SIRET',stage:'Statut',siren:'SIREN',nom:'Nom',prenom:'Prénom',mail:'Email',telephone:'Téléphone',tel_mobile:'Mobile',tel_fixe:'Téléphone fixe',adresse_entreprise:'Adresse',adresse_conso:'Adresse de consommation',code_postal:'Code postal',ville:'Ville',pdl:'PDL',pce:'PCE',pdl_elec:'PDL',pce_gaz:'PCE',fournisseur:'Fournisseur',fournisseur_electricite:'Fournisseur électricité',fournisseur_gaz:'Fournisseur gaz',date_fin_contrat:'Fin de contrat',date_debut:'Début de contrat',date_echeance:'Échéance',date_signature:'Signature',date_relance:'Relance',commission:'Commission',notes:'Notes'};
 if(acd){
   row.siret=acd.siret;
   row.nom ||= acd.signatory_last_name;
   row.prenom ||= acd.signatory_first_name;
   row.mail ||= acd.signatory_email;
   row.telephone ||= acd.signatory_phone;
 }
 const docs=(pieces??[]) as PieceJointe[];
 const currentPdf=[...docs].reverse().find(p=>p.type==='Offre'&&p.affaire_id===id);
 return <main className="mx-auto max-w-6xl space-y-6 px-6 py-8"><Link href="/adv" className="text-sm underline">← Dossiers ADV</Link><h1 className="text-2xl font-bold">{String(row.raison_sociale??row.ref??'Dossier')}</h1>{scope==='affaire'&&['Demande de cotation','Comparatif','RDV'].includes(String(row.stage))&&<section className="rounded-xl border border-sky-capella-100 bg-white p-5"><h2 className="mb-3 font-semibold">Comparatif à partager</h2><ComparisonUpload key={id} deal={id} company={String(row.raison_sociale||row.ref)} owner="" pdf={currentPdf}/></section>}<dl className="grid gap-4 rounded-xl bg-white p-5 sm:grid-cols-2">{Object.entries(fields).filter(([key])=>row[key]!==null&&row[key]!==undefined&&row[key]!=='').map(([key,label])=><div key={key}><dt className="text-xs text-grey-brand">{label}</dt><dd className="whitespace-pre-wrap text-sm">{String(row[key])}</dd></div>)}</dl>{dossier?<Link className="block underline" href={`/adv/apporteurs/dossiers/${dossier.id}`}>Dossier apporteur</Link>:null}{scope==='affaire'&&prospectId?<Link className="block underline" href={`/adv/${prospectId}?vue=contact`}>Informations et compteurs du client</Link>:null}{(meters??[]).length?<section className="rounded-xl bg-white p-5"><h2 className="font-bold">Compteurs</h2>{(meters??[]).map(m=><p key={m.id} className="mt-2 text-sm">{m.type_energie} · {m.numero}{m.siret?' · SIRET '+m.siret:''} · {m.adresse} {m.code_postal} {m.ville} · {m.date_echeance}</p>)}</section>:null}{(contacts??[]).length?<section className="rounded-xl bg-white p-5"><h2 className="font-bold">Contacts</h2>{(contacts??[]).map(c=><p key={c.id} className="mt-2 text-sm">{c.prenom} {c.nom} · {c.fonction} · {c.email} · {c.telephone}</p>)}</section>:null}{(contracts??[]).length?<section className="rounded-xl bg-white p-5"><h2 className="font-bold">Contrats d’énergie</h2>{(contracts??[]).map(c=><p key={c.id} className="mt-2 text-sm">{c.fournisseur} · {c.reference_contrat} · {c.date_debut} → {c.date_fin} · {c.prix} {c.unite_prix} · {c.consommation_mwh} MWh · {c.notes}</p>)}</section>:null}<PiecesJointes scope={scope} parentId={id} pieces={docs.filter(p=>scope==='prospect'?p.prospect_id===id:p.affaire_id===id)} heritees={docs.filter(p=>scope==='affaire'&&p.affaire_id!==id)}/></main>;
}
