// Garde de régression — ticket 42d9137c-d101-8101-9e8d-cf4087aa28ad.
// C10 (open redirect) : safeReturnTo des routes calendar/connect et
// calendar/disconnect doit rejeter tout antislash ET vérifier que la valeur,
// une fois résolue contre l'origine, reste sur la même origine. Sinon /parametres.
//
// Test COMPORTEMENTAL : compile les route.ts avec des mocks (auth, cookies,
// admin, calendar) et vérifie la redirection réelle produite par NextResponse.
// Exécution : `node tests/revue-42d9137c.mjs` depuis capella-crm.
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { NextResponse } = require("next/server");
const nodeCrypto = require("node:crypto");

function compile(path, mocks = {}) {
  const js = ts
    .transpileModule(fs.readFileSync(path, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    })
    .outputText;
  const compiled = { exports: {} };
  new Function("require", "module", "exports", js)(
    (name) => (name in mocks ? mocks[name] : require(name)),
    compiled,
    compiled.exports,
  );
  return compiled.exports;
}

// Délimite PRÉCISÉMENT le corps d'une déclaration de fonction : de la première
// accolade ouvrante après la signature jusqu'à l'accolade fermante équilibrée.
// Évite de dépendre de la position de la fonction dans le fichier (ex. un
// lastIndexOf('}') qui capturerait du code ajouté après la fonction).
function extractFunctionBody(src, signature) {
  const start = src.indexOf(signature);
  assert.ok(start >= 0, `signature introuvable : ${signature}`);
  const open = src.indexOf("{", start + signature.length);
  assert.ok(open >= 0, `accolade ouvrante introuvable après : ${signature}`);
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    const ch = src[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return src.slice(open + 1, i);
    }
  }
  throw new Error(`accolade fermante non équilibrée pour : ${signature}`);
}

const origin = "https://crm.capellaenergy.fr";
const profile = { id: "test", permissions: ["crm"], is_active: true };

// --- C10 · calendar/connect ------------------------------------------------
function makeConnect() {
  const cookies = {};
  return {
    cookies,
    mod: compile("src/app/api/calendar/connect/route.ts", {
      "next/headers": { cookies: async () => ({ set: (n, v) => (cookies[n] = v) }) },
      "node:crypto": { default: nodeCrypto },
      "@/lib/auth": { requireProfile: async () => profile },
      "@/lib/calendar": { buildCalendarAuthorizationUrl: (o, s) => `https://accounts.google.com/o/oauth2/auth?state=${s}` },
    }),
  };
}
for (const value of ["/agenda", "/parametres"]) {
  const { cookies, mod } = makeConnect();
  const req = { url: `${origin}/api/calendar/connect?returnTo=${encodeURIComponent(value)}` };
  const res = await mod.GET(req);
  assert.equal(res.status, 307);
  assert.equal(cookies.calendar_oauth_return, value, `connect: ${value} doit être conservé`);
}
for (const value of ["https://evil.example", "//evil.example", "/\\evil.example", "\\\\evil.example", "/ok\\@evil.example"]) {
  const { cookies, mod } = makeConnect();
  const req = { url: `${origin}/api/calendar/connect?returnTo=${encodeURIComponent(value)}` };
  await mod.GET(req);
  assert.equal(cookies.calendar_oauth_return, "/parametres", `connect: ${value} doit retomber sur /parametres`);
}

// --- C10 · calendar/disconnect --------------------------------------------
function makeDisconnect() {
  return compile("src/app/api/calendar/disconnect/route.ts", {
    "@/lib/auth": { requireProfile: async () => profile },
    "@/lib/supabase/admin": {
      createAdminClient: () => ({ from: () => ({ update: () => ({ eq: async () => ({}) }) }) }),
    },
  });
}
async function disconnect(value) {
  const mod = makeDisconnect();
  const form = new FormData();
  form.set("returnTo", value);
  const req = { url: `${origin}/api/calendar/disconnect`, formData: async () => form };
  const res = await mod.POST(req);
  assert.equal(res.status, 303);
  return new URL(res.headers.get("location"));
}
for (const value of ["/agenda", "/parametres"]) {
  const loc = await disconnect(value);
  assert.equal(loc.origin, origin, `disconnect: ${value} doit rester sur l'origine`);
  assert.equal(loc.pathname, value);
  assert.equal(loc.searchParams.get("calendar"), "deconnecte");
}
for (const value of ["https://evil.example", "//evil.example", "/\\evil.example", "\\\\evil.example", "/ok\\@evil.example"]) {
  const loc = await disconnect(value);
  assert.equal(loc.origin, origin, `disconnect: ${value} ne doit pas sortir de l'origine`);
  assert.equal(loc.pathname, "/parametres", `disconnect: ${value} doit retomber sur /parametres`);
}

// --- C11 · partner-list : bouton « + Nouvelle opportunité » -----------------
const partnerList = fs.readFileSync("src/components/partner-list.tsx", "utf8");
assert.ok(
  /hasPermission\(profile,'apporteur'\)&&base==='\/partenaires'/.test(partnerList),
  "C11 : l'affichage du bouton doit exiger base==='/partenaires' (jamais /opportunites/nouvelle hors /partenaires)",
);

// --- C12 / C14 / C15 · dossier partenaire --------------------------------
const dossierPage = fs.readFileSync("src/app/(app)/partenaires/dossiers/[id]/page.tsx", "utf8");
assert.ok(
  /\{hasAnyPermission\(profile,\['apporteur','administration'\]\)&&d\.acd_status==='brouillon'/.test(dossierPage),
  "C15 : OpportunityForm ouvert à apporteur + administration (l'admin conserve la création/soumission)",
);
assert.ok(
  !/hasAnyPermission\(profile,\['apporteur','adv','administration'\]\)&&d\.acd_status==='brouillon'/.test(dossierPage),
  "C12/C15 : l'ADV ne doit pas obtenir OpportunityForm (lecture seule) — ancienne condition à trois rôles retirée",
);
assert.ok(
  /base==='\/adv\/apporteurs'\?`\/adv\/\$\{q\.affaire_id\}`:`\/conversion\/\$\{q\.affaire_id\}`/.test(dossierPage),
  "C14 : « Ouvrir le dossier ADV » doit pointer /adv/${affaire_id} si base=/adv/apporteurs, sinon /conversion/${affaire_id}",
);

// --- C13 · équivalence prouvée dans permissions.ts ------------------------
const permissionsSrc = fs.readFileSync("src/lib/permissions.ts", "utf8");
assert.ok(
  /if\(match\('\/suivi-acd'\)\)return hasAnyPermission\(profile,\['crm','apporteur','adv'\]\)/.test(permissionsSrc),
  "C13 : permissions.ts doit contenir la porte route /suivi-acd = hasAnyPermission(crm,apporteur,adv)",
);

// --- C19 · prémisse prouvée : branche /adv et précédence administration ------
// La garde inline des wrappers /adv/apporteurs/* (C7) suppose que
// canAccessPath('/adv/*') exige la permission 'adv' ET qu'administration passe
// en tête. On prouve les deux sur le code source réel.
assert.ok(
  /match\('\/adv'\)[^\n]*return hasPermission\(profile,'adv'\)/.test(permissionsSrc),
  "C19 : permissions.ts doit contenir la branche match('/adv') renvoyant hasPermission(profile,'adv')",
);
const canAccessBody = extractFunctionBody(permissionsSrc, "export function canAccessPath(");
const adminHeadIdx = canAccessBody.indexOf("if(hasPermission(profile,'administration'))return true;");
const advBranchIdx = canAccessBody.indexOf("match('/adv')");
assert.ok(adminHeadIdx >= 0, "C19 : canAccessPath doit contenir hasPermission(profile,'administration') → true");
assert.ok(
  advBranchIdx > adminHeadIdx,
  "C19 : le passage administration doit rester EN TÊTE de canAccessPath, avant la branche /adv",
);
// Preuve comportementale de la prémisse : admin passe /adv/*, adv seul passe
// /adv/*, apporteur seul est refusé sur /adv/* (justifie l'exclusion d'apporteur).
// Exécutée plus bas, une fois canAccessPath compilé (voir fin du fichier).

// --- C13 · wrapper /partenaires/suivi-acd ---------------------------------
const suiviWrapper = fs.readFileSync("src/app/(app)/partenaires/suivi-acd/page.tsx", "utf8");
assert.ok(/export default async function Page\(\)/.test(suiviWrapper), "C13 : le wrapper doit être un composant async");
assert.ok(
  /await requireProfile\(\)/.test(suiviWrapper),
  "C13 : requireProfile() explicite en tête du wrapper /partenaires/suivi-acd",
);
assert.ok(
  /if\s*\(!hasAnyPermission\(profile,\s*\["crm",\s*"apporteur",\s*"adv"\]\)\)\s*notFound\(\)/.test(suiviWrapper),
  "C13 : garde explicite hasAnyPermission(crm,apporteur,adv) → notFound() (transposition de canAccessPath('/suivi-acd'))",
);

// --- C16 · faux positif « perte de searchParams » fermé -------------------
const suiviPageSrc = fs.readFileSync("src/app/(app)/suivi-acd/page.tsx", "utf8");
assert.ok(
  /export default async function SuiviAcdPage\(\)\s*\{/.test(suiviPageSrc),
  "C16 : la page d'origine SuiviAcdPage déclare une signature SANS paramètres (aucun searchParams)",
);
assert.ok(
  !/SuiviAcdPage\(\s*\{\s*searchParams/.test(suiviPageSrc),
  "C16 : SuiviAcdPage ne déclare aucun searchParams — le wrapper ne peut donc perdre aucun filtre",
);

// --- C7 · trois wrappers /adv/apporteurs/* : garde inline ------------------
for (const wrapper of [
  "src/app/(app)/adv/apporteurs/cotations/page.tsx",
  "src/app/(app)/adv/apporteurs/portefeuille/page.tsx",
  "src/app/(app)/adv/apporteurs/dossiers/[id]/page.tsx",
]) {
  const src = fs.readFileSync(wrapper, "utf8");
  assert.ok(/import\s*\{\s*requireProfile\s*\}\s*from\s*["']@\/lib\/auth["']/.test(src), `C7 : ${wrapper} doit importer requireProfile`);
  assert.ok(/import\s*\{\s*hasAnyPermission\s*\}\s*from\s*["']@\/lib\/permissions["']/.test(src), `C7 : ${wrapper} doit importer hasAnyPermission`);
  assert.ok(/import\s*\{\s*notFound\s*\}\s*from\s*["']next\/navigation["']/.test(src), `C7 : ${wrapper} doit importer notFound`);
  assert.ok(
    /const profile = await requireProfile\(\);\s*(?:\/\/[^\n]*\s*)*if\s*\(!hasAnyPermission\(profile,\s*\[\s*"administration",\s*"adv"\s*\]\)\)\s*notFound\(\)/.test(src),
    `C7 : ${wrapper} doit appliquer la garde inline hasAnyPermission(administration,adv) → notFound() (transposition exacte de canAccessPath('/adv'))`,
  );
  assert.ok(
    !/hasAnyPermission\(profile,\s*\[\s*"administration",\s*"adv",\s*"apporteur"\s*\]\)/.test(src),
    `C7 : ${wrapper} ne doit plus inclure 'apporteur' dans la garde /adv (un apporteur sans adv n'atteint jamais /adv)`,
  );
  const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  assert.ok(!/partnerContext\(/.test(codeOnly), `C7 : ${wrapper} ne doit plus appeler partnerContext() dans le code (la documentation C18 peut le mentionner)`);
  assert.ok(/C18\s*:/.test(src), `C18 : ${wrapper} doit documenter le rôle de partnerContext (aucune initialisation perdue)`);
}

// --- C21 · conséquence de C7 : /adv/apporteurs/* appartient à l'app ADV ------
// (a) apps.ts : l'application id 'adv' déclare bien les préfixes de routes
//     "/adv" ET "/admin/acd" (la zone /adv/apporteurs/* est donc couverte par
//     le préfixe "/adv").
const appsSrc = fs.readFileSync("src/lib/apps.ts", "utf8");
const advAppMatch = appsSrc.match(/id:\s*["']adv["'][\s\S]*?routes:\s*\[([^\]]*)\]/);
assert.ok(advAppMatch, "C21 : apps.ts doit déclarer une application id 'adv' avec une liste routes");
const advRoutes = advAppMatch[1];
assert.ok(
  /["']\/adv["']/.test(advRoutes),
  "C21 : l'application adv doit déclarer le préfixe de route \"/adv\"",
);
assert.ok(
  /["']\/admin\/acd["']/.test(advRoutes),
  "C21 : l'application adv doit déclarer le préfixe de route \"/admin/acd\"",
);
// (b) app-shell.tsx : le shell global calcule currentApp par correspondance de
//     préfixe des routes sur le pathname. Sous /adv/apporteurs/* comme sous
//     /adv, currentApp = app ADV ; la sidebar est donc rendue par le shell
//     global à partir du pathname, et il n'existe AUCUNE sidebar propre aux
//     pages /partenaires/* pour ces routes.
// LIMITE (assumée par le Lead) : la vérification runtime (rendu réel des routes
// /adv/apporteurs/* par profil) reste à faire à la recette prod, le circuit
// n'ayant pas de navigateur.
const appShellSrc = fs.readFileSync("src/components/app-shell.tsx", "utf8");
assert.ok(
  /CRM_APPS\.find\(\s*app\s*=>\s*app\.routes\.some\(\s*r\s*=>\s*path\s*===\s*r\s*\|\|\s*path\.startsWith\(\s*r\s*\+\s*["']\/["']\s*\)\s*\)\s*\)/.test(
    appShellSrc,
  ),
  "C21 : app-shell.tsx doit calculer currentApp par préfixe de routes sur le pathname (path === r || path.startsWith(r + '/'))",
);

// --- C18 · preuve du rôle de partnerContext --------------------------------
// partnerContext ne fait QUE : requireProfile() + garde
// hasAnyPermission(administration, adv, apporteur) + createClient().
// On isole le corps de la fonction et on vérifie qu'il ne contient EXACTEMENT
// ces trois instructions — donc aucune initialisation n'est perdue en le
// remplaçant par une garde inline dans les wrappers /adv/apporteurs/*.
const partnerServerSrc = fs.readFileSync("src/lib/partners/server.ts", "utf8");
const partnerBody = extractFunctionBody(partnerServerSrc, "export async function partnerContext()");
const partnerStatements = partnerBody
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line.length > 0 && !line.startsWith("//"));
// (a) preuve « aucune autre initialisation » : la concaténation normalisée du
// corps de partnerContext est EXACTEMENT les quatre instructions attendues.
assert.equal(
  partnerStatements.join("").replace(/\s+/g, ""),
  "constprofile=awaitrequireProfile();" +
    "if(!hasAnyPermission(profile,['administration','adv','apporteur']))notFound();" +
    "constsupabase=awaitcreateClient();" +
    "return{profile,db:supabase};",
  "C18 : partnerContext = requireProfile() + garde hasAnyPermission(administration,adv,apporteur) + createClient() (+ retour des deux) — aucune autre initialisation",
);
// (b) chaque instruction attendue est vérifiée une à une (sans deepEqual de blocs).
const partnerJoined = partnerStatements.join(" ");
for (const [fragment, message] of [
  ["const profile=await requireProfile();", "C18 : partnerContext doit appeler requireProfile()"],
  [
    "if(!hasAnyPermission(profile,['administration','adv','apporteur'])) notFound();",
    "C18 : partnerContext doit porter la garde hasAnyPermission(administration,adv,apporteur) → notFound()",
  ],
  ["const supabase=await createClient();", "C18 : partnerContext doit créer le client via createClient()"],
  ["return {profile,db:supabase};", "C18 : partnerContext doit retourner {profile,db}"],
]) {
  assert.ok(partnerJoined.includes(fragment), message);
}
assert.ok(
  /import\s*\{\s*requireProfile\s*\}\s*from\s*["']@\/lib\/auth["']/.test(partnerServerSrc),
  "C18 : partnerContext importe requireProfile depuis @/lib/auth",
);
assert.ok(
  /import\s*\{\s*createClient\s*\}\s*from\s*["']@\/lib\/supabase\/server["']/.test(partnerServerSrc),
  "C18 : partnerContext importe createClient depuis @/lib/supabase/server",
);

// --- C1 · chaîne « demander cotation » (bouton → action serveur) ------------
const cotationButton = fs.readFileSync("src/components/demander-cotation-button.tsx", "utf8");
assert.ok(
  /useActionState<[^>]*>\(\s*convertirProspect\s*,\s*null\s*\)/.test(cotationButton),
  "C1 : DemanderCotationButton doit lier useActionState à convertirProspect",
);
assert.ok(
  /result\s*&&\s*!result\.ok/.test(cotationButton) && /result\.message/.test(cotationButton),
  "C1 : le bouton doit rendre result.message quand !ok",
);
const conversionActions = fs.readFileSync("src/app/(app)/conversion/actions.ts", "utf8");
assert.ok(
  /export async function convertirProspect\(\s*_prev\s*:\s*ActionResult\s*\|\s*null\s*,\s*formData\s*:\s*FormData\s*\)/.test(
    conversionActions,
  ),
  "C1 : convertirProspect doit convertir (_prev, formData) (signature useActionState)",
);
assert.ok(
  /redirect\(\s*`\/conversion\/\$\{affaireId\}`\s*\)/.test(conversionActions),
  "C1 : convertirProspect doit rediriger vers /conversion/<id> en cas de succès",
);
console.log("PASS C1 — bouton « demander cotation » : useActionState(convertirProspect), result.message si !ok, redirection /conversion/<id> en succès.");

console.log("PASS C10 — connect et disconnect rejettent antislash / même-origine hors périmètre → /parametres.");
console.log("PASS C11 — bouton « + Nouvelle opportunité » masqué hors base /partenaires.");
console.log("PASS C12 — ADV en lecture seule sur le dossier (aucun OpportunityForm pour adv).");
console.log("PASS C15 — OpportunityForm ouvert à apporteur + administration (soumission admin restaurée).");
console.log("PASS C14 — lien « Ouvrir le dossier ADV » recâblé selon le contexte (adv vs conversion).");
console.log("PASS C13 — wrapper /partenaires/suivi-acd : requireProfile() + garde hasAnyPermission(crm,apporteur,adv) → notFound(), et porte identique dans permissions.ts.");
console.log("PASS C16 — SuiviAcdPage déclare une signature sans paramètres : aucune perte de filtre (faux positif fermé).");
console.log("PASS C7 — les trois wrappers /adv/apporteurs/* appliquent une garde inline hasAnyPermission(administration,adv) → notFound() (transposition exacte de canAccessPath('/adv')), sans 'apporteur'.");
console.log("PASS C21 — app ADV = routes ['/adv','/admin/acd'] ; app-shell.tsx calcule currentApp par préfixe de routes sur le pathname : sous /adv/apporteurs/* la sidebar vient du shell global, aucune sidebar propre aux pages /partenaires/*.");
console.log("PASS C18 — partnerContext = requireProfile() + garde hasAnyPermission(administration,adv,apporteur) + createClient() uniquement : aucune initialisation perdue par la garde inline.");

// --- C6 · /parametres : règle dédiée (décision Lead / cadrage Jeremy) --------
// C17 (réserve documentée, décision Lead / cadrage Jeremy) : /parametres reste
// ouvert à tout profil actif. Les routes API calendar (connect/disconnect)
// exigent requireProfile() ; la connexion agenda reste donc une feature
// personnelle par profil, cohérente avec ce choix d'accès.
const permissionsMod = compile("src/lib/permissions.ts");
const { canAccessPath } = permissionsMod;
const active = (permissions) => ({ id: "t", permissions, is_active: true });
assert.equal(canAccessPath(active(["crm"]), "/parametres"), true, "C6 : commercial crm accède à /parametres (connexion agenda)");
assert.equal(canAccessPath(active(["email"]), "/parametres"), true, "C6 : email seul accède à /parametres");
assert.equal(canAccessPath(active(["administration"]), "/parametres"), true, "C6 : administration accède à /parametres");
assert.equal(canAccessPath(active(["crm_gestion"]), "/parametres"), true, "C6/C17 : crm_gestion seul accède à /parametres (profil actif, pas de liste de permissions)");
assert.equal(canAccessPath(active(["export"]), "/parametres"), true, "C6/C17 : export seul accède à /parametres (profil actif)");
assert.equal(canAccessPath(active([]), "/parametres"), true, "C6/C17 : tout profil actif accède à /parametres (équivalent ancienne liste blanche)");
assert.equal(canAccessPath({ id: "t", permissions: ["crm"], is_active: false }, "/parametres"), false, "C6 : compte inactif exclu de /parametres");
console.log("PASS C6/C17 — /parametres ouvert à tout profil actif (aucune restriction par permission ; inactif exclu).");

// --- C19 (comportemental) · précédence administration + branche /adv --------
assert.equal(canAccessPath(active(["administration"]), "/adv/apporteurs/cotations"), true, "C19 : administration passe /adv/apporteurs/* (hasPermission administration en tête)");
assert.equal(canAccessPath(active(["adv"]), "/adv/apporteurs/cotations"), true, "C19 : adv passe /adv/apporteurs/*");
assert.equal(canAccessPath(active(["apporteur"]), "/adv/apporteurs/cotations"), false, "C19 : apporteur sans adv refusé sur /adv/apporteurs/* (apporteur n'atteint jamais /adv)");
assert.equal(canAccessPath(active(["crm"]), "/adv/apporteurs/cotations"), false, "C19 : crm seul refusé sur /adv/apporteurs/* (la branche /adv exige la permission adv)");
console.log("PASS C19 — prémisse prouvée : match('/adv') → hasPermission('adv'), administration passe en tête de canAccessPath (apporteur seul refusé sur /adv).");
