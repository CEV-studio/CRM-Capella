# Outlook dans Atlas

## Activer Microsoft

1. Dans [Microsoft Entra](https://entra.microsoft.com/), ouvrir **Inscriptions d’applications**. Créer une application Web pour Atlas ou choisir celle dédiée au CRM. Pour les comptes professionnels Capella, privilégier le locataire de l’entreprise.
2. Dans **Authentification**, ajouter une redirection de type Web vers `https://crm.capellaenergy.fr/api/outlook/callback`. Réserver une inscription différente aux tests locaux.
3. Dans **Autorisations d’API**, choisir les autorisations déléguées Microsoft Graph `User.Read`, `Mail.Read`, `Mail.Send` et `offline_access`. Accorder le consentement selon les règles de votre organisation.
4. Dans **Certificats et secrets**, créer un secret client et noter sa date d’expiration dans le gestionnaire de secrets de l’entreprise. Dans [Administration → Boîtes e-mail](https://crm.capellaenergy.fr/admin/boites-email), renseigner l’ID d’application, l’ID de locataire et la **valeur** du secret. Cette valeur est chiffrée côté serveur et ne peut pas être réaffichée. Ne jamais la communiquer par messagerie.
5. Avec le droit Messagerie, ouvrir [Mes adresses](https://crm.capellaenergy.fr/email?vue=comptes) et choisir **Connecter Outlook**. Vérifier l’adresse affichée puis choisir **Vérifier**. Une nouvelle connexion doit apparaître dans le journal. Contrôler une fiche connue avant le premier envoi.

Pour les déploiements configurés sur le serveur, `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_TENANT_ID` et `MICROSOFT_REDIRECT_URI` priment sur la configuration du CRM. Garder la clé existante `GMAIL_TOKEN_ENCRYPTION_KEY` pour les jetons et le secret. Ne jamais la remplacer sans rechiffrement des données. Si l’inscription accepte aussi des comptes personnels, le locataire `common` permet le choix du compte. Préférer un ID de locataire dès que possible.

## Utilisation

- L’adresse personnelle choisie est prioritaire pour l’envoi et la synchronisation des fiches. Le bouton **Utiliser cette adresse** permet de choisir une autre adresse Outlook. Vérifier l’expéditeur affiché, surtout après une déconnexion.
- Pour une équipe, l’administrateur connecte un compte Microsoft dédié avec sa propre boîte puis autorise des membres dans Atlas. Les boîtes Exchange sans connexion propre qui nécessitent une délégation Microsoft ne sont pas couvertes.
- Les boîtes Gmail déjà autorisées restent utilisables. Quand la transition est validée, déconnecter les anciennes boîtes dans Atlas. L’historique enregistré est conservé. Pour une même adresse, les deux historiques restent distincts et les partages doivent être accordés sur la nouvelle boîte. Google Agenda reste indépendant.
- Déconnecter efface le jeton enregistré dans Atlas. Au besoin, retirer aussi le consentement depuis Microsoft. Pour renouveler le secret avant son expiration, enregistrer les mêmes identifiants avec la nouvelle valeur, puis tester une boîte.
- Le journal conserve les transitions des connexions Atlas. L’écran affiche les vingt plus récentes. La vérification intervient lors de la connexion, des opérations et à la demande. Le statut reflète le dernier contrôle. Ce journal ne recense pas les connexions aux autres services Microsoft.
- La synchronisation sur fiche examine au plus 100 résultats Graph, vérifie l’adresse exacte et exclut les brouillons, les alias et les copies seules. Les fichiers sont téléchargés à la demande. Compter environ 2 Mo de pièces par envoi. Un envoi accepté peut apparaître avec un délai dans les éléments envoyés. Avant toute nouvelle tentative après une interruption, vérifier dans Outlook.

## Vérification

Exécuter `node tests/outlook.mjs`, `npm run test:permissions`, `npm run build` et `node tests/atlas-render.cjs`. Les tests sont isolés et sans envoi réel. Après activation, vérifier avec deux profils que les échanges restent cloisonnés, qu’une boîte d’équipe n’est accessible qu’aux titulaires autorisés, et que la déconnexion empêche un nouvel envoi.

## Références Microsoft

- [Inscription de l’application](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app)
- [Autorisation et renouvellement par code](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow)
- [Recherche dans les messages](https://learn.microsoft.com/en-us/graph/search-query-parameter)
- [Envoi MIME](https://learn.microsoft.com/en-us/graph/api/user-sendmail?view=graph-rest-1.0)
