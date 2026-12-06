# Le Grimoire familial

L’application installable est hébergée sur [GitHub Pages](https://nanos47300.github.io/le-grimoire-familial/). La bibliothèque utilise le projet Firebase Spark `le-grimoire-des-seguis` et sa base Firestore européenne.

## Inviter une personne

1. Dans [Firebase Authentication](https://console.firebase.google.com/project/le-grimoire-des-seguis/authentication/users), crée son compte avec son adresse et un mot de passe temporaire. Recopie l’UID de ce compte.
2. Dans [Firestore](https://console.firebase.google.com/project/le-grimoire-des-seguis/firestore/databases/-default-/data), crée le document `access/<UID>` avec le champ booléen `active` à `true`. La liste des invités se gère depuis la console. L’application ne propose pas d’inscription autonome ; les règles Firestore refusent les comptes non invités.
3. La personne ouvre **Famille** dans le Grimoire et utilise **Recevoir le lien de vérification** avec ses identifiants. Après ouverture du lien, elle se connecte sur PC et sur Android avec le même compte. Elle peut choisir son propre mot de passe avec **Mot de passe oublié**.

Pour révoquer un accès, mets `active` à `false` et désactive le compte. La révocation coupe l’accès en ligne. Les fichiers déjà exportés et les données déjà téléchargées sur un appareil restent sur cet appareil.

## Copier les recettes d’un appareil

Depuis le Grimoire installé sur l’appareil qui contient déjà les recettes, prépare une sauvegarde JSON, puis connecte-toi et choisis **Copier les recettes locales**. L’opération laisse la base IndexedDB historique intacte, conserve les recettes déjà présentes en ligne et combine les prénoms. Les favoris copiés appartiennent au compte connecté.

Les modifications hors ligne restent dans une base locale propre à chaque compte et repartent au retour d’Internet. En cas de conflit, la section **Famille** permet de choisir quelle version conserver. Une suppression synchronisée est enregistrée comme une révision, ce qui empêche une ancienne copie de réapparaître pendant la migration normale.

Firestore permet de synchroniser au total **6 Mio de photos et vidéos par recette**, dans les limites du forfait Spark. Au-delà, la recette et ses médias restent sur l’appareil avec une indication dans la liste des modifications en attente. L’export JSON inclut les fichiers de taille supérieure. Les sauvegardes peuvent contenir des données familiales et se conservent en privé.

## Déploiement et vérification

Déployer les règles et les index uniquement sur le nouveau projet du Grimoire. Vérifier la connexion et les autorisations avant de migrer des recettes. Les données de l’ancien projet ne sont pas transférées automatiquement ; les sauvegarder et les importer si nécessaire.

```sh
npx firebase-tools deploy --only firestore --project le-grimoire-des-seguis
```

Le test ci-dessous utilise des documents et des comptes fictifs dans le projet d’émulation `demo-grimoire`.

```sh
npx firebase-tools emulators:exec --only firestore --project demo-grimoire "node tests/firestore.mjs"
```

Le test navigateur utilise deux sessions Chrome indépendantes et les émulateurs Firestore et Authentication. Installe `playwright-core` dans l’environnement de test et indique le chemin de Chrome dans `GRIMOIRE_CHROME`.

```sh
npx firebase-tools emulators:exec --only auth,firestore --project demo-grimoire "node tests/browser.mjs"
```
