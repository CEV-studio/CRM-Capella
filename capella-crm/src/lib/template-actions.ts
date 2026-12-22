"use server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { hasAnyPermission } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { personalize, sampleFields, type MailContent, type Template } from "@/lib/mail-merge";

async function mailAccess() {
  const profile=await requireProfile();
  if(profile.must_change_password || !hasAnyPermission(profile,["administration","crm","terrain","email"]))return null;
  return {owner:profile.id, db:await createClient()};
}

export async function visibleTemplates():Promise<{data:Template[];error:boolean}> {
  const access=await mailAccess();
  if(!access)return {data:[],error:true};
  const {db,owner}=access;
  const [shared,personal]=await Promise.all([
    db.from("email_templates").select("id,name,subject,body").eq("is_active",true).order("sort_order").order("name"),
    db.from("email_template_overrides").select("template_id,subject,body").eq("profile_id",owner)
  ]);
  if(shared.error || personal.error)return {data:[],error:true};
  const byId=new Map(personal.data.map(t=>[t.template_id,t]));
  return {error:false,data:shared.data.map(t=>{
    const draft=byId.get(t.id);
    return draft?{...t,personal:true,subject:draft.subject,body:draft.body}:t;
  })};
}

// Le compositeur ne modifie que la version du compte connecté. Le modèle commun
// reste administré dans Modèles et signatures, même pour un administrateur.
export async function savePersonalTemplate(id:string,raw:MailContent|null):Promise<Template|null> {
  const access=await mailAccess();
  if(!access || typeof id!=="string" || !/^[a-f0-9-]{36}$/i.test(id))return null;
  const {db,owner}=access;
  const {data:shared}=await db.from("email_templates").select("id,name,subject,body")
    .eq("id",id).eq("is_active",true).maybeSingle();
  if(!shared)return null;
  let result:Template=shared;
  if(raw===null){
    const {error}=await db.from("email_template_overrides").delete().eq("profile_id",owner).eq("template_id",id);
    if(error)return null;
  }else{
    if(typeof raw?.subject!=="string" || typeof raw.body!=="string")return null;
    const subject=raw.subject.trim(),body=raw.body.trim();
    if(subject.length>500 || body.length>20000 || personalize({subject,body},sampleFields).invalid)return null;
    const {error}=await db.from("email_template_overrides").upsert({profile_id:owner,template_id:id,subject,body},
      {onConflict:"profile_id,template_id"}).select("template_id").single();
    if(error)return null;
    result={...shared,personal:true,subject,body};
  }
  revalidatePath("/popup/email/[id]","page");
  revalidatePath("/prospection/terrain");
  return result;
}
