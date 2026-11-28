const assert = require('assert');
const X = require('../js/extract.js');
const t1 = `Moulins Bernard
12 av. de la Gare 66000 Perpignan
SIRET 501 234 567 00018
FACTURE N° FA-2026-1187
Date : 14/11/2026   Échéance : 14/12/2026
Farine T65 bio 248,00
Total HT 391,28 €
TVA 5,5 % 21,52 €
Total TTC 412,80 €
TVA intracom FR45 501234567`;
let r = X.analyser(t1, []);
assert.deepStrictEqual([r.fournisseur, r.siret, r.numero, r.dateFacture, r.ht, r.tva, r.ttc, r.taux],
  ['Moulins Bernard', '50123456700018', 'FA-2026-1187', '2026-11-14', 391.28, 21.52, 412.8, 5.5], JSON.stringify(r));
const t2 = `EDF ENTREPRISES
Facture du 3 novembre 2026
Numéro de facture : 10457882113
Montant HT 155,33
Montant TVA (20%) 31,07
Montant TTC 186,40`;
r = X.analyser(t2, [{ motif: 'edf', fournisseur: 'EDF Entreprises', compteCharge: '606100' }]);
assert.deepStrictEqual([r.fournisseur, r.numero, r.dateFacture, r.ht, r.tva, r.ttc, r.taux, !!r.regle],
  ['EDF Entreprises', '10457882113', '2026-11-03', 155.33, 31.07, 186.4, 20, true], JSON.stringify(r));
const t3 = `CARREFOUR MARKET
28/11/26 12:31
PAIN 1,20
LAIT 2 x 1,05
TOTAL 1 250,40
CB 1 250,40`;
r = X.analyser(t3, []);
assert.strictEqual(r.ttc, 1250.4, JSON.stringify(r)); assert.strictEqual(r.dateFacture, '2026-11-28');
const t4 = `Jean Dupont graphiste
Facture n° 2026-12
Total 800,00 €
TVA non applicable, art. 293 B du CGI`;
r = X.analyser(t4, []);
assert.deepStrictEqual([r.fournisseur, r.ttc, r.tva, r.ht], ['Jean Dupont graphiste', 800, 0, 800], JSON.stringify(r));
const metro = [{ motif: 'METRO', fournisseur: 'Metro', compteCharge: '60700000', taux: '0' }];
r = X.analyser('Carrefour\nAvenue de la Métropole\nTotal TTC 12,00', metro);
assert.strictEqual(r.regle, null, 'word boundary');
r = X.analyser('METRO Cash & Carry\nTotal HT 100,00\nTVA 5,5 % 5,50\nTotal TTC 105,50', metro);
assert.deepStrictEqual([r.fournisseur, r.ht, r.tva, r.ttc], ['Metro', 105.5, 0, 105.5], JSON.stringify(r));
r = X.analyser('Leclerc\nTotal HT 100,00\nTVA 20 % 20,00\nTotal TTC 120,00', [], { sansTva: true });
assert.deepStrictEqual([r.ht, r.tva, r.ttc], [120, 0, 120]);
r = X.analyser('H-DISTRIB SAS\nTotal 50,00', [{ motif: 'DISTRIB', fournisseur: 'H-Distrib' }]);
assert.strictEqual(r.fournisseur, 'H-Distrib');
console.log('extract OK');
