import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { simpleParser, type AddressObject } from "mailparser";
import type { ImapFlow } from "imapflow";
import type { EmailMessage, EmailMessageInsert } from "@/lib/domain/database.types";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { targetIds, type Targets } from "@/lib/mail-target";
import { imap, smtp, withOvh, type OvhAccount, MailError, validEmail } from "@/lib/ovh-connection";

type Location = NonNullable<EmailMessage["imap_ref"]>;
type Item = {row: EmailMessageInsert; refs:string[]; contact:string};
type Cursor = NonNullable<OvhAccount["ovh_cursor"]>[string];
const MAX = 16 * 1024 * 1024;
const batch = 40;
const clean=(s?:string|null)=>s?.replaceAll("\0","").trim()||"";
const hash=(value:string)=>"ovh:"+createHash("sha256").update(value).digest("hex");
const addresses=(list?:AddressObject|AddressObject[])=>[list||[]].flat().flatMap(o=>o.value)
  .map(a=>clean(a.address).toLowerCase()).filter(Boolean);
const options={skipImageLinks:true,skipTextToHtml:true,maxHtmlLengthToParse:1_000_000};

async function sentFolder(client:ImapFlow) {
  const folders=await client.list();
  return folders.find(f=>f.specialUse==="\\Sent")?.path ||
    folders.find(f=>/^(sent|sent items|sent messages|envoyés|messages envoyés)$/i.test(f.name))?.path;
}

export async function decodeOvh(source:Buffer, accountId:string, outgoing:boolean, loc:Location|null, oversized=false):Promise<Item> {
  const m=await simpleParser(source,options);
  const mid=clean(m.messageId);
  const refs=[m.inReplyTo,...[m.references||[]].flat().reverse()].filter((r):r is string=>!!r)
    .map(clean).filter(ref=>ref.length<1000).slice(0,8);
  const from=addresses(m.from)[0]||"";
  const to=addresses(m.to);
  const text=oversized?"Message volumineux. Consultez le webmail OVH pour le lire.":clean(m.text).slice(0,200000);
  const id=hash(mid || JSON.stringify(loc));
  return {
    refs,contact:outgoing?(to.length===1?to[0]:""):from,
    row:{
      email_account_id:accountId,prospect_id:null,affaire_id:null,imap_ref:loc,
      gmail_message_id:id,header_message_id:mid||null,gmail_thread_id:refs.length?hash(refs[refs.length-1]):id,
      direction:outgoing?"outgoing":"incoming",from_email:from,to_emails:to,cc_emails:addresses(m.cc),
      subject:clean(m.subject).slice(0,1000)||null,body_text:text,body_html:null,
      snippet:text.replace(/\s+/g," ").slice(0,220),sent_at:m.date?.toISOString()||new Date().toISOString(),
      attachments:m.attachments.map(a=>({filename:clean(a.filename)||"pièce-jointe",size:a.size,mimeType:a.contentType})),
    },
  };
}

type Parent = Targets & {gmail_thread_id?:string|null};
export function linkItems(items:Item[],contacts:Map<string,string>,parents:Map<string,Parent>) {
  // Les références explicites priment sur l'adresse, même si le destinataire répond depuis un alias.
  for(const item of items) {
    Object.assign(item.row,targetIds(contacts.get(item.contact)||null));
    if(item.row.header_message_id && !parents.has(item.row.header_message_id))
      parents.set(item.row.header_message_id,item.row as Parent);
  }
  for(const item of items) {
    const parent=item.refs.map(r=>parents.get(r)).find(p=>p?.prospect_id || p?.affaire_id);
    if(parent){
      item.row.prospect_id=parent.prospect_id;
      item.row.affaire_id=parent.affaire_id;
      item.row.gmail_thread_id=parent.gmail_thread_id||item.row.gmail_thread_id;
    }
  }
}

async function storeItems(account:OvhAccount,items:Item[]) {
  if(!items.length)return 0;
  const session=await createClient();
  const db=createAdminClient();
  const unique=[...new Map(items.map(item=>[item.row.gmail_message_id,item])).values()];
  const refs=[...new Set(unique.flatMap(i=>i.refs))];
  const parents=new Map<string,Parent>();
  for(let i=0;i<refs.length;i+=40) {
    const {data,error}=await session.from("email_messages")
      .select("prospect_id,affaire_id,header_message_id,gmail_thread_id").eq("email_account_id",account.id)
      .in("gmail_message_id",refs.slice(i,i+40).map(hash));
    if(error)throw new MailError("Impossible de vérifier les fils de discussion.");
    for(const row of data)if(row.header_message_id)parents.set(row.header_message_id,row);
  }
  const contacts=[...new Set(unique.map(i=>i.contact).filter(Boolean))];
  const {data,error}=await session.rpc("ovh_mail_matches",{p_addresses:contacts});
  if(error)throw new MailError("Rapprochement des dossiers indisponible.");
  linkItems(unique,new Map(data.map(r=>[r.address,r.target])),parents);
  const added=await db.from("email_messages").upsert(unique.map(i=>i.row),{
    onConflict:"email_account_id,gmail_message_id",ignoreDuplicates:true,
  }).select("id");
  if(added.error)throw new MailError("Enregistrement des messages indisponible.");
  if(added.data.length<unique.length){
    // Une fiche peut avoir été créée après la première réception. Ne jamais écraser un classement existant.
    const known=unique.filter(i=>i.row.prospect_id||i.row.affaire_id);
    if(known.length){
      const unlinked=await session.from("email_messages").select("gmail_message_id").eq("email_account_id",account.id)
        .is("prospect_id",null).is("affaire_id",null).in("gmail_message_id",known.map(i=>i.row.gmail_message_id));
      for(const row of unlinked.data||[]){
        const match=known.find(i=>i.row.gmail_message_id===row.gmail_message_id)?.row;
        if(!match)continue;
        const linked=await db.from("email_messages").update({prospect_id:match.prospect_id,affaire_id:match.affaire_id||null})
          .eq("email_account_id",account.id).eq("gmail_message_id",match.gmail_message_id)
          .is("prospect_id",null).is("affaire_id",null).select("id");
        if(linked.data?.length)added.data.push(...linked.data);
      }
    }
  }
  // La copie SMTP est parfois enregistrée avant que le serveur ne fournisse l’UID IMAP.
  const sent=unique.filter(i=>i.row.direction==="outgoing" && i.row.imap_ref);
  if(sent.length){
    const missing=await db.from("email_messages").select("gmail_message_id").eq("email_account_id",account.id)
      .is("imap_ref",null).in("gmail_message_id",sent.map(i=>i.row.gmail_message_id));
    for(const row of missing.data||[]){
      const item=sent.find(i=>i.row.gmail_message_id===row.gmail_message_id);
      if(item)await db.from("email_messages").update({imap_ref:item.row.imap_ref})
        .eq("email_account_id",account.id).eq("gmail_message_id",row.gmail_message_id);
    }
  }
  return added.data.length;
}

async function readFolder(client:ImapFlow,account:OvhAccount,path:string,sent:boolean,previous:Cursor|undefined,older:boolean,contact?:string) {
  const box=await client.mailboxOpen(path,{readOnly:true});
  const validity=String(box.uidValidity);
  const cursor=previous?.validity===validity && previous.path===path ? {...previous} : {path,validity,first:0,last:0};
  const items:Item[]=[];
  if(!box.exists)return {cursor,items,more:false};
  const filter=contact ? (sent?{to:contact}:{from:contact}) :
    !cursor.last ? {seq:Math.max(1,box.exists-batch+1)+":*"} :
    older ? {uid:"1:"+Math.max(1,cursor.first-1)} : {uid:(cursor.last+1)+":*"};
  const found=await client.search(filter,{uid:true});
  if(!Array.isArray(found))throw new MailError("Lecture du dossier OVH interrompue.");
  const ids=found.filter(id=>contact||!cursor.last||(older?id<cursor.first:id>cursor.last)).sort((a,b)=>a-b);
  const selected=contact||older?ids.slice(-batch):ids.slice(0,batch);
  if(!selected.length)return {cursor,items,more:false};
  const meta=await client.fetchAll(selected.join(","),{uid:true,size:true,headers:true},{uid:true});
  const sizes=new Map(meta.map(m=>[m.uid,m.size||0]));
  const small=meta.filter(m=>(m.size||0)<=MAX);
  const add=async(uid:number,source:Buffer,big=false)=>{
    const item=await decodeOvh(source,account.id,sent,{path,validity,uid},big);
    if(!contact||item.contact===contact || (sent&&item.row.to_emails?.includes(contact)))items.push(item);
  };
  for(let i=0;i<small.length;){
    const group:number[]=[];
    let bytes=0;
    while(i<small.length && (group.length===0 || bytes+(small[i].size||0)<MAX)){
      const message=small[i++];
      group.push(message.uid);
      bytes+=message.size||0;
    }
    const raw=await client.fetchAll(group.join(","),{uid:true,source:true},{uid:true});
    for(const m of raw){
      if(!m.source)throw new MailError("Un message n’a pas pu être lu.");
      await add(m.uid,m.source);
    }
  }
  for(const m of meta)if((sizes.get(m.uid)||0)>MAX && m.headers)await add(m.uid,m.headers,true);
  if(!contact){
    cursor.last=Math.max(cursor.last,...selected);
    cursor.first=Math.min(cursor.first||Infinity,...selected);
  }
  return {cursor,items,more:ids.length>batch};
}

export async function syncOvh(account:OvhAccount,mode:"recent"|"older"="recent",contact?:string) {
  if(account.connection_error==="reauth")throw new MailError("Reconnectez la boîte OVH pour reprendre la synchronisation.");
  const address=contact?.trim().toLowerCase();
  if(address && !validEmail.test(address))throw new MailError("Adresse du dossier invalide.");
  return withOvh(account,login=>imap(login,async client=>{
    const folder=await sentFolder(client);
    const cursor={...account.ovh_cursor};
    const all:Item[]=[];
    let more=false;
    for(const [key,path] of [["sent",folder],["inbox","INBOX"]] as const){
      if(!path)continue;
      const result=await readFolder(client,account,path,key==="sent",cursor[key],mode==="older",address);
      cursor[key]=result.cursor;
      all.push(...result.items);
      more ||= result.more;
    }
    const db=createAdminClient();
    const current=await db.from("email_accounts").select("id").eq("id",account.id)
      .eq("is_active",true).eq("connection_version",account.connection_version).maybeSingle();
    if(!current.data)throw new MailError("Connexion modifiée. Actualisez la messagerie.");
    const newCount=await storeItems(account,all);
    const saved=await db.from("email_accounts").update({last_sync_at:new Date().toISOString(),
      ...(!address?{ovh_cursor:cursor}:{})}).eq("id",account.id).eq("connection_version",account.connection_version);
    if(saved.error)throw new MailError("Dernière synchronisation non enregistrée.");
    return {newCount,total:all.length,more};
  }));
}

export async function downloadOvh(account:OvhAccount,key:string,index:number) {
  const {data:m}=await (await createClient()).from("email_messages").select("imap_ref,header_message_id")
    .eq("email_account_id",account.id).eq("gmail_message_id",key).maybeSingle();
  const loc=m?.imap_ref;
  if(!loc)throw new MailError("Copie IMAP indisponible. Actualisez la boîte.");
  return withOvh(account,login=>imap(login,async client=>{
    const box=await client.mailboxOpen(loc.path,{readOnly:true});
    if(String(box.uidValidity)!==loc.validity)throw new MailError("Le dossier OVH a changé. Actualisez la boîte.");
    const file=await client.fetchOne(String(loc.uid),{source:{start:0,maxLength:MAX+1}},{uid:true});
    if(!file||!file.source||file.source.length>MAX)throw new MailError("Message déplacé ou trop volumineux.");
    const mail=await simpleParser(file.source,options);
    const attachment=mail.attachments[index];
    if(!attachment || (m.header_message_id && m.header_message_id!==mail.messageId))throw new MailError("Pièce introuvable.");
    return {data:attachment.content,fileName:attachment.filename||"piece-jointe",mime:attachment.contentType};
  }));
}

type SentContext=Targets & {profile:string;template:string|null;thread?:string|null};
export async function sendOvh(account:OvhAccount,mime:string,recipients:string[],context?:SentContext) {
  if(!recipients.length || recipients.some(r=>!validEmail.test(r)) || recipients.length>50)
    throw new MailError("Vérifiez les adresses des destinataires.");
  const mid="<"+randomUUID()+"@smart-electricite.fr>";
  const raw=Buffer.from("Date: "+new Date().toUTCString()+"\r\nMessage-ID: "+mid+"\r\n"+mime);
  if(raw.byteLength>MAX)throw new MailError("Pièces trop volumineuses. Limitez les fichiers à 11 Mo au total.");
  const item=await decodeOvh(raw,account.id,true,null);
  if(context)Object.assign(item.row,{
    prospect_id:context.prospect_id,affaire_id:context.affaire_id,template_id:context.template,
    triggered_by:context.profile,gmail_thread_id:context.thread||item.row.gmail_thread_id,
  });
  return withOvh(account,async login=>{
    const transport=smtp(login);
    let partial=false;
    try {
      const result=await transport.sendMail({envelope:{from:account.email,to:recipients},raw});
      partial=!!result.rejected?.length;
    } catch (e) {
      const err=e as {code?:string;responseCode?:number};
      if(err.code==="EAUTH"||err.responseCode===535)throw e;
      if(err.responseCode && err.responseCode>=400)throw new MailError("OVH a refusé le message. Vérifiez les destinataires et les pièces jointes.");
      const uncertain=new MailError("Envoi non confirmé. Vérifiez les messages envoyés avant toute nouvelle tentative.");
      uncertain.name="TimeoutError";
      throw uncertain;
    } finally { transport.close(); }

    // Après acceptation SMTP, un incident IMAP ou CRM n'autorise jamais un nouvel envoi automatique.
    let warning=partial?"Message accepté pour une partie des destinataires. Vérifiez les adresses.":"";
    try {
      item.row.imap_ref=await imap(login,async client=>{
        const path=await sentFolder(client);
        if(!path)return null;
        const copy=await client.append(path,raw,["\\Seen"],new Date());
        return copy && copy.uid && copy.uidValidity ? {path,uid:copy.uid,validity:String(copy.uidValidity)} : null;
      });
      if(!item.row.imap_ref)warning+=" Copie OVH à vérifier dans les messages envoyés.";
    } catch { warning+=" Copie dans les envois OVH indisponible."; }
    try {
      const db=createAdminClient();
      const saved=await db.from("email_messages").upsert(item.row,{onConflict:"email_account_id,gmail_message_id",ignoreDuplicates:true});
      if(saved.error)throw new Error();
    } catch { warning+=" Historique CRM à actualiser."; }
    return {id:item.row.gmail_message_id,accountId:account.id,ovh:true,warning:warning.trim()};
  });
}
