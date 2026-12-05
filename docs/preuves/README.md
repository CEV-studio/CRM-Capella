# Preuves de la Product Factory · 5 décembre 2026

## Échec contrôlé et reprise automatique

Le [journal JSON](escalade-recette-2026-12-05.json) contient les reçus de la file d’escalade et les étapes horodatées en UTC.

- [Capture du message Telegram 629](telegram-echec-629.png). Le service a réellement tenté d’archiver un cache volontairement absent dans le dossier du ticket de recette. Telegram a confirmé l’envoi de l’alerte après l’échec.
- La recette de reprise reproduit l’erreur Python `ModuleNotFoundError` liée à `crm_review_files`. Lors du premier essai, la reprise a passé les contrôles Dev puis l’UX a refusé le libellé artificiel « Applications de test ». Un nouveau ticket, avec le libellé « Vos applications » comme critère explicite, a permis de retester la reprise depuis l’erreur initiale. Les tickets de recette ont utilisé des espaces de travail isolés.

Les captures ont été recadrées sur les messages concernés.

## Preuves de la passe précédente

- [Journal de concurrence et d’escalade](concurrence-escalade-2026-12-05.json)
- [Captures des escalades antérieures](telegram-escalades-621-622.png)
- [Captures des clôtures des PR 60 et 61](telegram-clotures-pr60-pr61.png)
