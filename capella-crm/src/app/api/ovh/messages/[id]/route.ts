import { ovhOrigin } from "@/lib/ovh-origin";
import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveMailTarget } from "@/lib/mail-target";

export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){
  const profile=await requireProfile();
  const origin=ovhOrigin(request);
  if(!origin)return NextResponse.json({error:"Accès refusé."},{status:403});
  const {id}=await params;
  const key=String((await request.formData()).get("target")||"");
  const link=await resolveMailTarget(key);
  const session=await createClient();
  const {data:m}=await session.from("email_messages").select("id,email_account_id,gmail_thread_id").eq("id",id)
    .is("prospect_id",null).is("affaire_id",null).maybeSingle();
  const db=createAdminClient();
  const fail=()=>NextResponse.json({error:"Rattachement impossible."},{status:400});
  if(!link||link.message||!m?.email_account_id||!m.gmail_thread_id)return fail();
  const {data:box}=await db.from("email_accounts").select("id").eq("id",m.email_account_id)
    .eq("provider","ovh").eq("owner_profile_id",profile.id).eq("is_shared",false).maybeSingle();
  if(!box)return fail();
  const {data,error}=await db.from("email_messages").update({prospect_id:link.prospect_id,affaire_id:link.affaire_id})
    .eq("email_account_id",box.id).eq("gmail_thread_id",m.gmail_thread_id)
    .is("prospect_id",null).is("affaire_id",null).select("id");
  if(error||!data?.length)return fail();
  return NextResponse.redirect(new URL("/popup/email/"+key,origin),303);
}
