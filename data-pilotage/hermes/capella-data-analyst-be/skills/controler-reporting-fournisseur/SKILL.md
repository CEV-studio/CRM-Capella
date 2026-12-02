---
name: controler-reporting-fournisseur
description: "Contrôler la réception d’un reporting énergie et vérifier les preuves d’ouverture et d’identifiants avant rapprochement."
---

# Contrôler le reporting fournisseur

## Déclencheur

Le Back Office Belgique transmet une livraison MEGA et les sorties locales du contrôle.

## Entrées

Source et date d’observation déclarées, récap, journal de traitement et registre des écarts. Le Back Office conserve le fichier d’origine. Charge aussi `references/MEGA.md`.

## Étapes

Le ticket et la livraison sont affectés à l’Analyst. Fais lancer `python -B -m pilotage.circuit produire` sous l’identité de calcul Analyst, sur les entrées fictives autorisées. Le modèle lit le journal et les agrégats.

1. Confirme que le journal identifie la source et la date attendues. Lis séparément les étapes octets, ouverture, identifiants et historisation. L’empreinte porte sur les octets reçus.
2. Vérifie que le lecteur local a identifié les colonnes attendues. Compare le nombre de lignes, d’observations énergie et d’EAN uniques. Une ligne mixte peut contenir deux EAN.
3. Isole les cellules numériques, identifiants tronqués, statuts inconnus et lignes hors périmètre par code et numéro de ligne. N’infère aucun EAN manquant.
4. Indique au Back Office belge exactement quel fichier ou quelle colonne doit être vérifié, via le circuit interne déjà autorisé. Une impasse du lecteur avec des données synthétiques devient un ticket technique.

## Conditions d’arrêt

Si les octets sont inaccessibles ou le classeur fermé, clôture le contrôle à cette étape et marque la suite non exécutée. Une erreur de colonne empêche les analyses qui en dépendent. Continue les contrôles indépendants.

## Sortie

Source, date, SHA-256, résultats des quatre étapes, compteurs, exceptions, verdict et une prochaine action.

## Test et exemple

Sur un fichier fictif, deux EAN texte viennent d’une même ligne. Une cellule EAN numérique constitue une exception distincte. Le Back Office consulte le numéro de ligne et fournit le texte exact à la source.
