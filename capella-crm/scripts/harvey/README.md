# Harvey · bibliothèque Courtage France

Le service de veille lit la bibliothèque à chaque quart d’heure. Les pages sont filtrées dans Atlas. Les deux routes serveur partagent la même édition pendant quinze minutes au maximum. Le cache ne contient aucune question ni réponse. Les clés dépendent de la version déployée et de la tranche horaire. Une édition expirée est refusée en cas d’erreur de lecture.

Pour une définition documentée, Luna choisit les phrases utiles dans les passages de l’édition courante. Le relais reconstitue les citations à partir de ces numéros. Le CRM vérifie ensuite les citations dans sa propre copie des passages. L’interface montre la reformulation. Les demandes de mails et les situations complexes conservent le raisonnement habituel. Le modèle peut demander une autre lecture.

Dans Administration → Supervision, les administrateurs autorisés à utiliser Harvey peuvent vérifier les volumes et l’heure de la dernière lecture Notion. Les durées concernent le contrôle des accès, la lecture de la bibliothèque, le temps cumulé du relais avec un échange ou plusieurs, et le délai HTTP relevé par le navigateur. Les échantillons ne contiennent aucun message.

## Vérification de la version du relais

Les fichiers de ce répertoire ciblent uniquement le profil de production de Harvey. Vérifier les empreintes des trois sources de départ dans `versions.json`. Conserver une copie privée de retour arrière. Dans un répertoire de travail isolé contenant les trois sources, appliquer `patch -p1 --fuzz=0 < worker.patch`, ajouter `notion_speed.py` puis vérifier les quatre empreintes cibles. Exécuter `python3 -B test_notion_speed.py` avec les dépendances du relais. Le test utilise des exemples fictifs et aucun réseau.

Après vérification, remplacer les modules pendant une période sans travail actif. Redémarrer uniquement le service Harvey de production. Installer `notion-quarters.conf` comme complément du timer de veille. Le service de veille existant reste responsable des règles de reprise et des limites de génération. Vérifier la première lecture et le refus des requêtes anonymes. En cas d’incident, restaurer les trois sources précédentes et la configuration précédente du timer, puis redémarrer les deux unités concernées. Les droits d’accès restent inchangés.

Aucun index, identifiant Notion privé, jeton, question de commercial ni fichier de configuration du modèle ne doit être ajouté au dépôt.

## Dialogue et définitions courantes

Pour passer de cette version au dialogue à deux utilisateurs, vérifier le bloc `before` de `dialogue-versions.json`, appliquer `patch -p1 --fuzz=0 < dialogue.patch` sur une copie de travail et ajouter `notion_coach.py`. Vérifier les empreintes `after`. Lancer les deux tests Python hors ligne, puis la suite `npm run test:harvey` côté Atlas.

La veille fabrique dans le répertoire temporaire privé du service un lexique lié à l’empreinte des passages validés. Luna peut proposer deux formulations par notion. Les questions des utilisateurs et les réponses issues des conversations restent exclues de ce lexique. Une définition simple et entièrement reconnue peut être servie immédiatement. Atlas contrôle encore la citation exacte avant l’affichage. Une modification de l’édition, une précision commerciale, un mail, une relance ou une notion absente déclenche le traitement habituel. La veille traite au plus quatre lots de quatre phrases par cycle. Un échec de génération reporte le prochain essai d’une heure.

La migration `atlas_harvey_per_account_pacing` conserve le verrou d’admission, trois demandes en attente au total et une par compte. Chaque compte peut lancer six demandes rapprochées et récupère un crédit toutes les trois secondes. Les lectures de résultat et les tentatives refusées sont gratuites. La table privée contient uniquement un identifiant de compte et un instant de régulation. Les deux processus de génération sont indépendants et remplacés après chaque utilisation.

Publier les modules quand la file est vide, puis redémarrer uniquement le service Harvey. Vérifier la veille et les deux voies. Pour revenir en arrière, restaurer les fichiers `before` et redémarrer le service. L’ancien relais et le nouveau CRM acceptent les deux versions de la fonction SQL.
