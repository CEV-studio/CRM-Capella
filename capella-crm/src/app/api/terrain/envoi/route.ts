import {requireProfile} from "@/lib/auth";
import {hasAnyPermission} from "@/lib/permissions";
import {ovhOrigin} from "@/lib/ovh-origin";
import {MailError} from "@/lib/ovh-connection";
import {createAdminClient} from "@/lib/supabase/admin";
import {createClient} from "@/lib/supabase/server";
import {sendGmailMessageAdvanced} from "@/lib/gmail-message-tools";
import {terrainRecipients,uuid} from "@/lib/terrain-mail";
import {personalize,slots} from "@/lib/mail-merge";

export const maxDuration=60;
const fail=(message:string,status=400)=>Response.json({state:"failed",message},{status});
const uncertain=()=>Response.json({state:"uncertain",message:"Confirmation indisponible. Vérifiez les messages envoyés."},{status:502});

export async function POST(request:Request){
 if(!ovhOrigin(request))return fail("Accès refusé.",403);
 const profile=await requireProfile();
 if(!hasAnyPermission(profile,["administration","terrain"]))return fail("Accès refusé.",403);
 const input=await request.json().catch(()=>null);
 if(!input||!["id","accountId","version","subject","body","action","day","hour","templateId"].every(k=>typeof input[k]==="string")
   ||!uuid.test(input.id)||!uuid.test(input.accountId)||(input.templateId&&!uuid.test(input.templateId))
   ||input.subject.length>500||input.body.length>20000||!input.action.trim()||input.action.length>185||/[\r\n]/.test(input.action))return fail("Demande invalide.");
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris"}).format(new Date());
 if(!/^\d{4}-\d\d-\d\d$/.test(input.day)||input.day<today||!slots(input.day,input.hour,0,1).length)return fail("Vérifiez la date de relance.");
 const [row]=await terrainRecipients(profile,"id",input.id);
 if(!row?.eligible||row.version!==input.version||row.previous!==input.previous)return fail("Fiche modifiée. Actualisez le lot.",409);
 if(row.state!=="ready"&&row.state!=="failed")return Response.json({state:row.state,message:"Envoi déjà traité ou à vérifier."},{status:409});
 const content=personalize(input,row.fields);
 if(content.invalid||content.subject!==input.preview?.subject||content.body!==input.preview?.body)
  return fail("Balise manquante ou aperçu modifié. Vérifiez la fiche.",409);
 if(input.templateId){
  const db=await createClient();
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
