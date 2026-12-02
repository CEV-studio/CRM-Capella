# Matrice des accès — circuit Data & Pilotage

| Ressource | Lead | Analyst | Reviewer |
| --- | --- | --- | --- |
| Sources et historique figés | Empreintes | Lecture pour le calcul Python, aucun accès du modèle aux octets bruts | Lecture pour le recalcul Python, aucun accès du modèle aux octets bruts |
| Travail Analyst | Lecture de la preuve publiée | Écriture dans son brouillon | Lecture de la soumission scellée, création ou réécriture interdites |
| Travail Reviewer | Lecture du verdict publié | Lecture du verdict publié | Écriture de son verdict dans son propre espace |
| Travail Lead | Écriture de son ticket et de sa remise | Lecture du ticket | Lecture du ticket |
| Gmail, Drive, CRM, dossiers des centres, MCP, terminal Hermes | Aucun | Aucun | Aucun |
| Kanban partagé | Passations de test dans les fichiers locaux | Passations locales | Passations locales |

Le calcul et le recalcul s’exécutent sous deux identités système distinctes. Un opérateur publie une copie en lecture seule, détenue par une troisième identité de service, dans un répertoire dont ni l’Analyst ni le Reviewer ne peuvent écrire les entrées. Le verdict est publié de la même façon. Le Lead lit les passations scellées. Les rapports transmis au modèle contiennent uniquement les agrégats, codes d’écart et références de preuve utiles. Les fichiers d’historique contiennent des références pseudonymes et restent dans le périmètre de calcul.

`tests/recette-posix.sh` exerce cette séparation sur des comptes de test distincts et des fichiers fictifs. L’isolation des futures identités Hermes et leurs droits éventuels devront être vérifiés au moment de l’activation. Les profils proposés désactivent les outils de fichiers, de terminal et de connexion. L’opérateur fournit le contexte et les extraits contrôlés à la session, et lance les commandes Python hors du modèle.
