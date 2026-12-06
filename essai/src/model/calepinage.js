// Calepinage (optimisation des découpes) en coupes guillotine, adaptées à une scie à panneaux ou une sectionneuse.
// · trait de scie et délignage réglables ;
// · sens du fil : une pièce à fil imposé dans un matériau à fil garde sa longueur dans le sens de la longueur du panneau ;
// · stock de chutes utilisé en priorité ; les chutes au-dessus d'un seuil sont proposées au stock ;
// · double calepinage : panneau support + feuilles de stratifié (HPL) pour les matériaux plaqués de stratifié.
import { MATERIAUX } from '../data/materiaux.js';

export const REGLAGES_DEFAUT = { trait: 3, delignage: 10, chuteMinL: 300, chuteMinl: 300, utiliserStock: true, respecterFil: true, surcoteHPL: 10 };

// Liste des pièces à débiter (une entrée par pièce physique), groupées par matériau + épaisseur.
export function piecesACalepiner(lignes, reglages) {
  const groupes = {};
  const ajouter = (cle, g, p) => { (groupes[cle] ||= { ...g, pieces: [] }).pieces.push(p); };
  for (const l of lignes) {
    const mat = MATERIAUX[l.materiauId];
    if (mat.horsCalepinage) continue;
    for (let i = 0; i < l.qte; i++) {
      const choixFil = (reglages.filPieces || {})[l.repere];
      const filImpose = choixFil === 'impose' ? true : choixFil === 'libre' ? false : l.fil && !!mat.fil;
      const piece = { rep: l.repere, nom: l.nom, L: Math.round(l.longueurDebit * 10) / 10, l: Math.round(l.largeurDebit * 10) / 10, fil: filImpose, filForce: !!choixFil };
      ajouter(`${l.materiauId}|${l.ep}`, { materiauId: l.materiauId, nom: mat.nom, ep: l.ep, format: mat.format, fil: !!mat.fil, type: 'panneau' }, piece);
      if (mat.parement) {
        const pa = mat.parement;
        const hpl = MATERIAUX[pa.feuille];
        for (let f = 0; f < pa.faces; f++) {
          ajouter(`${pa.feuille}|${hpl.ep}`, { materiauId: pa.feuille, nom: hpl.nom, ep: hpl.ep, format: hpl.format, fil: !!hpl.fil, type: 'feuille' },
            { rep: l.repere, nom: `${l.nom} (face ${f + 1})`, L: l.longueur + reglages.surcoteHPL, l: l.largeur + reglages.surcoteHPL, fil: l.fil && !!hpl.fil });
        }
      }
    }
  }
  return Object.values(groupes);
}

// ---------- Guillotine : rectangles libres, meilleur ajustement en surface, découpe selon l'axe le plus court
function placer(bacs, piece, trait, respecterFil) {
  let meilleur = null;
  for (const bac of bacs) {
    for (let i = 0; i < bac.libres.length; i++) {
      const r = bac.libres[i];
      const orientations = [[piece.L, piece.l, false]];
      if (!(respecterFil && piece.fil && (bac.fil || piece.filForce))) orientations.push([piece.l, piece.L, true]);
      for (const [w, h, tourne] of orientations) {
        if (w <= r.w + 0.01 && h <= r.h + 0.01) {
          const reste = r.w * r.h - w * h;
          const score = (bac.chute ? -1e9 : 0) + reste; // les chutes du stock passent avant les panneaux neufs
          if (!meilleur || score < meilleur.score) meilleur = { bac, i, w, h, tourne, score };
        }
      }
    }
  }
  if (!meilleur) return false;
  const { bac, i, w, h, tourne } = meilleur;
  const r = bac.libres.splice(i, 1)[0];
  bac.pieces.push({ ...piece, x: r.x, y: r.y, w, h, tourne });
  const dw = r.w - w - trait, dh = r.h - h - trait;
  // découpe guillotine : on prolonge la coupe sur l'axe qui laisse la plus grande chute d'un seul tenant
  if (dw * r.h > r.w * dh) {
    if (dw > 0) bac.libres.push({ x: r.x + w + trait, y: r.y, w: dw, h: r.h });
    if (dh > 0) bac.libres.push({ x: r.x, y: r.y + h + trait, w, h: dh });
  } else {
    if (dh > 0) bac.libres.push({ x: r.x, y: r.y + h + trait, w: r.w, h: dh });
    if (dw > 0) bac.libres.push({ x: r.x + w + trait, y: r.y, w: dw, h });
  }
  return true;
}

export function calepiner(groupe, reglages, stock = []) {
  const { trait, delignage } = reglages;
  const [FL, Fl] = groupe.format || [2800, 2070];
  const bacs = [];
  // chutes en stock pour ce matériau / épaisseur
  if (reglages.utiliserStock) {
    for (const c of stock.filter((c) => c.materiauId === groupe.materiauId && c.ep === groupe.ep)) {
      for (let k = 0; k < c.qte; k++) bacs.push({ chute: true, stockId: c.id, L: c.L, l: c.l, fil: groupe.fil, pieces: [], libres: [{ x: 0, y: 0, w: c.L, h: c.l }] });
    }
  }
  const nouveauPanneau = () => {
    const b = { chute: false, L: FL, l: Fl, fil: groupe.fil, pieces: [], libres: [{ x: delignage, y: delignage, w: FL - 2 * delignage, h: Fl - 2 * delignage }] };
    bacs.push(b);
    return b;
  };
  const pieces = [...groupe.pieces].sort((a, b) => Math.max(b.L, b.l) - Math.max(a.L, a.l) || b.L * b.l - a.L * a.l);
  const horsFormat = [];
  for (const p of pieces) {
    if (placer(bacs.filter((b) => b.pieces.length || b.chute || b === bacs[bacs.length - 1]), p, trait, reglages.respecterFil)) continue;
    const b = nouveauPanneau();
    if (!placer([b], p, trait, reglages.respecterFil)) { bacs.pop(); horsFormat.push(p); }
  }
  const utilises = bacs.filter((b) => b.pieces.length);
  for (const b of utilises) {
    b.surfacePieces = b.pieces.reduce((s, p) => s + p.w * p.h, 0) / 1e6;
    b.surface = (b.L * b.l) / 1e6;
    b.chutes = b.libres.filter((r) => Math.max(r.w, r.h) >= Math.max(reglages.chuteMinL, reglages.chuteMinl) && Math.min(r.w, r.h) >= Math.min(reglages.chuteMinL, reglages.chuteMinl));
  }
  const neufs = utilises.filter((b) => !b.chute);
  const surfBrute = utilises.reduce((s, b) => s + b.surface, 0);
  const surfPieces = utilises.reduce((s, b) => s + b.surfacePieces, 0);
  return {
    ...groupe, bacs: utilises, horsFormat,
    nbPanneaux: neufs.length, nbChutesUtilisees: utilises.length - neufs.length,
    rendement: surfBrute ? surfPieces / surfBrute : 0,
    surfaceAchetee: neufs.reduce((s, b) => s + b.surface, 0),
    chutesReutilisables: utilises.flatMap((b) => b.chutes.map((c) => ({ L: Math.round(Math.max(c.w, c.h)), l: Math.round(Math.min(c.w, c.h)) }))),
  };
}

// ---------- Dessin d'un panneau calepiné (SVG, unités = mm réels)
const COULEURS = ['#f3d9c4', '#d8e4cf', '#d6dde9', '#efe0b6', '#e6d1e3', '#cfe3e0', '#f0cfcf', '#dcd6cc'];
export function svgPanneau(b, reglages, largeurPx = 760) {
  const k = largeurPx / b.L;
  const H = b.l * k;
  const reps = [...new Set(b.pieces.map((p) => p.rep))];
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${b.L} ${b.l}" width="${largeurPx}" height="${Math.round(H)}" font-family="Arial">`;
  s += `<defs><pattern id="hc" patternUnits="userSpaceOnUse" width="40" height="40" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="40" stroke="#b9b3a8" stroke-width="3"/></pattern></defs>`;
  s += `<rect width="${b.L}" height="${b.l}" fill="${b.chute ? '#efe9df' : '#f7f5f1'}" stroke="#24221f" stroke-width="${2 / k}"/>`;
  if (!b.chute && reglages.delignage) s += `<rect x="${reglages.delignage}" y="${reglages.delignage}" width="${b.L - 2 * reglages.delignage}" height="${b.l - 2 * reglages.delignage}" fill="none" stroke="#b5652d" stroke-width="${1 / k}" stroke-dasharray="${6 / k} ${4 / k}"/>`;
  for (const c of b.libres) s += `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" fill="${b.chutes.includes(c) ? 'url(#hc)' : '#e4e0d9'}" stroke="none"/>`;
  for (const p of b.pieces) {
    const col = COULEURS[reps.indexOf(p.rep) % COULEURS.length];
    s += `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" fill="${col}" stroke="#24221f" stroke-width="${1.2 / k}"/>`;
    const fs = Math.min(13 / k, p.h * 0.28, p.w * 0.12);
    if (fs * k >= 6) {
      s += `<text x="${p.x + p.w / 2}" y="${p.y + p.h / 2 - fs * 0.15}" font-size="${fs}" text-anchor="middle" font-weight="bold" fill="#24221f">${p.rep}</text>`;
      s += `<text x="${p.x + p.w / 2}" y="${p.y + p.h / 2 + fs * 1.05}" font-size="${fs * 0.8}" text-anchor="middle" fill="#24221f">${Math.round(p.tourne ? p.l : p.L)} × ${Math.round(p.tourne ? p.L : p.l)}${p.fil ? ' ↔' : ''}</text>`;
    }
  }
  if (b.fil) s += `<text x="${b.L - 8 / k}" y="${b.l - 8 / k}" font-size="${12 / k}" text-anchor="end" fill="#6d685f">fil →</text>`;
  return s + '</svg>';
}
