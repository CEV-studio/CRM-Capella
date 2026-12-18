import type { EmailAccount } from "@/lib/domain/database.types";

export const mailboxColumns = "id,email,owner_profile_id,is_active,is_shared,provider,connected_at,checked_at,last_sync_at,disconnected_at,connection_error,selected_at";
type Mailbox = Pick<EmailAccount, "id" | "email" | "is_active" | "is_shared" | "provider" | "connected_at" |
  "checked_at" | "last_sync_at" | "disconnected_at" | "connection_error">;

const notifications: Record<string,string> = {
  connecte:"Boîte Outlook connectée. Vérifiez l’adresse avant votre premier envoi.",
  deconnecte:"Accès retiré dans Atlas. Les messages déjà synchronisés sont conservés.",
  refuse:"Autorisation annulée ou expirée. Relancez la connexion depuis Atlas.",
  configuration:"L’application Microsoft doit être configurée pour cette adresse du CRM.",
  erreur:"Opération impossible. Vérifiez le compte Microsoft, les autorisations et le titulaire de cette adresse.",
  verifie:"Le serveur a confirmé l’accès à cette boîte.",
  echec:"Vérification impossible. Consultez le statut de la boîte puis réessayez.",
  choisi:"Adresse d’envoi et de synchronisation mise à jour.",
  parametres:"Configuration enregistrée. Connectez une adresse pour valider l’autorisation Microsoft.",
  invalide:"Configuration refusée. Vérifiez les identifiants de l’application et du locataire Microsoft.",
};

export function Notice({code}:{code?:string}) {
  if (!code || !Object.hasOwn(notifications,code)) return null;
  const ok = ["connecte","deconnecte","verifie","choisi","parametres"].includes(code);
  return <p role="status" className={`mt-4 rounded-lg px-4 py-3 text-sm ${ok?"bg-green-50 text-green-800":"bg-amber-50 text-amber-900"}`}>{notifications[code]}</p>;
}

export function mailDate(value:string|null) {
  return value ? new Date(value).toLocaleString("fr-FR",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Paris"}) : "Jamais";
}

export function MailboxStatus({box,admin=false,primary=false,configured=false,readOnly=false}:{
  box:Mailbox;admin?:boolean;primary?:boolean;configured?:boolean;readOnly?:boolean;
}) {
  const outlook = box.provider === "outlook";
  const ovh=box.provider==="ovh";
  const issue = box.connection_error;
  const label = !box.is_active ? "Déconnectée" : !outlook && !ovh ? "Gmail · existante" :
    issue === "reauth" ? "À reconnecter" : issue === "temporary" ? "À revérifier" :
    issue === "configuration" || (!ovh&&!configured) ? "Configuration requise" : "Connectée";
  const button = "rounded-lg border border-navy-200 px-3 py-2 text-xs font-semibold text-navy-700 hover:bg-navy-50";
  const returnTo = admin ? "/admin/boites-email" : "/email";
  const inputs = <><input type="hidden" name="account_id" value={box.id}/><input type="hidden" name="return_to" value={returnTo}/></>;
  return <div>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h3 className="break-all font-semibold text-navy-800">{box.email}</h3>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
          <span className={`rounded-full px-2 py-1 font-medium ${!box.is_active?"bg-gray-100 text-gray-700":issue||(!ovh&&(!configured||!outlook))?"bg-amber-50 text-amber-900":"bg-green-50 text-green-800"}`}>{label}</span>
          {ovh && <span>OVH · IMAP / SMTP</span>}{outlook && <span>Outlook</span>}{primary && <strong>Adresse utilisée</strong>}
        </div>
      </div>
      {!readOnly && !(ovh && admin) && <div className="flex flex-wrap items-center gap-2">
        {ovh && box.is_active && <form action="/api/ovh/sync" method="post" className="flex flex-wrap gap-2">
          {inputs}<button name="action" value="check" className={button}>Vérifier</button>
          {!primary&&<button name="action" value="select" className={button}>Utiliser cette adresse</button>}
        </form>}
        {ovh && <a className={button} href={"/email?vue=comptes&adresse="+box.id+"#ovh"}>{box.is_active?"Actualiser le mot de passe":"Reconnecter"}</a>}
        {box.is_active && outlook && configured && <form action="/api/outlook/check" method="post" className="flex flex-wrap gap-2">
          {inputs}<button className={button}>Vérifier</button>
          {!admin && !primary && !issue && <button name="action" value="select" className={button}>Utiliser cette adresse</button>}
        </form>}
        {outlook && configured && (!admin || box.is_shared) && (!box.is_active || issue) &&
          <a className={button} href={box.is_shared?"/api/outlook/connect?mode=shared":"/api/outlook/connect"}>Reconnecter</a>}
        {box.is_active && <details className="text-xs">
          <summary className="cursor-pointer p-2 text-red-700">Déconnecter</summary>
          <form action={ovh?"/api/ovh/sync":"/api/outlook/disconnect"} method="post" className="mt-2 max-w-xs">
            {inputs}<input type="hidden" name="action" value="disconnect"/><p className="mb-2">Les envois et la synchronisation de cette adresse s’arrêteront dans Atlas.</p>
            <button className={button}>Confirmer la déconnexion</button>
          </form>
        </details>}
      </div>}
    </div>
    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-grey-brand">
      <span>Connexion · {mailDate(box.connected_at)}</span>
      {(outlook||ovh) && <span>Vérification · {mailDate(box.checked_at)}</span>}
      <span>Synchronisation · {mailDate(box.last_sync_at)}</span>
      {box.disconnected_at && <span>Déconnexion · {mailDate(box.disconnected_at)}</span>}
    </div>
  </div>;
}
