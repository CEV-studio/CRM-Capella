// C18 : partnerContext contrôlait la session et créait le client de données.
// Ce lien historique vérifie l’accès ADV avant la redirection. Seule la page
// de destination lit les données dans la session de l’utilisateur.
import { requireProfile } from "@/lib/auth";
import { hasAnyPermission } from "@/lib/permissions";
import { notFound } from "next/navigation";
import { redirect } from "next/navigation";

export default async function Page({searchParams}:{searchParams:Promise<{q?:string}>}){
  const profile = await requireProfile();
  if (!hasAnyPermission(profile, ["administration", "adv"])) notFound();
  const {q}=await searchParams;
  redirect('/adv?vue=historique'+(q?'&q='+encodeURIComponent(q):''));
}
