import { requireProfile } from "@/lib/auth";
import { AppLauncher } from "@/components/app-launcher";

export const metadata = { title: "Applications — Capella CRM" };
export const dynamic = "force-dynamic";

export default async function LauncherPage() {
  const profil = await requireProfile();
  return <AppLauncher profile={profil} />;
}
