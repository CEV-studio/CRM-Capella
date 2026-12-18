// Compatibilité avec les fiches déjà ouvertes avant la migration.
import { POST as handle } from "@/app/api/outlook/prospects/[id]/send/route";
export const POST = handle;
