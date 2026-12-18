import { ovhOrigin } from "@/lib/ovh-origin";
import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";
import { resolveMailTarget } from "@/lib/mail-target";
import { hasAnyPermission } from "@/lib/permissions";
import { syncProspectEmailsFast } from "@/lib/gmail-sync-fast";
import { getGmailAccountForProfile } from "@/lib/gmail-account";
import { syncOvh } from "@/lib/ovh-mail";
import { MailError } from "@/lib/ovh-connection";

export const maxDuration=60;
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){
  const profile=await requireProfile();
  if(!ovhOrigin(request))return NextResponse.json({error:"Accès refusé."},{status:403});
  const target=await resolveMailTarget((await params).id);
  if(!target?.mail)return NextResponse.json({error:"Dossier introuvable ou sans adresse."},{status:404});
  const account=await getGmailAccountForProfile(profile.id,"read",!hasAnyPermission(profile,["email","administration"]));
  if(!account)return NextResponse.json({error:"Connectez votre boîte."},{status:400});
  try{
    const status=account.provider==="ovh"?await syncOvh(account,"recent",target.message?undefined:target.mail)
      : target.prospect_id?await syncProspectEmailsFast(target.prospect_id,target.mail,profile.id):{newCount:0,total:0};
    return NextResponse.json(status);
  }catch(e){return NextResponse.json({error:e instanceof MailError?e.message:"Synchronisation indisponible."},{status:502});}
}
