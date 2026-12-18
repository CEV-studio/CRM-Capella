# Atlas · Fiabilité et performances du 18 décembre 2026

## Périmètre

Atlas reste une application Next.js modulaire. Supabase vérifie les sessions et conserve les données métier. Les écrans appliquent les permissions cumulées. PostgreSQL vérifie le périmètre des lignes à chaque lecture. Le navigateur ne met pas en cache de fiches hors ligne.

```mermaid
flowchart TD
    A["Navigateur ou application installée"] --> B{"Session valide et compte actif ?"}
    B -->|Non| C["Connexion"]
    B -->|Oui| D{"Permission du module ?"}
    D -->|Non| E["Refus ou retour à l'accueil autorisé"]
    D -->|Oui| F{"Lecture ou transmission ?"}
    F -->|Lecture| G["PostgreSQL · périmètre, agrégats et pagination"]
    G --> A
    F -->|ACD apporteur| H{"Signataire, compteur et facture valides ?"}
    H -->|Non| I["Correction dans le formulaire"]
    H -->|Oui| J{"Dossier déjà transmis ?"}
    J -->|Oui| K["Retour du dossier existant"]
    J -->|Non| L["Transaction dossier, ACD, notifications"]
    L --> M["Confirmation commerciale"]
    M --> N["Après réponse · réservation conditionnelle du mail"]
    N --> O{"Envoi confirmé ?"}
    O -->|Oui| P["Envoyé"]
    O -->|Non| Q["Échec ou vérification manuelle"]
```

| Composant | Comportement vérifié | Emplacement |
| --- | --- | --- |
| Session et permissions | Contrôle d’accès avant le rendu et nouvelle vérification serveur | `src/proxy.ts`, `src/lib/auth.ts`, `src/lib/permissions.ts` |
| Visites | 25 contacts par page, historique sur la fiche, indicateurs sur tous les contacts | `src/app/(app)/prospection/terrain/page.tsx:40`, migration `atlas_reliable_reads` ligne 45 |
| Prospection | 100 contacts, recherche et compteurs par statut, séparation Terrain et Apporteurs | `src/components/atlas/prospection.tsx`, migration ligne 116 |
| Pipeline | Une lecture consolidée des affaires, dernière offre, prochains événements et ACD. L’ADV conserve son annuaire et son historique | `src/components/atlas/sales-data.ts:23`, migration ligne 158 |
| Photo | OCR français sur l’appareil, proposition SIRET, PDL, PRM ou PCE et validation humaine | `src/components/atlas/invoice-photo.tsx:18`, `prepare-atlas.cjs` |
| Notifications | Traitement après réponse et réservation conditionnelle pour éviter le double envoi | `src/lib/partners/notifications.ts:12`, `src/lib/push.ts:34` |
| Supervision | Compteurs agrégés par jour UTC, version et espace, sans identifiant de client. Affichage en heure de Paris | `src/lib/health.ts:27`, `src/app/(app)/admin/supervision/page.tsx:16` |
| Livraison | Build, tests métier et rendu isolé sans secrets de production | `.github/workflows/atlas.yml`, `tests/atlas-render.cjs` |

## Résultats reproductibles

Scénario local de production compilé, avec 250 contacts et 1 250 visites simulées côté données. La liste présente 25 contacts et permet de parcourir les dix pages. Les tailles ci-dessous sont les longueurs des chaînes HTML et JSON avant compression. Les durées incluent le rendu Next.js et les appels vers une API HTTP locale.

| Mesure | Avant | Après |
| --- | ---: | ---: |
| HTML de la liste, caractères | 1 201 264 | 71 965 |
| Réponses du service de données, caractères | 457 902 | 5 942 |
| Requêtes de données, session incluse | 10 | 5 |
| Médiane de trois lectures après chauffe | 130 ms | 22 à 28 ms selon l’exécution |

Deux séries de 50 requêtes concurrentes sur le serveur local ont réussi. Les 95ᵉ percentiles mesurés étaient de 989 et 1 107 ms. Ce scénario partage une session fictive et ne mesure ni les délais Internet, ni la base de production, ni 50 utilisateurs indépendants.

Le test de rendu couvre 119 pages et variantes et 8 parcours restreints. Les tests de permissions couvrent 32 768 combinaisons sur 105 chemins et actions, avec des essais complémentaires dans PostgreSQL éphémère. Le contrôle Excel vérifie les dates, les formules et un EAN de 18 chiffres. La prévisualisation HTTP traite deux lignes fictives sans les importer.

## Exploitation

- Ouvrir **Administration → Supervision**. Les mesures de rendu et de réactivité proviennent d’un échantillonnage à 10 %. Les incidents applicatifs sont regroupés et limités en fréquence. La purge intervient lors de l’écriture de métriques au-delà de 30 jours.
- Le suivi interne fonctionne indépendamment de Sentry. Pour les incidents serveur et les erreurs prises en charge, le relais externe est conditionné à la variable serveur `SENTRY_DSN` en production. Le relais envoie uniquement un code, une zone, une date et la version. Aucun projet Sentry externe n’a été créé.
- Dans **Notifications**, l’utilisateur peut activer les alertes ADV sur un appareil personnel compatible. L’identité de signature est générée au premier usage. L’abonnement et la clé sont inaccessibles aux rôles publics. Le message affiché sur l’écran verrouillé est générique. Les abonnements de plus de 90 jours sont ignorés.
- Les nouveaux mails en attente sont traités après la réponse. Une action ultérieure du même acteur peut reprendre les lignes encore en attente depuis moins d’une heure. L’administrateur peut relancer les autres depuis Notifications. Un envoi sans confirmation reste à contrôler dans Gmail avant toute nouvelle émission. Il n’y a pas de planificateur autonome.
- La création Terrain peut attendre la reconnexion dans la page ouverte. Modifier la saisie ou annuler interrompt cette attente. Fermer la page perd les informations non envoyées. Les opérations sensibles et les ACD ne sont pas rejouées à l’aveugle.
- Aucune migration de données clients ni aucun envoi réel de mail ou de notification mobile n’a été utilisé pour les essais.

## Contrôles restant à suivre

L’analyse Supabase après migration ne signale plus de fonction privilégiée accessible anonymement, de chemin SQL mutable ni de réévaluation de session par ligne. Restent 11 fonctions privilégiées accessibles après connexion, 51 signalements de politiques permissives multiples et la protection des mots de passe compromis à activer dans le service d’authentification. Un signalement indique un point de revue. Les droits métier restent testés séparément.

Les aperçus Vercel et la CI éphémère ne remplacent pas une préproduction permanente avec sa propre base. Les grands traitements d’import et de PDF gardent leurs propres validations. Les prochains travaux dépendent des mesures réelles de charge, du taux d’erreur et de la volumétrie des exports. Les suggestions OCR nécessitent une vérification sur de véritables factures de fournisseurs.
