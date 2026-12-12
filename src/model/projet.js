// Projet = une composition de modules (caissons) positionnés dans la pièce, avec réglages par pièce.
import { TYPOLOGIES, POSE_Y, genererCaisson, genererLibre, genererPlanTravail, genererPanneau } from './caisson.js';
import { genererBanque } from './banque.js';
import { genererBandeau } from './bandeau.js';
import { genererFauteuil } from './fauteuil.js';
import { genererPodium } from './podium.js';
import { genererClaireVoie, genererTable } from './briques.js';
import { echantillonner, contoursFermes, contoursPourExtrusion, boite, longueurPolyligne, arrondirSommet, chanfreinSommet } from '../cad/geometrie.js';

export function nouveauProjet() {
  return {
    modules: [],
    compteur: 0,
    cartouche: {
      signature: 'Maxence', societe: 'Atelier Paramétrique', projet: 'Cuisine', client: '', designation: 'Implantation et élévations',
      numero: 'PL-001', indice: 'A', dessine: 'M.', verifie: '', date: new Date().toLocaleDateString('fr-FR'),
    },
  };
}

export function ajouterModule(projet, typo, pres) {
  const t = TYPOLOGIES[typo];
  projet.compteur++;
  const m = {
    id: 'M' + projet.compteur, typo, params: { ...t.defauts },
    position: [0, POSE_Y[typo] || 0, 0], surcharges: {},
  };
  // Placement : à droite du dernier module de même hauteur de pose, alignés au dos.
  const memes = projet.modules.filter((x) => (POSE_Y[x.typo] || 0) === (POSE_Y[typo] || 0));
  if (memes.length) {
    const droite = Math.max(...memes.map((x) => x.position[0] + x.params.largeur / 2));
    m.position[0] = droite + m.params.largeur / 2;
  }
  m.position[2] = m.params.profondeur / 2; // dos contre le mur (z = 0)
  projet.modules.push(m);
  return m;
}

export function dupliquer(projet, id) {
  const src = projet.modules.find((m) => m.id === id);
  projet.compteur++;
  const m = JSON.parse(JSON.stringify(src));
  m.id = 'M' + projet.compteur;
  const droite = Math.max(...projet.modules.filter((x) => Math.abs(x.position[1] - src.position[1]) < 1)
    .map((x) => x.position[0] + x.params.largeur / 2));
  m.position[0] = droite + m.params.largeur / 2;
  projet.modules.push(m);
  return m;
}

export function superposer(projet, id) {
  const src = projet.modules.find((m) => m.id === id);
  const enc = genererModule(src).encombrement;
  projet.compteur++;
  const m = JSON.parse(JSON.stringify(src));
  m.id = 'M' + projet.compteur;
  m.params.pieds = false;
  m.params.plan = false;
  m.position[1] = src.position[1] + enc.hauteur;
  projet.modules.push(m);
  return m;
}

export function supprimer(projet, id) {
  projet.modules = projet.modules.filter((m) => m.id !== id);
}

// Contour plan d'une pièce : une pièce droite devient un contour (rectangle) dans le plan de ses deux grandes cotes
export function plan2dPiece(p) {
  if (p.forme) return { orientation: p.forme.orientation, L: p.forme.L, H: p.forme.H, ep: p.forme.profondeur ?? p.ep, contours: p.forme.contours };
  const [a, b, c] = p.taille, i = [a, b, c].indexOf(Math.min(a, b, c));
  const [orientation, L, H] = i === 2 ? ['face', a, b] : i === 1 ? ['plat', a, c] : ['cote', c, b];
  return { orientation, L, H, ep: p.taille[i], contours: [[[0, 0], [L, 0], [L, H], [0, H]]] };
}
// Point de la pièce (repère de la pièce, mm) → coordonnées de son contour plan
export function versContour(f, [x, y, z]) {
  return f.orientation === 'face' ? [x + f.L / 2, y + f.H / 2] : f.orientation === 'plat' ? [x + f.L / 2, -z + f.H / 2] : [-z + f.L / 2, y + f.H / 2];
}
const fmt1 = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
function formerPiece(pan, s) {
  const f = plan2dPiece(pan);
  let contours = f.contours.map((c) => c.map((q) => [...q]));
  const us = [];
  const coins = Object.entries(s.coins || {}).map(([i, c]) => [+i, c]).sort((a, b) => b[0] - a[0]);
  if (coins.length) {
    let pts = contours[0];
    for (const [i, c] of coins) {
      if (i >= pts.length) continue;
      const max = Math.min(f.L, f.H) / 2 - 0.5, v = Math.min(c.v, max);
      pts = (c.t === 'chanfrein' ? chanfreinSommet : arrondirSommet)(pts, i, v, true) || pts;
    }
    contours = [pts, ...contours.slice(1)];
    const n = coins.length, c0 = coins[0][1];
    us.push(`${c0.t === 'chanfrein' ? 'Chanfrein' : 'Congé R'} ${fmt1(c0.v)} sur ${n === f.contours[0].length ? 'tous les angles' : n + ' angle' + (n > 1 ? 's' : '')} (découpe CN)`);
  }
  // découpes dessinées sur une face (esquisse sur face → Couper) : à travers = trou, sinon poche sur une profondeur
  const decs = s.decoupes || [], trav = decs.filter((d) => !(d.prof > 0 && d.prof < f.ep)), poch = decs.filter((d) => d.prof > 0 && d.prof < f.ep);
  const C = globalThis.ClipperLib;
  if (trav.length && C) {
    const K = 1000, vC = (l) => l.map((c) => c.map(([x, y]) => ({ X: Math.round(x * K), Y: Math.round(y * K) })));
    const c = new C.Clipper(), sol = new C.Paths();
    c.AddPaths(vC(contours), C.PolyType.ptSubject, true);
    for (const d of trav) c.AddPaths(vC(d.contours), C.PolyType.ptClip, true);
    c.Execute(C.ClipType.ctDifference, sol, C.PolyFillType.pftEvenOdd, C.PolyFillType.pftNonZero);
    if (sol.length) contours = contoursPourExtrusion([{ type: 'region', contours: sol.map((q) => q.map((w) => [w.X / K, w.Y / K])) }]);
  }
  for (const d of trav) us.push(`Découpe à travers (forme ${d.id}) : CN`);
  for (const d of poch) us.push(`Poche profondeur ${fmt1(d.prof)} mm (forme ${d.id}), face ${{ face: { haut: 'avant', bas: 'arrière' }, plat: { haut: 'dessus', bas: 'dessous' }, cote: { haut: 'droite', bas: 'gauche' } }[f.orientation || 'plat']?.[d.cote] || d.cote} : CN`);
  const forme = { ...(pan.forme || {}), contours, L: f.L, H: f.H, orientation: f.orientation, profondeur: f.ep };
  if (poch.length) forme.poches = [...(forme.poches || []), ...poch.map((d) => ({ id: d.id, prof: d.prof, cote: d.cote, contours: d.contours }))];
  if (s.aretes?.v > 0) {
    const cote = s.aretes.cote || 'deux', v = Math.min(s.aretes.v, cote === 'deux' ? f.ep / 2 - 0.1 : f.ep - 0.1);
    if (s.aretes.t === 'chanfrein') { forme.chanfreinA = v; delete forme.arrondi; } else { forme.arrondi = v; delete forme.chanfreinA; }
    forme.arreteCote = cote;
    const face = f.orientation === 'plat' || !f.orientation ? { haut: 'face dessus seulement', bas: 'face dessous seulement' } : { haut: 'face avant seulement', bas: 'face arrière seulement' };
    us.push(`Arêtes ${s.aretes.t === 'chanfrein' ? 'chanfreinées' : 'arrondies R'} ${fmt1(v)} sur le pourtour, ${cote === 'deux' ? 'deux faces' : face[cote]}`);
  }
  return { ...pan, forme, usinages: [...pan.usinages, ...us] };
}

// Applique les réglages faits pièce par pièce (matériau, chants, sens du fil).
function appliquerSurcharges(pan, s) {
  if (!s) return pan;
  const p = { ...pan, chants: { ...pan.chants } };
  if (s.materiau) p.materiau = s.materiau;
  if (s.chants) Object.assign(p.chants, s.chants);
  if (s.filTourne) {
    [p.longueur, p.largeur] = [p.largeur, p.longueur];
    p.chants = { L1: p.chants.l1, L2: p.chants.l2, l1: p.chants.L1, l2: p.chants.L2 };
    const axes = ['x', 'y', 'z'];
    const iEp = p.taille.indexOf(Math.min(...p.taille));
    const plan = [0, 1, 2].filter((i) => i !== iEp).map((i) => axes[i]);
    p.axeFil = plan.find((a) => a !== p.axeFil);
    p.fil = true;
  }
  p.surcharge = true;
  return (s.coins && Object.keys(s.coins).length) || s.aretes?.v > 0 || s.decoupes?.length ? formerPiece(p, s) : p;
}

export function genererModule(m) {
  const t = TYPOLOGIES[m.typo];
  const res = m.typo === 'libre' ? genererLibre(m.params, `${m.id} · ${m.params.nom || t.nom}`)
    : m.typo === 'plan-travail' ? genererPlanTravail(m.params, `${m.id} · Plan de travail ${m.params.largeur}`)
    : m.typo === 'panneau' ? genererPanneau(m.params, `${m.id} · ${m.params.nom} ${m.params.hauteur}`)
    : m.typo === 'claire-voie' ? genererClaireVoie(m.params, `${m.id} · Claire-voie ${m.params.largeur}`)
    : m.typo === 'table' ? genererTable(m.params, `${m.id} · Table ${m.params.largeur} × ${m.params.profondeur}`)
    : m.typo === 'fauteuil' ? genererFauteuil(m.params, `${m.id} · Fauteuil ${m.params.largeur}`)
    : m.typo === 'podium' ? genererPodium(m.params, `${m.id} · Podium ${m.params.largeur} × ${m.params.profondeur}`)
    : m.typo === 'banque' ? genererBanque(m.params, `${m.id} · Banque d’accueil ${m.params.largeur}`)
    : m.typo === 'bandeau' ? genererBandeau(m.params, `${m.id} · Bandeau ${m.params.hauteur}`)
    : genererCaisson({ ...m.params, __typo: m.typo }, `${m.id} · ${t.nom} ${m.params.largeur}`);
  res.panneaux = res.panneaux.map((p) => appliquerSurcharges(p, m.surcharges[p.id]));
  if (m.typo === 'libre') Object.assign(m.params, { largeur: res.encombrement.largeur, hauteur: res.encombrement.hauteur, profondeur: res.encombrement.profondeur });
  if (m.typo === 'banque') { m.params.profondeur = Math.round(res.encombrement.profondeur); if (m.params.suit) m.params.largeur = Math.round(res.encombrement.largeur); }
  if (m.typo === 'bandeau') { m.params.largeur = Math.round(res.encombrement.largeur); m.params.profondeur = Math.round(res.encombrement.profondeur); }
  return res;
}

// Tous les panneaux et objets du projet, en coordonnées « pièce » (mm).
// Copies d'une brique répétée : même réglages, positions calculées (en ligne ou le long d'une courbe du Dessin)
export function instances(projet, m) {
  const R = m.reseau;
  if (!R?.actif || R.nb < 2) return [m];
  const out = [m], copie = (k, dp, drot) => ({ ...m, id: `${m.id}.${k + 1}`, ref: m.id, position: m.position.map((v, i) => v + dp[i]), rotation: ((((m.rotation || 0) + drot) % 360) + 360) % 360 });
  if (R.axe !== 'courbe') {
    const pas = R.mode === 'repartir' ? R.longueur / (R.nb - 1) : R.pas, i = { x: 0, y: 1, z: 2 }[R.axe];
    for (let k = 1; k < R.nb; k++) { const d = [0, 0, 0]; d[i] = k * pas; out.push(copie(k, d, 0)); }
    return out;
  }
  const e = (projet.esquisse?.entites || []).find((x) => x.id === R.courbe), t = e && echantillonner(e)[0];
  if (!t) return out;
  const pts = t.ferme ? [...t.pts, t.pts[0]] : t.pts, L = longueurPolyligne(pts, false), S = [0];
  for (let i = 1; i < pts.length; i++) S.push(S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  // arc et cercle : position et tangente exactes (pas de polygone approché)
  const rond = e.type === 'cercle' ? { c: [e.cx, e.cy], r: e.r, a0: Math.PI / 2, sens: -1, L: 2 * Math.PI * e.r } : e.type === 'arc' ? { c: e.c, r: e.r, a0: e.a0, sens: 1, L: e.r * (((e.a1 - e.a0) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI) } : null;
  if (rond) { /* remplace la longueur échantillonnée */ }
  const sur0 = (s) => { let i = 1; while (i < pts.length - 1 && S[i] < s) i++; const k = (s - S[i - 1]) / (S[i] - S[i - 1] || 1), a = pts[i - 1], b = pts[i]; return { p: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], ang: Math.atan2(b[1] - a[1], b[0] - a[0]) }; };
  const sur = rond ? (s) => { const a = rond.a0 + (rond.sens * s) / rond.r; return { p: [rond.c[0] + rond.r * Math.cos(a), rond.c[1] + rond.r * Math.sin(a)], ang: a + (rond.sens * Math.PI) / 2 }; } : sur0;
  const Lv = rond ? rond.L : L;
  const pas = R.mode === 'repartir' ? (t.ferme ? Lv / R.nb : Lv / (R.nb - 1)) : R.pas, n = R.mode === 'repartir' ? R.nb : Math.min(R.nb, Math.floor(Lv / pas + 1e-9) + 1);
  const o = sur(0);
  for (let k = 1; k < n; k++) {
    const q = sur(k * pas), dx = q.p[0] - o.p[0], dz = -(q.p[1] - o.p[1]);
    out.push(copie(k, [dx, 0, dz], R.tangente ? ((q.ang - o.ang) * 180) / Math.PI : 0));
  }
  return out;
}

export function aplatir(projet) {
  const panneaux = [], objets = [], quinc = [], modules = [];
  for (const m0 of projet.modules) for (const m of instances(projet, m0)) {
    const g = m === m0 ? genererModule(m0) : modules[modules.length - 1].gen;
    const [ox, oy, oz] = m.position;
    modules.push({ module: m, gen: g });
    // rotation du meuble autour de la verticale (degrés, sens trigonométrique vu de dessus)
    const a = ((m.rotation || 0) * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
    const tourne = ([x, y, z]) => [x * ca + z * sa + ox, y + oy, -x * sa + z * ca + oz];
    const quart = Math.abs(Math.round((m.rotation || 0) / 90)) % 2 === 1;
    const taille = (t) => (quart ? [t[2], t[1], t[0]] : t);
    const biais = Math.abs(ca * sa) > 1e-9;
    for (const p of g.panneaux) {
      const q = { ...p, moduleId: m.id, moduleRef: m0.id, meuble: g.nomMeuble, monde: tourne(p.centre), taille: taille(p.taille), tailleLocale: p.taille };
      if (p.rotY !== undefined || p.forme?.orientation === 'plat' || biais) {
        // contour réel vu de dessus (pièces courbes ou de biais) et boîte qui l'entoure
        const [lx, , lz] = p.taille, f = p.forme?.orientation === 'plat' ? p.forme : null, b = p.rotY || 0, cb = Math.cos(b), sb = Math.sin(b);
        const cs = f ? f.contours.map((c) => c.map(([x, y]) => [x - f.L / 2, f.H / 2 - y])) : [[[-lx / 2, -lz / 2], [lx / 2, -lz / 2], [lx / 2, lz / 2], [-lx / 2, lz / 2]]];
        const monde = (l) => l.map((c) => c.map(([x, z]) => { const w = tourne([p.centre[0] + x * cb + z * sb, 0, p.centre[2] - x * sb + z * cb]); return [w[0], w[2]]; }));
        q.poly = monde(cs);
        const xs = q.poly.flat().map((w) => w[0]), zs = q.poly.flat().map((w) => w[1]);
        const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
        if (p.vuDessus) { const [a, d] = p.vuDessus; q.poly = monde([[[a, -lz / 2], [d, -lz / 2], [d, lz / 2], [a, lz / 2]]]); }
        q.boite = { c: [(x0 + x1) / 2, q.monde[1], (z0 + z1) / 2], t: [x1 - x0, p.taille[1], z1 - z0] };
      }
      // contour vrai vu de côté (pièces découpées de profil, coussins inclinés), pour les plans
      if (!a && (p.forme?.orientation === 'cote' || p.rotX)) {
        const [, ty, tz] = p.taille, f = p.forme?.orientation === 'cote' ? p.forme : null, cx = Math.cos(p.rotX || 0), sx = Math.sin(p.rotX || 0);
        const cs = f ? f.contours.map((c) => c.map(([u, v]) => [f.L / 2 - u, v - f.H / 2])) : [[[-tz / 2, -ty / 2], [tz / 2, -ty / 2], [tz / 2, ty / 2], [-tz / 2, ty / 2]]];
        q.polyCote = cs.map((c) => c.map(([z, y]) => [oz + p.centre[2] + y * sx + z * cx, oy + p.centre[1] + y * cx - z * sx]));
      }
      if (p.rotX && !q.boite) { const c = Math.abs(Math.cos(p.rotX)), s = Math.abs(Math.sin(p.rotX)), [a, b, d] = q.taille; q.boite = { c: q.monde, t: [a, b * c + d * s, b * s + d * c] }; }
      panneaux.push(q);
    }
    for (const o of g.objets3d) objets.push({ ...o, moduleId: m.id, monde: tourne(o.position) });
    for (const q of g.quinc) quinc.push({ ...q, moduleId: m0.id });
  }
  return { panneaux, objets, quinc, modules };
}

// ---------- Meubles pilotés par une courbe de l'onglet Dessin (m.source = identifiant de la courbe)
// Le meuble relit sa courbe, se reconstruit, et suit ses déplacements sans perdre ceux faits à la main en 3D.
const CAISSONS = ['caisson-bas', 'caisson-evier', 'caisson-haut', 'colonne', 'casier', 'plan-travail'];
export function typesPourCourbe(e) {
  const ouv = echantillonner(e)[0];
  if (!ouv) return [];
  // un panneau extrudé peut être aussi petit qu'on veut (pièce de 20 mm, impression 3D) ; banque et caissons : 300 mm mini
  const libre = contoursFermes(e).length ? ['libre'] : [];
  const L = longueurPolyligne(ouv.pts, ouv.ferme), bandeau = L >= 50 ? ['bandeau'] : [];
  if (L < 300) return [...libre, ...bandeau];
  return ['banque', ...bandeau, ...(e.type === 'rect' ? CAISSONS : []), ...libre];
}
export function suivreTraces(projet) {
  for (const m of projet.modules) {
    if (!m.source) continue;
    const e = (projet.esquisse?.entites || []).find((x) => x.id === m.source);
    m.sourceAbsente = !e;
    if (!e || !typesPourCourbe(e).includes(m.typo)) { m.sourceAbsente = true; continue; }
    let d;
    if (m.typo === 'banque') {
      const t = echantillonner(e)[0];
      Object.assign(m.params, { suit: true, arc: false, ferme: t.ferme, trace: { pts: t.pts.map((q) => [...q]), ferme: t.ferme } });
      d = genererModule(m).decal;
    } else if (m.typo === 'bandeau') {
      const t = echantillonner(e)[0];
      m.params.trace = { pts: t.pts.map((q) => [...q]), ferme: t.ferme };
      d = genererModule(m).decal;
    } else if (m.typo === 'libre') {
      const b = boite(e);
      // trous : esquisses enlevées du panneau (découpe exacte quand la bibliothèque de géométrie est chargée)
      let cs = contoursPourExtrusion([e]);
      const trous = (m.params.trous || []).map((id) => (projet.esquisse?.entites || []).find((x) => x.id === id)).filter(Boolean);
      if (trous.length) {
        const C = globalThis.ClipperLib, K = 1000, vC = (l) => l.map((c) => c.map(([x, y]) => ({ X: Math.round(x * K), Y: Math.round(y * K) })));
        if (C) { const c = new C.Clipper(), sol = new C.Paths(); c.AddPaths(vC(cs), C.PolyType.ptSubject, true); c.AddPaths(vC(contoursPourExtrusion(trous)), C.PolyType.ptClip, true); c.Execute(C.ClipType.ctDifference, sol, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero); if (sol.length) cs = contoursPourExtrusion([{ type: 'region', contours: sol.map((q) => q.map((w) => [w.X / K, w.Y / K])) }]); }
        else cs = contoursPourExtrusion([e, ...trous]);
      }
      Object.assign(m.params, { L: b.x1 - b.x0, H: b.y1 - b.y0, contours: cs.map((c) => c.map(([x, y]) => [x - b.x0, y - b.y0])) });
      // poches (Couper sur une profondeur) : contour de l'esquisse dans le repère du panneau
      m.params.poches = (m.params.coupes || []).map((c) => { const s = (projet.esquisse?.entites || []).find((x) => x.id === c.id); return s && { id: c.id, prof: c.prof, cote: c.cote, contours: contoursPourExtrusion([s]).map((q) => q.map(([x, y]) => [x - b.x0, y - b.y0])) }; }).filter(Boolean);
      // vu de dessus : le centre va en x et z ; vu de face : en x et en hauteur (bas de la forme)
      // de côté (plan YZ, u = -z) : le centre va en z, le bas de la forme en hauteur
      d = m.params.orientation === 'face' ? [(b.x0 + b.x1) / 2, b.y0] : m.params.orientation === 'cote' ? [-(b.x0 + b.x1) / 2, b.y0] : [(b.x0 + b.x1) / 2, -(b.y0 + b.y1) / 2];
    } else { m.params.largeur = Math.round(e.w); m.params.profondeur = Math.round(e.h); d = [e.x + e.w / 2, -(e.y + e.h / 2)]; }
    const face = m.typo === 'libre' && m.params.orientation === 'face', cote = m.typo === 'libre' && m.params.orientation === 'cote';
    if (cote) {
      if (!m.decal) { m.position[2] = d[0]; m.position[1] = d[1]; } else { m.position[2] += d[0] - m.decal[0]; m.position[1] += d[1] - m.decal[1]; }
      m.decal = d; continue;
    }
    if (!m.decal) { m.position[0] = d[0]; m.position[face ? 1 : 2] = d[1]; }
    else if (face) { m.position[0] += d[0] - m.decal[0]; m.position[1] += d[1] - m.decal[1]; }
    else {
      const a = ((m.rotation || 0) * Math.PI) / 180, dx = d[0] - m.decal[0], dz = d[1] - m.decal[1];
      m.position[0] += dx * Math.cos(a) + dz * Math.sin(a); m.position[2] += -dx * Math.sin(a) + dz * Math.cos(a);
    }
    m.decal = d;
  }
}

// Boîte englobante d'un module en coordonnées pièce.
export function boiteModule(m, gen) {
  const e = gen.encombrement;
  const [ox, oy, oz] = m.position;
  const a = ((m.rotation || 0) * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  const coins = [[-e.largeur / 2, e.zArriere], [e.largeur / 2, e.zArriere], [e.largeur / 2, e.zAvant], [-e.largeur / 2, e.zAvant]]
    .map(([x, z]) => [x * ca + z * sa + ox, -x * sa + z * ca + oz]);
  return { x0: Math.min(...coins.map((c) => c[0])), x1: Math.max(...coins.map((c) => c[0])), y0: oy, y1: oy + e.hauteur, z0: Math.min(...coins.map((c) => c[1])), z1: Math.max(...coins.map((c) => c[1])) };
}

// Aimantation : colle le module aux voisins (côte à côte, dessus, alignement du dos) si proche.
export function aimanter(projet, id, pos, seuil = 40) {
  const m = projet.modules.find((x) => x.id === id);
  const moi = genererModule(m).encombrement;
  const w = moi.largeur;
  let [x, y, z] = pos;
  let meilleurX = null, meilleurY = null, meilleurZ = null;
  const garder = (cand, val, best) => (Math.abs(cand - val) < seuil && (best === null || Math.abs(cand - val) < Math.abs(best - val)) ? cand : best);
  for (const o of projet.modules) {
    if (o.id === id) continue;
    const g = genererModule(o).encombrement;
    const ow = g.largeur, [ox, oy, oz] = o.position;
    // côte à côte, bords gauches alignés, bords droits alignés, axes alignés
    for (const c of [ox + ow / 2 + w / 2, ox - ow / 2 - w / 2, ox - ow / 2 + w / 2, ox + ow / 2 - w / 2, ox]) meilleurX = garder(c, x, meilleurX);
    // posé dessus, dessous alignés, DESSUS ALIGNÉS (hauteur), sous le voisin
    for (const c of [oy + g.hauteur, oy, oy + g.hauteur - moi.hauteur, oy - moi.hauteur]) meilleurY = garder(c, y, meilleurY);
    // façades alignées
    meilleurZ = garder(oz + g.zAvant - moi.zAvant, z, meilleurZ);
  }
  if (meilleurX !== null) x = meilleurX;
  if (meilleurY !== null) y = meilleurY;
  if (meilleurZ !== null) z = meilleurZ;
  if (Math.abs(y) < seuil) y = 0;
  const zMur = -moi.zArriere;
  if (Math.abs(z - zMur) < seuil) z = zMur;
  return [Math.round(x), Math.round(y), Math.round(z)];
}
