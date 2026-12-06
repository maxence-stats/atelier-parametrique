// Banque d'accueil : une ligne de façade vue de dessus et un profil pilotent toutes les pièces.
// La ligne est un arc (largeur + flèche) ou n'importe quelle courbe de l'onglet Dessin (cercle, arc, courbe libre, polyligne).
// Calculs en coordonnées du dessin (x, y vers le haut) ; dans la pièce z = −y. Le client est à droite de la ligne parcourue.
import { TYPOLOGIES, SCHEMAS } from './caisson.js';
import { decalerOuvert, aire, longueurPolyligne, intersectionSegments } from '../cad/geometrie.js';
import { MATERIAUX } from '../data/materiaux.js';

TYPOLOGIES.banque = { nom: 'Banque d’accueil', defauts: {
  arc: true, suit: false, ferme: false, inverse: false, ouverture: 900, posOuverture: 0,
  largeur: 2400, fleche: 400, hauteur: 1100, profondeur: 1200,
  hPlan: 740, profPlan: 600, profReleve: 120, epPlan: 25, profComptoir: 300, epComptoir: 25, debord: 30,
  epStruct: 19, ecart: 400, epPli: 5, nbPlis: 2, parement: 'hpl-chene',
  matStruct: 'agglo-blanc', matPlan: 'agglo-chene', matComptoir: 'agglo-chene', matPli: 'cp-cintrable' } };
const n = (cle, label, min, max, unite = 'mm') => ({ cle, label, type: 'nombre', min, max, pas: 1, unite });
SCHEMAS.banque = [
  { groupe: 'Tracé (vu de dessus)', champs: [{ ...n('largeur', 'Largeur de façade (corde)', 800, 8000), si: 'arc' }, { ...n('fleche', 'Flèche de l’arc', 20, 3000), si: 'arc' },
    { cle: 'inverse', label: 'Client de l’autre côté de la ligne', type: 'case', si: 'suit' }, { ...n('ouverture', 'Ouverture pour entrer', 0, 3000), si: 'ferme' }, { ...n('posOuverture', 'Position de l’ouverture', 0, 100, '% du tour'), si: 'ferme' }] },
  { groupe: 'Profil', champs: [n('hauteur', 'Hauteur du comptoir', 700, 1400), n('profComptoir', 'Profondeur du comptoir', 150, 600), n('epComptoir', 'Épaisseur du comptoir', 12, 60), n('debord', 'Débord côté client', 0, 150),
    n('hPlan', 'Hauteur du plan de travail', 500, 1100), n('profPlan', 'Profondeur du plan de travail', 300, 900), n('epPlan', 'Épaisseur du plan', 12, 60), n('profReleve', 'Épaisseur du relevé', 60, 300)] },
  { groupe: 'Structure', champs: [n('ecart', 'Écart maximum des montants', 200, 800), n('epStruct', 'Épaisseur structure', 12, 40), { cle: 'matStruct', label: 'Matériau', type: 'materiau' }] },
  { groupe: 'Façade cintrée', champs: [n('nbPlis', 'Nombre de plis', 1, 5, ''), n('epPli', 'Épaisseur d’un pli', 3, 12), { cle: 'matPli', label: 'Pli cintrable', type: 'materiau' },
    { cle: 'parement', label: 'Parement', type: 'choix', options: [['hpl-chene', 'Stratifié chêne 0,8'], ['hpl-blanc', 'Stratifié blanc 0,8'], ['', 'Aucun (à laquer)']] }] },
  { groupe: 'Plateaux', champs: [{ cle: 'matPlan', label: 'Plan de travail', type: 'materiau' }, { cle: 'matComptoir', label: 'Comptoir', type: 'materiau' }] },
];
const vec = (a, b) => [b[0] - a[0], b[1] - a[1]], norme = (v) => Math.hypot(v[0], v[1]);
const virage = (a, b, c) => { const u = vec(a, b), v = vec(b, c); return Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]); };
const ANGLE_VIF = 0.35; // au-delà de 20°, c'est un angle : la façade y est coupée, pas cintrée

// Ligne de façade ouverte, dans le sens où le client est à droite
function ligneFacade(p) {
  if (!p.suit || !p.trace) {
    const c = p.largeur, f = Math.min(p.fleche, c / 2), R = (c * c / 4 + f * f) / (2 * f), demi = Math.atan2(c / 2, R - f), N = Math.max(24, Math.ceil(demi / 0.01));
    return Array.from({ length: N + 1 }, (_, i) => { const a = -demi + (2 * demi * i) / N; return [R * Math.sin(a), -R * Math.cos(a)]; });
  }
  let pts = p.trace.pts.filter((q, i, l) => i === 0 || norme(vec(l[i - 1], q)) > 0.01);
  if (p.trace.ferme) {
    if (norme(vec(pts[0], pts[pts.length - 1])) < 0.01) pts.pop();
    if (aire(pts) < 0) pts.reverse();
    if (p.inverse) pts.reverse();
    // l'ouverture se compte depuis le milieu du côté le plus haut du dessin (l'arrière de la banque)
    const mil = (i) => [0, 1].map((k) => (pts[i][k] + pts[(i + 1) % pts.length][k]) / 2);
    const h = pts.reduce((b, _, i) => (mil(i)[1] > mil(b)[1] + 1e-6 ? i : b), 0);
    pts = [mil(h), ...pts.slice(h + 1), ...pts.slice(0, h + 1)];
    const L = longueurPolyligne(pts, true), o = Math.min(p.ouverture, L * 0.6), d = ((p.posOuverture / 100) * L + o / 2) % L;
    const tour = [...pts, ...pts, ...pts, pts[0]];
    return morceau(tour, d, d + L - o);
  }
  const tot = pts.slice(2).reduce((s, q, i) => s + virage(pts[i], pts[i + 1], q), 0);
  if (Math.abs(tot) > 1e-4 ? tot < 0 : pts[pts.length - 1][0] < pts[0][0]) pts.reverse(); // le client est du côté bombé
  if (p.inverse) pts.reverse();
  return pts;
}
// Portion d'une polyligne entre deux abscisses curvilignes
function morceau(pts, s0, s1) {
  const out = [];
  let s = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const l = norme(vec(pts[i], pts[i + 1])), a = s, b = s + l, pt = (x) => [0, 1].map((k) => pts[i][k] + ((pts[i + 1][k] - pts[i][k]) * (x - a)) / l);
    s = b;
    if (l < 1e-9 || b < s0 + 1e-6 || a > s1 - 1e-6) continue;
    if (!out.length) out.push(pt(Math.max(a, s0)));
    out.push(pt(Math.min(b, s1)));
  }
  return out;
}

export function genererBanque(p, nomMeuble) {
  const es = p.epStruct, par = p.parement ? MATERIAUX[p.parement].ep : 0, epFac = p.nbPlis * p.epPli + par, r = Math.round;
  const Hs = p.hauteur - p.epComptoir, hp = Math.min(p.hPlan, Hs - es - 20), panneaux = [], vide = { L1: '', L2: '', l1: '', l2: '' };
  let pts = ligneFacade(p);
  // près d'un angle vif, on ajoute des points pour que la ligne de biais ne déborde pas sur toute la longueur droite
  const Dmax = epFac + p.profReleve + p.profPlan;
  pts = pts.flatMap((q, i) => {
    if (i === pts.length - 1) return [q];
    const l = norme(vec(q, pts[i + 1])), u = vec(q, pts[i + 1]).map((v) => v / l);
    const z = (a) => (Math.abs(a) > ANGLE_VIF ? Dmax * Math.tan(Math.min(1.4, Math.abs(a) / 2)) + 1 : 0);
    const a = i ? z(virage(pts[i - 1], q, pts[i + 1])) : 0, b = i < pts.length - 2 ? z(virage(q, pts[i + 1], pts[i + 2])) : 0;
    const x = [...(a ? [a] : []), ...(b ? [l - b] : [])].filter((v) => v > 1 && v < l - 1);
    if (x.length === 2 && x[0] > x[1] - 1) x.splice(0, 2, l / 2); else if (a + b > 0 && !x.length) x.push(l / 2);
    return [q, ...x.map((v) => [q[0] + u[0] * v, q[1] + u[1] * v])];
  });
  const S = [0];
  for (let i = 1; i < pts.length; i++) S.push(S[i - 1] + norme(vec(pts[i - 1], pts[i])));
  const Lt = S[S.length - 1];
  // une courbe serrée limite la profondeur : on réduit le plan de travail plutôt que de croiser les pièces
  const tient = (d) => { const o = decalerOuvert(pts, d); return pts.slice(1).every((q, i) => { const u = vec(pts[i], q), v = vec(o[i], o[i + 1]); return u[0] * v[0] + u[1] * v[1] > 0; }); };
  let profPlan = p.profPlan, profReleve = p.profReleve, profComptoir = p.profComptoir;
  while (profPlan > 50 && !tient(epFac + profReleve + profPlan)) profPlan -= 10;
  while (profReleve > 40 && !tient(epFac + profReleve + profPlan)) profReleve -= 10;
  while (profComptoir > 60 && !tient(profComptoir)) profComptoir -= 10;
  // deux parties de la banque l'une dans l'autre (forme fermée trop petite, ouverture dans un angle…)
  const bord = decalerOuvert(pts, epFac + profReleve + profPlan), segs = [...pts.slice(1).map((q, i) => [pts[i], q]), ...bord.slice(1).map((q, i) => [bord[i], q]), [pts[0], bord[0]], [pts[pts.length - 1], bord[bord.length - 1]]];
  const touche = ([a, b], [c, d]) => [a, b].some((u) => [c, d].some((v) => norme(vec(u, v)) < 0.5));
  const croise = segs.some((a, i) => segs.some((b, j) => j > i && !touche(a, b) && intersectionSegments(a, b)));
  const alerte = croise ? 'Deux parties de la banque se croisent : agrandis la courbe, déplace l’ouverture ou réduis la profondeur.' : !tient(epFac + profReleve + profPlan) ? 'La courbe est trop serrée pour cette banque : agrandis-la ou inverse le côté client.'
    : profPlan < p.profPlan ? `Courbe serrée : plan de travail ramené à ${r(profPlan)} mm de profondeur.` : '';
  const D = profPlan + profReleve, memo = new Map();
  const decale = (d) => { if (!memo.has(d)) memo.set(d, Math.abs(d) < 1e-9 ? pts : decalerOuvert(pts, d)); return memo.get(d); };
  // même portion de ligne, à une distance d vers l'intérieur
  const sur = (d, s0, s1) => {
    const o = decale(d), pt = (s) => { let i = 1; while (i < S.length - 1 && S[i] < s) i++; const k = (s - S[i - 1]) / (S[i] - S[i - 1]); return [0, 1].map((j) => o[i - 1][j] + (o[i][j] - o[i - 1][j]) * k); };
    return [pt(s0), ...o.filter((_, i) => S[i] > s0 + 1e-6 && S[i] < s1 - 1e-6), pt(s1)];
  };
  const aPlat = (d0, d1, s0, s1) => {
    const ext = sur(d0, s0, s1), brut = [...ext, ...sur(d1, s0, s1).reverse()], v = vec(ext[0], ext[ext.length - 1]), a = norme(v) > 1 ? Math.atan2(v[1], v[0]) : 0, c = Math.cos(a), s = Math.sin(a);
    const q = brut.map(([x, y]) => [x * c + y * s, -x * s + y * c]), x0 = Math.min(...q.map((w) => w[0])), y0 = Math.min(...q.map((w) => w[1]));
    const L = Math.max(...q.map((w) => w[0])) - x0, H = Math.max(...q.map((w) => w[1])) - y0, mx = x0 + L / 2, my = y0 + H / 2, contour = q.map(([x, y]) => [x - x0, y - y0]);
    if (aire(contour) < 0) contour.reverse();
    return { brut, contour, L, H, a, centre: [mx * c - my * s, mx * s + my * c] };
  };
  const emprise = [];
  const bande = (o) => {
    const f = aPlat(o.d0, o.d1, o.s0, o.s1);
    emprise.push(...f.brut);
    const dev = o.cintre !== undefined ? longueurPolyligne(sur(o.cintre, o.s0, o.s1), false) : 0;
    let rayon = Infinity;
    for (let i = 1; i < pts.length - 1; i++) if (S[i] > o.s0 + 1e-6 && S[i] < o.s1 - 1e-6) { const v = Math.abs(virage(pts[i - 1], pts[i], pts[i + 1])); if (v > 1e-5 && v < ANGLE_VIF) rayon = Math.min(rayon, (S[i + 1] - S[i - 1]) / 2 / v); }
    const droit = rayon === Infinity;
    panneaux.push({
      id: o.id, nom: o.cintre !== undefined ? o.nom.replace('cintrée', droit ? 'droite' : 'cintrée') : o.nom, categorie: o.cat, materiau: o.mat, ep: dev ? o.ep : o.haut, fil: !!dev, chants: { ...vide, ...(o.chants || {}) },
      longueur: r(dev || f.L), largeur: r(dev ? o.haut : f.H), aire: dev ? undefined : aire(f.contour),
      usinages: [dev ? (droit ? 'Partie droite' : `Cintré : rayon mini ${r(rayon)}, développé ${r(dev)} (fibre neutre)`) : `Découpe CN selon le tracé${droit ? '' : ` (rayon mini ${r(rayon)})`}`],
      taille: [f.L, o.haut, f.H], plan2d: [f.centre[0], o.y + o.haut / 2, f.centre[1]], rotY: f.a, axeFil: 'x', eclate: o.eclate,
      forme: { contours: [f.contour], L: f.L, H: f.H, orientation: 'plat', profondeur: o.haut },
    });
  };

  // Montants perpendiculaires à la ligne, entre les angles
  const coins = pts.map((_, i) => i).filter((i) => i > 0 && i < pts.length - 1 && Math.abs(virage(pts[i - 1], pts[i], pts[i + 1])) > ANGLE_VIF);
  const zone = (i) => (D + epFac) * Math.tan(Math.min(1.4, Math.abs(virage(pts[i - 1], pts[i], pts[i + 1])) / 2));
  const bornes = [0, ...coins.map((i) => S[i]), Lt], longs = [], courts = [];
  for (let k = 0; k < bornes.length - 1; k++) {
    const za = k ? zone(coins[k - 1]) : 0, zb = k < coins.length ? zone(coins[k]) : 0;
    let a = bornes[k] + (k ? za + es : es / 2), b = bornes[k + 1] - (k < coins.length ? zb + es : es / 2);
    if (a > b) a = b = (bornes[k] + bornes[k + 1]) / 2;
    if (a < b || (!za && !zb)) { const m = Math.max(1, Math.ceil((b - a) / p.ecart)); for (let i = 0; i <= m; i++) longs.push(a + ((b - a) * i) / m); }
    for (let s = a - p.ecart; k && s > bornes[k] + za * 0.25 + es; s -= p.ecart) courts.push(s);
    for (let s = b + p.ecart; k < coins.length && s < bornes[k + 1] - zb * 0.25 - es; s += p.ecart) courts.push(s);
  }
  const ht = Hs - 2 * es, hb = hp - p.epPlan - es;
  const montant = (id, nom, s, prof, releve) => {
    const A = sur(epFac, Math.max(0, s - 0.01), Math.min(Lt, s + 0.01)), B = sur(epFac + 10, Math.max(0, s - 0.01), Math.min(Lt, s + 0.01)), P = A[0], d = vec(P, B[0]), l = norme(d), u = d.map((v) => v / l), W = prof * (l / 10);
    const rel = releve * (l / 10), c = W - rel < 1 ? [[0, 0], [W, 0], [W, ht], [0, ht]] : [[0, 0], [W, 0], [W, ht], [W - rel, ht], [W - rel, hb], [0, hb]];
    panneaux.push({
      id, nom, categorie: 'corps', materiau: p.matStruct, ep: es, longueur: r(ht), largeur: r(W), fil: true, chants: { ...vide, L2: 'ABS1' }, aire: aire(c),
      usinages: W - rel < 1 ? [] : [`Profil en L : pied ${r(W)} × ${r(hb)}, relevé ${r(rel)} × ${r(ht)}`],
      taille: [W, ht, es], plan2d: [P[0] + (u[0] * W) / 2, es + ht / 2, P[1] + (u[1] * W) / 2], rotY: Math.atan2(-u[1], -u[0]), axeFil: 'y', eclate: [u[0] * 0.5, 0, -u[1] * 0.5],
      vuDessus: [W / 2 - rel, W / 2], // vu de dessus, seul le relevé dépasse du plan de travail
      forme: { contours: [c], L: W, H: ht, orientation: 'face', profondeur: es },
    });
  };
  longs.forEach((s, i) => montant(`montant-${i}`, 'Montant', s, D, profReleve));
  courts.forEach((s, i) => montant(`montant-court-${i}`, 'Montant court', s, profReleve, profReleve));
  coins.forEach((i, k) => montant(`montant-angle-${k}`, 'Montant d’angle', S[i], D, profReleve));

  // Plateaux, coupés au droit d'un montant quand ils dépassent le panneau brut
  const plateau = (id, nom, d0, d1, y, haut, mat, cat, eclate, chants) => {
    const [fl, fw] = MATERIAUX[mat].format, entre = longs.slice(1, -1), ok = (a, b) => { const f = aPlat(d0, d1, a, b); return Math.max(f.L, f.H) <= fl - 20 && Math.min(f.L, f.H) <= fw - 20; };
    let b = [0, Lt];
    for (let k = 1; k <= entre.length + 1; k++) {
      b = [0, ...Array.from({ length: k - 1 }, (_, i) => entre[Math.min(entre.length - 1, Math.round(((i + 1) * (entre.length + 1)) / k) - 1)]), Lt];
      if (b.slice(1).every((x, i) => ok(b[i], x))) break;
    }
    b.slice(1).forEach((s1, i) => bande({ id: b.length > 2 ? `${id}-${i}` : id, nom, d0, d1, s0: b[i], s1, y, haut, mat, cat, eclate, chants }));
  };
  plateau('semelle', 'Semelle', epFac, epFac + D, 0, es, p.matStruct, 'corps', [0, -1, 0]);
  plateau('plan', 'Plan de travail', epFac + profReleve, epFac + D, hp - p.epPlan, p.epPlan, p.matPlan, 'plan', [0, 0.6, 0], { L1: 'ABS2' });
  plateau('lisse', 'Lisse haute', epFac, epFac + profReleve, Hs - es, es, p.matStruct, 'corps', [0, 1, 0]);
  plateau('comptoir', 'Comptoir', -p.debord, profComptoir, Hs, p.epComptoir, p.matComptoir, 'plan', [0, 1.6, 0], { L1: 'ABS2', L2: 'ABS2' });

  // Façade : plis aux joints décalés, puis parement ; coupée aux angles vifs
  const couche = (id, nom, d0, ep, mat, decal) => {
    let n = 0;
    for (let k = 0; k < bornes.length - 1; k++) {
      const a = bornes[k], l = bornes[k + 1] - a, [fl, fw] = MATERIAUX[mat].format, long = Hs <= fw - 20 ? fl - 20 : fw - 20; // plus haut que la largeur du panneau : on le prend en travers
      const m = Math.max(1, Math.ceil((longueurPolyligne(sur(d0 + ep / 2, a, a + l), false) - 0.01) / long));
      const f = decal && m > 1 ? [0, ...Array.from({ length: m }, (_, i) => (i + 0.5) / m), 1] : Array.from({ length: m + 1 }, (_, i) => i / m);
      f.slice(1).forEach((x, i) => bande({ id: `${id}-${n++}`, nom, d0, d1: d0 + ep, s0: a + l * f[i], s1: a + l * x, y: 0, haut: Hs, ep, mat, cat: 'facade', cintre: d0 + ep / 2, eclate: [0, 0, 0.8] }));
    }
  };
  for (let k = 0; k < p.nbPlis; k++) couche(`pli${k}`, `Façade cintrée, pli ${k + 1}`, par + (p.nbPlis - 1 - k) * p.epPli, p.epPli, p.matPli, k % 2 === 1);
  if (p.parement) couche('parement', 'Façade cintrée, parement', 0, par, p.parement, false);

  // Centrage du meuble sur son emprise ; decal = où ce centre se trouve dans le dessin
  const xs = emprise.map((q) => q[0]), ys = emprise.map((q) => q[1]), mn = (l) => l.reduce((a, b) => Math.min(a, b)), mx = (l) => l.reduce((a, b) => Math.max(a, b));
  const cx = (mn(xs) + mx(xs)) / 2, cy = (mn(ys) + mx(ys)) / 2, larg = mx(xs) - mn(xs), prof = mx(ys) - mn(ys);
  for (const q of panneaux) {
    q.centre = [q.plan2d[0] - cx, q.plan2d[1], cy - q.plan2d[2]];
    delete q.plan2d;
    if (q.categorie === 'facade') { const l = Math.hypot(q.centre[0], q.centre[2]) || 1; q.eclate = [(q.centre[0] / l) * 0.5, 0, (q.centre[2] / l) * 0.5]; }
  }
  // Coupe perpendiculaire à la façade : distances depuis la face client
  const profil = [[epFac, epFac + D, 0, es, p.matStruct, 1], [epFac, epFac + D, es, es + hb, p.matStruct, 0], [epFac, epFac + profReleve, es, es + ht, p.matStruct, 0],
    [epFac + profReleve, epFac + D, hp - p.epPlan, hp, p.matPlan, 1], [epFac, epFac + profReleve, Hs - es, Hs, p.matStruct, 1], [-p.debord, profComptoir, Hs, p.hauteur, p.matComptoir, 1], [0, epFac, 0, Hs, p.matPli, 1]]
    .map(([a, b, y0, y1, mat, coupe]) => ({ z0: -b, z1: -a, y0, y1, mat, coupe }));
  // Rayon constant (arc, cercle) : coté sur la vue de dessus
  const ray = pts.slice(1, -1).map((_, i) => (S[i + 2] - S[i]) / 2 / Math.abs(virage(pts[i], pts[i + 1], pts[i + 2]) || 1e-9)).slice(1, -1);
  let coteRayon = null;
  if (ray.length > 4 && !coins.length && mx(ray) - mn(ray) < mn(ray) * 0.02) {
    const A = sur(0, Lt * 0.4, Lt * 0.4 + 0.01)[0], B = sur(10, Lt * 0.4, Lt * 0.4 + 0.01)[0];
    coteRayon = { x: A[0] - cx, z: cy - A[1], nx: (B[0] - A[0]) / 10, nz: -(B[1] - A[1]) / 10, r: ray.reduce((a, b) => a + b) / ray.length };
  }
  return {
    nomMeuble, panneaux, objets3d: [], yEtageres: [], profil, coteRayon, alerte, decal: [cx, -cy],
    quinc: [{ ref: 'Vis de structure 5×60 (4 par montant)', marque: '—', refFab: '', qte: (longs.length + courts.length + coins.length) * 4, poids: 0.006 }],
    encombrement: { largeur: larg, hauteur: p.hauteur, profondeur: prof, y0: 0, zArriere: -prof / 2, zAvant: prof / 2 },
  };
}
