# Liane — V1 gratuite

Application de collecte de pièces comptables :

1. le client photographie ou importe une facture depuis son téléphone (`index.html`, ajoutable à l'écran d'accueil de l'iPhone) ;
2. la pièce est rangée automatiquement dans le Google Drive du cabinet (`Liane / <dossier> / AAAA-MM`) ;
3. le cabinet (`cabinet.html`) lit la pièce **dans son navigateur** (texte des PDF via pdf.js, photos via Tesseract.js, aucune IA externe), corrige, valide l'écriture proposée par les règles fournisseurs du dossier ;
4. export CSV `Journal;Date;Pièce;Compte;Libellé;Débit;Crédit` ;
5. le client voit le statut et le message du cabinet.

Coût : 0 €. Hébergement GitHub Pages (gratuit), serveur Google Apps Script (gratuit), stockage Google Drive (15 Go gratuits), données dans un Google Sheets.

## Organisation

| Fichier | Rôle |
|---|---|
| `apps-script/Code.gs` | serveur : à coller dans Google Apps Script (voir [INSTALLATION.md](INSTALLATION.md)) |
| `index.html`, `js/client.js` | espace client (téléphone) |
| `cabinet.html`, `js/cabinet.js` | espace cabinet (ordinateur) |
| `js/extract.js` | lecture des montants, dates, n° de facture, fournisseur |
| `js/lecture.js` | extraction du texte (pdf.js / Tesseract.js) |
| `js/config.js` | adresse du serveur Apps Script |
| `vendor/` | pdf.js 3.11.174, tesseract.js 5.1.1 + modèle français, qrcode-generator 2.0.4 (hébergés ici, aucun CDN) |
| `test/` | faux Google Apps Script en mémoire + tests de bout en bout (Playwright) |

## Sécurité

- Chaque dossier client a sa propre clé d'accès (32 caractères aléatoires) intégrée à son lien ; le serveur n'en garde que l'empreinte SHA-256. Un client ne voit que ses pièces, jamais les liens Drive ni les écritures.
- Le cabinet se connecte avec une clé administrateur (28 caractères), générée à l'installation.
- Les fichiers restent privés dans le Drive du cabinet ; rien n'est partagé publiquement.
- Aucune donnée n'est stockée dans ce dépôt.

## Tests

```
npm test
```
