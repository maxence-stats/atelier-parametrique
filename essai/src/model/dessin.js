// Dessin 2D paramétrique (inspiré des outils Rhino les plus utilisés) :
// Rectangle, Cercle, Polyligne · Décaler (Offset) · Union / Différence / Intersection (CurveBoolean) · Aligner.
// Les formes « rect » et « cercle » restent paramétriques (cotes modifiables) ; un résultat d'opération devient un contour libre.
// Unités : mm, repère y vers le haut.

// Bibliothèque embarquée (lib/clipper.js, déjà dans Atelier.html) ; Internet seulement en dernier recours.
const URLS_CLIPPER = ['lib/clipper.js', 'https://cdn.jsdelivr.net/npm/clipper-lib@6.4.2/clipper.js'];
let promesse;
export function chargerScript(urls, global) {
  return urls.reduce((p, url) => p.catch(() => new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = url;
    s.onload = () => (window[global] ? ok(window[global]) : ko(new Error(url)));
    s.onerror = () => { s.remove(); ko(new Error(url)); };
    document.head.appendChild(s);
  })), Promise.reject(new Error('aucune source')));
}
export function chargerClipper() {
  if (window.ClipperLib) return Promise.resolve(window.ClipperLib);
  promesse ||= chargerScript(URLS_CLIPPER, 'ClipperLib').catch(() => { promesse = null; throw new Error('Impossible de charger la bibliothèque de géométrie (dossier lib/ absent ?)'); });
  return promesse;
}

const ECH = 100; // précision Clipper : 0,01 mm

// Contours (liste de polygones [[x,y],...]) d'une forme. Un contour dans le sens horaire est un trou.
export function contours(f) {
  if (f.type === 'rect') {
    const { x, y, w, h } = f;
    return [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]];
  }
  if (f.type === 'cercle') {
    const n = Math.max(24, Math.min(96, Math.round(f.r / 3)));
    return [Array.from({ length: n }, (_, i) => [f.cx + f.r * Math.cos((2 * Math.PI * i) / n), f.cy + f.r * Math.sin((2 * Math.PI * i) / n)])];
  }
  return f.contours;
}

export function aire(c) {
  let a = 0;
  for (let i = 0; i < c.length; i++) { const [x1, y1] = c[i], [x2, y2] = c[(i + 1) % c.length]; a += x1 * y2 - x2 * y1; }
  return a / 2;
}

export function boiteForme(f) {
  const pts = contours(f).flat();
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

const versClipper = (cs) => cs.map((c) => c.map(([x, y]) => ({ X: Math.round(x * ECH), Y: Math.round(y * ECH) })));
const depuisClipper = (ps) => ps.map((p) => p.map((q) => [q.X / ECH, q.Y / ECH]));

// Opération booléenne entre la première forme (sujet) et les suivantes (outils)
export function booleen(C, formes, op) {
  const c = new C.Clipper();
  c.AddPaths(versClipper(contours(formes[0])), C.PolyType.ptSubject, true);
  for (const f of formes.slice(1)) c.AddPaths(versClipper(contours(f)), C.PolyType.ptClip, true);
  const type = { union: C.ClipType.ctUnion, difference: C.ClipType.ctDifference, intersection: C.ClipType.ctIntersection }[op];
  const sol = new C.Paths();
  c.Execute(type, sol, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
  return depuisClipper(sol);
}

// Décalage (offset) : distance positive vers l'extérieur, négative vers l'intérieur. Angles vifs conservés.
export function decaler(C, f, d) {
  const co = new C.ClipperOffset(2, 0.25 * ECH);
  co.AddPaths(versClipper(contours(f)), C.JoinType.jtMiter, C.EndType.etClosedPolygon);
  const sol = new C.Paths();
  co.Execute(sol, d * ECH);
  return depuisClipper(sol);
}

// Aligner les formes sélectionnées sur la première (comme « Aligner » de Rhino)
export function aligner(formes, mode) {
  const ref = boiteForme(formes[0]);
  for (const f of formes.slice(1)) {
    const b = boiteForme(f);
    let dx = 0, dy = 0;
    if (mode === 'gauche') dx = ref.x0 - b.x0;
    if (mode === 'droite') dx = ref.x1 - b.x1;
    if (mode === 'centreH') dx = (ref.x0 + ref.x1) / 2 - (b.x0 + b.x1) / 2;
    if (mode === 'bas') dy = ref.y0 - b.y0;
    if (mode === 'haut') dy = ref.y1 - b.y1;
    if (mode === 'centreV') dy = (ref.y0 + ref.y1) / 2 - (b.y0 + b.y1) / 2;
    deplacer(f, dx, dy);
  }
}

export function deplacer(f, dx, dy) {
  if (f.type === 'rect') { f.x += dx; f.y += dy; }
  else if (f.type === 'cercle') { f.cx += dx; f.cy += dy; }
  else f.contours = f.contours.map((c) => c.map(([x, y]) => [x + dx, y + dy]));
}

// Prépare une pièce à extruder : contours ramenés à l'origine (coin bas-gauche de la boîte)
export function pourExtrusion(formes) {
  const cs = formes.flatMap(contours);
  const pts = cs.flat();
  const x0 = Math.min(...pts.map((p) => p[0])), y0 = Math.min(...pts.map((p) => p[1]));
  const x1 = Math.max(...pts.map((p) => p[0])), y1 = Math.max(...pts.map((p) => p[1]));
  return { contours: cs.map((c) => c.map(([x, y]) => [Math.round((x - x0) * 10) / 10, Math.round((y - y0) * 10) / 10])), L: Math.round(x1 - x0), H: Math.round(y1 - y0) };
}
