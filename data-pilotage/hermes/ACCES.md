# Matrice des accès — préparation de V1

| Ressource | Accès proposé au Lead Data & Pilotage | Accès techniquement vérifié pour ce profil |
| --- | --- | --- |
| Récap, écarts, commissions et journal dans un dossier de test | Lecture des sorties contrôlées seulement. Au départ, l’opérateur transmet une copie revue comme entrée à la session. | Profil non installé. Les sorties locales ont été lues pendant la recette Python. |
| Fichier MEGA original | Transmis au traitement local par le Back Office Belgique. Aucun accès du profil. | Aucun droit accordé. |
| Gmail ou Drive | Aucun MCP ni accès permanent. | Aucun droit accordé. La consultation ponctuelle du seul message de test BE-001 a été effectuée par Codex dans la connexion existante. |
| CRM, base de données et dossiers des centres | Aucun accès du profil. Export fictif fourni au traitement par l’opérateur. | Aucun droit accordé. |
| AAF et preuves bancaires | Entrées fictives pour la recette. Le profil reçoit uniquement les montants agrégés contrôlés. | Aucune source comptable réelle connectée. |
| Exécution et modèle | Python est lancé par l’opérateur. Choisir le modèle et une identité limitée séparément avant activation. | Aucun accès au modèle vérifié. |
| Correction et tickets | Transmettre un écart à son responsable via le circuit interne déjà autorisé. Préparer un ticket technique sur preuves fictives si le code est en cause. | Aucun droit d’écriture ou d’envoi accordé. |

Un environnement d’exécution isolé et un répertoire autorisé en lecture seule sont des contrôles système. Le fichier `config.yaml` propose un jeu d’outils limité. Vérifie sa portée dans le profil avant toute activation.
