/* Liane — espace cabinet (ordinateur). */
(function () {
  'use strict';
  var L = window.Liane, E = L.echapper, X = window.LianeExtract;
  var racine = document.getElementById('racine');
  var S = { admin: L.lireStockage('liane.admin'), dossiers: [], page: null };

  var ICO = {
    tableau: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
    controle: '<path d="M4 13h4l2 3h4l2-3h4M4 13l2-8h12l2 8v6H4z"/>',
    dossiers: '<path d="M3 6h6l2 2h10v11H3z"/>',
    export: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
    regles: '<path d="M4 6h16M4 12h16M4 18h10"/>',
    sortir: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>'
  };
  function ico(n) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round">' + ICO[n] + '</svg>'; }

  var ABANDON = new Error('abandon');
  S.jeton = 0;
  /** Appel serveur. Si l'utilisateur a changé de page entre-temps, le résultat est ignoré. */
  async function api(action, params) {
    var jeton = S.jeton;
    var r = await L.appeler(action, Object.assign({ adminKey: S.admin }, params || {}));
    if (jeton !== S.jeton) throw ABANDON;
    return r;
  }

  function montant(v) { var n = X.parseAmount(v); return n === null ? '' : n.toFixed(2); }
  function fr(v) { return v === '' || v === null || v === undefined || isNaN(Number(v)) ? '' : Number(v).toFixed(2).replace('.', ','); }
  function dossier(id) { return S.dossiers.filter(function (d) { return d.id === id; })[0] || {}; }

  /* ================================================================= */
  /* Connexion                                                          */
  /* ================================================================= */
  function vueConnexion(msg) {
    var sansApi = !L.apiUrl();
    racine.innerHTML = '<div class="connexion"><div style="text-align:center;margin-bottom:22px"><span class="logo">' + L.LOGO + 'liane</span>' +
      '<p class="muted">Espace cabinet</p></div><form class="carte stack" id="f">' +
      (msg ? '<div class="alerte">' + E(msg) + '</div>' : '') +
      (sansApi ? '<label class="champ"><span>Adresse du serveur (Apps Script)</span><input class="input" id="api" placeholder="https://script.google.com/macros/s/…/exec" required></label>' : '') +
      '<label class="champ"><span>Clé administrateur</span><input class="input mono" id="cle" type="password" autocomplete="current-password" required></label>' +
      '<button class="btn btn-petrole" style="width:100%" id="go">Se connecter</button>' +
      '<p class="muted small">La clé reste mémorisée sur cet ordinateur uniquement. Ne vous connectez pas depuis un ordinateur partagé.</p>' +
      '</form></div>';
    document.getElementById('f').onsubmit = async function (ev) {
      ev.preventDefault();
      if (sansApi) L.ecrireStockage('liane.api', document.getElementById('api').value.trim());
      S.admin = document.getElementById('cle').value.trim();
      var b = document.getElementById('go');
      b.disabled = true; b.innerHTML = '<span class="spinner"></span>';
      try {
        await api('admin.verifier');
        L.ecrireStockage('liane.admin', S.admin);
        if (!location.hash) location.hash = '#/tableau';
        demarrer();
      } catch (e) {
        S.admin = '';
        vueConnexion(e.message);
      }
    };
  }

  function deconnecter() { L.ecrireStockage('liane.admin', ''); S.admin = ''; vueConnexion(); }

  /* ================================================================= */
  /* Squelette                                                          */
  /* ================================================================= */
  function cadre(actif) {
    var aControler = S.dossiers.reduce(function (n, d) { return n + d.nb.recue; }, 0);
    var lien = function (h, n, lib, badge) {
      return '<a href="#/' + h + '" class="' + (actif === h ? 'actif' : '') + '">' + ico(n) + lib + (badge ? '<span class="badge">' + badge + '</span>' : '') + '</a>';
    };
    racine.innerHTML = '<div class="cabinet"><nav class="menu"><span class="logo">' + L.LOGO + 'liane</span>' +
      lien('tableau', 'tableau', 'Tableau de bord') +
      lien('controle', 'controle', 'À contrôler', aControler) +
      lien('dossiers', 'dossiers', 'Dossiers') +
      lien('export', 'export', 'Export CSV') +
      '<div class="pied"><div class="avatar">EC</div><div class="grow"><b>Expert-comptable</b><br><button class="btn-lien small" id="sortir">Se déconnecter</button></div></div>' +
      '</nav><main class="page" id="page"><span class="spinner sombre"></span></main></div>';
    document.getElementById('sortir').onclick = deconnecter;
    return document.getElementById('page');
  }

  async function chargerDossiers() { S.dossiers = await api('admin.dossiers'); }

  async function route() {
    var h = (location.hash || '#/tableau').slice(2).split('/');
    S.jeton++;
    try {
      await chargerDossiers();
      switch (h[0]) {
        case 'controle': return await pageControle(h[1] || '');
        case 'piece': return await pagePiece(h[1], h[2] || '');
        case 'dossiers': return await pageDossiers();
        case 'dossier': return await pageDossier(h[1]);
        case 'export': return await pageExport(h[1] || '');
        default: return await pageTableau();
      }
    } catch (e) {
      if (e === ABANDON) return;
      if (/administrateur/.test(e.message)) return vueConnexion(e.message);
      var p = document.getElementById('page') || cadre('');
      p.innerHTML = '<div class="alerte">' + E(e.message) + '</div><p><button class="btn" onclick="location.reload()">Réessayer</button></p>';
    }
  }

  /* ================================================================= */
  /* Tableau de bord                                                    */
  /* ================================================================= */
  async function pageTableau() {
    var page = cadre('tableau');
    var tot = { recue: 0, a_completer: 0, validee: 0, exportee: 0 };
    S.dossiers.forEach(function (d) { Object.keys(tot).forEach(function (k) { tot[k] += d.nb[k]; }); });
    var stat = function (v, lib, href) {
      return '<a class="carte stat" href="' + href + '" style="text-decoration:none;color:inherit"><div class="valeur">' + v + '</div><div class="libelle">' + lib + '</div></a>';
    };
    page.innerHTML = '<div class="page-titre"><div><h1>Tableau de bord</h1><p>Les pièces arrivent ici dès que vos clients les envoient.</p></div>' +
      '<button class="btn" id="actualiser">Actualiser</button></div>' +
      '<div class="grille g4" style="margin-bottom:18px">' +
      stat(tot.recue, 'Pièces à contrôler', '#/controle') +
      stat(tot.a_completer, 'Précisions demandées', '#/controle/a_completer') +
      stat(tot.validee, 'Validées, à exporter', '#/export') +
      stat(S.dossiers.length, 'Dossiers', '#/dossiers') + '</div>' +
      '<div class="carte" style="padding:0;overflow:hidden"><table class="tab"><thead><tr><th>Dossier</th><th class="right">À contrôler</th><th class="right">Précisions</th><th class="right">À exporter</th><th class="right">Exportées</th><th></th></tr></thead><tbody>' +
      (S.dossiers.length ? S.dossiers.map(function (d) {
        return '<tr class="clic" data-href="#/controle/recue/' + E(d.id) + '"><td><b>' + E(d.nom) + '</b>' + (d.actif === 'non' ? ' <span class="muted small">(désactivé)</span>' : '') + '</td>' +
          '<td class="right">' + (d.nb.recue ? '<b>' + d.nb.recue + '</b>' : '0') + '</td><td class="right">' + d.nb.a_completer + '</td>' +
          '<td class="right">' + d.nb.validee + '</td><td class="right">' + d.nb.exportee + '</td>' +
          '<td class="right"><a href="#/dossier/' + E(d.id) + '">Paramètres</a></td></tr>';
      }).join('') : '<tr><td colspan="6" class="muted" style="padding:24px;text-align:center">Aucun dossier. <a href="#/dossiers">Créez le premier</a>.</td></tr>') +
      '</tbody></table></div>';
    document.getElementById('actualiser').onclick = route;
  }

  /* ================================================================= */
  /* Liste des pièces                                                   */
  /* ================================================================= */
  async function pageControle(filtre) {
    var parts = (location.hash.slice(2).split('/'));
    var statut = parts[1] || 'recue';
    var dossierId = parts[2] || '';
    var page = cadre('controle');
    var pieces = await api('admin.pieces', { statuts: statut === 'toutes' ? null : [statut], dossierId: dossierId || null });
    var opts = [['recue', 'À contrôler'], ['a_completer', 'Précision demandée'], ['validee', 'Validées'], ['exportee', 'Exportées'], ['rejetee', 'Rejetées'], ['toutes', 'Toutes']];
    page.innerHTML = '<div class="page-titre"><div><h1>Pièces</h1><p>Cliquez sur une pièce pour la contrôler. Les plus anciennes d\'abord.</p></div></div>' +
      '<div class="row" style="margin-bottom:14px;flex-wrap:wrap">' +
      '<select class="input" id="f-statut" style="width:auto">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === statut ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
      '<select class="input" id="f-dossier" style="width:auto"><option value="">Tous les dossiers</option>' + S.dossiers.map(function (d) { return '<option value="' + E(d.id) + '"' + (d.id === dossierId ? ' selected' : '') + '>' + E(d.nom) + '</option>'; }).join('') + '</select>' +
      '</div>' +
      '<div class="carte" style="padding:0;overflow:hidden"><table class="tab"><thead><tr><th>Reçue</th><th>Dossier</th><th>Fournisseur</th><th>Note du client</th><th class="right">TTC</th><th>Statut</th></tr></thead><tbody>' +
      (pieces.length ? pieces.map(function (p) {
        return '<tr class="clic" data-href="#/piece/' + E(p.id) + '/' + E(statut) + '"><td>' + E(L.dateCourte(p.recuLe)) + (p.lu ? '' : ' <span class="pill pill-a_completer" style="font-size:11px">nouvelle</span>') + '</td><td>' + E(dossier(p.dossierId).nom || '?') + '</td>' +
          '<td>' + E(p.fournisseur || '—') + '</td><td class="muted small">' + E(p.noteClient) + '</td>' +
          '<td class="right">' + E(L.euros(p.ttc)) + '</td><td>' + L.pill(p.statut, true) + '</td></tr>';
      }).join('') : '<tr><td colspan="6" class="muted" style="padding:24px;text-align:center">Rien ici pour le moment. 🎉</td></tr>') +
      '</tbody></table></div>';
    var go = function () { location.hash = '#/controle/' + document.getElementById('f-statut').value + '/' + document.getElementById('f-dossier').value; };
    document.getElementById('f-statut').onchange = go;
    document.getElementById('f-dossier').onchange = go;
  }

  /* ================================================================= */
  /* Contrôle d'une pièce                                               */
  /* ================================================================= */
  async function pagePiece(id, file) {
    var page = cadre('controle');
    var res = await Promise.all([api('admin.piece', { id: id }), api('admin.piece.fichier', { id: id })]);
    var p = res[0], fichier = res[1];
    var d = dossier(p.dossierId);
    var regles = await api('admin.regles', { dossierId: p.dossierId });
    var suivantes = (await api('admin.pieces', { statuts: [file && file !== 'toutes' ? file : p.statut] })).map(function (x) { return x.id; });
    var pos = suivantes.indexOf(id);

    var bin = atob(fichier.contenu), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var blob = new Blob([bytes], { type: fichier.typeMime });
    var url = URL.createObjectURL(blob);
    var estPdf = /pdf/.test(fichier.typeMime);

    page.innerHTML =
      '<div class="page-titre"><div><div class="muted small">' + E(d.nom) + ' › Pièces</div><h1>Contrôle de la pièce ' + L.pill(p.statut, true) + '</h1></div>' +
      '<div class="row">' + (pos >= 0 ? '<span class="muted small">' + (pos + 1) + ' sur ' + suivantes.length + '</span>' : '') +
      '<a class="btn" href="#/controle/' + E(file || 'recue') + '">Retour à la liste</a></div></div>' +
      '<div class="controle">' +
      '<div class="visionneuse"><div class="barre"><span>Reçue ' + E(L.dateCourte(p.recuLe)) + (p.noteClient ? ' · « ' + E(p.noteClient) + ' »' : '') + '</span>' +
      '<span><a href="' + url + '" download="' + E(p.nomFichier) + '">Télécharger</a></span></div>' +
      '<div class="zone">' + (estPdf ? '<iframe src="' + url + '" title="Pièce"></iframe>' : '<img src="' + url + '" alt="Pièce">') + '</div></div>' +
      '<div class="stack">' +
      '<div class="carte"><div class="row" style="justify-content:space-between;margin-bottom:12px"><h3>Données extraites</h3>' +
      '<span class="row"><span class="ocr-etat" id="ocr-etat"></span><button class="btn-lien small" id="relire">Relire la pièce</button></span></div>' +
      '<div class="champs">' +
      champ('fournisseur', 'Fournisseur', p.fournisseur, 'large') + champ('siret', 'SIRET', p.siret) +
      champ('numero', 'N° facture', p.numero) + champ('dateFacture', 'Date', p.dateFacture, '', 'date') + champ('taux', 'Taux TVA %', p.taux) +
      champ('ht', 'Total HT', fr(p.ht)) + champ('tva', 'TVA', fr(p.tva)) + champ('ttc', 'Total TTC', fr(p.ttc)) +
      '</div></div>' +
      '<div class="carte"><div class="row" style="justify-content:space-between;margin-bottom:8px"><h3>Écriture proposée</h3><span class="muted small">Journal <input class="input" id="journal" style="width:64px;display:inline-block;padding:4px 6px" value="' + E(p.journal || d.journal || 'HA') + '"></span></div>' +
      '<table class="tab"><thead><tr><th style="width:120px">Compte</th><th>Libellé</th><th class="right">Débit</th><th class="right">Crédit</th></tr></thead><tbody>' +
      '<tr><td><input class="input mono" id="compteCharge"></td><td class="lib"></td><td class="right" id="d1"></td><td></td></tr>' +
      '<tr id="ligne-tva"><td><input class="input mono" id="compteTva"></td><td class="lib"></td><td class="right" id="d2"></td><td></td></tr>' +
      '<tr><td><input class="input mono" id="compteTiers"></td><td class="lib"></td><td></td><td class="right" id="c1"></td></tr>' +
      '</tbody></table>' +
      '<label class="champ" style="margin-top:10px"><span>Libellé</span><input class="input" id="libelle"></label>' +
      '<div class="row" style="justify-content:space-between;margin-top:10px"><span id="equilibre"></span><span class="muted small" id="regle-info"></span></div>' +
      '<label class="row small" style="margin-top:10px"><input type="checkbox" id="memoriser" checked> Mémoriser ce fournisseur et ces comptes pour le dossier « ' + E(d.nom) + ' »</label>' +
      '</div>' +
      '<div class="carte"><label class="champ"><span>Message au client (il le verra sur son téléphone)</span>' +
      '<textarea class="input" id="commentaire" placeholder="ex. Il manque la page 2, pouvez-vous la renvoyer ?">' + E(p.commentaire) + '</textarea></label></div>' +
      '<div class="barre-actions">' +
      '<button class="btn btn-danger" id="rejeter">Rejeter</button>' +
      '<button class="btn" id="demander">Demander une précision</button>' +
      '<button class="btn btn-primaire" id="valider">Valider' + (pos >= 0 && pos < suivantes.length - 1 ? ' et suivante' : '') + '</button>' +
      '</div></div></div>';

    var $ = function (k) { return document.getElementById(k); };
    var regleActive = regles.filter(function (r) { return r.id === p.regleId; })[0] || null;

    function proposer(regle, forcer) {
      regleActive = regle || null;
      var set = function (k, v) { if (forcer || !$(k).value) $(k).value = v || ''; };
      set('compteCharge', (regle && regle.compteCharge) || p.compteCharge || d.compteChargeDefaut || '606000');
      set('compteTva', (regle && regle.compteTva) || p.compteTva || (d.compteTvaDefaut || ''));
      set('compteTiers', (regle && regle.compteTiers) || p.compteTiers || d.compteTiersDefaut || '401000');
      if (forcer || !$('libelle').value) $('libelle').value = p.libelle && !forcer ? p.libelle : [((regle && regle.libelle) || $('fournisseur').value), $('numero').value].filter(Boolean).join(' ');
      $('regle-info').textContent = regle ? 'Règle « ' + regle.motif + ' » · ' + (regle.utilisations || 0) + ' utilisation(s)' : 'Aucune règle : comptes par défaut du dossier';
      recalculer();
    }

    function recalculer() {
      var ht = X.parseAmount($('ht').value), tva = X.parseAmount($('tva').value), ttc = X.parseAmount($('ttc').value);
      $('d1').textContent = ht !== null ? fr(ht) : '';
      $('d2').textContent = tva ? fr(tva) : '';
      $('c1').textContent = ttc !== null ? fr(ttc) : '';
      $('ligne-tva').style.opacity = tva ? 1 : 0.4;
      document.querySelectorAll('td.lib').forEach(function (td) { td.textContent = $('libelle').value; });
      var ok = ht !== null && ttc !== null && Math.abs((ht + (tva || 0)) - ttc) < 0.005;
      $('equilibre').className = ok ? 'equilibre' : 'desequilibre';
      $('equilibre').textContent = ht === null || ttc === null ? 'Montants à compléter' :
        ok ? '✓ Équilibrée · ' + fr(ttc) + ' = ' + fr(ttc) : '✗ Déséquilibrée : HT + TVA = ' + fr((ht + (tva || 0))) + ' ≠ TTC ' + fr(ttc);
      return ok;
    }

    page.querySelectorAll('input, textarea').forEach(function (el) { el.addEventListener('input', recalculer); });
    $('ttc').addEventListener('change', function () {
      // TTC saisi seul : on déduit HT et TVA à partir du taux.
      var ttc = X.parseAmount($('ttc').value), t = X.parseAmount($('taux').value);
      if (ttc !== null && t !== null && !$('ht').value) { var ht = Math.round(ttc / (1 + t / 100) * 100) / 100; $('ht').value = fr(ht); $('tva').value = fr(ttc - ht); recalculer(); }
    });
    $('fournisseur').addEventListener('change', function () {
      var f = X.norm($('fournisseur').value);
      var r = regles.filter(function (x) { var m = X.norm(x.motif); return m && (f.indexOf(m) >= 0 || m.indexOf(f) >= 0); })[0];
      if (r) proposer(r, true);
    });

    async function lirePiece() {
      $('ocr-etat').innerHTML = '<span class="spinner sombre"></span><span id="ocr-msg">Lecture…</span>';
      try {
        var r = await window.LianeLecture.lire(blob, function (m) { var e = $('ocr-msg'); if (e) e.textContent = m; });
        var a = X.analyser(r.texte, regles, { sansTva: !d.compteTvaDefaut });
        var set = function (k, v, src) {
          $(k).value = v === null || v === undefined ? '' : v;
          var s = $('src-' + k); if (s) { s.textContent = v === null || v === '' ? '' : src; s.className = 'source' + (src === 'règle' ? ' regle' : ''); }
        };
        set('fournisseur', a.fournisseur, a.regle ? 'règle' : r.methode);
        set('siret', a.siret, r.methode); set('numero', a.numero, r.methode); set('dateFacture', a.dateFacture, r.methode);
        set('taux', a.taux === null ? '' : String(a.taux).replace('.', ','), r.methode);
        set('ht', fr(a.ht), r.methode); set('tva', fr(a.tva), r.methode); set('ttc', fr(a.ttc), r.methode);
        p.texteLu = r.texte;
        proposer(a.regle, true);
        $('ocr-etat').textContent = 'Lu par ' + (r.methode === 'PDF' ? 'texte du PDF' : 'lecture optique locale') + ' · à vérifier';
        await api('admin.piece.maj', { id: id, piece: Object.assign(valeurs(), { texteLu: r.texte, lu: 'oui' }) });
      } catch (e) {
        $('ocr-etat').textContent = 'Lecture impossible : ' + e.message + '. Saisissez les montants à la main.';
        proposer(regleActive, false);
      }
    }

    function valeurs() {
      return {
        fournisseur: $('fournisseur').value.trim(), siret: $('siret').value.trim(), numero: $('numero').value.trim(),
        dateFacture: $('dateFacture').value, taux: $('taux').value.replace(',', '.'),
        ht: montant($('ht').value), tva: montant($('tva').value) || '0.00', ttc: montant($('ttc').value),
        compteCharge: $('compteCharge').value.trim(), compteTva: $('compteTva').value.trim(), compteTiers: $('compteTiers').value.trim(),
        journal: $('journal').value.trim(), libelle: $('libelle').value.trim(), commentaire: $('commentaire').value.trim(),
        regleId: regleActive ? regleActive.id : ''
      };
    }

    async function enregistrer(statut, btn) {
      var v = valeurs();
      v.statut = statut;
      btn.disabled = true;
      try {
        if (statut === 'validee') {
          if (!recalculer()) throw new Error('L\'écriture n\'est pas équilibrée : vérifiez HT, TVA et TTC.');
          if (!v.dateFacture) throw new Error('Indiquez la date de la facture.');
          if (!v.compteCharge || !v.compteTiers) throw new Error('Indiquez les comptes.');
          if ($('memoriser').checked && v.fournisseur) {
            var r = await api('admin.regle.enregistrer', { utilisee: true, regle: {
              id: regleActive ? regleActive.id : '', dossierId: p.dossierId,
              motif: regleActive ? regleActive.motif : v.fournisseur, fournisseur: v.fournisseur,
              compteCharge: v.compteCharge, compteTva: v.compteTva, compteTiers: v.compteTiers, taux: v.taux
            } });
            v.regleId = r.id;
          }
        } else if (!v.commentaire) {
          throw new Error('Écrivez un message au client pour expliquer ce qu\'il manque.');
        }
        var res = await api('admin.piece.maj', { id: id, piece: v });
        if (statut === 'validee' && res.classementErreur) L.toast('Pièce validée, mais le fichier n\'a pas pu être renommé dans Drive : ' + res.classementErreur, true);
        else if (statut === 'validee' && res.classement) L.toast('Pièce validée · Drive : ' + res.classement.dossier + ' / ' + res.classement.nom);
        else L.toast(statut === 'validee' ? 'Pièce validée' : statut === 'rejetee' ? 'Pièce rejetée' : 'Demande envoyée au client');
        var suite = suivantes.filter(function (x) { return x !== id; });
        var next = suite[Math.min(pos < 0 ? 0 : pos, suite.length - 1)];
        location.hash = next && (file || 'recue') === p.statut ? '#/piece/' + next + '/' + (file || 'recue') : '#/controle/' + (file || 'recue');
      } catch (e) {
        btn.disabled = false;
        L.toast(e.message, true);
      }
    }

    $('valider').onclick = function () { enregistrer('validee', this); };
    $('demander').onclick = function () { enregistrer('a_completer', this); };
    $('rejeter').onclick = function () { enregistrer('rejetee', this); };
    $('relire').onclick = lirePiece;
    document.addEventListener('keydown', raccourci);
    function raccourci(ev) {
      if (!document.getElementById('valider')) return document.removeEventListener('keydown', raccourci);
      if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') { ev.preventDefault(); $('valider').click(); }
    }

    if (p.lu) {
      $('libelle').value = p.libelle || '';
      proposer(regleActive, false);
      $('ocr-etat').textContent = p.statut === 'recue' ? 'Déjà lue · à vérifier' : '';
    } else {
      lirePiece();
    }
  }

  function champ(k, lib, v, cls, type) {
    return '<label class="champ ' + (cls || '') + '"><span>' + lib + '<span class="source" id="src-' + k + '"></span></span>' +
      '<input class="input" id="' + k + '" type="' + (type || 'text') + '" value="' + E(v) + '"' + (type ? '' : ' autocomplete="off"') + '></label>';
  }

  /* ================================================================= */
  /* Dossiers                                                           */
  /* ================================================================= */
  function baseClient() {
    return location.href.split('#')[0].split('?')[0].replace(/cabinet\.html$/, '') ;
  }
  function lienClient(cle) {
    var u = baseClient() + '?d=' + encodeURIComponent(cle);
    if (!(window.LIANE_CONFIG && window.LIANE_CONFIG.apiUrl)) u += '&api=' + encodeURIComponent(L.apiUrl());
    return u;
  }

  function blocLien(d, cle) {
    var u = lienClient(cle);
    return '<div class="carte stack" id="bloc-lien"><h3>Lien d\'accès de « ' + E(d.nom) + ' »</h3>' +
      '<div class="alerte">Ce lien est personnel et donne accès à l\'envoi des pièces de ce dossier. Il n\'est affiché <b>qu\'une seule fois</b> : envoyez-le maintenant à votre client (SMS, WhatsApp, e-mail). Si vous le perdez, générez-en un nouveau : l\'ancien cessera de fonctionner.</div>' +
      '<div class="row" style="align-items:flex-start;flex-wrap:wrap"><div class="qr" id="qr"></div><div class="grow stack">' +
      '<div class="lien-invitation mono" id="lien-txt">' + E(u) + '</div>' +
      '<div class="row"><button class="btn btn-petrole" id="copier">Copier le lien</button><a class="btn" href="' + E(u) + '" target="_blank" rel="noopener">Ouvrir</a></div>' +
      '<p class="muted small">Message type : « Bonjour, voici ton lien pour m\'envoyer tes factures en photo. Ouvre-le sur ton iPhone avec Safari, puis Partager › Sur l\'écran d\'accueil. »</p>' +
      '</div></div></div>';
  }

  function activerLien(cle) {
    var u = lienClient(cle);
    document.getElementById('copier').onclick = function () {
      navigator.clipboard.writeText(u).then(function () { L.toast('Lien copié'); }, function () { L.toast('Copie impossible : sélectionnez le lien à la main', true); });
    };
    chargerQr().then(function () {
      var qr = window.qrcode(0, 'M'); qr.addData(u); qr.make();
      document.getElementById('qr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2 });
    }).catch(function () { var q = document.getElementById('qr'); if (q) q.remove(); });
  }

  var qrPromise;
  function chargerQr() {
    if (!qrPromise) {
      qrPromise = new Promise(function (ok, ko) {
        var s = document.createElement('script');
        s.src = 'vendor/qrcode.js'; // qrcode-generator 2.0.4
        s.onload = ok; s.onerror = ko; document.head.appendChild(s);
      });
    }
    return qrPromise;
  }

  async function pageDossiers() {
    var page = cadre('dossiers');
    page.innerHTML = '<div class="page-titre"><div><h1>Dossiers</h1><p>Un dossier par client. Chaque client a son propre lien et ne voit que ses pièces.</p></div></div>' +
      '<div class="grille g2" style="align-items:start"><div class="carte" style="padding:0;overflow:hidden"><table class="tab"><thead><tr><th>Dossier</th><th>Contact</th><th class="right">Pièces</th></tr></thead><tbody>' +
      (S.dossiers.length ? S.dossiers.map(function (d) {
        return '<tr class="clic" data-href="#/dossier/' + E(d.id) + '"><td><b>' + E(d.nom) + '</b>' + (d.actif === 'non' ? ' <span class="muted small">(désactivé)</span>' : '') + '</td><td>' + E(d.contact) + '</td><td class="right">' + d.nb.total + '</td></tr>';
      }).join('') : '<tr><td colspan="3" class="muted" style="padding:24px;text-align:center">Aucun dossier pour l\'instant.</td></tr>') +
      '</tbody></table></div>' +
      '<div class="stack" id="col"><form class="carte stack" id="nouveau"><h3>Nouveau dossier</h3>' +
      '<label class="champ"><span>Nom du dossier (ex. nom de la société)</span><input class="input" id="nom" required maxlength="80"></label>' +
      '<label class="champ"><span>Prénom du contact (affiché « Bonjour … »)</span><input class="input" id="contact" maxlength="80"></label>' +
      '<button class="btn btn-primaire">Créer le dossier et son lien</button></form></div></div>';
    document.getElementById('nouveau').onsubmit = async function (ev) {
      ev.preventDefault();
      var b = this.querySelector('button'); b.disabled = true;
      try {
        var nom = document.getElementById('nom').value.trim();
        var r = await api('admin.dossier.creer', { nom: nom, contact: document.getElementById('contact').value.trim() });
        await chargerDossiers();
        await pageDossiers();
        document.getElementById('col').insertAdjacentHTML('afterbegin', blocLien({ nom: nom }, r.cle));
        activerLien(r.cle);
      } catch (e) { b.disabled = false; L.toast(e.message, true); }
    };
  }

  async function pageDossier(id) {
    var d = dossier(id);
    if (!d.id) throw new Error('Dossier introuvable');
    var page = cadre('dossiers');
    var regles = await api('admin.regles', { dossierId: id });
    var c = function (k, lib) { return '<label class="champ"><span>' + lib + '</span><input class="input" id="d-' + k + '" value="' + E(d[k]) + '"></label>'; };
    page.innerHTML = '<div class="page-titre"><div><div class="muted small"><a href="#/dossiers">Dossiers</a> ›</div><h1>' + E(d.nom) + '</h1></div>' +
      '<a class="btn" href="#/controle/toutes/' + E(id) + '">Voir ses pièces</a></div>' +
      '<div class="grille g2" style="align-items:start"><div class="stack" id="col">' +
      '<form class="carte stack" id="param"><h3>Paramètres</h3><div class="grille g2">' +
      c('nom', 'Nom') + c('contact', 'Prénom du contact') + c('journal', 'Journal d\'achats') + c('compteTiersDefaut', 'Compte fournisseur par défaut') +
      c('compteChargeDefaut', 'Compte de charge par défaut') + c('compteTvaDefaut', 'Compte TVA déductible (vide = pas de TVA récupérable)') + '</div>' +
      '<label class="row small"><input type="checkbox" id="d-actif"' + (d.actif === 'non' ? '' : ' checked') + '> Accès client actif (décochez pour bloquer le lien)</label>' +
      '<div class="row"><button class="btn btn-petrole">Enregistrer</button></div></form>' +
      '<div class="carte stack"><h3>Lien d\'accès du client</h3><p class="muted small">Pour des raisons de sécurité, le lien n\'est pas conservé en clair. Générez-en un nouveau si votre client l\'a perdu ; l\'ancien sera aussitôt désactivé.</p>' +
      '<div><button class="btn" id="nouveau-lien">Générer un nouveau lien</button></div></div>' +
      '<div class="carte stack"><h3>Supprimer le dossier</h3><p class="muted small">Supprime le dossier, ses pièces, ses règles et son historique d\'export dans Liane. Son lien cesse de fonctionner. Le dossier Google Drive part à la corbeille (récupérable 30 jours).</p>' +
      '<div><button class="btn btn-danger" id="supprimer-dossier">Supprimer ce dossier…</button></div></div></div>' +
      '<div class="carte"><div class="row" style="justify-content:space-between;flex-wrap:wrap"><h3>Règles fournisseurs</h3><span class="row"><button class="btn" id="import-regles">Importer un fichier</button><button class="btn" id="ajout-regle">Ajouter</button></span></div>' +
      '<input type="file" id="import-fichier" accept=".csv,text/csv,text/plain" class="hidden">' +
      '<p class="muted small">Quand le mot-clé apparaît sur une facture, Liane propose ces comptes. Les règles s\'enrichissent quand vous validez une pièce.</p>' +
      '<div style="overflow:auto"><table class="tab"><thead><tr><th>Mot-clé</th><th>Fournisseur</th><th>Charge</th><th>TVA</th><th>Tiers</th><th>Taux</th><th>Util.</th><th></th></tr></thead><tbody id="regles">' +
      regles.map(ligneRegle).join('') + '</tbody></table></div></div></div>';

    document.getElementById('param').onsubmit = async function (ev) {
      ev.preventDefault();
      var v = {};
      ['nom', 'contact', 'journal', 'compteTiersDefaut', 'compteChargeDefaut', 'compteTvaDefaut'].forEach(function (k) { v[k] = document.getElementById('d-' + k).value.trim(); });
      v.actif = document.getElementById('d-actif').checked ? 'oui' : 'non';
      try { await api('admin.dossier.maj', { id: id, dossier: v }); L.toast('Paramètres enregistrés'); await chargerDossiers(); } catch (e) { L.toast(e.message, true); }
    };
    document.getElementById('nouveau-lien').onclick = async function () {
      if (!confirmer('Générer un nouveau lien ? L\'ancien lien de ' + d.nom + ' ne fonctionnera plus.')) return;
      try {
        var r = await api('admin.dossier.nouveauLien', { id: id });
        var old = document.getElementById('bloc-lien'); if (old) old.remove();
        document.getElementById('col').insertAdjacentHTML('afterbegin', blocLien(d, r.cle));
        activerLien(r.cle);
      } catch (e) { L.toast(e.message, true); }
    };
    document.getElementById('supprimer-dossier').onclick = async function () {
      var saisie = window.prompt('Suppression définitive de « ' + d.nom + ' » (' + d.nb.total + ' pièce(s)).\nPour confirmer, recopiez le nom du dossier :');
      if (saisie === null) return;
      if (saisie.trim().toLowerCase() !== d.nom.trim().toLowerCase()) return L.toast('Nom différent : rien n\'a été supprimé.', true);
      try {
        await api('admin.dossier.supprimer', { id: id, confirmation: saisie });
        L.toast('Dossier « ' + d.nom + ' » supprimé');
        location.hash = '#/dossiers';
      } catch (e) { L.toast(e.message, true); }
    };
    document.getElementById('import-regles').onclick = function () { document.getElementById('import-fichier').click(); };
    document.getElementById('import-fichier').onchange = async function () {
      var f = this.files[0]; this.value = '';
      if (!f) return;
      try {
        var regles = lireCsvRegles(await f.text());
        if (!regles.length) throw new Error('Aucune règle lisible. Colonnes attendues : Mot-clé;Fournisseur;Compte charge;Compte TVA;Compte fournisseur;Taux TVA');
        if (!confirmer(regles.length + ' règle(s) trouvée(s) dans « ' + f.name + ' ». Les importer dans « ' + d.nom + ' » ?\n(Les mots-clés déjà présents seront mis à jour.)')) return;
        var r = await api('admin.regles.importer', { dossierId: id, regles: regles });
        L.toast(r.ajoutees + ' ajoutée(s), ' + r.misesAJour + ' mise(s) à jour' + (r.ignorees ? ', ' + r.ignorees + ' ignorée(s) (sans compte de charge)' : ''));
        route();
      } catch (e) { L.toast(e.message, true); }
    };
    document.getElementById('ajout-regle').onclick = function () {
      document.getElementById('regles').insertAdjacentHTML('afterbegin', ligneRegle({ id: '', motif: '', fournisseur: '', compteCharge: d.compteChargeDefaut, compteTva: d.compteTvaDefaut, compteTiers: d.compteTiersDefaut, taux: '20', utilisations: '0' }));
    };
    document.getElementById('regles').addEventListener('click', async function (ev) {
      var tr = ev.target.closest('tr'); if (!tr) return;
      var get = function (k) { return tr.querySelector('[data-k="' + k + '"]').value.trim(); };
      if (ev.target.dataset.act === 'sauver') {
        try {
          var r = await api('admin.regle.enregistrer', { regle: { id: tr.dataset.id, dossierId: id, motif: get('motif'), fournisseur: get('fournisseur'), compteCharge: get('compteCharge'), compteTva: get('compteTva'), compteTiers: get('compteTiers'), taux: get('taux').replace(',', '.') } });
          tr.dataset.id = r.id; L.toast('Règle enregistrée');
        } catch (e) { L.toast(e.message, true); }
      } else if (ev.target.dataset.act === 'suppr') {
        if (tr.dataset.id && !confirmer('Supprimer cette règle ?')) return;
        try { if (tr.dataset.id) await api('admin.regle.supprimer', { id: tr.dataset.id }); tr.remove(); } catch (e) { L.toast(e.message, true); }
      }
    });
  }

  function confirmer(msg) { return window.confirm(msg); }

  /** Lit un CSV de règles (séparateur ; ou , ou tabulation, première ligne = en-têtes). */
  function lireCsvRegles(txt) {
    txt = txt.replace(/^\ufeff/, '');
    var lignes = txt.split(/\r?\n/).filter(function (l) { return l.trim(); });
    if (lignes.length < 2) return [];
    var sep = [';', '\t', ','].sort(function (a, b) { return lignes[0].split(b).length - lignes[0].split(a).length; })[0];
    var decoupe = function (l) { return l.split(sep).map(function (c) { return c.trim().replace(/^"(.*)"$/, '$1').replace(/""/g, '"'); }); };
    var tetes = decoupe(lignes[0]).map(function (h) { return X.norm(h).replace(/[^a-z]/g, ''); });
    var col = function (motsCles) { for (var i = 0; i < tetes.length; i++) for (var j = 0; j < motsCles.length; j++) if (tetes[i].indexOf(motsCles[j]) >= 0) return i; return -1; };
    var idx = {
      motif: col(['motcle', 'motif']),
      fournisseur: tetes.indexOf('fournisseur') >= 0 ? tetes.indexOf('fournisseur') : col(['nomfournisseur', 'raisonsociale', 'nom']), compteCharge: col(['comptecharge', 'charge']),
      compteTva: col(['comptetva', 'tvadeduc']), compteTiers: col(['comptefournisseur', 'comptetiers', 'tiers']), taux: col(['taux']), libelle: col(['libelle'])
    };
    return lignes.slice(1).map(function (l) {
      var c = decoupe(l), o = {};
      Object.keys(idx).forEach(function (k) { if (idx[k] >= 0 && c[idx[k]] !== undefined) o[k] = c[idx[k]]; });
      if (o.taux) o.taux = o.taux.replace(',', '.').replace('%', '').trim();
      if (!o.motif) o.motif = o.fournisseur;
      return o;
    }).filter(function (o) { return o.motif && o.compteCharge; });
  }

  function ligneRegle(r) {
    var i = function (k, w) { return '<td><input class="input' + (/compte/.test(k) ? ' mono' : '') + '" data-k="' + k + '" value="' + E(r[k]) + '" style="min-width:' + w + 'px"></td>'; };
    return '<tr data-id="' + E(r.id) + '">' + i('motif', 90) + i('fournisseur', 110) + i('compteCharge', 80) + i('compteTva', 80) + i('compteTiers', 80) + i('taux', 44) +
      '<td class="muted">' + E(r.utilisations || 0) + '</td><td style="white-space:nowrap"><button class="btn-lien" data-act="sauver">OK</button> <button class="btn-lien btn-danger" data-act="suppr">✕</button></td></tr>';
  }

  /* ================================================================= */
  /* Export CSV                                                         */
  /* ================================================================= */
  function lignesEcriture(p) {
    var date = (p.dateFacture || '').split('-').reverse().join('/');
    var lib = (p.libelle || [p.fournisseur, p.numero].filter(Boolean).join(' ')).replace(/[;\r\n"]/g, ' ');
    var piece = (p.numero || '').replace(/[;\r\n"]/g, ' ');
    // Format du logiciel du cabinet : Date;Pièce;Compte;Libellé;Débit;Crédit (sans en-tête)
    var out = [[date, piece, p.compteCharge, lib, fr(p.ht), '']];
    if (Number(p.tva)) out.push([date, piece, p.compteTva, lib, fr(p.tva), '']);
    out.push([date, piece, p.compteTiers, lib, '', fr(p.ttc)]);
    return out;
  }

  /** Encode un texte en Windows-1252 (accents compris), comme les exports des logiciels comptables. */
  function windows1252(txt) {
    var extra = { 0x20ac: 0x80, 0x201a: 0x82, 0x192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x2c6: 0x88, 0x2030: 0x89,
      0x160: 0x8a, 0x2039: 0x8b, 0x152: 0x8c, 0x17d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95,
      0x2013: 0x96, 0x2014: 0x97, 0x2dc: 0x98, 0x2122: 0x99, 0x161: 0x9a, 0x203a: 0x9b, 0x153: 0x9c, 0x17e: 0x9e, 0x178: 0x9f };
    var out = new Uint8Array(txt.length);
    for (var i = 0; i < txt.length; i++) {
      var c = txt.charCodeAt(i);
      out[i] = c < 0x80 || (c >= 0xa0 && c <= 0xff) ? c : (extra[c] || 0x3f);
    }
    return out;
  }

  async function pageExport() {
    var page = cadre('export');
    var parts = location.hash.slice(2).split('/');
    var dossierId = parts[1] || (S.dossiers[0] && S.dossiers[0].id) || '';
    var periode = parts[2] || '';
    var inclure = parts[3] === 'tout';
    if (!dossierId) { page.innerHTML = '<h1>Export CSV</h1><p class="muted">Créez d\'abord un dossier.</p>'; return; }
    var res = await Promise.all([api('admin.pieces', { dossierId: dossierId, statuts: inclure ? ['validee', 'exportee'] : ['validee'] }), api('admin.exports', { dossierId: dossierId })]);
    var toutes = res[0], historique = res[1];
    var periodes = {};
    toutes.forEach(function (p) { if (p.dateFacture) periodes[p.dateFacture.slice(0, 7)] = 1; });
    var pieces = toutes.filter(function (p) { return !periode || String(p.dateFacture).slice(0, 7) === periode; })
      .sort(function (a, b) { return a.dateFacture < b.dateFacture ? -1 : 1; });
    var nomMois = function (m) { return new Date(m + '-15').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); };

    page.innerHTML = '<div class="page-titre"><div><h1>Exporter des écritures</h1><p>Seules les pièces validées et jamais exportées sont proposées par défaut.</p></div></div>' +
      '<div class="controle" style="grid-template-columns:300px 1fr">' +
      '<div class="carte stack"><h3>Sélection</h3>' +
      '<label class="champ"><span>Dossier</span><select class="input" id="x-dossier">' + S.dossiers.map(function (d) { return '<option value="' + E(d.id) + '"' + (d.id === dossierId ? ' selected' : '') + '>' + E(d.nom) + '</option>'; }).join('') + '</select></label>' +
      '<label class="champ"><span>Période (date de facture)</span><select class="input" id="x-periode"><option value="">Toutes</option>' + Object.keys(periodes).sort().reverse().map(function (m) { return '<option value="' + m + '"' + (m === periode ? ' selected' : '') + '>' + nomMois(m) + '</option>'; }).join('') + '</select></label>' +
      '<label class="row small"><input type="checkbox" id="x-tout"' + (inclure ? ' checked' : '') + '> Inclure les pièces déjà exportées</label>' +
      '<div class="muted small">Format : <span class="mono">Date;Pièce;Compte;Libellé;Débit;Crédit</span>, sans ligne d\'en-tête, séparateur point-virgule, sans délimiteur, date JJ/MM/AAAA, virgule décimale, encodage Windows-1252.</div>' +
      '</div>' +
      '<div class="stack"><div class="carte" style="padding:0;overflow:hidden"><div class="row" style="justify-content:space-between;padding:16px 18px"><h3 id="x-titre"></h3><span id="x-total" class="equilibre"></span></div>' +
      '<table class="tab"><thead><tr><th><input type="checkbox" id="x-tous" checked></th><th>Pièce</th><th>Fournisseur</th><th>Date</th><th>Compte</th><th class="right">TTC</th><th>Statut</th></tr></thead><tbody>' +
      (pieces.length ? pieces.map(function (p) {
        return '<tr><td><input type="checkbox" class="x-sel" value="' + E(p.id) + '" checked></td><td class="mono">' + E(p.numero || '—') + '</td><td>' + E(p.fournisseur) + '</td>' +
          '<td>' + E((p.dateFacture || '').split('-').reverse().join('/')) + '</td><td class="mono">' + E(p.compteCharge) + '</td><td class="right">' + E(fr(p.ttc)) + '</td><td>' + L.pill(p.statut, true) + '</td></tr>';
      }).join('') : '<tr><td colspan="7" class="muted" style="padding:24px;text-align:center">Aucune pièce validée à exporter.</td></tr>') +
      '</tbody></table></div>' +
      '<div class="terminal" id="x-apercu"></div>' +
      '<div class="row" style="justify-content:flex-end"><button class="btn btn-primaire" id="x-go">Générer et télécharger le CSV</button></div>' +
      '<div class="carte" style="padding:0;overflow:hidden"><div style="padding:16px 18px"><h3>Derniers exports</h3></div><table class="tab"><thead><tr><th>Lot</th><th>Date</th><th class="right">Pièces</th><th class="right">Montant</th></tr></thead><tbody>' +
      (historique.length ? historique.slice(0, 10).map(function (x) {
        return '<tr><td class="mono">' + E(x.id) + '</td><td>' + E(new Date(x.date).toLocaleString('fr-FR')) + '</td><td class="right">' + E(x.nbPieces) + '</td><td class="right">' + E(L.euros(x.total)) + '</td></tr>';
      }).join('') : '<tr><td colspan="4" class="muted" style="padding:18px;text-align:center">Aucun export pour ce dossier.</td></tr>') +
      '</tbody></table></div></div></div>';

    var $ = function (k) { return document.getElementById(k); };
    var go = function () { location.hash = '#/export/' + $('x-dossier').value + '/' + $('x-periode').value + '/' + ($('x-tout').checked ? 'tout' : ''); };
    $('x-dossier').onchange = function () { $('x-periode').value = ''; go(); };
    $('x-periode').onchange = go; $('x-tout').onchange = go;

    function selection() {
      var ids = Array.prototype.map.call(document.querySelectorAll('.x-sel:checked'), function (c) { return c.value; });
      return pieces.filter(function (p) { return ids.indexOf(p.id) >= 0; });
    }
    function csv(sel) {
      var lignes = [];
      sel.forEach(function (p) { lignes = lignes.concat(lignesEcriture(p)); });
      return lignes.map(function (l) { return l.join(';'); }).join('\r\n') + '\r\n';
    }
    function maj() {
      var sel = selection();
      var deb = 0, cred = 0;
      sel.forEach(function (p) { deb += Number(p.ht || 0) + Number(p.tva || 0); cred += Number(p.ttc || 0); });
      $('x-titre').textContent = sel.length + ' pièce' + (sel.length > 1 ? 's' : '') + ' sélectionnée' + (sel.length > 1 ? 's' : '');
      var ok = Math.abs(deb - cred) < 0.005;
      $('x-total').className = ok ? 'equilibre' : 'desequilibre';
      $('x-total').textContent = sel.length ? (ok ? 'Total débit = total crédit · ' + L.euros(cred) : 'Déséquilibre : ' + L.euros(deb) + ' / ' + L.euros(cred)) : '';
      var txt = csv(sel).split('\r\n');
      $('x-apercu').textContent = 'Aperçu · ' + (txt.length - 1) + ' lignes\n\n' + txt.slice(0, 13).join('\n') + (txt.length > 14 ? '\n…' : '');
      $('x-go').disabled = !sel.length;
    }
    document.querySelectorAll('.x-sel').forEach(function (c) { c.onchange = maj; });
    $('x-tous').onchange = function () { var v = this.checked; document.querySelectorAll('.x-sel').forEach(function (c) { c.checked = v; }); maj(); };
    $('x-go').onclick = async function () {
      var sel = selection(); if (!sel.length) return;
      var b = this; b.disabled = true;
      try {
        var total = sel.reduce(function (n, p) { return n + Number(p.ttc || 0); }, 0).toFixed(2);
        var r = await api('admin.export.marquer', { dossierId: dossierId, ids: sel.map(function (p) { return p.id; }), total: total });
        var nom = 'liane_' + dossier(dossierId).nom.replace(/[^\w-]+/g, '_') + '_' + (periode || 'toutes') + '_' + r.lot + '.csv';
        var blob = new Blob([windows1252(csv(sel))], { type: 'text/csv;charset=windows-1252' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = nom; document.body.appendChild(a); a.click(); a.remove();
        L.toast('Export ' + r.lot + ' téléchargé');
        setTimeout(route, 600);
      } catch (e) { b.disabled = false; L.toast(e.message, true); }
    };
    maj();
  }

  /* ================================================================= */
  /* Démarrage                                                          */
  /* ================================================================= */
  racine.addEventListener('click', function (ev) {
    var tr = ev.target.closest('tr[data-href]');
    if (tr && !ev.target.closest('a, button, input')) location.hash = tr.dataset.href;
  });
  window.addEventListener('hashchange', function () { if (S.admin) route(); });

  function demarrer() {
    if (!S.admin || !L.apiUrl()) return vueConnexion();
    route();
  }
  demarrer();
})();
