import "server-only";
import { randomUUID } from "node:crypto";
import { ImapFlow } from "imapflow";
import nodemailer from "nodemailer";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptRefreshToken, encryptRefreshToken } from "@/lib/mail-secrets";
import type { EmailAccount } from "@/lib/domain/database.types";

type Login = { user: string; pass: string };
export const domain = "@smart-electricite.fr";
export const validEmail = /^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
export class MailError extends Error {}

export function mailboxAddress(input: string) {
  const name = input.trim().toLowerCase();
  const address = name.includes("@") ? name : name + domain;
  if (!validEmail.test(address) || !address.endsWith(domain) || address.length > domain.length + 64)
    throw new MailError("Utilisez votre adresse @smart-electricite.fr.");
  return address;
}

export function smtp(login: Login) {
  return nodemailer.createTransport({
    host:"smtp.mail.ovh.net",port:465,secure:true,auth:login,
    tls:{minVersion:"TLSv1.2",rejectUnauthorized:true},
    connectionTimeout:10000,greetingTimeout:10000,socketTimeout:20000,
    disableFileAccess:true,disableUrlAccess:true,logger:false,debug:false,
  });
}

export async function imap<T>(login: Login, run:(client:ImapFlow)=>Promise<T>) {
  const client = new ImapFlow({
    host:"imap.mail.ovh.net",port:993,secure:true,auth:login,logger:false,
    tls:{minVersion:"TLSv1.2",rejectUnauthorized:true},disableAutoIdle:true,
    connectionTimeout:10000,greetingTimeout:10000,socketTimeout:20000,
  });
  // Les erreurs IMAP rejettent aussi la commande courante. Ne jamais journaliser la session.
  client.on("error",()=>client.close());
  try {
    await client.connect();
    return await run(client);
  } finally { client.close(); }
}

function denied(error:unknown) {
  const e=error as {code?:string;authenticationFailed?:boolean;responseCode?:number};
  return e?.authenticationFailed || e?.code==="EAUTH" || e?.responseCode===535;
}

export async function verify(login:Login) {
  try {
    await imap(login, async client=>{await client.mailboxOpen("INBOX",{readOnly:true});});
  } catch (e) {
    throw new MailError(denied(e) ? "OVH refuse la connexion. Vérifiez votre adresse et votre mot de passe de messagerie." :
      "Impossible d’ouvrir la réception IMAP OVH. Vérifiez les accès de la boîte puis réessayez.");
  }
  const transport=smtp(login);
  try { await transport.verify(); }
  catch { throw new MailError("Réception vérifiée, mais l’accès SMTP est refusé ou indisponible. Aucune modification enregistrée."); }
  finally { transport.close(); }
}

export async function connectOvh(profile:{id:string;full_name:string|null},input:string,pass:string) {
  const user=mailboxAddress(input);
  if (!pass || pass.length>512 || /[\r\n\0]/.test(pass)) throw new MailError("Saisissez le mot de passe de votre boîte OVH.");
  const db=createAdminClient();
  const allowed=await db.rpc("ovh_connection_allowed",{p_profile:profile.id});
  if (allowed.error || !allowed.data) throw new MailError("Connexion indisponible. Patientez une minute avant de réessayer.");
  const current=await db.from("email_accounts").select("id,owner_profile_id,is_shared")
    .eq("provider","ovh").eq("email",user).maybeSingle();
  if (current.error || (current.data && (current.data.owner_profile_id!==profile.id || current.data.is_shared)))
    throw new MailError("Impossible de rattacher cette boîte à votre compte.");
  await verify({user,pass});
  const now=new Date().toISOString();
  const row={
    provider:"ovh" as const,email:user,owner_profile_id:profile.id,display_name:profile.full_name,
    is_shared:false,is_active:true,scope:"imap smtp",checked_at:now,connected_at:now,selected_at:now,
    disconnected_at:null,connection_error:null,connection_version:randomUUID(),
    refresh_token_enc:encryptRefreshToken(JSON.stringify({user,pass,owner:profile.id})),
  };
  const result=current.data
    ? await db.from("email_accounts").update(row).eq("id",current.data.id).eq("owner_profile_id",profile.id)
      .eq("provider","ovh").eq("is_shared",false).select("id").single()
    : await db.from("email_accounts").insert({...row,created_by:profile.id}).select("id").single();
  if(result.error)throw new MailError("Connexion vérifiée, mais l’enregistrement a échoué. Réessayez.");
}

export type OvhAccount = Pick<EmailAccount,"id"|"email"|"provider"|"owner_profile_id"|"refresh_token_enc"|"is_active"|"is_shared"|"connection_version"|"connection_error"|"ovh_cursor">;
export async function withOvh<T>(account:OvhAccount,run:(login:Login)=>Promise<T>) {
  if(account.provider!=="ovh" || !account.is_active || account.is_shared || !account.owner_profile_id)
    throw new MailError("Cette boîte n’est plus disponible.");
  let credentials;
  try { credentials=JSON.parse(decryptRefreshToken(account.refresh_token_enc)); }
  catch {throw new MailError("Reconnectez votre boîte OVH.");}
  if(credentials.user!==mailboxAddress(account.email) || credentials.owner!==account.owner_profile_id || !credentials.pass)
    throw new MailError("Reconnectez votre boîte OVH.");
  const health=async (issue:EmailAccount["connection_error"])=>{
    await createAdminClient().from("email_accounts").update({connection_error:issue,checked_at:new Date().toISOString()})
      .eq("id",account.id).eq("connection_version",account.connection_version).eq("is_active",true);
  };
  try {
    const result=await run({user:account.email,pass:credentials.pass});
    await health(null).catch(()=>null);
    return result;
  } catch (e) {
    const auth=denied(e);
    await health(auth?"reauth":"temporary").catch(()=>null);
    if(e instanceof MailError)throw e;
    throw new MailError(auth?"Autorisation refusée. Reconnectez votre boîte OVH.":"Connexion à OVH interrompue. Réessayez dans quelques instants.");
  }
}
