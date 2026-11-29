/**
 * Liane — serveur gratuit (Google Apps Script).
 *
 * Ce fichier tourne dans le compte Google du cabinet. Il :
 *  - range les pièces envoyées par les clients dans Google Drive (dossier « Liane »),
 *  - garde les données (dossiers, pièces, règles, exports) dans un Google Sheets,
 *  - vérifie les clés d'accès : une clé par dossier client, une clé administrateur.
 *
 * Installation : voir INSTALLATION.md. En résumé : coller ce fichier, lancer
 * « installer », puis Déployer > Application web (exécuter en tant que : moi,
 * accès : tout le monde).
 */

var VERSION = 3;
var TZ = 'Europe/Paris';
var MAX_FILE_BYTES = 15 * 1024 * 1024;
var MAX_TEXT = 40000;

var TABLES = {
  Dossiers: ['id', 'nom', 'contact', 'cleHash', 'creeLe', 'journal', 'compteTiersDefaut',
    'compteChargeDefaut', 'compteTvaDefaut', 'dossierDriveId', 'actif'],
  Pieces: ['id', 'dossierId', 'recuLe', 'periode', 'nomFichier', 'typeMime', 'fichierId',
    'noteClient', 'statut', 'commentaire', 'fournisseur', 'siret', 'numero', 'dateFacture',
    'ht', 'tva', 'ttc', 'taux', 'compteCharge', 'compteTva', 'compteTiers', 'journal',
    'libelle', 'regleId', 'texteLu', 'lu', 'valideLe', 'exporteLe', 'lot'],
  Regles: ['id', 'dossierId', 'motif', 'fournisseur', 'compteCharge', 'compteTva',
    'compteTiers', 'taux', 'libelle', 'utilisations', 'majLe'],
  Exports: ['id', 'dossierId', 'date', 'nbPieces', 'total', 'pieces']
};

var STATUTS = ['recue', 'a_completer', 'validee', 'exportee', 'rejetee'];

/* ------------------------------------------------------------------ */
/* Installation                                                        */
/* ------------------------------------------------------------------ */

/** À lancer une fois depuis l'éditeur (bouton « Exécuter »). */
function installer() {
  var props = PropertiesService.getScriptProperties();
  var rootId = props.getProperty('ROOT_FOLDER_ID');
  var root;
  if (rootId) {
    root = DriveApp.getFolderById(rootId);
  } else {
    root = DriveApp.createFolder('Liane');
    props.setProperty('ROOT_FOLDER_ID', root.getId());
  }
  var ssId = props.getProperty('SPREADSHEET_ID');
  if (!ssId) {
    var ss = SpreadsheetApp.create('Liane - données (ne pas modifier à la main)');
    var file = DriveApp.getFileById(ss.getId());
    file.moveTo(root);
    props.setProperty('SPREADSHEET_ID', ss.getId());
  }
  Object.keys(TABLES).forEach(function (name) { table_(name); });

  if (!props.getProperty('ADMIN_HASH')) {
    var key = nouvelleCle_(28);
    props.setProperty('ADMIN_HASH', hash_(key));
    Logger.log('==============================================');
    Logger.log('Installation terminée.');
    Logger.log('VOTRE CLÉ ADMINISTRATEUR (à copier, elle ne sera plus affichée) :');
    Logger.log(key);
    Logger.log('==============================================');
  } else {
    Logger.log('Déjà installé. Pour obtenir une nouvelle clé administrateur, lancez « nouvelleCleAdmin ».');
  }
}

/** Remplace la clé administrateur (l'ancienne ne fonctionne plus). */
function nouvelleCleAdmin() {
  var key = nouvelleCle_(28);
  PropertiesService.getScriptProperties().setProperty('ADMIN_HASH', hash_(key));
  Logger.log('NOUVELLE CLÉ ADMINISTRATEUR : ' + key);
}

/* ------------------------------------------------------------------ */
/* Points d'entrée web                                                 */
/* ------------------------------------------------------------------ */

function doGet() {
  return json_({ ok: true, app: 'liane', version: VERSION });
}

function doPost(e) {
  var out;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    out = { ok: true, data: route_(req) };
  } catch (err) {
    out = { ok: false, error: String(err && err.message ? err.message : err) };
  }
  return json_(out);
}

function route_(req) {
  var a = String(req.action || '');
  if (a.indexOf('client.') === 0) {
    var dossier = dossierParCle_(req.key);
    switch (a) {
      case 'client.moi': return clientMoi_(dossier);
      case 'client.envoyer': return clientEnvoyer_(dossier, req);
      case 'client.pieces': return clientPieces_(dossier);
    }
  } else if (a.indexOf('admin.') === 0) {
    verifierAdmin_(req.adminKey);
    switch (a) {
      case 'admin.verifier': return { ok: true, version: VERSION };
      case 'admin.dossiers': return adminDossiers_();
      case 'admin.dossier.creer': return adminDossierCreer_(req);
      case 'admin.dossier.maj': return adminDossierMaj_(req);
      case 'admin.dossier.nouveauLien': return adminNouveauLien_(req);
      case 'admin.pieces': return adminPieces_(req);
      case 'admin.piece': return adminPiece_(req);
      case 'admin.piece.fichier': return adminPieceFichier_(req);
      case 'admin.piece.maj': return adminPieceMaj_(req);
      case 'admin.regles': return adminRegles_(req);
      case 'admin.regle.enregistrer': return adminRegleEnregistrer_(req);
      case 'admin.regle.supprimer': return adminRegleSupprimer_(req);
      case 'admin.regles.importer': return adminReglesImporter_(req);
      case 'admin.dossier.supprimer': return adminDossierSupprimer_(req);
      case 'admin.exports': return adminExports_(req);
      case 'admin.export.marquer': return adminExportMarquer_(req);
    }
  }
  throw new Error('Action inconnue');
}

/* ------------------------------------------------------------------ */
/* Côté client (l'ami / le client du cabinet)                          */
/* ------------------------------------------------------------------ */

function clientMoi_(d) {
  return { nom: d.nom, contact: d.contact };
}

function clientEnvoyer_(d, req) {
  var b64 = String(req.contenu || '');
  if (!b64) throw new Error('Fichier vide');
  var bytes = Utilities.base64Decode(b64);
  if (bytes.length > MAX_FILE_BYTES) throw new Error('Fichier trop lourd (15 Mo maximum)');
  var mime = String(req.typeMime || 'application/octet-stream');
  if (!/^(image\/(jpeg|png|heic|heif|webp)|application\/pdf)$/.test(mime)) {
    throw new Error('Format non accepté : photo ou PDF uniquement');
  }
  var now = new Date();
  var periode = Utilities.formatDate(now, TZ, 'yyyy-MM');
  var stamp = Utilities.formatDate(now, TZ, 'yyyy-MM-dd_HH-mm-ss');
  var nom = stamp + '_' + nettoyerNom_(req.nomFichier || 'piece');
  var folder = sousDossier_(dossierDrive_(d), periode);
  var file = folder.createFile(Utilities.newBlob(bytes, mime, nom));

  var piece = {
    id: Utilities.getUuid(), dossierId: d.id, recuLe: now.toISOString(), periode: periode,
    nomFichier: nom, typeMime: mime, fichierId: file.getId(),
    noteClient: String(req.note || '').slice(0, 500), statut: 'recue', commentaire: '', lu: ''
  };
  avecVerrou_(function () { inserer_('Pieces', piece); });
  return vueClient_(piece);
}

function clientPieces_(d) {
  return lire_('Pieces')
    .filter(function (p) { return p.dossierId === d.id; })
    .sort(function (a, b) { return a.recuLe < b.recuLe ? 1 : -1; })
    .map(vueClient_);
}

/** Ce que le client a le droit de voir d'une pièce (pas de lien Drive, pas d'écriture). */
function vueClient_(p) {
  return {
    id: p.id, recuLe: p.recuLe, nomFichier: p.nomFichier, typeMime: p.typeMime,
    noteClient: p.noteClient, statut: p.statut, commentaire: p.commentaire,
    fournisseur: p.fournisseur || '', ttc: p.ttc || '', dateFacture: p.dateFacture || ''
  };
}

/* ------------------------------------------------------------------ */
/* Côté cabinet                                                        */
/* ------------------------------------------------------------------ */

function adminDossiers_() {
  var pieces = lire_('Pieces');
  return lire_('Dossiers').map(function (d) {
    var mine = pieces.filter(function (p) { return p.dossierId === d.id; });
    var count = function (s) { return mine.filter(function (p) { return p.statut === s; }).length; };
    return {
      id: d.id, nom: d.nom, contact: d.contact, creeLe: d.creeLe, journal: d.journal,
      compteTiersDefaut: d.compteTiersDefaut, compteChargeDefaut: d.compteChargeDefaut,
      compteTvaDefaut: d.compteTvaDefaut, actif: d.actif,
      nb: { total: mine.length, recue: count('recue'), a_completer: count('a_completer'),
        validee: count('validee'), exportee: count('exportee'), rejetee: count('rejetee') }
    };
  });
}

function adminDossierCreer_(req) {
  var nom = String(req.nom || '').trim();
  if (!nom) throw new Error('Nom du dossier obligatoire');
  var cle = nouvelleCle_(32);
  var d = {
    id: Utilities.getUuid(), nom: nom.slice(0, 80), contact: String(req.contact || '').slice(0, 80),
    cleHash: hash_(cle), creeLe: new Date().toISOString(), journal: 'HA',
    compteTiersDefaut: '401000', compteChargeDefaut: '606000', compteTvaDefaut: '445660',
    dossierDriveId: '', actif: 'oui'
  };
  avecVerrou_(function () {
    if (lire_('Dossiers').some(function (x) { return x.nom.toLowerCase() === d.nom.toLowerCase(); })) {
      throw new Error('Un dossier porte déjà ce nom');
    }
    inserer_('Dossiers', d);
  });
  dossierDrive_(d);
  return { id: d.id, cle: cle };
}

function adminDossierMaj_(req) {
  var champs = ['nom', 'contact', 'journal', 'compteTiersDefaut', 'compteChargeDefaut', 'compteTvaDefaut', 'actif'];
  var patch = choisir_(req.dossier || {}, champs);
  avecVerrou_(function () { maj_('Dossiers', req.id, patch); });
  return { ok: true };
}

function adminNouveauLien_(req) {
  var cle = nouvelleCle_(32);
  avecVerrou_(function () { maj_('Dossiers', req.id, { cleHash: hash_(cle) }); });
  return { cle: cle };
}

function adminPieces_(req) {
  return lire_('Pieces')
    .filter(function (p) {
      return (!req.dossierId || p.dossierId === req.dossierId) &&
        (!req.statuts || req.statuts.indexOf(p.statut) >= 0);
    })
    .sort(function (a, b) { return a.recuLe < b.recuLe ? -1 : 1; })
    .map(function (p) { var c = copie_(p); delete c.texteLu; return c; });
}

function adminPiece_(req) {
  var p = trouver_('Pieces', req.id);
  if (!p) throw new Error('Pièce introuvable');
  return p;
}

function adminPieceFichier_(req) {
  var p = trouver_('Pieces', req.id);
  if (!p) throw new Error('Pièce introuvable');
  var blob = DriveApp.getFileById(p.fichierId).getBlob();
  return { typeMime: p.typeMime, contenu: Utilities.base64Encode(blob.getBytes()), nomFichier: p.nomFichier };
}

function adminPieceMaj_(req) {
  var champs = ['statut', 'commentaire', 'fournisseur', 'siret', 'numero', 'dateFacture', 'ht', 'tva',
    'ttc', 'taux', 'compteCharge', 'compteTva', 'compteTiers', 'journal', 'libelle', 'regleId', 'texteLu', 'lu'];
  var patch = choisir_(req.piece || {}, champs);
  if (patch.statut && STATUTS.indexOf(patch.statut) < 0) throw new Error('Statut inconnu');
  if (patch.texteLu) patch.texteLu = String(patch.texteLu).slice(0, MAX_TEXT);
  if (patch.statut === 'validee') patch.valideLe = new Date().toISOString();
  avecVerrou_(function () { maj_('Pieces', req.id, patch); });
  var p = trouver_('Pieces', req.id);
  if (patch.statut === 'validee') {
    // Renommage « Facture <n°> - <fournisseur> » et rangement dans le mois de la facture.
    try { p.classement = classerFichier_(p); } catch (e) { p.classementErreur = String(e.message || e); }
  }
  return p;
}

/**
 * Range le fichier d'une pièce dans « Liane / <dossier> / <mois> » et le renomme d'après
 * le numéro de facture saisi. Mois = date de la facture, sinon mois de dépôt.
 */
function classerFichier_(p) {
  var d = trouver_('Dossiers', p.dossierId);
  if (!d || !p.fichierId) return null;
  var file = DriveApp.getFileById(p.fichierId);
  var mois = /^\d{4}-\d{2}/.test(p.dateFacture) ? p.dateFacture.slice(0, 7) : p.periode;
  var dest = sousDossier_(dossierDrive_(d), mois);
  var actuel = String(file.getName());
  var ext = (actuel.match(/\.[A-Za-z0-9]{2,5}$/) || [''])[0];
  var base = nomPiece_(p) || actuel.slice(0, actuel.length - ext.length);
  var nom = base + ext;
  for (var i = 2; nomPris_(dest, nom, file.getId()); i++) nom = base + ' (' + i + ')' + ext;
  if (nom !== actuel) file.setName(nom);
  file.moveTo(dest);
  if (nom !== p.nomFichier) avecVerrou_(function () { maj_('Pieces', p.id, { nomFichier: nom }); });
  return { dossier: mois, nom: nom };
}

function nomPiece_(p) {
  var n = String(p.numero || '').trim();
  if (!n) return '';
  var nom = /^facture/i.test(n) ? n : 'Facture ' + n;
  if (p.fournisseur) nom += ' - ' + String(p.fournisseur).trim();
  return nettoyerNom_(nom);
}

function nomPris_(folder, nom, idFichier) {
  var it = folder.getFilesByName(nom);
  while (it.hasNext()) if (it.next().getId() !== idFichier) return true;
  return false;
}

/** À lancer une fois depuis l'éditeur : renomme et range les pièces déjà validées ou exportées. */
function reclasserPieces() {
  var n = 0, erreurs = 0;
  lire_('Pieces').forEach(function (p) {
    if (p.statut !== 'validee' && p.statut !== 'exportee') return;
    try { var r = classerFichier_(p); if (r) { n++; Logger.log(r.dossier + ' / ' + r.nom); } } catch (e) { erreurs++; Logger.log('Erreur ' + p.id + ' : ' + e.message); }
  });
  Logger.log(n + ' pièce(s) rangée(s), ' + erreurs + ' erreur(s).');
}

function adminRegles_(req) {
  return lire_('Regles').filter(function (r) { return !req.dossierId || r.dossierId === req.dossierId; });
}

function adminRegleEnregistrer_(req) {
  var r = choisir_(req.regle || {}, ['id', 'dossierId', 'motif', 'fournisseur', 'compteCharge',
    'compteTva', 'compteTiers', 'taux', 'libelle']);
  if (!r.dossierId || !r.motif) throw new Error('Dossier et mot-clé obligatoires');
  r.majLe = new Date().toISOString();
  return avecVerrou_(function () {
    var existante = r.id ? trouver_('Regles', r.id) : lire_('Regles').filter(function (x) {
      return x.dossierId === r.dossierId && x.motif.toLowerCase() === String(r.motif).toLowerCase();
    })[0];
    if (existante) {
      r.id = existante.id;
      if (req.utilisee) r.utilisations = String((Number(existante.utilisations) || 0) + 1);
      maj_('Regles', existante.id, r);
    } else {
      r.id = Utilities.getUuid();
      r.utilisations = req.utilisee ? '1' : '0';
      inserer_('Regles', r);
    }
    return trouver_('Regles', r.id);
  });
}

/** Import en lot (ex. règles tirées d'un grand livre). Met à jour les mots-clés existants. */
function adminReglesImporter_(req) {
  var dossierId = String(req.dossierId || '');
  if (!trouver_('Dossiers', dossierId)) throw new Error('Dossier introuvable');
  var lignes = (req.regles || []).slice(0, 2000);
  var champs = ['motif', 'fournisseur', 'compteCharge', 'compteTva', 'compteTiers', 'taux', 'libelle'];
  var res = { ajoutees: 0, misesAJour: 0, ignorees: 0 };
  avecVerrou_(function () {
    var existantes = lire_('Regles').filter(function (r) { return r.dossierId === dossierId; });
    var parMotif = {};
    existantes.forEach(function (r) { parMotif[r.motif.toLowerCase()] = r; });
    var now = new Date().toISOString();
    lignes.forEach(function (l) {
      var r = choisir_(l, champs);
      r.motif = String(r.motif || r.fournisseur || '').trim();
      if (!r.motif || !r.compteCharge) { res.ignorees++; return; }
      r.dossierId = dossierId; r.majLe = now;
      var ex = parMotif[r.motif.toLowerCase()];
      if (ex) { r.motif = ex.motif; maj_('Regles', ex.id, r); res.misesAJour++; }
      else { r.id = Utilities.getUuid(); r.utilisations = '0'; inserer_('Regles', r); parMotif[r.motif.toLowerCase()] = r; res.ajoutees++; }
    });
  });
  return res;
}

/** Supprime un dossier, ses pièces, règles et exports. Le dossier Drive part à la corbeille (récupérable 30 jours). */
function adminDossierSupprimer_(req) {
  var d = trouver_('Dossiers', req.id);
  if (!d) throw new Error('Dossier introuvable');
  if (String(req.confirmation || '').trim().toLowerCase() !== d.nom.trim().toLowerCase()) {
    throw new Error('Confirmation incorrecte : recopiez exactement le nom du dossier');
  }
  avecVerrou_(function () {
    ['Pieces', 'Regles', 'Exports'].forEach(function (t) {
      supprimerSi_(t, function (o) { return o.dossierId === d.id; });
    });
    supprimer_('Dossiers', d.id);
  });
  if (d.dossierDriveId) {
    try { DriveApp.getFolderById(d.dossierDriveId).setTrashed(true); } catch (e) { /* déjà supprimé */ }
  }
  return { ok: true };
}

function adminRegleSupprimer_(req) {
  avecVerrou_(function () { supprimer_('Regles', req.id); });
  return { ok: true };
}

function adminExports_(req) {
  return lire_('Exports').filter(function (x) { return !req.dossierId || x.dossierId === req.dossierId; })
    .sort(function (a, b) { return a.date < b.date ? 1 : -1; });
}

function adminExportMarquer_(req) {
  var ids = req.ids || [];
  if (!ids.length) throw new Error('Aucune pièce');
  var now = new Date();
  var lot = 'EXP-' + Utilities.formatDate(now, TZ, 'yyyyMMdd-HHmmss');
  avecVerrou_(function () {
    ids.forEach(function (id) {
      maj_('Pieces', id, { statut: 'exportee', exporteLe: now.toISOString(), lot: lot });
    });
    inserer_('Exports', { id: lot, dossierId: req.dossierId || '', date: now.toISOString(),
      nbPieces: String(ids.length), total: String(req.total || ''), pieces: ids.join(',') });
  });
  return { lot: lot };
}

/* ------------------------------------------------------------------ */
/* Sécurité                                                            */
/* ------------------------------------------------------------------ */

function verifierAdmin_(key) {
  var h = PropertiesService.getScriptProperties().getProperty('ADMIN_HASH');
  if (!h) throw new Error('Serveur non installé : lancez « installer » dans Apps Script');
  if (!key || hash_(String(key)) !== h) {
    Utilities.sleep(800);
    throw new Error('Clé administrateur incorrecte');
  }
}

function dossierParCle_(key) {
  if (!key || String(key).length < 20) throw new Error('Lien d\'accès invalide');
  var h = hash_(String(key));
  var d = lire_('Dossiers').filter(function (x) { return x.cleHash === h; })[0];
  if (!d || d.actif === 'non') {
    Utilities.sleep(800);
    throw new Error('Lien d\'accès invalide ou désactivé. Demandez un nouveau lien à votre comptable.');
  }
  return d;
}

function hash_(s) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

function nouvelleCle_(n) {
  var alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  var out = '';
  while (out.length < n) {
    // getUuid repose sur un générateur aléatoire sûr côté Google.
    var hex = Utilities.getUuid().replace(/-/g, '');
    for (var i = 0; i + 2 <= hex.length && out.length < n; i += 2) {
      var v = parseInt(hex.substr(i, 2), 16);
      if (v < alphabet.length * 4) out += alphabet[v % alphabet.length];
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Google Drive                                                        */
/* ------------------------------------------------------------------ */

function racine_() {
  var id = PropertiesService.getScriptProperties().getProperty('ROOT_FOLDER_ID');
  if (!id) throw new Error('Serveur non installé : lancez « installer » dans Apps Script');
  return DriveApp.getFolderById(id);
}

function dossierDrive_(d) {
  if (d.dossierDriveId) {
    try { return DriveApp.getFolderById(d.dossierDriveId); } catch (e) { /* recréé plus bas */ }
  }
  var f = sousDossier_(racine_(), nettoyerNom_(d.nom));
  avecVerrou_(function () { maj_('Dossiers', d.id, { dossierDriveId: f.getId() }); });
  d.dossierDriveId = f.getId();
  return f;
}

function sousDossier_(parent, nom) {
  var it = parent.getFoldersByName(nom);
  return it.hasNext() ? it.next() : parent.createFolder(nom);
}

function nettoyerNom_(s) {
  return String(s).replace(/[\\\/:*?"<>|#%\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 100) || 'piece';
}

/* ------------------------------------------------------------------ */
/* Google Sheets comme petite base de données                          */
/* ------------------------------------------------------------------ */

function table_(name) {
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID'));
  var sh = ss.getSheetByName(name);
  var cols = TABLES[name];
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    sh.setFrozenRows(1);
    var defaut = ss.getSheetByName('Feuille 1') || ss.getSheetByName('Sheet1');
    if (defaut && ss.getSheets().length > 1) ss.deleteSheet(defaut);
  }
  return sh;
}

function lire_(name) {
  var sh = table_(name);
  var cols = TABLES[name];
  var n = sh.getLastRow() - 1;
  if (n <= 0) return [];
  return sh.getRange(2, 1, n, cols.length).getValues().map(function (row) {
    var o = {};
    cols.forEach(function (c, i) { o[c] = row[i] === null || row[i] === undefined ? '' : String(row[i]); });
    return o;
  }).filter(function (o) { return o.id; });
}

function inserer_(name, obj) {
  var sh = table_(name);
  var cols = TABLES[name];
  var row = sh.getLastRow() + 1;
  sh.getRange(row, 1, 1, cols.length).setNumberFormat('@')
    .setValues([cols.map(function (c) { return obj[c] === undefined || obj[c] === null ? '' : String(obj[c]); })]);
}

function ligne_(name, id) {
  var sh = table_(name);
  var n = sh.getLastRow() - 1;
  if (n <= 0) return -1;
  var ids = sh.getRange(2, 1, n, 1).getValues();
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  return -1;
}

function maj_(name, id, patch) {
  var sh = table_(name);
  var cols = TABLES[name];
  var r = ligne_(name, id);
  if (r < 0) throw new Error('Élément introuvable');
  var range = sh.getRange(r, 1, 1, cols.length);
  var vals = range.getValues()[0];
  cols.forEach(function (c, i) {
    if (c !== 'id' && patch[c] !== undefined) vals[i] = patch[c] === null ? '' : String(patch[c]);
  });
  range.setNumberFormat('@').setValues([vals]);
}

function supprimer_(name, id) {
  var r = ligne_(name, id);
  if (r > 0) table_(name).deleteRow(r);
}

function supprimerSi_(name, test) {
  var sh = table_(name);
  var cols = TABLES[name];
  var n = sh.getLastRow() - 1;
  if (n <= 0) return;
  var rows = sh.getRange(2, 1, n, cols.length).getValues();
  for (var i = rows.length - 1; i >= 0; i--) {
    var o = {};
    cols.forEach(function (c, j) { o[c] = String(rows[i][j]); });
    if (test(o)) sh.deleteRow(i + 2);
  }
}

function trouver_(name, id) {
  return lire_(name).filter(function (o) { return o.id === String(id); })[0] || null;
}

/* ------------------------------------------------------------------ */
/* Utilitaires                                                         */
/* ------------------------------------------------------------------ */

function avecVerrou_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function choisir_(src, champs) {
  var o = {};
  champs.forEach(function (c) { if (src[c] !== undefined) o[c] = src[c] === null ? '' : String(src[c]); });
  return o;
}

function copie_(o) {
  var c = {};
  Object.keys(o).forEach(function (k) { c[k] = o[k]; });
  return c;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
