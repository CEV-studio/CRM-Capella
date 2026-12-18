import { NextRequest, NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";
import { hasAnyPermission, hasPermission } from "@/lib/permissions";
import { outlookSettings } from "@/lib/outlook-settings";
import { connectOutlook } from "@/lib/outlook";

export async function GET(request: NextRequest) {
  const profile = await requireProfile();
  const { origin, searchParams } = new URL(request.url);
  const [user, state, verifier, mode] = (request.cookies.get("outlook_oauth")?.value || "").split("|");
  const shared = mode === "shared";
  const code = searchParams.get("code");
  const done = (status: string) => {
    const res = NextResponse.redirect(new URL((shared ? "/admin/boites-email" : "/email") + "?outlook=" + status, origin));
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("Referrer-Policy","no-referrer");
    res.cookies.set("outlook_oauth", "", { path: "/api/outlook", maxAge: 0 });
    return res;
  };
  if (!hasAnyPermission(profile, ["email", "administration"]) || (shared && !hasPermission(profile, "administration")) ||
      (await outlookSettings())?.origin !== origin ||
      !code || !verifier || !state || profile.id !== user || searchParams.get("state") !== state) {
    return done("refuse");
  }
  try {
    await connectOutlook(profile, code, verifier, shared);
    return done("connecte");
  } catch {
    return done("erreur");
  }
}
