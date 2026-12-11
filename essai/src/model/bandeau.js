// Bandeau le long d'une courbe du Dessin (paroi, habillage, plinthe, claustra plein…) : une hauteur, une épaisseur,
// et deux façons de le construire à partir de la même courbe vue de dessus :
// · segmenté : panneaux droits identiques, coupés d'onglet aux joints, assez nombreux pour rester à « écart max » de la courbe ;
// · cintré : panneau(x) cintré(s) au développé, coupés quand ils dépassent la longueur maxi.
// Calculs en coordonnées du dessin (x, y vers le haut) ; dans la pièce z = −y.
import { TYPOLOGIES, SCHEMAS } from './caisson.js';
import { decalerOuvert, aire } from '../cad/geometrie.js';
import { MATERIAUX } from '../data/materiaux.js';

TYPOLOGIES.bandeau = { nom: 'Bandeau le long de la courbe (paroi, habillage)', cache: true, defauts: {
  hauteur: 900, ep: 19, cote: 'milieu', construction: 'segmente', ecartMax: 3, longMax: 2400, rayonMin: 150, materiau: 'agglo-blanc',
  largeur: 1000, profondeur: 100 } };
const n = (cle, label, min, max, unite = 'mm', pas = 1) => ({ cle, label, type: 'nombre', min, max, pas, unite });
SCHEMAS.bandeau = [
  { groupe: 'Bandeau', champs: [n('hauteur', 'Hauteur', 10, 4000), n('ep', 'Épaisseur', 3, 100, 'mm', 0.5), { cle: 'materiau', label: 'Matériau', type: 'materiau' },
    { cle: 'cote', label: 'Le trait est', type: 'choix', options: [['milieu', 'au milieu de l’épaisseur'], ['gauche', 'sur une face (matière à gauche)'], ['droite', 'sur une face (matière à droite)']] }] },
  { groupe: 'Construction', champs: [{ cle: 'construction', label: 'Construit en', type: 'choix', options: [['segmente', 'panneaux droits (segmenté)'], ['cintre', 'panneau cintré']] },
    { ...n('ecartMax', 'Écart maxi à la courbe (segmenté)', 0.2, 100, 'mm', 0.1) }, n('longMax', 'Longueur maxi d’un panneau', 200, 5000), n('rayonMin', 'Rayon mini de cintrage', 0, 5000)] },
];

const vec = (a, b) => [b[0] - a[0], b[1] - a[1]], norme = (v) => Math.hypot(v[0], v[1]);
const r1 = (v) => Math.round(v * 10) / 10;
const fmt = (v) => String(r1(v)).replace('.', ',');
const vide = { L1: '', L2: '', l1: '', l2: '' };

// Abscisses curvilignes et point à une abscisse donnée
function abscisses(pts) { const S = [0]; for (let i = 1; i < pts.length; i++) S.push(S[i - 1] + norme(vec(pts[i - 1], pts[i]))); return S; }
function pointA(pts, S, s) {
  let i = 1;
  while (i < S.length - 1 && S[i] < s) i++;
  const k = (s - S[i - 1]) / (S[i] - S[i - 1] || 1);
  return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k];
}
// Portion de polyligne entre deux abscisses
function portion(pts, S, s0, s1) { return [pointA(pts, S, s0), ...pts.filter((_, i) => S[i] > s0 + 1e-6 && S[i] < s1 - 1e-6), pointA(pts, S, s1)]; }
// Intersection de deux droites (point + direction)
function inter(p, u, q, v) {
  const d = u[0] * v[1] - u[1] * v[0];
  if (Math.abs(d) < 1e-9) return null;
  const t = ((q[0] - p[0]) * v[1] - (q[1] - p[1]) * v[0]) / d;
  return [p[0] + u[0] * t, p[1] + u[1] * t];
}
// Contour vu de dessus → pièce posée à plat dans le repère de sa corde (comme les plateaux de la banque)
function aPlat(brut, A, B) {
  const v = vec(A, B), a = norme(v) > 1e-6 ? Math.atan2(v[1], v[0]) : 0, c = Math.cos(a), s = Math.sin(a);
  const q = brut.map(([x, y]) => [x * c + y * s, -x * s + y * c]), x0 = Math.min(...q.map((w) => w[0])), y0 = Math.min(...q.map((w) => w[1]));
  const L = Math.max(...q.map((w) => w[0])) - x0, H = Math.max(...q.map((w) => w[1])) - y0, mx = x0 + L / 2, my = y0 + H / 2, contour = q.map(([x, y]) => [x - x0, y - y0]);
  if (aire(contour) < 0) contour.reverse();
  return { contour, L, H, a, centre: [mx * c - my * s, mx * s + my * c] };
}

export function genererBandeau(p, nomMeuble) {
  const ferme = !!p.trace?.ferme;
  let pts = (p.trace?.pts || [[-p.largeur / 2, 0], [p.largeur / 2, 0]]).filter((q, i, l) => i === 0 || norme(vec(l[i - 1], q)) > 0.01);
  if (ferme && norme(vec(pts[0], pts[pts.length - 1])) > 0.01) pts = [...pts, pts[0]];
  const ep = p.ep, H = p.hauteur, [d0, d1] = p.cote === 'gauche' ? [0, ep] : p.cote === 'droite' ? [-ep, 0] : [-ep / 2, ep / 2];
  const S = abscisses(pts), Lt = S[S.length - 1], panneaux = [], emprise = [], mat = MATERIAUX[p.materiau] || {};
  const longMax = Math.max(200, Math.min(p.longMax, mat.format ? Math.max(...mat.format) - 20 : Infinity));
  let alerte = '', info = '';

  if (p.construction === 'cintre') {
    // Panneaux cintrés : la courbe est coupée en parts égales quand le développé dépasse la longueur maxi
    const nb = Math.max(1, Math.ceil(Lt / longMax - 1e-9)), dm = (d0 + d1) / 2;
    // rayon mini : cercle passant par trois points espacés de h (le bruit d'un tracé à main levée ne compte pas)
    const h = Math.max(30, Math.min(150, Lt / 40));
    let rayon = Infinity;
    for (let s = ferme ? 0 : h; s <= (ferme ? Lt : Lt - h) + 1e-9; s += h / 4) {
      const A = pointA(pts, S, ferme ? (s - h + Lt) % Lt : s - h), B = pointA(pts, S, s), C = pointA(pts, S, ferme ? (s + h) % Lt : s + h);
      const a = norme(vec(B, C)), b = norme(vec(A, C)), c = norme(vec(A, B)), x = Math.abs((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]));
      if (x > 1e-9) rayon = Math.min(rayon, (a * b * c) / (2 * x));
    }
    for (let k = 0; k < nb; k++) {
      const s0 = (Lt * k) / nb, s1 = (Lt * (k + 1)) / nb, axe = portion(pts, S, s0, s1);
      const ext = Math.abs(d0) < 1e-9 ? axe : decalerOuvert(axe, d0), int = Math.abs(d1) < 1e-9 ? axe : decalerOuvert(axe, d1);
      const brut = [...ext, ...int.slice().reverse()], f = aPlat(brut, axe[0], axe[axe.length - 1]);
      const neutre = Math.abs(dm) < 1e-9 ? axe : decalerOuvert(axe, dm);
      const dev = neutre.slice(1).reduce((s, q, i) => s + norme(vec(neutre[i], q)), 0);
      emprise.push(...brut);
      panneaux.push({
        id: nb > 1 ? `cintre-${k}` : 'cintre', nom: 'Panneau cintré', categorie: 'corps', materiau: p.materiau, ep, longueur: r1(dev), largeur: r1(H), fil: true, chants: vide, cintre: true,
        usinages: [`Cintré : rayon mini ${rayon === Infinity ? '—' : fmt(rayon)}, développé ${fmt(dev)} (fibre neutre)`],
        taille: [f.L, H, f.H], plan2d: [f.centre[0], H / 2, f.centre[1]], rotY: f.a, axeFil: 'x', eclate: [0, 0, 0],
        forme: { contours: [f.contour], L: f.L, H: f.H, orientation: 'plat', profondeur: H },
      });
    }
    info = `${nb} panneau${nb > 1 ? 'x' : ''} cintré${nb > 1 ? 's' : ''} · développé total ${fmt(Lt)} mm · rayon mini ${rayon === Infinity ? '—' : fmt(rayon) + ' mm'}`;
    if (rayon < p.rayonMin) alerte = `Rayon de ${fmt(rayon)} mm sous le minimum de cintrage (${fmt(p.rayonMin)} mm) : adoucis la courbe ou construis en panneaux droits.`;
    if (mat.nom && !/cintr/i.test(mat.nom) && rayon < 3000) alerte ||= `« ${mat.nom} » n’est pas un panneau cintrable : choisis un contreplaqué cintrable.`;
  } else {
    // Segmenté : n parts égales (panneaux identiques sur une courbe régulière), n augmente jusqu'à tenir l'écart maxi
    const ecartSeg = (n) => {
      let m = 0;
      for (let k = 0; k < n; k++) {
        const s0 = (Lt * k) / n, s1 = (Lt * (k + 1)) / n, A = pointA(pts, S, s0), B = pointA(pts, S, s1), u = vec(A, B), l = norme(u) || 1;
        for (let i = 0; i < pts.length; i++) if (S[i] > s0 && S[i] < s1) m = Math.max(m, Math.abs(((pts[i][0] - A[0]) * u[1] - (pts[i][1] - A[1]) * u[0]) / l));
      }
      return m;
    };
    let nb = Math.max(ferme ? 3 : 1, Math.ceil(Lt / longMax - 1e-9)), e = ecartSeg(nb);
    while (e > p.ecartMax && nb < 400) e = ecartSeg(++nb);
    const Q = Array.from({ length: nb + 1 }, (_, k) => pointA(pts, S, (Lt * k) / nb));
    const dir = Q.slice(1).map((q, k) => { const u = vec(Q[k], q), l = norme(u) || 1; return [u[0] / l, u[1] / l]; });
    const nrm = (u) => [-u[1], u[0]];
    // coin à la distance d du joint k (entre le segment k−1 et k) ; aux bouts d'une courbe ouverte : coupe d'équerre
    const coin = (k, d, cote) => {
      const ia = ferme ? (k - 1 + nb) % nb : k - 1, ib = ferme ? k % nb : k;
      const avant = ia >= 0 && ia < nb ? dir[ia] : null, apres = ib >= 0 && ib < nb ? dir[ib] : null, Pk = Q[ferme ? k % nb : k];
      const u = cote === 'debut' ? apres : avant, w = cote === 'debut' ? avant : apres, nu = nrm(u), P = [Pk[0] + nu[0] * d, Pk[1] + nu[1] * d];
      if (!w || Math.abs(u[0] * w[0] + u[1] * w[1]) > 0.999999) return P;
      const nw = nrm(w), x = inter(P, u, [Pk[0] + nw[0] * d, Pk[1] + nw[1] * d], w);
      // angle très fermé : on limite l'onglet à 3 épaisseurs
      return x && norme(vec(x, P)) < 3 * ep ? x : P;
    };
    const angleJoint = (k) => {
      if (!ferme && (k === 0 || k === nb)) return 0;
      const a = dir[(k - 1 + nb) % nb], b = dir[k % nb];
      return Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1])) / 2 * 180 / Math.PI;
    };
    const longueurs = [];
    for (let k = 0; k < nb; k++) {
      const brut = [coin(k, d0, 'debut'), coin(k + 1, d0, 'fin'), coin(k + 1, d1, 'fin'), coin(k, d1, 'debut')], f = aPlat(brut, Q[k], Q[k + 1]);
      emprise.push(...brut);
      const ga = angleJoint(k), da = angleJoint(k + 1), us = [];
      if (ga > 0.05 || da > 0.05) us.push(`Coupes d’onglet ${fmt(ga)}° / ${fmt(da)}° (scie inclinée)`);
      longueurs.push(f.L);
      panneaux.push({
        id: `seg-${k}`, nom: 'Panneau droit', categorie: 'corps', materiau: p.materiau, ep, longueur: r1(f.L), largeur: r1(H), fil: true, chants: vide, usinages: us,
        taille: [f.L, H, f.H], plan2d: [f.centre[0], H / 2, f.centre[1]], rotY: f.a, axeFil: 'x', eclate: [0, 0, 0],
        forme: { contours: [f.contour], L: f.L, H: f.H, orientation: 'plat', profondeur: H },
      });
    }
    const egaux = Math.max(...longueurs) - Math.min(...longueurs) < 0.5;
    info = `${nb} panneau${nb > 1 ? 'x' : ''} droit${nb > 1 ? 's' : ''}${egaux ? ` de ${fmt(longueurs[0])} mm` : ''} · écart maxi à la courbe ${fmt(e)} mm`;
    if (e > p.ecartMax) alerte = `Écart de ${fmt(e)} mm : la courbe a des angles trop serrés pour ${fmt(p.ecartMax)} mm.`;
  }

  // Centrage du meuble sur son emprise ; decal = où ce centre se trouve dans le dessin
  const xs = emprise.map((q) => q[0]), ys = emprise.map((q) => q[1]);
  const mn = (l) => l.reduce((a, b) => Math.min(a, b)), mx = (l) => l.reduce((a, b) => Math.max(a, b));
  const cx = (mn(xs) + mx(xs)) / 2, cy = (mn(ys) + mx(ys)) / 2, larg = mx(xs) - mn(xs), prof = mx(ys) - mn(ys);
  for (const q of panneaux) {
    q.centre = [q.plan2d[0] - cx, q.plan2d[1], cy - q.plan2d[2]];
    delete q.plan2d;
    const l = Math.hypot(q.centre[0], q.centre[2]) || 1;
    q.eclate = [(q.centre[0] / l) * 0.5, 0, (q.centre[2] / l) * 0.5];
  }
  return {
    nomMeuble, panneaux, objets3d: [], yEtageres: [], alerte, info, decal: [cx, -cy], quinc: [],
    encombrement: { largeur: larg, hauteur: H, profondeur: prof, y0: 0, zArriere: -prof / 2, zAvant: prof / 2 },
  };
}
