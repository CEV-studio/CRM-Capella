// Garde de régression F4 — ticket 42d9137c-d101-8101-9e8d-cf4087aa28ad.
// Un rappel échu (start_at < now, même jour) doit être classé « Rappels passés
// non traités » : dans journee/page.tsx, le test `passe` doit précéder le test
// `jour === today` de la branche rappel, et le calcul crmItems doit garder
// `!overdue` avant d'accorder « Rappel du jour ».
//
// Test STRUCTUREL (lecture du source), sans accès base ni rendu : exécution
// `node tests/journee-rappel-ranking.mjs`, exit 0 si l'ordre attendu est présent.
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const source = await readFile(new URL("../src/app/(app)/journee/page.tsx", import.meta.url), "utf8");

const rappelStart = source.indexOf('if (event.kind === "rappel")');
const rdvStart = source.indexOf('if (event.kind === "rdv"');
assert.ok(rappelStart !== -1, 'branche `if (event.kind === "rappel")` introuvable');
assert.ok(rdvStart > rappelStart, 'branche RDV introuvable après la branche rappel');

const rappelBranch = source.slice(rappelStart, rdvStart);
const passeIdx = rappelBranch.indexOf("if (passe)");
const jourIdx = rappelBranch.indexOf("if (jour === today)");
assert.ok(passeIdx !== -1, "test `if (passe)` absent de la branche rappel");
assert.ok(jourIdx !== -1, "test `if (jour === today)` absent de la branche rappel");
assert.ok(
  passeIdx < jourIdx,
  "F4 : un rappel échu du jour doit être testé overdue (passe) AVANT jour === today",
);

assert.ok(
  /rappelAujourdhui=Boolean\(isReminder&&!overdue&&prospect\.next_action_date===today\)/.test(source),
  "F4 : crmItems doit exiger !overdue avant de classer un rappel « du jour »",
);

console.log("PASS F4 — un rappel échu du jour reste classé « passé non traité » (eventItems + crmItems).");
