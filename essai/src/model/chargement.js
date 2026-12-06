// Chargement des meubles montés dans des fourgons (12 / 20 m³), en sanglage direct ou sur palettes Europe.
// Règles : meubles toujours debout (rotation autour de la verticale seulement), lourds et hauts contre la cabine,
// passages de roues évités, 2e niveau seulement sur une base plus large, plus lourde, au dessus plat,
// charge utile vérifiée, centre de gravité contrôlé (idéal : entre 35 et 60 % de la longueur depuis la cabine).

export const CAMIONS_DEFAUT = {
  '12m3': { nom: 'Fourgon 12 m³', L: 3550, l: 1800, H: 1820, cu: 1200, roues: { entre: 1380, h: 300, x0: 1500, x1: 2450 } },
  '20m3': { nom: 'Fourgon 20 m³', L: 4150, l: 2050, H: 2200, cu: 1000, roues: { entre: 1380, h: 300, x0: 1700, x1: 2650 } },
};
export const PALETTE = { L: 1200, l: 800, h: 144, poids: 25 };
export const REGLAGES_CHARGEMENT = { camion: '20m3', mode: 'sangle', empiler: true, jeu: 20 };

// ---------- MaxRects (rectangles libres maximaux), placement « au plus près de la cabine »
function maxRects(L, l, obstacles = []) {
  let libres = [{ x: 0, y: 0, w: L, h: l }];
  const occuper = (o) => {
    const nouveaux = [];
    for (const r of libres) {
      if (o.x >= r.x + r.w || o.x + o.w <= r.x || o.y >= r.y + r.h || o.y + o.h <= r.y) { nouveaux.push(r); continue; }
      if (o.x > r.x) nouveaux.push({ x: r.x, y: r.y, w: o.x - r.x, h: r.h });
      if (o.x + o.w < r.x + r.w) nouveaux.push({ x: o.x + o.w, y: r.y, w: r.x + r.w - o.x - o.w, h: r.h });
      if (o.y > r.y) nouveaux.push({ x: r.x, y: r.y, w: r.w, h: o.y - r.y });
      if (o.y + o.h < r.y + r.h) nouveaux.push({ x: r.x, y: o.y + o.h, w: r.w, h: r.y + r.h - o.y - o.h });
    }
    libres = nouveaux.filter((a, i) => a.w > 1 && a.h > 1 && !nouveaux.some((b, j) => j !== i && b.x <= a.x && b.y <= a.y && b.x + b.w >= a.x + a.w && b.y + b.h >= a.y + a.h && (j < i || !(a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h))));
  };
  obstacles.forEach(occuper);
  return {
    placer(w, h, tourner = true) {
      let best = null;
      for (const r of libres) {
        for (const [ww, hh, rot] of tourner ? [[w, h, false], [h, w, true]] : [[w, h, false]]) {
          if (ww <= r.w && hh <= r.h) {
            const score = r.x * 10 + r.y; // au plus près de la cabine, puis du côté gauche
            if (!best || score < best.score) best = { x: r.x, y: r.y, w: ww, h: hh, rot, score };
          }
        }
      }
      if (best) occuper(best);
      return best;
    },
  };
}

// Colis à charger : un par meuble (ou une palette regroupant plusieurs meubles)
export function colisDuProjet(plat, lignes, reglages) {
  const jeu = reglages.jeu || 0;
  const meubles = plat.modules.map(({ module: m, gen }) => {
    const e = gen.encombrement;
    const poids = lignes.filter((l) => l.moduleId === m.id).reduce((s, l) => s + l.poids, 0)
      + plat.quinc.filter((q) => q.moduleId === m.id).reduce((s, q) => s + q.qte * q.poids, 0);
    const empilable = !m.params.evier && e.hauteur <= 1500;
    return { id: m.id, nom: gen.nomMeuble, w: e.largeur + jeu, p: Math.round(e.profondeur) + jeu, h: Math.round(e.hauteur), poids, empilable, supportable: !m.params.evier };
  });
  if (reglages.mode !== 'palette') return meubles;
  // Regroupement sur palettes Europe (un seul niveau de meubles par palette)
  const surPalette = meubles.filter((c) => Math.min(c.w, c.p) <= PALETTE.l && Math.max(c.w, c.p) <= PALETTE.L)
    .sort((a, b) => b.w * b.p - a.w * a.p);
  const libres = meubles.filter((c) => !surPalette.includes(c));
  const palettes = [];
  for (const c of surPalette) {
    let ok = false;
    for (const pal of palettes) {
      const pos = pal.mr.placer(c.w, c.p);
      if (pos) { pal.contenu.push({ ...c, ...pos }); ok = true; break; }
    }
    if (!ok) {
      const mr = maxRects(PALETTE.L, PALETTE.l);
      const pos = mr.placer(c.w, c.p);
      palettes.push({ mr, contenu: [{ ...c, ...pos }] });
    }
  }
  const colisPal = palettes.map((pal, i) => ({
    id: 'P' + (i + 1), nom: `Palette Europe (${pal.contenu.map((c) => c.id).join(', ')})`, palette: true, contenu: pal.contenu,
    w: PALETTE.L, p: PALETTE.l, h: PALETTE.h + Math.max(...pal.contenu.map((c) => c.h)),
    poids: PALETTE.poids + pal.contenu.reduce((s, c) => s + c.poids, 0), empilable: false, supportable: false,
  }));
  return [...colisPal, ...libres];
}

export function charger(colis, camion, reglages) {
  const restants = [...colis].sort((a, b) => b.poids - a.poids || b.h - a.h);
  const camions = [];
  const horsGabarit = restants.filter((c) => c.h > camion.H || (Math.min(c.w, c.p) > camion.l) || Math.max(c.w, c.p) > camion.L);
  let file = restants.filter((c) => !horsGabarit.includes(c));
  while (file.length) {
    const r = camion.roues;
    const ec = (camion.l - r.entre) / 2;
    const obstacles = r ? [{ x: r.x0, y: 0, w: r.x1 - r.x0, h: ec }, { x: r.x0, y: camion.l - ec, w: r.x1 - r.x0, h: ec }] : [];
    const mr = maxRects(camion.L, camion.l, obstacles);
    const places = [];
    let poids = 0;
    const reste = [];
    for (const c of file) {
      if (poids + c.poids > camion.cu) { reste.push(c); continue; }
      const pos = mr.placer(c.w, c.p);
      if (pos) { places.push({ c, x: pos.x, y: pos.y, z: 0, w: pos.w, p: pos.h, niveau: 1 }); poids += c.poids; } else reste.push(c);
    }
    // 2e niveau : un meuble sur un autre, plus petit, plus léger, hauteur totale disponible
    if (reglages.empiler) {
      for (const base of [...places]) {
        if (!base.c.supportable || places.some((p) => p.sur === base)) continue;
        const i = reste.findIndex((c) => c.empilable && c.poids <= base.c.poids && poids + c.poids <= camion.cu && base.c.h + c.h <= camion.H - 30
          && ((c.w <= base.w && c.p <= base.p) || (c.p <= base.w && c.w <= base.p)));
        if (i < 0) continue;
        const c = reste.splice(i, 1)[0];
        const rot = !(c.w <= base.w && c.p <= base.p);
        const w = rot ? c.p : c.w, p = rot ? c.w : c.p;
        places.push({ c, x: base.x + (base.w - w) / 2, y: base.y + (base.p - p) / 2, z: base.c.h, w, p, niveau: 2, sur: base });
        poids += c.poids;
      }
    }
    if (!places.length) { horsGabarit.push(...reste); break; }
    const cg = places.reduce((s, p) => s + (p.x + p.w / 2) * p.c.poids, 0) / Math.max(1, poids);
    const volume = places.reduce((s, p) => s + p.w * p.p * p.c.h, 0);
    camions.push({ places, poids, cgPct: cg / camion.L, remplissage: volume / (camion.L * camion.l * camion.H),
      sangles: new Set(places.map((p) => Math.round(p.x / 300))).size + places.filter((p) => p.niveau === 2).length });
    file = reste;
  }
  return { camions, horsGabarit };
}

// ---------- Dessin : vue de dessus + vue de côté d'un camion chargé
const TEINTES = ['#f3d9c4', '#d8e4cf', '#d6dde9', '#efe0b6', '#e6d1e3', '#cfe3e0', '#f0cfcf', '#dcd6cc'];
export function svgCamion(ch, camion, largeurPx = 620) {
  const k = largeurPx / (camion.L + 200);
  const hDessus = (camion.l + 200) * k, hCote = (camion.H + 250) * k;
  const W = largeurPx, H = hDessus + hCote + 30;
  const ids = [...new Set(ch.places.map((p) => p.c.id))];
  const col = (id) => TEINTES[ids.indexOf(id) % TEINTES.length];
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Arial">`;
  // Vue de dessus (cabine à gauche)
  const ox = 120 * k, oy = 100 * k;
  s += `<text x="4" y="12" font-size="11" fill="#6d685f">Vue de dessus · cabine à gauche</text>`;
  s += `<rect x="${ox - 100 * k}" y="${oy + camion.l * k * 0.15}" width="${100 * k}" height="${camion.l * k * 0.7}" fill="#d9d5cf" rx="4"/>`;
  s += `<rect x="${ox}" y="${oy}" width="${camion.L * k}" height="${camion.l * k}" fill="#faf9f7" stroke="#24221f" stroke-width="1.5"/>`;
  const r = camion.roues;
  if (r) {
    const ec = (camion.l - r.entre) / 2;
    for (const y of [0, camion.l - ec]) s += `<rect x="${ox + r.x0 * k}" y="${oy + y * k}" width="${(r.x1 - r.x0) * k}" height="${ec * k}" fill="#b9b3a8"/>`;
  }
  for (const p of [...ch.places].sort((a, b) => a.niveau - b.niveau)) {
    const dash = p.niveau === 2 ? ' stroke-dasharray="4 2"' : '';
    s += `<rect x="${ox + p.x * k}" y="${oy + p.y * k}" width="${p.w * k}" height="${p.p * k}" fill="${col(p.c.id)}" fill-opacity="${p.niveau === 2 ? 0.75 : 1}" stroke="#24221f"${dash}/>`;
    s += `<text x="${ox + (p.x + p.w / 2) * k}" y="${oy + (p.y + p.p / 2) * k + (p.niveau === 2 ? 10 : -2)}" font-size="10" text-anchor="middle" font-weight="bold">${p.c.id}${p.niveau === 2 ? ' ↑' : ''}</text>`;
  }
  // centre de gravité
  const xcg = ox + ch.cgPct * camion.L * k;
  s += `<line x1="${xcg}" y1="${oy - 6}" x2="${xcg}" y2="${oy + camion.l * k + 6}" stroke="#b5652d" stroke-width="1.5" stroke-dasharray="3 2"/>`;
  s += `<text x="${xcg + 3}" y="${oy + camion.l * k + 16}" font-size="9" fill="#b5652d">centre de gravité ${Math.round(ch.cgPct * 100)} %</text>`;
  // Vue de côté
  const oy2 = hDessus + 30 + camion.H * k;
  s += `<text x="4" y="${hDessus + 22}" font-size="11" fill="#6d685f">Vue de côté</text>`;
  s += `<rect x="${ox}" y="${oy2 - camion.H * k}" width="${camion.L * k}" height="${camion.H * k}" fill="#faf9f7" stroke="#24221f" stroke-width="1.5"/>`;
  for (const p of [...ch.places].sort((a, b) => b.y - a.y)) {
    const pal = p.c.palette ? `<rect x="${ox + p.x * k}" y="${oy2 - (p.z + 144) * k}" width="${p.w * k}" height="${144 * k}" fill="#c9a77c" stroke="#24221f"/>` : '';
    const hMeuble = p.c.palette ? p.c.h - 144 : p.c.h;
    const zM = p.z + (p.c.palette ? 144 : 0);
    s += pal + `<rect x="${ox + p.x * k}" y="${oy2 - (zM + hMeuble) * k}" width="${p.w * k}" height="${hMeuble * k}" fill="${col(p.c.id)}" stroke="#24221f"/>`;
    s += `<text x="${ox + (p.x + p.w / 2) * k}" y="${oy2 - (zM + hMeuble / 2) * k + 3}" font-size="10" text-anchor="middle" font-weight="bold">${p.c.id}</text>`;
  }
  return s + '</svg>';
}
