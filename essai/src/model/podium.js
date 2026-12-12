// Podium d'exposition à deux niveaux (îlot de boutique à facettes) :
// plateau principal en bois massif aux angles arrondis sur un caisson laqué à pans coupés, plinthe foncée en retrait,
// et un second caisson plus petit posé sur le plateau principal, avec son propre plateau.
// Repère local : x = largeur, y = hauteur (sol = 0), z = profondeur (avant = +z). Calculs en plan dans le repère
// du dessin (x, y vers l'arrière) puis z = −y, comme la banque d'accueil.
import { TYPOLOGIES, SCHEMAS } from './caisson.js';
import { MATERIAUX } from '../data/materiaux.js';

TYPOLOGIES.podium = { nom: 'Podium deux niveaux', defauts: {
  largeur: 1800, profondeur: 1200, hauteur: 750, h1: 450,
  cAvG: 500, cAvD: 250, cArG: 250, cArD: 250,
  haut: true, largeur2: 1200, profondeur2: 500, recul2: 100, decal2: 0, c2Av: 200, c2Ar: 100,
  epPlateau: 42, debord: 30, rayon: 50, ep: 21, hPlinthe: 80, retraitPlinthe: 50, ecartRefends: 700,
  matPlateau: 'epicea-3plis', matCaisson: 'mdf-laque-rose', matPlinthe: 'mdf-laque-bordeaux', matStruct: 'agglo-blanc' } };
const n = (cle, label, min, max, unite = 'mm') => ({ cle, label, type: 'nombre', min, max, pas: 1, unite });
SCHEMAS.podium = [
  { groupe: 'Plateau principal (vu de dessus)', champs: [n('largeur', 'Largeur', 600, 4000), n('profondeur', 'Profondeur', 400, 2000), n('h1', 'Hauteur du plateau principal', 150, 1100),
    n('cAvG', 'Pan coupé avant gauche', 0, 1500), n('cAvD', 'Pan coupé avant droit', 0, 1500), n('cArG', 'Pan coupé arrière gauche', 0, 1500), n('cArD', 'Pan coupé arrière droit', 0, 1500)] },
  { groupe: 'Niveau haut', champs: [{ cle: 'haut', label: 'Second niveau', type: 'case' }, { ...n('hauteur', 'Hauteur du plateau haut (sol)', 200, 1600), si: 'haut' },
    { ...n('largeur2', 'Largeur', 300, 4000), si: 'haut' }, { ...n('profondeur2', 'Profondeur', 200, 2000), si: 'haut' },
    { ...n('recul2', 'Retrait depuis l’arrière du plateau principal', 0, 1500), si: 'haut' }, { ...n('decal2', 'Décalage latéral (+ = droite)', -2000, 2000), si: 'haut' },
    { ...n('c2Av', 'Pans coupés avant', 0, 1000), si: 'haut' }, { ...n('c2Ar', 'Pans coupés arrière', 0, 1000), si: 'haut' }] },
  { groupe: 'Plateaux', champs: [n('epPlateau', 'Épaisseur', 18, 80), n('debord', 'Débord sur le caisson', 0, 150), n('rayon', 'Rayon des angles', 0, 300), { cle: 'matPlateau', label: 'Matériau', type: 'materiau' }] },
  { groupe: 'Caissons', champs: [n('ep', 'Épaisseur des panneaux', 12, 40), n('ecartRefends', 'Écart maxi des refends', 300, 1500), { cle: 'matCaisson', label: 'Facettes (laquées)', type: 'materiau' }, { cle: 'matStruct', label: 'Fonds, dessus, refends', type: 'materiau' }] },
  { groupe: 'Plinthe', champs: [n('hPlinthe', 'Hauteur', 0, 250), n('retraitPlinthe', 'Retrait', 0, 200), { cle: 'matPlinthe', label: 'Matériau', type: 'materiau' }] },
];

const r = (v) => Math.round(v * 10) / 10;
const vide = { L1: '', L2: '', l1: '', l2: '' };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], len = (v) => Math.hypot(v[0], v[1]);
const aireP = (c) => c.reduce((s, p, i) => { const q = c[(i + 1) % c.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

// Rectangle centré (cx, cy) à pans coupés à 45°, sens trigo, en partant de l'avant gauche
function pansCoupes(L, P, cx, cy, [avG, avD, arD, arG]) {
  const x0 = cx - L / 2, x1 = cx + L / 2, y0 = cy - P / 2, y1 = cy + P / 2, m = Math.min(L, P) / 2 - 1, k = (v) => Math.max(0, Math.min(v, m)), out = [];
  const coin = (c, a, b) => { c = k(c); if (c < 0.5) out.push(a); else out.push(...b(c)); };
  coin(avG, [x0, y0], (c) => [[x0, y0 + c], [x0 + c, y0]]);
  coin(avD, [x1, y0], (c) => [[x1 - c, y0], [x1, y0 + c]]);
  coin(arD, [x1, y1], (c) => [[x1, y1 - c], [x1 - c, y1]]);
  coin(arG, [x0, y1], (c) => [[x0 + c, y1], [x0, y1 - c]]);
  return out;
}
// Pans coupés réalisables : assez grands pour garder une facette après les retraits (débord, plinthe, épaisseurs),
// et assez petits pour laisser un côté droit entre deux pans. Renvoie les valeurs retenues et un message si on a corrigé.
function pansReels(L, P, cs, marge) {
  const cmin = Math.ceil(0.6 * marge + 15), s = Math.ceil(1.5 * cmin), out = cs.map((c) => (c > 0 && c < cmin ? cmin : Math.max(0, c)));
  for (const [i, j, cote] of [[0, 1, L], [3, 2, L], [0, 3, P], [1, 2, P]]) {
    const t = out[i] + out[j], max = cote - s;
    if (t > max) { const k = Math.max(0, max) / t; out[i] = Math.floor(out[i] * k); out[j] = Math.floor(out[j] * k); }
  }
  for (let i = 0; i < 4; i++) if (out[i] > 0 && out[i] < cmin) out[i] = 0;
  const change = out.some((c, i) => Math.abs(c - Math.max(0, cs[i])) > 0.01);
  return { c: out, msg: change ? `Pans coupés retenus : ${out.join(' / ')} mm (av. G / av. D / ar. D / ar. G ; mini ${cmin}).` : '' };
}
// Décalage d'un polygone convexe (sens trigo), d > 0 vers l'extérieur, angles vifs
function decaler(pts, d) {
  const N = pts.length, nrm = (i) => { const v = sub(pts[(i + 1) % N], pts[i]), l = len(v); return [v[1] / l, -v[0] / l]; };
  return pts.map((p, i) => { const a = nrm((i - 1 + N) % N), b = nrm(i), k = d / (1 + a[0] * b[0] + a[1] * b[1]); return [p[0] + k * (a[0] + b[0]), p[1] + k * (a[1] + b[1])]; });
}
// Le polygone décalé de d vers l'intérieur garde-t-il toutes ses facettes (même sens, au moins 5 mm) ?
function tient(T, d) {
  const I = decaler(T, -d), N = T.length;
  return T.every((a, i) => { const v = sub(T[(i + 1) % N], a), w = sub(I[(i + 1) % N], I[i]); return v[0] * w[0] + v[1] * w[1] > 0 && len(w) >= 5; });
}
// Plus grande valeur ≤ v (au mm) pour laquelle test(v) passe
const plusGrand = (v, test) => { let x = Math.floor(v); while (x > 0 && !test(x)) x--; return Math.max(0, x); };
// Congés de rayon R à tous les angles (polygone convexe, sens trigo)
function conges(pts, R) {
  if (R < 0.5) return pts;
  const N = pts.length, out = [];
  pts.forEach((p, i) => {
    const a = pts[(i - 1 + N) % N], b = pts[(i + 1) % N], u = sub(a, p), v = sub(b, p), lu = len(u), lv = len(v);
    const ang = Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (lu * lv)))), t = Math.min(R / Math.tan(ang / 2), lu / 2, lv / 2), rr = t * Math.tan(ang / 2);
    const A = [p[0] + (u[0] / lu) * t, p[1] + (u[1] / lu) * t], B = [p[0] + (v[0] / lv) * t, p[1] + (v[1] / lv) * t];
    const bis = [u[0] / lu + v[0] / lv, u[1] / lu + v[1] / lv], lb = len(bis), dc = rr / Math.sin(ang / 2), C = [p[0] + (bis[0] / lb) * dc, p[1] + (bis[1] / lb) * dc];
    const a0 = Math.atan2(A[1] - C[1], A[0] - C[0]); let a1 = Math.atan2(B[1] - C[1], B[0] - C[0]);
    while (a1 < a0) a1 += 2 * Math.PI;
    const m = Math.max(2, Math.ceil((a1 - a0) / 0.08));
    for (let j = 0; j <= m; j++) { const t2 = a0 + ((a1 - a0) * j) / m; out.push([C[0] + rr * Math.cos(t2), C[1] + rr * Math.sin(t2)]); }
  });
  return out;
}
const dedans = (poly, q) => poly.every((p, i) => { const b = poly[(i + 1) % poly.length]; return (b[0] - p[0]) * (q[1] - p[1]) - (b[1] - p[1]) * (q[0] - p[0]) >= -0.01; });
// Portée d'une verticale x = cte dans le polygone convexe : [ymin, ymax]
function portee(poly, x) {
  const ys = [];
  poly.forEach((p, i) => { const b = poly[(i + 1) % poly.length]; if ((p[0] - x) * (b[0] - x) <= 0 && Math.abs(b[0] - p[0]) > 1e-9) ys.push(p[1] + ((b[1] - p[1]) * (x - p[0])) / (b[0] - p[0])); });
  return ys.length < 2 ? null : [Math.min(...ys), Math.max(...ys)];
}

export function genererPodium(p, nomMeuble) {
  let nbF = 0;
  const panneaux = [], alertes = [], e = p.ep, eP = p.epPlateau;
  // Pièce posée à plat : contour en plan (repère du dessin), extrudée de y à y + haut
  const prisme = (o) => {
    const ax = o.axe || sub(o.brut[1], o.brut[0]), a = Math.atan2(ax[1], ax[0]), c = Math.cos(a), s = Math.sin(a);
    const q = o.brut.map(([x, y]) => [x * c + y * s, -x * s + y * c]), x0 = Math.min(...q.map((w) => w[0])), y0 = Math.min(...q.map((w) => w[1]));
    const L = Math.max(...q.map((w) => w[0])) - x0, H = Math.max(...q.map((w) => w[1])) - y0, mx = x0 + L / 2, my = y0 + H / 2;
    let contour = q.map(([x, y]) => [x - x0, y - y0]);
    if (aireP(contour) < 0) contour = contour.reverse();
    const cx = mx * c - my * s, cy = mx * s + my * c;
    panneaux.push({
      id: o.id, nom: o.nom, categorie: o.cat, materiau: o.mat, ep: o.debit?.ep ?? o.haut, longueur: r(o.debit?.longueur ?? Math.max(L, H)), largeur: r(o.debit?.largeur ?? Math.min(L, H)),
      fil: o.fil !== false, chants: { ...vide, ...(o.chants || {}) }, aire: o.debit ? o.debit.aire : aireP(contour), usinages: o.usinages || [],
      taille: [L, o.haut, H], centre: [cx, o.y + o.haut / 2, -cy], rotY: a, axeFil: 'x', eclate: o.eclate || [0, 0, 0],
      forme: { contours: [contour], L, H, orientation: 'plat', profondeur: o.haut },
    });
  };
  // Ceinture de facettes d'onglet le long du polygone O, de y0 à y1
  const ceinture = (pre, nom, O, y0, y1, mat, cat, chants) => {
    const I = decaler(O, -e), N = O.length, h = y1 - y0;
    O.forEach((a, i) => {
      const j = (i + 1) % N, b = O[j], v = sub(b, a), l = len(v), li = len(sub(I[j], I[i]));
      const ext = (k) => { const pa = O[(k - 1 + N) % N], pb = O[(k + 1) % N], u1 = sub(O[k], pa), u2 = sub(pb, O[k]); return Math.abs(Math.atan2(u1[0] * u2[1] - u1[1] * u2[0], u1[0] * u2[0] + u1[1] * u2[1])) / 2 * 180 / Math.PI; };
      const nrm = [v[1] / l, -v[0] / l];
      prisme({ id: `${pre}-${i + 1}`, nom: `${nom} ${i + 1}`, brut: [a, b, I[j], I[i]], axe: v, y: y0, haut: h, mat, cat, chants,
        debit: { ep: e, longueur: l, largeur: h, aire: ((l + li) / 2) * h },
        usinages: [`Onglets ${r(ext(i))}° / ${r(ext(j))}° (cote extérieure ${r(l)}, intérieure ${r(li)})`, 'Collé + Lamello aux onglets'],
        eclate: [nrm[0] * 0.6, 0, -nrm[1] * 0.6] });
      nbF++;
    });
    return I;
  };
  // Caisson à facettes : ceinture + fond + dessus + refends, sous un plateau
  const caisson = (pre, nomC, O, y0, y1) => {
    const I = ceinture(`${pre}-facette`, `${nomC} · facette`, O, y0, y1, p.matCaisson, 'facade');
    prisme({ id: `${pre}-fond`, nom: `${nomC} · fond`, brut: I, y: y0, haut: e, mat: p.matStruct, cat: 'corps', eclate: [0, -0.6, 0], usinages: ['Découpe CN au contour (pans coupés)'] });
    prisme({ id: `${pre}-dessus`, nom: `${nomC} · dessus`, brut: I, y: y1 - e, haut: e, mat: p.matStruct, cat: 'corps', eclate: [0, 0.4, 0], usinages: ['Découpe CN au contour (pans coupés)', 'Vissage du plateau par dessous (vis 5×50)'] });
    const xs = I.map((q) => q[0]), xa = Math.min(...xs), xb = Math.max(...xs), nb = Math.max(0, Math.ceil((xb - xa) / p.ecartRefends) - 1), hR = y1 - y0 - 2 * e;
    for (let k = 1; k <= nb && hR > 20; k++) {
      const x = xa + ((xb - xa) * k) / (nb + 1), g = portee(I, x - e / 2), d = portee(I, x + e / 2);
      if (!g || !d) continue;
      const ya = Math.max(g[0], d[0]), yb = Math.min(g[1], d[1]);
      prisme({ id: `${pre}-refend-${k}`, nom: `${nomC} · refend`, brut: [[x - e / 2, ya], [x + e / 2, ya], [x + e / 2, yb], [x - e / 2, yb]], axe: [0, 1], y: y0 + e, haut: hR, mat: p.matStruct, cat: 'corps',
        debit: { ep: e, longueur: yb - ya, largeur: hR, aire: (yb - ya) * hR }, usinages: [`À ${r(x - xa + e)} mm de la face intérieure gauche`], eclate: [0, 0, 0] });
    }
    return I;
  };
  const plateau = (id, nom, T, y) => {
    const [fl, fw] = MATERIAUX[p.matPlateau]?.format || [5000, 2050];
    prisme({ id, nom, brut: T, axe: [1, 0], y, haut: eP, mat: p.matPlateau, cat: 'plan', eclate: [0, 1.2, 0], usinages: [`Découpe CN au contour, angles R${p.rayon}`, 'Arêtes adoucies R2, vernis mat'] });
    const pl = panneaux[panneaux.length - 1];
    if (Math.max(pl.longueur, pl.largeur) > fl || Math.min(pl.longueur, pl.largeur) > fw) alertes.push(`${nom} plus grand que le panneau brut (${fl} × ${fw}) : prévoir un joint.`);
  };

  // Niveau principal
  const y1 = p.h1 - eP, hPl = Math.min(p.hPlinthe, y1 - 2 * e - 20);
  const pc1 = pansReels(p.largeur, p.profondeur, [p.cAvG, p.cAvD, p.cArD, p.cArG], p.debord + (hPl > 0 ? p.retraitPlinthe : 0) + 2 * e + 10);
  if (pc1.msg) alertes.push(pc1.msg);
  const T0 = pansCoupes(p.largeur, p.profondeur, 0, 0, pc1.c);
  const deb1 = tient(T0, p.debord + e) ? p.debord : plusGrand(p.debord, (x) => tient(T0, x + e));
  if (deb1 < p.debord) alertes.push(`Débord ramené à ${deb1} mm : le caisson n’a plus la place.`);
  const O1 = decaler(T0, -deb1);
  let ret = p.retraitPlinthe;
  if (hPl > 0 && !tient(O1, ret + e)) { ret = plusGrand(ret, (x) => tient(O1, x + e)); alertes.push(`Retrait de plinthe ramené à ${ret} mm.`); }
  if (hPl > 0) ceinture('plinthe', 'Plinthe', decaler(O1, -ret), 0, hPl, p.matPlinthe, 'facade');
  caisson('bas', 'Caisson bas', O1, Math.max(0, hPl), y1);
  plateau('plateau', 'Plateau principal', conges(T0, p.rayon), y1);

  // Niveau haut, posé sur le plateau principal
  let info2 = '';
  if (p.haut) {
    const cy = p.profondeur / 2 - p.recul2 - p.profondeur2 / 2, pc2 = pansReels(p.largeur2, p.profondeur2, [p.c2Av, p.c2Av, p.c2Ar, p.c2Ar], p.debord + 2 * e + 10);
    if (pc2.msg) alertes.push('Niveau haut : ' + pc2.msg);
    const T2 = pansCoupes(p.largeur2, p.profondeur2, p.decal2, cy, pc2.c), deb2 = tient(T2, p.debord + e) ? p.debord : plusGrand(p.debord, (x) => tient(T2, x + e)), O2 = decaler(T2, -deb2);
    if (deb2 < p.debord) alertes.push(`Niveau haut : débord ramené à ${deb2} mm.`);
    const y2 = p.hauteur - eP;
    if (y2 - p.h1 < 2 * e + 10) alertes.push(`Niveau haut trop bas : il faut au moins ${p.h1 + eP + 2 * e + 10} mm.`);
    else {
      if (!O2.every((q) => dedans(decaler(T0, -5), q))) alertes.push('Le caisson du niveau haut déborde du plateau principal.');
      caisson('haut', 'Caisson haut', O2, p.h1, y2);
      plateau('plateau-haut', 'Plateau haut', conges(T2, p.rayon), y2);
      info2 = ` · plateau haut ${p.largeur2} × ${p.profondeur2} à ${p.hauteur}`;
    }
  }
  return {
    nomMeuble, panneaux, objets3d: [], yEtageres: [], alerte: alertes.join(' '),
    info: `Plateau ${p.largeur} × ${p.profondeur} à ${p.h1}${info2} · ${nbF} facettes d’onglet`,
    quinc: [
      { ref: 'Lamello Clamex P-14 (onglets)', marque: 'Lamello', refFab: '145304', qte: nbF * 2, poids: 0.006 },
      { ref: 'Vis agglo 4×40 (fonds, dessus, refends)', marque: '—', refFab: '', qte: panneaux.filter((q) => /fond|dessus|refend/.test(q.id)).length * 12, poids: 0.004 },
      { ref: 'Vis 5×50 fixation plateau', marque: '—', refFab: '', qte: (p.haut ? 2 : 1) * 16, poids: 0.007 },
      { ref: 'Patin de nivellement M8', marque: '—', refFab: '', qte: 6, poids: 0.03 },
    ],
    encombrement: { largeur: p.largeur, hauteur: p.haut ? p.hauteur : p.h1, profondeur: p.profondeur, y0: 0, zArriere: -p.profondeur / 2, zAvant: p.profondeur / 2 },
  };
}
