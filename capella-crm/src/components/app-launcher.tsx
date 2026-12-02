"use client";

import Link from "next/link";
import { CRM_APPS } from "@/lib/apps";
import { canAccessPath } from "@/lib/permissions";
import type { Profile } from "@/lib/domain/database.types";

export function AppLauncher({ profile }: { profile: Profile }) {
  const apps = CRM_APPS.filter((app) => app.needs(profile) && canAccessPath(profile, app.href));
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <header className="mb-8">
        <div className="mb-2 text-xs font-bold uppercase tracking-[.14em] text-star-600">Espace de travail</div>
        <h1 className="font-display text-3xl font-bold text-navy-900">Bonjour {profile.full_name.split(" ")[0]}</h1>
        <p className="mt-2 text-sm text-grey-brand">Choisissez une application pour ouvrir le pôle concerné.</p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {apps.map((app) => {
          const Icon = app.icon;
          return (
            <Link
              key={app.id}
              href={app.href}
              prefetch={false}
              className="group rounded-xl border border-navy-100 bg-white p-6 transition-all hover:-translate-y-0.5 hover:border-navy-200 hover:shadow-[var(--crm-shadow-card)]"
            >
              <span className={`inline-flex h-12 w-12 items-center justify-center rounded-xl ${app.iconClass}`}>
                <Icon size={22} strokeWidth={1.8} aria-hidden />
              </span>
              <h2 className="mt-4 font-display text-base font-semibold text-navy-900">{app.label}</h2>
              <p className="mt-1 text-sm leading-relaxed text-grey-brand">{app.description}</p>
            </Link>
          );
        })}
      </div>
    </main>
  );
}
