import { CopilotBubble } from "@/components/copilot-bubble";

export default function LocalPreview() {
  return <main className="mx-auto max-w-xl px-6 py-16">
    <h1 className="text-2xl font-bold text-navy-900">Harvey · Essai local</h1>
    <p className="mt-4 leading-relaxed text-navy-700">
      Ouvrez la bulle en bas à droite. Vous pouvez tester la saisie et les refus.
      L’IA est désactivée. Cette page ne consulte ni le CRM ni l’index.
    </p>
    <CopilotBubble />
  </main>;
}
