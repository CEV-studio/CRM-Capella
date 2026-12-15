import { requireProfile } from "@/lib/auth";
import { hasHarveyAccess } from "@/lib/harvey/access";
import { CopilotBubble } from "@/components/copilot-bubble";

export default async function PopupLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile();
  return <>
    <div className="crm-popup">{children}</div>
    {await hasHarveyAccess(profile) && <CopilotBubble key={profile.id} />}
  </>;
}
