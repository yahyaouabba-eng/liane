/* Liane — accès au serveur (Google Apps Script) et petits utilitaires partagés. */
(function () {
  'use strict';

  function lireStockage(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function ecrireStockage(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* stockage indisponible */ } }

  function apiUrl() {
    var p = new URLSearchParams(location.search).get('api');
    if (p) ecrireStockage('liane.api', p);
    return (window.LIANE_CONFIG && window.LIANE_CONFIG.apiUrl) || p || lireStockage('liane.api');
  }

  async function appeler(action, params) {
    var url = apiUrl();
    if (!url) throw new Error('Adresse du serveur non configurée');
    var body = Object.assign({ action: action }, params || {});
    var res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // évite la vérification CORS préalable
        body: JSON.stringify(body),
        redirect: 'follow'
      });
    } catch (e) {
      throw new Error('Connexion impossible. Vérifiez votre réseau puis réessayez.');
    }
    var txt = await res.text();
    var out;
    try { out = JSON.parse(txt); } catch (e) { throw new Error('Réponse inattendue du serveur'); }
    if (!out.ok && out.error === 'Action inconnue') {
      throw new Error('Le serveur Google doit être mis à jour : recollez Code.gs puis Déployer › Gérer les déploiements › Nouvelle version (voir INSTALLATION.md).');
    }
    if (!out.ok) throw new Error(out.error || 'Erreur');
    return out.data;
  }

  function lireFichierBase64(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result).split(',')[1] || ''); };
      r.onerror = function () { reject(new Error('Lecture du fichier impossible')); };
      r.readAsDataURL(blob);
    });
  }

  /** Réduit une photo (max 2000 px, JPEG) pour un envoi rapide. */
  function compresserImage(file) {
    return new Promise(function (resolve) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return resolve(file);
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var max = 2000, w = img.naturalWidth, h = img.naturalHeight;
        var k = Math.min(1, max / Math.max(w, h));
        if (k === 1 && file.size < 1.5e6) { URL.revokeObjectURL(url); return resolve(file); }
        var c = document.createElement('canvas');
        c.width = Math.round(w * k); c.height = Math.round(h * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(function (b) {
          URL.revokeObjectURL(url);
          resolve(b && b.size < file.size ? new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file);
        }, 'image/jpeg', 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });
  }

  function echapper(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function euros(n) {
    if (n === '' || n === null || n === undefined || isNaN(Number(n))) return '';
    return Number(n).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  }

  function dateCourte(iso) {
    if (!iso) return '';
    var d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
    if (isNaN(d)) return iso;
    var auj = new Date();
    if (d.toDateString() === auj.toDateString()) return "Aujourd'hui " + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: d.getFullYear() === auj.getFullYear() ? undefined : 'numeric' });
  }

  function initiales(s) {
    return String(s || '?').trim().split(/\s+/).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase();
  }

  var toastTimer;
  function toast(msg, erreur) {
    var t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
    t.className = 'toast' + (erreur ? ' erreur' : '');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.add('hidden'); }, erreur ? 6000 : 3000);
  }

  var STATUTS_CLIENT = { recue: 'En cours', a_completer: 'À compléter', validee: 'Traitée', exportee: 'Traitée', rejetee: 'Refusée' };
  var STATUTS_CABINET = { recue: 'À contrôler', a_completer: 'Précision demandée', validee: 'Validée', exportee: 'Exportée', rejetee: 'Rejetée' };

  function pill(statut, cabinet) {
    var lib = (cabinet ? STATUTS_CABINET : STATUTS_CLIENT)[statut] || statut;
    return '<span class="pill pill-' + echapper(statut) + '">' + echapper(lib) + '</span>';
  }

  var LOGO = '<svg viewBox="0 0 30 22" aria-hidden="true"><circle cx="10" cy="11" r="8" fill="none" stroke="#5fb3ad" stroke-width="4"/><circle cx="19" cy="11" r="8" fill="none" stroke="#ff8a5b" stroke-width="4"/></svg>';

  window.Liane = {
    appeler: appeler, apiUrl: apiUrl, lireStockage: lireStockage, ecrireStockage: ecrireStockage,
    lireFichierBase64: lireFichierBase64, compresserImage: compresserImage, echapper: echapper,
    euros: euros, dateCourte: dateCourte, initiales: initiales, toast: toast, pill: pill, LOGO: LOGO
  };
})();
