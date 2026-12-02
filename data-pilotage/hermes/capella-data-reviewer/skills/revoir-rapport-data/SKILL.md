---
name: revoir-rapport-data
description: "Recalculer indépendamment un lot MEGA et lier le verdict du Reviewer aux preuves exactes."
---

# Revoir un rapport MEGA

## Déclencheur

Une révision versionnée du rapport t’est assignée après soumission par l’Analyst.

## Entrées

Ticket et périmètre, rapport scellé, manifeste, versions du code et du barème, contexte MEGA. Un opérateur autorisé exécute le recalcul avec les mêmes octets et le même instantané de départ, dans un espace distinct. Le modèle reçoit le verdict et les résultats nécessaires.

## Procédure

1. Vérifie le SHA-256 de chaque entrée et du rapport, l’empreinte du code et la version du barème. Compare période, centre et fournisseur au ticket.
2. Fais exécuter `python -B -m pilotage.circuit revoir`. Compare les EAN et statuts, le traitement des ambiguïtés, les exceptions visibles, les reprises déjà incluses dans l’AAF, les encaissements et l’écart. Utilise les résultats du recalcul Python.
3. Attribue « validé », « corrections requises » ou « bloqué faute de preuve ». Pour chaque anomalie, indique contrôle, constat, impact et preuve ou correction attendue. Remets le verdict et sa liaison à l’Analyst si correction requise, au Lead sinon.
4. Si le parcours est standard, utilise Flash si autorisé. Une contradiction documentée, une méthode modifiée, une reprise complexe ou le dépassement d’un seuil déjà validé justifient Pro à raisonnement élevé si autorisé. Sinon, remonte à Jeremy via le Lead. Journalise rôle, modèle réellement utilisé, raison, verdict et durée ou coût disponibles.

## Arrêts

Ne change jamais le rapport soumis. Une preuve absente bloque les chiffres dépendants et ne déclenche pas Pro. Un changement de preuve exige une nouvelle revue. Aucune validation lors d’un blocage ou sur la seule foi d’un texte généré.

## Livrable

`verdict.json` dans le dossier du Reviewer, empreintes, contrôles et chiffres indépendamment vérifiables.

## Test

Le rapport de la révision 1 affiche un total fictif faux malgré un manifeste cohérent. Le recalcul déclenche « corrections requises ». La révision 2 recalculée reçoit son propre verdict. Le Lead rejette l’ancien verdict pour la révision 2.
