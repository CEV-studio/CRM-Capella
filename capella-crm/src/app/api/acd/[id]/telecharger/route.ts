import { NextResponse } from "next/server";
import { requireAdv } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { GET as generate } from "../route";

export async function GET(request:Request,context:{params:Promise<{id:string}>}){
  await requireAdv();
  const pdf=await generate(request,context);
  if(!pdf.ok)return pdf;
  const {id}=await context.params;
  const supabase=await createClient();
  const {error}=await supabase.rpc("adv_acd_download",{p_id:id});
  if(error)return new NextResponse("Impossible d’enregistrer le téléchargement de l’ACD.",{status:500});
  return pdf;
}
