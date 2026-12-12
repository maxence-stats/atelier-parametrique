// Croquis 3D : espace épuré pour dessiner au stylet, face par face, façon Feather.
// - Chaque trait est posé sur un plan (coordonnées du plan, en mm) : il existe en vraie 3D,
//   donc vu depuis une autre face on voit sa tranche.
// - « Arête » : on trace un trait droit sur le plan actif ; un nouveau plan s'y accroche
//   (90° par défaut, réglable par pas de 15°) et la vue tourne face à lui.
// - Navigation sans clavier : bouton du stylet (clic droit) maintenu = décaler,
//   molette = zoom sous le stylet, boule en bas à droite = tourner (double-tap = face au plan).
// Données : projet.croquis = { plans:[{id,o,u,v,parent,arete,angle,sens}], actif, traits:[{id,plan,pts,pr,ferme,arete}], compteur }
import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { chargerClipper } from '../model/dessin.js';
import { lisser, reechantillonner, longueur, ajusterBSpline, echantillonnerBSpline } from './ajustement.js';

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const A = (v) => [+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)];
const r1 = (x) => Math.round(x * 10) / 10;
const HAUT = new THREE.Vector3(0, 1, 0);

// styles injectés par le module lui-même : l'onglet reste correct même si le navigateur garde une ancienne feuille de style
const CSS_CROQUIS = `
.vue-croquis { --cq-encre: #1f2023; } html.sombre .vue-croquis { --cq-encre: #eceae4; }
.cq-style { position: absolute; left: 50%; transform: translateX(-50%); bottom: 58px; display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 12px; background: rgba(255,255,255,.9); box-shadow: 0 3px 12px rgba(0,0,0,.12); }
html.sombre .cq-style { background: rgba(38,40,44,.94); }
.cq-ep, .cq-couls { display: flex; gap: 4px; align-items: center; }
.cq-ep button { width: 38px; height: 38px; border: 0; border-radius: 9px; background: transparent; cursor: pointer; display: flex; align-items: center; justify-content: center; }
.cq-ep button i { display: block; width: 20px; border-radius: 3px; background: var(--cq-encre); }
.cq-ep button.actif { background: rgba(200,119,60,.25); }
.cq-couls button { width: 28px; height: 28px; border-radius: 50%; border: 2px solid rgba(127,127,127,.35); background: var(--c); cursor: pointer; padding: 0; }
.cq-couls button.actif { outline: 3px solid #c8773c; outline-offset: 1px; }
.cq-recentes { display: flex; gap: 4px; align-items: center; } .cq-recentes:empty { display: none; }
.cq-recentes button { width: 24px; height: 24px; border-radius: 50%; border: 2px solid rgba(127,127,127,.35); background: var(--c); cursor: pointer; padding: 0; }
.cq-recentes button.actif { outline: 3px solid #c8773c; outline-offset: 1px; }
.cq-perso { height: 36px; padding: 0 12px 0 6px; border-radius: 10px; border: 0; background: rgba(200,119,60,.18); color: inherit; cursor: pointer; position: relative; display: flex; align-items: center; gap: 6px; font: 600 13px var(--police, sans-serif); }
.cq-perso i { width: 24px; height: 24px; border-radius: 50%; background: conic-gradient(#e0574f, #f2c94c, #4caf6a, #4ea3ff, #9b6bd6, #e0574f); }
.cq-perso input { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer; border: 0; padding: 0; }
.cq-cadre { position: absolute; border: 1.5px dashed #4ea3ff; pointer-events: none; }
.cq-cadre[hidden] { display: none; }
.cq-poignee { position: absolute; width: 26px; height: 26px; margin: -13px 0 0 -13px; border-radius: 6px; background: #fff; border: 2.5px solid #4ea3ff; pointer-events: auto; touch-action: none; cursor: nwse-resize; box-shadow: 0 2px 6px rgba(0,0,0,.25); }
.cq-poignee[data-k="1"], .cq-poignee[data-k="3"] { cursor: nesw-resize; }
html.sombre .cq-poignee { background: #2a2c30; }
.cq-echelle { position: absolute; top: -34px; left: 0; padding: 3px 8px; border-radius: 7px; background: #4ea3ff; color: #fff; font: 600 13px var(--mono, monospace); white-space: nowrap; }
.cq-echelle:empty { display: none; }
.cq-fenetre { position: absolute; border: 1.5px solid #4ea3ff; background: rgba(78,163,255,.1); pointer-events: none; }
.cq-fenetre.croise { border-style: dashed; background: rgba(76,175,106,.1); border-color: #4caf6a; }
.cq-reglage { display: none; align-items: center; gap: 6px; font-size: 12.5px; color: inherit; }
.cq-reglage input[type=range] { width: 120px; height: 30px; accent-color: #c8773c; }
.cq-reglage b { min-width: 34px; font: 600 12.5px var(--mono, monospace); }
.cq-style[data-mode="remplir"] .cq-r-stab, .cq-style[data-mode="gomme"] .cq-r-gomme { display: flex; }
.cq-style[data-mode="remplir"] .cq-ep, .cq-style[data-mode="gomme"] .cq-ep, .cq-style[data-mode="gomme"] .cq-couls, .cq-style[data-mode="gomme"] .cq-recentes, .cq-style[data-mode="gomme"] .cq-perso { display: none; }
.cq-curseur { position: absolute; border: 1.5px solid #c8773c; border-radius: 50%; pointer-events: none; transform: translate(-50%, -50%); box-shadow: 0 0 0 1px rgba(255,255,255,.5); }
.cq-curseur[hidden] { display: none; }
.cq-matiere { position: absolute; top: 116px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 14px; background: rgba(255,255,255,.93); box-shadow: 0 4px 18px rgba(0,0,0,.15); color: #2b2c30; }
html.sombre .cq-matiere { background: rgba(38,40,44,.95); color: #e6e4df; }
.cq-matiere button { height: 42px; padding: 0 12px; border: 0; border-radius: 10px; background: rgba(127,127,127,.14); color: inherit; font-size: 14px; cursor: pointer; }
.cq-trace { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }

.cq-copie, .cq-decal { position: absolute; top: 64px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 14px; background: rgba(255,255,255,.93); box-shadow: 0 4px 18px rgba(0,0,0,.15); color: #2b2c30; }
.cq-prof { position: absolute; top: 12px; left: 172px; display: flex; align-items: center; gap: 6px; padding: 5px 8px; border-radius: 12px; background: rgba(255,255,255,.88); box-shadow: 0 3px 12px rgba(0,0,0,.12); color: #2b2c30; }
html.sombre .cq-copie, html.sombre .cq-decal, html.sombre .cq-prof { background: rgba(38,40,44,.95); color: #e6e4df; }
.cq-copie button, .cq-decal button, .cq-prof button { min-width: 46px; height: 42px; padding: 0 10px; border: 0; border-radius: 10px; background: rgba(127,127,127,.14); color: inherit; font-size: 15px; cursor: pointer; }
.cq-decal .ax-x { color: #e0574f; } .cq-decal .ax-y { color: #4caf6a; } .cq-decal .ax-z { color: #4ea3ff; }
.cq-axes { display: flex; gap: 3px; }
.cq-axes button.actif { outline: 2px solid currentColor; background: rgba(127,127,127,.24); }
.cq-copie .cq-ok, .cq-decal .cq-ok { background: #c8773c; color: #fff; }
.cq-prof-n { font-weight: 600; font-size: 13px; margin: 0 2px 0 4px; }
.cq-decal .cq-ext-v, .cq-prof .cq-ext-v { min-width: 96px; font: 600 15px var(--mono, monospace); background: rgba(78,163,255,.16); }

.cq-vues { position: absolute; top: 12px; right: 14px; display: flex; gap: 2px; padding: 4px; border-radius: 12px; background: rgba(255,255,255,.88); box-shadow: 0 3px 12px rgba(0,0,0,.12); }
html.sombre .cq-vues { background: rgba(38,40,44,.92); }
.cq-vues button { height: 40px; min-width: 56px; padding: 0 10px; border: 0; border-radius: 9px; background: transparent; color: #3a3b3f; font: 500 13px var(--police, sans-serif); cursor: pointer; }
html.sombre .cq-vues button { color: #d9d7d2; }
.cq-vues button:hover { background: rgba(127,127,127,.14); }
.cq-vues button.actif { background: #c8773c; color: #fff; }
.cq-diag-btn { top: auto !important; bottom: 14px; right: auto !important; left: 190px; }
.cq-diag { top: auto !important; bottom: 50px; right: auto !important; left: 190px; }

.cq-axe { position: absolute; top: 14px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 14px; background: rgba(255,255,255,.93); box-shadow: 0 4px 18px rgba(0,0,0,.15); color: #2b2c30; }
html.sombre .cq-axe { background: rgba(38,40,44,.95); color: #e6e4df; }
.cq-axe span { font-size: 12px; opacity: .7; margin: 0 4px; }
.cq-axe button { min-width: 54px; height: 46px; border: 0; border-radius: 10px; background: rgba(127,127,127,.14); color: inherit; font: 600 16px sans-serif; cursor: pointer; }
.cq-axe .ax-x { color: #e0574f; } .cq-axe .ax-y { color: #4caf6a; } .cq-axe .ax-z { color: #4ea3ff; }
.cq-axe button.actif { outline: 2px solid currentColor; background: rgba(127,127,127,.22); }
.cq-axe .cq-ok { background: #c8773c; color: #fff; }

@media (max-height: 860px) { .cq-outils { display: grid !important; grid-template-columns: repeat(2, 60px); } .cq-outils button { width: 60px !important; height: 52px !important; } .cq-sep { grid-column: 1 / -1; } }
.cq-outils button.eteint { opacity: .45; }
.cq-outils button[data-a="droit"]:not(.eteint) { background: #c8773c !important; color: #fff !important; }

.cq-ext { position: absolute; top: 14px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 14px; background: rgba(255,255,255,.93); box-shadow: 0 4px 18px rgba(0,0,0,.15); color: #2b2c30; }
html.sombre .cq-ext { background: rgba(38,40,44,.95); color: #e6e4df; }
.cq-ext button { min-width: 48px; height: 46px; border: 0; border-radius: 10px; background: rgba(127,127,127,.14); color: inherit; font-size: 18px; cursor: pointer; }
.cq-ext .cq-ext-v { min-width: 110px; font: 600 17px var(--mono, monospace); background: rgba(78,163,255,.16); }
.cq-ext-l { font-size: 12px; opacity: .7; margin: 0 4px; }
.cq-pas { display: flex; align-items: center; gap: 3px; margin: 0 4px; }
.cq-pas button { min-width: 38px; font-size: 14px; }
.cq-pas button.actif { background: #c8773c; color: #fff; }
.cq-pas small { opacity: .6; margin-left: 2px; }
.cq-ext .cq-ok { background: #c8773c; color: #fff; font-size: 15px; padding: 0 14px; }
.cq-pave { position: absolute; top: 76px; left: 50%; transform: translateX(-50%); display: grid; grid-template-columns: repeat(3, 72px); gap: 6px; padding: 10px; border-radius: 14px; background: rgba(255,255,255,.96); box-shadow: 0 6px 22px rgba(0,0,0,.2); color: #2b2c30; z-index: 3; }
html.sombre .cq-pave { background: rgba(38,40,44,.97); color: #e6e4df; }
.cq-pave-v { grid-column: 1 / -1; text-align: right; font: 600 24px var(--mono, monospace); padding: 6px 10px; border-radius: 8px; background: rgba(127,127,127,.12); }
.cq-pave button { height: 56px; border: 0; border-radius: 10px; background: rgba(127,127,127,.14); color: inherit; font-size: 20px; cursor: pointer; }
.cq-pave .cq-pave-x { grid-column: span 1; font-size: 14px; }
.cq-pave .cq-ok { grid-column: span 2; background: #c8773c; color: #fff; font-size: 16px; }

.cq-outils { max-height: calc(100% - 24px); overflow-y: auto; scrollbar-width: none; }
.cq-outils button { height: 54px !important; }
.cq-outils button:disabled { opacity: .3; cursor: default; }
.cq-outils .cq-suppr:not(:disabled) { color: #e0574f; }
.cq-zoom { position: absolute; right: 36px; bottom: 128px; display: flex; flex-direction: column; gap: 6px; }
.cq-zoom button { width: 64px; height: 52px; border: 0; border-radius: 12px; font: 600 24px/1 sans-serif; background: rgba(255,255,255,.85); color: #3a3b3f; box-shadow: 0 3px 12px rgba(0,0,0,.15); cursor: pointer; }
html.sombre .cq-zoom button { background: rgba(38,40,44,.9); color: #e6e4df; }
.cq-diag-btn { position: absolute; top: 12px; right: 14px; border: 0; border-radius: 8px; padding: 6px 10px; font-size: 12px; background: rgba(127,127,127,.18); color: inherit; cursor: pointer; }
html.sombre .cq-diag-btn { color: #cfcdc8; }
.cq-diag { position: absolute; top: 46px; right: 14px; width: 520px; max-width: 70%; padding: 10px 12px; border-radius: 10px; background: rgba(20,21,24,.92); color: #e8e6e1; font-size: 12px; }
.cq-diag-t { font-weight: 600; margin-bottom: 6px; } .cq-diag-t small { opacity: .6; font-weight: 400; margin-left: 8px; }
.cq-diag pre { margin: 0; font: 11.5px/1.45 var(--mono, monospace); white-space: pre-wrap; min-height: 60px; }

.vue-croquis:not([hidden]) { display: block; height: 100%; min-height: 0; }
/* ---------- Croquis 3D (stylet) : espace épuré ---------- */
.vue-croquis { position: relative; overflow: hidden; background: #f3f1ec; }
html.sombre .vue-croquis { background: #2a2c30; }
.cq-zone { position: absolute; inset: 0; }
.cq-zone canvas { display: block; cursor: crosshair; }
.cq-outils { position: absolute; left: 14px; top: 50%; transform: translateY(-50%); display: flex; flex-direction: column; gap: 6px; padding: 8px; border-radius: 16px; background: rgba(255,255,255,.82); box-shadow: 0 4px 18px rgba(0,0,0,.12); backdrop-filter: blur(6px); }
html.sombre .cq-outils { background: rgba(38,40,44,.88); box-shadow: 0 4px 18px rgba(0,0,0,.35); }
.cq-outils button { width: 64px; height: 60px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; border: 0; border-radius: 12px; background: transparent; color: #3a3b3f; cursor: pointer; font: 500 10.5px/1 var(--police, inherit); }
html.sombre .cq-outils button { color: #d9d7d2; }
.cq-outils button:hover { background: rgba(0,0,0,.06); }
html.sombre .cq-outils button:hover { background: rgba(255,255,255,.07); }
.cq-outils button.actif { background: #c8773c; color: #fff; }
.cq-sep { height: 1px; margin: 2px 8px; background: rgba(0,0,0,.1); }
html.sombre .cq-sep { background: rgba(255,255,255,.1); }
.cq-liste { position: absolute; left: 100px; top: 50%; transform: translateY(-50%); display: flex; flex-direction: column; gap: 4px; padding: 8px; border-radius: 14px; background: rgba(255,255,255,.95); box-shadow: 0 4px 18px rgba(0,0,0,.15); min-width: 170px; }
html.sombre .cq-liste { background: rgba(38,40,44,.96); }
.cq-liste button { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 14px; border: 0; border-radius: 10px; background: transparent; color: inherit; font-size: 14px; cursor: pointer; text-align: left; }
.cq-liste button small { opacity: .55; font-size: 11px; }
.cq-liste button.actif { background: #c8773c; color: #fff; }
.cq-liste button:hover:not(.actif) { background: rgba(127,127,127,.12); }
.cq-angle { position: absolute; top: 16px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 6px; padding: 6px; border-radius: 14px; background: rgba(255,255,255,.9); box-shadow: 0 4px 18px rgba(0,0,0,.12); }
html.sombre .cq-angle { background: rgba(38,40,44,.92); color: #e6e4df; }
.cq-angle button { min-width: 52px; height: 44px; border: 0; border-radius: 10px; background: rgba(127,127,127,.12); color: inherit; font-size: 15px; cursor: pointer; }
.cq-angle .cq-ok { background: #c8773c; color: #fff; }
.cq-val { min-width: 54px; text-align: center; font: 600 16px var(--mono, monospace); }
.cq-boule { position: absolute; right: 22px; bottom: 22px; width: 92px; height: 92px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, rgba(255,255,255,.95), rgba(220,216,208,.9)); box-shadow: 0 4px 16px rgba(0,0,0,.18), inset 0 -4px 10px rgba(0,0,0,.08); cursor: grab; touch-action: none; }
html.sombre .cq-boule { background: radial-gradient(circle at 35% 30%, #4a4d53, #2f3135); box-shadow: 0 4px 16px rgba(0,0,0,.45), inset 0 -4px 10px rgba(0,0,0,.25); }
.cq-boule.actif { cursor: grabbing; outline: 2px solid #c8773c; }
.cq-boule-in { position: absolute; inset: 30%; border-radius: 50%; border: 1.5px solid rgba(200,119,60,.7); }
.cq-info { position: absolute; left: 50%; bottom: 18px; transform: translateX(-50%); padding: 6px 12px; border-radius: 8px; font-size: 12.5px; color: #5b5c60; background: rgba(255,255,255,.7); pointer-events: none; white-space: nowrap; }
html.sombre .cq-info { color: #bdbbb6; background: rgba(30,31,34,.7); }
.cq-info:empty { display: none; }

.onglet.onglet-croquis { color: #c8773c; font-weight: 600; }
.onglet.onglet-croquis.actif { background: #c8773c; color: #fff; }
`;
function injecterStyle() {
  if (document.getElementById('croquis3d-style')) return;
  const st = document.createElement('style'); st.id = 'croquis3d-style'; st.textContent = CSS_CROQUIS; document.head.appendChild(st);
}

// Aide au dessin droit : si le trait est fait de quelques segments presque droits, on garde ses coins et on redresse
// les côtés presque horizontaux / verticaux (10°) ; un rectangle tracé à main levée devient un vrai rectangle.
function dpSimplifier(P, tol) {
  if (P.length < 3) return [0, P.length - 1];
  const a = P[0], b = P[P.length - 1], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
  let im = 0, dm = 0;
  for (let i = 1; i < P.length - 1; i++) { const dd = Math.abs((P[i][0] - a[0]) * dy - (P[i][1] - a[1]) * dx) / L; if (dd > dm) { dm = dd; im = i; } }
  if (dm <= tol) return [0, P.length - 1];
  const g = dpSimplifier(P.slice(0, im + 1), tol), d = dpSimplifier(P.slice(im), tol).map((i) => i + im);
  return [...g, ...d.slice(1)];
}
export function redresser(pts, ferme) {
  if (pts.length < 4) return null;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const diag = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  if (diag < 20) return null;
  const tol = Math.max(2, diag * 0.045);
  let P = pts, idx;
  if (ferme) {
    // départ au point le plus loin du premier, pour ne pas couper un côté en deux
    let im = 0, dm = 0; pts.forEach((p, i) => { const dd = Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]); if (dd > dm) { dm = dd; im = i; } });
    P = [...pts, pts[0]];
    const g = dpSimplifier(P.slice(0, im + 1), tol), d = dpSimplifier(P.slice(im), tol).map((i) => i + im);
    idx = [...g, ...d.slice(1)];
  } else idx = dpSimplifier(P, tol);
  const nSeg = idx.length - 1;
  if (nSeg < 1 || nSeg > (ferme ? 8 : 6) || (ferme && nSeg < 3)) return null;
  // une droite par côté (moindres carrés), angle accroché à 0° / 90° si proche
  const lignes = [];
  for (let s = 0; s < nSeg; s++) {
    const Q = P.slice(idx[s], idx[s + 1] + 1), n = Q.length;
    const m = Q.reduce((acc, q) => [acc[0] + q[0] / n, acc[1] + q[1] / n], [0, 0]);
    let sxx = 0, sxy = 0, syy = 0; for (const q of Q) { sxx += (q[0] - m[0]) ** 2; sxy += (q[0] - m[0]) * (q[1] - m[1]); syy += (q[1] - m[1]) ** 2; }
    let ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    // côté vraiment droit ? (sinon c'est une courbe : on n'y touche pas)
    const c0 = Math.cos(ang), s0 = Math.sin(ang), lg = Math.hypot(Q[n - 1][0] - Q[0][0], Q[n - 1][1] - Q[0][1]) || 1;
    const ecartMax = Math.max(...Q.map((q) => Math.abs((q[0] - m[0]) * s0 - (q[1] - m[1]) * c0)));
    if (ecartMax / lg > 0.05) return null;
    const k = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
    if (Math.abs(ang - k) < (10 * Math.PI) / 180) ang = k;
    lignes.push({ m, d: [Math.cos(ang), Math.sin(ang)] });
  }
  const inter = (l1, l2) => {
    const den = l1.d[0] * l2.d[1] - l1.d[1] * l2.d[0];
    if (Math.abs(den) < 0.05) return [(l1.m[0] + l2.m[0]) / 2, (l1.m[1] + l2.m[1]) / 2];
    const t = ((l2.m[0] - l1.m[0]) * l2.d[1] - (l2.m[1] - l1.m[1]) * l2.d[0]) / den;
    return [l1.m[0] + l1.d[0] * t, l1.m[1] + l1.d[1] * t];
  };
  const proj = (l, q) => { const t = (q[0] - l.m[0]) * l.d[0] + (q[1] - l.m[1]) * l.d[1]; return [l.m[0] + l.d[0] * t, l.m[1] + l.d[1] * t]; };
  if (ferme) return lignes.map((l, i) => inter(lignes[(i + nSeg - 1) % nSeg], l));
  const out = [proj(lignes[0], P[0])];
  for (let i = 1; i < nSeg; i++) out.push(inter(lignes[i - 1], lignes[i]));
  out.push(proj(lignes[nSeg - 1], P[P.length - 1]));
  return out;
}

// Aide « Droit » complète : toujours un résultat propre. Polygone → côtés droits ; forme ronde → cercle / ellipse ;
// sinon le trait est coupé à ses coins nets et chaque morceau devient une droite, un arc ou une courbe lissée.
function cercle3(A, M, B) {
  const ax = A[0], ay = A[1], bx = M[0], by = M[1], cx = B[0], cy = B[1];
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-9) return null;
  const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
  const x = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d, y = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
  return { c: [x, y], r: Math.hypot(ax - x, ay - y) };
}
function cercleMoindres(P) {
  // Kåsa : x² + y² + Dx + Ey + F = 0
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sz = 0, sxz = 0, syz = 0; const n = P.length;
  for (const [x, y] of P) { const z = x * x + y * y; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sz += z; sxz += x * z; syz += y * z; }
  const A = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, n]], b = [-sxz, -syz, -sz];
  const det = (M) => M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
  const D0 = det(A); if (Math.abs(D0) < 1e-9) return null;
  const col = (k) => A.map((r, i) => r.map((v, j) => (j === k ? b[i] : v)));
  const D = det(col(0)) / D0, E = det(col(1)) / D0, F = det(col(2)) / D0;
  const c = [-D / 2, -E / 2], r2 = c[0] ** 2 + c[1] ** 2 - F;
  return r2 > 0 ? { c, r: Math.sqrt(r2) } : null;
}
function arcPoints(A, M, B, pas) {
  const C = cercle3(A, M, B); if (!C || C.r > 1e5) return [A, B];
  const ang = (p) => Math.atan2(p[1] - C.c[1], p[0] - C.c[0]);
  const a0 = ang(A), am = ang(M), a1 = ang(B), T = 2 * Math.PI;
  const norm = (a) => ((a % T) + T) % T;
  let sw = norm(a1 - a0); if (norm(am - a0) > sw) sw -= T; // sens qui passe par M
  const n = Math.max(6, Math.min(120, Math.ceil((Math.abs(sw) * C.r) / pas)));
  const out = []; for (let i = 0; i <= n; i++) { const a = a0 + (sw * i) / n; out.push([C.c[0] + C.r * Math.cos(a), C.c[1] + C.r * Math.sin(a)]); }
  out[0] = A; out[n] = B; return out;
}
export function regulariser(pts, ferme) {
  if (pts.length < 3) return null;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), diag = Math.hypot(x1 - x0, y1 - y0);
  if (diag < 10) return null;
  const poly = redresser(pts, ferme);
  if (poly) return poly;
  const L = longueur(pts, ferme), pas = Math.max(diag / 90, 0.3);
  const n = Math.max(24, Math.min(400, Math.round(L / pas)));
  const R = reechantillonner(lisser(pts, 18, ferme), n, ferme); // tremblement de main gommé d'abord
  // coins nets (virage > 55° sur une fenêtre de k points)
  const k = Math.max(2, Math.round(n / 20)), vir = new Array(n).fill(0);
  const at = (i) => R[ferme ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i))];
  for (let i = ferme ? 0 : k; i < (ferme ? n : n - k); i++) {
    const a = at(i - k), p = at(i), b = at(i + k), v1 = [p[0] - a[0], p[1] - a[1]], v2 = [b[0] - p[0], b[1] - p[1]];
    const l1 = Math.hypot(...v1), l2 = Math.hypot(...v2); if (!l1 || !l2) continue;
    vir[i] = Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2))));
  }
  let coins = [];
  for (let i = 0; i < n; i++) {
    if (vir[i] < (55 * Math.PI) / 180) continue;
    let max = true; for (let j = -k; j <= k; j++) { if (!j) continue; const q = ferme ? ((i + j) % n + n) % n : i + j; if (q < 0 || q >= n) continue; if (vir[q] > vir[i] || (vir[q] === vir[i] && j < 0)) { max = false; break; } }
    if (max) coins.push(i);
  }
  if (ferme && !coins.length) {
    // rond : cercle, ellipse droite, sinon courbe fermée bien lissée
    const C = cercleMoindres(R);
    if (C && Math.max(...R.map((p) => Math.abs(Math.hypot(p[0] - C.c[0], p[1] - C.c[1]) - C.r))) < 0.12 * C.r) {
      const m = Math.max(24, Math.min(96, Math.round((2 * Math.PI * C.r) / pas)));
      return Array.from({ length: m }, (_, i) => [C.c[0] + C.r * Math.cos((2 * Math.PI * i) / m), C.c[1] + C.r * Math.sin((2 * Math.PI * i) / m)]);
    }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, a = (x1 - x0) / 2, b = (y1 - y0) / 2;
    if (a > 0 && b > 0 && Math.max(...R.map((p) => Math.abs(Math.hypot((p[0] - cx) / a, (p[1] - cy) / b) - 1))) < 0.15) {
      const m = 72; return Array.from({ length: m }, (_, i) => [cx + a * Math.cos((2 * Math.PI * i) / m), cy + b * Math.sin((2 * Math.PI * i) / m)]);
    }
    const bs = ajusterBSpline(R, { ferme: true, tol: Math.max(1, diag * 0.03), nMax: 16 });
    return echantillonnerBSpline(bs.ctrl, true, 24);
  }
  // morceaux entre coins
  const bornes = ferme ? [...coins, coins[0] + n] : [0, ...coins.filter((i) => i > k && i < n - 1 - k), n - 1];
  const morceaux = [];
  for (let s = 0; s < bornes.length - 1; s++) {
    const Q = []; for (let i = bornes[s]; i <= bornes[s + 1]; i++) Q.push(at(i));
    if (Q.length < 2) continue;
    const A = Q[0], B = Q[Q.length - 1], lc = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1e-6;
    const dev = Math.max(...Q.map((q) => Math.abs((q[0] - A[0]) * (B[1] - A[1]) - (q[1] - A[1]) * (B[0] - A[0])) / lc));
    let type = 'courbe', M = Q[Q.length >> 1];
    if (dev / lc < 0.07) type = 'droite';
    else { const C = cercle3(A, M, B); if (C && Math.max(...Q.map((q) => Math.abs(Math.hypot(q[0] - C.c[0], q[1] - C.c[1]) - C.r))) < 0.06 * lc && C.r < lc * 4) type = 'arc'; }
    morceaux.push({ Q, type, M, A: [...A], B: [...B] });
  }
  // droites accrochées à l'horizontale / verticale (10°), coins partagés déplacés ensemble
  const nm = morceaux.length;
  // coins entre deux droites = intersection (le lissage arrondit un peu les coins)
  const ligneDe = (m) => { const q = m.Q, a = q[Math.floor(q.length * 0.15)], b = q[Math.min(q.length - 1, Math.ceil(q.length * 0.85))]; return { m: a, d: [b[0] - a[0], b[1] - a[1]] }; };
  for (let s = 0; s < nm; s++) {
    const m = morceaux[s], sv = morceaux[s + 1] || (ferme ? morceaux[0] : null);
    if (!sv || m.type !== 'droite' || sv.type !== 'droite') continue;
    const l1 = ligneDe(m), l2 = ligneDe(sv), den = l1.d[0] * l2.d[1] - l1.d[1] * l2.d[0];
    if (Math.abs(den) < 1e-6 * Math.hypot(...l1.d) * Math.hypot(...l2.d)) continue;
    const t = ((l2.m[0] - l1.m[0]) * l2.d[1] - (l2.m[1] - l1.m[1]) * l2.d[0]) / den, X = [l1.m[0] + l1.d[0] * t, l1.m[1] + l1.d[1] * t];
    if (Math.hypot(X[0] - m.B[0], X[1] - m.B[1]) < diag * 0.15) { m.B = [...X]; sv.A = [...X]; }
  }
  for (let s = 0; s < nm; s++) {
    const m = morceaux[s]; if (m.type !== 'droite') continue;
    const ang = Math.atan2(m.B[1] - m.A[1], m.B[0] - m.A[0]), kk = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
    if (Math.abs(ang - kk) > (10 * Math.PI) / 180) continue;
    const hor = Math.abs(Math.sin(kk)) < 0.5, ax = hor ? 1 : 0, val = (m.A[ax] + m.B[ax]) / 2;
    m.A[ax] = val; m.B[ax] = val;
    const prec = morceaux[s - 1] || (ferme ? morceaux[nm - 1] : null), suiv = morceaux[s + 1] || (ferme ? morceaux[0] : null);
    if (prec) prec.B[ax] = val; if (suiv) suiv.A[ax] = val;
  }
  const out = [];
  for (const m of morceaux) {
    let seg;
    if (m.type === 'droite') seg = [m.A, m.B];
    else if (m.type === 'arc') seg = arcPoints(m.A, m.M, m.B, pas);
    else {
      const bs = ajusterBSpline(m.Q, { tol: Math.max(1, diag * 0.025), nMax: 14 }), Z = echantillonnerBSpline(bs.ctrl, false, 40), N = Z.length - 1, dA = [m.A[0] - Z[0][0], m.A[1] - Z[0][1]], dB = [m.B[0] - Z[N][0], m.B[1] - Z[N][1]];
      seg = Z.map((p, i) => { const t = N ? i / N : 0; return [p[0] + dA[0] * (1 - t) + dB[0] * t, p[1] + dA[1] * (1 - t) + dB[1] * t]; });
    }
    if (out.length) seg = seg.slice(1);
    out.push(...seg);
  }
  if (ferme && out.length > 2) out.pop();
  return out.length >= 2 ? out : null;
}

const COULEURS = ['auto', '#e0574f', '#e8913a', '#f2c94c', '#4caf6a', '#4ea3ff', '#9b6bd6', '#8a6a4f'];
const LARGEURS = { 1: 0.8, 2: 1.4, 3: 2.2 };
const MATIERES = [['blanc', 'Blanc'], ['bois', 'Bois'], ['beton', 'Béton'], ['metal', 'Métal'], ['couleur', 'Couleur']];
// textures dessinées une fois (pas d'image à charger)
let TEXTURES = null;
function textures() {
  if (TEXTURES) return TEXTURES;
  const toile = (dessin) => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); dessin(g); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 500, 1 / 500); t.colorSpace = THREE.SRGBColorSpace; return t; };
  let graine = 7; const alea = () => ((graine = (graine * 16807) % 2147483647) / 2147483647);
  TEXTURES = {
    bois: toile((g) => { g.fillStyle = '#c89a68'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 70; i++) { const y = alea() * 256; g.strokeStyle = `rgba(${110 + alea() * 40},${70 + alea() * 25},${35 + alea() * 20},${0.15 + alea() * 0.3})`; g.lineWidth = 0.6 + alea() * 2.2; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= 256; x += 16) g.lineTo(x, y + Math.sin(x / 40 + i) * 3 + (alea() - 0.5) * 2); g.stroke(); } }),
    beton: toile((g) => { g.fillStyle = '#a8a6a0'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 5000; i++) { const v = 120 + alea() * 90; g.fillStyle = `rgba(${v},${v},${v - 4},${0.12 + alea() * 0.2})`; g.fillRect(alea() * 256, alea() * 256, 1 + alea() * 2.5, 1 + alea() * 2.5); } for (let i = 0; i < 14; i++) { g.fillStyle = 'rgba(70,70,68,.35)'; g.beginPath(); g.arc(alea() * 256, alea() * 256, 0.8 + alea() * 1.8, 0, 7); g.fill(); } }),
  };
  return TEXTURES;
}
const AMBIANCES = {
  studio: { ciel: 0xffffff, sol: 0x8a8478, hemi: 1.6, soleil: 0xffffff, int: 1.4, pos: [0.5, 1, 0.8], nom: 'Studio' },
  jour: { ciel: 0xdcebff, sol: 0x9c8f78, hemi: 1.3, soleil: 0xfff1d6, int: 2.4, pos: [0.9, 1.3, 0.4], nom: 'Jour' },
  soir: { ciel: 0x6f7fb0, sol: 0x5a4636, hemi: 0.9, soleil: 0xffa45c, int: 2.2, pos: [-1, 0.35, 0.6], nom: 'Soir' },
};

// Croquis vu dans l'onglet Modèle 3D : traits fins, remplissages et volumes (repère en mm), non cliquables
export function groupeCroquis(d) {
  const g = new THREE.Group(); g.name = 'croquis3d';
  if (!d?.traits?.length) return g;
  const o = Object.create(EspaceCroquis.prototype, { d: { value: d } });
  Object.assign(o, { cache: new Map(), mats: {}, sel: null, ext: null, scene: new THREE.Scene(), groupeVolumes: new THREE.Group(), groupeRemplis: new THREE.Group() });
  o.groupeStabilos = new THREE.Group(); o.dessinerVolumes(); o.dessinerRemplis(); o.dessinerStabilos();
  const s = o.sombre();
  for (const t of d.traits) {
    if (t.segs || t.arete || t.stabilo) continue;
    let pts;
    if (t.p3) pts = t.p3.map(V);
    else { const p = d.plans.find((x) => x.id === t.plan); if (!p) continue; const R = o.repere(p); pts = o.pointsLisses(t).map((ab) => o.versMonde(p, ab, R)); }
    if (pts.length < 2) continue;
    const col = t.c ? new THREE.Color(t.c) : new THREE.Color(s ? 0xeceae4 : 0x1f2023);
    const m = new THREE.LineBasicMaterial({ color: col, transparent: !!t.pinceau, opacity: t.pinceau ? 0.35 : 1 });
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    g.add(t.ferme ? new THREE.LineLoop(geo, m) : new THREE.Line(geo, m));
  }
  for (const x of [...o.groupeVolumes.children, ...o.groupeRemplis.children, ...o.groupeStabilos.children]) g.add(x);
  g.traverse((x) => { x.raycast = () => {}; if (x.isMesh) { x.castShadow = x.receiveShadow = true; } });
  return g;
}
export function croquisVide() {
  return { plans: [{ id: 'P1', nom: 'Face', o: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0] }], actif: 'P1', traits: [], compteur: 1 };
}

export const VERSION_CROQUIS = '12/12 22:45';
const ICONES = {
  extruder: '<path d="M4 15l8 4 8-4-8-4z"/><path d="M12 11V3"/><path d="M9 6l3-3 3 3"/>',
  libre: '<path d="M4 18c3-1 4-6 7-7s4 3 7 1"/><path d="M4 6l4-2 4 2-4 2z"/><path d="M16 4v6M13 7h6"/>',
  meuble: '<rect x="4" y="5" width="16" height="14" rx="1"/><path d="M4 12h16M12 5v14"/>',
  oeil: '<path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/>',
  persp: '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>',
  droit: '<rect x="5" y="7" width="14" height="10"/><path d="M3 4c2 1 3-1 5 0" opacity=".5"/>',
  pinceau: '<path d="M14 4l6 6-7 7-6-6z"/><path d="M7 11c-3 1-3 5-4 9 4-1 8-1 9-4"/>',
  remplir: '<path d="M4 18c4-6 10-10 16-12" stroke-width="4" opacity=".55"/><rect x="4" y="6" width="10" height="8" rx="1"/>',
  lumiere: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
  fleche: '<path d="M6 3l12 9-5.5 1.2L16 20l-2.6 1.2-3.3-6.6L6 18z"/>',
  main: '<path d="M8 12V5.5a1.5 1.5 0 0 1 3 0V11"/><path d="M11 10.5V4a1.5 1.5 0 0 1 3 0v6.5"/><path d="M14 10.5V5.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-.5a6 6 0 0 1-4.6-2.2L3 16.2a1.6 1.6 0 0 1 2.4-2L8 16.5V12"/>',
  tout: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><circle cx="12" cy="12" r="3"/>',
  suppr: '<path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="M6.5 7l1 13h9l1-13"/><path d="M10 11v5M14 11v5"/>',
  crayon: '<path d="M4 20l1.2-4.6L16 4.6a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.6 18.8z"/><path d="M14.5 6l3.5 3.5"/>',
  gommetrait: '<path d="M8 20h12"/><path d="M4.5 15.5l9-9a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L11 19H8z" fill="currentColor" fill-opacity=".25"/>',
  gomme: '<path d="M8 20h12"/><path d="M4.5 15.5l9-9a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L11 19H8z"/><path d="M9 11l5 5"/>',
  arete: '<path d="M4 20V8l8-4 8 4v12"/><path d="M12 4v16" stroke-dasharray="2 2.5"/><path d="M4 8l8 4 8-4"/>',
  plans: '<path d="M3 8l9-4 9 4-9 4z"/><path d="M3 12l9 4 9-4"/><path d="M3 16l9 4 9-4"/>',
  annuler: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  refaire: '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
  face: '<rect x="5" y="5" width="14" height="14" rx="1.5"/><path d="M9 12h6M12 9v6"/>',
};
const svg = (k) => `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONES[k]}</svg>`;

export class EspaceCroquis {
  // donnees() → projet.croquis ; changer(nom) → enregistre une étape ; annuler()/refaire() → historique du projet
  constructor(hote, { donnees, changer, annuler, refaire, modele }) {
    this.modele = modele;
    this.hote = hote; this.donnees = donnees; this.changer = changer; this.cbAnnuler = annuler; this.cbRefaire = refaire;
    this.outil = 'crayon';
    injecterStyle();
    this.construireDom();
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 5, 200000);
    this.cible = new THREE.Vector3();
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.zone.appendChild(this.renderer.domElement);
    this.groupeTraits = new THREE.Group(); this.scene.add(this.groupeTraits);
    this.groupePlan = new THREE.Group(); this.scene.add(this.groupePlan);
    this.groupeVolumes = new THREE.Group(); this.scene.add(this.groupeVolumes);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8a8478, 1.6); this.scene.add(this.hemi);
    this.soleil = new THREE.DirectionalLight(0xffffff, 1.4); this.soleil.position.set(0.5, 1, 0.8); this.scene.add(this.soleil);
    this.mats = {};
    this.cache = new WeakMap();
    this.sol = new THREE.GridHelper(6000, 60, 0x000000, 0x000000);
    this.sol.material.transparent = true; this.sol.material.opacity = 0.12; this.sol.material.depthWrite = false;
    this.scene.add(this.sol);
    this.brancher();
    new ResizeObserver(() => this.redimensionner()).observe(this.zone);
    this.redimensionner();
    this.faceAuPlan(false);
  }

  // ---------- interface ----------
  construireDom() {
    const h = this.hote;
    h.innerHTML = `
      <div class="cq-zone"></div>
      <div class="cq-outils">
        <button data-o="fleche" title="Flèche : touche des traits pour les choisir (re-touche pour enlever)">${svg('fleche')}<span>Choisir</span></button>
        <button data-o="crayon" title="Crayon : dessine sur le plan">${svg('crayon')}<span>Crayon</span></button>
        <button data-o="persp" title="Perspective : dessine un volume d’un coup ; chaque trait droit suit la largeur, la hauteur ou la profondeur et s’accroche aux coins">${svg('persp')}<span>Perspective</span></button>
        <button data-o="libre" title="3D libre : dessine directement dans l’espace, face à la vue (part d’un trait ou d’un volume touché)">${svg('libre')}<span>3D libre</span></button>
        <button data-o="pinceau" title="Pinceau : trait large et transparent, pour colorer">${svg('pinceau')}<span>Pinceau</span></button>
        <button data-o="remplir" title="Stabilo : un grand trait remplit les zones fermées qu’il traverse (coupé au contour)">${svg('remplir')}<span>Stabilo</span></button>
        <button data-o="gommefine" title="Gomme : n’efface que la partie frottée (coupe le trait)">${svg('gomme')}<span>Gomme</span></button>
        <button data-o="gomme" title="Gomme trait : touche un trait, il s’efface en entier">${svg('gommetrait')}<span>Gomme trait</span></button>
        <button data-o="arete" title="Arête : trace un trait droit, la face suivante pivote dessus">${svg('arete')}<span>Arête</span></button>
        <button data-o="extruder" title="Extruder : touche une forme fermée puis tire">${svg('extruder')}<span>Extruder</span></button>
        <button data-o="main" title="Main : glisse le stylet pour décaler la vue">${svg('main')}<span>Décaler</span></button>
        <div class="cq-sep"></div>
        <button data-a="plans" title="Choisir le plan où dessiner">${svg('plans')}<span>Plans</span></button>
        <button data-a="droit" title="Aide Droit (reste allumée) : côtés droits, arcs et ronds propres, courbes lissées. Touche pour couper / remettre.">${svg('droit')}<span>Droit</span></button>
        <button data-a="lumiere" title="Ambiance de lumière : Studio, Jour, Soir">${svg('lumiere')}<span>Studio</span></button>
        <button data-a="meubles" title="Montrer / cacher les meubles de l’onglet Modèle 3D">${svg('meuble')}<span>Meubles vus</span></button>
        <button data-a="plansvis" title="Montrer / cacher les plans orange">${svg('oeil')}<span>Plans vus</span></button>
        <button data-a="tout" title="Tout voir : recadre sur tous les dessins">${svg('tout')}<span>Tout voir</span></button>
        <button data-a="face" title="Se mettre face au plan">${svg('face')}<span>Face</span></button>
        <div class="cq-sep"></div>
        <button data-a="suppr" class="cq-suppr" title="Supprimer les traits choisis" disabled>${svg('suppr')}<span>Supprimer</span></button>
        <button data-a="annuler" title="Annuler">${svg('annuler')}<span>Annuler</span></button>
        <button data-a="refaire" title="Rétablir">${svg('refaire')}<span>Rétablir</span></button>
      </div>
      <div class="cq-liste" hidden></div>
      <div class="cq-angle" hidden>
        <button data-g="-15">−15°</button><span class="cq-val">90°</span><button data-g="15">+15°</button>
        <button data-g="sens" title="Retourner la face de l’autre côté de l’arête">⇄</button>
        <button data-g="ok" class="cq-ok">OK</button>
      </div>
      <div class="cq-ext" hidden>
        <span class="cq-ext-l">Épaisseur</span>
        <button data-x="moins">−</button><button data-x="pave" class="cq-ext-v" title="Taper la valeur">0 mm</button><button data-x="plus">+</button>
        <span class="cq-pas"><button data-pas="1">1</button><button data-pas="5" class="actif">5</button><button data-pas="10">10</button><small>mm</small></span>
        <button data-x="sens" title="Extruder de l’autre côté">⇅</button>
        <button data-x="ok" class="cq-ok">Valider</button>
      </div>
      <div class="cq-style">
        <span class="cq-ep">${[1, 2, 3].map((w) => `<button data-w="${w}" title="Épaisseur ${['fine', 'moyenne', 'épaisse'][w - 1]}"><i style="height:${w * 2}px"></i></button>`).join('')}</span>
        <span class="cq-couls">${COULEURS.map((c) => `<button data-coul="${c}" title="Couleur" style="--c:${c === 'auto' ? 'var(--cq-encre)' : c}"></button>`).join('')}</span>
        <span class="cq-recentes"></span>
        <label class="cq-perso" title="Choisir ma couleur (gardée dans les récentes)"><i></i><span>Couleur</span><input type="color" value="#c8773c"></label>
        <span class="cq-reglage cq-r-stab">Épaisseur <input type="range" data-r="lg" min="6" max="140" step="1"><b data-rv="lg"></b></span>
        <span class="cq-reglage cq-r-stab">Opacité <input type="range" data-r="o" min="10" max="100" step="5"><b data-rv="o"></b></span>
        <span class="cq-reglage cq-r-gomme">Taille gomme <input type="range" data-r="gomme" min="4" max="90" step="1"><b data-rv="gomme"></b></span>
      </div>
      <div class="cq-matiere" hidden>
        <span class="cq-ext-l">Matière</span>${MATIERES.map(([k, l]) => `<button data-mat="${k}">${l}</button>`).join('')}
      </div>
      <div class="cq-copie" hidden>
        <button data-c="dup" class="cq-ok">Dupliquer</button><button data-c="dep">Déplacer</button>
      </div>
      <div class="cq-decal" hidden>
        <span class="cq-ext-l">Décaler</span>
        <span class="cq-axes">${[['n', 'Profondeur'], ['x', 'X'], ['y', 'Y'], ['z', 'Z']].map(([k, l]) => `<button data-d="${k}" class="ax-${k}">${l}</button>`).join('')}</span>
        <button data-dv="moins">−</button><button data-dv="pave" class="cq-ext-v">0 mm</button><button data-dv="plus">+</button>
        <button data-dv="ok" class="cq-ok">OK</button><button data-dv="annuler">✕</button>
      </div>
      <div class="cq-prof" hidden>
        <span class="cq-prof-n">Devant</span><span class="cq-ext-l">profondeur</span>
        <button data-pf="moins">−</button><button data-pf="pave" class="cq-ext-v">0 mm</button><button data-pf="plus">+</button>
      </div>
      <div class="cq-pave" hidden>
        <div class="cq-pave-v">0</div>
        ${['7', '8', '9', '4', '5', '6', '1', '2', '3', ',', '0', '⌫', '−'].map((k) => `<button data-k="${k}">${k}</button>`).join('')}
        <button data-k="annuler" class="cq-pave-x">Annuler</button><button data-k="ok" class="cq-ok">OK</button>
      </div>
      <div class="cq-zoom"><button data-z="-1" title="Zoomer">+</button><button data-z="1" title="Dézoomer">−</button></div>
      <div class="cq-vues">${[['dessus', 'Dessus'], ['devant', 'Face'], ['derriere', 'Arrière'], ['gauche', 'Gauche'], ['droite', 'Droite'], ['persp', '3D']].map(([k, l]) => `<button data-vue="${k}">${l}</button>`).join('')}</div>
      <button class="cq-diag-btn" title="Voir ce que le stylet et la molette envoient">Stylet ?</button>
      <div class="cq-diag" hidden><div class="cq-diag-t">Journal du stylet <small>version ${VERSION_CROQUIS}</small></div><pre></pre></div>
      <div class="cq-boule" title="Tirer pour tourner · double-tap : face au plan"><div class="cq-boule-in"></div></div>
      <div class="cq-info"></div>`;
    this.zone = h.querySelector('.cq-zone');
    this.info = h.querySelector('.cq-info');
    this.liste = h.querySelector('.cq-liste');
    this.pilule = h.querySelector('.cq-angle');
    h.querySelectorAll('[data-o]').forEach((b) => (b.onclick = () => this.choisirOutil(b.dataset.o)));
    h.querySelector('[data-a="plans"]').onclick = () => this.ouvrirListe();
    h.querySelector('[data-a="face"]').onclick = () => this.faceAuPlan(true);
    this.plansVisibles = localStorage.getItem('croquis-plans') !== 'non';
    const bpv = h.querySelector('[data-a="plansvis"]');
    const majPv = () => { bpv.classList.toggle('eteint', !this.plansVisibles); bpv.querySelector('span').textContent = this.plansVisibles ? 'Plans vus' : 'Plans cachés'; };
    majPv();
    bpv.onclick = () => { this.plansVisibles = !this.plansVisibles; try { localStorage.setItem('croquis-plans', this.plansVisibles ? 'oui' : 'non'); } catch {} majPv(); this.dessinerPlan(); this.rendre(); };
    this.meublesVisibles = localStorage.getItem('croquis-meubles') !== 'non';
    const bmv = h.querySelector('[data-a="meubles"]');
    const majMv = () => { bmv.classList.toggle('eteint', !this.meublesVisibles); bmv.querySelector('span').textContent = this.meublesVisibles ? 'Meubles vus' : 'Meubles cachés'; };
    majMv();
    bmv.onclick = () => { this.meublesVisibles = !this.meublesVisibles; try { localStorage.setItem('croquis-meubles', this.meublesVisibles ? 'oui' : 'non'); } catch {} majMv(); this.majModele(); this.rendre(); };
    h.querySelectorAll('[data-vue]').forEach((b) => (b.onclick = () => this.vueStandard(b.dataset.vue)));
    this.aideDroit = localStorage.getItem('croquis-droit') !== 'non';
    const bd = h.querySelector('[data-a="droit"]');
    const majD = () => { bd.classList.toggle('eteint', !this.aideDroit); bd.querySelector('span').textContent = this.aideDroit ? 'Droit ✓' : 'Droit (non)'; };
    majD();
    bd.onclick = () => { this.aideDroit = !this.aideDroit; try { localStorage.setItem('croquis-droit', this.aideDroit ? 'oui' : 'non'); } catch {} majD(); this.message(this.aideDroit ? 'Droit allumé : il reste allumé pour tous les traits.' : 'Droit coupé : croquis libre.'); };
    h.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => this.commencerDecalage(b.dataset.c === 'dup')));
    h.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { if (this.dec) { this.dec.axe = b.dataset.d; this.appliquerDecalage(); } }));
    h.querySelectorAll('[data-dv]').forEach((b) => (b.onclick = () => this.actionDecalage(b.dataset.dv)));
    h.querySelectorAll('[data-pf]').forEach((b) => (b.onclick = () => this.actionProfondeur(b.dataset.pf)));
    this.style = { w: 2, c: 'auto', lg: 28, o: 45, gomme: 12, ...JSON.parse(localStorage.getItem('croquis-style') || '{}') };
    let recentes = []; try { recentes = JSON.parse(localStorage.getItem('croquis-couleurs') || '[]'); } catch {}
    const majRecentes = () => { h.querySelector('.cq-recentes').innerHTML = recentes.map((c) => `<button data-coul="${c}" title="${c}" style="--c:${c}"></button>`).join(''); };
    const majStyle = () => {
      h.querySelectorAll('[data-w]').forEach((b) => b.classList.toggle('actif', +b.dataset.w === this.style.w));
      h.querySelectorAll('[data-coul]').forEach((b) => b.classList.toggle('actif', b.dataset.coul === this.style.c));
      h.querySelectorAll('[data-r]').forEach((i) => { i.value = this.style[i.dataset.r]; });
      h.querySelectorAll('[data-rv]').forEach((b) => { const k = b.dataset.rv; b.textContent = k === 'o' ? this.style.o + ' %' : this.style[k]; });
      try { localStorage.setItem('croquis-style', JSON.stringify(this.style)); } catch {}
    };
    this.majStyle = majStyle;
    h.querySelectorAll('[data-w]').forEach((b) => (b.onclick = () => { this.style.w = +b.dataset.w; majStyle(); }));
    const barre = h.querySelector('.cq-style');
    barre.addEventListener('click', (e) => { const b = e.target.closest('[data-coul]'); if (!b) return; this.style.c = b.dataset.coul; majStyle(); this.colorerChoix(); });
    const perso = h.querySelector('.cq-perso input');
    const prendrePerso = () => { const c = perso.value; this.style.c = c; recentes = [c, ...recentes.filter((x) => x !== c)].slice(0, 8); try { localStorage.setItem('croquis-couleurs', JSON.stringify(recentes)); } catch {} majRecentes(); majStyle(); this.colorerChoix(); };
    perso.addEventListener('change', prendrePerso);
    perso.addEventListener('input', () => { this.style.c = perso.value; majStyle(); });
    h.querySelectorAll('[data-r]').forEach((i) => i.addEventListener('input', () => { this.style[i.dataset.r] = +i.value; majStyle(); if (i.dataset.r === 'gomme') this.majCurseur(); }));
    majRecentes(); majStyle();
    chargerClipper().then(() => { if (this.d.traits.some((t) => t.stabilo)) { this.dessinerStabilos(); this.rendre(); } }).catch(() => {});
    h.querySelectorAll('[data-mat]').forEach((b) => (b.onclick = () => this.appliquerMatiere(b.dataset.mat)));
    h.querySelector('[data-a="lumiere"]').onclick = () => { const k = Object.keys(AMBIANCES), d = this.d; d.lumiere = k[(k.indexOf(d.lumiere || 'studio') + 1) % k.length]; this.changer?.('Croquis : lumière'); this.rafraichir(); };
    h.querySelector('[data-a="tout"]').onclick = () => this.toutVoir(true);
    h.querySelector('[data-a="suppr"]').onclick = () => this.supprimerChoix();
    h.querySelectorAll('[data-z]').forEach((b) => (b.onclick = () => { const r = this.zone.getBoundingClientRect(); this.zoomer({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }, +b.dataset.z * 250); }));
    this.diag = h.querySelector('.cq-diag');
    h.querySelector('.cq-diag-btn').onclick = () => { this.diag.hidden = !this.diag.hidden; };
    this.sel = new Set();
    this.pas = 5;
    this.barreExt = h.querySelector('.cq-ext'); this.pave = h.querySelector('.cq-pave');
    this.barreExt.querySelectorAll('[data-x]').forEach((b) => (b.onclick = () => this.actionExt(b.dataset.x)));
    this.barreExt.querySelectorAll('[data-pas]').forEach((b) => (b.onclick = () => { this.pas = +b.dataset.pas; this.barreExt.querySelectorAll('[data-pas]').forEach((x) => x.classList.toggle('actif', x === b)); }));
    this.pave.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => this.touchePave(b.dataset.k)));
    h.querySelector('[data-a="annuler"]').onclick = () => this.cbAnnuler?.();
    h.querySelector('[data-a="refaire"]').onclick = () => this.cbRefaire?.();
    this.pilule.querySelectorAll('[data-g]').forEach((b) => (b.onclick = () => this.regler(b.dataset.g)));
    this.choisirOutil('crayon');
  }
  choisirOutil(o) {
    this.outil = o;
    this.hote.querySelectorAll('[data-o]').forEach((b) => b.classList.toggle('actif', b.dataset.o === o));
    if (o !== 'extruder' && this.ext) this.finirExtrusion(true);
    if (o !== 'extruder' && this.survol) { this.scene.remove(this.survol); this.survol.geometry.dispose(); this.survol = null; }
    if (o !== 'persp') this.fermerAxe();
    if (this.dec) this.actionDecalage('ok');
    this.majProfondeur?.();
    const cp = this.hote.querySelector('.cq-copie'); if (cp) cp.hidden = o !== 'fleche' || !this.sel?.size;
    const sb = this.hote.querySelector('.cq-style'); if (sb) { sb.hidden = !['crayon', 'libre', 'persp', 'pinceau', 'remplir', 'fleche', 'gomme', 'gommefine'].includes(o); sb.dataset.mode = o === 'remplir' ? 'remplir' : o === 'gomme' || o === 'gommefine' ? 'gomme' : ''; }
    this.majCurseur?.();
    if (this.scene) { this.dessinerCoins(); this.dessinerPlan(); this.rendre(); }
    if (o !== 'fleche' && this.sel?.size) { this.sel.clear(); this.majChoix(); this.rafraichir(); }
    this.message({ fleche: 'Touche un trait, ou trace une fenêtre autour (de droite à gauche : tout ce qui est touché). Coins du cadre bleu = échelle.', main: 'Glisse le stylet pour décaler la vue.', crayon: 'Dessine sur le plan. Bouton du bas (clic droit) ou Espace : décaler · Alt : tourner · molette : zoom.', gomme: 'Gomme trait : touche un trait, il part en entier.', gommefine: 'Gomme : frotte, seule la partie touchée s’efface.', pinceau: 'Pinceau : trait large et transparent dans la couleur choisie.', remplir: 'Stabilo : colorie en bandes libres. Une simple touche dans une forme fermée la remplit (ou colore un volume).', persp: 'Dessine le volume en perspective : traits droits, ils suivent X, Y ou Z et s’accrochent aux coins. Commence au sol ou sur un coin.', libre: 'Dessine dans l’espace : le trait part face à la vue, à la profondeur du trait ou du volume touché.', arete: 'Trace l’arête (un trait droit) : la face suivante va pivoter dessus.', extruder: 'Survole : ce qui devient vert est extrudable. Touche puis glisse : vers le haut d’un côté, vers le bas de l’autre.' }[o]);
  }
  message(t) { this.info.textContent = t || ''; }

  // ---------- données ----------
  get d() { let d = this.donnees(); return d; }
  plan(id = this.d.actif) { return this.d.plans.find((p) => p.id === id) || this.d.plans[0]; }
  repere(p) {
    const o = V(p.o), u = V(p.u).normalize(), v = V(p.v).normalize();
    return { o, u, v, n: new THREE.Vector3().crossVectors(u, v).normalize() };
  }
  versMonde(p, ab, R = this.repere(p)) { return R.o.clone().addScaledVector(R.u, ab[0]).addScaledVector(R.v, ab[1]); }
  versPlan(p, X, R = this.repere(p)) { const w = X.clone().sub(R.o); return [w.dot(R.u), w.dot(R.v)]; }
  nouvelId(pre) { const d = this.d; d.compteur = (d.compteur || 0) + 1; return pre + d.compteur; }

  // ---------- rendu ----------
  sombre() { return document.documentElement.classList.contains('sombre'); }
  // matériau d'un trait selon sa couleur / épaisseur / pinceau
  materiauTrait(t, actif) {
    if (!t.c && !t.w && !t.pinceau) return this.materiau(actif ? 'trait' : 'autre');
    const s = this.sombre(), col = t.c ? new THREE.Color(t.c).getHex() : s ? 0xeceae4 : 0x1f2023;
    const lw = t.pinceau ? 4 + 4 * (t.w || 2) : LARGEURS[t.w || 2], op = t.pinceau ? (actif ? 0.42 : 0.3) : actif ? 1 : 0.55;
    const k = `t-${col}-${lw}-${op}`;
    if (this.mats[k]) return this.mats[k];
    const m = new LineMaterial({ color: col, linewidth: lw, transparent: op < 1, opacity: op, worldUnits: false, depthWrite: !t.pinceau });
    m.resolution.set(this.l || 1, this.h || 1);
    return (this.mats[k] = m);
  }
  materiau(cle) {
    const s = this.sombre(), k = cle + (s ? '-s' : '-c');
    if (this.mats[k]) return this.mats[k];
    const st = {
      trait: { color: s ? 0xeceae4 : 0x1f2023, linewidth: 1.4, opacity: 1 },
      autre: { color: s ? 0xeceae4 : 0x1f2023, linewidth: 1.1, opacity: 0.45 },
      arete: { color: 0xd98a4e, linewidth: 1.6, opacity: 1, dashed: true },
      direct: { color: s ? 0xffffff : 0x000000, linewidth: 1.5, opacity: 1 },
      gomme: { color: 0xe0574f, linewidth: 2, opacity: 1 },
      invisible: { color: 0x000000, linewidth: 1, opacity: 0 },
      choisi: { color: 0x4ea3ff, linewidth: 2.2, opacity: 1 },
      'axe-x': { color: 0xe0574f, linewidth: 2.4, opacity: 1 },
      'axe-y': { color: 0x4caf6a, linewidth: 2.4, opacity: 1 },
      'axe-z': { color: 0x4ea3ff, linewidth: 2.4, opacity: 1 },
      'axe-libre': { color: 0xb0aca4, linewidth: 2.4, opacity: 1 },
    }[cle];
    const m = new LineMaterial({ color: st.color, linewidth: st.linewidth, transparent: st.opacity < 1, opacity: st.opacity, dashed: !!st.dashed, dashSize: 14, gapSize: 9, worldUnits: false });
    m.resolution.set(this.l || 1, this.h || 1);
    return (this.mats[k] = m);
  }
  pointsLisses(t) {
    let c = this.cache.get(t);
    if (!c) { c = t.arete || t.droit || t.pts.length < 3 ? t.pts : lisser(t.pts, 30, !!t.ferme); this.cache.set(t, c); }
    return c;
  }
  ligne(pts3, mat, ferme) {
    const f = [];
    pts3.forEach((p) => f.push(p.x, p.y, p.z));
    if (ferme && pts3.length > 2) f.push(pts3[0].x, pts3[0].y, pts3[0].z);
    if (f.length < 6) f.push(f[0] + 0.01, f[1], f[2]);
    const g = new LineGeometry(); g.setPositions(f);
    const l = new Line2(g, mat); l.computeLineDistances(); return l;
  }
  rafraichir() {
    const d = this.d;
    if (!d.plans.some((p) => p.id === d.actif)) d.actif = d.plans[0].id;
    if (this.sel?.size) { for (const id of [...this.sel]) if (!d.traits.some((t) => t.id === id) && !(d.volumes || []).some((v) => v.id === id)) this.sel.delete(id); this.majChoix(); }
    if (this.ext && !(d.volumes || []).some((v) => v === this.ext.v)) { this.ext = null; this.barreExt.hidden = true; this.pave.hidden = true; }
    const s = this.sombre();
    this.renderer.setClearColor(s ? 0x2a2c30 : 0xf3f1ec);
    this.sol.material.color.set(s ? 0xffffff : 0x000000); this.sol.material.opacity = s ? 0.07 : 0.1;
    this.groupeTraits.children.forEach((o) => o.geometry.dispose());
    this.groupeTraits.clear();
    // faces trouvées par la perspective : disparaissent si une de leurs arêtes est effacée
    if (d.traits.some((t) => t.segs)) d.traits = d.traits.filter((t) => !t.segs || t.segs.every((id) => d.traits.some((x) => x.id === id)));
    this.groupeFaces?.children.forEach((o) => o.geometry.dispose()); if (!this.groupeFaces) { this.groupeFaces = new THREE.Group(); this.scene.add(this.groupeFaces); } this.groupeFaces.clear();
    for (const t of d.traits) {
      if (t.p3) {
        const pts = t.p3.map(V);
        const l = this.ligne(pts, this.sel?.has(t.id) ? this.materiau('choisi') : this.materiauTrait(t, true)); l.userData.trait = t; l.userData.pts = pts;
        this.groupeTraits.add(l); continue;
      }
      const p = d.plans.find((x) => x.id === t.plan); if (!p) continue;
      const R = this.repere(p);
      if (t.segs) {
        // face fermée : un voile léger, pas de trait en double
        const g = new THREE.ShapeGeometry(new THREE.Shape(t.pts.map(([a, b]) => new THREE.Vector2(a, b))));
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xd98a4e, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false }));
        m.applyMatrix4(new THREE.Matrix4().makeBasis(R.u, R.v, R.n).setPosition(R.o));
        this.groupeFaces.add(m); continue;
      }
      const pts = this.pointsLisses(t).map((ab) => this.versMonde(p, ab, R));
      const mat = this.sel?.has(t.id) ? this.materiau('choisi') : t.arete ? this.materiau('arete') : t.stabilo ? this.materiau('invisible') : this.materiauTrait(t, p.id === d.actif || p.libre);
      const l = this.ligne(pts, mat, t.ferme); l.userData.trait = t; l.userData.pts = pts;
      this.groupeTraits.add(l);
    }
    this.dessinerRemplis();
    this.dessinerStabilos();
    this.dessinerVolumes();
    this.majModele();
    this.dessinerCoins();
    const amb = AMBIANCES[d.lumiere || 'studio'];
    this.hemi.color.set(amb.ciel); this.hemi.groundColor.set(amb.sol); this.hemi.intensity = amb.hemi;
    this.soleil.color.set(amb.soleil); this.soleil.intensity = amb.int; this.soleil.position.set(...amb.pos);
    const bl = this.hote.querySelector('[data-a="lumiere"] span'); if (bl) bl.textContent = amb.nom;
    this.dessinerPlan();
    this.majProfondeur();
    if (!this.plan().parent) this.pilule.hidden = true; else if (!this.pilule.hidden) this.majPilule();
    this.rendre();
  }
  // le plan actif : un cadre léger, juste ce qu'il faut pour savoir où l'on dessine
  dessinerPlan() {
    this.groupePlan.children.forEach((o) => { o.geometry?.dispose(); });
    this.groupePlan.clear();
    if (this.plansVisibles === false || this.outil === 'persp' || this.outil === 'libre') return;
    const p = this.plan(), R = this.repere(p), s = this.sombre();
    let a0 = -1200, a1 = 1200, b0 = -200, b1 = 1600;
    for (const t of this.d.traits) if (t.plan === p.id) for (const [a, b] of t.pts) { a0 = Math.min(a0, a - 300); a1 = Math.max(a1, a + 300); b0 = Math.min(b0, b - 300); b1 = Math.max(b1, b + 300); }
    const coins = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]].map((ab) => this.versMonde(p, ab, R));
    const g = new THREE.BufferGeometry().setFromPoints([coins[0], coins[1], coins[2], coins[0], coins[2], coins[3]]);
    const fond = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xd98a4e, transparent: true, opacity: s ? 0.05 : 0.06, side: THREE.DoubleSide, depthWrite: false }));
    this.groupePlan.add(fond);
    // quadrillage 100 mm très discret
    const lignes = [];
    for (let a = Math.ceil(a0 / 100) * 100; a <= a1; a += 100) lignes.push(this.versMonde(p, [a, b0], R), this.versMonde(p, [a, b1], R));
    for (let b = Math.ceil(b0 / 100) * 100; b <= b1; b += 100) lignes.push(this.versMonde(p, [a0, b], R), this.versMonde(p, [a1, b], R));
    const q = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lignes), new THREE.LineBasicMaterial({ color: s ? 0xffffff : 0x000000, transparent: true, opacity: s ? 0.05 : 0.07, depthWrite: false }));
    this.groupePlan.add(q);
    const bord = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(coins), new THREE.LineBasicMaterial({ color: 0xd98a4e, transparent: true, opacity: 0.55 }));
    this.groupePlan.add(bord);
  }
  redimensionner() {
    const r = this.zone.getBoundingClientRect();
    this.l = Math.max(1, r.width); this.h = Math.max(1, r.height);
    this.renderer.setSize(this.l, this.h, false);
    this.renderer.domElement.style.width = '100%'; this.renderer.domElement.style.height = '100%';
    this.camera.aspect = this.l / this.h; this.camera.updateProjectionMatrix();
    Object.values(this.mats).forEach((m) => m.resolution.set(this.l, this.h));
    this.rendre();
  }
  // meubles de l'onglet Modèle 3D, copiés tels quels (même repère en mm) : on dessine autour, ou sur leurs faces
  majModele() {
    if (!this.groupeModele) { this.groupeModele = new THREE.Group(); this.scene.add(this.groupeModele); }
    this.groupeModele.clear();
    this.groupeModele.visible = !!this.meublesVisibles;
    if (!this.meublesVisibles || !this.modele) return;
    const src = this.modele(); if (!src) return;
    src.ref.updateMatrixWorld(true);
    const inv = src.ref.matrixWorld.clone().invert();
    for (const racine of src.objets) racine.traverse((o) => {
      if (!o.visible || !(o.isMesh || o.isLineSegments || o.isLine)) return;
      if (o.isMesh && !o.geometry?.attributes?.position) return;
      const c = new THREE.Mesh(); const copie = o.isMesh ? new THREE.Mesh(o.geometry, o.material) : o.isLineSegments ? new THREE.LineSegments(o.geometry, o.material) : new THREE.Line(o.geometry, o.material);
      copie.matrixAutoUpdate = false; copie.matrix.multiplyMatrices(inv, o.matrixWorld); copie.matrixWorldNeedsUpdate = true;
      copie.userData.meuble = o.userData.moduleId || true;
      this.groupeModele.add(copie);
    });
    this.groupeModele.updateMatrixWorld(true);
  }
  rendre() {
    if (this.attente) return;
    this.attente = requestAnimationFrame(() => { this.attente = 0; this.camera.lookAt(this.cible); this.renderer.render(this.scene, this.camera); this.majCadreChoix(); });
  }

  // ---------- caméra ----------
  // face au plan actif, cadré sur ses traits ; anime = rotation douce (on voit le volume tourner)
  faceAuPlan(anime = true) {
    const p = this.plan(), R = this.repere(p);
    const pts = this.d.traits.filter((t) => t.plan === p.id).flatMap((t) => t.pts);
    let c = [0, 700], w = 2600, h = 1800;
    if (pts.length) {
      const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
      c = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
      w = Math.max(700, (Math.max(...xs) - Math.min(...xs)) * 1.5); h = Math.max(500, (Math.max(...ys) - Math.min(...ys)) * 1.5);
    }
    const centre = this.versMonde(p, c, R);
    const dist = Math.max(w / this.camera.aspect, h) / 2 / Math.tan((this.camera.fov * Math.PI) / 360);
    const pos = centre.clone().addScaledVector(R.n, dist);
    this.allerVers(pos, centre, R.v, anime ? 550 : 0);
  }
  allerVers(pos, cible, haut, ms) {
    cancelAnimationFrame(this.anim);
    if (!ms) { this.camera.position.copy(pos); this.cible.copy(cible); this.camera.up.copy(haut); this.rendre(); return; }
    const p0 = this.camera.position.clone(), c0 = this.cible.clone(), h0 = this.camera.up.clone(), t0 = performance.now();
    // on tourne autour de la cible plutôt que de couper en ligne droite
    const o0 = p0.clone().sub(c0), o1 = pos.clone().sub(cible), l0 = o0.length(), l1 = o1.length();
    const q = new THREE.Quaternion().setFromUnitVectors(o0.clone().normalize(), o1.clone().normalize());
    const pas = () => {
      const k = Math.min(1, (performance.now() - t0) / ms), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      const qk = new THREE.Quaternion().slerp(q, e);
      const off = o0.clone().normalize().applyQuaternion(qk).multiplyScalar(l0 + (l1 - l0) * e);
      this.cible.lerpVectors(c0, cible, e);
      this.camera.position.copy(this.cible).add(off);
      this.camera.up.lerpVectors(h0, haut, e).normalize();
      this.camera.lookAt(this.cible); this.renderer.render(this.scene, this.camera);
      if (k < 1) this.anim = requestAnimationFrame(pas);
    };
    pas();
  }
  rayon(ev) {
    const r = this.zone.getBoundingClientRect();
    const ndc = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    const rc = new THREE.Raycaster(); rc.setFromCamera(ndc, this.camera); return rc.ray;
  }
  // point visé sur le plan actif (null si le plan est vu par la tranche ou derrière)
  surPlan(ev) {
    const R = this.repere(this.plan());
    const ray = this.rayon(ev);
    if (Math.abs(ray.direction.dot(R.n)) < 0.08) return null;
    const X = ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(R.n, R.o), new THREE.Vector3());
    return X;
  }
  versEcran(X) {
    const p = X.clone().project(this.camera);
    return [(p.x + 1) / 2 * this.l, (1 - p.y) / 2 * this.h];
  }
  pixelsParMm(X) {
    const dist = this.camera.position.distanceTo(X);
    return this.h / (2 * dist * Math.tan((this.camera.fov * Math.PI) / 360));
  }
  zoomer(ev, delta) {
    const f = Math.exp(Math.max(-0.5, Math.min(0.5, delta * 0.0015)));
    let P = this.surPlan(ev);
    if (!P) { const ray = this.rayon(ev); P = ray.at(this.camera.position.distanceTo(this.cible), new THREE.Vector3()); }
    this.camera.position.sub(P).multiplyScalar(f).add(P);
    this.cible.sub(P).multiplyScalar(f).add(P);
    this.rendre();
  }
  decaler(dx, dy) {
    const k = 1 / this.pixelsParMm(this.cible);
    const droite = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0), haut = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    const m = droite.multiplyScalar(-dx * k).add(haut.multiplyScalar(dy * k));
    this.camera.position.add(m); this.cible.add(m); this.rendre();
  }
  tourner(dx, dy) {
    const off = this.camera.position.clone().sub(this.cible);
    const qy = new THREE.Quaternion().setFromAxisAngle(HAUT, -dx * 0.005);
    off.applyQuaternion(qy); this.camera.up.applyQuaternion(qy);
    const droite = new THREE.Vector3().crossVectors(this.camera.up, off).normalize();
    const qx = new THREE.Quaternion().setFromAxisAngle(droite, -dy * 0.005);
    const off2 = off.clone().applyQuaternion(qx), up2 = this.camera.up.clone().applyQuaternion(qx);
    if (up2.y > 0.02) { off.copy(off2); this.camera.up.copy(up2); }
    // on redresse doucement la verticale quand on tourne en 3D libre
    this.camera.up.lerp(HAUT, 0.15).normalize();
    this.camera.position.copy(this.cible).add(off); this.rendre();
  }

  // ---------- stylet ----------
  brancher() {
    const el = this.renderer.domElement;
    el.style.touchAction = 'none';
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); this.journal({ type: 'clic-droit', pointerType: '', button: 2, buttons: '-', pressure: 0 }); });
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomer(e, e.deltaY * (e.deltaMode === 1 ? 33 : 1)); }, { passive: false });
    // la molette de la XP-Pen envoie souvent Ctrl+molette ou Ctrl +/- (zoom du navigateur) : on les prend pour zoomer la vue
    this.dernier = null;
    el.addEventListener('pointermove', (e) => { this.dernier = { clientX: e.clientX, clientY: e.clientY }; });
    const visible = () => this.hote.offsetParent !== null && !this.hote.hidden;
    const auCentre = () => { const r = this.zone.getBoundingClientRect(); return this.dernier || { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }; };
    window.addEventListener('wheel', (e) => {
      if (visible()) this.journal(e);
      if (!visible() || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault(); e.stopPropagation();
      this.zoomer(e.target === el ? e : auCentre(), e.deltaY * (e.deltaMode === 1 ? 33 : 1));
    }, { passive: false, capture: true });
    window.addEventListener('keydown', (e) => {
      if (visible()) this.journal(e);
      if (visible() && (e.key === 'Delete' || e.key === 'Backspace') && this.sel.size && !(/INPUT|TEXTAREA/.test(e.target.tagName) && e.target.value)) { e.preventDefault(); e.stopImmediatePropagation(); this.supprimerChoix(); return; }
      if (visible() && e.key === 'Alt') { e.preventDefault(); this.alt = true; return; }
      if (visible() && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const k = e.key, c = e.code;
        if (k === '+' || c === 'NumpadAdd' || k === 'PageUp') { e.preventDefault(); this.zoomer(auCentre(), -120); return; }
        if (k === '-' || c === 'NumpadSubtract' || k === 'PageDown') { e.preventDefault(); this.zoomer(auCentre(), 120); return; }
        if (k === ' ' || c === 'Space') { e.preventDefault(); this.espace = true; return; }
        if (k === 'Alt') { e.preventDefault(); this.alt = true; return; }
        if (k === 'Enter' && this.ext) { e.preventDefault(); this.finirExtrusion(true); return; }
        if (k === 'Escape') { if (this.ext) this.finirExtrusion(true); this.choisirOutil('crayon'); return; }
      }
      if (!visible() || !(e.ctrlKey || e.metaKey)) return;
      const k = e.key, c = e.code;
      const plus = k === '+' || k === '=' || c === 'NumpadAdd' || c === 'Equal', moins = k === '-' || k === '_' || c === 'NumpadSubtract' || c === 'Minus';
      if (plus || moins) { e.preventDefault(); e.stopPropagation(); this.zoomer(auCentre(), plus ? -120 : 120); }
      else if (k === '0' || c === 'Numpad0' || c === 'Digit0') { e.preventDefault(); this.faceAuPlan(true); }
    }, { capture: true });
    window.addEventListener('keyup', (e) => {
      if (e.key === ' ' || e.code === 'Space') this.espace = false;
      if (e.key === 'Alt') { this.alt = false; if (visible()) e.preventDefault(); } // pas de menu du navigateur
    });
    window.addEventListener('blur', () => { this.espace = false; this.alt = false; });
    el.addEventListener('pointerdown', (e) => {
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
      this.fermerListe();
      el.setPointerCapture(e.pointerId);
      this.journal(e);
      if (e.button === 2 || e.button === 1 || (e.buttons & 6) || (e.button === 0 && (this.espace || this.outil === 'main'))) { this.geste = { type: 'decaler', x: e.clientX, y: e.clientY }; return; }
      if (e.button === 0 && (e.altKey || this.alt)) { this.geste = { type: 'tourner', x: e.clientX, y: e.clientY }; return; }
      if (e.button === 5 || (e.buttons & 32)) { this.geste = { type: 'gommefine', modifie: false }; this.gommerFin(e); return; } // bout gomme du stylet = gomme de dessin
      if (e.button !== 0) return;
      if (this.dec) { this.geste = { type: 'decal', x0: e.clientX, y0: e.clientY, v0: this.dec.dist }; return; }
      if (this.outil === 'fleche') { this.geste = { type: 'fenetre', x0: e.clientX, y0: e.clientY, ev: { clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey } }; return; }
      if (this.outil === 'extruder') { this.debutExtrusion(e); return; }
      if (this.outil === 'gomme') { this.geste = { type: 'gomme', effaces: new Set() }; this.gommer(e); return; }
      if (this.outil === 'gommefine') { this.geste = { type: 'gommefine', modifie: false }; this.gommerFin(e); return; }
      if (this.outil === 'persp') {
        this.fermerAxe();
        const dep = this.departPersp(e), A = dep.A;
        const pl = this.planLibre(e, A), R = this.repere(pl);
        const X = this.rayon(e).intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(R.n, R.o), new THREE.Vector3());
        if (!X) return;
        this.geste = { type: 'trait', persp: true, plan: pl, pts: [this.versPlan(pl, X, R)], pr: [0.5], x0: e.clientX, y0: e.clientY, ecran: [[e.clientX, e.clientY]], A, dep };
        this.apercuPersp(this.geste); return;
      }
      if (this.outil === 'libre') {
        const pl = this.planLibre(e), R = this.repere(pl);
        const X = this.rayon(e).intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(R.n, R.o), new THREE.Vector3());
        if (!X) return;
        this.geste = { type: 'trait', plan: pl, pts: [this.versPlan(pl, X, R)], pr: [e.pressure || 0.5], x0: e.clientX, y0: e.clientY, ecran: [[e.clientX, e.clientY]] };
        this.majDirect(); return;
      }
      if (this.outil === 'crayon' || this.outil === 'arete' || this.outil === 'pinceau' || this.outil === 'remplir') {
        const rc = new THREE.Raycaster(); rc.ray.copy(this.rayon(e));
        const hit = rc.intersectObjects([...this.groupeVolumes.children, ...(this.groupeModele?.visible ? this.groupeModele.children : [])].filter((o) => o.isMesh), false)[0];
        if (hit) {
          const pf = this.planSurFace(hit);
          if (pf.id !== this.d.actif) { this.d.actif = pf.id; this.dessinerPlan(); this.pilule.hidden = true; }
        }
      }
      const X = this.surPlan(e);
      if (!X) { this.message('Ce plan est vu par la tranche : touche « Face » pour te remettre en face.'); return; }
      const p = this.plan();
      this.geste = { type: 'trait', plan: p, pts: [this.versPlan(p, X)], pr: [e.pressure || 0.5], x0: e.clientX, y0: e.clientY, ecran: [[e.clientX, e.clientY]], stab: this.outil === 'remplir' ? { mmpx: 1 / this.pixelsParMm(X) } : null };
      if (this.geste.stab) this.majTraceEcran(); else this.majDirect();
    });
    el.addEventListener('pointermove', (e) => {
      const g = this.geste;
      if (this.outil === 'gomme' || this.outil === 'gommefine') this.majCurseur(e);
      if ((e.buttons & 6) && g?.type !== 'decaler') {
        // bouton du stylet pressé en cours de route : on passe en décalage (le trait commencé est abandonné)
        if (this.direct) { this.scene.remove(this.direct); this.direct.traverse((o) => o.geometry?.dispose()); this.direct = null; }
        if (this.diagDernierBoutons !== e.buttons) this.journal(e);
        this.geste = { type: 'decaler', x: e.clientX, y: e.clientY };
        return;
      }
      if (this.diagDernierBoutons !== e.buttons) this.journal(e);
      if (!g && this.outil === 'extruder' && !e.buttons) { this.survolExtrusion(e); return; }
      if (!g) return;
      if (g.type === 'tourner') { this.tourner(e.clientX - g.x, e.clientY - g.y); g.x = e.clientX; g.y = e.clientY; return; }
      if (g.type === 'decaler') { this.decaler(e.clientX - g.x, e.clientY - g.y); g.x = e.clientX; g.y = e.clientY; return; }
      if (g.type === 'gomme') { this.gommer(e); return; }
      if (g.type === 'fenetre') { if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) > 6) g.bouge = true; if (g.bouge) this.majFenetre(g, e); return; }
      if (g.type === 'gommefine') { for (const c of e.getCoalescedEvents?.() || [e]) this.gommerFin(c, true); this.rafraichir(); return; }
      if (g.type === 'extruder') { this.tirerExtrusion(e); return; }
      if (g.type === 'decal') { this.tirerDecalage(e, g); return; }
      if (g.type === 'trait') {
        const evs = e.getCoalescedEvents?.() || [e];
        for (const c of evs.length ? evs : [e]) {
          const [lx, ly] = g.ecran[g.ecran.length - 1];
          if (Math.hypot(c.clientX - lx, c.clientY - ly) < 0.4) continue;
          const X = g.plan.libre ? this.rayon(c).intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(this.repere(g.plan).n, V(g.plan.o)), new THREE.Vector3()) : this.surPlan(c); if (!X) continue;
          g.pts.push(this.versPlan(g.plan, X)); g.pr.push(c.pressure || 0.5); g.ecran.push([c.clientX, c.clientY]);
        }
        if (g.persp) this.apercuPersp(g); else if (g.stab) this.majTraceEcran(); else this.majDirect();
      }
    });
    const fin = (e) => {
      this.journal(e);
      const g = this.geste; this.geste = null;
      if (!g) return;
      if (g.type === 'trait') this.finirTrait(g);
      if (g.type === 'fenetre') { if (g.bouge) this.finirFenetre(g, e); else this.choisirSous(g.ev); }
      if (g.type === 'extruder' && g.bouge) this.changer?.('Croquis : épaisseur');
      if (g.type === 'gommefine' && g.modifie) this.changer?.('Croquis : gommer');
      if (g.type === 'gomme' && this.gommeRemplis && !g.effaces.size) { this.gommeRemplis = false; this.changer?.('Croquis : effacer'); }
      if (g.type === 'gomme' && g.effaces.size) { this.d.traits = this.d.traits.filter((t) => !g.effaces.has(t)); this.changer?.('Croquis : effacer'); this.rafraichir(); }
      if (this.direct) { this.scene.remove(this.direct); this.direct.traverse((o) => o.geometry?.dispose()); this.direct = null; this.rendre(); }
      if (g?.persp && !this.dernierPersp) this.message('');
    };
    el.addEventListener('pointerup', fin);
    el.addEventListener('pointercancel', fin);
    // boule : tirer = tourner, double-tap = face au plan
    const b = this.hote.querySelector('.cq-boule');
    b.style.touchAction = 'none';
    b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); this.gBoule = { x: e.clientX, y: e.clientY }; b.classList.add('actif'); });
    b.addEventListener('pointermove', (e) => { const g = this.gBoule; if (!g) return; this.tourner(e.clientX - g.x, e.clientY - g.y); g.x = e.clientX; g.y = e.clientY; });
    const finB = () => { this.gBoule = null; b.classList.remove('actif'); };
    b.addEventListener('pointerup', finB); b.addEventListener('pointercancel', finB);
    b.addEventListener('dblclick', () => this.faceAuPlan(true));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  majDirect() {
    const g = this.geste; if (!g) return;
    if (this.direct) { this.scene.remove(this.direct); this.direct.traverse((o) => o.geometry?.dispose()); }
    const R = this.repere(g.plan);
    this.direct = this.ligne(g.pts.map((ab) => this.versMonde(g.plan, ab, R)), this.materiau(this.outil === 'arete' ? 'arete' : 'direct'));
    this.scene.add(this.direct); this.rendre();
  }
  // ---------- zones fermées ----------
  static dansPoly(q, P) {
    let c = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > q[1]) !== (P[j][1] > q[1]) && q[0] < ((P[j][0] - P[i][0]) * (q[1] - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c;
    return c;
  }
  static aire(P) { let a = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) a += (P[j][0] + P[i][0]) * (P[j][1] - P[i][1]); return Math.abs(a / 2); }
  // zone au point ab du plan p : plus petite forme fermée qui le contient, moins les formes posées dedans qui ne le contiennent pas
  zoneAuPoint(p, ab) {
    const formes = this.d.traits.filter((t) => t.plan === p.id && t.ferme && !t.arete).map((t) => ({ t, P: this.formeDe(t) })).filter((f) => f.P.length > 2);
    formes.forEach((f) => (f.A = EspaceCroquis.aire(f.P)));
    const autour = formes.filter((f) => EspaceCroquis.dansPoly(ab, f.P)).sort((a, b) => a.A - b.A);
    if (!autour.length) return null;
    const ext = autour[0];
    const dedans = formes.filter((f) => f !== ext && f.A < ext.A && EspaceCroquis.dansPoly(f.P[0], ext.P));
    const enfants = dedans.filter((f) => !dedans.some((g) => g !== f && g.A > f.A && EspaceCroquis.dansPoly(f.P[0], g.P)));
    return { trait: ext.t.id, trous: enfants.map((f) => f.t.id), plan: p };
  }
  zoneSous(e) {
    const ray = this.rayon(e);
    let best = null, dm = Infinity;
    for (const p of this.d.plans) {
      const R = this.repere(p);
      if (Math.abs(ray.direction.dot(R.n)) < 0.05) continue;
      const X = ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(R.n, R.o), new THREE.Vector3());
      if (!X) continue;
      const z = this.zoneAuPoint(p, this.versPlan(p, X, R));
      const dd = X.distanceTo(this.camera.position);
      if (z && dd < dm) { dm = dd; best = z; }
    }
    return best;
  }
  // ---------- couleurs, pinceau, stabilo, matières ----------
  styler(t) {
    if (this.style.c && this.style.c !== 'auto') t.c = this.style.c;
    if (this.style.w && this.style.w !== 2) t.w = this.style.w;
    if (this.outil === 'pinceau') { t.pinceau = true; t.w = this.style.w; delete t.droit; }
  }
  // couleur choisie avec des traits / volumes sélectionnés : ils prennent la couleur
  colorerChoix() {
    if (this.outil !== 'fleche' || !this.sel.size) return;
    for (const t of this.d.traits) if (this.sel.has(t.id)) { if (this.style.c === 'auto') delete t.c; else t.c = this.style.c; }
    for (const v of this.d.volumes || []) if (this.sel.has(v.id)) { v.mat = 'couleur'; v.c = this.style.c === 'auto' ? '#e9e4da' : this.style.c; }
    this.changer?.('Croquis : couleur'); this.rafraichir();
  }
  appliquerMatiere(k) {
    for (const v of this.d.volumes || []) if (this.sel.has(v.id)) { v.mat = k; if (k === 'couleur') v.c = this.style.c === 'auto' ? '#e9e4da' : this.style.c; if (k === 'blanc') delete v.mat; }
    this.changer?.('Croquis : matière'); this.sel.clear(); this.majChoix(); this.rafraichir();
  }
  majTraceEcran() {
    const g = this.geste; let svgEl = this.hote.querySelector('.cq-trace');
    if (!svgEl) { svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svgEl.setAttribute('class', 'cq-trace'); this.hote.appendChild(svgEl); }
    const r = this.hote.getBoundingClientRect(), c = this.style.c === 'auto' ? '#f2c94c' : this.style.c;
    svgEl.innerHTML = g ? `<polyline points="${g.ecran.map(([x, y]) => `${x - r.left},${y - r.top}`).join(' ')}" fill="none" stroke="${c}" stroke-opacity="${(this.style.o || 45) / 100}" stroke-width="${this.style.lg || 28}" stroke-linecap="round" stroke-linejoin="round"/>` : '';
  }
  // stabilo : chaque zone fermée traversée se remplit ; un volume touché prend la couleur
  // stabilo : une touche dans une forme fermée la remplit (ou colore le volume touché)
  remplirAuPoint([x, y]) {
    const d = this.d; d.remplis ||= [];
    const coul = this.style.c === 'auto' ? '#f2c94c' : this.style.c, op = (this.style.o || 45) / 100;
    const ev = { clientX: x, clientY: y };
    const v = this.volumeSous(ev);
    if (v) { v.mat = 'couleur'; v.c = coul; this.changer?.('Croquis : colorer'); this.rafraichir(); return; }
    const z = this.zoneSous(ev);
    if (!z) return this.message('Glisse pour colorier ; une touche remplit une forme fermée.');
    const cle = (q) => q.trait + '|' + (q.trous || []).slice().sort().join(',');
    const ex = d.remplis.find((q) => cle(q) === cle(z));
    if (ex) { ex.c = coul; ex.o = op; } else d.remplis.push({ id: this.nouvelId('R'), trait: z.trait, trous: z.trous, c: coul, o: op });
    this.changer?.('Croquis : remplir'); this.rafraichir();
  }
  // stabilo : bande libre, largeur en mm (celle vue à l'écran au moment du tracé)
  finirStabilo(g) {
    const pts = g.pts.map(([a, b]) => [r1(a), r1(b)]);
    const t = { id: this.nouvelId('T'), plan: g.plan.id, pts, stabilo: true, c: this.style.c === 'auto' ? '#f2c94c' : this.style.c, o: (this.style.o || 45) / 100, lg: Math.max(0.5, Math.round((this.style.lg || 28) * g.stab.mmpx * 10) / 10) };
    this.d.traits.push(t);
    this.changer?.('Croquis : stabilo');
    this.rafraichir();
  }
  // bandes de stabilo : une seule surface par plan / couleur / opacité (Clipper), donc jamais de surépaisseur là où ça se chevauche
  dessinerStabilos() {
    if (!this.groupeStabilos) { this.groupeStabilos = new THREE.Group(); this.scene.add(this.groupeStabilos); }
    this.groupeStabilos.children.forEach((o) => { o.geometry.dispose(); o.material.dispose(); }); this.groupeStabilos.clear();
    const d = this.d, C = globalThis.ClipperLib, K = 10, paquets = new Map();
    for (const t of d.traits) { if (!t.stabilo || t.pts.length < 1) continue; const k = `${t.plan}|${t.c}|${t.o}`; if (!paquets.has(k)) paquets.set(k, []); paquets.get(k).push(t); }
    for (const [k, ts] of paquets) {
      const p = d.plans.find((x) => x.id === ts[0].plan); if (!p) continue;
      const R = this.repere(p), formes = [];
      if (C) {
        const tous = [];
        for (const t of ts) {
          const co = new C.ClipperOffset(2, 0.25 * K), sol = new C.Paths();
          const chemin = (t.pts.length === 1 ? [t.pts[0], [t.pts[0][0] + 0.01, t.pts[0][1]]] : t.pts).map(([a, b]) => ({ X: Math.round(a * K), Y: Math.round(b * K) }));
          co.AddPath(chemin, C.JoinType.jtRound, C.EndType.etOpenRound); co.Execute(sol, (t.lg * K) / 2); tous.push(...sol);
        }
        const cl = new C.Clipper(), arbre = new C.PolyTree();
        cl.AddPaths(tous, C.PolyType.ptSubject, true);
        cl.Execute(C.ClipType.ctUnion, arbre, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
        for (const ex of C.JS.PolyTreeToExPolygons(arbre)) {
          const sh = new THREE.Shape(ex.outer.map((q) => new THREE.Vector2(q.X / K, q.Y / K)));
          for (const h of ex.holes) sh.holes.push(new THREE.Path(h.map((q) => new THREE.Vector2(q.X / K, q.Y / K))));
          formes.push(sh);
        }
      }
      if (!formes.length) continue;
      const [, c, o] = k.split('|');
      const m = new THREE.Mesh(new THREE.ShapeGeometry(formes, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(c), transparent: true, opacity: +o, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.applyMatrix4(new THREE.Matrix4().makeBasis(R.u, R.v, R.n).setPosition(R.o.clone().addScaledVector(R.n, 0.5)));
      m.renderOrder = 2;
      this.groupeStabilos.add(m);
    }
  }
  // cercle de la gomme sous le stylet (taille réglable)
  majCurseur(e) {
    let c = this.hote.querySelector('.cq-curseur');
    if (!c) { c = document.createElement('div'); c.className = 'cq-curseur'; this.hote.appendChild(c); }
    const on = this.outil === 'gomme' || this.outil === 'gommefine';
    c.hidden = !on || (!e && !this.dernierCurseur);
    if (!on) return;
    if (e) this.dernierCurseur = [e.clientX, e.clientY];
    if (!this.dernierCurseur) return;
    const r = this.hote.getBoundingClientRect(), dd = 2 * (this.style.gomme || 12);
    Object.assign(c.style, { left: this.dernierCurseur[0] - r.left + 'px', top: this.dernierCurseur[1] - r.top + 'px', width: dd + 'px', height: dd + 'px' });
  }
  dessinerRemplis() {
    if (!this.groupeRemplis) { this.groupeRemplis = new THREE.Group(); this.scene.add(this.groupeRemplis); }
    this.groupeRemplis.children.forEach((o) => o.geometry.dispose()); this.groupeRemplis.clear();
    const d = this.d; if (!d.remplis?.length) return;
    d.remplis = d.remplis.filter((f) => d.traits.some((t) => t.id === f.trait) && (f.trous || []).every((h) => d.traits.some((t) => t.id === h)));
    for (const f of d.remplis) {
      const t = d.traits.find((x) => x.id === f.trait), p = d.plans.find((x) => x.id === t.plan); if (!p) continue;
      const forme = new THREE.Shape(this.formeDe(t).map(([a, b]) => new THREE.Vector2(a, b)));
      for (const id of f.trous || []) { const h = d.traits.find((x) => x.id === id); if (h) forme.holes.push(new THREE.Path(this.formeDe(h).map(([a, b]) => new THREE.Vector2(a, b)))); }
      const R = this.repere(p);
      const m = new THREE.Mesh(new THREE.ShapeGeometry(forme), new THREE.MeshBasicMaterial({ color: new THREE.Color(f.c), transparent: true, opacity: f.o ?? 0.55, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
      m.applyMatrix4(new THREE.Matrix4().makeBasis(R.u, R.v, R.n).setPosition(R.o.clone().addScaledVector(R.n, 0.3)));
      m.userData.rempli = f;
      this.groupeRemplis.add(m);
    }
  }

  // ---------- profondeur du plan de dessin ----------
  // même orientation, autre profondeur : on prend (ou crée) le plan parallèle, les dessins existants ne bougent pas
  planParallele(p, prof) {
    const R = this.repere(p);
    const ok = (q) => { const S = this.repere(q); return S.u.dot(R.u) > 0.9999 && S.v.dot(R.v) > 0.9999 && Math.abs(S.o.dot(R.n) - prof) < 0.05; };
    let q = this.d.plans.find(ok);
    if (!q) {
      const o = R.o.clone().addScaledVector(R.n, prof - R.o.dot(R.n));
      q = { id: this.nouvelId('P'), nom: p.nom, o: A(o), u: p.u.slice(), v: p.v.slice() };
      if (p.libre) q.libre = true;
      this.d.plans.push(q);
    }
    return q;
  }
  majProfondeur() {
    const b = this.hote.querySelector('.cq-prof'); if (!b) return;
    const p = this.plan(), vis = ['crayon', 'arete'].includes(this.outil) && !p.libre && !this.dec;
    b.hidden = !vis; if (!vis) return;
    const R = this.repere(p);
    b.querySelector('.cq-prof-n').textContent = this.nomAuto(p);
    b.querySelector('.cq-ext-v').textContent = `${String(r1(R.o.dot(R.n))).replace('.', ',')} mm`;
  }
  actionProfondeur(a) {
    const p = this.plan(), R = this.repere(p), prof = R.o.dot(R.n);
    const aller = (v) => { const q = this.planParallele(p, Math.round(v * 10) / 10); this.d.actif = q.id; this.pilule.hidden = true; this.changer?.('Croquis : profondeur du plan'); this.rafraichir(); };
    if (a === 'plus') aller(prof + this.pas * 2);
    else if (a === 'moins') aller(prof - this.pas * 2);
    else if (a === 'pave') this.ouvrirPave(r1(prof), aller);
  }

  // ---------- dupliquer / déplacer en 3D ----------
  // ce qui bouge : les traits choisis, plus les traits des volumes choisis ; les volumes suivent leurs traits
  commencerDecalage(copie) {
    const d = this.d; d.volumes ||= [];
    const ids = new Set();
    for (const id of this.sel) { const v = d.volumes.find((x) => x.id === id); if (v) { ids.add(v.trait); (v.trous || []).forEach((h) => ids.add(h)); } else ids.add(id); }
    let traits = d.traits.filter((t) => ids.has(t.id) && !t.segs);
    if (!traits.length) return;
    if (copie) {
      const map = new Map();
      const neufs = traits.map((t) => { const n = JSON.parse(JSON.stringify(t)); n.id = this.nouvelId('T'); map.set(t.id, n.id); return n; });
      d.traits.push(...neufs);
      for (const v of d.volumes.slice()) if (map.has(v.trait) && (v.trous || []).every((h) => map.has(h))) { const nv = JSON.parse(JSON.stringify(v)); nv.id = this.nouvelId('V'); nv.trait = map.get(v.trait); if (nv.trous) nv.trous = nv.trous.map((h) => map.get(h)); d.volumes.push(nv); }
      traits = neufs;
      this.sel = new Set(neufs.map((t) => t.id));
    }
    const t0 = traits.find((t) => !t.p3);
    this.dec = { traits, orig: traits.map((t) => JSON.parse(JSON.stringify(t))), copie, axe: t0 ? 'n' : 'x', dist: 0, n: t0 ? this.repere(this.plan(t0.plan)).n : new THREE.Vector3(0, 0, 1) };
    this.hote.querySelector('.cq-copie').hidden = true;
    this.hote.querySelector('.cq-decal').hidden = false;
    this.majProfondeur();
    this.appliquerDecalage();
    this.message('Glisse le stylet pour décaler, ou tape la distance.');
  }
  vecteurDecal() {
    const k = this.dec.axe;
    return k === 'n' ? this.dec.n.clone() : k === 'x' ? new THREE.Vector3(1, 0, 0) : k === 'y' ? HAUT.clone() : new THREE.Vector3(0, 0, 1);
  }
  // aperçu : les objets bougent à l'écran ; les données changent à la validation
  appliquerDecalage() {
    const dec = this.dec; if (!dec) return;
    this.hote.querySelectorAll('[data-d]').forEach((b) => b.classList.toggle('actif', b.dataset.d === dec.axe));
    this.hote.querySelector('[data-dv="pave"]').textContent = `${String(r1(dec.dist)).replace('.', ',')} mm`;
    this.rafraichir();
    const D = this.vecteurDecal().multiplyScalar(dec.dist), ids = new Set(dec.traits.map((t) => t.id));
    for (const o of this.groupeTraits.children) if (ids.has(o.userData.trait?.id)) o.position.add(D);
    for (const o of this.groupeVolumes.children) { const v = o.userData.volume; if (v && ids.has(v.trait)) o.position.add(D); }
    this.rendre();
  }
  tirerDecalage(e, g) {
    const dec = this.dec, w = this.vecteurDecal();
    const C = this.cible.clone(), a = this.versEcran(C), b = this.versEcran(C.clone().addScaledVector(w, 100));
    let dir = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(dir[0], dir[1]);
    let k;
    if (L > 8) k = ((e.clientX - g.x0) * dir[0] + (e.clientY - g.y0) * dir[1]) / L / (L / 100);
    else k = -(e.clientY - g.y0) / this.pixelsParMm(C); // l'axe pointe vers soi : on glisse vers le haut
    dec.dist = Math.round((g.v0 + k) / this.pas) * this.pas;
    this.appliquerDecalage();
  }
  actionDecalage(a) {
    const dec = this.dec; if (!dec) return;
    if (a === 'plus') { dec.dist += this.pas * 2; return this.appliquerDecalage(); }
    if (a === 'moins') { dec.dist -= this.pas * 2; return this.appliquerDecalage(); }
    if (a === 'pave') return this.ouvrirPave(r1(dec.dist), (n) => { dec.dist = n; this.appliquerDecalage(); });
    if (a === 'annuler') {
      if (dec.copie) { const ids = new Set(dec.traits.map((t) => t.id)); this.d.traits = this.d.traits.filter((t) => !ids.has(t.id)); this.d.volumes = (this.d.volumes || []).filter((v) => !ids.has(v.trait)); this.sel.clear(); }
      this.dec = null;
    } else {
      // valider : chaque trait passe sur le plan décalé (ou ses points bougent dans le plan)
      const D = this.vecteurDecal().multiplyScalar(dec.dist);
      if (dec.dist) for (const t of dec.traits) {
        if (t.p3) { t.p3 = t.p3.map((q) => [r1(q[0] + D.x), r1(q[1] + D.y), r1(q[2] + D.z)]); continue; }
        const p = this.plan(t.plan), R = this.repere(p), dn = D.dot(R.n), du = D.dot(R.u), dv = D.dot(R.v);
        if (Math.abs(dn) > 0.01) t.plan = this.planParallele(p, R.o.dot(R.n) + dn).id;
        if (Math.abs(du) > 0.01 || Math.abs(dv) > 0.01) { t.pts = t.pts.map(([x, y]) => [r1(x + du), r1(y + dv)]); this.cache.delete(t); }
      }
      this.dec = null;
      if (dec.copie || dec.dist) this.changer?.(dec.copie ? 'Croquis : dupliquer' : 'Croquis : déplacer');
    }
    this.hote.querySelector('.cq-decal').hidden = true;
    this.pave.hidden = true;
    this.majChoix(); this.rafraichir();
  }

  // ---------- perspective : traits droits sur les axes, coins partagés, faces trouvées ----------
  sommets() {
    const L = [];
    for (const t of this.d.traits) if (t.p3) for (const q of t.p3) if (!L.some((x) => Math.abs(x[0] - q[0]) + Math.abs(x[1] - q[1]) + Math.abs(x[2] - q[2]) < 1)) L.push(q);
    return L.map(V);
  }
  sommetSous(e, tol = 20) {
    const r = this.zone.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, dm = tol;
    for (const S of this.sommets()) { const [sx, sy] = this.versEcran(S); const dd = Math.hypot(sx - x, sy - y); if (dd < dm) { dm = dd; best = S; } }
    return best;
  }
  solSous(e) {
    const ray = this.rayon(e);
    if (ray.direction.y < -0.02) return ray.intersectPlane(new THREE.Plane(HAUT.clone(), 0), new THREE.Vector3());
    return null;
  }
  // point de la droite (A, w) le plus proche du rayon
  surDroite(A, w, ray) {
    const r = ray.direction, w0 = A.clone().sub(ray.origin);
    const a = w.dot(w), b = w.dot(r), c = r.dot(r), d = w.dot(w0), e2 = r.dot(w0), den = a * c - b * b;
    if (Math.abs(den) < 1e-9) return A.clone();
    const t = (b * e2 - c * d) / den;
    return A.clone().addScaledVector(w, t);
  }
  // point de départ : un coin (28 px), sinon un point d'une arête (16 px), sinon le sol (s'il est raisonnablement près), sinon face à la vue
  departPersp(e) {
    const S = this.sommetSous(e, 28); if (S) return { A: S, quoi: 'coin' };
    const r = this.zone.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, ray = this.rayon(e);
    let best = null, dm = 16;
    for (const t of this.d.traits) if (t.p3) {
      const P = V(t.p3[0]), Q = V(t.p3[1]), a = this.versEcran(P), b = this.versEcran(Q);
      const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; if (!L2) continue;
      const k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2)), dd = Math.hypot(x - a[0] - k * dx, y - a[1] - k * dy);
      if (dd < dm) { dm = dd; const w = Q.clone().sub(P), X = this.surDroite(P, w, ray), kk = Math.max(0, Math.min(1, X.clone().sub(P).dot(w) / w.lengthSq())); best = P.clone().addScaledVector(w, kk); best.set(r1(best.x), r1(best.y), r1(best.z)); }
    }
    if (best) return { A: best, quoi: 'arete' };
    const G = this.solSous(e), dc = this.camera.position.distanceTo(this.cible);
    if (G && G.distanceTo(this.camera.position) < dc * 3) return { A: G.set(r1(G.x), 0, r1(G.z)), quoi: 'sol' };
    const dir = this.cible.clone().sub(this.camera.position);
    return { A: ray.at(dir.dot(ray.direction), new THREE.Vector3()), quoi: 'vue' };
  }
  // lecture du trait : axe X / Y / Z (ou libre) d'après le premier et le dernier point à l'écran ; même règle pendant l'aperçu et à la fin
  interpreter(g, force = null) {
    const ec = g.ecran, s0 = { clientX: ec[0][0], clientY: ec[0][1] }, s1 = { clientX: ec[ec.length - 1][0], clientY: ec[ec.length - 1][1] };
    if (Math.hypot(s1.clientX - s0.clientX, s1.clientY - s0.clientY) < 10) return null;
    const A = g.A;
    const d = [s1.clientX - s0.clientX, s1.clientY - s0.clientY], ld = Math.hypot(d[0], d[1]);
    const a0 = this.versEcran(A);
    const AXES = { x: new THREE.Vector3(1, 0, 0), y: HAUT.clone(), z: new THREE.Vector3(0, 0, 1) };
    let axe = null;
    if (force) axe = force === 'libre' ? null : { nom: force, w: AXES[force] };
    else {
      let meilleur = Math.cos((25 * Math.PI) / 180);
      for (const nom of ['x', 'y', 'z']) {
        const w = AXES[nom], a1 = this.versEcran(A.clone().addScaledVector(w, 100)), e = [a1[0] - a0[0], a1[1] - a0[1]], le = Math.hypot(e[0], e[1]);
        if (le < 4) continue;
        const c = Math.abs((d[0] * e[0] + d[1] * e[1]) / (ld * le));
        if (c > meilleur) { meilleur = c; axe = { nom, w }; }
      }
    }
    let B, colle = false;
    const S = this.sommetSous(s1, 22);
    if (axe) {
      if (S && S.distanceTo(A) > 1) { const k = S.clone().sub(A).dot(axe.w), P = A.clone().addScaledVector(axe.w, k); if (P.distanceTo(S) < Math.max(2, 0.04 * Math.abs(k))) { B = S.clone(); colle = true; } }
      if (!colle) {
        B = this.surDroite(A, axe.w, this.rayon(s1));
        let k = B.clone().sub(A).dot(axe.w), ppm = this.pixelsParMm(B), dm = 14;
        for (const Q of this.sommets()) { if (Q.distanceTo(A) < 1) continue; const kq = Q.clone().sub(A).dot(axe.w); if (Math.abs(kq - k) * ppm < dm && Math.abs(kq) > 5) { dm = Math.abs(kq - k) * ppm; k = kq; } }
        B = A.clone().addScaledVector(axe.w, Math.round(k * 10) / 10);
      }
    } else if (S) { B = S.clone(); colle = true; }
    else { const R = this.repere(g.plan); B = this.rayon(s1).intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(R.n, R.o), new THREE.Vector3()) || A.clone(); }
    if (B.distanceTo(A) < 5) return null;
    return { A, B, axe: axe?.nom || null, colle };
  }
  // aperçu pendant le tracé : le trait brut en léger, le segment retenu en couleur d'axe (X rouge, Y vert, Z bleu), les coins accrochés en rond
  apercuPersp(g) {
    if (this.direct) { this.scene.remove(this.direct); this.direct.traverse((o) => o.geometry?.dispose()); }
    const grp = new THREE.Group(), R = this.repere(g.plan);
    if (g.pts.length > 1) grp.add(this.ligne(g.pts.map((ab) => this.versMonde(g.plan, ab, R)), this.materiau('autre')));
    const it = this.interpreter(g);
    const pts = [g.A];
    if (it) {
      grp.add(this.ligne([it.A, it.B], this.materiau('axe-' + (it.axe || 'libre'))));
      if (it.colle) pts.push(it.B);
    }
    const pg = new THREE.BufferGeometry().setFromPoints(pts);
    grp.add(new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xd98a4e, size: 13, sizeAttenuation: false, depthTest: false })));
    grp.renderOrder = 5;
    this.direct = grp; this.scene.add(grp); this.rendre();
    this.message(it ? `${it.axe ? { x: 'Largeur (X)', y: 'Hauteur (Y)', z: 'Profondeur (Z)' }[it.axe] : 'Libre'} · ${Math.round(it.A.distanceTo(it.B))} mm${it.colle ? ' · accroché au coin' : ''}` : (g.dep?.quoi === 'coin' ? 'Départ sur un coin' : g.dep?.quoi === 'arete' ? 'Départ sur une arête' : g.dep?.quoi === 'sol' ? 'Départ au sol' : 'Départ dans l’espace'));
  }
  finirPerspective(g, force = null, remplace = null) {
    const it = this.interpreter(g, force);
    if (!it) return;
    const t = { id: remplace?.id || this.nouvelId('T'), p3: [it.A, it.B].map((q) => [r1(q.x), r1(q.y), r1(q.z)]) };
    if (it.axe) t.axe = it.axe;
    this.styler(t);
    if (remplace) { const i = this.d.traits.indexOf(remplace); this.d.traits.splice(i, 1, t); this.d.traits = this.d.traits.filter((x) => !(x.segs && x.segs.includes(t.id))); }
    else this.d.traits.push(t);
    this.chercherFaces(t);
    this.changer?.('Croquis : trait en perspective');
    this.rafraichir();
    // corriger l'axe d'un tap si la lecture est fausse
    this.dernierPersp = { g, t };
    this.ouvrirAxe(it.axe);
  }
  ouvrirAxe(axe) {
    let b = this.hote.querySelector('.cq-axe');
    if (!b) {
      b = document.createElement('div'); b.className = 'cq-axe';
      b.innerHTML = '<span>Axe :</span>' + [['x', 'X'], ['y', 'Y'], ['z', 'Z'], ['libre', 'Libre']].map(([k, l]) => `<button data-axe="${k}" class="ax-${k}">${l}</button>`).join('') + '<button data-axe="ok" class="cq-ok">OK</button>';
      this.hote.appendChild(b);
      b.querySelectorAll('[data-axe]').forEach((x) => (x.onclick = () => {
        const k = x.dataset.axe, dp = this.dernierPersp;
        if (k === 'ok' || !dp) return this.fermerAxe();
        if (!this.d.traits.includes(dp.t)) return this.fermerAxe();
        this.finirPerspective(dp.g, k, dp.t);
      }));
    }
    b.querySelectorAll('[data-axe]').forEach((x) => x.classList.toggle('actif', x.dataset.axe === (axe || 'libre')));
    b.hidden = false;
  }
  fermerAxe() { const b = this.hote.querySelector('.cq-axe'); if (b) b.hidden = true; this.dernierPersp = null; }
  // coins visibles en mode Perspective, pour viser
  dessinerCoins() {
    if (this.coins) { this.scene.remove(this.coins); this.coins.geometry.dispose(); this.coins = null; }
    if (this.outil !== 'persp') return;
    const S = this.sommets(); if (!S.length) return;
    this.coins = new THREE.Points(new THREE.BufferGeometry().setFromPoints(S), new THREE.PointsMaterial({ color: this.sombre() ? 0xeceae4 : 0x2b2c30, size: 8, sizeAttenuation: false, depthTest: false }));
    this.coins.renderOrder = 4; this.scene.add(this.coins);
  }
  // un nouveau segment peut fermer une face à 4 côtés (A-B-C-D coplanaires) : elle devient une forme fermée extrudable
  chercherFaces(t) {
    const segs = this.d.traits.filter((x) => x.p3), cle = (q) => q.map((c) => Math.round(c)).join(',');
    const voisins = (q) => segs.filter((x) => cle(x.p3[0]) === cle(q) || cle(x.p3[1]) === cle(q)).map((x) => ({ s: x, q: cle(x.p3[0]) === cle(q) ? x.p3[1] : x.p3[0] }));
    const [A, B] = t.p3;
    for (const n1 of voisins(B)) {
      if (n1.s === t) continue;
      for (const n2 of voisins(n1.q)) {
        if (n2.s === n1.s || n2.s === t) continue;
        for (const n3 of voisins(n2.q)) {
          if (n3.s === n2.s || n3.s === n1.s || n3.s === t || cle(n3.q) !== cle(A)) continue;
          const P = [A, B, n1.q, n2.q].map(V);
          const N = P[1].clone().sub(P[0]).cross(P[3].clone().sub(P[0]));
          if (N.length() < 1) continue; N.normalize();
          if (Math.abs(P[2].clone().sub(P[0]).dot(N)) > 2) continue;
          const ids = [t.id, n1.s.id, n2.s.id, n3.s.id].sort();
          if (this.d.traits.some((x) => x.segs && x.segs.join() === ids.join())) continue;
          const u = P[1].clone().sub(P[0]).normalize(), v = N.clone().cross(u).normalize();
          let pl = this.d.plans.find((p) => { const R = this.repere(p); return Math.abs(R.n.dot(N)) > 0.9999 && Math.abs(P[0].clone().sub(R.o).dot(R.n)) < 0.5; });
          if (!pl) { pl = { id: this.nouvelId('P'), nom: 'Face', libre: true, o: A.slice(), u: [u.x, u.y, u.z].map((c) => +c.toFixed(6)), v: [v.x, v.y, v.z].map((c) => +c.toFixed(6)) }; this.d.plans.push(pl); }
          const R = this.repere(pl);
          this.d.traits.push({ id: this.nouvelId('T'), plan: pl.id, pts: P.map((X) => this.versPlan(pl, X, R).map(r1)), ferme: true, segs: ids });
        }
      }
    }
  }
  // 3D libre : plan face à la vue, à la profondeur de ce qui est sous le stylet (volume, trait) sinon du centre de vue
  planLibre(e, force = null) {
    const ray = this.rayon(e);
    let P = force ? force.clone() : null;
    const rc = new THREE.Raycaster(); rc.ray.copy(ray);
    const hit = P ? null : rc.intersectObjects(this.groupeVolumes.children.filter((o) => o.isMesh), false)[0];
    if (P) { /* point imposé */ } else if (hit) P = hit.point.clone();
    else {
      const t = this.traitSous(e);
      if (t) { const l = this.groupeTraits.children.find((x) => x.userData.trait === t); let dm = Infinity; for (const X of l?.userData.pts || []) { const dd = ray.distanceSqToPoint(X); if (dd < dm) { dm = dd; P = X.clone(); } } }
    }
    if (!P) { const dir = this.cible.clone().sub(this.camera.position); P = ray.at(dir.dot(ray.direction), new THREE.Vector3()); }
    const N = this.camera.position.clone().sub(this.cible).normalize();
    const v = this.camera.up.clone().sub(N.clone().multiplyScalar(N.dot(this.camera.up))).normalize();
    const u = new THREE.Vector3().crossVectors(v, N).normalize();
    return { id: '_libre', nom: 'Libre', libre: true, o: A(P), u: A(u), v: A(v) };
  }
  // plan posé sur la face d'un volume touchée (réutilise un plan existant s'il est le même)
  planSurFace(hit) {
    const N = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize(), X = hit.point;
    for (const p of this.d.plans) { const R = this.repere(p); if (Math.abs(R.n.dot(N)) > 0.9999 && Math.abs(X.clone().sub(R.o).dot(R.n)) < 0.5) return p; }
    let v = HAUT.clone().sub(N.clone().multiplyScalar(N.dot(HAUT)));
    if (v.length() < 0.1) v = new THREE.Vector3(0, 0, -Math.sign(N.y || 1));
    v.normalize();
    const u = new THREE.Vector3().crossVectors(v, N).normalize();
    const p = { id: this.nouvelId('P'), nom: 'Face de volume', o: A(X), u: A(u), v: A(v) };
    this.d.plans.push(p);
    return p;
  }

  // ---------- volumes (extrusions) ----------
  formeDe(t) {
    let pts = this.pointsLisses(t).map((q) => [q[0], q[1]]);
    if (pts.length > 2 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.5) pts = pts.slice(0, -1);
    return pts;
  }
  dessinerVolumes() {
    this.groupeVolumes.children.forEach((o) => o.geometry?.dispose());
    this.groupeVolumes.clear();
    const s = this.sombre();
    for (const v of this.d.volumes || []) {
      const t = this.d.traits.find((x) => x.id === v.trait), p = t && this.plan(t.plan);
      if (!p || !v.ep) continue;
      const pts = this.formeDe(t); if (pts.length < 3) continue;
      const forme = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)));
      for (const id of v.trous || []) { const h = this.d.traits.find((x) => x.id === id); if (h) { const q = this.formeDe(h); if (q.length > 2) forme.holes.push(new THREE.Path(q.map(([a, b]) => new THREE.Vector2(a, b)))); } }
      const g = new THREE.ExtrudeGeometry(forme, { depth: Math.abs(v.ep), bevelEnabled: false, curveSegments: 1 });
      const R = this.repere(p);
      const m = new THREE.Matrix4().makeBasis(R.u, R.v, R.n).setPosition(R.o);
      if (v.ep < 0) m.multiply(new THREE.Matrix4().makeTranslation(0, 0, v.ep));
      const choisi = this.sel?.has(v.id) || this.ext?.v === v;
      const T = textures(), base = { roughness: 0.85, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };
      const mp = choisi ? { color: 0x9cc8ff } : v.mat === 'bois' ? { color: 0xffffff, map: T.bois, roughness: 0.7 } : v.mat === 'beton' ? { color: 0xffffff, map: T.beton, roughness: 0.95 } : v.mat === 'metal' ? { color: 0xb9bcc2, metalness: 0.85, roughness: 0.35 } : v.mat === 'couleur' && v.c ? { color: new THREE.Color(v.c) } : { color: s ? 0xd9d4ca : 0xe9e4da };
      const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ ...base, ...mp }));
      mesh.applyMatrix4(m); mesh.userData.volume = v;
      const aretes = new THREE.LineSegments(new THREE.EdgesGeometry(g, 25), new THREE.LineBasicMaterial({ color: choisi ? 0x4ea3ff : s ? 0x1d1e21 : 0x3a3b3f }));
      aretes.applyMatrix4(m); aretes.userData.volume = v;
      this.groupeVolumes.add(mesh, aretes);
    }
  }
  // toucher une forme fermée (ou un volume déjà fait) : l'extrusion démarre, on tire pour l'épaisseur
  debutExtrusion(e) {
    if (this.survol) { this.scene.remove(this.survol); this.survol.geometry.dispose(); this.survol = null; }
    const d = this.d; d.volumes ||= [];
    let v = this.volumeSous(e);
    let t = v ? null : this.traitSous(e);
    if (t?.p3 || t?.stabilo) t = null;
    if (!v && !t) {
      // touché à l'intérieur : la zone sous le stylet (forme entière, forme intérieure, ou l'entre-deux)
      const z = this.zoneSous(e);
      if (!z) { if (this.ext) this.finirExtrusion(true); return this.message('Touche le bord d’une forme ou l’intérieur d’une zone fermée.'); }
      const cle = (x) => x.trait + '|' + (x.trous || []).slice().sort().join(',');
      v = d.volumes.find((x) => cle(x) === cle(z));
      if (!v) { v = { id: this.nouvelId('V'), trait: z.trait, ep: 0 }; if (z.trous.length) v.trous = z.trous; d.volumes.push(v); }
    }
    if (t?.arete) return this.message('Une arête ne s’extrude pas : touche une forme fermée.');
    if (!v) {
      if (this.ext && this.ext.v.trait === t.id && !this.ext.v.trous?.length) v = this.ext.v;
      else {
        v = d.volumes.find((x) => x.trait === t.id && !x.trous?.length);
        if (!v) {
          if (!t.ferme) { t.ferme = true; this.cache.delete(t); this.message('Forme fermée automatiquement.'); }
          v = { id: this.nouvelId('V'), trait: t.id, ep: 0 };
          d.volumes.push(v);
        }
      }
    }
    if (this.ext && this.ext.v !== v) this.finirExtrusion(false);
    const t2 = d.traits.find((x) => x.id === v.trait), p = this.plan(t2.plan), R = this.repere(p);
    // on tire vers le haut = plus épais, vers le bas = moins ; côté = celui d'où l'on regarde (⇅ pour changer)
    const c = this.formeDe(t2).reduce((s, q, i, a) => [s[0] + q[0] / a.length, s[1] + q[1] / a.length], [0, 0]);
    const C = this.versMonde(p, c, R);
    const sg = v.ep ? Math.sign(v.ep) : (this.camera.position.clone().sub(C).dot(R.n) >= 0 ? 1 : -1);
    const e0 = this.versEcran(C), e1 = this.versEcran(C.clone().addScaledVector(R.n, 100)), L = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]);
    this.ext = { v, ep0: v.ep || 0 };
    this.geste = { type: 'extruder', x0: e.clientX, y0: e.clientY, ppm: this.pixelsParMm(C), ep0: Math.abs(v.ep || 0), sg, bouge: false };
    this.barreExt.hidden = false; this.majExt();
    this.rafraichir();
    // pile en face : on tourne un peu la vue pour voir l'épaisseur
    if (L <= 15 && !this.dejaTourne) { this.dejaTourne = true; setTimeout(() => this.vueTroisQuarts(C), 0); }
  }
  tirerExtrusion(e) {
    const g = this.geste, v = this.ext?.v; if (!v) return;
    if (Math.abs(e.clientY - g.y0) > 3) g.bouge = true;
    if (!g.bouge) return;
    const k = -(e.clientY - g.y0) / g.ppm;
    // on peut traverser le plan : en descendant sous zéro, l'épaisseur part de l'autre côté
    const ep = g.sg * Math.round((g.ep0 + k) / this.pas) * this.pas;
    if (ep !== v.ep) { v.ep = ep; this.majExt(); this.rafraichir(); }
  }
  majExt() { const v = this.ext?.v; if (v) this.barreExt.querySelector('.cq-ext-v').textContent = `${v.ep < 0 ? '− ' : ''}${String(Math.abs(v.ep)).replace('.', ',')} mm`; }
  actionExt(a) {
    const v = this.ext?.v; if (!v) return;
    if (a === 'ok') return this.finirExtrusion(true);
    if (a === 'pave') { this.paveCible = null; this.saisie = ''; this.pave.querySelector('.cq-pave-v').textContent = String(Math.abs(v.ep)).replace('.', ','); this.pave.hidden = false; return; }
    const sg = v.ep < 0 ? -1 : 1;
    if (a === 'plus') v.ep = sg * (Math.abs(v.ep) + this.pas);
    if (a === 'moins') v.ep = sg * Math.max(0, Math.abs(v.ep) - this.pas);
    if (a === 'sens') v.ep = -v.ep;
    this.changer?.('Croquis : épaisseur'); this.majExt(); this.rafraichir();
  }
  ouvrirPave(valeur, cible) { this.saisie = ''; this.paveCible = cible; this.pave.querySelector('.cq-pave-v').textContent = String(valeur).replace('.', ','); this.pave.hidden = false; }
  touchePave(k) {
    if (k === 'annuler') { this.pave.hidden = true; return; }
    if (k === 'ok') {
      const txt = (this.saisie || '').replace(',', '.'), n = parseFloat(txt);
      this.pave.hidden = true;
      if (this.paveCible) { if (Number.isFinite(n)) this.paveCible(n); return; }
      const v = this.ext?.v;
      if (v && n > 0) { v.ep = (v.ep < 0 ? -1 : 1) * Math.round(n * 10) / 10; this.changer?.('Croquis : épaisseur'); this.majExt(); this.rafraichir(); }
      return;
    }
    if (k === '−') { this.saisie = (this.saisie || '').startsWith('-') ? this.saisie.slice(1) : '-' + (this.saisie || ''); this.pave.querySelector('.cq-pave-v').textContent = this.saisie; return; }
    if (k === '⌫') this.saisie = (this.saisie || '').slice(0, -1);
    else if (k === ',') { if (!(this.saisie || '').includes(',')) this.saisie = (this.saisie || '0') + ','; }
    else if ((this.saisie || '').length < 7) this.saisie = (this.saisie || '') + k;
    this.pave.querySelector('.cq-pave-v').textContent = this.saisie || '0';
  }
  // au survol en mode Extruder : la forme ou la zone qui sera prise se colore en vert
  formeExtrudable(e) {
    const v = this.volumeSous(e); if (v) return { v };
    const t = this.traitSous(e);
    if (t && !t.arete && !t.p3 && t.plan) return { trait: t.id, trous: [], plan: this.d.plans.find((p) => p.id === t.plan), ouverte: !t.ferme };
    return this.zoneSous(e);
  }
  survolExtrusion(e) {
    if (this.attSurvol) return;
    this.attSurvol = requestAnimationFrame(() => {
      this.attSurvol = 0;
      if (this.survol) { this.scene.remove(this.survol); this.survol.geometry.dispose(); this.survol = null; }
      const z = this.formeExtrudable(e);
      if (z && !z.v && z.plan) {
        const t = this.d.traits.find((x) => x.id === z.trait);
        const forme = new THREE.Shape(this.formeDe(t).map(([a, b]) => new THREE.Vector2(a, b)));
        for (const id of z.trous) { const h = this.d.traits.find((x) => x.id === id); if (h) forme.holes.push(new THREE.Path(this.formeDe(h).map(([a, b]) => new THREE.Vector2(a, b)))); }
        const R = this.repere(z.plan);
        this.survol = new THREE.Mesh(new THREE.ShapeGeometry(forme), new THREE.MeshBasicMaterial({ color: 0x4caf6a, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false, depthTest: false }));
        this.survol.applyMatrix4(new THREE.Matrix4().makeBasis(R.u, R.v, R.n).setPosition(R.o));
        this.survol.renderOrder = 6; this.scene.add(this.survol);
        this.message(z.ouverte ? '✓ Extrudable (la forme sera fermée)' : z.trous.length ? `✓ Extrudable : zone avec ${z.trous.length} trou${z.trous.length > 1 ? 's' : ''}` : '✓ Extrudable');
      } else this.message(z?.v ? '✓ Volume : tire pour changer l’épaisseur' : 'Touche une forme fermée ou l’intérieur d’une zone.');
      this.rendre();
    });
  }
  finirExtrusion(cacher) {
    const v = this.ext?.v;
    if (v && !v.ep) { this.d.volumes = this.d.volumes.filter((x) => x !== v); }
    this.ext = null;
    if (cacher) { this.barreExt.hidden = true; this.pave.hidden = true; }
    this.rafraichir();
  }
  vueTroisQuarts(C) {
    const off = this.camera.position.clone().sub(this.cible), dist = off.length();
    const q = new THREE.Quaternion().setFromAxisAngle(HAUT, -0.6);
    const droite = new THREE.Vector3().crossVectors(this.camera.up, off).normalize();
    const q2 = new THREE.Quaternion().setFromAxisAngle(droite, -0.4);
    const o2 = off.clone().normalize().applyQuaternion(q).applyQuaternion(q2).multiplyScalar(dist);
    if (o2.y < 0) o2.y = Math.abs(o2.y);
    this.allerVers(C.clone().add(o2), C.clone(), HAUT.clone(), 450);
  }
  // trait sous le stylet (à 12 px près), le plus proche
  traitSous(e) {
    const r = this.zone.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, dm = 14;
    for (const l of this.groupeTraits.children) {
      const P = l.userData.pts.map((X) => this.versEcran(X));
      if (l.userData.trait.ferme) P.push(P[0]);
      for (let i = 0; i + 1 < P.length; i++) {
        const a = P[i], b = P[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
        const k = L2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2)) : 0;
        const dd = Math.hypot(x - a[0] - k * dx, y - a[1] - k * dy);
        if (dd < dm) { dm = dd; best = l.userData.trait; }
      }
    }
    return best;
  }
  volumeSous(e) {
    const rc = new THREE.Raycaster(); rc.ray.copy(this.rayon(e));
    const hit = rc.intersectObjects(this.groupeVolumes.children.filter((o) => o.isMesh), false)[0];
    return hit?.object.userData.volume || null;
  }
  choisirSous(e) {
    const t = this.traitSous(e) || this.volumeSous(e);
    if (!t) this.sel.clear();
    else if (this.sel.has(t.id)) this.sel.delete(t.id);
    else this.sel.add(t.id);
    this.majChoix(); this.rafraichir();
  }
  // ---------- sélection par fenêtre (gauche → droite : entièrement dedans ; droite → gauche : touché) ----------
  majFenetre(g, e) {
    let f = this.hote.querySelector('.cq-fenetre');
    if (!f) { f = document.createElement('div'); f.className = 'cq-fenetre'; this.hote.appendChild(f); }
    const r = this.hote.getBoundingClientRect();
    if (!e) { f.remove(); return; }
    f.classList.toggle('croise', e.clientX < g.x0);
    Object.assign(f.style, { left: Math.min(g.x0, e.clientX) - r.left + 'px', top: Math.min(g.y0, e.clientY) - r.top + 'px', width: Math.abs(e.clientX - g.x0) + 'px', height: Math.abs(e.clientY - g.y0) + 'px' });
  }
  pointsEcranDe(id) {
    const z = this.zone.getBoundingClientRect(), out = [];
    const l = this.groupeTraits.children.find((o) => o.userData.trait?.id === id);
    if (l) for (const X of l.userData.pts) { const [x, y] = this.versEcran(X.clone().add(l.position)); out.push([x + z.left, y + z.top]); }
    const m = this.groupeVolumes.children.find((o) => o.isMesh && o.userData.volume?.id === id);
    if (m) { m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; for (let i = 0; i < 8; i++) { const P = new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(m.matrixWorld); const [x, y] = this.versEcran(P); out.push([x + z.left, y + z.top]); } }
    return out;
  }
  finirFenetre(g, e) {
    this.majFenetre(g, null);
    const x0 = Math.min(g.x0, e.clientX), x1 = Math.max(g.x0, e.clientX), y0 = Math.min(g.y0, e.clientY), y1 = Math.max(g.y0, e.clientY), croise = e.clientX < g.x0;
    const dedans = ([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
    if (!g.ev.shiftKey) this.sel.clear();
    const ids = [...this.d.traits.filter((t) => !t.segs).map((t) => t.id), ...(this.d.volumes || []).map((v) => v.id)];
    for (const id of ids) { const P = this.pointsEcranDe(id); if (P.length && (croise ? P.some(dedans) : P.every(dedans))) this.sel.add(id); }
    this.majChoix(); this.rafraichir();
  }
  // ---------- cadre de la sélection, poignées aux coins = mise à l'échelle ----------
  majCadreChoix() {
    let c = this.hote.querySelector('.cq-cadre');
    if (!c) {
      c = document.createElement('div'); c.className = 'cq-cadre'; c.hidden = true;
      c.innerHTML = '<div class="cq-echelle"></div>' + [0, 1, 2, 3].map((k) => `<div class="cq-poignee" data-k="${k}" title="Tirer pour agrandir / réduire"></div>`).join('');
      this.hote.appendChild(c);
      c.querySelectorAll('.cq-poignee').forEach((h) => {
        h.addEventListener('pointerdown', (e) => { e.stopPropagation(); h.setPointerCapture(e.pointerId); this.debutEchelle(+h.dataset.k, e); });
        h.addEventListener('pointermove', (e) => { if (this.ech) this.tirerEchelle(e); });
        const fin = () => { if (this.ech) this.finirEchelle(); };
        h.addEventListener('pointerup', fin); h.addEventListener('pointercancel', fin);
      });
    }
    if (this.ech) return;
    const ok = this.outil === 'fleche' && this.sel?.size && !this.dec;
    const P = ok ? [...this.sel].flatMap((id) => this.pointsEcranDe(id)) : [];
    if (!P.length) { c.hidden = true; return; }
    const r = this.hote.getBoundingClientRect();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    x0 -= 8; y0 -= 8; x1 += 8; y1 += 8;
    this.cadreEcran = { x0, y0, x1, y1, P };
    c.hidden = false;
    Object.assign(c.style, { left: x0 - r.left + 'px', top: y0 - r.top + 'px', width: x1 - x0 + 'px', height: y1 - y0 + 'px' });
    const pos = [[0, 0], [1, 0], [1, 1], [0, 1]];
    c.querySelectorAll('.cq-poignee').forEach((h) => { const [a, b] = pos[+h.dataset.k]; h.style.left = a * 100 + '%'; h.style.top = b * 100 + '%'; });
  }
  debutEchelle(k, e) {
    const C = this.cadreEcran; if (!C) return;
    const coins = [[C.x0, C.y0], [C.x1, C.y0], [C.x1, C.y1], [C.x0, C.y1]], opp = coins[(k + 2) % 4];
    // point fixe : le point de la sélection le plus proche du coin opposé (il ne bouge pas)
    const d = this.d, ids = new Set(this.sel);
    for (const v of d.volumes || []) if (ids.has(v.id)) { ids.add(v.trait); (v.trous || []).forEach((h) => ids.add(h)); }
    for (const t of d.traits) if (t.segs?.length && t.segs.every((id) => ids.has(id))) ids.add(t.id);
    let F = null, dm = Infinity;
    const z = this.zone.getBoundingClientRect();
    for (const id of ids) {
      const l = this.groupeTraits.children.find((o) => o.userData.trait?.id === id);
      for (const X of l?.userData.pts || []) { const [x, y] = this.versEcran(X); const dd = Math.hypot(x + z.left - opp[0], y + z.top - opp[1]); if (dd < dm) { dm = dd; F = X.clone(); } }
    }
    if (!F) return;
    const [ax, ay] = this.versEcran(F);
    this.ech = { ids, F, ecranA: [ax + z.left, ay + z.top], d0: Math.max(10, Math.hypot(coins[k][0] - ax - z.left, coins[k][1] - ay - z.top)), avant: JSON.stringify({ traits: d.traits, plans: d.plans, volumes: d.volumes || [] }), k: 1 };
  }
  tirerEchelle(e) {
    const E = this.ech; if (!E) return;
    let k = Math.max(0.02, Math.hypot(e.clientX - E.ecranA[0], e.clientY - E.ecranA[1]) / E.d0);
    k = Math.round(k * 100) / 100;
    if (k === E.k) return;
    E.k = k; this.appliquerEchelle();
    const lab = this.hote.querySelector('.cq-echelle'); if (lab) lab.textContent = `× ${k.toFixed(2)}`;
  }
  appliquerEchelle() {
    const E = this.ech, k = E.k, d = this.d, F = E.F;
    const av = JSON.parse(E.avant);
    d.traits = av.traits; d.plans = av.plans; d.volumes = av.volumes;
    const sc = (X) => F.clone().add(X.clone().sub(F).multiplyScalar(k));
    const nouveauxPlans = new Map();
    const planEchelle = (p) => {
      if (nouveauxPlans.has(p.id)) return nouveauxPlans.get(p.id);
      const o2 = sc(V(p.o));
      let q = p;
      if (o2.distanceTo(V(p.o)) > 0.05) {
        q = d.plans.find((x) => x !== p && !x.libre === !p.libre && V(x.u).distanceTo(V(p.u)) < 1e-6 && V(x.v).distanceTo(V(p.v)) < 1e-6 && V(x.o).distanceTo(o2) < 0.05);
        if (!q) { q = { id: this.nouvelId('P'), nom: p.nom, o: A(o2), u: p.u.slice(), v: p.v.slice() }; if (p.libre) q.libre = true; d.plans.push(q); }
      }
      nouveauxPlans.set(p.id, q); return q;
    };
    for (const t of d.traits) {
      if (!E.ids.has(t.id) || t.arete) continue;
      if (t.p3) { t.p3 = t.p3.map((P) => A(sc(V(P)))); continue; }
      const p = d.plans.find((x) => x.id === t.plan); if (!p) continue;
      const q = planEchelle(p);
      t.plan = q.id;
      // coordonnées dans le plan : même repère u, v ; l'origine a bougé de (o2 - o)
      const R = this.repere(p);
      t.pts = t.pts.map(([a, b]) => { const X = sc(R.o.clone().addScaledVector(R.u, a).addScaledVector(R.v, b)).sub(V(q.o)); return [r1(X.dot(R.u)), r1(X.dot(R.v))]; });
      if (t.lg) t.lg = Math.max(0.5, r1(t.lg * k));
      this.cache?.delete(t);
    }
    for (const v of d.volumes || []) if (E.ids.has(v.trait)) v.ep = r1(v.ep * k);
    this.rafraichir();
  }
  finirEchelle() {
    const E = this.ech; this.ech = null;
    const lab = this.hote.querySelector('.cq-echelle'); if (lab) lab.textContent = '';
    if (E && E.k !== 1) this.changer?.('Croquis : échelle');
    this.rendre();
  }
  majChoix() {
    const b = this.hote.querySelector('[data-a="suppr"]');
    if (b) b.disabled = !this.sel.size;
    const mt = this.hote.querySelector('.cq-matiere'); if (mt) mt.hidden = this.outil !== 'fleche' || !(this.d.volumes || []).some((v) => this.sel.has(v.id));
    const c = this.hote.querySelector('.cq-copie'); if (c) c.hidden = !this.sel.size || !!this.dec || this.outil !== 'fleche';
    if (this.outil === 'fleche') this.message(this.sel.size ? `${this.sel.size} objet${this.sel.size > 1 ? 's' : ''} choisi${this.sel.size > 1 ? 's' : ''} : tire un coin du cadre bleu pour changer l’échelle, ou Supprimer.` : 'Touche un trait, ou trace une fenêtre autour, pour choisir.');
  }
  supprimerChoix() {
    if (!this.sel.size) return;
    const ids = this.sel;
    // une arête supprimée emporte la face qui pivotait dessus (et ses traits)
    const plansOtes = new Set(this.d.plans.filter((p) => p.arete && ids.has(p.arete)).map((p) => p.id));
    let encore = true;
    while (encore) { encore = false; for (const p of this.d.plans) if (p.parent && plansOtes.has(p.parent) && !plansOtes.has(p.id)) { plansOtes.add(p.id); encore = true; } }
    this.d.traits = this.d.traits.filter((t) => !ids.has(t.id) && !plansOtes.has(t.plan));
    this.d.volumes = (this.d.volumes || []).filter((v) => !ids.has(v.id) && this.d.traits.some((t) => t.id === v.trait) && (v.trous || []).every((h) => this.d.traits.some((t) => t.id === h)));
    this.d.plans = this.d.plans.filter((p) => !plansOtes.has(p.id));
    const n = ids.size;
    this.sel = new Set(); this.majChoix();
    this.changer?.('Croquis : supprimer');
    this.rafraichir();
    this.message('');
  }
  // vues toutes faites ; en vue Dessus / Face / Arrière / Gauche / Droite, le plan de dessin suit la vue
  vueStandard(k) {
    const VUES = { dessus: [[0, 1, 0], [0, 0, -1], 'Dessus'], devant: [[0, 0, 1], [0, 1, 0], 'Devant'], derriere: [[0, 0, -1], [0, 1, 0], 'Derrière'], gauche: [[-1, 0, 0], [0, 1, 0], 'Gauche'], droite: [[1, 0, 0], [0, 1, 0], 'Droite'], persp: [[0.62, 0.48, 0.62], [0, 1, 0], null] };
    const [dir, up, nom] = VUES[k];
    const D = V(dir).normalize(), U = V(up);
    // cadrage sur tout ce qui est dessiné
    const pts = [];
    for (const t of this.d.traits) { if (t.p3) { t.p3.forEach((q) => pts.push(V(q))); continue; } const p = this.d.plans.find((x) => x.id === t.plan); if (p) { const R = this.repere(p); t.pts.forEach((ab) => pts.push(this.versMonde(p, ab, R))); } }
    const sph = pts.length ? new THREE.Box3().setFromPoints(pts).getBoundingSphere(new THREE.Sphere()) : new THREE.Sphere(new THREE.Vector3(0, 700, 0), 1200);
    const fov = (this.camera.fov * Math.PI) / 180, fh = 2 * Math.atan(Math.tan(fov / 2) * this.camera.aspect);
    const dist = Math.max(300, sph.radius * 1.25) / Math.sin(Math.min(fov, fh) / 2);
    if (nom) {
      let p = this.d.plans.find((x) => !x.libre && this.nomAutoBrut(x) === nom && (this.d.actif === x.id)) || this.d.plans.find((x) => !x.libre && this.nomAutoBrut(x) === nom);
      if (!p) {
        const v = U.clone(), u = v.clone().cross(D).normalize();
        p = { id: this.nouvelId('P'), nom, o: [0, 0, 0], u: A(u), v: A(v) };
        this.d.plans.push(p); this.changer?.('Croquis : plan');
      }
      this.d.actif = p.id; this.pilule.hidden = true; this.rafraichir();
    }
    this.hote.querySelectorAll('[data-vue]').forEach((b) => b.classList.toggle('actif', b.dataset.vue === k));
    this.allerVers(sph.center.clone().addScaledVector(D, dist), sph.center.clone(), U, 450);
  }
  // recadre sur tous les dessins, sans changer l'angle de vue
  toutVoir(anime = true) {
    const pts = [];
    for (const t of this.d.traits) { if (t.p3) { t.p3.forEach((q) => pts.push(V(q))); continue; } const p = this.d.plans.find((x) => x.id === t.plan); if (p) { const R = this.repere(p); t.pts.forEach((ab) => pts.push(this.versMonde(p, ab, R))); } }
    const boite = new THREE.Box3().setFromPoints(pts);
    for (const g of [this.groupeVolumes, this.groupeModele?.visible ? this.groupeModele : null]) if (g?.children.length) boite.union(new THREE.Box3().setFromObject(g));
    if (boite.isEmpty()) return this.faceAuPlan(anime);
    const sph = boite.getBoundingSphere(new THREE.Sphere());
    const rayon = Math.max(300, sph.radius * 1.25);
    const dirc = this.camera.position.clone().sub(this.cible).normalize();
    const fov = (this.camera.fov * Math.PI) / 180, fh = 2 * Math.atan(Math.tan(fov / 2) * this.camera.aspect);
    const dist = rayon / Math.sin(Math.min(fov, fh) / 2);
    this.allerVers(sph.center.clone().addScaledVector(dirc, dist), sph.center.clone(), this.camera.up.clone(), anime ? 400 : 0);
  }
  // journal brut des événements (pour régler le pilote de la tablette)
  journal(e) {
    if (e.buttons !== undefined) this.diagDernierBoutons = e.buttons;
    if (!this.diag || this.diag.hidden) return;
    const h = new Date().toLocaleTimeString('fr-FR', { hour12: false });
    let l;
    if (e.type === 'wheel') l = `molette  deltaY=${Math.round(e.deltaY)} mode=${e.deltaMode}${e.ctrlKey ? ' +Ctrl' : ''}${e.shiftKey ? ' +Maj' : ''}${e.altKey ? ' +Alt' : ''}`;
    else if (e.type.startsWith('key')) l = `touche   key="${e.key}" code=${e.code}${e.ctrlKey ? ' +Ctrl' : ''}${e.shiftKey ? ' +Maj' : ''}${e.altKey ? ' +Alt' : ''}`;
    else l = `${e.type.replace('pointer', 'stylet-').padEnd(13)} ${e.pointerType} button=${e.button} buttons=${e.buttons} pression=${(e.pressure ?? 0).toFixed(2)}${e.altKey ? ' +Alt' : ''}${e.ctrlKey ? ' +Ctrl' : ''}`;
    this.lignesDiag = [`${h}  ${l}`, ...(this.lignesDiag || [])].slice(0, 14);
    this.diag.querySelector('pre').textContent = this.lignesDiag.join('\n');
  }
  gommer(e) {
    const r = this.zone.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (this.d.remplis?.length && this.groupeRemplis) {
      const rc = new THREE.Raycaster(); rc.ray.copy(this.rayon(e));
      const hit = rc.intersectObjects(this.groupeRemplis.children, false)[0];
      if (hit) { this.d.remplis = this.d.remplis.filter((f) => f !== hit.object.userData.rempli); this.gommeRemplis = true; this.dessinerRemplis(); this.rendre(); }
    }
    for (const l of this.groupeTraits.children) {
      const t = l.userData.trait; if (this.geste.effaces.has(t)) continue;
      const P = l.userData.pts.map((X) => this.versEcran(X));
      for (let i = 0; i < P.length; i++) {
        const a = P[i], b = P[Math.min(i + 1, P.length - 1)];
        const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
        const k = L2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2)) : 0;
        if (Math.hypot(x - a[0] - k * dx, y - a[1] - k * dy) < (this.style?.gomme || 12)) { this.geste.effaces.add(t); l.material = this.materiau('gomme'); this.rendre(); break; }
      }
    }
  }
  // gomme de dessin : n'enlève que ce qui est sous la gomme, le reste du trait est gardé en morceaux
  gommerFin(e, sansDessin = false) {
    const r = this.zone.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, ray = this.style?.gomme || 12;
    const d = this.d; let change = false;
    for (const t of [...d.traits]) {
      if (t.p3 || t.segs || t.arete) continue;
      const p = d.plans.find((q) => q.id === t.plan); if (!p) continue;
      const R = this.repere(p), base = this.pointsLisses(t);
      const ec = base.map((ab) => this.versEcran(this.versMonde(p, ab, R)));
      if (!ec.length) continue;
      let xm = Infinity, xM = -Infinity, ym = Infinity, yM = -Infinity; for (const [a, b] of ec) { xm = Math.min(xm, a); xM = Math.max(xM, a); ym = Math.min(ym, b); yM = Math.max(yM, b); }
      if (x < xm - ray || x > xM + ray || y < ym - ray || y > yM + ray) continue;
      // longueur à l'écran → points tous les ~2 px
      let le = 0; for (let i = 1; i < ec.length; i++) le += Math.hypot(ec[i][0] - ec[i - 1][0], ec[i][1] - ec[i - 1][1]);
      if (t.ferme) le += Math.hypot(ec[0][0] - ec[ec.length - 1][0], ec[0][1] - ec[ec.length - 1][1]);
      const n = Math.max(2, Math.min(3000, Math.round(le / 2)));
      const D = base.length >= 2 ? reechantillonner(base, n, !!t.ferme) : base;
      const garde = D.map((ab) => { const [a, b] = this.versEcran(this.versMonde(p, ab, R)); return Math.hypot(a - x, b - y) > ray; });
      if (garde.every(Boolean)) continue;
      // morceaux gardés (fermé : on repart d'un point effacé)
      let ordre = D.map((_, i) => i);
      if (t.ferme) { const i0 = garde.indexOf(false); ordre = [...ordre.slice(i0), ...ordre.slice(0, i0), i0]; }
      const runs = []; let cur = [];
      for (const i of ordre) { if (garde[i]) cur.push(D[i]); else { if (cur.length >= 2) runs.push(cur); cur = []; } }
      if (cur.length >= 2) runs.push(cur);
      const nouveaux = runs.map((pts) => {
        const nt = { id: this.nouvelId('T'), plan: t.plan, pts: pts.map(([a, b]) => [Math.round(a * 100) / 100, Math.round(b * 100) / 100]), droit: true };
        for (const c of ['c', 'w', 'pinceau', 'stabilo', 'o', 'lg']) if (t[c] != null) nt[c] = t[c];
        return nt;
      });
      const i = d.traits.indexOf(t); d.traits.splice(i, 1, ...nouveaux);
      if (this.sel?.has(t.id)) this.sel.delete(t.id);
      change = true;
    }
    if (change) { this.geste && (this.geste.modifie = true); if (!sansDessin) this.rafraichir(); }
    return change;
  }
  finirTrait(g) {
    const [x1, y1] = g.ecran[g.ecran.length - 1];
    const longEcran = g.ecran.reduce((s, q, i) => s + (i ? Math.hypot(q[0] - g.ecran[i - 1][0], q[1] - g.ecran[i - 1][1]) : 0), 0);
    if (g.stab) { this.geste = null; this.majTraceEcran(); }
    if (g.stab && longEcran < 6) return this.remplirAuPoint(g.ecran[0]);
    if (longEcran < 6) return; // simple touche
    if (g.stab) return this.finirStabilo(g);
    if (g.persp) return this.finirPerspective(g);
    if (g.plan.libre && !this.d.plans.includes(g.plan)) { g.plan.id = this.nouvelId('P'); this.d.plans.push(g.plan); }
    if (this.outil === 'arete') return this.creerArete(g);
    // fermeture automatique : le stylet revient près du départ
    const [x0, y0] = g.ecran[0];
    const ferme = longEcran > 60 && Math.hypot(x1 - x0, y1 - y0) < Math.max(30, longEcran * 0.12);
    let pts = g.pts.map(([a, b]) => [r1(a), r1(b)]);
    if (ferme) pts.pop();
    const droit = this.aideDroit && this.outil !== 'pinceau' ? regulariser(pts, ferme) : null;
    if (droit) pts = droit.map(([a, b]) => [r1(a), r1(b)]);
    const t = { id: this.nouvelId('T'), plan: g.plan.id, pts, ferme: ferme || undefined };
    if (droit) t.droit = true;
    this.styler(t);
    if (g.pr.some((p) => Math.abs(p - g.pr[0]) > 0.02)) t.pr = g.pr.map((p) => Math.round(p * 100) / 100).slice(0, pts.length);
    this.d.traits.push(t);
    this.changer?.('Croquis : trait');
    this.rafraichir();
    if (ferme) this.message('Forme fermée.');
  }

  // ---------- arête → face suivante ----------
  creerArete(g) {
    const p = g.plan, R = this.repere(p);
    // droite des moindres carrés (axe principal), bornée par les extrémités
    const n = g.pts.length, m = g.pts.reduce((s, q) => [s[0] + q[0] / n, s[1] + q[1] / n], [0, 0]);
    let sxx = 0, sxy = 0, syy = 0;
    for (const [a, b] of g.pts) { sxx += (a - m[0]) ** 2; sxy += (a - m[0]) * (b - m[1]); syy += (b - m[1]) ** 2; }
    let ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    // accroche à l'horizontale / verticale du plan à 6° près
    for (const c of [0, Math.PI / 2, -Math.PI / 2, Math.PI, -Math.PI]) if (Math.abs(ang - c) < (6 * Math.PI) / 180) ang = c;
    const dir = [Math.cos(ang), Math.sin(ang)];
    const proj = (q) => (q[0] - m[0]) * dir[0] + (q[1] - m[1]) * dir[1];
    const t0 = proj(g.pts[0]), t1 = proj(g.pts[n - 1]);
    const a = [r1(m[0] + dir[0] * t0), r1(m[1] + dir[1] * t0)], b = [r1(m[0] + dir[0] * t1), r1(m[1] + dir[1] * t1)];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 20) return this.message('Arête trop courte.');
    // les bouts de l'arête s'accrochent aux traits déjà dessinés (coin d'une face) à 16 px près
    const tol = 16 / this.pixelsParMm(this.versMonde(p, a, R));
    const accroche = (q) => {
      let best = null, dm = tol;
      for (const t of this.d.traits) if (t.plan === p.id && !t.arete) for (const c of this.pointsLisses(t)) { const dd = Math.hypot(c[0] - q[0], c[1] - q[1]); if (dd < dm) { dm = dd; best = c; } }
      return best ? [r1(best[0]), r1(best[1])] : q;
    };
    const a2 = accroche(a), b2 = accroche(b);
    // on garde la direction accrochée (horizontale/verticale) : le bout accroché glisse le long de l'arête
    if (a2 !== a) { a[0] = a2[0]; a[1] = a2[1]; }
    { const k = (b2[0] - a[0]) * dir[0] + (b2[1] - a[1]) * dir[1]; b[0] = r1(a[0] + dir[0] * k); b[1] = r1(a[1] + dir[1] * k); }
    const ta = { id: this.nouvelId('T'), plan: p.id, pts: [a, b], arete: true };
    this.d.traits.push(ta);
    // côté par défaut : la nouvelle face part à l'opposé de ce qui est déjà dessiné
    const A3 = this.versMonde(p, a, R);
    const np = { id: this.nouvelId('P'), nom: '', parent: p.id, arete: ta.id, angle: 90, sens: 1 };
    this.d.plans.push(np);
    this.placerPlan(np);
    const autres = this.d.traits.filter((t) => t.plan === p.id && !t.arete).flatMap((t) => t.pts);
    const N = this.repere(np).n;
    let ref;
    if (Math.abs(N.y) > 0.9) ref = N.y < 0 ? -1 : 1; // sol : on le regarde d'en haut
    else if (autres.length) { const c = this.versMonde(p, autres.reduce((s, q) => [s[0] + q[0] / autres.length, s[1] + q[1] / autres.length], [0, 0]), R); ref = c.sub(A3).dot(N) > 0 ? -1 : 1; }
    else {
      const k = this.camera.position.clone().sub(A3).normalize().dot(N);
      // vu d'en haut : la face se dresse vers le bas de l'écran (vers soi)
      ref = Math.abs(k) > 0.2 ? Math.sign(k) : (this.camera.up.dot(N) <= 0 ? 1 : -1);
    }
    if (ref < 0) { np.retourne = true; this.placerPlan(np); }
    np.nom = this.nomPlan(np);
    this.d.actif = np.id;
    this.changer?.('Croquis : nouvelle face');
    this.rafraichir();
    this.faceAuPlan(true);
    this.choisirOutil('crayon');
    this.pilule.hidden = false; this.majPilule();
    this.message('Nouvelle face. Règle l’angle si besoin, puis dessine.');
  }
  // repère d'une face posée sur l'arête de son plan parent, tournée de « angle »
  placerPlan(np) {
    const p = this.plan(np.parent), R = this.repere(p), t = this.d.traits.find((x) => x.id === np.arete);
    if (!p || !t) return;
    const A3 = this.versMonde(p, t.pts[0], R), B3 = this.versMonde(p, t.pts[1], R);
    const d = B3.clone().sub(A3).normalize();
    const q = new THREE.Vector3().crossVectors(R.n, d).normalize(); // dans le plan parent, perpendiculaire à l'arête
    const th = (np.angle * Math.PI) / 180;
    const q2 = q.clone().multiplyScalar(Math.cos(th)).addScaledVector(R.n, (np.sens || 1) * Math.sin(th)).normalize();
    let N = new THREE.Vector3().crossVectors(d, q2).normalize();
    if (np.retourne) N.negate();
    // axe « haut » de la face : celui qui regarde le plus vers le ciel ; sur un plan couché, vers le fond
    let v;
    const cands = [d, d.clone().negate(), q2, q2.clone().negate()];
    if (Math.abs(N.y) > 0.9) { const fond = R.n.clone().negate(); v = cands.reduce((m, c) => (c.dot(fond) > m.dot(fond) ? c : m)); }
    else v = cands.reduce((m, c) => (c.y > m.y ? c : m));
    v = v.clone().sub(N.clone().multiplyScalar(v.dot(N))).normalize();
    const u = new THREE.Vector3().crossVectors(v, N).normalize();
    np.o = A(A3); np.u = A(u); np.v = A(v);
  }
  // nom lisible d'après l'orientation : Devant, Derrière, Gauche, Droite, Dessus, Dessous (sinon Oblique)
  nomAuto(p) {
    const N = this.repere(p).n;
    const nom = N.y > 0.9 ? 'Dessus' : N.y < -0.9 ? 'Dessous' : N.z > 0.9 ? 'Devant' : N.z < -0.9 ? 'Derrière' : N.x > 0.9 ? 'Droite' : N.x < -0.9 ? 'Gauche' : 'Oblique';
    const memes = this.d.plans.filter((q) => !q.libre && this.nomAutoBrut(q) === nom);
    return memes.length > 1 ? `${nom} ${memes.indexOf(p) + 1}` : nom;
  }
  nomAutoBrut(p) { const N = this.repere(p).n; return N.y > 0.9 ? 'Dessus' : N.y < -0.9 ? 'Dessous' : N.z > 0.9 ? 'Devant' : N.z < -0.9 ? 'Derrière' : N.x > 0.9 ? 'Droite' : N.x < -0.9 ? 'Gauche' : 'Oblique'; }
  nomPlan(np) {
    const N = this.repere(np).n;
    if (Math.abs(N.y) > 0.9) return 'Dessus';
    const k = this.d.plans.filter((x) => x !== np && x.nom?.startsWith('Face')).length;
    return 'Face ' + (k + 1);
  }
  regler(g) {
    const np = this.plan();
    if (g === 'ok' || !np.parent) { this.pilule.hidden = true; return; }
    if (g === 'sens') np.sens = -(np.sens || 1);
    else np.angle = Math.max(15, Math.min(165, np.angle + +g));
    this.placerPlan(np);
    this.changer?.('Croquis : angle de la face');
    this.majPilule(); this.rafraichir(); this.faceAuPlan(true);
  }
  majPilule() { const p = this.plan(); this.pilule.querySelector('.cq-val').textContent = (p.angle ?? 90) + '°'; }

  // ---------- liste des plans ----------
  ouvrirListe() {
    if (!this.liste.hidden) return this.fermerListe();
    const d = this.d;
    this.liste.innerHTML = d.plans.filter((p) => !p.libre).map((p) => `<button data-p="${p.id}" class="${p.id === d.actif ? 'actif' : ''}">${this.nomAuto(p)}<small>${d.traits.filter((t) => t.plan === p.id && !t.arete).length} traits</small></button>`).join('')
      + '<button data-p="+sol">+ Plan Dessus (au sol)</button><button data-p="+face">+ Plan Devant</button>';
    this.liste.hidden = false;
    this.liste.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => {
      const k = b.dataset.p;
      if (k === '+sol') d.plans.push({ id: this.nouvelId('P'), nom: 'Sol', o: [0, 0, 0], u: [1, 0, 0], v: [0, 0, -1] }), (d.actif = d.plans[d.plans.length - 1].id), this.changer?.('Croquis : plan');
      else if (k === '+face') d.plans.push({ id: this.nouvelId('P'), nom: 'Face ' + (d.plans.filter((p) => p.nom?.startsWith('Face')).length + 1), o: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0] }), (d.actif = d.plans[d.plans.length - 1].id), this.changer?.('Croquis : plan');
      else { d.actif = k; this.changer?.('Croquis : plan actif'); }
      this.fermerListe(); this.rafraichir(); this.faceAuPlan(true);
      this.pilule.hidden = !this.plan().parent; if (!this.pilule.hidden) this.majPilule();
    }));
  }
  fermerListe() { this.liste.hidden = true; }
}
