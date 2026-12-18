// Compatibilité avec les fiches déjà ouvertes avant la migration.
import { GET as handle } from "@/app/api/outlook/messages/[id]/attachments/[index]/route";
export const GET = handle;
