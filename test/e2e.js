const { chromium, devices } = require('playwright');
const assert = require('assert'); const fs = require('fs'); const path = require('path');
const { start } = require('./server');
const OUT = process.env.OUT || '/tmp/claude-0/shots'; fs.mkdirSync(OUT, { recursive: true });
const FACTURE = (fourn, num, ht, tva, ttc, taux) => `<html><body style="font-family:Arial;padding:40px;font-size:15px">
<h2>${fourn}</h2><div>12 av. de la Gare 66000 Perpignan</div><div>SIRET 501 234 567 00018</div>
<h3>FACTURE N° ${num}</h3><div>Date : 14/11/2026</div><div>Échéance : 14/12/2026</div><br>
<table style="width:100%"><tr><td>Farine T65 bio — 25 kg × 8</td><td style="text-align:right">248,00</td></tr></table><br>
<div style="text-align:right">Total HT ${ht} €<br>TVA ${taux} % ${tva} €<br><b>Total TTC ${ttc} €</b></div></body></html>`;
(async () => {
  const { srv, g, adminKey } = await start(8089);
  const base = 'http://localhost:8089/';
  const b = await chromium.launch();
  const errors = [];
  // Fichiers de test
  const tmp = await b.newPage();
  await tmp.setContent(FACTURE('Moulins Bernard', 'FA-2026-1187', '391,28', '21,52', '412,80', '5,5'));
  const pdfPath = path.join(OUT, 'facture.pdf'); await tmp.pdf({ path: pdfPath, format: 'A4' });
  await tmp.setViewportSize({ width: 800, height: 700 });
  await tmp.setContent(FACTURE('Garage Durand', 'G-778', '100,00', '20,00', '120,00', '20'));
  const pngPath = path.join(OUT, 'photo.png'); await tmp.screenshot({ path: pngPath });
  await tmp.close();

  // 1. Cabinet : connexion + création du dossier
  const ctxA = await b.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  const A = await ctxA.newPage(); A.on('pageerror', e => errors.push('A ' + e.message));
  await ctxA.grantPermissions(['clipboard-read', 'clipboard-write']);
  await A.goto(base + 'cabinet.html?api=' + encodeURIComponent(base + 'api'));
  await A.fill('#cle', 'mauvaise'); await A.click('#go');
  await A.waitForSelector('.alerte'); assert((await A.textContent('.alerte')).includes('incorrecte'));
  await A.fill('#cle', adminKey); await A.click('#go');
  await A.waitForSelector('text=Tableau de bord');
  await A.click('a[href="#/dossiers"]'); await A.waitForSelector('#nouveau');
  await A.fill('#nom', 'Boulangerie Ami'); await A.fill('#contact', 'Karim'); await A.click('#nouveau button');
  await A.waitForSelector('#lien-txt'); await A.waitForSelector('#qr svg');
  const lien = (await A.textContent('#lien-txt')).trim();
  await A.screenshot({ path: OUT + '/a1-dossier.png' });

  // 2. Client sur iPhone
  const ctxC = await b.newContext({ ...devices['iPhone 13'] });
  const C = await ctxC.newPage(); C.on('pageerror', e => errors.push('C ' + e.message));
  await C.goto(lien);
  await C.waitForSelector('text=Bonjour Karim');
  await C.screenshot({ path: OUT + '/c1-accueil.png' });
  await C.setInputFiles('#in-pdf', pdfPath);
  await C.waitForSelector('#envoyer'); await C.fill('#note', 'farine novembre');
  await C.screenshot({ path: OUT + '/c2-apercu.png' });
  await C.click('#envoyer'); await C.waitForSelector("text=C'est envoyé");
  await C.screenshot({ path: OUT + '/c3-envoye.png' });
  await C.click('#retour');
  await C.setInputFiles('#in-galerie', pngPath); await C.click('#envoyer'); await C.waitForSelector("text=C'est envoyé");
  await C.click('#retour');
  // Stockage Drive : Liane / Boulangerie Ami / AAAA-MM
  const fnames = Object.values(g.folders).map(f => f.name);
  assert(fnames.includes('Boulangerie Ami') && fnames.some(n => /^\d{4}-\d{2}$/.test(n)), fnames);

  // 3. Contrôle au cabinet
  await A.goto(base + 'cabinet.html#/controle'); await A.waitForSelector('tr.clic');
  assert.strictEqual(await A.locator('tr.clic').count(), 2);
  await A.locator('tr.clic').first().click();
  await A.waitForFunction(() => document.getElementById('ttc') && document.getElementById('ttc').value !== '', null, { timeout: 30000 });
  assert.strictEqual(await A.inputValue('#ttc'), '412,80'); assert.strictEqual(await A.inputValue('#ht'), '391,28');
  assert.strictEqual(await A.inputValue('#fournisseur'), 'Moulins Bernard');
  assert.strictEqual(await A.inputValue('#dateFacture'), '2026-11-14');
  await A.fill('#compteCharge', '601100'); await A.dispatchEvent('#compteCharge', 'input');
  await A.screenshot({ path: OUT + '/a2-controle.png' });
  const url1 = A.url();
  await A.click('#valider');
  await A.waitForSelector('text=Drive : 2026-11 / Facture FA-2026-1187 - Moulins Bernard.pdf');
  await A.waitForFunction((u) => location.href !== u, url1);
  await A.waitForSelector('#ocr-etat');
  // pièce suivante : photo → OCR local
  await A.waitForFunction(() => document.getElementById('ocr-etat') && /Lu par|impossible/.test(document.getElementById('ocr-etat').textContent), null, { timeout: 120000 });
  console.log('OCR état:', await A.textContent('#ocr-etat'), '| fournisseur:', await A.inputValue('#fournisseur'), '| ttc:', await A.inputValue('#ttc'), '| ht:', await A.inputValue('#ht'));
  await A.screenshot({ path: OUT + '/a3-ocr.png' });
  await A.fill('#commentaire', 'Merci, peux-tu renvoyer la page 2 ?');
  await A.click('#demander'); await A.waitForSelector('text=Pièces');

  // 4. Règle mémorisée
  const regles = g.call({ action: 'admin.regles', adminKey }).data;
  assert.strictEqual(regles[0].compteCharge, '601100');

  // 5. Export
  await A.goto(base + 'cabinet.html#/export'); await A.waitForSelector('#x-go');
  await A.screenshot({ path: OUT + '/a4-export.png' });
  const [dl] = await Promise.all([A.waitForEvent('download'), A.click('#x-go')]);
  const csv = fs.readFileSync(await dl.path(), 'latin1');
  console.log(csv);
  assert(csv.startsWith('14/11/2026;FA-2026-1187;601100;Moulins Bernard FA-2026-1187;391,28;\r\n'), csv);
  assert(csv.includes('14/11/2026;FA-2026-1187;401000;Moulins Bernard FA-2026-1187;;412,80\r\n'));

  // 6. Le client voit les statuts
  await C.reload(); await C.waitForSelector('text=Bonjour Karim');
  await C.waitForSelector('text=À compléter'); await C.waitForSelector('text=Traitée');
  await C.screenshot({ path: OUT + '/c4-statuts.png', fullPage: true });
  await A.goto(base + 'cabinet.html#/tableau'); await A.waitForSelector('text=Boulangerie Ami');
  await A.screenshot({ path: OUT + '/a5-tableau.png' });
  // 7. Import de règles + suppression d'un dossier
  const dId = g.call({ action: 'admin.dossiers', adminKey }).data[0].id;
  const csvRegles = path.join(OUT, 'regles.csv');
  fs.writeFileSync(csvRegles, '\ufeffMot-clé;Fournisseur;Compte charge;Compte TVA;Compte fournisseur;Taux TVA\nMAKRO;Makro;607000;445660;401MAKRO;7\n7-ELEVEN;7-Eleven;606300;445660;401SEVEN;7%\n');
  await A.goto(base + 'cabinet.html#/dossier/' + dId); await A.waitForSelector('#import-regles');
  A.once('dialog', d => d.accept());
  await A.setInputFiles('#import-fichier', csvRegles);
  await A.waitForSelector('input[value="401SEVEN"]');
  const rg = g.call({ action: 'admin.regles', adminKey, dossierId: dId }).data;
  assert.strictEqual(rg.length, 3, JSON.stringify(rg)); assert.strictEqual(rg.find(r => r.motif === '7-ELEVEN').taux, '7');
  await A.screenshot({ path: OUT + '/a6-dossier.png', fullPage: true });
  A.once('dialog', d => d.accept('boulangerie ami'));
  await A.click('#supprimer-dossier');
  await A.waitForSelector('text=Aucun dossier pour l');
  assert.strictEqual(g.call({ action: 'admin.dossiers', adminKey }).data.length, 0);
  console.log('errors:', errors);
  assert.strictEqual(errors.length, 0);
  console.log('E2E OK');
  await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
