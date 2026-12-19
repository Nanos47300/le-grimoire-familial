# Le Grimoire familial

L’application installable est hébergée sur [legrimoiresegui.web.app](https://legrimoiresegui.web.app). La bibliothèque utilise le projet Firebase Spark `le-grimoire-des-seguis` et sa base Firestore européenne.

## Inviter une personne

1. Dans [Firebase Authentication](https://console.firebase.google.com/project/le-grimoire-des-seguis/authentication/users), crée son compte avec son adresse et un mot de passe temporaire. Recopie l’UID de ce compte.
2. Dans [Firestore](https://console.firebase.google.com/project/le-grimoire-des-seguis/firestore/databases/-default-/data), crée le document `access/<UID>` avec le champ booléen `active` à `true`. La liste des invités se gère depuis la console. L’application ne propose pas d’inscription autonome ; les règles Firestore refusent les comptes non invités.
3. Active le fournisseur Google dans Firebase Authentication et ajoute le domaine `legrimoiresegui.web.app` aux domaines autorisés. La personne choisit un profil au démarrage puis ouvre **Appareil et synchronisation** > **Autoriser avec Google**, avec un compte Google invité. L'UID effectif du compte Google doit disposer du document d'invitation décrit ci-dessus. L'autorisation est mémorisée dans le navigateur. Les profils sont des identités d'affichage, pas des comptes de sécurité : changer de profil ne change pas le compte Firebase ni ses favoris.

Pour révoquer un accès, mets `active` à `false` et désactive le compte. La révocation coupe l’accès en ligne. Les fichiers déjà exportés et les données déjà téléchargées sur un appareil restent sur cet appareil.

## Copier les recettes d’un appareil

Depuis le Grimoire installé sur l’appareil qui contient déjà les recettes, prépare une sauvegarde JSON, puis connecte-toi et choisis **Copier les recettes locales**. L’opération laisse la base IndexedDB historique intacte, conserve les recettes déjà présentes en ligne et combine les prénoms. Les favoris copiés appartiennent au compte connecté.

Les modifications hors ligne restent dans une base locale propre à chaque compte et repartent au retour d’Internet. En cas de conflit, la section **Famille** permet de choisir quelle version conserver. Une suppression synchronisée est enregistrée comme une révision, ce qui empêche une ancienne copie de réapparaître pendant la migration normale.

Les nouveaux médias sont envoyés à la passerelle Google Drive privée, avec une référence vérifiée dans Firestore. Chaque fichier est limité à **8 Mio** et aux formats JPEG, PNG, WebP, GIF, HEIC/HEIF, AVIF, MP4, WebM ou QuickTime. La passerelle doit autoriser le compte Firebase invité. L'envoi et la relecture sont vérifiés avant de retirer les anciens fragments Firestore. Les recettes anciennes restent lisibles. Dans Appareil et synchronisation, le bouton Transférer les anciens médias vers Drive migre les recettes compatibles ; mettre à jour tous les appareils avant de le lancer. Les fichiers refusés restent en attente ou dans leur stockage Firestore historique. Les exports JSON contiennent les médias récupérés en local. Les fichiers Drive ne sont pas supprimés automatiquement lors de la suppression d'une recette, pour ne pas effacer de fichiers partagés ou en cours de synchronisation. Les sauvegardes restent privées.

## Déploiement et vérification

Pour publier l’application sur le site Firebase Hosting existant, depuis la racine du dépôt, avec un compte autorisé sur le projet.

```sh
firebase deploy --only hosting --project le-grimoire-des-seguis
```

Le site configuré est `legrimoiresegui`. Les fichiers de test et les journaux sont exclus du déploiement. Les illustrations WebP et les recettes de boulangerie sont incluses dans le cache hors connexion.

Déployer les règles et les index uniquement sur le nouveau projet du Grimoire. Vérifier la connexion et les autorisations avant de migrer des recettes. Les données de l’ancien projet ne sont pas transférées automatiquement ; les sauvegarder et les importer si nécessaire.

```sh
npx firebase-tools deploy --only firestore --project le-grimoire-des-seguis
```

Le test ci-dessous utilise des documents et des comptes fictifs dans le projet d’émulation `demo-grimoire`.

```sh
npx firebase-tools emulators:exec --only firestore --project demo-grimoire "node tests/firestore.mjs"
```

Le test navigateur utilise deux sessions Chrome indépendantes (PC et écran tactile mobile), les émulateurs Firestore et Authentication et une passerelle Drive simulée. Il vérifie les références Firestore, les cinq profils, la galerie et la reprise après une erreur de téléchargement. Installe `playwright-core` dans l’environnement de test et indique le chemin de Chrome dans `GRIMOIRE_CHROME`.

```sh
npx firebase-tools emulators:exec --only auth,firestore --project demo-grimoire "node tests/browser.mjs"
```
