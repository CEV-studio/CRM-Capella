import { resolveMailTarget, type MailTarget } from "@/lib/mail-target";
import { MailChoice } from "@/components/atlas/mail-choice";
import { hasAnyPermission,hasPermission } from '@/lib/permissions';
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { EmailClient } from "@/components/email-client";
import { getGmailAccountForProfile } from "@/lib/gmail-account";
import type { EmailMessage, EmailTemplate, PieceJointe } from "@/lib/domain/database.types";

export const dynamic = "force-dynamic";

export default async function EmailPopupPage({ params,searchParams }: { params: Promise<{ id: string }>;searchParams:Promise<{page?:string;ouvrir?:string}> }) {
  const { id } = await params;
  const profile = await requireProfile();
  const supabase = await createClient();

  const target:MailTarget|null=id==="nouveau"?{name:"Nouveau message",mail:null,prospect_id:null,affaire_id:null}:await resolveMailTarget(id);
  if(!target)notFound();
  const {ouvrir}=await searchParams;
  const page=Math.max(1,Math.min(10000,parseInt((await searchParams).page||"1",10)||1));
  const ovhOnly=!hasAnyPermission(profile,["email","administration"]);
  let history=supabase.from("email_messages").select("id,email_account_id,direction,subject,snippet,sent_at,from_email,to_emails,cc_emails,body_text,gmail_thread_id,header_message_id,attachments");
  if(id==="nouveau")history=history.limit(0);
  else if(target.prospect_id)history=history.eq("prospect_id",target.prospect_id);
  else if(target.affaire_id)history=history.eq("affaire_id",target.affaire_id);
  else if(target.message?.email_account_id && target.message.gmail_thread_id){
    history=history.eq("email_account_id",target.message.email_account_id).eq("gmail_thread_id",target.message.gmail_thread_id)
      .is("prospect_id",null).is("affaire_id",null);
  }else notFound();
  const [{data:templateData},{data:messageData,error},{data:piecesData},mailbox,sender]=await Promise.all([
    supabase.from("email_templates").select("id,name,subject,body").eq("is_active",true).order("sort_order").order("name"),
    id==="nouveau"?{data:[],error:null}:history.order("sent_at",{ascending:false,nullsFirst:false}).order("id").range((page-1)*50,page*50),
    target.prospect_id?supabase.from("pieces_jointes").select("id,file_name,type").eq("prospect_id",target.prospect_id).order("created_at"):{data:[]},
    getGmailAccountForProfile(profile.id,"read",ovhOnly).catch(()=>null),
    getGmailAccountForProfile(profile.id,"send",ovhOnly).catch(()=>null),
  ]);
  const templates=(templateData??[]) as EmailTemplate[];
  const messages=(messageData??[]) as EmailMessage[];
  const visible=messages.slice(0,50);
  // Un lien de la boîte peut cibler un échange bien antérieur à la page d’historique affichée.
  if(ouvrir && /^[a-f0-9-]{36}$/i.test(ouvrir) && !visible.some(m=>m.id===ouvrir) && id!=="nouveau"){
    const {data:requested}=await supabase.from("email_messages")
      .select("id,prospect_id,affaire_id,email_account_id,direction,subject,snippet,sent_at,from_email,to_emails,cc_emails,body_text,gmail_thread_id,header_message_id,attachments")
      .eq("id",ouvrir).maybeSingle();
    if(requested && requested.prospect_id===target.prospect_id && requested.affaire_id===target.affaire_id &&
       (!target.message || (target.message.gmail_thread_id===requested.gmail_thread_id && target.message.email_account_id===requested.email_account_id))){
      visible.unshift(requested as EmailMessage);
    }
  }
  const pieces=(piecesData??[]) as PieceJointe[];
  const piecesVisibles=hasPermission(profile,"administration")?pieces:pieces.filter(piece=>piece.type!=="ACD");
  const variables:Record<string,string>={
    prenom:target.prenom||"",nom:target.nom||"",societe:target.name,email:target.mail||"",
    commercial:profile.full_name,ref:target.ref||"",siren:target.siren||"",pdl:target.pdl||"",pce:target.pce||"",
    fournisseur:target.fournisseur||"",date_echeance:target.expiry||"",
  };
  return <main className="mx-auto min-h-screen max-w-5xl bg-white p-4 md:p-5">
    <a className="text-sm font-semibold text-star-600" href="/email">← Messagerie</a>
    <h1 className="my-4 break-words text-xl font-bold text-navy-800">{target.name}</h1>
    {!target.prospect_id&&!target.affaire_id&&target.message&&<details className="mb-4 rounded-lg border p-3">
      <summary className="cursor-pointer font-semibold">Rattacher la conversation à une fiche</summary>
      <MailChoice messageId={target.message.id}/>
    </details>}
    {error&&<p role="alert">Impossible de lire l’historique.</p>}
    <EmailClient key={id}
      prospectId={id}
      prospectEmail={target.mail}
      variables={variables}
      templates={templates.map((t) => ({ id: t.id, name: t.name, subject: t.subject, body: t.body }))}
      messages={visible}
      pieces={piecesVisibles.map((piece) => ({ id: piece.id, file_name: piece.file_name, type: piece.type }))}
      mailboxId={mailbox?.id || null}
      sender={sender ? { id:sender.id, email:sender.email, provider:sender.provider } : null}
    />
    <div className="mt-4 flex justify-between text-sm font-semibold">
      {page>1&&<a href={"?page="+(page-1)}>Plus récents</a>}
      {messages.length>50&&<a href={"?page="+(page+1)}>Plus anciens</a>}
    </div>
  </main>;
}
