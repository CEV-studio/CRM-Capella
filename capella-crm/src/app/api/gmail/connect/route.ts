import { NextResponse } from "next/server";

// Les anciens favoris ouvrent désormais la connexion Microsoft.
export function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("mode") === "shared" ? "?mode=shared" : "";
  return NextResponse.redirect(new URL("/api/outlook/connect" + mode, url.origin));
}
