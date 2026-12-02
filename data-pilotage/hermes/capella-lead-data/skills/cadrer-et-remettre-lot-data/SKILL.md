---
name: cadrer-et-remettre-lot-data
description: "Cadrer les KPI MEGA, assigner Analyst et Reviewer, contrôler la remise et escalader les exceptions."
---

# Cadrer, suivre et remettre le lot MEGA

## Déclencheur

Jeremy demande un rapport, ou le Back Office signale qu’un lot est disponible.

## Entrées

Ticket, source, période, centres, résultat attendu, date d’observation, livraison, version du barème et contexte MEGA versionné.

## Procédure

1. Fixe et versionne le périmètre dans le ticket. Identifie les preuves attendues et les règles restant à valider avec Jeremy. Donne la propriété du travail à l’Analyst.
2. Demande à l’Analyst une nouvelle révision avec empreintes des entrées, du code, du barème et du rapport. Passe la propriété de la carte au Reviewer. Réutilise la même carte ou lie une carte au même lot dans le Kanban uniquement après autorisation. Limite la passation au ticket, à la période, au périmètre, au verdict, à la preuve et à l’action attendue.
3. Après « corrections requises », réassigne à l’Analyst et demande une nouvelle revue de la nouvelle révision. Après un blocage, transmets la pièce ou le dossier au Back Office, un bug à un ticket technique et les règles, barèmes ou écarts financiers inexpliqués à Jeremy.
4. Après validation, fais exécuter `python -B -m pilotage.circuit remettre` avec la dernière révision. Présente uniquement les chiffres justifiés et une action prioritaire. Journalise le modèle effectivement utilisé. Le modèle d’orchestration déjà autorisé suffit, avec Pro seulement pour expliquer un arbitrage complexe si autorisé.

## Arrêts

Aucun rapport définitif avec une preuve bloquante ou un verdict d’une autre version. Présente les contrôles déjà vérifiables. Laisse à Jeremy les décisions de barème, d’écriture, d’accès et d’engagement financier.

## Livrable

Ticket cadré, passations, rapport revu ou blocage documenté, destinataire et prochaine action.

## Test

Donne au Lead une révision 2 et un verdict de révision 1. La remise est bloquée. Donne le verdict valide lié à la révision 2 et vérifie que la remise est acceptée.
