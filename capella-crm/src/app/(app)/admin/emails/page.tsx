import { hasPermission } from '@/lib/permissions';
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { creerTemplate, modifierTemplate, supprimerTemplate, enregistrerSignature, supprimerSignature } from "./actions";
import { SignatureEditor } from "@/components/signature-editor";
import type { EmailSignature, EmailTemplate, Profile } from "@/lib/domain/database.types";

export const dynamic = "force-dynamic";

const BALISES = [
  "{{prenom}}", "{{nom}}", "{{societe}}", "{{email}}", "{{commercial}}", "{{ref}}",
  "{{siren}}", "{{pdl}}", "{{pce}}", "{{fournisseur}}", "{{date_echeance}}",
];

export default async function AdminEmailsPage() {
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
      <a className="mt-4 inline-flex text-sm font-semibold text-star-600 underline" href="/admin/boites-email">Gérer les connexions Outlook</a>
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

      <section className="mt-6 rounded-xl border border-navy-100 bg-white p-5">
        <h2 className="font-semibold text-navy-800">Balises disponibles</h2>
        <div className="mt-3 flex flex-wrap gap-2">{BALISES.map((b) => <code key={b} className="rounded bg-navy-50 px-2 py-1 text-xs text-navy-700">{b}</code>)}</div>
        
      </section>

      <section className="mt-6 rounded-xl border border-navy-100 bg-white p-5">
        <h2 className="font-semibold text-navy-800">Créer un template</h2>
        <form action={creerTemplate} className="mt-4 grid gap-3">
          <input name="name" required placeholder="Nom du template — ex. Envoi comparatif" className="h-10 rounded-lg border border-navy-200 px-3 text-sm" />
          <input name="subject" placeholder="Objet — ex. Votre étude {{societe}}" className="h-10 rounded-lg border border-navy-200 px-3 text-sm" />
          <textarea name="body" rows={7} placeholder="Bonjour {{prenom}}, ..." className="rounded-lg border border-navy-200 px-3 py-2 text-sm" />
          <div><button className="h-9 rounded-lg bg-star-500 px-4 text-sm font-semibold text-white hover:bg-star-600">Créer le template</button></div>
        </form>
      </section>

      <section className="mt-6 space-y-4">
        {templates.map((template) => (
          <div key={template.id} className="rounded-xl border border-navy-100 bg-white p-5">
            <form action={modifierTemplate} className="grid gap-3">
              <input type="hidden" name="id" value={template.id} />
              <div className="grid gap-3 sm:grid-cols-[1fr_120px_auto]">
                <input name="name" required defaultValue={template.name} className="h-10 rounded-lg border border-navy-200 px-3 text-sm font-semibold text-navy-800" />
                <input name="sort_order" type="number" defaultValue={template.sort_order} className="h-10 rounded-lg border border-navy-200 px-3 text-sm" title="Ordre" />
                <label className="flex items-center gap-2 text-sm text-navy-700"><input name="is_active" type="checkbox" defaultChecked={template.is_active} /> Actif</label>
              </div>
              <input name="subject" defaultValue={template.subject} className="h-10 rounded-lg border border-navy-200 px-3 text-sm" />
              <textarea name="body" rows={7} defaultValue={template.body} className="rounded-lg border border-navy-200 px-3 py-2 text-sm" />
              <div className="flex gap-2">
                <button className="h-9 rounded-lg bg-navy-800 px-4 text-sm font-semibold text-white hover:bg-navy-700">Enregistrer</button>
              </div>
            </form>
            <form action={supprimerTemplate} className="mt-2">
              <input type="hidden" name="id" value={template.id} />
              <button className="text-xs text-red-700 underline underline-offset-2">Supprimer le template</button>
            </form>
          </div>
        ))}
        {!templates.length && !templateError ? <p className="text-sm text-grey-brand">Aucun template pour le moment.</p> : null}
      </section>
    </main>
  );
}
