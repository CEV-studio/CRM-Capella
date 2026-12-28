import 'server-only';
import type {Profile} from "@/lib/domain/database.types";
import {hasAnyPermission} from "@/lib/permissions";
import {MailError} from "@/lib/ovh-connection";
import {createAdminClient} from "@/lib/supabase/admin";
import {createClient} from "@/lib/supabase/server";
import {sendGmailMessageAdvanced} from "@/lib/gmail-message-tools";
import {terrainRecipients,uuid,type Recipient} from "@/lib/terrain-mail";
import {personalize,slots} from "@/lib/mail-merge";

type Message={id:string;accountId:string;version:string;subject:string;body:string;action:string;day:string;hour:string;
 templateId:string;preview:{subject:string;body:string};previous:boolean};
type Db=ReturnType<typeof createAdminClient>;
const fail=(message:string,status=400)=>Response.json({state:"failed",message},{status});
const uncertain=()=>Response.json({state:"uncertain",message:"Confirmation indisponible. Vérifiez les messages envoyés."},{status:502});


function valid(value:unknown):value is Message{
 const input=value as Message;
 return !!input&&[input.id,input.accountId,input.version,input.subject,input.body,input.action,input.day,input.hour,input.templateId,
  input.preview?.subject,input.preview?.body].every(k=>typeof k==='string')&&typeof input.previous==='boolean'
  &&uuid.test(input.id)&&uuid.test(input.accountId)&&(!input.templateId||uuid.test(input.templateId))
  &&input.subject.length<=500&&input.body.length<=20000&&!!input.action.trim()&&input.action.length<=185&&!/[\r\n]/.test(input.action)
  &&/^\d{4}-\d\d-\d\d$/.test(input.day)&&input.day>=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris"}).format(new Date())
  &&slots(input.day,input.hour,0,1).length===1;
}
function check(row:Recipient|undefined,input:Message){
 if(!row?.eligible||row.version!==input.version||row.previous!==input.previous)return fail("Fiche modifiée. Actualisez le lot.",409);
 if(row.state!=="ready"&&row.state!=="failed")return Response.json({state:row.state,message:"Envoi déjà traité ou à vérifier."},{status:409});
 const content=personalize(input,row.fields);
 if(content.invalid||content.subject!==input.preview?.subject||content.body!==input.preview?.body)
  return fail("Balise manquante ou aperçu modifié. Vérifiez la fiche.",409);

 return null;
}

export async function confirmBatch(profile:Profile,batch:string,messages:unknown){
 if(!uuid.test(batch)||!Array.isArray(messages)||!messages.length||messages.length>100||!messages.every(valid))return fail("Lot invalide.");
 const rows=await terrainRecipients(profile,"batch_id",batch);
 const selected=new Set<string>();
 const jobs=[];
 for(const [seq,input] of messages.entries()){
  const row=rows.find(r=>r.id===input.id);
  const issue=check(row,input);
  if(issue)return issue;
  if(!row||selected.has(row.recipient)||input.accountId!==messages[0].accountId||input.templateId!==messages[0].templateId)
   return fail("Vérifiez les doublons et la boîte d’envoi.");
  selected.add(row.recipient);
  const {id,version,subject,body,action,day,hour,accountId,templateId,previous,preview}=input;
  jobs.push({item_id:id,batch_id:batch,owner_id:profile.id,seq,
    payload:{recipient:row.recipient,id,version,subject,body,action,day,hour,accountId,templateId,previous,preview:{subject:preview.subject,body:preview.body}}});
 }
 const db=await createClient();
 if(messages[0].templateId){
  const {data}=await db.from("email_templates").select("id").eq("id",messages[0].templateId).eq("is_active",true).maybeSingle();
  if(!data)return fail("Modèle indisponible.",409);
 }
 const {error}=await createAdminClient().from('terrain_mail_dispatch').insert(jobs);
 if(error)return fail("Lot déjà confirmé ou indisponible. Actualisez le suivi.",409);
 return Response.json({accepted:jobs.length},{status:202});
}

// Shared with the older single-message endpoint. Recheck each record at delivery time.
export async function deliverOne(profile:Profile,value:unknown,worker?:Db){
 if(!valid(value))return fail("Demande invalide.");
 const input=value;
 const [row]=await terrainRecipients(profile,"id",input.id,worker);
 const issue=check(row,input);
 if(issue)return issue;
 if(worker&&(!('recipient' in input)||input.recipient!==row.recipient))return fail('Destinataire modifié.',409);
 const content=personalize(input,row.fields);
 if(input.templateId){
  const db=worker??await createClient();
  const {data}=await db.from("email_templates").select("id").eq("id",input.templateId).eq("is_active",true).maybeSingle();
  if(!data)return fail("Modèle indisponible. Actualisez le lot.",409);
 }

 const admin=createAdminClient();
 const owned=()=>admin.from("terrain_mail_items");
 // Une tentative interrompue ne doit jamais être relancée comme un refus SMTP.
 await owned().update({state:"uncertain"}).eq("owner_id",profile.id).eq("recipient",row.recipient)
  .eq("state","sending").lt("attempt_at",new Date(Date.now()-600000).toISOString());
 const claim=await owned().update({state:"sending",attempt_at:new Date().toISOString()})
  .eq("id",row.id).eq("owner_id",profile.id).in("state",["ready","failed"]).select("id").maybeSingle();
 if(!claim.data)return Response.json({state:"uncertain",message:"Envoi concurrent ou déjà effectué. Actualisez le lot."},{status:409});

 let warning="";
 try{
  const sent=await sendGmailMessageAdvanced({
   to:row.recipient,subject:content.subject,body:content.body,profileId:profile.id,
   expectedAccountId:input.accountId,ovhOnly:true,
   target:{prospect_id:row.prospect_id,affaire_id:null,template:input.templateId||null}
  });
  warning=sent.warning||"";
 }catch(e){
  const refused=e instanceof MailError&&e.name!=="TimeoutError";
  const updated=await owned().update({state:refused?"failed":"uncertain"}).eq("id",row.id).eq("owner_id",profile.id).eq("state","sending");
  return refused&&!updated.error?fail(e.message,502):uncertain();
 }
 // Un problème de rappel après l'acceptation SMTP ne doit pas provoquer de deuxième envoi.
 try{
  const saved=await admin.rpc("terrain_mail_sent",{p_item:row.id,p_owner:profile.id,p_version:row.version,
   p_action:input.action.trim()+" · "+input.hour,p_due:input.day});
  if(!saved.data)warning+=" Vérifiez le rappel de cette fiche.";
 }catch{warning+=" Vérifiez le rappel et le suivi du lot.";}
 return Response.json({state:"sent",message:warning.trim()});
}


// One claim per batch. A timeout, refusal, changed record or revoked permission
// suspends remaining recipients until a new explicit review.
export async function drainTerrain(deadline:number){
 const db=createAdminClient();
 let processed=0;
 while(Date.now()<deadline && processed<30){
  const {data,error}=await db.rpc('atlas_next_dispatch',{});
  if(error?.code==='23505')break;
  if(error)throw new Error('File Terrain indisponible.');
  const job=data?.[0];
  if(!job)break;
  const {data:profile}=await db.from('profiles').select('*').eq('id',job.owner_id).maybeSingle();
  let ok=false;
  if(profile?.is_active&&!profile.archived_at&&!profile.must_change_password&&hasAnyPermission(profile,['administration','terrain'])
     &&job.payload.id===job.item_id){
    const res=await deliverOne(profile,job.payload,db);
    ok=res.ok;
  }
  let remove=db.from('terrain_mail_dispatch').delete().eq('owner_id',job.owner_id).eq('batch_id',job.batch_id);
  if(ok)remove=remove.eq('item_id',job.item_id);
  const cleaned=await remove;
  if(cleaned.error)throw new Error('Confirmation du traitement indisponible.');
  processed++;
 }
 return processed;
}
