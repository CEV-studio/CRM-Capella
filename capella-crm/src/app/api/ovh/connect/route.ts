import { ovhOrigin } from "@/lib/ovh-origin";
import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";
import { canAccessPath } from "@/lib/permissions";
import { connectOvh, MailError } from "@/lib/ovh-connection";

export const runtime="nodejs";
export async function POST(request:Request) {
  const profile=await requireProfile();
  if(!canAccessPath(profile,"/api/ovh") || !ovhOrigin(request))
    return NextResponse.json({error:"Accès refusé."},{status:403});
  try {
    const form=await request.formData();
    await connectOvh(profile,String(form.get("address")||""),String(form.get("password")||""));
    return NextResponse.json({ok:true},{headers:{"Cache-Control":"no-store"}});
  } catch(e) {
    return NextResponse.json({error:e instanceof MailError?e.message:"Connexion OVH indisponible. Réessayez plus tard."},
      {status:400,headers:{"Cache-Control":"no-store"}});
  }
}
