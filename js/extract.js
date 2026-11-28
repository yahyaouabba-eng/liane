/* Liane — lecture des factures à partir du texte (PDF ou OCR), sans IA externe.
 * Règles simples et explicables : mots-clés, formats de montants et de dates français. */
(function (root) {
  'use strict';

  var MOIS = { janvier: 1, fevrier: 2, février: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7,
    aout: 8, août: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12, décembre: 12,
    janv: 1, fevr: 2, févr: 2, avr: 4, juil: 7, sept: 9, oct: 10, nov: 11, dec: 12, déc: 12 };

  // Montant : 1 250,00 / 1.250,00 / 1250.00 / 412,80 € / -12,50
  var AMOUNT_RE = /-?\d{1,3}(?:[   .]\d{3})*(?:[.,]\d{2})(?!\d)|-?\d+(?:[.,]\d{2})(?!\d)/g;

  function parseAmount(s) {
    if (s === null || s === undefined || s === '') return null;
    s = String(s).replace(/[€\s  ]/g, '');
    if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else if (/\.\d{1,2}$/.test(s)) s = s.replace(/,/g, '');
    else s = s.replace(/[.,]/g, '');
    var n = parseFloat(s);
    return isNaN(n) ? null : Math.round(n * 100) / 100;
  }

  function amountsIn(line) {
    var m = String(line).replace(/\d{1,2}[.,]?\d?\s?%/g, ' ').match(AMOUNT_RE) || [];
    return m.map(parseAmount).filter(function (x) { return x !== null; });
  }

  function norm(s) {
    return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  }

  /** Montant situé sur la ligne du mot-clé (ou la suivante si la ligne n'en a pas). */
  function amountAfter(lines, re, avoid) {
    var found = null;
    for (var i = 0; i < lines.length; i++) {
      var l = norm(lines[i]);
      if (!re.test(l) || (avoid && avoid.test(l))) continue;
      var after = lines[i].slice(l.search(re));
      var a = amountsIn(after);
      if (!a.length && lines[i + 1]) a = amountsIn(lines[i + 1]);
      if (a.length) found = a[a.length - 1]; // on garde la dernière occurrence (souvent le total final)
    }
    return found;
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function validDate(d, m, y) {
    if (y < 100) y += 2000;
    if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
    return y + '-' + pad(m) + '-' + pad(d);
  }

  function datesIn(text) {
    var out = [];
    var re1 = /\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})\b/g, m;
    while ((m = re1.exec(text))) {
      var v = validDate(+m[1], +m[2], +m[3]);
      if (v) out.push({ iso: v, index: m.index });
    }
    var re2 = /\b(\d{1,2})(?:er)?\s+([a-zéûè]{3,9})\.?\s+(\d{4})\b/gi;
    while ((m = re2.exec(text))) {
      var mo = MOIS[m[2].toLowerCase()];
      if (mo) { var v2 = validDate(+m[1], mo, +m[3]); if (v2) out.push({ iso: v2, index: m.index }); }
    }
    var re3 = /\b(20\d{2})-(\d{2})-(\d{2})\b/g;
    while ((m = re3.exec(text))) {
      var v3 = validDate(+m[3], +m[2], +m[1]);
      if (v3) out.push({ iso: v3, index: m.index });
    }
    return out.sort(function (a, b) { return a.index - b.index; });
  }

  function findDate(text) {
    var all = datesIn(text);
    if (!all.length) return '';
    var n = norm(text);
    var re = /date\s*(de\s*(la\s*)?facture|d'emission|d.emission|de\s*facturation)?\s*[:\-]?|facture\s+du|emise?\s+le|le\s*:/g, m, best = null;
    while ((m = re.exec(n))) {
      if (/echeance/.test(n.slice(Math.max(0, m.index - 15), m.index + 20))) continue;
      for (var i = 0; i < all.length; i++) {
        if (all[i].index >= m.index && all[i].index - m.index < 60) { best = all[i]; break; }
      }
      if (best) break;
    }
    return (best || all[0]).iso;
  }

  function findNumber(text) {
    var re = /(?:facture|invoice|fact\.?)\s*(?:n[°o]\.?|num[ée]ro|no\.?|#)?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-\/_.]{2,24})/gi, m;
    while ((m = re.exec(text))) {
      var v = m[1].replace(/[.\-\/_]+$/, '');
      if (/\d/.test(v) && !/^\d{1,2}[\/.]\d{1,2}[\/.]\d{2,4}$/.test(v)) return v;
    }
    var m2 = /\bn[°o]\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-\/_]{3,24})/i.exec(text);
    return m2 && /\d/.test(m2[1]) ? m2[1] : '';
  }

  function findSiret(text) {
    var m = /siret\s*[:n°]*\s*(\d{3}\s?\d{3}\s?\d{3}\s?\d{5})/i.exec(text) ||
      /\b(\d{3}\s?\d{3}\s?\d{3}\s?\d{5})\b/.exec(text);
    if (m) return m[1].replace(/\s/g, '');
    var s = /siren\s*[:n°]*\s*(\d{3}\s?\d{3}\s?\d{3})/i.exec(text);
    return s ? s[1].replace(/\s/g, '') : '';
  }

  function findRate(text) {
    var n = norm(text);
    var m = /(?:tva|t\.v\.a\.?)[^\n%]{0,25}?(20|10|5[.,]5|2[.,]1|8[.,]5)\s*%/.exec(n) ||
      /(20|10|5[.,]5|2[.,]1|8[.,]5)\s*%[^\n]{0,15}tva/.exec(n);
    return m ? parseFloat(m[1].replace(',', '.')) : null;
  }

  function findSupplier(lines, regles) {
    var full = norm(lines.join('\n'));
    for (var i = 0; i < (regles || []).length; i++) {
      var motif = norm(regles[i].motif || '').trim();
      // mot entier uniquement : « metro » ne doit pas reconnaître « métropole »
      var re = new RegExp('(^|[^a-z0-9])' + motif.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z0-9])');
      if (motif.length >= 2 && re.test(full)) return { nom: regles[i].fournisseur || regles[i].motif, regle: regles[i] };
    }
    var skip = /^(facture|invoice|devis|avoir|date|page|client|adresse|tel|t[ée]l[ée]phone|www\.|http|e-?mail|n[°o]|ticket|duplicata|original)/i;
    for (var j = 0; j < Math.min(lines.length, 12); j++) {
      var l = lines[j].trim();
      if (l.length < 3 || l.length > 60 || skip.test(l) || !/[a-zA-Z]{3}/.test(l) || /\d{2}[\/.]\d{2}/.test(l)) continue;
      return { nom: l.replace(/\s{2,}/g, ' '), regle: null };
    }
    return { nom: '', regle: null };
  }

  function r2(n) { return Math.round(n * 100) / 100; }

  /**
   * Analyse le texte d'une facture.
   * @param {string} text  texte brut (PDF ou OCR)
   * @param {Array} regles règles fournisseurs du dossier ({motif, fournisseur, taux, ...})
   */
  function analyser(text, regles, options) {
    options = options || {};
    text = String(text || '').replace(/\r/g, '');
    var lines = text.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    var sup = findSupplier(lines, regles);
    var ttc = amountAfter(lines, /(total\s*ttc|montant\s*ttc|net\s*a\s*payer|total\s*a\s*payer|montant\s*a\s*payer|total\s*t\.t\.c|ttc|total\s*(eur|€)?\s*$)/, /hors|ht\b.*ttc.*tva/);
    var ht = amountAfter(lines, /(total\s*h\.?t\.?\b|montant\s*h\.?t\.?\b|total\s*hors\s*tax|base\s*h\.?t|sous[\s-]total\s*h?t?)/);
    var tva = amountAfter(lines, /(total\s*tva|montant\s*tva|tva\s*\d|t\.v\.a|\btva\b)/, /(intra|n°\s*tva|numero\s*tva|tva\s*:\s*fr|fr\s?\d{2}\s?\d{9}|non\s*applicable|exon|tva\s*n)/);
    if (ttc === null) ttc = amountAfter(lines, /\btotal\b/, /(h\.?t\.?\b|hors|tva|t\.v\.a|sous)/);
    var taux = findRate(text);
    if (taux === null && sup.regle && sup.regle.taux) taux = parseFloat(String(sup.regle.taux).replace(',', '.'));
    if (/tva\s*non\s*applicable|293\s*b/i.test(text)) { taux = 0; tva = 0; }
    // Dossier sans TVA récupérable (franchise en base) ou règle à 0 % : la charge est le TTC.
    var sansTva = options.sansTva || (sup.regle && sup.regle.taux !== undefined && sup.regle.taux !== '' && Number(String(sup.regle.taux).replace(',', '.')) === 0);
    if (sansTva) {
      if (ttc === null) ttc = amountAfter(lines, /\btotal\b/, /(h\.?t\.?\b|hors|tva|t\.v\.a|sous)/);
      if (ttc === null && ht !== null) ttc = r2(ht + (tva || 0));
      if (ttc !== null) { ht = ttc; tva = 0; taux = 0; }
    }

    if (ttc === null && ht !== null && tva !== null) ttc = r2(ht + tva);
    if (ttc !== null && ht !== null && (tva === null || Math.abs(ht + tva - ttc) > 0.02)) tva = r2(ttc - ht);
    if (ttc !== null && tva !== null && ht === null) ht = r2(ttc - tva);
    if (ttc !== null && ht === null && tva === null && taux !== null) {
      ht = r2(ttc / (1 + taux / 100)); tva = r2(ttc - ht);
    }
    if (ht === null && ttc === null && tva === null) {
      // Ticket sans mots-clés : on prend le plus grand montant comme TTC.
      var all = [];
      lines.forEach(function (l) { all = all.concat(amountsIn(l)); });
      if (all.length) ttc = Math.max.apply(null, all);
    }
    if (taux === null && ht && tva) {
      var t = tva / ht * 100;
      [20, 10, 5.5, 2.1].forEach(function (c) { if (Math.abs(t - c) < 0.3) taux = c; });
    }

    return {
      fournisseur: sup.nom,
      regle: sup.regle,
      siret: findSiret(text),
      numero: findNumber(text),
      dateFacture: findDate(text),
      ht: ht, tva: tva, ttc: ttc, taux: taux
    };
  }

  var api = { analyser: analyser, parseAmount: parseAmount, amountsIn: amountsIn, findDate: findDate, norm: norm };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LianeExtract = api;
})(this);
