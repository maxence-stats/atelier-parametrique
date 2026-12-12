// Mise en plan automatique — conventions retenues (voir docs/mise-en-plan.md) :
// · formats ISO 216 (A4, A3), cadre ISO 5457 : marge de reliure 20 mm à gauche, 10 mm ailleurs, repères de centrage ;
// · cartouche compact type ISO 7200 (180 mm de large maxi) dans l'angle inférieur droit ;
// · nomenclature type ISO 7573 posée sur le cartouche, en-tête au contact du cartouche, lignes numérotées vers le haut ;
// · traits ISO 128 (série 0,13 / 0,25 / 0,35 / 0,5) : contour vu 0,35 · contour coupé 0,5 · cotes et attaches 0,13 · hachures 0,08 ·
//   plan de coupe en trait mixte fin à extrémités fortes ;
// · hachures (ISO 128-50) à 45°, motif selon le matériau, expliqué par une légende ; projection européenne ;
// · cotation (ISO 129-1) en mm, traits obliques aux extrémités, chaînes de cotes + cote hors tout.

import { MATERIAUX } from '../data/materiaux.js';

export const FORMATS = { A4: [297, 210], A3: [420, 297] };
const ECHELLES = [0.2, 0.5, 1, 2, 5, 10, 15, 20, 25, 50, 100, 200]; // ISO 5455, agrandissements 5:1 et 2:1 pour les petits objets
// dénominateur → texte d'échelle (0.5 → 2:1, 20 → 1:20)
export const texteEchelle = (den) => (den < 1 ? `${Math.round(1 / den)}:1` : `1:${den}`);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const r2 = (n) => Math.round(n * 100) / 100;

// ---------- Hachures par famille de matériau
const HACHURES = {
  agglo:  'Panneau de particules (aggloméré)',
  mdf:    'MDF / panneau de fibres',
  cp:     'Contreplaqué',
  massif: 'Bois massif / lamellé-collé',
  hdf:    'HDF (fond)',
  strat:  'Plan de travail stratifié',
  metal:  'Quincaillerie (acier, zamak)',
  mur:    'Mur (maçonnerie)',
};
export function hachureDe(materiauId) {
  if (!materiauId) return 'metal';
  if (materiauId === 'cp-bouleau') return 'cp';
  if (materiauId === 'chene-massif') return 'massif';
  if (materiauId.startsWith('hdf')) return 'hdf';
  if (materiauId.startsWith('strat')) return 'strat';
  if (materiauId.startsWith('mdf') || materiauId.startsWith('plaque')) return 'mdf';
  return 'agglo';
}
const DEFS = `<defs>
  <pattern id="h-agglo" patternUnits="userSpaceOnUse" width="2.2" height="2.2" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="2.2" class="hl"/><circle cx="1.1" cy="0.6" r="0.12" class="hp"/><circle cx="1.5" cy="1.7" r="0.1" class="hp"/></pattern>
  <pattern id="h-mdf" patternUnits="userSpaceOnUse" width="1" height="1" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="1" class="hl"/></pattern>
  <pattern id="h-cp" patternUnits="userSpaceOnUse" width="1.8" height="1.8" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="1.8" class="hl"/><line x1="0" y1="0" x2="1.8" y2="0" class="hl"/></pattern>
  <pattern id="h-massif" patternUnits="userSpaceOnUse" width="3" height="1.4" patternTransform="rotate(45)"><path d="M0 0.7 Q0.75 0.2 1.5 0.7 T3 0.7" class="hl" fill="none"/></pattern>
  <pattern id="h-hdf" patternUnits="userSpaceOnUse" width="1" height="1"><rect width="1" height="1" fill="#c9c9c9"/></pattern>
  <pattern id="h-strat" patternUnits="userSpaceOnUse" width="1.6" height="1.6" patternTransform="rotate(-45)"><rect width="1.6" height="1.6" fill="#eee9e0"/><line x1="0" y1="0" x2="0" y2="1.6" class="hl"/></pattern>
  <pattern id="h-metal" patternUnits="userSpaceOnUse" width="0.8" height="0.8"><rect width="0.8" height="0.8" fill="#6b6e72"/></pattern>
  <pattern id="h-mur" patternUnits="userSpaceOnUse" width="2.4" height="2.4" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="2.4" class="hl"/><line x1="0.6" y1="0" x2="0.6" y2="2.4" class="hl"/></pattern>
  <marker id="fleche" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="3.2" markerHeight="3.2" orient="auto"><path d="M0 1 L10 5 L0 9 z" fill="#1d1d1f"/></marker>
</defs>`;
// Épaisseurs de traits et style de cotation : modifiables dans ⚙ Réglages (enregistrés dans les setups)
export const TRAITS = { vu: 0.35, coupe: 0.5, cote: 0.13, hachure: 0.08, axe: 0.13, cadre: 0.5, texte: 2.5, extremite: 'oblique' };
const styleFeuille = (T = TRAITS) => `<style>
  .vu{fill:#fff;stroke:#1d1d1f;stroke-width:${T.vu};stroke-linejoin:round}
  .vu.fac{fill:#fdfbf7}
  .vu.q{fill:#ececee;stroke-width:.18}
  .coupe{stroke:#1d1d1f;stroke-width:${T.coupe};stroke-linejoin:round}
  .hl{stroke:#1d1d1f;stroke-width:${T.hachure}}
  .hp{fill:#1d1d1f}
  .att{stroke:#55565a;stroke-width:${T.cote}}
  .cl{stroke:#55565a;stroke-width:${T.cote}}
  .tick{stroke:#1d1d1f;stroke-width:.25}
  .tc{font-size:${T.texte}px;fill:#1d1d1f}
  .tc.man{fill:#b5652d}
  .cl.man,.att.man{stroke:#b5652d}
  .titre{font-size:3.5px;font-weight:bold;fill:#1d1d1f}
  .soust{font-size:2.5px;fill:#55565a}
  .sol{stroke:#1d1d1f;stroke-width:${T.coupe}}
  .axe{stroke:#1d1d1f;stroke-width:${T.axe};stroke-dasharray:6 1.2 .6 1.2;fill:none}
  .axef{stroke:#1d1d1f;stroke-width:.5}
  .lettre{font-size:3.5px;font-weight:bold;fill:#1d1d1f}
  .bulle{fill:#fff;stroke:#1d1d1f;stroke-width:.18}
  .tb{font-size:2.2px;fill:#1d1d1f;font-weight:bold}
  .cadre{fill:none;stroke:#1d1d1f;stroke-width:${T.cadre}}
  .mince{fill:none;stroke:#1d1d1f;stroke-width:.18}
  .case{fill:#fff;stroke:#1d1d1f;stroke-width:.18}
  .lab{font-size:1.8px;fill:#6d685f}
  .val{font-size:2.8px;fill:#1d1d1f;font-weight:bold}
  .grand{font-size:4.2px;fill:#1d1d1f;font-weight:bold}
  .nom{font-size:2.2px;fill:#1d1d1f}
  .nomh{font-size:2px;fill:#1d1d1f;font-weight:bold}
  .detail{fill:none;stroke:#1d1d1f;stroke-width:.18}
  .cible{fill:transparent;stroke:none}
  .hit{stroke:transparent;stroke-width:2.6;fill:none;pointer-events:stroke}
  .signature{font-family:'Caveat','Segoe Script','Brush Script MT',cursive;font-size:6.2px;fill:#1d1d1f}
</style>`;

// ---------- Boîtes du modèle (coordonnées pièce, mm)
// decal : { 'M1/piece': [dx, dy, dz] } pour les plans éclatés (la quincaillerie n'y est pas dessinée)
function boitesModele(plat, filtre, decal) {
  const out = [];
  for (const p of plat.panneaux) {
    if (!filtre(p)) continue;
    const d = decal?.[p.moduleId + '/' + p.id] || [0, 0, 0], c = p.boite?.c || p.monde;
    out.push({ c: [c[0] + d[0], c[1] + d[1], c[2] + d[2]], t: p.boite?.t || p.taille,
      poly: p.poly && (decal ? p.poly.map((cc) => cc.map(([x, z]) => [x + d[0], z + d[2]])) : p.poly),
      polyCote: p.polyCote && (decal ? p.polyCote.map((cc) => cc.map(([z, y]) => [z + d[2], y + d[1]])) : p.polyCote),
      cat: p.categorie === 'garnissage' ? 'facade' : p.categorie, mat: p.materiau, id: p.moduleId + '/' + p.id, moduleId: p.moduleId });
  }
  if (decal) return out;
  plat.objets.forEach((o, n) => {
    if (!filtre(o)) return;
    const [x, y, z] = o.monde;
    let k = 0;
    const q = (c, t) => out.push({ c, t, cat: 'quinc', mat: null, moduleId: o.moduleId, type: o.type, id: `${o.moduleId}/q${n}-${k++}` });
    if (o.type === 'poignee-barre') { q([x, y, z + 18], [12, (o.entraxe || 160) + 40, 36]); }
    else if (o.type === 'poignee-bouton') q([x, y, z + 14], [30, 30, 28]);
    else if (o.type === 'pied' || o.type === 'pied-inox') q([x, o.hauteur / 2, z], [30, o.hauteur, 30]);
    else if (o.type === 'evier') q([x, y + 1, z], [o.lc, 2, o.pc]);
    else if (o.type === 'charniere') {
      const mx = o.monde[0] - o.position[0], mz = o.monde[2] - o.position[2];
      const xc = o.cote + mx, zE = o.zCorps - 37 + mz;
      q([x, y, z + 6], [35, 35, 12]);                                   // boîtier Ø35 dans la porte
      q([(x + xc) / 2, y, (z + zE) / 2], [Math.abs(xc - x) + 14, 16, Math.abs(z - zE) + 10]); // bras
      q([xc - o.sens * 5, y, zE], [10, 52, 22]);                         // embase
    } else if (o.type === 'rail') q([x, y, z], [o.longueur, 60, 10]);
  });
  return out;
}

// ---------- Définition des vues : axes (u horizontal, v vertical vers le haut, d profondeur vers l'observateur)
const AXES = {
  face:   { u: [0, 1], v: [1, 1], d: [2, 1] },
  dessus: { u: [0, 1], v: [2, -1], d: [1, 1] },
  gauche: { u: [2, 1], v: [1, 1], d: [0, -1] },
  droite: { u: [2, -1], v: [1, 1], d: [0, 1] },
  dos:    { u: [0, -1], v: [1, 1], d: [2, -1] },
};
function intervalle(b, [i, s]) {
  const a = b.c[i] - b.t[i] / 2, z = b.c[i] + b.t[i] / 2;
  return s > 0 ? [a, z] : [-z, -a];
}

// Extrémité de cote : trait oblique (bâtiment, agencement) ou flèche (mécanique)
function extremite(x, y, dx, dy, T) {
  if (TRAITS.extremite === 'fleche') {
    const L = 2.2, l = 0.55;
    return `<path d="M${r2(x)} ${r2(y)} L${r2(x + dx * L - dy * l)} ${r2(y + dy * L + dx * l)} L${r2(x + dx * L + dy * l)} ${r2(y + dy * L - dx * l)} Z" fill="#1d1d1f"/>`;
  }
  if (TRAITS.extremite === 'point') return `<circle cx="${r2(x)}" cy="${r2(y)}" r=".45" fill="#1d1d1f"/>`;
  return `<line x1="${r2(x - T)}" y1="${r2(y + T)}" x2="${r2(x + T)}" y2="${r2(y - T)}" class="tick"/>`;
}

class Vue {
  // def : { id, titre, axes, boites, plan (profondeur de coupe, facultatif), sol, mur, lettre }
  constructor(def) {
    Object.assign(this, def);
    const A = AXES[def.axes];
    this.A = A;
    this.items = [];
    for (const b of def.boites) {
      const [u0, u1] = intervalle(b, A.u), [v0, v1] = intervalle(b, A.v), [d0, d1] = intervalle(b, A.d);
      let etat = 'vu';
      if (def.plan !== undefined) {
        if (d0 >= def.plan) continue;            // devant le plan de coupe : enlevé
        if (d1 > def.plan) etat = 'coupe';
      }
      this.items.push({ u0, u1, v0, v1, d0, d1, etat, b });
    }
    const e = { u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity };
    for (const it of this.items) { e.u0 = Math.min(e.u0, it.u0); e.u1 = Math.max(e.u1, it.u1); e.v0 = Math.min(e.v0, it.v0); e.v1 = Math.max(e.v1, it.v1); }
    if (def.sol) e.v0 = Math.min(e.v0, 0);
    // le sol passe sous l'objet : à 0, ou plus bas si une pièce descend sous 0 (jamais d'objet qui rentre dans le sol)
    this.solV = def.sol ? e.v0 : 0;
    this.ext = e;
    this.cotes = []; // { a:[u,v], b:[u,v], pos (u ou v réel), sens:'h'|'v', texte?, man? }
    this.extra = []; // fonctions (ctx) => svg supplémentaires
  }
  get largeur() { return this.ext.u1 - this.ext.u0; }
  get hauteur() { return this.ext.v1 - this.ext.v0; }
  // Points d'accroche (coins des rectangles) en coordonnées réelles de la vue
  points() {
    const pts = [];
    for (const it of this.items) pts.push([it.u0, it.v0], [it.u1, it.v0], [it.u0, it.v1], [it.u1, it.v1]);
    return pts;
  }
  placer(k, X0, Y0) {
    this.k = k; this.X0 = X0; this.Y0 = Y0;
    this.X = (u) => X0 + (u - this.ext.u0) * k;
    this.Y = (v) => Y0 + (this.ext.v1 - v) * k;
    this.U = (x) => (x - X0) / k + this.ext.u0;
    this.V = (y) => this.ext.v1 - (y - Y0) / k;
  }
  svg(clip) {
    const { X, Y } = this;
    let s = '';
    const vus = this.items.filter((i) => i.etat === 'vu').sort((a, b) => a.d1 - b.d1);
    const coupes = this.items.filter((i) => i.etat === 'coupe');
    if (this.mur) s += this.mur(this);
    for (const it of vus) {
      const cls = it.b.cat === 'quinc' ? 'vu q' : it.b.cat === 'facade' ? 'vu fac' : 'vu';
      const el = it.b.id ? ` data-el="${esc(it.b.id)}"` : '';
      if (it.b.polyCote && (this.axes === 'gauche' || this.axes === 'droite')) { const sg = this.axes === 'gauche' ? 1 : -1; s += `<path${el} d="${it.b.polyCote.map((c) => 'M' + c.map(([z, y]) => `${r2(X(sg * z))} ${r2(Y(y))}`).join(' L') + ' Z').join(' ')}" class="${cls}"/>`; continue; }
      if (it.b.poly && this.axes === 'dessus') { s += `<path${el} d="${it.b.poly.map((c) => 'M' + c.map(([x, z]) => `${r2(X(x))} ${r2(Y(-z))}`).join(' L') + ' Z').join(' ')}" fill-rule="evenodd" class="${cls}"/>`; continue; }
      s += `<rect${el} x="${r2(X(it.u0))}" y="${r2(Y(it.v1))}" width="${r2((it.u1 - it.u0) * this.k)}" height="${r2((it.v1 - it.v0) * this.k)}" class="${cls}"/>`;
    }
    for (const it of coupes) {
      const h = it.b.cat === 'quinc' ? 'metal' : hachureDe(it.b.mat);
      const att = `x="${r2(X(it.u0))}" y="${r2(Y(it.v1))}" width="${r2((it.u1 - it.u0) * this.k)}" height="${r2((it.v1 - it.v0) * this.k)}"`;
      s += `<g${it.b.id ? ` data-el="${esc(it.b.id)}"` : ''}><rect ${att} fill="#fff"/><rect ${att} fill="url(#h-${h})"/><rect ${att} class="coupe" fill="none"/></g>`;
    }
    if (this.sol) {
      const x0 = X(this.ext.u0) - 6, x1 = X(this.ext.u1) + 6, y = Y(this.solV);
      s += `<line x1="${r2(x0)}" y1="${r2(y)}" x2="${r2(x1)}" y2="${r2(y)}" class="sol"/>`;
      for (let x = x0; x < x1 - 1; x += 2) s += `<line x1="${r2(x)}" y1="${r2(y + 1.6)}" x2="${r2(x + 1.6)}" y2="${r2(y)}" class="hl"/>`;
    }
    for (const f of this.extra) s += f(this);
    for (const c of this.cotes) s += this.dessinerCote(c);
    if (clip) return s;
    return s;
  }
  dessinerCote(c) {
    const { X, Y } = this;
    if (typeof c.pos === 'object') {
      const { cote, ecart } = c.pos;
      c = { ...c, pos: cote === 'bas' ? this.ext.v0 - ecart / this.k : cote === 'haut' ? this.ext.v1 + ecart / this.k
        : cote === 'gauche' ? this.ext.u0 - ecart / this.k : this.ext.u1 + ecart / this.k };
    }
    const man = c.man ? ' man' : '';
    const T = 1.3;
    const val = esc(c.texte ?? Math.round(c.sens === 'h' ? Math.abs(c.b[0] - c.a[0]) : Math.abs(c.b[1] - c.a[1])));
    if (!val && val !== '0') return '';
    let s = '';
    // groupe cliquable (déplacer, effacer, changer le texte) : trait invisible plus épais pour viser facilement
    const ouvrir = (ligne) => `<g class="cote${man}" data-cote="${esc(c.id || '')}" data-vue="${esc(this.id)}" data-sens="${c.sens}" data-l="${r2(ligne)}">`;
    if (c.sens === 'h') {
      const yl = Y(c.pos), x0 = Math.min(X(c.a[0]), X(c.b[0])), x1 = Math.max(X(c.a[0]), X(c.b[0]));
      s += ouvrir(yl) + `<line x1="${r2(x0 - 1.5)}" y1="${r2(yl)}" x2="${r2(x1 + 1.5)}" y2="${r2(yl)}" class="hit"/>`;
      const y = Y(c.pos), xa = X(c.a[0]), xb = X(c.b[0]);
      for (const [x, v] of [[xa, c.a[1]], [xb, c.b[1]]]) {
        const yp = Y(v); const sg = Math.sign(y - yp) || 1;
        s += `<line x1="${r2(x)}" y1="${r2(yp + sg * 0.8)}" x2="${r2(x)}" y2="${r2(y + sg * 1.5)}" class="att${man}"/>`;
      }
      s += `<line x1="${r2(Math.min(xa, xb) - 1.5)}" y1="${r2(y)}" x2="${r2(Math.max(xa, xb) + 1.5)}" y2="${r2(y)}" class="cl${man}"/>`;
      for (const [x, o] of [[xa, xb], [xb, xa]]) s += extremite(x, y, Math.sign(o - x), 0, T);
      const court = Math.abs(xb - xa) < 7;
      const xt = court ? Math.max(xa, xb) + 4 : (xa + xb) / 2;
      s += `<text x="${r2(xt)}" y="${r2(y - 0.9 - (court && c.etage ? 2.7 : 0))}" class="tc${man}" text-anchor="middle">${val}</text>`;
    } else {
      const xl = X(c.pos), y0 = Math.min(Y(c.a[1]), Y(c.b[1])), y1 = Math.max(Y(c.a[1]), Y(c.b[1]));
      s += ouvrir(xl) + `<line x1="${r2(xl)}" y1="${r2(y0 - 1.5)}" x2="${r2(xl)}" y2="${r2(y1 + 1.5)}" class="hit"/>`;
      const x = X(c.pos), ya = Y(c.a[1]), yb = Y(c.b[1]);
      for (const [y, u] of [[ya, c.a[0]], [yb, c.b[0]]]) {
        const xp = X(u); const sg = Math.sign(x - xp) || 1;
        s += `<line x1="${r2(xp + sg * 0.8)}" y1="${r2(y)}" x2="${r2(x + sg * 1.5)}" y2="${r2(y)}" class="att${man}"/>`;
      }
      s += `<line x1="${r2(x)}" y1="${r2(Math.min(ya, yb) - 1.5)}" x2="${r2(x)}" y2="${r2(Math.max(ya, yb) + 1.5)}" class="cl${man}"/>`;
      for (const [y, o] of [[ya, yb], [yb, ya]]) s += extremite(x, y, 0, Math.sign(o - y), T);
      const court = Math.abs(yb - ya) < 7;
      const dec = 0.9 + (court && c.etage ? 2.7 : 0); // cotes serrées : une sur deux décalée
      const yt = court ? Math.min(ya, yb) - 3 : (ya + yb) / 2;
      s += `<text x="${r2(x - dec)}" y="${r2(yt)}" class="tc${man}" text-anchor="middle" transform="rotate(-90 ${r2(x - dec)} ${r2(yt)})">${val}</text>`;
    }
    return s + '</g>';
  }
  // Chaîne de cotes horizontale (valeurs u) ou verticale (valeurs v), décalée de `ecart` mm papier.
  // niveau : 1 = détail, 2 = intermédiaire, 3 = hors tout (chaque niveau s'affiche ou non, voir etagerCotes)
  chaine(valeurs, sens, cote, ecart, attache, niveau = 2) {
    const vs = [...new Set(valeurs.map((x) => Math.round(x * 10) / 10))].sort((a, b) => a - b);
    const pos = { cote, ecart }; // résolu au dessin, quand l'échelle est connue
    for (let i = 0; i < vs.length - 1; i++) {
      if (vs[i + 1] - vs[i] < 0.5) continue;
      const id = `${this.id}:${sens}:${cote}:${Math.round(vs[i])}:${Math.round(vs[i + 1])}`;
      const base = { pos, sens, etage: i % 2, niveau, cote, ecart0: ecart, id };
      if (sens === 'h') this.cotes.push({ ...base, a: [vs[i], attache ?? (cote === 'bas' ? this.ext.v0 : this.ext.v1)], b: [vs[i + 1], attache ?? (cote === 'bas' ? this.ext.v0 : this.ext.v1)] });
      else this.cotes.push({ ...base, a: [attache ?? (cote === 'gauche' ? this.ext.u0 : this.ext.u1), vs[i]], b: [attache ?? (cote === 'gauche' ? this.ext.u0 : this.ext.u1), vs[i + 1]] });
    }
  }
  // Valeurs (bords des pièces) d'une chaîne de détail, sans la quincaillerie ; bords à moins de 1 mm fondus
  // (sans façades ni quincaillerie : on cote le corps ; jeux de moins de 4 mm fondus)
  bords(sens) {
    const vs = this.items.filter((i) => i.b.cat !== 'quinc' && i.b.cat !== 'facade').flatMap((i) => (sens === 'h' ? [i.u0, i.u1] : [i.v0, i.v1])).sort((a, b) => a - b);
    const out = [];
    for (const x of vs) if (!out.length || x - out[out.length - 1] >= 4) out.push(x);
    return out;
  }
  // Chaîne de détail automatique (niveau 1) : tous les bords des pièces, sauf si elle répète une chaîne déjà là
  chaineDetail(sens, cote) {
    const vs = this.bords(sens).map((x) => Math.round(x));
    const deja = new Set(this.cotes.filter((c) => c.sens === sens).map((c) => Math.round(sens === 'h' ? c.a[0] : c.a[1]) + '|' + Math.round(sens === 'h' ? c.b[0] : c.b[1])));
    const segs = vs.slice(1).map((x, i) => vs[i] + '|' + x);
    if (vs.length < 3 || segs.every((s) => deja.has(s))) return;
    this.chaine(vs, sens, cote, 4, undefined, 1);
  }
}

// ---------- Cotes faciles
function coteHorsTout(vue, rangH = 2, rangV = 2) {
  vue.chaine([vue.ext.u0, vue.ext.u1], 'h', 'bas', 6 + 6 * rangH, undefined, 3);
  vue.chaine([vue.ext.v0, vue.ext.v1], 'v', 'gauche', 6 + 6 * rangV, undefined, 3);
}

// ---------- Niveaux de cotes et retouches faites à la main sur la feuille
// niveaux [détail, intermédiaire, hors tout] (true/false) ; cotesMasquees : ids effacés ; cotesPlacees : id → position (mm réels) ;
// cotesTextes : id → texte imposé. Les chaînes restantes se rangent de l'intérieur vers l'extérieur, sans trou.
const COTES = ['bas', 'haut', 'gauche', 'droite'];
function etagerCotes(vue, o) {
  const niv = o.niveaux || [true, true, true], masq = new Set(o.cotesMasquees || []);
  vue.cotes = vue.cotes.filter((c) => !c.id || (!masq.has(c.id) && niv[(c.niveau || 2) - 1] !== false));
  // une cote qui répète exactement une cote d'un niveau plus haut (même côté) ne sert à rien
  const seg = (c) => `${c.sens}|${c.pos?.cote}|${Math.round(c.sens === 'h' ? c.a[0] : c.a[1])}|${Math.round(c.sens === 'h' ? c.b[0] : c.b[1])}`;
  const meilleur = new Map();
  for (const c of vue.cotes) if (c.id) meilleur.set(seg(c), Math.max(meilleur.get(seg(c)) || 0, c.niveau || 2));
  vue.cotes = vue.cotes.filter((c) => !c.id || (c.niveau || 2) >= meilleur.get(seg(c)));
  const besoin = {};
  for (const cote of COTES) {
    const ici = vue.cotes.filter((c) => c.id && typeof c.pos === 'object' && c.pos.cote === cote);
    const cle = (c) => (c.niveau || 2) * 1000 + c.ecart0;
    const cles = [...new Set(ici.map(cle))].sort((a, b) => a - b);
    for (const c of ici) c.pos = { cote, ecart: 6 + 7 * cles.indexOf(cle(c)) };
    besoin[cote] = cles.length ? 6 + 7 * (cles.length - 1) + 4.5 : 0;
  }
  for (const c of vue.cotes) {
    if (!c.id) continue;
    if (o.cotesPlacees?.[c.id] !== undefined) c.pos = o.cotesPlacees[c.id];
    if (o.cotesTextes?.[c.id] !== undefined && o.cotesTextes[c.id] !== '') c.texte = o.cotesTextes[c.id];
  }
  if (!vue.marges || vue.clipCercle) return;
  const porte = String(vue.id).startsWith('porte');
  vue.marges = { ...vue.marges, b: Math.max(9, besoin.bas), g: Math.max(9, besoin.gauche), d: Math.max(9, besoin.droite),
    h: Math.max(porte ? 16 : 10, besoin.haut + 7) };
}

// ---------- Mise en page de la feuille
function cadreFeuille(L, H, format) {
  const M = 7, x0 = M, y0 = M, x1 = L - M, y1 = H - M; // cadre près du bord, mêmes marges partout : centré sur la feuille
  let s = `<rect width="${L}" height="${H}" fill="#fff"/><rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" class="cadre"/>`;
  // repères de centrage
  s += `<line x1="${L / 2}" y1="0" x2="${L / 2}" y2="${y0 + 5}" class="cadre"/><line x1="${L / 2}" y1="${H}" x2="${L / 2}" y2="${y1 - 5}" class="cadre"/>`;
  s += `<line x1="0" y1="${H / 2}" x2="${x0 + 5}" y2="${H / 2}" class="cadre"/><line x1="${L}" y1="${H / 2}" x2="${x1 - 5}" y2="${H / 2}" class="cadre"/>`;
  s += `<text x="${x1}" y="${H - 2.5}" class="lab" text-anchor="end">${format}</text>`;
  return { s, zone: { x0, y0, x1, y1 } };
}

function symboleProjection(x, y) {
  // Symbole du 1er dièdre (projection européenne) : tronc de cône vu de face + vu de gauche placé à droite.
  return `<g transform="translate(${x} ${y})"><path d="M0 1.2 L6 0 L6 6 L0 4.8 Z" class="mince"/><line x1="-1" y1="3" x2="7" y2="3" class="axe"/>
    <circle cx="11" cy="3" r="3" class="mince"/><circle cx="11" cy="3" r="1.4" class="mince"/><line x1="7.4" y1="3" x2="14.6" y2="3" class="axe"/></g>`;
}

function cartouche(c, ca, x1, y1, echelle, format, feuille) {
  const W = 180, Hc = 27, x0 = x1 - W, y0 = y1 - Hc, S = 24;
  let s = `<rect x="${x0}" y="${y0}" width="${W}" height="${Hc}" fill="#fff" class="cadre"/>`;
  const caseT = (x, y, w, h, lab, val, cls = 'val') => {
    s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" class="case"/><text x="${x + 1.2}" y="${y + 2.4}" class="lab">${lab}</text>`;
    s += `<text x="${x + 1.2}" y="${y + h - 1.8}" class="${cls}">${esc(val)}</text>`;
  };
  const rang = (y, cases) => { let x = x0 + S; for (const [w, lab, val, cls] of cases) { caseT(x, y, w, 9, lab, val, cls); x += w; } };
  // la signature occupe toute la hauteur du cartouche
  s += `<rect x="${x0}" y="${y0}" width="${S}" height="${Hc}" class="case"/>`;
  s += ca.signatureImage
    ? `<image href="${ca.signatureImage}" x="${x0 + 1.5}" y="${y0 + 1.5}" width="${S - 3}" height="${Hc - 3}" preserveAspectRatio="xMidYMid meet"/>`
    : `<text x="${x0 + S / 2}" y="${y0 + 15.5}" class="signature" text-anchor="middle">${esc(ca.signature ?? 'Maxence')}</text>`;
  rang(y0, [[112, 'TITRE', ca.designation, 'grand'], [44, 'ÉTABLISSEMENT', ca.societe]]);
  rang(y0 + 9, [[40, 'PROJET', ca.projet], [36, 'CLIENT', ca.client || '—'], [36, 'N° DE DOCUMENT', ca.numero], [18, 'INDICE', ca.indice], [26, 'FEUILLE', feuille]]);
  // visa : la signature aussi dans la case « Dessiné »
  if (ca.signatureImage) s += `<image href="${ca.signatureImage}" x="${x0 + S + 11}" y="${y0 + 18.6}" width="13.5" height="7.8" preserveAspectRatio="xMidYMid meet"/>`;
  rang(y0 + 18, [[25, 'DESSINÉ', ca.dessine], [25, 'VÉRIFIÉ', ca.verifie || '—'], [24, 'DATE', ca.date], [20, 'ÉCHELLE', echelle], [25, 'FORMAT', format]]);
  s += `<rect x="${x0 + S + 119}" y="${y0 + 18}" width="37" height="9" class="case"/><text x="${x0 + S + 120.2}" y="${y0 + 20.4}" class="lab">PROJECTION · COTES EN mm</text>`;
  s += symboleProjection(x0 + S + 130, y0 + 20.8);
  return { s, haut: y0, gauche: x0, largeur: W };
}

// Nomenclature ISO 7573 : en-tête au contact du cartouche, lignes vers le haut.
function nomenclature(lignes, colonnes, xg, yb, W) {
  const h = 4.2;
  let s = '';
  let y = yb - h;
  const ligne = (vals, entete) => {
    let x = xg;
    vals.forEach((v, i) => {
      s += `<rect x="${x}" y="${y}" width="${colonnes[i][1]}" height="${h}" class="case"/>`;
      s += `<text x="${x + 1}" y="${y + h - 1.2}" class="${entete ? 'nomh' : 'nom'}">${esc(v)}</text>`;
      x += colonnes[i][1];
    });
    y -= h;
  };
  ligne(colonnes.map((c) => c[0]), true);
  for (const l of lignes) ligne(l, false);
  return { s, haut: y + h };
}

function legende(cles, xg, yb, W) {
  if (!cles.length) return { s: '', haut: yb };
  const parLigne = 2, h = 5, w = W / parLigne;
  const nl = Math.ceil(cles.length / parLigne);
  const y0 = yb - nl * h - 4;
  let s = `<text x="${xg}" y="${y0 + 2.6}" class="nomh">LÉGENDE DES HACHURES</text>`;
  cles.forEach((k, i) => {
    const x = xg + (i % parLigne) * w, y = y0 + 4 + Math.floor(i / parLigne) * h;
    s += `<rect x="${x}" y="${y}" width="7" height="3.6" fill="url(#h-${k})" stroke="#1d1d1f" stroke-width=".25"/><text x="${x + 9}" y="${y + 2.8}" class="nom">${HACHURES[k]}</text>`;
  });
  return { s, haut: y0 - 1 };
}

// Rangement des vues : on essaie tous les ordres et on garde celui où les vues se correspondent (projection européenne)
// et occupent le mieux la feuille, sans jamais passer sur le bloc cartouche + nomenclature + légende.
const GAP = 5;
const chevauche = (a, b, g = 0) => a.x < b.x + b.w + g - 1e-6 && b.x < a.x + a.w + g - 1e-6 && a.y < b.y + b.h + g - 1e-6 && b.y < a.y + a.h + g - 1e-6;
function permutations(l) { return l.length < 2 ? [l] : l.flatMap((x, i) => permutations([...l.slice(0, i), ...l.slice(i + 1)]).map((r) => [x, ...r])); }
function ranger(vues, zone, bloc, k) {
  const X0 = zone.x0 + 4, Y0 = zone.y0 + 3, X1 = zone.x1 - 4, Y1 = zone.y1 - 4;
  const obstacle = { x: bloc.x0, y: bloc.y0, w: 1e4, h: 1e4 };
  const tailles = vues.map((v) => ({ v, w: v.largeur * (v.k || k) + v.marges.g + v.marges.d, h: v.hauteur * (v.k || k) + v.marges.h + v.marges.b }));
  if (tailles.some((b) => b.w > X1 - X0 || b.h > Y1 - Y0)) return null;
  if (tailles.reduce((s, b) => s + b.w * b.h, 0) > (X1 - X0) * (Y1 - Y0) - (X1 - bloc.x0) * Math.max(0, Y1 - bloc.y0)) return null;
  let meilleur = null, note = -Infinity;
  const ordres = tailles.length > 6 ? [tailles] : permutations(tailles.slice(1)).map((r) => [tailles[0], ...r]);
  for (const ordre of ordres) for (const parColonne of [false, true]) {
    const places = [];
    for (const b of ordre) {
      const xs = [X0, ...places.map((p) => p.x + p.w + GAP), ...places.map((p) => p.x)], ys = [Y0, ...places.map((p) => p.y + p.h + GAP), ...places.map((p) => p.y)];
      let ici = null;
      for (const x of xs) for (const y of ys) {
        const c = { ...b, x, y };
        if (x + b.w > X1 + 1e-6 || y + b.h > Y1 + 1e-6 || chevauche(c, obstacle, 2) || places.some((p) => chevauche(c, p, GAP))) continue;
        const d = parColonne ? x * 1e4 + y : y * 1e4 + x;
        if (!ici || d < ici.d) ici = { ...c, d };
      }
      if (!ici) break;
      places.push(ici);
    }
    if (places.length < ordre.length) continue;
    const de = (id) => places.find((p) => p.v.id === id), f = de('face');
    let n = 0;
    for (const id of ['gauche', 'coupeA']) if (de(id) && f && de(id).y === f.y && de(id).x > f.x) n += 10;
    for (const id of ['dessus', 'coupeB']) if (de(id) && f && de(id).x === f.x && de(id).y > f.y) n += 10;
    n -= Math.max(...places.map((p) => p.x + p.w)) / 100;
    if (n > note) { note = n; meilleur = places; }
  }
  return meilleur;
}
// Plus grand rectangle libre, au format de l'image, pour la perspective
function placeImage(places, zone, bloc, ratio, maxW, maxH = 1e4) {
  const X0 = zone.x0 + 4, Y0 = zone.y0 + 3, X1 = zone.x1 - 4, Y1 = zone.y1 - 4, titre = 6;
  const obs = [...places, { x: bloc.x0, y: bloc.y0, w: 1e4, h: 1e4 }];
  const xs = [X0, ...places.map((p) => p.x + p.w + GAP)], ys = [Y0, ...places.map((p) => p.y + p.h + GAP)];
  const xe = [X1, bloc.x0 - GAP, ...places.map((p) => p.x - GAP)], ye = [Y1, bloc.y0 - GAP, ...places.map((p) => p.y - GAP)];
  let m = null;
  for (const x of xs) for (const y of ys) for (const xf of xe) for (const yf of ye) {
    const w = Math.min(xf - x, (yf - y - titre) * ratio, maxW, maxH * ratio);
    if (w < 40 || (m && w <= m.w + 1e-6)) continue;
    const c = { x, y, w, h: w / ratio + titre };
    if (!obs.some((o) => chevauche(c, o))) m = c;
  }
  return m;
}
// Répartit le blanc restant entre les vues ; celles qui sont alignées restent alignées
function aerer(places, zone, bloc) {
  const axe = (p, t, p2, t2, debut, fin, limiteBloc, hors) => {
    const groupes = [...new Set(places.map((q) => q[p]))].sort((a, b) => a - b).map((v) => ({ v, l: places.filter((q) => q[p] === v), av: [], ap: [] }));
    for (const A of groupes) for (const B of groupes) {
      if (A === B) continue;
      let ec = null;
      for (const a of A.l) for (const b of B.l) if (a[p] + a[t] <= b[p] + 1e-6 && (p === 'x' || a[p2] < b[p2] + b[t2] && b[p2] < a[p2] + a[t2])) ec = Math.max(ec ?? 0, a[t] + GAP);
      if (ec !== null) { B.av.push([A, ec]); A.ap.push([B, ec]); }
    }
    for (const g of groupes) { g.bas = Math.max(debut, ...g.av.map(([a, e]) => a.bas + e)); g.rang = Math.max(0, ...g.av.map(([a]) => a.rang + 1)); }
    for (const g of [...groupes].reverse()) {
      g.haut = Math.min(...g.l.map((q) => (hors(q) ? fin : Math.min(fin, limiteBloc)) - q[t]), ...g.ap.map(([b, e]) => b.haut - e));
      g.reste = Math.max(0, ...g.ap.map(([b]) => b.reste + 1));
    }
    const pos = new Map();
    for (const g of groupes) for (const q of g.l) pos.set(q, g.bas + Math.max(0, g.haut - g.bas) * ((g.rang + 1) / (g.rang + g.reste + 2)));
    return pos;
  };
  // une vue est soit au-dessus du bloc, soit à sa gauche : elle garde ce côté
  const dessus = new Map(places.map((q) => [q, q.x + q.w > bloc.x0 - 2]));
  const px = axe('x', 'w', 'y', 'h', zone.x0 + 4, zone.x1 - 4, bloc.x0 - GAP, (q) => dessus.get(q));
  // les écarts verticaux se calculent avec les nouvelles positions horizontales
  const py = axe('y', 'h', 'x', 'w', zone.y0 + 3, zone.y1 - 4, bloc.y0 - 3, (q) => !dessus.get(q));
  const avant = places.map((q) => [q, q.x, q.y]);
  for (const q of places) { q.x = px.get(q); q.y = py.get(q); }
  const libre = { x: bloc.x0, y: bloc.y0, w: 1e4, h: 1e4 };
  if (places.some((a, i) => chevauche(a, libre) || places.some((b, j) => j > i && chevauche(a, b)))) for (const [q, x, y] of avant) { q.x = x; q.y = y; }
}

// ---------- Feuilles
export function genererFeuille({ plat, lignes, cartouche: ca, options }) {
  const [a, b] = FORMATS[options.format || 'A3'];
  const [L, H] = options.orientation === 'portrait' ? [b, a] : [a, b];
  const format = `${options.format || 'A3'} ${options.orientation === 'portrait' ? 'portrait' : 'paysage'}`;
  const { s: sCadre, zone } = cadreFeuille(L, H, format);
  const modPlat = options.moduleId ? plat.modules.find((m) => m.module.id === options.moduleId) : null;
  const type = modPlat && !['libre', 'panneau', 'plan-travail', 'banque', 'fauteuil'].includes(modPlat.module.typo) ? 'fabrication' : 'implantation';
  const choix = options.modules?.length ? new Set(options.modules) : null; // plusieurs meubles choisis
  const filtre = (p) => (!options.moduleId || p.moduleId === options.moduleId) && (!choix || choix.has(p.moduleId)) && !(options.masques || []).includes(p.moduleId + '/' + p.id);

  const vues = options.eclate ? vuesEclate(plat, filtre, options, modPlat) : type === 'fabrication' ? vuesFabrication(plat, modPlat, filtre, options) : vuesImplantation(plat, filtre, options);
  const toutes = vues.map((v) => ({ id: v.id, titre: v.titre }));
  // vues retirées à la main, traits (pièces) effacés d'une vue : réglages de la feuille
  const regV = options.vuesReglages || {}, effaces = new Set(options.elementsMasques || []);
  for (let i = vues.length - 1; i >= 0; i--) if (regV[vues[i].id]?.cache) vues.splice(i, 1);
  for (const v of vues) {
    if (v.image || !v.items) continue;
    v.items = v.items.filter((it) => !effaces.has(v.id + '|' + it.b.id));
    if (v.cotes) etagerCotes(v, options);
  }

  // Nomenclature + légende + cartouche
  const cart = cartouche(null, ca, zone.x1, zone.y1, '', format, options.feuille || '1/1');
  const W = cart.largeur;
  let lignesNom, colonnes;
  if (modPlat || options.eclate) {
    const ls = lignes.filter((l) => (modPlat ? l.moduleId === options.moduleId : (!choix || choix.has(l.moduleId))));
    colonnes = [['REP.', 12], ['QTÉ', 9], ['DÉSIGNATION', 40], ['MATÉRIAU', 52], ['L × l × ép.', 37], ['CHANTS', 30]];
    lignesNom = ls.map((l) => [modPlat ? l.repere.split('-')[1] : l.repere, l.qte, l.nom.slice(0, 26), l.materiau.slice(0, 34), `${l.longueur} × ${l.largeur} × ${l.ep}`,
      ['L1', 'L2', 'l1', 'l2'].filter((r) => l.chants[r]).join(' ') || '—']);
  } else {
    colonnes = [['REP.', 12], ['QTÉ', 9], ['DÉSIGNATION', 52], ['L × H × P', 40], ['FAÇADE', 67]];
    lignesNom = plat.modules.filter(({ module: m }) => !choix || choix.has(m.id)).map(({ module: m, gen }) => [m.id, 1, gen.nomMeuble.split(' · ')[1], `${gen.encombrement.largeur} × ${Math.round(gen.encombrement.hauteur)} × ${Math.round(gen.encombrement.profondeur)}`, m.params.porte ? (MATERIAUX[m.params.matFacade]?.nom || '') : 'Ouvert']);
  }
  const maxL = Math.max(0, Math.floor((cart.haut - zone.y0 - 60) / 4.2) - 1);
  const nom = options.nomenclature === false ? { s: '', haut: cart.haut } : nomenclature(lignesNom.slice(0, maxL), colonnes, cart.gauche, cart.haut, W);
  const clesHach = [...new Set(vues.flatMap((v) => v.items.filter((i) => i.etat === 'coupe').map((i) => (i.b.cat === 'quinc' ? 'metal' : hachureDe(i.b.mat)))).concat(vues.some((v) => v.murVisible) ? ['mur'] : []))];
  const leg = legende(clesHach, cart.gauche, nom.haut - 1, W);
  const bloc = { x0: cart.gauche, y0: leg.haut };

  // Échelle : la plus grande échelle normalisée qui permet de tout ranger (celle demandée, si elle tient)
  const dessins = vues.filter((v) => !v.image), image = vues.find((v) => v.image);
  let den = 0, places = null;
  boucle: for (const d of [...new Set([options.echelle || 1, ...ECHELLES])].sort((a, b) => a - b).filter((e) => e >= (options.echelle || 0))) {
    // les détails gardent leur propre échelle : on essaie 1:2 puis 1:5 puis 1:10
    for (const kd of [1 / 2, 1 / 5, 1 / 10]) {
      for (const v of dessins) if (v.fixe) v.k = v.fixe(kd);
      places = ranger(dessins, zone, bloc, 1 / d);
      if (places) { den = d; break boucle; }
      if (!dessins.some((v) => v.fixe)) break;
    }
  }
  if (!places) { den = options.echelle || 100; places = []; }
  if (image) {
    // perspective à taille raisonnable : pas plus grande que les vues cotées qui l'accompagnent
    const surf = places.reduce((a, p) => a + p.w * p.h, 0);
    const maxH = Math.max(50, Math.min((zone.y1 - zone.y0) * 0.5, Math.sqrt(surf / image.ratio) * 1.1));
    const fp = options.taillePersp || 1;
    const ou = placeImage(places, zone, bloc, image.ratio, (zone.x1 - zone.x0) * 0.45 * fp, maxH * fp);
    if (ou) places.push({ v: image, ...ou });
  }
  aerer(places, zone, bloc);
  // la perspective n'a pas d'alignement à tenir : on la centre dans la hauteur libre
  const im = places.find((p) => p.v.image);
  if (im) {
    const autres = [...places.filter((p) => p !== im), { x: bloc.x0, y: bloc.y0, w: 1e4, h: 1e4 }].filter((o) => o.x < im.x + im.w && im.x < o.x + o.w);
    const y0 = Math.max(zone.y0 + 3, ...autres.filter((o) => o.y < im.y).map((o) => o.y + o.h + GAP)), y1 = Math.min(zone.y1 - 4, ...autres.filter((o) => o.y > im.y).map((o) => o.y - GAP));
    im.y = Math.max(y0, (y0 + y1 - im.h) / 2);
  }
  // vues déplacées à la main (mm papier, par rapport à la place automatique)
  for (const p of places) { const r = regV[p.v.id]; if (r?.dx || r?.dy) { p.x += r.dx || 0; p.y += r.dy || 0; } }
  const k = 1 / den;

  let corps = '';
  const meta = [];
  for (const p of places) {
    const v = p.v, kv = v.k || k;
    // chaque vue dans son groupe : on peut la choisir, la déplacer (par son titre) ou la retirer
    const titre = (t) => `<rect x="${r2(p.x)}" y="${r2(p.y)}" width="${r2(Math.max(30, t.length * 2.6))}" height="5" class="cible titre-zone"/><text x="${p.x}" y="${p.y + 3.5}" class="titre">${t}</text>`;
    corps += `<g class="vue-plan" data-vue="${esc(v.id)}">`;
    if (v.image) {
      corps += `<image href="${v.image}" x="${r2(p.x)}" y="${r2(p.y + 6)}" width="${r2(p.w)}" height="${r2(p.h - 6)}" preserveAspectRatio="xMidYMid meet" class="persp"/>`;
      corps += titre(v.titre) + '</g>';
      meta.push({ id: v.id, image: true, titre: v.titre });
      continue;
    }
    v.placer(kv, p.x + v.marges.g, p.y + v.marges.h);
    const echelleV = kv === k ? '' : `  ${kv >= 1 ? `${Math.round(kv)}:1` : `1:${Math.round(1 / kv)}`}`;
    corps += titre(v.titre + echelleV);
    if (v.clipCercle) {
      const [cu, cv, R] = v.clipCercle;
      const id = 'clip-' + v.id;
      corps += `<clipPath id="${id}"><circle cx="${r2(v.X(cu))}" cy="${r2(v.Y(cv))}" r="${r2(R * kv)}"/></clipPath>`;
      corps += `<g clip-path="url(#${id})">${v.svg()}</g><circle cx="${r2(v.X(cu))}" cy="${r2(v.Y(cv))}" r="${r2(R * kv)}" class="detail"/>`;
      for (const c of v.cotes) corps += v.dessinerCote(c);
      v.cotes = [];
    } else corps += v.svg();
    corps += '</g>';
    meta.push(v);
  }
  // Cotes manuelles
  (options.cotesManuelles || []).forEach((cm, i) => {
    const v = meta.find((x) => x.id === cm.vue && !x.image);
    if (v) corps += v.dessinerCote({ ...cm, man: true, id: 'man:' + i });
  });
  const caF = modPlat ? { ...ca, designation: `${modPlat.gen.nomMeuble.replace(' · ', ' — ')} · ${options.eclate ? 'éclaté' : 'fabrication'}` }
    : options.eclate ? { ...ca, designation: `${ca.designation || ''} · éclaté` } : ca;
  const cartF = cartouche(null, caF, zone.x1, zone.y1, texteEchelle(den), format, options.feuille || '1/1');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${L} ${H}" width="${L}mm" height="${H}mm" font-family="Arial, Helvetica, sans-serif">
${styleFeuille()}${DEFS}${sCadre}${corps}${leg.s}${nom.s}${cartF.s}</svg>`;
  const boites = places.map((p) => ({ id: p.v.id, x: p.x, y: p.y, w: p.w, h: p.h }));
  return { svg, vues: meta, toutesVues: toutes, L, H, echelle: den, echelleDemandee: options.echelle || 0, boites, bloc, zone };
}

// ---------- Éclaté : pièces écartées comme dans la 3D (jamais en biais), repères et nomenclature des pièces
function vuesEclate(plat, filtre, options, modPlat) {
  const bs = boitesModele(plat, (p) => filtre(p) && (options.facades !== false || p.categorie !== 'facade'), options.decalages || {});
  if (!bs.length) return [];
  const repereDe = {};
  plat.lignesFiche?.forEach((l) => l.ids.forEach((id) => (repereDe[id] = modPlat ? l.repere.split('-')[1] : l.repere)));
  const marges = { g: 12, d: 12, h: 12, b: 12 };
  const bulles = (v) => {
    let s = '';
    const posees = [];
    const items = [...v.items].sort((a, b) => b.d1 - a.d1); // les pièces de devant d'abord
    for (const it of items) {
      const r = repereDe[it.b.id];
      if (!r) continue;
      const cx = v.X((it.u0 + it.u1) / 2), cy = v.Y((it.v0 + it.v1) / 2);
      let bx = cx, by = cy;
      const R = r.length > 3 ? 3.4 : 2.4;
      for (let n = 0; n < 8 && posees.some(([x, y]) => Math.hypot(x - bx, y - by) < 2 * R + 0.6); n++) by += 2 * R + 0.8;
      posees.push([bx, by]);
      if (by !== cy) s += `<line x1="${r2(cx)}" y1="${r2(cy)}" x2="${r2(bx)}" y2="${r2(by - R)}" class="att"/><circle cx="${r2(cx)}" cy="${r2(cy)}" r=".35" class="hp"/>`;
      s += `<circle cx="${r2(bx)}" cy="${r2(by)}" r="${R}" class="bulle"/><text x="${r2(bx)}" y="${r2(by + 0.8)}" class="tb" text-anchor="middle">${esc(r)}</text>`;
    }
    return s;
  };
  const vues = [['face', 'ÉCLATÉ — VUE DE FACE'], ['gauche', 'ÉCLATÉ — VUE DE GAUCHE'], ['dessus', 'ÉCLATÉ — VUE DE DESSUS']].map(([id, titre]) => {
    const v = new Vue({ id, titre, axes: id, boites: bs });
    v.chaine([v.ext.u0, v.ext.u1], 'h', 'bas', 7, undefined, 3);
    v.chaine([v.ext.v0, v.ext.v1], 'v', id === 'gauche' ? 'droite' : 'gauche', 7, undefined, 3);
    v.marges = { ...marges };
    return v;
  });
  vues[0].extra.push(bulles);
  if (options.image) vues.push({ id: 'persp', titre: 'PERSPECTIVE ÉCLATÉE', image: options.image.url, ratio: options.image.ratio, items: [] });
  return vues;
}

// ---------- Implantation : face, gauche, dessus, perspective
function vuesImplantation(plat, filtre, options) {
  const bs = boitesModele(plat, (p) => filtre(p) && (options.facades !== false || p.categorie !== 'facade'));
  if (!bs.length) return [];
  const marges = { g: 16, d: 16, h: 12, b: 20 };
  const concernes = plat.modules.filter(({ module: m }) => filtre({ moduleId: m.id, id: '' }));
  const isole = concernes.length > 0 && concernes.every(({ module: m }) => ['banque', 'fauteuil'].includes(m.typo)); // une banque n'est pas contre un mur
  // le mur n'est dessiné que si les meubles sont posés contre (dos à moins de 60 mm du mur, z = 0)
  const zDos = Math.min(...bs.map((b) => b.c[2] - b.t[2] / 2));
  const sansMur = isole || Math.abs(zDos) > 60;
  const face = new Vue({ id: 'face', titre: 'ÉLÉVATION', axes: 'face', boites: bs, sol: true });
  const xs = [], xsH = [];
  for (const { module: m } of plat.modules) {
    if (!filtre({ moduleId: m.id, id: '' })) continue;
    if (isole) continue;
    // largeur réelle du meuble d'après ses pièces (marche aussi pour les panneaux dessinés)
    const mb = bs.filter((b) => b.moduleId === m.id && b.cat !== 'quinc');
    if (!mb.length) continue;
    const x0 = Math.min(...mb.map((b) => b.c[0] - b.t[0] / 2)), x1 = Math.max(...mb.map((b) => b.c[0] + b.t[0] / 2));
    (m.position[1] >= 1000 ? xsH : xs).push(x0, x1);
  }
  face.chaine(xs, 'h', 'bas', 7);
  if (xsH.length) face.chaine(xsH, 'h', 'haut', 6);
  face.chaine([face.ext.u0, face.ext.u1], 'h', 'bas', 14, undefined, 3);
  const ys = [face.solV];
  for (const { module: m, gen } of plat.modules) if (filtre({ moduleId: m.id, id: '' })) ys.push(m.position[1], m.position[1] + gen.encombrement.hauteur);
  face.chaine(ys, 'v', 'droite', 7);
  face.chaine([face.solV, face.ext.v1], 'v', 'gauche', 7, undefined, 3);
  face.chaineDetail('h', 'bas'); face.chaineDetail('v', 'droite');
  face.marges = { ...marges, h: 15 };

  const dessus = new Vue({ id: 'dessus', titre: 'VUE DE DESSUS', axes: 'dessus', boites: bs });
  dessus.murVisible = !sansMur;
  if (!sansMur) dessus.mur = (v) => {
    const y0 = v.Y(0), x0 = v.X(v.ext.u0) - 6, x1 = v.X(v.ext.u1) + 6;
    return `<rect x="${r2(x0)}" y="${r2(y0 - 4)}" width="${r2(x1 - x0)}" height="4" fill="url(#h-mur)" class="coupe"/>`;
  };
  if (!sansMur) dessus.ext.v1 = Math.max(dessus.ext.v1, 0) + 45;
  dessus.chaine([dessus.ext.u0, dessus.ext.u1], 'h', 'bas', 7, undefined, 3);
  dessus.chaine([dessus.ext.v0, sansMur ? dessus.ext.v1 : 0], 'v', 'droite', 7, undefined, 3);
  dessus.chaineDetail('h', 'bas'); dessus.chaineDetail('v', 'droite');
  for (const { module: m, gen } of concernes) if (gen.coteRayon) dessus.extra.push((v) => {
    // cote de rayon de la façade, flèche sur la ligne client, texte dans le comptoir
    const c = gen.coteRayon, q = ((m.rotation || 0) * Math.PI) / 180;
    const P = (d) => { const x = c.x - c.nx * d, z = c.z - c.nz * d; return [v.X(m.position[0] + x * Math.cos(q) + z * Math.sin(q)), v.Y(-(m.position[2] - x * Math.sin(q) + z * Math.cos(q)))]; };
    const A = P(-9 / v.k), B = P(0);
    return `<line x1="${r2(A[0])}" y1="${r2(A[1])}" x2="${r2(B[0])}" y2="${r2(B[1])}" class="cl" marker-end="url(#fleche)"/><text x="${r2(A[0] - 1)}" y="${r2(A[1] + 1)}" class="tc" text-anchor="end">R ${Math.round(c.r)}</text>`;
  });
  dessus.extra.push((v) => plat.modules.filter(({ module: m }) => filtre({ moduleId: m.id, id: '' })).map(({ module: m }) =>
    `<circle cx="${r2(v.X(m.position[0]))}" cy="${r2(v.Y(-m.position[2]))}" r="2.8" class="bulle"/><text x="${r2(v.X(m.position[0]))}" y="${r2(v.Y(-m.position[2]) + 0.8)}" class="tb" text-anchor="middle">${m.id}</text>`).join(''));
  dessus.marges = { ...marges };

  const gauche = new Vue({ id: 'gauche', titre: 'VUE DE GAUCHE', axes: 'gauche', boites: bs, sol: true });
  gauche.murVisible = !sansMur;
  if (!sansMur) gauche.mur = (v) => {
    const x = v.X(0), y0 = v.Y(v.ext.v1) - 4, y1 = v.Y(v.solV);
    return `<rect x="${r2(x - 4)}" y="${r2(y0)}" width="4" height="${r2(y1 - y0)}" fill="url(#h-mur)" class="coupe"/>`;
  };
  if (!sansMur) gauche.ext.u0 = Math.min(gauche.ext.u0, 0) - 45;
  gauche.chaine([sansMur ? gauche.ext.u0 : 0, gauche.ext.u1], 'h', 'bas', 7, undefined, 3);
  gauche.chaine([gauche.solV, gauche.ext.v1], 'v', 'droite', 7, undefined, 3);
  gauche.chaineDetail('h', 'bas'); gauche.chaineDetail('v', 'droite');
  gauche.marges = { ...marges, h: 15 }; // même hauteur que l'élévation : les deux sols sont sur la même ligne

  const vues = [face, gauche, dessus];
  if (isole && options.moduleId && concernes[0].gen.profil) {
    // coupe radiale au milieu de l'arc, hachurée
    const { module: m, gen } = concernes[0];
    const bx = gen.profil.map((q) => ({ c: [q.coupe ? 0 : 20, (q.y0 + q.y1) / 2 + m.position[1], (q.z0 + q.z1) / 2 + m.position[2]], t: [10, q.y1 - q.y0, q.z1 - q.z0], cat: 'corps', mat: q.mat }));
    const cp = new Vue({ id: 'coupeA', titre: 'COUPE A-A (au milieu)', axes: 'gauche', boites: bx, plan: 0, sol: true });
    const z = (i, c) => gen.profil[i][c] + m.position[2], y = (i, c) => gen.profil[i][c] + m.position[1];
    cp.chaine([z(0, 'z0'), z(3, 'z1'), z(6, 'z0'), z(6, 'z1')], 'h', 'bas', 7, undefined, 1);
    cp.chaine([cp.ext.u0, cp.ext.u1], 'h', 'bas', 14, undefined, 3);
    cp.chaine([y(0, 'y0'), y(0, 'y1'), y(3, 'y0'), y(3, 'y1')], 'v', 'gauche', 7, undefined, 1);
    cp.chaine([y(0, 'y0'), y(5, 'y0'), y(5, 'y1')], 'v', 'droite', 7);
    cp.chaine([z(5, 'z0'), z(5, 'z1')], 'h', 'haut', 6);
    cp.marges = { ...marges, h: 15 };
    vues.push(cp);
  }
  if (options.image) vues.push({ id: 'persp', titre: 'PERSPECTIVE', image: options.image.url, ratio: options.image.ratio, items: [] });
  return vues;
}

// ---------- Fabrication d'un meuble : face sans façade, coupes, porte (usinages), détail
function vuesFabrication(plat, mp, filtre, options) {
  const m = mp.module, gen = mp.gen, p = m.params;
  const [ox, oy, oz] = m.position;
  const e = p.ep, W = p.largeur, H = p.hauteur, P = p.profondeur, y0 = gen.encombrement.y0;
  const marges = { g: 18, d: 18, h: 14, b: 20 };
  const repereDe = {};
  plat.lignesFiche?.forEach((l) => l.ids.forEach((id) => (repereDe[id] = l.repere.split('-')[1])));

  const tout = boitesModele(plat, filtre);
  const sansFac = tout.filter((b) => b.cat !== 'facade' && !(b.cat === 'quinc' && b.type !== undefined && ['charniere', 'poignee-barre', 'poignee-bouton'].includes(b.type)));
  const vues = [];

  // FACE sans façade, avec repères
  const face = new Vue({ id: 'face', titre: 'VUE DE FACE (sans façade)', axes: 'face', boites: sansFac, sol: true });
  const xg = ox - W / 2, xd = ox + W / 2;
  face.chaine([xg, xg + e, xd - e, xd], 'h', 'bas', 7, undefined, 1);
  face.chaine([xg + e, xd - e], 'h', 'bas', 10, undefined, 2);
  face.chaine([xg, xd], 'h', 'bas', 14, undefined, 3);
  const ysEt = (gen.yEtageres || []).map((y) => y + oy);
  face.chaine([face.solV, oy + y0, oy + y0 + e, ...ysEt.flatMap((y) => [y - e / 2, y + e / 2]), oy + y0 + H - e, oy + y0 + H, ...(p.plan ? [oy + y0 + H + p.epPlan] : [])], 'v', 'droite', 7, undefined, 1);
  face.chaine([face.solV, oy + y0, oy + y0 + H, ...(p.plan ? [oy + y0 + H + p.epPlan] : [])], 'v', 'droite', 10, undefined, 2);
  face.chaine([face.solV, face.ext.v1], 'v', 'gauche', 7, undefined, 3);
  face.extra.push((v) => {
    let s = '';
    for (const it of v.items) {
      const r = repereDe[it.b.id];
      if (!r) continue;
      const cx = v.X((it.u0 + it.u1) / 2), cy = v.Y((it.v0 + it.v1) / 2);
      const hpap = (it.v1 - it.v0) * v.k, wpap = (it.u1 - it.u0) * v.k;
      let bx = cx, by = cy;
      if (hpap < 6 && wpap > hpap) by = cy + (it.v0 < (v.ext.v0 + v.ext.v1) / 2 ? 5 : -5);
      if (wpap < 6 && hpap > wpap) { bx = cx + (it.u0 < (v.ext.u0 + v.ext.u1) / 2 ? -6 : 6); by = cy - hpap * 0.3; }
      if (it.b.cat === 'fond') { bx = cx + wpap * 0.3; by = cy - hpap * 0.35; }
      if (bx !== cx || by !== cy) s += `<line x1="${r2(cx)}" y1="${r2(cy)}" x2="${r2(bx)}" y2="${r2(by)}" class="att"/><circle cx="${r2(cx)}" cy="${r2(cy)}" r=".35" class="hp"/>`;
      s += `<circle cx="${r2(bx)}" cy="${r2(by)}" r="2.4" class="bulle"/><text x="${r2(bx)}" y="${r2(by + 0.8)}" class="tb" text-anchor="middle">${r}</text>`;
    }
    return s;
  });
  face.marges = { ...marges };
  vues.push(face);

  // Plan de coupe A-A : vertical, au droit des charnières (sinon au milieu)
  const charnieres = plat.objets.filter((o) => o.moduleId === m.id && o.type === 'charniere');
  const ch0 = charnieres.find((o) => o.sens < 0) || charnieres[0];
  const xA = ch0 ? ch0.monde[0] : ox;
  const vueDroite = ch0 && ch0.sens > 0;
  const coupeA = new Vue({ id: 'coupeA', titre: 'COUPE A-A', axes: vueDroite ? 'droite' : 'gauche', boites: tout, plan: vueDroite ? xA : -xA, sol: true, lettre: 'A' });
  const sgn = vueDroite ? -1 : 1; // u = sgn * z
  const zAr = oz - P / 2, zAvC = oz + P / 2;
  const zs = [zAr, ...(p.fond === 'rainure' ? [zAr + 16, zAr + 24] : []), zAvC, ...(p.porte ? [zAvC + 2, zAvC + 2 + p.epPorte] : [])];
  coupeA.chaine(zs.map((z) => sgn * z), 'h', 'bas', 7, undefined, 1);
  coupeA.chaine([coupeA.ext.u0, coupeA.ext.u1], 'h', 'bas', 14, undefined, 3);
  coupeA.chaine([coupeA.solV, oy + y0, oy + y0 + e, ...ysEt, oy + y0 + H - e, oy + y0 + H], 'v', vueDroite ? 'droite' : 'gauche', 7, undefined, 1);
  coupeA.chaine([coupeA.solV, coupeA.ext.v1], 'v', vueDroite ? 'droite' : 'gauche', 14, undefined, 3);
  if (charnieres.length) {
    const yP0 = oy + y0 + p.jeu, yP1 = oy + y0 + H - p.jeu;
    const ysCh = charnieres.filter((o) => Math.abs(o.monde[0] - xA) < 1).map((o) => o.monde[1]);
    coupeA.chaine([yP0, ...ysCh, yP1], 'v', vueDroite ? 'gauche' : 'droite', 7, undefined, 1);
  }
  coupeA.marges = { ...marges };
  vues.push(coupeA);

  // Coupe B-B : horizontale, à mi-hauteur du premier espace libre
  const hInt = H - 2 * e;
  const yB = oy + y0 + e + (ysEt.length ? (ysEt[0] - oy - y0 - e) / 2 : hInt / 2);
  const coupeB = new Vue({ id: 'coupeB', titre: 'COUPE B-B', axes: 'dessus', boites: tout, plan: yB, lettre: 'B' });
  coupeB.chaine([xg, xg + e, xd - e, xd], 'h', 'bas', 7, undefined, 1);
  coupeB.chaine([xg, xd], 'h', 'bas', 14, undefined, 3);
  coupeB.chaine(zs.map((z) => -z), 'v', 'droite', 7, undefined, 1);
  coupeB.chaine([coupeB.ext.v0, coupeB.ext.v1], 'v', 'droite', 14, undefined, 3);
  coupeB.marges = { ...marges };
  vues.push(coupeB);

  // Traits de coupe sur la vue de face
  face.extra.push((v) => {
    let s = '';
    const traitV = (u, lettre, sensFleche) => {
      const x = v.X(u), ya = v.Y(v.ext.v1) - 5, yb = v.Y(v.ext.v0) + 3;
      s += `<line x1="${r2(x)}" y1="${r2(ya)}" x2="${r2(x)}" y2="${r2(yb)}" class="axe"/>`;
      for (const y of [ya, yb]) {
        s += `<line x1="${r2(x)}" y1="${r2(y)}" x2="${r2(x)}" y2="${r2(y + (y === ya ? 3 : -3))}" class="axef"/>`;
        s += `<line x1="${r2(x)}" y1="${r2(y)}" x2="${r2(x + sensFleche * 5)}" y2="${r2(y)}" class="cl" marker-end="url(#fleche)"/>`;
        s += `<text x="${r2(x + sensFleche * 6.5)}" y="${r2(y + 1.2)}" class="lettre" text-anchor="middle">${lettre}</text>`;
      }
    };
    const traitH = (vv, lettre) => {
      const y = v.Y(vv), xa = v.X(v.ext.u0) - 4, xb = v.X(v.ext.u1) + 4;
      s += `<line x1="${r2(xa)}" y1="${r2(y)}" x2="${r2(xb)}" y2="${r2(y)}" class="axe"/>`;
      for (const x of [xa, xb]) {
        s += `<line x1="${r2(x)}" y1="${r2(y)}" x2="${r2(x + (x === xa ? 3 : -3))}" y2="${r2(y)}" class="axef"/>`;
        s += `<line x1="${r2(x)}" y1="${r2(y)}" x2="${r2(x)}" y2="${r2(y + 5)}" class="cl" marker-end="url(#fleche)"/>`;
        s += `<text x="${r2(x + (x === xa ? -2.5 : 2.5))}" y="${r2(y + 6)}" class="lettre" text-anchor="middle">${lettre}</text>`;
      }
    };
    traitV(xA, 'A', vueDroite ? -1 : 1);
    traitH(yB, 'B');
    return s;
  });

  // Portes : face intérieure avec usinages (charnières Ø35, perçages de poignée)
  const portes = plat.panneaux.filter((q) => q.moduleId === m.id && q.categorie === 'facade' && filtre(q));
  portes.slice(0, 2).forEach((porte, i) => {
    const v = new Vue({ id: 'porte' + i, titre: `${porte.nom.toUpperCase()} (INTÉRIEUR)`, axes: 'dos', boites: [{ c: porte.monde, t: porte.taille, cat: 'vu', mat: porte.materiau }] });
    const cx = porte.monde[0], cy = porte.monde[1];
    const Lp = porte.taille[0], Hp = porte.taille[1];
    const ups = charnieres.filter((o) => Math.abs(o.monde[0] - cx) < Lp / 2);
    const poig = plat.objets.filter((o) => o.moduleId === m.id && (o.type === 'poignee-barre' || o.type === 'poignee-bouton') && Math.abs(o.monde[0] - cx) < Lp / 2);
    const trous = poig.flatMap((o) => (o.type === 'poignee-barre' ? [[o.monde[0], o.monde[1] - (o.entraxe || 160) / 2], [o.monde[0], o.monde[1] + (o.entraxe || 160) / 2]] : [[o.monde[0], o.monde[1]]]));
    v.extra.push((vv) => ups.map((o) => `<circle cx="${r2(vv.X(-o.monde[0]))}" cy="${r2(vv.Y(o.monde[1]))}" r="${r2(17.5 * vv.k)}" class="vu"/><line x1="${r2(vv.X(-o.monde[0]) - 2)}" y1="${r2(vv.Y(o.monde[1]))}" x2="${r2(vv.X(-o.monde[0]) + 2)}" y2="${r2(vv.Y(o.monde[1]))}" class="att"/><line x1="${r2(vv.X(-o.monde[0]))}" y1="${r2(vv.Y(o.monde[1]) - 2)}" x2="${r2(vv.X(-o.monde[0]))}" y2="${r2(vv.Y(o.monde[1]) + 2)}" class="att"/>`).join('')
      + trous.map(([x, y]) => `<circle cx="${r2(vv.X(-x))}" cy="${r2(vv.Y(y))}" r="${r2(Math.max(0.5, 2.5 * vv.k))}" class="vu"/>`).join('')
      + `<text x="${r2(vv.X0 - vv.marges.g)}" y="${r2(vv.Y0 - vv.marges.h + 7)}" class="soust">${[ups.length ? `${ups.length}× Ø35 prof. 13` : '', trous.length ? `${trous.length}× Ø5 trav.` : ''].filter(Boolean).join(' · ')}</text>`);
    const bordCh = ups.length ? (ups[0].sens < 0 ? cx - Lp / 2 : cx + Lp / 2) : null;
    if (ups.length) {
      v.chaine([-bordCh, -ups[0].monde[0]], 'h', 'haut', 6, undefined, 1);
      v.chaine([cy - Hp / 2, ...ups.map((o) => o.monde[1]), cy + Hp / 2], 'v', ups[0].sens < 0 ? 'droite' : 'gauche', 7, undefined, 1);
    }
    if (trous.length) {
      const bordP = ups.length ? (ups[0].sens < 0 ? cx + Lp / 2 : cx - Lp / 2) : cx + Lp / 2;
      v.chaine([-bordP, -trous[0][0]], 'h', 'haut', 6, undefined, 1);
      v.chaine([cy - Hp / 2, ...trous.map((t) => t[1]), cy + Hp / 2], 'v', ups.length && ups[0].sens < 0 ? 'gauche' : 'droite', 7, undefined, 1);
    }
    v.chaine([v.ext.u0, v.ext.u1], 'h', 'bas', 7, undefined, 3);
    v.marges = { g: 14, d: 14, h: 16, b: 12 };
    vues.push(v);
  });

  // Détail C : zone de la charnière haute dans la coupe A-A
  if (ch0) {
    const haut = charnieres.filter((o) => Math.abs(o.monde[0] - xA) < 1).sort((a, b) => b.monde[1] - a.monde[1])[0] || ch0;
    const cu = sgn * (zAvC - 10), cv = haut.monde[1], R = 62;
    const det = new Vue({ id: 'detailC', titre: 'DÉTAIL C', axes: vueDroite ? 'droite' : 'gauche', boites: tout, plan: vueDroite ? xA : -xA });
    det.ext = { u0: cu - R, u1: cu + R, v0: cv - R, v1: cv + R };
    det.clipCercle = [cu, cv, R];
    det.fixe = (kd) => kd;
    const zP0 = zAvC + 2, zP1 = zAvC + 2 + (p.epPorte || 21);
    det.cotes.push({ a: [sgn * zAvC, cv - 30], b: [sgn * zP0, cv - 30], pos: cv - 46, sens: 'h' });
    det.cotes.push({ a: [sgn * zP0, cv - 30], b: [sgn * zP1, cv - 30], pos: cv - 46, sens: 'h', etage: 1 });
    det.cotes.push({ a: [sgn * zAvC, cv + 30], b: [sgn * (zAvC - 37), cv + 30], pos: cv + 44, sens: 'h' });
    det.marges = { g: 6, d: 6, h: 8, b: 6 };
    // repère du détail sur la coupe A-A
    coupeA.extra.push((v) => `<circle cx="${r2(v.X(cu))}" cy="${r2(v.Y(cv))}" r="${r2(R * v.k)}" class="detail" stroke-dasharray="1.5 .8"/><text x="${r2(v.X(cu) + R * v.k * 0.75)}" y="${r2(v.Y(cv) - R * v.k * 0.75)}" class="lettre">C</text>`);
    vues.push(det);
  }
  if (options.image) vues.push({ id: 'persp', titre: 'PERSPECTIVE', image: options.image.url, ratio: options.image.ratio, items: [] });
  return vues;
}
