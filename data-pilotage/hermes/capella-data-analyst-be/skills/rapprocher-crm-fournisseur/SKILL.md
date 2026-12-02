---
name: rapprocher-crm-fournisseur
description: "Expliquer le résultat d’un rapprochement MEGA–CRM et répartir les écarts vers leurs responsables."
---

# Rapprocher CRM et fournisseur

## Déclencheur

Le journal indique que le contrôle des observations a abouti, même avec des exceptions.

## Entrées

Récap, écarts, journal, historique des observations et dictionnaire dans `references/MEGA.md`.

## Étapes

Pour une revue reproductible, fournis les empreintes des entrées et de l’instantané historique de départ, s’il est utilisé. Le Back Office coordonne les corrections CRM ou fournisseur.

1. Vérifie le périmètre fournisseur, énergie et période facturée sur les deux jeux. Utilise la clé de la version configurée, EAN exact et produit dans la période et la source retenues.
2. Distingue la livraison, le SHA-256 des octets et la date d’observation. Un rejeu ajoute au plus une trace de livraison. Une révision conserve ses versions. Décris les ajouts et retraits observés dans la révision.
3. Une absence n’autorise pas une correction automatique. Plusieurs candidats sont ambigus. Une transition est datée au constat et conserve séparément la première observation et la date d’effet fournisseur.
4. Route le fichier fournisseur vers le Back Office Belgique, l’export CRM vers le référent CRM Belgique, le désaccord de définition vers le Lead avec Jeremy. Explique les preuves dans le circuit interne autorisé, sans ajouter de numéro client brut.

## Conditions d’arrêt

Arrête le rapprochement du périmètre dont la période ou le fichier manque. Si plusieurs candidats existent, garde l’écart ouvert. Une incohérence reproductible avec des données fictives devient un ticket technique.

## Sortie

Périmètre, clé, compteurs comparables, révisions et transitions utiles, codes d’écart, source et responsable de correction.

## Test et exemple

Un EAN fictif passe d’en attente à effectif dans le rapport suivant. Compte une transition datée et maintiens le total d’EAN uniques. Si le CRM a deux lignes candidates, rapporte l’ambiguïté au référent CRM.
