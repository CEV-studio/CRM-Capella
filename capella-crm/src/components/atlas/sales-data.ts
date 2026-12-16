import {createClient} from '@/lib/supabase/server';
import {requireProfile} from '@/lib/auth';
import {hasAnyPermission} from '@/lib/permissions';
import {notFound} from 'next/navigation';

export const paris=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'}).format(new Date());
export async function collect<T>(get:(offset:number)=>PromiseLike<{data:T[]|null;error:{message:string}|null}>){
 const rows:T[]=[];
 for(let i=0;;i+=500){const {data,error}=await get(i);if(error)throw new Error(error.message);if(!data)break;rows.push(...data);if(data.length<500)break;}
 return rows;
}
export async function ownVisits(owner:string){
 const db=await createClient();
 const visits=await collect(i=>db.from('field_visits').select('prospect_id').eq('author_id',owner).order('id').range(i,i+499));
 return new Set(visits.map(v=>v.prospect_id));
}
export async function fieldAmount(){
 const db=await createClient();
 const {data,error}=await db.rpc('atlas_terrain_total');
 if(error)throw new Error('Lecture des commissions terrain impossible.');
 return Number(data||0);
}
export async function pipelineData(adv=false,terrain=false){
 const me=await requireProfile();
 if(!hasAnyPermission(me,adv?['administration','adv']:terrain?['administration','terrain']:['administration','crm']))notFound();
 const db=await createClient();
 const [requests,affaires,people,appointments,sleeping,visited]=await Promise.all([
  collect(i=>db.from('acd_requests').select('id,prospect_id,requested_by,status,raison_sociale,company_city,submitted_at,siret,signatory_first_name,signatory_last_name,signatory_email,signatory_phone,notes').order('submitted_at',{ascending:false}).order('id').range(i,i+499)),
  collect(i=>{const r=db.from('affaires').select('id,prospect_id,commercial_id,ref,raison_sociale,nom,prenom,mail,telephone,type_energie,stage,car_mwh,date_relance,date_echeance,date_entree,date_signature,fournisseur,ko_reason,notes,siren').is('deleted_at',null).order('date_entree',{ascending:false}).order('id').range(i,i+499);return adv?r:r.eq('commercial_id',me.id)}),
  adv?db.rpc('adv_directory'):Promise.resolve({data:[]}),
  adv?[]:collect(i=>db.from('calendar_events').select('prospect_id,start_at,kind').eq('profile_id',me.id).eq('status','confirmed').gte('end_at',new Date().toISOString()).order('start_at').order('id').range(i,i+499)),
  adv||terrain?[]:collect(i=>db.from('prospects').select('id,raison_sociale,prenom,nom,ref,ville,stage,next_action,next_action_date,date_fin_contrat,mail,tel_mobile,tel_fixe,created_at').eq('assigned_to',me.id).eq('stage','DDF trop éloignée').is('deleted_at',null).is('entered_conversion_at',null).order('id').range(i,i+499)),
  !adv&&!terrain&&hasAnyPermission(me,['terrain','administration'])?ownVisits(me.id):new Set<string>()
 ]);
 const owners=new Map((people.data||[]).map(u=>[u.id,u.full_name]));
 const ids=[...new Set([...requests.map(r=>r.prospect_id),...affaires.map(a=>a.prospect_id)].filter((id):id is string=>!!id))];
 const [leads,files]=await Promise.all([
  (async()=>{
   const leads=[];
   for(let i=0;i<ids.length;i+=100){
    const res=await db.from('prospects').select('id,ref,assigned_to,ville,car_electricite,car_gaz,pce,pdl,next_action,next_action_date,date_fin_contrat').in('id',ids.slice(i,i+100)).is('deleted_at',null);
    if(res.error)throw new Error(res.error.message);leads.push(...res.data);
   }
   return leads;
  })(),
  (async()=>{
   const files=[];
   for(let i=0;i<affaires.length;i+=100){
    const result=await collect(n=>db.from('pieces_jointes').select('id,affaire_id,file_name,created_at').eq('type','Offre').in('affaire_id',affaires.slice(i,i+100).map(a=>a.id)).order('created_at',{ascending:false}).order('id').range(n,n+499));
    files.push(...result);
   }
   return files;
  })()
 ]);
 const prospects=new Map(leads.map(p=>[p.id,p]));
 const acds=new Map([...requests].reverse().map(r=>[r.prospect_id,r]));
 const linked=new Set(affaires.map(a=>a.prospect_id));
 const offers=new Map([...files].reverse().map(f=>[f.affaire_id,f]));

 const events=new Map(appointments.reverse().map(e=>[e.prospect_id,e]));
 const slot=(id:string|null)=>{
   const e=id&&events.get(id);
   if(!e)return null;
   const start=new Date(e.start_at),timeZone='Europe/Paris';
   return {date:new Intl.DateTimeFormat('sv-SE',{timeZone}).format(start),hour:new Intl.DateTimeFormat('fr-FR',{timeZone,hour:'2-digit',minute:'2-digit'}).format(start),meeting:e.kind==='rdv'};
 };
 const rows=[];
 for(const a of affaires){
  const p=prospects.get(a.prospect_id||''),r=acds.get(a.prospect_id||''),pdf=offers.get(a.id),event=slot(a.prospect_id);
  const step=a.stage==='Signé'?4:a.stage==='KO'?5:a.stage==='RIB'?3:2;
  const label=({Comparatif:pdf?'Comparatif transmis':'Comparatif',RDV:'RDV comparatif',RIB:'Accord · RIB','Demande de cotation':'Cotation demandée'} as Record<string,string>)[a.stage]||a.stage;
  rows.push({id:a.id,lead:a.prospect_id,name:a.raison_sociale,person:[a.prenom,a.nom].filter(Boolean).join(' '),city:p?.ville||r?.company_city||'',owner:adv?owners.get(a.commercial_id)||'—':me.full_name,
   stage:label,step,energy:a.type_energie||'',mwh:Number(a.car_mwh)||0,date:event?.date||a.date_relance||p?.next_action_date||'',hour:event?.hour||'',signed:a.date_signature||'',expiry:a.date_echeance||'',ref:a.ref||'',next:a.ko_reason||(step===2&&event?.meeting?'RDV comparatif · '+event.hour:p?.next_action)||(step===4?'Contrat signé':step===3?'Finaliser le contrat':pdf?'Présenter le comparatif':a.stage==='RDV'?'Rendez-vous comparatif':'Suivre la cotation'),
   url:(adv?'/adv/':'/conversion/')+a.id,phone:a.telephone||'',mail:a.mail||'',identifier:r?.siret||a.siren||'',notes:a.notes||'',supplier:a.fournisseur||'',pdf:pdf||null,created:a.date_entree,request:'',acdId:r?.id});
 }
 for(const r of requests){
  const p=prospects.get(r.prospect_id);
  if(!adv&&(acds.get(r.prospect_id)!==r||linked.has(r.prospect_id)||!p||p.assigned_to!==me.id&&r.requested_by!==me.id))continue;
  const stage=({a_traiter:'ACD demandée',en_cours:'ACD en cours',envoyee:'ACD envoyée',terminee:'ACD signée',annulee:'ACD annulée'} as Record<string,string>)[r.status]||r.status;
  const event=slot(r.prospect_id);
  const step=r.status==='annulee'||adv&&r.status==='terminee'?5:1;
  rows.push({id:r.id,lead:r.prospect_id,name:r.raison_sociale,person:r.signatory_first_name+' '+r.signatory_last_name,city:r.company_city,owner:adv?owners.get(r.requested_by)||'—':me.full_name,
   stage,step,energy:p?.pdl&&p.pce?'Élec+Gaz':p?.pce?'Gaz':p?.pdl?'Électricité':'',mwh:Number(p?.car_electricite||0)+Number(p?.car_gaz||0),date:event?.date||p?.next_action_date||'',hour:event?.hour||'',signed:'',expiry:p?.date_fin_contrat||'',ref:p?.ref||'',
   next:({a_traiter:adv?'Démarrer la préparation':'Prise en charge ADV',en_cours:adv?'Confirmer l’envoi':'Envoi de l’ACD',envoyee:'Suivre la signature de l’ACD',terminee:adv?'Retour commercial':'Demander la cotation'} as Record<string,string>)[r.status]||stage,
   url:adv?'/admin/acd?fiche='+r.id:'/prospection/'+r.prospect_id,phone:r.signatory_phone,mail:r.signatory_email,identifier:r.siret,notes:r.notes||'',supplier:'',pdf:null,created:r.submitted_at,request:r.status,acdId:r.id});
 }
 if(!adv&&!terrain){

  for(const p of sleeping){
    if(linked.has(p.id)||acds.has(p.id))continue;
    const person=[p.prenom,p.nom].filter(Boolean).join(' ');
    rows.push({id:p.id,lead:p.id,name:p.raison_sociale||person||'Fiche à compléter',person,city:p.ville||'',owner:me.full_name,stage:p.stage,step:0,energy:'',mwh:0,date:p.next_action_date||'',hour:'',signed:'',expiry:p.date_fin_contrat||'',ref:p.ref||'',next:p.next_action||'Relancer',url:'/prospection/'+p.id,phone:p.tel_mobile||p.tel_fixe||'',mail:p.mail||'',identifier:'',notes:'',supplier:'',pdf:null,created:p.created_at,request:'',acdId:undefined});
  }
 }
 if(!adv&&!terrain&&hasAnyPermission(me,['terrain','administration'])){
  return rows.filter(r=>!r.lead||!visited.has(r.lead)).sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999'));
 }
 return rows.sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999'));
}
export type Deal=Awaited<ReturnType<typeof pipelineData>>[number];
