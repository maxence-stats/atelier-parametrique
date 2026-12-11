// Export Excel mis en page (.xlsx) : s'ouvre tel quel dans Excel et Google Sheets (Fichier › Importer).
// Onglets : Fiche de débit (groupée par matériau) · Récap matières · Chants · Quincaillerie.
import { CHANTS } from '../data/materiaux.js';
import { totaux } from '../model/debit.js';
import { chargerScript } from '../model/dessin.js';

// Bibliothèque embarquée (lib/exceljs.min.js, déjà dans Atelier.html) ; Internet seulement en dernier recours.
const URLS_EXCELJS = ['lib/exceljs.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js'];
let chargement;
function chargerExcelJS() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  chargement ||= chargerScript(URLS_EXCELJS, 'ExcelJS').catch(() => { chargement = null; throw new Error('Impossible de charger ExcelJS (dossier lib/ absent ?)'); });
  return chargement;
}

const C = { encre: 'FF24221F', accent: 'FFB5652D', doux: 'FFF3E3D6', gris: 'FFF3F1ED', ligne: 'FFD8D4CD', blanc: 'FFFFFFFF' };
const bord = { style: 'thin', color: { argb: C.ligne } };
const bords = { top: bord, left: bord, bottom: bord, right: bord };
const remplir = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });

function enTeteFeuille(ws, titre, cartouche, nbCol, infos) {
  ws.mergeCells(1, 1, 1, nbCol);
  const t = ws.getCell(1, 1);
  t.value = titre;
  t.font = { name: 'Arial', size: 18, bold: true, color: { argb: C.accent } };
  ws.getRow(1).height = 30;
  const lignes = [
    ['Projet', cartouche.projet, 'Plan n°', `${cartouche.numero} ind. ${cartouche.indice}`],
    ['Client', cartouche.client || '—', 'Date', cartouche.date],
    ['Société', cartouche.societe, 'Dessiné par', cartouche.dessine],
    ...(infos || []),
  ];
  lignes.forEach((l, i) => {
    const r = ws.getRow(2 + i);
    r.getCell(1).value = l[0]; r.getCell(2).value = l[1];
    r.getCell(4).value = l[2]; r.getCell(5).value = l[3];
    for (const c of [1, 4]) r.getCell(c).font = { name: 'Arial', size: 9, color: { argb: 'FF6D685F' } };
    for (const c of [2, 5]) r.getCell(c).font = { name: 'Arial', size: 10, bold: true };
  });
  return 2 + lignes.length + 1;
}

function styleEntete(row) {
  row.height = 30;
  row.eachCell((c) => {
    c.font = { name: 'Arial', size: 9, bold: true, color: { argb: C.blanc } };
    c.fill = remplir(C.encre);
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    c.border = bords;
  });
}

function miseEnPageImpression(ws, ligneEntete) {
  ws.pageSetup = { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }, printTitlesRow: `${ligneEntete}:${ligneEntete}` };
  ws.headerFooter.oddFooter = '&L&8Atelier Paramétrique&R&8Page &P / &N';
}

export async function exporterExcel({ lignes, quinc, cartouche, nomFichier }) {
  const ExcelJS = await chargerExcelJS();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Atelier Paramétrique';
  wb.created = new Date();
  const t = totaux(lignes, quinc);

  // ---------- Onglet 1 : fiche de débit
  const ws = wb.addWorksheet('Fiche de débit', { properties: { tabColor: { argb: C.accent } } });
  const cols = [
    ['Repère', 9], ['Meuble', 24], ['Désignation', 20], ['Qté', 6], ['Long. finie\n(fil)', 11], ['Larg. finie', 11], ['Ép.', 6],
    ['Fil\nimposé', 7], ['Chant\nL1', 7], ['Chant\nL2', 7], ['Chant\nl1', 7], ['Chant\nl2', 7], ['Long.\ndébit', 10], ['Larg.\ndébit', 10],
    ['Surface\nm²', 9], ['Poids\nkg', 9], ['Usinages', 48], ['Débité\n✓', 8],
  ];
  ws.columns = cols.map(([, w]) => ({ width: w }));
  let r = enTeteFeuille(ws, 'FICHE DE DÉBIT', cartouche, cols.length, [
    ['Pièces', t.pieces, 'Poids total', `${t.poidsTotal.toFixed(1).replace('.', ',')} kg`],
  ]);
  const legende = ws.getRow(r - 1);
  legende.getCell(7).value = 'Chants : épaisseur en mm · L1/L2 le long du fil, l1/l2 en travers · cote de débit = cote finie − chants';
  legende.getCell(7).font = { name: 'Arial', size: 8, italic: true, color: { argb: 'FF6D685F' } };
  const ligneEntete = r;
  const head = ws.getRow(r);
  cols.forEach(([n], i) => (head.getCell(i + 1).value = n));
  styleEntete(head);
  ws.views = [{ state: 'frozen', ySplit: r, xSplit: 3 }];
  r++;

  const groupes = {};
  for (const l of lignes) (groupes[`${l.materiau} — ${l.ep} mm`] ||= []).push(l);
  const sousTotaux = [];
  for (const [nom, ls] of Object.entries(groupes)) {
    ws.mergeCells(r, 1, r, cols.length);
    const g = ws.getCell(r, 1);
    const f = ls[0].format;
    g.value = `${nom}${f ? `   ·   format brut ${f[0]} × ${f[1]}` : ''}`;
    g.font = { name: 'Arial', size: 10, bold: true, color: { argb: C.encre } };
    g.fill = remplir(C.doux);
    ws.getRow(r).height = 20;
    r++;
    const debut = r;
    for (const l of ls) {
      const row = ws.getRow(r);
      const ch = (c) => (c ? CHANTS[c].ep : '');
      row.values = [l.repere, l.meuble, l.nom, l.qte, l.longueur, l.largeur, l.ep, l.fil ? 'Oui' : '',
        ch(l.chants.L1), ch(l.chants.L2), ch(l.chants.l1), ch(l.chants.l2), l.longueurDebit, l.largeurDebit,
        { formula: `E${r}*F${r}*D${r}/1000000`, result: l.surface }, Math.round(l.poids * 100) / 100, l.usinages.join(' · '), '☐'];
      row.eachCell({ includeEmpty: true }, (c, i) => {
        if (i > cols.length) return;
        c.font = { name: 'Arial', size: 9, bold: i === 1 };
        c.border = bords;
        c.alignment = { vertical: 'middle', horizontal: i === 2 || i === 3 || i === 17 ? 'left' : 'center', wrapText: i === 17 };
      });
      row.getCell(15).numFmt = '0.000';
      row.getCell(16).numFmt = '0.00';
      row.getCell(13).numFmt = row.getCell(14).numFmt = '0.0';
      if ((r - debut) % 2) row.eachCell((c) => (c.fill = remplir('FFFAF9F7')));
      r++;
    }
    const st = ws.getRow(r);
    st.getCell(3).value = 'Sous-total';
    st.getCell(4).value = { formula: `SUM(D${debut}:D${r - 1})` };
    st.getCell(15).value = { formula: `SUM(O${debut}:O${r - 1})` };
    st.getCell(16).value = { formula: `SUM(P${debut}:P${r - 1})` };
    st.getCell(15).numFmt = '0.000'; st.getCell(16).numFmt = '0.00';
    for (const i of [3, 4, 15, 16]) { st.getCell(i).font = { name: 'Arial', size: 9, bold: true }; st.getCell(i).alignment = { horizontal: 'center' }; }
    sousTotaux.push(r);
    r += 2;
  }
  const tot = ws.getRow(r);
  tot.getCell(3).value = 'TOTAL PANNEAUX';
  tot.getCell(4).value = { formula: sousTotaux.map((x) => `D${x}`).join('+') };
  tot.getCell(15).value = { formula: sousTotaux.map((x) => `O${x}`).join('+') };
  tot.getCell(16).value = { formula: sousTotaux.map((x) => `P${x}`).join('+') };
  tot.getCell(15).numFmt = '0.000'; tot.getCell(16).numFmt = '0.00';
  for (const i of [3, 4, 15, 16]) {
    const c = tot.getCell(i);
    c.font = { name: 'Arial', size: 10, bold: true, color: { argb: C.blanc } };
    c.fill = remplir(C.accent); c.alignment = { horizontal: 'center' };
  }
  miseEnPageImpression(ws, ligneEntete);

  // ---------- Onglet 2 : récap matières (achat panneaux)
  const wm = wb.addWorksheet('Récap matières');
  wm.columns = [{ width: 34 }, { width: 8 }, { width: 9 }, { width: 12 }, { width: 16 }, { width: 12 }, { width: 12 }, { width: 16 }, { width: 12 }];
  r = enTeteFeuille(wm, 'RÉCAPITULATIF MATIÈRES', cartouche, 9);
  const hm = wm.getRow(r);
  hm.values = ['Matériau', 'Ép.', 'Pièces', 'Surface\nnette m²', 'Format brut', 'm² par\npanneau', 'Rendement\nestimé', 'Panneaux bruts\nà commander', 'Poids kg'];
  styleEntete(hm);
  const lr = r + 1;
  r++;
  for (const v of Object.values(t.parMat)) {
    const row = wm.getRow(r);
    const f = v.format || [2800, 2070];
    row.values = [v.materiau, v.ep, v.pieces, Math.round(v.surface * 1000) / 1000, `${f[0]} × ${f[1]}`, (f[0] * f[1]) / 1e6, 0.8,
      { formula: `ROUNDUP(D${r}/(F${r}*G${r}),0)` }, Math.round(v.poids * 10) / 10];
    row.getCell(7).numFmt = '0%';
    row.getCell(6).numFmt = '0.00';
    row.eachCell((c, i) => { c.font = { name: 'Arial', size: 9, bold: i === 8 }; c.border = bords; c.alignment = { horizontal: i === 1 ? 'left' : 'center' }; });
    row.getCell(7).fill = remplir(C.doux);
    r++;
  }
  wm.getCell(r + 1, 1).value = 'Le rendement (case colorée) est modifiable : le nombre de panneaux se recalcule. À affiner avec l’optimiseur de découpe.';
  wm.getCell(r + 1, 1).font = { name: 'Arial', size: 8, italic: true, color: { argb: 'FF6D685F' } };
  miseEnPageImpression(wm, lr - 1);

  // ---------- Onglet 3 : chants
  const wc = wb.addWorksheet('Chants');
  wc.columns = [{ width: 24 }, { width: 14 }, { width: 12 }, { width: 16 }];
  r = enTeteFeuille(wc, 'CHANTS', cartouche, 4);
  const hc = wc.getRow(r);
  hc.values = ['Type de chant', 'Linéaire net\nml', 'Chute', 'À commander\nml'];
  styleEntete(hc);
  r++;
  for (const [code, ml] of Object.entries(t.chants)) {
    const row = wc.getRow(r);
    row.values = [CHANTS[code].nom, Math.round(ml * 100) / 100, 0.1, { formula: `ROUNDUP(B${r}*(1+C${r}),0)` }];
    row.getCell(3).numFmt = '0%';
    row.eachCell((c, i) => { c.font = { name: 'Arial', size: 9, bold: i === 4 }; c.border = bords; c.alignment = { horizontal: i === 1 ? 'left' : 'center' }; });
    r++;
  }

  // ---------- Onglet 4 : quincaillerie
  const wq = wb.addWorksheet('Quincaillerie');
  wq.columns = [{ width: 12 }, { width: 62 }, { width: 14 }, { width: 8 }, { width: 18 }, { width: 11 }, { width: 11 }];
  r = enTeteFeuille(wq, 'QUINCAILLERIE', cartouche, 7);
  const hq = wq.getRow(r);
  hq.values = ['Marque', 'Article', 'Réf. fabricant', 'Qté', 'Meubles', 'Poids\nunit. kg', 'Poids\ntotal kg'];
  styleEntete(hq);
  const lq = r;
  r++;
  for (const q of quinc) {
    const row = wq.getRow(r);
    row.values = [q.marque || '—', q.ref, q.refFab || '', q.qte, (q.modules || []).join(', '), q.poids, { formula: `D${r}*F${r}` }];
    row.getCell(6).numFmt = row.getCell(7).numFmt = '0.000';
    row.eachCell((c, i) => { c.font = { name: 'Arial', size: 9 }; c.border = bords; c.alignment = { horizontal: i === 2 || i === 1 ? 'left' : 'center' }; });
    r++;
  }
  miseEnPageImpression(wq, lq);

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nomFichier;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return blob;
}
