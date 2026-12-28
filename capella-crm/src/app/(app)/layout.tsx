import { hasHarveyAccess } from "@/lib/harvey/access";
import { CopilotBubble } from "@/components/copilot-bubble";
import {Suspense} from 'react';
import {AtlasRuntime} from '@/components/atlas/runtime';
import { hasPermission } from '@/lib/permissions';
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { AtlasFrame } from "@/components/atlas/frame";

/**
 * Tout ce qui vit sous ce layout exige une session valide.
 * Un compte qui n'a pas encore changé son mot de passe provisoire
 * ne peut aller nulle part ailleurs que sur l'écran de changement.
 */
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await requireProfile();

  if (profile.must_change_password) {
    redirect("/changer-mot-de-passe");
  }

  const shellProfile = !hasPermission(profile,'administration') && (hasPermission(profile,'crm') || hasPermission(profile,'equipe'))
    ? { ...profile, commission_rate: 0 }
    : profile;
  return <><AtlasRuntime/><AtlasFrame profile={shellProfile} today={new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris"}).format(new Date())}>{children}</AtlasFrame><Suspense fallback={null}><Harvey profile={profile}/></Suspense></>;
}

async function Harvey({profile}:{profile:Awaited<ReturnType<typeof requireProfile>>}){
 return await hasHarveyAccess(profile)?<CopilotBubble key={profile.id} />:null;
}
