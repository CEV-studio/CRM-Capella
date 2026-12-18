import { hasRawTags } from "@/lib/mail-merge";
import { ovhOrigin } from "@/lib/ovh-origin";
import { validEmail } from "@/lib/ovh-connection";
import { resolveMailTarget, targetIds, type MailTarget } from "@/lib/mail-target";
import { hasAnyPermission, hasPermission } from '@/lib/permissions';
import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { BUCKET_PIECES } from "@/lib/supabase/storage";
import { type GmailAttachment } from "@/lib/gmail";
import { syncProspectEmailsFast } from "@/lib/gmail-sync-fast";
import { sendGmailMessageAdvanced } from "@/lib/gmail-message-tools";

const MAX_TOTAL = 18 * 1024 * 1024;
const MAX_ATTACHMENTS = 10;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseRecipients(raw: string): string[] {
  const values = raw
    .split(/[;,]/)
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set(values)];
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const profile = await requireProfile();
  const { id } = await params;
  const supabase = await createClient();
  if(!ovhOrigin(request))return NextResponse.json({error:"Accès refusé."},{status:403});
  const form=await request.formData();
  let prospect:MailTarget|null;
  if(id==="nouveau"){
    const address=String(form.get("recipient")||"").trim().toLowerCase();
    if(!validEmail.test(address)||address.length>254)return NextResponse.json({error:"Adresse du destinataire invalide."},{status:400});
    const {data,error}=await supabase.rpc("ovh_mail_matches",{p_addresses:[address]});
    if(error)return NextResponse.json({error:"Vérification du destinataire impossible."},{status:503});
    prospect={...targetIds(data?.[0]?.target||null),mail:address,name:address};
  }else prospect=await resolveMailTarget(id);

  if (!prospect) return NextResponse.json({ error: "Prospect introuvable." }, { status: 404 });
  if (!prospect.mail?.trim()) return NextResponse.json({ error: "Ce prospect n’a pas d’adresse email." }, { status: 400 });

  const subject = String(form.get("subject") || "").trim();
  const body = String(form.get("body") || "").trim();
  const templateId = String(form.get("templateId") || "").trim() || null;
  let threadId = String(form.get("threadId") || "").trim() || null;
  let inReplyTo = String(form.get("inReplyTo") || "").trim() || null;
  let recipient=prospect.mail.trim();
  const replyId=String(form.get("replyId")||"");
  if(replyId) {
    const source=await resolveMailTarget("message-"+replyId);
    if(!source?.message || source.prospect_id!==prospect.prospect_id || source.affaire_id!==prospect.affaire_id ||
      (prospect.message && prospect.message.gmail_thread_id!==source.message.gmail_thread_id) ||
      source.message.email_account_id!==form.get("accountId"))return NextResponse.json({error:"Réponse impossible depuis cette boîte. Vérifiez l’adresse utilisée."},{status:400});
    recipient=source.mail?.trim()||recipient;
    threadId=source.message.gmail_thread_id;
    inReplyTo=source.message.header_message_id;
  } else { threadId=null; inReplyTo=null; }
  const previewAddress=String(form.get("previewAddress")||"").trim().toLowerCase();
  if(previewAddress&&recipient.toLowerCase()!==previewAddress)
    return NextResponse.json({error:"Le destinataire a changé. Actualisez la fiche avant l’envoi."},{status:409});
  const cc = parseRecipients(String(form.get("cc") || ""));
  const bcc = parseRecipients(String(form.get("bcc") || ""));

  if (!EMAIL_RE.test(recipient) || /[\r\n]/.test(inReplyTo || "")) {
    return NextResponse.json({error:"Adresse ou référence de réponse invalide."},{status:400});
  }
  if (hasRawTags(subject+"\n"+body))return NextResponse.json({error:"Complétez les balises manquantes avant l’envoi."},{status:400});
  if (!subject) return NextResponse.json({ error: "L’objet est obligatoire." }, { status: 400 });
  if (!body) return NextResponse.json({ error: "Le contenu du mail est obligatoire." }, { status: 400 });

  const invalidRecipient = [...cc, ...bcc].find((email) => !EMAIL_RE.test(email));
  if (invalidRecipient) {
    return NextResponse.json({ error: `Adresse email invalide : ${invalidRecipient}` }, { status: 400 });
  }

  let attachmentIds: string[] = [];
  try {
    const rawIds = String(form.get("attachmentIds") || "[]");
    const parsed = JSON.parse(rawIds) as unknown;
    attachmentIds = Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string" && Boolean(value)).slice(0, MAX_ATTACHMENTS) : [];
  } catch {
    return NextResponse.json({ error: "Liste des pièces jointes invalide." }, { status: 400 });
  }

  const uploadedFiles = form
    .getAll("files")
    .filter((value): value is File => typeof value !== "string" && value.size > 0)
    .slice(0, MAX_ATTACHMENTS);

  if (attachmentIds.length + uploadedFiles.length > MAX_ATTACHMENTS) {
    return NextResponse.json({ error: "10 pièces jointes maximum par email." }, { status: 400 });
  }

  const attachments: GmailAttachment[] = [];
  let totalSize = 0;

  if (attachmentIds.length) {
    if(!prospect.prospect_id)return NextResponse.json({error:"Pièces indisponibles pour ce dossier."},{status:400});
    const { data: pieces, error } = await supabase
      .from("pieces_jointes")
      .select("id, type, bucket_path, file_name, mime, taille")
      .eq("prospect_id", prospect.prospect_id)
      .in("id", attachmentIds);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    for (const piece of pieces || []) {
      if (piece.type === "ACD" && !hasPermission(profile,'administration')) continue;
      const { data: file, error: storageError } = await supabase.storage.from(BUCKET_PIECES).download(piece.bucket_path);
      if (storageError || !file) {
        return NextResponse.json({ error: `Pièce jointe indisponible : ${piece.file_name}` }, { status: 400 });
      }
      const data = Buffer.from(await file.arrayBuffer());
      totalSize += data.byteLength;
      if (totalSize > MAX_TOTAL) {
        return NextResponse.json({ error: "Les pièces jointes sont trop lourdes pour un envoi (18 Mo maximum dans le CRM)." }, { status: 400 });
      }
      attachments.push({ fileName: piece.file_name, mime: piece.mime || "application/octet-stream", data });
    }
  }

  for (const file of uploadedFiles) {
    totalSize += file.size;
    if (totalSize > MAX_TOTAL) {
      return NextResponse.json({ error: "Les pièces jointes sont trop lourdes pour un envoi (18 Mo maximum dans le CRM)." }, { status: 400 });
    }
    attachments.push({
      fileName: file.name || "piece-jointe",
      mime: file.type || "application/octet-stream",
      data: Buffer.from(await file.arrayBuffer()),
    });
  }

  if (attachments.some(file => /[\r\n]/.test(file.mime))) {
    return NextResponse.json({error:"Type de fichier invalide."},{status:400});
  }
  try {
    const sent = await sendGmailMessageAdvanced({
      to: recipient,
      ovhOnly:id==="nouveau"||!hasAnyPermission(profile,["email","administration"]),
      target:{prospect_id:prospect.prospect_id,affaire_id:prospect.affaire_id,template:templateId},
      cc,
      bcc,
      subject,
      body,
      attachments,
      threadId,
      inReplyTo,
      profileId: profile.id,
      expectedAccountId: String(form.get("accountId") || ""),
    });

    if(sent.ovh)return NextResponse.json({ok:true,messageId:sent.id,warning:sent.warning});
    // Graph répond 202 sans identifiant. Une synchronisation différée retrouve la copie envoyée.
    if (sent.accepted) return NextResponse.json({ok:true, accepted:true}, {status:202});
    if(prospect.prospect_id)await syncProspectEmailsFast(prospect.prospect_id,recipient,profile.id).catch(()=>null);
    const admin = createAdminClient();
    await admin.from("email_messages").update({
      triggered_by: profile.id,
      template_id: templateId,
    }).eq("email_account_id", sent.accountId).eq("gmail_message_id", sent.id);

    return NextResponse.json({ ok: true, messageId: sent.id, threadId: sent.threadId || null });
  } catch (error) {
    if (error instanceof Error && ["TimeoutError","AbortError","TypeError"].includes(error.name)) {
      return NextResponse.json({error:"Confirmation indisponible. Vérifie les éléments envoyés avant de réessayer."},{status:502});
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : "Envoi impossible." }, { status: 500 });
  }
}
