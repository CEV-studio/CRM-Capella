# Capella — Data & Pilotage V1

Pipeline local **MEGA → rapprochement → récap par centre**. Python calcule et SQLite garde les versions. Le profil Hermes explique les résultats contrôlés. Les dossiers `exemples/` et `tests/` contiennent uniquement des données fictives.

## Lancer

Depuis `data-pilotage/`, avec Python 3.11 ou ultérieur.

```bash
python -B -m unittest discover -s tests -v
python -B -m pilotage --configuration exemples/regles-fictives.json --fournisseur exemples/mega-novembre-fictif.csv --crm exemples/crm-novembre-fictif.csv --aaf exemples/aaf-novembre-fictif.csv --encaissements exemples/encaissements-novembre-fictif.csv --date-observation 2026-11-20 --livraison DEMO-1 --etat resultats/historique.sqlite --sortie resultats/demo-1
```

Le parcours CSV utilise uniquement la bibliothèque standard. Pour un XLSX non chiffré, `openpyxl` lit les types de cellule en lecture seule.

```bash
python -m venv .venv
# Dans cet environnement : python -m pip install -r requirements-xlsx.txt
```

Sous Windows, lance `.venv/Scripts/python.exe`. Sous Linux ou macOS, utilise `.venv/bin/python`. Les fichiers chiffrés nécessitent une ouverture autorisée hors du pipeline avant import. Aucun déchiffreur n’est installé par ce pack. [Guide openpyxl](https://openpyxl.readthedocs.io/en/stable/tutorial.html)

## Contrat d’entrée

- CSV UTF-8 ou XLSX non chiffré pour le fournisseur et le CRM. La première ligne contient les en-têtes. Choisis l’onglet fournisseur dans le JSON de configuration si nécessaire. Pour l’export CRM XLSX, la feuille active est lue.
- Colonnes `centre`, `statut`, `periode_facturee` et `ean` avec `produit`, ou `ean_electricite` et `ean_gaz`. Le CRM exige `source`. Le fournisseur accepte `date_effet` au format `AAAA-MM-JJ` et peut porter `source` pour filtrer un fichier multi-fournisseurs. Configure les centres, les libellés et les barèmes sur des données de test.
- En CSV, la période est `AAAA-MM`. En XLSX, une date typée au premier du mois est aussi acceptée. Une date d’effet et une période non valides restent inconnues. Le rapprochement porte sur EAN exact, produit et période dans la source retenue.
- AAF et encaissements sont des exports CSV facultatifs. Colonnes `source,centre,periode_facturee,reference,montant_eur,confirmation,base`. Utilise `confirme` pour une preuve confirmée. Pour l’AAF, la base est `net_ajustements_inclus`. Pour la banque, elle est `encaissement`. La référence déduplique la même pièce. Une référence contradictoire invalide le chiffre des périmètres concernés.

## Lire le résultat

Chaque exécution crée un nouveau dossier de sortie. Réutilise la même base `--etat` pour comparer les observations et donne une identité de livraison distincte à chaque réception. Un fichier octet pour octet identique conserve sa date d’observation originale. Une nouvelle version métier d’un même jour conserve la version précédente. Un nouvel emballage avec le même contenu du dernier rapport du jour ne crée pas de révision métier. Les transitions résultent de la dernière révision de chaque date. Une présence simultanée ambiguë interrompt la comparaison automatique pour cet EAN.

| Fichier | Usage |
| --- | --- |
| `recap-centres.json` | KPI exclusifs, périodes facturées, dates et historique. La première observation locale n’est pas une vente. |
| `ecarts.json` | Contrôles en échec, source, numéro de ligne, champ et destinataire de correction. |
| `commissions.json` | Calcul théorique selon le barème, AAF net confirmé, encaissement confirmé et différence. Un montant absent reste nul au sens JSON. |
| `journal.json` | Version, date, empreinte du fournisseur, étapes, compteurs, codes d’exception et verdict. |

Le code retourne **2** si l’entrée fournisseur ne peut être traitée ou si le lancement est invalide. Les étapes indépendantes sont produites si possible. Un résultat partiel peut aussi retourner **0** lorsque le rapport fournisseur a été traité. Vérifie le verdict du journal. Les empreintes d’EAN dans l’historique sont des références pseudonymes. Conserve cet état et les résultats dans le périmètre local autorisé.

Le [contexte MEGA versionné](hermes/contexte/MEGA-v1.md) décrit les définitions. Les statuts, le barème et les pièces de l’exemple sont fictifs. L’AAF et l’encaissement ne se substituent pas au calcul et aucun barème fictif ne produit de montant dû.

## Relancer le circuit fictif

Le Lead cadre le périmètre avec `exemples/ticket-fictif.json`. Prendre une référence de ticket et une révision nouvelles pour chaque changement soumis. La passation indique le propriétaire actif, la période, le périmètre, le verdict, la preuve et l’action attendue. Garder la dernière révision par ticket dans le registre opérateur. Les répertoires de sortie sont neufs et leur parent doit exister.

| Acteur | Commande | Preuve |
| --- | --- | --- |
| Analyst | `python -B -m pilotage.circuit produire <entrées> --revision 1 --sortie chemin/analyst-v1` | `soumission.json`, KPI et projet de rapport |
| Reviewer | `python -B -m pilotage.circuit revoir <mêmes entrées> --revision 1 --soumission chemin/analyst-v1 --sortie chemin/revue-v1` | `verdict.json` lié à chaque preuve. Code retour 2 sur blocage ou correction. |
| Lead | `python -B -m pilotage.circuit remettre <mêmes entrées> --revision 1 --soumission chemin/analyst-v1 --verdict chemin/revue-v1/verdict.json --sortie chemin/remise-v1` | `remise.json` ou blocage |

`<entrées>` comprend `--ticket`, `--configuration`, `--fournisseur`, `--crm`, `--aaf` et `--encaissements`. Pour un traitement qui dépend d’observations précédentes, passer aux trois étapes le même instantané SQLite fermé via `--historique`. Le calcul utilise une copie privée et laisse l’original intact. La commande directe `pilotage` reste le point d’entrée pour alimenter l’historique. Faire une sauvegarde SQLite ou arrêter l’écriture avant de fournir l’instantané.

Sur les exemples de base, le Sud manque d’AAF et de preuve d’encaissement. Le Reviewer bloque la remise et conserve les chiffres indépendamment vérifiables. Pour rejouer le refus d’un total faux, la validation de la révision 2 et les droits POSIX, lancer sous root dans un bac POSIX temporaire disposant de `setpriv` et des comptes `nobody`, `daemon` et `www-data`.

```bash
sh tests/recette-posix.sh
# Tester aussi la découverte isolée des profils et skills, si Hermes est déjà installé.
sh tests/recette-posix.sh /chemin/vers/hermes utilisateur-hermes
```

Le test POSIX scelle les soumissions et les verdicts sous un compte tiers. En usage courant, appliquer les accès de la [matrice](hermes/ACCES.md). Le Kanban partagé reste disponible sur l’instance Hermes, sans raccordement pour ce circuit. Toute future carte reprend les mêmes passations et ne contient ni pièce nominative ni secret.

## Profils Hermes et sélection manuelle du modèle

La structure cible Hermes Agent v0.23.4. Utiliser un `HOME` et un `HERMES_HOME` dédiés au bac de test, avec un environnement nettoyé. Hermes peut partager les sessions d’authentification avec le profil par défaut du même environnement. Pour chacun des trois profils, vérifier son existence. Si absent, créer un profil vierge avec `hermes profile create NOM --no-credentials --no-skills`. Copier le dossier correspondant et le contexte `hermes/contexte/MEGA-v1.md` dans `references/MEGA.md`. Contrôler les skills avec `hermes -p NOM skills list --source local`. Fournir le contexte et les sorties contrôlées à la session. Valider séparément l’identité système, les accès et le modèle.

- Analyst et Reviewer en revue standard utilisent Flash uniquement s’il est déjà autorisé. Le Lead utilise le modèle d’orchestration autorisé pour son profil.
- Si le Reviewer rencontre une contradiction documentée, une méthode modifiée, une reprise complexe ou le dépassement d’un seuil approuvé par Jeremy, sélectionner Pro à raisonnement élevé uniquement si disponible et autorisé. Sinon, transmettre le cas à Jeremy via le Lead. Le Lead peut utiliser Pro pour expliquer un arbitrage complexe. Conserver le recalcul du Reviewer dans tous les cas.
- Si une source indispensable ou une règle manque, transmettre la cause et conserver les résultats indépendants. Le parcours local retourne `preuve_manquante` sans sélection de modèle. Il classe automatiquement les contradictions détectées et propose `escalade_jeremy`. Pour une situation documentée hors détection, les options `--contradiction`, `--changement-methode`, `--reprise-complexe` ou `--seuil-valide-depasse` signalent le cas. Référencer la preuve dans le ticket.
- Consigner dans la passation le rôle, l’identifiant effectivement utilisé, sa raison, le verdict et la durée ou le coût si disponibles. Le circuit local ne lance aucun modèle et journalise ce fait avec `modele_reel: null`.
