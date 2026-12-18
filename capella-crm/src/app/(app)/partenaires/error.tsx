"use client";

import {useEffect} from "react";
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(()=>{window.dispatchEvent(new Event('atlas-failure'));},[error]);
  return (
    <main className="mx-auto max-w-7xl px-6 py-16 text-center">
      <h1 className="font-display text-xl font-bold text-navy-900">Impossible de charger cette page</h1>
      <p className="mt-2 text-sm text-grey-brand">Vérifiez votre connexion puis réessayez.</p>
      <button type="button" onClick={() => reset()} className="mt-4 rounded-lg bg-navy-800 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-700">Réessayer</button>
    </main>
  );
}
