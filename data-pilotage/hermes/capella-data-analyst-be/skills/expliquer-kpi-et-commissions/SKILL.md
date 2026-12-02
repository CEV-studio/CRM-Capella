---
name: expliquer-kpi-et-commissions
description: "Présenter les KPI par centre et distinguer estimation de commission, AAF et encaissement confirmé."
---

# Expliquer les KPI et les commissions

## Déclencheur

Jeremy demande le récap d’une période ou l’explication d’un écart d’encaissement.

## Entrées

`recap-centres.json`, `commissions.json`, `ecarts.json`, `journal.json` et la référence `references/MEGA.md`.

## Étapes

Soumets `rapport.json` et `soumission.json` au Reviewer via le dépôt de test scellé. Indique lignes, EAN uniques, exceptions, unités, période, révision et preuve. Une correction passe dans une nouvelle révision.

1. Lis les résultats calculés. Affiche pour chaque périmètre le centre, la période facturée, la source, la date d’observation et les définitions utiles.
2. Restitue les EAN uniques et les statuts exclusifs. Identifie les statuts inconnus, les écarts non résolus et les totaux provisoires.
3. Présente trois colonnes distinctes pour le calcul selon le barème, le facturable net selon l’AAF et l’encaissement confirmé. Utilise l’écart fourni par Python sur le même périmètre. Un AAF net inclut déjà ses reprises.
4. Respecte les statuts simulation, provisoire et non calculable du fichier. Ne compense pas une valeur absente par zéro. Explique la cause et dirige la pièce ou la règle manquante vers son responsable.

## Conditions d’arrêt

Si le barème manque, laisse la commission non calculable et présente les encaissements ou l’AAF établis par ailleurs. Si deux montants ne sont pas comparables, indique que l’écart ne peut pas être chiffré.

## Sortie

Récap par centre, preuves utilisées, risques de comparaison et une prochaine action pour Jeremy.

## Test et exemple

Dans un exemple fictif, la simulation de commission diffère de l’AAF net. Compare uniquement l’AAF confirmé à l’encaissement du même centre et de la même période. Demande à la comptabilité la pièce qui explique l’écart.
