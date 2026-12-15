import "server-only";
import { canUseHarvey, type PermissionProfile } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { harveyProduction, previewCredentials } from "./preview";

// L'identité du pilote est vérifiée par Postgres à partir de la session signée.
// En cas d'indisponibilité, seul Harvey est masqué.
export async function hasHarveyAccess(profile: PermissionProfile & { must_change_password?: boolean }) {
  if (!canUseHarvey(profile)) return false;
  if (previewCredentials()) return true;
  if (!harveyProduction()) return false;
  try {
    const client = await createClient();
    const { data, error } = await client.rpc("harvey_pilot_crm", { action: "enabled" })
      .abortSignal(AbortSignal.timeout(1800));
    return !error && data?.enabled === true;
  } catch {
    return false;
  }
}
