// Fiche de débit : regroupe les pièces identiques d'un même meuble, calcule cotes de débit, surfaces et poids.
// Convention des chants : L1 / L2 = rives le long de la longueur (sens du fil), l1 / l2 = rives le long de la largeur.
// Cote de débit = cote finie − épaisseur des chants posés sur les rives concernées.
import { MATERIAUX, CHANTS } from '../data/materiaux.js';

const epChant = (c) => (CHANTS[c] ? CHANTS[c].ep : 0);

export function ficheDeDebit(plat) {
  const lignes = [];
  const index = new Map();
  const compteurs = {};
  for (const pan of plat.panneaux) {
    const c = pan.chants;
    const mod = pan.moduleRef || pan.moduleId; // les copies d'une brique répétée s'additionnent
    const cle = [mod, pan.materiau, pan.ep, pan.longueur, pan.largeur, c.L1, c.L2, c.l1, c.l2, pan.fil, pan.usinages.join('|')].join(';');
    if (index.has(cle)) {
      const l = index.get(cle);
      l.qte++; l.ids.push(pan.moduleId + '/' + pan.id);
      if (!l.nom.split(' / ').includes(pan.nom)) l.nom += ' / ' + pan.nom;
      continue;
    }
    const mat = MATERIAUX[pan.materiau];
    compteurs[mod] = (compteurs[mod] || 0) + 1;
    const ligne = {
      ids: [pan.moduleId + '/' + pan.id],
      repere: `${mod}-${String(compteurs[mod]).padStart(2, '0')}`,
      nom: pan.nom, meuble: pan.meuble, moduleId: mod,
      materiau: mat.nom, materiauId: pan.materiau, famille: mat.famille,
      ep: pan.ep, longueur: pan.longueur, largeur: pan.largeur, qte: 1, fil: pan.fil, chants: c,
      longueurDebit: pan.longueur - epChant(c.l1) - epChant(c.l2),
      largeurDebit: pan.largeur - epChant(c.L1) - epChant(c.L2),
      aire: pan.aire, usinages: pan.usinages, densite: mat.densite, format: mat.format,
    };
    index.set(cle, ligne);
    lignes.push(ligne);
  }
  for (const l of lignes) {
    l.surface = (l.longueur * l.largeur * l.qte) / 1e6;
    l.poids = (l.aire ? (l.aire * l.qte) / 1e6 : l.surface) * (l.ep / 1000) * l.densite;
  }
  return lignes;
}

// Regroupe les quincailleries identiques de tout le projet.
export function nomenclatureQuinc(quinc) {
  const m = new Map();
  for (const q of quinc) {
    const k = q.ref;
    if (!m.has(k)) m.set(k, { ...q, qte: 0, modules: [] });
    const x = m.get(k);
    x.qte += q.qte;
    if (!x.modules.includes(q.moduleId)) x.modules.push(q.moduleId);
  }
  return [...m.values()];
}

export function totaux(lignes, quinc) {
  const parMat = {};
  for (const l of lignes) {
    const k = `${l.materiau} ${l.ep} mm`;
    parMat[k] = parMat[k] || { materiau: l.materiau, ep: l.ep, surface: 0, poids: 0, format: l.format, pieces: 0 };
    parMat[k].surface += l.surface;
    parMat[k].poids += l.poids;
    parMat[k].pieces += l.qte;
  }
  const chants = {};
  for (const l of lignes) {
    for (const [rive, code] of Object.entries(l.chants)) {
      if (!code) continue;
      const long = rive.startsWith('L') ? l.longueur : l.largeur;
      chants[code] = (chants[code] || 0) + (long * l.qte) / 1000;
    }
  }
  const poidsPanneaux = lignes.reduce((s, l) => s + l.poids, 0);
  const poidsQuinc = quinc.reduce((s, q) => s + q.qte * q.poids, 0);
  const pieces = lignes.reduce((s, l) => s + l.qte, 0);
  return { parMat, chants, poidsPanneaux, poidsQuinc, poidsTotal: poidsPanneaux + poidsQuinc, pieces };
}

const fr = (n, d = 2) => n.toFixed(d).replace('.', ',');

export function exportCSV(lignes, quinc) {
  const entetes = ['Repère', 'Meuble', 'Désignation', 'Matériau', 'Épaisseur', 'Longueur finie (fil)', 'Largeur finie',
    'Quantité', 'Fil imposé', 'Chant L1', 'Chant L2', 'Chant l1', 'Chant l2', 'Longueur débit', 'Largeur débit',
    'Surface m²', 'Poids kg', 'Usinages'];
  const esc = (v) => {
    const s = String(v ?? '');
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [entetes];
  for (const l of lignes) {
    rows.push([l.repere, l.meuble, l.nom, l.materiau, l.ep, l.longueur, l.largeur, l.qte, l.fil ? 'Oui' : 'Non',
      CHANTS[l.chants.L1].nom, CHANTS[l.chants.L2].nom, CHANTS[l.chants.l1].nom, CHANTS[l.chants.l2].nom,
      fr(l.longueurDebit, 1), fr(l.largeurDebit, 1), fr(l.surface, 3), fr(l.poids, 2), l.usinages.join(' / ')]);
  }
  rows.push([]);
  rows.push(['Quincaillerie', 'Quantité']);
  for (const q of quinc) rows.push([q.ref, q.qte]);
  return '﻿' + rows.map((r) => r.map(esc).join(';')).join('\r\n');
}
