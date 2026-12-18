import "server-only";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";
import { hasPermission, hasAnyPermission } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkOutlook } from "@/lib/outlook";

export async function manageMailbox(request: Request, action: "disconnect" | "check") {
  const profile = await requireProfile();
  const origin = new URL(request.url).origin;
  if (request.headers.get("origin") !== origin || !hasAnyPermission(profile, ["administration","email"])) {
    return NextResponse.json({error:"Accès refusé."},{status:403});
  }
  const form = await request.formData();
  const admin = hasPermission(profile,"administration");
  const path = admin && form.get("return_to") === "/admin/boites-email" ? "/admin/boites-email" : "/email";
  const done = (status:string) => NextResponse.redirect(new URL(path + "?outlook=" + status, origin),303);
  const db = createAdminClient();
  const { data: account } = await db.from("email_accounts").select("*")
    .eq("id", String(form.get("account_id") || "")).eq("is_active",true).maybeSingle();
  if (!account || (!admin && (account.is_shared || account.owner_profile_id !== profile.id))) {
    return done("erreur");
  }
  if (action === "check" && form.get("action") !== "select") {
    try {
      await checkOutlook(account);
      return done("verifie");
    } catch { return done("echec"); }
  }
  const disconnect = action === "disconnect";
  if (!disconnect && (account.owner_profile_id !== profile.id || account.is_shared || account.provider !== "outlook")) {
    return done("erreur");
  }
  const now = new Date().toISOString();
  const { error } = await db.from("email_accounts").update(disconnect
    ? { is_active:false, refresh_token_enc:"", connection_error:null, disconnected_at:now, connection_version:randomUUID() }
    : { selected_at:now }).eq("id",account.id).eq("connection_version",account.connection_version)
    .eq("is_active",true).select("id").single();
  return done(error ? "erreur" : disconnect ? "deconnecte" : "choisi");
}
