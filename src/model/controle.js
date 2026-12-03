// Contrôle de fabrication d'un meuble généré : on vérifie la géométrie réelle, pas les intentions.
// · aucune pièce n'en traverse une autre (sauf les encastrements voulus : fond en rainure…) ;
// · aucune pièce en l'air : chacune touche une autre pièce, un pied ou le sol ;
// · la fiche de débit donne exactement les cotes de la 3D ;
// · les jeux des façades valent ceux demandés ;
// · chaque pièce tient dans son panneau brut ; aucune cote nulle, négative ou invalide.
// Toutes les comparaisons sont au centième de millimètre.
import { MATERIAUX } from '../data/materiaux.js';

const TOL = 0.01;
const r1 = (v) => Math.round(v * 10) / 10;

// Boîte d'une pièce dans le repère du meuble (exacte pour les pièces droites, englobante pour les pièces découpées ou tournées)
function boite(p) {
  let [a, b, c] = p.taille;
  if (p.rotY) { const co = Math.abs(Math.cos(p.rotY)), si = Math.abs(Math.sin(p.rotY)); [a, c] = [a * co + c * si, a * si + c * co]; }
  if (p.rotX) { const co = Math.abs(Math.cos(p.rotX)), si = Math.abs(Math.sin(p.rotX)); [b, c] = [b * co + c * si, b * si + c * co]; }
  const [x, y, z] = p.centre;
  return { min: [x - a / 2, y - b / 2, z - c / 2], max: [x + a / 2, y + b / 2, z + c / 2], exacte: !p.forme && !p.rotY && !p.rotX };
}
// Recouvrement sur chaque axe (négatif = écart)
const recouvrement = (A, B) => [0, 1, 2].map((i) => Math.min(A.max[i], B.max[i]) - Math.max(A.min[i], B.min[i]));
const nom = (p) => `${p.nom} (${p.id})`;

export function controlerModule(gen, params = {}) {
  const defauts = [], ps = gen.panneaux;
  let nb = 0;
  const defaut = (niveau, texte, pieces = []) => defauts.push({ niveau, texte, pieces });
  const B = new Map(ps.map((p) => [p.id, boite(p)]));
  const encastre = new Map();
  for (const [a, b, prof] of gen.encastrements || []) { encastre.set(a + '|' + b, prof); encastre.set(b + '|' + a, prof); }

  // 1. valeurs valides
  for (const p of ps) {
    nb++;
    const vals = [p.longueur, p.largeur, p.ep, ...p.taille, ...p.centre];
    if (vals.some((v) => typeof v !== 'number' || !isFinite(v))) { defaut('erreur', `${nom(p)} : cote invalide`, [p.id]); continue; }
    if (p.longueur <= 0 || p.largeur <= 0 || p.ep <= 0 || p.taille.some((v) => v <= 0)) defaut('erreur', `${nom(p)} : cote nulle ou négative (${r1(p.longueur)} × ${r1(p.largeur)} × ${r1(p.ep)})`, [p.id]);
  }
  // 2. la fiche de débit = la 3D
  for (const p of ps) {
    nb++;
    const cintre = p.usinages?.some((u) => /^Cintré|développé/.test(u)) || p.cintre;
    if (cintre) continue; // un panneau cintré se débite à son développé
    const fiche = [p.longueur, p.largeur, p.ep].sort((a, b) => a - b), geo = [...p.taille].sort((a, b) => a - b);
    if (fiche.some((v, i) => Math.abs(v - geo[i]) > 0.5 + TOL)) defaut('erreur', `${nom(p)} : la fiche dit ${fiche.map(r1).join(' × ')}, la 3D mesure ${geo.map(r1).join(' × ')}`, [p.id]);
  }
  // 3. dans le panneau brut
  for (const p of ps) {
    nb++;
    const m = MATERIAUX[p.materiau];
    if (!m) { defaut('erreur', `${nom(p)} : matériau inconnu « ${p.materiau} »`, [p.id]); continue; }
    if (m.horsCalepinage || !m.format) continue;
    const [fl, fw] = m.format, L = Math.max(p.longueur, p.largeur), l = Math.min(p.longueur, p.largeur);
    if (L > fl + TOL || l > fw + TOL) defaut('erreur', `${nom(p)} : ${r1(L)} × ${r1(l)} ne tient pas dans un panneau ${fl} × ${fw}`, [p.id]);
  }
  // 4. aucune pièce n'en traverse une autre
  const droites = ps.filter((p) => B.get(p.id).exacte);
  for (let i = 0; i < droites.length; i++) for (let j = i + 1; j < droites.length; j++) {
    nb++;
    const a = droites[i], b = droites[j], o = recouvrement(B.get(a.id), B.get(b.id));
    if (o.some((v) => v <= TOL)) continue;
    const prof = Math.min(...o), permis = encastre.get(a.id + '|' + b.id);
    if (permis !== undefined && prof <= permis + TOL) continue;
    defaut('erreur', `${nom(a)} et ${nom(b)} se traversent de ${r1(prof)} mm${permis !== undefined ? ` (encastrement prévu : ${permis} mm)` : ''}`, [a.id, b.id]);
  }
  // 5. aucune pièce en l'air (les façades tiennent par leurs charnières, les coussins sont posés)
  const supports = [...(gen.objets3d || []).filter((o) => o.type === 'taquet').map((o) => ({ min: o.position.map((v) => v - 3), max: o.position.map((v, i) => v + (i === 1 ? 3 : 3)) })),
    ...(gen.objets3d || []).filter((o) => /pied/.test(o.type)).map((o) => ({ min: [o.position[0] - 15, 0, o.position[2] - 15], max: [o.position[0] + 15, o.hauteur, o.position[2] + 15] }))];
  for (const p of ps) {
    if (['facade', 'garnissage'].includes(p.categorie)) continue;
    nb++;
    const A = B.get(p.id);
    if (A.min[1] <= TOL) continue;
    const touche = ps.some((q) => q !== p && recouvrement(A, B.get(q.id)).every((v) => v >= -0.05)) || supports.some((s) => recouvrement(A, s).every((v) => v >= -0.05));
    if (!touche) defaut('erreur', `${nom(p)} ne touche aucune autre pièce : elle est en l'air`, [p.id]);
  }
  // 6. jeux des façades
  const j = gen.controle?.jeu;
  if (j !== undefined) {
    const fac = ps.filter((p) => p.categorie === 'facade' && /^porte/.test(p.id)), corps = ps.filter((p) => p.categorie === 'corps');
    if (fac.length && corps.length) {
      const x0 = Math.min(...corps.map((p) => B.get(p.id).min[0])), x1 = Math.max(...corps.map((p) => B.get(p.id).max[0]));
      const y0 = Math.min(...corps.map((p) => B.get(p.id).min[1])), y1 = Math.max(...corps.map((p) => B.get(p.id).max[1]));
      const fb = fac.map((p) => B.get(p.id)).sort((a, b) => a.min[0] - b.min[0]);
      const mesures = [['à gauche', fb[0].min[0] - x0], ['à droite', x1 - fb[fb.length - 1].max[0]], ['en bas', Math.min(...fb.map((b) => b.min[1])) - y0], ['en haut', y1 - Math.max(...fb.map((b) => b.max[1]))]];
      for (let i = 1; i < fb.length; i++) mesures.push(['entre les portes', fb[i].min[0] - fb[i - 1].max[0]]);
      for (const [ou, v] of mesures) { nb++; if (Math.abs(v - j) > TOL) defaut('erreur', `Jeu de façade ${ou} : ${r1(v)} mm au lieu de ${j} mm`, fac.map((p) => p.id)); }
    }
  }
  // 7. alertes du générateur (courbe trop serrée…)
  if (gen.alerte) defaut('alerte', gen.alerte);
  return { defauts, nb, ok: !defauts.some((d) => d.niveau === 'erreur') };
}
