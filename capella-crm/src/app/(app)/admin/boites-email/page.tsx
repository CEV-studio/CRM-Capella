import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { hasAnyPermission } from "@/lib/permissions";
import { canConfigure, managedByEnvironment, outlookSettings, redirect } from "@/lib/outlook-settings";
import { mailDate, mailboxColumns, MailboxStatus, Notice } from "@/components/mailbox-status";
import { attribuerBoitePartagee, retirerBoitePartagee, configurerMicrosoft } from "./actions";

export const dynamic = "force-dynamic";
const eventText:Record<string,string> = {
  connected:"Connexion", disconnected:"Déconnexion", reauth:"Autorisation à renouveler",
  temporary:"Vérification en échec", configuration:"Configuration à vérifier", restored:"Accès rétabli",
};
const inputStyle = "mt-1 h-10 w-full rounded-lg border border-navy-200 bg-white px-3 text-sm font-normal";
const panel = "mt-5 rounded-xl border border-navy-100 bg-white p-5";
const primary = "inline-flex items-center rounded-lg bg-star-500 px-4 py-2 text-sm font-semibold text-white hover:bg-star-600";

export default async function BoitesEmailPage({searchParams}:{searchParams:Promise<{outlook?:string}>}) {
  await requireAdmin();
  const query = await searchParams;
  const supabase = await createClient();
  const [accountsResult,profilesResult,membersResult,eventsResult,config] = await Promise.all([
    supabase.from("email_accounts").select(mailboxColumns).order("connected_at",{ascending:false}),
    supabase.from("profiles").select("id, full_name, email, permissions, is_active").order("full_name"),
    supabase.from("email_account_members").select("*").order("created_at"),
    supabase.from("atlas_mail_events").select("id,account_id,event,at_time").order("at_time",{ascending:false}).limit(20),
    outlookSettings(),
  ]);
  const all = accountsResult.data ?? [];
  const profiles = (profilesResult.data ?? []).filter(p=>hasAnyPermission(p,["email","administration","crm","terrain"]));
  const members = membersResult.data ?? [];
  const profileById = new Map((profilesResult.data ?? []).map(p=>[p.id,p]));
  const accountById = new Map(all.map(box=>[box.id,box]));
  const personal = all.filter(box=>!box.is_shared);
  const accounts = all.filter(box=>box.is_shared);
  const tracked = all.filter(box=>box.provider==="outlook"||box.provider==="ovh");
  const attention = tracked.filter(box=>box.is_active && (box.connection_error || (box.provider==="outlook"&&!config))).length;
  const active = tracked.filter(box=>box.is_active).length - attention;
  const missing = profiles.filter(p=>hasAnyPermission(p,["crm","terrain"])&&!personal.some(box=>box.provider==="ovh" && box.is_active && box.owner_profile_id===p.id));
  const configured = !!config;
  return <main className="mx-auto w-full max-w-5xl px-5 py-7">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="font-display text-2xl font-bold text-navy-800">Connexions e-mail</h1>
      <a className="text-sm font-semibold text-star-600 underline" href="/email?vue=comptes">Mes adresses</a>
    </div>
    <p className="mt-1 text-sm text-grey-brand">Accès des boîtes à Atlas · heures de Paris. Vérification à la connexion, à l’usage ou à la demande.</p>
    <Notice code={query.outlook}/>
    <details className={panel} open={false}>
      <summary className="cursor-pointer font-semibold text-navy-800">Ancienne intégration Microsoft 365 · {configured?"Configuration enregistrée":"Activer Outlook"}</summary>
      <div className="mt-4 space-y-3 text-sm">
        <p>Dans <a href="https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade" target="_blank" rel="noopener noreferrer" className="font-semibold underline">Microsoft Entra</a>, créez ou ouvrez l’application Atlas. Ajoutez cette URL de redirection Web.</p>
        <code className="block break-all rounded-lg bg-navy-50 p-3">{redirect}</code>
        <p>Autorisations déléguées Microsoft Graph · User.Read, Mail.Read, Mail.Send et offline_access. Utilisez l’identifiant du locataire Capella pour limiter l’accès à votre organisation.</p>
        {canConfigure ? <form action={configurerMicrosoft} className="grid gap-3">
          <label>ID de l’application (client)<input className={inputStyle} name="client" required defaultValue={config?.client} placeholder="Identifiant de l’application Atlas"/></label>
          <label>ID de l’annuaire (locataire)<input className={inputStyle} name="tenant" required defaultValue={config?.endpoint.split("/")[3]} placeholder="Identifiant ou domaine Microsoft 365"/></label>
          <label>Valeur du secret client<input className={inputStyle} name="secret" type="password" autoComplete="new-password" maxLength={1024} required placeholder={configured?"Nouveau secret pour remplacer la configuration":"Valeur générée dans Certificats et secrets"}/></label>
          <p className="text-xs text-grey-brand">Le secret est chiffré sur le serveur. Modifier l’application peut nécessiter de reconnecter les adresses.</p>
          <div><button className={primary}>{configured?"Remplacer la configuration":"Enregistrer la configuration"}</button></div>
        </form> : <p>{managedByEnvironment?"Configuration gérée sur le serveur.":"Configuration indisponible sur cet environnement. Vérifiez la clé de chiffrement du serveur."}</p>}
      </div>
    </details>
    {accountsResult.error || profilesResult.error || membersResult.error || eventsResult.error ?
      <p className={panel} role="alert">Impossible de charger le suivi des boîtes. Actualisez la page.</p> : <>
    <div className="mt-5 grid gap-3 sm:grid-cols-3">
      {[[active,"Boîtes connectées"],[attention,"Accès à vérifier"],[tracked.length-active-attention,"Boîtes déconnectées"]].map(([n,label])=>
        <div className="rounded-xl border border-navy-100 bg-white p-4" key={label}><strong className="text-2xl text-navy-800">{n}</strong><p className="text-sm text-grey-brand">{label}</p></div>)}
    </div>
    <details className={panel}>
      <summary className="cursor-pointer font-semibold text-navy-800">Utilisateurs sans boîte OVH · {missing.length}</summary>
      <ul className="mt-3 space-y-1 text-sm">{missing.map(p=><li className="break-all" key={p.id}>{p.full_name} · {p.email}</li>)}</ul>
    </details>
    <section className={panel}>
      <h2 className="font-semibold text-navy-800">Adresses personnelles</h2>
      <p className="mt-1 text-sm text-grey-brand">Chaque commercial connecte sa boîte @smart-electricite.fr depuis Messagerie → Gérer mes adresses, sans intervention de l’administration.</p>
      {personal.map(box=><div key={box.id} className="mt-4 border-t border-navy-100 pt-4">
        <p className="mb-1 text-sm text-grey-brand">{profileById.get(box.owner_profile_id || "")?.full_name || "Sans titulaire"}</p>
        <MailboxStatus box={box} admin configured={configured}/>
      </div>)}
    </section>
    <section className={panel}>
      <h2 className="font-semibold text-navy-800">Boîtes partagées dans Atlas</h2>
      <p className="my-2 text-sm text-grey-brand">Connectez un compte Microsoft dédié avec ses propres identifiants, puis choisissez les utilisateurs autorisés à lire et envoyer des messages.</p>
      {configured && <a className={primary} href="/api/outlook/connect?mode=shared">Connecter une boîte d’équipe</a>}
    </section>
    <div className="mt-5 space-y-5">
      {accounts.map((account) => {
        const accountMembers = members.filter(member => member.email_account_id === account.id);
        const availableProfiles = profiles.filter(profile => hasAnyPermission(profile,["email","administration"]) && !accountMembers.some(member=>member.profile_id===profile.id));
        return (<section key={account.id} className="rounded-xl border border-navy-100 bg-white p-5">
          <MailboxStatus box={account} admin configured={configured}/>
              {accountMembers.length ? (
                <div className="mt-4 space-y-2">
                  {accountMembers.map((member) => {
                    const profile = profileById.get(member.profile_id);
                    return (
                      <div key={member.profile_id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-navy-50 px-3 py-2">
                        <div className="text-sm text-navy-800">
                          <strong>{profile?.full_name || "Utilisateur"}</strong>
                          <span className="ml-2 text-xs text-grey-brand">{profile?.email || ""}{member.is_default ? " · prioritaire" : ""}</span>
                        </div>
                        <form action={retirerBoitePartagee}>
                          <input type="hidden" name="account_id" value={account.id} />
                          <input type="hidden" name="profile_id" value={member.profile_id} />
                          <button className="text-xs font-semibold text-red-700 underline underline-offset-2">Retirer l’accès</button>
                        </form>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-4 text-sm text-grey-brand">Aucun commercial n’a accès à cette boîte pour le moment.</p>
              )}

              {account.is_active && availableProfiles.length ? (
                <form action={attribuerBoitePartagee} className="mt-4 flex flex-wrap items-end gap-3 border-t border-navy-100 pt-4">
                  <input type="hidden" name="account_id" value={account.id} />
                  <label className="grid min-w-0 gap-1 text-xs font-semibold text-navy-700">
                    Donner accès à
                    <select name="profile_id" required className="h-9 w-full max-w-72 rounded-lg border border-navy-200 bg-white px-3 text-sm font-normal">
                      <option value="">Choisir un utilisateur</option>
                      {availableProfiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.full_name} — {profile.email}</option>)}
                    </select>
                  </label>
                  <label className="flex h-9 items-center gap-2 text-xs text-navy-700">
                    <input type="checkbox" name="is_default" /> Prioritaire si aucune boîte personnelle
                  </label>
                  <button className="h-9 rounded-lg bg-navy-800 px-4 text-sm font-semibold text-white hover:bg-navy-700">Autoriser</button>
                </form>
              ) : null}
            </section>
          );
        })}

    </div>
    <section className={panel}>
      <h2 className="font-semibold text-navy-800">Historique des connexions OVH et Outlook</h2>
      {!eventsResult.data?.length && <p className="mt-2 text-sm text-grey-brand">Aucun événement enregistré.</p>}
      {eventsResult.data?.map(e=><div key={e.id} className="mt-3 flex flex-wrap justify-between gap-2 border-t border-navy-100 pt-3 text-sm">
        <span className="break-all">{accountById.get(e.account_id)?.email}</span><strong>{eventText[e.event]}</strong>
        <time>{mailDate(e.at_time)}</time>
      </div>)}
    </section>
    </>}
  </main>;
}
