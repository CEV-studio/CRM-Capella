// Test ciblé du menu Applications (ticket 42b9137c, revue 2026-12-04, 2e tour).
//
// Exécution : `node tests/apps-menu.mjs` depuis le dépôt capella-crm (exit 0 si OK).
//
// Le script ne duplique pas la logique : il lit le VRAI fichier
// src/components/app-shell.tsx, transpile le bloc de helpers purs avec le
// compilateur TypeScript déjà présent (node_modules) puis appelle les fonctions
// exportées. Toute régression dans ces helpers fait échouer ce test.
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import ts from "typescript";

const sourceUrl = new URL("../src/components/app-shell.tsx", import.meta.url);
const source = await readFile(sourceUrl, "utf8");

const START = "// --- Décisions du menu Applications";
const END = "const sidebarStorageKey";
const start = source.indexOf(START);
const end = source.indexOf(END);
assert.ok(start >= 0 && end > start, "bloc de helpers introuvable dans app-shell.tsx");
const helpersSource = source.slice(start, end);

const compiled = ts.transpileModule(helpersSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  reportDiagnostics: true,
});
const errors = (compiled.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error);
assert.equal(errors.length, 0, `transpilation des helpers en erreur: ${errors.map((d) => d.messageText).join("; ")}`);

const helperExports = {};
// Le fragment transpilé n'importe rien : on peut l'évaluer avec un simple exports.
new Function("exports", compiled.outputText)(helperExports);
const {
  resolveAppsBlur,
  shouldArmLinkFocus,
  shouldRestoreTriggerFocus,
  shouldPurgeLinkTarget,
  pickPageTitle,
  LINK_FOCUS_PURGE_MS,
} = helperExports;

for (const name of [
  "resolveAppsBlur",
  "shouldArmLinkFocus",
  "shouldRestoreTriggerFocus",
  "shouldPurgeLinkTarget",
  "pickPageTitle",
]) {
  assert.equal(typeof helperExports[name], "function", `helper ${name} non exporté par app-shell.tsx`);
}
assert.equal(typeof LINK_FOCUS_PURGE_MS, "number", "LINK_FOCUS_PURGE_MS non exporté par app-shell.tsx");

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`PASS ${label}`);
}

// --- C1 : armement conditionnel, fermeture inconditionnelle -----------------
check("C1 clic gauche sans modificateur => armement du focus", () => {
  assert.equal(shouldArmLinkFocus({}), true);
});
for (const [key, label] of [
  ["metaKey", "Cmd"],
  ["ctrlKey", "Ctrl"],
  ["shiftKey", "Shift"],
  ["altKey", "Alt"],
]) {
  check(`C1 ${label}-clic => pas d'armement`, () => {
    assert.equal(shouldArmLinkFocus({ [key]: true }), false);
  });
}
check("C1 modificateurs combinés => pas d'armement", () => {
  assert.equal(shouldArmLinkFocus({ metaKey: true, shiftKey: true }), false);
});
check("C1 la garde ne dépend plus de event.button (React n'émet pas onClick milieu)", () => {
  assert.equal(shouldArmLinkFocus({ button: 1 }), true);
});

const linkHandler = source.match(
  /onClick=\{\(event\) => \{\s*if \(shouldArmLinkFocus\(event\)\) \{[\s\S]*?\}\s*closeApps\("link"\); \}\}/,
);
check("C1 le onClick du lien ferme le menu même sans armement (closeApps hors du if)", () => {
  assert.ok(linkHandler, "forme attendue absente : la fermeture doit être inconditionnelle");
  assert.equal(/if \(!shouldArmLinkFocus\(event\)\) return;/.test(source), false,
    "l'ancien court-circuit if (!shouldArmLinkFocus) return; est toujours présent");
});

// --- C3 : qualification du blur sans cible --------------------------------
const targets = { menu: { contains: (node) => node === "inside" }, overlay: "overlay", trigger: "trigger" };
const visible = { closing: false, hasVisibleApps: true };

check("C3 focus encore dans le menu => ignore", () => {
  assert.equal(resolveAppsBlur("inside", targets, visible), "ignore");
});
check("C3 clic dans le padding (mousedown interne récent, relatedTarget null) => ignore", () => {
  assert.equal(resolveAppsBlur(null, targets, { ...visible, internalPress: true }), "ignore");
});
check("C3 Alt+Tab / chrome (blur sans cible et sans mousedown interne) => close-tab", () => {
  assert.equal(resolveAppsBlur(null, targets, visible), "close-tab");
});
check("C3 clic overlay => ignore côté blur (onClick overlay ferme)", () => {
  assert.equal(resolveAppsBlur("overlay", targets, visible), "ignore");
});
check("C3 clic déclencheur => ignore côté blur (onClick bascule)", () => {
  assert.equal(resolveAppsBlur("trigger", targets, visible), "ignore");
});
check("C3 sortie vers un autre élément focusable => close-blur sans vol de focus", () => {
  assert.equal(resolveAppsBlur("outside", targets, visible), "close-blur");
});
check("C3 fermeture déjà en cours => ignore", () => {
  assert.equal(resolveAppsBlur("outside", targets, { ...visible, closing: true }), "ignore");
});
check("C3 aucune application visible => ignore", () => {
  assert.equal(resolveAppsBlur("outside", targets, { closing: false, hasVisibleApps: false }), "ignore");
});
check("C3 menu null => pas de crash", () => {
  assert.equal(resolveAppsBlur(null, { ...targets, menu: null }, visible), "close-tab");
});

check("C3 Alt+Tab (close-tab) restitue le focus au déclencheur", () => {
  assert.equal(shouldRestoreTriggerFocus("tab", false), true);
});
check("C3 sortie naturelle (close-blur) ne vole pas le focus", () => {
  assert.equal(shouldRestoreTriggerFocus("blur", true), false);
});
check("C3 Escape et overlay restituent le focus", () => {
  assert.equal(shouldRestoreTriggerFocus("escape", false), true);
  assert.equal(shouldRestoreTriggerFocus("overlay", false), true);
});
check("C3 navigation lien et bascule ne restituent pas le focus", () => {
  assert.equal(shouldRestoreTriggerFocus("link", true), false);
  assert.equal(shouldRestoreTriggerFocus("toggle", true), false);
});
check("C3 fermeture automatique : restitution seulement si le focus était dans le menu", () => {
  assert.equal(shouldRestoreTriggerFocus("auto", true), true);
  assert.equal(shouldRestoreTriggerFocus("auto", false), false);
  assert.equal(shouldRestoreTriggerFocus(null, true), false);
});

// --- C5 : purge de la cible de navigation --------------------------------
check("C5 la purge n'annule pas une navigation lente (<10 s)", () => {
  assert.equal(shouldPurgeLinkTarget(0, 2000, false), false);
  assert.ok(LINK_FOCUS_PURGE_MS >= 5000, "le délai de purge doit être rallongé");
});
check("C5 une cible non consommée est purgée au délai", () => {
  assert.equal(shouldPurgeLinkTarget(0, LINK_FOCUS_PURGE_MS, false), true);
});
check("C5 une cible consommée par la navigation n'est jamais purgée", () => {
  assert.equal(shouldPurgeLinkTarget(0, LINK_FOCUS_PURGE_MS * 10, true), false);
});

// --- C6 : sélection du titre de page -------------------------------------
const pageHeadings = [
  { id: "hidden", hidden: true, primary: false },
  { id: "secondary", hidden: false, primary: false },
  { id: "primary", hidden: false, primary: true },
];
const isHidden = (h) => h.hidden;
const isPrimary = (h) => h.primary;

check("C6 le titre marqué data-page-title est privilégié", () => {
  assert.equal(pickPageTitle(pageHeadings, isHidden, isPrimary)?.id, "primary");
});
check("C6 un h1 masqué (aria-hidden/hidden) est écarté", () => {
  assert.equal(pickPageTitle([pageHeadings[0], pageHeadings[1]], isHidden, () => false)?.id, "secondary");
});
check("C6 repli sur le premier h1 visible sans marqueur", () => {
  assert.equal(pickPageTitle(pageHeadings, isHidden)?.id, "secondary");
});
check("C6 aucun h1 visible => null (repli conteneur côté appelant)", () => {
  assert.equal(pickPageTitle([pageHeadings[0]], isHidden), null);
});
// Les deux pages déclarent explicitement leur titre principal.
for (const file of ["admin-home.tsx", "app-launcher.tsx"]) {
  const page = await readFile(new URL(`../src/components/${file}`, import.meta.url), "utf8");
  check(`C6 ${file} marque son h1 principal avec data-page-title`, () => {
    assert.match(page, /<h1[^>]*\bdata-page-title\b/, `${file} : data-page-title absent du h1 principal`);
  });
}

// --- C7 : mousedown sans preventDefault (sélection/autoscroll préservés) ---
const mouseDownSource = source.match(/const onAppsMenuMouseDown = [\s\S]*?\n  \};/)?.[0] ?? "";
check("C7 onAppsMenuMouseDown qualifie le geste sans preventDefault", () => {
  assert.ok(mouseDownSource, "gestionnaire onAppsMenuMouseDown introuvable");
  assert.equal(/preventDefault/.test(mouseDownSource), false,
    "onAppsMenuMouseDown ne doit plus appeler preventDefault (sélection/autoscroll cassés)");
  assert.match(mouseDownSource, /internalPressRef\.current = true/,
    "onAppsMenuMouseDown doit qualifier le mousedown interne pour C3");
});

// --- C2 : plus de journal de test en commentaire --------------------------
check("C2 le journal R6 en commentaire a été retiré d'app-shell.tsx", () => {
  assert.equal(/Journal de test/.test(source), false, "le journal de test en commentaire est toujours présent");
});

console.log(`\n${passed} vérifications PASS (apps menu: C1, C3, C5, C6, C7).`);
