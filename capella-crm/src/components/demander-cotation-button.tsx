"use client";

import { useActionState } from "react";
import { convertirProspect } from "@/app/(app)/conversion/actions";
import type { ActionResult } from "@/lib/action-result";

/**
 * Depuis une ACD signée : crée l'affaire de cotation (RPC atomique
 * transfer_prospect_to_quote) puis redirige vers la fiche de l'affaire.
 * Remplace l'ancien PATCH direct du stage « Demande de cotation ».
 */
export function DemanderCotationButton({ prospectId,terrain=false,origin }: { prospectId: string;terrain?:boolean;origin?:string }) {
  const [result, action, pending] = useActionState<ActionResult | null, FormData>(convertirProspect, null);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <form action={action}>{terrain&&<input type="hidden" name="espace" value="terrain"/>}
        {terrain&&origin&&<input type="hidden" name="retour" value={origin}/>}
        <input type="hidden" name="prospect_id" value={prospectId} />
        <button type="submit" disabled={pending} className="inline-flex h-9 items-center justify-center rounded-xl bg-star-500 px-4 text-xs font-bold text-white hover:bg-star-600 disabled:opacity-60">
          {pending ? "Création de l’affaire…" : "Envoyer en demande de cotation"}
        </button>
      </form>
      {result && !result.ok ? <span className="text-xs text-red-600">{result.message}</span> : null}
    </div>
  );
}
