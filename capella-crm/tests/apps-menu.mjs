// Test ciblé du menu Applications — ticket 42b9137c-d101-81c8-875b-cd005c7f1e5b.
// Revue 2026-12-04 (3e tour). Exécution : `node tests/apps-menu.mjs`
// (ou `npm run test:apps-menu`) depuis capella-crm ; exit 0 si OK.
//
// R6 — ce test ne dépend plus de la FORME du texte (ni sentinelles START/END,
// ni regex sur onClick) : il parse le vrai fichier src/components/app-shell.tsx
// avec le compilateur TypeScript déjà présent (ts.createSourceFile,
// ScriptKind.TSX), parcourt les nœuds et extrait les helpers exportés par leur
// nom. Toute régression dans ces helpers ou dans le câblage JSX fait échouer.
//
// --- Matrice critère → code → test ----------------------------------------
//  Critère | Code (src/components/app-shell.tsx sauf mention)      | Test
//  R1      | MENU_INTERACTIVE_SELECTOR, shouldRecaptureMenuFocus,  | "R1 ..."
//          | onAppsMenuMouseDown (recapture via firstAppLinkRef)    | + AST onAppsMenuMouseDown
//  R2      | INTERNAL_PRESS_WINDOW_MS, isInternalPressRecent,      | "R2 ..."
//          | internalPressAtRef + reset pointerup/mousedown cap.   |
//  R3      | shouldRestoreTriggerFocus(reason, inMenu, hasFocus),  | "R3 ..."
//          | appel conditionné à document.hasFocus() dans l'effet  |
//  R4      | :focus-visible global (src/app/globals.css:96)        | écarté par
//          | Tailwind v4 confirmé (package.json "tailwindcss": "^4")| le Lead
//  R5      | package.json "test:apps-menu": "node tests/apps-menu.mjs"| en-tête ci-dessous
//  R7      | pickPageTitle + prédicat isHidden (getClientRects /   | "C6/R7 ..."
//          | closest aria-hidden) dans l'effet de navigation       |
//  R8      | consommation de linkTargetRef dans l'effet de nav.    | tsc + commentaire
//
// C4 — écarté par le Lead : :focus-visible global (globals.css:96) fournit
// l'anneau de focus, Tailwind v4 confirmé (package.json).
//
// --- Preuves d'exécution (arbre livré) ------------------------------------
//   node tests/apps-menu.mjs      -> 44 vérifications PASS, exit 0
//   npx tsc --noEmit              -> exit 0
//   npm run build                 -> exit 0 (test:belgium:finance + next build)
// (Sorties brutes tronquées reportées dans la note de livraison pour le SHA
//  livré ; ces commandes sont rejouables à l'identique sur cet arbre.)
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import ts from "typescript";

const sourceUrl = new URL("../src/components/app-shell.tsx", import.meta.url);
const source = await readFile(sourceUrl, "utf8");

// --- Parsing AST ----------------------------------------------------------
const sourceFile = ts.createSourceFile(
  "app-shell.tsx",
  source,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);

function walk(node, visit) {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}
function isExported(node) {
  return (node.modifiers ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
}

const HELPER_FUNCTIONS = new Set([
  "resolveAppsBlur",
  "isInternalPressRecent",
  "shouldRecaptureMenuFocus",
  "shouldArmLinkFocus",
  "shouldRestoreTriggerFocus",
  "shouldPurgeLinkTarget",
  "pickPageTitle",
]);
const HELPER_CONSTS = new Set([
  "LINK_FOCUS_PURGE_MS",
  "INTERNAL_PRESS_WINDOW_MS",
  "MENU_INTERACTIVE_SELECTOR",
]);

const parts = [];
for (const stmt of sourceFile.statements) {
  if (ts.isFunctionDeclaration(stmt) && stmt.name && HELPER_FUNCTIONS.has(stmt.name.text)) {
    parts.push(stmt.getText(sourceFile));
  } else if (ts.isVariableStatement(stmt) && isExported(stmt)) {
    const names = stmt.declarationList.declarations.map((d) => d.name.getText(sourceFile));
    if (names.some((n) => HELPER_CONSTS.has(n))) {
      parts.push(stmt.getText(sourceFile));
    }
  }
}
assert.ok(parts.length >= HELPER_FUNCTIONS.size, "helpers purs introuvables dans app-shell.tsx (AST)");
const helpersSource = parts.join("\n\n");

const compiled = ts.transpileModule(helpersSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  reportDiagnostics: true,
});
const errors = (compiled.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error);
assert.equal(errors.length, 0, `transpilation des helpers en erreur: ${errors.map((d) => d.messageText).join("; ")}`);

const helperExports = {};
new Function("exports", compiled.outputText)(helperExports);
const {
  resolveAppsBlur,
  isInternalPressRecent,
  shouldRecaptureMenuFocus,
  shouldArmLinkFocus,
  shouldRestoreTriggerFocus,
  shouldPurgeLinkTarget,
  pickPageTitle,
  INTERNAL_PRESS_WINDOW_MS,
  LINK_FOCUS_PURGE_MS,
} = helperExports;

for (const name of [
  "resolveAppsBlur",
  "isInternalPressRecent",
  "shouldRecaptureMenuFocus",
  "shouldArmLinkFocus",
  "shouldRestoreTriggerFocus",
  "shouldPurgeLinkTarget",
  "pickPageTitle",
]) {
  assert.equal(typeof helperExports[name], "function", `helper ${name} non exporté par app-shell.tsx`);
}
assert.equal(typeof LINK_FOCUS_PURGE_MS, "number", "LINK_FOCUS_PURGE_MS non exporté par app-shell.tsx");
assert.equal(typeof INTERNAL_PRESS_WINDOW_MS, "number", "INTERNAL_PRESS_WINDOW_MS non exporté par app-shell.tsx");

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

// R6 — vérification structurelle AST du câblage onClick : closeApps("link")
// doit être une instruction de PREMIER NIVEAU du bloc de l'arrow function,
// donc inconditionnelle (hors du if (shouldArmLinkFocus)).
{
  let onClickAttr = null;
  walk(sourceFile, (node) => {
    if (
      !onClickAttr &&
      ts.isJsxAttribute(node) &&
      node.name.getText(sourceFile) === "onClick" &&
      node.initializer &&
      /shouldArmLinkFocus/.test(node.initializer.getText(sourceFile))
    ) {
      onClickAttr = node;
    }
  });
  check("C1 le onClick du lien ferme le menu même sans armement (closeApps hors du if)", () => {
    assert.ok(onClickAttr, "attribut onClick avec shouldArmLinkFocus introuvable (AST)");
    const expr = onClickAttr.initializer.expression;
    assert.ok(ts.isArrowFunction(expr), "onClick doit être une arrow function");
    assert.ok(ts.isBlock(expr.body), "onClick doit avoir un corps en bloc");
    const closeAtTop = expr.body.statements.some(
      (s) =>
        ts.isExpressionStatement(s) &&
        ts.isCallExpression(s.expression) &&
        s.expression.expression.getText(sourceFile) === "closeApps" &&
        s.expression.arguments[0] &&
        ts.isStringLiteral(s.expression.arguments[0]) &&
        s.expression.arguments[0].text === "link",
    );
    assert.ok(closeAtTop, "closeApps('link') doit être au premier niveau (fermeture inconditionnelle)");
    const hasArm = expr.body.statements.some((s) => /shouldArmLinkFocus/.test(s.getText(sourceFile)));
    assert.ok(hasArm, "l'armement shouldArmLinkFocus doit rester présent");
  });
}

// --- R1 / R2 / C7 : câblage onAppsMenuMouseDown (AST) -----------------------
function findFunctionDeclaration(name) {
  let found = null;
  walk(sourceFile, (node) => {
    if (found) return;
    if (ts.isFunctionDeclaration(node) && node.name && node.name.text === name) {
      found = node;
      return;
    }
    // Les gestionnaires du composant sont des const fléchées (ex.
    // `const onAppsMenuMouseDown = (event) => {...}`), pas des déclarations
    // de fonction : on accepte les deux formes.
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === name &&
      node.initializer &&
      (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))
    ) {
      found = node.initializer;
    }
  });
  return found;
}
const mouseDownFn = findFunctionDeclaration("onAppsMenuMouseDown");
check("R1/R2/C7 onAppsMenuMouseDown : horodate, recapture le 1er lien, sans preventDefault", () => {
  assert.ok(mouseDownFn, "fonction onAppsMenuMouseDown introuvable (AST)");
  let hasPreventDefault = false;
  let timestampsPress = false;
  let recapturesFirstLink = false;
  let schedules = false;
  walk(mouseDownFn, (node) => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText(sourceFile);
      if (callee.endsWith("preventDefault")) hasPreventDefault = true;
      if (callee === "window.setTimeout" || callee === "setTimeout") schedules = true;
      if (callee === "firstAppLinkRef.current?.focus") recapturesFirstLink = true;
    }
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      node.left.getText(sourceFile) === "internalPressAtRef.current"
    ) {
      timestampsPress = true;
    }
  });
  assert.equal(hasPreventDefault, false, "preventDefault interdit (sélection/autoscroll)");
  assert.ok(timestampsPress, "le mousedown doit horodater internalPressAtRef.current");
  assert.ok(schedules, "la recapture doit être différée (setTimeout) après le défaut navigateur");
  assert.ok(recapturesFirstLink, "le focus doit être replacé sur le premier lien du menu");
});

const blurFn = findFunctionDeclaration("onAppsMenuBlur");
check("R2 onAppsMenuBlur qualifie le blur via isInternalPressRecent", () => {
  assert.ok(blurFn, "fonction onAppsMenuBlur introuvable (AST)");
  assert.ok(/isInternalPressRecent/.test(blurFn.getText(sourceFile)), "isInternalPressRecent non utilisé");
});

// --- R1 : recapture du focus après mousedown non focusable -----------------
check("R1 mousedown sur zone non focusable, focus sorti => recapture (true)", () => {
  assert.equal(shouldRecaptureMenuFocus(true, false), true);
});
check("R1 mousedown sur cible interactive => pas de recapture", () => {
  assert.equal(shouldRecaptureMenuFocus(true, true), false);
});
check("R1 focus resté dans le panneau => pas de recapture", () => {
  assert.equal(shouldRecaptureMenuFocus(false, false), false);
});

// --- R2 : horodatage de la pression interne --------------------------------
check("R2 aucune pression => pas récent", () => {
  assert.equal(isInternalPressRecent(null, 1000), false);
});
check("R2 pression dans la fenêtre => récente", () => {
  assert.equal(isInternalPressRecent(1000, 1100), true);
  assert.equal(isInternalPressRecent(1000, 1000 + INTERNAL_PRESS_WINDOW_MS), true);
});
check("R2 pression périmée => plus récente", () => {
  assert.equal(isInternalPressRecent(1000, 1000 + INTERNAL_PRESS_WINDOW_MS + 1), false);
});
const targets = { menu: { contains: (node) => node === "inside" }, overlay: "overlay", trigger: "trigger" };
const visible = { closing: false, hasVisibleApps: true };
check("R2 mousedown interne récent + blur sans cible => ignore", () => {
  const recent = isInternalPressRecent(1000, 1100);
  assert.equal(resolveAppsBlur(null, targets, { ...visible, internalPress: recent }), "ignore");
});
check("R2 mousedown interne PÉRIMÉ + blur sans cible => close-tab", () => {
  const stale = isInternalPressRecent(1000, 9000);
  assert.equal(resolveAppsBlur(null, targets, { ...visible, internalPress: stale }), "close-tab");
});

// --- C3 : qualification du blur sans cible --------------------------------
check("C3 focus encore dans le menu => ignore", () => {
  assert.equal(resolveAppsBlur("inside", targets, visible), "ignore");
});
check("C3 Alt+Tab / chrome (blur sans cible et sans pression récente) => close-tab", () => {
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

// --- R3 : fermeture sur perte de focus fenêtre, restitution conditionnée ---
check("R3 Alt+Tab fenêtre focalisée => close-tab restitue le focus", () => {
  assert.equal(shouldRestoreTriggerFocus("tab", false, true), true);
});
check("R3 Alt+Tab fenêtre SANS focus => aucune restitution", () => {
  assert.equal(shouldRestoreTriggerFocus("tab", false, false), false);
});
check("R3 Escape/overlay fenêtre sans focus => aucune restitution", () => {
  assert.equal(shouldRestoreTriggerFocus("escape", false, false), false);
  assert.equal(shouldRestoreTriggerFocus("overlay", false, false), false);
});
check("R3 Escape et overlay fenêtre focalisée => restitution", () => {
  assert.equal(shouldRestoreTriggerFocus("escape", false, true), true);
  assert.equal(shouldRestoreTriggerFocus("overlay", false, true), true);
});
check("R3 sortie naturelle (close-blur) ne vole pas le focus", () => {
  assert.equal(shouldRestoreTriggerFocus("blur", true, true), false);
});
check("R3 navigation lien et bascule ne restituent pas le focus", () => {
  assert.equal(shouldRestoreTriggerFocus("link", true, true), false);
  assert.equal(shouldRestoreTriggerFocus("toggle", true, true), false);
});
check("R3 fermeture automatique : restitution seulement si le focus était dans le menu", () => {
  assert.equal(shouldRestoreTriggerFocus("auto", true, true), true);
  assert.equal(shouldRestoreTriggerFocus("auto", false, true), false);
  assert.equal(shouldRestoreTriggerFocus(null, true, true), false);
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

// --- C6/R7 : sélection du titre de page ----------------------------------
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
check("C6/R7 un h1 masqué par CSS (rects vides) est écarté", () => {
  const css = [{ id: "css", hidden: true, primary: false }, { id: "visible", hidden: false, primary: false }];
  assert.equal(pickPageTitle(css, (h) => h.hidden)?.id, "visible");
});
check("C6 repli sur le premier h1 visible sans marqueur", () => {
  assert.equal(pickPageTitle(pageHeadings, isHidden)?.id, "secondary");
});
check("C6 aucun h1 visible => null (repli conteneur côté appelant)", () => {
  assert.equal(pickPageTitle([pageHeadings[0]], isHidden), null);
});

// R6 — data-page-title vérifié par AST (pas par regex sur le texte JSX).
function h1HasAttribute(fileSource, attributeName) {
  const sf = ts.createSourceFile("page.tsx", fileSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let found = false;
  walk(sf, (node) => {
    if (found) return;
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = ts.isJsxElement(node)
        ? node.openingElement.tagName.getText(sf)
        : node.tagName.getText(sf);
      if (tag !== "h1") return;
      const attrs = ts.isJsxElement(node) ? node.openingElement.attributes : node.attributes;
      for (const prop of attrs.properties) {
        if (ts.isJsxAttribute(prop) && prop.name.getText(sf) === attributeName) found = true;
      }
    }
  });
  return found;
}
for (const file of ["admin-home.tsx", "app-launcher.tsx"]) {
  const page = await readFile(new URL(`../src/components/${file}`, import.meta.url), "utf8");
  check(`C6 ${file} marque son h1 principal avec data-page-title`, () => {
    assert.ok(h1HasAttribute(page, "data-page-title"), `${file} : data-page-title absent du h1 principal`);
  });
}

// --- C2 : plus de journal de test en commentaire --------------------------
check("C2 le journal R6 en commentaire a été retiré d'app-shell.tsx", () => {
  assert.equal(/Journal de test/.test(source), false, "le journal de test en commentaire est toujours présent");
});

console.log(`\n${passed} vérifications PASS (apps menu: C1, C2, C3, C5, C6/R7, R1, R2, R3).`);
