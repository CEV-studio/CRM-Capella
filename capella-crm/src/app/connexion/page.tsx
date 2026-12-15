import { Suspense } from "react";
import { Logotype } from "@/components/brand";
import { LoginForm } from "./login-form";
import { harveyPreview } from "@/lib/harvey/preview";

export const metadata = { title: "Connexion — Capella CRM" };
export const dynamic = "force-dynamic";

export default function ConnexionPage() {
  return (
    <main className="crm-login grid min-h-dvh lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <div className="crm-login-visual m-3 hidden min-h-[36rem] items-end overflow-hidden rounded-2xl p-9 lg:flex xl:p-12" aria-hidden>
        <p className="relative font-display text-4xl font-semibold leading-[1.05] text-white xl:text-5xl">
          L’espace de travail <span className="block">Capella Energy</span>
        </p>
      </div>
      <div className="flex items-center justify-center px-6 py-12 sm:px-12">
        <div className="w-full max-w-[23rem]">
          <Logotype className="mb-9 w-44 max-w-full" />
          <h1 className="font-display text-3xl font-semibold text-navy-900 sm:text-4xl">Connexion</h1>
          <p className="mt-2 mb-7 text-sm leading-6 text-grey-brand">Connectez-vous avec votre compte professionnel.</p>
          <Suspense fallback={<div className="min-h-52" aria-busy="true" />}>
            <LoginForm preview={harveyPreview()} />
          </Suspense>
          <p className="mt-7 border-t border-navy-200 pt-5 text-sm leading-6 text-grey-brand">
            Mot de passe oublié ? Demandez à Jeremy de le réinitialiser.
          </p>
        </div>
      </div>
    </main>
  );
}
