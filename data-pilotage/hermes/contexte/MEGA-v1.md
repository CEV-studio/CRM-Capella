# Contexte MEGA v1 — Belgique énergie

## Sources et responsabilités

- **Fournisseur** — export MEGA remis par le Back Office Belgique, avec identité de livraison et date métier déclarée. Le fichier d’origine est conservé. Le rapport et le journal utilisent son empreinte SHA-256.
- **CRM** — export fictif pour la V1. La colonne `source` et le produit limitent le rapprochement. Le Back Office coordonne la correction avec le référent CRM Belgique.
- **AAF** — justificatif net confirmé, par source, mois et centre. Les ajustements et reprises déjà inclus ne sont pas repris en déduction.
- **Encaissement** — preuve confirmée séparée de l’AAF, pour le même périmètre. Le Back Office coordonne la collecte de la preuve. Jeremy arbitre l’écart financier non résolu.

## Clés et périodes

Rapproche par EAN texte exact, produit et période facturée, dans la source MEGA. Le centre vient du fournisseur pour le récap. Un désaccord de centre est un écart. Gaz et électricité sur une même ligne fournissent deux observations. Les identifiants numériques Excel restent non vérifiables.

La date d’observation désigne la date du reporting contrôlé. La première observation est la date la plus ancienne dont l’historique local dispose. La date d’effet est celle du fournisseur. La période facturée vient d’une colonne explicite. Une date manquante reste manquante. Aucune règle calendaire de bascule n’est appliquée.

## Statuts et comptage

| État interne | Exemple fictif fournisseur | Compteur |
| --- | --- | --- |
| `signed` | signé | Signés, statut courant |
| `active` | effectif | Activés, statut courant |
| `canceled` | annulé | Annulés |
| `terminated` | résilié | Résiliés |
| `pending` | en attente | En attente |
| `unknown` | libellé absent ou non reconnu | Inconnus |

Un EAN compte une fois dans une période facturée. Chaque statut est exclusif. Les centres contradictoires sont mis en attribution indéterminée. Un nouveau statut entre deux dates observées donne une transition, pas une vente supplémentaire. Les versions réémises du même jour sont comparées et conservées dans l’état local.

## Validé pour la V1 et à confirmer avant l’usage réel

Les contrôles sur les EAN, le rejeu, la séparation des dates et des preuves financières font partie du mandat de V1. Le dictionnaire d’exemple, les barèmes, l’éligibilité, les codes centre et le format des preuves sont illustratifs. Jeremy doit valider les valeurs réelles, les libellés source et la politique de complétude d’un AAF ou d’un encaissement. Les écarts ne sont pas des écritures comptables.
