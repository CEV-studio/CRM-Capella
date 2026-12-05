import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { getCalendarAccount } from "@/lib/calendar";

export const metadata = { title: "Paramètres — Capella CRM" };
export const dynamic = "force-dynamic";

export default async function ParametresPage({
  searchParams,
}: {
  searchParams: Promise<{ calendar?: string; message?: string }>;
}) {
  const query = await searchParams;
  const profile = await requireProfile();
  const account = await getCalendarAccount(profile.id).catch(() => null);

  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-8">
      <header className="mb-6">
        <h1 className="font-display text-2xl font-bold text-navy-900">Paramètres</h1>
      </header>

      {query.calendar === "connecte" ? <div className="mb-5 rounded-lg bg-green-50 px-4 py-3 text-sm font-medium text-green-800">Google Calendar connecté.</div> : null}
      {query.calendar === "deconnecte" ? <div className="mb-5 rounded-lg bg-navy-50 px-4 py-3 text-sm font-medium text-navy-700">Google Calendar déconnecté du CRM.</div> : null}
      {query.calendar === "erreur" ? <div className="mb-5 rounded-lg bg-red-50 px-4 py-3 text-sm font-medium text-red-800">Connexion impossible : {query.message || "erreur inconnue"}</div> : null}

      <section className="rounded-xl border border-navy-100 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-semibold text-navy-800">Google Calendar</h2>
            <p className="mt-1 max-w-xl text-sm text-navy-500">
              Connecte ton compte Google pour retrouver tes rappels et tes rendez-vous de comparatif dans Ma journée.
            </p>
            <div className="mt-3">
              {account ? <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-700">● Connecté{account.email ? ` · ${account.email}` : ""}</span> : <span className="rounded-full bg-grey-100 px-3 py-1 text-xs font-semibold text-grey-brand">Non connecté</span>}
            </div>
          </div>
          {account ? (
            <form action="/api/calendar/disconnect" method="post">
              <input type="hidden" name="returnTo" value="/parametres" />
              <button className="inline-flex h-9 items-center rounded-lg border border-navy-200 bg-white px-3 text-xs font-semibold text-navy-700 hover:bg-navy-50">Déconnecter Google Calendar</button>
            </form>
          ) : (
            <a href={`/api/calendar/connect?returnTo=${encodeURIComponent("/parametres")}`} className="inline-flex h-9 items-center rounded-lg bg-star-500 px-4 text-xs font-semibold text-white hover:bg-star-600">Connecter Google Calendar</a>
          )}
        </div>
      </section>

      <p className="mt-6 text-xs text-grey-brand">
        <Link href="/journee" className="font-semibold text-navy-700 underline underline-offset-2">Retour à Ma journée</Link>
      </p>
    </main>
  );
}
