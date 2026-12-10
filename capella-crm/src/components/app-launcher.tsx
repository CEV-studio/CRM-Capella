import Link from "next/link";
import { ArrowUpRight, LayoutGrid } from "lucide-react";
import { CRM_APPS, canSeeApp } from "@/lib/apps";
import type { Profile } from "@/lib/domain/database.types";

const operationIds = new Set(["ventes", "apporteurs", "adv", "belgique", "qualite"]);

export function AppLauncher({ profile }: { profile: Profile }) {
  const apps = CRM_APPS.filter((app) => canSeeApp(profile, app));
  const prenom = profile.full_name.trim().split(/\s+/)[0];
  const groups = [
    { id: "operations", label: "Opérations", apps: apps.filter((app) => operationIds.has(app.id)) },
    { id: "gestion", label: "Gestion et outils", apps: apps.filter((app) => !operationIds.has(app.id)) },
  ];

  return (
    <main data-crm-main className="crm-launcher mx-auto w-full max-w-[1320px] px-4 py-6 sm:px-7 lg:px-9 lg:py-9">
      <header className="crm-launch-welcome relative isolate overflow-hidden rounded-2xl px-6 py-7 sm:px-8 sm:py-9">
        <div className="crm-launch-pattern" aria-hidden />
        <p className="mb-2 text-sm font-medium text-emerald-100/85">Votre espace de travail</p>
        <h1 data-page-title tabIndex={-1} className="relative font-display text-3xl font-semibold leading-tight text-white sm:text-[2.6rem]">
          {prenom ? `Bonjour, ${prenom}` : "Bienvenue"}
        </h1>
      </header>

      {apps.length === 0 ? (
        <section className="crm-panel mt-6 px-6 py-10 text-center">
          <LayoutGrid size={24} className="mx-auto mb-4 text-star-700" aria-hidden />
          <h2 className="font-display font-semibold text-navy-900">Aucune application accessible</h2>
          <p className="mt-1 text-sm text-grey-brand">Contactez un administrateur pour obtenir vos accès.</p>
        </section>
      ) : (
        groups.filter((group) => group.apps.length > 0).map((group) => (
          <section key={group.id} aria-labelledby={group.id} className="mt-7 lg:mt-8">
            <h2 id={group.id} className="mb-3 font-display text-lg font-semibold text-navy-900">{group.label}</h2>
            <ul className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {group.apps.map((app) => {
                const Icon = app.icon;
                return (
                  <li key={app.id} className="min-w-0">
                    <Link prefetch={false} href={app.href} className="crm-launch-tile group flex h-full items-start gap-3.5 p-4 sm:p-[18px]">
                      <span className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${app.iconClass}`}>
                        <Icon size={20} strokeWidth={1.75} aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="font-display text-[15px] font-semibold leading-5 text-navy-900">{app.label}</h3>
                        <p className="mt-1 text-[13px] leading-5 text-grey-brand">{app.description}</p>
                      </div>
                      <ArrowUpRight size={16} className="mt-0.5 shrink-0 text-navy-500 group-hover:text-star-700" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </main>
  );
}
