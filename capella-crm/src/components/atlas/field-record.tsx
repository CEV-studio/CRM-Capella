import {QuoteReadiness} from './quote-readiness';
import {notFound} from 'next/navigation';
import {createClient} from '@/lib/supabase/server';
import {AcdRequestForm} from '@/components/acd-request-form';
import {DemanderCotationButton} from '@/components/demander-cotation-button';
import {PiecesJointes} from '@/components/pieces-jointes';
import {ProspectContactHeader} from '@/components/prospect-contact-header';
import {VisitForm} from '@/app/(app)/prospection/terrain/form';
import {RecordSheet} from './record-sheet';
import {Jump} from './ui';

export async function FieldRecord({id,owner,today,origin}:{id:string;owner:string;today:string;origin?:string}){
 const db=await createClient();
 const {data:p}=await db.from('prospects').select('*').eq('id',id).eq('assigned_to',owner).is('deleted_at',null).maybeSingle();
 if(!p)notFound();
 const [visits,compteurs,documents,acd,quote,contracts,opportunity]=await Promise.all([
   db.from('field_visits').select('visited_on,outcome,note').eq('prospect_id',id).eq('author_id',owner).order('visited_on',{ascending:false}),
   db.from('prospect_compteurs').select('type_energie,numero,siret,date_echeance,adresse,code_postal,ville').eq('prospect_id',id).is('archived_at',null),
   db.from('pieces_jointes').select('*').eq('prospect_id',id).neq('type','ACD').order('created_at',{ascending:false}),
   db.from('acd_requests').select('status,siret,signatory_first_name,signatory_last_name,company_city,submitted_at,processed_at,notes').eq('prospect_id',id).order('submitted_at',{ascending:false}).limit(1).maybeSingle(),
   db.from('affaires').select('id,stage').eq('prospect_id',id).eq('commercial_id',owner).is('deleted_at',null).order('created_at',{ascending:false}).limit(1).maybeSingle(),
   p.entreprise_id?db.from('contrats_energie').select('date_debut,date_fin,statut').eq('entreprise_id',p.entreprise_id).is('archived_at',null):Promise.resolve({data:[],error:null}),
   db.from('terrain_opportunities').select('created_at').eq('prospect_id',id).eq('owner_id',owner).maybeSingle(),
 ]);
 if([visits,compteurs,documents,acd,quote,contracts,opportunity].some(r=>r.error))throw Error('Lecture du dossier terrain impossible.');
 if(!visits.data?.length&&!opportunity.data)notFound();
 const status=acd.data?.status,meters=compteurs.data||[],files=documents.data||[],stage=({a_traiter:'ACD demandée',en_cours:'ACD en cours',envoyee:'ACD envoyée',terminee:'ACD signée',annulee:'ACD annulée'} as Record<string,string>)[status||'']||p.stage;
 const contact=[p.prenom,p.nom].filter(Boolean).join(' ');
 const back=origin||(status?'opportunites':'visites');
 const next=quote.data?.stage||({a_traiter:'Prise en charge ADV',en_cours:'Envoi de l’ACD',envoyee:'Suivre la signature de l’ACD',terminee:'Demander la cotation',annulee:'Revoir la demande d’ACD'} as Record<string,string>)[status||'']||p.next_action||stage;
 const action=quote.data?<Jump to={'/prospection/terrain?vue=affaire&id='+quote.data.id+'&retour='+back} css="primary">Ouvrir l’affaire</Jump>:status==='terminee'?<><QuoteReadiness acd={acd.data} contact={p} attachments={files} contracts={contracts.data??[]} meters={meters}/><DemanderCotationButton prospectId={id} terrain origin={back}/></>:(!status||status==='annulee')&&p.stage!=='KO'?<AcdRequestForm prospect={{id,raison_sociale:p.raison_sociale,siren:p.siren,siret:meters.find(m=>m.siret)?.siret||null,company_address:p.adresse_entreprise,company_postal_code:p.code_postal,company_city:p.ville,prenom:p.prenom,nom:p.nom,mail:p.mail,telephone:p.tel_mobile||p.tel_fixe,pdl:p.pdl,pce:p.pce,meters}}/>:null;
 return <RecordSheet identity={{kind:"prospect" as const,id:p.id,revision:p.updated_at,company:p.raison_sociale,first:p.prenom,last:p.nom,email:p.mail,phone:p.tel_mobile,fixed:p.tel_fixe,address:p.adresse_entreprise,postcode:p.code_postal,city:p.ville}} mailTarget={p.id} name={p.raison_sociale?.trim()||'Entreprise à renseigner'} person={contact} phone={p.tel_mobile||p.tel_fixe||''} mail={p.mail||''} refCode={p.ref||''} stage={quote.data?.stage||stage} group={quote.data?.stage==='Signé'?4:quote.data?.stage==='RIB'?3:quote.data?2:status?1:0} next={next} due={status?'':p.next_action_date||''} direct={!!opportunity.data} energy={[p.pdl?'Électricité':'',p.pce?'Gaz':''].filter(Boolean).join(' + ')||'Énergie à préciser'} volume={Number(p.car_electricite||0)+Number(p.car_gaz||0)} expiry={p.date_fin_contrat||''} notes={acd.data?.notes||p.notes||visits.data?.[0]?.note||''} files={files.map(f=>({id:f.id,name:f.file_name}))} back={'/prospection/terrain?vue='+back} action={action}>
  <div className="space-y-5 p-4">
    <ProspectContactHeader prospectId={id} prenom={p.prenom} nom={p.nom} mail={p.mail} mobile={p.tel_mobile} fixe={p.tel_fixe} key={p.updated_at}/>
    <PiecesJointes scope="prospect" parentId={id} pieces={files}/>
    {acd.data&&<section><h3>Suivi ACD · {stage}</h3>
     <p>Demande du {acd.data.submitted_at?.slice(0,10).split('-').reverse().join('/')} · SIRET {acd.data.siret} · {acd.data.company_city}</p>
     {meters.map(m=><p key={m.type_energie+m.numero}>{m.type_energie==='gaz'?'PCE':'PDL'} {m.numero} · {m.ville}</p>)}
    </section>}
    {!!visits.data?.length&&<h3>Historique des visites</h3>}{visits.data?.map((v,i)=><p key={i}>{v.visited_on.split('-').reverse().join('/')} · {v.outcome} · {v.note}</p>)}
    {['Rappels','NRP','Demande de facture'].includes(p.stage)&&<VisitForm id={id} today={today}/>}
  </div>
 </RecordSheet>
}
