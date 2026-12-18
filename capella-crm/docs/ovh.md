# Messagerie Smart Électricité dans Atlas

## Connecter sa boîte

1. Dans Vente ou Terrain, ouvrir **Messagerie**, puis **Connecter ma boîte OVH** ou **Gérer mes adresses**.
2. Saisir son adresse complète `@smart-electricite.fr` et le mot de passe de cette boîte OVH. Utiliser uniquement le formulaire sécurisé d’Atlas.
3. Choisir **Vérifier et connecter ma boîte**. Atlas ouvre la réception en lecture seule et vérifie l’authentification SMTP sans envoyer d’e-mail. Le compte est enregistré après les deux vérifications.
4. Si plusieurs adresses sont présentes, vérifier celle affichée avant d’écrire. Choisir **Utiliser cette adresse** pour changer de boîte. En cas de changement du mot de passe, choisir **Actualiser le mot de passe**.

Les commerciaux disposant de Vente ou Terrain peuvent effectuer ces opérations directement. Leur adresse de connexion à Atlas peut différer de l’adresse OVH. La même boîte personnelle ne peut pas être rattachée à deux utilisateurs. La déconnexion retire le mot de passe chiffré du CRM. Les échanges déjà synchronisés restent consultables par leur titulaire dans son périmètre.

## Échanger avec un client

**Écrire et voir les échanges** ouvre l’historique de la fiche. Pour répondre, utiliser **Répondre** sur le message reçu. La messagerie permet aussi de choisir un contact ou de saisir une autre adresse. Les pièces peuvent être ajoutées depuis la fiche ou l’ordinateur.

Atlas enregistre l’envoi après acceptation SMTP et demande une copie dans le dossier des messages envoyés. Un avertissement signale un problème d’archivage. Vérifier les envois avant de renvoyer en cas de doute. Les destinataires en copie cachée restent absents des en-têtes transmis.

La réception s’actualise à l’ouverture de la messagerie et toutes les 90 secondes quand elle est visible. **Actualiser** force une lecture. Les deux dossiers, INBOX et les messages envoyés, sont lus par lots de 40. Utiliser **Charger les anciens messages** pour remonter les archives. À l’ouverture d’une fiche, Atlas recherche également les derniers échanges de son adresse. Les pièces sont téléchargées à la demande depuis la boîte. Pour un message brut supérieur à 16 Mio, consulter le webmail OVH.

Les références de réponse sont prioritaires. À défaut, Atlas cherche une adresse exacte parmi les prospects et clients accessibles. Les contrats liés à une même fiche reprennent son historique. Quand plusieurs fiches différentes partagent la même adresse ou qu’aucune fiche ne correspond, le message reste dans la boîte personnelle. Ouvrir le message puis choisir **Rattacher la conversation à une fiche**.

## Exploitation

- Paramètres [OVHcloud MX Plan](https://docs.ovhcloud.com/en/guides/web-cloud/email-and-collaborative-solutions/mx-plan/landing-page-mx-plan) et [Zimbra](https://docs.ovhcloud.com/en/guides/web-cloud/email-and-collaborative-solutions/zimbra/landing-page-zimbra) pour l’Europe. IMAP sur `imap.mail.ovh.net:993` et SMTP sur `smtp.mail.ovh.net:465`, en TLS avec validation du certificat.
- Chiffrement AES-GCM côté serveur avec la clé de messagerie existante. Ne pas renouveler la clé sans rechiffrement préalable. Les sessions CRM ne lisent pas les secrets.
- Le parcours OVH fonctionne indépendamment des anciennes intégrations. Les accès et historiques préexistants sont conservés.
- Contrôles locaux avec `node tests/ovh.mjs`, `npm run test:permissions`, `npm run build` et `node tests/atlas-render.cjs`. Aucun e-mail externe n’est émis par ces tests.
