/* Liane — lecture du texte d'une pièce, entièrement dans le navigateur du cabinet.
 * PDF : texte natif via pdf.js ; photo ou PDF scanné : OCR via Tesseract.js (modèle français).
 * Aucune donnée n'est envoyée à un service tiers. */
(function () {
  'use strict';
  // Bibliothèques hébergées avec l'app (dossier vendor/) : rien n'est demandé à un service tiers.
  function abs(p) { return new URL(p, location.href).href; }
  var PDFJS = abs('vendor/pdfjs/pdf.min.js');               // pdf.js 3.11.174
  var PDFJS_WORKER = abs('vendor/pdfjs/pdf.worker.min.js');
  var TESSERACT = abs('vendor/tesseract/tesseract.min.js'); // tesseract.js 5.1.1

  var charges = {};
  function charger(src) {
    if (!charges[src]) {
      charges[src] = new Promise(function (ok, ko) {
        var s = document.createElement('script');
        s.src = src; s.onload = ok;
        s.onerror = function () { delete charges[src]; ko(new Error('Impossible de charger le module de lecture (réseau ?)')); };
        document.head.appendChild(s);
      });
    }
    return charges[src];
  }

  async function pdfjs() {
    await charger(PDFJS);
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    return window.pdfjsLib;
  }

  /** Texte natif d'un PDF, ligne par ligne. */
  async function textePdf(bytes) {
    var lib = await pdfjs();
    var doc = await lib.getDocument({ data: bytes }).promise;
    var out = [];
    for (var p = 1; p <= Math.min(doc.numPages, 5); p++) {
      var page = await doc.getPage(p);
      var tc = await page.getTextContent();
      var lignes = {};
      tc.items.forEach(function (it) {
        var y = Math.round(it.transform[5] / 3) * 3;
        (lignes[y] = lignes[y] || []).push({ x: it.transform[4], s: it.str });
      });
      Object.keys(lignes).map(Number).sort(function (a, b) { return b - a; }).forEach(function (y) {
        out.push(lignes[y].sort(function (a, b) { return a.x - b.x; }).map(function (i) { return i.s; }).join(' ').replace(/\s+/g, ' ').trim());
      });
    }
    return { texte: out.filter(Boolean).join('\n'), doc: doc };
  }

  async function imagePdf(doc) {
    var page = await doc.getPage(1);
    var vp = page.getViewport({ scale: 2.2 });
    var c = document.createElement('canvas');
    c.width = vp.width; c.height = vp.height;
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    return c;
  }

  async function ocr(image, progression) {
    await charger(TESSERACT);
    var r = await window.Tesseract.recognize(image, 'fra', {
      workerPath: abs('vendor/tesseract/worker.min.js'),
      corePath: abs('vendor/tesseract/core'),
      langPath: abs('vendor/tesseract/lang'),
      logger: function (m) { if (progression && m.status === 'recognizing text') progression(Math.round(m.progress * 100)); }
    });
    return r.data.text || '';
  }

  /**
   * @param {Blob} blob   le fichier de la pièce
   * @param {Function} progression  appelée avec un message d'état
   * @returns {Promise<{texte: string, methode: string}>}
   */
  async function lire(blob, progression) {
    progression = progression || function () {};
    if (/pdf/.test(blob.type)) {
      progression('Lecture du PDF…');
      var bytes = new Uint8Array(await blob.arrayBuffer());
      var r = await textePdf(bytes);
      if (r.texte.replace(/\s/g, '').length > 40) return { texte: r.texte, methode: 'PDF' };
      progression('PDF scanné : lecture optique…');
      var canvas = await imagePdf(r.doc);
      return { texte: await ocr(canvas, function (p) { progression('Lecture optique ' + p + ' %'); }), methode: 'OCR' };
    }
    progression('Lecture optique…');
    return { texte: await ocr(blob, function (p) { progression('Lecture optique ' + p + ' %'); }), methode: 'OCR' };
  }

  window.LianeLecture = { lire: lire };
})();
