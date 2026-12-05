"use client";

import Link from "next/link";
import { ArrowUpRight, LogOut } from "lucide-react";
import { CRM_APPS, canSeeApp } from "@/lib/apps";
import { permissionLabels } from "@/lib/permissions";
import type { Profile } from "@/lib/domain/database.types";

export function AppLauncher({ profile }: { profile: Profile }) {
  const apps = CRM_APPS.filter((app) => canSeeApp(profile, app));
  const prenom = profile.full_name.split(" ")[0];

  return (
    <main data-crm-main className="crm-launcher mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <header className="mb-8 grid gap-6 border-b border-navy-200 pb-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.16em] text-star-600">
            <span className="h-1.5 w-1.5 rounded-full bg-star-500" aria-hidden />
            Espace de travail
          </div>
          <h1 data-page-title tabIndex={-1} className="mt-3 font-display text-4xl font-bold leading-[1.05] tracking-tight text-navy-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-star-400 sm:text-5xl">
            Bonjour {prenom}<span className="text-star-500">.</span>
          </h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-grey-brand">
            Choisissez une application pour ouvrir le pôle concerné. Chaque espace regroupe les dossiers, les outils et les droits de votre profil.
          </p>
        </div>

        <div className="flex items-center gap-3 border-t border-navy-200 pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-navy-900 font-display text-base font-semibold text-white">
            {profile.full_name.slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-navy-900">{profile.full_name}</div>
            <div className="truncate text-[11px] font-medium text-navy-500">{permissionLabels(profile)}</div>
          </div>
          <Link
            prefetch={false}
            href="/deconnexion"
            className="ml-2 inline-flex h-11 min-h-[44px] w-11 min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-navy-200 text-navy-600 hover:border-navy-900 hover:text-navy-900"
            aria-label="Se déconnecter"
            title="Se déconnecter"
          >
            <LogOut size={16} aria-hidden />
          </Link>
        </div>
      </header>

      <section aria-labelledby="apps-title">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="apps-title" className="font-display text-lg font-semibold text-navy-900">Applications disponibles</h2>
          <span className="text-xs font-medium text-grey-brand">
            {apps.length} {apps.length > 1 ? "pôles accessibles" : "pôle accessible"}
          </span>
        </div>

        {apps.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-navy-300 bg-white px-6 py-12 text-center">
            <p className="font-display text-base font-semibold text-navy-900">Aucune application accessible</p>
            <p className="mt-1 text-sm text-grey-brand">Contactez un administrateur pour obtenir vos accès.</p>
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {apps.map((app, index) => {
              const Icon = app.icon;
              return (
                <li key={app.id} className="min-w-0">
                  <Link
                    prefetch={false}
                    href={app.href}
                    className="crm-launch-tile group flex h-full flex-col rounded-2xl border border-navy-200 bg-white p-6 hover:border-navy-300 hover:bg-navy-50 focus-visible:border-navy-300 focus-visible:bg-navy-50"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className={`inline-flex h-12 w-12 items-center justify-center rounded-xl ${app.iconClass}`}>
                        <Icon size={22} strokeWidth={1.8} aria-hidden />
                      </span>
                      <span aria-hidden className="tabular text-xs font-semibold text-navy-500">{String(index + 1).padStart(2, "0")}</span>
                    </div>
                    <h3 className="mt-5 font-display text-lg font-semibold leading-snug text-navy-900">{app.label}</h3>
                    <p className="mt-1 flex-1 text-sm leading-relaxed text-grey-brand">{app.description}</p>
                    <span className="mt-5 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[.12em] text-navy-700 group-hover:text-star-600">
                      Ouvrir
                      <ArrowUpRight size={14} aria-hidden />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
