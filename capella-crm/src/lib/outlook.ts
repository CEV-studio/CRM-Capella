import "server-only";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptRefreshToken, encryptRefreshToken } from "@/lib/mail-secrets";
import { outlookSettings } from "@/lib/outlook-settings";
import type { EmailAccount, EmailMessageInsert } from "@/lib/domain/database.types";

type Account = Pick<EmailAccount, "id" | "email" | "refresh_token_enc" | "is_active" | "provider" | "connection_version">;
const graph = "https://graph.microsoft.com/v1.0/me";
const scopes = "offline_access User.Read Mail.Read Mail.Send";
const validAddress = /^[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

type Issue = NonNullable<EmailAccount["connection_error"]>;
class ConnectionError extends Error {
  constructor(public readonly issue: Issue) {
    super(issue === "reauth" ? "Autorisation expirée ou insuffisante. Reconnecte Outlook depuis la messagerie."
      : issue === "configuration" ? "Configuration Microsoft à vérifier par l’administration."
      : "Microsoft est momentanément indisponible. Réessaie plus tard.");
  }
}

export async function startOutlook(profile: string, origin: string, shared = false) {
  const config = await outlookSettings();
  if (!config || config.origin !== origin) return null;
  const verifier = randomBytes(48).toString("base64url");
  const state = randomBytes(32).toString("base64url");
  const params = new URLSearchParams({
    client_id: config.client, redirect_uri: config.redirect, response_type: "code",
    response_mode: "query", scope: scopes, prompt: "select_account", state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  });
  return { cookie: [profile, state, verifier, shared ? "shared" : "personal"].join("|"), url: config.endpoint + "/authorize?" + params };
}

async function tokens(config: NonNullable<Awaited<ReturnType<typeof outlookSettings>>>, params: Record<string, string>) {
  const response = await fetch(config.endpoint + "/token", {
    method: "POST", signal: AbortSignal.timeout(10000), cache: "no-store", redirect: "error",
    body: new URLSearchParams({ client_id: config.client, client_secret: config.secret, scope: scopes, ...params }),
  });
  const result = await response.json() as { access_token?: string; refresh_token?: string; scope?: string; error?: string };
  if (!response.ok || !result.access_token) {
    if (result.error === "invalid_client" || result.error === "invalid_scope") throw new ConnectionError("configuration");
    throw new ConnectionError(["invalid_grant","interaction_required","consent_required"].includes(result.error || "") ? "reauth" : "temporary");
  }
  if (result.scope && !["mail.read","mail.send","user.read"].every(s => result.scope!.toLowerCase().split(" ").includes(s))) {
    throw new ConnectionError("reauth");
  }
  return { access: result.access_token, refresh: result.refresh_token, scope: result.scope || scopes };
}

async function request(access: string, path: string, init?: RequestInit) {
  const response = await fetch(graph + path, {
    ...init, signal: AbortSignal.timeout(15000), cache: "no-store", redirect: "error",
    headers: {
      Authorization: "Bearer " + access, Prefer: 'IdType="ImmutableId", outlook.body-content-type="text"',
      ...init?.headers,
    },
  });
  if ([401,403].includes(response.status)) throw new ConnectionError("reauth");
  if (response.status === 429 || response.status >= 500) throw new ConnectionError("temporary");
  if (!response.ok) throw new Error(`Requête Outlook refusée (HTTP ${response.status}).`);
  return response;
}

export async function connectOutlook(profile: { id: string; full_name: string | null }, code: string, verifier: string, shared = false) {
  const config = await outlookSettings();
  if (!config) throw new Error("Microsoft non configuré.");
  const auth = await tokens(config, { grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: config.redirect });
  if (!auth.refresh) throw new Error("Autorisation hors connexion manquante.");
  const me = await (await request(auth.access, "?$select=id,mail,userPrincipalName")).json();
  const email = String(me.mail || me.userPrincipalName || "").toLowerCase();
  if (!me.id || !validAddress.test(email)) throw new Error("Adresse Microsoft manquante.");
  // Vérifier l'accès à une boîte réelle avant de la rendre prioritaire.
  await request(auth.access, "/messages?$top=1&$select=id");
  const db = createAdminClient();
  const existing = await db.from("email_accounts").select("id,owner_profile_id,is_shared,microsoft_user_id").eq("provider", "outlook").eq("email", email).maybeSingle();
  if (existing.error || (existing.data && (existing.data.microsoft_user_id !== me.id ||
      existing.data.owner_profile_id !== profile.id || existing.data.is_shared !== shared))) {
    throw new Error("Rattachement de boîte impossible.");
  }
  const now = new Date().toISOString();
  const payload = {
    microsoft_user_id: me.id, checked_at: now, selected_at: now, connection_error: null,
    disconnected_at: null, connection_version: randomUUID(),
    provider: "outlook" as const, email, owner_profile_id: profile.id, display_name: shared ? "Capella Energy" : profile.full_name,
    is_shared: shared, is_active: true, connected_at: now, scope: auth.scope,
    refresh_token_enc: encryptRefreshToken(auth.refresh), created_by: profile.id,
  };
  const result = existing.data
    ? await db.from("email_accounts").update(payload).eq("id", existing.data.id).eq("owner_profile_id", profile.id)
      .eq("provider","outlook").eq("is_shared", shared).eq("microsoft_user_id",me.id).select("id").single()
    : await db.from("email_accounts").insert(payload);
  if (result.error) throw new Error("Enregistrement de la boîte impossible.");
}

async function withAccess<T>(account: Account, task: (token: string) => Promise<T>) {
  if (account.provider !== "outlook" || !account.is_active) throw new Error("Boîte Outlook inactive.");
  const db = createAdminClient();
  let version = account.connection_version;
  try {
    const config = await outlookSettings();
    if (!config) throw new ConnectionError("configuration");
    let refresh;
    try { refresh = decryptRefreshToken(account.refresh_token_enc); }
    catch { throw new ConnectionError("configuration"); }
    const token = await tokens(config, { grant_type: "refresh_token", refresh_token: refresh });
    // Une déconnexion ou une nouvelle autorisation invalide tout renouvellement en vol.
    const nextVersion = randomUUID();
    const { data, error } = await db.from("email_accounts").update({
      ...(token.refresh ? { refresh_token_enc: encryptRefreshToken(token.refresh) } : {}),
      connection_version: nextVersion,
    }).eq("id", account.id).eq("is_active", true).eq("provider","outlook")
      .eq("connection_version",version).select("id").maybeSingle();
    if (error || !data) throw new Error("La connexion a changé. Actualise la page avant de continuer.");
    version = nextVersion;
    const value = await task(token.access);
    // Un échec de suivi après un envoi accepté ne doit jamais provoquer un second envoi.
    await db.from("email_accounts").update({ checked_at: new Date().toISOString(), connection_error: null })
      .eq("id",account.id).eq("connection_version",version).then(() => null, () => null);
    return value;
  } catch (error) {
    const issue = error instanceof ConnectionError ? error.issue :
      error instanceof Error && ["TimeoutError","AbortError","TypeError"].includes(error.name) ? "temporary" : null;
    if (issue) await db.from("email_accounts").update({ connection_error: issue, checked_at: new Date().toISOString() })
      .eq("id",account.id).eq("is_active",true).eq("connection_version",version);
    throw error;
  }
}

export async function checkOutlook(account: Account) {
  await withAccess(account, async token => {
    await request(token, "/messages?$top=1&$select=id");
  });
}

export async function sendOutlook(account: Account, mime: string) {
  const body = Buffer.from(mime).toString("base64");
  if (body.length > 3900000) throw new Error("Message trop lourd pour cet envoi Outlook. Réduis les pièces jointes à environ 2 Mo au total.");
  await withAccess(account, async token => {
    await request(token, "/sendMail", { method: "POST", body, headers: { "Content-Type": "text/plain" } });
  });
  // Graph accepte l'envoi sans retourner d'identifiant. La synchro récupère la copie envoyée.
  return { id: "", accountId: account.id, accepted: true };
}

type Recipient = { emailAddress?: { address?: string } };
type Mail = {
  id: string; conversationId?: string; internetMessageId?: string; subject?: string; isDraft?: boolean;
  from?: Recipient; toRecipients?: Recipient[]; ccRecipients?: Recipient[]; bodyPreview?: string;
  body?: { content?: string; contentType?: string }; receivedDateTime?: string; sentDateTime?: string; hasAttachments?: boolean;
};
type Attachment = { id: string; name: string; contentType: string; size: number; isInline?: boolean; "@odata.type"?: string };
const address = (r?: Recipient) => r?.emailAddress?.address?.trim().toLowerCase() || "";
const segment = (id: string) => {
  if (!id || id === "." || id === "..") throw new Error("Identifiant de message invalide.");
  return encodeURIComponent(id);
};
const filesPath = (id: string) => "/messages/" + segment(id) + "/attachments";

async function files(access: string, id: string) {
  const res = await request(access, filesPath(id) + "?$select=id,name,contentType,size,isInline&$top=100");
  const result = await res.json() as { value: Attachment[] };
  return result.value.filter(f => !f.isInline && f["@odata.type"] === "#microsoft.graph.fileAttachment");
}

export async function downloadOutlook(account: Account, messageId: string, index: number) {
  return withAccess(account, async token => {
    const file = (await files(token, messageId))[index];
    if (!file) throw new Error("Pièce Outlook indisponible.");
    if (file.size > 25 * 1024 * 1024) throw new Error("Ouvre cette pièce volumineuse dans Outlook.");
    const response = await request(token, filesPath(messageId) + "/" + segment(file.id) + "/$value");
    return { data: Buffer.from(await response.arrayBuffer()), fileName: file.name, mime: file.contentType || "application/octet-stream" };
  });
}

export async function syncOutlook(account: Account, prospectId: string, prospectEmail: string) {
  const email = prospectEmail.trim().toLowerCase();
  if (!validAddress.test(email)) throw new Error("Adresse du prospect invalide pour la recherche Outlook.");
  return withAccess(account, token => syncMessages(token, account, prospectId, email));
}

async function syncMessages(token: string, account: Account, prospectId: string, email: string) {
  const fields = "id,conversationId,internetMessageId,subject,isDraft,from,toRecipients,ccRecipients,bodyPreview,body,receivedDateTime,sentDateTime,hasAttachments";
  const query = new URLSearchParams({ $search: `"participants:${email}"`, $select: fields, $top: "100" });
  const result = { value: [] as Mail[] };
  let path = "/messages?" + query;
  while (path && result.value.length < 100) {
    const page = await (await request(token, path)).json() as { value: Mail[]; "@odata.nextLink"?: string };
    result.value.push(...page.value.slice(0, 100 - result.value.length));
    const next = page["@odata.nextLink"];
    // Seule la chaîne de requête est réutilisée sur l'URL Graph fixe.
    path = page.value.length && next?.startsWith(graph + "/messages?") ? "/messages" + new URL(next).search : "";
  }
  const rows: EmailMessageInsert[] = [];
  for (const m of result.value) {
    const sender = address(m.from);
    const to = (m.toRecipients ?? []).map(address);
    const cc = (m.ccRecipients ?? []).map(address);
    const outgoing = sender === account.email.toLowerCase();
    // Les résultats de recherche Microsoft peuvent inclure des correspondances partielles.
    if (m.isDraft || !m.id || (sender !== email && !(outgoing && to.includes(email)))) continue;
    rows.push({
      email_account_id: account.id, prospect_id: prospectId, gmail_message_id: m.id,
      gmail_thread_id: m.conversationId || null, header_message_id: m.internetMessageId || null,
      from_email: sender, direction: outgoing ? "outgoing" : "incoming", to_emails: to, cc_emails: cc,
      subject: m.subject || null, sent_at: m.sentDateTime || m.receivedDateTime || null,
      body_text: m.body?.contentType?.toLowerCase() === "text" ? m.body.content : m.bodyPreview,
      snippet: m.bodyPreview || null, body_html: null, attachments: [],
    });
  }
  const db = createAdminClient();
  let newCount = 0;
  if (rows.length) {
    const { data: existing, error } = await db.from("email_messages").select("gmail_message_id")
      .eq("email_account_id", account.id).in("gmail_message_id", rows.map(r => r.gmail_message_id));
    if (error) throw new Error("Historique des messages indisponible.");
    const seen = new Set(existing?.map(m => m.gmail_message_id));
    const received = rows.filter(row => !seen.has(row.gmail_message_id));
    const withFiles = new Set(result.value.filter(m => m.hasAttachments).map(m => m.id));
    for (let i = 0; i < received.length; i += 4) {
      await Promise.all(received.slice(i, i + 4).map(async row => {
        if (withFiles.has(row.gmail_message_id)) {
          row.attachments = (await files(token, row.gmail_message_id)).map(f => ({
            filename: f.name, size: f.size, mimeType: f.contentType,
          }));
        }
      }));
    }
    if (received.length) {
      const insert = await db.from("email_messages").upsert(received, {
        onConflict: "email_account_id,gmail_message_id", ignoreDuplicates: true,
      }).select("id");
      if (insert.error) throw new Error("Enregistrement des messages Outlook impossible.");
      newCount = insert.data.length;
    }
  }
  await db.from("email_accounts").update({ last_sync_at: new Date().toISOString() }).eq("id", account.id);
  return { newCount, total: rows.length };
}
