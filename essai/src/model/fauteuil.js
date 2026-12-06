// Fauteuil à cadre bois (type lounge scandinave) : chaque côté est une boucle pied avant → accoudoir → pied arrière,
// en trois pièces de massif découpées en CN ; traverses entre les côtés ; coussins d'assise et de dossier garnis.
// Repère local : x = largeur, y = hauteur, z = profondeur (l'avant du fauteuil est du côté +z).
import { TYPOLOGIES, SCHEMAS } from './caisson.js';
import { decalerOuvert, arrondirSommet, aire } from '../cad/geometrie.js';

TYPOLOGIES.fauteuil = { nom: 'Fauteuil lounge', defauts: {
  largeur: 720, profondeur: 760, hauteur: 780, hAccoudoir: 600, hAssise: 450, epAssise: 160, epDossier: 130, inclinaison: 14,
  section: 40, epBois: 38, rayonCoude: 70, fruitAvant: 20, fruitArriere: 120, retraitDossier: 130, matBois: 'chene-massif', matGarni: 'garni-velours-rouille' } };
const n = (cle, label, min, max, unite = 'mm') => ({ cle, label, type: 'nombre', min, max, pas: 1, unite });
SCHEMAS.fauteuil = [
  { groupe: 'Dimensions', champs: [n('largeur', 'Largeur', 500, 1200), n('profondeur', 'Profondeur', 500, 1100), n('hauteur', 'Hauteur hors tout', 600, 1200), n('hAccoudoir', 'Hauteur des accoudoirs', 450, 800), n('hAssise', 'Hauteur d’assise', 300, 550)] },
  { groupe: 'Cadre bois', champs: [n('section', 'Largeur des montants (vue de côté)', 25, 80), n('epBois', 'Épaisseur des montants', 25, 80), n('rayonCoude', 'Rayon des coudes', 0, 200),
    n('fruitAvant', 'Fruit du pied avant', -60, 100), n('fruitArriere', 'Fruit du pied arrière', 0, 250), n('retraitDossier', 'Recul du coude arrière', 40, 300), { cle: 'matBois', label: 'Bois', type: 'materiau' }] },
  { groupe: 'Garnissage', champs: [n('epAssise', 'Épaisseur du coussin d’assise', 60, 220), n('epDossier', 'Épaisseur du coussin de dossier', 60, 200), n('inclinaison', 'Inclinaison du dossier', 0, 30, '°'),
    { cle: 'matGarni', label: 'Tissu', type: 'choix', options: [['garni-velours-rouille', 'Velours côtelé rouille'], ['garni-boucle-ecru', 'Bouclette écrue'], ['garni-lin-gris', 'Lin gris']] }] },
];

export function genererFauteuil(p, nomMeuble) {
  const W = p.largeur, D = p.profondeur, s = p.section, e = p.epBois, r = Math.round, rad = (p.inclinaison * Math.PI) / 180;
  const panneaux = [], vide = { L1: '', L2: '', l1: '', l2: '' };
  // Ligne médiane d'un côté, vue de côté : u vers l'arrière depuis l'avant du fauteuil, v vers le haut
  const yb = p.hAccoudoir - s / 2, uA = s / 2 + p.fruitAvant, uB = D - s / 2 - p.retraitDossier;
  let ligne = [[s / 2, -s], [uA, yb], [uB, yb], [D - s / 2, -s]];
  const rc = Math.max(0, Math.min(p.rayonCoude, (uB - uA) / 2 - 5, yb - 80));
  let nb = 0;
  if (rc > 1) { const a = arrondirSommet(ligne, 2, rc, false), n0 = a.length; ligne = arrondirSommet(a, 1, rc, false); nb = ligne.length - n0; }
  // coupes : fin du pied avant = début du coude avant ; début du pied arrière = fin du coude arrière
  const i1 = 1, i2 = rc > 1 ? ligne.length - 2 : 2;
  const morceaux = [['pied-av', 'Pied avant', ligne.slice(0, i1 + 1)], ['accoudoir', 'Accoudoir', ligne.slice(i1, i2 + 1)], ['pied-ar', 'Pied arrière', ligne.slice(i2)]];
  const centreLeg = (seg, v) => { for (let i = 0; i < seg.length - 1; i++) { const [a, b] = [seg[i], seg[i + 1]]; if ((a[1] - v) * (b[1] - v) <= 0) return a[0] + ((b[0] - a[0]) * (v - a[1])) / (b[1] - a[1] || 1); } return seg[0][0]; };
  for (const [sx, cote] of [[-1, 'G'], [1, 'D']]) {
    for (const [id, nom, seg] of morceaux) {
      // contour à ±s/2 de la ligne, pieds coupés à plat au sol
      let c = [...decalerOuvert(seg, s / 2), ...decalerOuvert(seg, -s / 2).reverse()].map(([u, v]) => [u, Math.max(0, v)]);
      if (aire(c) < 0) c.reverse();
      const u0 = Math.min(...c.map((q) => q[0])), v0 = Math.min(...c.map((q) => q[1])), L = Math.max(...c.map((q) => q[0])) - u0, H = Math.max(...c.map((q) => q[1])) - v0;
      panneaux.push({
        id: `${id}-${cote}`, nom: `${nom} ${cote}`, categorie: 'corps', materiau: p.matBois, ep: e, longueur: r(Math.max(L, H)), largeur: r(Math.min(L, H)), fil: true, chants: vide, aire: Math.abs(aire(c)),
        usinages: [id === 'accoudoir' ? `Découpe CN, coudes R ${r(rc + s / 2)} ext. / R ${r(Math.max(0, rc - s / 2))} int., arêtes arrondies R6` : 'Découpe CN, arêtes arrondies R6', 'Assemblage Domino aux coudes'],
        taille: [e, H, L], centre: [sx * (W / 2 - e / 2), v0 + H / 2, D / 2 - u0 - L / 2], axeFil: H > L ? 'y' : 'z', eclate: [sx * 0.8, 0, 0],
        forme: { contours: [c.map(([u, v]) => [u - u0, v - v0])], L, H, orientation: 'cote', profondeur: e, arrondi: 6 },
      });
    }
  }
  // Traverses (massif) : sous l'assise et en haut du dossier
  const Li = W - 2 * e, hT = 70, eT = 25;
  // le coussin d'assise laisse toujours 60 mm sous la traverse : sinon il est aminci
  const epA = Math.max(40, Math.min(p.epAssise, p.hAssise - 10 - hT - 60)), yT = Math.max(hT / 2 + 60, p.hAssise - epA - 10 - hT / 2);
  const uAv = centreLeg(ligne, yT), uAr = centreLeg([...ligne].reverse(), yT), yD = Math.max(yb - 140, yT + hT + 20), uD = centreLeg([...ligne].reverse(), yD);
  const traverse = (id, nom, L, centre, taille, axe, ecl) => panneaux.push({ id, nom, categorie: 'corps', materiau: p.matBois, ep: eT, longueur: r(L), largeur: hT, fil: true, chants: vide, usinages: ['2 Domino 8×40 à chaque bout'], taille, centre, axeFil: axe, eclate: ecl });
  traverse('trav-av', 'Traverse avant', Li, [0, yT, D / 2 - uAv], [Li, hT, eT], 'x', [0, -0.3, 0.6]);
  traverse('trav-ar', 'Traverse arrière', Li, [0, yT, D / 2 - uAr], [Li, hT, eT], 'x', [0, -0.3, -0.6]);
  traverse('trav-dos', 'Traverse de dossier', Li, [0, yD, D / 2 - uD], [Li, hT, eT], 'x', [0, 0.3, -0.8]);
  for (const [sx, cote] of [[-1, 'G'], [1, 'D']]) {
    const L = uAr - uAv - s;
    panneaux.push({ id: `trav-lat-${cote}`, nom: `Traverse latérale ${cote}`, categorie: 'corps', materiau: p.matBois, ep: eT, longueur: r(L), largeur: hT, fil: true, chants: vide, usinages: ['2 Domino 8×40 à chaque bout'],
      taille: [eT, hT, L], centre: [sx * (W / 2 - e / 2), yT, D / 2 - (uAv + uAr) / 2], axeFil: 'z', eclate: [sx * 0.8, -0.2, 0] });
  }
  // Coussins : le dossier s'appuie sur sa traverse, l'assise va jusqu'au dossier
  const Wc = Li - 16, yB = p.hAssise - epA * 0.45, hDos = Math.max(150, (p.hauteur - yB) / Math.cos(rad) - p.epDossier * Math.sin(rad));
  const arriere = uD - eT / 2 - (yD - yB) * Math.tan(rad); // bas du dos du coussin
  const ax = [-Math.sin(rad), Math.cos(rad)], av = [-Math.cos(rad), -Math.sin(rad)].map((v) => -v); // axe (vers le haut et l'arrière), normale vers l'avant
  const cD = [arriere + 0 - av[0] * 0 - (p.epDossier / 2) * Math.cos(rad) + (hDos / 2) * Math.sin(rad), yB + (hDos / 2) * Math.cos(rad) + (p.epDossier / 2) * Math.sin(rad)];
  // l'assise va jusqu'à la face avant du dossier (les coussins se touchent)
  const yS = p.hAssise - epA / 2, prof = Math.max(150, arriere + (yS - yB) * Math.tan(rad) - p.epDossier / Math.cos(rad) + 15 - s / 2);
  const tissu = (a, b, c) => ((2 * (a * b + a * c + b * c)) / 1e6) * 1.15;
  const coussin = (id, nom, L, l, ep, centre, rotX, ecl) => panneaux.push({
    id, nom, categorie: 'garnissage', materiau: p.matGarni, ep: r(ep), longueur: r(L), largeur: r(l), fil: false, chants: vide, rayon: Math.min(55, ep / 2.4),
    usinages: [`Mousse HR35 ${r(L)} × ${r(l)} × ${r(ep)} + ouate, housse zippée : ≈ ${tissu(L, l, ep).toFixed(2).replace('.', ',')} m² de tissu`],
    taille: [L, ep, l], centre, rotX, axeFil: 'x', eclate: ecl,
  });
  coussin('assise', 'Coussin d’assise', Wc, prof, epA, [0, p.hAssise - epA / 2, D / 2 - s / 2 - prof / 2], 0, [0, 1, 0.3]);
  const hautDossier = yB + hDos * Math.cos(rad) + p.epDossier * Math.sin(rad);
  panneaux.push({ ...panneaux[panneaux.length - 1], id: 'dossier', nom: 'Coussin de dossier', ep: r(p.epDossier), longueur: r(Wc), largeur: r(hDos), rayon: Math.min(55, p.epDossier / 2.4),
    usinages: [`Mousse HR30 ${r(Wc)} × ${r(hDos)} × ${r(p.epDossier)} + ouate, housse zippée : ≈ ${tissu(Wc, hDos, p.epDossier).toFixed(2).replace('.', ',')} m² de tissu`],
    taille: [Wc, hDos, p.epDossier], centre: [0, cD[1], D / 2 - cD[0]], rotX: -rad, eclate: [0, 0.6, -1] });
  void ax;
  const zArr = Math.min(-D / 2, D / 2 - (cD[0] + (p.epDossier / 2) * Math.cos(rad) + (hDos / 2) * Math.sin(rad)));
  const alerte = yD + hT / 2 > yb - s / 2 ? 'Assise trop haute pour ces accoudoirs : la traverse de dossier ne trouve plus sa place.' : p.hAssise > p.hAccoudoir - 80 ? 'L’assise est presque à la hauteur des accoudoirs.' : '';
  return {
    nomMeuble, panneaux, objets3d: [], yEtageres: [], alerte: alerte || (epA < p.epAssise ? `Coussin d’assise ramené à ${r(epA)} mm pour laisser passer la traverse.` : ''),
    encastrements: [['assise', 'dossier', 30]], // deux coussins qui se touchent s'écrasent l'un contre l'autre
    quinc: [{ ref: 'Sangles élastiques 50 mm', marque: '—', refFab: '', qte: Math.max(3, Math.round(Wc / 110)), poids: 0.05 },
      { ref: 'Domino 8×40 (traverses)', marque: 'Festool', refFab: '', qte: 20, poids: 0.004 }, { ref: 'Domino 10×50 (coudes)', marque: 'Festool', refFab: '', qte: 8, poids: 0.006 },
      { ref: 'Patin feutre Ø25', marque: '—', refFab: '', qte: 4, poids: 0.002 }],
    encombrement: { largeur: W, hauteur: Math.max(p.hAccoudoir, hautDossier), profondeur: D / 2 - zArr, y0: 0, zArriere: zArr, zAvant: D / 2 },
  };
}
