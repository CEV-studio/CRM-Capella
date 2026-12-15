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

La route de test fonctionne uniquement en Preview sur `feat/copilote-commercial-v1`. Le contrôle partagé
`canUseHarvey` dans `src/lib/permissions.ts` exige un compte actif avec
`administration` ou `crm`. Les étiquettes de profil ne donnent aucun droit.
L’API POST `/api/harvey` vérifie de nouveau le profil. Une demande liée à une fiche est refusée avant toute lecture de dossier.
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

### Preview privée sans fournisseur IA

Laisser la protection Vercel active et le déploiement Git automatique de cette
branche désactivé. Utiliser uniquement le projet Supabase de test
`capella-harvey-preview`. Le serveur refuse les variables Supabase du CRM.
Seuls la connexion de test, le lanceur avec la bulle, la déconnexion et
`/api/harvey` sont ouverts par le proxy de cette preview.

Dans Vercel, limiter les deux variables serveur suivantes à Preview et à la
branche `feat/copilote-commercial-v1`. Créer ensuite une preview manuelle.

- `HARVEY_TEST_PUBLISHABLE_KEY` contient la clé publiable du projet de test.
- `HARVEY_NOTION_TOKEN` contient le secret de la connexion Notion dédiée à la
  lecture seule de Courtage France. Le renseigner comme variable sensible.

Laisser `HARVEY_APPROVED=false`. La route ne lit aucune clé IA. Les fichiers
locaux et la commande de prévisualisation Luna sont indépendants de la route.

#### Essai Hermes sur la preview

L’essai est désactivé par défaut. La réponse issue du playbook ou d’une fiche
reste prioritaire. En l’absence de source, seul le test de comparaison entre
courant alternatif et courant continu est autorisé par le relais. Il utilise
uniquement une question reformulée à partir de termes publics. Aucun extrait,
identifiant ou historique n’est inclus. La réponse générale est signalée comme
extérieure aux fiches et ne porte pas de citation.

Le projet Supabase de test relaie des messages chiffrés entre le serveur CRM
et le profil VPS `capella-harvey-preview`. Le mode `probe` ne transmet qu’un
signal de contrôle. Le mode `once` autorise un essai unique avec ChatGPT.
Le relais revient à `off` dès l’acceptation d’une demande. Le processus temporaire
du VPS se termine après une demande ou quatre minutes d’attente. En cas d’échec
ou d’indisponibilité, le CRM conserve sa réponse locale.

La première question autorisée déclenche la lecture des cinq sections.
Chaque instance garde le dernier index complet en mémoire pendant quinze
minutes avant de le rafraîchir. Après un échec, elle réessaie une minute
plus tard si elle a encore un index. Une instance froide sans index refuse
de répondre si la lecture échoue. Aucun index local ne fait partie du build.

Harvey restitue un extrait de la fiche avec sa source et sa date ou version.
La date d’effet est distincte de la version Notion. Un modèle ambigu ou
incomplet peut entraîner un refus. Le commercial doit relire le brouillon
et compléter les champs entre crochets. Harvey ne peut rien envoyer.

`npm run test:harvey` vérifie les permissions, les refus, la recherche,
les modèles et la synchronisation sans contacter de service externe.
