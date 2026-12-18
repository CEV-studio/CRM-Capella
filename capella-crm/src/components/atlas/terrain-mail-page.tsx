import Link from "next/link";
import {notFound} from "next/navigation";
import {createClient} from "@/lib/supabase/server";
import {getGmailAccountForProfile} from "@/lib/gmail-account";
import {hasPermission} from "@/lib/permissions";
import {terrainRecipients,uuid} from "@/lib/terrain-mail";
import type {Profile} from "@/lib/domain/database.types";
import {TerrainMail} from "./terrain-mail";

export async function TerrainMailPage({id,profile,today}:{id:string;profile:Profile;today:string}){
 if(!uuid.test(id))notFound();
 const db=await createClient();
 const [rows,box,templates]=await Promise.all([
  terrainRecipients(profile,"batch_id",id),getGmailAccountForProfile(profile.id,"send",true).catch(()=>null),
  db.from("email_templates").select("id,name,subject,body").eq("is_active",true).order("sort_order").order("name")
 ]);
 if(!rows.length)notFound();
 const sender=box&&box.connection_error!=="reauth"?{id:box.id,email:box.email}:null;
 return <main className="mx-auto max-w-6xl space-y-4 px-4 py-6 text-sm text-navy-800 sm:px-6">
  <header className="flex flex-wrap items-center justify-between gap-3">
   <div><Link href="/prospection/terrain?vue=visites" className="font-semibold text-star-700">← Mes visites</Link>
    <h1 className="mt-2 text-2xl font-bold">E-mails de suivi</h1>
    <p>Un message individuel par contact, enregistré sur sa fiche.</p></div>
   {hasPermission(profile,"administration")&&<Link className="font-semibold text-star-700" href="/admin/emails">Gérer les modèles →</Link>}
  </header>
  {!sender&&<div className="rounded-xl bg-amber-50 p-4 text-amber-900">Connectez votre boîte OVH pour envoyer ces messages. <Link className="font-semibold underline" href="/email?vue=comptes">Mon compte e-mail →</Link></div>}
  {templates.error&&<p role="alert">Modèles indisponibles. Actualisez la page.</p>}
  <TerrainMail rows={rows} templates={templates.data||[]} sender={sender} today={today}/>
 </main>;
}
