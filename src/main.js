import { Visionneuse } from './render/visionneuse.js';
import { RENDU } from './render/materiaux3d.js';
import { SIGNATURE } from './plans/signature.js';
import { controlerModule } from './model/controle.js';
import { RESEAU_DEFAUT, SCHEMA_RESEAU } from './model/briques.js';
import { schemaCaisson, TYPOLOGIES, SCHEMA_LIBRE, SCHEMAS, CONSTRUCTION } from './model/caisson.js';
import { etapesPose, etapesAssemblage } from './model/montage.js';
import { listerModeles, enregistrerModele, supprimerModele, preparerModele, REGLAGES_MODELE } from './render/modeles3d.js';
import { EditeurCAD, ACCROCHAGES, COMMANDES, BARRE, ICONES, SENS_ALIGN, Calques, COULEURS_CALQUES } from './cad/editeur.js';
import { chargerClipper } from './model/dessin.js';
import { ajusterBSpline } from './croquis/ajustement.js';
import { EspaceCroquis, croquisVide, groupeCroquis } from './croquis/espace3d.js';
import { echantillonner as echantillonnerCAD, joindre as joindreCAD, sommetsDe as sommetsDeCAD, arrondirSommet as arrondirSommetCAD, chanfreinSommet as chanfreinSommetCAD, contoursFermes as contoursFermesCAD, zonesFermees as zonesFermeesCAD, calqueVoisin as calqueVoisinCAD, aire as aireCAD, contoursPourExtrusion as contoursPourExtrusionCAD, arcTroisPoints as arcTroisPointsCAD, epaissir as epaissirCAD, boite as boiteCAD, transformer as transformerCAD, normAngle as normAngleCAD, balayage as balayageCAD, plan3d as plan3dCAD, clePlan as clePlanCAD, decalAffichage as decalAffichageCAD, boucles as bouclesCAD, bordExterieur as bordExterieurCAD, traitLisse as traitLisseCAD, longueurPolyligne as longueurPolyligneCAD } from './cad/geometrie.js';
import { nouveauProjet, ajouterModule, dupliquer, superposer, supprimer, aplatir, instances, suivreTraces, plan2dPiece, versContour, typesPourCourbe, boiteModule, aimanter, genererModule } from './model/projet.js';
import { ficheDeDebit, nomenclatureQuinc, totaux, exportCSV } from './model/debit.js';
import { exporterExcel } from './export/excel.js';
import { genererFeuille, FORMATS, TRAITS, texteEchelle } from './plans/plans.js';
import { MATERIAUX, MATERIAUX_ORIGINE, CHANTS, couleurApercu, appliquerBibliotheque } from './data/materiaux.js';
import { REGLAGES_DEFAUT, piecesACalepiner, calepiner, svgPanneau } from './model/calepinage.js';
import { CAMIONS_DEFAUT, REGLAGES_CHARGEMENT, colisDuProjet, charger, svgCamion } from './model/chargement.js';
import { VueCamion } from './render/chargement3d.js';
import { CATALOGUE } from './data/quincaillerie.js';

const $ = (s) => document.querySelector(s);
const SCHEMA = schemaCaisson(CATALOGUE);
const CLE = 'atelier-projet-v2';

// ---------- Standards d'entreprise (communs à tous les projets de ce navigateur)
const CLE_STD = 'atelier-standards';
const CLES_STD = ['ep', 'matCorps', 'matFacade', 'chant', 'fond', 'dessus', 'assemblage', 'hPieds', 'pied', 'epPorte', 'jeu', 'charniere', 'poignee', 'epPlan', 'matPlan', 'debord'];
const CONSTRUCTION_ORIGINE = { ...CONSTRUCTION };
const DEFAUTS_ORIGINE = Object.fromEntries(Object.entries(TYPOLOGIES).map(([k, t]) => [k, { ...t.defauts }]));
let standards = { defauts: {}, construction: {} };
try { standards = { defauts: {}, construction: {}, ...JSON.parse(localStorage.getItem(CLE_STD) || '{}') }; } catch {}
function appliquerStandards() {
  Object.assign(CONSTRUCTION, CONSTRUCTION_ORIGINE, standards.construction);
  const base = DEFAUTS_ORIGINE['caisson-bas'];
  for (const [k, t] of Object.entries(TYPOLOGIES)) {
    if (k === 'libre') continue;
    t.defauts = { ...DEFAUTS_ORIGINE[k] };
    // une valeur propre à la typologie (ex. poignée TIP-ON du caisson haut) est conservée
    for (const [cle, v] of Object.entries(standards.defauts)) if (DEFAUTS_ORIGINE[k][cle] === base[cle]) t.defauts[cle] = v;
  }
}
appliquerStandards();
const sauverStandards = () => { try { localStorage.setItem(CLE_STD, JSON.stringify(standards)); } catch {} };

// À l'ouverture : page vide (voulu par Maxence). Le dernier projet reste repris par Fichier › Reprendre le dernier projet.
let projet;
try { const avant = JSON.parse(localStorage.getItem(CLE)); if (avant?.modules && (avant.modules.length || avant.esquisse?.entites?.length || avant.croquis?.traits?.length)) localStorage.setItem(CLE + '-precedent', JSON.stringify(avant)); } catch {}
projet = nouveauProjet(); projet.cartouche.projet = '';
function preparerProjet() {
  projet.cotesManuelles ||= {};
  projet.biblio ||= {};
  projet.stockChutes ||= [];
  projet.reglagesCal = { ...REGLAGES_DEFAUT, ...(projet.reglagesCal || {}) };
  projet.chargement = { ...REGLAGES_CHARGEMENT, ...(projet.chargement || {}) };
  projet.esquisse ||= { formes: [], compteur: 0 };
  delete projet.esquisse.journal; // ancien historique du Dessin : remplacé par l'historique commun
  projet.montage ||= { mode: 'pose', moduleId: null, etapes: [] };
  projet.camions = JSON.parse(JSON.stringify({ ...CAMIONS_DEFAUT, ...(projet.camions || {}) }));
  appliquerBibliotheque(projet.biblio);
  projet.rendu3d ||= 'texture';
  preparerPlans();
  etatMeubles();
}
// ---------- Liste des plans (comme des calques) : chaque plan garde son contenu, son format, son échelle, son éclaté et ses retouches de cotes
const PLAN_DEFAUT = { portee: 'projet', choix: [], format: 'A3', orientation: 'paysage', facades: true, echelle: 0, nomenclature: false, perspective: true, eclate: 0, niveaux: [true, true, true], vues: {}, effaces: [], taillePersp: 1 };
const copieJ = (x) => JSON.parse(JSON.stringify(x));
function nouveauPlan(o = {}) {
  projet.plansCompteur = (projet.plansCompteur || projet.plans?.length || 0) + 1;
  // implantation : chaînes de détail coupées par défaut (trop chargées à cette échelle), à rallumer d'un clic
  const ens = !o.portee || o.portee === 'projet' || o.portee === 'choix';
  return { id: 'P' + projet.plansCompteur, nom: '', ...copieJ(PLAN_DEFAUT), niveaux: [!ens || !!o.eclate, true, true], cotes: { ajout: [], masquees: [], placees: {}, textes: {} }, imprimer: true, ...o };
}
function preparerPlans() {
  if (!Array.isArray(projet.plans) || !projet.plans.length) {
    // ancien projet : les cotes ajoutées à la main étaient rangées par contenu de feuille
    const anc = projet.cotesManuelles || {};
    projet.plans = [];
    projet.plans.push(nouveauPlan({ cotes: { ajout: anc.projet || [], masquees: [], placees: {}, textes: {} } }));
    for (const [k, l] of Object.entries(anc)) if (k !== 'projet' && l?.length) {
      const ch = k.startsWith('choix:');
      projet.plans.push(nouveauPlan({ portee: ch ? 'choix' : k, choix: ch ? k.slice(6).split(',') : [], cotes: { ajout: l, masquees: [], placees: {}, textes: {} } }));
    }
  }
  for (const pl of projet.plans) {
    for (const [k, v] of Object.entries(PLAN_DEFAUT)) if (pl[k] === undefined) pl[k] = copieJ(v);
    pl.cotes ||= {}; pl.cotes.ajout ||= []; pl.cotes.masquees ||= []; pl.cotes.placees ||= {}; pl.cotes.textes ||= {};
  }
  if (!projet.plans.some((p) => p.id === projet.planActif)) projet.planActif = projet.plans[0].id;
}
const planActif = () => projet.plans.find((p) => p.id === projet.planActif) || projet.plans[0];
// Calques des meubles et extrusions : même arborescence que les esquisses (couleur, caché, verrouillé, calque actif)
// Un seul jeu de calques pour tout (comme Rhino) : esquisses ET meubles / extrusions, dans projet.esquisse.calques
function etatMeubles() {
  const E = (projet.esquisse ||= { entites: [], compteur: 0 });
  E.entites ||= [];
  Calques.preparer(E);
  // anciens calques des meubles (K…) : fusionnés dans la liste commune
  if (projet.calquesMeubles?.length) {
    const map = {}, num = () => Math.max(0, ...E.calques.map((k) => +String(k.id).slice(1) || 0)) + 1;
    for (const k of projet.calquesMeubles) {
      if (k.id === 'K0') { map.K0 = E.calques[0].id; continue; }
      const id = 'C' + num(); map[k.id] = id;
      E.calques.push({ ...k, id, parent: null });
    }
    for (const k of projet.calquesMeubles) if (k.parent && map[k.id]) { const c = E.calques.find((x) => x.id === map[k.id]); if (c && k.id !== 'K0') c.parent = map[k.parent] || null; }
    for (const m of projet.modules || []) if (map[m.calque]) m.calque = map[m.calque];
    delete projet.calquesMeubles; delete projet.calqueMeublesActif;
  }
  const K = E.calques;
  for (const m of projet.modules || []) if (!m.calque || !K.some((k) => k.id === m.calque)) {
    m.calque = E.calqueActif;
    // un nouveau meuble ne doit pas disparaître parce que le calque actif est caché ou verrouillé
    for (let k = K.find((x) => x.id === m.calque), n = 0; k && n < 20; k = K.find((x) => x.id === k.parent), n++) { k.visible = true; k.verrou = false; }
  }
  return { calques: K, calqueActif: E.calqueActif, entites: projet.modules };
}
function majCalquesMeubles() {
  const E = etatMeubles();
  RENDU.couleurs = projet.rendu3d || 'texture';
  vue.calquesCaches = new Set(); vue.modulesVerrou = new Set();
  for (const x of plat?.modules?.map((y) => y.module) || projet.modules) {
    if (!Calques.visible(E, x)) vue.calquesCaches.add(x.id);
    if (Calques.verrouille(E, x)) vue.modulesVerrou.add(x.id);
  }
  vue.couleurModule = projet.rendu3d === 'calque' ? (x) => Calques.couleur(E, x) : null;
  vue.couleurArete = projet.rendu3d === 'contours' ? (x) => Calques.couleur(E, x) : null;
}
preparerProjet();
// Joint les courbes ouvertes qui touchent e (même plan) si elles forment un contour fermé ; renvoie le chemin créé
function joindreAuto(e) {
  initCAD();
  const E = projet.esquisse, pl = (x) => JSON.stringify(x.plan || { type: 'sol', decal: 0 }), ouverte = (x) => x.type !== 'texte' && echantillonnerCAD(x).every((t) => !t.ferme);
  if (!ouverte(e)) return null;
  const autres = E.entites.filter((x) => x !== e && pl(x) === pl(e) && ouverte(x));
  const bouts = (x) => echantillonnerCAD(x).flatMap((t) => [t.pts[0], t.pts[t.pts.length - 1]]);
  const pres = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5;
  const pris = [e];
  let fins = bouts(e), progres = true;
  while (progres) {
    progres = false;
    for (const x of autres) {
      if (pris.includes(x) || !bouts(x).some((q) => fins.some((f) => pres(q, f)))) continue;
      pris.push(x); progres = true;
      const j = joindreCAD(pris); if (!j) return null;
      fins = [j.pts[0], j.pts[j.pts.length - 1]];
    }
  }
  const j = joindreCAD(pris);
  if (!j?.ferme) return null;
  const ids = new Set(pris.map((x) => x.id));
  E.entites = E.entites.filter((x) => !ids.has(x.id));
  const n = cad.ajouter({ type: 'chemin', pts: j.pts, ferme: true, sommets: j.sommets });
  n.calque = e.calque; if (e.plan) n.plan = { ...e.plan };
  cad.libelle = 'Joindre'; cad.valider();
  return n;
}
// Extrusion « Couper » (différence) : les formes fermées enlèvent la matière dans les pièces choisies, à travers ou sur une profondeur
function ciblesCoupe(formes) {
  const ids = new Set(formes.map((x) => x.id)), E = projet.esquisse.entites;
  const chevauche = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const libres = projet.modules.filter((m) => {
    if (m.typo !== 'libre' || !m.source || ids.has(m.source)) return false;
    const s = E.find((x) => x.id === m.source); if (!s) return false;
    return formes.some((f) => (f.plan?.type || 'sol') === (s.plan?.type || 'sol') && chevauche(boiteCAD(s), boiteCAD(f)));
  });
  // esquisse dessinée sur la face d'une pièce (caisson, table…) : cette pièce peut être coupée
  const pieces = [...new Set(formes.map((f) => f.plan?.piece).filter(Boolean))].map((cle) => {
    const [mid, pid] = cle.split('/'), mo = projet.modules.find((m) => m.id === mid), pan = panDe(cle);
    if (!mo || !pan || (mo.typo === 'libre' && libres.includes(mo))) return null;
    return mo.typo === 'libre' && mo.source ? mo : { id: cle, piece: true, params: { nom: `${pan.nom || pid}`, ep: pan.ep } };
  }).filter((x) => x && !libres.includes(x));
  // esquisse dessinée dans une vue (face, côté, dessus) sans face choisie : les pièces parallèles qu'elle recouvre, la plus proche en premier
  const vus = new Map();
  for (const f of formes.filter((x) => !x.plan?.piece)) for (const r of vue.piecesSousEsquisse(f)) {
    const [mid] = r.cle.split('/'), mo = projet.modules.find((m) => m.id === mid), pan = panDe(r.cle);
    if (!mo || !pan || (mo.typo === 'libre' && mo.source) || pieces.some((x) => x.id === r.cle)) continue;
    if (!vus.has(r.cle) || vus.get(r.cle).prof > r.prof) vus.set(r.cle, { id: r.cle, piece: true, vue: true, decals: { ...(vus.get(r.cle)?.decals || {}), [f.id]: r.decal }, prof: r.prof, params: { nom: pan.nom || r.cle.split('/')[1], ep: pan.ep } });
    else vus.get(r.cle).decals[f.id] = r.decal;
  }
  const deVue = [...vus.values()].sort((a, b) => b.prof - a.prof);
  return [...pieces, ...deVue, ...libres];
}
function panDe(cle) {
  const [mid, pid] = cle.split('/');
  return plat?.modules.find((x) => x.module.id === mid)?.gen.panneaux.find((p) => p.id === pid) || null;
}
// Couper une pièce quelconque avec une esquisse dessinée sur sa face : le contour passe dans le repère de la pièce
function couperPiece(cle, f0, prof, decal) {
  const f = decal === undefined ? f0 : { ...f0, plan: { ...(f0.plan || { type: 'sol' }), decal } };
  const [mid, pid] = cle.split('/'), mo = projet.modules.find((m) => m.id === mid), pan = panDe(cle);
  const r = vue.contoursDansPiece(cle, f);
  if (!mo || !pan || !r) return false;
  const F = plan2dPiece(pan), axe = { face: 2, plat: 1, cote: 0 }[F.orientation || 'plat'];
  const contours = r.contours.map((c) => c.map((q) => versContour(F, q).map((v) => Math.round(v * 100) / 100)));
  const s = (mo.surcharges ||= {})[pid] ||= {};
  s.decoupes = [...(s.decoupes || []).filter((d) => d.id !== f.id), { id: f.id, contours, prof: prof > 0 && prof < F.ep ? prof : 0, cote: r.origine[axe] >= 0 ? 'haut' : 'bas' }];
  return true;
}
// réglages de la coupe (profondeur, pièces) dans une carte ; renvoie la fonction qui lit les choix
function champsCoupe(d, formes) {
  const cs = ciblesCoupe(formes), dec = formes[0]?.plan?.decal || 0;
  // par défaut : la pièce la plus proche du plan de l'esquisse
  const dist = (m) => (m.piece ? -1 : Math.abs((m.params.orientation === 'face' ? m.position[2] : m.params.orientation === 'cote' ? m.position[0] : m.position[1] + m.params.ep / 2) - dec));
  const proche = cs.find((m) => m.piece) || cs.slice().sort((a, b) => dist(a) - dist(b))[0];
  const z = document.createElement('div');
  z.className = 'champs-coupe';
  z.innerHTML = `<div class="champ"><label>Profondeur</label><div class="unite"><input type="text" inputmode="decimal" id="cp-prof" placeholder="à travers"><span>mm</span></div></div>
    <div class="champ"><label>Pièces à couper</label><div>${cs.map((m) => `<label class="champ-case" style="margin:2px 0"><input type="checkbox" data-cible="${m.id}" ${m === proche ? 'checked' : ''}> ${m.piece ? m.id.replace('/', ' · ') : `${m.id} · ${ech(m.params.nom || nomTypo(m))}`} (${String(m.params.ep).replace('.', ',')} mm)</label>`).join('') || '<div class="note">Aucune pièce extrudée sous cette forme.</div>'}</div></div>`;
  z.querySelector('#cp-prof').onkeydown = (ev) => ev.stopPropagation();
  d.appendChild(z);
  return () => ({ prof: nombreFr(z.querySelector('#cp-prof').value), cibles: [...z.querySelectorAll('[data-cible]:checked')].map((x) => x.dataset.cible) });
}
function couperAvec(ents, o = {}) {
  const formes = ents.filter((x) => contoursFermesCAD(x).length);
  if (!formes.length) return aide('Couper : il faut des formes fermées (ronds, rectangles…).');
  const toutes = ciblesCoupe(formes), cibles = o.cibles ? toutes.filter((m) => o.cibles.includes(m.id)) : toutes;
  if (!cibles.length) return aide('Couper : coche au moins une pièce à couper (ou extrude d’abord la plaque).');
  const E = projet.esquisse.entites, prof = o.prof > 0 ? o.prof : 0;
  for (const m of cibles) {
    if (m.piece) { for (const f of formes) if (!m.vue || m.decals[f.id] !== undefined) couperPiece(m.id, f, prof, m.vue ? m.decals[f.id] : undefined); continue; }
    const s = E.find((x) => x.id === m.source), centre = m.params.orientation === 'face' ? m.position[2] : m.params.orientation === 'cote' ? m.position[0] : m.position[1] + m.params.ep / 2;
    for (const f of formes) {
      if (!prof || prof >= m.params.ep) { m.params.trous = [...new Set([...(m.params.trous || []), f.id])]; continue; }
      const cote = (f.plan?.decal || 0) >= centre ? 'haut' : 'bas';
      m.params.coupes = [...(m.params.coupes || []).filter((c) => c.id !== f.id), { id: f.id, prof, cote }];
    }
  }
  if (outil3d) finirOutil3d();
  esqSel = null; if (cad) cad.sel = [];
  recalculer(true);
  aide(`Coupé : ${formes.length} forme(s) dans ${cibles.map((m) => m.id).join(', ')}, ${prof ? `profondeur ${String(prof).replace('.', ',')} mm` : 'à travers'}. Ctrl+Z pour revenir.`);
}
// nombre tapé à la française (virgule, espaces) ou à l'anglaise
const nombreFr = (t) => parseFloat(String(t ?? '').replace(/\s/g, '').replace(',', '.'));
const matsChoisissables = () => Object.entries(MATERIAUX).filter(([, v]) => !v.feuille);
let sel = { moduleId: projet.modules[0]?.id || null, pieceId: null };
let plat, lignes, quinc, boite, onglet = '3d';
// réglages de la feuille affichée = ceux du plan actif de la liste
const optionsPlan = new Proxy({}, { get: (_, k) => planActif()?.[k], set: (_, k, v) => { const pl = planActif(); if (pl) pl[k] = v; return true; } });

const vue = new Visionneuse($('#canvas-3d'));
// ce qui est masqué ou caché dans la 3D fait partie du projet (les plans en tiennent compte)
const affichageVersProjet = () => { projet.affichage = { masques: [...vue.masques], modulesCaches: [...vue.modulesCaches], matsCaches: [...vue.matsCaches] }; };
const sauver = () => { try { affichageVersProjet(); localStorage.setItem(CLE, JSON.stringify(projet)); } catch {} histoire.noter(); majTitre(); };
// esquisses dans la 3D : couleur et visibilité de leur calque
const optionsEsq = () => ({ couleur: (e) => Calques.couleur(projet.esquisse, e), visible: (e) => Calques.visible(projet.esquisse, e) && (!e.meta?.profil || cad?.sel?.includes(e.id)), verrou: (e) => Calques.verrouille(projet.esquisse, e) });
function majEsquisse3D(ids = cad ? cad.sel : []) { vue.setEsquisse(projet.esquisse?.entites, ids, optionsEsq()); }
function aide(t) { $('#aide').textContent = t; if (onglet === 'dessin' && cad) cad.message(t); }

// ---------- Historique commun à toute l'application (Dessin et Modèle 3D) : Ctrl+Z revient à l'étape d'avant, Ctrl+Y refait.
// Chaque étape est une photo du projet, prise après chaque action (création, déplacement, cote, congé, calque…).
const CLE_HIST = 'atelier-historique';
const histoire = {
  etapes: [], pos: -1, nom: null, minuterie: null, gele: false,
  photo() {
    const { historique, enregistreLe, affichage, ...r } = projet;
    if (r.esquisse) { const { journal, calqueActif, ...esq } = r.esquisse; r.esquisse = esq; }
    return JSON.stringify(r);
  },
  // souple : l'historique vient du fichier ouvert, il est repris même si la dernière photo diffère de quelques réglages
  depart(h, souple = false) {
    clearTimeout(this.minuterie); this.minuterie = null; this.nom = null;
    const s = this.photo();
    if (h?.etapes?.length && h.etapes[h.pos] && (souple || h.etapes[h.pos].etat === s)) { this.etapes = h.etapes.slice(0, h.pos + 1); this.pos = h.pos; this.etapes[this.pos].etat = s; }
    else { this.etapes = [{ nom: 'Début', etat: s }]; this.pos = 0; }
    this.afficher();
  },
  noter(nom) {
    if (this.gele) return;
    if (nom) this.nom = nom;
    clearTimeout(this.minuterie);
    this.minuterie = setTimeout(() => this.prendre(), 150);
  },
  prendre() {
    clearTimeout(this.minuterie); this.minuterie = null;
    if (this.gele || !this.etapes.length) return;
    if (vue.enDeplacement || vue.poussee) return this.noter(); // le geste n'est pas fini
    const s = this.photo();
    if (s === this.etapes[this.pos].etat) { this.nom = null; return; }
    const nom = this.nom || this.devinerNom(this.etapes[this.pos].etat, s);
    this.etapes = this.etapes.slice(0, this.pos + 1);
    this.etapes.push({ nom, etat: s });
    if (this.etapes.length > 80) this.etapes.splice(1, this.etapes.length - 80);
    this.pos = this.etapes.length - 1;
    this.nom = null;
    this.afficher();
    this.garder();
  },
  devinerNom(a, b) {
    try {
      const A = JSON.parse(a), B = JSON.parse(b), J = JSON.stringify;
      if (B.modules.length > A.modules.length) return `Ajouter ${B.modules[B.modules.length - 1].id}`;
      if (B.modules.length < A.modules.length) return `Supprimer ${A.modules.filter((m) => !B.modules.some((x) => x.id === m.id)).map((m) => m.id).join(', ')}`;
      if (J(A.esquisse) !== J(B.esquisse)) return 'Esquisse';
      if (J(A.croquis) !== J(B.croquis)) return 'Croquis 3D';
      const m = B.modules.find((x, i) => J(x) !== J(A.modules[i])), o = m && A.modules.find((x) => x.id === m.id);
      if (m && o) return J(o.params) === J(m.params) && J(o.surcharges) === J(m.surcharges) ? (o.rotation !== m.rotation ? `Tourner ${m.id}` : `Déplacer ${m.id}`) : `Modifier ${m.id}`;
    } catch {}
    return 'Modification';
  },
  annuler() { this.prendre(); this.allerA(this.pos - 1); },
  refaire() { this.prendre(); this.allerA(this.pos + 1); },
  allerA(i) {
    this.prendre();
    if (i === this.pos) return;
    if (i < 0) return aide('Rien à annuler : tu es au début de l’historique.');
    if (i >= this.etapes.length) return aide('Rien à refaire.');
    const nom = this.etapes[i < this.pos ? this.pos : i].nom, recul = i < this.pos;
    this.pos = i;
    restaurer(JSON.parse(this.etapes[i].etat));
    this.afficher();
    this.garder();
    aide(`${recul ? 'Annulé' : 'Refait'} : ${nom}  ·  Ctrl+Z revient encore en arrière, Ctrl+Y refait`);
  },
  // gardé dans le navigateur, et les 30 dernières étapes partent dans le fichier du projet
  exporter(n = 30) { const d = Math.max(0, this.pos - n + 1); return { etapes: this.etapes.slice(d, this.pos + 1), pos: this.pos - d }; },
  garder() { clearTimeout(this.minGarder); this.minGarder = setTimeout(() => { try { localStorage.setItem(CLE_HIST, JSON.stringify(this.exporter(40))); } catch { try { localStorage.removeItem(CLE_HIST); } catch {} } }, 800); },
  afficher() {
    const b = $('#cad-historique');
    if (b) {
      b.innerHTML = '<span class="titre">Étapes</span>' + this.etapes.map((x, i) => `<button data-etape="${i}" class="${i === this.pos ? 'ici' : i > this.pos ? 'apres' : ''}" title="${i > this.pos ? 'Étape annulée : clique pour la refaire' : 'Revenir à cette étape'}">${i ? `<i>${i}</i>` : ''}${x.nom}</button>`).join('');
      b.querySelectorAll('[data-etape]').forEach((x) => (x.onclick = () => this.allerA(+x.dataset.etape)));
      b.scrollLeft = b.scrollWidth;
    }
    majTitre();
  },
};
// remet le projet dans l'état d'une étape ; l'affichage (pièces masquées, caméra) et la sélection encore valable sont gardés
function restaurer(p) {
  histoire.gele = true;
  try {
    const aff = projet.affichage, actif = projet.esquisse?.calqueActif;
    // remis en place dans les mêmes objets (projet, esquisse, meubles, formes) : rien ne garde une copie périmée
    const memes = (anciens = [], nouveaux = []) => { const par = new Map(anciens.map((o) => [o.id, o])); return nouveaux.map((n) => { const o = par.get(n.id); if (!o) return n; Object.keys(o).forEach((k) => delete o[k]); return Object.assign(o, n); }); };
    const esq = projet.esquisse || {}, mods = projet.modules, ents = esq.entites;
    Object.keys(projet).forEach((k) => delete projet[k]);
    Object.assign(projet, p, { affichage: aff, modules: memes(mods, p.modules) });
    if (p.esquisse) { Object.keys(esq).forEach((k) => delete esq[k]); Object.assign(esq, p.esquisse, { entites: memes(ents, p.esquisse.entites) }); projet.esquisse = esq; }
    preparerProjet(); migrerEsquisse();
    if (projet.esquisse.calques?.some((c) => c.id === actif)) projet.esquisse.calqueActif = actif;
    if (cad) cad.changerEtat(projet.esquisse);
    if (outil3d) finirOutil3d();
    if (esqSel && !projet.esquisse.entites.some((e) => e.id === esqSel)) esqSel = null;
    const ids = (sel.multi || [sel.moduleId]).filter((id) => id && projet.modules.some((m) => m.id === id));
    sel = { moduleId: ids[0] || null, pieceId: ids[0] === sel.moduleId ? sel.pieceId : null, multi: ids.length > 1 ? ids : undefined, ouverts: sel.ouverts, calques: sel.calques };
    recalculer(true);
    if (onglet === 'dessin' && cad) { cad.dessiner(); panneauDessin(); }
    if (onglet === 'plans') panneauPlans();
    if (croquis3d) croquis3d.rafraichir();
    majCroquisModele();
  } finally {
    histoire.gele = false;
    clearTimeout(histoire.minuterie); histoire.minuterie = null; histoire.nom = null;
  }
  histoire.etapes[histoire.pos].etat = histoire.photo();
}
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k !== 'z' && k !== 'y') return;
  const t = e.target;
  // un texte en cours de frappe garde son propre Ctrl+Z
  if (t.matches?.('textarea, input[type=text], input:not([type])') && !['cad-saisie', 'vcb-val', 'pt-pas', 'cmd3d'].includes(t.id) && t.value) return;
  if (t.id === 'cmd3d' && t.value) return;
  if (['cad-saisie', 'vcb-val'].includes(t.id) && t.value) return;
  if (t.matches?.('input, select')) t.blur();
  e.preventDefault(); e.stopPropagation();
  if (k === 'y' || e.shiftKey) histoire.refaire(); else histoire.annuler();
}, true);
const moduleSel = () => projet.modules.find((m) => m.id === sel.moduleId);
const f2 = (n, d = 2) => n.toFixed(d).replace('.', ',');
const nomTypo = (m) => (m.typo === 'libre' ? m.params.nom || TYPOLOGIES.libre.nom : TYPOLOGIES[m.typo].nom);

function boiteTotale() {
  if (!plat.modules.length) return null;
  const bs = plat.modules.map(({ module, gen }) => boiteModule(module, gen));
  return bs.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1), z0: Math.min(a.z0, b.z0), z1: Math.max(a.z1, b.z1) }));
}

// ---------- Recalcul complet : projet → 3D + fiche + plans
function recalculer(inspecteur = true) {
  suivreTraces(projet);
  plat = aplatir(projet);
  lignes = ficheDeDebit(plat);
  plat.lignesFiche = lignes;
  quinc = nomenclatureQuinc(plat.quinc);
  boite = boiteTotale();
  majCalquesMeubles();
  vue.construire(plat, boite);
  vue.setMesures(projet.mesures || []);
  majEsquisse3D();
  majCroquisModele();
  if (vue.ambiance !== 'studio') vue.setAmbiance(vue.ambiance, boite);
  vue.selectionner(sel);
  if (inspecteur) afficherInspecteur();
  afficherResume();
  if (typeof majVcb === 'function') majVcb();
  if (onglet === 'dessin' && cad) { cad.dessiner(); majApercuCourbe(); }
  if (onglet === 'plans') dessinerPlan();
  if (onglet === 'fiche') afficherFiche();
  if (onglet === 'calepinage') afficherCalepinage();
  if (onglet === 'materiaux') afficherMateriaux();
  if (onglet === 'chargement') afficherChargement();
  sauver();
}

// Pendant qu'on tire un point de contrôle : le meuble qui suit la courbe se recalcule à chaque image (sans historique ni sauvegarde).
// Le calcul complet (fiche, contrôle, sauvegarde) se fait au relâchement, comme d'habitude.
let apercuDemande = false;
function apercuDirect(e) {
  if (!e || !projet.modules.some((m) => m.source === e.id || m.reseau?.courbe === e.id)) return;
  if (apercuDemande) return;
  apercuDemande = true;
  requestAnimationFrame(() => {
    apercuDemande = false;
    suivreTraces(projet);
    plat = aplatir(projet);
    vue.construire(plat, boite);
    majEsquisse3D();
    if (cad && onglet === 'dessin') cad.dessiner();
  });
}

function afficherResume() {
  const t = totaux(lignes, quinc);
  const m2 = Object.values(t.parMat).reduce((s, v) => s + v.surface, 0);
  $('#resume').innerHTML = `${projet.modules.length} meuble${projet.modules.length > 1 ? 's' : ''} · ${t.pieces} pièces<br>${f2(m2)} m² · ${f2(t.poidsTotal, 1)} kg` +
    (boite ? `<br>${Math.round(boite.x1 - boite.x0)} × ${Math.round(boite.y1)} × ${Math.round(boite.z1 - boite.z0)} mm` : '');
}

// ---------- Inspecteur (panneau gauche)
// ---------- Barre d'outils du Modèle 3D : chaque outil guide pas à pas dans un panneau au centre
let outil3d = null;
vue.outilActif = () => !!outil3d;
vue.preferEsquisse = () => !!outil3d && (outil3d === OUTILS3D.extruder || (outil3d === OUTILS3D.percer && !OUTILS3D.percer.trou));
const I3 = (d) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONE_PERCER = I3('<rect x="3" y="6" width="14" height="10"/><circle cx="10" cy="11" r="3" stroke-dasharray="1.6 1.2"/><path d="M10 1 V6 M8.5 4.5 L10 6 L11.5 4.5"/>');
// Surfaces fermées des esquisses visibles (profils, comme Fusion), groupées par plan, survolables et cliquables dans les vues 3D.
// Un clic donne l'esquisse fermée qui est exactement cette surface, sinon crée une région (calque courant) à partir de la zone.
let cacheZones = null;
function groupesZones() {
  const E = projet.esquisse, ents = (E.entites || []).filter((e) => Calques.visible(E, e) && e.type !== 'texte' && !e.meta?.profil);
  const cle = JSON.stringify(ents);
  if (cacheZones?.cle === cle) return cacheZones.groupes;
  const par = new Map();
  for (const e of ents) { const pl = e.plan || { type: 'sol', decal: 0 }, k = (pl.type || 'sol') + ':' + (pl.decal || 0); (par.get(k) || par.set(k, { plan: { ...pl }, ents: [] }).get(k)).ents.push(e); }
  const groupes = [...par.values()].map((g) => ({ plan: g.plan, ents: g.ents, zones: zonesFermeesCAD(g.ents) })).filter((g) => g.zones.length);
  cacheZones = { cle, groupes };
  return groupes;
}
function entiteDeZone({ plan, zone }) {
  if (zone.entite) return zone.entite; // forme entière choisie dans le menu « Lequel ? »
  const E = projet.esquisse, aireZ = zone.aire, bz = boiteCAD({ type: 'region', contours: zone.contours });
  const g = groupesZones().find((x) => (x.plan.type || 'sol') === (plan.type || 'sol') && (x.plan.decal || 0) === (plan.decal || 0));
  for (const e of g?.ents || []) {
    const cs = contoursFermesCAD(e);
    if (!cs.length) continue;
    const a = cs.reduce((s, c) => s + Math.abs(aireCAD(c)) * (cs.indexOf(c) ? -1 : 1), 0), b = boiteCAD(e);
    if (Math.abs(a - aireZ) < Math.max(1, aireZ * 0.01) && Math.abs(b.x0 - bz.x0) < 1 && Math.abs(b.x1 - bz.x1) < 1 && Math.abs(b.y0 - bz.y0) < 1 && Math.abs(b.y1 - bz.y1) < 1) return e.id;
  }
  initCAD();
  const r = cad.ajouter({ type: 'region', contours: zone.contours.map((c) => c.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100])), plan: { ...plan }, meta: { profil: true }, calque: calqueVoisinCAD(g?.ents || [], zone.contours[0][0]) });
  cad.libelle = 'Surface fermée'; cad.valider();
  return r.id;
}
function activerZones(suite) {
  vue.outilZone = { groupes: groupesZones(), clic: (z, e) => suite(entiteDeZone(z), e) };
}
// Plusieurs surfaces (ou esquisses fermées) du même plan → une seule surface (union), cachée comme un profil
// Plusieurs surfaces choisies : celles qui se touchent ou se chevauchent forment une seule pièce, les autres restent séparées.
// Renvoie la liste des esquisses à extruder (l'esquisse d'origine quand elle est seule, sinon une région fusionnée).
async function grouperSurfaces(ents) {
  if (ents.length < 2) return ents;
  await chargerClipper().catch(() => {});
  const C = window.ClipperLib; if (!C) return ents;
  const K = 1000, vers = (l) => l.map((c) => c.map(([x, y]) => ({ X: Math.round(x * K), Y: Math.round(y * K) })));
  const c = new C.Clipper(), arbre = new C.PolyTree();
  for (const e of ents) c.AddPaths(vers(contoursPourExtrusionCAD([e])), C.PolyType.ptSubject, true);
  c.Execute(C.ClipType.ctUnion, arbre, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
  const iles = [], parcourir = (n) => { for (const ext of n.Childs()) { iles.push(ext.Contour()); for (const t of ext.Childs()) parcourir(t); } };
  parcourir(arbre);
  if (iles.length < 2) return [await unirEnSurface(ents)].filter(Boolean);
  const res = [];
  for (const ile of iles) {
    const membres = ents.filter((e) => { const p = contoursPourExtrusionCAD([e])[0]?.[0]; return p && C.Clipper.PointInPolygon({ X: Math.round(p[0] * K), Y: Math.round(p[1] * K) }, ile) !== 0; });
    if (membres.length === 1) res.push(membres[0]);
    else if (membres.length > 1) { const r = await unirEnSurface(membres); if (r) res.push(r); }
  }
  return res;
}
async function unirEnSurface(ents) {
  if (ents.length === 1) return ents[0];
  await chargerClipper().catch(() => {});
  const C = window.ClipperLib;
  if (!C) { aide('Fusion des surfaces : bibliothèque de géométrie non chargée (connexion Internet ?).'); return null; }
  const K = 1000, vers = (l) => l.map((c) => c.map(([x, y]) => ({ X: Math.round(x * K), Y: Math.round(y * K) })));
  let res = vers(contoursPourExtrusionCAD([ents[0]]));
  for (const e of ents.slice(1)) {
    const c = new C.Clipper(), sol = new C.Paths();
    c.AddPaths(res, C.PolyType.ptSubject, true); c.AddPaths(vers(contoursPourExtrusionCAD([e])), C.PolyType.ptClip, true);
    c.Execute(C.ClipType.ctUnion, sol, C.PolyFillType.pftEvenOdd, C.PolyFillType.pftEvenOdd);
    res = sol;
  }
  const contours = C.Clipper.CleanPolygons(res, 0.01 * K).filter((q) => q.length > 2).map((q) => q.map((w) => [Math.round(w.X / K * 100) / 100, Math.round(w.Y / K * 100) / 100]));
  initCAD();
  const pl = ents[0].plan;
  const r = cad.ajouter({ type: 'region', contours, meta: { profil: true }, calque: ents[0].calque, ...(pl ? { plan: { ...pl } } : {}) });
  cad.libelle = `Fusion de ${ents.length} surfaces`; cad.valider();
  return r;
}
const esquissesFermeesChoisies = () => (cad?.sel || []).map((id) => projet.esquisse.entites.find((x) => x.id === id)).filter((e) => e && contoursFermesCAD(e).length);
// surfaces choisies mais pas extrudées : retirées (une surface extrudée reste, cachée, comme forme de son panneau)
function purgerProfils() {
  const E = projet.esquisse, utile = new Set(projet.modules.flatMap((m) => [m.source, ...(m.params?.trous || []), ...(m.params?.coupes || []).map((c) => c.id)]));
  const n = E.entites.length;
  E.entites = E.entites.filter((e) => !e.meta?.profil || utile.has(e.id));
  const s0 = cad?.sel.length;
  if (cad) cad.sel = cad.sel.filter((id) => E.entites.some((e) => e.id === id && !e.meta?.profil));
  return n !== E.entites.length || (cad && s0 !== cad.sel.length);
}
function finirOutil3d(msg) {
  outil3d?.quitter?.();
  outil3d = null;
  if (purgerProfils()) majEsquisse3D();
  vue.accrocheIgnore = null; vue.afficherAccroches(false); vue.etiquetteAccroche(null);
  vue.outilSol = null; vue.apercuSol(null); vue.outilPoint = null; vue.apercuMesure(null); vue.outilZone = null; vue.apercuZone(null); vue.outilArete = null; vue.outilFace = null; if (vue.outilPoints) { vue.outilPoints = null; vue.majPoints(); } vue.apercuExtrusion(null); vue.apercuAretes([]); vue.marqueurAccroche(null);
  $('#outil3d').hidden = true;
  document.querySelectorAll('#barre3d [data-o3]').forEach((b) => b.classList.remove('actif'));
  if (msg) $('#aide').textContent = msg;
}
function panneauOutil3d(nom, etape, corps = '') {
  const p = $('#outil3d');
  p.hidden = false;
  p.innerHTML = `<div class="tete">${nom}<button class="btn-mini" id="o3-x" title="Échap">✕ Annuler</button></div><div class="o3-etape">${etape}</div>${corps}`;
  p.querySelector('#o3-x').onclick = () => finirOutil3d('Outil annulé.');
  return p;
}
// panneau 2D lié à une esquisse : point cliqué en 3D → coordonnées du Dessin
function versDessin(m, pt) {
  if (m.params.orientation === 'cote') { const dz = m.position[2] - (m.decal?.[0] ?? m.position[2]), dy = m.position[1] - (m.decal?.[1] ?? m.position[1]); return [-(pt[2] - dz), pt[1] - dy]; }
  const dx = m.position[0] - (m.decal?.[0] ?? m.position[0]), face = m.params.orientation === 'face';
  return face ? [pt[0] - dx, pt[1] - (m.position[1] - (m.decal?.[1] ?? m.position[1]))] : [pt[0] - dx, -(pt[2] - (m.position[2] - (m.decal?.[1] ?? m.position[2])))];
}
const OUTILS3D = {
  // Esquisse sur une face (comme Fusion) : clic sur une face → le Dessin s'ouvre face à elle, avec ses bords comme repères
  // Extruder ENTRE les formes : surfaces entre des traits (orange au survol), Maj+clic pour en prendre plusieurs → fusionnées
  extruderEntre: {
    nom: 'Extruder entre', icone: () => ICONES.extruder, aide: 'Surfaces entre les formes → panneau',
    debut() { this.pris = []; this.etape1(); activerZones((id, e) => this.zone(id, e)); },
    etape1() {
      const n = this.pris.length;
      const p = panneauOutil3d('Extruder entre les formes', `1. <b>Clique une surface entre les traits</b> (elle s’allume en orange). <b>Maj+clic</b> pour en prendre plusieurs : elles sont fusionnées en une seule.${n ? `<br><b>${n} surface${n > 1 ? 's' : ''} choisie${n > 1 ? 's' : ''}</b> · Entrée ou le bouton` : ''}`,
        n ? `<div class="ligne-btn"><button class="btn btn-plein" id="o3-unir">Extruder ${n > 1 ? `ces ${n} surfaces (fusionnées)` : 'cette surface'}</button></div>` : '');
      p.querySelector('#o3-unir')?.addEventListener('click', () => this.entree());
    },
    zone(id, e) {
      const i = this.pris.indexOf(id);
      if (i >= 0) this.pris.splice(i, 1); else this.pris.push(id);
      if (cad) cad.sel = [...this.pris];
      majEsquisse3D(this.pris);
      if (!e?.shiftKey) return this.entree();
      this.etape1();
    },
    entree() {
      if (!this.pris?.length) return;
      const ents = this.pris.map((id) => projet.esquisse.entites.find((x) => x.id === id)).filter(Boolean);
      this.pris = [];
      grouperSurfaces(ents).then((l) => { if (!l.length) return; outil3d = OUTILS3D.extruder; OUTILS3D.extruder.esquisse(l[0].id, l.slice(1), ents); });
    },
  },
  // SolidPtOn (SP) : points de contrôle des meubles (8 coins) et des esquisses ; fenêtre ou clic pour les choisir,
  // puis une flèche (ou une distance par axe) : les points bougent, la pièce s'allonge sans se déformer
  points: {
    nom: 'Points de contrôle', icone: () => ICONES.points, aide: 'SolidPtOn : déplacer des points de la pièce (3D) ou de l’esquisse',
    // SolidPtOn : tous les sommets réels. Fenêtre sur les points, clic sur une flèche = le sens, on tape la distance, Entrée.
    // Pièce dessinée (panneau libre) : on bouge les sommets de son esquisse source (le volume 3D suit). Meuble paramétrique : on étire la cote.
    debut() {
      initCAD();
      const mods = new Set(idsSel()), ents = [];
      for (const id of (cad?.sel || [])) {
        const e = projet.esquisse.entites.find((x) => x.id === id); if (!e || e.meta?.profil) continue;
        // une esquisse qui a servi à une pièce 3D (directement, ou par la surface entre les formes) → on travaille sur la pièce
        const lies = modulesDeEsquisse(e);
        if (lies.length) lies.forEach((m) => mods.add(m.id)); else ents.push(id);
      }
      this.mods = [...mods]; this.ents = ents; this.sens = null;
      if (!this.mods.length && !this.ents.length) { panneauOutil3d('Points de contrôle', '1. <b>Sélectionne d’abord</b> la pièce ou l’esquisse (clic, Maj+clic), puis SP + Entrée.'); return; }
      this.pas = this.pas || 20;
      vue.outilPoints = { points: [], choisis: new Set(), change: () => { this.sens = null; vue.outilPoints.sens = null; vue.gumballPts(); this.panneau(); }, fleche: (axe, sg) => this.choisirSens(axe, sg), tirer: (axe, mm) => this.deplacer(axe, mm) };
      this.maj(); this.panneau();
    },
    maj() {
      const pts = [];
      for (const id of this.mods) {
        const pc = vue.pointsClesModule(id, (cle) => { const pan = panDe(cle); return pan && { ...plan2dPiece(pan), poches: pan.forme?.poches }; });
        const som = pc.length ? pc : vue.sommetsModule(id), b = vue.boiteModules([id]);
        if (som.length) som.forEach((q, c) => pts.push({ cle: `${id}:${c}`, p: q }));
        else if (b) for (let c = 0; c < 8; c++) pts.push({ cle: `${id}:${c}`, p: [c & 1 ? b.max[0] : b.min[0], c & 2 ? b.max[1] : b.min[1], c & 4 ? b.max[2] : b.min[2]] });
      }
      for (const id of this.ents) {
        const e = projet.esquisse.entites.find((x) => x.id === id); if (!e) continue;
        const pl = e.plan || { type: 'sol', decal: 0 }, P = plan3dCAD(pl);
        sommets2D(e).forEach((q, c) => pts.push({ cle: `${id}:${c}`, p: P.en3d(q, decalAffichageCAD(pl)) }));
      }
      vue.outilPoints.points = pts; vue.majPoints();
    },
    panneau() {
      const o = vue.outilPoints, n = o?.choisis.size || 0, NOMS = { x: ['+X', '−X'], y: ['+Z (haut)', '−Z (bas)'], z: ['−Y (avant)', '+Y (arrière)'] };
      if (!n) { panneauOutil3d('Points de contrôle (SolidPtOn)', `${o.points.length} points · <b>Fenêtre</b> (glisser) ou clic sur les points à déplacer (Maj : ajouter, Ctrl : enlever).`); return; }
      if (!this.sens) { panneauOutil3d('Points de contrôle (SolidPtOn)', `<b>${n} point${n > 1 ? 's' : ''} choisi${n > 1 ? 's' : ''}</b> · <b>clique la flèche</b> du sens où aller.`); return; }
      const [axe, sg] = this.sens;
      const p = panneauOutil3d('Points de contrôle (SolidPtOn)', `${n} point${n > 1 ? 's' : ''} · sens <b>${NOMS[axe][sg > 0 ? 0 : 1]}</b> · <b>tape la distance puis Entrée</b>`,
        `<div class="champ"><label>Distance</label><div class="unite"><input type="text" inputmode="decimal" id="pt-pas" value="${String(this.pas).replace('.', ',')}"><span>mm</span></div></div>`);
      const champ = p.querySelector('#pt-pas');
      champ.onkeydown = (ev) => {
        ev.stopPropagation();
        if (ev.key === 'Enter') { ev.preventDefault(); const v = nombreFr(champ.value); if (v) { this.pas = Math.abs(v); this.deplacer(axe, sg * v); } }
        if (ev.key === 'Escape') { this.sens = null; vue.outilPoints.sens = null; vue.gumballPts(); this.panneau(); }
      };
      setTimeout(() => { champ.focus(); champ.select(); }, 0);
    },
    choisirSens(axe, sg) { this.sens = [axe, sg]; vue.outilPoints.sens = { i: { x: 0, y: 1, z: 2 }[axe], sg }; vue.gumballPts(); this.panneau(); },
    deplacer(axe, v) {
      const k = { x: 0, y: 1, z: 2 }[axe], o = vue.outilPoints, d3 = [0, 0, 0]; d3[k] = v;
      const choisis = o.points.filter((q) => o.choisis.has(q.cle)), par = new Map();
      for (const q of choisis) { const id = q.cle.split(':')[0]; (par.get(id) || par.set(id, []).get(id)).push(q); }
      const msgs = [], E = projet.esquisse.entites, proche = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.6;
      // bouge les sommets pris d'une esquisse, et ceux des esquisses du même plan posées aux mêmes endroits
      const bougerSurPlan = (e, pts3) => {
        const pl = e.plan || { type: 'sol', decal: 0 }, P = plan3dCAD(pl), c2 = pts3.map((p) => P.de3d(p)), [du, dv] = P.delta(d3);
        // points pris regroupés par paquets voisins (un coin arrondi = plusieurs points) : un sommet dans la boîte d'un paquet bouge aussi
        const paquets = [];
        for (const c of c2) { const pq = paquets.find((g) => g.some((q) => Math.hypot(q[0] - c[0], q[1] - c[1]) < 80)); pq ? pq.push(c) : paquets.push([c]); }
        const boites = paquets.map((g) => [Math.min(...g.map((q) => q[0])) - 0.6, Math.max(...g.map((q) => q[0])) + 0.6, Math.min(...g.map((q) => q[1])) - 0.6, Math.max(...g.map((q) => q[1])) + 0.6]);
        const test = (p) => c2.some((c) => proche(c, p)) || boites.some(([x0, x1, y0, y1]) => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1);
        let n = 0;
        for (const x of E) if (x === e || clePlanCAD(x.plan || { type: 'sol', decal: 0 }) === clePlanCAD(pl)) n += bougerSommets(x, test, [du, dv]) && (x === e || projet.modules.some((m) => m.source === x.id || (m.params?.trous || []).includes(x.id) || (m.params?.coupes || []).some((c) => c.id === x.id))) ? 1 : 0;
        return n > 0;
      };
      for (const [id, qs] of par) {
        const m = projet.modules.find((x) => x.id === id);
        if (m) {
          const src = m.typo === 'libre' && E.find((x) => x.id === m.source), pl = src && (src.plan || { type: 'sol', decal: 0 });
          const tous = o.points.filter((q) => q.cle.split(':')[0] === id), a = qs.map((q) => q.p[k]), r = tous.filter((q) => !o.choisis.has(q.cle)).map((q) => q.p[k]);
          if (!r.length) { m.position[k] += v; msgs.push(`${id} déplacé`); continue; }
          if (src && plan3dCAD(pl).axe !== k && bougerSurPlan(src, qs.map((q) => q.p))) { msgs.push(`${id} : ${qs.length} points déplacés`); continue; }
          const moy = (l) => l.reduce((x, y) => x + y, 0) / l.length;
          const signe = Math.min(...a) >= Math.max(...r) ? 1 : Math.max(...a) <= Math.min(...r) ? -1 : moy(a) >= moy(r) ? 1 : -1;
          if (etirerModule(m, axe, signe, signe * v)) msgs.push(`${id} ${signe * v > 0 ? 'allongé' : 'raccourci'} de ${Math.abs(v)} mm`); else msgs.push(`${id} : cette cote ne se règle pas`);
          continue;
        }
        const e = E.find((x) => x.id === id); if (!e) continue;
        if (bougerSurPlan(e, qs.map((q) => q.p))) msgs.push(`${id} : ${qs.length} points déplacés`); else msgs.push(`${id} : ces points ne bougent pas dans ce sens`);
      }
      histoire.nom = 'Points de contrôle'; if (cad) { cad.libelle = 'Points de contrôle'; cad.valider(); }
      recalculer(true); majEsquisse3D(this.ents);
      // on garde les mêmes points choisis (à leur nouvelle place) et le même sens
      const cibles = choisis.map((q) => q.p.map((x, t) => x + d3[t]));
      this.maj();
      o.choisis = new Set(o.points.filter((q) => cibles.some((c) => Math.hypot(c[0] - q.p[0], c[1] - q.p[1], c[2] - q.p[2]) < 0.6)).map((q) => q.cle));
      vue.majPoints(); this.panneau();
      aide(`${msgs.join(' · ')} (${v > 0 ? '+' : ''}${v} mm en ${{ x: 'X', y: 'Z', z: 'Y' }[axe]}). Ctrl+Z pour revenir.`);
    },
  },
  // RO / TO : tourner la sélection (meubles, groupes) sur les 3 axes, comme Rhino : centre (clic ou Entrée = centre de la sélection), axe, angle
  tourner: {
    nom: 'Tourner', icone: () => ICONES.rotation, aide: 'Tourner sur X, Y ou Z autour d’un point', esquisses: false,
    debut() {
      this.ids = idsSel(); this.centre = null; this.axe = null;
      if (!this.ids.length) return panneauOutil3d('Tourner', '1. <b>Sélectionne d’abord</b> ce qu’il faut tourner (clic, Maj+clic, fenêtre), puis RO + Entrée.');
      panneauOutil3d('Tourner', `1. <b>Clique le centre de rotation</b> (s’accroche aux coins, milieux, centres), ou <b>Entrée</b> = centre de la sélection · ${this.ids.join(', ')}`);
      vue.accrocheIgnore = null; vue.afficherAccroches(true);
      vue.outilPoint = { clic: (q) => q && this.choisirCentre(q.p), survol: (q, e) => { vue.marqueurAccroche(q?.p, q?.accroche); vue.etiquetteAccroche(e, q?.accroche); } };
    },
    entree() {
      if (!this.centre) { const b = vue.boiteModules(this.ids); if (b) this.choisirCentre(b.min.map((v, i) => (v + b.max[i]) / 2)); }
    },
    choisirCentre(p) {
      this.centre = p; vue.outilPoint = null; vue.afficherAccroches(false); vue.etiquetteAccroche(null); vue.marqueurAccroche(p, 'centre');
      this.panneauAxe();
    },
    panneauAxe() {
      const p = panneauOutil3d('Tourner', this.axe === null ? '2. <b>Choisis l’axe</b> : X (rouge), Y (vert, profondeur) ou Z (bleu, vertical). Touche X, Y ou Z.' : `3. Autour de <b>${NOM_AXE[this.axe]}</b> · <b>tape l’angle puis Entrée</b> (négatif = l’autre sens)`,
        `<div class="ligne-btn">${[[0, 'X', '#d62828'], [2, 'Y', '#2a9d3a'], [1, 'Z', '#1f6fd1']].map(([a, l, c]) => `<button class="btn-mini ${this.axe === a ? 'actif' : ''}" data-ro="${a}" style="color:${c};font-weight:600">${l}</button>`).join('')}</div>`
        + (this.axe === null ? '' : `<div class="champ"><label>Angle</label><div class="unite"><input type="text" inputmode="decimal" id="ro-angle" value="${fmtAngle(this.dernier ?? 90)}"><span>°</span></div></div>`));
      p.querySelectorAll('[data-ro]').forEach((b) => (b.onclick = () => { this.axe = +b.dataset.ro; this.panneauAxe(); }));
      const c = p.querySelector('#ro-angle');
      if (c) {
        c.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Escape') return finirOutil3d('Tourner annulé.'); if (ev.key !== 'Enter') return; const v = nombreFr(c.value); if (!v) return; this.dernier = v; const ids = this.ids, ctr = this.centre, axe = this.axe; finirOutil3d(); tournerSelection(ids, ctr, axe, v); };
        setTimeout(() => { c.focus(); c.select(); }, 0);
      }
    },
    touche(k) {
      if (!this.centre) return false;
      const a = { X: 0, Y: 2, Z: 1 }[k.toUpperCase()]; if (a === undefined) return false;
      this.axe = a; this.panneauAxe(); return true;
    },
  },
  // BD : différence booléenne (Rhino BooleanDifference) : le solide de base, puis le ou les solides qui percent → trou ou poche dans chaque pièce touchée
  // EC : réglage de la vue éclatée, orthogonale. Clic sur une pièce (Maj = ajouter), puis son sens ; grouper = elles bougent ensemble.
  eclater: {
    nom: 'Éclaté', icone: () => ICONES.deplacer, aide: 'Vue éclatée : sens de chaque pièce, groupes (EC)', esquisses: false,
    debut() {
      projet.eclate ||= { pieces: {}, groupes: [] };
      this.cles = [];
      const pre = idsSel(); if (sel.pieceId && sel.moduleId) this.cles = [cleEclate(sel.moduleId, sel.pieceId)]; else this.cles = pre;
      if (!(vue.eclate > 0)) { $('#eclate').value = 0.6; vue.setEclate(0.6); }
      this.panneau();
    },
    quitter() { vue.setSurlignage(null); },
    objet(s, e) {
      const mid = s.moduleId?.split('.')[0]; if (!mid) { if (!e?.shiftKey) { this.cles = []; this.panneau(); } return; }
      const c = cleEclate(mid, s.piece || s.pieceId);
      if (e?.altKey) { this.ajouter([mid], e); return; }
      this.ajouter([c], e);
    },
    esquisse(id) { const e = projet.esquisse.entites.find((x) => x.id === id); const ms = e ? modulesDeEsquisse(e) : []; if (ms.length) this.ajouter(ms.map((m) => m.id), { shiftKey: true }); },
    ajouter(cs, e) {
      if (e?.shiftKey || e?.ctrlKey) { for (const c of cs) this.cles = this.cles.includes(c) ? this.cles.filter((x) => x !== c) : [...this.cles, c]; }
      else this.cles = cs;
      // une pièce d'un groupe → tout le groupe
      const gr = (projet.eclate.groupes || []).find((g) => cs.some((c) => g.membres.includes(c)));
      if (gr && !(e?.shiftKey || e?.ctrlKey)) this.cles = [...gr.membres];
      this.panneau();
    },
    reglage(c) { return projet.eclate.pieces[c] || projet.eclate.pieces[c.split('/')[0]]; },
    groupe() { return (projet.eclate.groupes || []).find((g) => this.cles.length && this.cles.every((c) => g.membres.includes(c))); },
    appliquer(maj, nom) {
      const gr = this.groupe();
      if (gr) maj(gr); else for (const c of this.cles) maj(projet.eclate.pieces[c] ||= {});
      for (const [c, r] of Object.entries(projet.eclate.pieces)) if ((!r.sens || r.sens === 'auto') && (r.niveau || 1) === 1) delete projet.eclate.pieces[c];
      histoire.nom = nom; sauver(); vue.appliquer(); this.panneau();
    },
    panneau() {
      const E = projet.eclate, gr = this.groupe(), r = gr || (this.cles.length ? this.reglage(this.cles[0]) || {} : null);
      const S = [['auto', 'Auto'], ['+x', '+X'], ['-x', '−X'], ['-z', '+Y'], ['+z', '−Y'], ['+y', '+Z'], ['-y', '−Z'], ['fixe', 'Fixe']];
      const coul = { x: '#d62828', z: '#2a9d3a', y: '#1f6fd1' };
      const nomC = (c) => { const [m, p] = c.split('/'); const mo = projet.modules.find((x) => x.id === m); if (!p || !mo) return m; const pan = genererModule(mo).panneaux.find((x) => x.id === p); return `${m} · ${pan?.nom || p}`; };
      const etape = !this.cles.length ? '<b>Clique une pièce</b> (Maj+clic : ajouter, Alt+clic : tout le meuble, fenêtre : plusieurs meubles), puis choisis son sens.'
        : `${gr ? `Groupe <b>${gr.nom}</b> : ` : ''}<b>${this.cles.length > 3 ? this.cles.length + ' pièces' : this.cles.map(nomC).join(', ')}</b> · choisis le sens (X rouge, Y vert = profondeur, Z bleu = hauteur)`;
      const p = panneauOutil3d('Vue éclatée', etape,
        (this.cles.length ? `<div class="ligne-btn">${S.map(([k, l]) => `<button class="btn-mini ${(r?.sens || 'auto') === k ? 'actif' : ''}" data-ecs="${k}" style="${k[1] ? `color:${coul[k[1]]};font-weight:600` : ''}">${l}</button>`).join('')}</div>
          <div class="champ"><label>Distance</label><div class="ligne-btn" style="margin:0">${[1, 2, 3].map((n) => `<button class="btn-mini ${(r?.niveau || 1) === n ? 'actif' : ''}" data-ecn="${n}">×${n}</button>`).join('')}</div></div>
          <div class="ligne-btn">${gr ? `<button class="btn-mini" id="ec-degr">Dégrouper</button>` : this.cles.length > 1 ? `<button class="btn" id="ec-gr">Grouper : elles s’écartent ensemble</button>` : ''}</div>` : '')
        + `<div class="champ"><label>Écartement</label><input type="range" id="ec-k" min="0" max="1" step="0.01" value="${vue.eclate}" style="accent-color:var(--accent)"></div>`
        + ((E.groupes || []).length || Object.keys(E.pieces || {}).length ? `<div class="note" style="max-height:110px;overflow:auto">${(E.groupes || []).map((g) => `<div>▣ <a href="#" data-ecg="${g.id}">${g.nom}</a> : ${g.membres.length} pièces · ${(S.find((x) => x[0] === (g.sens || 'auto')) || S[0])[1]}${(g.niveau || 1) > 1 ? ' ×' + g.niveau : ''}</div>`).join('')}${Object.entries(E.pieces || {}).map(([c, x]) => `<div>· <a href="#" data-ecp="${c}">${nomC(c)}</a> : ${(S.find((y) => y[0] === (x.sens || 'auto')) || S[0])[1]}${(x.niveau || 1) > 1 ? ' ×' + x.niveau : ''}</div>`).join('')}</div>
          <div class="ligne-btn"><button class="btn-mini" id="ec-raz">Tout remettre en auto</button></div>` : ''));
      p.querySelectorAll('[data-ecs]').forEach((b) => (b.onclick = () => this.appliquer((x) => { x.sens = b.dataset.ecs; }, 'Éclaté : sens')));
      p.querySelectorAll('[data-ecn]').forEach((b) => (b.onclick = () => this.appliquer((x) => { x.niveau = +b.dataset.ecn; }, 'Éclaté : distance')));
      p.querySelector('#ec-k').oninput = (ev) => { $('#eclate').value = ev.target.value; vue.setEclate(parseFloat(ev.target.value)); };
      const g1 = p.querySelector('#ec-gr');
      if (g1) g1.onclick = () => {
        E.groupes = (E.groupes || []).map((g) => ({ ...g, membres: g.membres.filter((c) => !this.cles.includes(c)) })).filter((g) => g.membres.length > 1);
        const r0 = this.reglage(this.cles[0]) || {};
        let n = 1; while (E.groupes.some((g) => g.nom === 'Groupe ' + n)) n++;
        E.groupes.push({ id: 'EG' + Date.now().toString(36), nom: 'Groupe ' + n, membres: [...this.cles], sens: r0.sens || 'auto', niveau: r0.niveau || 1 });
        for (const c of this.cles) delete E.pieces[c];
        histoire.nom = 'Éclaté : grouper'; sauver(); vue.appliquer(); this.panneau();
      };
      const g2 = p.querySelector('#ec-degr');
      if (g2) g2.onclick = () => { E.groupes = E.groupes.filter((g) => g !== gr); histoire.nom = 'Éclaté : dégrouper'; sauver(); vue.appliquer(); this.panneau(); };
      p.querySelectorAll('[data-ecg]').forEach((a) => (a.onclick = (ev) => { ev.preventDefault(); this.cles = [...E.groupes.find((g) => g.id === a.dataset.ecg).membres]; this.panneau(); }));
      p.querySelectorAll('[data-ecp]').forEach((a) => (a.onclick = (ev) => { ev.preventDefault(); this.cles = [a.dataset.ecp]; this.panneau(); }));
      const rz = p.querySelector('#ec-raz');
      if (rz) rz.onclick = () => { projet.eclate = { pieces: {}, groupes: [] }; histoire.nom = 'Éclaté : tout en auto'; sauver(); vue.appliquer(); this.panneau(); };
      vue.setSurlignage(this.cles);
    },
  },
  difference: {
    nom: 'Différence booléenne', icone: () => ICONE_PERCER, aide: 'Solide de base, puis le solide qui perce (BD)', esquisses: false,
    debut() {
      const pre = [...new Set([...idsSel(), ...(cad?.sel || []).flatMap((x) => { const e = projet.esquisse.entites.find((y) => y.id === x); return e ? modulesDeEsquisse(e).map((m) => m.id) : []; })])];
      this.base = pre[0] || null; this.coupe = new Set(pre.slice(1)); this.garder = !!this.garder;
      this.traverser(); this.panneau();
    },
    panneau() {
      const etape = !this.base ? '1. <b>Clique le solide de base</b> (celui à percer).'
        : !this.coupe.size ? `2. Base : <b>${this.base}</b>. <b>Clique le ou les solides qui percent</b>, puis Entrée.`
        : `Base <b>${this.base}</b> − <b>${[...this.coupe].join(', ')}</b> · Entrée ou « Faire la différence ».`;
      const p = panneauOutil3d('Différence booléenne', etape, `<label class="champ-case"><input type="checkbox" id="bd-garder" ${this.garder ? 'checked' : ''}> Garder le solide qui perce</label>
        <div class="ligne-btn"><button class="btn" id="bd-go" ${this.base && this.coupe.size ? '' : 'disabled'}>Faire la différence</button></div>`);
      p.querySelector('#bd-garder').onchange = (ev) => (this.garder = ev.target.checked);
      p.querySelector('#bd-go').onclick = () => this.faire();
    },
    objet(s) {
      if (!s.moduleId) return;
      const id = s.moduleId.split('.')[0];
      if (!this.base) this.base = id;
      else if (id === this.base) return aide('Différence : c’est la base. Clique le solide qui perce (la base est en transparence, on clique à travers).');
      else this.coupe.has(id) ? this.coupe.delete(id) : this.coupe.add(id);
      const l = [this.base, ...this.coupe].filter(Boolean);
      sel = { ...sel, moduleId: l[0] || null, pieceId: null, multi: l.length > 1 ? l : undefined }; vue.selectionner(sel);
      this.traverser();
      this.panneau();
    },
    // la base devient transparente et ne prend plus les clics : on attrape le perceur même caché dans la matière
    traverser(fin) {
      for (const [k, m] of Object.entries(vue.mesh || {})) {
        const lui = !fin && this.base && k.split('/')[0] === this.base;
        if (lui && !m.userData.bdRay) { m.userData.bdRay = m.raycast; m.raycast = () => {}; m.userData.bdMat = m.material; m.material = m.material.clone(); m.material.transparent = true; m.material.opacity = 0.3; m.material.depthWrite = false; }
        if (!lui && m.userData.bdRay) { m.raycast = m.userData.bdRay; delete m.userData.bdRay; m.material.dispose?.(); m.material = m.userData.bdMat; delete m.userData.bdMat; }
      }
    },
    quitter() { this.traverser(true); },
    // clic sur le tracé d'une pièce extrudée = la pièce
    esquisse(id) { const e = projet.esquisse.entites.find((x) => x.id === id), ms = e ? modulesDeEsquisse(e).filter((m) => m.id !== this.base) : []; if (ms[0]) this.objet({ moduleId: ms[0].id }); else if (e && this.base) aide('Différence : clique le solide (pas l’esquisse seule).'); },
    entree() { if (this.base && this.coupe.size) this.faire(); },
    faire() {
      const C = globalThis.ClipperLib, K = 1000, cles = Object.keys(vue.mesh || {});
      const clesB = cles.filter((k) => k.split('/')[0] === this.base), clesC = cles.filter((k) => this.coupe.has(k.split('/')[0]));
      const mo = projet.modules.find((m) => m.id === this.base), id = 'BD-' + [...this.coupe].join('-'), touchees = [], dedans = [];
      if (!mo || !clesC.length || !C) return aide('Différence : solides introuvables.');
      for (const cle of clesB) {
        const pan = panDe(cle), r = pan && vue.empreinteDans(cle, clesC); if (!r) continue;
        const F = plan2dPiece(pan), axe = { face: 2, plat: 1, cote: 0 }[F.orientation || 'plat'], lo = r.bb[0][axe], hi = r.bb[1][axe];
        const vs = r.tris.flat().map((q) => q[axe]), cmin = Math.min(...vs), cmax = Math.max(...vs);
        if (!(cmax > lo + 0.01 && cmin < hi - 0.01)) continue;
        // silhouette du solide qui perce, vue dans l'épaisseur de la pièce, limitée à la pièce
        const c = new C.Clipper(), sil = new C.Paths();
        for (const t of r.tris) {
          let p2 = t.map((q) => versContour(F, q)); const a = (p2[1][0] - p2[0][0]) * (p2[2][1] - p2[0][1]) - (p2[2][0] - p2[0][0]) * (p2[1][1] - p2[0][1]);
          if (Math.abs(a) < 1e-4) continue; if (a < 0) p2 = p2.reverse();
          c.AddPath(p2.map(([x, y]) => ({ X: Math.round(x * K), Y: Math.round(y * K) })), C.PolyType.ptSubject, true);
        }
        c.Execute(C.ClipType.ctUnion, sil, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
        const c2 = new C.Clipper(), sol = new C.Paths();
        c2.AddPaths(sil, C.PolyType.ptSubject, true);
        c2.AddPaths(F.contours.map((cc) => cc.map(([x, y]) => ({ X: Math.round(x * K), Y: Math.round(y * K) }))), C.PolyType.ptClip, true);
        c2.Execute(C.ClipType.ctIntersection, sol, C.PolyFillType.pftNonZero, C.PolyFillType.pftEvenOdd);
        const propre = C.Clipper.CleanPolygons(sol, 0.05 * K).filter((q) => q.length > 2 && Math.abs(C.Clipper.Area(q)) > 0.5 * K * K);
        if (!propre.length) continue;
        const contours = contoursPourExtrusionCAD([{ type: 'region', contours: propre.map((q) => q.map((w) => [Math.round(w.X / K * 100) / 100, Math.round(w.Y / K * 100) / 100])) }]);
        const tol = 0.05, haut = cmax >= hi - tol, bas = cmin <= lo + tol;
        if (!haut && !bas) { dedans.push(cle); continue; }
        const prof = haut && bas ? 0 : haut ? hi - cmin : cmax - lo;
        const pid = cle.split('/')[1], s = (mo.surcharges ||= {})[pid] ||= {};
        s.decoupes = [...(s.decoupes || []).filter((d) => d.id !== id), { id, contours, prof: Math.round(prof * 100) / 100, cote: haut ? 'haut' : 'bas' }];
        touchees.push(`${pid}${prof ? ` (poche ${String(Math.round(prof * 10) / 10).replace('.', ',')} mm)` : ''}`);
      }
      if (!touchees.length) return aide(dedans.length ? 'Différence : le solide qui perce est enfermé dans l’épaisseur, il ne débouche sur aucune face.' : 'Différence : les solides ne se touchent pas.');
      histoire.nom = 'Différence booléenne'; this.traverser(true);
      if (!this.garder) [...this.coupe].forEach((x) => supprimer(projet, x));
      finirOutil3d(); choisir({ moduleId: this.base, pieceId: null });
      recalculer(true);
      aide(`Différence faite dans ${this.base} : ${touchees.join(', ')}. Ctrl+Z pour revenir.`);
    },
  },
  // RC : récupérer la courbe du bord extérieur d'une face (DupFaceBorder) : sélection d'une esquisse fermée, ou clic sur une face de pièce
  recuperer: {
    nom: 'Récupérer la courbe', icone: () => ICONES.ligne, aide: 'Bord extérieur d’une face ou d’une forme → courbe fermée',
    debut() {
      const pre = esquissesFermeesChoisies();
      if (pre.length) {
        initCAD();
        const ids = pre.map((e) => cad.ajouter({ type: 'poly', ferme: true, pts: bordExterieurCAD(contoursFermesCAD(e)).map((q) => q.map((v) => Math.round(v * 100) / 100)), calque: e.calque, ...(e.plan ? { plan: { ...e.plan } } : {}) }).id);
        return this.fin(ids);
      }
      panneauOutil3d('Récupérer la courbe', '1. <b>Clique la face</b> dont tu veux le bord extérieur (dessus, côté, chant…) : ses bords s’allument en bleu. Ou sélectionne d’abord une esquisse.');
      vue.outilFace = {
        survol: (f) => vue.apercuAretes(f ? f.segments.map((x) => ({ a: x.a, b: x.b, couleur: 0x1e88ff })) : []),
        clic: (f) => {
          if (!f) return;
          const c = bordExterieurCAD(bouclesCAD(f.segments.map((x) => [x.a2, x.b2])));
          if (!c) return aide('Récupérer la courbe : pas de bord fermé sur cette face.');
          initCAD();
          this.fin([cad.ajouter({ type: 'poly', ferme: true, pts: c.map((q) => q.map((v) => Math.round(v * 100) / 100)), plan: { ...f.plan } }).id]);
        },
      };
    },
    fin(ids) {
      cad.libelle = 'Récupérer la courbe'; cad.valider();
      finirOutil3d(`Courbe extérieure récupérée (${ids.join(', ')}) : fermée, prête pour Extruder forme.`);
      cad.sel = ids; esqSel = ids[0]; sel = { moduleId: null, pieceId: null, ouverts: sel.ouverts, calques: sel.calques };
      vue.selectionner(sel); majEsquisse3D(ids); afficherInspecteur();
    },
  },
  esquisseFace: {
    nom: 'Esquisse sur une face', icone: () => ICONES.ligne, aide: 'Dessiner sur la face d’une pièce, puis extruder ou couper',
    debut() {
      panneauOutil3d('Esquisse sur une face', '1. <b>Clique la face</b> d’une pièce (dessus, côté, chant, avant…) : ses bords s’allument en bleu, puis le Dessin s’ouvre face à elle.');
      vue.outilFace = {
        survol: (f) => vue.apercuAretes(f ? f.segments.map((x) => ({ a: x.a, b: x.b, couleur: 0x1e88ff })) : []),
        clic: (f) => { if (!f) return; finirOutil3d(); ouvrirEsquisseFace(f); },
      };
    },
  },
  extruder: {
    nom: 'Extruder', icone: () => ICONES.extruder, aide: 'Esquisse fermée → panneau 3D',
    // Extruder la FORME entière : l'esquisse déjà sélectionnée (plusieurs fermées → fusionnées), sinon on clique son trait ou dedans.
    // Pas de surfaces entre les traits ici (c'est « Extruder entre »).
    debut() {
      const E = projet.esquisse.entites, pre = (cad?.sel || []).map((id) => E.find((x) => x.id === id)).filter((e) => e && !e.meta?.profil && e.type !== 'texte');
      const fermees = pre.filter((e) => contoursFermesCAD(e).length);
      if (fermees.length > 1) return void grouperSurfaces(fermees).then((l) => l.length && this.esquisse(l[0].id, l.slice(1), fermees));
      if (pre.length) return this.esquisse((fermees[0] || pre[0]).id);
      panneauOutil3d('Extruder la forme', '1. <b>Clique la forme</b> à extruder : son trait, ou dedans. Elle est prise entière. Si plusieurs traits se touchent, choisis dans la liste. <br>Pour les surfaces entre les formes : bouton <b>Extruder entre</b>.');
    },
    esquisse(id, autres = [], toutes = null) {
      vue.outilZone = null; vue.apercuZone(null);
      let e = projet.esquisse.entites.find((x) => x.id === id);
      // courbe ouverte (ex. 2 droites + 2 arcs) : on joint toute seule la chaîne qui se referme, comme Rhino
      if (!contoursFermesCAD(e).length) { const j = joindreAuto(e); if (j) { e = j; id = j.id; aide('Courbes jointes en un contour fermé (' + j.id + ').'); } }
      const ids = [id, ...autres.map((x) => x.id)];
      majEsquisse3D(ids); if (cad) cad.sel = ids;
      const p = panneauOutil3d('Extruder', autres.length ? `2. Règle puis <b>Extruder</b> : <b>${ids.length} pièces</b>, une par surface (${ids.join(', ')})` : `2. Règle puis <b>Extruder</b> (esquisse ${id})`);
      const c = carteExtrusion(e, { autres, toutes });
      c.querySelector('.carte-titre')?.remove();
      p.appendChild(c);
      const go = c.querySelector('#xt-go');
      if (go) { const f = go.onclick; go.onclick = () => { f(); if (outil3d) finirOutil3d('Extrudé. Clique Extruder à nouveau pour une autre esquisse.'); }; }
    },
  },
  percer: {
    nom: 'Percer', icone: () => ICONE_PERCER, aide: 'Enlever une forme dans un panneau',
    debut() { this.trou = null; panneauOutil3d('Percer', '1. <b>Clique la surface fermée</b> (orange au survol) ou l’esquisse fermée qui fait le trou ou la découpe.'); activerZones((id) => this.esquisse(id)); },
    esquisse(id) {
      vue.outilZone = null; vue.apercuZone(null);
      const e = projet.esquisse.entites.find((x) => x.id === id);
      if (!contoursFermesCAD(e).length) return panneauOutil3d('Percer', 'Cette esquisse est ouverte. <b>Clique une esquisse fermée.</b>');
      this.trou = id; majEsquisse3D([id]);
      panneauOutil3d('Percer', `2. <b>Clique le panneau</b> à percer (un panneau extrudé d’une esquisse) · trou : ${id}`);
    },
    objet(s) {
      if (!this.trou) return;
      const m = projet.modules.find((x) => x.id === s.moduleId);
      if (!m || m.typo !== 'libre' || !m.source) return panneauOutil3d('Percer', 'Percer s’applique aux panneaux extrudés d’une esquisse. <b>Clique un de ces panneaux</b>, ou Annuler.');
      if (m.source === this.trou) return panneauOutil3d('Percer', 'C’est l’esquisse du panneau lui-même. <b>Clique un autre panneau.</b>');
      m.params.trous = [...new Set([...(m.params.trous || []), this.trou])];
      recalculer(true);
      finirOutil3d(`${m.id} percé par l’esquisse ${this.trou}. Le trou suit l’esquisse ; on le retire dans les réglages du panneau.`);
    },
  },
  // Aligner (AL) : objets à aligner, puis le mode, puis la référence
  aligner: {
    nom: 'Aligner', icone: () => ICONES.aligner, aide: 'Aligner un meuble à droite, à gauche, en haut ou en bas d’un point', esquisses: false,
    // Comme le Dessin : objet déjà sélectionné (ou on le clique), une lettre R L T B C, puis un seul clic à l'endroit visé.
    // R / L / T / B suivent l'écran de la vue où l'on clique (en perspective : l'axe X, Y ou Z le plus proche).
    debut() { this.mode = null; this.reperes(); if (idsSel().length || this.esqs().length) this.lettre(); else panneauOutil3d('Aligner', '1. <b>Clique l’objet ou l’esquisse à aligner</b> (Maj+clic pour plusieurs).'); },
    // repères d'accroche visibles dès le début (coins, milieux, centres), sauf sur ce qu'on aligne
    reperes() { vue.accrocheIgnore = new Set(idsSel()); vue.afficherAccroches(true); },
    esqs() { return (cad?.sel || []).filter((eid) => projet.esquisse.entites.some((x) => x.id === eid && !x.meta?.profil)); },
    esquisse(id, e) {
      initCAD();
      cad.sel = e?.shiftKey || e?.ctrlKey ? (cad.sel.includes(id) ? cad.sel.filter((x) => x !== id) : [...cad.sel, id]) : [id];
      if (!(e?.shiftKey || e?.ctrlKey)) { sel = { ...sel, moduleId: null, pieceId: null, multi: undefined }; vue.selectionner(sel); }
      majEsquisse3D(cad.sel);
      if (!this.mode) this.lettre();
    },
    objet(s, e) {
      if (!s.moduleId) return;
      const id = s.moduleId.split('.')[0], l = new Set(e?.shiftKey || e?.ctrlKey ? idsSel() : []);
      if (!(e?.shiftKey || e?.ctrlKey) && cad) { cad.sel = []; majEsquisse3D([]); }
      l.has(id) && (e?.shiftKey || e?.ctrlKey) ? l.delete(id) : l.add(id);
      sel = { ...sel, moduleId: [...l][0] || null, pieceId: null, multi: l.size > 1 ? [...l] : undefined }; vue.selectionner(sel);
      this.reperes();
      if (!this.mode) this.lettre();
    },
    lettre() {
      const p = panneauOutil3d('Aligner', `<b>R L T B</b> (droite, gauche, haut, bas), <b>H</b> centrer ↔, <b>V</b> centrer ↕, <b>C</b> les deux, puis <b>clique où l’aligner</b> · ${[...idsSel(), ...this.esqs()].join(', ')}`,
        `<div class="ligne-btn">${[['R', 'Droite'], ['L', 'Gauche'], ['T', 'Haut'], ['B', 'Bas'], ['H', 'Centrer à l’horizontale (glisse ↔)'], ['V', 'Centrer à la verticale (glisse ↕)'], ['C', 'Centrer dans les deux sens']].map(([k, n]) => `<button class="btn-mini ${this.mode === k ? 'actif' : ''}" data-al="${k}" title="${n}">${k}</button>`).join('')}</div>`);
      p.querySelectorAll('[data-al]').forEach((b) => (b.onclick = () => this.touche(b.dataset.al)));
    },
    touche(k) {
      k = k.toUpperCase();
      if (!'RLTBCVH'.includes(k) || (!idsSel().length && !this.esqs().length)) return false;
      this.mode = k; this.lettre();
      vue.accrocheIgnore = new Set(idsSel());
      vue.outilPoint = { clic: (q, e, v) => this.clic(q, v), survol: (q, e) => { vue.marqueurAccroche(q?.p, q?.accroche); vue.etiquetteAccroche(e, q?.accroche); } };
      vue.afficherAccroches(true);
      aide(`Aligner (${NOMS_ALIGNER[k]}) : clique l’endroit visé, dans n’importe quelle vue. Ça s’accroche aux coins, aux milieux des arêtes et aux centres des pièces et des faces (rond barré).`);
      return true;
    },
    clic(q, v) {
      if (!q) return aide('Aligner : clique sur une pièce, une esquisse ou le sol.');
      const ids = idsSel(), esqs = this.esqs(), bx = vue.boiteSelection(ids, esqs);
      if (!bx) return;
      const { droite, haut } = vue.axesEcran(v), d = [0, 0, 0];
      const bord = (a, cote) => (cote > 0 ? (a.s > 0 ? bx.max[a.k] : bx.min[a.k]) : a.s > 0 ? bx.min[a.k] : bx.max[a.k]);
      const m = this.mode;
      if (m === 'R') d[droite.k] = q.p[droite.k] - bord(droite, 1);
      if (m === 'L') d[droite.k] = q.p[droite.k] - bord(droite, -1);
      if (m === 'T') d[haut.k] = q.p[haut.k] - bord(haut, 1);
      if (m === 'B') d[haut.k] = q.p[haut.k] - bord(haut, -1);
      if (m === 'C') for (const a of [droite, haut]) d[a.k] = q.p[a.k] - (bx.min[a.k] + bx.max[a.k]) / 2;
      // comme Rhino : H = centre horizontal (on glisse à gauche/droite), V = centre vertical (on glisse en haut/bas)
      if (m === 'H') d[droite.k] = q.p[droite.k] - (bx.min[droite.k] + bx.max[droite.k]) / 2;
      if (m === 'V') d[haut.k] = q.p[haut.k] - (bx.min[haut.k] + bx.max[haut.k]) / 2;
      const r = d.map((t) => Math.round(t * 10) / 10);
      for (const x of projet.modules.filter((y) => ids.includes(y.id))) x.position = x.position.map((t, i) => Math.round((t + r[i]) * 10) / 10);
      if (esqs.length) vue.onGlisserEsquisse(esqs, r, true, true);
      histoire.nom = `Aligner ${[...ids, ...esqs].join(', ')}`;
      recalculer(true);
      const f = (t) => String(t).replace('.', ',');
      finirOutil3d(`${[...ids, ...esqs].join(', ')} aligné (${NOMS_ALIGNER[m]}) : X ${f(r[0])} · haut. ${f(r[1])} · Z ${f(r[2])} mm. Ctrl+Z pour revenir.`);
    },
  },
  // Copier (CO), comme Rhino : point de base, puis chaque clic pose une copie ; ou une distance tapée sur un axe. Échap pour finir.
  copier: {
    nom: 'Copier', icone: () => ICONES.deplacer, aide: 'Copier la sélection, plusieurs fois', esquisses: true,
    debut() {
      this.base = null; this.axe = 0;
      this.src = selection3D();
      if (!this.src.mods.length && !this.src.ents.length) return panneauOutil3d('Copier', '1. <b>Sélectionne ce qu’il faut copier</b> (clic, Maj+clic, fenêtre), puis relance CO.');
      panneauOutil3d('Copier', `1. <b>Clique le point de base</b> (s’accroche aux coins et aux points) · ${this.src.mods.length + this.src.ents.length} objet(s)`);
      vue.outilPoint = { clic: (q, e, v) => this.clic(q, v), survol: (q, e, v) => this.survol(q, v) };
    },
    // vue de dessus / face / côté : la profondeur cachée ne compte pas (comme le plan de construction de Rhino)
    ecart(q, v) {
      let d = q.p.map((t, i) => t - this.base[i]);
      if (v && v.type !== 'perspective') { const n = v.camera.getWorldDirection(v.camera.position.clone()); const c = d[0] * n.x + d[1] * n.y + d[2] * n.z; d = [d[0] - c * n.x, d[1] - c * n.y, d[2] - c * n.z]; }
      return d.map((t) => Math.round(t * 10) / 10);
    },
    panneau(n = 0) {
      const p = panneauOutil3d('Copier', `2. <b>Clique où poser chaque copie</b>, ou tape une distance puis Entrée · ${n} copie(s) · Échap pour finir`,
        `<div class="ligne-btn"><div class="segment" id="cp-axe">${['X', 'Y (haut.)', 'Z'].map((l, i) => `<button data-ax="${i}" class="${this.axe === i ? 'actif' : ''}">${l}</button>`).join('')}</div><input type="number" id="cp-dist" placeholder="distance mm" style="width:110px"></div>`);
      p.querySelectorAll('[data-ax]').forEach((b) => (b.onclick = () => { this.axe = +b.dataset.ax; this.panneau(this.n); }));
      const inp = p.querySelector('#cp-dist');
      inp.onkeydown = (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') return finirOutil3d(`${this.n} copie(s) posée(s).`);
        if (e.key !== 'Enter') return;
        const v = parseFloat(inp.value.replace(',', '.'));
        if (!Number.isFinite(v)) return;
        const d = [0, 0, 0]; d[this.axe] = v;
        this.poser(d); inp.value = ''; inp.focus();
      };
      setTimeout(() => inp.focus(), 0);
    },
    survol(q, v) {
      if (!q || !this.base) return;
      const d = this.ecart(q, v);
      this.axe = [0, 1, 2].reduce((a, b) => (Math.abs(d[b]) > Math.abs(d[a]) ? b : a), 0);
      document.querySelectorAll('#cp-axe [data-ax]').forEach((b) => b.classList.toggle('actif', +b.dataset.ax === this.axe));
      vue.apercuMesure(this.base, this.base.map((t, i) => t + d[i]));
    },
    clic(q, v) {
      if (!q) return aide('Copier : clique sur une pièce, une esquisse ou le sol.');
      if (!this.base) { this.base = q.p; this.n = 0; return this.panneau(0); }
      this.poser(this.ecart(q, v));
    },
    poser(d) {
      histoire.nom = 'Copier';
      const r = copierObjets3D(this.src.mods, this.src.ents, d);
      this.n = (this.n || 0) + 1;
      recalculer(true);
      aide(`Copie ${this.n} posée (X ${d[0]} · haut. ${d[1]} · Z ${d[2]} mm). Clique pour une autre, Échap pour finir.`);
      this.dernier = r;
      this.panneau(this.n);
    },
  },
  // Mesure : distance entre deux points (accrochés aux coins des pièces et aux points des esquisses), dans n'importe quelle vue
  mesure: {
    nom: 'Mesurer', icone: () => ICONES.echelle1d, aide: 'Distance entre deux points',
    // Ortho (par défaut) : cote horizontale ou verticale dans la vue (X, Y ou Z), pas de 45° ; Aligné : vraie distance oblique.
    // F8 ou Maj maintenue basculent Ortho / Aligné, comme Rhino.
    debut() {
      this.a = null; this.mode ||= 'ortho';
      this.etape('1. <b>Clique le premier point</b> (accroche magnétique : □ coin, △ milieu, ○ arête, ✕ face).');
      vue.outilPoint = { clic: (q, e, v) => this.clic(q, e, v), survol: (q, e, v) => this.survol(q, e, v) };
      this.touche = (k) => { if (k === 'F8') { this.mode = this.mode === 'ortho' ? 'aligne' : 'ortho'; this.etape(); return true; } return false; };
    },
    etape(t) {
      if (t) this.texteEtape = t;
      const p = panneauOutil3d('Mesurer', this.texteEtape, `<div class="segment" id="mes-mode"><button data-m="ortho" class="${this.mode === 'ortho' ? 'actif' : ''}" title="Horizontale ou verticale (pas de 45°)">⊾ Ortho</button><button data-m="aligne" class="${this.mode === 'aligne' ? 'actif' : ''}" title="Vraie distance oblique">⟋ Aligné</button></div> <small>F8 ou Maj : bascule</small><div class="note" id="o3-mes"></div>${this.boutons || ''}`);
      p.querySelectorAll('#mes-mode [data-m]').forEach((b) => (b.onclick = () => { this.mode = b.dataset.m; this.etape(); }));
      p.querySelector('#mes-der')?.addEventListener('click', () => { projet.mesures.pop(); vue.setMesures(projet.mesures); sauver(); });
      p.querySelector('#mes-tout')?.addEventListener('click', () => { projet.mesures = []; vue.setMesures([]); sauver(); });
      return p;
    },
    // second point contraint : en Ortho, sur un axe de l'écran (droite / haut) ou à 45° ; en perspective, sur l'axe X, Y ou Z le plus long
    contraindre(b, e, v) {
      const ortho = (this.mode === 'ortho') !== !!e?.shiftKey, a = this.a, d = b.map((t, i) => t - a[i]);
      if (!ortho) return b;
      if (v.type === 'perspective') { const k = [0, 1, 2].reduce((x, y) => (Math.abs(d[y]) > Math.abs(d[x]) ? y : x), 0); return a.map((t, i) => (i === k ? b[i] : t)); }
      const { droite, haut } = vue.axesEcran(v), dx = d[droite.k], dy = d[haut.k];
      const ang = Math.round((Math.atan2(dy, dx) * 180) / Math.PI / 45) * 45, r = [...a];
      if (ang % 180 === 0) r[droite.k] = a[droite.k] + dx;
      else if (ang % 90 === 0) r[haut.k] = a[haut.k] + dy;
      else { const L = (Math.abs(dx) + Math.abs(dy)) / 2; r[droite.k] = a[droite.k] + Math.sign(dx) * L; r[haut.k] = a[haut.k] + Math.sign(dy) * L; }
      return r;
    },
    texte(a, b) {
      const f = (v) => String(Math.round(v * 10) / 10).replace('.', ','), d = b.map((x, i) => x - a[i]);
      return `<b style="font-size:15px">${f(Math.hypot(...d))} mm</b><br>ΔX ${f(Math.abs(d[0]))} · ΔY (haut.) ${f(Math.abs(d[1]))} · ΔZ ${f(Math.abs(d[2]))}`;
    },
    survol(q, e, v) {
      vue.marqueurAccroche(q?.p, q?.accroche);
      if (!q || !this.a) return;
      const b = this.contraindre(q.p, e, v);
      vue.apercuMesure(this.a, b);
      const t = $('#o3-mes'); if (t) t.innerHTML = this.texte(this.a, b) + (q.accroche ? ' · accroché : ' + q.accroche : '') + ((this.mode === 'ortho') !== !!e?.shiftKey ? ' · ortho' : ' · aligné');
    },
    clic(q, e, v) {
      if (!q) return aide('Clique sur une pièce, une esquisse ou le sol.');
      if (!this.a) { this.a = q.p; this.etape('2. <b>Clique le second point</b>.'); return; }
      const b = this.contraindre(q.p, e, v), res = this.texte(this.a, b);
      vue.apercuMesure(null);
      // la cote reste posée (enregistrée avec le projet, Ctrl+Z la retire)
      (projet.mesures ||= []).push({ a: this.a.map((x) => Math.round(x * 100) / 100), b: b.map((x) => Math.round(x * 100) / 100) });
      vue.setMesures(projet.mesures); sauver();
      this.a = null;
      this.boutons = '<div class="ligne-btn"><button class="btn-mini" id="mes-der">Retirer la dernière</button><button class="btn-mini danger" id="mes-tout">✕ Retirer toutes les cotes</button></div>';
      this.etape('Cote posée. <b>Clique un nouveau premier point</b> pour une autre, Échap pour finir.');
      const t = $('#o3-mes'); if (t) t.innerHTML = res;
      $('#aide').innerHTML = 'Mesure : ' + res.replace(/<br>/, ' · ');
    },
  },

  // Rectangle vu de dessus, posé au sol, tracé directement dans la 3D (vue de dessus ou perspective) : une esquisse comme dans le Dessin
  rectangle: {
    nom: 'Rectangle', icone: () => ICONES.rectangle, aide: 'Rectangle au sol, vu de dessus',
    debut(note = '') {
      this.a = null; this.dernier = null;
      panneauOutil3d('Rectangle au sol', `${note}1. <b>Clique le premier coin</b> au sol, dans la vue de dessus ou la perspective. Tu enchaînes les rectangles ; Échap pour finir.`);
      vue.outilSol = { clic: (p) => this.clic(p), survol: (p) => this.survol(p) };
    },
    coin(p) { const g = reglagesCAD.osnap?.grille ? reglagesCAD.grille || 5 : 1; return [Math.round(p[0] / g) * g, Math.round(p[2] / g) * g]; },
    survol(p) {
      if (!p || !this.a) return;
      const [x0, z0] = this.a, [x1, z1] = this.coin(p);
      this.dernier = [x1, z1];
      vue.apercuSol([[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]]);
      const t = $('#o3-dims'); if (t) t.textContent = `${Math.abs(x1 - x0)} × ${Math.abs(z1 - z0)} mm`;
    },
    clic(p) {
      if (!p) return aide('Cette vue regarde le sol de profil : trace dans la vue de dessus ou la perspective.');
      if (!this.a) {
        this.a = this.coin(p);
        const pn = panneauOutil3d('Rectangle au sol', `2. <b>Clique le coin opposé</b> (<span id="o3-dims">0 × 0 mm</span>), ou tape les cotes puis Entrée.`,
          `<div class="trio" style="grid-template-columns:1fr 1fr"><div><label>Largeur (X)</label><input type="number" id="o3-l" placeholder="mm"></div><div><label>Profondeur</label><input type="number" id="o3-p" placeholder="mm"></div></div>`);
        pn.querySelectorAll('#o3-l, #o3-p').forEach((i) => (i.onkeydown = (ev) => {
          if (ev.key !== 'Enter') return;
          const l = parseFloat($('#o3-l').value), pr = parseFloat($('#o3-p').value);
          if (!(l > 0 && pr > 0)) return aide('Tape la largeur et la profondeur (mm), puis Entrée.');
          const d = this.dernier || [this.a[0] + 1, this.a[1] + 1];
          this.creer(this.a, [this.a[0] + Math.sign(d[0] - this.a[0] || 1) * l, this.a[1] + Math.sign(d[1] - this.a[1] || 1) * pr]);
        }));
        return;
      }
      this.creer(this.a, this.coin(p));
    },
    creer(a, b) {
      const w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]);
      if (!(w > 0 && h > 0)) return aide('Le rectangle est plat : clique un coin opposé qui n’est pas sur la même ligne.');
      initCAD();
      const n = cad.ajouter({ type: 'rect', x: Math.min(a[0], b[0]), y: Math.min(-a[1], -b[1]), w, h, plan: { type: 'sol', decal: 0 } });
      cad.sel = [n.id]; cad.libelle = `Rectangle ${w} × ${h} (3D)`; cad.valider();
      vue.apercuSol(null); majEsquisse3D([n.id]);
      this.debut(`<span style="color:#2f7a3c">${n.id} créé : ${w} × ${h} mm. Double-clic dessus pour changer ses cotes.</span><br>`);
    },
  },
  // Texte au sol (nom de zone, repère) posé depuis la 3D
  texte: {
    nom: 'Texte', icone: () => ICONES.texte, aide: 'Texte posé au sol',
    debut(note = '') {
      this.p = null;
      panneauOutil3d('Texte au sol', `${note}1. <b>Clique où poser le texte</b> (son coin bas gauche), dans la vue de dessus ou la perspective.`);
      vue.outilSol = { clic: (p) => this.clic(p) };
    },
    clic(p) {
      if (!p) return aide('Cette vue regarde le sol de profil : clique dans la vue de dessus ou la perspective.');
      this.p = [Math.round(p[0]), Math.round(-p[2])];
      const pn = panneauOutil3d('Texte au sol', `2. <b>Tape le texte</b>, sa hauteur, puis Entrée.`,
        `<div class="champ"><label>Texte</label><input type="text" id="o3-t" value="${ech(reglagesCAD.dernierTexte || '')}" placeholder="ex. Cuisine, Zone stock…"></div>
         <div class="champ"><label>Hauteur des lettres</label><div class="unite"><input type="number" id="o3-h" value="${reglagesCAD.hauteurTexte ?? 100}"><span>mm</span></div></div>
         <button class="btn btn-plein" id="o3-poser">Poser le texte</button>`);
      const poser = () => {
        const t = $('#o3-t').value.trim(), h = parseFloat($('#o3-h').value);
        if (!t || !(h > 0)) return aide('Tape un texte et une hauteur.');
        reglagesCAD.dernierTexte = t; reglagesCAD.hauteurTexte = h; sauverReglagesCAD();
        initCAD();
        const n = cad.ajouter({ type: 'texte', x: this.p[0], y: this.p[1], texte: t, h, angle: 0, plan: { type: 'sol', decal: 0 } });
        cad.sel = [n.id]; cad.libelle = `Texte « ${t} »`; cad.valider(); majEsquisse3D([n.id]);
        this.debut(`<span style="color:#2f7a3c">« ${ech(t)} » posé (${n.id}). Double-clic dessus pour le modifier.</span><br>`);
      };
      pn.querySelector('#o3-poser').onclick = poser;
      pn.querySelectorAll('input').forEach((i) => (i.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') poser(); if (ev.key === 'Escape') finirOutil3d('Outil annulé.'); }));
      $('#o3-t').focus(); $('#o3-t').select();
    },
  },
  conge: { nom: 'Congé', icone: () => ICONES.conge, aide: 'Arrondir un angle d’un panneau', debut() { angle3d(this, 'Congé', 'Rayon', 'dernierRayon', 20); }, objet(s) { this.clic(s); } },
  chanfrein: { nom: 'Chanfrein', icone: () => ICONES.chanfrein, aide: 'Couper un angle d’un panneau', debut() { angle3d(this, 'Chanfrein', 'Distance', 'dernierChanfrein', 10); }, objet(s) { this.clic(s); } },
};
// Congé / chanfrein en 3D, sur n'importe quelle pièce : un angle (clic près de l'angle), tous les angles,
// ou les arêtes de l'épaisseur (chant arrondi). Panneau extrudé d'une esquisse : les angles se font dans l'esquisse.
function angle3d(o, nom, lab, cle, defaut) {
  const t = nom === 'Congé' ? 'conge' : 'chanfrein';
  o.mode ||= 'angle';
  const p = panneauOutil3d(nom, `Choisis où, la valeur, puis <b>clique la pièce</b>${o.mode === 'angle' ? ' <b>près de l’angle</b>' : ''}. Tu peux enchaîner les clics ; Échap pour finir.`,
    `<div class="segment" id="o3-mode"><button data-m="angle">Un angle</button><button data-m="tous">Tous les angles</button><button data-m="aretes">Arêtes de l’épaisseur</button></div>
     <div class="champ"><label>${o.mode === 'aretes' ? (t === 'conge' ? 'Rayon du chant' : 'Chanfrein du chant') : lab}</label><div class="unite"><input type="number" id="o3-v" value="${reglagesCAD[cle + (o.mode === 'aretes' ? 'A' : '')] ?? (o.mode === 'aretes' ? 3 : defaut)}"><span>mm</span></div></div>
     ${o.mode === 'aretes' ? `<div class="champ"><label>Côté</label><div class="segment" id="o3-cote">${[['haut', 'Dessus / avant'], ['bas', 'Dessous / arrière'], ['deux', 'Les deux']].map(([k, l]) => `<button data-c="${k}" class="${(o.cote || 'haut') === k ? 'actif' : ''}">${l}</button>`).join('')}</div></div>` : ''}
     <input type="checkbox" id="o3-tous" hidden ${o.mode === 'tous' ? 'checked' : ''}>`);
  p.querySelectorAll('#o3-cote [data-c]').forEach((b) => (b.onclick = () => { o.cote = b.dataset.c; angle3d(o, nom, lab, cle, defaut); }));
  p.querySelectorAll('#o3-mode [data-m]').forEach((b) => { b.classList.toggle('actif', b.dataset.m === o.mode); b.onclick = () => { o.mode = b.dataset.m; angle3d(o, nom, lab, cle, defaut); }; });
  const message = (texte, ok = true) => { const e2 = p.querySelector('.o3-etape'); e2.innerHTML = `<span style="color:${ok ? '#2f7a3c' : '#a0621a'}">${texte}</span><br>${e2.dataset.base || (e2.dataset.base = e2.innerHTML)}`; };
  o.clic = (s) => {
    const v = parseFloat(p.querySelector('#o3-v').value) || 0, mode = p.querySelector('#o3-tous').checked ? 'tous' : o.mode;
    if (!s.moduleId) return message('Clique sur une pièce (pas dans le vide).', false);
    const id = s.moduleId.split('.')[0], m = projet.modules.find((x) => x.id === id), pm = plat.modules.find((x) => x.module.id === s.moduleId);
    const pan = pm?.gen.panneaux.find((x) => x.id === s.piece) || pm?.gen.panneaux[0];
    if (!m || !pan) return message('Clique sur une pièce.', false);
    reglagesCAD[cle + (mode === 'aretes' ? 'A' : '')] = v; sauverReglagesCAD();
    // point cliqué dans le repère de la pièce
    const mm = pm.module, a = ((mm.rotation || 0) * Math.PI) / 180, d = [s.pt[0] - mm.position[0], s.pt[1] - mm.position[1], s.pt[2] - mm.position[2]];
    let loc = [d[0] * Math.cos(a) - d[2] * Math.sin(a) - pan.centre[0], d[1] - pan.centre[1], d[0] * Math.sin(a) + d[2] * Math.cos(a) - pan.centre[2]];
    if (pan.rotY) { const b = pan.rotY; loc = [loc[0] * Math.cos(b) - loc[2] * Math.sin(b), loc[1], loc[0] * Math.sin(b) + loc[2] * Math.cos(b)]; }
    const f = plan2dPiece(pan), q = versContour(f, loc), sommets = f.contours[0];
    const esq = m.typo === 'libre' && m.source && projet.esquisse.entites.find((x) => x.id === m.source);
    const surch = (m.surcharges[pan.id] ||= {});
    const rond = !sommetsDeCAD(esq || { type: 'poly', pts: sommets, ferme: true }) || (esq && esq.type === 'cercle') || sommets.length > 40 && !esq;
    // un rond n'a pas d'angle : son congé, c'est le chant arrondi
    const modeEff = mode !== 'aretes' && rond ? 'aretes' : mode;
    if (modeEff === 'aretes') {
      const cote = o.cote || 'haut';
      if (v > 0) surch.aretes = { t, v, cote }; else delete surch.aretes;
      histoire.nom = `${nom} du chant ${m.id}`;
      recalculer(true);
      return message(`${nom} de ${v} mm sur les arêtes de l’épaisseur de « ${pan.nom} » (${m.id}), ${{ haut: 'dessus / avant seulement', bas: 'dessous / arrière seulement', deux: 'deux côtés' }[cote]}${rond && mode !== 'aretes' ? ' — pièce ronde : c’est son chant qui est traité' : ''}.`);
    }
    if (esq && !m.rotation) {
      // panneau dessiné : on modifie l'esquisse (elle reste la source de vérité)
      const sm = sommetsDeCAD(esq), qd = versDessin(m, s.pt), fn = t === 'conge' ? arrondirSommetCAD : chanfreinSommetCAD;
      let pts = sm.pts;
      const ordre = modeEff === 'tous' ? sm.pts.map((_, i) => i).reverse() : [sm.pts.reduce((b, w, i) => (Math.hypot(w[0] - qd[0], w[1] - qd[1]) < Math.hypot(sm.pts[b][0] - qd[0], sm.pts[b][1] - qd[1]) ? i : b), 0)];
      for (const i of ordre) pts = fn(pts, i, v, sm.ferme) || pts;
      Object.keys(esq).forEach((k) => !['id', 'plan'].includes(k) && delete esq[k]);
      Object.assign(esq, { type: 'poly', pts, ferme: sm.ferme });
      if (cad) { cad.libelle = `${nom} ${v} mm (3D)`; cad.valider(); }
      recalculer(true);
      return message(`${nom} de ${v} mm sur ${modeEff === 'tous' ? 'tous les angles' : 'l’angle cliqué'} de ${m.id}. Ctrl+Z dans le Dessin pour revenir.`);
    }
    // pièce de caisson, de brique, de table… : le contour de la pièce est réglé sur la pièce elle-même
    const base = plan2dPiece({ ...pan, forme: m.typo === 'libre' ? pan.forme : undefined, taille: pan.taille });
    const coins = (surch.coins ||= {}), n = (m.typo === 'libre' ? base.contours[0] : [[0, 0], [base.L, 0], [base.L, base.H], [0, base.H]]).length;
    const som = m.typo === 'libre' ? base.contours[0] : [[0, 0], [base.L, 0], [base.L, base.H], [0, base.H]];
    const idx = modeEff === 'tous' ? [...Array(n).keys()] : [som.reduce((b, w, i, l) => (Math.hypot(w[0] - q[0], w[1] - q[1]) < Math.hypot(l[b][0] - q[0], l[b][1] - q[1]) ? i : b), 0)];
    for (const i of idx) { if (v > 0) coins[i] = { t, v }; else delete coins[i]; }
    recalculer(true);
    message(`${nom} de ${v} mm sur ${modeEff === 'tous' ? 'les 4 angles' : 'l’angle cliqué'} de « ${pan.nom} » (${m.id}). Valeur 0 pour retirer.`);
  };
}
function initBarre3d() {
  const b = (id, label, icone, titre) => `<button data-o3="${id}" title="${titre}">${icone}${label}</button>`;
  // outils rangés par famille (menus déroulants, comme les onglets de Rhino) ; chaque ligne : [outil, nom, icône, raccourci, aide, action directe ?]
  const o = (id, nom, ic, rac, titre) => ({ id, nom, ic, rac, titre }), a = (id, nom, ic, rac, titre) => ({ id, nom, ic, rac, titre, b: true });
  // un bouton par outil, ses variantes dans la petite flèche (comme Rhino) : le bouton lance la dernière variante choisie
  const GROUPES = [
    [o('extruder', 'Extruder forme', ICONES.extruder, 'EX', 'Extruder la forme entière : la courbe fermée sélectionnée, ou clique son trait'), o('extruderEntre', 'Extruder entre', ICONES.extruder, 'EE', 'Extruder les surfaces entre les formes (Maj+clic : plusieurs, fusionnées)')],
    [o('difference', 'Différence', ICONE_PERCER, 'BD', 'Différence booléenne : solide de base, puis le solide qui perce'), o('percer', 'Percer avec une esquisse', ICONE_PERCER, 'PE', 'Enlever la forme d’une esquisse dans un panneau')],
    [o('conge', 'Congé', ICONES.conge, 'CG', 'Arrondir un angle ou le chant de n’importe quelle pièce'), o('chanfrein', 'Chanfrein', ICONES.chanfrein, 'CH', 'Couper un angle ou le chant')],
    [a('pousser', 'Pousser / tirer', ICONES.echelle, '', 'Tirer une face pour changer une cote')],
    [a('deplacer', 'Déplacer', ICONES.deplacer, 'G', 'Déplacer la sélection'), o('copier', 'Copier', ICONES.deplacer, 'CO', 'Copier par point de base'), a('tourner', 'Tourner (3 axes)', ICONES.rotation, 'RO', 'Tourner sur X, Y ou Z : centre, axe, angle'), a('tournerGumball', 'Tourner au gumball', ICONES.rotation, '', 'Arcs X, Y, Z : tire un arc (pas de 15°) ou clique-le pour taper l’angle')],
    [o('aligner', 'Aligner', ICONES.aligner, 'AL', 'Aligner (lettre R L T B C puis un clic)')],
    [o('points', 'Points de contrôle', ICONES.points, 'SP', 'SolidPtOn : afficher les points, en choisir à la fenêtre, les déplacer de X mm (allonger sans déformer)')],
    [a('grouper', 'Grouper', '▣', 'GR', 'Grouper la sélection'), a('degrouper', 'Dégrouper', '▢', 'UGR', 'Dégrouper')],
    [a('dessin', 'Esquisse', ICONES.ligne, '', 'Tracer une esquisse dans le Dessin'), o('esquisseFace', 'Esquisse sur une face', ICONES.ligne, 'SF', 'Esquisse sur la face d’une pièce'), o('rectangle', 'Rectangle au sol', ICONES.rectangle, 'RE', 'Tracer un rectangle au sol dans la 3D'), o('texte', 'Texte', ICONES.texte, 'TX', 'Poser un texte au sol'), o('recuperer', 'Récupérer la courbe', ICONES.ligne, 'RC', 'Bord extérieur d’une face ou d’une forme → courbe fermée'), a('projeter', 'Projeter au sol', '⤓', 'PR', 'Projeter au sol les esquisses sélectionnées'), a('esq', 'Montrer / cacher les esquisses', ICONES.points, 'H', 'Montrer ou cacher toutes les esquisses')],
    [o('mesure', 'Mesurer', ICONES.echelle1d, 'ME', 'Distance entre deux points')],
    [a('zs', 'Zoom sélection', ICONES.zoom || '⤢', 'ZS', 'Zoom sur la sélection'), a('tout', 'Tout voir', '⤢', 'ZE', 'Tout voir')],
    [a('ajouter', 'Ajouter', '＋', '', 'Ajouter un meuble ou une brique')],
  ];
  const attr = (t) => `${t.b ? 'data-o3b' : 'data-o3'}="${t.id}"`;
  const ligne = (t) => `<button ${attr(t)} title="${t.titre}">${t.ic}<span class="nom">${t.nom}</span>${t.rac ? `<kbd>${t.rac}</kbd>` : ''}</button>`;
  const tete = (t) => `<button class="grp-main" ${attr(t)} title="${t.titre}${t.rac ? ' (' + t.rac + ')' : ''}">${t.ic}<span>${t.nom}</span></button>`;
  $('#barre3d').innerHTML = GROUPES.map((ts, i) => `<div class="fam3d" data-g="${i}">${tete(ts[0])}${ts.length > 1 ? `<button class="fam-tete" type="button" title="Variantes">▾</button><div class="fam-menu">${ts.map(ligne).join('')}</div>` : ''}</div>`).join('')
    + `<div class="cmd3d"><label for="cmd3d">Commande</label><input id="cmd3d" autocomplete="off" spellcheck="false" placeholder="tape une commande (GR, EX, BD…) puis Entrée"></div>`;
  // ouvrir / fermer les variantes : la petite flèche ; clic sur une variante = elle devient le bouton principal
  const fermer = () => document.querySelectorAll('#barre3d .fam3d.ouvert').forEach((x) => x.classList.remove('ouvert'));
  document.querySelectorAll('#barre3d .fam-tete').forEach((t) => (t.onclick = (ev) => { ev.stopPropagation(); const f = t.parentElement, ouvert = f.classList.contains('ouvert'); fermer(); if (!ouvert) f.classList.add('ouvert'); }));
  document.addEventListener('pointerdown', (ev) => { if (!ev.target.closest?.('#barre3d .fam3d')) fermer(); });
  const lancer = (x) => (x.dataset.o3 ? lancerOutil3d(x.dataset.o3) : actions[x.dataset.o3b]?.());
  $('#barre3d').addEventListener('click', (ev) => {
    const x = ev.target.closest('[data-o3], [data-o3b]'); if (!x) return;
    const it = ev.target.closest('.fam-menu button');
    if (it) { const f = it.closest('.fam3d'), t = GROUPES[+f.dataset.g].find((q) => q.id === (it.dataset.o3 || it.dataset.o3b)); f.querySelector('.grp-main').outerHTML = tete(t); fermer(); }
    lancer(x);
  });
  // la ligne de commande 3D, toujours visible (comme Rhino)
  const champ = $('#cmd3d');
  champ.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); const c = champ.value.trim(); champ.value = ''; commande3d = ''; champ.blur(); if (c) executerCommande3d(c); else if (derniereCommande3d) executerCommande3d(derniereCommande3d); }
    else if (ev.key === 'Escape') { champ.value = ''; commande3d = ''; champ.blur(); }
  });
  var actions = {
    ajouter: () => document.querySelector('#menu-ajouter')?.closest('details')?.setAttribute('open', ''),
    pousser: () => $('#btn-pousser').click(), deplacer: () => $('#btn-deplacer').click(), tourner: () => lancerOutil3d('tourner'), tournerGumball: () => $('#btn-tourner').click(),
    aligner: () => lancerOutil3d('aligner'),
    projeter: () => projeterAuSol(),
    grouper: () => grouper3D(), degrouper: () => degrouper3D(),
    dessin: () => changerOnglet('dessin'),
    esq: () => basculerEsquisses(),
    zs: () => zoomSelection(), tout: () => boite && vue.vues.forEach((v) => vue.cadrerVue(v, boite)),
  };
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && outil3d) finirOutil3d('Outil annulé.'); }, true);
// Ctrl+S enregistre (dans le même fichier une fois choisi), Ctrl+Maj+S = Enregistrer sous, Ctrl+O ouvre : partout dans l'application
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 's') { e.preventDefault(); e.stopPropagation(); enregistrerFichier(e.shiftKey); }
  if (k === 'o') { e.preventDefault(); e.stopPropagation(); ouvrirFichier(); }
}, true);

// Extruder une esquisse depuis la 3D : plan (sol ou face, à une hauteur ou profondeur), épaisseur, sens
function carteExtrusion(e, multi = {}) {
  const autres = multi.autres || [], toutes = multi.toutes || null;
  const pl = e.plan || { type: 'sol', decal: 0 }, ferme = contoursFermesCAD(e).length > 0, deja = meubleDe(e);
  const d = document.createElement('div');
  d.className = 'carte extrusion';
  d.innerHTML = `<div class="carte-titre"><b>Esquisse ${e.id}</b><span class="note">${{ ligne: 'ligne', poly: 'polyligne', rect: 'rectangle', cercle: 'rond', arc: 'arc', courbe: 'courbe', trait: 'trait à main levée', chemin: 'courbe jointe', region: 'contour' }[e.type] || e.type}</span></div>
    <div class="champ"><label>Plan de l’esquisse</label><select id="xt-plan"><option value="sol">Horizontal (vu de dessus)</option><option value="face" ${pl.type === 'face' ? 'selected' : ''}>Vertical, de face</option><option value="cote" ${pl.type === 'cote' ? 'selected' : ''}>Vertical, de côté</option></select></div>
    <div class="champ"><label id="xt-dl">${{ face: 'Profondeur du plan', cote: 'Position X du plan' }[pl.type] || 'Hauteur du plan'}</label><div class="unite"><input type="number" id="xt-dec" value="${pl.decal || 0}"><span>mm</span></div></div>
    ${ferme ? (deja ? `<div class="note">Déjà extrudée : ${deja.id} (${nomTypo(deja)}), elle suit l’esquisse.</div>
    <div class="champ"><label>Épaisseur de ${deja.id}</label><div class="unite"><input type="text" inputmode="decimal" id="xt-ep-deja" value="${String(deja.params.ep).replace('.', ',')}"><span>mm</span></div></div>
    <div class="ligne-btn"><button class="btn-mini" id="xt-voir">Sélectionner ${deja.id}</button></div><div class="note" style="margin-top:6px">Ou une autre extrusion de la même esquisse :</div>` : '') + `
    <div class="champ"><label>Opération</label><div class="segment" id="xt-op"><button data-op="ajouter" class="actif">＋ Nouveau volume</button><button data-op="couper">⊖ Couper</button></div></div>
    <div class="champ"><label>Épaisseur</label><div class="unite"><input type="text" inputmode="decimal" id="xt-ep" value="${String(reglagesCAD.derniereExtrusion ?? 19).replace('.', ',')}"><span>mm</span></div></div>
    <div class="champ"><label>Sens</label><div class="segment" id="xt-sens"><button data-v="1" class="${(pl.sens || 1) > 0 ? 'actif' : ''}">${{ face: '▲ Vers l’avant', cote: '▶ Vers la droite' }[pl.type] || '▲ Vers le haut'}</button><button data-v="-1" class="${(pl.sens || 1) < 0 ? 'actif' : ''}">${{ face: '▼ Vers l’arrière', cote: '◀ Vers la gauche' }[pl.type] || '▼ Vers le bas'}</button></div></div>
    <div class="champ"><label>Matériau</label><select id="xt-mat">${matsChoisissables().map(([k, v]) => `<option value="${k}">${v.nom}</option>`).join('')}</select></div>
    ${autres.length ? `<label class="champ-case"><input type="checkbox" id="xt-fusion"> Fusionner en une seule pièce</label>` : ''}
    <button class="btn btn-plein" id="xt-go">${deja ? 'Extruder encore' : autres.length ? `Extruder les ${autres.length + 1}` : 'Extruder'}</button>` : `<div class="note">Courbe ouverte. Si elle se referme avec d’autres courbes (droites + arcs…), « Joindre » les assemble en un contour à extruder.</div><div class="ligne-btn"><button class="btn-mini" id="xt-joindre">Joindre</button></div>`}`;
  let sens = pl.sens || 1;
  const majPlan = () => { const t = d.querySelector('#xt-plan').value; e.plan = { ...(t === pl.type ? pl : {}), type: t, decal: parseFloat(d.querySelector('#xt-dec').value) || 0 }; if (t !== pl.type) delete e.plan.piece; sauver(); majEsquisse3D([e.id]); afficherInspecteur(); };
  d.querySelector('#xt-plan').onchange = majPlan;
  d.querySelector('#xt-dec').onchange = majPlan;
  d.querySelectorAll('#xt-sens button').forEach((b) => (b.onclick = () => { sens = +b.dataset.v; d.querySelectorAll('#xt-sens button').forEach((x) => x.classList.toggle('actif', x === b)); }));
  if (d.querySelector('#xt-mat')) d.querySelector('#xt-mat').value = pl.type === 'face' || pl.type === 'cote' ? 'agglo-blanc' : 'agglo-chene';
  if (d.querySelector('#xt-voir')) d.querySelector('#xt-voir').onclick = () => { esqSel = null; choisir({ moduleId: deja.id, pieceId: null }); };
  d.querySelector('#xt-joindre')?.addEventListener('click', () => { const j = joindreAuto(e); if (!j) return aide('Ces courbes ne forment pas un contour fermé : vérifie que les bouts se touchent.'); esqSel = j.id; if (cad) cad.sel = [j.id]; majEsquisse3D([j.id]); afficherInspecteur(); aide(`Contour fermé ${j.id} : règle l’épaisseur puis Extruder.`); });
  const epDeja = d.querySelector('#xt-ep-deja');
  if (epDeja) {
    epDeja.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') epDeja.blur(); };
    epDeja.onchange = () => {
      const v = nombreFr(epDeja.value);
      if (!(v > 0)) { epDeja.value = String(deja.params.ep).replace('.', ','); return aide('Épaisseur : tape un nombre de mm plus grand que 0 (ex. 1,5).'); }
      deja.params.ep = v; recalculer(true); aide(`${deja.id} : épaisseur ${String(v).replace('.', ',')} mm.`);
    };
  }
  d.querySelector('#xt-ep')?.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') d.querySelector('#xt-go')?.click(); });
  let op = 'ajouter', lireCoupe = null, zoneCoupe = null;
  const formesCoupe = [...new Set([e, ...(cad?.selectionnees() || [])])];
  d.querySelectorAll('#xt-op button').forEach((b) => (b.onclick = () => {
    op = b.dataset.op; d.querySelectorAll('#xt-op button').forEach((x) => x.classList.toggle('actif', x === b));
    if (op === 'couper' && !zoneCoupe) { const go = d.querySelector('#xt-go'); const t = document.createElement('div'); d.insertBefore(t, go); lireCoupe = champsCoupe(t, formesCoupe); zoneCoupe = t; }
    if (zoneCoupe) zoneCoupe.style.display = op === 'couper' ? '' : 'none';
    d.querySelector('#xt-go').textContent = op === 'couper' ? '⊖ Couper' : deja ? 'Extruder encore' : 'Extruder';
    d.querySelector('#xt-ep').closest('.champ').style.display = op === 'couper' ? 'none' : '';
    d.querySelector('#xt-mat').closest('.champ').style.display = op === 'couper' ? 'none' : '';
  }));
  // aperçu en direct dans la 3D : volume (orange) ou matière enlevée (rouge), dès qu'on tape la cote
  const apercu = () => {
    if (!d.isConnected) return vue.apercuExtrusion(null);
    if (op === 'couper') { const pr = nombreFr(d.querySelector('#cp-prof')?.value); vue.apercuExtrusion(e, pr > 0 ? pr : 40, -(e.plan?.sens || 1), true); }
    else vue.apercuExtrusion(e, nombreFr(d.querySelector('#xt-ep')?.value), sens);
  };
  d.addEventListener('input', apercu);
  d.addEventListener('click', () => setTimeout(apercu, 0));
  setTimeout(apercu, 0);
  if (d.querySelector('#xt-go')) d.querySelector('#xt-go').onclick = () => {
    vue.apercuExtrusion(null);
    if (op === 'couper') return couperAvec(formesCoupe, lireCoupe?.());
    const ep = nombreFr(d.querySelector('#xt-ep').value);
    if (!(ep > 0)) { d.querySelector('#xt-ep').focus(); return aide('Épaisseur : tape un nombre de mm plus grand que 0 (ex. 1,5 ou 19).'); }
    reglagesCAD.derniereExtrusion = ep; sauverReglagesCAD();
    const opts = (x) => ({ ep, orientation: { face: 'face', cote: 'cote' }[e.plan?.type] || 'plat', decal: e.plan?.decal || 0, sens, materiau: d.querySelector('#xt-mat').value });
    const fusion = d.querySelector('#xt-fusion')?.checked;
    const faire = (liste) => {
      const ms = liste.map((x) => { if (x !== e && e.plan) x.plan = { ...e.plan }; return creerMeubleSurCourbe(x, 'libre', opts(x)); });
      esqSel = null;
      if (ms.length > 1) { choisirPlusieurs(ms.map((m) => m.id)); aide(`${ms.length} pièces extrudées (${ms.map((m) => m.id).join(', ')}), une par surface. Ctrl+Z pour revenir.`); }
      else choisir({ moduleId: ms[0].id, pieceId: null });
    };
    if (fusion && toutes) return void unirEnSurface(toutes).then((r) => r && faire([r]));
    faire([e, ...autres]);
  };
  return d;
}
function afficherInspecteur() {
  const box = $('#inspecteur');
  vue.apercuExtrusion?.(null);
  box.innerHTML = '';
  const esq = esqSel && projet.esquisse?.entites.find((x) => x.id === esqSel);
  if (cad?.sel.length > 1) {
    const c = document.createElement('div');
    c.className = 'carte';
    c.innerHTML = `<div class="carte-titre"><b>${cad.sel.length} esquisses sélectionnées</b></div><div class="note">${cad.sel.join(', ')}</div>
      <div class="champ"><label>Calque</label><select id="ms-cal">${projet.esquisse.calques.map((k) => `<option value="${k.id}">${ech(k.nom)}</option>`).join('')}</select></div>
      <div class="ligne-btn"><button class="btn-mini" id="ms-cal-go">⇣ Mettre dans ce calque</button><button class="btn-mini danger" id="ms-del">✕ Supprimer</button></div>
      <div class="ligne-btn"><button class="btn btn-plein" id="ms-couper" title="Extrusion qui enlève de la matière, à travers les panneaux sous ces formes (comme Couper dans Fusion)">⊖ Couper (enlever la matière)</button></div>`;
    let lireMs = null;
    c.querySelector('#ms-couper').onclick = () => { if (!lireMs) { const t = document.createElement('div'); c.insertBefore(t, c.querySelector('#ms-couper').parentNode); lireMs = champsCoupe(t, cad.selectionnees()); c.querySelector('#ms-couper').textContent = '⊖ Couper maintenant'; return; } couperAvec(cad.selectionnees(), lireMs()); };
    c.querySelector('#ms-cal-go').onclick = () => { const k = c.querySelector('#ms-cal').value; cad.selectionnees().forEach((x) => (x.calque = k)); apresCalques('Changer de calque'); };
    c.querySelector('#ms-del').onclick = supprimerEsquisses;
    box.appendChild(c);
  }
  if (esq) box.appendChild(carteExtrusion(esq));
  const m = moduleSel();
  if (m) {
    // contrôle de fabrication du meuble sélectionné
    const g = plat.modules.find((x) => x.module === m)?.gen, c = g && controlerModule(g, m.params);
    if (c && m.reseau?.actif) {
      // les copies ne doivent pas se traverser
      // emprise vraie au sol de chaque copie (rectangle tourné), comparée par axes séparateurs
      const emp = plat.modules.filter((x) => (x.module.ref || x.module.id) === m.id).map(({ module: x, gen: gg }) => {
        const e = gg.encombrement, a = ((x.rotation || 0) * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
        return { y: [x.position[1], x.position[1] + e.hauteur], p: [[-e.largeur / 2, e.zArriere], [e.largeur / 2, e.zArriere], [e.largeur / 2, e.zAvant], [-e.largeur / 2, e.zAvant]].map(([u, w]) => [u * ca + w * sa + x.position[0], -u * sa + w * ca + x.position[2]]) };
      });
      const penetration = (A, B) => {
        let mini = Infinity;
        for (const P of [A, B]) for (let i = 0; i < 4; i++) {
          const [x1, z1] = P[i], [x2, z2] = P[(i + 1) % 4], n = [z1 - z2, x2 - x1], l = Math.hypot(...n), pr = (Q) => Q.map((q) => (q[0] * n[0] + q[1] * n[1]) / l);
          const a = pr(A), b = pr(B);
          mini = Math.min(mini, Math.min(Math.max(...a), Math.max(...b)) - Math.max(Math.min(...a), Math.min(...b)));
        }
        return mini;
      };
      for (let i = 0; i < emp.length; i++) for (let j = i + 1; j < emp.length; j++) {
        c.nb++;
        const A = emp[i], B = emp[j], o = [penetration(A.p, B.p), Math.min(A.y[1], B.y[1]) - Math.max(A.y[0], B.y[0])];
        if (o.every((v) => v > 0.01)) { c.defauts.push({ niveau: 'erreur', texte: `Les copies ${i + 1} et ${j + 1} se chevauchent de ${Math.round(Math.min(...o) * 10) / 10} mm : augmente le pas.` }); c.ok = false; }
      }
    }
    if (c && g.info) c.defauts.unshift({ niveau: 'info', texte: g.info });
    if (c) {
      const d = document.createElement('div');
      const att = c.defauts.some((x) => x.niveau === 'alerte');
      d.className = 'carte controle ' + (c.ok ? (att ? 'alerte' : 'ok') : 'ko');
      d.innerHTML = `<div class="carte-titre"><b>${c.ok ? (att ? '⚠' : '✓') : '✕'} Contrôle de fabrication</b><span class="note">${c.nb} vérifications</span></div>`
        + (c.defauts.some((x) => x.niveau !== 'info') ? `<ul>${c.defauts.slice(0, 8).map((x) => `<li class="${x.niveau}">${x.texte}</li>`).join('')}</ul>${c.defauts.length > 8 ? `<div class="note">… et ${c.defauts.length - 8} autres</div>` : ''}` : (c.defauts[0]?.niveau === 'info' ? `<div class="note"><b>${c.defauts[0].texte}</b></div>` : '') + '<div class="note">Aucune pièce ne se traverse, aucune n’est en l’air, la fiche de débit donne les cotes de la 3D, les jeux sont respectés.</div>');
      box.appendChild(d);
    }
  }
  if (sel.multi) {
    const c = document.createElement('div');
    c.className = 'carte';
    c.innerHTML = `<div class="carte-titre"><b>${sel.multi.length} meubles sélectionnés</b></div>
      <div class="champ"><label>Calque</label><select id="mm-cal">${etatMeubles().calques.map((k) => `<option value="${k.id}">${ech(k.nom)}</option>`).join('')}</select></div><div class="ligne-btn"><button class="btn-mini" data-a="dup">⧉ Dupliquer</button><button class="btn-mini danger" data-a="del">✕ Supprimer</button></div>
      <div class="note" style="margin-top:8px">✥ Déplacer et les distances tapées au clavier s’appliquent à toute la sélection.</div>`;
    const mc = c.querySelector('#mm-cal'), l0 = meublesChoisis();
    if (l0.every((x) => x.calque === l0[0]?.calque)) mc.value = l0[0]?.calque; else mc.selectedIndex = -1;
    mc.onchange = () => { meublesChoisis().forEach((x) => (x.calque = mc.value)); recalculer(true); };
    c.querySelector('[data-a=dup]').onclick = dupliquerSel;
    c.querySelector('[data-a=del]').onclick = supprimerSel;
    box.appendChild(c);
  }
  if (m && sel.pieceId) {
    const pan = genererModule(m).panneaux.find((p) => p.id === sel.pieceId);
    if (pan) box.appendChild(cartePiece(m, pan));
  }
  box.appendChild(carteCalques());
  if (m) box.appendChild(carteModule(m));
}

function carteCalques() {
  const c = document.createElement('div');
  c.className = 'carte';
  const t = sel.calques === 'materiaux' ? 'materiaux' : 'calques';
  c.innerHTML = `<div class="carte-titre"><h2 style="margin:0">${t === 'materiaux' ? 'Matériaux' : 'Calques'}</h2><div class="segment" id="cq-onglets"><button data-t="calques" class="${t === 'calques' ? 'actif' : ''}">Calques</button><button data-t="materiaux" class="${t === 'materiaux' ? 'actif' : ''}">Matériaux</button></div></div>
    <div class="champ rendu3d"><label>Affichage</label><div class="segment" id="rendu3d">${[['texture', 'Textures'], ['uni', 'Unies'], ['calque', 'Couleur calque'], ['contours', 'Contours']].map(([v, l]) => `<button data-r="${v}" class="${projet.rendu3d === v ? 'actif' : ''}">${l}</button>`).join('')}</div></div>`;
  c.querySelectorAll('#cq-onglets button').forEach((b) => (b.onclick = () => { sel.calques = b.dataset.t; afficherInspecteur(); }));
  c.querySelectorAll('#rendu3d button').forEach((b) => (b.onclick = () => { projet.rendu3d = b.dataset.r; recalculer(true); }));
  c.appendChild(t === 'materiaux' ? listeMateriaux3d() : listeCalques());
  if (vue.masques.size) {
    const d = document.createElement('div');
    d.className = 'ligne-btn';
    d.innerHTML = `<button class="btn-mini">Réafficher les ${vue.masques.size} pièce(s) masquée(s)</button>`;
    d.firstChild.onclick = () => { vue.masques.clear(); vue.appliquer(); afficherInspecteur(); };
    c.appendChild(d);
  }
  return c;
}
// meubles choisis : sélection multiple ou meuble seul
const meublesChoisis = () => (sel.multi || [sel.moduleId]).map((id) => projet.modules.find((m) => m.id === id)).filter(Boolean);
// Calques façon Rhino : arborescence (calques et sous-calques), glisser un calque au-dessus / en dessous / dedans,
// glisser un objet sur un calque, clic droit = menu (ajouter la sélection, sous-calque, renommer, couleur, masquer, supprimer).
// Masquer ou verrouiller un parent agit sur ses enfants. Même panneau dans le Dessin et la 3D.
const calquesFermes = new Set(), calquesOuverts = new Set();
const NOMS_TYPES = { ligne: 'ligne', poly: 'polyligne', rect: 'rectangle', cercle: 'cercle', arc: 'arc', courbe: 'courbe', trait: 'trait à main levée', chemin: 'contour', region: 'région', texte: 'texte' };
function fermerMenuCalque() { document.querySelector('.menu-cq')?.remove(); }
function listeCalques() {
  const E = etatMeubles(), ES = projet.esquisse, c = document.createElement('div');
  let K = ES.calques;
  c.className = 'calques-esq calques-rhino';
  const objets = (id) => [...projet.modules.filter((m) => m.calque === id).map((m) => ({ t: 'm', id: m.id, x: m, nom: `${m.id} · ${nomTypo(m)}` })),
    ...(ES.entites || []).filter((e) => e.calque === id && !e.meta?.profil).map((e) => ({ t: 'e', id: e.id, x: e, nom: `${e.id} · ${NOMS_TYPES[e.type] || e.type}` }))];
  const choisis = new Set([...(onglet === '3d' ? meublesChoisis().map((m) => m.id) : []), ...(cad?.sel || [])]);
  const selection = () => [...(onglet === '3d' ? meublesChoisis().map((m) => ({ t: 'm', id: m.id })) : []), ...(cad?.sel || []).map((id) => ({ t: 'e', id }))];
  const enfants = (id) => K.filter((k) => (k.parent || null) === id);
  const chaine = (k) => Calques.chaine(ES, k);
  const ligne = (k, prof) => {
    const ob = objets(k.id), sous = enfants(k.id).length, ferme = calquesFermes.has(k.id), voirObj = calquesOuverts.has(k.id);
    const cache = chaine(k).some((x) => x.visible === false), verrou = chaine(k).some((x) => x.verrou);
    const herite = (cache && k.visible !== false) || (verrou && !k.verrou);
    return `<div class="cq ${k.id === ES.calqueActif ? 'actif' : ''} ${cache ? 'cache' : ''}" draggable="true" data-c="${k.id}" style="padding-left:${4 + prof * 16}px" title="Clic : calque courant · glisser pour ranger (haut / bas / dedans) · clic droit : menu${herite ? ' · masqué ou verrouillé par son parent' : ''}">
      <button class="oeil plier" data-p title="Déplier / replier">${sous ? (ferme ? '▸' : '▾') : ' '}</button>
      <input type="color" data-col value="${k.couleur}" title="Couleur du calque (traits et contours)">
      <input type="text" class="nom" data-nom value="${ech(k.nom)}" title="Double-clic pour renommer" readonly>
      <button class="oeil compte" data-o title="Voir / cacher la liste des objets">${ob.length}${ob.length ? (voirObj ? '▴' : '▾') : ''}</button>
      <button class="oeil" data-v title="Afficher / masquer (avec ses sous-calques)">${k.visible === false ? '<span style="opacity:.45">⊘</span>' : '👁'}</button>
      <button class="oeil" data-l title="Verrouiller (avec ses sous-calques)">${k.verrou ? '🔒' : '🔓'}</button>
      <button class="btn-mini" data-m title="Mettre la sélection dans ce calque">⇣</button></div>`
      + (voirObj ? ob.slice(0, 40).map((o) => `<div class="cq objet ${choisis.has(o.id) ? 'choisi' : ''} ${o.x.masque || cache ? 'cache' : ''}" draggable="true" data-obj="${o.t}:${o.id}" style="padding-left:${34 + prof * 16}px"><span class="nom-m">${ech(o.nom)}</span>`
        + `<button class="oeil" data-ov title="Afficher / masquer cet objet">${o.x.masque ? '<span style="opacity:.45">⊘</span>' : '👁'}</button><button class="oeil" data-ol title="Verrouiller cet objet">${o.x.bloque ? '🔒' : '🔓'}</button></div>`).join('')
        + (ob.length > 40 ? `<div class="note" style="padding-left:${34 + prof * 16}px">… ${ob.length - 40} autres</div>` : '') : '');
  };
  const arbre = (parent, prof) => enfants(parent).map((k) => ligne(k, prof) + (calquesFermes.has(k.id) ? '' : arbre(k.id, prof + 1))).join('');
  c.innerHTML = `<div class="ligne-btn" style="margin:0 0 4px"><button class="btn-mini" data-nouveau>＋ Calque</button><button class="btn-mini" data-sous>＋ Sous-calque</button></div><div class="arbre-cq">${arbre(null, 0)}</div>
    <div class="note">Glisse un calque sur le haut / bas d’un autre pour le ranger, au milieu pour en faire un sous-calque. Glisse un objet sur un calque, ou clic droit › Ajouter la sélection (${choisis.size}).</div>`;
  const apres = (nom) => {
    fermerMenuCalque();
    if (cad) { cad.libelle = nom; }
    histoire.nom = nom;
    recalculer(true);
    if (onglet === 'dessin') panneauDessin();
  };
  const nouveau = (parent) => {
    const num = Math.max(0, ...K.map((k) => +String(k.id).slice(1) || 0)) + 1, id = 'C' + num;
    K.push({ id, nom: parent ? `${K.find((k) => k.id === parent).nom} · ${num}` : `Calque ${num}`, couleur: COULEURS_CALQUES[num % COULEURS_CALQUES.length], visible: true, verrou: false, parent: parent || null });
    if (parent) calquesFermes.delete(parent);
    ES.calqueActif = id; apres('Nouveau calque');
  };
  const deplacerVers = (id, liste) => {
    if (!liste.length) return aide('Sélectionne d’abord des objets ou des tracés, puis ajoute-les au calque.');
    for (const o of liste) { if (o.t === 'm') { const m = projet.modules.find((x) => x.id === o.id); if (m) m.calque = id; } else { const e = ES.entites.find((x) => x.id === o.id); if (e) e.calque = id; } }
    apres(`Vers ${K.find((k) => k.id === id)?.nom}`);
  };
  // range le calque src : avant / après la cible (même parent) ou dedans (sous-calque)
  const ranger = (srcId, cible, zone) => {
    const src = K.find((k) => k.id === srcId);
    if (!src || src === cible) return;
    if (chaine(cible).includes(src)) return aide('Un calque ne peut pas aller dans un de ses sous-calques.');
    K.splice(K.indexOf(src), 1);
    if (zone === 'dans') { src.parent = cible.id; calquesFermes.delete(cible.id); K.push(src); }
    else { src.parent = cible.parent || null; K.splice(K.indexOf(cible) + (zone === 'ap' ? 1 : 0), 0, src); }
    apres('Ranger le calque');
  };
  const supprimer = (k) => {
    if (K.length < 2) return aide('Il faut garder au moins un calque.');
    const dest = k.parent || K.find((x) => x.id !== k.id && x.parent !== k.id)?.id || K.find((x) => x.id !== k.id).id;
    projet.modules.forEach((m) => { if (m.calque === k.id) m.calque = dest; });
    ES.entites.forEach((x) => { if (x.calque === k.id) x.calque = dest; });
    K.forEach((x) => { if (x.parent === k.id) x.parent = k.parent || null; });
    ES.calques = K = K.filter((x) => x !== k);
    if (ES.calqueActif === k.id) ES.calqueActif = dest;
    apres(`Supprimer ${k.nom}`);
  };
  const renommer = (row) => { const n = row.querySelector('[data-nom]'); n.readOnly = false; n.focus(); n.select(); };
  const choisirObjets = (k) => {
    const ids = new Set(K.filter((x) => chaine(x).includes(k)).map((x) => x.id));
    const ents = ES.entites.filter((e) => ids.has(e.calque) && Calques.visible(ES, e)).map((e) => e.id);
    const mods = onglet === '3d' ? projet.modules.filter((m) => ids.has(m.calque)).map((m) => m.id) : [];
    fermerMenuCalque();
    if (mods.length && !ents.length) { if (cad) cad.sel = []; return choisir({ moduleId: mods[0], pieceId: null, multi: mods.length > 1 ? mods : undefined }); }
    initCAD(); cad.sel = ents; esqSel = ents[0] || null;
    if (onglet === 'dessin') { cad.dessiner(); panneauDessin(); } else { majEsquisse3D(cad.sel); afficherInspecteur(); }
  };
  const menu = (k, row, x, y) => {
    fermerMenuCalque();
    const n = selection().length, m = document.createElement('div');
    m.className = 'menu-cq';
    const items = [['actif', 'Calque courant'], ['ajout', `Ajouter la sélection à ce calque (${n})`, !n], ['choisir', 'Sélectionner ses objets'], ['-'],
      ['sous', 'Nouveau sous-calque'], ['ren', 'Renommer'], ['coul', 'Couleur…'], ['vis', k.visible === false ? 'Afficher' : 'Masquer'], ['ver', k.verrou ? 'Déverrouiller' : 'Verrouiller'],
      ['racine', 'Sortir du calque parent', !k.parent], ['-'], ['sup', 'Supprimer le calque']];
    m.innerHTML = items.map(([a, l, off]) => (a === '-' ? '<hr>' : `<button data-a="${a}" ${off ? 'disabled' : ''} class="${a === 'sup' ? 'danger' : ''}">${l}</button>`)).join('');
    document.body.appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(x, innerWidth - r.width - 4) + 'px'; m.style.top = Math.min(y, innerHeight - r.height - 4) + 'px';
    m.onmousedown = (ev) => ev.stopPropagation();
    m.onclick = (ev) => {
      const a = ev.target.closest('button')?.dataset.a; if (!a) return;
      if (a === 'actif') { ES.calqueActif = k.id; apres('Calque courant'); }
      else if (a === 'ajout') deplacerVers(k.id, selection());
      else if (a === 'choisir') choisirObjets(k);
      else if (a === 'sous') nouveau(k.id);
      else if (a === 'ren') { fermerMenuCalque(); renommer(row); }
      else if (a === 'coul') { fermerMenuCalque(); row.querySelector('[data-col]').click(); }
      else if (a === 'vis') { k.visible = k.visible === false; if (k.visible === false && cad) cad.sel = cad.sel.filter((id) => Calques.visible(ES, ES.entites.find((x) => x.id === id) || {})); apres(k.visible === false ? `Masquer ${k.nom}` : `Afficher ${k.nom}`); }
      else if (a === 'ver') { k.verrou = !k.verrou; apres(k.verrou ? `Verrouiller ${k.nom}` : `Déverrouiller ${k.nom}`); }
      else if (a === 'racine') { const p = K.find((x) => x.id === k.parent); ranger(k.id, p, 'ap'); }
      else if (a === 'sup') supprimer(k);
    };
    setTimeout(() => document.addEventListener('mousedown', fermerMenuCalque, { once: true }), 0);
  };
  c.querySelector('[data-nouveau]').onclick = () => nouveau(null);
  c.querySelector('[data-sous]').onclick = () => nouveau(ES.calqueActif);
  const zoneDe = (row, ev) => { const r = row.getBoundingClientRect(), f = (ev.clientY - r.top) / r.height; return f < 0.28 ? 'av' : f > 0.72 ? 'ap' : 'dans'; };
  let glisse = null;
  c.querySelectorAll('[data-c]').forEach((row) => {
    const k = K.find((x) => x.id === row.dataset.c);
    row.onclick = (ev) => { if (ev.target.closest('button, input[type=color]') || !row.querySelector('[data-nom]').readOnly) return; if (ES.calqueActif !== k.id) { ES.calqueActif = k.id; apres('Calque courant'); } };
    row.oncontextmenu = (ev) => { ev.preventDefault(); ev.stopPropagation(); menu(k, row, ev.clientX, ev.clientY); };
    row.querySelector('[data-p]').onclick = () => { calquesFermes.has(k.id) ? calquesFermes.delete(k.id) : calquesFermes.add(k.id); apres(); };
    row.querySelector('[data-o]').onclick = () => { calquesOuverts.has(k.id) ? calquesOuverts.delete(k.id) : calquesOuverts.add(k.id); onglet === 'dessin' ? panneauDessin() : afficherInspecteur(); };
    const nom = row.querySelector('[data-nom]');
    nom.ondblclick = () => renommer(row);
    nom.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') nom.blur(); if (ev.key === 'Escape') { nom.value = k.nom; nom.blur(); } };
    nom.onblur = () => { nom.readOnly = true; const v = nom.value.trim(); if (v && v !== k.nom) { k.nom = v; apres('Renommer le calque'); } };
    row.querySelector('[data-v]').onclick = () => { k.visible = k.visible === false; if (k.visible === false && cad) cad.sel = cad.sel.filter((id) => Calques.visible(ES, ES.entites.find((x) => x.id === id) || {})); apres(k.visible === false ? `Masquer ${k.nom}` : `Afficher ${k.nom}`); };
    row.querySelector('[data-l]').onclick = () => { k.verrou = !k.verrou; apres(k.verrou ? `Verrouiller ${k.nom}` : `Déverrouiller ${k.nom}`); };
    row.querySelector('[data-col]').onchange = (ev) => { k.couleur = ev.target.value; apres(`Couleur ${k.nom}`); };
    row.querySelector('[data-m]').onclick = () => deplacerVers(k.id, selection());
    row.ondragstart = (ev) => { glisse = 'cq:' + k.id; ev.dataTransfer.setData('text/plain', glisse); ev.dataTransfer.effectAllowed = 'move'; };
    const nettoyer = () => row.classList.remove('survol', 'zone-av', 'zone-ap');
    row.ondragover = (ev) => {
      ev.preventDefault(); nettoyer();
      const d = glisse || '';
      if (d.startsWith('cq:')) row.classList.add({ av: 'zone-av', ap: 'zone-ap', dans: 'survol' }[zoneDe(row, ev)]); else row.classList.add('survol');
    };
    row.ondragleave = nettoyer;
    row.ondrop = (ev) => {
      ev.preventDefault(); nettoyer();
      const d = ev.dataTransfer.getData('text/plain') || glisse || ''; glisse = null;
      const [t, id] = d.split(':'); if (!id) return;
      if (t === 'cq') ranger(id, k, zoneDe(row, ev)); else deplacerVers(k.id, [{ t, id }]);
    };
  });
  c.querySelectorAll('[data-obj]').forEach((d) => {
    const [t, id] = d.dataset.obj.split(':');
    const x = t === 'm' ? projet.modules.find((m) => m.id === id) : ES.entites.find((e) => e.id === id);
    d.querySelector('[data-ov]').onclick = (ev) => { ev.stopPropagation(); if (!x) return; x.masque = !x.masque; if (x.masque) { if (cad) cad.sel = cad.sel.filter((i) => i !== id); if (t === 'm' && (sel.moduleId === id || sel.multi?.includes(id))) sel = { moduleId: null, pieceId: null, ouverts: sel.ouverts, calques: sel.calques }; } apres(x.masque ? `Masquer ${id}` : `Afficher ${id}`); };
    d.querySelector('[data-ol]').onclick = (ev) => { ev.stopPropagation(); if (!x) return; x.bloque = !x.bloque; apres(x.bloque ? `Verrouiller ${id}` : `Déverrouiller ${id}`); };
    d.ondragstart = (ev) => { glisse = d.dataset.obj; ev.dataTransfer.setData('text/plain', d.dataset.obj); ev.stopPropagation(); };
    d.onclick = (ev) => { if (ev.target.closest("button")) return;
      if (t === 'm') { if (onglet !== '3d') return; esqSel = null; if (cad) cad.sel = []; choisir({ moduleId: id, pieceId: null }); }
      else {
        initCAD(); cad.sel = ev.shiftKey ? [...new Set([...cad.sel, id])] : [id]; esqSel = id;
        if (onglet === 'dessin') { cad.dessiner(); panneauDessin(); }
        else { sel = { moduleId: null, pieceId: null, ouverts: sel.ouverts, calques: sel.calques }; vue.selectionner(sel); majEsquisse3D(cad.sel); afficherInspecteur(); }
      }
    };
  });
  return c;
}
// Matériaux : ceux du projet en premier, couleur modifiable, création d'un matériau couleur unie, application à la sélection
function appliquerMateriau(k) {
  const m = moduleSel();
  if (m && sel.pieceId) { (m.surcharges[sel.pieceId] ||= {}).materiau = k; return recalculer(true); }
  const l = meublesChoisis();
  if (!l.length) return aide('Sélectionne d’abord un meuble ou une pièce, puis « Appliquer ».');
  for (const x of l) {
    if ('materiau' in x.params) x.params.materiau = k;
    else { if ('matCorps' in x.params) x.params.matCorps = k; if ('matFacade' in x.params) x.params.matFacade = k; }
  }
  recalculer(true);
}
function creerMateriau(nom, couleur, aspect = 'uni', o = {}) {
  const id = 'perso-' + (nom.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mat') + '-' + Date.now().toString(36);
  projet.biblio[id] = { famille: o.famille || 'Mes matériaux', nom, densite: o.densite || 650, aspect, couleur, format: o.format || [2800, 2070], fil: !!o.fil, perso: true };
  appliquerBibliotheque(projet.biblio);
  return id;
}
function changerCouleurMateriau(k, couleur) {
  const b = (projet.biblio[k] ||= {});
  b.couleur = couleur;
  // un matériau texturé (bois) devient une couleur unie dès qu'on lui donne une couleur
  if (MATERIAUX[k].aspect === 'bois') b.aspect = 'uni';
  appliquerBibliotheque(projet.biblio);
}
function listeMateriaux3d() {
  const c = document.createElement('div');
  c.className = 'calques-esq liste-mats';
  const parMat = {};
  for (const l of lignes) parMat[l.materiauId] = (parMat[l.materiauId] || 0) + l.qte;
  const perso = Object.keys(MATERIAUX).filter((k) => MATERIAUX[k].perso && !parMat[k]);
  const ligne = (k, n) => `<div class="cq ${vue.matsCaches.has(k) ? 'cache' : ''}" data-mk="${k}">
      ${n ? `<button class="oeil" data-oeil-mat="${k}" title="Afficher / cacher">${vue.matsCaches.has(k) ? '◌' : '●'}</button>` : '<span class="oeil"></span>'}
      <input type="color" data-coul value="${couleurApercu(k)}" title="Couleur du matériau">
      <span class="nom">${ech(MATERIAUX[k].nom)}${MATERIAUX[k].aspect === 'bois' ? ' <small>texture</small>' : ''}</span>
      <small>${n ? n + ' p.' : ''}</small>
      <button class="btn-mini" data-app title="Appliquer à la pièce ou aux meubles sélectionnés">Appliquer</button>
      ${n ? `<button class="btn-mini" data-fiche-mat="${k}" title="Fiche de débit de ce matériau (Excel)">⤓</button>` : ''}</div>`;
  c.innerHTML = Object.entries(parMat).map(([k, n]) => ligne(k, n)).join('') + perso.map((k) => ligne(k, 0)).join('')
    + `<div class="nouveau-mat"><input type="text" id="nm3-nom" placeholder="Nouveau matériau (ex. Laqué jaune)"><input type="color" id="nm3-coul" value="#e3b23c" title="Couleur"><button class="btn-mini" id="nm3-ok">＋ Créer</button></div>
    <div class="note">Couleur unie, sans texture. Le pot de couleur change la couleur partout (3D, plans, fiche). « Appliquer » met le matériau sur la pièce ou les meubles sélectionnés. Masse volumique et format : onglet Matériaux.</div>`;
  c.querySelectorAll('[data-mk]').forEach((row) => {
    const k = row.dataset.mk;
    row.querySelector('[data-coul]').onchange = (ev) => { changerCouleurMateriau(k, ev.target.value); recalculer(true); };
    row.querySelector('[data-app]').onclick = () => appliquerMateriau(k);
  });
  c.querySelectorAll('[data-oeil-mat]').forEach((b) => (b.onclick = () => { basculer(vue.matsCaches, b.dataset.oeilMat); }));
  c.querySelectorAll('[data-fiche-mat]').forEach((b) => (b.onclick = () => exporterFiche({ materiau: b.dataset.ficheMat })));
  const ok = () => {
    const nom = c.querySelector('#nm3-nom').value.trim();
    if (!nom) { c.querySelector('#nm3-nom').focus(); return aide('Donne un nom au nouveau matériau.'); }
    const k = creerMateriau(nom, c.querySelector('#nm3-coul').value);
    if (meublesChoisis().length) appliquerMateriau(k); else recalculer(true);
    aide(`Matériau « ${nom} » créé${meublesChoisis().length ? ' et appliqué à la sélection' : ''}.`);
  };
  c.querySelector('#nm3-ok').onclick = ok;
  c.querySelector('#nm3-nom').onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') ok(); };
  return c;
}
function basculer(ens, k) { if (ens.has(k)) ens.delete(k); else ens.add(k); vue.appliquer(); afficherInspecteur(); }

function carteModule(m) {
  const cm = document.createElement('div');
  cm.className = 'carte';
  const autres = projet.modules.filter((x) => x.id !== m.id);
  cm.innerHTML = `<div class="carte-titre"><b>${m.id} · ${nomTypo(m)}</b></div>
    <div class="champ"><label>Calque</label><select id="mod-cal">${etatMeubles().calques.map((k) => `<option value="${k.id}" ${m.calque === k.id ? 'selected' : ''}>${ech(k.nom)}</option>`).join('')}</select></div>
    ${m.source ? `<div class="note" style="margin-bottom:6px">${m.sourceAbsente ? 'Sa courbe a été supprimée : la forme est figée.' : 'Construit sur une courbe de l’onglet Dessin : sa forme se change là-bas.'}</div>` : ''}
    <div class="ligne-btn">
      <button class="btn-mini" data-a="dup">⧉ Dupliquer à côté</button>
      <button class="btn-mini" data-a="sup">⬒ Superposer</button>
      <button class="btn-mini danger" data-a="del">✕ Supprimer</button>
    </div>
    <div style="margin-top:10px"><h2>Position (mm)</h2>
      <div class="trio" style="grid-template-columns:repeat(4,1fr)">${['X', 'Y (haut.)', 'Z'].map((l, i) => `<div><label>${l}</label><input type="number" step="10" data-pos="${i}" value="${m.position[i]}"></div>`).join('')}<div><label>Rotation °</label><input type="number" step="15" id="rot-mod" value="${m.rotation || 0}"></div></div>
    </div>
    <div class="note" style="margin-top:8px">Déplacer : bouton ✥ ou tape une distance au clavier (flèches = axe). Aligner : menu « Aligner… » en bas, puis clique le meuble de référence.${autres.length ? '' : ''}</div>`;
  cm.querySelector('[data-a=dup]').onclick = () => { const n = dupliquer(projet, m.id); choisir({ moduleId: n.id, pieceId: null }); };
  cm.querySelector('[data-a=sup]').onclick = () => { const n = superposer(projet, m.id); choisir({ moduleId: n.id, pieceId: null }); };
  cm.querySelector('[data-a=del]').onclick = () => {
    if (!confirm(`Supprimer ${m.id} ?`)) return;
    supprimer(projet, m.id);
    choisir({ moduleId: projet.modules[0]?.id || null, pieceId: null });
  };
  cm.querySelectorAll('[data-pos]').forEach((inp) => (inp.onchange = () => { m.position[+inp.dataset.pos] = parseFloat(inp.value) || 0; recalculer(false); }));
  cm.querySelector('#mod-cal').onchange = (e) => { m.calque = e.target.value; recalculer(true); };
  cm.querySelector('#rot-mod').onchange = (e) => { m.rotation = ((parseFloat(e.target.value) || 0) % 360 + 360) % 360; recalculer(false); };

  (m.typo === 'libre' ? SCHEMA_LIBRE : SCHEMAS[m.typo] || SCHEMA).forEach((g, gi) => {
    const det = document.createElement('details');
    det.className = 'groupe';
    det.open = gi === 0 || (sel.ouverts || []).includes(g.groupe);
    det.ontoggle = () => { sel.ouverts = [...cm.querySelectorAll('details.groupe[open] summary')].map((s) => s.textContent); };
    det.innerHTML = `<summary>${g.groupe}</summary>`;
    for (const c of g.champs) {
      if (c.si && !m.params[c.si]) continue;
      det.appendChild(champ(m, c));
    }
    cm.appendChild(det);
  });
  // Répéter : copies liées
  m.reseau = { ...RESEAU_DEFAUT, ...(m.reseau || {}) };
  const R = m.reseau, rd = document.createElement('details');
  rd.className = 'groupe'; rd.open = R.actif || (sel.ouverts || []).includes('Répéter');
  rd.innerHTML = '<summary>Répéter</summary>';
  const pseudo = { params: R };
  for (const c of SCHEMA_RESEAU) {
    if (c.si && !R[c.si]) continue;
    if (c.cle === 'pas' && R.mode !== 'pas') continue;
    if (c.cle === 'longueur' && (R.mode !== 'repartir' || R.axe === 'courbe')) continue;
    if (c.cle === 'tangente' && R.axe !== 'courbe') continue;
    rd.appendChild(champ(pseudo, c));
  }
  if (R.actif && R.axe === 'courbe') {
    const ents = (projet.esquisse?.entites || []).filter((e) => !['rect'].includes(e.type) || true);
    const d = document.createElement('div');
    d.className = 'champ';
    d.innerHTML = `<label>Courbe</label><select><option value="">— choisir —</option>${ents.map((e) => `<option value="${e.id}" ${R.courbe === e.id ? 'selected' : ''}>${e.id} · ${{ ligne: 'ligne', poly: 'polyligne', rect: 'rectangle', cercle: 'cercle', arc: 'arc', courbe: 'courbe', trait: 'trait à main levée', chemin: 'courbe jointe', region: 'contour' }[e.type] || e.type}</option>`).join('')}</select>`;
    d.querySelector('select').onchange = (e) => { R.courbe = e.target.value; recalculer(true); };
    rd.appendChild(d);
    if (!ents.length) rd.insertAdjacentHTML('beforeend', '<div class="note">Trace d’abord une courbe dans l’onglet Dessin.</div>');
  }
  if (R.actif) { const n = instances(projet, m).length; rd.insertAdjacentHTML('beforeend', `<div class="note">${n} exemplaires : la fiche de débit les compte, changer la brique change toutes les copies.</div>`); }
  cm.appendChild(rd);
  const bb = document.createElement('div');
  bb.className = 'ligne-btn';
  bb.innerHTML = '<button class="btn-mini" data-a="brique" title="Enregistre ce meuble (ou la sélection) dans Ajouter › Mes briques, pour tous tes projets">★ Enregistrer comme brique</button>';
  bb.querySelector('[data-a=brique]').onclick = () => enregistrerBrique(idsSel());
  cm.appendChild(bb);
  return cm;
}

// ---------- Mes briques : compositions enregistrées dans le navigateur, réutilisables dans tous les projets
const CLE_BRIQUES = 'atelier-briques';
const lireBriques = () => { try { return JSON.parse(localStorage.getItem(CLE_BRIQUES) || '[]'); } catch { return []; } };
function enregistrerBrique(ids, nomImpose) {
  const ms = projet.modules.filter((m) => ids.includes(m.id));
  if (!ms.length) return;
  const nom = nomImpose || prompt('Nom de la brique (ex. « Caisson évier + joue »)', ms.length > 1 ? `Composition de ${ms.length} meubles` : nomTypo(ms[0]));
  if (!nom) return;
  const x0 = Math.min(...ms.map((m) => m.position[0]));
  const b = { nom, date: new Date().toISOString().slice(0, 10), modules: ms.map((m) => ({ typo: m.typo, params: JSON.parse(JSON.stringify(m.params)), surcharges: JSON.parse(JSON.stringify(m.surcharges || {})), rotation: m.rotation || 0,
    reseau: m.reseau?.axe === 'courbe' ? { ...m.reseau, actif: false } : m.reseau, rel: [m.position[0] - x0, m.position[1], m.position[2]] })) };
  const l = lireBriques().filter((x) => x.nom !== nom);
  l.push(b);
  try { localStorage.setItem(CLE_BRIQUES, JSON.stringify(l)); } catch { alert('Le navigateur refuse d’enregistrer (stockage plein ?)'); return; }
  menuBriques();
  $('#aide').textContent = `Brique « ${nom} » enregistrée : Ajouter › Mes briques.`;
}
function poserBrique(b) {
  const droite = projet.modules.length ? Math.max(...plat.modules.map(({ module, gen }) => boiteModule(module, gen).x1)) + 100 : 0;
  const x0 = Math.min(...b.modules.map((m) => m.rel[0] - (m.params.largeur || 0) / 2));
  const ids = b.modules.map((s) => {
    projet.compteur++;
    const m = { id: 'M' + projet.compteur, typo: s.typo, params: JSON.parse(JSON.stringify(s.params)), surcharges: JSON.parse(JSON.stringify(s.surcharges || {})), rotation: s.rotation, reseau: s.reseau && { ...s.reseau },
      position: [droite - x0 + s.rel[0], s.rel[1], s.rel[2]] };
    projet.modules.push(m);
    return m.id;
  });
  vue.cadre = false;
  choisirPlusieurs(ids);
}
function menuBriques() {
  document.querySelectorAll('#menu-ajouter .mes-briques').forEach((x) => x.remove());
  const l = lireBriques();
  const h = `<hr class="mes-briques"><div class="note mes-briques" style="padding:4px 10px;font-weight:600">Mes briques</div>` + (l.length
    ? l.map((b, i) => `<button class="mes-briques" data-brique="${i}">★ ${b.nom}<small>${b.modules.length} élément${b.modules.length > 1 ? 's' : ''}</small></button>`).join('')
    : '<div class="note mes-briques" style="padding:2px 10px 6px">Sélectionne un meuble puis « ★ Enregistrer comme brique ».</div>');
  $('#menu-ajouter').insertAdjacentHTML('beforeend', h);
  document.querySelectorAll('#menu-ajouter [data-brique]').forEach((x) => (x.onclick = () => { fermerMenus(); poserBrique(lireBriques()[+x.dataset.brique]); }));
}

function champ(m, c) {
  const p = m.params;
  let el;
  if (c.type === 'case') {
    el = document.createElement('label');
    el.className = 'champ-case';
    el.innerHTML = `<input type="checkbox" ${p[c.cle] ? 'checked' : ''}> ${c.label}`;
    el.querySelector('input').onchange = (e) => { p[c.cle] = e.target.checked; recalculer(true); };
    return el;
  }
  el = document.createElement('div');
  el.className = 'champ';
  let input;
  if (c.type === 'nombre') {
    input = `<div class="unite"><input type="number" min="${c.min}" max="${c.max}" step="any" value="${p[c.cle]}"><span>${c.unite}</span></div>`;
  } else if (c.type === 'materiau') {
    const fams = {};
    for (const [k, v] of matsChoisissables()) (fams[v.famille] ||= []).push([k, v.nom]);
    input = `<select>${Object.entries(fams).map(([f, l]) => `<optgroup label="${f}">${l.map(([k, n]) => `<option value="${k}" ${p[c.cle] === k ? 'selected' : ''}>${n}</option>`).join('')}</optgroup>`).join('')}</select>`;
  } else {
    input = `<select>${c.options.map(([v, t]) => `<option value="${v}" ${p[c.cle] === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  }
  el.innerHTML = `<label>${c.label}</label>${input}`;
  const inp = el.querySelector('input, select');
  inp.addEventListener(c.type === 'nombre' ? 'input' : 'change', (e) => {
    let v = e.target.value;
    if (c.type === 'nombre') {
      v = parseFloat(v);
      if (isNaN(v) || v < c.min || v > c.max) return;
    }
    p[c.cle] = v;
    recalculer(c.type !== 'nombre');
  });
  // valeur hors limites : on ne l'ignore pas en silence, on la ramène dans les limites et on le dit
  if (c.type === 'nombre') inp.addEventListener('change', (e) => {
    const v = nombreFr(e.target.value);
    if (isNaN(v)) { e.target.value = p[c.cle]; return aide(`${c.label} : tape un nombre (ex. 1,5).`); }
    if (v < c.min || v > c.max) {
      p[c.cle] = Math.max(c.min, Math.min(c.max, v)); e.target.value = p[c.cle];
      aide(`${c.label} : entre ${c.min} et ${c.max} ${c.unite || ''}, ramené à ${p[c.cle]}.`);
      recalculer(true);
    }
  });
  return el;
}

function cartePiece(m, pan) {
  const s = (m.surcharges[pan.id] ||= {});
  const d = document.createElement('div');
  d.className = 'carte piece';
  const fams = {};
  for (const [k, v] of matsChoisissables()) (fams[v.famille] ||= []).push(k);
  d.innerHTML = `
    <div class="carte-titre"><b>${pan.nom}</b><span class="note">${m.id}</span></div>
    <div class="note">${pan.longueur} × ${pan.largeur} × ${pan.ep} mm · fil ${pan.fil ? 'imposé (sens longueur)' : 'libre'}<br>${MATERIAUX[pan.materiau].nom}</div>
    <div class="biblio">${Object.entries(fams).map(([f, ks]) => `<div><div class="fam">${f}</div><div class="swatches">${ks.map((k) =>
      `<div class="swatch ${MATERIAUX[k].aspect === 'bois' ? 'bois' : ''} ${pan.materiau === k ? 'actif' : ''}" data-mat="${k}" title="${MATERIAUX[k].nom}" style="background-color:${couleurApercu(k)}"></div>`).join('')}</div></div>`).join('')}</div>
    <div style="margin-top:10px"><h2>Chants</h2>
      <div class="trio" style="grid-template-columns:repeat(4,1fr)">${['L1', 'L2', 'l1', 'l2'].map((r) => `<div><label>${r}</label><select data-ch="${r}">${Object.entries(CHANTS).map(([k, v]) => `<option value="${k}" ${pan.chants[r] === k ? 'selected' : ''}>${k ? v.ep + ' mm' : '—'}</option>`).join('')}</select></div>`).join('')}</div>
      <div class="note" style="margin-top:4px">L1/L2 : rives le long du fil · l1/l2 : rives en travers</div>
    </div>
    <div class="ligne-btn">
      <button class="btn-mini" data-a="fil">↻ Tourner le sens du fil</button>
      <button class="btn-mini" data-a="masquer">◌ Masquer la pièce</button>
      ${s.coins && Object.keys(s.coins).length || s.aretes ? '<button class="btn-mini" data-a="angles">Retirer congés et chanfreins</button>' : ''}
      <button class="btn-mini" data-a="reset">Réinitialiser</button>
      <button class="btn-mini" data-a="fermer">Fermer</button>
    </div>`;
  d.querySelectorAll('[data-mat]').forEach((sw) => (sw.onclick = () => { s.materiau = sw.dataset.mat; recalculer(true); }));
  d.querySelectorAll('[data-ch]').forEach((se) => (se.onchange = () => {
    s.chants = s.chants || {};
    const r = se.dataset.ch;
    const orig = s.filTourne ? { L1: 'l1', L2: 'l2', l1: 'L1', l2: 'L2' }[r] : r;
    s.chants[orig] = se.value;
    recalculer(true);
  }));
  d.querySelector('[data-a=fil]').onclick = () => { s.filTourne = !s.filTourne; recalculer(true); };
  d.querySelector('[data-a=masquer]').onclick = () => { vue.masques.add(m.id + '/' + pan.id); choisir({ moduleId: m.id, pieceId: null }); };
  d.querySelector('[data-a=reset]').onclick = () => { delete m.surcharges[pan.id]; recalculer(true); };
  if (d.querySelector('[data-a=angles]')) d.querySelector('[data-a=angles]').onclick = () => { delete s.coins; delete s.aretes; recalculer(true); };
  d.querySelector('[data-a=fermer]').onclick = () => choisir({ moduleId: m.id, pieceId: null });
  return d;
}

// ---------- Groupes (GR / UGR) : meubles et esquisses portent un identifiant de groupe ; choisir un membre choisit tout le groupe
function etendreGroupes() {
  const E = projet.esquisse.entites;
  const gs = new Set([...idsSel().map((id) => projet.modules.find((m) => m.id === id)?.groupe), ...(cad?.sel || []).map((id) => E.find((e) => e.id === id)?.groupe)].filter(Boolean));
  if (!gs.size) return null;
  return { mods: [...new Set([...idsSel(), ...projet.modules.filter((m) => gs.has(m.groupe)).map((m) => m.id)])], ents: [...new Set([...(cad?.sel || []), ...E.filter((e) => gs.has(e.groupe)).map((e) => e.id)])] };
}
const nouveauGroupe = () => 'G' + (Math.max(0, ...[...projet.modules, ...projet.esquisse.entites].map((x) => +String(x.groupe || '').slice(1) || 0)) + 1);
function grouper3D() {
  const mods = idsSel().map((id) => projet.modules.find((m) => m.id === id)).filter(Boolean);
  const ents = (cad?.sel || []).map((id) => projet.esquisse.entites.find((e) => e.id === id)).filter((e) => e && !e.meta?.profil);
  if (mods.length + ents.length < 2) return aide('Grouper : sélectionne d’abord au moins 2 objets (Maj+clic ou fenêtre), puis GR + Entrée.');
  const g = nouveauGroupe();
  for (const x of [...mods, ...ents]) x.groupe = g;
  histoire.nom = 'Grouper'; sauver();
  aide(`Groupe ${g} : ${[...mods, ...ents].map((x) => x.id).join(', ')}. Un clic sur l’un les prend tous. UGR + Entrée pour dégrouper.`);
}
function degrouper3D() {
  const r = etendreGroupes();
  if (!r) return aide('Dégrouper : sélectionne un groupe d’abord.');
  const E = projet.esquisse.entites, gs = new Set([...r.mods.map((id) => projet.modules.find((m) => m.id === id)?.groupe), ...r.ents.map((id) => E.find((e) => e.id === id)?.groupe)].filter(Boolean));
  for (const x of [...projet.modules, ...E]) if (gs.has(x.groupe)) delete x.groupe;
  histoire.nom = 'Dégrouper'; sauver();
  aide(`Dégroupé (${[...gs].join(', ')}).`);
}
// Allonger un meuble d'un côté (signe +1 : côté max, -1 : côté min) de mm (positif = plus grand) ; l'autre côté reste en place
// pièces 3D faites à partir d'une esquisse (source directe, surface entre formes, ou forme qui recouvre la pièce sur le même plan)
function modulesDeEsquisse(e) {
  const id = e.id, direct = projet.modules.filter((m) => m.source === id);
  if (direct.length) return direct;
  return projet.modules.filter((m) => {
    const src = projet.esquisse.entites.find((x) => x.id === m.source);
    if (!src || clePlanCAD(src.plan || { type: 'sol', decal: 0 }) !== clePlanCAD(e.plan || { type: 'sol', decal: 0 })) return false;
    if (sommets2D(e).some((p) => sommets2D(src).some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.6))) return true;
    const a = boiteCAD(e), b = boiteCAD(src); return a && b && a.x0 < b.x1 - 0.5 && a.x1 > b.x0 + 0.5 && a.y0 < b.y1 - 0.5 && a.y1 > b.y0 + 0.5;
  });
}
// sommets éditables d'une esquisse (coins d'un rectangle, points d'une polyligne, contours d'une surface)
function sommets2D(e) {
  if (e.type === 'rect') return [[e.x, e.y], [e.x + e.w, e.y], [e.x + e.w, e.y + e.h], [e.x, e.y + e.h]];
  if (e.type === 'region') return (e.contours || []).flat();
  if (e.pts) return e.pts;
  if (e.type === 'ligne') return [e.a, e.b];
  return [];
}
// déplace les sommets d'une esquisse qui passent le test ; un rectangle reste un rectangle tant que c'est possible
function bougerSommets(e, test, [du, dv]) {
  const r2 = (x) => Math.round(x * 100) / 100, mv = (p) => (test(p) ? [r2(p[0] + du), r2(p[1] + dv)] : p);
  if (e.type === 'cercle' || e.type === 'ellipse') {
    const rx = e.r ?? e.rx, ry = e.r ?? e.ry, q = [[e.cx + rx, e.cy], [e.cx - rx, e.cy], [e.cx, e.cy + ry], [e.cx, e.cy - ry]], pris = q.map(test);
    if (!pris.some(Boolean) && !test([e.cx, e.cy])) return false;
    // tout le rond (ou son centre) : on le déplace ; un côté seulement : il s'allonge de ce côté (oblong)
    if (pris.every(Boolean) || test([e.cx, e.cy])) { e.cx = r2(e.cx + du); e.cy = r2(e.cy + dv); return true; }
    const j = Math.abs(du) >= Math.abs(dv) ? 0 : 1, dep = j ? dv : du, max = j ? pris[2] && !pris[3] : pris[0] && !pris[1];
    const mil = j ? e.cy : e.cx, cote = (p) => (max ? p[j] > mil + 1e-6 : p[j] < mil - 1e-6), bouge = (p) => p.map((x, t) => (t === j ? x + dep : x));
    const src = echantillonnerCAD(e)[0]?.pts || [], out = [];
    for (let n = 0; n < src.length; n++) {
      const p = src[n], p2 = src[(n + 1) % src.length];
      out.push(cote(p) ? bouge(p) : p);
      if (cote(p) !== cote(p2) && Math.abs(p2[j] - p[j]) > 1e-9) { const t = (mil - p[j]) / (p2[j] - p[j]); if (t > 1e-6 && t < 1 - 1e-6) { const x = p.map((v, k) => v + (p2[k] - v) * t); out.push(...(cote(p) ? [bouge(x), x] : [x, bouge(x)])); } }
    }
    for (const k of ['cx', 'cy', 'r', 'rx', 'ry', 'angle']) delete e[k];
    Object.assign(e, { type: 'poly', ferme: true, pts: out.map((p) => p.map(r2)) });
    return true;
  }
  const av = sommets2D(e); if (!av.some(test)) return false;
  if (e.type === 'rect') {
    const n = av.map(mv), xs = n.map((p) => p[0]), ys = n.map((p) => p[1]);
    if (n[0][1] === n[1][1] && n[2][1] === n[3][1] && n[0][0] === n[3][0] && n[1][0] === n[2][0]) Object.assign(e, { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) });
    else { for (const k of ['x', 'y', 'w', 'h']) delete e[k]; Object.assign(e, { type: 'poly', ferme: true, pts: n }); }
  } else if (e.type === 'region') e.contours = e.contours.map((c) => c.map(mv));
  else if (e.pts) e.pts = e.pts.map(mv);
  else if (e.type === 'ligne') { e.a = mv(e.a); e.b = mv(e.b); }
  return true;
}
function etirerModule(m, axe, signe, mm) {
  const i = { x: 0, y: 1, z: 2 }[axe];
  if (m.typo === 'libre') {
    const o = m.params.orientation || 'plat', epAxe = { plat: 'y', face: 'z', cote: 'x' }[o];
    if (axe === epAxe) {
      const ep = Math.max(0.5, m.params.ep + mm), r = ep - m.params.ep; m.params.ep = ep;
      if (o === 'plat') { if (signe < 0) m.position[1] -= r; } else m.position[i] += (signe * r) / 2;
      return true;
    }
    let e = projet.esquisse.entites.find((x) => x.id === m.source), propre = false;
    // forme gardée dans le panneau lui-même (pas d'esquisse source) : on étire ses contours
    if (!e && m.params.contours?.length) { e = { contours: m.params.contours }; propre = true; }
    if (!e) return false;
    // axe 3D → axe 2D de l'esquisse et son sens (u = s·X)
    const map = { plat: { x: [0, 1], z: [1, -1] }, face: { x: [0, 1], y: [1, 1] }, cote: { z: [0, -1], y: [1, 1] } }[o][axe];
    if (!map) return false;
    const [j, sg] = map, b = boiteCAD(e), max = signe * sg > 0, val = j ? (max ? b.y1 : b.y0) : (max ? b.x1 : b.x0), dep = signe * sg * mm;
    const f = (p) => (Math.abs(p[j] - val) < 0.5 ? p.map((x, t) => (t === j ? x + dep : x)) : p);
    // rond, ellipse… : on coupe la forme par son milieu et on écarte la moitié (un rond devient un oblong)
    if (['cercle', 'ellipse', 'arc'].includes(e.type) || (e.pts && e.pts.length > 12)) {
      const ech = echantillonnerCAD(e)[0]; if (!ech) return false;
      const mil = j ? (b.y0 + b.y1) / 2 : (b.x0 + b.x1) / 2, cote = (p) => (max ? p[j] > mil + 1e-6 : p[j] < mil - 1e-6), bouge = (p) => p.map((x, t) => (t === j ? x + dep : x));
      const src = ech.pts, out = [];
      for (let n = 0; n < src.length; n++) {
        const p = src[n], q = src[(n + 1) % src.length];
        out.push(cote(p) ? bouge(p) : p);
        if (cote(p) !== cote(q) && Math.abs(q[j] - p[j]) > 1e-9) {
          const t = (mil - p[j]) / (q[j] - p[j]); if (t > 1e-6 && t < 1 - 1e-6) { const x = p.map((v, k) => v + (q[k] - v) * t); out.push(...(cote(p) ? [bouge(x), x] : [x, bouge(x)])); }
        }
      }
      const pts = out.map((p) => p.map((v) => Math.round(v * 100) / 100));
      for (const k of Object.keys(e)) if (!['id', 'calque', 'plan', 'groupe', 'masque', 'bloque'].includes(k)) delete e[k];
      Object.assign(e, { type: 'poly', ferme: true, pts });
      return true;
    }
    if (e.type === 'rect') { if (j === 0) { if (max) e.w += dep; else { e.x += dep; e.w -= dep; } } else { if (max) e.h += dep; else { e.y += dep; e.h -= dep; } } }
    else if (e.pts) e.pts = e.pts.map(f);
    else if (e.contours) { e.contours = e.contours.map((c) => c.map(f)); if (propre) { m.params.contours = e.contours; m.position[i] += (signe * mm) / 2; } }
    else if (e.type === 'ligne') { e.a = f(e.a); e.b = f(e.b); }
    else return false;
    return true;
  }
  const champs = (SCHEMAS[m.typo] || SCHEMA).flatMap((g) => g.champs);
  const dim = { x: ['largeur', 'longueur', 'diametre', 'L'], y: ['hauteur', 'H'], z: ['profondeur', 'diametre', 'P'] }[axe].find((d) => m.params[d] !== undefined && champs.some((c) => c.cle === d));
  const champ = dim && champs.find((c) => c.cle === dim);
  if (!champ) return false;
  const v = Math.max(champ.min ?? 1, Math.min(champ.max ?? 1e6, m.params[dim] + mm)), r = v - m.params[dim];
  m.params[dim] = v;
  if (axe === 'y') { if (signe < 0) m.position[1] -= r; } else m.position[i] += (signe * r) / 2;
  return true;
}
function choisir(s) {
  sel = { ...s, ouverts: sel.ouverts, calques: sel.calques };
  if (!s.pieceId) {
    const g = etendreGroupes();
    if (g) { sel.moduleId = g.mods[0] || null; sel.multi = g.mods.length > 1 ? g.mods : undefined; initCAD(); cad.sel = g.ents; majEsquisse3D(cad.sel); }
  }
  recalculer(true);
}
// ---------- Aligner (comme Rhino) : mode choisi, puis clic sur le meuble de référence
let modeAligner = null;
function aligner3D(m, ref, a) {
  const eR = genererModule(ref).encombrement, eM = genererModule(m).encombrement;
  const lR = eR.largeur, lM = eM.largeur;
  if (a === 'gauche') m.position[0] = ref.position[0] - lR / 2 + lM / 2;
  if (a === 'droite') m.position[0] = ref.position[0] + lR / 2 - lM / 2;
  if (a === 'centreV') m.position[0] = ref.position[0];
  if (a === 'haut') m.position[1] = ref.position[1] + eR.hauteur - eM.hauteur;
  if (a === 'bas') m.position[1] = ref.position[1];
  if (a === 'centreH') m.position[1] = ref.position[1] + eR.hauteur / 2 - eM.hauteur / 2;
  if (a === 'facade') m.position[2] = ref.position[2] + eR.zAvant - eM.zAvant;
  if (a === 'cote-d') m.position[0] = ref.position[0] + lR / 2 + lM / 2;
  if (a === 'cote-g') m.position[0] = ref.position[0] - lR / 2 - lM / 2;
}
$('#sel-aligner').onchange = (e) => {
  const v = e.target.value;
  e.target.value = '';
  if (!v) return;
  if (!sel.moduleId) { $('#aide').textContent = 'Aligner : sélectionne d’abord le meuble à déplacer.'; return; }
  modeAligner = v;
  $('#aide').textContent = `Aligner ${sel.moduleId} (${e.target.querySelector(`[value="${v}"]`).textContent.toLowerCase()}) : clique le meuble de référence · Échap pour annuler`;
  $('#aide').classList.add('alerte');
};
function finAligner() { modeAligner = null; $('#aide').classList.remove('alerte'); $('#aide').textContent = AIDE; }
const AIDE = $('#aide').textContent;

// ---------- Sélection multiple : fenêtre à la souris, ou Maj / Ctrl + clic
const idsSel = () => (sel.multi?.length ? sel.multi : sel.moduleId ? [sel.moduleId] : []);
const choisirPlusieurs = (ids) => choisir({ moduleId: ids[0] || null, pieceId: null, multi: ids.length > 1 ? ids : undefined });
vue.onFenetre = (ids0, e, esq = []) => {
  const ids = [...new Set(ids0.map((x) => x.split('.')[0]))];
  if (modeAligner || outil3d) return;
  // la fenêtre prend aussi les esquisses (tracés) ; s'il n'y a qu'elles, ce sont elles qui sont sélectionnées
  if (!ids.length && esq.length) {
    initCAD();
    cad.sel = e.ctrlKey ? cad.sel.filter((x) => !esq.includes(x)) : e.shiftKey ? [...new Set([...cad.sel, ...esq])] : esq;
    esqSel = cad.sel[0] || null;
    sel = { moduleId: null, pieceId: null, ouverts: sel.ouverts, calques: sel.calques };
    if (!e.ctrlKey) { const g = etendreGroupes(); if (g) { cad.sel = g.ents; if (g.mods.length) { majEsquisse3D(cad.sel); return choisirPlusieurs(g.mods); } } }
    vue.selectionner(sel); majEsquisse3D(cad.sel); afficherInspecteur();
    return;
  }
  initCAD();
  cad.sel = e.ctrlKey ? cad.sel.filter((x) => !esq.includes(x)) : e.shiftKey ? [...new Set([...cad.sel, ...esq])] : [...esq];
  esqSel = cad.sel[0] || null;
  const avant = idsSel();
  choisirPlusieurs(e.ctrlKey ? avant.filter((x) => !ids.includes(x)) : e.shiftKey ? [...new Set([...avant, ...ids])] : ids);
  majEsquisse3D(cad.sel);
};
function dupliquerSel() {
  const ids = idsSel();
  if (ids.length < 2) { const n = dupliquer(projet, ids[0]); return choisir({ moduleId: n.id, pieceId: null }); }
  const bs = plat.modules.filter(({ module }) => ids.includes(module.id)).map(({ module, gen }) => boiteModule(module, gen));
  const pas = Math.max(...bs.map((b) => b.x1)) - Math.min(...bs.map((b) => b.x0));
  choisirPlusieurs(ids.map((id) => {
    const o = projet.modules.find((m) => m.id === id), n = dupliquer(projet, id);
    n.position = [o.position[0] + pas, o.position[1], o.position[2]];
    return n.id;
  }));
}
// supprime toute la sélection (meubles et esquisses) ; Ctrl+Z la rend
function supprimerSel() {
  const ids = idsSel(), esqs = (cad?.sel || []).filter((x) => projet.esquisse.entites.some((e) => e.id === x));
  if (!ids.length && !esqs.length) return;
  histoire.nom = `Supprimer ${[...ids, ...esqs].join(', ')}`;
  ids.forEach((id) => supprimer(projet, id));
  if (esqs.length) { projet.esquisse.entites = projet.esquisse.entites.filter((x) => !esqs.includes(x.id)); cad.etat = projet.esquisse; cad.sel = []; esqSel = null; majEsquisse3D([]); }
  choisir({ moduleId: null, pieceId: null });
  aide('');
}
let esqSel = null; // esquisse cliquée dans la 3D
function supprimerEsquisses() {
  const ids = cad.sel;
  cad.etat.entites = cad.etat.entites.filter((x) => !ids.includes(x.id));
  cad.sel = []; esqSel = null;
  cad.libelle = ids.length > 1 ? `Supprimer ${ids.length} esquisses` : `Supprimer ${ids[0]}`;
  cad.valider(); majEsquisse3D([]); afficherInspecteur();
  aide('');
}
// double-clic dans la 3D : les cotes de l'esquisse ou du meuble s'ouvrent à côté de la souris
vue.onDoubleEsquisse = (id, ev) => { vue.onEsquisse(id, {}); const e = projet.esquisse.entites.find((x) => x.id === id); if (e) editerEntite(e, ev.clientX, ev.clientY); };
vue.onDoubleMeuble = (s, ev) => editerMeuble(s, ev.clientX, ev.clientY);
const cleEclate = (mid, pid) => { const m = projet.modules.find((x) => x.id === mid); const n = m ? genererModule(m).panneaux.length : 0; return pid && n > 1 ? `${mid}/${pid}` : mid; };
vue.lireEclate = () => projet.eclate;
function lancerOutil3d(nom) {
  if (outil3d === OUTILS3D[nom]) return finirOutil3d();
  finirOutil3d();
  outil3d = OUTILS3D[nom];
  document.querySelector(`#barre3d [data-o3="${nom}"]`)?.classList.add('actif');
  if (outil3d.esquisses !== false) { vue.setVisible('esquisse', true); majBoutonEsq(); }
  outil3d.debut();
}
function majBoutonEsq() { const b = $('#btn-esq span'); if (b) b.textContent = vue.visibles.esquisse === false ? 'Afficher' : 'Masquer'; }
function basculerEsquisses() {
  vue.setVisible('esquisse', vue.visibles.esquisse === false);
  majBoutonEsq();
  aide(vue.visibles.esquisse === false ? 'Esquisses masquées (H ou le bouton pour les remontrer).' : 'Esquisses affichées.');
}
// Projeter (Project de Rhino) : les esquisses sélectionnées retombent au sol, à plat (hauteur 0).
// Une esquisse verticale (plan de face) s'écrase sur sa trace au sol.
function projeterAuSol() {
  initCAD();
  const E = projet.esquisse.entites, ids = (cad.sel || []).filter((id) => E.some((e) => e.id === id));
  if (!ids.length) return aide('Projeter : sélectionne d’abord les esquisses (clic, Maj+clic ou fenêtre), puis Projeter ou PR + Entrée.');
  let n = 0;
  for (const id of ids) {
    const e = E.find((x) => x.id === id), pl = e.plan || { type: 'sol', decal: 0 };
    if ((pl.type || 'sol') === 'sol' && !(pl.decal || 0)) continue;
    if (pl.type === 'face' || pl.type === 'cote') {
      // chaque point du plan vertical tombe au sol à sa place (x, z) : un trait vertical devient un point
      const P = plan3dCAD(pl), t = transformerCAD(e, (q) => { const [x, , z] = P.en3d(q); return [x, -z]; });
      Object.keys(e).forEach((k) => delete e[k]); Object.assign(e, t, { id, calque: t.calque ?? e.calque });
    }
    e.plan = { type: 'sol', decal: 0 };
    n++;
  }
  if (!n) return aide('Projeter : ces esquisses sont déjà au sol.');
  cad.libelle = `Projeter au sol (${n})`; cad.valider();
  recalculer(true); majEsquisse3D(cad.sel);
  aide(`${n} esquisse(s) projetée(s) au sol (hauteur 0). Ctrl+Z pour revenir.`);
}
// ---------- Copier / coller / dupliquer en 3D : meubles, pièces, extrusions et esquisses sélectionnés.
// La copie garde tout (calque, matériaux, usinages, forme) ; une extrusion reste liée à son esquisse (comme un composant).
function copierObjets3D(mods, ents, d) {
  initCAD();
  // une copie d'un groupe forme un nouveau groupe
  const gMap = new Map(); let gN = +nouveauGroupe().slice(1);
  const gDe = (g) => g && (gMap.get(g) || gMap.set(g, 'G' + gN++).get(g));
  const nm = mods.map((src) => {
    const m = JSON.parse(JSON.stringify(src));
    m.id = 'M' + ++projet.compteur;
    if (m.groupe) m.groupe = gDe(m.groupe);
    m.position = m.position.map((v, i) => Math.round((v + d[i]) * 10) / 10);
    projet.modules.push(m);
    return m.id;
  });
  const ne = ents.map((o) => {
    const pl = o.plan || { type: 'sol', decal: 0 }, [du, dv, dd] = plan3dCAD(pl).delta(d);
    const t = transformerCAD(o, ([x, y]) => [x + du, y + dv], { conserveRect: true });
    delete t.id;
    return cad.ajouter({ ...t, calque: o.calque, plan: { ...pl, decal: (pl.decal || 0) + dd }, ...(o.groupe ? { groupe: gDe(o.groupe) } : {}) }).id;
  });
  if (ne.length) { cad.libelle = 'Copier'; cad.valider(); }
  return { nm, ne };
}
let presse3DContenu = null;
function selection3D() {
  const mods = idsSel().map((id) => projet.modules.find((m) => m.id === id)).filter(Boolean);
  const ents = (cad?.sel || []).map((id) => projet.esquisse.entites.find((e) => e.id === id)).filter((e) => e && !e.meta?.profil);
  return { mods, ents };
}
function choisirCopies({ nm, ne }) {
  if (nm.length) { if (cad) cad.sel = ne; choisirPlusieurs(nm); majEsquisse3D(ne); }
  else { sel = { moduleId: null, pieceId: null, ouverts: sel.ouverts, calques: sel.calques }; cad.sel = ne; esqSel = ne[0] || null; recalculer(true); vue.selectionner(sel); majEsquisse3D(ne); }
}
function presse3D(k) {
  if (k === 'c') {
    const s = selection3D();
    if (!s.mods.length && !s.ents.length) return aide('Ctrl+C : sélectionne d’abord des objets ou des esquisses.');
    presse3DContenu = JSON.parse(JSON.stringify(s));
    return aide(`${s.mods.length + s.ents.length} objet(s) copié(s) · Ctrl+V pour coller à côté.`);
  }
  const s = k === 'd' ? selection3D() : presse3DContenu;
  if (!s || (!s.mods.length && !s.ents.length)) return aide(k === 'd' ? 'Ctrl+D : sélectionne d’abord ce qu’il faut dupliquer.' : 'Ctrl+V : rien à coller (Ctrl+C d’abord).');
  // à droite de l'original, écartées de sa largeur + 50 mm
  const xs = [...s.mods.map((m) => vue.boiteModules([m.id])).filter(Boolean).flatMap((b) => [b.min[0], b.max[0]]), ...s.ents.flatMap((e) => { const b = boiteCAD(e); return [b.x0, b.x1]; })];
  const dx = Math.round(Math.max(...xs) - Math.min(...xs) + 50);
  if (k === 'v') presse3DContenu = { mods: s.mods.map((m) => ({ ...JSON.parse(JSON.stringify(m)), position: [m.position[0] + dx, m.position[1], m.position[2]] })), ents: s.ents.map((e) => transformerCAD(e, ([x, y]) => [x + dx, y], { conserveRect: true })) };
  histoire.nom = k === 'd' ? 'Dupliquer' : 'Coller';
  const r = copierObjets3D(s.mods, s.ents, [dx, 0, 0]);
  choisirCopies(r);
  aide(`${r.nm.length + r.ne.length} copie(s) ${k === 'd' ? 'dupliquée(s)' : 'collée(s)'} à ${dx} mm à droite · G pour la déplacer · Ctrl+Z pour revenir.`);
}
// Ligne de commande de la 3D, comme le Dessin et Rhino : AL + Entrée, ME, EX, DE, TO, ZS…
let commande3d = '', minuterieG = null;
const NOMS_ALIGNER = { R: 'à droite', L: 'à gauche', T: 'en haut', B: 'en bas', C: 'au centre', H: 'centré à l’horizontale', V: 'centré à la verticale' };
const COMMANDES3D = { ec: 'eclater', eclate: 'eclater', eclater: 'eclater', explode: 'eclater', bd: 'difference', booleandifference: 'difference', diff: 'difference', difference: 'difference', sp: 'points', solidpton: 'points', pts: 'points', pointson: 'points', rc: 'recuperer', dupfaceborder: 'recuperer', dupborder: 'recuperer', gr: 'grouper', group: 'grouper', grouper: 'grouper', ugr: 'degrouper', ungroup: 'degrouper', degrouper: 'degrouper', ee: 'extruderEntre', exe: 'extruderEntre', sf: 'esquisseFace', esqface: 'esquisseFace', sk: 'esquisseFace', al: 'aligner', aligner: 'aligner', me: 'mesure', mes: 'mesure', mesurer: 'mesure', di: 'mesure', ex: 'extruder', pe: 'percer', re: 'rectangle', rec: 'rectangle', tx: 'texte', de: 'deplacer', g: 'deplacer', to: 'tourner', ro: 'tourner', t: 'tourner', rotate: 'tourner', zs: 'zs', ze: 'tout', h: 'esq', co: 'copier', copy: 'copier', copier: 'copier', cg: 'conge', fi: 'conge', ch: 'chanfrein', pr: 'projeter', proj: 'projeter', project: 'projeter' };
let derniereCommande3d = '';
function executerCommande3d(c) {
  derniereCommande3d = c;
  const n = COMMANDES3D[c.toLowerCase()];
  if (!n) return aide(`Commande inconnue : ${c.toUpperCase()} (AL aligner · ME mesurer · EX extruder · DE déplacer · TO tourner · ZS zoom · H esquisses)`);
  if (n === 'deplacer') return $('#btn-deplacer').click();
  if (n === 'tourner') return lancerOutil3d('tourner');
  if (n === 'zs') return zoomSelection();
  if (n === 'tout') return boite && vue.vues.forEach((v) => vue.cadrerVue(v, boite));
  if (n === 'esq') return basculerEsquisses();
  if (n === 'projeter') return projeterAuSol();
  if (n === 'grouper') return grouper3D();
  if (n === 'degrouper') return degrouper3D();
  $('#aide').textContent = AIDE;
  lancerOutil3d(n);
}
// Glisser une esquisse en 3D : en vue de face / de côté on la monte ou la descend, en vue de dessus on la déplace au sol (pas de 1 mm)
let glisseOrig = null;
vue.onGlisserEsquisse = (ids, d, fin, avecMeubles = false) => {
  initCAD();
  const E = projet.esquisse.entites;
  glisseOrig ||= ids.map((id) => JSON.parse(JSON.stringify(E.find((x) => x.id === id)))).filter(Boolean);
  const [dx, dy, dz] = d.map((v) => Math.round(v));
  for (const o of glisseOrig) {
    const e = E.find((x) => x.id === o.id); if (!e) continue;
    const pl = o.plan || { type: 'sol', decal: 0 }, [du, dv, dd] = plan3dCAD(pl).delta([dx, dy, dz]);
    const t = transformerCAD(o, ([x, y]) => [x + du, y + dv], { conserveRect: true });
    Object.keys(e).forEach((k) => delete e[k]); Object.assign(e, t, { plan: { ...pl, decal: (pl.decal || 0) + dd } });
  }
  majEsquisse3D(ids);
  const txt = `Esquisse ${ids.join(', ')} : ${(glisseOrig[0]?.plan?.type || 'sol') === 'face' ? `X ${dx} · haut. ${dy} · prof. ${dz}` : `X ${dx} · Z ${dz} · hauteur ${dy}`} mm`;
  $('#aide').textContent = txt;
  if (!fin) return;
  if (avecMeubles) { glisseOrig = null; cad.libelle = 'Déplacer'; cad.valider(); return; }
  // les panneaux extrudés de ces esquisses suivent (montée / descente du plan)
  for (const o of glisseOrig) for (const m of projet.modules.filter((x) => x.source === o.id)) {
    if (m.params.orientation === 'face') m.position[2] += dz; else if (m.params.orientation === 'cote') m.position[0] += dx; else m.position[1] += dy;
  }
  glisseOrig = null;
  cad.libelle = 'Déplacer l’esquisse (3D)'; cad.valider();
  recalculer(true);
  $('#aide').textContent = txt + ' · Ctrl+Z pour revenir';
};
vue.entiteEsquisse = (id) => projet.esquisse.entites.find((x) => x.id === id);
vue.nomEsquisse = (id) => {
  const e = projet.esquisse.entites.find((x) => x.id === id); if (!e) return id;
  const b = boiteCAD(e), r = (v) => Math.round(v * 10) / 10;
  return `${id} (${NOMS_TYPES[e.type] || e.type}) · ${r(b.x1 - b.x0)} × ${r(b.y1 - b.y0)}`;
};
vue.onEsquisse = (id, e) => {
  if (outil3d) return outil3d.esquisse?.(id);
  initCAD();
  // Maj ajoute, Ctrl enlève (comme Rhino) ; la sélection est la même que dans le Dessin
  if (e?.ctrlKey) cad.sel = cad.sel.filter((x) => x !== id);
  else if (e?.shiftKey) cad.sel = cad.sel.includes(id) ? cad.sel.filter((x) => x !== id) : [...cad.sel, id];
  else cad.sel = [id];
  esqSel = cad.sel.includes(id) ? id : cad.sel[0] || null;
  // sélection mixte : Maj / Ctrl gardent les meubles déjà choisis (on déplace tout ensemble)
  if (!(e?.shiftKey || e?.ctrlKey)) sel = { moduleId: null, pieceId: null, ouverts: sel.ouverts, calques: sel.calques };
  if (!e?.ctrlKey) { const g = etendreGroupes(); if (g) { cad.sel = g.ents; if (g.mods.length) { majEsquisse3D(cad.sel); return choisirPlusieurs(g.mods); } } }
  majEsquisse3D(cad.sel);
  vue.selectionner(sel);
  afficherInspecteur();
  if (typeof majVcb === 'function') majVcb();
};
vue.onSelection = (s, e) => {
  if (outil3d) return outil3d.objet?.(s, e);
  esqSel = null;
  if (cad && !e?.shiftKey && !e?.ctrlKey) cad.sel = [];
  if (s.moduleId?.includes('.')) s = { moduleId: s.moduleId.split('.')[0], pieceId: null };
  if (modeAligner) {
    if (s.moduleId && s.moduleId !== sel.moduleId) {
      const m = moduleSel(), ref = projet.modules.find((x) => x.id === s.moduleId);
      aligner3D(m, ref, modeAligner);
      finAligner();
      recalculer(true);
    }
    return;
  }
  if (s.moduleId && (e?.shiftKey || e?.ctrlKey)) {
    const ids = idsSel();
    choisirPlusieurs(ids.includes(s.moduleId) ? ids.filter((x) => x !== s.moduleId) : e.ctrlKey && !e.shiftKey ? ids : [...ids, s.moduleId]);
    if (cad?.sel.length) majEsquisse3D(cad.sel);
    return;
  }
  if (s.moduleId || !vue.modeDeplacement) choisir(s);
};

// ---------- Poussé-tiré (comme SketchUp) : la face tirée change la cote, la face opposée reste en place
let baseTirer = null;
let poussee = null; // dernière face tirée : la prochaine valeur tapée devient la cote exacte
let attenteTirer = false;
$('#btn-pousser').onclick = () => {
  vue.outilPousser = !vue.outilPousser;
  $('#btn-pousser').classList.toggle('actif', vue.outilPousser);
  $('#aide').textContent = vue.outilPousser ? 'Poussé-tiré : clique-glisse une face extérieure d’un meuble (pas de 5 mm)' : AIDE;
};
vue.onPousser = (mid, axe, signe, mm, fin) => {
  const m = projet.modules.find((x) => x.id === mid);
  if (!m || m.typo === 'libre' || m.typo === 'panneau' || (m.source && axe !== 'y')) return;
  if (!baseTirer) baseTirer = { params: { ...m.params }, position: [...m.position] };
  const b = baseTirer;
  const dim = { x: 'largeur', y: 'hauteur', z: 'profondeur' }[axe];
  const champ = (SCHEMAS[m.typo] || SCHEMA).flatMap((g) => g.champs).find((c) => c.cle === dim);
  if (!champ) return;
  const i = { x: 0, y: 1, z: 2 }[axe];
  // accroche de la face tirée sur les faces des autres meubles (20 mm), sauf si une cote exacte a été tapée
  let delta = mm;
  if (!fin || !poussee?.exacte) {
    const faceBase = axe === 'y' ? (signe > 0 ? b.position[1] + genererModule({ ...m, params: b.params }).encombrement.hauteur : b.position[1]) : b.position[i] + (signe * b.params[dim]) / 2;
    let meilleur = null;
    for (const o of plat.modules) {
      if (o.module.id === mid) continue;
      const bo = boiteModule(o.module, o.gen);
      for (const f of axe === 'x' ? [bo.x0, bo.x1] : axe === 'z' ? [bo.z0, bo.z1] : [bo.y0, bo.y1]) {
        const d = signe * (f - faceBase);
        if (Math.abs(d - mm) < 20 && (meilleur === null || Math.abs(d - mm) < Math.abs(meilleur - mm))) meilleur = Math.round(d);
      }
    }
    if (meilleur !== null) delta = meilleur;
  }
  const v = Math.max(champ.min, Math.min(champ.max, b.params[dim] + delta));
  const reel = v - b.params[dim];
  m.params[dim] = v;
  m.position = [...b.position];
  if (axe === 'y') { if (signe < 0) m.position[1] = Math.max(0, b.position[1] - reel); }
  else m.position[i] = b.position[i] + (signe * reel) / 2;
  $('#aide').textContent = `${m.id} · ${champ.label} : ${v} mm (${reel >= 0 ? '+' : ''}${reel})${delta !== mm ? ' · accroché à un meuble voisin' : ''}`;
  if (fin) {
    baseTirer = null;
    poussee = { mid, axe, signe, dim, label: champ.label, exacte: false };
    recalculer(true);
    // cote exacte au clavier, comme dans SketchUp
    $('#vcb').hidden = false;
    $('#vcb-axe').textContent = `${mid} · ${champ.label}`; $('#vcb-axe').style.background = '#b5652d';
    $('#vcb-val').value = ''; $('#vcb-val').placeholder = `${v} mm`; $('#vcb-val').focus();
    return;
  }
  if (!attenteTirer) { attenteTirer = true; requestAnimationFrame(() => { attenteTirer = false; recalculer(false); }); }
};

// ---------- Saisie de distance au clavier (comme la boîte de mesure de SketchUp)
const AXES_VCB = { x: ['X', '#c0392b'], y: ['Y (hauteur)', '#2f6fb3'], z: ['Z (profondeur)', '#3c8c4a'], r: ['Rotation (°)', '#7a4fa0'] };
let axeVcb = 'x';
function majVcb() {
  if (poussee && vue.outilPousser) { $('#vcb').hidden = onglet !== '3d'; return; }
  $('#vcb').hidden = !(onglet === '3d' && (sel.moduleId || cad?.sel.length));
  $('#vcb-axe').textContent = AXES_VCB[axeVcb][0];
  $('#vcb-axe').style.background = AXES_VCB[axeVcb][1];
}
$('#vcb-val').addEventListener('keydown', (e) => {
  if (poussee && e.key === 'Enter') {
    const v = parseFloat(e.target.value.replace(',', '.'));
    const m = projet.modules.find((x) => x.id === poussee.mid);
    e.target.value = '';
    if (isNaN(v) || !m) return;
    poussee.exacte = true;
    baseTirer = null;
    vue.onPousser(poussee.mid, poussee.axe, poussee.signe, v - m.params[poussee.dim], true);
    return;
  }
  if (poussee && (e.key === 'Escape' || e.key.startsWith('Arrow'))) { poussee = null; $('#vcb-val').placeholder = 'distance mm'; }
  if (e.key === 'ArrowRight') { axeVcb = 'x'; majVcb(); e.preventDefault(); }
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { axeVcb = 'y'; majVcb(); e.preventDefault(); }
  if (e.key === 'ArrowLeft') { axeVcb = 'z'; majVcb(); e.preventDefault(); }
  if (e.key === 'Escape') { e.target.value = ''; e.target.blur(); }
  if (e.key === 'Enter') {
    const d = parseFloat(e.target.value.replace(',', '.'));
    // esquisses sélectionnées (sans meuble) : même déplacement tapé, sur l'axe choisi (↑ = monter / descendre)
    if (!isNaN(d) && !sel.moduleId && cad?.sel.length && axeVcb !== 'r') {
      e.target.value = ''; e.target.blur();
      return vue.onGlisserEsquisse([...cad.sel], { x: [d, 0, 0], y: [0, d, 0], z: [0, 0, d] }[axeVcb], true);
    }
    if (isNaN(d) || !sel.moduleId) return;
    let ids = idsSel();
    // Ctrl + Entrée : déplace une copie
    if (e.ctrlKey) ids = ids.map((id) => { const p = [...projet.modules.find((m) => m.id === id).position], n = dupliquer(projet, id); n.position = p; return n.id; });
    const ms = projet.modules.filter((m) => ids.includes(m.id));
    const dy = axeVcb === 'y' ? d : 0; // négatif permis (sous le sol aussi, comme Rhino)
    for (const m of ms) {
      if (axeVcb === 'r') m.rotation = ((((m.rotation || 0) + d) % 360) + 360) % 360;
      else m.position[{ x: 0, y: 1, z: 2 }[axeVcb]] += axeVcb === 'y' ? dy : d;
    }
    // sélection mixte : les esquisses choisies bougent de la même distance (pas avec Ctrl+Entrée, qui copie les meubles)
    const esqs = e.ctrlKey ? [] : (cad?.sel || []).filter((eid) => projet.esquisse.entites.some((x) => x.id === eid));
    if (esqs.length && axeVcb !== 'r') vue.onGlisserEsquisse(esqs, { x: [d, 0, 0], y: [0, axeVcb === 'y' ? dy : d, 0], z: [0, 0, d] }[axeVcb], true, true);
    e.target.value = ''; e.target.blur();
    choisirPlusieurs(ids);
  }
});
document.addEventListener('keydown', (e) => {
  if (onglet !== '3d' || !(sel.moduleId || cad?.sel.length) || e.target.matches('input, select, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^[0-9.,-]$/.test(e.key)) { $('#vcb-val').focus(); }
  if (e.key === 'ArrowRight') axeVcb = 'x';
  if (e.key === 'ArrowUp') axeVcb = 'y';
  if (e.key === 'ArrowLeft') axeVcb = 'z';
  majVcb();
});
$('#btn-dispo').onclick = () => {
  const persp = vue.vues.findIndex((v) => v.type === 'perspective');
  vue.setDisposition(vue.disposition === '4' ? persp : '4');
  majDispo();
};
function majDispo() {
  $('#btn-dispo').textContent = vue.disposition === '4' ? '▢ 1 vue' : '⊞ 4 vues';
}
majDispo();
vue.onVue = majDispo;
let departGroupe = null;
vue.onDeplacement = (id, pos, fin) => {
  const m = projet.modules.find((x) => x.id === id);
  if (!m) return null;
  const suite = projet.modules.filter((x) => sel.multi?.includes(x.id) && x.id !== id);
  // le groupe s'aimante aux autres meubles, pas à lui-même
  const p = aimanter(suite.length ? { ...projet, modules: projet.modules.filter((x) => !suite.includes(x)) } : projet, id, pos);
  const delta = p.map((v, i) => v - m.position[i]);
  for (const x of suite) { x.position = x.position.map((v, i) => v + delta[i]); vue.groupes[x.id]?.position.set(...x.position); }
  // sélection mixte : les esquisses choisies suivent (même déplacement total depuis le début du geste)
  const esqs = (cad?.sel || []).filter((eid) => projet.esquisse.entites.some((x) => x.id === eid));
  if (esqs.length) {
    departGroupe ||= [...m.position];
    const tot = p.map((v, i) => v - departGroupe[i]);
    vue.onGlisserEsquisse(esqs, tot, fin, true);
    if (fin) departGroupe = null;
  }
  m.position = p;
  document.querySelectorAll('[data-pos]').forEach((inp) => (inp.value = p[+inp.dataset.pos]));
  if (fin) recalculer(false);
  return p;
};

// ---------- Menus
const menuAjouter = $('#menu-ajouter');
for (const [k, t] of Object.entries(TYPOLOGIES)) {
  if (t.cache) continue;
  const b = document.createElement('button');
  const d = t.defauts;
  b.innerHTML = `${t.nom}<small>${d.largeur}×${d.hauteur}×${d.profondeur}</small>`;
  b.onclick = () => { const m = ajouterModule(projet, k); fermerMenus(); choisir({ moduleId: m.id, pieceId: null }); };
  menuAjouter.appendChild(b);
}
menuBriques();

const VISIBLES = [['facade', 'Façades (portes)'], ['corps', 'Corps et étagères'], ['fond', 'Fonds'], ['plan', 'Plans de travail'], ['quincaillerie', 'Quincaillerie et assemblages'], ['garnissage', 'Coussins et garnissage'], ['esquisse', 'Esquisses du Dessin'], ['cotes', 'Cotes 3D']];
for (const [k, n] of VISIBLES) {
  const l = document.createElement('label');
  l.innerHTML = `<input type="checkbox" ${vue.visibles[k] === false ? '' : 'checked'}> ${n}`;
  l.querySelector('input').onchange = (e) => vue.setVisible(k, e.target.checked);
  $('#menu-affichage').appendChild(l);
}
{
  const l = document.createElement('label');
  l.innerHTML = '<input type="checkbox" checked> Résumé (en haut à droite)';
  l.querySelector('input').onchange = (e) => ($('#resume').hidden = !e.target.checked);
  $('#menu-affichage').appendChild(l);
}

function fermerMenus() { document.querySelectorAll('details.menu').forEach((d) => (d.open = false)); }
document.addEventListener('click', (e) => { if (!e.target.closest('details.menu')) fermerMenus(); });
document.querySelectorAll('details.menu').forEach((d) => d.addEventListener('toggle', () => {
  if (d.open) document.querySelectorAll('details.menu').forEach((o) => o !== d && (o.open = false));
}));

const nomBase = () => (projet.cartouche.projet || 'projet').toLowerCase().replace(/[^a-z0-9]+/gi, '-');
// Enregistrer un export : la fenêtre « Enregistrer sous » de Windows (nom et dossier au choix) quand le navigateur le permet (Chrome, Edge)
async function telecharger(contenu, nom, type) {
  const blob = contenu instanceof Blob ? contenu : new Blob([contenu], { type });
  if (window.showSaveFilePicker && !navigator.webdriver) {
    try {
      const ext = nom.includes('.') ? nom.slice(nom.lastIndexOf('.')) : '';
      const h = await window.showSaveFilePicker({ suggestedName: nom, ...(ext ? { types: [{ description: ext.slice(1).toUpperCase(), accept: { [blob.type || type || 'application/octet-stream']: [ext] } }] } : {}) });
      const w = await h.createWritable(); await w.write(blob); await w.close();
      aide(`Enregistré : ${h.name}`);
      return;
    } catch (err) { if (err?.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nom; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function filtrer(f = {}) {
  let ls = lignes, qs = quinc;
  if (f.module) { ls = ls.filter((l) => l.moduleId === f.module); qs = nomenclatureQuinc(plat.quinc.filter((q) => q.moduleId === f.module)); }
  if (f.materiau) { ls = ls.filter((l) => l.materiauId === f.materiau); qs = []; }
  return { ls, qs };
}
async function exporterFiche(f = {}) {
  const { ls, qs } = filtrer(f);
  const suffixe = [f.module, f.materiau && MATERIAUX[f.materiau].nom].filter(Boolean).join('-').toLowerCase().replace(/[^a-z0-9]+/gi, '-');
  try { await exporterExcel({ lignes: ls, quinc: qs, cartouche: projet.cartouche, nomFichier: `fiche-debit-${nomBase()}${suffixe ? '-' + suffixe : ''}.xlsx` }); }
  catch (err) { alert(err.message); }
}
// Ouvre un projet (fichier, nouveau, démo) : tout l'état de l'application suit, y compris le Dessin
function chargerProjet(p) {
  const h = p.historique;
  delete p.historique;
  projet = p;
  projet.version ||= 1;
  preparerProjet();
  migrerEsquisse();
  vue.masques = new Set(projet.affichage?.masques || []); vue.modulesCaches = new Set(projet.affichage?.modulesCaches || []); vue.matsCaches = new Set(projet.affichage?.matsCaches || []);
  if (cad) cad.changerEtat(projet.esquisse);
  if (typeof outil3d !== 'undefined' && outil3d) finirOutil3d();
  esqSel = null; imagePerso = false; imagePlan = null; imagesModules.clear();
  vue.cadre = false;
  choisir({ moduleId: projet.modules[0]?.id || null, pieceId: null });
  if (cad && onglet === 'dessin') { cad.zoomEtendu(); panneauDessin(); }
  histoire.depart(h, true); histoire.garder();
}
// ---------- Fichier du projet : « Enregistrer sous » ouvre la fenêtre de Windows (choix du dossier, Documents par défaut),
// puis Ctrl+S réenregistre dans ce même fichier sans rien demander. Le fichier choisi est retenu d'une session à l'autre.
const FS = typeof window.showSaveFilePicker === 'function';
let fichierProjet = null, photoEnregistree = null;
const TYPES_FICHIER = [{ description: 'Projet Atelier (.json)', accept: { 'application/json': ['.json'] } }];
const base = (() => { let p; return () => (p ||= new Promise((ok) => { try { const r = indexedDB.open('atelier-fichiers', 1); r.onupgradeneeded = () => r.result.createObjectStore('h'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } })); })();
async function retenirFichier(h) { try { const db = await base(); db?.transaction('h', 'readwrite').objectStore('h').put(h, 'projet'); } catch {} }
async function fichierRetenu() { try { const db = await base(); return await new Promise((ok) => { const r = db.transaction('h').objectStore('h').get('projet'); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); }); } catch { return null; } }
function majTitre() {
  const el = $('#nom-fichier');
  if (!el || histoire.gele) return;
  const modifie = photoEnregistree !== null && histoire.etapes[histoire.pos]?.etat !== photoEnregistree;
  const nom = fichierProjet?.name || (projet.cartouche?.projet ? `${nomBase()}.json` : 'projet non enregistré');
  el.textContent = (modifie ? '● ' : '') + nom;
  el.title = fichierProjet ? `${fichierProjet.name}${modifie ? ' — modifié depuis le dernier enregistrement' : ' — enregistré'} · Ctrl+S` : 'Pas encore de fichier : Ctrl+S pour choisir où l’enregistrer';
  el.classList.toggle('modifie', modifie || !fichierProjet);
  document.title = `${modifie ? '● ' : ''}${fichierProjet?.name || 'Atelier'} — Atelier Paramétrique`;
}
function texteProjet() {
  affichageVersProjet();
  histoire.prendre();
  projet.enregistreLe = new Date().toISOString();
  return JSON.stringify({ ...projet, historique: histoire.exporter() }, null, 1);
}
async function enregistrerFichier(sous = false) {
  fermerMenus();
  const texte = texteProjet();
  if (!FS) {
    // navigateur sans accès aux dossiers (Firefox) : téléchargement classique
    telecharger(texte, `${nomBase()}.json`, 'application/json');
    photoEnregistree = histoire.etapes[histoire.pos]?.etat; sauver();
    return aide(`Projet téléchargé : ${nomBase()}.json. Pour choisir le dossier, ouvre l’Atelier dans Chrome ou Edge.`);
  }
  try {
    if (fichierProjet && !sous && (await fichierProjet.queryPermission?.({ mode: 'readwrite' })) !== 'granted') {
      if ((await fichierProjet.requestPermission?.({ mode: 'readwrite' })) !== 'granted') fichierProjet = null;
    }
    if (!fichierProjet || sous) {
      const h = await window.showSaveFilePicker({ suggestedName: fichierProjet?.name || `${nomBase()}.json`, types: TYPES_FICHIER, startIn: fichierProjet || 'documents', id: 'atelier-projets' });
      fichierProjet = h; retenirFichier(h);
    }
    const w = await fichierProjet.createWritable();
    await w.write(texte); await w.close();
    photoEnregistree = histoire.etapes[histoire.pos]?.etat;
    sauver();
    aide(`Enregistré dans « ${fichierProjet.name} » à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}. Ctrl+S réenregistre dans ce fichier · Fichier › Enregistrer sous pour un autre.`);
  } catch (err) {
    if (err.name === 'AbortError') return aide('Enregistrement annulé.');
    console.error(err);
    telecharger(texte, `${nomBase()}.json`, 'application/json');
    aide(`Le dossier n’a pas pu être écrit (${err.message}) : le projet a été téléchargé à la place.`);
  }
}
async function ouvrirFichier() {
  fermerMenus();
  if (!FS) return $('#fichier').click();
  try {
    const [h] = await window.showOpenFilePicker({ types: TYPES_FICHIER, startIn: fichierProjet || 'documents', id: 'atelier-projets' });
    const f = await h.getFile();
    ouvrirTexte(await f.text(), f.name);
    fichierProjet = h; retenirFichier(h);
    photoEnregistree = histoire.etapes[histoire.pos]?.etat; majTitre();
  } catch (err) { if (err.name !== 'AbortError') alert(err.message); }
}
function ouvrirTexte(texte, nom) {
  const p = JSON.parse(texte);
  if (!Array.isArray(p.modules)) throw new Error('Ce fichier n’est pas un projet de l’Atelier');
  chargerProjet(p);
  aide(`Projet « ${projet.cartouche?.projet || nom} » ouvert (${nom}).`);
}
// ---------- Export STL (impression 3D avec Cura) : pièces visibles, en mm, Z vers le haut, à l'échelle choisie
function exporterSTL() {
  fermerMenus();
  const ids = idsSel();
  const champs = [{ label: 'Quoi', options: [['tout', 'Tout le projet (pièces visibles)'], ...(ids.length ? [['sel', `La sélection (${ids.join(', ')})`]] : [])], valeur: ids.length ? 'sel' : 'tout' },
    { label: 'Échelle', options: [['1', '1:1 (taille réelle)'], ['0.5', '1:2'], ['0.2', '1:5'], ['0.1', '1:10'], ['0.05', '1:20'], ['0.02', '1:50']], valeur: '0.1' }];
  popupCotes(innerWidth / 2 - 150, 80, 'Export STL pour l’impression 3D', champs, ([quoi, k]) => {
    const r = vue.exporterSTL(quoi === 'sel' ? ids : null, parseFloat(k));
    if (!r.triangles) return aide('Rien à exporter : aucune pièce visible.');
    const nom = `${nomBase()}${quoi === 'sel' ? '-' + ids.join('-').toLowerCase() : ''}-1-${Math.round(1 / parseFloat(k))}.stl`;
    telecharger(new Blob([r.buffer], { type: 'model/stl' }), nom, 'model/stl');
    aide(`${nom} : ${r.triangles.toLocaleString('fr-FR')} triangles, en mm, Z vers le haut. Dans Cura : Fichier › Ouvrir, il se pose sur le plateau.`);
  });
}
const ACTIONS = {
  excel: () => exporterFiche(),
  csv: () => telecharger(exportCSV(lignes, quinc), `fiche-debit-${nomBase()}.csv`, 'text/csv;charset=utf-8'),
  image: () => { const a = document.createElement('a'); a.href = vue.capture(2400, 1600); a.download = `rendu-${nomBase()}.png`; a.click(); },
  sauver: () => enregistrerFichier(false),
  sauversous: () => enregistrerFichier(true),
  ouvrir: () => ouvrirFichier(),
  stl: () => exporterSTL(),
  reprendre: () => {
    let p = null; try { p = JSON.parse(localStorage.getItem(CLE + '-precedent')); } catch {}
    if (!p?.modules) { aide('Aucun projet précédent à reprendre.'); return; }
    chargerProjet(p);
    fichierProjet = null; photoEnregistree = null;
    if (FS) fichierRetenu().then((h) => { if (h) { fichierProjet = h; photoEnregistree = histoire.etapes[histoire.pos]?.etat; } majTitre(); }); else majTitre();
  },
  nouveau: () => {
    if (!confirm('Nouveau projet ? Le projet actuel sera remplacé : enregistre-le d’abord (Fichier › Enregistrer, ou Ctrl+S).')) return;
    const p = nouveauProjet(); p.cartouche.projet = ''; chargerProjet(p);
    fichierProjet = null; photoEnregistree = null; retenirFichier(null); majTitre();
  },
};
document.querySelectorAll('[data-action]').forEach((b) => (b.onclick = () => { fermerMenus(); ACTIONS[b.dataset.action](); }));
$('#fichier').onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try { ouvrirTexte(await f.text(), f.name); fichierProjet = null; majTitre(); } catch (err) { alert(err.message); }
  e.target.value = '';
};

// ---------- Outils 3D
$('#eclate').oninput = (e) => vue.setEclate(parseFloat(e.target.value));
$('#btn-eclate-regler').onclick = () => lancerOutil3d('eclater');
$('#eclate-seul').onchange = (e) => vue.setEclateSeul(e.target.checked);
document.querySelectorAll('#modes button').forEach((b) => (b.onclick = () => {
  document.querySelectorAll('#modes button').forEach((x) => x.classList.toggle('actif', x === b));
  vue.setMode(b.dataset.mode);
}));
$('#btn-recadrer').onclick = () => boite && vue.recadrer(boite);
// Vue en coupe : axe, position (curseur ou mm tapés), côté gardé ; la matière tranchée est hachurée
let coupe = null;
function panneauCoupe() {
  let pan = $('#coupe-pan');
  if (!coupe) { pan?.remove(); $('#btn-coupe').classList.remove('actif'); vue.setCoupe(null); return; }
  $('#btn-coupe').classList.add('actif');
  if (!pan) { pan = document.createElement('div'); pan.id = 'coupe-pan'; pan.className = 'coupe-pan'; document.querySelector('#vue3d, .vue3d, #conteneur3d')?.appendChild(pan) || document.body.appendChild(pan); }
  const b = boite || { x0: 0, x1: 1000, y0: 0, y1: 1000, z0: 0, z1: 1000 }, lim = [[b.x0, b.x1], [b.y0 ?? 0, b.y1], [b.z0, b.z1]][coupe.axe];
  pan.innerHTML = `<b>Coupe</b><div class="segment">${['X', 'Y (haut.)', 'Z'].map((l, i) => `<button data-cax="${i}" class="${coupe.axe === i ? 'actif' : ''}">${l}</button>`).join('')}</div>
    <input type="range" id="coupe-pos" min="${Math.floor(lim[0])}" max="${Math.ceil(lim[1])}" step="1" value="${coupe.pos}" style="width:180px">
    <input type="number" id="coupe-mm" value="${coupe.pos}" style="width:80px"> mm
    <button class="btn-mini" id="coupe-inv" title="Garder l’autre côté">⇄ Inverser</button><button class="btn-mini" id="coupe-fin">✕</button>`;
  pan.querySelectorAll('[data-cax]').forEach((x) => (x.onclick = () => { coupe.axe = +x.dataset.cax; const l = [[b.x0, b.x1], [b.y0 ?? 0, b.y1], [b.z0, b.z1]][coupe.axe]; coupe.pos = Math.round((l[0] + l[1]) / 2); panneauCoupe(); }));
  const maj = (v) => { coupe.pos = v; pan.querySelector('#coupe-pos').value = v; pan.querySelector('#coupe-mm').value = v; vue.setCoupe(coupe); };
  pan.querySelector('#coupe-pos').oninput = (e) => maj(+e.target.value);
  pan.querySelector('#coupe-mm').onchange = (e) => maj(parseFloat(String(e.target.value).replace(',', '.')) || 0);
  pan.querySelector('#coupe-mm').onkeydown = (e) => e.stopPropagation();
  pan.querySelector('#coupe-inv').onclick = () => { coupe.inverse = !coupe.inverse; vue.setCoupe(coupe); };
  pan.querySelector('#coupe-fin').onclick = () => { coupe = null; panneauCoupe(); };
  vue.setCoupe(coupe);
}
$('#btn-coupe').onclick = () => { coupe = coupe ? null : { axe: 0, pos: boite ? Math.round((boite.x0 + boite.x1) / 2) : 0, inverse: false }; panneauCoupe(); };
$('#vue-pdv').onchange = (e) => { if (e.target.value) vue.pointDeVue(e.target.value, boite); e.target.value = ''; };
$('#vue-amb').onchange = (e) => {
  vue.setAmbiance(e.target.value, boite);
  if (e.target.value !== 'studio') { vue.setVisible('cotes', false); }
};
$('#btn-photo').onclick = () => ACTIONS.image();
// Thème sombre « anthracite » (par défaut) / clair : bouton ◐ en haut à droite, mémorisé sur le poste
function appliquerTheme(sombre) {
  document.documentElement.classList.toggle('sombre', sombre);
  try { localStorage.setItem('atelier-theme', sombre ? 'sombre' : 'clair'); } catch {}
  $('#btn-theme').title = sombre ? 'Passer en thème clair' : 'Passer en thème sombre (anthracite)';
  vue.setTheme(sombre);
  if (cad) { if (onglet === 'dessin') cad.dessiner(); else majEsquisse3D(); }
}
$('#btn-theme').onclick = () => appliquerTheme(!document.documentElement.classList.contains('sombre'));
vue.setTheme(document.documentElement.classList.contains('sombre'));
$('#btn-hd').onclick = async () => {
  const on = await vue.basculerHD();
  $('#btn-hd').classList.toggle('actif', on);
};
function modeGumball(mode) {
  const actif = vue.modeDeplacement && vue.gizmo.mode === (mode === 'tourner' ? 'rotate' : 'translate');
  vue.setModeGizmo(mode === 'tourner' ? 'rotate' : 'translate');
  vue.setDeplacement(!actif);
  $('#btn-deplacer').classList.toggle('actif', !actif && mode === 'deplacer');
  $('#btn-tourner').classList.toggle('actif', !actif && mode === 'tourner');
  axeVcb = mode === 'tourner' ? 'r' : axeVcb === 'r' ? 'x' : axeVcb;
  majVcb();
}
$('#btn-deplacer').onclick = () => modeGumball('deplacer');
$('#btn-tourner').onclick = () => modeGumball('tourner');
const NOM_AXE = ['X', 'Z (vertical)', 'Y'];
const fmtAngle = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
vue.onTourner = (id, ang, fin) => {
  const m = projet.modules.find((x) => x.id === id);
  if (!m) return;
  const [ax, ay, az] = Array.isArray(ang) ? ang : [m.rotX || 0, ang, m.rotZ || 0];
  m.rotation = ((ay % 360) + 360) % 360; m.rotX = ax; m.rotZ = az;
  if (!m.rotX) delete m.rotX; if (!m.rotZ) delete m.rotZ;
  $('#aide').textContent = `${id} · rotation X ${fmtAngle(ax)}° · Z ${fmtAngle(m.rotation)}° · Y ${fmtAngle(az)}°`;
  if (fin) { histoire.nom = `Tourner ${id}`; recalculer(true); }
};
// tourne la sélection autour d'un point, d'un axe (0 x, 1 vertical, 2 profondeur), d'un angle
function tournerSelection(ids, pivot, axe, deg) {
  const ms = projet.modules.filter((m) => ids.includes(m.id));
  if (!ms.length || !deg) return;
  vue.tournerAutour(ms, pivot, axe, deg).forEach((r, i) => { const m = ms[i]; m.position = r.position; m.rotation = r.rotation; m.rotX = r.rotX; m.rotZ = r.rotZ; if (!m.rotX) delete m.rotX; if (!m.rotZ) delete m.rotZ; });
  histoire.nom = `Tourner ${ids.join(', ')}`;
  recalculer(true); choisirPlusieurs(ids);
  aide(`${ids.join(', ')} tourné de ${fmtAngle(deg)}° autour de ${NOM_AXE[axe]}. Ctrl+Z pour revenir.`);
}
// clic sur un arc du gumball sans tourner : on tape l'angle
vue.onClicArc = (id, axis) => {
  const axe = { X: 0, Y: 1, Z: 2 }[axis[0]]; if (axe === undefined) return;
  const m = projet.modules.find((x) => x.id === id); if (!m) return;
  const p = panneauOutil3d('Tourner', `Autour de <b>${NOM_AXE[axe]}</b> (arc ${['rouge', 'vert', 'bleu'][axe]}) · <b>tape l’angle puis Entrée</b> (négatif = l’autre sens)`,
    `<div class="champ"><label>Angle</label><div class="unite"><input type="text" inputmode="decimal" id="ro-angle" value="90"><span>°</span></div></div>`);
  const c = p.querySelector('#ro-angle');
  c.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Escape') return void (p.hidden = true); if (ev.key !== 'Enter') return; const v = nombreFr(c.value); if (!v) return; p.hidden = true; tournerSelection(idsSel().length ? idsSel() : [id], [...m.position], axe, v); };
  setTimeout(() => { c.focus(); c.select(); }, 0);
};
$('#replier').onclick = () => {
  $('#espace').classList.toggle('replie');
  $('#replier').textContent = $('#espace').classList.contains('replie') ? '›' : '‹';
  if (onglet === 'plans') ajusterZoom();
};
let toucheZ = 0;
function zoomSelection() {
  const ids = idsSel();
  let b = null;
  if (ids.length) {
    const bs = plat.modules.filter(({ module: m }) => ids.includes(m.ref || m.id)).map(({ module: m, gen }) => boiteModule(m, gen));
    b = bs.reduce((a, c) => ({ x0: Math.min(a.x0, c.x0), x1: Math.max(a.x1, c.x1), y0: Math.min(a.y0, c.y0), y1: Math.max(a.y1, c.y1), z0: Math.min(a.z0, c.z0), z1: Math.max(a.z1, c.z1) }));
  } else if (cad?.sel.length) b = vue.boiteEsquisse(cad.sel);
  if (!b) b = boite;
  // seule la fenêtre active (celle sous la souris) est cadrée, comme ZS dans Rhino
  const v = vue.vueActive || vue.vues.find((x) => x.type === 'perspective');
  if (b) { vue.cadrerVue(v, b); $('#aide').textContent = ids.length || cad?.sel.length ? `Zoom sur la sélection (ZS) dans la vue ${v.type}` : 'Rien de sélectionné : zoom sur tout'; }
}
// Suppr / Retour arrière : la sélection s'efface tout de suite, dans tous les onglets, sans question
// (même si le curseur est resté dans un champ de commande vide)
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Delete' && e.key !== 'Backspace') return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target, champ = t?.matches?.('input, textarea, select, [contenteditable="true"]');
  if (champ && (t.value || t.tagName === 'SELECT' || t.isContentEditable || !['', 'text', 'search', undefined].includes(t.type))) return;
  if (onglet === 'croquis') return; // géré par l'onglet Croquis 3D
  if (onglet === 'plans') { if (selPlan) { e.preventDefault(); e.stopImmediatePropagation(); effacerSelPlan(); } return; }
  if (onglet === 'dessin') {
    if (cad?.sel.length && !cad.attente) { e.preventDefault(); e.stopImmediatePropagation(); cad.lancer('supprimer'); }
    return;
  }
  if (onglet === '3d' && (idsSel().length || cad?.sel.length)) {
    e.preventDefault(); e.stopImmediatePropagation();
    if (!idsSel().length) supprimerEsquisses(); else supprimerSel();
  }
}, true);
document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, select, textarea')) return;
  if (onglet === '3d' && !e.ctrlKey) {
    if (e.key.toLowerCase() === 's' && Date.now() - toucheZ < 1200) { toucheZ = 0; zoomSelection(); e.preventDefault(); return; }
    if (e.key.toLowerCase() === 'z' && !commande3d && outil3d?.touche?.(e.key)) { e.preventDefault(); return; }
    if (e.key.toLowerCase() === 'z') { toucheZ = Date.now(); $('#aide').textContent = 'Z… puis S : zoom sur la sélection · E : tout voir'; return; }
    if (e.key.toLowerCase() === 'e' && Date.now() - toucheZ < 1200) { toucheZ = 0; if (boite) vue.cadrerVue(vue.vueActive, boite); return; }
  }
  if (e.key === 'Escape') {
    if (modeAligner) finAligner();
    else if (vue.outilPousser) $('#btn-pousser').click();
    else if (outil) choisirOutil(null);
    else if (onglet === 'plans' && selPlan) choisirPlan(null);
    else if (onglet !== 'dessin') { esqSel = null; if (cad) cad.sel = []; choisir({ moduleId: null, pieceId: null }); }
  }
  if ((e.key === 'Delete' || e.key === 'Backspace') && onglet === '3d' && !sel.moduleId && cad?.sel.length) { e.preventDefault(); supprimerEsquisses(); }
  if (onglet === '3d' && (e.ctrlKey || e.metaKey) && !e.altKey && ['c', 'v', 'd'].includes(e.key.toLowerCase())) { e.preventDefault(); presse3D(e.key.toLowerCase()); return; }
  if (e.key === 'Delete' && onglet === '3d' && sel.moduleId) supprimerSel();
  // ligne de commande 3D : des lettres puis Entrée (ou Espace)
  if (onglet === '3d' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (outil3d?.touche && !commande3d && (/^[a-zA-Z]$/.test(e.key) || e.key === 'F8') && outil3d.touche(e.key)) { e.preventDefault(); return; }
    // une lettre tapée va dans la ligne de commande (toujours visible, comme Rhino) ; Entrée lance (G Entrée = Déplacer)
    if (/^[a-zA-Z]$/.test(e.key) && e.key.toLowerCase() !== 'z') {
      const champ = $('#cmd3d');
      if (champ) { champ.value += e.key.toUpperCase(); champ.focus(); e.preventDefault(); return; }
      commande3d += e.key.toLowerCase();
      e.preventDefault(); return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && commande3d) { const c = commande3d; commande3d = ''; e.preventDefault(); return executerCommande3d(c); }
    if (e.key === 'Enter' && outil3d?.entree) { e.preventDefault(); return outil3d.entree(); }
    if (e.key === 'Backspace' && commande3d) { commande3d = commande3d.slice(0, -1); e.preventDefault(); return; }
    if (e.key === 'Escape') commande3d = '';
  }
});

// ---------- Plans
const CLE_SIGNATURE = 'atelier-signature';
let signatureImage = null;
try { signatureImage = localStorage.getItem(CLE_SIGNATURE); } catch {}
signatureImage ??= SIGNATURE; // '' = retirée volontairement
function changerSignature(url) {
  signatureImage = url || '';
  try { localStorage.setItem(CLE_SIGNATURE, signatureImage); } catch {}
}
// Image de signature (fond noir, blanc ou transparent) → trait noir sur fond transparent, recadré au plus juste
async function lireSignature(fichier) {
  const img = await createImageBitmap(fichier);
  const k = Math.min(1, 900 / Math.max(img.width, img.height)), w = Math.round(img.width * k), h = Math.round(img.height * k);
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h), p = d.data;
  const lum = (i) => (p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11) / 255;
  const coins = [0, (w - 1) * 4, (h - 1) * w * 4, (h * w - 1) * 4];
  const transparent = coins.some((i) => p[i + 3] < 128), sombre = coins.reduce((s, i) => s + lum(i), 0) / 4 < 0.5;
  const b = { x0: w, y0: h, x1: -1, y1: -1 };
  for (let i = 0; i < p.length; i += 4) {
    let a = transparent ? p[i + 3] / 255 : sombre ? lum(i) : 1 - lum(i);
    a = Math.max(0, Math.min(1, (a - 0.15) / 0.7));
    p[i] = p[i + 1] = p[i + 2] = 20; p[i + 3] = Math.round(a * 255);
    if (a > 0.3) { const px = (i / 4) % w, py = Math.floor(i / 4 / w); b.x0 = Math.min(b.x0, px); b.x1 = Math.max(b.x1, px); b.y0 = Math.min(b.y0, py); b.y1 = Math.max(b.y1, py); }
  }
  if (b.x1 < 0) throw new Error('aucun trait trouvé dans cette image');
  x.putImageData(d, 0, 0);
  const r = Object.assign(document.createElement('canvas'), { width: b.x1 - b.x0 + 1, height: b.y1 - b.y0 + 1 });
  r.getContext('2d').drawImage(c, -b.x0, -b.y0);
  return r.toDataURL('image/png');
}
let imagePlan = null, imagePerso = false, feuilleCourante = null;
const imagesModules = new Map();
function imagePour(portee, ids = null, eclate = 0) {
  if (portee === 'projet' && imagePerso && !eclate) return { url: imagePlan, ratio: 14 / 9 };
  const cle = portee + ids + eclate + JSON.stringify(portee === 'projet' || ids ? projet.modules : projet.modules.find((m) => m.id === portee)) + JSON.stringify(projet.eclate || {}) + [...vue.masques] + [...vue.modulesCaches] + [...(vue.calquesCaches || [])] + [...vue.matsCaches] + projet.rendu3d + vue.mode + vue.eclate;
  if (!imagesModules.has(cle)) { if (imagesModules.size > 40) imagesModules.clear(); imagesModules.set(cle, vue.captureCadree(portee === 'projet' ? null : ids || [portee], eclate || 0)); }
  return imagesModules.get(cle);
}
const zoom = { z: 1, x: 20, y: 20 };
let outil = null, clicsCote = [], coteSel = null, dragCote = null;
const escH = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
// plusieurs meubles choisis pour une même mise en plan (les groupes GR comptent en entier)
const choixDe = (pl) => (pl.choix || []).filter((id) => projet.modules.some((m) => m.id === id));
const choixPlan = () => choixDe(planActif());
const porteeValide = (pl) => ['projet', 'choix'].includes(pl.portee) || projet.modules.some((m) => m.id === pl.portee);
function nomPlan(pl) {
  if (pl.nom) return pl.nom;
  const m = projet.modules.find((x) => x.id === pl.portee);
  const base = pl.portee === 'projet' ? 'Implantation' : pl.portee === 'choix' ? `Meubles ${choixDe(pl).join(', ') || '(à choisir)'}`
    : m ? `${pl.eclate ? 'Éclaté' : 'Fabrication'} ${m.id} · ${nomTypo(m)}` : `${pl.portee} (meuble supprimé)`;
  return pl.eclate && !m ? base + ' — éclaté' : base;
}
const echelleTexte = (pl) => (pl.echelle ? (pl.echelleCalc && pl.echelleCalc !== pl.echelle ? `${texteEchelle(pl.echelleCalc)} ⚠` : texteEchelle(pl.echelle)) : pl.echelleCalc ? `auto ${texteEchelle(pl.echelleCalc)}` : 'auto');

function listePlans() {
  const el = $('#plans-liste');
  if (!el) return;
  const act = planActif();
  el.innerHTML = `<div class="pl-tete"><b>Plans</b><span class="note">${projet.plans.length} feuille${projet.plans.length > 1 ? 's' : ''}</span></div>
    <div class="pl-lignes">${projet.plans.map((p, i) => `<div class="pl-ligne${p === act ? ' actif' : ''}" data-plan="${p.id}" draggable="true" title="Clic : ouvrir · Double-clic : renommer · Glisser : changer l’ordre · Case : dans le dossier imprimé">
      <input type="checkbox" data-impr ${p.imprimer !== false ? 'checked' : ''}><span class="pl-num">${i + 1}</span><span class="pl-nom">${escH(nomPlan(p))}</span><span class="pl-ech">${echelleTexte(p)}</span></div>`).join('')}</div>
    <select id="pl-ajout"><option value="">＋ Nouveau plan…</option><option value="projet">Implantation</option><option value="projet|e">Implantation éclatée</option><option value="choix">Plusieurs meubles</option>
      ${projet.modules.map((m) => `<option value="${m.id}">Fabrication ${m.id} · ${escH(nomTypo(m))}</option><option value="${m.id}|e">Éclaté ${m.id} · ${escH(nomTypo(m))}</option>`).join('')}</select>
    <div class="ligne-btn"><button class="btn-mini" id="pl-dup" title="Copie du plan actif (avec ses cotes)">⧉ Dupliquer</button><button class="btn-mini" id="pl-monter" title="Monter">↑</button><button class="btn-mini" id="pl-descendre" title="Descendre">↓</button><button class="btn-mini danger" id="pl-suppr" title="Supprimer le plan actif">✕</button></div>
    <button class="btn-mini" id="pl-completer" title="Ajoute les plans qui manquent : implantation + fabrication de chaque meuble">Compléter le dossier</button>`;
  el.querySelectorAll('.pl-ligne').forEach((l) => {
    const pl = projet.plans.find((p) => p.id === l.dataset.plan);
    l.onclick = (e) => { if (e.target.matches('input')) return; if (pl !== planActif()) activerPlan(pl.id); };
    l.querySelector('[data-impr]').onchange = (e) => { pl.imprimer = e.target.checked; sauver(); };
    l.querySelector('.pl-nom').ondblclick = (e) => {
      e.stopPropagation();
      const sp = e.currentTarget, inp = document.createElement('input');
      inp.value = nomPlan(pl); inp.className = 'pl-renom';
      sp.replaceWith(inp); inp.focus(); inp.select();
      let fini = false;
      const fin = (ok) => { if (fini) return; fini = true; if (ok) { const v = inp.value.trim(); pl.nom = v && v !== nomPlan({ ...pl, nom: '' }) ? v : ''; sauver(); } listePlans(); dessinerPlan(); };
      inp.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') fin(true); if (ev.key === 'Escape') fin(false); };
      inp.onblur = () => fin(true);
    };
    l.ondragstart = (e) => { e.dataTransfer.setData('text/plain', pl.id); e.dataTransfer.effectAllowed = 'move'; };
    l.ondragover = (e) => { e.preventDefault(); const r = l.getBoundingClientRect(); l.classList.toggle('avant', e.clientY < r.top + r.height / 2); l.classList.toggle('apres', e.clientY >= r.top + r.height / 2); };
    l.ondragleave = () => l.classList.remove('avant', 'apres');
    l.ondrop = (e) => {
      e.preventDefault();
      const id = e.dataTransfer.getData('text/plain'), src = projet.plans.find((p) => p.id === id);
      if (!src || src === pl) return listePlans();
      const r = l.getBoundingClientRect(), apres = e.clientY >= r.top + r.height / 2;
      projet.plans.splice(projet.plans.indexOf(src), 1);
      projet.plans.splice(projet.plans.indexOf(pl) + (apres ? 1 : 0), 0, src);
      histoire.nom = 'Ordre des plans'; sauver(); listePlans(); dessinerPlan();
    };
  });
  $('#pl-ajout').onchange = (e) => {
    if (!e.target.value) return;
    const [portee, ecl] = e.target.value.split('|');
    const pl = nouveauPlan({ portee, eclate: ecl ? 0.6 : 0, nomenclature: !!ecl, choix: portee === 'choix' && idsSel().length > 1 ? [...idsSel()] : [] });
    projet.plans.splice(projet.plans.indexOf(planActif()) + 1, 0, pl);
    histoire.nom = 'Nouveau plan'; activerPlan(pl.id);
  };
  $('#pl-dup').onclick = () => {
    const src = planActif(), pl = { ...copieJ(src), id: nouveauPlan().id, nom: src.nom ? src.nom + ' (copie)' : '' };
    projet.plans.splice(projet.plans.indexOf(src) + 1, 0, pl);
    histoire.nom = 'Plan dupliqué'; activerPlan(pl.id);
  };
  const bouger = (d) => { const i = projet.plans.indexOf(planActif()), j = i + d; if (j < 0 || j >= projet.plans.length) return; [projet.plans[i], projet.plans[j]] = [projet.plans[j], projet.plans[i]]; sauver(); listePlans(); dessinerPlan(); };
  $('#pl-monter').onclick = () => bouger(-1);
  $('#pl-descendre').onclick = () => bouger(1);
  $('#pl-suppr').onclick = () => {
    if (projet.plans.length < 2) { $('#pl-aide').textContent = 'Il faut garder au moins un plan.'; return; }
    const i = projet.plans.indexOf(planActif());
    projet.plans.splice(i, 1);
    histoire.nom = 'Plan supprimé'; activerPlan(projet.plans[Math.min(i, projet.plans.length - 1)].id);
  };
  $('#pl-completer').onclick = () => {
    let n = 0;
    if (!projet.plans.some((p) => p.portee === 'projet' && !p.eclate)) { projet.plans.unshift(nouveauPlan()); n++; }
    for (const m of projet.modules) if (!projet.plans.some((p) => p.portee === m.id && !p.eclate)) { projet.plans.push(nouveauPlan({ portee: m.id })); n++; }
    histoire.nom = 'Dossier complété'; sauver(); listePlans();
    $('#pl-aide').textContent = n ? `${n} plan(s) ajouté(s).` : 'Le dossier a déjà tous ses plans.';
  };
}
function activerPlan(id) {
  projet.planActif = id;
  coteSel = null; selPlan = null; clicsCote = [];
  if (outil) choisirOutil(null);
  sauver();
  panneauPlans();
  dessinerPlan(true);
}

function panneauPlans() {
  const c = projet.cartouche, pl = planActif();
  const champs = [['signature', 'Signature'], ['societe', 'Établissement'], ['projet', 'Projet'], ['client', 'Client'], ['designation', 'Titre'], ['numero', 'N° de document'], ['indice', 'Indice'], ['date', 'Date'], ['dessine', 'Dessiné par'], ['verifie', 'Vérifié par']];
  $('#panneau-plans').innerHTML = `
    <div class="carte"><h2>Feuille <span class="note" style="font-weight:400">· ${escH(nomPlan(pl))}</span></h2>
      <div class="champ"><label>Contenu</label><select id="pl-portee"><option value="projet">Implantation (projet)</option><option value="choix">Plusieurs meubles (choisis)</option>${projet.modules.map((m) => `<option value="${m.id}">${pl.eclate ? 'Meuble' : 'Fabrication'} ${m.id} · ${nomTypo(m)}</option>`).join('')}</select></div>
      ${optionsPlan.portee === 'choix' ? `<div class="note" style="margin:4px 0">Coche les meubles de la feuille (un groupe se coche en entier) :</div>
      <div class="pl-choix" style="max-height:170px;overflow:auto;border:1px solid var(--ligne);border-radius:6px;padding:4px 8px">${[...new Set(projet.modules.map((m) => m.groupe).filter(Boolean))].map((g) => `<label class="champ-case" style="margin:3px 0"><input type="checkbox" data-plg="${g}" ${projet.modules.filter((m) => m.groupe === g).every((m) => choixPlan().includes(m.id)) ? 'checked' : ''}> <b>Groupe ${g}</b> (${projet.modules.filter((m) => m.groupe === g).map((m) => m.id).join(', ')})</label>`).join('')}${projet.modules.map((m) => `<label class="champ-case" style="margin:3px 0"><input type="checkbox" data-plm="${m.id}" ${choixPlan().includes(m.id) ? 'checked' : ''}> ${m.id} · ${nomTypo(m)}</label>`).join('')}</div>
      <div class="ligne-btn"><button class="btn-mini" id="pl-prendre" title="Les meubles sélectionnés dans la vue 3D (Maj+clic, fenêtre)">Prendre la sélection 3D</button><button class="btn-mini" id="pl-aucun">Aucun</button></div>` : ''}
      <div class="champ"><label>Format</label><div class="segment" id="pl-format">${Object.keys(FORMATS).map((f) => `<button data-v="${f}" class="${optionsPlan.format === f ? 'actif' : ''}">${f}</button>`).join('')}</div></div>
      <div class="champ"><label>Orientation</label><div class="segment" id="pl-orient"><button data-v="paysage" class="${optionsPlan.orientation === 'paysage' ? 'actif' : ''}">Paysage</button><button data-v="portrait" class="${optionsPlan.orientation === 'portrait' ? 'actif' : ''}">Portrait</button></div></div>
      <div class="champ"><label>Échelle</label><select id="pl-echelle"><option value="0">Automatique</option>${[0.2, 0.5, 1, 2, 5, 10, 15, 20, 25, 50, 100].map((e) => `<option value="${e}" ${optionsPlan.echelle === e ? 'selected' : ''}>${texteEchelle(e)}</option>`).join('')}</select></div>
      <div class="note" id="pl-ech-note" style="margin:-2px 0 6px"></div>
      <label class="champ-case"><input type="checkbox" id="pl-eclate" ${pl.eclate ? 'checked' : ''}> Vue éclatée (pièces écartées, repères)</label>
      ${pl.eclate ? `<div class="champ"><label>Écartement</label><input type="range" id="pl-ecl-n" min="0.2" max="1.6" step="0.1" value="${pl.eclate}"><span class="mono" id="pl-ecl-v">${Math.round(pl.eclate * 260)} mm</span></div>
      <div class="note" style="margin-bottom:6px">Le sens de chaque pièce suit les réglages de l’éclaté 3D (outil EC / Régler).</div>` : ''}
      <label class="champ-case"><input type="checkbox" id="pl-nom" ${optionsPlan.nomenclature ? 'checked' : ''}> Nomenclature</label>
      <label class="champ-case"><input type="checkbox" id="pl-facades" ${optionsPlan.facades ? 'checked' : ''}> Façades</label>
      <label class="champ-case"><input type="checkbox" id="pl-persp" ${optionsPlan.perspective !== false ? 'checked' : ''}> Perspective</label>
      <div class="ligne-btn"><button class="btn-mini" id="pl-photo" title="Implantation : remplace la perspective cadrée automatiquement par l’angle actuel de la vue 3D">📷 Perspective depuis la vue 3D</button></div>
    </div>
    <div class="carte"><h2>Cotes</h2>
      <div class="note">Chaînes automatiques sur 3 niveaux (boutons 1 · 2 · 3 en haut) : <b>1 détail</b> (chaque pièce), <b>2 intermédiaire</b> (meubles, vides), <b>3 hors tout</b>.<br>
      Clic sur une cote : la choisir · <b>glisser</b> : la déplacer · <b>double-clic</b> : changer son texte · <b>Suppr</b> : l’effacer (même une cote automatique). « Rétablir » remet les cotes automatiques de la feuille. Les cotes ajoutées à la main sont en orange.</div>
      <div class="note" style="margin-top:4px">${pl.cotes.ajout.length} ajoutée(s) · ${pl.cotes.masquees.length} effacée(s) · ${Object.keys(pl.cotes.placees).length} déplacée(s)</div>
    </div>
    <div class="carte" id="pl-carte-vues"></div>
    <div class="carte"><h2>Cartouche</h2>
      <div class="ligne-btn" style="margin-bottom:8px"><button class="btn-mini" id="pl-sig">✎ ${signatureImage ? 'Changer ma signature' : 'Ajouter une signature (image)'}</button>${signatureImage ? '<button class="btn-mini danger" id="pl-sig-x">✕ Retirer</button>' : ''}<input type="file" id="pl-sig-f" accept="image/*" hidden></div>
      ${champs.map(([k, l]) => `<div class="champ"><label>${l}</label><input type="text" data-cart="${k}" value="${(c[k] || '').replace(/"/g, '&quot;')}"></div>`).join('')}</div>
    <div class="ligne-btn">
      <button class="btn btn-plein" id="pl-imprimer">Imprimer / PDF</button>
      <button class="btn" id="pl-dossier" title="Tous les plans cochés de la liste, dans l’ordre">Imprimer le dossier (${projet.plans.filter((p) => p.imprimer !== false && porteeValide(p)).length})</button>
      <button class="btn" id="pl-svg">SVG</button>
    </div>
    <div class="note" style="margin-top:8px">PDF : « Imprimer » puis « Enregistrer au format PDF », marges : aucune.</div>`;
  const redessiner = (recentrer) => { sauver(); panneauPlans(); dessinerPlan(recentrer); };
  $('#pl-portee').value = optionsPlan.portee;
  $('#pl-portee').onchange = (e) => { optionsPlan.portee = e.target.value; if (e.target.value === 'choix' && !choixPlan().length) optionsPlan.choix = idsSel().length > 1 ? [...idsSel()] : []; redessiner(true); };
  const majChoix = (ids) => { optionsPlan.choix = projet.modules.map((m) => m.id).filter((id) => ids.includes(id)); redessiner(true); };
  document.querySelectorAll('[data-plm]').forEach((c) => (c.onchange = () => majChoix(c.checked ? [...choixPlan(), c.dataset.plm] : choixPlan().filter((x) => x !== c.dataset.plm))));
  document.querySelectorAll('[data-plg]').forEach((c) => (c.onchange = () => { const mb = projet.modules.filter((m) => m.groupe === c.dataset.plg).map((m) => m.id); majChoix(c.checked ? [...choixPlan(), ...mb] : choixPlan().filter((x) => !mb.includes(x))); }));
  if ($('#pl-prendre')) $('#pl-prendre').onclick = () => { const g = etendreGroupes(); majChoix(g?.mods || idsSel()); };
  if ($('#pl-aucun')) $('#pl-aucun').onclick = () => majChoix([]);
  document.querySelectorAll('#pl-format button').forEach((b) => (b.onclick = () => { optionsPlan.format = b.dataset.v; redessiner(true); }));
  document.querySelectorAll('#pl-orient button').forEach((b) => (b.onclick = () => { optionsPlan.orientation = b.dataset.v; redessiner(true); }));
  $('#pl-echelle').onchange = (e) => { optionsPlan.echelle = +e.target.value; sauver(); dessinerPlan(); };
  $('#pl-eclate').onchange = (e) => { pl.eclate = e.target.checked ? 0.6 : 0; if (e.target.checked) pl.nomenclature = true; redessiner(true); };
  if ($('#pl-ecl-n')) {
    $('#pl-ecl-n').oninput = (e) => { $('#pl-ecl-v').textContent = Math.round(+e.target.value * 260) + ' mm'; };
    $('#pl-ecl-n').onchange = (e) => { pl.eclate = +e.target.value; sauver(); dessinerPlan(); };
  }
  majCarteVues();
  $('#pl-nom').onchange = (e) => { optionsPlan.nomenclature = e.target.checked; sauver(); dessinerPlan(); };
  $('#pl-facades').onchange = (e) => { optionsPlan.facades = e.target.checked; sauver(); dessinerPlan(); };
  $('#pl-photo').onclick = () => { imagePlan = vue.capture(1400, 900); imagePerso = true; dessinerPlan(); };
  $('#pl-persp').onchange = (e) => { optionsPlan.perspective = e.target.checked; sauver(); dessinerPlan(); };
  $('#pl-sig').onclick = () => $('#pl-sig-f').click();
  $('#pl-sig-f').onchange = async (e) => {
    try { changerSignature(await lireSignature(e.target.files[0])); } catch (err) { alert('Signature illisible : ' + err.message); }
    panneauPlans(); dessinerPlan();
  };
  if ($('#pl-sig-x')) $('#pl-sig-x').onclick = () => { changerSignature(null); panneauPlans(); dessinerPlan(); };
  document.querySelectorAll('[data-cart]').forEach((i) => (i.oninput = () => { projet.cartouche[i.dataset.cart] = i.value; sauver(); dessinerPlan(); }));
  $('#pl-imprimer').onclick = () => imprimer([planActif()]);
  $('#pl-dossier').onclick = () => imprimer(projet.plans.filter((p) => p.imprimer !== false && porteeValide(p)));
  $('#pl-svg').onclick = () => telecharger(feuilleCourante.svg, `plan-${nomBase()}-${nomPlan(planActif()).toLowerCase().replace(/[^a-z0-9]+/gi, '-')}.svg`, 'image/svg+xml');
  listePlans();
}

// carte « Vues de la feuille » : remise à jour après chaque dessin (la liste dépend de la feuille)
function majCarteVues() {
  const el = $('#pl-carte-vues'), pl = planActif();
  if (!el) return;
  el.innerHTML = `<h2>Vues de la feuille</h2>
      ${(feuilleCourante?.toutesVues || []).map((v) => `<label class="champ-case" style="margin:2px 0"><input type="checkbox" data-vuepl="${v.id}" ${pl.vues?.[v.id]?.cache ? '' : 'checked'}> ${escH(v.titre)}${pl.vues?.[v.id]?.dx || pl.vues?.[v.id]?.dy ? ' <span class="note">(déplacée)</span>' : ''}</label>`).join('')}
      ${pl.perspective !== false ? `<div class="champ"><label>Taille perspective</label><input type="range" id="pl-tpersp" min="0.4" max="1.6" step="0.1" value="${pl.taillePersp || 1}"></div>` : ''}
      <div class="note">Glisser le <b>titre</b> d’une vue (ou l’outil ✥ Vues) la déplace. Clic sur un trait ou une vue puis <b>Suppr</b> : l’enlever. ${pl.effaces?.length ? `${pl.effaces.length} trait(s) effacé(s).` : ''}</div>`;
  el.querySelectorAll('[data-vuepl]').forEach((c) => (c.onchange = () => { const r = ((pl.vues ||= {})[c.dataset.vuepl] ||= {}); r.cache = !c.checked; histoire.nom = c.checked ? 'Vue remise' : 'Vue retirée'; sauver(); dessinerPlan(); }));
  if ($('#pl-tpersp')) $('#pl-tpersp').onchange = (e) => { pl.taillePersp = +e.target.value; sauver(); dessinerPlan(); };
}
function feuillePour(pl, numero) {
  const portee = pl.portee, fab = portee !== 'projet' && portee !== 'choix', choix = portee === 'choix' ? choixDe(pl) : null;
  // la feuille de fabrication d'un meuble se dessine dans son propre repère (rotation ignorée)
  let platF = plat;
  const mod = projet.modules.find((m) => m.id === portee);
  if (mod?.rotation) {
    const copie = { ...projet, modules: projet.modules.map((m) => (m.id === portee ? { ...m, rotation: 0 } : m)) };
    platF = aplatir(copie); platF.lignesFiche = lignes;
  }
  return genererFeuille({
    plat: platF, lignes, cartouche: { ...projet.cartouche, signatureImage },
    options: {
      ...pl, moduleId: fab ? portee : null, modules: choix,
      image: pl.perspective === false || (portee === 'choix' && !choix.length) ? null : imagePour(portee, choix, pl.eclate),
      decalages: pl.eclate ? vue.decalagesEclate(pl.eclate, fab) : null,
      vuesReglages: pl.vues, elementsMasques: pl.effaces,
      niveaux: pl.niveaux, cotesManuelles: pl.cotes.ajout, cotesMasquees: pl.cotes.masquees, cotesPlacees: pl.cotes.placees, cotesTextes: pl.cotes.textes,
      masques: [...vue.masques], feuille: numero || `${projet.plans.indexOf(pl) + 1}/${projet.plans.length}`,
    },
  });
}
function majBoutonsNiveaux() {
  const n = planActif().niveaux;
  [1, 2, 3].forEach((i) => $('#pl-n' + i)?.classList.toggle('actif', n[i - 1] !== false));
}
function dessinerPlan(recentrer) {
  const pl = planActif();
  if (!porteeValide(pl)) pl.portee = 'projet';
  feuilleCourante = feuillePour(pl);
  pl.echelleCalc = feuilleCourante.echelle;
  $('#feuille').innerHTML = feuilleCourante.svg;
  marquerSelPlan();
  if (recentrer || !zoom.init) ajusterZoom(); else appliquerZoom();
  majBoutonsNiveaux();
  majCarteVues();
  const note = $('#pl-ech-note');
  if (note) note.textContent = !pl.echelle ? `Choisie automatiquement : ${texteEchelle(feuilleCourante.echelle)}` : feuilleCourante.echelle !== pl.echelle ? `${texteEchelle(pl.echelle)} ne tient pas sur la feuille : ${texteEchelle(feuilleCourante.echelle)} utilisée` : '';
  listePlans();
}
function ajusterZoom() {
  const w = $('#feuille-wrap').clientWidth, h = $('#feuille-wrap').clientHeight;
  if (!feuilleCourante || !w) return;
  zoom.z = Math.min((w - 40) / feuilleCourante.L, (h - 40) / feuilleCourante.H);
  zoom.x = (w - feuilleCourante.L * zoom.z) / 2; zoom.y = (h - feuilleCourante.H * zoom.z) / 2;
  zoom.init = true;
  appliquerZoom();
}
function appliquerZoom() {
  const svg = $('#feuille svg');
  if (!svg) return;
  svg.setAttribute('width', feuilleCourante.L * zoom.z);
  svg.setAttribute('height', feuilleCourante.H * zoom.z);
  $('#feuille').style.transform = `translate(${zoom.x}px, ${zoom.y}px)`;
  $('#pl-zoom').textContent = Math.round(zoom.z * 100 / 3.78) + ' %';
}
function zoomer(f, cx, cy) {
  const r = $('#feuille-wrap').getBoundingClientRect();
  cx ??= r.width / 2; cy ??= r.height / 2;
  zoom.x = cx - (cx - zoom.x) * f; zoom.y = cy - (cy - zoom.y) * f; zoom.z *= f;
  appliquerZoom();
}
$('#pl-zp').onclick = () => zoomer(1.25);
$('#pl-zm').onclick = () => zoomer(0.8);
$('#pl-z0').onclick = () => ajusterZoom();
[1, 2, 3].forEach((i) => ($('#pl-n' + i).onclick = () => {
  const pl = planActif();
  pl.niveaux = [...pl.niveaux]; pl.niveaux[i - 1] = pl.niveaux[i - 1] === false;
  histoire.nom = `Cotes niveau ${i}`; sauver(); dessinerPlan();
}));
$('#pl-retablir').onclick = () => {
  const pl = planActif(), c = pl.cotes;
  c.masquees = []; c.placees = {}; c.textes = {};
  pl.vues = {}; pl.effaces = []; pl.taillePersp = 1;
  choisirPlan(null);
  histoire.nom = 'Feuille rétablie'; sauver(); panneauPlans(); dessinerPlan();
  $('#pl-aide').textContent = 'Mise en page, traits et cotes automatiques rétablis (les cotes ajoutées à la main sont gardées).';
};
// Modèle 3D : Ctrl+molette, Ctrl +/−, +/− (molette de la tablette) zooment la vue sous le curseur, jamais la page du navigateur.
// On renvoie une molette simple à la vue : même zoom que la molette de la souris (vers le curseur).
let souris3d = null;
window.addEventListener('pointermove', (e) => { if (onglet === '3d') souris3d = { x: e.clientX, y: e.clientY }; }, { passive: true });
const vue3dSous = (x, y) => { const el = document.elementFromPoint(x, y); return vue.vues?.find((v) => v.div.contains(el)); };
function zoom3d(deltaY, x, y) {
  let v = x !== undefined ? vue3dSous(x, y) : null;
  if (!v) { v = vue.vueActive || vue.vues?.find((w) => w.type === 'perspective'); if (!v) return; const r = v.div.getBoundingClientRect(); const dans = souris3d && souris3d.x >= r.left && souris3d.x <= r.right && souris3d.y >= r.top && souris3d.y <= r.bottom; x = dans ? souris3d.x : r.left + r.width / 2; y = dans ? souris3d.y : r.top + r.height / 2; }
  v.div.dispatchEvent(new WheelEvent('wheel', { deltaY, deltaMode: 0, clientX: x, clientY: y, bubbles: true, cancelable: true }));
}
window.addEventListener('wheel', (e) => {
  if (onglet !== '3d' || !(e.ctrlKey || e.metaKey)) return;
  e.preventDefault(); e.stopPropagation();
  const d = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
  const sur = vue3dSous(e.clientX, e.clientY);
  zoom3d(Math.sign(d) * Math.min(Math.abs(d), 200) || 0, sur ? e.clientX : undefined, sur ? e.clientY : undefined);
}, { passive: false, capture: true });
window.addEventListener('keydown', (e) => {
  if (onglet !== '3d') return;
  const k = e.key, c = e.code, champ = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && !!e.target.value;
  const plus = k === '+' || k === '=' || c === 'NumpadAdd' || c === 'Equal', moins = k === '-' || k === '_' || c === 'NumpadSubtract' || c === 'Minus';
  if (!plus && !moins) return;
  if (!(e.ctrlKey || e.metaKey) && (champ || e.altKey || /TEXTAREA|SELECT/.test(e.target.tagName))) return;
  e.preventDefault(); e.stopPropagation();
  zoom3d(plus ? -100 : 100);
}, { capture: true });

// Molette (et Ctrl+molette, Ctrl +/−, +/− envoyés par la molette de la tablette) : zoom de la feuille sous le curseur,
// jamais le zoom du navigateur ni l'échelle du plan
let sourisPlan = null;
$('#feuille-wrap').addEventListener('pointermove', (e) => { sourisPlan = { x: e.clientX, y: e.clientY }; });
const zoomPlanEn = (f, cx, cy) => {
  const r = $('#feuille-wrap').getBoundingClientRect();
  const p = cx !== undefined ? { x: cx, y: cy } : sourisPlan || { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  zoomer(f, p.x - r.left, p.y - r.top);
};
window.addEventListener('wheel', (e) => {
  if (onglet !== 'plans') return;
  const surFeuille = !!e.target.closest?.('#feuille-wrap');
  if (!surFeuille && !(e.ctrlKey || e.metaKey)) return; // la liste et le panneau défilent normalement
  e.preventDefault(); e.stopPropagation();
  const d = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
  const f = Math.min(1.6, Math.max(1 / 1.6, Math.exp(-d * 0.0012)));
  if (surFeuille) zoomPlanEn(f, e.clientX, e.clientY); else zoomPlanEn(f);
}, { passive: false, capture: true });
window.addEventListener('keydown', (e) => {
  if (onglet !== 'plans') return;
  const k = e.key, c = e.code, champ = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
  const plus = k === '+' || k === '=' || c === 'NumpadAdd' || c === 'Equal', moins = k === '-' || k === '_' || c === 'NumpadSubtract' || c === 'Minus';
  if (e.ctrlKey || e.metaKey) {
    if (plus || moins) { e.preventDefault(); e.stopPropagation(); zoomPlanEn(plus ? 1.2 : 1 / 1.2); }
    else if (k === '0' || c === 'Numpad0' || c === 'Digit0') { e.preventDefault(); e.stopPropagation(); ajusterZoom(); }
    return;
  }
  if (champ || e.altKey) return;
  if (plus || k === 'PageUp') { e.preventDefault(); zoomPlanEn(1.2); }
  else if (moins || k === 'PageDown') { e.preventDefault(); zoomPlanEn(1 / 1.2); }
}, { capture: true });
let glisse = null, dragVue = null, elBas = null;
$('#feuille-wrap').addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;
  const g = e.target.closest?.('#feuille .cote');
  if (g && e.button === 0 && !outil) { dragCote = { g, x0: e.clientX, y0: e.clientY, p0: pointPapier(e), bouge: false }; return; }
  // vue : par son titre, par la perspective, ou n'importe où avec l'outil « Vues »
  const gv = e.target.closest?.('#feuille .vue-plan');
  if (gv && e.button === 0 && (!outil || outil === 'vues') && (outil === 'vues' || e.target.closest('.titre-zone, .titre, .persp'))) {
    dragVue = { g: gv, x0: e.clientX, y0: e.clientY, p0: pointPapier(e), bouge: false }; return;
  }
  if (outil && e.button === 0) return;
  const el = e.button === 0 && e.target.closest?.('#feuille [data-el]');
  elBas = el ? { el, vue: el.closest('.vue-plan')?.dataset.vue } : null;
  glisse = { x: e.clientX, y: e.clientY, zx: zoom.x, zy: zoom.y, bouge: false };
});
window.addEventListener('pointermove', (e) => {
  if (dragCote) {
    if (Math.hypot(e.clientX - dragCote.x0, e.clientY - dragCote.y0) > 3) dragCote.bouge = true;
    if (dragCote.bouge) {
      const p = pointPapier(e), h = dragCote.g.dataset.sens === 'h';
      dragCote.d = h ? p.y - dragCote.p0.y : p.x - dragCote.p0.x;
      dragCote.g.setAttribute('transform', h ? `translate(0 ${dragCote.d})` : `translate(${dragCote.d} 0)`);
      dragCote.g.classList.add('sel');
    }
    return;
  }
  if (dragVue) {
    if (Math.hypot(e.clientX - dragVue.x0, e.clientY - dragVue.y0) > 3) dragVue.bouge = true;
    if (dragVue.bouge) {
      const p = pointPapier(e);
      dragVue.d = [p.x - dragVue.p0.x, p.y - dragVue.p0.y];
      // les cotes ajoutées à la main de cette vue suivent
      const id = dragVue.g.dataset.vue;
      dragVue.g.setAttribute('transform', `translate(${dragVue.d[0]} ${dragVue.d[1]})`);
      document.querySelectorAll('#feuille .cote.man').forEach((c) => { if (c.dataset.vue === id) c.setAttribute('transform', `translate(${dragVue.d[0]} ${dragVue.d[1]})`); });
      dragVue.g.classList.add('sel');
    }
    return;
  }
  if (glisse) { if (Math.hypot(e.clientX - glisse.x, e.clientY - glisse.y) > 3) glisse.bouge = true; zoom.x = glisse.zx + e.clientX - glisse.x; zoom.y = glisse.zy + e.clientY - glisse.y; appliquerZoom(); }
  if (outil === 'cote' && clicsCote.length) apercuCote(e);
});
window.addEventListener('pointerup', () => {
  if (dragCote) {
    const { g, bouge, d } = dragCote;
    dragCote = null;
    const id = g.dataset.cote;
    if (bouge && id) {
      const v = feuilleCourante.vues.find((x) => x.id === g.dataset.vue && !x.image);
      if (v) {
        const l = +g.dataset.l + d, pos = g.dataset.sens === 'h' ? v.V(l) : v.U(l);
        if (id.startsWith('man:')) { const c = planActif().cotes.ajout[+id.slice(4)]; if (c) c.pos = pos; }
        else planActif().cotes.placees[id] = pos;
        histoire.nom = 'Cote déplacée'; sauver();
      }
    }
    if (bouge) dessinerPlan();
    choisirPlan('cote', id); // sans redessiner sur un simple clic : le double-clic garde sa cible
    return;
  }
  if (dragVue) {
    const { g, bouge, d } = dragVue;
    dragVue = null;
    const id = g.dataset.vue;
    if (bouge) {
      const pl = planActif(), r = ((pl.vues ||= {})[id] ||= {});
      r.dx = (r.dx || 0) + d[0]; r.dy = (r.dy || 0) + d[1];
      histoire.nom = 'Vue déplacée'; sauver(); dessinerPlan();
    }
    choisirPlan('vue', id);
    return;
  }
  if (glisse && !glisse.bouge && !outil) {
    if (elBas) choisirPlan('el', elBas.vue + '|' + elBas.el.dataset.el);
    else choisirPlan(null);
  }
  glisse = null; elBas = null;
});
// sélection sur la feuille : une cote, un trait (pièce dans une vue) ou une vue entière
let selPlan = null;
function choisirPlan(type, id) {
  selPlan = type ? { type, id } : null;
  coteSel = type === 'cote' ? id : null;
  marquerSelPlan();
  $('#pl-aide').textContent = !type ? ''
    : type === 'cote' ? 'Cote choisie : glisser pour la déplacer · double-clic pour changer le texte · Suppr pour l’effacer'
    : type === 'el' ? 'Trait choisi : Suppr pour l’effacer de cette vue (« Rétablir » le remet)'
    : 'Vue choisie : glisser son titre pour la déplacer · Suppr pour la retirer de la feuille';
}
const choisirCote = (id) => choisirPlan(id ? 'cote' : null, id);
function marquerSelPlan() {
  document.querySelectorAll('#feuille .sel').forEach((x) => x.classList.remove('sel'));
  if (!selPlan) return;
  const { type, id } = selPlan;
  if (type === 'cote') $(`#feuille .cote[data-cote="${CSS.escape(id)}"]`)?.classList.add('sel');
  if (type === 'vue') $(`#feuille .vue-plan[data-vue="${CSS.escape(id)}"]`)?.classList.add('sel');
  if (type === 'el') { const [v, el] = [id.slice(0, id.indexOf('|')), id.slice(id.indexOf('|') + 1)]; document.querySelectorAll(`#feuille .vue-plan[data-vue="${CSS.escape(v)}"] [data-el="${CSS.escape(el)}"]`).forEach((x) => x.classList.add('sel')); }
}
function effacerSelPlan() {
  if (!selPlan) return;
  const { type, id } = selPlan, pl = planActif();
  if (type === 'cote') return effacerCote(id);
  if (type === 'el') { (pl.effaces ||= []).includes(id) || pl.effaces.push(id); histoire.nom = 'Trait effacé'; }
  if (type === 'vue') { ((pl.vues ||= {})[id] ||= {}).cache = true; histoire.nom = 'Vue retirée'; }
  selPlan = null; coteSel = null;
  sauver(); panneauPlans(); dessinerPlan();
  $('#pl-aide').textContent = type === 'el' ? 'Trait effacé de la vue (« Rétablir » le remet).' : 'Vue retirée (la remettre dans « Vues de la feuille », à droite).';
}
function effacerCote(id) {
  if (!id) return;
  const c = planActif().cotes;
  if (id.startsWith('man:')) c.ajout.splice(+id.slice(4), 1);
  else { if (!c.masquees.includes(id)) c.masquees.push(id); delete c.placees[id]; delete c.textes[id]; }
  coteSel = null; selPlan = null;
  histoire.nom = 'Cote effacée'; sauver(); dessinerPlan();
  $('#pl-aide').textContent = id.startsWith('man:') ? 'Cote effacée.' : 'Cote automatique effacée (« Rétablir » la remet).';
}
// double-clic sur une cote : texte imposé (vide = la vraie mesure)
$('#feuille-wrap').addEventListener('dblclick', (e) => {
  const g = e.target.closest?.('#feuille .cote');
  if (!g || outil) return;
  const id = g.dataset.cote, c = planActif().cotes, man = id.startsWith('man:') ? c.ajout[+id.slice(4)] : null;
  const r = $('#feuille-wrap').getBoundingClientRect();
  const inp = document.createElement('input');
  inp.className = 'pl-texte-cote';
  inp.placeholder = 'texte (vide = mesure)';
  inp.value = man ? man.texte ?? '' : c.textes[id] ?? '';
  Object.assign(inp.style, { left: e.clientX - r.left - 60 + 'px', top: e.clientY - r.top - 34 + 'px' });
  $('#feuille-wrap').append(inp); inp.focus(); inp.select();
  let fini = false;
  const fin = (ok) => {
    if (fini) return; fini = true; inp.remove();
    if (!ok) return;
    const v = inp.value.trim();
    if (man) { if (v) man.texte = v; else delete man.texte; } else if (v) c.textes[id] = v; else delete c.textes[id];
    histoire.nom = 'Texte de cote'; sauver(); dessinerPlan();
  };
  inp.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') fin(true); if (ev.key === 'Escape') fin(false); };
  inp.onpointerdown = (ev) => ev.stopPropagation();
  inp.onblur = () => fin(true);
});

function choisirOutil(o) {
  outil = outil === o ? null : o;
  clicsCote = [];
  $('#pl-cote').classList.toggle('actif', outil === 'cote');
  $('#pl-gomme').classList.toggle('actif', outil === 'gomme');
  $('#pl-vues').classList.toggle('actif', outil === 'vues');
  $('#feuille-wrap').classList.toggle('outil', !!outil);
  $('#feuille-wrap').classList.toggle('gomme', outil === 'gomme');
  $('#feuille-wrap').classList.toggle('outil-vues', outil === 'vues');
  $('#pl-aide').textContent = outil === 'cote' ? '1er point (s’accroche aux angles)…' : outil === 'gomme' ? 'Clique sur une cote ou un trait pour l’effacer.' : outil === 'vues' ? 'Glisse une vue pour la déplacer · clic puis Suppr pour la retirer.' : '';
  document.querySelector('#feuille .apercu')?.remove();
}
$('#pl-cote').onclick = () => choisirOutil('cote');
$('#pl-gomme').onclick = () => choisirOutil('gomme');
$('#pl-vues').onclick = () => choisirOutil('vues');

function pointPapier(e) {
  const svg = $('#feuille svg');
  const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
  return pt.matrixTransform(svg.getScreenCTM().inverse());
}
function vueSous(p) {
  return feuilleCourante.vues.find((v) => !v.image && !v.clipCercle && p.x >= v.X(v.ext.u0) - 8 && p.x <= v.X(v.ext.u1) + 8 && p.y >= v.Y(v.ext.v1) - 8 && p.y <= v.Y(v.ext.v0) + 8);
}
function accrocher(v, p) {
  let best = null, dmin = 2.5;
  for (const [u, w] of v.points()) {
    const d = Math.hypot(v.X(u) - p.x, v.Y(w) - p.y);
    if (d < dmin) { dmin = d; best = [u, w]; }
  }
  return best || [Math.round(v.U(p.x)), Math.round(v.V(p.y))];
}
$('#feuille-wrap').addEventListener('click', (e) => {
  if (!outil || outil === 'vues' || !feuilleCourante) return;
  const p = pointPapier(e);
  const liste = planActif().cotes.ajout;
  if (outil === 'gomme') {
    const g = e.target.closest?.('#feuille .cote'), el = e.target.closest?.('#feuille [data-el]');
    if (g) effacerCote(g.dataset.cote);
    else if (el) { selPlan = { type: 'el', id: el.closest('.vue-plan').dataset.vue + '|' + el.dataset.el }; effacerSelPlan(); }
    return;
  }
  const v = clicsCote[0]?.vue ? feuilleCourante.vues.find((x) => x.id === clicsCote[0].vue) : vueSous(p);
  if (!v) return;
  if (clicsCote.length < 2) {
    clicsCote.push({ vue: v.id, pt: accrocher(v, p) });
    $('#pl-aide').textContent = clicsCote.length === 1 ? '2e point…' : 'Place la ligne de cote (clic)…';
    return;
  }
  const [a, b] = clicsCote.map((c) => c.pt);
  const sens = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? 'h' : 'v';
  liste.push({ vue: v.id, a, b, sens, pos: sens === 'h' ? v.V(p.y) : v.U(p.x) });
  histoire.nom = 'Cote ajoutée'; sauver();
  clicsCote = [];
  $('#pl-aide').textContent = 'Cote ajoutée. 1er point de la suivante… (Échap pour finir)';
  dessinerPlan();
});
function apercuCote(e) {
  const v = feuilleCourante.vues.find((x) => x.id === clicsCote[0].vue);
  const p = pointPapier(e);
  const svg = $('#feuille svg');
  svg.querySelector('.apercu')?.remove();
  const a = clicsCote[0].pt, b = clicsCote[1]?.pt || accrocher(v, p);
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.setAttribute('class', 'apercu');
  g.innerHTML = `<circle cx="${v.X(a[0])}" cy="${v.Y(a[1])}" r="1" fill="#b5652d"/><circle cx="${v.X(b[0])}" cy="${v.Y(b[1])}" r="1" fill="#b5652d"/><line x1="${v.X(a[0])}" y1="${v.Y(a[1])}" x2="${v.X(b[0])}" y2="${v.Y(b[1])}" stroke="#b5652d" stroke-width=".25" stroke-dasharray="1 .6"/>`;
  svg.appendChild(g);
}

function imprimer(plans) {
  const n = plans.length;
  if (!n) return;
  // chaque feuille garde son format ; la page d'impression prend celui de la première
  const dims = (pl) => { const [a, b] = FORMATS[pl.format || 'A3']; return pl.orientation === 'portrait' ? [b, a] : [a, b]; };
  const [L, H] = dims(plans[0]);
  $('#style-page').textContent = `@page { size: ${L}mm ${H}mm; margin: 0 }`;
  $('#impression').innerHTML = plans.map((p, i) => feuillePour(p, `${i + 1}/${n}`).svg).join('');
  setTimeout(() => window.print(), 100);
}


// ---------- Fiche de débit (onglet)
const filtreFiche = { module: '', materiau: '' };
function afficherFiche() {
  const { ls, qs } = filtrer(filtreFiche);
  const t = totaux(ls, qs);
  const m2 = Object.values(t.parMat).reduce((s, v) => s + v.surface, 0);
  const ml = Object.values(t.chants).reduce((s, v) => s + v, 0);
  const groupes = {};
  for (const l of ls) (groupes[`${l.materiau} — ${l.ep} mm`] ||= []).push(l);
  const ch = (c) => (c ? CHANTS[c].ep : '·');
  $('#fiche-page').innerHTML = `
    <div class="fiche-entete">
      <div><div class="note">${projet.cartouche.projet} · ${projet.cartouche.numero}</div><h1>Fiche de débit</h1></div>
      <div class="fiche-filtres">
        <select id="ff-mod"><option value="">Tous les meubles</option>${projet.modules.map((m) => `<option value="${m.id}" ${filtreFiche.module === m.id ? 'selected' : ''}>${m.id} · ${nomTypo(m)}</option>`).join('')}</select>
        <select id="ff-mat"><option value="">Tous les matériaux</option>${[...new Set(lignes.map((l) => l.materiauId))].map((k) => `<option value="${k}" ${filtreFiche.materiau === k ? 'selected' : ''}>${MATERIAUX[k].nom}</option>`).join('')}</select>
        <button class="btn btn-plein" id="ff-xlsx">Exporter Excel</button><button class="btn" id="ff-csv">CSV optimiseur</button>
      </div>
    </div>
    <div class="kpis">
      <div class="kpi"><span>Pièces</span><b>${t.pieces}</b></div>
      <div class="kpi"><span>Surface nette</span><b>${f2(m2)} m²</b></div>
      <div class="kpi"><span>Chants</span><b>${f2(ml, 1)} ml</b></div>
      <div class="kpi"><span>Poids${qs.length ? ' (avec quincaillerie)' : ''}</span><b>${f2(t.poidsTotal, 1)} kg</b></div>
    </div>
    ${Object.entries(groupes).map(([nom, g]) => {
      const s = g.reduce((a, l) => ({ q: a.q + l.qte, m: a.m + l.surface, k: a.k + l.poids }), { q: 0, m: 0, k: 0 });
      return `<div class="groupe-mat"><h3><span>${nom}</span><small>${s.q} pièces · ${f2(s.m, 3)} m² · ${f2(s.k, 1)} kg${g[0].format ? ` · format ${g[0].format[0]}×${g[0].format[1]}` : ''}</small></h3>
      <table class="fiche"><thead><tr><th>Rep.</th><th>Meuble</th><th>Désignation</th><th class="n">Qté</th><th class="n">Long. (fil)</th><th class="n">Larg.</th><th class="n">Fil</th><th class="n">Chants L1 L2 l1 l2</th><th class="n">Débit</th><th class="n">m²</th><th class="n">kg</th></tr></thead>
      <tbody>${g.map((l) => `<tr><td class="n" style="text-align:left"><b>${l.repere}</b></td><td>${l.meuble}</td><td>${l.nom}<div class="us">${l.usinages.join(' · ')}</div></td><td class="n">${l.qte}</td><td class="n">${l.longueur}</td><td class="n">${l.largeur}</td><td class="n">${l.fil ? '↕' : ''}</td><td class="n">${[l.chants.L1, l.chants.L2, l.chants.l1, l.chants.l2].map(ch).join(' ')}</td><td class="n">${f2(l.longueurDebit, 1)} × ${f2(l.largeurDebit, 1)}</td><td class="n">${f2(l.surface, 3)}</td><td class="n">${f2(l.poids)}</td></tr>`).join('')}</tbody></table></div>`;
    }).join('')}
    ${qs.length ? `<div class="groupe-mat"><h3><span>Quincaillerie</span><small>${qs.reduce((s, q) => s + q.qte, 0)} articles</small></h3><table class="fiche"><thead><tr><th>Marque</th><th>Article</th><th>Réf.</th><th class="n">Qté</th><th>Meubles</th></tr></thead><tbody>${qs.map((q) => `<tr><td>${q.marque || '—'}</td><td>${q.ref}</td><td>${q.refFab || ''}</td><td class="n">${q.qte}</td><td>${(q.modules || []).join(', ')}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
  $('#ff-mod').onchange = (e) => { filtreFiche.module = e.target.value; afficherFiche(); };
  $('#ff-mat').onchange = (e) => { filtreFiche.materiau = e.target.value; afficherFiche(); };
  $('#ff-xlsx').onclick = () => exporterFiche(filtreFiche);
  $('#ff-csv').onclick = () => { const { ls: a, qs: b } = filtrer(filtreFiche); telecharger(exportCSV(a, b), `fiche-debit-${nomBase()}.csv`, 'text/csv;charset=utf-8'); };
}

// ---------- Calepinage (onglet)
function panneauCalepinage() {
  const r = projet.reglagesCal;
  const num = (k, l, u = 'mm') => `<div class="champ"><label>${l}</label><div class="unite"><input type="number" data-r="${k}" value="${r[k]}" min="0"><span>${u}</span></div></div>`;
  const stock = projet.stockChutes;
  $('#panneau-calepinage').innerHTML = `
    <div class="carte"><h2>Réglages de découpe</h2>
      ${num('trait', 'Trait de scie')}${num('delignage', 'Délignage (par rive)')}
      ${num('chuteMinL', 'Chute gardée : long. mini')}${num('chuteMinl', 'Chute gardée : larg. mini')}
      ${num('surcoteHPL', 'Surcote feuilles HPL')}
      <label class="champ-case"><input type="checkbox" data-c="respecterFil" ${r.respecterFil ? 'checked' : ''}> Respecter le sens du fil</label>
      <label class="champ-case"><input type="checkbox" data-c="utiliserStock" ${r.utiliserStock ? 'checked' : ''}> Utiliser d’abord le stock de chutes</label>
      <div class="note">Coupes guillotine (scie à panneaux / sectionneuse). Les pièces sont débitées à la cote de débit (cote finie moins les chants).</div>
    </div>
    <div class="carte"><h2>Stock de chutes (${stock.reduce((s, c) => s + c.qte, 0)})</h2>
      ${stock.length ? `<table class="fiche"><tbody>${stock.map((c, i) => `<tr><td>${MATERIAUX[c.materiauId]?.nom || c.materiauId} ${c.ep}</td><td class="n">${c.L}×${c.l}</td><td class="n"><input type="number" min="0" value="${c.qte}" data-sq="${i}" style="width:52px"></td><td><button class="btn-mini danger" data-sd="${i}">✕</button></td></tr>`).join('')}</tbody></table>` : '<div class="note">Vide. Après un calepinage, « Ranger les chutes au stock » les ajoute ici.</div>'}
      <div class="ligne-btn">${stock.length ? '<button class="btn-mini" id="st-vider">Vider le stock</button>' : ''}</div>
    </div>`;
  document.querySelectorAll('[data-r]').forEach((i) => (i.onchange = () => { r[i.dataset.r] = Math.max(0, parseFloat(i.value) || 0); sauver(); afficherCalepinage(); }));
  document.querySelectorAll('[data-c]').forEach((i) => (i.onchange = () => { r[i.dataset.c] = i.checked; sauver(); afficherCalepinage(); }));
  document.querySelectorAll('[data-sq]').forEach((i) => (i.onchange = () => { stock[+i.dataset.sq].qte = Math.max(0, parseInt(i.value) || 0); projet.stockChutes = stock.filter((c) => c.qte > 0); sauver(); panneauCalepinage(); afficherCalepinage(); }));
  document.querySelectorAll('[data-sd]').forEach((b) => (b.onclick = () => { stock.splice(+b.dataset.sd, 1); sauver(); panneauCalepinage(); afficherCalepinage(); }));
  $('#st-vider')?.addEventListener('click', () => { if (confirm('Vider tout le stock de chutes ?')) { projet.stockChutes = []; sauver(); panneauCalepinage(); afficherCalepinage(); } });
}
let resultatsCal = [];
function afficherCalepinage() {
  const r = projet.reglagesCal;
  const { ls } = filtrer(filtreFiche);
  resultatsCal = piecesACalepiner(ls, r).map((g) => calepiner(g, r, projet.stockChutes));
  const neufs = resultatsCal.reduce((s, g) => s + g.nbPanneaux, 0);
  const rendGlobal = (() => { const b = resultatsCal.flatMap((g) => g.bacs); const t = b.reduce((s, x) => s + x.surface, 0); return t ? b.reduce((s, x) => s + x.surfacePieces, 0) / t : 0; })();
  const chutes = resultatsCal.reduce((s, g) => s + g.chutesReutilisables.length, 0);
  $('#calepinage-page').innerHTML = `
    <div class="fiche-entete">
      <div><div class="note">${projet.cartouche.projet} · trait ${r.trait} mm · délignage ${r.delignage} mm</div><h1>Calepinage</h1></div>
      <div class="fiche-filtres">
        <select id="cal-mod"><option value="">Tous les meubles</option>${projet.modules.map((m) => `<option value="${m.id}" ${filtreFiche.module === m.id ? 'selected' : ''}>${m.id} · ${nomTypo(m)}</option>`).join('')}</select>
        <button class="btn" id="cal-stock" ${chutes ? '' : 'disabled'}>Ranger les ${chutes} chutes au stock</button>
        <button class="btn btn-plein" id="cal-imprimer">Imprimer les plans de découpe</button>
      </div>
    </div>
    <div class="kpis">
      <div class="kpi"><span>Panneaux / feuilles neufs</span><b>${neufs}</b></div>
      <div class="kpi"><span>Rendement matière</span><b>${Math.round(rendGlobal * 100)} %</b></div>
      <div class="kpi"><span>Chutes réutilisées</span><b>${resultatsCal.reduce((s, g) => s + g.nbChutesUtilisees, 0)}</b></div>
      <div class="kpi"><span>Chutes à garder</span><b>${chutes}</b></div>
    </div>
    ${resultatsCal.map((g) => `<div class="groupe-mat"><h3><span>${g.nom} — ${g.ep} mm ${g.type === 'feuille' ? '<span class="badge">feuilles HPL</span>' : ''} ${g.fil ? '<span class="badge gris">fil</span>' : ''}</span>
      <small>${g.nbPanneaux} × ${g.format[0]}×${g.format[1]}${g.nbChutesUtilisees ? ` + ${g.nbChutesUtilisees} chute(s)` : ''} · rendement ${Math.round(g.rendement * 100)} % · ${g.pieces.length} pièces</small></h3>
      <div style="padding:10px 12px 0;display:flex;gap:16px;align-items:center;flex-wrap:wrap" class="note">
        <span>Format brut <input type="number" data-fmt="${g.materiauId}" data-i="0" value="${g.format[0]}" style="width:76px"> × <input type="number" data-fmt="${g.materiauId}" data-i="1" value="${g.format[1]}" style="width:76px"> mm</span>
        <label><input type="checkbox" data-filmat="${g.materiauId}" ${g.fil ? 'checked' : ''}> décor à sens du fil</label>
      </div>
      <details style="padding:6px 12px"><summary class="note" style="cursor:pointer">Pièces et sens du fil (${[...new Set(g.pieces.map((p) => p.rep))].length} repères)</summary>
        <table class="fiche"><thead><tr><th>Rep.</th><th>Pièce</th><th class="n">Long. × larg.</th><th>Sens du fil</th></tr></thead><tbody>
        ${[...new Map(g.pieces.map((p) => [p.rep, p])).values()].map((p) => `<tr><td><b>${p.rep}</b></td><td>${p.nom}</td><td class="n">${p.L} × ${p.l}</td>
          <td><select data-filp="${p.rep}" style="width:auto;padding:2px 6px">${[['', 'Automatique'], ['impose', 'Imposé (longueur dans le fil)'], ['libre', 'Libre (rotation permise)']].map(([v, t]) => `<option value="${v}" ${(r.filPieces || {})[p.rep] === v || (!v && !(r.filPieces || {})[p.rep]) ? 'selected' : ''}>${t}</option>`).join('')}</select></td></tr>`).join('')}
        </tbody></table></details>
      <div style="padding:12px">${g.horsFormat.length ? `<div class="note" style="color:#b33">Hors format : ${g.horsFormat.map((p) => `${p.rep} ${p.L}×${p.l}`).join(', ')}</div>` : ''}
      ${g.bacs.map((b, i) => `<div class="feuille-cal"><div class="tete"><b>${b.chute ? 'Chute du stock' : `Panneau ${i + 1 - g.nbChutesUtilisees}`} · ${b.L}×${b.l}</b><span>${Math.round((b.surfacePieces / b.surface) * 100)} % · ${b.pieces.length} pièces</span></div>${svgPanneau(b, r, Math.min(560, 0.2 * b.L + 120))}</div>`).join('')}</div></div>`).join('') || '<div class="note">Aucune pièce.</div>'}`;
  $('#cal-mod').onchange = (e) => { filtreFiche.module = e.target.value; afficherCalepinage(); };
  document.querySelectorAll('[data-fmt]').forEach((i) => (i.onchange = () => {
    const k = i.dataset.fmt, b = (projet.biblio[k] ||= {});
    b.format = [...(b.format || MATERIAUX[k].format)]; b.format[+i.dataset.i] = parseFloat(i.value) || b.format[+i.dataset.i];
    appliquerBibliotheque(projet.biblio); recalculer(false);
  }));
  document.querySelectorAll('[data-filmat]').forEach((i) => (i.onchange = () => {
    (projet.biblio[i.dataset.filmat] ||= {}).fil = i.checked; appliquerBibliotheque(projet.biblio); recalculer(false);
  }));
  document.querySelectorAll('[data-filp]').forEach((s) => (s.onchange = () => {
    r.filPieces ||= {};
    if (s.value) r.filPieces[s.dataset.filp] = s.value; else delete r.filPieces[s.dataset.filp];
    sauver(); afficherCalepinage();
  }));
  $('#cal-stock').onclick = () => {
    for (const g of resultatsCal) for (const c of g.chutesReutilisables) {
      const ex = projet.stockChutes.find((s) => s.materiauId === g.materiauId && s.ep === g.ep && s.L === c.L && s.l === c.l);
      if (ex) ex.qte++; else projet.stockChutes.push({ id: Date.now() + Math.random(), materiauId: g.materiauId, ep: g.ep, L: c.L, l: c.l, qte: 1 });
    }
    sauver(); panneauCalepinage(); afficherCalepinage();
  };
  $('#cal-imprimer').onclick = () => {
    $('#style-page').textContent = '@page { size: A4 landscape; margin: 10mm }';
    $('#impression').innerHTML = `<div style="font-family:Arial">${resultatsCal.map((g) => g.bacs.map((b, i) => `<div style="page-break-after:always"><h3 style="margin:0 0 6px">${projet.cartouche.projet} — ${g.nom} ${g.ep} mm — ${b.chute ? 'chute' : 'panneau ' + (i + 1 - g.nbChutesUtilisees)} (${b.L}×${b.l}) · trait ${r.trait} mm</h3>${svgPanneau(b, r, 1000)}</div>`).join('')).join('')}</div>`;
    setTimeout(() => window.print(), 100);
  };
}

// ---------- Chargement camion (onglet)
let vuesCamions = [], camerasCamions = [];
function panneauChargement() {
  const r = projet.chargement;
  const c = projet.camions[r.camion];
  const num = (k, l, v) => `<div class="champ"><label>${l}</label><div class="unite"><input type="number" data-cam="${k}" value="${v}"><span>${k === 'cu' ? 'kg' : 'mm'}</span></div></div>`;
  $('#panneau-chargement').innerHTML = `
    <div class="carte"><h2>Véhicule</h2>
      <div class="champ"><label>Type</label><div class="segment" id="ch-cam">${Object.entries(projet.camions).map(([k, v]) => `<button data-v="${k}" class="${r.camion === k ? 'actif' : ''}">${v.nom.replace('Fourgon ', '')}</button>`).join('')}</div></div>
      <div class="champ"><label>Conditionnement</label><div class="segment" id="ch-mode"><button data-v="sangle" class="${r.mode === 'sangle' ? 'actif' : ''}">Sanglage</button><button data-v="palette" class="${r.mode === 'palette' ? 'actif' : ''}">Palettes Europe</button></div></div>
      <label class="champ-case"><input type="checkbox" id="ch-emp" ${r.empiler ? 'checked' : ''}> Empiler sur 2 niveaux quand c’est stable</label>
      <div class="champ"><label>Jeu entre meubles</label><div class="unite"><input type="number" id="ch-jeu" value="${r.jeu}"><span>mm</span></div></div>
    </div>
    <div class="carte"><h2>Dimensions utiles · ${c.nom}</h2>
      ${num('L', 'Longueur', c.L)}${num('l', 'Largeur', c.l)}${num('H', 'Hauteur', c.H)}${num('cu', 'Charge utile', c.cu)}
      ${num('entre', 'Entre passages de roues', c.roues.entre)}${num('x0', 'Passage de roue : début', c.roues.x0)}${num('x1', 'Passage de roue : fin', c.roues.x1)}
      <div class="note">Valeurs indicatives de loueurs (12 m³ ≈ 3,55 × 1,80 × 1,82 m ; 20 m³ ≈ 4,15 × 2,05 × 2,20 m). Remplace-les par celles du véhicule Supervan réservé.</div>
    </div>`;
  document.querySelectorAll('#ch-cam button').forEach((b) => (b.onclick = () => { r.camion = b.dataset.v; sauver(); panneauChargement(); afficherChargement(); }));
  document.querySelectorAll('#ch-mode button').forEach((b) => (b.onclick = () => { r.mode = b.dataset.v; sauver(); panneauChargement(); afficherChargement(); }));
  $('#ch-emp').onchange = (e) => { r.empiler = e.target.checked; sauver(); afficherChargement(); };
  $('#ch-jeu').onchange = (e) => { r.jeu = Math.max(0, parseFloat(e.target.value) || 0); sauver(); afficherChargement(); };
  document.querySelectorAll('[data-cam]').forEach((i) => (i.onchange = () => {
    const k = i.dataset.cam, v = parseFloat(i.value) || 0;
    if (['entre', 'x0', 'x1'].includes(k)) c.roues[k] = v; else c[k] = v;
    sauver(); afficherChargement();
  }));
}
function afficherChargement() {
  const r = projet.chargement;
  const cam = projet.camions[r.camion];
  const colis = colisDuProjet(plat, lignes, r);
  const res = charger(colis, cam, r);
  // Déplacements faits à la main dans la vue 3D (gardés avec le projet)
  r.manuel ||= {};
  res.camions.forEach((ch, i) => {
    const man = r.manuel[`${r.camion}-${i}`] || {};
    for (const p of ch.places) {
      const o = p.niveau === 1 ? man[p.c.id] : p.sur && man[p.sur.c.id] ? { x: man[p.sur.c.id].x + (p.x - p.sur.x), y: man[p.sur.c.id].y + (p.y - p.sur.y) } : null;
      if (o) { p.xAuto = p.x; p.x = o.x; p.y = o.y; }
    }
    const poids = ch.places.reduce((s, p) => s + p.c.poids, 0);
    ch.cgPct = ch.places.reduce((s, p) => s + (p.x + p.w / 2) * p.c.poids, 0) / Math.max(1, poids) / cam.L;
  });
  const autres = Object.entries(projet.camions).filter(([k]) => k !== r.camion).map(([, c]) => {
    const x = charger(colis, c, r);
    return `${x.camions.length} × ${c.nom.replace('Fourgon ', '')}${x.horsGabarit.length ? ` (${x.horsGabarit.map((h) => h.id).join(', ')} hors gabarit)` : ''}`;
  });
  const poidsTot = colis.reduce((s, c) => s + c.poids, 0);
  const alerte = (ch) => [ch.poids > cam.cu ? 'surcharge' : '', ch.cgPct > 0.6 ? 'charge trop à l’arrière' : ''].filter(Boolean);
  $('#chargement-page').innerHTML = `
    <div class="fiche-entete"><div><div class="note">${projet.cartouche.projet} · ${colis.length} colis · ${r.mode === 'palette' ? 'palettes Europe 1200 × 800' : 'sanglage direct'}</div><h1>Chargement</h1></div>
      <div class="fiche-filtres"><button class="btn btn-plein" id="ch-imprimer">Imprimer le plan de chargement</button></div></div>
    <div class="kpis">
      <div class="kpi"><span>${cam.nom}</span><b>${res.camions.length} véhicule${res.camions.length > 1 ? 's' : ''}</b></div>
      <div class="kpi"><span>Poids à transporter</span><b>${f2(poidsTot, 0)} kg</b></div>
      <div class="kpi"><span>Remplissage moyen</span><b>${res.camions.length ? Math.round(res.camions.reduce((s, c) => s + c.remplissage, 0) / res.camions.length * 100) : 0} %</b></div>
      <div class="kpi"><span>Autre option</span><b style="font-size:15px">${autres.join(' · ') || '—'}</b></div>
    </div>
    ${res.horsGabarit.length ? `<div class="groupe-mat"><h3 style="background:#f5d5d0"><span>Hors gabarit pour ce véhicule</span><small>${res.horsGabarit.map((c) => `${c.id} (${c.w}×${c.p}×${c.h}, ${f2(c.poids, 0)} kg)`).join(' · ')}</small></h3></div>` : ''}
    ${res.camions.map((ch, i) => `<div class="groupe-mat"><h3><span>Véhicule ${i + 1} — ${cam.nom}</span><small>${f2(ch.poids, 0)} / ${cam.cu} kg · remplissage ${Math.round(ch.remplissage * 100)} % · centre de gravité à ${Math.round(ch.cgPct * 100)} % · ${ch.sangles} sangle(s) conseillée(s) ${alerte(ch).map((a) => `<span class="badge">${a}</span>`).join(' ')}</small></h3>
      <div style="padding:12px;display:flex;gap:18px;flex-wrap:wrap;align-items:flex-start">
      <div style="flex:1;min-width:520px"><div class="camion3d" data-camion="${i}" style="height:440px;border-radius:8px;overflow:hidden;border:1px solid var(--ligne)"></div>
        <div class="note" style="display:flex;gap:10px;align-items:center;margin-top:6px">Étape de chargement <input type="range" min="0" max="${ch.places.length}" value="${ch.places.length}" data-etape="${i}" style="accent-color:var(--accent);width:180px"> <span data-etape-txt="${i}">${ch.places.length}/${ch.places.length}</span>
        · glisser un colis pour le déplacer · <button class="btn-mini" data-reset="${i}">Réinitialiser</button></div></div>
      <table class="fiche" style="width:auto;min-width:340px"><thead><tr><th>Ordre</th><th>Colis</th><th class="n">L×P×H</th><th class="n">kg</th><th>Niveau</th></tr></thead><tbody>
      ${ch.places.map((p, j) => `<tr><td class="n">${j + 1}</td><td><b>${p.c.id}</b> <span class="us">${p.c.nom}</span></td><td class="n">${p.c.w}×${p.c.p}×${p.c.h}</td><td class="n">${f2(p.c.poids, 0)}</td><td>${p.niveau === 2 ? 'sur ' + p.sur.c.id : 'plancher'}</td></tr>`).join('')}</tbody></table></div></div>`).join('')}
    <div class="note">Ordre de chargement : du premier (contre la cabine) au dernier (côté portes). Meubles toujours debout ; un meuble n’est posé sur un autre que s’il est plus petit et plus léger, sauf sur un évier. Vérifie l’arrimage avant chaque départ.</div>`;
  // Vues 3D des véhicules
  vuesCamions.forEach((v) => v.detruire());
  vuesCamions = [];
  document.querySelectorAll('[data-camion]').forEach((div) => {
    const i = +div.dataset.camion;
    const v = new VueCamion(div);
    if (camerasCamions[i]) { v.cadre = true; v.camera.position.copy(camerasCamions[i].pos); v.controls.target.copy(camerasCamions[i].cib); }
    v.construire(res.camions[i], cam);
    v.onDeplacer = (id, x, y, conflit) => {
      if (conflit && !confirm('Ce colis chevauche un autre colis. Garder cette position ?')) return afficherChargement();
      (r.manuel[`${r.camion}-${i}`] ||= {})[id] = { x, y };
      camerasCamions = vuesCamions.map((w) => ({ pos: w.camera.position.clone(), cib: w.controls.target.clone() }));
      sauver(); afficherChargement();
    };
    vuesCamions.push(v);
  });
  document.querySelectorAll('[data-etape]').forEach((s) => (s.oninput = () => {
    const i = +s.dataset.etape;
    vuesCamions[i].setEtape(+s.value);
    document.querySelector(`[data-etape-txt="${i}"]`).textContent = `${s.value}/${s.max}`;
  }));
  document.querySelectorAll('[data-reset]').forEach((b) => (b.onclick = () => { delete r.manuel[`${r.camion}-${b.dataset.reset}`]; sauver(); afficherChargement(); }));
  $('#ch-imprimer').onclick = () => {
    $('#style-page').textContent = '@page { size: A4 landscape; margin: 10mm }';
    $('#impression').innerHTML = `<div style="font-family:Arial">${res.camions.map((ch, i) => `<div style="page-break-after:always"><h3>${projet.cartouche.projet} — véhicule ${i + 1} : ${cam.nom} · ${f2(ch.poids, 0)} kg · CG ${Math.round(ch.cgPct * 100)} %</h3>${svgCamion(ch, cam, 950)}<p>${ch.places.map((p, j) => `${j + 1}. ${p.c.id} ${p.niveau === 2 ? '(sur ' + p.sur.c.id + ')' : ''}`).join(' · ')}</p></div>`).join('')}</div>`;
    setTimeout(() => window.print(), 100);
  };
}

// ---------- Dessin (onglet) : éditeur précis façon Rhino → extrusion en panneau
const CLE_REGLAGES_CAD = 'atelier-reglages-cad';
const reglagesCAD = { lissageTrait: 30, tolTrait: 1, osnap: { fin: true, milieu: true, centre: true, intersection: true, perpendiculaire: true, tangente: false, quadrant: true, proche: false, grille: true }, ortho: false, angleOrtho: 90, grille: 5, reperes: true };
try { const r = JSON.parse(localStorage.getItem(CLE_REGLAGES_CAD) || '{}'); Object.assign(reglagesCAD, r, { osnap: { ...reglagesCAD.osnap, ...(r.osnap || {}) } }); } catch {}
const sauverReglagesCAD = () => { try { localStorage.setItem(CLE_REGLAGES_CAD, JSON.stringify(reglagesCAD)); } catch {} };
function migrerEsquisse() {
  const e = projet.esquisse;
  if (!e.entites) {
    e.entites = (e.formes || []).map((f, i) => (f.type === 'poly' ? { id: 'E' + (i + 1), type: 'region', contours: f.contours } : { ...f, id: 'E' + (i + 1) }));
    e.compteur = e.entites.length;
    delete e.formes;
  }
  Calques.preparer(e);
}
migrerEsquisse();
let cad = null;
function initCAD() {
  if (cad) return;
  // vues du Dessin : dessus (par défaut), face, arrière, côtés ; ou une face d'objet choisie dans la 3D
  const bv = document.createElement('div');
  bv.className = 'ds-vues'; bv.id = 'ds-vues';
  bv.innerHTML = `<span>Vue du dessin :</span><div class="segment">${[['dessus', 'Dessus'], ['avant', 'Face'], ['arriere', 'Arrière'], ['droite', 'Côté droit'], ['gauche', 'Côté gauche']].map(([k, t]) => `<button data-vd="${k}" class="${k === 'dessus' ? 'actif' : ''}">${t}</button>`).join('')}</div><button class="btn-mini" data-vd="objet" title="Clique la face d’un objet dans la 3D : le Dessin s’ouvre face à elle">◧ Face d’un objet…</button><button class="btn-mini btn-croquis" id="ds-croquis" title="Crayon à main levée (commande ML) : dessine au stylet, Échap pour finir">✎ Main levée (stylet)</button>`;
  $('#cad-barre').after(bv);
  bv.querySelectorAll('[data-vd]').forEach((x) => (x.onclick = () => vueDessin(x.dataset.vd)));
  bv.querySelector('#ds-croquis').onclick = () => croquisStylet();
  // barre d'icônes groupées (comme Fusion 360) ; survol = nom + raccourci clavier
  const bouton = (c) => `<button data-cmd="${c}" title="${COMMANDES[c][0]}  ·  tape « ${COMMANDES[c][1]} »">${ICONES[c] || COMMANDES[c][0]}<span>${COMMANDES[c][0]}</span></button>`;
  $('#cad-barre').innerHTML = BARRE.map(([t, cs]) => `<div class="cad-groupe"><div class="icones">${cs.map(bouton).join('')}</div>${t ? `<span class="titre">${t}</span>` : ''}</div>`).join('')
    + '<div class="cad-groupe" style="margin-left:auto"><div class="icones"><button id="cad-ze" title="Zoom étendu (tout voir)"><svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4"/></svg><span>Tout voir</span></button></div><span class="titre">Vue</span></div>';
  cad = new EditeurCAD({
    svg: $('#ds-svg'), invite: $('#cad-invite'), saisie: $('#cad-saisie'), etat: projet.esquisse, reglages: reglagesCAD, histoire,
    onEditer: (e, ev) => editerEntite(e, ev.clientX, ev.clientY),
    onChange: (quoi) => { if (quoi === 'reglages') { sauverReglagesCAD(); barreOsnap(); } else if (projet.modules.some((m) => m.source)) recalculer(false); else { sauver(); majEsquisse3D(); } },
    onSelection: () => { if (onglet === 'dessin') panneauDessin(); },
    onApercu: (e) => apercuDirect(e),
    onCoord: (t) => ($('#ds-coord').textContent = t),
    historique: $('#cad-historique'),
    onExtruder: (ents, ep, vue) => { let m; for (const e of ents) m = creerMeubleSurCourbe(e, 'libre', { ep, orientation: vue, decal: e.plan?.decal ?? 0 }); $('#cad-invite').textContent = `${ents.length > 1 ? ents.length + ' panneaux créés' : m.id + ' créé'} : il suit sa forme. « Voir en 3D » à gauche.`; },
    onCommande: (c) => document.querySelectorAll('#cad-barre [data-cmd]').forEach((b) => b.classList.toggle('actif', b.dataset.cmd === c)),
  });
  document.querySelectorAll('#cad-barre [data-cmd]').forEach((b) => (b.onclick = () => { b.blur(); cad.lancer(b.dataset.cmd); }));
  cad.fond = fondMeubles;
  $('#cad-ze').onclick = () => cad.zoomEtendu();
  barreOsnap();
}
document.addEventListener('keydown', (e) => {
  if (onglet !== 'dessin' || !cad) return;
  if (['F8', 'F10', 'F11'].includes(e.key)) return cad.clavier(e);
  if (e.target.matches('input, select, textarea') && e.target.id !== 'cad-saisie') return;
  if (e.target.id === 'cad-saisie' && !(e.ctrlKey && (e.key === 'z' || e.key === 'Z'))) return;
  cad.clavier(e);
});
function barreOsnap() {
  $('#cad-osnap').innerHTML = ACCROCHAGES.map(([k, l]) => `<label class="${reglagesCAD.osnap[k] ? 'on' : ''}"><input type="checkbox" data-os="${k}" ${reglagesCAD.osnap[k] ? 'checked' : ''}>${l}</label>`).join('')
    + `<span class="sep2"></span><label class="${reglagesCAD.ortho ? 'on' : ''}" title="F8, ou maintenir Maj"><input type="checkbox" data-ortho>Ortho</label>`
    + `<label class="${reglagesCAD.reperes ? 'on' : ''}" title="Repères d'alignement horizontaux et verticaux"><input type="checkbox" data-reperes>Repères</label>`
    + `<span class="sep2"></span><span class="note">Grille <select id="cad-grille" style="width:auto;padding:1px 4px">${[1, 5, 10, 50, 100].map((g) => `<option ${g === reglagesCAD.grille ? 'selected' : ''}>${g}</option>`).join('')}</select> mm</span>`;
  document.querySelectorAll('[data-os]').forEach((i) => (i.onchange = () => { reglagesCAD.osnap[i.dataset.os] = i.checked; sauverReglagesCAD(); barreOsnap(); }));
  $('[data-ortho]').onchange = (e) => { reglagesCAD.ortho = e.target.checked; sauverReglagesCAD(); barreOsnap(); };
  $('[data-reperes]').onchange = (e) => { reglagesCAD.reperes = e.target.checked; sauverReglagesCAD(); barreOsnap(); };
  $('#cad-grille').onchange = (e) => { reglagesCAD.grille = +e.target.value; sauverReglagesCAD(); };
}
// Meubles construits sur une courbe : vus en gris sous le dessin
function fondMeubles(k) {
  return projet.modules.filter((m) => m.source && m.decal && !m.sourceAbsente && !m.rotation).map((m) => {
    const dx = m.position[0] - m.decal[0], dz = m.position[2] - m.decal[1];
    return plat.panneaux.filter((p) => p.moduleId === m.id).sort((a, b) => a.monde[1] + a.tailleLocale[1] / 2 - b.monde[1] - b.tailleLocale[1] / 2).map((p) => {
      const [x, , z] = p.monde, [a, , b] = p.taille, cs = p.poly || [[[x - a / 2, z - b / 2], [x + a / 2, z - b / 2], [x + a / 2, z + b / 2], [x - a / 2, z + b / 2]]];
      return `<path data-meuble="${m.id}" d="${cs.map((c) => 'M' + c.map((q) => `${(q[0] - dx).toFixed(1)} ${(q[1] - dz).toFixed(1)}`).join(' L') + ' Z').join(' ')}" fill="${p.categorie === 'plan' ? '#e9dccb' : '#efedea'}" fill-opacity=".85" stroke="#8d877d" stroke-width="${0.7 * k}" pointer-events="none"/>`;
    }).join('');
  }).join('');
}
const meubleDe = (e) => e && projet.modules.find((m) => m.source === e.id && !m.sourceAbsente);
function majApercuCourbe() {
  const img = $('#mc-img'), m = img && projet.modules.find((x) => x.id === img.dataset.m);
  if (!m) return;
  img.src = vue.captureCadree([m.id])?.url || '';
  const g = plat.modules.find((x) => x.module === m).gen, l = lignes.filter((x) => x.moduleId === m.id);
  $('#mc-info').textContent = `${Math.round(g.encombrement.largeur)} × ${Math.round(g.encombrement.hauteur)} × ${Math.round(g.encombrement.profondeur)} mm · ${l.reduce((s, x) => s + x.qte, 0)} pièces · ${f2(l.reduce((s, x) => s + x.poids, 0), 1)} kg`;
  $('#mc-alerte').textContent = g.alerte || '';
}
function creerMeubleSurCourbe(e, typo, o = {}) {
  let m;
  if (typo === 'libre') {
    projet.compteur++;
    const face = o.orientation === 'face' || o.orientation === 'cote', cote = o.orientation === 'cote';
    // plan de l'esquisse et sens : à plat, le panneau monte (ou descend) depuis sa hauteur ; de face, il avance (ou recule) depuis sa profondeur ; de côté, vers la droite ou la gauche
    const ep = o.ep ?? 25, dec = o.decal ?? e.plan?.decal ?? 0, sens = o.sens ?? 1;
    m = { id: 'M' + projet.compteur, typo, surcharges: {}, position: cote ? [dec + (sens * ep) / 2, 0, 0] : [0, face ? 0 : dec + (sens > 0 ? 0 : -ep), face ? dec + (sens * ep) / 2 : 0], params: { ...TYPOLOGIES.libre.defauts, nom: face ? 'Panneau dessiné' : 'Plateau', orientation: cote ? 'cote' : face ? 'face' : 'plat', ep, materiau: o.materiau || (face ? 'agglo-blanc' : 'agglo-chene') } };
    projet.modules.push(m);
  } else m = ajouterModule(projet, typo);
  m.source = e.id;
  sel = { moduleId: m.id, pieceId: null };
  vue.cadre = false;
  recalculer(false);
  panneauDessin();
  cad.dessiner();
  return m;
}
function carteMeubleCourbe(e) {
  const c = document.createElement('div'), m = meubleDe(e);
  c.className = 'carte meuble-courbe';
  if (m) {
    c.innerHTML = `<h2>${m.id} · ${nomTypo(m)}</h2><img id="mc-img" data-m="${m.id}" alt="Aperçu du meuble"><div class="note" id="mc-info"></div><div class="note alerte-courbe" id="mc-alerte"></div>
      <div class="note" style="margin:4px 0 8px">Ce meuble suit la courbe : modifie-la (cotes, glisser, F10 pour ses points) et il se recalcule.</div>`;
    (m.typo === 'libre' ? SCHEMA_LIBRE : SCHEMAS[m.typo] || SCHEMA).forEach((g, i) => {
      const champs = g.champs.filter((x) => (!x.si || m.params[x.si]) && !(['largeur', 'profondeur'].includes(x.cle)));
      if (!champs.length) return;
      const d = document.createElement('details');
      d.className = 'groupe'; d.open = i < 2;
      d.innerHTML = `<summary>${g.groupe}</summary>`;
      champs.forEach((x) => d.appendChild(champ(m, x)));
      c.appendChild(d);
    });
    const b = document.createElement('div');
    b.className = 'ligne-btn';
    b.innerHTML = '<button class="btn btn-plein" id="mc-3d">Voir en 3D</button><button class="btn-mini" id="mc-sep" title="Le meuble reste tel quel et ne suit plus la courbe">Détacher</button><button class="btn-mini danger" id="mc-sup">✕ Supprimer le meuble</button>';
    c.appendChild(b);
    b.querySelector('#mc-3d').onclick = () => { sel = { moduleId: m.id, pieceId: null }; vue.cadre = false; changerOnglet('3d'); recalculer(true); };
    b.querySelector('#mc-sep').onclick = () => { delete m.source; recalculer(false); panneauDessin(); };
    b.querySelector('#mc-sup').onclick = () => { if (!confirm(`Supprimer ${m.id} ? La courbe reste.`)) return; supprimer(projet, m.id); sel = { moduleId: null, pieceId: null }; recalculer(false); panneauDessin(); };
    return c;
  }
  const types = e ? typesPourCourbe(e) : [];
  c.innerHTML = `<h2>En faire un meuble</h2>${types.length ? `<div class="champ"><label>Type de meuble</label><select id="mc-typo">${types.map((k) => `<option value="${k}">${k === 'libre' ? 'Plateau à cette forme' : TYPOLOGIES[k].nom}</option>`).join('')}</select></div>
    <button class="btn btn-plein" id="mc-go">Créer le meuble sur cette courbe</button><div class="note" style="margin-top:6px">La courbe est vue de dessus. Le meuble se recalcule quand tu la changes.</div>`
    : `<div class="note">${e ? 'Cette courbe est trop courte (300 mm minimum).' : 'Sélectionne une seule courbe (rond, arc, ligne, rectangle…) pour choisir un type de meuble.'}</div>`}`;
  if (types.length) c.querySelector('#mc-go').onclick = () => creerMeubleSurCourbe(e, c.querySelector('#mc-typo').value);
  return c;
}
const fmtL = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
// Trait → courbe à points de contrôle. Les meubles et répétitions qui suivaient le trait suivent la courbe.
function convertirTrait(e, tol, cible = null) {
  const r = ajusterBSpline(traitLisseCAD(e), { ferme: !!e.ferme, tol });
  cad.memoriser();
  const depuis = { trait: e.id, tol, ecart: Math.round(r.max * 100) / 100 };
  let c = cible;
  if (c) Object.assign(c, { pts: r.ctrl, ferme: !!e.ferme, depuis });
  else {
    c = cad.ajouter({ type: 'courbe', mode: 'ctrl', pts: r.ctrl, ferme: !!e.ferme, depuis, calque: e.calque, ...(e.plan ? { plan: { ...e.plan } } : {}) });
    for (const m of projet.modules) { if (m.source === e.id) m.source = c.id; if (m.reseau?.courbe === e.id) m.reseau.courbe = c.id; }
  }
  e.masque = true;
  cad.sel = [c.id]; cad.pointsActifs = true;
  cad.libelle = cible ? 'Courbe refaite depuis le trait' : 'Trait converti en courbe';
  cad.valider();
  aide(r.max > tol + 1e-6 ? `Courbe à ${r.ctrl.length} points (le maximum) : écart ${fmtL(r.max)} mm, au-dessus de la tolérance de ${fmtL(tol)} mm. Augmente le lissage du trait ou la tolérance, puis « Refaire depuis le trait ».`
    : `Courbe à ${r.ctrl.length} points de contrôle · écart maxi ${fmtL(r.max)} mm au trait lissé. Tire ses points pour la modifier.`);
}
function brancherTrait(e) {
  const tol = () => { const v = parseFloat($('#tr-tol')?.value); if (v > 0) { reglagesCAD.tolTrait = v; sauverReglagesCAD(); } return v > 0 ? v : 1; };
  const l = $('#tr-lissage');
  if (l) {
    l.oninput = () => { e.lissage = +l.value; $('#tr-lv').textContent = l.value; cad.dessiner(); apercuDirect(e); };
    l.onchange = () => { reglagesCAD.lissageTrait = +l.value; sauverReglagesCAD(); cad.libelle = 'Lissage du trait'; cad.valider(); };
  }
  if ($('#tr-ferme')) $('#tr-ferme').onchange = () => { cad.memoriser(); e.ferme = $('#tr-ferme').checked; cad.libelle = e.ferme ? 'Trait fermé' : 'Trait ouvert'; cad.valider(); };
  if ($('#tr-conv')) $('#tr-conv').onclick = () => convertirTrait(e, tol());
  const t = e?.depuis?.trait && cad.entite(e.depuis.trait);
  if ($('#tr-refaire')) { $('#tr-refaire').disabled = !t; $('#tr-refaire').onclick = () => t && convertirTrait(t, tol(), e); }
  if ($('#tr-voir')) { $('#tr-voir').disabled = !t; $('#tr-voir').onclick = () => { if (!t) return; t.masque = !t.masque; $('#tr-voir').textContent = t.masque ? 'Voir le trait' : 'Cacher le trait'; cad.valider(); }; }
}
function panneauDessin() {
  if (!cad) return;
  const sel = cad.selectionnees();
  const e = sel.length === 1 ? sel[0] : null;
  const num = (cle, label, v, pas = 1) => `<div><label>${label}</label><input type="number" step="${pas}" data-ep="${cle}" value="${Math.round(v * 100) / 100}"></div>`;
  let props = '';
  if (e?.type === 'ligne') {
    const L = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]), A = (Math.atan2(e.b[1] - e.a[1], e.b[0] - e.a[0]) * 180) / Math.PI;
    props = `<div class="trio" style="grid-template-columns:repeat(2,1fr)">${num('ax', 'Début X', e.a[0])}${num('ay', 'Début Y', e.a[1])}${num('long', 'Longueur', L)}${num('angle', 'Angle (°)', A, 0.5)}</div>`;
  } else if (e?.type === 'rect') props = `<div class="trio" style="grid-template-columns:repeat(2,1fr)">${num('x', 'X', e.x)}${num('y', 'Y', e.y)}${num('w', 'Largeur', e.w)}${num('h', 'Hauteur', e.h)}${num('rayon', 'Rayon des angles', e.rayon || 0)}</div>`;
  else if (e?.type === 'cercle') props = `<div class="trio" style="grid-template-columns:repeat(2,1fr)">${num('cx', 'Centre X', e.cx)}${num('cy', 'Centre Y', e.cy)}${num('d', 'Diamètre', e.r * 2)}${num('r', 'Rayon', e.r)}</div>`;
  else if (e?.type === 'texte') props = `<div class="trio">${num('x', 'X', e.x)}${num('y', 'Y', e.y)}${num('h', 'Hauteur', e.h)}</div><div class="note">« ${String(e.texte).replace(/</g, '&lt;')} » · double-clic pour changer le texte</div>`;
  else if (e?.type === 'arc') props = `<div class="trio">${num('acx', 'Centre X', e.c[0])}${num('acy', 'Centre Y', e.c[1])}${num('ar', 'Rayon', e.r)}</div><div class="note">Ouverture ${Math.round((Math.atan2(Math.sin(e.a1 - e.a0), Math.cos(e.a1 - e.a0)) * 180) / Math.PI)}° · déplace ses 3 poignées pour la modifier</div>`;
  else if (e?.type === 'trait') props = `<div class="note">Trait à main levée · ${e.pts.length} points bruts${e.pr ? ', avec la pression du stylet' : ''} · ${fmtL(longueurPolyligneCAD(traitLisseCAD(e), !!e.ferme))} mm</div>
    <div class="champ"><label>Lissage <b id="tr-lv">${e.lissage ?? 30}</b> %</label><input type="range" min="0" max="100" step="1" id="tr-lissage" value="${e.lissage ?? 30}" style="width:100%"></div>
    <label class="champ-case"><input type="checkbox" id="tr-ferme" ${e.ferme ? 'checked' : ''}> Trait fermé (relie la fin au début)</label>
    <div class="champ"><label>Tolérance de la courbe</label><div class="unite"><input type="number" id="tr-tol" step="0.1" min="0.1" value="${reglagesCAD.tolTrait}"><span>mm</span></div></div>
    <button class="btn btn-plein" id="tr-conv" style="width:100%">Convertir en courbe à points de contrôle</button>
    <div class="note" style="margin-top:6px">Le trait brut n’est jamais modifié : le lissage se règle à tout moment. La courbe créée reste à moins de la tolérance du trait lissé ; ses points se tirent ensuite (F10).</div>`;
  else if (e?.type === 'courbe' && e.depuis?.trait) props = `<div class="note">Courbe à ${e.pts.length} points de contrôle, issue du trait ${e.depuis.trait} · écart maxi ${fmtL(e.depuis.ecart)} mm (tolérance ${fmtL(e.depuis.tol)} mm)</div>
    <div class="champ"><label>Tolérance</label><div class="unite"><input type="number" id="tr-tol" step="0.1" min="0.1" value="${e.depuis.tol}"><span>mm</span></div></div>
    <div class="ligne-btn"><button class="btn" id="tr-refaire" title="Recalcule les points depuis le trait (les meubles qui suivent la courbe suivent)">Refaire depuis le trait</button><button class="btn-mini" id="tr-voir">Voir le trait</button></div>
    <div class="note">F10 : tirer les points de contrôle. Les meubles construits sur la courbe suivent en direct.</div>`;
  else if (e) props = `<div class="note">${{ poly: `Polyligne de ${e.pts?.length} sommets${e.ferme ? ', fermée' : ''}`, courbe: `Courbe ${e.mode === 'ctrl' ? 'à points de contrôle' : 'interpolée'} (${e.pts?.length} points)`, chemin: `Courbe jointe${e.ferme ? ', fermée' : ', ouverte'}`, region: `Contour fermé${e.contours?.length > 1 ? ` (${e.contours.length} contours)` : ''}` }[e.type] || e.type}${e.meta?.cintre ? `<br><b>Panneau cintré</b> : épaisseur ${e.meta.ep} mm, développé ${e.meta.developpe} mm` : ''}</div>`;
  const fermes = sel.filter((x) => contoursFermesCAD(x).length);
  const matOpts = matsChoisissables().map(([k, v]) => `<option value="${k}">${v.nom}</option>`).join('');
  $('#panneau-dessin').innerHTML = `
    <div class="carte"><h2>Sélection (${sel.length})</h2>${e ? '<div class="note">Double-clic sur la forme : ses cotes à côté de la souris.</div>' : ''}${props || '<div class="note">Clique un objet, ou trace une fenêtre (de gauche à droite : objets entièrement dedans ; de droite à gauche : objets touchés). Maj ou Ctrl pour ajouter.</div>'}</div>
    <div class="carte"><h2>Extruder en panneau</h2>
      <div class="champ"><label>Nom</label><input type="text" id="ex-nom" value="${sel.some((x) => x.meta?.cintre) ? 'Panneau cintré' : 'Panneau dessiné'}"></div>
      <div class="champ"><label>Le dessin est vu</label><select id="ex-or"><option value="face">de face (panneau debout)</option><option value="vertical" ${sel.some((x) => x.meta?.cintre) ? 'selected' : ''}>de dessus (extrusion en hauteur)</option><option value="plat">de dessus (panneau à plat)</option><option value="cote">de côté</option></select></div>
      <div class="champ"><label id="ex-ep-lab">Épaisseur / hauteur</label><div class="unite"><input type="number" id="ex-ep" value="${sel.some((x) => x.meta?.cintre) ? 1100 : 21}"><span>mm</span></div></div>
      <div class="champ"><label>Matériau</label><select id="ex-mat">${matOpts}</select></div>
      <button class="btn" id="ex-surf" style="margin-bottom:6px;width:100%" title="Survole : la surface s’allume en orange, même entre un contour et son décalage. Clique, puis Entrée (SU)">◧ Choisir des surfaces entre les traits</button>
      <button class="btn btn-plein" id="ex-go" ${fermes.length ? '' : 'disabled'}>Extruder la sélection</button>
      <div class="note" style="margin-top:6px">Sélectionne des contours fermés (un contour dans un autre = un trou).</div>
    </div>
    <div class="carte"><h2>Souris et clavier</h2><div class="note" style="line-height:1.6">Stylet : <b>ML</b> (main levée), bouton bas = clic droit · <a href="tests/stylet.html" target="_blank">tester le stylet</a><br>
    Fenêtre vers la droite : ce qui est dedans. Vers la gauche : ce qu’elle touche. Maj ajoute, Ctrl enlève.<br>Clic droit = Entrée · Maj ou F8 = ortho · F10 = points de contrôle<br><b>600</b> longueur · <b>600,400</b> cotes ou point · <b>@dx,dy</b> relatif · <b>@800&lt;45</b> longueur et angle · <b>&lt;45</b> bloque l’angle</div></div>`;
  $('#panneau-dessin').firstElementChild.after(carteMeubleCourbe(e));
  $('#panneau-dessin').firstElementChild.after(carteCalquesEsquisse());
  // contraintes de la forme sélectionnée : lisibles, décalage modifiable, suppression
  const cs = e ? cad.contraintesDe(e.id) : [];
  if (cs.length) {
    const d = document.createElement('div');
    d.className = 'carte contraintes';
    d.innerHTML = `<h2>Contraintes (${cs.length})</h2>` + cs.map((c, i) => `<div class="contrainte">${c.cible === e.id ? `<b>${SENS_ALIGN[c.sens]}</b> sur ${c.ref}` : `${c.cible} est <b>${SENS_ALIGN[c.sens]}</b> sur cette forme`}
      ${c.sens !== 'C' ? `<span class="unite"><input type="number" step="1" data-ct="${i}" value="${c.decal || 0}"><span>mm</span></span>` : ''}<button class="btn-mini danger" data-ctx="${i}" title="Retirer cette contrainte">✕</button></div>`).join('')
      + '<div class="note">Les formes contraintes suivent leur référence quand elle bouge. Retire la contrainte pour les déplacer librement sur cet axe.</div>';
    d.querySelectorAll('[data-ct]').forEach((x) => (x.onchange = () => { const v = parseFloat(x.value); if (isNaN(v)) return; cs[+x.dataset.ct].decal = v; cad.libelle = 'Décalage modifié'; cad.valider(); }));
    d.querySelectorAll('[data-ctx]').forEach((x) => (x.onclick = () => cad.retirerContrainte(cs[+x.dataset.ctx])));
    $('#panneau-dessin').firstElementChild.after(d);
  }
  majApercuCourbe();
  brancherTrait(e);
  document.querySelectorAll('[data-ep]').forEach((i) => (i.onchange = () => {
    const v = parseFloat(i.value); if (isNaN(v)) return;
    cad.memoriser();
    cad.libelle = 'Cotes modifiées';
    const k = i.dataset.ep;
    if (e.type === 'ligne') {
      if (k === 'ax' || k === 'ay') { const d = [e.b[0] - e.a[0], e.b[1] - e.a[1]]; e.a = k === 'ax' ? [v, e.a[1]] : [e.a[0], v]; e.b = [e.a[0] + d[0], e.a[1] + d[1]]; }
      else { const L = k === 'long' ? v : Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]); const A = k === 'angle' ? (v * Math.PI) / 180 : Math.atan2(e.b[1] - e.a[1], e.b[0] - e.a[0]); e.b = [e.a[0] + L * Math.cos(A), e.a[1] + L * Math.sin(A)]; }
    } else if (e.type === 'arc') { if (k === 'acx') e.c = [v, e.c[1]]; if (k === 'acy') e.c = [e.c[0], v]; if (k === 'ar') e.r = Math.max(0.1, v); }
    else if ((k === 'w' || k === 'h' || k === 'r' || k === 'd') && v <= 0) return;
    else if (k === 'd') e.r = v / 2;
    else e[k] = v;
    cad.valider();
  }));
  const majLab = () => ($('#ex-ep-lab').textContent = $('#ex-or').value === 'vertical' ? 'Hauteur d’extrusion' : 'Épaisseur');
  $('#ex-or').onchange = majLab; majLab();
  $('#ex-surf').onclick = () => cad.lancer('surface');
  $('#ex-go').onclick = () => {
    const fermes = cad.selectionnees().filter((x) => contoursFermesCAD(x).length);
    if (!fermes.length) return;
    // formes séparées : une pièce chacune ; formes qui se touchent ou se chevauchent : une seule pièce
    const C = globalThis.ClipperLib, K = 1000;
    let groupes = [fermes];
    if (C && fermes.length > 1) {
      const vers = (l) => l.map((c) => c.map(([x, y]) => ({ X: Math.round(x * K), Y: Math.round(y * K) })));
      const c = new C.Clipper(), arbre = new C.PolyTree();
      for (const e of fermes) c.AddPaths(vers(contoursPourExtrusionCAD([e])), C.PolyType.ptSubject, true);
      c.Execute(C.ClipType.ctUnion, arbre, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
      const iles = [], parcourir = (n) => { for (const ext of n.Childs()) { iles.push(ext.Contour()); for (const t of ext.Childs()) parcourir(t); } };
      parcourir(arbre);
      groupes = iles.map((ile) => fermes.filter((e) => { const p = contoursPourExtrusionCAD([e])[0]?.[0]; return p && C.Clipper.PointInPolygon({ X: Math.round(p[0] * K), Y: Math.round(p[1] * K) }, ile) !== 0; })).filter((g) => g.length);
      // une forme dans le trou d'une autre (ex. rond dans un cadre) : elle reste avec le cadre
      if (!groupes.length) groupes = [fermes];
    }
    const tous = contoursPourExtrusionCAD(fermes).flat(), X0 = Math.min(...tous.map((p) => p[0])), Y0 = Math.min(...tous.map((p) => p[1]));
    const or = $('#ex-or').value, valeur = parseFloat($('#ex-ep').value) || 21;
    const droite = projet.modules.length ? Math.max(...projet.modules.map((x) => x.position[0] + (x.params.largeur || 0) / 2)) : 0;
    const crees = [];
    for (const g of groupes) {
      const cs = contoursPourExtrusionCAD(g);
      const pts = cs.flat();
      const x0 = Math.min(...pts.map((p) => p[0])), y0 = Math.min(...pts.map((p) => p[1]));
      const L = Math.round(Math.max(...pts.map((p) => p[0])) - x0), H = Math.round(Math.max(...pts.map((p) => p[1])) - y0);
      const contours = cs.map((c) => c.map(([x, y]) => [Math.round((x - x0) * 10) / 10, Math.round((y - y0) * 10) / 10]));
      const cintre = g.length === 1 && g[0].meta?.cintre ? { developpe: g[0].meta.developpe, ep: g[0].meta.ep } : null;
      projet.compteur++;
      const m = { id: 'M' + projet.compteur, typo: 'libre', surcharges: {}, position: [0, 0, 0],
        params: { ...TYPOLOGIES.libre.defauts, nom: $('#ex-nom').value || 'Panneau dessiné', ep: valeur, materiau: $('#ex-mat').value, orientation: or === 'vertical' ? 'plat' : or, vertical: or === 'vertical', cintre, contours, L, H } };
      // les pièces gardent leur place les unes par rapport aux autres
      const dx = x0 - X0, dy = y0 - Y0;
      m.position = [droite + 100 + dx + L / 2, or === 'face' || or === 'cote' ? dy : 0, or === 'face' || or === 'cote' ? 300 : -(dy + H / 2) + 50 + (Math.max(...tous.map((p) => p[1])) - Y0)];
      projet.modules.push(m); crees.push(m);
    }
    recalculer(false);
    $('#cad-invite').textContent = crees.length > 1 ? `${crees.length} pièces créées (${crees.map((m) => m.id).join(', ')}), une par surface : ouvre l’onglet Modèle 3D pour les voir.` : `${crees[0].id} « ${crees[0].params.nom} » créé : ouvre l’onglet Modèle 3D pour le voir et le placer.`;
  };
}

// ---------- Cotes au double-clic (comme Rhino / Fusion) : une petite fenêtre à côté de la souris, Entrée applique
const ech = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
function fermerPopup() { $('#popup-cotes')?.remove(); }
function popupCotes(x, y, titre, champs, appliquer, extra) {
  fermerPopup();
  const d = document.createElement('div');
  d.className = 'popup-cotes'; d.id = 'popup-cotes';
  d.innerHTML = `<div class="tete"><b>${titre}</b><button class="btn-mini" data-x title="Échap">✕</button></div>`
    + champs.map((c, i) => `<label><span>${c.label}</span>${c.options ? `<select data-i="${i}">${c.options.map(([v, t]) => `<option value="${ech(v)}" ${v === c.valeur ? 'selected' : ''}>${ech(t)}</option>`).join('')}</select>`
      : `<input data-i="${i}" ${c.texte ? 'type="text"' : 'type="number" step="any"'} value="${c.texte ? ech(c.valeur) : Math.round(c.valeur * 100) / 100}">`}${c.unite ? `<i>${c.unite}</i>` : '<i></i>'}</label>`).join('')
    + `<div class="ligne-btn"><button class="btn btn-plein" data-ok>OK · Entrée</button>${extra ? `<button class="btn-mini" data-extra>${extra.label}</button>` : ''}</div>`;
  document.body.appendChild(d);
  const r = d.getBoundingClientRect();
  Object.assign(d.style, { left: Math.max(8, Math.min(x + 14, innerWidth - r.width - 8)) + 'px', top: Math.max(8, Math.min(y + 14, innerHeight - r.height - 8)) + 'px' });
  const lire = () => champs.map((c, i) => { const el = d.querySelector(`[data-i="${i}"]`); return c.texte || c.options ? el.value : parseFloat(String(el.value).replace(',', '.')); });
  const valider = () => { const v = lire(); fermerPopup(); window.removeEventListener('pointerdown', dehors, true); appliquer(v); };
  const dehors = (ev) => { if (!d.isConnected) return window.removeEventListener('pointerdown', dehors, true); if (!d.contains(ev.target)) { fermerPopup(); window.removeEventListener('pointerdown', dehors, true); } };
  setTimeout(() => window.addEventListener('pointerdown', dehors, true), 0);
  d.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Enter') { ev.preventDefault(); valider(); }
    if (ev.key === 'Escape') { ev.preventDefault(); fermerPopup(); }
  });
  d.querySelector('[data-x]').onclick = fermerPopup;
  d.querySelector('[data-ok]').onclick = valider;
  if (extra) d.querySelector('[data-extra]').onclick = () => { fermerPopup(); extra.action(); };
  const premier = d.querySelector('[data-i]');
  premier?.focus(); premier?.select?.();
  return d;
}
const NOMS_FORMES = { ligne: 'Ligne', poly: 'Polyligne', rect: 'Rectangle', cercle: 'Rond', arc: 'Arc', courbe: 'Courbe', chemin: 'Courbe jointe', region: 'Contour', texte: 'Texte' };
// champs modifiables d'une forme du Dessin, et la fonction qui les applique (null = valeur gardée)
function champsEntite(e) {
  const ok = (v, ancien) => (Number.isFinite(v) ? v : ancien), DEGR = Math.PI / 180;
  const mm = (label, valeur) => ({ label, valeur, unite: 'mm' });
  if (e.type === 'cercle') return { champs: [mm('Diamètre', 2 * e.r), mm('Centre X', e.cx), mm('Centre Y', e.cy)], f: ([d, cx, cy]) => { if (!(d > 0)) return 'Le diamètre doit être plus grand que 0'; Object.assign(e, { r: d / 2, cx: ok(cx, e.cx), cy: ok(cy, e.cy) }); } };
  if (e.type === 'rect') return { champs: [mm('Largeur', e.w), mm('Hauteur', e.h), mm('Rayon des angles', e.rayon || 0), mm('X (coin bas gauche)', e.x), mm('Y (coin bas gauche)', e.y)],
    f: ([w, h, r, x, y]) => { if (!(w > 0 && h > 0)) return 'Largeur et hauteur doivent être plus grandes que 0'; Object.assign(e, { w, h, x: ok(x, e.x), y: ok(y, e.y) }); if (r > 0) e.rayon = Math.min(r, w / 2, h / 2); else delete e.rayon; } };
  if (e.type === 'ligne') {
    const L = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]), A = Math.atan2(e.b[1] - e.a[1], e.b[0] - e.a[0]) / DEGR;
    return { champs: [mm('Longueur', L), { label: 'Angle', valeur: A, unite: '°' }, mm('Début X', e.a[0]), mm('Début Y', e.a[1])],
      f: ([l, a, x, y]) => { if (!(l > 0)) return 'La longueur doit être plus grande que 0'; const an = ok(a, A) * DEGR; e.a = [ok(x, e.a[0]), ok(y, e.a[1])]; e.b = [e.a[0] + l * Math.cos(an), e.a[1] + l * Math.sin(an)]; } };
  }
  if (e.type === 'arc') {
    const o = balayageCAD(e) / DEGR;
    return { champs: [mm('Rayon', e.r), { label: 'Ouverture', valeur: o, unite: '°' }, mm('Centre X', e.c[0]), mm('Centre Y', e.c[1])],
      f: ([r, ouv, x, y]) => { if (!(r > 0) || !(ouv > 0 && ouv < 360)) return 'Rayon > 0 et ouverture entre 0 et 360°'; Object.assign(e, { r, c: [ok(x, e.c[0]), ok(y, e.c[1])], a1: normAngleCAD(e.a0 + ouv * DEGR) }); } };
  }
  if (e.type === 'texte') return { champs: [{ label: 'Texte', valeur: e.texte, texte: true }, mm('Hauteur des lettres', e.h), { label: 'Angle', valeur: e.angle || 0, unite: '°' }, mm('X', e.x), mm('Y', e.y)],
    f: ([t, h, a, x, y]) => { if (!t.trim()) return 'Le texte est vide'; if (!(h > 0)) return 'La hauteur doit être plus grande que 0'; Object.assign(e, { texte: t, h, angle: ok(a, e.angle || 0), x: ok(x, e.x), y: ok(y, e.y) }); } };
  // polyligne, courbe, contour : on règle la boîte (largeur × hauteur), le coin bas gauche reste en place
  const b = boiteCAD(e), W = b.x1 - b.x0, H = b.y1 - b.y0;
  return { champs: [mm('Largeur', W), mm('Hauteur', H), mm('X (coin bas gauche)', b.x0), mm('Y (coin bas gauche)', b.y0)],
    f: ([w, h, x, y]) => {
      const sx = W > 1e-9 && w > 0 ? w / W : 1, sy = H > 1e-9 && h > 0 ? h / H : 1, X = ok(x, b.x0), Y = ok(y, b.y0);
      cad.remplacer(e, transformerCAD(e, (q) => [X + (q[0] - b.x0) * sx, Y + (q[1] - b.y0) * sy]));
    } };
}
function editerEntite(e, x, y, plus = null) {
  initCAD();
  const { champs, f } = champsEntite(e);
  Calques.preparer(projet.esquisse);
  const cals = projet.esquisse.calques.map((c) => [c.id, c.nom]);
  champs.push({ label: 'Calque', options: cals, valeur: e.calque });
  if (plus) champs.push(...plus.champs);
  popupCotes(x, y, `${NOMS_FORMES[e.type] || e.type} ${e.id}`, champs, (v) => {
    const extra = plus ? v.splice(v.length - plus.champs.length) : [];
    const cal = v.pop(), err = f(v);
    if (err) return aide(err);
    e.calque = cal;
    plus?.f(extra);
    cad.libelle = `Cotes ${e.id}`;
    cad.valider();
    majEsquisse3D();
    if (onglet === '3d') afficherInspecteur();
  });
}
// double-clic sur un meuble en 3D : ses dimensions ; un panneau dessiné : les cotes de son esquisse + l'épaisseur
function editerMeuble(s, x, y) {
  const id = s.moduleId?.split('.')[0], m = projet.modules.find((q) => q.id === id);
  if (!m) return;
  if (sel.moduleId !== id) choisir({ moduleId: id, pieceId: null });
  const pieceSeule = { label: 'Pièce seule', action: () => choisir({ moduleId: id, pieceId: s.pieceId }) };
  const esq = m.typo === 'libre' && m.source && projet.esquisse.entites.find((q) => q.id === m.source);
  if (esq) return editerEntite(esq, x, y, { champs: [{ label: 'Épaisseur', valeur: m.params.ep, unite: 'mm' }], f: ([ep]) => { if (ep > 0) m.params.ep = ep; } });
  const schema = (m.typo === 'libre' ? SCHEMA_LIBRE : SCHEMAS[m.typo] || SCHEMA).flatMap((g) => g.champs);
  const cles = ['largeur', 'hauteur', 'profondeur', 'ep'].map((k) => schema.find((c) => c.cle === k && m.params[k] !== undefined)).filter(Boolean);
  if (!cles.length) return choisir({ moduleId: id, pieceId: s.pieceId });
  popupCotes(x, y, `${m.id} · ${nomTypo(m)}`, cles.map((c) => ({ label: c.label, valeur: m.params[c.cle], unite: 'mm' })), (v) => {
    cles.forEach((c, i) => { if (Number.isFinite(v[i])) m.params[c.cle] = Math.max(c.min ?? 1, Math.min(c.max ?? 1e6, v[i])); });
    histoire.nom = `Cotes ${m.id}`;
    recalculer(true);
  }, pieceSeule);
}

// ---------- Calques des esquisses : arborescence, couleur, affichés / cachés, verrouillés, calque actif
function apresCalques(nom) { cad.libelle = nom; cad.valider(); majEsquisse3D(); if (onglet === '3d') afficherInspecteur(); else panneauDessin(); }
function carteCalquesEsquisse() {
  initCAD();
  Calques.preparer(projet.esquisse);
  const c = document.createElement('div');
  c.className = 'carte';
  c.innerHTML = '<h2>Calques</h2>';
  c.appendChild(listeCalques());
  return c;
}

// ---------- Storyboard de montage (onglet)
let imagesMontage = [];
function proposerEtapes() {
  const mt = projet.montage;
  if (mt.mode === 'pose') mt.etapes = etapesPose(plat);
  else {
    const mp = plat.modules.find(({ module }) => module.id === mt.moduleId) || plat.modules.find(({ module }) => module.typo !== 'libre');
    if (!mp) { mt.etapes = []; return; }
    mt.moduleId = mp.module.id;
    mt.etapes = etapesAssemblage(mp.module, mp.gen);
  }
  imagesMontage = [];
  sauver();
}
function imageEtape(i) {
  const mt = projet.montage;
  const etat = { mc: new Set(vue.modulesCaches), ma: new Set(vue.masques), sel: vue.sel, q: vue.visibles.quincaillerie, c: vue.visibles.cotes,
    cam: vue.camera.position.clone(), cib: vue.controls.target.clone(), ecl: vue.eclate };
  vue.visibles.cotes = false; vue.eclate = 0;
  let cadre = boite;
  if (mt.mode === 'pose') {
    const montres = new Set(mt.etapes.slice(0, i + 1).flatMap((e) => e.modules || []));
    vue.modulesCaches = new Set(projet.modules.map((m) => m.id).filter((id) => !montres.has(id)));
    vue.masques = new Set();
    vue.sel = { moduleId: (mt.etapes[i].modules || [])[0] || null, pieceId: null };
  } else {
    const mp = plat.modules.find(({ module }) => module.id === mt.moduleId);
    vue.modulesCaches = new Set(projet.modules.map((m) => m.id).filter((id) => id !== mt.moduleId));
    const montrees = new Set(mt.etapes.slice(0, i + 1).flatMap((e) => e.pieces || []));
    const apercu = mt.etapes[i].apercu;
    vue.masques = apercu ? new Set() : new Set(mp.gen.panneaux.filter((p) => !montrees.has(p.id)).map((p) => `${mt.moduleId}/${p.id}`));
    vue.visibles.quincaillerie = apercu || mt.etapes.slice(0, i + 1).some((e) => e.quinc);
    if (apercu) vue.eclate = 0.7;
    vue.sel = { moduleId: mt.moduleId, pieceId: (mt.etapes[i].pieces || [])[0] || null };
    cadre = boiteModule(mp.module, mp.gen);
  }
  vue.appliquer();
  vue.selectionner(vue.sel);
  vue.cadreSel.visible = mt.mode === 'pose' && !!vue.sel.moduleId;
  vue.pointDeVue('troisquarts', cadre);
  vue.controls.update();
  const url = vue.capture(900, 600);
  // restauration de la vue de travail
  vue.modulesCaches = etat.mc; vue.masques = etat.ma; vue.visibles.quincaillerie = etat.q; vue.visibles.cotes = etat.c; vue.eclate = etat.ecl;
  vue.camera.position.copy(etat.cam); vue.controls.target.copy(etat.cib);
  vue.appliquer(); vue.selectionner(etat.sel);
  return url;
}
function afficherMontage() {
  const mt = projet.montage;
  if (!mt.etapes.length) proposerEtapes();
  // éléments que l'on peut affecter aux étapes : meubles (pose) ou pièces du meuble (assemblage)
  function elementsMontage() {
    if (mt.mode === 'pose') return projet.modules.map((m) => [m.id, `${m.id} ${nomTypo(m)}`]);
    const mp = plat.modules.find(({ module }) => module.id === mt.moduleId);
    return mp ? mp.gen.panneaux.map((p) => [p.id, p.nom]) : [];
  }
  $('#montage-page').innerHTML = `
    <div class="fiche-entete"><div><div class="note">${projet.cartouche.projet} · ${mt.etapes.length} étapes</div><h1>Storyboard de montage</h1></div>
      <div class="fiche-filtres">
        <div class="segment" id="mt-mode"><button data-v="pose" class="${mt.mode === 'pose' ? 'actif' : ''}">Pose du projet</button><button data-v="assemblage" class="${mt.mode === 'assemblage' ? 'actif' : ''}">Assemblage d’un meuble</button></div>
        ${mt.mode === 'assemblage' ? `<select id="mt-mod">${projet.modules.filter((m) => m.typo !== 'libre').map((m) => `<option value="${m.id}" ${mt.moduleId === m.id ? 'selected' : ''}>${m.id} · ${nomTypo(m)}</option>`).join('')}</select>` : ''}
        <button class="btn" id="mt-vide" title="Construire la notice soi-même, étape par étape">Notice vide</button>
        <button class="btn" id="mt-prop">Proposer les étapes</button>
        <button class="btn" id="mt-img">Générer les images</button>
        <button class="btn btn-plein" id="mt-pdf">Imprimer / PDF</button>
      </div></div>
    ${mt.etapes.map((e, i) => `<div class="etape">
      <div class="img">${imagesMontage[i] ? `<img src="${imagesMontage[i]}" alt="Étape ${i + 1}">` : 'Image à générer'}</div>
      <div><div class="num">ÉTAPE ${i + 1} / ${mt.etapes.length}</div>
        <input type="text" data-t="${i}" value="${e.titre.replace(/"/g, '&quot;')}">
        <textarea data-x="${i}">${e.texte}</textarea>
        <div class="pastilles">${elementsMontage().map(([id, nom]) => `<label class="calque" style="padding:1px 6px;border:1px solid var(--ligne);border-radius:12px;font-size:11.5px;cursor:pointer;${(e.modules || e.pieces || []).includes(id) ? 'background:var(--accent-doux);border-color:#e6c9b2' : ''}"><input type="checkbox" data-el="${i}" value="${id}" ${(e.modules || e.pieces || []).includes(id) ? 'checked' : ''} style="accent-color:var(--accent)"> ${nom}</label>`).join('')}</div>
        <div class="note" style="margin-top:4px">Coche ce qui est posé à cette étape : l’image se met à jour.</div></div>
      <div class="outils"><button class="btn-mini" data-h="${i}" title="Monter">↑</button><button class="btn-mini" data-b="${i}" title="Descendre">↓</button><button class="btn-mini danger" data-s="${i}" title="Supprimer">✕</button></div>
    </div>`).join('')}
    <div class="ligne-btn"><button class="btn-mini" id="mt-ajout">+ Ajouter une étape (meuble sélectionné dans la 3D)</button></div>`;
  document.querySelectorAll('#mt-mode button').forEach((b) => (b.onclick = () => { mt.mode = b.dataset.v; mt.etapes = []; afficherMontage(); }));
  $('#mt-mod')?.addEventListener('change', (e) => { mt.moduleId = e.target.value; proposerEtapes(); afficherMontage(); });
  $('#mt-prop').onclick = () => { proposerEtapes(); afficherMontage(); };
  $('#mt-vide').onclick = () => { if (!confirm('Repartir d’une notice vide ?')) return; mt.etapes = [{ titre: 'Étape 1', [mt.mode === 'pose' ? 'modules' : 'pieces']: [], texte: '' }]; imagesMontage = []; sauver(); afficherMontage(); };
  document.querySelectorAll('[data-el]').forEach((c) => (c.onchange = () => {
    const i = +c.dataset.el, e = mt.etapes[i], cle = mt.mode === 'pose' ? 'modules' : 'pieces';
    const l = new Set(e[cle] || []);
    if (c.checked) l.add(c.value); else l.delete(c.value);
    e[cle] = elementsMontage().map(([id]) => id).filter((id) => l.has(id));
    sauver();
    imagesMontage[i] = imageEtape(i);
    afficherMontage();
  }));
  $('#mt-img').onclick = () => { imagesMontage = mt.etapes.map((_, i) => imageEtape(i)); afficherMontage(); };
  $('#mt-pdf').onclick = () => imprimerMontage();
  document.querySelectorAll('[data-t]').forEach((i) => (i.oninput = () => { mt.etapes[+i.dataset.t].titre = i.value; sauver(); }));
  document.querySelectorAll('[data-x]').forEach((i) => (i.oninput = () => { mt.etapes[+i.dataset.x].texte = i.value; sauver(); }));
  const echanger = (a, b) => { if (b < 0 || b >= mt.etapes.length) return; [mt.etapes[a], mt.etapes[b]] = [mt.etapes[b], mt.etapes[a]]; [imagesMontage[a], imagesMontage[b]] = [imagesMontage[b], imagesMontage[a]]; sauver(); afficherMontage(); };
  document.querySelectorAll('[data-h]').forEach((b) => (b.onclick = () => echanger(+b.dataset.h, +b.dataset.h - 1)));
  document.querySelectorAll('[data-b]').forEach((b) => (b.onclick = () => echanger(+b.dataset.b, +b.dataset.b + 1)));
  document.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => { mt.etapes.splice(+b.dataset.s, 1); imagesMontage.splice(+b.dataset.s, 1); sauver(); afficherMontage(); }));
  $('#mt-ajout').onclick = () => {
    mt.etapes.push(mt.mode === 'pose' ? { titre: 'Nouvelle étape', modules: sel.moduleId ? [sel.moduleId] : [], texte: '' } : { titre: 'Nouvelle étape', pieces: sel.pieceId ? [sel.pieceId] : [], texte: '' });
    sauver(); afficherMontage();
  };
}
function imprimerMontage() {
  const mt = projet.montage;
  if (imagesMontage.length !== mt.etapes.length || imagesMontage.some((x) => !x)) imagesMontage = mt.etapes.map((_, i) => imageEtape(i));
  const titre = mt.mode === 'pose' ? 'Notice de pose' : `Notice d’assemblage — ${mt.moduleId}`;
  const pages = [];
  for (let i = 0; i < mt.etapes.length; i += 2) pages.push(mt.etapes.slice(i, i + 2).map((e, j) => [e, i + j]));
  $('#style-page').textContent = '@page { size: A4 landscape; margin: 12mm }';
  $('#impression').innerHTML = `<div style="font-family:Inter,Arial,sans-serif;color:#24221f">${pages.map((p, n) => `<div style="page-break-after:always;height:180mm;display:flex;flex-direction:column">
    <div style="display:flex;justify-content:space-between;align-items:baseline;border-bottom:2px solid #24221f;padding-bottom:4px;margin-bottom:8px">
      <div style="font-size:16pt;font-weight:700">${titre}</div><div style="font-size:9pt">${projet.cartouche.projet} · ${projet.cartouche.client || ''} · page ${n + 1}/${pages.length} · <span style="font-family:Caveat,cursive;font-size:13pt">${projet.cartouche.signature || ''}</span></div></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10mm;flex:1">${p.map(([e, i]) => `<div>
      <img src="${imagesMontage[i]}" style="width:100%;border:1px solid #d8d4cd;border-radius:3mm">
      <div style="font-size:10pt;color:#b5652d;font-weight:700;margin-top:3mm">ÉTAPE ${i + 1}</div>
      <div style="font-size:13pt;font-weight:700;margin:1mm 0 2mm">${e.titre}</div>
      <div style="font-size:10.5pt;line-height:1.45">${e.texte}</div></div>`).join('')}</div></div>`).join('')}</div>`;
  afficherMontage();
  setTimeout(() => window.print(), 150);
}

// ---------- Modèles 3D officiels de quincaillerie
let infosModeles = {};
vue.modeles = new Map();
async function chargerModeles() {
  infosModeles = await listerModeles();
  vue.modeles = new Map();
  for (const [id, e] of Object.entries(infosModeles)) {
    try { vue.modeles.set(id, await preparerModele(e)); } catch (err) { console.warn(id, err); e.erreur = err.message; }
  }
  recalculer(false);
}
function sectionQuincaillerie() {
  const familles = { charniere: 'Charnières', assemblage: 'Assemblages', poignee: 'Poignées', pied: 'Pieds', fixation: 'Fixations murales' };
  const sel = (id, i, v) => `<select data-mrot="${id}" data-i="${i}" style="width:62px">${[0, 90, 180, 270].map((d) => `<option ${d === v ? 'selected' : ''}>${d}</option>`).join('')}</select>`;
  return `<div class="groupe-mat"><h3><span>Quincaillerie — modèles 3D officiels</span><small>STEP · GLB · OBJ · STL</small></h3>
    <table class="fiche edit"><thead><tr><th>Famille</th><th>Article</th><th>Modèle 3D</th><th>Unité</th><th>Rotation X / Y / Z (°)</th><th>Décalage X / Y / Z (mm)</th><th></th></tr></thead><tbody>
    ${Object.entries(familles).flatMap(([fam, nomFam]) => CATALOGUE[fam].filter((a) => a.forme !== 'aucune').map((a) => {
      const e = infosModeles[a.id];
      const r = { ...REGLAGES_MODELE, ...(e?.reglages || {}) };
      return `<tr><td>${nomFam}</td><td>${a.marque && a.marque !== '—' ? a.marque + ' ' : ''}${a.nom}${a.ref ? `<div class="us">réf. ${a.ref}</div>` : ''}</td>
        <td>${e ? `<span class="badge">${e.nom}</span>${e.erreur ? `<div class="us" style="color:#b33">${e.erreur}</div>` : ''}` : '<span class="us">dessin simplifié</span>'}</td>
        <td>${e ? `<select data-munit="${a.id}" style="width:64px">${['mm', 'cm', 'm', 'in'].map((u) => `<option ${u === r.unite ? 'selected' : ''}>${u}</option>`).join('')}</select>` : ''}</td>
        <td>${e ? [0, 1, 2].map((i) => sel(a.id, i, r.rot[i])).join(' ') : ''}</td>
        <td>${e ? [0, 1, 2].map((i) => `<input type="number" data-mdec="${a.id}" data-i="${i}" value="${r.decal[i]}" style="width:64px">`).join(' ') : ''}</td>
        <td style="white-space:nowrap"><button class="btn-mini" data-mimp="${a.id}">Importer…</button>${e ? ` <button class="btn-mini danger" data-msup="${a.id}">✕</button>` : ''}</td></tr>`;
    })).join('')}
    </tbody></table>
    <div class="note" style="padding:10px 14px">Télécharge le fichier CAO sur le site du fabricant (par exemple le <a href="https://www.blum.com/productconfigurator" target="_blank" rel="noopener">configurateur Blum</a>), puis « Importer… ». Le modèle remplace le dessin simplifié partout où l’article est utilisé. Point de référence : charnière = centre du boîtier Ø35 sur la face arrière de la porte ; poignée = milieu, sur la face avant de la porte ; pied = centre au sol ; assemblage = centre du joint. Règle rotation et décalage en regardant la 3D. Les fichiers restent dans ce navigateur.</div>
    <input type="file" id="mod-fichier" accept=".step,.stp,.glb,.gltf,.obj,.stl" hidden></div>`;
}
let articleImport = null;
function brancherQuincaillerie() {
  document.querySelectorAll('[data-mimp]').forEach((b) => (b.onclick = () => { articleImport = b.dataset.mimp; $('#mod-fichier').click(); }));
  $('#mod-fichier').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f || !articleImport) return;
    const ext = f.name.split('.').pop().toLowerCase();
    await enregistrerModele(articleImport, { nom: f.name, ext, buffer: await f.arrayBuffer(), reglages: { ...REGLAGES_MODELE, unite: ext === 'glb' || ext === 'gltf' ? 'm' : 'mm' } });
    await chargerModeles(); afficherMateriaux();
  };
  const maj = async (id, fn) => { const e = infosModeles[id]; e.reglages = { ...REGLAGES_MODELE, ...(e.reglages || {}) }; fn(e.reglages); await enregistrerModele(id, e); await chargerModeles(); afficherMateriaux(); };
  document.querySelectorAll('[data-munit]').forEach((s) => (s.onchange = () => maj(s.dataset.munit, (r) => (r.unite = s.value))));
  document.querySelectorAll('[data-mrot]').forEach((s) => (s.onchange = () => maj(s.dataset.mrot, (r) => { r.rot = [...r.rot]; r.rot[+s.dataset.i] = +s.value; })));
  document.querySelectorAll('[data-mdec]').forEach((s) => (s.onchange = () => maj(s.dataset.mdec, (r) => { r.decal = [...r.decal]; r.decal[+s.dataset.i] = parseFloat(s.value) || 0; })));
  document.querySelectorAll('[data-msup]').forEach((b) => (b.onclick = async () => { await supprimerModele(b.dataset.msup); await chargerModeles(); afficherMateriaux(); }));
}

// ---------- Réglages du poste (comme les Options de Rhino) + setups enregistrables
const CLE_TRAITS = 'atelier-traits', CLE_3D = 'atelier-reglages-3d', CLE_SETUPS = 'atelier-setups';
const TRAITS_ORIGINE = { ...TRAITS };
const reglages3D = { navigation: 'rhino', pasRotation: 15, pasDeplacement: 10 };
try { Object.assign(TRAITS, JSON.parse(localStorage.getItem(CLE_TRAITS) || '{}')); } catch {}
try { Object.assign(reglages3D, JSON.parse(localStorage.getItem(CLE_3D) || '{}')); } catch {}
function appliquerReglages3D() {
  vue.setNavigation(reglages3D.navigation);
  vue.pasRotation = reglages3D.pasRotation;
  vue.gizmo.setTranslationSnap(reglages3D.pasDeplacement || null);
  vue.gizmo.setRotationSnap(((reglages3D.pasRotation || 15) * Math.PI) / 180);
}
appliquerReglages3D();
const sauverTout = () => {
  try { localStorage.setItem(CLE_TRAITS, JSON.stringify(TRAITS)); localStorage.setItem(CLE_3D, JSON.stringify(reglages3D)); } catch {}
  sauverStandards(); sauverReglagesCAD();
};
const lireSetups = () => { try { return JSON.parse(localStorage.getItem(CLE_SETUPS) || '{}'); } catch { return {}; } };
const instantane = () => JSON.parse(JSON.stringify({ standards, reglagesCAD, traits: TRAITS, vue3d: reglages3D, signatureImage, biblio: projet.biblio, cartouche: { signature: projet.cartouche.signature, societe: projet.cartouche.societe, dessine: projet.cartouche.dessine } }));
function chargerSetup(s) {
  standards = { defauts: {}, construction: {}, ...(s.standards || {}) };
  Object.assign(reglagesCAD, s.reglagesCAD || {});
  Object.assign(TRAITS, TRAITS_ORIGINE, s.traits || {});
  Object.assign(reglages3D, s.vue3d || {});
  if (s.biblio) { projet.biblio = s.biblio; appliquerBibliotheque(projet.biblio); }
  if (s.cartouche) Object.assign(projet.cartouche, s.cartouche);
  if (s.signatureImage) changerSignature(s.signatureImage);
  appliquerStandards(); appliquerReglages3D(); sauverTout(); recalculer(true);
}
function afficherReglages() {
  const setups = lireSetups();
  const actif = localStorage.getItem('atelier-setup-actif') || '';
  const n = (k, l, v, pas, u) => `<div class="champ"><label>${l}</label><div class="unite"><input type="number" step="${pas}" data-tr="${k}" value="${v}"><span>${u}</span></div></div>`;
  $('#standards-page').innerHTML = `
    <div class="fiche-entete"><div><div class="note">Comme les Options de Rhino : tout le poste se règle ici, et chaque configuration s’enregistre sous un nom.</div><h1>⚙ Réglages</h1></div></div>
    <div class="carte"><h2>Setups enregistrés</h2>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <select id="su-liste" style="width:auto;min-width:220px">${Object.keys(setups).length ? Object.keys(setups).map((k) => `<option ${k === actif ? 'selected' : ''}>${k}</option>`).join('') : '<option value="">(aucun setup enregistré)</option>'}</select>
        <button class="btn" id="su-charger" ${Object.keys(setups).length ? '' : 'disabled'}>Charger</button>
        <button class="btn" id="su-suppr" ${Object.keys(setups).length ? '' : 'disabled'}>Supprimer</button>
        <span class="sep"></span>
        <input type="text" id="su-nom" placeholder="Nom du setup (ex. Atelier, Chantier, Client X)" style="width:280px">
        <button class="btn btn-plein" id="su-enreg">Enregistrer le réglage actuel</button>
        <button class="btn" id="su-exp">Exporter</button><button class="btn" id="su-imp">Importer</button>
        <input type="file" id="su-fichier" accept=".json" hidden>
      </div>
      <div class="note" style="margin-top:6px">Un setup contient : traits des plans, accrochages et grille du dessin, navigation 3D, standards d’entreprise, bibliothèque de matériaux et signature du cartouche.</div>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:14px">
      <div class="carte"><h2>Plans : traits et cotes</h2>
        ${n('vu', 'Contour vu', TRAITS.vu, 0.05, 'mm')}${n('coupe', 'Contour coupé, sol', TRAITS.coupe, 0.05, 'mm')}${n('cote', 'Lignes de cote et d’attache', TRAITS.cote, 0.01, 'mm')}
        ${n('hachure', 'Hachures', TRAITS.hachure, 0.01, 'mm')}${n('axe', 'Axes et plans de coupe', TRAITS.axe, 0.01, 'mm')}${n('cadre', 'Cadre de la feuille', TRAITS.cadre, 0.05, 'mm')}
        ${n('texte', 'Hauteur du texte des cotes', TRAITS.texte, 0.1, 'mm')}
        <div class="champ"><label>Extrémités de cote</label><select data-tr="extremite">${[['oblique', 'Traits obliques (agencement)'], ['fleche', 'Flèches (mécanique)'], ['point', 'Points']].map(([v, l]) => `<option value="${v}" ${TRAITS.extremite === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="ligne-btn"><button class="btn-mini" id="tr-reset">Valeurs ISO par défaut</button></div></div>
      <div class="carte"><h2>Dessin (accrochages)</h2>
        ${ACCROCHAGES.map(([k, l]) => `<label class="champ-case"><input type="checkbox" data-osr="${k}" ${reglagesCAD.osnap[k] ? 'checked' : ''}> ${l} actif au démarrage</label>`).join('')}
        <div class="champ"><label>Pas de grille</label><div class="unite"><input type="number" id="rg-grille" value="${reglagesCAD.grille}"><span>mm</span></div></div>
        <div class="champ"><label>Angle du mode Ortho</label><div class="unite"><input type="number" id="rg-ortho" value="${reglagesCAD.angleOrtho}"><span>°</span></div></div></div>
      <div class="carte"><h2>3D : navigation et Gumball</h2>
        <div class="champ"><label>Souris</label><select id="rg-nav"><option value="rhino" ${reglages3D.navigation === 'rhino' ? 'selected' : ''}>Comme Rhino (clic droit = tourner, Maj+clic droit = panoramique)</option><option value="classique" ${reglages3D.navigation === 'classique' ? 'selected' : ''}>Classique (clic gauche = tourner)</option></select></div>
        <div class="champ"><label>Pas de déplacement</label><div class="unite"><input type="number" id="rg-pasd" value="${reglages3D.pasDeplacement}"><span>mm</span></div></div>
        <div class="champ"><label>Pas de rotation</label><div class="unite"><input type="number" id="rg-pasr" value="${reglages3D.pasRotation}"><span>°</span></div></div>
        <div class="note">Molette : zoom · vues orthogonales : clic droit = panoramique · double-clic sur le titre d’une vue : agrandir.</div></div>
    </div>
    <div id="std-zone"></div>`;
  const maj = () => { sauverTout(); afficherReglages(); };
  document.querySelectorAll('[data-tr]').forEach((i) => (i.onchange = () => { TRAITS[i.dataset.tr] = i.tagName === 'SELECT' ? i.value : parseFloat(i.value) || TRAITS[i.dataset.tr]; maj(); }));
  $('#tr-reset').onclick = () => { Object.assign(TRAITS, TRAITS_ORIGINE); maj(); };
  document.querySelectorAll('[data-osr]').forEach((i) => (i.onchange = () => { reglagesCAD.osnap[i.dataset.osr] = i.checked; if (cad) barreOsnap(); maj(); }));
  $('#rg-grille').onchange = (e) => { reglagesCAD.grille = parseFloat(e.target.value) || 5; maj(); };
  $('#rg-ortho').onchange = (e) => { reglagesCAD.angleOrtho = parseFloat(e.target.value) || 90; maj(); };
  $('#rg-nav').onchange = (e) => { reglages3D.navigation = e.target.value; appliquerReglages3D(); maj(); };
  $('#rg-pasd').onchange = (e) => { reglages3D.pasDeplacement = parseFloat(e.target.value) || 0; appliquerReglages3D(); maj(); };
  $('#rg-pasr').onchange = (e) => { reglages3D.pasRotation = parseFloat(e.target.value) || 15; appliquerReglages3D(); maj(); };
  $('#su-enreg').onclick = () => {
    const nom = $('#su-nom').value.trim() || actif;
    if (!nom) return alert('Donne un nom au setup.');
    const s = lireSetups(); s[nom] = instantane();
    try { localStorage.setItem(CLE_SETUPS, JSON.stringify(s)); localStorage.setItem('atelier-setup-actif', nom); } catch {}
    afficherReglages();
  };
  $('#su-charger').onclick = () => { const nom = $('#su-liste').value; const s = lireSetups()[nom]; if (s) { chargerSetup(s); try { localStorage.setItem('atelier-setup-actif', nom); } catch {} afficherReglages(); } };
  $('#su-suppr').onclick = () => { const nom = $('#su-liste').value; if (!confirm(`Supprimer le setup « ${nom} » ?`)) return; const s = lireSetups(); delete s[nom]; try { localStorage.setItem(CLE_SETUPS, JSON.stringify(s)); } catch {} afficherReglages(); };
  $('#su-exp').onclick = () => telecharger(JSON.stringify({ [$('#su-nom').value.trim() || actif || 'mon-setup']: instantane() }, null, 2), 'setup-atelier.json', 'application/json');
  $('#su-imp').onclick = () => $('#su-fichier').click();
  $('#su-fichier').onchange = async (e) => {
    try { const s = JSON.parse(await e.target.files[0].text()); const tous = { ...lireSetups(), ...s }; localStorage.setItem(CLE_SETUPS, JSON.stringify(tous)); afficherReglages(); }
    catch { alert('Fichier de setup invalide'); }
  };
  afficherStandards();
}


// ---------- Standards d'entreprise (onglet)
const CHAMPS_CONSTRUCTION = [
  ['rainureRetrait', 'Rainure de fond : distance au dos'], ['rainureProf', 'Rainure de fond : profondeur'], ['epFond', 'Épaisseur du fond'],
  ['retraitEtagere', 'Retrait des étagères (avant)'], ['jeuPorteCorps', 'Jeu entre porte et corps'], ['margeCharniere', 'Charnières : distance aux chants haut et bas'],
  ['embase', 'Embase : distance au chant avant'],
];
function afficherStandards() {
  const base = TYPOLOGIES['caisson-bas'].defauts;
  const champsStd = SCHEMA.flatMap((g) => g.champs.map((c) => ({ ...c, groupe: g.groupe }))).filter((c) => CLES_STD.includes(c.cle));
  const groupes = {};
  for (const c of champsStd) (groupes[c.groupe] ||= []).push(c);
  const modifie = (c) => standards.defauts[c.cle] !== undefined && standards.defauts[c.cle] !== DEFAUTS_ORIGINE['caisson-bas'][c.cle];
  const champHtml = (c) => {
    const v = base[c.cle];
    let input;
    if (c.type === 'nombre') input = `<div class="unite"><input type="number" data-std="${c.cle}" min="${c.min}" max="${c.max}" step="${c.pas}" value="${v}"><span>${c.unite}</span></div>`;
    else {
      const opts = c.type === 'materiau' ? matsChoisissables().map(([k, m]) => [k, m.nom]) : c.options;
      input = `<select data-std="${c.cle}">${opts.map(([k, t]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    }
    return `<div class="champ"><label>${c.label}${modifie(c) ? ' <span class="badge">modifié</span>' : ''}</label>${input}</div>`;
  };
  $('#std-zone').innerHTML = `
    <div class="fiche-entete"><div><div class="note">Règles de ton entreprise, appliquées à chaque nouveau meuble (dans tous tes projets sur ce navigateur).</div><h1>Standards d’entreprise</h1></div>
      <div class="fiche-filtres">
        <button class="btn" id="std-exp">Exporter</button><button class="btn" id="std-imp">Importer</button>
        <button class="btn" id="std-reset">Valeurs d’origine</button>
        <button class="btn btn-plein" id="std-appl">Appliquer aux meubles du projet</button>
      </div></div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:14px">
      <div class="carte"><h2>Cotes de construction (mm)</h2>
        ${CHAMPS_CONSTRUCTION.map(([k, l]) => `<div class="champ"><label>${l}${CONSTRUCTION[k] !== CONSTRUCTION_ORIGINE[k] ? ' <span class="badge">modifié</span>' : ''}</label><div class="unite"><input type="number" data-cons="${k}" value="${CONSTRUCTION[k]}" min="0" step="0.5"><span>mm</span></div></div>`).join('')}
        <div class="note">Ces cotes s’appliquent tout de suite à tous les meubles (3D, plans, fiche de débit).</div></div>
      ${Object.entries(groupes).map(([g, cs]) => `<div class="carte"><h2>${g === 'Dimensions' ? 'Épaisseurs' : g}</h2>${cs.map(champHtml).join('')}</div>`).join('')}
    </div>
    <input type="file" id="std-fichier" accept=".json" hidden>`;
  document.querySelectorAll('[data-std]').forEach((i) => (i.onchange = () => {
    const c = champsStd.find((x) => x.cle === i.dataset.std);
    standards.defauts[c.cle] = c.type === 'nombre' ? parseFloat(i.value) : i.value;
    sauverStandards(); appliquerStandards(); afficherStandards();
  }));
  document.querySelectorAll('[data-cons]').forEach((i) => (i.onchange = () => {
    standards.construction[i.dataset.cons] = parseFloat(i.value) || 0;
    sauverStandards(); appliquerStandards(); recalculer(false); afficherStandards();
  }));
  $('#std-appl').onclick = () => {
    const n = projet.modules.filter((m) => m.typo !== 'libre').length;
    if (!confirm(`Appliquer les standards (matériaux, chants, construction, façades, quincaillerie) aux ${n} meubles du projet ? Les dimensions et positions ne changent pas.`)) return;
    for (const m of projet.modules) {
      if (m.typo === 'libre') continue;
      for (const cle of CLES_STD) m.params[cle] = TYPOLOGIES[m.typo].defauts[cle];
    }
    recalculer(true); afficherStandards();
  };
  $('#std-reset').onclick = () => { if (!confirm('Revenir aux valeurs d’origine ?')) return; standards = { defauts: {}, construction: {} }; sauverStandards(); appliquerStandards(); recalculer(false); afficherStandards(); };
  $('#std-exp').onclick = () => telecharger(JSON.stringify(standards, null, 2), 'standards-atelier.json', 'application/json');
  $('#std-imp').onclick = () => $('#std-fichier').click();
  $('#std-fichier').onchange = async (e) => {
    try { const s = JSON.parse(await e.target.files[0].text()); standards = { defauts: s.defauts || {}, construction: s.construction || {} }; sauverStandards(); appliquerStandards(); recalculer(false); afficherStandards(); }
    catch { alert('Fichier de standards invalide'); }
  };
}

// ---------- Bibliothèque de matériaux (onglet)
const ASPECTS = [['uni', 'Couleur unie'], ['melamine', 'Mélaminé'], ['laque', 'Laqué brillant'], ['tissu', 'Tissu'], ['bois', 'Texture bois']];
function afficherMateriaux() {
  const lignesMat = Object.entries(MATERIAUX);
  $('#materiaux-page').innerHTML = `
    <div class="fiche-entete"><div><div class="note">Les valeurs sont enregistrées avec le projet et servent au poids, à la fiche de débit et au calepinage.</div><h1>Bibliothèque de matériaux</h1></div>
      <div class="fiche-filtres"><button class="btn" id="mat-reset">Revenir aux valeurs par défaut</button></div></div>
    <div class="groupe-mat"><h3><span>Matériaux</span><small>${lignesMat.length}</small></h3>
    <table class="fiche edit"><thead><tr><th>Couleur</th><th>Aspect 3D</th><th>Nom</th><th>Famille</th><th class="n">Masse vol. kg/m³</th><th class="n">Format brut L × l (mm)</th><th>Fil</th><th>Double calepinage</th><th></th></tr></thead><tbody>
    ${lignesMat.map(([k, m]) => `<tr><td><input type="color" data-k="${k}" data-champ="couleur" value="${couleurApercu(k)}" title="Couleur du matériau" style="width:34px;height:22px;padding:0;border:0;background:none;cursor:pointer"></td>
      <td><select data-k="${k}" data-champ="aspect">${ASPECTS.filter(([a]) => a !== 'bois' || m.essence || m.aspect === 'bois').map(([a, l]) => `<option value="${a}" ${(m.aspect || 'melamine') === a ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
      <td>${m.perso ? `<input type="text" data-k="${k}" data-champ="nom" value="${ech(m.nom)}" style="min-width:150px">` : m.nom}${projet.biblio[k] && !m.perso ? ' <span class="badge">modifié</span>' : ''}</td><td>${m.famille}</td>
      <td class="n"><input type="number" data-k="${k}" data-champ="densite" value="${m.densite}" step="10"></td>
      <td class="n"><input type="number" data-k="${k}" data-champ="f0" value="${m.format[0]}" step="10"> × <input type="number" data-k="${k}" data-champ="f1" value="${m.format[1]}" step="10"></td>
      <td><input type="checkbox" data-k="${k}" data-champ="fil" ${m.fil ? 'checked' : ''}></td>
      <td class="us">${m.parement ? `+ ${m.parement.faces} feuille(s) ${MATERIAUX[m.parement.feuille]?.nom || ''}` : m.feuille ? 'feuille de parement' : ''}</td>
      <td>${m.perso ? `<button class="btn-mini danger" data-suppr-mat="${k}" title="Supprimer ce matériau">✕</button>` : ''}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="groupe-mat"><h3><span>Ajouter un matériau</span></h3>
      <div class="ajout-mat">
        <div><label>Nom</label><input type="text" id="nm-nom" placeholder="ex. Mélaminé lin"></div>
        <div><label>Famille</label><select id="nm-fam">${[...new Set(['Mes matériaux', ...Object.values(MATERIAUX).map((m) => m.famille)])].map((f) => `<option>${f}</option>`).join('')}</select></div>
        <div><label>Aspect 3D</label><select id="nm-asp">${ASPECTS.filter(([a]) => a !== 'bois').map(([a, l]) => `<option value="${a}">${l}</option>`).join('')}</select></div>
        <div><label>Couleur</label><input type="color" id="nm-coul" value="#d9d2c5" style="width:100%;height:32px"></div>
        <div><label>kg/m³</label><input type="number" id="nm-dens" value="650"></div>
        <div><label>Format L</label><input type="number" id="nm-L" value="2800"></div>
        <div><label>Format l</label><input type="number" id="nm-l" value="2070"></div>
        <label class="champ-case" style="margin:0 0 6px"><input type="checkbox" id="nm-fil"> fil</label>
        <button class="btn btn-plein" id="nm-ajout">Ajouter</button>
      </div></div>
    <div class="note" style="margin-bottom:16px">Valeurs par défaut indicatives, à confirmer avec la fiche technique de ton fournisseur. Sources : voir docs/materiaux.md.</div>
    ${sectionQuincaillerie()}`;
  brancherQuincaillerie();
  document.querySelectorAll('#materiaux-page [data-k]').forEach((i) => (i.onchange = () => {
    const k = i.dataset.k, c = i.dataset.champ, m = MATERIAUX[k];
    const b = (projet.biblio[k] ||= {});
    if (c === 'densite') b.densite = parseFloat(i.value) || m.densite;
    if (c === 'f0' || c === 'f1') { b.format = [...(b.format || m.format)]; b.format[c === 'f0' ? 0 : 1] = parseFloat(i.value) || m.format[c === 'f0' ? 0 : 1]; }
    if (c === 'fil') b.fil = i.checked;
    if (c === 'nom') b.nom = i.value.trim() || m.nom;
    if (c === 'aspect') { b.aspect = i.value; if (i.value === 'bois' && !m.essence) b.essence = 'chene'; }
    if (c === 'couleur') { changerCouleurMateriau(k, i.value); return recalculer(true); }
    appliquerBibliotheque(projet.biblio);
    recalculer(true);
  }));
  $('#mat-reset').onclick = () => {
    if (!confirm('Revenir aux valeurs par défaut ? Les matériaux ajoutés seront supprimés.')) return;
    projet.biblio = {}; appliquerBibliotheque({}); recalculer(true);
  };
  $('#nm-ajout').onclick = () => {
    const nom = $('#nm-nom').value.trim();
    if (!nom) return alert('Donne un nom au matériau.');
    creerMateriau(nom, $('#nm-coul').value, $('#nm-asp').value, { famille: $('#nm-fam').value, densite: parseFloat($('#nm-dens').value) || 650,
      format: [parseFloat($('#nm-L').value) || 2800, parseFloat($('#nm-l').value) || 2070], fil: $('#nm-fil').checked });
    recalculer(true);
  };
  document.querySelectorAll('[data-suppr-mat]').forEach((b) => (b.onclick = () => {
    const k = b.dataset.supprMat, utilise = lignes.some((l) => l.materiauId === k);
    if (utilise) return alert('Ce matériau est utilisé par des pièces du projet : change-leur de matériau avant de le supprimer.');
    delete projet.biblio[k]; appliquerBibliotheque(projet.biblio); recalculer(true);
  }));
}

// ---------- Esquisse sur une face : le Dessin ne montre que ce plan, avec les bords de la face
let esquisseFace = null;
const NOMS_FACES = { sol: ['dessus', 'dessous'], face: ['avant', 'arrière'], cote: ['côté droit', 'côté gauche'] };
function ouvrirEsquisseFace(f) {
  initCAD();
  const pl = f.plan;
  cad.planActif = { ...pl };
  cad.reference = f.segments.map((x, i) => ({ id: 'R' + i, type: 'ligne', a: x.a2, b: x.b2, plan: { ...pl } }));
  cad.sel = [];
  const pan = pl.piece ? panDe(pl.piece) : null;
  esquisseFace = { plan: pl, nom: f.nomVue || `face ${NOMS_FACES[pl.type][pl.sens > 0 ? 0 : 1]} de ${f.moduleId} · ${pan?.nom || f.pieceId}` };
  changerOnglet('dessin');
  const pts = f.segments.flatMap((x) => [x.a2, x.b2]);
  cadrerFace(pts);
  setTimeout(() => cadrerFace(pts), 60);
  bandeauFace(); cad.dessiner();
  cad.message(`Esquisse sur la ${esquisseFace.nom} : dessine (rectangle, cercle, polyligne…), les bords de la face s’accrochent. Puis ✓ Terminer.`);
}
function cadrerFace(pts) {
  if (pts.length && cad.svg.clientWidth) {
    const x0 = Math.min(...pts.map((q) => q[0])), x1 = Math.max(...pts.map((q) => q[0])), y0 = Math.min(...pts.map((q) => q[1])), y1 = Math.max(...pts.map((q) => q[1]));
    const r = cad.svg.getBoundingClientRect(), ratio = r.width / (r.height || 1), w = Math.max(x1 - x0, (y1 - y0) * ratio, 20) * 1.25;
    cad.vue.w = w; cad.vue.x = (x0 + x1) / 2 - w / 2; cad.vue.y = -(y0 + y1) / 2 - (w / ratio) / 2;
    cad.dessiner();
  }
}
const VUES_DESSIN = { avant: ['face', 1, 'vue de face'], arriere: ['face', -1, 'vue arrière'], droite: ['cote', 1, 'vue de côté droit'], gauche: ['cote', -1, 'vue de côté gauche'] };
function vueDessin(k) {
  if (k === 'objet') { if (esquisseFace) terminerEsquisseFace(null); changerOnglet('3d'); return lancerOutil3d('esquisseFace'); }
  if (esquisseFace) terminerEsquisseFace(null);
  document.querySelectorAll('#ds-vues [data-vd]').forEach((x) => x.classList.toggle('actif', x.dataset.vd === k));
  if (k === 'dessus' || !VUES_DESSIN[k]) { cad.dessiner(); return; }
  const [type, sens, nom] = VUES_DESSIN[k];
  // le plan est posé devant tout (côté observateur) ; Couper le ramène sur la face de chaque pièce recouverte
  const bx = boite ? { face: [boite.z0, boite.z1], cote: [boite.x0, boite.x1] }[type] : null;
  const decal = Math.round(bx ? (sens > 0 ? bx[1] : bx[0]) : 0);
  const segs = vue.projectionAretes(type);
  ouvrirEsquisseFace({ plan: { type, decal, sens }, nomVue: nom, segments: segs.map(([a, b]) => ({ a2: a, b2: b })) });
}
function bandeauFace() {
  let b = $('#bandeau-face');
  if (!esquisseFace) { b?.remove(); return; }
  if (!b) { b = document.createElement('div'); b.id = 'bandeau-face'; b.className = 'bandeau-face'; $('#cad-barre').after(b); }
  b.innerHTML = `<span>✎ Esquisse sur la <b>${ech(esquisseFace.nom)}</b> · seuls ce plan et les bords de la face sont affichés</span><button class="btn btn-plein" id="bf-fin">✓ Terminer l’esquisse</button>`;
  b.querySelector('#bf-fin').onclick = () => terminerEsquisseFace();
}
function terminerEsquisseFace(versOnglet = '3d') {
  if (!esquisseFace) return;
  const k = clePlanCAD(esquisseFace.plan);
  esquisseFace = null;
  const ids = projet.esquisse.entites.filter((e) => clePlanCAD(e.plan) === k && !e.meta?.profil).map((e) => e.id);
  cad.planActif = null; cad.reference = null;
  bandeauFace();
  document.querySelectorAll('#ds-vues [data-vd]').forEach((x) => x.classList.toggle('actif', x.dataset.vd === 'dessus'));
  cad.sel = ids;
  if (versOnglet) changerOnglet(versOnglet);
  majEsquisse3D(ids); afficherInspecteur();
  aide(ids.length ? `Esquisse sur la face terminée (${ids.join(', ')}). Extruder : un nouveau volume, ou Couper la pièce (à travers ou sur une profondeur).` : 'Esquisse sur la face terminée (rien de dessiné).');
}
// bouton « Croquis stylet » : ouvre le Dessin et lance la main levée
function croquisStylet() {
  if (onglet !== 'dessin') changerOnglet('dessin');
  initCAD();
  setTimeout(() => cad.lancer('mainlevee'), 0);
}
// Croquis 3D : espace épuré au stylet (face par face)
let croquis3d = null;
// les croquis apparaissent dans Modèle 3D (refait seulement s'ils ont changé)
let cleCroquisModele = null;
function majCroquisModele() {
  const cle = JSON.stringify(projet.croquis || null) + document.documentElement.className;
  if (cle === cleCroquisModele && vue.groupeCroquis) return;
  cleCroquisModele = cle;
  vue.majCroquis(groupeCroquis(projet.croquis));
}
function initCroquis3d() {
  if (!projet.croquis) projet.croquis = croquisVide();
  if (croquis3d) return croquis3d;
  croquis3d = new EspaceCroquis($('#vue-croquis'), {
    donnees: () => projet.croquis || (projet.croquis = croquisVide()),
    changer: (nom) => { histoire.noter(nom); sauver(); majCroquisModele(); },
    modele: () => ({ ref: vue.meuble, objets: [...Object.values(vue.groupes || {}), ...(vue.esquisse ? [vue.esquisse] : [])] }),
    annuler: () => histoire.annuler(),
    refaire: () => histoire.refaire(),
  });
  window.__croquis3d = croquis3d; window.__vue = vue;
  return croquis3d;
}

function changerOnglet(o) {
  if (esquisseFace && o !== 'dessin') terminerEsquisseFace(null);
  onglet = o;
  document.querySelectorAll('.onglet').forEach((b) => b.classList.toggle('actif', b.dataset.onglet === o));
  $('#vue-3d').hidden = o !== '3d';
  $('#vue-plans').hidden = o !== 'plans';
  $('#vue-fiche').hidden = o !== 'fiche';
  $('#vue-calepinage').hidden = o !== 'calepinage';
  $('#vue-materiaux').hidden = o !== 'materiaux';
  $('#inspecteur').hidden = o !== '3d';
  if (o === '3d' && plat) {
    // la courbe sélectionnée dans le Dessin reste sélectionnée en 3D (et son meuble, s'il en a un)
    const e = cad?.selectionnees()?.[0], mm = e && meubleDe(e);
    if (mm && sel.moduleId !== mm.id) sel = { moduleId: mm.id, pieceId: null };
    majEsquisse3D();
    vue.selectionner(sel);
    afficherInspecteur();
  }
  if (o === 'dessin' && cad) {
    const ms = projet.modules.filter((m) => idsSel().includes(m.id) && m.source).map((m) => m.source);
    if (ms.length) cad.sel = ms;
  }
  $('#panneau-plans').hidden = o !== 'plans';
  $('#panneau-calepinage').hidden = o !== 'calepinage';
  $('#vue-standards').hidden = o !== 'standards';
  if (o === 'standards') afficherReglages();
  $('#vue-montage').hidden = o !== 'montage';
  if (o === 'montage') afficherMontage();
  $('#vue-dessin').hidden = o !== 'dessin';
  $('#vue-croquis').hidden = o !== 'croquis';
  if (o === 'croquis') { initCroquis3d(); setTimeout(() => { croquis3d.redimensionner(); croquis3d.rafraichir(); }, 0); }
  $('#panneau-dessin').hidden = o !== 'dessin';
  if (o === 'dessin') { initCAD(); setTimeout(() => { cad.dessiner(); panneauDessin(); if (!cad.vuAuMoinsUneFois) { cad.zoomEtendu(); cad.vuAuMoinsUneFois = true; } $('#cad-saisie').focus(); }, 0); }
  $('#vue-chargement').hidden = o !== 'chargement';
  $('#panneau-chargement').hidden = o !== 'chargement';
  if (o === 'calepinage') { panneauCalepinage(); afficherCalepinage(); }
  if (o === 'chargement') { panneauChargement(); afficherChargement(); }
  if (o === 'materiaux') afficherMateriaux();
  $('#espace').classList.toggle('sans-panneau', ['fiche', 'materiaux', 'montage', 'standards', 'croquis'].includes(o));
  $('#btn-deplacer').disabled = $('#btn-hd').disabled = o !== '3d';
  if (o !== 'plans' && outil) choisirOutil(null);
  if (o === 'plans') {
    panneauPlans();
    dessinerPlan(true);
  }
  if (o === 'fiche') afficherFiche();
}
document.querySelectorAll('.onglet').forEach((b) => (b.onclick = () => changerOnglet(b.dataset.onglet)));

initBarre3d();
initCAD();
recalculer(true);
histoire.depart(null); // page vide : pas d'historique de l'ancien projet
// le dernier fichier enregistré ou ouvert est retenu : Ctrl+S réécrit dedans (Chrome redemande l'accès une fois)
// (le fichier retenu n'est rattaché qu'avec « Reprendre le dernier projet », pour que Ctrl+S n'écrase pas l'ancien fichier avec la page vide)
chargerModeles();
chargerClipper().then(() => { if (projet.modules.some((m) => m.params.trous?.length || Object.values(m.surcharges || {}).some((x) => x?.decoupes?.length))) recalculer(false); }).catch(() => {});

// Réglages de démarrage par l'adresse, pratiques pour les captures :
// ?demo=cuisine · ?piece=M3/cote-droite · ?eclate=0.6 · ?onglet=plans|fiche · ?portee=M2 · ?format=A4&orient=portrait · ?mode=filaire · ?hd=1
const q = new URLSearchParams(location.search);
if (q.get('demo') === 'cuisine') {
  projet = nouveauProjet(); preparerProjet();
  ajouterModule(projet, 'colonne');
  const ev = ajouterModule(projet, 'caisson-evier');
  ajouterModule(projet, 'caisson-bas');
  const h1 = ajouterModule(projet, 'caisson-haut');
  h1.position[0] = ev.position[0] - 100; h1.params.largeur = 600; h1.params.matFacade = 'mdf-laque-sauge';
  ev.params.matFacade = 'mdf-laque-sauge';
  projet.modules[0].params.matFacade = 'mdf-laque-sauge';
  projet.modules[2].params.matFacade = 'mdf-laque-sauge';
  projet.modules[2].params.plan = true;
  projet.modules[2].params.pieds = true;
  projet.modules[2].params.hauteur = 720;
  projet.cartouche.client = 'Démo';
  if (q.has('hpl')) projet.modules[2].params.matCorps = 'agglo-hpl-chene';
  vue.cadre = false;
  sel = { moduleId: null, pieceId: null };
  recalculer(true);
}
// ?leger : rendu allégé (pas d'ombres, basse définition), pour les tests automatiques sans carte graphique
if (q.has('leger')) { vue.renderer.shadowMap.enabled = false; vue.soleil.castShadow = false; vue.renderer.setPixelRatio(0.35); vue.redimensionner(); }
if (q.has('piece')) { const [mid, pid] = q.get('piece').split('/'); choisir({ moduleId: mid, pieceId: pid }); }
if (q.has('eclate')) { $('#eclate').value = q.get('eclate'); vue.setEclate(parseFloat(q.get('eclate'))); }
if (q.has('mode')) document.querySelector(`#modes [data-mode="${q.get('mode')}"]`)?.click();
if (q.has('hd')) $('#btn-hd').click();
if (q.has('amb')) { $('#vue-amb').value = q.get('amb'); $('#vue-amb').onchange({ target: $('#vue-amb') }); }
if (q.has('pdv')) vue.pointDeVue(q.get('pdv'), boite);
if (q.has('teststd')) {
  standards = { defauts: { matCorps: 'agglo-gris', epPorte: 19 }, construction: { retraitEtagere: 40 } };
  appliquerStandards();
  const m = ajouterModule(projet, 'caisson-bas');
  $('#aide').textContent = `TEST ${m.id} corps=${m.params.matCorps} porte=${m.params.epPorte} retrait=${CONSTRUCTION.retraitEtagere} haut.poignee=${TYPOLOGIES['caisson-haut'].defauts.poignee}`;
  recalculer(true);
}
if (q.has('testparam')) {
  const pt = ajouterModule(projet, 'plan-travail'); pt.params.largeur = 2000; pt.params.evier = true; pt.params.plaque = true; pt.params.xPlaque = 1600; pt.position = [1000, 858, 325];
  projet.modules[2].params.plinthe = true; projet.modules[1].params.plinthe = true;
  const j = ajouterModule(projet, 'panneau'); j.position = [2010.5, 0, 300]; j.params.hauteur = 858; j.params.largeur = 620;
  recalculer(true);
}
if (q.has('testrot')) { projet.modules[3].rotation = 30; projet.modules[2].rotation = 90; recalculer(true); }
if (q.has('testalign')) { aligner3D(projet.modules[3], projet.modules[0], 'haut'); recalculer(true); }
if (q.has('testtirer')) {
  vue.outilPousser = true;
  vue.onPousser('M3', 'x', 1, 150, false); vue.onPousser('M3', 'x', 1, 150, true);
  $('#vcb-val').value = '720';
  $('#vcb-val').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  $('#aide').textContent += ` · TEST largeur M3 = ${projet.modules[2].params.largeur}`;
}
if (q.has('testvcb')) { sel = { moduleId: 'M4', pieceId: null }; recalculer(true); axeVcb = 'y'; $('#vcb-val').value = '-200'; $('#vcb-val').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); }
if (q.has('testmodele')) {
  // STL de test (cube 40 mm) affecté à la charnière Blum, pour vérifier la chaîne d'import
  const f = (n, v) => `facet normal ${n}\n outer loop\n${v.map((p) => `  vertex ${p.join(' ')}`).join('\n')}\n endloop\nendfacet`;
  const c = [[0, 0, 0], [40, 0, 0], [40, 40, 0], [0, 40, 0], [0, 0, 40], [40, 0, 40], [40, 40, 40], [0, 40, 40]];
  const faces = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [2, 3, 7], [2, 7, 6], [1, 2, 6], [1, 6, 5], [3, 0, 4], [3, 4, 7]];
  const stl = `solid test\n${faces.map((t) => f('0 0 0', t.map((i) => c[i]))).join('\n')}\nendsolid test`;
  enregistrerModele('blum-cliptop-110', { nom: 'test-cube.stl', ext: 'stl', buffer: new TextEncoder().encode(stl).buffer, reglages: { ...REGLAGES_MODELE, decal: [-20, -20, -20] } })
    .then(chargerModeles).then(() => { if (q.get('onglet') === 'materiaux') afficherMateriaux(); });
}
if (q.has('montage')) setTimeout(() => {
  changerOnglet('montage');
  projet.montage.mode = q.get('montage') === 'assemblage' ? 'assemblage' : 'pose';
  projet.montage.moduleId = 'M3';
  proposerEtapes();
  imagesMontage = projet.montage.etapes.map((_, i) => imageEtape(i));
  afficherMontage();
}, 600);
if (q.has('demodessin')) {
  // Démonstration : banque d'accueil courbe (façade cintrée épaissie de 19 mm + tablette)
  initCAD();
  const e = projet.esquisse;
  e.entites = []; e.compteur = 0;
  const arc = cad.ajouter(arcTroisPointsCAD([0, 0], [1000, -320], [2000, 0]));
  const facade = cad.ajouter(epaissirCAD(arc, 19, 1));
  const tablette = cad.ajouter(epaissirCAD(arc, 350, 1));
  tablette.meta = null;
  cad.sel = [facade.id];
  if (q.get('demodessin') === '2') {
    const creer = (ent, nom, or, valeur, y, mat) => {
      const cs = contoursPourExtrusionCAD([ent]); const pts = cs.flat();
      const x0 = Math.min(...pts.map((p) => p[0])), y0 = Math.min(...pts.map((p) => p[1]));
      const L = Math.round(Math.max(...pts.map((p) => p[0])) - x0), H = Math.round(Math.max(...pts.map((p) => p[1])) - y0);
      projet.compteur++;
      projet.modules.push({ id: 'M' + projet.compteur, typo: 'libre', surcharges: {}, position: [1500, y, 1500],
        params: { ...TYPOLOGIES.libre.defauts, nom, ep: valeur, materiau: mat, orientation: 'plat', vertical: or === 'vertical', cintre: ent.meta?.cintre ? { developpe: ent.meta.developpe, ep: ent.meta.ep } : null,
          contours: cs.map((c) => c.map(([x, yy]) => [x - x0, yy - y0])), L, H } });
    };
    creer(facade, 'Façade cintrée', 'vertical', 1080, 0, 'mdf-laque-blanc');
    creer(tablette, 'Tablette', 'plat', 30, 1080, 'strat-chene');
    vue.cadre = false;
    recalculer(true);
  }
}
if (q.has('testcad')) setTimeout(async () => {
  // Test des gestes à la souris et au clavier dans l'onglet Dessin (événements simulés comme un vrai utilisateur)
  changerOnglet('dessin');
  await new Promise((r) => setTimeout(r, 100));
  const svg = $('#ds-svg'), inp = $('#cad-saisie');
  projet.esquisse.entites = []; projet.esquisse.compteur = 0; cad.sel = []; cad.historique = [];
  reglagesCAD.ortho = false;
  cad.vue = { x: -400, y: -1400, w: 3200, h: 1600 }; cad.dessiner();
  const att = () => new Promise((r) => setTimeout(r, 25));
  const ecran = (x, y) => { const p = svg.createSVGPoint(); p.x = x; p.y = -y; const s = p.matrixTransform(svg.getScreenCTM()); return [s.x, s.y]; };
  const ev = (type, x, y, o = {}) => { const [cx, cy] = ecran(x, y); const X = cx + (o.px || 0), Y = cy + (o.py || 0); (document.elementFromPoint(X, Y) || svg).dispatchEvent(new PointerEvent(type, { clientX: X, clientY: Y, button: o.b || 0, bubbles: true, ctrlKey: !!o.ctrl, shiftKey: !!o.maj })); };
  const bouger = async (x, y, o) => { ev('pointermove', x, y, o); await att(); };
  const clic = async (x, y, o) => { await bouger(x, y, o); ev('pointerdown', x, y, o); ev('pointerup', x, y, o); await att(); };
  const outil = async (c) => { $(`#cad-barre [data-cmd="${c}"]`).click(); await att(); };
  const taper = async (txt) => {
    document.activeElement?.blur?.();
    // 1er caractère tapé hors du champ (souris sur le dessin) : il doit arriver dans la ligne de commande
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: txt[0], bubbles: true, cancelable: true }));
    inp.value += txt.slice(1);
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await att();
  };
  const entree = async () => { inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await att(); };
  const echap = async () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await att(); };
  const res = [];
  const ok = (nom, cond, det) => { res.push(`${cond ? 'OK ' : 'ECHEC '}${nom}${det ? ' (' + det + ')' : ''}`); };
  const E = () => projet.esquisse.entites;
  const r1 = (v) => Math.round(v * 10) / 10;
  try {
    // 1. ligne : longueur tapée, puis fermeture en cliquant sur le point de départ
    await outil('ligne');
    await clic(0, 0);
    await bouger(500, 0); await taper('800');
    await bouger(800, 300); await taper('600');
    await clic(300, 600);
    await bouger(0, 0, { px: 4, py: -3 });
    ok('accroche « Départ » visible près du point de départ', cad.accroche?.type === 'depart', cad.accroche?.type);
    await clic(0, 0, { px: 4, py: -3 });
    const f = E()[0];
    ok('ligne : 800 puis 600 tapés, forme fermée auto', f && f.type === 'poly' && f.ferme && f.pts.length === 4 && r1(f.pts[1][0]) === 800 && r1(f.pts[1][1]) === 0 && r1(f.pts[2][1]) === 600, f && JSON.stringify(f.pts.map((p) => p.map(r1))));
    // 2. rectangle 600,400 tapé
    await echap(); await outil('rectangle');
    await clic(1200, 0);
    await bouger(1500, 200); await taper('600,400');
    const R = E()[1];
    ok('rectangle 600,400 tapé', R && R.type === 'rect' && r1(R.w) === 600 && r1(R.h) === 400 && r1(R.x) === 1200 && r1(R.y) === 0, R && `${R.x},${R.y} ${R.w}×${R.h}`);
    // 3. clic dans la forme pour la sélectionner, Copier, clic ailleurs = copie posée
    await echap(); await echap();
    await clic(1500, 200);
    ok('clic à l’intérieur sélectionne le rectangle', cad.sel.length === 1 && cad.sel[0] === R.id);
    await outil('copier');
    await clic(1500, 800);
    await entree();
    const C = E()[2];
    ok('copier par clic', E().length === 3 && C?.type === 'rect' && r1(C.y) === 600 && r1(C.x) === 1200, C && `${C.x},${C.y}`);
    // 4. déplacer : sélection par clic puis clic de destination
    await echap(); await echap();
    await clic(1500, 200);
    await outil('deplacer');
    await clic(1500, -400);
    ok('déplacer par clic', r1(R.y) === -600 && E().length === 3, `${R.x},${R.y}`);
    // 5. glisser une forme sélectionnée (déplacement direct à la souris)
    await echap(); await echap();
    await clic(1500, 800);
    ev('pointerdown', 1500, 800); await att(); await bouger(1800, 800); ev('pointerup', 1800, 800); await att();
    const C2 = E().find((e) => e.id === C.id);
    ok('glisser-déposer déplace la forme', r1(C2.x) === 1500 && r1(C2.y) === 600, `${C2.x},${C2.y}`);
    // 6. congé sur UN seul angle de la forme fermée
    await echap(); await echap();
    await outil('conge'); inp.value = '50'; await entree();
    await clic(790, 590);
    await echap();
    const F = E().find((e) => e.id === f.id);
    const xs = F.pts.filter((p) => r1(p[0]) === 800 && r1(p[1]) === 0).length + F.pts.filter((p) => r1(p[0]) === 300 && r1(p[1]) === 600).length + F.pts.filter((p) => r1(p[0]) === 0 && r1(p[1]) === 0).length;
    ok('congé R50 sur un seul angle', F.pts.length > 6 && xs === 3 && !F.pts.some((p) => r1(p[0]) === 800 && r1(p[1]) === 600), `${F.pts.length} points, 3 autres angles intacts : ${xs === 3}`);
    // 7. chanfrein sur un seul angle du rectangle déplacé
    await outil('chanfrein'); inp.value = '30'; await entree();
    await clic(1205, -595);
    await echap();
    const R2 = E().find((e) => e.id === R.id);
    ok('chanfrein 30 sur un seul angle', R2.type === 'poly' && R2.pts.length === 5, `${R2.type} ${R2.pts?.length} pts`);
    // 8. annuler
    const n = JSON.stringify(E());
    cad.annuler(); await att();
    ok('Ctrl+Z annule le chanfrein', JSON.stringify(E()) !== n && E().find((e) => e.id === R.id).type === 'rect');
    // ---- V6
    const vide = async (...ents) => { await echap(); await echap(); projet.esquisse.entites = []; cad.sel = []; return ents.map((e) => cad.ajouter(e)); };
    const glisser = async (a, b, o) => { await bouger(...a, o); ev('pointerdown', ...a, o); await att(); await bouger((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, o); await bouger(...b, o); ev('pointerup', ...b, o); await att(); };
    const B = (e) => { const b = cad.constructor.boite(e); return [b.x0, b.y0, b.x1, b.y1].map(r1).join(','); };
    const par = (id) => E().find((e) => e.id === id);
    const mesure = () => svg.querySelector('.cad-mesure')?.textContent || '';
    const rect = (x, y, w, h) => ({ type: 'rect', x, y, w, h });
    // fenêtres
    let [a, b] = await vide(rect(0, 0, 400, 400), rect(600, 0, 400, 400));
    await glisser([-100, -100], [700, 500]); ok('fenêtre vers la droite : seulement ce qui est dedans', cad.sel.join() === a.id, cad.sel.join());
    await glisser([700, 500], [300, -100]); ok('fenêtre vers la gauche : tout ce qu’elle touche', cad.sel.length === 2, cad.sel.join());
    await echap(); await glisser([300, 200], [700, 300]); ok('fenêtre commencée dans une forme pleine, vers la droite : rien', cad.sel.length === 0 && B(a) === '0,0,400,400', cad.sel.join());
    await glisser([300, 300], [100, 100]); ok('fenêtre dans le vide d’un contour : rien', cad.sel.length === 0);
    await clic(200, 200); await clic(800, 200, { maj: true }); ok('Maj + clic ajoute', cad.sel.length === 2);
    await clic(800, 200, { ctrl: true }); ok('Ctrl + clic enlève', cad.sel.join() === a.id, cad.sel.join());
    // déplacement depuis le point cliqué
    [a, b] = await vide(rect(0, 0, 400, 300), rect(1000, 600, 200, 200));
    await clic(200, 100); await outil('deplacer'); await clic(0, 300, { px: 3, py: 2 }); await clic(1000, 600, { px: -3, py: 3 });
    ok('déplacer : coin haut gauche cliqué posé sur un autre coin', B(a) === '1000,300,1400,600', B(a));
    await echap(); await echap(); await clic(1200, 450); await outil('copier'); await clic(1000, 300); await bouger(1000, 0); await taper('500'); await entree();
    ok('copier : depuis un coin, distance tapée', E().length === 3 && B(E()[2]) === '1000,-200,1400,100', E()[2] && B(E()[2]));
    [a, b] = await vide(rect(0, 0, 400, 300), rect(1000, 600, 200, 200));
    await glisser([0, 300], [1000, 600]); ok('glisser par un coin : ce coin s’accroche à la cible', B(a) === '1000,300,1400,600', B(a));
    // rotation
    [a] = await vide(rect(0, 0, 400, 200));
    await clic(200, 100); await outil('rotation'); await clic(0, 0); await clic(700, 0); await bouger(300, 600, { maj: true });
    ok('rotation : Maj bloque à 90°, angle affiché', mesure() === '90°', mesure());
    await clic(300, 600, { maj: true }); ok('rotation : le clic applique les 90°', B(a) === '-200,0,0,400' && a.type === 'rect', B(a));
    [a] = await vide(rect(0, 0, 400, 200));
    await clic(200, 100); await outil('rotation'); await clic(0, 0); await clic(700, 0); await bouger(700, 404); const lu = mesure(); await clic(700, 404);
    const an = (Math.atan2(a.pts[1][1], a.pts[1][0]) * 180) / Math.PI; ok('rotation libre : angle affiché = angle appliqué', lu === r1(an).toString().replace('.', ',') + '°', `${lu} / ${an}`);
    [a] = await vide(rect(0, 0, 400, 200));
    await clic(200, 100); await outil('rotation'); await clic(0, 0); await taper('37'); const a37 = (Math.atan2(a.pts[1][1], a.pts[1][0]) * 180) / Math.PI;
    ok('rotation : 37 tapé', Math.abs(a37 - 37) < 1e-6, a37);
    [a] = await vide(rect(0, 0, 400, 200));
    await clic(200, 100); await outil('rotation'); await clic(0, 0); await taper('C'); await taper('90'); ok('rotation : option Copier', E().length === 2 && B(a) === '0,0,400,200');
    // ortho depuis un point hors grille
    await vide(); reglagesCAD.ortho = false; await outil('ligne'); await taper('13.7,21.3'); await bouger(503, 60, { maj: true }); await clic(503, 60, { maj: true }); await entree();
    ok('ligne : Maj = horizontale exacte même hors grille', E()[0]?.a[1] === E()[0]?.b[1] && E()[0].b[0] > 400, JSON.stringify(E()[0]));
    // arcs
    const bal = (e) => r1((((e.a1 - e.a0 + 4 * Math.PI) % (2 * Math.PI)) * 180) / Math.PI);
    await vide(); await outil('arccentre'); await clic(0, 0); await clic(300, 0); await bouger(200, 200); ok('arc par centre : angle affiché', mesure().startsWith('45°'), mesure()); await taper('120');
    ok('arc par centre : 120° tapés', E()[0]?.type === 'arc' && bal(E()[0]) === 120 && r1(E()[0].r) === 300, JSON.stringify(E()[0]));
    await vide(); await outil('arccentre'); await clic(0, 0); await clic(300, 0); await bouger(200, -200); await clic(0, -500); ok('arc par centre : sens horaire au clic, 90°', bal(E()[0]) === 90 && r1(E()[0].a1) === 0, JSON.stringify(E()[0]));
    await vide(); await outil('arc'); await clic(0, 0); await clic(600, 0); await bouger(300, 200); await taper('180'); ok('arc départ-fin : 180° tapés', bal(E()[0]) === 180 && r1(E()[0].r) === 300 && r1(E()[0].c[1]) === 0, JSON.stringify(E()[0]));
    await vide(); await outil('arc'); await clic(0, 0); await clic(600, 0); await bouger(300, 100); await taper('R500'); ok('arc départ-fin : R500 tapé', r1(E()[0].r) === 500, JSON.stringify(E()[0]));
    await vide(); await outil('arc'); await clic(0, 0); await clic(600, 0); await clic(300, 300); ok('arc départ-fin : point au clic', r1(E()[0].r) === 300);
    // décalage
    const dec = async (e, n, p) => { const [x] = await vide(e); await outil('decaler'); await att(); await clic(...x._clic || [0, 0]); if (n) await taper(String(n)); await bouger(...p); const apercu = svg.querySelectorAll('path[stroke-dasharray]').length; await clic(...p); return [E()[1], apercu]; };
    let [d, ap] = await dec({ ...rect(0, 0, 400, 200), _clic: [100, 0] }, 35, [700, 100]); ok('décalage : rectangle vers l’extérieur, 35 tapé, aperçu', d && B(d) === '-35,-35,435,235' && ap > 1, d && B(d));
    [d] = await dec({ ...rect(0, 0, 400, 200), _clic: [100, 0] }, 0, [200, 100]); ok('décalage : vers l’intérieur, distance gardée', d && B(d) === '35,35,365,165', d && B(d));
    [d] = await dec({ type: 'poly', ferme: true, pts: [[0, 0], [600, 0], [600, 400], [300, 400], [300, 200], [0, 200]], _clic: [100, 0] }, 20, [900, 100]); ok('décalage : polygone en L, angles vifs', d && B(d) === '-20,-20,620,420' && d.pts.length === 6, d && B(d) + ' ' + d.pts?.length);
    [d] = await dec({ type: 'cercle', cx: 500, cy: 500, r: 200, _clic: [700, 500] }, 50, [500, 500]); ok('décalage : cercle vers l’intérieur', d?.r === 150, d?.r);
    [d] = await dec({ type: 'ligne', a: [0, 0], b: [500, 0], _clic: [200, 0] }, 60, [200, 300]); ok('décalage : ligne', d && r1(d.a[1]) === 60 && r1(d.b[1]) === 60, JSON.stringify(d));
    [d] = await dec({ type: 'poly', ferme: false, pts: [[0, 0], [500, 0], [500, 400]], _clic: [200, 0] }, 60, [200, 300]); ok('décalage : polyligne ouverte', d && JSON.stringify(d.pts.map((p) => p.map(r1))) === '[[0,60],[440,60],[440,400]]', JSON.stringify(d?.pts));
    await vide({ type: 'arc', c: [0, 0], r: 1000, a0: 0.5, a1: 2.5 }); await outil('epaissir'); await att(); await clic(0, 1000); await taper('21'); await clic(0, 1300);
    ok('épaissir : arc de 21 mm vers l’extérieur', E()[1]?.meta?.ep === 21 && Math.abs(E()[1].meta.developpe - 2021) <= 2, JSON.stringify(E()[1]?.meta && [E()[1].meta.ep, E()[1].meta.developpe]));
    await vide(rect(0, 0, 400, 200)); await outil('epaissir'); await att(); await clic(100, 0); await clic(700, 100); ok('épaissir : forme fermée = cadre', E()[1]?.contours?.length === 2, E()[1]?.contours?.length);
    await vide(rect(0, 0, 400, 200)); await taper('offset'); await clic(100, 0); await bouger(700, 100); await taper('20'); await entree();
    ok('offset : nom, Entrée, rectangle, 20, Entrée → extérieur', E().length === 2 && B(E()[1]) === '-20,-20,420,220', E()[1] && B(E()[1]));
    cad.sel = []; await entree(); ok('Entrée à vide relance offset', cad.commande === 'decaler', cad.commande);
    await clic(100, 0); await bouger(200, 100); await entree(); await entree(); ok('offset : intérieur selon la souris', E().length === 3 && B(E()[2]) === '20,20,380,180', E()[2] && B(E()[2]));
    // propositions de commandes
    await vide(rect(0, 0, 400, 400), rect(200, 200, 400, 400));
    inp.focus(); inp.value = 'curve boolé'; inp.dispatchEvent(new Event('input', { bubbles: true }));
    ok('« curve boolé » propose CurveBoolean', $('.cad-propositions div.on')?.dataset.k === 'courbebool', [...document.querySelectorAll('.cad-propositions div')].map((x) => x.textContent).join(' / '));
    if (q.get('testcad') === '2') return;
    await entree(); await clic(100, 0); await clic(600, 500); await entree(); await att();
    await clic(300, 300); await clic(100, 100); await entree();
    ok('CurveBoolean : deux zones cliquées', E().length === 1 && B(E()[0]) === '0,0,400,400', E().map(B).join(' | '));
    await vide(rect(0, 0, 400, 400), rect(200, 200, 400, 400)); await outil('union'); await clic(100, 0); await clic(600, 500); await entree(); await att();
    ok('union sans présélection', E().length === 1 && B(E()[0]) === '0,0,600,600', E().map(B).join(' | '));
    await vide(rect(0, 0, 400, 400), rect(200, 200, 400, 400)); await outil('difference'); await clic(100, 0); await clic(600, 500); await entree(); await att();
    ok('différence : on garde la première', E().length === 1 && B(E()[0]) === '0,0,400,400' && E()[0].contours[0].length === 6);
    // clic droit = Entrée
    await vide(); await outil('ligne'); await clic(0, 0); await clic(300, 0); await bouger(400, 200); ev('pointerdown', 400, 200, { b: 2 }); ev('pointerup', 400, 200, { b: 2 }); await att();
    ok('clic droit termine la ligne', E().length === 1 && !cad.attente);
    // image finale : rotation en cours
    [a] = await vide(rect(0, 0, 800, 400)); await clic(400, 200); await outil('rotation'); await clic(0, 0); await clic(1200, 0); await bouger(1000, 577);
    console.log('TESTCAD ' + res.join(' | ')); $('#cad-invite').title = 'fini'; return;
  } catch (err) { res.push('ERREUR ' + err.message + ' ' + err.stack); }
  cad.sel = []; cad.zoomEtendu();
  console.log('TESTCAD ' + res.join(' | '));
  $('#cad-invite').textContent = res.filter((r) => r.startsWith('OK')).length + '/' + res.length + ' tests OK';
}, 500);
if (q.has('testcourbe')) setTimeout(async () => {
  projet = nouveauProjet(); preparerProjet(); projet.esquisse.entites = []; sel = { moduleId: null, pieceId: null };
  changerOnglet('dessin'); await new Promise((r) => setTimeout(r, 150));
  cad.etat = projet.esquisse; cad.sel = []; recalculer(false);
  const res = [], ok = (n, c, d) => res.push(`${c ? 'OK ' : 'ECHEC '}${n} (${d})`), svg = $('#ds-svg'), att = () => new Promise((r) => setTimeout(r, 30));
  const P = (x, y) => { const p = svg.createSVGPoint(); p.x = x; p.y = -y; const s = p.matrixTransform(svg.getScreenCTM()); return [s.x, s.y]; };
  const ev = (t, x, y, o = {}) => { const [a, b] = P(x, y); (document.elementFromPoint(a, b) || svg).dispatchEvent(new PointerEvent(t, { clientX: a, clientY: b, button: 0, bubbles: true, ...o })); };
  const clic = async (x, y) => { ev('pointermove', x, y); ev('pointerdown', x, y); ev('pointerup', x, y); await att(); };
  const sain = (m, nom) => {
    const g = plat.modules.find((x) => x.module === m).gen, ps = plat.panneaux.filter((x) => x.moduleId === m.id);
    const trop = ps.filter((x) => { const [a, l] = MATERIAUX[x.materiau].format; return Math.max(x.longueur, x.largeur) > a || Math.min(x.longueur, x.largeur) > l; });
    ok(nom + ' : valeurs et pièces valides', ps.length > 5 && !trop.length && !JSON.stringify(g, (k, v) => (typeof v === 'number' && !isFinite(v) ? 'NAN' : v)).includes('NAN') && lignes.filter((l) => l.moduleId === m.id).every((l) => l.poids > 0), `${ps.length} pièces ${trop.map((x) => `${x.id} ${x.longueur}×${x.largeur}`)} ${g.alerte}`);
    return g;
  };
  const somme = (m, pre) => plat.panneaux.filter((x) => x.moduleId === m.id && x.id.startsWith(pre)).reduce((s, x) => s + x.longueur, 0);
  try {
    cad.vue = { x: -2500, y: -2500, w: 6500, h: 3500 }; cad.dessiner();
    $('#cad-barre [data-cmd="cercle"]').click(); await att(); await clic(0, 0); await clic(1500, 0);
    ok('rond tracé, types proposés', !!$('#mc-go') && $('#mc-typo').value === 'banque', [...($('#mc-typo')?.options || [])].map((o) => o.textContent));
    $('#mc-go').click(); await att();
    const m = projet.modules[0], e = projet.esquisse.entites[0];
    ok('rond : rien ne se croise', !plat.modules[0].gen.alerte, plat.modules[0].gen.alerte);
    sain(m, 'rond');
    ok('parement = périmètre − ouverture', Math.abs(somme(m, 'parement') - (2 * Math.PI * 1500 - 900)) < 6, somme(m, 'parement'));
    ok('meuble visible sous le dessin et aperçu', svg.querySelectorAll('[data-meuble]').length > 5 && $('#mc-img').src.length > 5000, svg.querySelectorAll('[data-meuble]').length);
    const avant = somme(m, 'parement'), champR = document.querySelector('[data-ep="r"]');
    champR.value = 2000; champR.onchange(); await att();
    ok('rayon 2000 tapé : la banque se recalcule', Math.abs(somme(m, 'parement') - (2 * Math.PI * 2000 - 900)) < 6 && somme(m, 'parement') > avant, somme(m, 'parement'));
    m.position[0] += 500; recalculer(false); const x0 = m.position[0];
    cad.sel = [e.id]; await clic(1000, 100); ev('pointermove', 1000, 100); ev('pointerdown', 1000, 100); ev('pointermove', 1300, 100); ev('pointerup', 1300, 100); await att();
    ok('courbe glissée de 300 : le meuble suit et garde son déplacement 3D', Math.abs(m.position[0] - x0 - 300) < 1.5, m.position[0] - x0);
    const h = [...document.querySelectorAll('.meuble-courbe .champ')].find((x) => x.textContent.startsWith('Hauteur du comptoir')).querySelector('input');
    h.value = 1000; h.dispatchEvent(new Event('input', { bubbles: true })); await att();
    ok('hauteur réglée dans le Dessin', boite.y1 === 1000, boite.y1);
    cad.annuler(); cad.annuler(); await att(); ok('Ctrl+Z (hauteur, puis glissé) : le meuble revient', Math.abs(m.position[0] - x0) < 1.5, m.position[0] - x0);
    cad.etat.entites = []; cad.valider(); await att(); ok('courbe supprimée : le meuble reste', m.sourceAbsente && plat.panneaux.length > 5, m.sourceAbsente);
    supprimer(projet, m.id);
    const essais = { 'arc': { type: 'arc', c: [0, 0], r: 1800, a0: 3.5, a1: 5.9 }, 'courbe en S': { type: 'courbe', mode: 'interp', pts: [[0, 0], [1200, -500], [2600, 200], [4000, -200]] }, 'ligne': { type: 'ligne', a: [0, 0], b: [2400, 0] },
      'L à angle vif': { type: 'poly', ferme: false, pts: [[0, 1800], [0, 0], [2600, 0]] }, 'rectangle': { type: 'rect', x: 0, y: 0, w: 3500, h: 2600 }, 'petit rond': { type: 'cercle', cx: 0, cy: 0, r: 500 } };
    for (const [nom, ent] of Object.entries(essais)) {
      const x = cad.ajouter(ent), b = creerMeubleSurCourbe(x, 'banque'), g = sain(b, nom);
      if (q.get('testcourbe') === nom) { cad.sel = [x.id]; projet.modules = [b]; cad.etat.entites = [x]; recalculer(false); cad.valider(); cad.zoomEtendu(); console.log('TESTCAD ' + res.join(' | ')); return; }
      if (nom !== 'petit rond') ok(nom + ' : rien ne se croise', !/croisent/.test(g.alerte), g.alerte);
      else ok('petit rond : alerte affichée', !!g.alerte, g.alerte);
      if (nom === 'L à angle vif') ok('L : façade = 4400', Math.abs(somme(b, 'parement') - 4400) < 5, somme(b, 'parement'));
    }
    const rr = cad.ajouter({ type: 'rect', x: 5000, y: 0, w: 900, h: 550 }), k = creerMeubleSurCourbe(rr, 'caisson-bas');
    rr.w = 700; cad.valider(); await att(); ok('rectangle → caisson, largeur suivie', k.params.largeur === 700 && k.params.profondeur === 550 && k.position[0] === 5350 && k.position[2] === -275, [k.params.largeur, k.params.profondeur, ...k.position].join());
  } catch (err) { res.push('ERREUR ' + err.stack); }
  console.log('TESTCAD ' + res.join(' | '));
}, 500);
if (q.has('testfen')) setTimeout(async () => {
  // Fenêtre de sélection dans la vue 3D de dessus, puis déplacement du groupe
  changerOnglet('3d'); vue.setDisposition('4');
  await new Promise((r) => setTimeout(r, 400));
  const v = vue.vues.find((x) => x.type === 'dessus') || vue.vues[0], r = v.div.getBoundingClientRect(), res = [];
  const pos = (id, dx) => { const { module: m, gen } = plat.modules.find((x) => x.module.id === id), b = boiteModule(m, gen); return [[b.x0, b.z0], [b.x1, b.z1]].map(([x, z]) => { const p = vue.groupes[id].parent.localToWorld(vue.groupes[id].position.clone().set(x, 0, z)).project(v.camera); return [r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height]; }); };
  const tirer = async (a, b, o = {}) => { const e = (t, p) => (document.elementFromPoint(...p) || v.div).dispatchEvent(new PointerEvent(t, { clientX: p[0], clientY: p[1], button: 0, pointerId: 1, bubbles: true, ...o })); e('pointermove', a); e('pointerdown', a); e('pointermove', b); if (o.arret) return; e('pointerup', b); await new Promise((r2) => setTimeout(r2, 60)); };
  const ok = (n, c, d) => res.push(`${c ? 'OK ' : 'ECHEC '}${n} (${d})`);
  try {
    const p1 = pos('M1'), p3 = pos('M3'), tout = Object.keys(vue.groupes).map((i) => pos(i)).flat();
    const x0 = Math.min(...tout.map((p) => p[0])) - 12, x1 = Math.max(...tout.map((p) => p[0])) + 12, y0 = Math.min(...tout.map((p) => p[1])) - 25, y1 = Math.max(...tout.map((p) => p[1])) + 25;
    const milieu3 = (p3[0][0] + p3[1][0]) / 2, xm1 = (p1[0][0] + p1[1][0]) / 2;
    await tirer([x0, y0], [milieu3, y1]); ok('3D dessus, vers la droite : M3 à moitié dedans est exclu', !idsSel().includes('M3') && idsSel().includes('M1'), idsSel().join());
    await tirer([x1, y1], [milieu3, y0]); ok('3D dessus, vers la gauche : M3 touché', idsSel().join() === 'M3', idsSel().join());
    await tirer([xm1, y0], [x0, y1], { shiftKey: true }); ok('3D : Maj ajoute', idsSel().join() === 'M3,M1', idsSel().join());
    const av = projet.modules.map((m) => m.position[0]); axeVcb = 'x'; $('#vcb-val').value = '100'; $('#vcb-val').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    ok('3D : 100 tapés déplacent toute la sélection', projet.modules.every((m, i) => m.position[0] - av[i] === (['M1', 'M3'].includes(m.id) ? 100 : 0)), projet.modules.map((m, i) => m.position[0] - av[i]).join());
  } catch (err) { res.push('ERREUR ' + err.stack); }
  console.log('TESTCAD ' + res.join(' | '));
}, 500);
// petit objet loin du mur (boîtier 100 × 70 × 28) : pour vérifier la mise en page des plans
if (q.has('demopetit')) {
  projet = nouveauProjet(); preparerProjet();
  const libre = (L, H, ep, y, nom) => { projet.compteur++; const m = { id: 'M' + projet.compteur, typo: 'libre', surcharges: {}, position: [0, y, 650], params: { ...TYPOLOGIES.libre.defauts, nom, orientation: 'plat', L, H, ep, contours: [[[0, 0], [L, 0], [L, H], [0, H]]] } }; projet.modules.push(m); return m; };
  libre(100, 70, 25, 0, 'Boîtier'); libre(100, 70, 3, 25, 'Couvercle');
  Object.assign(projet.cartouche, { projet: 'Boîtier', designation: 'Boîtier électronique', client: '' });
  vue.cadre = false; recalculer(true);
}
if (q.has('demopodium')) {
  projet = nouveauProjet(); preparerProjet();
  const b = ajouterModule(projet, 'podium');
  Object.assign(projet.cartouche, { projet: 'Boutique', designation: 'Podium deux niveaux', client: '' });
  vue.cadre = false; sel = { moduleId: b.id, pieceId: null };
  recalculer(true);
  const res = [], ok = (n, v, d) => res.push(`${v ? 'OK ' : 'ECHEC '}${n} (${d})`), g = plat.modules[0].gen, P = b.params;
  const haut = (id) => { const x = g.panneaux.find((w) => w.id === id); return x ? x.centre[1] + x.taille[1] / 2 : NaN; };
  ok('plateau principal à h1', Math.abs(haut('plateau') - P.h1) < 0.01, haut('plateau'));
  ok('plateau haut à hauteur', Math.abs(haut('plateau-haut') - P.hauteur) < 0.01, haut('plateau-haut'));
  ok('caisson haut posé sur le plateau', Math.abs(g.panneaux.find((w) => w.id === 'haut-fond').centre[1] - P.ep / 2 - P.h1) < 0.01, '');
  ok('aucune alerte', !g.alerte, g.alerte);
  ok('pas de valeur invalide', !JSON.stringify(g, (k, v) => (typeof v === 'number' && !isFinite(v) ? 'NAN' : v)).includes('NAN') && lignes.every((l) => l.poids > 0), totaux(lignes, quinc).poidsTotal.toFixed(1) + ' kg');
  console.log('TESTPODIUM ' + res.join(' | '));
}
if (q.has('demobanque')) {
  projet = nouveauProjet(); preparerProjet();
  const b = ajouterModule(projet, 'banque');
  for (const k of ['largeur', 'fleche', 'profPlan', 'hauteur']) if (q.has(k)) b.params[k] = +q.get(k);
  Object.assign(projet.cartouche, { projet: 'Accueil', client: 'Démo' });
  vue.cadre = false; sel = { moduleId: b.id, pieceId: null };
  recalculer(true);
  // contrôles : développé = fibre neutre × angle, pièces dans le format brut, poids positif, emprise = somme des pièces
  const c = b.params, R = (c.largeur ** 2 / 4 + c.fleche ** 2) / (2 * c.fleche), an = 2 * Math.atan2(c.largeur / 2, R - c.fleche), res = [];
  const ok = (n, v, d) => res.push(`${v ? 'OK ' : 'ECHEC '}${n} (${d})`);
  const somme = (pre) => plat.panneaux.filter((x) => x.id.startsWith(pre)).reduce((s, x) => s + x.longueur, 0);
  ok('développé du parement', Math.abs(somme('parement') - (R - 0.4) * an) < 2, somme('parement') + ' / ' + (R - 0.4) * an);
  ok('développé du pli 1', Math.abs(somme('pli0') - (R - 0.8 - 7.5) * an) < 2, somme('pli0'));
  const trop = plat.panneaux.filter((x) => { const [a, l] = MATERIAUX[x.materiau].format; return Math.max(x.longueur, x.largeur) > a || Math.min(x.longueur, x.largeur) > l; });
  ok('toutes les pièces tiennent dans un panneau brut', !trop.length, trop.map((x) => `${x.id} ${x.longueur}×${x.largeur}`).join());
  const bb = plat.panneaux.reduce((s, x) => ({ x0: Math.min(s.x0, x.boite.c[0] - x.boite.t[0] / 2), x1: Math.max(s.x1, x.boite.c[0] + x.boite.t[0] / 2), z0: Math.min(s.z0, x.boite.c[2] - x.boite.t[2] / 2), z1: Math.max(s.z1, x.boite.c[2] + x.boite.t[2] / 2) }), { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 });
  ok('emprise = pièces', Math.abs(bb.x1 - bb.x0 - (boite.x1 - boite.x0)) < 2 && Math.abs(bb.z1 - bb.z0 - (boite.z1 - boite.z0)) < 2, [bb.x1 - bb.x0, boite.x1 - boite.x0, bb.z1 - bb.z0, boite.z1 - boite.z0].map(Math.round).join());
  const g = plat.modules[0].gen, M = vue.mesh[b.id + '/montant-0'];
  ok('pas de valeur invalide', !JSON.stringify(g, (k, v) => (typeof v === 'number' && !isFinite(v) ? 'NAN' : v)).includes('NAN') && lignes.every((l) => l.poids > 0), totaux(lignes, quinc).poidsTotal.toFixed(1) + ' kg');
  const v3 = vue.vues.find((x) => x.type === 'perspective'), rr = v3.div.getBoundingClientRect();
  if (rr.width && !q.has('onglet')) setTimeout(() => {
    let p0 = null;
    for (let i = 1; i < 20 && !p0; i++) { const e = { clientX: rr.left + (rr.width * i) / 20, clientY: rr.top + rr.height / 2 }; if (vue.viser(e, v3)) p0 = e; }
    const go = (t) => v3.div.dispatchEvent(new (t === 'dblclick' ? MouseEvent : PointerEvent)(t, { ...p0, button: 0, pointerId: 1, bubbles: true }));
    go('pointerdown'); go('pointerup'); ok('clic : meuble entier', sel.moduleId === b.id && !sel.pieceId, sel.pieceId);
    go('dblclick'); ok('double-clic : panneau seul', !!sel.pieceId, sel.pieceId);
    console.log('TESTCAD ' + res.join(' | '));
  }, 500); else console.log('TESTCAD ' + res.join(' | '));
}
if (q.has('demofauteuil')) {
  projet = nouveauProjet(); preparerProjet();
  const f = ajouterModule(projet, 'fauteuil'); f.position = [0, 0, 1200];
  for (const k of Object.keys(TYPOLOGIES.fauteuil.defauts)) if (q.has(k)) f.params[k] = isNaN(+q.get(k)) ? q.get(k) : +q.get(k);
  Object.assign(projet.cartouche, { projet: 'Fauteuil lounge', client: 'Démo', designation: 'Fauteuil lounge' });
  vue.cadre = false; sel = { moduleId: null, pieceId: null };
  if (q.get('ambiance')) vue.setAmbiance(q.get('ambiance'));
  recalculer(true);
  const res = [], ok = (n, c, d) => res.push(`${c ? 'OK ' : 'ECHEC '}${n} (${d})`), ps = plat.panneaux, g = plat.modules[0].gen;
  const box = (id) => { const p = ps.find((x) => x.id === id); return { c: p.boite?.c || p.monde, t: p.boite?.t || p.taille }; };
  ok('pas de valeur invalide', !JSON.stringify(g, (k, v) => (typeof v === 'number' && !isFinite(v) ? 'NAN' : v)).includes('NAN'), ps.length + ' pièces');
  const as = box('assise'), cadreG = ps.filter((x) => x.id.endsWith('-G') && !x.id.startsWith('trav'));
  ok('assise à la bonne hauteur', Math.abs(as.c[1] + as.t[1] / 2 - f.params.hAssise) < 1, as.c[1] + as.t[1] / 2);
  const xi = Math.max(...cadreG.map((x) => x.monde[0] + x.taille[0] / 2));
  ok('coussins entre les côtés', as.c[0] - as.t[0] / 2 > xi, `${(as.c[0] - as.t[0] / 2).toFixed(0)} > ${xi.toFixed(0)}`);
  const acc = ps.find((x) => x.id === 'accoudoir-G');
  ok('accoudoir à la bonne hauteur', Math.abs(acc.monde[1] + acc.taille[1] / 2 - f.params.hAccoudoir) < 1, acc.monde[1] + acc.taille[1] / 2);
  ok('pieds posés au sol', ['pied-av-G', 'pied-ar-G'].every((id) => { const p = ps.find((x) => x.id === id); return Math.abs(p.monde[1] - p.taille[1] / 2) < 0.5; }), '');
  ok('hauteur hors tout', Math.abs(boite.y1 - f.params.hauteur) < 3, boite.y1);
  ok('fiche de débit et poids', lignes.every((l) => l.poids > 0) && totaux(lignes, quinc).poidsTotal > 8 && totaux(lignes, quinc).poidsTotal < 40, totaux(lignes, quinc).poidsTotal.toFixed(1) + ' kg');
  const dos = box('dossier');
  ok('coussins jointifs', Math.abs((as.c[2] - as.t[2] / 2) - (dos.c[2] + dos.t[2] / 2)) < 120 && as.c[2] - as.t[2] / 2 < dos.c[2] + dos.t[2] / 2 + 60, `${(as.c[2] - as.t[2] / 2).toFixed(0)} / ${dos.c[2].toFixed(0)}`);
  if (q.has('photo')) { vue.setDisposition(vue.vues.findIndex((v) => v.type === 'perspective')); vue.camera.position.set(-0.95, 0.95, 2.6); vue.controls.target.set(0, 0.38, 1.2); vue.controls.update(); }
  console.log('TESTCAD ' + res.join(' | '));
}
if (q.has('testprecision')) setTimeout(() => {
  // Contrôle de fabrication sur des centaines de combinaisons de cotes tirées au hasard (graine fixe : résultats reproductibles)
  let graine = +q.get('testprecision') || 1;
  const hasard = () => ((graine = (graine * 16807) % 2147483647) - 1) / 2147483646;
  const bilan = {}, exemples = {}, res = [];
  let n = 0;
  for (const typo of Object.keys(TYPOLOGIES).filter((k) => !TYPOLOGIES[k].cache)) {
    const sch = (SCHEMAS[typo] || SCHEMA).flatMap((g) => g.champs);
    for (let i = 0; i < (+q.get('n') || 150); i++) {
      const m = { id: 'T', typo, params: { ...TYPOLOGIES[typo].defauts }, position: [0, 0, 0], surcharges: {} };
      for (const c of sch) {
        if (c.type === 'nombre') { const v = c.min + hasard() * (c.max - c.min); m.params[c.cle] = c.pas >= 1 ? Math.round(v) : Math.round(v * 2) / 2; }
        else if (c.type === 'case') m.params[c.cle] = hasard() < 0.5;
        else if (c.type === 'choix') m.params[c.cle] = c.options[Math.floor(hasard() * c.options.length)][0];
      }
      let r;
      try { r = controlerModule(genererModule(m), m.params); } catch (err) { r = { defauts: [{ niveau: 'erreur', texte: 'plantage : ' + err.message }] }; }
      n++;
      // les dépassements de panneau brut à cotes extrêmes sont des limites de matière, comptées à part
      for (const d of r.defauts.filter((x) => x.niveau === 'erreur')) {
        if (/ne tient pas dans un panneau/.test(d.texte)) { bilan['(matière) ' + typo] = (bilan['(matière) ' + typo] || 0) + 1; continue; }
        const cle = typo + ' · ' + d.texte.replace(/\d+(,\d+)?/g, '#').replace(/\(([a-z-]+)-\d+\)/g, '($1-#)');
        bilan[cle] = (bilan[cle] || 0) + 1;
        exemples[cle] ||= JSON.stringify(Object.fromEntries(sch.map((c) => [c.cle, m.params[c.cle]]).filter(([, v]) => typeof v === 'number'))).slice(0, 300) + ' → ' + d.texte;
      }
    }
  }
  const matiere = Object.keys(bilan).filter((k) => k.startsWith('(matière)'));
  res.push('OK limites de matière (cotes au-delà des panneaux bruts, signalées à l’utilisateur) : ' + matiere.map((k) => `${k.slice(10)} ${bilan[k]}`).join(', '));
  matiere.forEach((k) => delete bilan[k]);
  const cles = Object.keys(bilan).sort((a, b) => bilan[b] - bilan[a]);
  res.push(`${cles.length ? 'ECHEC' : 'OK'} ${n} meubles tirés au hasard, ${cles.length} sortes de défauts`);
  for (const k of cles.slice(0, 25)) res.push(`ECHEC ${bilan[k]}× ${k} || ex. ${exemples[k]}`);
  console.log('TESTCAD ' + res.join(' | '));
}, 300);
if (q.has('testdessin2')) setTimeout(async () => {
  // Gestes simulés : AL + C sur un rond, AL + L avec décalage, aperçu de la longueur tapée, historique, extrusion, courbes en 3D, ZS
  projet = nouveauProjet(); preparerProjet(); projet.esquisse.entites = []; sel = { moduleId: null, pieceId: null };
  changerOnglet('dessin'); await new Promise((r) => setTimeout(r, 150));
  cad.etat = projet.esquisse; cad.sel = []; recalculer(false);
  const res = [], ok = (n, c, d) => res.push(`${c ? 'OK ' : 'ECHEC '}${n} (${d})`), svg = $('#ds-svg'), inp = $('#cad-saisie'), att = () => new Promise((r) => setTimeout(r, 30));
  const P = (x, y) => { const p = svg.createSVGPoint(); p.x = x; p.y = -y; const s = p.matrixTransform(svg.getScreenCTM()); return [s.x, s.y]; };
  const ev = (t, x, y, o = {}) => { const [a, b] = P(x, y); (document.elementFromPoint(a, b) || svg).dispatchEvent(new PointerEvent(t, { clientX: a, clientY: b, button: 0, bubbles: true, ...o })); };
  const clic = async (x, y, o) => { ev('pointermove', x, y, o); ev('pointerdown', x, y, o); ev('pointerup', x, y, o); await att(); };
  const taper = async (txt) => { inp.focus(); inp.value = txt; inp.dispatchEvent(new Event('input', { bubbles: true })); await att(); inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await att(); };
  const B = (e) => { const b = cad.constructor.boite(e); return [b.x0, b.y0, b.x1, b.y1].map((v) => Math.round(v * 1000) / 1000).join(','); };
  try {
    cad.vue = { x: -1500, y: -1100, w: 4000, h: 2400 }; cad.dessiner();
    const rond = cad.ajouter({ type: 'cercle', cx: 1000, cy: 300, r: 400 }), carre = cad.ajouter({ type: 'rect', x: -700, y: -600, w: 300, h: 300 });
    cad.valider(); await att();
    await clic(-550, -600); await taper('AL'); ok('AL ouvre l’alignement', /H même horizontale/.test($('#cad-invite').textContent) && $('#cad-invite').querySelectorAll('[data-opt]').length === 7, $('#cad-invite').textContent.slice(0, 60));
    await taper('C'); await clic(1400, 300); ok('AL C, clic sur le rond : carré centré exactement', B(carre) === '850,150,1150,450', B(carre));
    await clic(1000, 450); await taper('AL'); await taper('L'); await taper('50'); await clic(1400, 300);
    ok('AL L + décalage 50 : bord gauche à 50 mm du bord gauche du rond', B(carre) === '650,150,950,450', B(carre));
    $('#cad-invite').querySelector('[data-opt]') || true;
    // historique
    histoire.prendre();
    const J = histoire.etapes.slice(histoire.pos - 3), n = J.length; ok('historique : une étape par commande', n === 4 && J.map((x) => x.nom).slice(-2).every((x) => /^(Aligner|Contrainte)/.test(x)), J.map((x) => x.nom).join(' > '));
    cad.allerA(histoire.pos - 2); ok('clic sur l’étape 1 : retour avant les alignements', B(cad.entite(carre.id)) === '-700,-600,-400,-300', B(cad.entite(carre.id)));
    cad.refaire(); cad.refaire(); ok('refaire jusqu’au bout', B(cad.entite(carre.id)) === '650,150,950,450', B(cad.entite(carre.id)));
    // aperçu de la longueur tapée
    $('#cad-barre [data-cmd="ligne"]').click(); await att(); await clic(0, 0); ev('pointermove', 500, 0);
    inp.focus(); inp.value = '750'; inp.dispatchEvent(new Event('input', { bubbles: true })); await att();
    ok('trait : la longueur tapée se voit avant Entrée', /750 · 0°/.test(svg.textContent), [...svg.querySelectorAll('text')].map((x) => x.textContent).filter((x) => /↵/.test(x)).join());
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await att(); inp.value = ''; inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await att();
    const L = projet.esquisse.entites.find((e) => e.type === 'ligne'); ok('trait de 750 exact', L && Math.hypot(L.b[0] - L.a[0], L.b[1] - L.a[1]) === 750, L && JSON.stringify(L));
    // extrusion liée
    cad.sel = [rond.id]; await taper('EX'); await taper('19'); await taper('');
    const m = projet.modules.find((x) => x.source === rond.id);
    ok('EX : le rond devient un panneau 3D lié', m && m.params.ep === 19 && Math.abs(m.params.L - 800) < 0.2, m && `${m.params.L} × ${m.params.H} ép. ${m.params.ep}`);
    const x0 = m.position[0]; cad.entite(rond.id).cx += 200; cad.valider(); await att();
    ok('déplacer le rond déplace le panneau', Math.abs(m.position[0] - x0 - 200) < 0.01, m.position[0] - x0);
    // 3D : courbes visibles, sélection partagée, ZS
    cad.sel = [carre.id]; changerOnglet('3d'); await att();
    ok('les courbes du Dessin sont en 3D', vue.esquisse.children.length >= 3, vue.esquisse.children.length);
    ok('la courbe sélectionnée reste sélectionnée en 3D', vue.esquisse.children.some((l) => l.userData.esquisse === carre.id && l.material.color.getHex() === 0xd2691e), '');
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', bubbles: true })); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 's', bubbles: true }));
    ok('ZS : zoom sur la sélection', /Zoom sur la sélection/.test($('#aide').textContent), $('#aide').textContent);
    if (q.get('testdessin2') === 'vue') { changerOnglet('dessin'); cad.sel = [carre.id]; await clic(-200, -200); await taper('AL'); }
  } catch (err) { res.push('ERREUR ' + err.stack); }
  console.log('TESTCAD ' + res.join(' | '));
}, 500);
if (q.has('testcontraintes')) setTimeout(async () => {
  projet = nouveauProjet(); preparerProjet(); projet.esquisse.entites = []; sel = { moduleId: null, pieceId: null };
  changerOnglet('dessin'); await new Promise((r) => setTimeout(r, 150));
  cad.etat = projet.esquisse; cad.sel = []; recalculer(false);
  const res = [], ok = (n, c, d) => res.push(`${c ? 'OK ' : 'ECHEC '}${n} (${d})`), svg = $('#ds-svg'), inp = $('#cad-saisie'), att = () => new Promise((r) => setTimeout(r, 30));
  const P = (x, y) => { const p = svg.createSVGPoint(); p.x = x; p.y = -y; const s = p.matrixTransform(svg.getScreenCTM()); return [s.x, s.y]; };
  const ev = (t, x, y, o = {}) => { const [a, b] = P(x, y); (document.elementFromPoint(a, b) || svg).dispatchEvent(new PointerEvent(t, { clientX: a, clientY: b, button: 0, bubbles: true, ...o })); };
  const clic = async (x, y) => { ev('pointermove', x, y); ev('pointerdown', x, y); ev('pointerup', x, y); await att(); };
  const glisser = async (a, b) => { ev('pointermove', ...a); ev('pointerdown', ...a); await att(); ev('pointermove', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); ev('pointermove', ...b); ev('pointerup', ...b); await att(); };
  const taper = async (txt) => { inp.focus(); inp.value = txt; inp.dispatchEvent(new Event('input', { bubbles: true })); await att(); inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await att(); };
  const E = (id) => cad.entite(id), B = (e) => { const b = cad.constructor.boite(e); return [b.x0, b.y0, b.x1, b.y1].map((v) => Math.round(v * 1000) / 1000).join(','); };
  try {
    cad.vue = { x: -1500, y: -1100, w: 4000, h: 2400 }; cad.dessiner();
    const rond = cad.ajouter({ type: 'cercle', cx: 1000, cy: 300, r: 400 }).id, carre = cad.ajouter({ type: 'rect', x: -700, y: -500, w: 300, h: 300 }).id, barre = cad.ajouter({ type: 'rect', x: -1200, y: 600, w: 200, h: 50 }).id;
    cad.valider(); await att();
    await clic(-550, -500); await taper('AL'); await taper('C'); await clic(1400, 300);
    ok('carré centré sur le rond, contrainte gardée', B(E(carre)) === '850,150,1150,450' && cad.etat.contraintes.length === 1, B(E(carre)));
    ok('badge de contrainte affiché', svg.querySelectorAll('.badge-contrainte').length === 1, '');
    await clic(1000, 700); await glisser([1000, 700], [1300, 900]);
    ok('le rond glissé de 300 × 200 : le carré suit', B(E(carre)) === '1150,350,1450,650', B(E(carre)) + ' rond ' + B(E(rond)));
    cad.sel = [rond]; panneauDessin(); const champR = document.querySelector('[data-ep="r"]'); champR.value = 600; champR.onchange(); await att();
    ok('rayon du rond changé : le carré reste centré', B(E(carre)) === '1150,350,1450,650', B(E(carre)));
    // barre alignée à gauche du rond avec 50 mm de décalage, puis le rond grandit
    cad.sel = []; await clic(-1100, 600); await taper('AL'); await taper('L'); await taper('50'); await clic(1900, 500);
    ok('barre à 50 mm du bord gauche du rond', B(E(barre)) === '750,600,950,650', B(E(barre)));
    cad.sel = [rond]; panneauDessin(); const r2 = document.querySelector('[data-ep="r"]'); r2.value = 500; r2.onchange(); await att();
    ok('rond rétréci : la barre garde ses 50 mm', B(E(barre)) === '850,600,1050,650', B(E(barre)));
    cad.sel = [barre]; panneauDessin(); const dec = document.querySelector('[data-ct]'); dec.value = 120; dec.onchange(); await att();
    ok('décalage modifié à gauche : 120 mm', B(E(barre)) === '920,600,1120,650', B(E(barre)));
    await glisser([1020, 600], [1020, 300]);
    ok('la barre se déplace librement en hauteur, pas en largeur', B(E(barre)) === '920,300,1120,350', B(E(barre)));
    cad.annuler(); ok('Ctrl+Z annule le déplacement', B(E(barre)) === '920,600,1120,650', B(E(barre)));
    cad.annuler(); ok('Ctrl+Z annule aussi le changement de décalage', cad.etat.contraintes.find((c) => c.cible === barre)?.decal === 50, cad.etat.contraintes.find((c) => c.cible === barre)?.decal);
    cad.refaire(); cad.refaire();
    cad.sel = [barre]; panneauDessin(); document.querySelector('[data-ctx]').click(); await att();
    const avant = B(E(barre)); cad.entite(rond).cx += 500; cad.valider(); await att();
    ok('contrainte retirée : la barre ne suit plus', B(E(barre)) === avant && B(E(carre)) === '1650,350,1950,650', B(E(barre)) + ' / carré ' + B(E(carre)));
    cad.sel = [rond]; cad.lancer('supprimer'); await att();
    ok('rond supprimé : sa contrainte disparaît', cad.etat.contraintes.length === 0, cad.etat.contraintes.length);
    if (q.get('testcontraintes') === 'vue') { cad.annuler(); cad.sel = [carre]; await att(); cad.valider(); cad.zoomEtendu(); }
  } catch (err) { res.push('ERREUR ' + err.stack); }
  console.log('TESTCAD ' + res.join(' | '));
}, 500);
if (q.has('testesquisse3d')) setTimeout(async () => {
  projet = nouveauProjet(); preparerProjet(); projet.esquisse.entites = []; sel = { moduleId: null, pieceId: null };
  changerOnglet('dessin'); await new Promise((r) => setTimeout(r, 150));
  cad.etat = projet.esquisse; cad.sel = []; recalculer(false);
  const res = [], ok = (n, c, d) => res.push(`${c ? 'OK ' : 'ECHEC '}${n} (${d})`), svg = $('#ds-svg'), inp = $('#cad-saisie'), att = () => new Promise((r) => setTimeout(r, 30));
  const P = (x, y) => { const p = svg.createSVGPoint(); p.x = x; p.y = -y; const s = p.matrixTransform(svg.getScreenCTM()); return [s.x, s.y]; };
  const ev = (t, x, y, o = {}) => { const [a, b] = P(x, y); (document.elementFromPoint(a, b) || svg).dispatchEvent(new PointerEvent(t, { clientX: a, clientY: b, button: 0, bubbles: true, ...o })); };
  const clic = async (x, y) => { ev('pointermove', x, y); ev('pointerdown', x, y); ev('pointerup', x, y); await att(); };
  const taper = async (txt) => { inp.focus(); inp.value = txt; inp.dispatchEvent(new Event('input', { bubbles: true })); await att(); inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await att(); };
  const B = (e) => { const b = cad.constructor.boite(e); return [b.x0, b.y0, b.x1, b.y1].map((v) => Math.round(v * 1000) / 1000).join(','); };
  try {
    cad.vue = { x: -1500, y: -1100, w: 4000, h: 2400 }; cad.dessiner();
    const r = cad.ajouter({ type: 'rect', x: 0, y: 0, w: 1000, h: 500 }).id;
    cad.valider(); await clic(500, 0); await att();
    const f = svg.querySelector('[data-fleche="R"] path'), fb = f.getBoundingClientRect();
    f.dispatchEvent(new PointerEvent('pointerdown', { clientX: fb.x + fb.width / 2, clientY: fb.y + fb.height / 2, button: 0, bubbles: true })); await att();
    ok('flèche droite cliquée : la distance est demandée', /à droite de/.test($('#cad-invite').textContent), $('#cad-invite').textContent);
    await taper('50'); ok('50 mm à droite', B(cad.entite(r)) === '50,0,1050,500', B(cad.entite(r)));
    const fh = svg.querySelector('[data-fleche="T"] path').getBoundingClientRect();
    svg.querySelector('[data-fleche="T"] path').dispatchEvent(new PointerEvent('pointerdown', { clientX: fh.x + 3, clientY: fh.y + 3, button: 0, bubbles: true })); await att();
    await taper('100'); ok('100 mm en haut', B(cad.entite(r)) === '50,100,1050,600', B(cad.entite(r)));
    // Scale1D : 1000 → 800, le côté gauche ne bouge pas
    await taper('E1'); await clic(50, 100); await clic(1050, 100); await taper('800');
    ok('E1 : 1000 devient 800, la hauteur ne change pas', B(cad.entite(r)) === '50,100,850,600' && cad.entite(r).type === 'rect', B(cad.entite(r)) + ' ' + cad.entite(r).type);
    const rond = cad.ajouter({ type: 'cercle', cx: 2000, cy: 300, r: 250 }).id; cad.sel = [rond]; cad.valider();
    await taper('E1'); await clic(1750, 300); await clic(2250, 300); await taper('300');
    ok('E1 sur un rond : ovale de 300 × 500', B(cad.entite(rond)) === '1750,50,2050,550', B(cad.entite(rond)));
    // 3D : clic sur l'esquisse, calque, extrusion vers le bas depuis 740
    changerOnglet('3d'); vue.setDisposition('4'); await new Promise((r2) => setTimeout(r2, 300));
    const v = vue.vues.find((x) => x.type === 'dessus'), rr = v.div.getBoundingClientRect();
    vue.recadrer({ x0: -200, x1: 2400, y0: 0, y1: 600, z0: -800, z1: 200 }); await att();
    const ecran = (x, z) => vue.versEcran(v, [x, 1.5, z]);
    const [sx, sy] = ecran(450, -100);
    vue.clic({ clientX: sx, clientY: sy }, v); await att();
    ok('clic sur l’esquisse en 3D : carte d’extrusion', esqSel === r && !!$('#xt-go'), esqSel);
    $('#xt-dec').value = 740; $('#xt-dec').onchange(); await att();
    document.querySelector('#xt-sens [data-v="-1"]').click(); $('#xt-ep').value = 30; $('#xt-go').click(); await att();
    const m = projet.modules.find((x) => x.source === r), gp = plat.panneaux.find((p) => p.moduleId === m.id);
    ok('extrudée vers le bas depuis 740 : dessus à 740, dessous à 710', Math.abs(gp.boite.c[1] + 15 - 740) < 1e-6 && Math.abs(gp.boite.c[1] - 15 - 710) < 1e-6, gp.boite.c[1]);
    ok('emprise = esquisse', Math.abs(gp.boite.t[0] - 800) < 0.01 && Math.abs(gp.boite.t[2] - 500) < 0.01, gp.boite.t.map((x) => x.toFixed(2)));
    vue.setVisible('esquisse', false); ok('calque Esquisses masquable', vue.esquisse.visible === false, '');
    vue.setVisible('esquisse', true);
    if (q.get('testesquisse3d') === 'vue') { esqSel = rond; cad.sel = [rond]; majEsquisse3D([rond]); vue.setDisposition(vue.vues.findIndex((x) => x.type === 'perspective')); vue.recadrer({ x0: -200, x1: 2400, y0: 0, y1: 900, z0: -800, z1: 200 }); afficherInspecteur(); }
  } catch (err) { res.push('ERREUR ' + err.stack); }
  console.log('TESTCAD ' + res.join(' | '));
}, 500);
if (q.has('parcours')) {
  // crochets pour le parcours piloté à la vraie souris (outil de test hors de la page)
  Object.assign(window, {
    __choisirModule: (id) => choisir({ moduleId: id, pieceId: null }), __nbModules: () => projet.modules.length, __cadSel: (ids) => { initCAD(); cad.sel = ids; return projet.esquisse.entites.length; },
    __plat: () => plat, __lignes: () => lignes, __controle: (id) => controlerModule(plat.modules.find((x) => x.module.id === id).gen).ok,
    __scene: () => {
      // caisson M1 (600 × 800, porte), table M2 et plateau rond extrudé d'une esquisse
      projet = nouveauProjet(); preparerProjet(); initCAD(); cad.etat = projet.esquisse; projet.esquisse.entites = [];
      const c = ajouterModule(projet, 'caisson-bas'); c.position = [0, 0, 300];
      const t = ajouterModule(projet, 'table'); t.position = [2000, 0, 0];
      const e = cad.ajouter({ type: 'cercle', cx: 4000, cy: 1000, r: 400 }); cad.valider();
      const r = creerMeubleSurCourbe(e, 'libre', { ep: 30, orientation: 'plat', decal: 740 }); window.__ids.rondM = r.id;
      changerOnglet('3d'); vue.setDisposition('4'); sel = { moduleId: null, pieceId: null }; recalculer(true);
      const b = { x0: -500, x1: 4600, y0: 0, y1: 900, z0: -1500, z1: 600 };
      vue.vues.forEach((v) => vue.cadrerVue(v, b));
    },
    __etatComplet: () => { affichageVersProjet(); const p = JSON.parse(JSON.stringify(projet)); delete p.enregistreLe; return JSON.stringify({ p, plat: plat.panneaux.map((x) => [x.moduleId, x.id, x.materiau, x.longueur, x.largeur, x.ep, x.forme?.contours?.[0]?.length || 0, x.forme?.arrondi || 0].join(':')), lignes: lignes.map((l) => [l.repere, l.qte, l.longueurDebit, l.largeurDebit].join(':')), cad: cad ? [cad.etat === projet.esquisse, cad.journal.length, cad.pos] : null }); },
    __recalculer: () => recalculer(true),
    __vue: vue, __boite: () => boite, __cad: () => cad, __changerOnglet: (o) => changerOnglet(o), __sel: () => sel, __projet: () => projet, __ids: {},
    __centreModule: (id) => { const { module: m, gen } = plat.modules.find((x) => x.module.id === id), b = boiteModule(m, gen); return [(b.x0 + b.x1) / 2, b.y1, (b.z0 + b.z1) / 2]; },
    __preparerEsquisse: () => { initCAD(); const e = cad.ajouter({ type: 'cercle', cx: 3000, cy: 1200, r: 300 }); window.__ids.rond = e.id; cad.valider(); recalculer(false); },
    __extruderRect: () => { const e = cad.ajouter({ type: 'rect', x: 2700, y: 600, w: 1200, h: 600 }); window.__ids.rect = e.id; cad.valider(); creerMeubleSurCourbe(e, 'libre', { ep: 20, orientation: 'plat', decal: 740 }); recalculer(false); },
  });
}
if (q.has('testoutils3d')) setTimeout(async () => {
  projet = nouveauProjet(); preparerProjet(); sel = { moduleId: null, pieceId: null };
  changerOnglet('dessin'); await new Promise((r) => setTimeout(r, 150));
  cad.etat = projet.esquisse; projet.esquisse.entites = []; cad.sel = [];
  const res = [], ok = (n, c, d) => res.push(`${c ? 'OK ' : 'ECHEC '}${n} (${d})`), att = (ms = 40) => new Promise((r) => setTimeout(r, ms));
  try {
    const plateau = cad.ajouter({ type: 'rect', x: 0, y: 0, w: 1200, h: 600 }).id, trou = cad.ajouter({ type: 'cercle', cx: 600, cy: 300, r: 100 }).id;
    cad.valider(); changerOnglet('3d'); vue.setDisposition('4'); await att(300);
    const v = vue.vues.find((x) => x.type === 'dessus');
    vue.recadrer({ x0: -100, x1: 1300, y0: 0, y1: 800, z0: -700, z1: 100 }); await att();
    const clic3d = async (x, y, z) => { const [cx, cy] = vue.versEcran(v, [x, y, z]); vue.clic({ clientX: cx, clientY: cy }, v); await att(); };
    ok('barre d’outils 3D visible', $('#barre3d').offsetHeight > 30 && $('#barre3d [data-o3="extruder"]').offsetWidth > 0, $('#barre3d').textContent.replace(/\s+/g, ' ').slice(0, 80));
    // Extruder : bouton, clic sur l'esquisse, panneau au centre
    $('#barre3d [data-o3="extruder"]').click(); await att();
    ok('Extruder : le panneau guide', !$('#outil3d').hidden && /Clique une esquisse fermée/.test($('#outil3d').textContent), $('#outil3d').textContent.slice(0, 60));
    await clic3d(300, 1.5, 0);
    ok('clic sur l’esquisse : réglages dans le panneau', !!$('#outil3d #xt-go'), $('#outil3d').textContent.slice(0, 80));
    $('#outil3d #xt-dec').value = 740; $('#outil3d #xt-dec').onchange(); await att();
    // la carte se reconstruit dans l'inspecteur : on reprend dans le panneau central
    if (!$('#outil3d #xt-go')) { vue.onEsquisse(plateau); await att(); }
    $('#outil3d #xt-ep').value = 25; $('#outil3d #xt-go').click(); await att();
    const m = projet.modules.find((x) => x.source === plateau);
    ok('plateau extrudé, outil fermé', m && m.params.ep === 25 && $('#outil3d').hidden, m && m.position.join());
    // Percer : le rond troue le plateau
    $('#barre3d [data-o3="percer"]').click(); await att();
    await clic3d(500, 1.5, -300);
    ok('Percer : le trou est choisi', /Clique le panneau/.test($('#outil3d').textContent), $('#outil3d').textContent.slice(0, 60));
    await clic3d(200, 740, -150);
    const g = plat.modules.find((x) => x.module === m).gen, ctr = g.panneaux[0].forme.contours;
    const aireTot = ctr.reduce((s, c) => s + c.reduce((a, p, i) => { const q2 = c[(i + 1) % c.length]; return a + p[0] * q2[1] - q2[0] * p[1]; }, 0) / 2, 0);
    ok('plateau percé d’un trou Ø200', ctr.length === 2 && Math.abs(aireTot - (1200 * 600 - Math.PI * 100 * 100)) < 400, `${ctr.length} contours, aire ${Math.round(aireTot)}`);
    // le trou suit son esquisse
    cad.entite(trou).cx = 300; cad.valider(); await att();
    const c2 = plat.modules.find((x) => x.module === m).gen.panneaux[0].forme.contours, xs = c2[1].map((p) => p[0]);
    ok('déplacer l’esquisse du trou déplace le trou', Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - 300) < 1, (Math.min(...xs) + Math.max(...xs)) / 2);
    // Congé sur l'angle avant droit (dessin : 1200, 0)
    $('#barre3d [data-o3="conge"]').click(); await att(); $('#outil3d #o3-v').value = 80;
    await clic3d(1180, 740, -20);
    const e = cad.entite(plateau), nCong = e.pts.length;
    ok('congé R80 sur l’angle cliqué seulement', e.type === 'poly' && e.pts.length > 10 && e.pts.some((p) => p[0] === 0 && p[1] === 0) && !e.pts.some((p) => p[0] === 1200 && p[1] === 0), `${e.pts.length} points`);
    ok('le panneau 3D suit le congé', plat.modules.find((x) => x.module === m).gen.panneaux[0].forme.contours[0].length > 10, '');
    $('#barre3d [data-o3="chanfrein"]').click(); await att(); $('#outil3d #o3-v').value = 30; $('#outil3d #o3-tous').checked = true;
    await clic3d(20, 740, -580);
    ok('chanfrein 30 sur tous les autres angles', cad.entite(plateau).pts.length >= nCong + 3, cad.entite(plateau).pts.length);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    // vraie difficulté signalée : viser un rond à quelques pixels près, et dans chaque vue (dessus, face, côté, perspective)
    const vues = vue.vues;
    for (const vv of vues) {
      const z = (yy) => vue.versEcran(vv, [400, yy, -300]); // bord droit du rond (centre 300, -300 ; rayon 100)
      const [px, py] = vv.type === 'dessus' || vv.type === 'perspective' ? z(1.5) : z(1.5);
      const essai = (dx, dy) => { let got = null; const av = vue.onEsquisse; vue.onEsquisse = (id) => (got = id); vue.preferEsquisse = () => true; vue.clic({ clientX: px + dx, clientY: py + dy }, vv); vue.onEsquisse = av; return got; };
      ok(`vue ${vv.type} : clic à 7 px du rond`, essai(7, 0) === trou || essai(-7, 0) === trou, '');
    }
    const vd = vues.find((x) => x.type === 'dessus') || vues[0], [cx, cy] = vue.versEcran(vd, [300, 1.5, -300]);
    let got = null; const av = vue.onEsquisse; vue.onEsquisse = (id) => (got = id); vue.preferEsquisse = () => true; vue.clic({ clientX: cx + 2, clientY: cy + 3 }, vd); vue.onEsquisse = av;
    vue.preferEsquisse = () => !!outil3d && (outil3d === OUTILS3D.extruder || (outil3d === OUTILS3D.percer && !OUTILS3D.percer.trou));
    ok('vue de dessus : clic au milieu du rond = le rond (pas le rectangle autour)', got === trou, got);
    if (q.get('testoutils3d') === 'vue') { vue.setDisposition(vue.vues.findIndex((x) => x.type === 'perspective')); vue.recadrer({ x0: -100, x1: 1300, y0: 0, y1: 900, z0: -700, z1: 100 }); $('#barre3d [data-o3="extruder"]').click(); }
  } catch (err) { res.push('ERREUR ' + err.stack); }
  console.log('TESTCAD ' + res.join(' | '));
}, 1500);
if (q.has('testbriques')) setTimeout(() => {
  const res = [], ok = (n, c, d) => res.push(`${c ? 'OK ' : 'ECHEC '}${n} (${d})`);
  try {
    projet = nouveauProjet(); preparerProjet(); vue.cadre = false;
    const cv = ajouterModule(projet, 'claire-voie'); Object.assign(cv.params, { largeur: 1200, lLatte: 40, vide: 20 });
    recalculer(false);
    let lat = plat.panneaux.filter((p) => p.id.startsWith('latte'));
    const xs = lat.map((p) => p.monde[0]).sort((a, b) => a - b), pas = xs.slice(1).map((x, i) => x - xs[i]);
    ok('claire-voie : 20 lattes, pas égal', lat.length === 20 && pas.every((v) => Math.abs(v - pas[0]) < 1e-6) && Math.abs(xs[19] - xs[0] + 40 - 1200) < 1e-6, `${lat.length} lattes, pas ${pas[0].toFixed(4)}`);
    cv.params.calage = 'vide'; cv.params.vide = 25; cv.params.largeur = 1210; recalculer(false);
    lat = plat.panneaux.filter((p) => p.id.startsWith('latte')); const xv = lat.map((p) => p.monde[0]).sort((a, b) => a - b);
    ok('claire-voie : vide imposé exact', Math.abs(xv[1] - xv[0] - 40 - 25) < 1e-9, (xv[1] - xv[0] - 40).toFixed(6));
    const ct = controlerModule(plat.modules[0].gen); ok('claire-voie contrôlée', ct.ok, ct.defauts.map((d) => d.texte).join(' ; '));
    const t = ajouterModule(projet, 'table'); recalculer(false);
    const gt = plat.modules.find((x) => x.module === t).gen, c2 = controlerModule(gt);
    ok('table contrôlée', c2.ok, c2.defauts.map((d) => d.texte).join(' ; '));
    const pl = plat.panneaux.find((p) => p.moduleId === t.id && p.id === 'plateau');
    ok('table : hauteur exacte', Math.abs(pl.monde[1] + pl.taille[1] / 2 - 750) < 1e-9, pl.monde[1] + pl.taille[1] / 2);
    // répétition en ligne
    const c = ajouterModule(projet, 'caisson-bas'); c.reseau = { ...RESEAU_DEFAUT, actif: true, nb: 4, pas: 600, axe: 'x' }; recalculer(false);
    const cp = plat.modules.filter((x) => (x.module.ref || x.module.id) === c.id);
    ok('4 caissons répétés au pas de 600', cp.length === 4 && cp.every((x, i) => x.module.position[0] === c.position[0] + 600 * i), cp.map((x) => x.module.position[0]).join());
    const cotes = lignes.filter((l) => l.moduleId === c.id && /Côté/.test(l.nom)).reduce((s, l) => s + l.qte, 0);
    ok('fiche : les côtés des 4 caissons comptés ensemble', cotes === 8, cotes);
    c.params.largeur = 500; recalculer(false);
    ok('changer la brique change les copies', plat.panneaux.filter((p) => p.moduleRef === c.id && p.id === 'dessous').every((p) => p.taille[0] === 458) && plat.panneaux.filter((p) => p.moduleRef === c.id && p.id === 'dessous').length === 4, '');
    c.params.largeur = 700; recalculer(false); choisir({ moduleId: c.id, pieceId: null });
    ok('copies qui se chevauchent : défaut signalé', /se chevauchent/.test($('.carte.controle')?.textContent || ''), $('.carte.controle')?.textContent.slice(0, 80));
    // répétition le long d'un arc
    const arc = { id: 'E1', type: 'arc', c: [0, 0], r: 2000, a0: Math.PI * 0.25, a1: Math.PI * 0.75 };
    projet.esquisse.entites = [arc]; c.params.largeur = 400;
    c.reseau = { ...RESEAU_DEFAUT, actif: true, nb: 5, mode: 'repartir', axe: 'courbe', courbe: 'E1', tangente: true }; recalculer(false);
    const ca = plat.modules.filter((x) => (x.module.ref || x.module.id) === c.id).map((x) => x.module);
    const d = ca.slice(1).map((m, i) => Math.hypot(m.position[0] - ca[i].position[0], m.position[2] - ca[i].position[2]));
    const corde = 2 * 2000 * Math.sin(Math.PI / 2 / 4 / 2);
    ok('5 caissons répartis sur un arc, tournés', ca.length === 5 && d.every((v) => Math.abs(v - corde) < 1e-6) && Math.abs(((ca[4].rotation || 0) - (ca[0].rotation || 0) + 360) % 360 - 90) < 1e-6, d.map((v) => v.toFixed(2)).join() + ' / ' + corde.toFixed(2) + ' ; rot ' + ca.map((m) => (m.rotation || 0).toFixed(1)).join());
    // mes briques
    try { localStorage.removeItem(CLE_BRIQUES); } catch {}
    enregistrerBrique([t.id, cv.id], 'Essai'); const avant = projet.modules.length;
    poserBrique(lireBriques().find((b) => b.nom === 'Essai')); recalculer(false);
    ok('brique enregistrée puis reposée', projet.modules.length === avant + 2 && [...document.querySelectorAll('#menu-ajouter [data-brique]')].some((x) => x.textContent.includes('Essai')), projet.modules.length);
    try { localStorage.removeItem(CLE_BRIQUES); } catch {}
    if (q.get('testbriques') === 'vue') { projet.modules = projet.modules.filter((m) => m === c || m === cv || m === t); cv.position = [-1500, 0, 2600]; t.position = [1000, 0, 2600]; vue.cadre = false; choisir({ moduleId: c.id, pieceId: null }); }
  } catch (err) { res.push('ERREUR ' + err.stack); }
  console.log('TESTCAD ' + res.join(' | '));
}, 400);
if (q.has('testsig')) {
  // Signature de test : trait blanc sur fond noir, comme une photo
  const c = Object.assign(document.createElement('canvas'), { width: 600, height: 600 }), x = c.getContext('2d');
  x.fillRect(0, 0, 600, 600); x.strokeStyle = '#fff'; x.lineWidth = 16; x.beginPath(); x.moveTo(180, 450); x.bezierCurveTo(200, 80, 420, 80, 300, 500); x.stroke();
  c.toBlob(async (b) => { signatureImage = await lireSignature(b); dessinerPlan(); });
}
if (q.has('nom')) optionsPlan.nomenclature = true;
if (q.has('portee')) optionsPlan.portee = q.get('portee');
if (q.has('format')) optionsPlan.format = q.get('format');
if (q.has('orient')) optionsPlan.orientation = q.get('orient');
if (q.get('onglet')) setTimeout(() => changerOnglet(q.get('onglet')), 300);
if (q.get('test') === 'excel') exporterExcel({ lignes, quinc, cartouche: projet.cartouche, nomFichier: 'test.xlsx' })
  .then((b) => ($('#aide').textContent = 'EXCEL OK ' + b.size + ' octets'))
  .catch((e) => ($('#aide').textContent = 'EXCEL ERREUR ' + e.message));
window.addEventListener('error', (e) => { if (q.has('debug')) $('#aide').textContent = 'ERREUR ' + e.message; });
