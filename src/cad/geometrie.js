// Géométrie 2D de l'onglet Dessin (inspirée de Rhino) : entités, échantillonnage, points d'accroche, transformations,
// congé / chanfrein entre deux lignes, décalage, épaississement (panneau cintré), jointure, réseau.
// Unités : mm, y vers le haut. Les angles sont en radians.

import { lisser } from '../croquis/ajustement.js';
export const TAU = Math.PI * 2;
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const longueurPolyligne = (pts, ferme) => pts.reduce((s, p, i) => (i < pts.length - 1 || ferme ? s + dist(p, pts[(i + 1) % pts.length]) : s), 0);
export function aire(c) {
  let a = 0;
  for (let i = 0; i < c.length; i++) { const p = c[i], q = c[(i + 1) % c.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}
export function dedans(pt, c) {
  let ok = false;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    const [xi, yi] = c[i], [xj, yj] = c[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) ok = !ok;
  }
  return ok;
}

// ---------- Arcs
export function normAngle(a) { while (a < 0) a += TAU; while (a >= TAU) a -= TAU; return a; }
export function balayage(e) { let s = normAngle(e.a1 - e.a0); if (s === 0) s = TAU; return s; }
export const pointArc = (e, a) => [e.c[0] + e.r * Math.cos(a), e.c[1] + e.r * Math.sin(a)];
export function arcTroisPoints(p1, p2, p3) {
  const [ax, ay] = p1, [bx, by] = p2, [cx, cy] = p3;
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-9) return null;
  const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
  const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
  const c = [ux, uy], r = dist(c, p1);
  let a0 = Math.atan2(ay - uy, ax - ux), a1 = Math.atan2(cy - uy, cx - ux), am = Math.atan2(by - uy, bx - ux);
  // sens trigonométrique de a0 vers a1 en passant par am, sinon on inverse
  const s = normAngle(a1 - a0), m = normAngle(am - a0);
  if (m > s) [a0, a1] = [a1, a0];
  return { type: 'arc', c, r, a0: normAngle(a0), a1: normAngle(a1) };
}
const milieuArc = (e) => pointArc(e, e.a0 + balayage(e) / 2);
export const extremitesArc = (e) => [pointArc(e, e.a0), pointArc(e, e.a0 + balayage(e))];

// ---------- Courbes libres
function catmullRom(pts, ferme, n = 16) {
  if (pts.length < 3) return pts.slice();
  const P = ferme ? [pts[pts.length - 1], ...pts, pts[0], pts[1]] : [pts[0], ...pts, pts[pts.length - 1]];
  const out = [];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    const t = (a, b) => Math.pow(dist(a, b), 0.5) || 1e-6;
    const t1 = t(p0, p1), t2 = t1 + t(p1, p2), t3 = t2 + t(p2, p3);
    for (let k = 0; k < n; k++) {
      const u = t1 + ((t2 - t1) * k) / n;
      const A1 = lerp(p0, p1, (u - 0) / t1), A2 = lerp(p1, p2, (u - t1) / (t2 - t1)), A3 = lerp(p2, p3, (u - t2) / (t3 - t2));
      const B1 = lerp(A1, A2, (u - 0) / t2), B2 = lerp(A2, A3, (u - t1) / (t3 - t1));
      out.push(lerp(B1, B2, (u - t1) / (t2 - t1)));
    }
  }
  if (!ferme) out.push(pts[pts.length - 1]);
  return out;
}
function bspline(pts, ferme, n = 16) {
  const k = Math.min(3, pts.length - 1);
  if (k < 2) return pts.slice();
  const P = ferme ? [...pts, ...pts.slice(0, k)] : pts;
  const m = P.length;
  const noeuds = ferme ? Array.from({ length: m + k + 1 }, (_, i) => i)
    : [...Array(k + 1).fill(0), ...Array.from({ length: m - k - 1 }, (_, i) => i + 1), ...Array(k + 1).fill(m - k)];
  const deBoor = (t) => {
    let s = k;
    while (s < m - 1 && t >= noeuds[s + 1]) s++;
    const d = Array.from({ length: k + 1 }, (_, j) => P[j + s - k].slice());
    for (let r = 1; r <= k; r++) for (let j = k; j >= r; j--) {
      const i = j + s - k, a = (t - noeuds[i]) / (noeuds[i + k + 1 - r] - noeuds[i] || 1);
      d[j] = lerp(d[j - 1], d[j], a);
    }
    return d[k];
  };
  const t0 = noeuds[k], t1 = noeuds[m];
  const nb = n * (m - k);
  return Array.from({ length: nb + 1 }, (_, i) => deBoor(t0 + ((t1 - t0) * i) / nb - (i === nb ? 1e-9 : 0)));
}

// ---------- Échantillonnage : liste de polylignes { pts, ferme }
export function echantillonner(e) {
  switch (e.type) {
    case 'ligne': return [{ pts: [e.a, e.b], ferme: false }];
    case 'poly': case 'chemin': return [{ pts: e.pts, ferme: !!e.ferme }];
    case 'rect': {
      const { x, y, w, h } = e, r = Math.min(e.rayon || 0, w / 2, h / 2);
      if (!r) return [{ pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], ferme: true }];
      const coins = [[x + w - r, y + r, -Math.PI / 2], [x + w - r, y + h - r, 0], [x + r, y + h - r, Math.PI / 2], [x + r, y + r, Math.PI]];
      const pts = [];
      for (const [cx, cy, a0] of coins) for (let i = 0; i <= 8; i++) { const a = a0 + (i / 8) * (Math.PI / 2); pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
      return [{ pts, ferme: true }];
    }
    case 'cercle': {
      const n = Math.max(32, Math.min(180, Math.round(e.r / 2)));
      return [{ pts: Array.from({ length: n }, (_, i) => [e.cx + e.r * Math.cos((TAU * i) / n), e.cy + e.r * Math.sin((TAU * i) / n)]), ferme: true }];
    }
    case 'arc': {
      const s = balayage(e), n = Math.max(8, Math.ceil((s / TAU) * Math.max(32, Math.min(180, e.r / 2))));
      return [{ pts: Array.from({ length: n + 1 }, (_, i) => pointArc(e, e.a0 + (s * i) / n)), ferme: false }];
    }
    case 'courbe': return [{ pts: e.mode === 'ctrl' ? bspline(e.pts, e.ferme) : catmullRom(e.pts, e.ferme), ferme: !!e.ferme }];
    // trait à main levée : on travaille sur sa version lissée (réglable), le trait brut reste intact
    case 'trait': return [{ pts: traitLisse(e), ferme: !!e.ferme }];
    case 'region': return e.contours.map((c) => ({ pts: c, ferme: true }));
    default: return [];
  }
}
const cacheTraits = new WeakMap();
export function traitLisse(e) {
  const c = cacheTraits.get(e);
  if (c && c.pts === e.pts && c.l === e.lissage && c.f === !!e.ferme) return c.r;
  const r = lisser(e.pts, e.lissage ?? 30, !!e.ferme);
  cacheTraits.set(e, { pts: e.pts, l: e.lissage, f: !!e.ferme, r });
  return r;
}
export function contoursFermes(e) { return echantillonner(e).filter((p) => p.ferme && p.pts.length > 2).map((p) => p.pts); }

// Texte posé au sol (repère, nom de zone) : x, y = coin bas gauche, h = hauteur des lettres, angle en degrés
export const LARGEUR_LETTRE = 0.6;
export function cadreTexte(e) {
  const L = Math.max(1, String(e.texte || '').length) * LARGEUR_LETTRE * e.h, H = e.h * 1.2, a = ((e.angle || 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [[0, -0.2 * e.h], [L, -0.2 * e.h], [L, H - 0.2 * e.h], [0, H - 0.2 * e.h]].map(([u, v]) => [e.x + u * c - v * s, e.y + u * s + v * c]);
}
export function boite(e) {
  const pts = e.type === 'texte' ? cadreTexte(e) : echantillonner(e).flatMap((p) => p.pts);
  return { x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])), y0: Math.min(...pts.map((p) => p[1])), y1: Math.max(...pts.map((p) => p[1])) };
}

// ---------- Points d'accroche par type
export function pointsCles(e) {
  const r = { fin: [], milieu: [], centre: [], quadrant: [], controle: [] };
  const segMilieux = (pts, ferme) => { for (let i = 0; i < pts.length - (ferme ? 0 : 1); i++) r.milieu.push(lerp(pts[i], pts[(i + 1) % pts.length], 0.5)); };
  if (e.type === 'ligne') { r.fin.push(e.a, e.b); r.milieu.push(lerp(e.a, e.b, 0.5)); }
  if (e.type === 'poly') { r.fin.push(...e.pts); segMilieux(e.pts, e.ferme); if (e.ferme) r.centre.push(centroide(e.pts)); }
  if (e.type === 'chemin') { r.fin.push(e.pts[0], e.pts[e.pts.length - 1]); r.controle.push(...(e.sommets || [])); }
  if (e.type === 'rect') {
    const c = [[e.x, e.y], [e.x + e.w, e.y], [e.x + e.w, e.y + e.h], [e.x, e.y + e.h]];
    r.fin.push(...c); segMilieux(c, true); r.centre.push([e.x + e.w / 2, e.y + e.h / 2]);
  }
  if (e.type === 'cercle') { r.centre.push([e.cx, e.cy]); for (let i = 0; i < 4; i++) r.quadrant.push([e.cx + e.r * Math.cos((i * Math.PI) / 2), e.cy + e.r * Math.sin((i * Math.PI) / 2)]); }
  if (e.type === 'arc') {
    r.fin.push(...extremitesArc(e)); r.milieu.push(milieuArc(e)); r.centre.push(e.c);
    for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; if (normAngle(a - e.a0) <= balayage(e)) r.quadrant.push(pointArc(e, a)); }
  }
  if (e.type === 'courbe') { const s = echantillonner(e)[0].pts; r.fin.push(s[0], s[s.length - 1]); r.controle.push(...e.pts); }
  if (e.type === 'trait') { const s = traitLisse(e); if (!e.ferme) r.fin.push(s[0], s[s.length - 1]); }
  if (e.type === 'texte') r.fin.push([e.x, e.y]);
  if (e.type === 'region') for (const c of e.contours) r.fin.push(...c.filter((_, i) => i % Math.max(1, Math.floor(c.length / 64)) === 0));
  return r;
}
function centroide(pts) { return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length]; }

// Segments (pour intersection, perpendiculaire, proche)
export function segments(e) {
  const out = [];
  if (e.type === 'texte') { const c = cadreTexte(e); return c.map((p, i) => [p, c[(i + 1) % 4]]); }
  for (const { pts, ferme } of echantillonner(e)) for (let i = 0; i < pts.length - (ferme ? 0 : 1); i++) out.push([pts[i], pts[(i + 1) % pts.length]]);
  return out;
}
export function intersectionSegments([a, b], [c, d]) {
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  return t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 ? [a[0] + t * r[0], a[1] + t * r[1]] : null;
}
export function projeteSurSegment(p, [a, b]) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return [a[0] + t * dx, a[1] + t * dy];
}
export function piedPerpendiculaire(p, [a, b]) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12;
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
  return t >= 0 && t <= 1 ? [a[0] + t * dx, a[1] + t * dy] : null;
}
export function pointsTangents(p, cx, cy, r) {
  const d = Math.hypot(p[0] - cx, p[1] - cy);
  if (d <= r) return [];
  const a = Math.atan2(p[1] - cy, p[0] - cx), b = Math.acos(r / d);
  return [[cx + r * Math.cos(a + b), cy + r * Math.sin(a + b)], [cx + r * Math.cos(a - b), cy + r * Math.sin(a - b)]];
}

// ---------- Transformations (déplacer, tourner, miroir, échelle) : f(point) → point
export function transformer(e, f, { uniforme = 1, conserveRect = false } = {}) {
  const t = JSON.parse(JSON.stringify(e));
  switch (e.type) {
    case 'ligne': t.a = f(e.a); t.b = f(e.b); return t;
    case 'poly': case 'chemin': t.pts = e.pts.map(f); if (e.sommets) t.sommets = e.sommets.map(f); return t;
    case 'courbe': case 'trait': t.pts = e.pts.map(f); return t;
    case 'region': t.contours = e.contours.map((c) => c.map(f)); if (e.meta?.axe) t.meta.axe = e.meta.axe.map(f); return t;
    case 'texte': {
      const a = ((e.angle || 0) * Math.PI) / 180, p0 = f([e.x, e.y]), p1 = f([e.x + Math.cos(a), e.y + Math.sin(a)]);
      t.x = p0[0]; t.y = p0[1]; t.angle = Math.round((Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) * 180) / Math.PI * 1e6) / 1e6; t.h = e.h * uniforme;
      return t;
    }
    case 'cercle': { const c = f([e.cx, e.cy]); t.cx = c[0]; t.cy = c[1]; t.r = e.r * uniforme; return t; }
    case 'arc': { const [p1, p3] = extremitesArc(e); const n = arcTroisPoints(f(p1), f(milieuArc(e)), f(p3)); return n ? { ...t, ...n } : t; }
    case 'rect': {
      if (conserveRect) { const a = f([e.x, e.y]), b = f([e.x + e.w, e.y + e.h]); return { ...t, x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) }; }
      if (e.rayon) return { type: 'region', id: e.id, contours: [echantillonner(e)[0].pts.map(f)] };
      return { type: 'poly', id: e.id, ferme: true, pts: [[e.x, e.y], [e.x + e.w, e.y], [e.x + e.w, e.y + e.h], [e.x, e.y + e.h]].map(f) };
    }
    default: return t;
  }
}
export const translation = (dx, dy) => (p) => [p[0] + dx, p[1] + dy];
export const rotation = (c, a) => (p) => { const x = p[0] - c[0], y = p[1] - c[1]; return [c[0] + x * Math.cos(a) - y * Math.sin(a), c[1] + x * Math.sin(a) + y * Math.cos(a)]; };
export const echelle = (c, s) => (p) => [c[0] + (p[0] - c[0]) * s, c[1] + (p[1] - c[1]) * s];
export const miroir = (a, b) => (p) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12;
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2, q = [a[0] + t * dx, a[1] + t * dy];
  return [2 * q[0] - p[0], 2 * q[1] - p[1]];
};

// ---------- Congé et chanfrein entre deux lignes (les lignes sont raccourcies jusqu'au raccord)
function intersectionDroites(a, b, c, d) {
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
  return [a[0] + t * r[0], a[1] + t * r[1]];
}
function raccord(l1, clic1, l2, clic2, calcul) {
  const P = intersectionDroites(l1.a, l1.b, l2.a, l2.b);
  if (!P) return null;
  // côté gardé de chaque ligne = celui où l'on a cliqué
  const garde = (l, clic) => {
    const pa = dist(P, l.a), pb = dist(P, l.b);
    const loin = pa > pb ? l.a : l.b;
    const u = [(loin[0] - P[0]) / dist(P, loin), (loin[1] - P[1]) / dist(P, loin)];
    const sens = (clic[0] - P[0]) * u[0] + (clic[1] - P[1]) * u[1] >= 0 ? 1 : -1;
    return { u: [u[0] * sens, u[1] * sens], loin: sens > 0 ? loin : (pa > pb ? l.b : l.a) };
  };
  const g1 = garde(l1, clic1), g2 = garde(l2, clic2);
  return calcul(P, g1, g2);
}
export function conge(l1, clic1, l2, clic2, r) {
  return raccord(l1, clic1, l2, clic2, (P, g1, g2) => {
    const cosT = g1.u[0] * g2.u[0] + g1.u[1] * g2.u[1];
    const th = Math.acos(Math.max(-1, Math.min(1, cosT)));
    if (th < 1e-6 || Math.PI - th < 1e-6) return null;
    const t = r / Math.tan(th / 2);
    const T1 = [P[0] + g1.u[0] * t, P[1] + g1.u[1] * t], T2 = [P[0] + g2.u[0] * t, P[1] + g2.u[1] * t];
    const bis = [g1.u[0] + g2.u[0], g1.u[1] + g2.u[1]], lb = Math.hypot(...bis);
    const C = [P[0] + (bis[0] / lb) * (r / Math.sin(th / 2)), P[1] + (bis[1] / lb) * (r / Math.sin(th / 2))];
    const mid = [C[0] - (bis[0] / lb) * r, C[1] - (bis[1] / lb) * r];
    return { l1: { ...l1, a: g1.loin, b: T1 }, l2: { ...l2, a: g2.loin, b: T2 }, arc: { ...arcTroisPoints(T1, mid, T2) } };
  });
}
export function chanfrein(l1, clic1, l2, clic2, d1, d2 = d1) {
  return raccord(l1, clic1, l2, clic2, (P, g1, g2) => {
    const T1 = [P[0] + g1.u[0] * d1, P[1] + g1.u[1] * d1], T2 = [P[0] + g2.u[0] * d2, P[1] + g2.u[1] * d2];
    return { l1: { ...l1, a: g1.loin, b: T1 }, l2: { ...l2, a: g2.loin, b: T2 }, ligne: { type: 'ligne', a: T1, b: T2 } };
  });
}

// ---------- Congé / chanfrein sur UN sommet d'une polyligne (l'angle cliqué seulement)
export function sommetsDe(e) {
  if (e.type === 'rect') return { pts: [[e.x, e.y], [e.x + e.w, e.y], [e.x + e.w, e.y + e.h], [e.x, e.y + e.h]], ferme: true };
  if (e.type === 'poly' || e.type === 'chemin') return { pts: e.pts.map((p) => p.slice()), ferme: !!e.ferme };
  if (e.type === 'region' && e.contours.length === 1) return { pts: e.contours[0].map((p) => p.slice()), ferme: true };
  return null;
}
function coin(pts, i, ferme) {
  const n = pts.length;
  if (!ferme && (i === 0 || i === n - 1)) return null;
  const P = pts[i], A = pts[(i - 1 + n) % n], B = pts[(i + 1) % n];
  const la = dist(P, A), lb = dist(P, B);
  if (la < 1e-9 || lb < 1e-9) return null;
  const u1 = [(A[0] - P[0]) / la, (A[1] - P[1]) / la], u2 = [(B[0] - P[0]) / lb, (B[1] - P[1]) / lb];
  const th = Math.acos(Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1])));
  if (th < 1e-3 || Math.PI - th < 1e-3) return null;
  return { P, u1, u2, th, la, lb };
}
export function arrondirSommet(pts, i, r, ferme) {
  const c = coin(pts, i, ferme);
  if (!c) return null;
  const { P, u1, u2, th } = c;
  const t = Math.min(r / Math.tan(th / 2), c.la * 0.999, c.lb * 0.999);
  const rr = t * Math.tan(th / 2);
  const T1 = [P[0] + u1[0] * t, P[1] + u1[1] * t], T2 = [P[0] + u2[0] * t, P[1] + u2[1] * t];
  const bis = [u1[0] + u2[0], u1[1] + u2[1]], lb = Math.hypot(...bis);
  const C = [P[0] + (bis[0] / lb) * (rr / Math.sin(th / 2)), P[1] + (bis[1] / lb) * (rr / Math.sin(th / 2))];
  let a0 = Math.atan2(T1[1] - C[1], T1[0] - C[0]), a1 = Math.atan2(T2[1] - C[1], T2[0] - C[0]);
  let d = a1 - a0; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
  const n = Math.max(6, Math.ceil(Math.abs(d) / (Math.PI / 24)));
  const arc = Array.from({ length: n + 1 }, (_, k) => [C[0] + rr * Math.cos(a0 + (d * k) / n), C[1] + rr * Math.sin(a0 + (d * k) / n)]);
  return [...pts.slice(0, i), ...arc, ...pts.slice(i + 1)];
}
export function chanfreinSommet(pts, i, d, ferme) {
  const c = coin(pts, i, ferme);
  if (!c) return null;
  const { P, u1, u2 } = c;
  const t1 = Math.min(d, c.la * 0.999), t2 = Math.min(d, c.lb * 0.999);
  return [...pts.slice(0, i), [P[0] + u1[0] * t1, P[1] + u1[1] * t1], [P[0] + u2[0] * t2, P[1] + u2[1] * t2], ...pts.slice(i + 1)];
}

// ---------- Décalage d'une courbe ouverte (normale par sommet), côté choisi par le signe
export function decalerOuvert(pts, d) {
  const n = pts.length, out = [];
  const normale = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; };
  for (let i = 0; i < n; i++) {
    const n1 = i > 0 ? normale(pts[i - 1], pts[i]) : null, n2 = i < n - 1 ? normale(pts[i], pts[i + 1]) : null;
    let m = n1 && n2 ? [n1[0] + n2[0], n1[1] + n2[1]] : n1 || n2;
    const lm = Math.hypot(...m) || 1;
    m = [m[0] / lm, m[1] / lm];
    const cos = n1 && n2 ? Math.max(0.25, m[0] * n1[0] + m[1] * n1[1]) : 1;
    out.push([pts[i][0] + (m[0] * d) / cos, pts[i][1] + (m[1] * d) / cos]);
  }
  return out;
}

// Épaissir une courbe ouverte → région fermée ; garde l'axe (fibre neutre) pour calculer le développé du panneau cintré
export function epaissir(e, ep, cote = 1) {
  const pts = echantillonner(e)[0].pts;
  const off = decalerOuvert(pts, ep * cote);
  const contour = [...pts, ...off.reverse()];
  const c = aire(contour) < 0 ? contour.reverse() : contour;
  const axe = decalerOuvert(pts, (ep * cote) / 2);
  return { type: 'region', contours: [c], meta: { cintre: true, ep, developpe: Math.round(longueurPolyligne(axe, false)), axe } };
}

// Joindre des entités ouvertes qui se touchent par leurs extrémités (tolérance 0,5 mm)
export function joindre(ents, tol = 0.5) {
  const morceaux = ents.flatMap((e) => echantillonner(e).filter((p) => !p.ferme).map((p) => p.pts.slice()));
  if (!morceaux.length) return null;
  let chaine = morceaux.shift();
  let progres = true;
  while (morceaux.length && progres) {
    progres = false;
    for (let i = 0; i < morceaux.length; i++) {
      const m = morceaux[i], deb = chaine[0], fin = chaine[chaine.length - 1];
      if (dist(fin, m[0]) < tol) chaine = [...chaine, ...m.slice(1)];
      else if (dist(fin, m[m.length - 1]) < tol) chaine = [...chaine, ...m.reverse().slice(1)];
      else if (dist(deb, m[m.length - 1]) < tol) chaine = [...m, ...chaine.slice(1)];
      else if (dist(deb, m[0]) < tol) chaine = [...m.reverse(), ...chaine.slice(1)];
      else continue;
      morceaux.splice(i, 1); progres = true; break;
    }
  }
  const ferme = dist(chaine[0], chaine[chaine.length - 1]) < tol;
  if (ferme) chaine.pop();
  const sommets = ents.flatMap((e) => (e.type === 'ligne' ? [e.a, e.b] : e.type === 'arc' ? extremitesArc(e) : []));
  return { type: 'chemin', pts: chaine, ferme, sommets, restants: morceaux.length };
}

// Éclater en lignes
export function eclater(e) {
  if (e.type === 'ligne') return [e];
  if (e.type === 'arc' || e.type === 'cercle' || e.type === 'courbe' || e.type === 'trait' || e.type === 'texte') return [e];
  return echantillonner(e).flatMap(({ pts, ferme }) => {
    const ls = [];
    for (let i = 0; i < pts.length - (ferme ? 0 : 1); i++) ls.push({ type: 'ligne', a: pts[i], b: pts[(i + 1) % pts.length] });
    return ls;
  });
}

// Contours prêts à extruder : profondeur d'imbrication paire = extérieur (sens trigo), impaire = trou (sens horaire)
export function contoursPourExtrusion(ents) {
  const cs = ents.flatMap(contoursFermes);
  return cs.map((c) => {
    const prof = cs.filter((o) => o !== c && dedans(c[0], o)).length;
    const exterieur = prof % 2 === 0;
    return (aire(c) > 0) === exterieur ? c : [...c].reverse();
  });
}

// ---------- Zones fermées (comme les « profils » de Fusion) : toutes les surfaces délimitées par des traits qui se croisent,
// même ouverts (2 lignes + 2 lignes = un rectangle). Graphe planaire : on coupe aux croisements, on enlève les bouts
// pendants, on suit les faces. Rend [{ contours: [extérieur (aire > 0), trous (aire < 0)…], aire }].
export function zonesFermees(entites) {
  const segs = [];
  for (const e of entites) {
    if (e.type === 'texte') continue;
    for (const { pts, ferme } of echantillonner(e)) {
      const l = ferme ? [...pts, pts[0]] : pts;
      for (let i = 0; i < l.length - 1; i++) if (Math.hypot(l[i + 1][0] - l[i][0], l[i + 1][1] - l[i][1]) > 1e-6) segs.push({ a: l[i], b: l[i + 1], t: [0, 1] });
    }
  }
  if (segs.length > 6000) return [];
  // croisements (balayage sur x)
  const bx = segs.map((s, i) => ({ i, x0: Math.min(s.a[0], s.b[0]), x1: Math.max(s.a[0], s.b[0]), y0: Math.min(s.a[1], s.b[1]), y1: Math.max(s.a[1], s.b[1]) })).sort((p, q) => p.x0 - q.x0);
  const eps = 1e-9, tol = 0.02;
  for (let m = 0; m < bx.length; m++) {
    const P = bx[m], s = segs[P.i];
    for (let n = m + 1; n < bx.length && bx[n].x0 <= P.x1 + tol; n++) {
      const Q = bx[n];
      if (Q.y0 > P.y1 + tol || Q.y1 < P.y0 - tol) continue;
      const r = segs[Q.i];
      const dx1 = s.b[0] - s.a[0], dy1 = s.b[1] - s.a[1], dx2 = r.b[0] - r.a[0], dy2 = r.b[1] - r.a[1];
      const den = dx1 * dy2 - dy1 * dx2, L1 = Math.hypot(dx1, dy1), L2 = Math.hypot(dx2, dy2);
      if (Math.abs(den) < eps * L1 * L2) continue; // parallèles
      const t = ((r.a[0] - s.a[0]) * dy2 - (r.a[1] - s.a[1]) * dx2) / den, u = ((r.a[0] - s.a[0]) * dy1 - (r.a[1] - s.a[1]) * dx1) / den;
      const et = tol / L1, eu = tol / L2;
      if (t < -et || t > 1 + et || u < -eu || u > 1 + eu) continue;
      s.t.push(Math.max(0, Math.min(1, t))); r.t.push(Math.max(0, Math.min(1, u)));
    }
  }
  // sommets (fusionnés à 0,05 mm près) et arêtes
  const som = [], cle = new Map(), q = 0.05;
  const idx = (p) => {
    const k = Math.round(p[0] / q) + ',' + Math.round(p[1] / q);
    if (!cle.has(k)) { cle.set(k, som.length); som.push(p); }
    return cle.get(k);
  };
  const voisins = new Map(), arete = new Set();
  const lier = (i, j) => {
    if (i === j) return;
    const k = i < j ? i + ':' + j : j + ':' + i;
    if (arete.has(k)) return;
    arete.add(k);
    (voisins.get(i) || voisins.set(i, new Set()).get(i)).add(j);
    (voisins.get(j) || voisins.set(j, new Set()).get(j)).add(i);
  };
  for (const s of segs) {
    const ts = [...new Set(s.t.map((t) => Math.round(t * 1e7) / 1e7))].sort((a, b) => a - b);
    let prec = null;
    for (const t of ts) { const i = idx([s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t]); if (prec !== null) lier(prec, i); prec = i; }
  }
  // bouts pendants
  const pile = [...voisins.keys()].filter((i) => voisins.get(i).size < 2);
  while (pile.length) {
    const i = pile.pop(), vs = voisins.get(i);
    if (!vs) continue;
    for (const j of vs) { const w = voisins.get(j); w.delete(i); if (w.size === 1) pile.push(j); }
    voisins.delete(i);
  }
  // voisins triés par angle ; faces : en arrivant en v depuis u, on prend le voisin juste avant u (sens horaire)
  const tri = new Map();
  for (const [i, vs] of voisins) tri.set(i, [...vs].sort((a, b) => Math.atan2(som[a][1] - som[i][1], som[a][0] - som[i][0]) - Math.atan2(som[b][1] - som[i][1], som[b][0] - som[i][0])));
  const vu = new Set(), faces = [];
  for (const [u0, vs] of tri) for (const v0 of vs) {
    if (vu.has(u0 + '>' + v0)) continue;
    const cyc = [];
    let u = u0, v = v0, n = 0;
    while (!vu.has(u + '>' + v) && n++ < 100000) {
      vu.add(u + '>' + v); cyc.push(som[u]);
      const l = tri.get(v), k = l.indexOf(u), w = l[(k - 1 + l.length) % l.length];
      u = v; v = w;
    }
    if (cyc.length > 2) faces.push({ pts: cyc, aire: aire(cyc) });
  }
  const pleines = faces.filter((f) => f.aire > 1e-6), bords = faces.filter((f) => f.aire < -1e-6);
  // c strictement dans la face f : un de ses points hors du bord de f est à l'intérieur (un contour n'est pas « dans » sa propre face)
  for (const f of faces) f.cles = new Set(f.pts.map((p) => p[0] + ',' + p[1]));
  const dans = (c, f) => { const q = c.pts.find((p) => !f.cles.has(p[0] + ',' + p[1])); return !!q && dedans(q, f.pts); };
  return pleines.map((f) => {
    const autres = pleines.filter((g) => g !== f && g.aire < f.aire && dans(g, f));
    const trous = bords.filter((h) => -h.aire < f.aire && dans(h, f) && !autres.some((g) => dans(h, g)));
    return { contours: [f.pts, ...trous.map((h) => h.pts)], aire: f.aire + trous.reduce((s, h) => s + h.aire, 0) };
  });
}
// zone fermée sous le point p (la plus petite qui le contient, hors de ses trous)
export function zoneAuPoint(zones, p) {
  return zones.filter((z) => dedans(p, z.contours[0]) && !z.contours.slice(1).some((h) => dedans(p, h))).sort((a, b) => a.aire - b.aire)[0] || null;
}

// calque de l'esquisse qui passe le plus près du point p (pour ranger une surface choisie avec ses traits)
export function calqueVoisin(ents, p) {
  let best = null, dmin = Infinity;
  for (const e of ents) for (const { pts } of echantillonner(e)) for (const q of pts) { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < dmin) { dmin = d; best = e; } }
  return best?.calque;
}

// Tout ce qui peut être pris sous un clic pour Extruder / Percer : la surface entre les traits (la plus petite)
// et chaque forme fermée entière qui contient le point (le grand rectangle, même coupé par d'autres traits).
// Une forme identique à la surface n'est proposée qu'une fois. Ordre : surface, puis formes de la plus petite à la plus grande.
const NOMS_FORMES = { poly: 'polyligne', rect: 'rectangle', cercle: 'cercle', courbe: 'courbe', trait: 'trait à main levée', chemin: 'contour', region: 'région', ellipse: 'ellipse' };
export function candidatsSurface(ents, zones, p) {
  const z = zoneAuPoint(zones, p), out = z ? [{ zone: z }] : [];
  const formes = [];
  for (const e of ents) {
    if (e.meta?.profil || e.type === 'texte') continue;
    const cs = contoursFermes(e);
    if (!cs.length || !dedans(p, cs[0]) || cs.slice(1).some((h) => dedans(p, h))) continue;
    const a = Math.abs(aire(cs[0])) - cs.slice(1).reduce((s, h) => s + Math.abs(aire(h)), 0);
    if (z && z.contours.length === cs.length && Math.abs(a - Math.abs(z.aire)) < Math.max(1, Math.abs(z.aire) * 0.005)) { out[0].entite = e.id; continue; }
    if (formes.some((f) => Math.abs(f.zone.aire - a) < 0.5)) continue;
    formes.push({ zone: { contours: cs, aire: a, entite: e.id }, entite: e.id, type: e.type });
  }
  return [...out, ...formes.sort((x, y) => x.zone.aire - y.zone.aire)];
}
export function libelleSurface(c) {
  const b = boite({ type: 'region', contours: c.zone.contours }), r = (v) => Math.round(v * 10) / 10;
  const dim = `${r(b.x1 - b.x0)} × ${r(b.y1 - b.y0)}`;
  if (c.type) return `Forme entière ${c.entite} (${NOMS_FORMES[c.type] || c.type}) · ${dim}`;
  return `${c.zone.contours.length > 1 ? 'Surface avec trou(s)' : 'Surface entre les traits'} · ${dim}`;
}

// Plans d'esquisse (repère meuble, mm) : sol (horizontal, decal = hauteur), face (vertical XY, decal = profondeur z),
// cote (vertical YZ, decal = x ; u = -z, v = y, comme vu de droite). sens = côté de la matière vers lequel la face regarde (±1).
export function plan3d(pl = {}) {
  const t = pl.type || 'sol', d = pl.decal || 0;
  if (t === 'face') return { axe: 2, en3d: ([u, v], o = 0) => [u, v, d + o], de3d: ([x, y]) => [x, y], delta: ([dx, dy, dz]) => [dx, dy, dz] };
  if (t === 'cote') return { axe: 0, en3d: ([u, v], o = 0) => [d + o, v, -u], de3d: ([, y, z]) => [-z, y], delta: ([dx, dy, dz]) => [-dz, dy, dx] };
  return { axe: 1, en3d: ([u, v], o = 0) => [u, d + o, -v], de3d: ([x, , z]) => [x, -z], delta: ([dx, dy, dz]) => [dx, -dz, dy] };
}
export const clePlan = (pl) => `${pl?.type || 'sol'}:${pl?.decal || 0}`;
// décalage d'affichage des traits au-dessus de leur plan (évite qu'ils se noient dans la face d'une pièce)
export const decalAffichage = (pl) => ((pl?.type || 'sol') === 'sol' ? 1.5 : pl?.piece ? 0.6 : 0) * (pl?.sens || 1);

// Segments [a, b] en vrac → boucles fermées (pour récupérer le bord d'une face, comme DupFaceBorder)
export function boucles(segs, tol = 0.05) {
  const cle = ([x, y]) => `${Math.round(x / tol)}:${Math.round(y / tol)}`, adj = new Map(), pts = new Map();
  for (const [a, b] of segs) {
    const ka = cle(a), kb = cle(b); if (ka === kb) continue;
    pts.set(ka, a); pts.set(kb, b);
    (adj.get(ka) || adj.set(ka, []).get(ka)).push(kb); (adj.get(kb) || adj.set(kb, []).get(kb)).push(ka);
  }
  const vu = new Set(), res = [], k2 = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
  for (const [k0, vs] of adj) for (const k1 of vs) {
    if (vu.has(k2(k0, k1))) continue;
    const chemin = [k0]; let prec = k0, cur = k1; vu.add(k2(k0, k1));
    while (cur !== k0) {
      chemin.push(cur);
      const suiv = (adj.get(cur) || []).find((k) => k !== prec && !vu.has(k2(cur, k)));
      if (!suiv) break;
      vu.add(k2(cur, suiv)); prec = cur; cur = suiv;
    }
    if (cur === k0 && chemin.length > 2) res.push(chemin.map((k) => pts.get(k)));
  }
  return res;
}
// le plus grand contour (bord extérieur)
export function bordExterieur(contours) { return contours.slice().sort((a, b) => Math.abs(aire(b)) - Math.abs(aire(a)))[0] || null; }
