import { requireProfile } from "@/lib/auth";
import { canUseHarvey } from "@/lib/permissions";
import { CopilotBubble } from "@/components/copilot-bubble";

export default async function PopupLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile();
  return <>
    <div className="crm-popup">{children}</div>
    {canUseHarvey(profile) && <CopilotBubble key={profile.id} />}
  </>;
}
