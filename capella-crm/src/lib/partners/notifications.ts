import {after} from 'next/server';
import {notifyDevices} from '@/lib/push';
import {sample} from '@/lib/health';
import { hasPermission, hasAnyPermission } from '@/lib/permissions';
import 'server-only';
import type { Profile } from '@/lib/domain/database.types';
import { createAdminClient } from '@/lib/supabase/admin';
import { getGmailAccountForProfile } from '@/lib/gmail-account';
import { sendGmailMessage } from '@/lib/gmail';
// Call only after authentication. Partners may dispatch only notifications generated
// by their own validated commands; admin may retry the queue. Recipients come from SQL.
export function scheduleNotifications(profile:Profile){
 // A committed row in crm_notifications is the queue. Pick up recent pending
 // rows by the same actor on the next action if a worker was interrupted.
 const since=new Date(Date.now()-3600000).toISOString();
 after(async()=>{
  if(process.env.VERCEL_ENV&&process.env.VERCEL_ENV!=='production')return;
  const [delivery]=await Promise.all([
   deliverNotifications(profile,since),
   notifyDevices(profile.id,since).catch(()=>sample('/notifications','push'))
  ]);
  if(delivery.failed)await sample('/notifications','mail');
 });
 return {queued:true};
}

export async function deliverNotifications(profile:Profile,since?:string){
 if(!profile.is_active || !hasAnyPermission(profile,['administration','adv','apporteur']))return {failed:0,sent:0};
 let failed=0,sent=0;
 try{
  const db=createAdminClient();
  const states=since?['pending']:['pending','failed'];
  let query=db.from('crm_notifications').select('id,email_to,title,body').in('email_status',states).order('created_at').limit(20);
  if(since)query=query.gte('created_at',since);
  if(since||!hasPermission(profile,'administration'))query=query.eq('actor_id',profile.id);
  const {data:rows,error}=await query;
  if(error)throw error;
  if(!rows?.length)return {failed,sent};
  const {data:sender}=await db.from('profiles').select('id').contains('permissions',['administration']).eq('is_active',true).eq('email','jeremy@capellaenergy.fr').maybeSingle();
  let account=sender?await getGmailAccountForProfile(sender.id,'send'):null;
  const deadline=Date.now()+35000;
  for(const row of rows){
   if(Date.now()>deadline)break;
   const {data:claimed,error:claimError}=await db.from('crm_notifications').update({email_status:'sending',email_attempt_at:new Date().toISOString()}).eq('id',row.id).in('email_status',states).select('id').maybeSingle();
   if(claimError)throw claimError;
   if(!claimed)continue;
   try{
    if(account?.provider==='outlook' && sender){
      const current=await getGmailAccountForProfile(sender.id,'send');
      if(current?.id!==account.id)throw new Error('Boîte modifiée.');
      account=current;
    }
    if(!account)throw new Error('Connectez la boîte mail de jeremy@capellaenergy.fr pour activer les alertes par mail.');
    await sendGmailMessage({to:row.email_to,subject:`Capella Energy — ${row.title}`,body:`${row.body}\n\nRetrouvez ce dossier dans votre CRM Capella Energy.`},account);
    const {error:updateError}=await db.from('crm_notifications').update({email_status:'sent',email_error:null}).eq('id',row.id);
    // Do not resend a message accepted by the provider if only the database
    // acknowledgement failed. The admin screen flags stale claims.
    if(updateError){failed++;continue;}
    sent++;
   }catch(error){
    failed++;
    const uncertain=error instanceof Error&&['TimeoutError','AbortError','TypeError'].includes(error.name);
    await db.from('crm_notifications').update({
      email_status:uncertain?'sending':'failed',email_error:uncertain?'Envoi à vérifier dans les messages envoyés':account?'Échec de l’envoi':'Boîte mail à connecter'
    }).eq('id',row.id).eq('email_status','sending');
   }
  }
 }catch{failed++;}
 return {failed,sent};
}
