# Installer Liane (gratuit, environ 10 minutes)

Tout se fait avec votre compte Google personnel. Aucune carte bancaire n'est demandée.

## Étape 1 — Installer le serveur dans votre compte Google

1. Ouvrez https://script.google.com et cliquez **Nouveau projet**.
2. En haut à gauche, cliquez sur « Projet sans titre » et renommez-le **Liane serveur**.
3. Ouvrez https://raw.githubusercontent.com/yahyaouabba-eng/liane/main/apps-script/Code.gs dans un autre onglet, sélectionnez tout (Ctrl+A ou Cmd+A) et copiez (Ctrl+C ou Cmd+C).
4. Revenez dans Apps Script : dans le fichier `Code.gs`, effacez tout ce qui s'y trouve, collez, puis cliquez l'icône **Enregistrer** (disquette).
5. Dans la barre du haut, choisissez la fonction **installer** dans la liste déroulante, puis cliquez **Exécuter**.
6. Google demande une autorisation : **Examiner les autorisations** → choisissez votre compte.
   Un écran « Google n'a pas validé cette application » s'affiche : c'est normal, l'application est votre propre script. Cliquez **Paramètres avancés** puis **Accéder à Liane serveur (non sécurisé)**, puis **Autoriser**.
   Le script a besoin d'accéder à Drive et à Sheets pour créer le dossier « Liane » et y ranger les pièces.
7. En bas, le **journal d'exécution** affiche votre **clé administrateur**. Copiez-la et gardez-la en lieu sûr (gestionnaire de mots de passe). Elle ne sera plus affichée. Ne l'envoyez à personne, pas même dans la conversation avec Claude.
   Dans votre Google Drive, un dossier **Liane** est apparu, avec un tableur « Liane - données ».

## Étape 2 — Mettre le serveur en ligne

1. En haut à droite : **Déployer** → **Nouveau déploiement**.
2. Cliquez la roue dentée à côté de « Sélectionner le type » → **Application Web**.
3. Description : `Liane`. **Exécuter en tant que : Moi**. **Qui a accès : Tout le monde**.
   (« Tout le monde » permet à votre ami d'envoyer ses pièces sans compte Google. Sans son lien personnel, personne ne peut rien envoyer ni voir.)
4. **Déployer**, puis copiez l'**URL de l'application Web** (elle se termine par `/exec`).
5. Envoyez cette URL à Claude : elle sera inscrite dans l'application.

## Étape 3 — Utiliser Liane

- Espace cabinet (ordinateur) : https://yahyaouabba-eng.github.io/liane/cabinet.html — connectez-vous avec la clé administrateur.
- Menu **Dossiers** → créez un dossier par client (par ex. « Ma compta » et le dossier de votre ami). Liane affiche un lien et un QR code : envoyez-le à votre ami.
- Votre ami ouvre le lien sur son iPhone **dans Safari**, touche **Partager** → **Sur l'écran d'accueil**. L'icône Liane apparaît comme une application.

## Mettre à jour le serveur plus tard

Si Claude modifie `Code.gs` : recollez le nouveau contenu, enregistrez, puis **Déployer** → **Gérer les déploiements** → crayon → Version : **Nouvelle version** → **Déployer**. L'URL ne change pas.

## Classement des factures dans Drive

À la validation, Liane renomme le fichier « Facture <n°> - <fournisseur> » (le numéro que vous avez saisi) et le range dans `Liane / <dossier> / <mois de la facture>` (mois de dépôt si la date est vide). Si le nom existe déjà dans ce mois, Liane ajoute « (2) », « (3) »…
Pour ranger les pièces validées avant cette fonction : dans Apps Script, choisissez la fonction `reclasserPieces` et cliquez **Exécuter** (une seule fois suffit, on peut la relancer sans risque).

## En cas de problème

- **Clé administrateur perdue** : dans Apps Script, choisissez la fonction `nouvelleCleAdmin` et cliquez **Exécuter** ; la nouvelle clé s'affiche dans le journal.
- **Lien d'un client perdu ou compromis** : espace cabinet → Dossiers → le dossier → **Générer un nouveau lien**. L'ancien cesse aussitôt de fonctionner.
- **Bloquer un client** : décochez « Accès client actif » dans les paramètres du dossier.

## Limites des offres gratuites (largement suffisantes pour cet usage)

- Google Drive : 15 Go partagés avec Gmail et Photos (une photo de facture pèse environ 0,5 Mo).
- Apps Script : 90 minutes d'exécution par jour, environ 20 000 appels par jour.
- GitHub Pages : site public (seul le code l'est ; aucune facture ni donnée n'y est jamais déposée).
