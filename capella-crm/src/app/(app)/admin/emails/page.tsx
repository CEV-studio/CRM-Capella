import { hasPermission } from '@/lib/permissions';
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { creerTemplate, modifierTemplate, supprimerTemplate, enregistrerSignature, supprimerSignature } from "./actions";
import { SignatureEditor } from "@/components/signature-editor";
import type { EmailSignature, EmailTemplate, Profile } from "@/lib/domain/database.types";

export const dynamic = "force-dynamic";

import { TemplateEditor } from "@/components/atlas/mail-editor";

export default async function AdminEmailsPage({searchParams}:{searchParams:Promise<{modele?:string}>}) {
  const {modele}=await searchParams;
  await requireAdmin();
  const supabase = await createClient();

  const [
    { data: templateData, error: templateError },
    { data: signatureData },
    { data: profileData },
  ] = await Promise.all([
    supabase.from("email_templates").select("*").order("sort_order").order("name"),
    supabase.from("email_signatures").select("*").order("created_at"),
    supabase.from("profiles").select("id, full_name, email, permissions, is_active").eq("is_active", true).order("full_name"),
  ]);

  const templates = (templateData ?? []) as EmailTemplate[];
  const signatures = (signatureData ?? []) as EmailSignature[];
  const profiles = (profileData ?? []) as Pick<Profile, "id" | "full_name" | "email" | "permissions" | "is_active">[];
  const signatureDefault = signatures.find((s) => !s.profile_id) ?? null;
  const signatureParProfil = new Map(signatures.filter((s) => s.profile_id).map((s) => [s.profile_id as string, s]));

  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-8">
      <h1 className="font-display text-2xl font-bold text-navy-800">Modèles et signatures</h1>
      <a className="mt-4 inline-flex text-sm font-semibold text-star-600 underline" href="/admin/boites-email">Gérer les connexions e-mail</a>
      <section className="mt-6 space-y-3">
        <h2 className="font-semibold text-navy-800">Modèles d’e-mail</h2>
        <p className="text-sm">Ces modifications sont partagées avec toute l’équipe. Les versions personnelles restent prioritaires. Les champs obligatoires manquants bloquent l’envoi.</p>
        {modele&&<p role="status" className="rounded-lg bg-navy-50 p-3 text-sm">{modele==="ok"?"Modèle enregistré.":modele==="supprime"?"Modèle supprimé.":modele==="invalide"?"Vérifiez les champs et les balises.":"Modification impossible. Vous pouvez désactiver un modèle déjà utilisé."}</p>}
        <details className="rounded-xl border border-star-200 bg-white p-5" key={templates.length}>
          <summary className="cursor-pointer font-semibold text-star-700">+ Créer un modèle</summary>
          <TemplateEditor action={creerTemplate}/>
        </details>
        {templates.map(template=><details key={template.id+template.updated_at} className="rounded-xl border border-navy-100 bg-white p-5">
          <summary className="cursor-pointer break-words font-semibold">{template.name} <span className="ml-2 inline-block rounded-lg border border-star-200 px-3 py-1 text-sm text-star-700">Modifier le modèle</span> <span className="ml-2 text-xs text-grey-brand">{template.is_active?"Actif":"Inactif"}</span></summary>
          <TemplateEditor template={template} action={modifierTemplate}/>
          <details className="mt-4 text-xs text-red-700"><summary className="cursor-pointer">Supprimer le modèle</summary>
           <form action={supprimerTemplate} className="mt-2"><input type="hidden" name="id" value={template.id}/><button className="underline">Confirmer la suppression</button></form>
          </details>
        </details>)}
        {templateError&&<p role="alert">Impossible de charger les modèles.</p>}
      </section>
      <section className="mt-6 rounded-xl border border-navy-100 bg-white p-5">
        <h2 className="font-semibold text-navy-800">Signatures CRM</h2>
        

        <div className="mt-5 rounded-xl border border-star-200 bg-star-50/30 p-4">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-navy-800">Signature par défaut de l’équipe</h3>
            
          </div>
          <form action={enregistrerSignature} className="grid gap-3">
            <input type="hidden" name="profile_id" value="default" />
            <input name="name" defaultValue={signatureDefault?.name || "Signature Capella Energy"} className="h-9 rounded-lg border border-navy-200 bg-white px-3 text-sm" />
            <SignatureEditor name="html" initialHtml={signatureDefault?.html || ""} />
            <div className="flex gap-3">
              <button className="h-9 rounded-lg bg-navy-800 px-4 text-sm font-semibold text-white hover:bg-navy-700">Enregistrer la signature</button>
            </div>
          </form>
          {signatureDefault ? (
            <form action={supprimerSignature} className="mt-2">
              <input type="hidden" name="id" value={signatureDefault.id} />
              <button className="text-xs text-red-700 underline underline-offset-2">Supprimer la signature par défaut</button>
            </form>
          ) : null}
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          {profiles.map((profile) => {
            const signature = signatureParProfil.get(profile.id) ?? null;
            return (
              <div key={profile.id} className="rounded-xl border border-navy-100 p-4">
                <div className="mb-3">
                  <h3 className="text-sm font-semibold text-navy-800">{profile.full_name}</h3>
                  <p className="text-xs text-grey-brand">{profile.email} · {hasPermission(profile,'administration') ? "Administrateur" : "Commercial"}</p>
                </div>
                <form action={enregistrerSignature} className="grid gap-3">
                  <input type="hidden" name="profile_id" value={profile.id} />
                  <input name="name" defaultValue={signature?.name || `Signature ${profile.full_name}`} className="h-9 rounded-lg border border-navy-200 px-3 text-sm" />
                  <SignatureEditor name="html" initialHtml={signature?.html || ""} />
                  <button className="h-9 justify-self-start rounded-lg bg-navy-800 px-4 text-sm font-semibold text-white hover:bg-navy-700">Enregistrer</button>
                </form>
                {signature ? (
                  <form action={supprimerSignature} className="mt-2">
                    <input type="hidden" name="id" value={signature.id} />
                    <button className="text-xs text-red-700 underline underline-offset-2">Supprimer cette signature</button>
                  </form>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

    </main>
  );
}
