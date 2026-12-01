// Modèle paramétrique des caissons (bas, évier, haut, colonne).
// Tout est en millimètres. Repère LOCAL du module : x = largeur (centré), y = hauteur (bas du module = 0), z = profondeur (avant du corps = +P/2).
// Le modèle renvoie une liste de panneaux + quincailleries. 3D, plans, fiche de débit et poids se lisent tous sur cette liste.
import { article, libelle } from '../data/quincaillerie.js';

const optCat = (famille, CAT) => CAT[famille].map((a) => [a.id, libelle(a)]);

export function schemaCaisson(CAT) {
  return [
    { groupe: 'Dimensions', champs: [
      { cle: 'largeur',    label: 'Largeur',    type: 'nombre', min: 150, max: 1200, pas: 1, unite: 'mm' },
      { cle: 'hauteur',    label: 'Hauteur',    type: 'nombre', min: 200, max: 2600, pas: 1, unite: 'mm' },
      { cle: 'profondeur', label: 'Profondeur', type: 'nombre', min: 200, max: 800,  pas: 1, unite: 'mm' },
      { cle: 'ep',         label: 'Épaisseur corps', type: 'nombre', min: 8, max: 40, pas: 1, unite: 'mm' },
    ]},
    { groupe: 'Matériaux par défaut', champs: [
      { cle: 'matCorps',  label: 'Corps',   type: 'materiau' },
      { cle: 'matFacade', label: 'Façade',  type: 'materiau' },
      { cle: 'chant',     label: 'Chant',   type: 'choix', options: [['ABS1', 'ABS 1 mm'], ['ABS2', 'ABS 2 mm']] },
    ]},
    { groupe: 'Construction', champs: [
      { cle: 'fond',  label: 'Fond', type: 'choix', options: [['rainure', 'Rainuré 8 mm'], ['visse', 'Vissé 8 mm'], ['aucun', 'Sans fond']] },
      { cle: 'dessus', label: 'Dessus', type: 'choix', options: [['plein', 'Plein'], ['traverses', '2 traverses 100 mm']] },
      { cle: 'nbEtageres', label: 'Étagères', type: 'nombre', min: 0, max: 8, pas: 1, unite: '' },
      { cle: 'assemblage', label: 'Assemblage', type: 'choix', options: optCat('assemblage', CAT) },
      { cle: 'pieds', label: 'Pieds réglables', type: 'case' },
      { cle: 'hPieds', label: 'Hauteur pieds', type: 'nombre', min: 60, max: 200, pas: 1, unite: 'mm', si: 'pieds' },
      { cle: 'pied', label: 'Modèle de pied', type: 'choix', options: optCat('pied', CAT), si: 'pieds' },
      { cle: 'fixation', label: 'Fixation murale', type: 'choix', options: optCat('fixation', CAT) },
    ]},
    { groupe: 'Façade', champs: [
      { cle: 'porte', label: 'Portes', type: 'case' },
      { cle: 'nbPortes', label: 'Nombre de portes', type: 'choix', options: [['1', '1 porte'], ['2', '2 portes']], si: 'porte' },
      { cle: 'epPorte', label: 'Épaisseur porte', type: 'nombre', min: 16, max: 30, pas: 1, unite: 'mm', si: 'porte' },
      { cle: 'jeu', label: 'Jeu périphérique', type: 'nombre', min: 0, max: 5, pas: 0.5, unite: 'mm', si: 'porte' },
      { cle: 'ouverture', label: 'Charnières (1 porte)', type: 'choix', options: [['gauche', 'À gauche'], ['droite', 'À droite']], si: 'porte' },
      { cle: 'charniere', label: 'Charnière', type: 'choix', options: optCat('charniere', CAT), si: 'porte' },
      { cle: 'poignee', label: 'Poignée', type: 'choix', options: optCat('poignee', CAT), si: 'porte' },
    ]},
    { groupe: 'Plan de travail', champs: [
      { cle: 'plan', label: 'Plan de travail', type: 'case' },
      { cle: 'epPlan', label: 'Épaisseur', type: 'nombre', min: 12, max: 60, pas: 1, unite: 'mm', si: 'plan' },
      { cle: 'matPlan', label: 'Matériau', type: 'materiau', si: 'plan' },
      { cle: 'debord', label: 'Débord avant', type: 'nombre', min: 0, max: 80, pas: 1, unite: 'mm', si: 'plan' },
      { cle: 'evier', label: 'Évier encastré', type: 'case', si: 'plan' },
    ]},
  ];
}

const BASE = {
  largeur: 600, hauteur: 800, profondeur: 600, ep: 21,
  matCorps: 'agglo-blanc', matFacade: 'agglo-chene', chant: 'ABS1',
  fond: 'rainure', dessus: 'plein', nbEtageres: 1, assemblage: 'tourillon',
  pieds: false, hPieds: 100, pied: 'verin-100', fixation: 'aucune',
  porte: true, nbPortes: '1', epPorte: 21, jeu: 2, ouverture: 'gauche', charniere: 'blum-cliptop-110', poignee: 'barre-160',
  plan: false, epPlan: 38, matPlan: 'strat-chene', debord: 20, evier: false,
};

export const TYPOLOGIES = {
  'caisson-bas':    { nom: 'Caisson bas',    defauts: { ...BASE } },
  'caisson-evier':  { nom: 'Caisson évier',  defauts: { ...BASE, largeur: 800, nbPortes: '2', dessus: 'traverses', nbEtageres: 0, pieds: true, hauteur: 720, plan: true, evier: true } },
  'caisson-haut':   { nom: 'Caisson haut',   defauts: { ...BASE, hauteur: 700, profondeur: 350, nbEtageres: 2, fixation: 'rail-camar', poignee: 'tip-on' } },
  'colonne':        { nom: 'Colonne',        defauts: { ...BASE, hauteur: 2100, nbEtageres: 4, pieds: true } },
  'casier':         { nom: 'Casier ouvert',  defauts: { ...BASE, largeur: 400, hauteur: 1200, profondeur: 350, nbEtageres: 3, porte: false, fond: 'visse', matCorps: 'cp-bouleau' } },
};
export const POSE_Y = { 'caisson-haut': 1450 }; // hauteur de pose par défaut

// ---------- Panneau dessiné (contour libre extrudé depuis l'onglet Dessin)
TYPOLOGIES.libre = { nom: 'Panneau dessiné', cache: true, defauts: { nom: 'Panneau dessiné', ep: 21, materiau: 'agglo-blanc', orientation: 'face', chant: 'ABS1', contours: [[[0, 0], [600, 0], [600, 400], [0, 400]]], L: 600, H: 400 } };
export const SCHEMA_LIBRE = [
  { groupe: 'Panneau dessiné', champs: [
    { cle: 'ep', label: 'Épaisseur', type: 'nombre', min: 3, max: 80, pas: 1, unite: 'mm' },
    { cle: 'materiau', label: 'Matériau', type: 'materiau' },
    { cle: 'orientation', label: 'Orientation', type: 'choix', options: [['face', 'Debout, de face'], ['plat', 'À plat / extrudé en hauteur'], ['cote', 'Debout, de côté']] },
    { cle: 'chant', label: 'Chant périphérique', type: 'choix', options: [['', 'Aucun'], ['ABS1', 'ABS 1 mm'], ['ABS2', 'ABS 2 mm']] },
  ]},
];
function perimetre(cs) {
  return cs.reduce((s, c) => s + c.reduce((t, p, i) => t + Math.hypot(c[(i + 1) % c.length][0] - p[0], c[(i + 1) % c.length][1] - p[1]), 0), 0);
}
export function genererLibre(p, nomMeuble) {
  const { L, H, ep } = p;
  const o = p.orientation;
  const taille = o === 'plat' ? [L, ep, H] : o === 'cote' ? [ep, H, L] : [L, H, ep];
  const centre = [0, taille[1] / 2, 0];
  const ch = p.chant;
  const peri = Math.round(perimetre(p.contours));
  // Panneau cintré (bande épaissie extrudée en hauteur) : la fiche de débit donne le développé
  const cintre = p.vertical && p.cintre;
  return {
    nomMeuble, panneaux: [{
      id: 'piece', nom: p.nom || 'Panneau dessiné', categorie: 'corps', materiau: p.materiau, ep: cintre ? p.cintre.ep : ep,
      longueur: cintre ? p.cintre.developpe : L, largeur: cintre ? ep : H, fil: !!cintre, chants: { L1: ch, L2: ch, l1: ch, l2: ch },
      usinages: cintre ? [`Panneau cintré : développé ${p.cintre.developpe} mm, hauteur ${ep} mm (encombrement ${L} × ${H})`]
        : [`Contour dessiné : découpe CN (${p.contours.length} contour${p.contours.length > 1 ? 's' : ''}, périmètre ${peri} mm)`],
      taille, centre, axeFil: o === 'cote' ? 'z' : 'x', eclate: [0, 0, 1],
      forme: { contours: p.contours, L, H, orientation: o, profondeur: ep },
    }],
    quinc: [], objets3d: [], yEtageres: [],
    encombrement: { largeur: taille[0], hauteur: taille[1], profondeur: taille[2], y0: 0, zArriere: -taille[2] / 2, zAvant: taille[2] / 2 },
  };
}

// Cotes de construction de l'entreprise (modifiables dans l'onglet Standards)
export const CONSTRUCTION = { rainureRetrait: 16, rainureProf: 10, epFond: 8, retraitEtagere: 20, margeCharniere: 100, jeuPorteCorps: 2, embase: 37 };
const RAINURE = { get retrait() { return CONSTRUCTION.rainureRetrait; }, get prof() { return CONSTRUCTION.rainureProf; }, get ep() { return CONSTRUCTION.epFond; } };
const EP_FOND_REF = () => CONSTRUCTION.epFond;

export function genererCaisson(p, nomMeuble) {
  const W = p.largeur, H = p.hauteur, P = p.profondeur, e = p.ep;
  const y0 = p.pieds ? p.hPieds : 0;
  const ch = p.chant;
  const panneaux = [], quinc = [], objets3d = [];
  const ajouterQ = (a, qte, extra = '') => qte > 0 && quinc.push({ ref: libelle(a) + extra, marque: a.marque, refFab: a.ref || '', qte, poids: a.poids });
  const ass = article('assemblage', p.assemblage);
  const nbParJoint = ass.parJoint(P);
  const charn = article('charniere', p.charniere);
  const poig = article('poignee', p.poignee);
  const fixa = article('fixation', p.fixation);

  const usinagesCote = (cote) => {
    const u = [];
    if (p.fond === 'rainure') u.push(`Rainure fond ${RAINURE.ep}×${RAINURE.prof} à ${RAINURE.retrait} du dos`);
    if (p.nbEtageres > 0) u.push('Taquets Ø5 système 32');
    if (p.porte && (p.nbPortes === '2' || p.ouverture === cote)) u.push(`Embases charnières (${CONSTRUCTION.embase} du chant avant)`);
    u.push(ass.usinage);
    return u;
  };

  // Côtés
  for (const [cote, sx] of [['gauche', -1], ['droite', 1]]) {
    panneaux.push({
      id: 'cote-' + cote, nom: `Côté ${cote === 'gauche' ? 'G' : 'D'}`, categorie: 'corps', materiau: p.matCorps, ep: e,
      longueur: H, largeur: P, fil: true, chants: { L1: ch, L2: '', l1: '', l2: '' },
      usinages: usinagesCote(cote),
      taille: [e, H, P], centre: [sx * (W / 2 - e / 2), y0 + H / 2, 0], axeFil: 'y', eclate: [sx, 0, 0],
    });
  }
  const Li = W - 2 * e;
  const usHB = () => [...(p.fond === 'rainure' ? [`Rainure fond ${RAINURE.ep}×${RAINURE.prof}`] : []), ass.usinage];
  panneaux.push({
    id: 'dessous', nom: 'Dessous', categorie: 'corps', materiau: p.matCorps, ep: e,
    longueur: Li, largeur: P, fil: false, chants: { L1: ch, L2: '', l1: '', l2: '' }, usinages: usHB(),
    taille: [Li, e, P], centre: [0, y0 + e / 2, 0], axeFil: 'x', eclate: [0, -1, 0],
  });
  if (p.dessus === 'plein') {
    panneaux.push({
      id: 'dessus', nom: 'Dessus', categorie: 'corps', materiau: p.matCorps, ep: e,
      longueur: Li, largeur: P, fil: false, chants: { L1: ch, L2: '', l1: '', l2: '' }, usinages: usHB(),
      taille: [Li, e, P], centre: [0, y0 + H - e / 2, 0], axeFil: 'x', eclate: [0, 1, 0],
    });
  } else {
    const lt = 100;
    panneaux.push({
      id: 'traverse-av', nom: 'Traverse avant', categorie: 'corps', materiau: p.matCorps, ep: e,
      longueur: Li, largeur: lt, fil: false, chants: { L1: ch, L2: '', l1: '', l2: '' }, usinages: [ass.usinage],
      taille: [Li, e, lt], centre: [0, y0 + H - e / 2, P / 2 - lt / 2], axeFil: 'x', eclate: [0, 1, 0.3],
    });
    panneaux.push({
      id: 'traverse-ar', nom: 'Traverse arrière', categorie: 'corps', materiau: p.matCorps, ep: e,
      longueur: Li, largeur: lt, fil: false, chants: { L1: '', L2: '', l1: '', l2: '' }, usinages: [ass.usinage],
      taille: [Li, e, lt], centre: [0, y0 + H - e / 2, -P / 2 + lt / 2 + (p.fond === 'rainure' ? RAINURE.retrait + RAINURE.ep : 0)],
      axeFil: 'x', eclate: [0, 1, -0.3],
    });
  }

  // Organes d'assemblage (visibles en vue éclatée) : 4 joints côtés / dessus-dessous
  const formeAss = ass.forme;
  for (const sx of [-1, 1]) for (const yj of [y0 + e / 2, y0 + H - e / 2]) {
    for (let k = 0; k < nbParJoint; k++) {
      const z = -P / 2 + 50 + (k * (P - 100)) / Math.max(1, nbParJoint - 1);
      objets3d.push({ type: formeAss, article: ass.id, categorie: 'quincaillerie', position: [sx * (W / 2 - e), yj, z], sens: sx, eclate: [sx * 0.5, yj > y0 + H / 2 ? 0.5 : -0.5, 0] });
    }
  }
  ajouterQ(ass, 4 * nbParJoint);

  // Fond
  if (p.fond === 'rainure') {
    const lf = W - 2 * e + 2 * (RAINURE.prof - 1), hf = H - 2 * e + 2 * (RAINURE.prof - 1);
    panneaux.push({
      id: 'fond', nom: 'Fond', categorie: 'fond', materiau: 'hdf-blanc', ep: EP_FOND_REF(),
      longueur: hf, largeur: lf, fil: false, chants: { L1: '', L2: '', l1: '', l2: '' }, usinages: [],
      taille: [lf, hf, EP_FOND_REF()], centre: [0, y0 + H / 2, -P / 2 + RAINURE.retrait + EP_FOND_REF() / 2], axeFil: 'y', eclate: [0, 0, -1.4],
    });
  } else if (p.fond === 'visse') {
    panneaux.push({
      id: 'fond', nom: 'Fond', categorie: 'fond', materiau: 'hdf-blanc', ep: EP_FOND_REF(),
      longueur: H, largeur: W, fil: false, chants: { L1: '', L2: '', l1: '', l2: '' }, usinages: ['Vissage périphérique'],
      taille: [W, H, EP_FOND_REF()], centre: [0, y0 + H / 2, -P / 2 - EP_FOND_REF() / 2], axeFil: 'y', eclate: [0, 0, -1.4],
    });
  }

  // Étagères
  const retraitAr = p.fond === 'rainure' ? RAINURE.retrait + EP_FOND_REF() : 0;
  const retraitAv = CONSTRUCTION.retraitEtagere;
  const Pe = P - retraitAr - retraitAv, Le = Li - 2, hInt = H - 2 * e;
  const yEtageres = [];
  for (let i = 0; i < p.nbEtageres; i++) {
    const y = y0 + e + (hInt * (i + 1)) / (p.nbEtageres + 1);
    yEtageres.push(y);
    panneaux.push({
      id: 'etagere-' + i, nom: 'Étagère', categorie: 'corps', materiau: p.matCorps, ep: e,
      longueur: Le, largeur: Pe, fil: false, chants: { L1: ch, L2: '', l1: '', l2: '' }, usinages: [],
      taille: [Le, e, Pe], centre: [0, y, (retraitAr - retraitAv) / 2], axeFil: 'x', eclate: [0, 0, 0.9],
    });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      objets3d.push({ type: 'taquet', categorie: 'quincaillerie', position: [sx * (Le / 2 - 6), y - e / 2 - 3, (retraitAr - retraitAv) / 2 + sz * (Pe / 2 - 40)], eclate: [0, 0, 0.9] });
    }
  }
  if (p.nbEtageres > 0) quinc.push({ ref: 'Taquet d’étagère Ø5', marque: '—', refFab: '', qte: 4 * p.nbEtageres, poids: 0.002 });

  // Portes (recouvrement total)
  let profAvant = P / 2;
  if (p.porte) {
    const ep = p.epPorte, j = p.jeu;
    const n = p.nbPortes === '2' ? 2 : 1;
    const Hp = H - 2 * j;
    const Lp = n === 1 ? W - 2 * j : W / 2 - 1.5 * j;
    const zP = P / 2 + CONSTRUCTION.jeuPorteCorps + ep / 2;
    profAvant = P / 2 + CONSTRUCTION.jeuPorteCorps + ep;
    const nbCh = Hp <= 900 ? 2 : Hp <= 1600 ? 3 : Hp <= 2000 ? 4 : 5;
    for (let k = 0; k < n; k++) {
      const sens = n === 1 ? (p.ouverture === 'gauche' ? -1 : 1) : (k === 0 ? -1 : 1); // côté charnières
      const xc = n === 1 ? 0 : sens * (W / 4 - j / 4);
      const usP = [`${nbCh}× Ø35 prof. 13 (charnières)`];
      if (poig.forme === 'barre') usP.push(`Poignée 2× Ø5 entraxe ${poig.entraxe}`);
      if (poig.forme === 'bouton') usP.push('Bouton 1× Ø5');
      panneaux.push({
        id: 'porte-' + k, nom: n === 1 ? 'Porte' : `Porte ${sens < 0 ? 'G' : 'D'}`, categorie: 'facade', materiau: p.matFacade, ep,
        longueur: Hp, largeur: Lp, fil: true, chants: { L1: ch, L2: ch, l1: ch, l2: ch }, usinages: usP,
        taille: [Lp, Hp, ep], centre: [xc, y0 + H / 2, zP], axeFil: 'y', eclate: [0, 0, 1.6],
      });
      const xCup = xc + sens * (Lp / 2 - 21.5);
      for (let i = 0; i < nbCh; i++) {
        const y = y0 + j + CONSTRUCTION.margeCharniere + (i * (Hp - 2 * CONSTRUCTION.margeCharniere)) / (nbCh - 1);
        objets3d.push({ type: 'charniere', article: charn.id, categorie: 'quincaillerie', position: [xCup, y, zP - ep / 2], sens, cote: sens * (W / 2 - e), zCorps: P / 2, eclate: [0, 0, 1.6] });
      }
      if (poig.forme !== 'aucune') {
        const xP = xc - sens * (Lp / 2 - 40);
        const haut = p.__typo === 'caisson-haut';
        const yP = haut ? y0 + j + 60 + (poig.entraxe || 0) / 2 : y0 + H - j - 60 - (poig.entraxe || 0) / 2;
        objets3d.push({ type: poig.forme === 'barre' ? 'poignee-barre' : 'poignee-bouton', article: poig.id, entraxe: poig.entraxe, categorie: 'quincaillerie', position: [xP, yP, zP + ep / 2], eclate: [0, 0, 1.6] });
      }
    }
    ajouterQ(charn, n * nbCh);
    quinc.push({ ref: charn.embase, marque: charn.marque, refFab: '', qte: n * nbCh, poids: 0.03 });
    ajouterQ(poig, n);
  }

  // Plan de travail + évier
  let hTotal = H + y0;
  if (p.plan) {
    const zAr = -P / 2, zAv = profAvant + p.debord;
    const Pp = zAv - zAr;
    panneaux.push({
      id: 'plan', nom: 'Plan de travail', categorie: 'plan', materiau: p.matPlan, ep: p.epPlan,
      longueur: W, largeur: Pp, fil: false, chants: { L1: 'ABS2', L2: '', l1: '', l2: '' },
      usinages: p.evier ? [`Découpe évier ${Math.min(W - 160, 560)}×${Math.min(Pp - 160, 420)}`, 'Joint silicone'] : [],
      taille: [W, p.epPlan, Pp], centre: [0, y0 + H + p.epPlan / 2, (zAr + zAv) / 2], axeFil: 'x', eclate: [0, 1.4, 0],
    });
    if (p.evier) {
      objets3d.push({ type: 'evier', categorie: 'quincaillerie', position: [0, y0 + H + p.epPlan, (zAr + zAv) / 2 + 10],
        lc: Math.min(W - 120, 600), pc: Math.min(Pp - 120, 460), eclate: [0, 1.4, 0] });
      quinc.push({ ref: `Évier inox à encastrer ${Math.min(W - 120, 600)}×${Math.min(Pp - 120, 460)} + mitigeur`, marque: '—', refFab: '', qte: 1, poids: 6 });
    }
    hTotal += p.epPlan;
  }

  // Pieds
  if (p.pieds) {
    const pied = article('pied', p.pied);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      objets3d.push({ type: pied.forme, article: pied.id, categorie: 'quincaillerie', position: [sx * (W / 2 - 50), 0, sz * (P / 2 - 50)], hauteur: p.hPieds, eclate: [0, -1, 0] });
    }
    ajouterQ(pied, 4, ` ${p.hPieds} mm`);
  }

  // Fixation murale (rail de suspension)
  if (fixa.forme === 'rail') {
    objets3d.push({ type: 'rail', article: fixa.id, categorie: 'quincaillerie', position: [0, y0 + H - 40, -P / 2 - 6], longueur: W, eclate: [0, 0, -2] });
    for (const sx of [-1, 1]) objets3d.push({ type: 'ferrure', categorie: 'quincaillerie', position: [sx * (W / 2 - e - 25), y0 + H - e - 40, -P / 2 + 30], eclate: [0, 0, -1] });
    ajouterQ(fixa, 1, ` (rail ${W} mm)`);
  }

  const profTotale = (p.plan ? profAvant + p.debord : profAvant) + P / 2 + (p.fond === 'visse' ? EP_FOND_REF() : 0);
  return {
    nomMeuble, panneaux, quinc, objets3d, yEtageres,
    encombrement: { largeur: W, hauteur: hTotal, profondeur: profTotale, y0, zArriere: -P / 2 - (p.fond === 'visse' ? EP_FOND_REF() : 0), zAvant: p.plan ? profAvant + p.debord : profAvant },
  };
}
