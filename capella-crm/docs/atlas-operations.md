# Atlas · exploitation des demandes et des envois

## Flux métier

Le commercial transmet une demande d’ACD à l’ADV. La demande sur fiche, ses compteurs, la fiche et l’alerte interne sont validés ensemble. En cas de coupure, la même clé de soumission renvoie la demande existante. Les créations directes Terrain et Apporteurs conservent leurs procédures dédiées. Le SIRET reste obligatoire.

Le CRM externe assure l’envoi au client, la signature et la génération du comparatif. L’ADV confirme les étapes dans Atlas. La cotation reste à l’initiative du commercial après signature. L’ADV dépose le PDF dans Cotations. Aucun statut externe n’est déduit automatiquement.

Les listes Ventes et Terrain utilisent les droits de la session. « À planifier » signale les fiches sans texte ou sans date, hors événement confirmé en cours ou à venir. « Rappels sans action ni date » est un sous-ensemble. Les échéances apparaissent dans le CRM à huit mois calendaires, regroupées par dossier. La date d’un contrat signé rattaché au compteur est prioritaire. À défaut, la date du compteur est utilisée, puis celle de la fiche en l’absence de date sur les compteurs. Aucune relance n’est créée à la place du commercial.

## Déploiement et restauration

1. Rejouer les tests des permissions et de la base éphémère. Vérifier les fichiers de migration par contenu et nom logique. Les horodatages attribués par la console de production peuvent différer de ceux du dépôt.
2. Appliquer dans l’ordre les trois migrations atlas_request_consistency, atlas_background_delivery et atlas_sales_review. Les fonctions publiques Harvey réutilisent les contrôles du relais privé. Le matériel du relais, les identifiants OVH et les objets de stockage restent à restaurer séparément. Le test PGlite ne simule pas la restauration du stockage Supabase.
3. Vérifier le domaine de production après publication. Le planificateur reste désactivé lors d’une restauration. Activer uniquement sur la base de production associée au domaine avec le script `supabase/ops/enable-atlas-delivery.sql`. Vérifier dans cron.job que le nom est unique et que la tâche s’exécute chaque minute.
4. Contrôler Administration → Supervision. Les lignes historiques sont bloquées par la base. Une alerte sans remise confirmée reste à vérifier dans la boîte avant toute action. Seuls les échecs certains des nouvelles alertes ACD sont repris automatiquement, au maximum trois tentatives au total, espacées de cinq minutes. Un ticket aléatoire valable une minute, à usage unique, réveille le serveur. Il ne contient aucun message.

## Lots Terrain

La confirmation enregistre uniquement les éléments sélectionnés. Les vérifications portent sur la fiche, le destinataire, les balises, la boîte et les permissions, avant chaque envoi. Un refus ou un changement interrompt le reste du lot. « Arrêter après cet e-mail » annule les éléments non réservés. Une perte de confirmation impose de vérifier la boîte. Les entrées terminées sont supprimées de la file. Le planificateur purge les réservations abandonnées après cinq minutes et les tâches en attente après deux heures. Le statut durable et l’historique restent attachés à la fiche.

## Interruption et surveillance

Pour suspendre les réveils périodiques, exécuter `select cron.unschedule('atlas-delivery-v1')` dans la base de production. Les envois déjà engagés et le lancement immédiat après confirmation restent possibles. Pour arrêter aussi ces derniers, désactiver la route de confirmation et les envois immédiats dans la version déployée. Ne jamais remettre en bloc des lignes en attente.

La supervision affiche aussi des temps de réponse HTTP échantillonnés pour Harvey. Les questions et les réponses ne sont pas incluses. Le plafond de concurrence et les droits du pilote sont conservés.
