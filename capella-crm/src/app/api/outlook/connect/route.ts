import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";
import { hasAnyPermission, hasPermission } from "@/lib/permissions";
import { startOutlook } from "@/lib/outlook";

export async function GET(request: Request) {
  const profile = await requireProfile();
  const origin = new URL(request.url).origin;
  const shared = new URL(request.url).searchParams.get("mode") === "shared";
  if (!hasAnyPermission(profile, ["email", "administration"]) || (shared && !hasPermission(profile, "administration"))) {
    return NextResponse.json({error:"Accès refusé."}, {status:403});
  }
  const setup = await startOutlook(profile.id, origin, shared);
  if (!setup) return NextResponse.redirect(new URL((shared ? "/admin/boites-email" : "/email") + "?outlook=configuration", origin));
  const result = NextResponse.redirect(setup.url);
  result.headers.set("Cache-Control", "no-store");
  result.cookies.set("outlook_oauth", setup.cookie, {
    httpOnly: true, secure: origin.startsWith("https:"), sameSite: "lax", path: "/api/outlook", maxAge: 600,
  });
  return result;
}
