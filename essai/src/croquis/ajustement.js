// Croquis → courbe : lissage d'un trait à main levée et ajustement d'une B-spline à points de contrôle.
// Tout est déterministe (même trait = même résultat), local, sans dépendance. Unités : mm.
// La B-spline produite est exactement celle qu'affiche le Dessin (geometrie.js, courbe « ctrl ») :
// degré 3, nœuds uniformes, bloquée aux extrémités si ouverte, périodique si fermée.

const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

export function longueur(pts, ferme = false) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]);
  return ferme && pts.length > 2 ? L + dist(pts[pts.length - 1], pts[0]) : L;
}

// Points régulièrement espacés le long de la polyligne (n points ; fermée : le dernier ne répète pas le premier)
export function reechantillonner(pts, n, ferme = false) {
  const P = ferme ? [...pts, pts[0]] : pts;
  if (P.length < 2) return pts.map((p) => [p[0], p[1]]);
  const S = [0];
  for (let i = 1; i < P.length; i++) S.push(S[i - 1] + dist(P[i - 1], P[i]));
  const L = S[S.length - 1];
  if (L < 1e-9) return [[P[0][0], P[0][1]]];
  const out = [], nb = ferme ? n : n - 1;
  let j = 1;
  for (let i = 0; i < n; i++) {
    const s = (L * i) / nb;
    while (j < S.length - 1 && S[j] < s) j++;
    const k = (s - S[j - 1]) / (S[j] - S[j - 1] || 1);
    out.push([P[j - 1][0] + (P[j][0] - P[j - 1][0]) * k, P[j - 1][1] + (P[j][1] - P[j - 1][1]) * k]);
  }
  return out;
}

// Lissage non destructif : le trait brut n'est jamais modifié, on en dérive une polyligne.
// force 0 à 100 : largeur du lissage, proportionnelle à la longueur du trait (même rendu quel que soit le zoom).
// Ouvert : les deux extrémités restent exactement où elles ont été posées.
export function lisser(pts, force = 30, ferme = false) {
  if (pts.length < 3) return pts.map((p) => [p[0], p[1]]);
  const L = longueur(pts, ferme);
  const n = Math.max(8, Math.min(600, Math.round(L / 1.5)));
  const R = reechantillonner(pts, n, ferme);
  const f = Math.max(0, Math.min(100, force)) / 100;
  const sigma = ((f * f * 0.06 * L) / L) * n; // en nombre de points
  if (sigma < 0.3) return R;
  const w = Math.ceil(3 * sigma), K = Array.from({ length: 2 * w + 1 }, (_, i) => Math.exp(-((i - w) ** 2) / (2 * sigma * sigma)));
  // ouvert : au-delà des bouts, le trait est prolongé par symétrie autour de son extrémité (2·P0 − P) ;
  // l'extrémité reste exactement en place et le lissage agit jusqu'au bout
  const A = R[0], B = R[n - 1];
  const pt = (j) => (ferme ? R[(j % n + n) % n] : j < 0 ? (j < -(n - 1) ? A : [2 * A[0] - R[-j][0], 2 * A[1] - R[-j][1]]) : j > n - 1 ? (j > 2 * (n - 1) ? B : [2 * B[0] - R[2 * (n - 1) - j][0], 2 * B[1] - R[2 * (n - 1) - j][1]]) : R[j]);
  return R.map((p, i) => {
    if (!ferme && (i === 0 || i === n - 1)) return p;
    let x = 0, y = 0, s = 0;
    for (let d = -w; d <= w; d++) { const q = pt(i + d), c = K[d + w]; x += q[0] * c; y += q[1] * c; s += c; }
    return [x / s, y / s];
  });
}

// ---------- B-spline cubique uniforme, mêmes nœuds que geometrie.js
function noeudsEtDomaine(n, ferme) {
  const k = Math.min(3, n - 1);
  if (ferme) { const m = n + k; return { k, m, U: Array.from({ length: m + k + 1 }, (_, i) => i), t0: k, t1: m }; }
  const m = n, U = [...Array(k + 1).fill(0), ...Array.from({ length: m - k - 1 }, (_, i) => i + 1), ...Array(k + 1).fill(m - k)];
  return { k, m, U, t0: 0, t1: m - k };
}
// Valeurs des fonctions de base non nulles en t : [{ j, v }] (j replié sur 0..n-1 si fermée)
function bases(t, n, ferme, D) {
  const { k, m, U } = D;
  if (t >= D.t1) t = D.t1 - 1e-9;
  let s = k;
  while (s < m - 1 && t >= U[s + 1]) s++;
  // Cox-de Boor (algorithme A2.2 de The NURBS Book)
  const N = [1], g = [], d = [];
  for (let r = 1; r <= k; r++) {
    g[r] = t - U[s + 1 - r]; d[r] = U[s + r] - t;
    let sauve = 0;
    for (let q = 0; q < r; q++) {
      const tmp = N[q] / (d[q + 1] + g[r - q] || 1);
      N[q] = sauve + d[q + 1] * tmp;
      sauve = g[r - q] * tmp;
    }
    N[r] = sauve;
  }
  return N.map((v, q) => ({ j: ferme ? (s - k + q) % n : s - k + q, v }));
}
export function evaluer(ctrl, ferme, t) {
  const D = noeudsEtDomaine(ctrl.length, ferme);
  let x = 0, y = 0;
  for (const { j, v } of bases(t, ctrl.length, ferme, D)) { x += ctrl[j][0] * v; y += ctrl[j][1] * v; }
  return [x, y];
}
// Polyligne fine de la courbe (pour mesurer les écarts)
export function echantillonnerBSpline(ctrl, ferme, parTravee = 24) {
  const D = noeudsEtDomaine(ctrl.length, ferme), nb = parTravee * (D.t1 - D.t0);
  return Array.from({ length: nb + (ferme ? 0 : 1) }, (_, i) => evaluer(ctrl, ferme, D.t0 + ((D.t1 - D.t0) * i) / nb));
}

// Résolution d'un petit système linéaire (Gauss, pivot partiel)
function resoudre(A, b) {
  const n = b.length, M = A.map((l, i) => [...l, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
    [M[c], M[p]] = [M[p], M[c]];
    const v = M[c][c] || 1e-12;
    for (let i = c + 1; i < n; i++) { const f = M[i][c] / v; if (f) for (let j = c; j <= n; j++) M[i][j] -= f * M[c][j]; }
  }
  const x = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / (M[i][i] || 1e-12); }
  return x;
}

// Distance d'un point à une polyligne
export function distancePolyligne(p, poly, ferme = false) {
  let best = Infinity;
  for (let i = 0; i < poly.length - (ferme ? 0 : 1); i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
    best = Math.min(best, Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]));
  }
  return best;
}
// Écart maximum entre deux tracés (distance de Hausdorff, échantillonnée), et où il se trouve
export function ecart(a, b, ferme = false) {
  let max = 0, ou = a[0];
  for (const p of a) { const d = distancePolyligne(p, b, ferme); if (d > max) { max = d; ou = p; } }
  for (const p of b) { const d = distancePolyligne(p, a, ferme); if (d > max) { max = d; ou = p; } }
  return { max, ou };
}

// Ajustement par moindres carrés à n points de contrôle. Ouverte : extrémités imposées.
function ajusterN(pts, n, ferme) {
  const D = noeudsEtDomaine(n, ferme);
  // paramètres : longueur de corde, puis corrigés par projection sur la courbe obtenue
  const S = [0];
  for (let i = 1; i < pts.length; i++) S.push(S[i - 1] + dist(pts[i - 1], pts[i]));
  const Ltot = ferme ? S[S.length - 1] + dist(pts[pts.length - 1], pts[0]) : S[S.length - 1];
  let T = S.map((s) => D.t0 + ((D.t1 - D.t0) * s) / (Ltot || 1));
  let ctrl = null;
  for (let passe = 0; passe < 4; passe++) {
    const libres = ferme ? [...Array(n).keys()] : [...Array(n).keys()].slice(1, -1), idx = new Map(libres.map((j, i) => [j, i])), nl = libres.length;
    const AtA = Array.from({ length: nl }, () => Array(nl).fill(0)), bx = Array(nl).fill(0), by = Array(nl).fill(0);
    pts.forEach((p, i) => {
      const B = bases(T[i], n, ferme, D);
      let rx = p[0], ry = p[1];
      if (!ferme) for (const { j, v } of B) if (j === 0 || j === n - 1) { const q = j === 0 ? pts[0] : pts[pts.length - 1]; rx -= v * q[0]; ry -= v * q[1]; }
      for (const a of B) {
        if (!idx.has(a.j)) continue;
        const ia = idx.get(a.j);
        bx[ia] += a.v * rx; by[ia] += a.v * ry;
        for (const c of B) if (idx.has(c.j)) AtA[ia][idx.get(c.j)] += a.v * c.v;
      }
    });
    // léger lissage (différences secondes) : évite les points de contrôle aberrants quand le trait est court
    const lam = 1e-4 * (AtA.reduce((s, l, i) => s + l[i], 0) / (nl || 1));
    for (let i = 0; i < nl; i++) { AtA[i][i] += 2 * lam; if (i > 0) AtA[i][i - 1] -= lam; if (i < nl - 1) AtA[i][i + 1] -= lam; }
    const X = resoudre(AtA.map((l) => l.slice()), bx), Y = resoudre(AtA.map((l) => l.slice()), by);
    ctrl = Array.from({ length: n }, (_, j) => (idx.has(j) ? [X[idx.get(j)], Y[idx.get(j)]] : j === 0 ? [...pts[0]] : [...pts[pts.length - 1]]));
    // correction des paramètres : chaque point va au t le plus proche (recherche locale)
    const fin = echantillonnerBSpline(ctrl, ferme, 32), nb = fin.length, pas = (D.t1 - D.t0) / (ferme ? nb : nb - 1);
    let dernier = 0;
    T = pts.map((p, i) => {
      if (!ferme && (i === 0 || i === pts.length - 1)) return i === 0 ? D.t0 : D.t1;
      let best = dernier, bd = Infinity;
      for (let q = Math.max(0, dernier - 8); q < nb; q++) { const d = dist(p, fin[q]); if (d < bd) { bd = d; best = q; } else if (q > dernier + 40 && d > 4 * bd) break; }
      dernier = best;
      return D.t0 + best * pas;
    });
  }
  return ctrl;
}

// Courbe à points de contrôle la plus simple qui reste à « tol » mm du tracé (ou exactement n points si demandé)
export function ajusterBSpline(pts, { ferme = false, tol = 1, n = null, nMax = 60 } = {}) {
  const P = reechantillonner(pts, Math.max(12, Math.min(400, pts.length)), ferme);
  const r2 = (p) => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100];
  const essai = (k) => { const c = ajusterN(P, k, ferme).map(r2); return { ctrl: c, ...ecart(P, echantillonnerBSpline(c, ferme), ferme) }; };
  if (n) return essai(Math.max(ferme ? 3 : 2, n));
  // nombre de points croissant, puis on revient au plus petit qui tient la tolérance (dichotomie)
  const paliers = [4, 5, 6, 8, 10, 13, 16, 20, 25, 32, 40, 50, 60].filter((k) => k <= nMax);
  let bas = 3, r = null;
  for (const k of paliers) { r = essai(k); if (r.max <= tol) break; bas = k; }
  if (r.max > tol) return r;
  let haut = r.ctrl.length;
  while (haut - bas > 1) { const mid = Math.floor((bas + haut) / 2), t = essai(mid); if (t.max <= tol) { haut = mid; r = t; } else bas = mid; }
  return r;
}
