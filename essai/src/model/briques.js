// Briques supplémentaires : claire-voie et table. Chaque brique est précise (cotes exactes, contrôlée)
// et se répète ou se compose avec les autres dans le projet.
// Repère local : x = largeur, y = hauteur (sol = 0), z = profondeur (avant = +z).
import { TYPOLOGIES, SCHEMAS } from './caisson.js';

const n = (cle, label, min, max, unite = 'mm', pas = 1) => ({ cle, label, type: 'nombre', min, max, pas, unite });
const vide = { L1: '', L2: '', l1: '', l2: '' };
const r = (v) => Math.round(v * 10) / 10;

// ---------- Claire-voie : lattes verticales vissées sur deux lisses
TYPOLOGIES['claire-voie'] = { nom: 'Claire-voie', defauts: {
  largeur: 1200, hauteur: 2200, profondeur: 40, calage: 'largeur', lLatte: 40, epLatte: 20, vide: 20,
  lisses: true, hLisse: 60, epLisse: 20, retraitLisse: 100, matLatte: 'chene-massif', matLisse: 'chene-massif' } };
SCHEMAS['claire-voie'] = [
  { groupe: 'Dimensions', champs: [n('largeur', 'Largeur', 100, 6000), n('hauteur', 'Hauteur', 100, 3000),
    { cle: 'calage', label: 'Ce qui est imposé', type: 'choix', options: [['largeur', 'La largeur (le vide s’ajuste)'], ['vide', 'Le vide (la largeur s’ajuste)']] }] },
  { groupe: 'Lattes', champs: [n('lLatte', 'Largeur d’une latte', 10, 200), n('epLatte', 'Épaisseur d’une latte', 8, 80), n('vide', 'Vide entre lattes', 2, 300), { cle: 'matLatte', label: 'Matériau', type: 'materiau' }] },
  { groupe: 'Lisses (au dos)', champs: [{ cle: 'lisses', label: 'Lisses haute et basse', type: 'case' }, { ...n('hLisse', 'Hauteur des lisses', 20, 200), si: 'lisses' },
    { ...n('epLisse', 'Épaisseur des lisses', 10, 60), si: 'lisses' }, { ...n('retraitLisse', 'Distance au bout des lattes', 0, 600), si: 'lisses' }, { cle: 'matLisse', label: 'Matériau des lisses', type: 'materiau', si: 'lisses' }] },
];
export function genererClaireVoie(p, nomMeuble) {
  const l = p.lLatte, e = p.epLatte, H = p.hauteur, lisses = p.lisses && H >= 2 * p.hLisse + 20, eL = lisses ? p.epLisse : 0;
  // les deux lisses restent sur les lattes et ne se touchent pas
  const retrait = Math.max(0, Math.min(p.retraitLisse, (H - 2 * p.hLisse - 20) / 2));
  let nb, v, W;
  if (p.calage === 'vide') { nb = Math.max(1, Math.round((p.largeur + p.vide) / (l + p.vide))); v = p.vide; W = nb * l + (nb - 1) * v; }
  else { W = Math.max(p.largeur, l); nb = Math.max(1, Math.round((W + p.vide) / (l + p.vide))); while (nb > 1 && W - nb * l < 0) nb--; v = nb > 1 ? (W - nb * l) / (nb - 1) : 0; }
  const panneaux = [];
  for (let i = 0; i < nb; i++) panneaux.push({
    id: `latte-${i}`, nom: 'Latte', categorie: 'corps', materiau: p.matLatte, ep: e, longueur: H, largeur: l, fil: true, chants: vide,
    usinages: lisses ? [`2 vis par lisse, à ${r(-W / 2 + l / 2 + i * (l + v) + W / 2)} du bord gauche`] : [],
    taille: [l, H, e], centre: [-W / 2 + l / 2 + i * (l + v), H / 2, e / 2], axeFil: 'y', eclate: [0, 0, 0.6],
  });
  if (lisses) for (const [id, nom, y] of [['lisse-basse', 'Lisse basse', retrait + p.hLisse / 2], ['lisse-haute', 'Lisse haute', H - retrait - p.hLisse / 2]]) panneaux.push({
    id, nom, categorie: 'corps', materiau: p.matLisse, ep: eL, longueur: r(W), largeur: p.hLisse, fil: true, chants: vide,
    usinages: [`Pas des lattes : ${r(l + v)} mm (latte ${l} + vide ${r(v)})`], taille: [W, p.hLisse, eL], centre: [0, y, -eL / 2], axeFil: 'x', eclate: [0, 0, -0.6],
  });
  const alerte = p.lisses && !lisses ? 'Trop basse pour deux lisses : lattes seules.' : retrait < p.retraitLisse ? `Lisses ramenées à ${r(retrait)} mm du bout des lattes.` : p.largeur < l ? `Largeur portée à ${l} mm (une latte).` : p.calage === 'vide' ? (Math.abs(W - p.largeur) > 0.05 ? `Largeur réelle ${r(W)} mm pour ${nb} lattes au vide exact de ${v} mm.` : '')
    : Math.abs(v - p.vide) > 0.05 ? `Vide réel ${r(v)} mm (demandé ${p.vide}) pour ${nb} lattes sur ${W} mm.` : '';
  return {
    nomMeuble, panneaux, objets3d: [], yEtageres: [], alerte, info: `${nb} lattes · vide ${r(v)} mm · pas ${r(l + v)} mm`,
    quinc: lisses ? [{ ref: 'Vis inox 4×35 tête fraisée', marque: '—', refFab: '', qte: nb * 4, poids: 0.004 }] : [],
    encombrement: { largeur: W, hauteur: H, profondeur: e + eL, y0: 0, zArriere: -eL, zAvant: e },
  };
}

// ---------- Table : quatre pieds, ceinture, plateau
TYPOLOGIES.table = { nom: 'Table', defauts: {
  largeur: 1600, profondeur: 800, hauteur: 750, epPlateau: 30, debord: 60, sPied: 60, hCeinture: 90, epCeinture: 22, retraitCeinture: 8,
  matPlateau: 'plaque-chene', matPied: 'chene-massif' } };
SCHEMAS.table = [
  { groupe: 'Dimensions', champs: [n('largeur', 'Longueur', 400, 3000), n('profondeur', 'Largeur', 300, 1200), n('hauteur', 'Hauteur', 300, 1100)] },
  { groupe: 'Plateau', champs: [n('epPlateau', 'Épaisseur', 12, 80), n('debord', 'Débord au-delà des pieds', 0, 400), { cle: 'matPlateau', label: 'Matériau', type: 'materiau' }] },
  { groupe: 'Piètement', champs: [n('sPied', 'Section des pieds', 25, 150), n('hCeinture', 'Hauteur de ceinture', 0, 250), n('epCeinture', 'Épaisseur de ceinture', 15, 50),
    n('retraitCeinture', 'Retrait de la ceinture / face des pieds', 0, 40), { cle: 'matPied', label: 'Matériau', type: 'materiau' }] },
];
export function genererTable(p, nomMeuble) {
  const L = p.largeur, P = p.profondeur, ep = p.epPlateau, s = p.sPied, hp = p.hauteur - ep, d = Math.min(p.debord, L / 2 - s - 40, P / 2 - s - 40);
  const xP = L / 2 - d - s / 2, zP = P / 2 - d - s / 2, panneaux = [];
  panneaux.push({ id: 'plateau', nom: 'Plateau', categorie: 'plan', materiau: p.matPlateau, ep, longueur: L, largeur: P, fil: true, chants: { L1: 'ABS2', L2: 'ABS2', l1: 'ABS2', l2: 'ABS2' },
    usinages: [`Fixation par 8 taquets de ceinture`], taille: [L, ep, P], centre: [0, hp + ep / 2, 0], axeFil: 'x', eclate: [0, 1.2, 0] });
  for (const [sx, sz, nom] of [[-1, 1, 'avant G'], [1, 1, 'avant D'], [-1, -1, 'arrière G'], [1, -1, 'arrière D']]) panneaux.push({
    id: `pied-${sx > 0 ? 'd' : 'g'}${sz > 0 ? 'av' : 'ar'}`, nom: `Pied ${nom}`, categorie: 'corps', materiau: p.matPied, ep: s, longueur: hp, largeur: s, fil: true, chants: vide,
    usinages: p.hCeinture ? ['2 mortaises (ou Domino) pour la ceinture'] : [], taille: [s, hp, s], centre: [sx * xP, hp / 2, sz * zP], axeFil: 'y', eclate: [sx * 0.5, -0.3, sz * 0.5] });
  if (p.hCeinture > 0) {
    const y = hp - p.hCeinture / 2, e = p.epCeinture, lx = 2 * xP - s, lz = 2 * zP - s, rt = Math.min(p.retraitCeinture, s - e);
    for (const sz of [1, -1]) panneaux.push({ id: `ceinture-${sz > 0 ? 'av' : 'ar'}`, nom: `Ceinture ${sz > 0 ? 'avant' : 'arrière'}`, categorie: 'corps', materiau: p.matPied, ep: e, longueur: r(lx), largeur: p.hCeinture, fil: true, chants: vide,
      usinages: ['Tenons ou Domino aux deux bouts'], taille: [lx, p.hCeinture, e], centre: [0, y, sz * (zP + s / 2 - rt - e / 2)], axeFil: 'x', eclate: [0, -0.2, sz * 0.4] });
    for (const sx of [1, -1]) panneaux.push({ id: `ceinture-${sx > 0 ? 'd' : 'g'}`, nom: `Ceinture ${sx > 0 ? 'droite' : 'gauche'}`, categorie: 'corps', materiau: p.matPied, ep: e, longueur: r(lz), largeur: p.hCeinture, fil: true, chants: vide,
      usinages: ['Tenons ou Domino aux deux bouts'], taille: [e, p.hCeinture, lz], centre: [sx * (xP + s / 2 - rt - e / 2), y, 0], axeFil: 'z', eclate: [sx * 0.4, -0.2, 0] });
  }
  return {
    nomMeuble, panneaux, objets3d: [], yEtageres: [], alerte: d < p.debord ? `Débord ramené à ${r(d)} mm : les pieds ne tiennent pas autrement.` : '',
    info: `Entre pieds : ${r(2 * xP - s)} × ${r(2 * zP - s)} mm · passage sous ceinture ${r(hp - p.hCeinture)} mm`,
    quinc: [{ ref: 'Taquet de fixation de plateau', marque: '—', refFab: '', qte: 8, poids: 0.01 }, { ref: 'Patin feutre Ø25', marque: '—', refFab: '', qte: 4, poids: 0.002 }],
    encombrement: { largeur: L, hauteur: p.hauteur, profondeur: P, y0: 0, zArriere: -P / 2, zAvant: P / 2 },
  };
}

// ---------- Répétition (réseau) : copies liées d'une brique, en ligne ou le long d'une courbe du Dessin
export const RESEAU_DEFAUT = { actif: false, nb: 3, mode: 'pas', pas: 600, longueur: 2400, axe: 'x', courbe: '', tangente: true };
export const SCHEMA_RESEAU = [
  { cle: 'actif', label: 'Répéter cette brique', type: 'case' },
  { cle: 'axe', label: 'Direction', type: 'choix', options: [['x', 'Vers la droite'], ['z', 'Vers l’avant'], ['y', 'Vers le haut'], ['courbe', 'Le long d’une courbe du Dessin']], si: 'actif' },
  { cle: 'mode', label: 'Espacement', type: 'choix', options: [['pas', 'Un pas fixe'], ['repartir', 'Réparties sur une longueur']], si: 'actif' },
  { ...n('nb', 'Nombre (avec l’original)', 2, 200, ''), si: 'actif' },
  { ...n('pas', 'Pas (axe à axe)', 1, 10000), si: 'actif' },
  { ...n('longueur', 'Longueur à répartir (axe à axe)', 1, 20000), si: 'actif' },
  { cle: 'tangente', label: 'Tourner avec la courbe', type: 'case', si: 'actif' },
];
