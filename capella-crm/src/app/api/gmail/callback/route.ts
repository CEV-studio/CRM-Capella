import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { encryptRefreshToken } from "@/lib/gmail";
import { exchangeCalendarCode, getGoogleAccountEmail, GOOGLE_CALENDAR_SCOPE } from "@/lib/calendar";

function safeReturnTo(value: string | undefined, fallback = "/email"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return fallback;
  return value;
}

function redirectWithParams(origin: string, returnTo: string, params: Record<string, string>) {
  const url = new URL(returnTo, origin);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  return NextResponse.redirect(url);
}

export async function GET(request: Request) {
  const profile = await requireProfile();
  const url = new URL(request.url);
  const origin = url.origin;
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");
  const store = await cookies();

  // Google Calendar réutilise ce callback OAuth, mais reste isolé par profil.
  const calendarState = store.get("calendar_oauth_state")?.value;
  if (state && calendarState && state === calendarState) {
    const returnTo = safeReturnTo(store.get("calendar_oauth_return")?.value, "/agenda");
    store.delete("calendar_oauth_state");
    store.delete("calendar_oauth_return");

    if (oauthError) return redirectWithParams(origin, returnTo, { calendar: "erreur", message: oauthError });
    if (!code) return redirectWithParams(origin, returnTo, { calendar: "erreur", message: "Code OAuth Google manquant." });

    try {
      const token = await exchangeCalendarCode(origin, code);
      const email = await getGoogleAccountEmail(token.access_token!);
      const admin = createAdminClient();
      const { error } = await admin.from("calendar_accounts").upsert({
        profile_id: profile.id,
        email,
        refresh_token_enc: encryptRefreshToken(token.refresh_token!),
        scope: token.scope || GOOGLE_CALENDAR_SCOPE,
        is_active: true,
        connected_at: new Date().toISOString(),
      }, { onConflict: "profile_id" });
      if (error) throw new Error(error.message);
      return redirectWithParams(origin, returnTo, { calendar: "connecte" });
    } catch (error) {
      return redirectWithParams(origin, returnTo, {
        calendar: "erreur",
        message: error instanceof Error ? error.message : "Connexion Google Calendar impossible.",
      });
    }
  }

  return NextResponse.redirect(new URL("/email?vue=comptes", origin));
}
