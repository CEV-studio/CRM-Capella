import {MailChoice} from '@/components/atlas/mail-choice';
import {Mail,Settings2,Plus} from 'lucide-react';
import {Art,Jump,Empty} from '@/components/atlas/ui';
import {canAccessPath} from '@/lib/permissions';
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { OvhConnect,OvhRefresh } from "@/components/ovh-mailbox";
import { mailboxColumns, MailboxStatus, Notice } from "@/components/mailbox-status";

export const dynamic = "force-dynamic";

export default async function MonEmailPage({ searchParams }: {
  searchParams: Promise<{ vue?:string; page?:string; outlook?: string; ovh?:string; adresse?:string }>;
}) {
  const profile = await requireProfile();
  const query = await searchParams;
  const supabase = await createClient();

  const [{ data: personalData, error: accountError }, { data: memberData, error: memberError }] = await Promise.all([
    supabase
      .from("email_accounts")
      .select(mailboxColumns)
      .eq("owner_profile_id", profile.id)
      .eq("is_shared", false)
      .order("selected_at",{ascending:false,nullsFirst:false})
      .order("connected_at", { ascending: false }),
    supabase
      .from("email_account_members")
      .select("*")
      .eq("profile_id", profile.id)
      .eq("can_read", true)
      .order("is_default", { ascending: false }),
  ]);

  const personalAccounts = (personalData ?? []);
  const activePersonal = personalAccounts.find((account) => account.is_active) ?? null;
  const memberships = (memberData ?? []);
  const sharedIds = memberships.map((membership) => membership.email_account_id);
  const { data: sharedData, error: sharedError } = sharedIds.length
    ? await supabase.from("email_accounts").select(mailboxColumns).in("id", sharedIds).eq("is_shared", true).eq("is_active", true)
    : { data: [], error:null };
  const sharedAccounts = (sharedData ?? []);
  const memberByAccount = new Map(memberships.map((member) => [member.email_account_id, member]));

  if (accountError || memberError || sharedError) return <main className="wrap"><p role="alert">Impossible de charger vos adresses. Actualisez la page.</p></main>;

  if(!query.outlook&&query.vue!=='comptes'){
    const ids=[...personalAccounts,...sharedAccounts].map(a=>a.id);
    const sent=query.vue==='envois', page=Math.max(1,Math.min(100000,parseInt(query.page||'1',10)||1));
    const {data:messages,error}=ids.length?await supabase.from('email_messages')
      .select('id, prospect_id, affaire_id, from_email, to_emails, subject, sent_at')
      .in('email_account_id',ids).eq('direction',sent?'outgoing':'incoming')
      .order('sent_at',{ascending:false,nullsFirst:false}).order('id').range((page-1)*50,page*50):{data:[],error:null};
    const base=sent?'/email?vue=envois&':'/email?';
    return <main className="wrap">
      <div className="title row between"><h1>Messagerie</h1>{canAccessPath(profile,'/admin/emails')&&<Jump to="/admin/emails" css="textLink">Modèles et signatures</Jump>}{canAccessPath(profile,'/email')&&<Jump to="/email?vue=ecrire" css="primary">Écrire <Mail size={17}/></Jump>}</div>
      <section className="panel outlook lineup"><div className="row"><span className="outlookIcon"><Mail size={22}/></span><div><b>{activePersonal?.provider==="ovh"?"OVH":"Messagerie"} · {profile.full_name}</b><sub>{[activePersonal?.email,...sharedAccounts.map(a=>a.email)].filter(Boolean).join(' · ')||'Renseignez votre adresse professionnelle'}</sub></div></div><Jump to="/email?vue=comptes" css="secondary">{ids.length?<><Settings2 size={16}/>Gérer mes adresses</>:<><Plus size={16}/>Connecter ma boîte OVH</>}</Jump></section>
      {query.ovh==="connecte" && <p role="status" className="my-3 rounded-lg bg-green-50 p-3 text-sm text-green-800">Boîte OVH connectée. La réception et l’envoi ont été vérifiés.</p>}
      {activePersonal?.provider==="ovh" && query.vue!=="ecrire" && <OvhRefresh key={activePersonal.id} id={activePersonal.id}/>}
      {activePersonal?.connection_error && <p role="alert" className="my-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">La connexion mail doit être vérifiée. <a href="/email?vue=comptes" className="underline">Gérer mes adresses</a></p>}
      {query.vue==='ecrire'?<>
        {activePersonal?.provider==="ovh"&&<Jump to="/popup/email/nouveau" css="secondary">Saisir une autre adresse</Jump>}
        <MailChoice/>
      </>:<>
        <div className="bar row switches"><Jump css={!sent?'selected':''} to="/email">Réception</Jump><Jump css={sent?'selected':''} to="/email?vue=envois">Envois</Jump></div>
        <div className="panel table">{error?<p role="alert">Impossible de charger les messages.</p>:messages?.length?messages.slice(0,50).map(m=><Jump key={m.id} to={'/popup/email/'+(m.prospect_id||(m.affaire_id?'affaire-'+m.affaire_id:'message-'+m.id))+'?ouvrir='+m.id+'#mail-'+m.id} css="event"><Art name="mark" id={m.prospect_id||m.affaire_id||m.id}/><span>{sent?m.to_emails?.join(', '):m.from_email}<sub>{m.subject||'Sans objet'}{!m.prospect_id&&!m.affaire_id?' · Non rattaché':''}</sub></span><time>{m.sent_at&&new Date(m.sent_at).toLocaleDateString('fr-FR',{timeZone:'Europe/Paris'})}</time></Jump>):<Empty>{ids.length?'Aucun message synchronisé.':'Connectez une adresse pour retrouver les échanges de vos dossiers.'}</Empty>}</div>
        <div className="atlasPager">{page>1&&<Jump to={base+'page='+(page-1)} css="secondary">Précédent</Jump>}{(messages?.length||0)>50&&<Jump to={base+'page='+(page+1)} css="secondary">Suivant</Jump>}</div>
      </>}
    </main>;
  }
  const configured = true;
  return <main className="mx-auto w-full max-w-4xl px-5 py-7">
    <a className="text-sm font-semibold text-star-600" href="/email">← Messagerie</a>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
      <h1 className="font-display text-2xl font-bold text-navy-800">Mes adresses e-mail</h1>
    </div>
    <p className="mt-2 text-sm text-grey-brand">L’adresse utilisée sert aux envois et à la synchronisation des fiches. Chaque nouvelle connexion personnelle devient prioritaire.</p>
    <Notice code={query.ovh||query.outlook}/>
    <OvhConnect initial={personalAccounts.find(b=>b.id===query.adresse&&b.provider==="ovh")?.email||""}/>
    <section className="mt-6 rounded-xl border border-navy-100 bg-white p-5">
      <h2 className="font-semibold text-navy-800">Adresses personnelles</h2>
      {!personalAccounts.length && <p className="mt-3 text-sm text-grey-brand">Aucune adresse connectée.</p>}
      {personalAccounts.map(box=><div key={box.id} className="mt-4 border-t border-navy-100 pt-4">
        <MailboxStatus box={box} configured={configured} primary={box.id===activePersonal?.id}/>
      </div>)}
    </section>
    <section className="mt-5 rounded-xl border border-navy-100 bg-white p-5">
      <h2 className="font-semibold text-navy-800">Boîtes partagées</h2>
      {!sharedAccounts.length && <p className="mt-3 text-sm text-grey-brand">Aucune boîte partagée attribuée par l’administration.</p>}
      {sharedAccounts.map(box=><div key={box.id} className="mt-4 border-t border-navy-100 pt-4">
        <MailboxStatus box={box} configured={configured} readOnly/>
        <p className="mt-2 text-xs">{memberByAccount.get(box.id)?.can_send?"Lecture et envoi":"Lecture seule"}</p>
      </div>)}
    </section>
  </main>;
}
