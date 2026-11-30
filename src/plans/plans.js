// Plans cotés automatiques : feuille A3 paysage, projection européenne (1er dièdre).
// Vue de face, vue de dessus (sous la face), vue de gauche (à droite de la face), perspective, cartouche.
// Tout est généré en SVG (unités = mm papier) à partir de la même liste de panneaux que la 3D.

const FEUILLE = { l: 420, h: 297 };
const ZONES = {
  face:  { x0: 18, x1: 248, y0: 18, y1: 168 },
  dessus:{ x0: 18, x1: 248, y0: 178, y1: 282 },
  cote:  { x0: 260, x1: 402, y0: 18, y1: 168 },
  persp: { x0: 260, x1: 402, y0: 174, y1: 226 },
  cart:  { x0: 256, x1: 410, y0: 230, y1: 287 },
};
const ECHELLES = [1, 2, 5, 10, 15, 20, 25, 30, 40, 50, 75, 100];
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');

function boites(plat, options) {
  const b = [];
  for (const p of plat.panneaux) {
    if (!options.facades && p.categorie === 'facade') continue;
    if (options.moduleId && p.moduleId !== options.moduleId) continue;
    b.push({ c: p.monde, t: p.taille, type: p.categorie });
  }
  for (const o of plat.objets) {
    if (options.moduleId && o.moduleId !== options.moduleId) continue;
    const [x, y, z] = o.monde;
    if (o.type === 'poignee-barre' && options.facades) b.push({ c: [x, y, z + 18], t: [12, (o.entraxe || 160) + 40, 36], type: 'quinc' });
    if (o.type === 'poignee-bouton' && options.facades) b.push({ c: [x, y, z + 14], t: [30, 30, 28], type: 'quinc' });
    if (o.type === 'pied' || o.type === 'pied-inox') b.push({ c: [x, o.hauteur / 2, z], t: [30, o.hauteur, 30], type: 'quinc' });
    if (o.type === 'evier') b.push({ c: [x, y + 1, z], t: [o.lc, 2, o.pc], type: 'evier' });
  }
  return b;
}

function englobant(bs) {
  const e = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const b of bs) {
    e.x0 = Math.min(e.x0, b.c[0] - b.t[0] / 2); e.x1 = Math.max(e.x1, b.c[0] + b.t[0] / 2);
    e.y0 = Math.min(e.y0, b.c[1] - b.t[1] / 2); e.y1 = Math.max(e.y1, b.c[1] + b.t[1] / 2);
    e.z0 = Math.min(e.z0, b.c[2] - b.t[2] / 2); e.z1 = Math.max(e.z1, b.c[2] + b.t[2] / 2);
  }
  e.y0 = Math.min(e.y0, 0);
  return e;
}

// Cote linéaire (horizontale ou verticale) avec lignes d'attache et traits obliques.
function cote(a, b, decal, texte, vertical) {
  const T = 1.4; // demi-longueur du trait oblique
  let s = '';
  if (!vertical) {
    const y = decal;
    s += `<line x1="${a[0]}" y1="${a[1]}" x2="${a[0]}" y2="${y + Math.sign(y - a[1]) * 1.5}" class="attache"/>`;
    s += `<line x1="${b[0]}" y1="${b[1]}" x2="${b[0]}" y2="${y + Math.sign(y - b[1]) * 1.5}" class="attache"/>`;
    s += `<line x1="${a[0] - 1.5}" y1="${y}" x2="${b[0] + 1.5}" y2="${y}" class="cote"/>`;
    for (const x of [a[0], b[0]]) s += `<line x1="${x - T}" y1="${y + T}" x2="${x + T}" y2="${y - T}" class="tick"/>`;
    s += `<text x="${(a[0] + b[0]) / 2}" y="${y - 1}" class="txt-cote" text-anchor="middle">${texte}</text>`;
  } else {
    const x = decal;
    s += `<line x1="${a[0]}" y1="${a[1]}" x2="${x + Math.sign(x - a[0]) * 1.5}" y2="${a[1]}" class="attache"/>`;
    s += `<line x1="${b[0]}" y1="${b[1]}" x2="${x + Math.sign(x - b[0]) * 1.5}" y2="${b[1]}" class="attache"/>`;
    s += `<line x1="${x}" y1="${a[1] + 1.5}" x2="${x}" y2="${b[1] - 1.5}" class="cote"/>`;
    for (const y of [a[1], b[1]]) s += `<line x1="${x - T}" y1="${y + T}" x2="${x + T}" y2="${y - T}" class="tick"/>`;
    s += `<text x="${x - 1}" y="${(a[1] + b[1]) / 2}" class="txt-cote" text-anchor="middle" transform="rotate(-90 ${x - 1} ${(a[1] + b[1]) / 2})">${texte}</text>`;
  }
  return s;
}

function chaine(points, decal, vertical, map) {
  let s = '';
  for (let i = 0; i < points.length - 1; i++) {
    const v = Math.round(points[i + 1] - points[i]);
    if (v < 1) continue;
    s += cote(map(points[i]), map(points[i + 1]), decal, v, vertical);
  }
  return s;
}

export function genererPlan(plat, cartouche, options = {}) {
  const bs = boites(plat, options);
  if (!bs.length) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297"><text x="210" y="148" text-anchor="middle">Aucun meuble</text></svg>`;
  const e = englobant(bs);
  const W = e.x1 - e.x0, H = e.y1 - e.y0, D = e.z1 - e.z0;
  const marge = 26;
  const fit = (zone, a, b) => a <= (zone.x1 - zone.x0 - marge) && b <= (zone.y1 - zone.y0 - marge);
  const den = options.echelle || ECHELLES.find((d) => fit(ZONES.face, W / d, H / d) && fit(ZONES.dessus, W / d, D / d) && fit(ZONES.cote, D / d, H / d)) || 100;
  const k = 1 / den;

  const cxF = (ZONES.face.x0 + ZONES.face.x1) / 2 + 4;
  const solF = (ZONES.face.y0 + ZONES.face.y1) / 2 + (H * k) / 2 - 4;
  const X = (x) => cxF + (x - (e.x0 + e.x1) / 2) * k;
  const Y = (y) => solF - y * k;
  const cyD = (ZONES.dessus.y0 + ZONES.dessus.y1) / 2 - 2;
  const Zd = (z) => cyD + (z - (e.z0 + e.z1) / 2) * k;
  const cxC = (ZONES.cote.x0 + ZONES.cote.x1) / 2 - 4;
  const Zc = (z) => cxC + (z - (e.z0 + e.z1) / 2) * k;

  const rect = (x0, y0, x1, y1, cls) => `<rect x="${Math.min(x0, x1)}" y="${Math.min(y0, y1)}" width="${Math.abs(x1 - x0)}" height="${Math.abs(y1 - y0)}" class="${cls}"/>`;
  const classe = (b) => (b.type === 'facade' ? 'pan facade' : b.type === 'quinc' ? 'pan quinc' : b.type === 'evier' ? 'pan evier' : b.type === 'plan' ? 'pan plan' : 'pan');

  let svg = '';
  // --- Vue de face : peintre, du fond vers l'avant
  let s = '';
  for (const b of [...bs].sort((p, q) => (p.c[2] + p.t[2] / 2) - (q.c[2] + q.t[2] / 2))) {
    s += rect(X(b.c[0] - b.t[0] / 2), Y(b.c[1] - b.t[1] / 2), X(b.c[0] + b.t[0] / 2), Y(b.c[1] + b.t[1] / 2), classe(b));
  }
  s += `<line x1="${X(e.x0) - 8}" y1="${Y(0)}" x2="${X(e.x1) + 8}" y2="${Y(0)}" class="sol"/>`;
  // cotes de face
  const mods = plat.modules.filter((m) => !options.moduleId || m.module.id === options.moduleId);
  const bords = (liste) => [...new Set(liste.flatMap((m) => [m.module.position[0] - m.module.params.largeur / 2, m.module.position[0] + m.module.params.largeur / 2]).map(Math.round))].sort((a, b) => a - b);
  const xs = bords(mods.filter((m) => m.module.position[1] < 1000));
  const xh = bords(mods.filter((m) => m.module.position[1] >= 1000));
  const yB = Y(0) + 8;
  if (xs.length > 2) s += chaine(xs, yB, false, (x) => [X(x), Y(0)]);
  if (xh.length >= 2) {
    const yHaut = Math.max(...mods.filter((m) => m.module.position[1] >= 1000).map((m) => m.module.position[1] + m.gen.encombrement.hauteur));
    s += chaine(xh, Y(e.y1) - 7, false, (x) => [X(x), Y(yHaut)]);
  }
  s += cote([X(e.x0), Y(0)], [X(e.x1), Y(0)], yB + (xs.length > 2 ? 7 : 0), Math.round(W), false);
  s += cote([X(e.x0), Y(e.y0)], [X(e.x0), Y(e.y1)], X(e.x0) - 9, Math.round(H), true);
  const ys = [...new Set(plat.modules.filter((m) => !options.moduleId || m.module.id === options.moduleId)
    .flatMap((m) => [m.module.position[1], m.module.position[1] + m.gen.encombrement.hauteur]).concat([0]).map(Math.round))].sort((a, b) => a - b);
  if (ys.length > 2) s += chaine(ys, X(e.x1) + 9, true, (y) => [X(e.x1), Y(y)]);
  svg += `<g>${s}</g><text x="${ZONES.face.x0}" y="${ZONES.face.y0 - 4}" class="titre-vue">VUE DE FACE</text>`;

  // --- Vue de dessus (sous la face) : peintre du bas vers le haut
  s = '';
  for (const b of [...bs].sort((p, q) => (p.c[1] + p.t[1] / 2) - (q.c[1] + q.t[1] / 2))) {
    s += rect(X(b.c[0] - b.t[0] / 2), Zd(b.c[2] - b.t[2] / 2), X(b.c[0] + b.t[0] / 2), Zd(b.c[2] + b.t[2] / 2), classe(b));
  }
  s += `<line x1="${X(e.x0) - 8}" y1="${Zd(0)}" x2="${X(e.x1) + 8}" y2="${Zd(0)}" class="mur"/>`;
  for (let x = X(e.x0) - 8; x < X(e.x1) + 8; x += 2.5) s += `<line x1="${x}" y1="${Zd(0)}" x2="${x + 2}" y2="${Zd(0) - 2}" class="hachure"/>`;
  for (const { module: m } of plat.modules) {
    if (options.moduleId && m.id !== options.moduleId) continue;
    const cx = X(m.position[0]), cy = Zd(m.position[2]);
    s += `<circle cx="${cx}" cy="${cy}" r="3.2" class="bulle"/><text x="${cx}" y="${cy + 1}" class="txt-bulle" text-anchor="middle">${m.id}</text>`;
  }
  s += cote([X(e.x0), Zd(e.z1)], [X(e.x1), Zd(e.z1)], Zd(e.z1) + 8, Math.round(W), false);
  s += cote([X(e.x1), Zd(e.z0)], [X(e.x1), Zd(e.z1)], X(e.x1) + 9, Math.round(D), true);
  svg += `<g>${s}</g><text x="${ZONES.dessus.x0}" y="${ZONES.dessus.y0 - 2}" class="titre-vue">VUE DE DESSUS</text>`;

  // --- Vue de gauche (à droite de la face) : peintre, x décroissant
  s = '';
  for (const b of [...bs].sort((p, q) => (q.c[0] - q.t[0] / 2) - (p.c[0] - p.t[0] / 2))) {
    s += rect(Zc(b.c[2] - b.t[2] / 2), Y(b.c[1] - b.t[1] / 2), Zc(b.c[2] + b.t[2] / 2), Y(b.c[1] + b.t[1] / 2), classe(b));
  }
  s += `<line x1="${Zc(e.z0) - 6}" y1="${Y(0)}" x2="${Zc(e.z1) + 8}" y2="${Y(0)}" class="sol"/>`;
  s += `<line x1="${Zc(0)}" y1="${Y(0)}" x2="${Zc(0)}" y2="${Y(e.y1) - 6}" class="mur"/>`;
  s += cote([Zc(e.z0), Y(0)], [Zc(e.z1), Y(0)], Y(0) + 8, Math.round(D), false);
  s += cote([Zc(e.z1), Y(e.y0)], [Zc(e.z1), Y(e.y1)], Zc(e.z1) + 9, Math.round(H), true);
  svg += `<g>${s}</g><text x="${ZONES.cote.x0}" y="${ZONES.cote.y0 - 4}" class="titre-vue">VUE DE GAUCHE</text>`;

  // --- Perspective
  if (options.image) {
    const z = ZONES.persp;
    svg += `<image href="${options.image}" x="${z.x0}" y="${z.y0}" width="${z.x1 - z.x0}" height="${z.y1 - z.y0}" preserveAspectRatio="xMidYMid meet"/>`;
    svg += `<text x="${z.x0}" y="${z.y0 - 1}" class="titre-vue">PERSPECTIVE</text>`;
  }

  // --- Cartouche
  const c = ZONES.cart, ca = cartouche;
  const L = c.x1 - c.x0;
  let t = `<rect x="${c.x0}" y="${c.y0}" width="${L}" height="${c.y1 - c.y0}" class="cadre-cart"/>`;
  t += `<rect x="${c.x0}" y="${c.y0}" width="${L}" height="11" class="bandeau"/>`;
  t += `<text x="${c.x0 + 3}" y="${c.y0 + 7.4}" class="txt-societe">${esc(ca.societe)}</text>`;
  const champs = [
    ['PROJET', ca.projet, 0, 0.5], ['CLIENT', ca.client, 0.5, 0.5],
    ['DÉSIGNATION', ca.designation, 0, 1],
  ];
  let y = c.y0 + 11;
  const ligneCart = (cases, h) => {
    for (const [lab, val, x, w] of cases) {
      const x0 = c.x0 + x * L;
      t += `<rect x="${x0}" y="${y}" width="${w * L}" height="${h}" class="case"/>`;
      t += `<text x="${x0 + 1.5}" y="${y + 3}" class="txt-lab">${lab}</text>`;
      t += `<text x="${x0 + 1.5}" y="${y + h - 2}" class="txt-val">${esc(val)}</text>`;
    }
    y += h;
  };
  ligneCart(champs.slice(0, 2), 10);
  ligneCart(champs.slice(2), 10);
  ligneCart([['N° PLAN', ca.numero, 0, 0.22], ['IND.', ca.indice, 0.22, 0.1], ['ÉCHELLE', `1:${den}`, 0.32, 0.16], ['FORMAT', 'A3', 0.48, 0.12], ['DATE', ca.date, 0.6, 0.2], ['DESSINÉ', ca.dessine, 0.8, 0.2]], 10);
  t += `<text x="${c.x0 + 1.5}" y="${y + 4}" class="txt-lab">Projection européenne · cotes en mm · ${esc(ca.verifie ? 'vérifié : ' + ca.verifie : 'à vérifier avant fabrication')}</text>`;
  svg += t;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${FEUILLE.l} ${FEUILLE.h}" width="${FEUILLE.l}mm" height="${FEUILLE.h}mm" font-family="Arial, Helvetica, sans-serif">
  <style>
    .pan{fill:#fff;stroke:#1d1d1f;stroke-width:.25}
    .pan.facade{fill:#fbf8f3}
    .pan.plan{fill:#f1ede6}
    .pan.quinc{fill:#e9e9ea;stroke-width:.18}
    .pan.evier{fill:#dcdfe2;stroke-width:.18}
    .sol{stroke:#1d1d1f;stroke-width:.5}
    .mur{stroke:#1d1d1f;stroke-width:.5}
    .hachure{stroke:#1d1d1f;stroke-width:.15}
    .attache{stroke:#5a5a5e;stroke-width:.13}
    .cote{stroke:#5a5a5e;stroke-width:.13}
    .tick{stroke:#1d1d1f;stroke-width:.3}
    .txt-cote{font-size:2.5px;fill:#1d1d1f}
    .titre-vue{font-size:3px;font-weight:bold;letter-spacing:.3px;fill:#1d1d1f}
    .bulle{fill:#fff;stroke:#b5652d;stroke-width:.3}
    .txt-bulle{font-size:2.3px;fill:#b5652d;font-weight:bold}
    .cadre-cart,.case{fill:#fff;stroke:#1d1d1f;stroke-width:.25}
    .bandeau{fill:#24221f}
    .txt-societe{font-size:4.2px;font-weight:bold;fill:#fff;letter-spacing:.3px}
    .txt-lab{font-size:1.9px;fill:#6d685f;letter-spacing:.2px}
    .txt-val{font-size:3.2px;fill:#1d1d1f;font-weight:bold}
    .cadre{fill:none;stroke:#1d1d1f;stroke-width:.5}
  </style>
  <rect width="420" height="297" fill="#fff"/>
  <rect x="10" y="10" width="400" height="277" class="cadre"/>
  ${svg}
</svg>`;
}
