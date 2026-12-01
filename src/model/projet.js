// Projet = une composition de modules (caissons) positionnés dans la pièce, avec réglages par pièce.
import { TYPOLOGIES, POSE_Y, genererCaisson, genererLibre, genererPlanTravail, genererPanneau } from './caisson.js';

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
  return p;
}

export function genererModule(m) {
  const t = TYPOLOGIES[m.typo];
  const res = m.typo === 'libre' ? genererLibre(m.params, `${m.id} · ${m.params.nom || t.nom}`)
    : m.typo === 'plan-travail' ? genererPlanTravail(m.params, `${m.id} · Plan de travail ${m.params.largeur}`)
    : m.typo === 'panneau' ? genererPanneau(m.params, `${m.id} · ${m.params.nom} ${m.params.hauteur}`)
    : genererCaisson({ ...m.params, __typo: m.typo }, `${m.id} · ${t.nom} ${m.params.largeur}`);
  res.panneaux = res.panneaux.map((p) => appliquerSurcharges(p, m.surcharges[p.id]));
  if (m.typo === 'libre') Object.assign(m.params, { largeur: res.encombrement.largeur, hauteur: res.encombrement.hauteur, profondeur: res.encombrement.profondeur });
  return res;
}

// Tous les panneaux et objets du projet, en coordonnées « pièce » (mm).
export function aplatir(projet) {
  const panneaux = [], objets = [], quinc = [], modules = [];
  for (const m of projet.modules) {
    const g = genererModule(m);
    const [ox, oy, oz] = m.position;
    modules.push({ module: m, gen: g });
    // rotation du meuble autour de la verticale (degrés, sens trigonométrique vu de dessus)
    const a = ((m.rotation || 0) * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
    const tourne = ([x, y, z]) => [x * ca + z * sa + ox, y + oy, -x * sa + z * ca + oz];
    const quart = Math.abs(Math.round((m.rotation || 0) / 90)) % 2 === 1;
    const taille = (t) => (quart ? [t[2], t[1], t[0]] : t);
    for (const p of g.panneaux) panneaux.push({ ...p, moduleId: m.id, meuble: g.nomMeuble, monde: tourne(p.centre), taille: taille(p.taille), tailleLocale: p.taille });
    for (const o of g.objets3d) objets.push({ ...o, moduleId: m.id, monde: tourne(o.position) });
    for (const q of g.quinc) quinc.push({ ...q, moduleId: m.id });
  }
  return { panneaux, objets, quinc, modules };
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
