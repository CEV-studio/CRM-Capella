import {after} from 'next/server';
import {notifyDevices} from '@/lib/push';
import {sample} from '@/lib/health';
import { hasPermission, hasAnyPermission } from '@/lib/permissions';
import 'server-only';
import type { Profile } from '@/lib/domain/database.types';
import { createAdminClient } from '@/lib/supabase/admin';
import { getGmailAccountForProfile } from '@/lib/gmail-account';
import { sendGmailMessage } from '@/lib/gmail';
const mailbox='jeremy@capellaenergy.fr';
type Delivery='standard'|'acd'|'quote'|'recovery';
const production=()=>!process.env.VERCEL_ENV||process.env.VERCEL_ENV==='production';

// Only validated server commands call this. Sales and Terrain can wake up their
// own ACD alerts, never choose recipients or start a general mail retry.
export function scheduleNotifications(profile:Profile,scope:'standard'|'acd'|'quote'='standard'){
 const since=new Date(Date.now()-3600000).toISOString();
 after(async()=>{
  if(!production())return;
  const [delivery]=await Promise.all([
   deliverNotifications(profile,since,scope),
   notifyDevices(profile.id,since).catch(()=>sample('/notifications','push'))
  ]);
  if(delivery.failed)await sample('/notifications','mail');
 });
 return {queued:true};
}

// Scheduled independently of the user's browser. Only eligible ACD and quote alerts
// are eligible for recovery, never a partner message or uncertain submission.
export async function recoverAcdNotifications(){
 if(process.env.VERCEL_ENV!=='production')return;
 const {data:profile,error}=await createAdminClient().from('profiles').select('*')
  .eq('email',mailbox).eq('is_active',true).is('archived_at',null).maybeSingle();
 if(error||!profile||!hasPermission(profile,'administration')){await sample('/notifications','mail');return;}
 const result=await deliverNotifications(profile,undefined,'recovery');
 if(result.failed)await sample('/notifications','mail');
}

export async function deliverNotifications(profile:Profile,since?:string,scope:Delivery='standard'){
 const empty={failed:0,sent:0};
 if(!production()||!profile.is_active||(!since&&scope!=='recovery'))return empty;
 if(scope==='acd'||scope==='quote'){
  if(!since||!hasAnyPermission(profile,['crm','terrain','administration']))return empty;
 }else if(scope==='recovery'){
  if(profile.email!==mailbox||!hasPermission(profile,'administration'))return empty;
 }else if(!hasAnyPermission(profile,['administration','adv','apporteur']))return empty;
 let failed=0,sent=0;
 try{
  const db=createAdminClient();
  const states=since?['pending']:['pending','failed'];
  let query=db.from('crm_notifications').select('id,recipient_id,email_to,title,body,acd_request_id,quote_affaire_id,acd_attempts')
   .eq('delivery_enabled',true).in('email_status',states).order('created_at',{ascending:scope==='standard'}).limit(20);
  if(since)query=query.gte('created_at',since);
  if(since||!hasPermission(profile,'administration'))query=query.eq('actor_id',profile.id);
  if(scope!=='standard')query=query.eq('email_to',mailbox);
  if(scope==='acd'||scope==='quote')query=query.not(scope==='acd'?'acd_request_id':'quote_affaire_id','is',null);
  if(scope==='recovery'){
   const cutoff=new Date(Date.now()-5*60000).toISOString();
   query=query.or('acd_request_id.not.is.null,quote_affaire_id.not.is.null').eq('recipient_id',profile.id).lt('created_at',new Date(Date.now()-60000).toISOString()).lt('acd_attempts',3)
    .or('email_attempt_at.is.null,email_attempt_at.lt.'+cutoff);
  }
  const {data:rows,error}=await query;
  if(error)throw error;
  if(!rows?.length)return empty;
  const ids=rows.flatMap(row=>row.acd_request_id?[row.acd_request_id]:[]);
  // Legacy clients may still commit the meters after creating a request.
  const ready=new Set<string>();
  if(ids.length){
   const {data:meters,error:meterError}=await db.from('acd_request_meters').select('request_id').in('request_id',ids);
   if(meterError)throw meterError;
   for(const meter of meters||[])ready.add(meter.request_id);
  }
  const {data:sender,error:senderError}=await db.from('profiles').select('id').contains('permissions',['administration'])
   .eq('is_active',true).eq('email',mailbox).maybeSingle();
  if(senderError||!sender)throw new Error('Expéditeur indisponible.');
  let account=await getGmailAccountForProfile(sender.id,'send');
  const deadline=Date.now()+35000;
  for(const row of rows){
   if(Date.now()>deadline)break;
   const acd=row.acd_request_id;
   const quote=row.quote_affaire_id;
   const directQuote=quote&&row.email_to===mailbox;
   if(scope==='acd'&&!acd||scope==='quote'&&!quote||scope==='recovery'&&!acd&&!quote)continue;
   if(quote&&(scope!=='standard'||directQuote)&&(!directQuote||row.recipient_id!==sender.id)){failed++;continue;}
   if(acd){
    if(row.recipient_id!==sender.id||row.email_to!==mailbox){failed++;continue;}
    if(!ready.has(acd))continue;
   }
   let claim=db.from('crm_notifications').update({
    email_status:'sending',email_attempt_at:new Date().toISOString(),
    ...(acd||directQuote?{acd_attempts:row.acd_attempts+1}:{})
   }).eq('id',row.id).eq('delivery_enabled',true).in('email_status',states);
   if(acd)claim=claim.eq('acd_attempts',row.acd_attempts).eq('acd_request_id',acd).eq('recipient_id',sender.id).eq('email_to',mailbox);
   if(quote)claim=claim.eq('quote_affaire_id',quote).eq('recipient_id',row.recipient_id).eq('email_to',row.email_to).eq('acd_attempts',row.acd_attempts);
   const {data:claimed,error:claimError}=await claim.select('id').maybeSingle();
   if(claimError)throw claimError;
   if(!claimed)continue;
   try{
    if(account?.provider==='outlook'){
      const current=await getGmailAccountForProfile(sender.id,'send');
      if(current?.id!==account.id)throw new Error('Boîte modifiée.');
      account=current;
    }
    if(!account)throw new Error('Boîte mail à connecter.');
    const body=quote
     ?row.body+'\n\nTraiter la demande de cotation dans Atlas\nhttps://crm.capellaenergy.fr/adv/'+encodeURIComponent(quote)
     :acd
     ?row.body+'\n\nOuvrir la demande dans le CRM\nhttps://crm.capellaenergy.fr/admin/acd?fiche='+encodeURIComponent(acd)
     :row.body+'\n\nRetrouvez ce dossier dans votre CRM Capella Energy.';
    await sendGmailMessage({to:row.email_to,subject:'Capella Energy — '+row.title,body},account);
   }catch(error){
    failed++;
    const uncertain=error instanceof Error&&['TimeoutError','AbortError','TypeError'].includes(error.name);
    await db.from('crm_notifications').update({
      email_status:uncertain?'sending':'failed',email_error:uncertain?'Envoi à vérifier dans les messages envoyés':account?'Échec de l’envoi':'Boîte mail à connecter'
    }).eq('id',row.id).eq('email_status','sending');
    continue;
   }
   // The provider accepted this message. Even if the acknowledgement throws,
   // keep the claim in place rather than classifying the send as retryable.
   const {error:updateError}=await db.from('crm_notifications').update({email_status:'sent',email_error:null})
    .eq('id',row.id).eq('email_status','sending');
   if(updateError){failed++;continue;}
   sent++;
  }
 }catch{failed++;}
 return {failed,sent};
}
