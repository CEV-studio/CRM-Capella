import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { decryptRefreshToken, encryptRefreshToken } from "@/lib/mail-secrets";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const redirect = process.env.MICROSOFT_REDIRECT_URI?.trim() || "https://crm.capellaenergy.fr/api/outlook/callback";
export const managedByEnvironment = Boolean(process.env.MICROSOFT_CLIENT_ID?.trim() || process.env.MICROSOFT_CLIENT_SECRET?.trim());
export const canConfigure = !managedByEnvironment && !!process.env.GMAIL_TOKEN_ENCRYPTION_KEY?.trim() && process.env.VERCEL_ENV !== "preview";

function settings(client: string, tenant: string, secret: string) {
  if (!uuid.test(client) || !secret || !process.env.GMAIL_TOKEN_ENCRYPTION_KEY?.trim() ||
    !(uuid.test(tenant) || /^(common|organizations|consumers)$/i.test(tenant) ||
    /^[a-z0-9][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$/i.test(tenant))) return null;
  try {
    const url = new URL(redirect);
    if (redirect !== url.origin + "/api/outlook/callback" ||
        (url.protocol !== "https:" && !(url.hostname === "localhost" && url.protocol === "http:"))) return null;
    return { client, secret, redirect, origin: url.origin, endpoint: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0` };
  } catch { return null; }
}

export async function outlookSettings() {
  if (managedByEnvironment) return settings(process.env.MICROSOFT_CLIENT_ID?.trim() || "",
    process.env.MICROSOFT_TENANT_ID?.trim() || "", process.env.MICROSOFT_CLIENT_SECRET?.trim() || "");
  if (!canConfigure) return null;
  const { data, error } = await createAdminClient().from("atlas_microsoft_settings")
    .select("client_id,tenant_id,secret_enc").eq("singleton", true).maybeSingle();
  if (error || !data?.secret_enc) return null;
  try { return settings(data.client_id, data.tenant_id, decryptRefreshToken(data.secret_enc)); }
  catch { return null; }
}

// Appel réservé à l'action serveur après requireAdmin. Aucun secret renvoyé au navigateur.
export async function saveMicrosoftApp(client: string, tenant: string, secret: string) {
  if (!canConfigure || !settings(client, tenant, secret) || secret.length > 1024) return false;
  const { error } = await createAdminClient().from("atlas_microsoft_settings").upsert({
    singleton: true, client_id: client, tenant_id: tenant,
    secret_enc: encryptRefreshToken(secret), updated_at: new Date().toISOString(),
  }, { onConflict: "singleton" });
  return !error;
}
