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

Le [contexte MEGA](hermes/capella-lead-data/references/MEGA.md) décrit les définitions. Les statuts, le barème et les pièces de l’exemple sont fictifs. L’AAF et l’encaissement ne se substituent pas au calcul et aucun barème fictif ne produit de montant dû.

## Préparer puis activer le profil Hermes

Le pack suit la structure vérifiée sur Hermes Agent v0.23.4. Depuis un environnement isolé et autorisé, créer un profil vierge avec `hermes profile create capella-lead-data --no-credentials --no-skills`. Copier `hermes/capella-lead-data/` dans le dossier du profil neuf et vérifier les skills avec `hermes -p capella-lead-data skills list --source local`. Le contexte MEGA de `references/` est transmis avec les résultats de la session. Valider séparément le modèle et le périmètre de lecture. La [matrice des accès](hermes/ACCES.md) distingue la proposition et les vérifications. Aucune action sur Hermes n’a été exécutée pour installer, activer ou configurer ce profil.
