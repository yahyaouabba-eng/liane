/* Liane — espace client (téléphone). */
(function () {
  'use strict';
  var L = window.Liane, E = L.echapper;
  var app = document.getElementById('app');
  var nav = document.getElementById('nav');
  var etat = { cle: '', dossier: null, pieces: [], vue: 'accueil', attente: [] };

  var ICO = {
    pdf: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/></svg>',
    galerie: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 17-5-5-9 8"/></svg>',
    photo: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
    chevron: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="m9 6 6 6-6 6"/></svg>',
    coche: '<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>'
  };

  /* ---------- Clé d'accès ---------- */
  function lireCle() {
    var p = new URLSearchParams(location.search).get('d');
    if (p) { L.ecrireStockage('liane.cle', p); return p; }
    return L.lireStockage('liane.cle');
  }

  function cleDepuisTexte(txt) {
    txt = String(txt || '').trim();
    try {
      var u = new URL(txt);
      var d = u.searchParams.get('d');
      var api = u.searchParams.get('api');
      if (api) L.ecrireStockage('liane.api', api);
      if (d) return d;
    } catch (e) { /* pas une adresse : c'est peut-être la clé seule */ }
    return /^[A-Za-z0-9]{20,}$/.test(txt) ? txt : '';
  }

  function vueSansCle(msg) {
    nav.classList.add('hidden');
    app.innerHTML =
      '<div class="entete"><span class="logo">' + L.LOGO + 'liane</span></div>' +
      '<div class="carte stack">' +
      '<h2>Bienvenue</h2>' +
      '<p class="muted">' + E(msg || 'Pour envoyer vos factures, ouvrez le lien personnel que votre comptable vous a envoyé.') + '</p>' +
      '<label class="champ"><span>Ou collez ce lien ici</span><input class="input" id="lien" placeholder="https://…" autocomplete="off"></label>' +
      '<button class="btn btn-primaire" id="ok" style="width:100%">Continuer</button>' +
      '</div>';
    document.getElementById('ok').onclick = function () {
      var c = cleDepuisTexte(document.getElementById('lien').value);
      if (!c) return L.toast('Ce lien ne semble pas valide.', true);
      L.ecrireStockage('liane.cle', c);
      etat.cle = c;
      demarrer();
    };
  }

  /* ---------- Chargement ---------- */
  async function demarrer() {
    etat.cle = etat.cle || lireCle();
    if (!etat.cle) return vueSansCle();
    if (!L.apiUrl()) return vueSansCle("L'application n'est pas encore reliée au cabinet. Redemandez le lien à votre comptable.");
    try {
      var r = await Promise.all([
        L.appeler('client.moi', { key: etat.cle }),
        L.appeler('client.pieces', { key: etat.cle })
      ]);
      etat.dossier = r[0];
      etat.pieces = r[1];
      nav.classList.remove('hidden');
      afficher();
    } catch (e) {
      if (/invalide|désactivé/.test(e.message)) { L.ecrireStockage('liane.cle', ''); etat.cle = ''; return vueSansCle(e.message); }
      app.innerHTML = '<div class="carte stack"><h2>Oups</h2><p>' + E(e.message) + '</p><button class="btn btn-primaire" onclick="location.reload()">Réessayer</button></div>';
    }
  }

  async function rafraichir() {
    try { etat.pieces = await L.appeler('client.pieces', { key: etat.cle }); afficher(); } catch (e) { /* on garde l'affichage actuel */ }
  }

  function afficher() {
    nav.querySelectorAll('[data-vue]').forEach(function (b) { b.classList.toggle('actif', b.dataset.vue === etat.vue); });
    if (etat.vue === 'documents') return vueDocuments();
    return vueAccueil();
  }

  /* ---------- Vues ---------- */
  function ligne(p) {
    var nom = p.fournisseur || (p.noteClient ? p.noteClient : (/pdf/.test(p.typeMime) ? 'Document PDF' : 'Photo'));
    return '<div class="ligne">' +
      '<div class="avatar">' + E(L.initiales(p.fournisseur || (/pdf/.test(p.typeMime) ? 'PDF' : 'Photo'))) + '</div>' +
      '<div class="grow"><div class="titre">' + E(nom) + '</div>' +
      '<div class="muted small">' + E(L.dateCourte(p.recuLe)) + ' · ' + (/pdf/.test(p.typeMime) ? 'PDF' : 'Photo') + '</div>' +
      (p.commentaire ? '<div class="commentaire">💬 ' + E(p.commentaire) + '</div>' : '') +
      '</div>' +
      '<div class="right">' + (p.ttc ? '<div style="font-weight:700">' + E(L.euros(p.ttc)) + '</div>' : '') + L.pill(p.statut) + '</div>' +
      '</div>';
  }

  function estIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent); }
  function estInstallee() { return window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches; }

  function vueAccueil() {
    var d = etat.dossier;
    var mois = new Date().toISOString().slice(0, 7);
    var duMois = etat.pieces.filter(function (p) { return String(p.recuLe).slice(0, 7) === mois; });
    var traitees = duMois.filter(function (p) { return p.statut === 'validee' || p.statut === 'exportee'; }).length;
    var aCompleter = etat.pieces.filter(function (p) { return p.statut === 'a_completer'; });
    var nomMois = new Date().toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
    var html =
      '<div class="entete"><div class="avatar fonce">' + E(L.initiales(d.nom)) + '</div><div>' +
      (d.contact ? '<div class="bonjour">Bonjour ' + E(d.contact) + '</div>' : '') +
      '<div class="nom">' + E(d.nom) + '</div></div></div>';

    if (estIOS() && !estInstallee() && L.lireStockage('liane.astuce') !== 'vu') {
      html += '<div class="astuce" id="astuce"><b>Astuce :</b> ajoutez Liane à votre écran d\'accueil. Touchez le bouton <b>Partager</b> ' +
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v12M7 8l5-5 5 5M5 12v8h14v-8"/></svg>' +
        ' en bas de Safari, puis <b>« Sur l\'écran d\'accueil »</b>. <button class="btn-lien" id="astuce-ok">Compris</button></div>';
    }

    html +=
      '<div class="mois"><div class="etiquette">' + E(nomMois) + '</div>' +
      '<div class="chiffre">' + duMois.length + ' pièce' + (duMois.length > 1 ? 's' : '') + ' envoyée' + (duMois.length > 1 ? 's' : '') + '</div>' +
      '<div class="sous">' + (duMois.length ? traitees + ' déjà traitée' + (traitees > 1 ? 's' : '') + ' par votre cabinet.' : 'Envoyez vos factures dès que vous les recevez.') + '</div></div>' +
      '<button class="gros-bouton" data-action="photo"><span class="rond">' + ICO.photo + '</span>' +
      '<span class="grow"><span class="titre">Photographier une facture</span><br><span class="sous">Posez-la à plat, bien éclairée</span></span>' + ICO.chevron + '</button>' +
      '<div class="tuiles">' +
      '<button class="tuile" data-action="pdf"><span class="ico">' + ICO.pdf + '</span><span><b>Importer un PDF</b><small>Fichiers, iCloud</small></span></button>' +
      '<button class="tuile" data-action="galerie"><span class="ico">' + ICO.galerie + '</span><span><b>Depuis la galerie</b><small>Plusieurs à la fois</small></span></button>' +
      '</div>';

    if (aCompleter.length) {
      html += '<div class="section-titre"><h2>À compléter</h2></div>';
      aCompleter.forEach(function (p) {
        html += '<div class="a-completer"><div class="grow"><b>' + E(p.fournisseur || 'Pièce du ' + L.dateCourte(p.recuLe)) + '</b>' +
          '<div class="small">' + E(p.commentaire || 'Votre cabinet a une question.') + '</div></div>' +
          '<button class="btn btn-primaire" data-action="photo">Ajouter</button></div>';
      });
    }
    html += '<div class="section-titre"><h2>Derniers envois</h2><button class="btn-lien" data-vue="documents">Historique</button></div>' +
      '<div class="liste">' + (etat.pieces.length ? etat.pieces.slice(0, 5).map(ligne).join('') : '<div class="vide">Aucun envoi pour le moment.</div>') + '</div>';
    app.innerHTML = html;
    var ok = document.getElementById('astuce-ok');
    if (ok) ok.onclick = function () { L.ecrireStockage('liane.astuce', 'vu'); document.getElementById('astuce').remove(); };
  }

  function vueDocuments() {
    app.innerHTML = '<div class="section-titre" style="margin-top:4px"><h2 style="font-size:24px">Mes documents</h2>' +
      '<button class="btn-lien" id="maj">Actualiser</button></div>' +
      '<div class="liste">' + (etat.pieces.length ? etat.pieces.map(ligne).join('') : '<div class="vide">Aucun envoi pour le moment.</div>') + '</div>';
    document.getElementById('maj').onclick = rafraichir;
  }

  function vueApercu() {
    nav.classList.add('hidden');
    var files = etat.attente;
    var f = files[0];
    var html = '<div class="section-titre" style="margin-top:4px"><h2 style="font-size:22px">' +
      (files.length > 1 ? files.length + ' documents à envoyer' : 'Vérifiez avant d\'envoyer') + '</h2></div><div class="apercu">';
    if (/^image\//.test(f.type)) html += '<img id="img-apercu" alt="Aperçu">';
    else html += '<div class="pdf">' + ICO.pdf + '<div style="margin-top:8px;font-weight:600">' + E(f.name) + '</div></div>';
    if (files.length > 1) html += '<div class="muted small" style="margin-top:8px">+ ' + (files.length - 1) + ' autre' + (files.length > 2 ? 's' : '') + '</div>';
    html += '</div>' +
      '<label class="champ" style="margin-bottom:14px"><span>Un mot pour votre comptable (facultatif)</span>' +
      '<input class="input" id="note" maxlength="300" placeholder="ex. repas client, achat matériel…"></label>' +
      '<button class="gros-bouton" id="envoyer" style="justify-content:center"><span class="titre" id="envoyer-txt">Envoyer</span></button>' +
      '<button class="btn" id="annuler" style="width:100%">Annuler</button>';
    app.innerHTML = html;
    if (/^image\//.test(f.type)) {
      var u = URL.createObjectURL(f);
      var img = document.getElementById('img-apercu');
      img.onload = function () { URL.revokeObjectURL(u); };
      img.src = u;
    }
    document.getElementById('annuler').onclick = function () { etat.attente = []; nav.classList.remove('hidden'); afficher(); };
    document.getElementById('envoyer').onclick = envoyer;
  }

  async function envoyer() {
    var btn = document.getElementById('envoyer');
    var txt = document.getElementById('envoyer-txt');
    var note = document.getElementById('note').value;
    btn.disabled = true;
    var files = etat.attente.slice();
    var envoyes = [];
    try {
      for (var i = 0; i < files.length; i++) {
        txt.innerHTML = '<span class="spinner"></span> Envoi ' + (files.length > 1 ? (i + 1) + '/' + files.length : 'en cours…');
        var f = await L.compresserImage(files[i]);
        if (f.size > 14 * 1024 * 1024) throw new Error('« ' + f.name + ' » est trop lourd (15 Mo maximum).');
        var contenu = await L.lireFichierBase64(f);
        var p = await L.appeler('client.envoyer', {
          key: etat.cle, nomFichier: f.name || 'photo.jpg', typeMime: f.type || 'image/jpeg', contenu: contenu, note: note
        });
        envoyes.push(p);
        etat.attente.shift();
      }
      etat.pieces = envoyes.reverse().concat(etat.pieces);
      vueEnvoye(envoyes.length);
    } catch (e) {
      btn.disabled = false;
      txt.textContent = 'Réessayer l\'envoi';
      L.toast(e.message + (envoyes.length ? ' (' + envoyes.length + ' déjà envoyé' + (envoyes.length > 1 ? 's' : '') + ')' : ''), true);
    }
  }

  function vueEnvoye(n) {
    nav.classList.add('hidden');
    app.innerHTML = '<div class="envoye"><div class="coche"><div>' + ICO.coche + '</div></div>' +
      '<h1>C\'est envoyé !</h1><p class="muted">' + (n > 1 ? n + ' documents sont' : 'Votre document est') +
      ' bien arrivé' + (n > 1 ? 's' : '') + ' chez votre comptable.<br>Rien d\'autre à faire.</p>' +
      '<div class="stack" style="margin-top:28px"><button class="gros-bouton" data-action="photo" style="justify-content:center"><span class="titre">Envoyer une autre facture</span></button>' +
      '<button class="btn" id="retour" style="width:100%">Retour à l\'accueil</button></div></div>';
    document.getElementById('retour').onclick = function () { etat.vue = 'accueil'; nav.classList.remove('hidden'); afficher(); };
  }

  /* ---------- Événements ---------- */
  document.addEventListener('click', function (ev) {
    var a = ev.target.closest('[data-action]');
    if (a) {
      var id = { photo: 'in-photo', pdf: 'in-pdf', galerie: 'in-galerie' }[a.dataset.action];
      if (id) document.getElementById(id).click();
      return;
    }
    var v = ev.target.closest('[data-vue]');
    if (v && etat.dossier) { etat.vue = v.dataset.vue; nav.classList.remove('hidden'); afficher(); window.scrollTo(0, 0); }
  });

  ['in-photo', 'in-pdf', 'in-galerie'].forEach(function (id) {
    document.getElementById(id).addEventListener('change', function (ev) {
      var files = Array.prototype.slice.call(ev.target.files || []);
      ev.target.value = '';
      files = files.filter(function (f) { return /^image\//.test(f.type) || /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name); })
        .map(function (f) { return f.type ? f : new File([f], f.name, { type: 'application/pdf' }); });
      if (!files.length) return L.toast('Choisissez une photo ou un PDF.', true);
      etat.attente = files;
      vueApercu();
    });
  });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && etat.dossier && !etat.attente.length) rafraichir();
  });

  demarrer();
})();
