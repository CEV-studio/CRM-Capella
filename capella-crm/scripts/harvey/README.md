# Harvey · bibliothèque Courtage France

Le service de veille lit la bibliothèque à chaque quart d’heure. Les pages sont filtrées dans Atlas. Les deux routes serveur partagent la même édition pendant quinze minutes au maximum. Le cache ne contient aucune question ni réponse. Les clés dépendent de la version déployée et de la tranche horaire. Une édition expirée est refusée en cas d’erreur de lecture.

Pour une définition documentée, Luna choisit les phrases utiles dans les passages de l’édition courante. Le relais reconstitue les citations à partir de ces numéros. Le CRM vérifie ensuite les citations dans sa propre copie des passages. L’interface montre la reformulation. Les demandes de mails et les situations complexes conservent le raisonnement habituel. Le modèle peut demander une autre lecture.

Dans Administration → Supervision, les administrateurs autorisés à utiliser Harvey peuvent vérifier les volumes et l’heure de la dernière lecture Notion. Les durées concernent le contrôle des accès, la lecture de la bibliothèque, le temps cumulé du relais avec un échange ou plusieurs, et le délai HTTP relevé par le navigateur. Les échantillons ne contiennent aucun message.

## Vérification de la version du relais

Les fichiers de ce répertoire ciblent uniquement le profil de production de Harvey. Vérifier les empreintes des trois sources de départ dans `versions.json`. Conserver une copie privée de retour arrière. Dans un répertoire de travail isolé contenant les trois sources, appliquer `patch -p1 --fuzz=0 < worker.patch`, ajouter `notion_speed.py` puis vérifier les quatre empreintes cibles. Exécuter `python3 -B test_notion_speed.py` avec les dépendances du relais. Le test utilise des exemples fictifs et aucun réseau.

Après vérification, remplacer les modules pendant une période sans travail actif. Redémarrer uniquement le service Harvey de production. Installer `notion-quarters.conf` comme complément du timer de veille. Le service de veille existant reste responsable des règles de reprise et des limites de génération. Vérifier la première lecture et le refus des requêtes anonymes. En cas d’incident, restaurer les trois sources précédentes et la configuration précédente du timer, puis redémarrer les deux unités concernées. Les permissions et la limite commune du pilote restent inchangées.

Aucun index, identifiant Notion privé, jeton, question de commercial ni fichier de configuration du modèle ne doit être ajouté au dépôt.
