import { qualify } from "@/components/atlas/qualify";
import { ovhOrigin } from "@/lib/ovh-origin";

// A note cannot reorder the queue. Return a lightweight confirmation without
// initializing the server action renderer. Use the same guarded write.
export async function POST(request: Request) {
  if (!ovhOrigin(request)) return new Response(null, { status: 403 });
  if (Number(request.headers.get("content-length")) > 1_048_576) return new Response(null, { status: 413 });
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return new Response(null, { status: 415 });
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body.id !== "string" || typeof body.updated !== "string" || typeof body.reason !== "string") {
    return new Response(null, { status: 400 });
  }
  const result = await qualify({ mode: "Note", id: body.id, updated: body.updated, reason: body.reason });
  if (typeof result === "string") return Response.json({ error: result }, { status: 400 });
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
