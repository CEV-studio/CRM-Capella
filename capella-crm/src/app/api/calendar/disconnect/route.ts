import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

function safeReturnTo(value: string, origin: string): string {
  if (value.includes("\\") || !value.startsWith("/") || value.startsWith("//")) return "/parametres";
  try {
    if (new URL(value, origin).origin !== origin) return "/parametres";
  } catch {
    return "/parametres";
  }
  return value;
}

export async function POST(request: Request) {
  const profile = await requireProfile();
  const origin = new URL(request.url).origin;
  const form = await request.formData();
  const returnTo = safeReturnTo(String(form.get("returnTo") || "/parametres"), origin);
  const admin = createAdminClient();
  await admin.from("calendar_accounts").update({ is_active: false }).eq("profile_id", profile.id);
  const url = new URL(returnTo, origin);
  url.searchParams.set("calendar", "deconnecte");
  return NextResponse.redirect(url, 303);
}
