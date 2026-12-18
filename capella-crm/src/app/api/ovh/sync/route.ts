import { ovhOrigin } from "@/lib/ovh-origin";
import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { syncOvh } from "@/lib/ovh-mail";
import { withOvh, verify, MailError } from "@/lib/ovh-connection";
import { canAccessPath } from "@/lib/permissions";

export const maxDuration=60;
export async function POST(request:Request) {
  const profile=await requireProfile();
  const origin=ovhOrigin(request);
  if(!canAccessPath(profile,"/api/ovh") || !origin)
    return NextResponse.json({error:"Accès refusé."},{status:403});
  const form=await request.formData();
  const action=form.get("action");
  const db=createAdminClient();
  const {data:account}=await db.from("email_accounts").select("*").eq("id",String(form.get("account_id")||""))
    .eq("provider","ovh").eq("is_active",true).eq("owner_profile_id",profile.id).eq("is_shared",false).maybeSingle();
  const done=(code:string)=>NextResponse.redirect(new URL("/email?vue=comptes&ovh="+code,origin),303);
  if(!account)return action==="sync"?NextResponse.json({error:"Boîte introuvable."},{status:404}):done("erreur");
  if(action==="select"){
    const {error}=await db.from("email_accounts").update({selected_at:new Date().toISOString()})
      .eq("id",account.id).eq("connection_version",account.connection_version).select("id").single();
    return done(error?"erreur":"choisi");
  }
  if(action==="check"){
    try{await withOvh(account,verify);return done("verifie");}catch{return done("echec");}
  }
  if(action==="disconnect"){
    const {error}=await db.from("email_accounts").update({is_active:false,refresh_token_enc:"",connection_error:null,
      disconnected_at:new Date().toISOString(),connection_version:crypto.randomUUID()})
      .eq("id",account.id).eq("connection_version",account.connection_version).select("id").single();
    return done(error?"erreur":"deconnecte");
  }
  if(action!=="sync")return done("erreur");
  try{
    const result=await syncOvh(account,form.has("older")?"older":"recent");
    return NextResponse.json(result);
  }catch(e){return NextResponse.json({error:e instanceof MailError?e.message:"Synchronisation impossible."},{status:502});}
}
