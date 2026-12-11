// Non-régression : des projets de référence sont générés, puis leur fiche de débit, quincaillerie, poids,
// contrôle de fabrication et calepinage sont comparés au 1/100 mm à ceux enregistrés dans references.json.
// Ouvrir tests/non-regression.html (servi en http, par ex. sur GitHub Pages). Sans Node, sans Internet.
import { nouveauProjet, ajouterModule, aplatir, suivreTraces, genererModule } from '../src/model/projet.js';
import { ficheDeDebit, nomenclatureQuinc, totaux } from '../src/model/debit.js';
import { controlerModule } from '../src/model/controle.js';
import { REGLAGES_DEFAUT, piecesACalepiner, calepiner } from '../src/model/calepinage.js';

const r2 = (v) => (typeof v === 'number' ? (Number.isFinite(v) ? Math.round(v * 100) / 100 : 'NON NUMÉRIQUE') : v);

// ---------- Projets de référence (construits par code : ils ne dépendent d'aucun fichier)
function cuisine() {
  const p = nouveauProjet();
  for (const t of ['caisson-bas', 'caisson-evier', 'caisson-bas', 'colonne', 'caisson-haut', 'caisson-haut', 'casier', 'plan-travail']) ajouterModule(p, t);
  const m = p.modules[2]; Object.assign(m.params, { largeur: 450, nbEtageres: 2 });
  return p;
}
function briques() {
  const p = nouveauProjet();
  ajouterModule(p, 'claire-voie'); ajouterModule(p, 'table');
  const cv = ajouterModule(p, 'claire-voie'); Object.assign(cv.params, { calage: 'vide', largeur: 1790, vide: 15 });
  const pan = ajouterModule(p, 'panneau');
  pan.reseau = { actif: true, nb: 4, mode: 'pas', pas: 600, axe: 'x', tangente: true };
  return p;
}
function banqueArc() {
  const p = nouveauProjet();
  ajouterModule(p, 'banque');
  const b = ajouterModule(p, 'banque'); Object.assign(b.params, { largeur: 3200, fleche: 900, nbPlis: 3 });
  return p;
}
function banqueDessinee() {
  const p = nouveauProjet();
  p.esquisse = { entites: [
    { id: 'E1', type: 'courbe', mode: 'ctrl', ferme: false, pts: [[0, 0], [600, 500], [1600, 600], [2600, 200], [3200, -400]], calque: 'C0' },
    { id: 'E2', type: 'rect', x: 0, y: 0, w: 900, h: 400, rayon: 60, calque: 'C0' },
    { id: 'E3', type: 'cercle', cx: 450, cy: 200, r: 80, calque: 'C0' },
  ], contraintes: [], compteur: 3 };
  const b = ajouterModule(p, 'banque'); b.source = 'E1';
  const l = ajouterModule(p, 'libre'); l.position = [0, 0, 0]; l.source = 'E2'; l.params.trous = ['E3'];
  const r = ajouterModule(p, 'casier'); r.position = [0, 0, 175]; r.reseau = { actif: true, nb: 5, mode: 'repartir', axe: 'courbe', courbe: 'E1', tangente: true };
  suivreTraces(p);
  return p;
}
function bandeauTrait() {
  const p = nouveauProjet();
  // trait à main levée « bruité » mais reproductible, puis lissé
  const pts = Array.from({ length: 300 }, (_, i) => [i * 10, Math.round((500 * Math.sin(i / 70) + ((i * 7919) % 7) - 3) * 10) / 10]);
  p.esquisse = { entites: [{ id: 'E1', type: 'trait', pts, lissage: 40, calque: 'C0' }, { id: 'E2', type: 'courbe', mode: 'ctrl', pts: [[0, 0], [800, 900], [2000, 900], [2800, 0]], calque: 'C0' }], contraintes: [], compteur: 2 };
  const a = ajouterModule(p, 'bandeau'); a.source = 'E1';
  const b = ajouterModule(p, 'bandeau'); b.source = 'E2'; Object.assign(b.params, { construction: 'cintre', materiau: 'cp-cintrable', cote: 'gauche', hauteur: 1100 });
  suivreTraces(p);
  return p;
}
function fauteuil() { const p = nouveauProjet(); ajouterModule(p, 'fauteuil'); return p; }

export const SCENARIOS = { cuisine, briques, banqueArc, banqueDessinee, fauteuil, bandeauTrait };

// ---------- Ce qui est comparé
export function empreinte(projet) {
  const plat = aplatir(projet);
  const lignes = ficheDeDebit(plat), quinc = nomenclatureQuinc(plat.quinc), t = totaux(lignes, quinc);
  const debit = lignes.map((l) => [l.repere, l.nom, l.materiauId, r2(l.ep), r2(l.longueur), r2(l.largeur), l.qte, r2(l.longueurDebit), r2(l.largeurDebit), [l.chants.L1, l.chants.L2, l.chants.l1, l.chants.l2].join('/'), r2(l.poids), l.usinages.join(' | ')]);
  const pieces = plat.panneaux.map((q) => [q.moduleId + '/' + q.id, ...q.monde.map(r2), ...q.taille.map(r2)]);
  const controle = projet.modules.map((m) => { const c = controlerModule(genererModule(m), m.params); return [m.id, c.defauts.map((d) => d.niveau + ' : ' + d.texte)]; });
  const cal = piecesACalepiner(lignes, REGLAGES_DEFAUT).map((g) => { const r = calepiner(g, REGLAGES_DEFAUT, []); return [g.materiauId, g.ep, r.bacs?.length ?? r.panneaux?.length ?? JSON.stringify(r).length]; });
  return { debit, quinc: quinc.map((q) => [q.ref, q.qte]), poids: r2(t.poidsTotal), pieces, controle, calepinage: cal };
}

// Écarts lisibles entre deux empreintes
export function ecarts(a, b, chemin = '') {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) > 0.011 ? [`${chemin} : ${b} → ${a}`] : [];
  if (Array.isArray(a) && Array.isArray(b)) {
    const out = a.length !== b.length ? [`${chemin} : ${b.length} éléments → ${a.length}`] : [];
    for (let i = 0; i < Math.min(a.length, b.length); i++) out.push(...ecarts(a[i], b[i], `${chemin}[${i}]`));
    return out;
  }
  if (a && b && typeof a === 'object') return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => ecarts(a[k], b[k], chemin ? `${chemin}.${k}` : k));
  return a === b ? [] : [`${chemin} : ${JSON.stringify(b)} → ${JSON.stringify(a)}`];
}

export function toutCalculer() {
  return Object.fromEntries(Object.entries(SCENARIOS).map(([nom, f]) => [nom, empreinte(f())]));
}
