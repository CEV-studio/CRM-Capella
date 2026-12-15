# Capella CRM

CRM de Capella Energy — prospection et suivi commercial, pour un admin et
un nombre illimité de commerciaux.

**Si tu es Jeremy : lis [GUIDE-JEREMY.md](./GUIDE-JEREMY.md), pas ce fichier.**

## Stack

Next.js (App Router) + TypeScript + Tailwind · Supabase (Postgres, Auth, RLS) ·
déploiement Vercel + Supabase cloud.

## Structure

```
supabase/migrations/   0001 schéma · 0002 sécurité RLS · 0003 référentiels
supabase/tests/        rls_isolation.sql — 19 tests d'isolation entre commerciaux
src/lib/supabase/      client navigateur · client serveur · client admin (clé de service)
src/lib/domain/        étapes, couleurs et types — miroir des migrations SQL
src/lib/auth.ts        requireProfile() / requireAdmin()
src/proxy.ts           rafraîchit la session, redirige vers /connexion
```

## Principes

- **La sécurité vit dans Postgres, pas dans l'application.** Les politiques RLS
  de `0002_rls.sql` sont la seule barrière qui compte. Toute nouvelle table
  doit avoir ses politiques *et* un test dans `rls_isolation.sql`.
- **Le client admin (`createAdminClient`) contourne RLS.** Chaque appel doit être
  précédé de `requireAdmin()`.
- **Les libellés d'étapes ne changent jamais** : ce sont ceux du CRM Sheets
  d'origine, connus par cœur des commerciaux. `src/lib/domain/stages.ts` et
  `0003_seed.sql` doivent rester synchronisés.
- **Aucune couleur en dur** hors de `globals.css` et des référentiels d'étapes.

## Commandes

```bash
npm run dev     # développement
npm run build   # vérifie types + build de production
npm run lint
```

## Tester la sécurité

Dans Supabase → SQL Editor, après avoir chargé `supabase/tests/rls_isolation.sql` :

```sql
select * from public.test_rls();
```

Les 19 lignes doivent afficher `ok = true`.

## Harvey · copilote commercial France pro

Harvey reste désactivé sans validation de Jeremy. Le contrôle partagé
`canUseHarvey` dans `src/lib/permissions.ts` exige un compte actif avec
`administration` ou `crm`. Les étiquettes de profil ne donnent aucun droit.
L’API POST `/api/harvey` vérifie de nouveau le profil. La case de contexte
est décochée à chaque changement de page. La lecture se fait via la session
Supabase et ses politiques RLS, sur une ligne non supprimée uniquement.
Les échanges restent dans la mémoire de l’onglet et disparaissent au
rechargement. Seul l’état d’ouverture va dans `sessionStorage`.

### Synchroniser les fiches Notion en lecture seule

Depuis un terminal PowerShell local, dans `capella-crm/`, exécuter ce bloc.
Saisir le jeton de « Harvey - Courtage France (lecture seule) » uniquement
dans l’invite masquée. Ne pas le mettre dans un fichier ni dans la commande.

```powershell
$env:HARVEY_APPROVED = 'false'
$jeton = Read-Host 'Jeton Notion' -AsSecureString
try {
    $env:HARVEY_NOTION_TOKEN = [System.Net.NetworkCredential]::new('', $jeton).Password
    npm.cmd run --silent harvey:sync-notion
} finally {
    Remove-Item -LiteralPath Env:HARVEY_NOTION_TOKEN -ErrorAction SilentlyContinue
    $jeton.Dispose()
}
```

`npm run harvey:sync-notion` exécute un script Node indépendant de Next.js.
Le jeton est lu dans l’environnement de cette commande uniquement.
Le script utilise les [GET paginés des blocs enfants](https://developers.notion.com/reference/get-block-children)
de la page `4309137c-d101-81c7-9807-c8b49517d3c2` et de ses descendants.
Il vérifie chaque parent. Il ne consulte ni recherche globale, ni liens,
ni copies synchronisées depuis une autre source, ni bases de données.
Les images et pièces jointes sont ignorées. Les filtres écartent les
fiches sensibles détectées. Ils ne remplacent pas le filtrage de la source.

La lecture doit retrouver cinq sections sous forme de sous-pages, de
titres de même niveau ou de volets dépliants. Les fiches conservent leur
titre, leur rubrique, la source indiquée et, si elle est explicite, la
date d’effet. La dernière modification Notion sert de version de repli.
Le titre réel sert de critère de recherche si le playbook ne précise
aucune situation. Les limites de taille des modèles restent identiques.

Le bilan compte uniquement les fiches Notion indexées et exclues. Les
pièces jointes ignorées et fiches supprimées ne sont pas des exclusions.
Après lecture complète, la commande remplace atomiquement la collection
Notion dans `.harvey/index.json`, y compris les suppressions, et conserve
la collection locale. En cas d’échec, elle renvoie un code non nul et
laisse l’index précédent intact. Aucun appel IA, CRM ou Supabase.

### Préparer la collection de fichiers locaux

Placer l’export approuvé dans `corpus/` **à la racine Git**, à côté de
`capella-crm/`. Depuis `capella-crm/`, exécuter `npm run harvey:index`
après chaque changement. La commande reconstruit la collection locale de
`.harvey/index.json`, signale les fichiers ignorés et retire aussi les
fiches supprimées. Un dossier absent vide uniquement la collection locale.
Les fiches synchronisées depuis Notion sont conservées. Garder le
rapport local et anonymiser tout nom de pièce sensible avant partage.
Ni l’export ni l’index ne doivent quitter la machine. Une instance sans
index local n’a aucune couverture documentaire. Aucun stockage distant,
aucune migration ni extension Postgres.

Le script accepte les fichiers UTF-8 `.md`, `.markdown` et `.txt`.
Utiliser une fiche par fichier. Les liens symboliques, images, fichiers
illisibles, archives, mentions sensibles et contenus suspects sont écartés.
Cette détection par motifs complète le filtrage humain préalable. Elle
peut manquer un identifiant inhabituel ou exclure une fiche légitime.
Contrôler le rapport et les fichiers avant activation.

L’en-tête facultatif entre lignes `---` utilise une clé et une valeur
simple par ligne. Le texte source reste intact. Les clés reconnues sont
`titre`, `type` (marche, procedure, playbook), `perimetre` (fr-pro),
`date` ou `version`, `source`, `url` officielle HTTPS pour une source
externe, `effet`, `statut` (valide, corrige, archive), `remplace`
(chemin relatif à corpus/ ou titre de l’ancienne fiche) et `situation`.
Les corrections exigent `remplace`. Sans métadonnées, le titre et la
collection viennent du texte ou du chemin. Le type est déduit du dossier
et vaut marche par défaut. Les fiches sans date ou version explicite
dans l’en-tête, le texte ou le nom sont écartées. Ne pas utiliser la date
d’import comme date de référence.

Le classement lexical retient au plus trois passages métier d’environ
2 000 caractères ou une seule fiche playbook de 6 000 caractères maximum,
choisie sur sa rubrique Situation. Les modèles restent dans ces fiches.
Conserver les rubriques Objet et Corps dans le texte du mail validé.
Les réponses doivent reprendre un extrait du passage cité. Le serveur
construit la citation. Les taux de TVA gaz requièrent une pièce donnant
les deux taux et leurs bornes, le TRVE une correction explicite. Le
brief et les tests n’alimentent jamais l’index de travail.

### Essai local et inspection avant accord

Depuis `capella-crm/` avec Node 24 ou 26, utiliser PowerShell.

```powershell
$env:HARVEY_APPROVED = 'false'
$env:NEXT_TELEMETRY_DISABLED = '1'
npm.cmd run --silent harvey:apercu
if ($LASTEXITCODE -eq 0) { notepad.exe .\.harvey\luna-question.txt }
npm.cmd run --silent harvey:apercu -- --mail
if ($LASTEXITCODE -eq 0) { notepad.exe .\.harvey\luna-mail.txt }
npm.cmd run harvey:local
```

Le serveur sur http://127.0.0.1:3186 réutilise la bulle et les refus.
Il n'a pas d'accès applicatif au CRM, à l'index ou à OpenAI. Il ne valide
donc pas une connexion CRM ou la qualité d’une réponse. Les deux fichiers
privés contiennent le corps JSON de chaque requête envisagée, construit
hors réseau. Ne pas les joindre à un ticket. Les régénérer après modification
de l’index ou des instructions.

Pour contrôler les exclusions, exécuter `& .\scripts\harvey-audit.ps1`
dans un terminal local. Le script demande le jeton en saisie masquée puis
exécute `npm run harvey:audit-notion`. Les motifs agrégés concernent la
source au moment de cette lecture, sans écriture sur disque ou dans Notion.
L’index seul ne permet pas de reconstituer les exclusions passées.

### Activer seulement après accord de Jeremy

Les quatre variables sont réservées au serveur, sans préfixe public.

| Variable | Valeur |
| --- | --- |
| `HARVEY_APPROVED` | `false` par défaut. Passer à `true` après validation explicite du flux et du fournisseur. |
| `HARVEY_PROVIDER` | `openai` |
| `HARVEY_MODEL` | `gpt-6-luna` |
| `HARVEY_API_KEY` | Clé dédiée fournie après validation |

L’API du CRM utilise uniquement [Responses](https://developers.openai.com/api/reference/resources/responses/methods/create)
avec `reasoning.effort=medium`, `store=false`, une sortie JSON et
`max_output_tokens=1200`. L’essai exclut l’environnement Vercel Production.
Le serveur transmettrait les [instructions](./src/lib/harvey/prompt.ts),
la question (1 500 caractères maximum), le mode brouillon et seulement le
type et le texte du premier passage classé. Les références sont rattachées
localement après validation de l’extrait. Le serveur refuse la requête si
instructions et entrée dépassent ensemble 8 192 octets UTF-8. Cette borne
porte sur les octets, pas sur un décompte exact des jetons facturés.

L’historique peut guider la recherche sur le serveur CRM mais ne part pas
chez le fournisseur. Si la case fiche est cochée, le serveur vérifie les
permissions et la visibilité RLS de l’identifiant puis demande de décocher
la case pour l’essai. Ne saisir aucune donnée client. Relire les brouillons.
Vérifier la [politique de conservation](https://developers.openai.com/api/docs/guides/your-data)
avant tout accord. `store=false` ne vaut pas garantie de rétention nulle.

### Proposition pour une preview isolée

Avant le moindre transfert, valider l’accès du compte avec Vercel Authentication
et tester le refus sans session. Prévoir un projet de test et un Supabase de
test indépendants, sans héritage des secrets de production. Limiter la clé
serveur à Preview et à la branche Harvey dans Settings → Environment Variables.

Après autorisation séparée, un processus de synchronisation dédié pourrait
relire uniquement l’arborescence approuvée avec le compte Notion en lecture
seule, appliquer les filtres et publier une version complète dans un stockage
privé réservé à la preview. Basculer la référence de version après validation,
conserver la précédente en cas d’échec et purger les anciennes versions selon
la durée convenue. La route authentifiée lirait la version active côté serveur
sans exposer le fichier, le jeton ou une URL de téléchargement au navigateur.
Ce stockage et ce transfert ne sont pas activés.

`npm run test:harvey` teste l’indexation dans un répertoire temporaire,
les permissions et la route avec des appels simulés, sans service distant.
