// Éditeur de dessin précis (onglet Dessin), sur le modèle de Rhino :
// commandes avec invite, points cliqués ou tapés (x,y · @dx,dy · @d<angle · distance · <angle), accrochages,
// mode Ortho (F8 ou Maj), repères d'alignement, poignées d'édition, annuler.
import * as G from './geometrie.js';
import { menuChoix } from './menu.js';
import { chargerClipper } from '../model/dessin.js';

const ECH = 1000;
const versC = (cs) => cs.map((c) => c.map(([x, y]) => ({ X: Math.round(x * ECH), Y: Math.round(y * ECH) })));
const depuisC = (ps) => ps.map((p) => p.map((q) => [q.X / ECH, q.Y / ECH]));
const r2 = (n) => Math.round(n * 100) / 100;
const norme = (x) => x.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
const distSeg = (p, s) => { const q = G.projeteSurSegment(p, s); return Math.hypot(q[0] - p[0], q[1] - p[1]); };
const tourne = (a) => { while (a <= -Math.PI) a += G.TAU; while (a > Math.PI) a -= G.TAU; return a; };
const DEG = Math.PI / 180;
const fmt = (n) => (Math.round(n * 10) / 10).toString().replace('.', ',');

export const ACCROCHAGES = [['fin', 'Extrémités'], ['milieu', 'Milieux'], ['centre', 'Centres'], ['intersection', 'Croisements'], ['perpendiculaire', 'Perpendiculaire'], ['tangente', 'Tangente'], ['quadrant', 'Haut/bas/côtés des ronds'], ['proche', 'Sur le trait'], ['grille', 'Grille']];
const NOMS_ACCROCHE = { fin: 'Extrémité', milieu: 'Milieu', centre: 'Centre', quadrant: 'Point cardinal du rond', intersection: 'Croisement', perpendiculaire: 'Perpendiculaire', tangente: 'Tangente', proche: 'Sur le trait', point: 'Point', depart: 'Départ — fermer' };

export const COMMANDES = {
  ligne: ['Ligne', 'L'], polyligne: ['Polyligne', 'PL'], arc: ['Arc 3 points', 'A'], arccentre: ['Arc par centre', 'AC'], cercle: ['Cercle', 'C'], rectangle: ['Rectangle', 'R'],
  courbe: ['Courbe interpolée', 'CI'], courbecp: ['Courbe à points de contrôle', 'CP'], mainlevee: ['Main levée (stylet)', 'ML'],
  deplacer: ['Déplacer', 'M'], copier: ['Copier', 'CO'], rotation: ['Rotation', 'RO'], miroir: ['Miroir', 'MI'], echelle: ['Échelle', 'E'],
  reseau: ['Réseau', 'RE'], reseaupolaire: ['Réseau polaire', 'RP'],
  decaler: ['Décaler', 'O'], conge: ['Congé', 'F'], chanfrein: ['Chanfrein', 'CH'], joindre: ['Joindre', 'J'], eclater: ['Éclater', 'X'], epaissir: ['Épaissir (panneau cintré)', 'EP'],
  echelle1d: ['Échelle sur un axe', 'E1'], pousser: ['Déplacer d’une distance', 'DD'],
  selection: ['Pointeur (sélection)', 'SEL'], texte: ['Texte', 'TX'],
  recuperer: ['Récupérer la courbe (bord extérieur)', 'RC'],   grouper: ['Grouper', 'GR'], degrouper: ['Dégrouper', 'UGR'],
  aligner: ['Aligner', 'AL'], extruder: ['Extruder en 3D', 'EX'], surface: ['Surface entre des traits', 'SU'], zoomsel: ['Zoom sur la sélection', 'ZS'],
  courbebool: ['Booléen de courbes', 'CB'], points: ['Points de contrôle', 'PO'], toutsel: ['Tout sélectionner', 'TS'], zoom: ['Zoom étendu', 'ZE'],
  union: ['Union', 'U'], difference: ['Différence', 'D'], intersection: ['Intersection', 'I'], supprimer: ['Supprimer', 'DEL'], annuler: ['Annuler', 'Z'],
};

// Noms anglais de Rhino et variantes, pour les propositions pendant la frappe
export const NOMS = {
  ligne: ['Line', 'Polyline'], polyligne: ['Polyline'], arc: ['Arc', 'Arc3Pt'], arccentre: ['Arc', 'ArcCenter'], cercle: ['Circle'], rectangle: ['Rectangle'],
  texte: ['Text', 'TextObject', 'Annotation', 'Écrire'], mainlevee: ['Sketch', 'Croquis', 'Crayon', 'Stylet', 'Freehand', 'Dessin libre'], courbe: ['InterpCrv', 'Curve'], courbecp: ['Curve', 'ControlPointCurve'], aligner: ['Align', 'Centrer', 'Alignement'], extruder: ['Extrude', 'ExtrudeCrv', 'Extrusion'], surface: ['PlanarSrf', 'Région', 'Profil', 'Surface fermée'], zoomsel: ['ZoomSelected', 'Zoom sélection'], echelle1d: ['Scale1D', 'Étirer', 'Redimensionner'], pousser: ['Nudge', 'Déplacer de'], deplacer: ['Move'], copier: ['Copy'], rotation: ['Rotate', 'Tourner'], miroir: ['Mirror', 'Symétrie'], echelle: ['Scale'],
  reseau: ['Array'], reseaupolaire: ['ArrayPolar'], decaler: ['Offset', 'Décalage de courbe'], conge: ['Fillet', 'FilletCorners', 'Raccord'], chanfrein: ['Chamfer'], joindre: ['Join'], eclater: ['Explode', 'Décomposer'],
  epaissir: ['OffsetCap', 'Thicken', 'Épaisseur'], courbebool: ['CurveBoolean', 'Curve booléenne', 'Courbe booléenne'], union: ['BooleanUnion', 'Booléen union'], difference: ['BooleanDifference', 'Booléen différence'],
  intersection: ['BooleanIntersection', 'Booléen intersection'], points: ['PointsOn'], toutsel: ['SelAll'], zoom: ['ZoomExtents', 'ZEA'], supprimer: ['Delete', 'Effacer'], annuler: ['Undo'],
};

// Barre d'outils regroupée (comme les panneaux de Fusion 360 / Rhino) et icônes
export const BARRE = [
  ['', ['selection']],
  ['Créer', ['mainlevee', 'ligne', 'rectangle', 'cercle', 'arc', 'arccentre', 'courbe', 'courbecp', 'texte']],
  ['Modifier', ['deplacer', 'copier', 'rotation', 'miroir', 'echelle', 'echelle1d', 'aligner', 'points', 'grouper', 'degrouper', 'recuperer']],
  ['Répéter', ['reseau', 'reseaupolaire']],
  ['Courbes', ['decaler', 'conge', 'chanfrein', 'joindre', 'eclater', 'epaissir']],
  ['3D', ['extruder', 'surface']],
  ['Combiner', ['courbebool', 'union', 'difference', 'intersection']],
  ['', ['annuler', 'supprimer']],
];
const I = (d) => `<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const ICONES = {
  ligne: I('<path d="M4 16 L16 4"/><circle cx="4" cy="16" r="1.6" fill="currentColor"/><circle cx="16" cy="4" r="1.6" fill="currentColor"/>'),
  polyligne: I('<path d="M3 16 L8 6 L13 13 L17 4"/>'),
  rectangle: I('<rect x="3" y="5" width="14" height="10" rx=".5"/>'),
  cercle: I('<circle cx="10" cy="10" r="6.5"/><circle cx="10" cy="10" r=".8" fill="currentColor"/>'),
  arc: I('<path d="M3 15 A8 8 0 0 1 17 15"/><circle cx="3" cy="15" r="1.3" fill="currentColor"/><circle cx="10" cy="7.1" r="1.3" fill="currentColor"/><circle cx="17" cy="15" r="1.3" fill="currentColor"/>'),
  arccentre: I('<path d="M16 10 A6 6 0 0 0 10 4"/><path d="M10 10 L16 10 M10 10 L10 4" stroke-dasharray="1.5 1.5"/><circle cx="10" cy="10" r="1.2" fill="currentColor"/>'),
  courbe: I('<path d="M2 15 C6 2 12 18 18 5"/>'),
  mainlevee: I('<path d="M2.5 15.5 C4 12 5 14 7 11 S10 12 12 8.5"/><path d="M12.5 9.5 L16.5 3.5 L18 4.5 L14 10.5 L12 11.5 Z" fill="currentColor" fill-opacity=".2"/>'),
  courbecp: I('<path d="M2 15 C6 2 12 18 18 5"/><path d="M2 15 L6 2 L12 18 L18 5" stroke-dasharray="1.2 1.6" stroke-width="1"/>'),
  deplacer: I('<path d="M10 2 V18 M2 10 H18 M10 2 L8 4 M10 2 L12 4 M10 18 L8 16 M10 18 L12 16 M2 10 L4 8 M2 10 L4 12 M18 10 L16 8 M18 10 L16 12"/>'),
  copier: I('<rect x="3" y="3" width="9" height="9"/><rect x="8" y="8" width="9" height="9" fill="var(--surface)"/>'),
  rotation: I('<path d="M16 10 A6 6 0 1 1 13 4.8"/><path d="M13 2 L13.2 5 L16 5.2"/>'),
  miroir: I('<path d="M10 2 V18" stroke-dasharray="2 1.5"/><path d="M8 5 L3 15 H8 Z"/><path d="M12 5 L17 15 H12 Z"/>'),
  echelle: I('<rect x="3" y="11" width="6" height="6"/><rect x="3" y="3" width="14" height="14" stroke-dasharray="2 1.5"/><path d="M9 11 L15 5 M15 5 H11.5 M15 5 V8.5"/>'),
  reseau: I('<rect x="2.5" y="4" width="4" height="4"/><rect x="8" y="4" width="4" height="4"/><rect x="13.5" y="4" width="4" height="4"/><rect x="2.5" y="12" width="4" height="4"/><rect x="8" y="12" width="4" height="4"/><rect x="13.5" y="12" width="4" height="4"/>'),
  reseaupolaire: I('<circle cx="10" cy="3.5" r="1.6"/><circle cx="16" cy="8" r="1.6"/><circle cx="13.7" cy="15.5" r="1.6"/><circle cx="6.3" cy="15.5" r="1.6"/><circle cx="4" cy="8" r="1.6"/><circle cx="10" cy="10" r=".7" fill="currentColor"/>'),
  decaler: I('<path d="M3 15 C7 5 13 5 17 15"/><path d="M3 10.5 C7 1 13 1 17 10.5" stroke-dasharray="2 1.5"/>'),
  conge: I('<path d="M4 17 V10 A6 6 0 0 1 10 4 H17"/><path d="M4 10 V4 H10" stroke-dasharray="1.5 1.5" stroke-width="1"/>'),
  chanfrein: I('<path d="M4 17 V9 L9 4 H17"/><path d="M4 9 V4 H9" stroke-dasharray="1.5 1.5" stroke-width="1"/>'),
  joindre: I('<path d="M3 14 L10 7 L17 14"/><circle cx="10" cy="7" r="2" fill="currentColor"/>'),
  eclater: I('<path d="M3 15 L8.5 9.5 M11.5 9.5 L17 15 M10 4 V7"/>'),
  epaissir: I('<path d="M3 14 C7 6 13 6 17 14"/><path d="M3 17 C7 9 13 9 17 17"/><path d="M3 14 V17 M17 14 V17"/>'),
  echelle1d: I('<rect x="3" y="7" width="8" height="6"/><rect x="3" y="7" width="14" height="6" stroke-dasharray="2 1.5"/><path d="M12 10 H17 M15 8 L17 10 L15 12"/>'),
  selection: I('<path d="M5 3 L15 11 L10.5 12 L13 17 L11 18 L8.5 13 L5 16 Z" fill="currentColor" fill-opacity=".15"/>'),
  aligner: I('<path d="M10 2 V18" stroke-dasharray="2 1.5"/><rect x="4" y="4" width="12" height="4"/><rect x="6.5" y="12" width="7" height="4"/>'),
  recuperer: I('<path d="M3 5 L12 3 L17 9 L14 17 L4 15 Z" stroke-dasharray="2.5 2"/><path d="M6 8 L12 6.5 L14.5 10 L12.5 14 L6.5 12.5 Z"/>'),
  grouper: I('<rect x="2.5" y="2.5" width="15" height="15" rx="1.5" stroke-dasharray="2.5 2"/><rect x="5" y="5" width="5" height="5"/><circle cx="12.5" cy="12.5" r="2.8"/>'),
  degrouper: I('<rect x="3" y="3" width="6" height="6"/><circle cx="13.5" cy="13.5" r="3"/><path d="M12 4 L17 4 M3 16 L8 16" stroke-dasharray="2 1.5"/>'),
  surface: I('<rect x="2.5" y="3.5" width="15" height="13" rx="2"/><rect x="5.5" y="6.5" width="9" height="7" rx="1"/><path d="M2.5 6 L5.5 9 M2.5 10 L5.5 13 M4 15 L6 13.5 M14.5 6.5 L17.5 3.5 M14.5 10 L17.5 7 M14.5 13.5 L17 11" stroke-width="1"/>'),
  extruder: I('<path d="M3 15 L9 18 L17 14 L11 11 Z"/><path d="M3 15 V8 L11 4 L17 7 V14 M3 8 L9 11 L17 7 M9 11 V18" stroke-width="1.2"/><path d="M14 2 V6 M12.5 3.5 L14 2 L15.5 3.5" stroke-width="1.2"/>'),
  courbebool: I('<circle cx="7.5" cy="8" r="5"/><circle cx="12.5" cy="8" r="5"/><path d="M10 3.7 A5 5 0 0 1 10 12.3 A5 5 0 0 1 10 3.7" fill="currentColor"/><path d="M14 13 L18 16 L16 16.4 L15 18 Z" fill="currentColor"/>'),
  points: I('<path d="M3 15 L7 5 L13 15 L17 5" stroke-dasharray="2 1.5" stroke-width="1"/><rect x="1.7" y="13.7" width="2.6" height="2.6" fill="currentColor"/><rect x="5.7" y="3.7" width="2.6" height="2.6" fill="currentColor"/><rect x="11.7" y="13.7" width="2.6" height="2.6" fill="currentColor"/><rect x="15.7" y="3.7" width="2.6" height="2.6" fill="currentColor"/>'),
  union: I('<path d="M8 4.5 A5.5 5.5 0 1 0 8 15.5 A5.5 5.5 0 1 0 12 4.5 A5.5 5.5 0 0 0 8 4.5" fill="currentColor" fill-opacity=".25"/>'),
  difference: I('<circle cx="8" cy="10" r="5.5" fill="currentColor" fill-opacity=".25"/><circle cx="12" cy="10" r="5.5" fill="var(--surface)"/>'),
  intersection: I('<circle cx="8" cy="10" r="5.5"/><circle cx="12" cy="10" r="5.5"/><path d="M10 5.3 A5.5 5.5 0 0 1 10 14.7 A5.5 5.5 0 0 1 10 5.3" fill="currentColor" fill-opacity=".4"/>'),
  annuler: I('<path d="M5 8 H13 A4 4 0 0 1 13 16 H8"/><path d="M8 5 L5 8 L8 11"/>'),
  supprimer: I('<path d="M4 6 H16 M8 6 V4 H12 V6 M6 6 L7 17 H13 L14 6"/>'),
  texte: I('<path d="M4 5 V3.5 H16 V5 M10 3.5 V16.5 M7.5 16.5 H12.5"/>'),
  select: I('<path d="M5 3 L15 11 L10.5 12 L13 17 L11 18 L8.5 13 L5 16 Z"/>'),
};

class Annule extends Error {}

// ---------- Calques d'esquisse (arborescence, couleur, visible, verrouillé), comme les calques de Rhino
// thème sombre : fond anthracite, encres trop foncées éclaircies
const sombre = () => document.documentElement.classList.contains('sombre');
const encre = (c) => { if (!sombre() || !/^#[0-9a-f]{6}$/i.test(c || '')) return c; const n = parseInt(c.slice(1), 16), l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; return l < 0.3 ? '#e2ddd5' : c; };
const fondCad = () => (sombre() ? '#1a1c1f' : '#fbfaf8');
export const COULEURS_CALQUES = ['#2f6fb3', '#c0392b', '#3c8c4a', '#d68910', '#7a4fa0', '#16a085', '#8d6e63', '#24221f'];
export const Calques = {
  preparer(etat) {
    etat.calques ||= [];
    if (!etat.calques.length) etat.calques.push({ id: 'C0', nom: 'Calque 0', couleur: COULEURS_CALQUES[0], visible: true, verrou: false, parent: null });
    if (!etat.calques.some((c) => c.id === etat.calqueActif)) etat.calqueActif = etat.calques[0].id;
    for (const e of etat.entites || []) if (!e.calque || !etat.calques.some((c) => c.id === e.calque)) e.calque = etat.calques[0].id;
  },
  de(etat, e) { if (!etat.calques?.length) return null; return etat.calques.find((c) => c.id === e.calque) || etat.calques[0]; },
  // un calque caché cache aussi ses sous-calques
  chaine(etat, c) { const l = []; for (let x = c, n = 0; x && n < 20; x = etat.calques.find((y) => y.id === x.parent), n++) l.push(x); return l; },
  // un objet peut aussi être masqué (e.masque) ou verrouillé (e.bloque) seul, depuis sa ligne dans l'arbre des calques
  visible(etat, e) { if (e?.masque) return false; const c = Calques.de(etat, e); return !c || Calques.chaine(etat, c).every((x) => x.visible !== false); },
  verrouille(etat, e) { if (e?.bloque) return true; const c = Calques.de(etat, e); return !!c && Calques.chaine(etat, c).some((x) => x.verrou); },
  couleur(etat, e) { return Calques.de(etat, e)?.couleur || COULEURS_CALQUES[0]; },
  fond(coul) { const n = parseInt(coul.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},.16)`; },
};

// Alignement d'une boîte b sur une référence : déplacement (dx, dy) à appliquer
export const SENS_ALIGN = { H: 'sur la même horizontale', V: 'sur la même verticale', C: 'centré', L: 'aligné à gauche', R: 'aligné à droite', T: 'aligné en haut', B: 'aligné en bas' };
const SYMBOLE_ALIGN = { H: '‖', V: '═', C: '⊕', L: '⇤', R: '⇥', T: '⤒', B: '⤓' };
function deplacementAlign(sens, decal, ref, b) {
  const cx = (ref.x0 + ref.x1) / 2, cy = (ref.y0 + ref.y1) / 2, bx = (b.x0 + b.x1) / 2, by = (b.y0 + b.y1) / 2;
  return { H: [cx - bx + decal, 0], V: [0, cy - by + decal], C: [cx - bx, cy - by], L: [ref.x0 - b.x0 + decal, 0], R: [ref.x1 - b.x1 - decal, 0], T: [0, ref.y1 - b.y1 - decal], B: [0, ref.y0 - b.y0 + decal] }[sens];
}

export class EditeurCAD {
  static boite(e) { return G.boite(e); }
  constructor({ svg, invite, saisie, etat, reglages, onChange, onSelection, onCoord, onCommande, historique, onExtruder, histoire, onEditer, onApercu }) {
    Object.assign(this, { svg, invite, saisie, etat, reglages, onChange, onSelection, onCoord, onCommande, barreHistorique: historique, onExtruder, histoire, onEditer, onApercu });
    this.vue = { x: -200, y: -1400, w: 2600, h: 1600 };
    this.sel = [];
    this.historique = [];
    this.attente = null; // { type:'point'|'nombre'|'entite', resoudre, rejeter, options }
    this.curseur = [0, 0];
    this.dernier = null;
    this.apercu = null;
    this.contrainteAngle = null;
    etat.entites ||= [];
    etat.contraintes ||= [];
    etat.compteur ||= 0;
    Calques.preparer(etat);
    this.propositions = [];
    this.journaliser();
    this.liste = document.createElement('div');
    this.liste.className = 'cad-propositions';
    this.liste.hidden = true;
    saisie.parentElement.appendChild(this.liste);
    this.brancher();
    this.inviteRepos();
  }

  // ---------- utilitaires
  get mmParPx() { return this.vue.w / Math.max(1, this.svg.clientWidth); }
  nouvelId() { return 'E' + ++this.etat.compteur; }
  ajouter(e) { const n = { ...e, id: this.nouvelId() }; if (this.planActif && !n.plan) n.plan = { ...this.planActif }; if (!n.calque || !this.etat.calques.some((c) => c.id === n.calque)) n.calque = this.etat.calqueActif; this.etat.entites.push(n); return n; }
  // calques : ce qui est caché n'est ni dessiné ni accroché ; ce qui est verrouillé est dessiné mais ne se sélectionne pas
  // une surface choisie entre des traits (meta.profil) ne se dessine pas : c'est l'esquisse d'origine qu'on voit
  // esquisse sur une face (planActif) : on ne voit et ne touche que les tracés de ce plan, plus les bords de la face (reference)
  affichees() { const k = this.planActif && G.clePlan(this.planActif); return this.etat.entites.filter((e) => Calques.visible(this.etat, e) && (!e.meta?.profil || this.sel.includes(e.id)) && (!k || G.clePlan(e.plan) === k)); }
  cliquables() { return this.affichees().filter((e) => !Calques.verrouille(this.etat, e)); }
  entite(id) { return this.etat.entites.find((e) => e.id === id); }
  versEcran([x, y]) { const pt = this.svg.createSVGPoint(); pt.x = x; pt.y = -y; const q = pt.matrixTransform(this.svg.getScreenCTM()); return [q.x, q.y]; }
  selectionnees() { return this.sel.map((id) => this.entite(id)).filter(Boolean); }
  // Historique des étapes : une étape par commande terminée, on peut revenir à n'importe laquelle d'un clic
  memoriser() {}
  journaliser() {
    this.etat.contraintes ||= [];
    // historique commun à toute l'application (Dessin + 3D) : l'hôte prend une photo du projet
    if (this.histoire) { const nom = this.libelle || COMMANDES[this.commande]?.[0]; this.libelle = null; return this.histoire.noter(nom); }
    const s = JSON.stringify({ e: this.etat.entites, c: this.etat.contraintes });
    if (this.journalDe !== this.etat) {
      this.journalDe = this.etat;
      const j = this.etat.journal;
      if (j?.etapes?.length && j.etapes[Math.min(j.pos, j.etapes.length - 1)]?.etat === s) { this.journal = j.etapes; this.pos = Math.min(j.pos, j.etapes.length - 1); }
      else { this.journal = [{ nom: 'Début', etat: s }]; this.pos = 0; }
      this.etat.journal = { etapes: this.journal, pos: this.pos };
      return this.afficherHistorique();
    }
    if (s === this.journal[this.pos].etat) { this.libelle = null; return; }
    this.journal = this.journal.slice(0, this.pos + 1);
    this.journal.push({ nom: this.libelle || COMMANDES[this.commande]?.[0] || 'Modification', etat: s });
    if (this.journal.length > 60) this.journal.splice(1, this.journal.length - 60);
    this.pos = this.journal.length - 1;
    this.etat.journal = { etapes: this.journal, pos: this.pos };
    this.libelle = null;
    this.afficherHistorique();
  }
  allerA(i) {
    if (this.histoire) return this.histoire.allerA(i);
    if (this.journalDe !== this.etat || i < 0 || i >= this.journal.length || i === this.pos) return;
    if (this.attente) { this.attente.rejeter(new Annule()); this.attente = null; this.apercu = null; }
    this.pos = i;
    this.etat.journal = { etapes: this.journal, pos: i };
    const j = JSON.parse(this.journal[i].etat);
    this.etat.entites = j.e; this.etat.contraintes = j.c || [];
    this.sel = [];
    this.onChange?.(); this.dessiner(); this.onSelection?.([]);
    this.afficherHistorique();
  }
  // change de projet : l'éditeur reprend l'esquisse du nouveau projet et son historique
  changerEtat(etat) {
    if (this.attente) { this.attente.rejeter(new Annule()); this.attente = null; this.apercu = null; }
    etat.entites ||= []; etat.contraintes ||= []; etat.compteur ||= 0;
    Calques.preparer(etat);
    this.etat = etat; this.sel = this.sel.filter((id) => etat.entites.some((e) => e.id === id)); this.journalDe = null;
    this.journaliser(); this.inviteRepos(); this.dessiner(); this.onSelection?.([]);
  }
  // une commande en cours est abandonnée avant de revenir en arrière
  abandonner() { if (this.attente) { this.attente.rejeter(new Annule()); this.attente = null; this.apercu = null; } }
  annuler() { if (this.histoire) { this.abandonner(); return this.histoire.annuler(); } this.allerA(this.pos - 1); }
  refaire() { if (this.histoire) { this.abandonner(); return this.histoire.refaire(); } this.allerA(this.pos + 1); }
  afficherHistorique() {
    const b = this.barreHistorique;
    if (!b || this.histoire) return;
    b.innerHTML = '<span class="titre">Étapes</span>' + this.journal.map((x, i) => `<button data-etape="${i}" class="${i === this.pos ? 'ici' : i > this.pos ? 'apres' : ''}" title="${i > this.pos ? 'Étape annulée : clique pour la refaire' : 'Revenir à cette étape'}">${i ? `<i>${i}</i>` : ''}${x.nom}</button>`).join('');
    b.querySelectorAll('[data-etape]').forEach((x) => (x.onclick = () => this.allerA(+x.dataset.etape)));
    b.scrollLeft = b.scrollWidth;
  }
  // Contraintes : chaque forme contrainte est replacée sur sa référence après chaque modification
  // (plusieurs passes pour les chaînes : A suit B qui suit C). Une contrainte dont une forme a disparu est retirée.
  appliquerContraintes() {
    const C = (this.etat.contraintes ||= []);
    this.etat.contraintes = C.filter((c) => this.entite(c.cible) && this.entite(c.ref) && c.cible !== c.ref);
    // anciennes contraintes (H = même hauteur avant) : passées au sens de Rhino (H = centre horizontal)
    for (const c of this.etat.contraintes) if (!c.v) { if (c.sens === 'H') c.sens = 'V'; else if (c.sens === 'V') c.sens = 'H'; c.v = 2; }
    for (let passe = 0; passe < 6; passe++) {
      let bouge = false;
      for (const c of this.etat.contraintes) {
        const e = this.entite(c.cible), [dx, dy] = deplacementAlign(c.sens, c.decal || 0, G.boite(this.entite(c.ref)), G.boite(e));
        if (Math.abs(dx) > 1e-9 || Math.abs(dy) > 1e-9) { this.remplacer(e, G.transformer(e, G.translation(dx, dy), { conserveRect: true })); bouge = true; }
      }
      if (!bouge) break;
    }
  }
  contraintesDe(id) { return (this.etat.contraintes || []).filter((c) => c.cible === id || c.ref === id); }
  retirerContrainte(c) { this.etat.contraintes = this.etat.contraintes.filter((x) => x !== c); this.libelle = 'Contrainte retirée'; this.valider(); }
  // l'étape de l'historique est prise tout de suite (une action = une étape, même enchaînée très vite)
  valider() { this.appliquerContraintes(); this.journaliser(); this.onChange?.(); this.histoire?.prendre?.(); this.dessiner(); this.onSelection?.(this.selectionnees()); }
  // les options entre parenthèses se cliquent aussi, comme dans Rhino
  message(t) {
    this.invite.innerHTML = String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\b([A-Z]) ?: ?([^·)]+)/g, '<button class="opt" data-opt="$1"><b>$1</b> $2</button>');
    this.invite.querySelectorAll('[data-opt]').forEach((x) => (x.onclick = () => { this.interpreterSaisie(x.dataset.opt); }));
  }
  inviteRepos() { this.message('Commande'); }

  pointEcran(e) {
    const pt = this.svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(this.svg.getScreenCTM().inverse());
    return [p.x, -p.y];
  }

  // ---------- accrochages
  accrocher(brut, shift, ignorer = null) {
    const tol = 10 * this.mmParPx, R = this.reglages;
    const o = this.attente?.options || {};
    const base = this.glisse?.deplacer ? this.glisse.depart : o.base;
    ignorer = ignorer || o.ignorer;
    let p = brut, dir = null;
    // Angle tapé (<45), sinon Ortho (F8, ou Maj maintenue qui l'inverse) ; pour une rotation, les pas de 90° partent de la référence
    if (base && this.contrainteAngle !== null) dir = this.contrainteAngle;
    else if (base && !!R.ortho !== !!shift) {
      const pas = (R.angleOrtho || 90) * DEG, ref = o.angleRef || 0;
      dir = ref + Math.round((Math.atan2(brut[1] - base[1], brut[0] - base[0]) - ref) / pas) * pas;
    }
    const surAxe = (q) => { const u = [Math.cos(dir), Math.sin(dir)], l = (q[0] - base[0]) * u[0] + (q[1] - base[1]) * u[1]; return [base[0] + l * u[0], base[1] + l * u[1]]; };
    if (dir !== null) p = surAxe(brut);
    if (o.angulaire && dir !== null) return { pt: p, type: null };
    const proches = [...this.affichees(), ...(this.reference || [])].filter((e) => {
      if (ignorer && ignorer.includes(e.id)) return false;
      const b = G.boite(e);
      return brut[0] > b.x0 - tol && brut[0] < b.x1 + tol && brut[1] > b.y0 - tol && brut[1] < b.y1 + tol;
    });
    this.centresVus = R.osnap.centre ? proches.flatMap((e) => G.pointsCles(e).centre).slice(0, 12) : [];
    const cands = [];
    const ajouter = (type, pt) => { const d = Math.hypot(pt[0] - brut[0], pt[1] - brut[1]); if (d < tol) cands.push({ type, pt, d }); };
    for (const e of proches) {
      const k = G.pointsCles(e);
      if (R.osnap.fin) { k.fin.forEach((q) => ajouter('fin', q)); if (this.sel.includes(e.id)) k.controle.forEach((q) => ajouter('point', q)); }
      if (R.osnap.milieu) k.milieu.forEach((q) => ajouter('milieu', q));
      if (R.osnap.centre) k.centre.forEach((q) => ajouter('centre', q));
      if (R.osnap.quadrant) k.quadrant.forEach((q) => ajouter('quadrant', q));
      if (base && R.osnap.tangente) {
        if (e.type === 'cercle') G.pointsTangents(base, e.cx, e.cy, e.r).forEach((q) => ajouter('tangente', q));
        if (e.type === 'arc') G.pointsTangents(base, e.c[0], e.c[1], e.r).forEach((q) => ajouter('tangente', q));
      }
    }
    // points déjà posés de la commande en cours (pour refermer sur le point de départ)
    (this.attente?.options?.pointsTemp || []).forEach((q, i) => ajouter(i === 0 ? 'depart' : 'fin', q));
    const segs = proches.flatMap((e) => G.segments(e).filter(([a, b]) => Math.min(a[0], b[0]) < brut[0] + tol && Math.max(a[0], b[0]) > brut[0] - tol && Math.min(a[1], b[1]) < brut[1] + tol && Math.max(a[1], b[1]) > brut[1] - tol).map((s) => ({ s, e })));
    if (R.osnap.intersection) for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
      if (segs[i].e === segs[j].e && G.echantillonner(segs[i].e)[0]?.pts.length > 2) continue;
      const q = G.intersectionSegments(segs[i].s, segs[j].s);
      if (q) ajouter('intersection', q);
    }
    if (base && R.osnap.perpendiculaire) for (const { s } of segs) { const q = G.piedPerpendiculaire(base, s); if (q) ajouter('perpendiculaire', q); }
    // priorité au point de départ (fermeture), puis au plus proche
    cands.sort((a, b) => (a.type === 'depart' ? -1 : 0) - (b.type === 'depart' ? -1 : 0) || a.d - b.d);
    if (cands.length) return { pt: this.contrainteAngle !== null && base ? surAxe(cands[0].pt) : cands[0].pt, type: cands[0].type };
    if (o.angulaire) {
      // pas d'accroche : l'angle suit la souris au dixième de degré, exactement comme affiché
      const ref = o.angleRef || 0, l = Math.hypot(p[0] - base[0], p[1] - base[1]);
      const a = ref + (Math.round((tourne(Math.atan2(p[1] - base[1], p[0] - base[0]) - ref) / DEG) * 10) / 10) * DEG;
      return { pt: [base[0] + l * Math.cos(a), base[1] + l * Math.sin(a)], type: null };
    }
    if (R.osnap.proche && segs.length) {
      const q = segs.map(({ s }) => G.projeteSurSegment(brut, s)).sort((a, b) => Math.hypot(a[0] - brut[0], a[1] - brut[1]) - Math.hypot(b[0] - brut[0], b[1] - brut[1]))[0];
      if (Math.hypot(q[0] - brut[0], q[1] - brut[1]) < tol * 0.6) return { pt: q, type: 'proche' };
    }
    // repères d'alignement (comme SmartTrack) : même x ou même y qu'un point clé
    const guides = {};
    if (R.reperes) {
      const cles = proches.length < 60 ? this.affichees().flatMap((e) => { const k = G.pointsCles(e); return [...k.fin, ...k.centre, ...k.milieu]; }) : [];
      if (base) cles.push(base);
      for (const q of cles) {
        if (Math.abs(q[0] - p[0]) < tol * 0.5 && !guides.x) { guides.x = q; }
        if (Math.abs(q[1] - p[1]) < tol * 0.5 && !guides.y) { guides.y = q; }
      }
      if (dir !== null) {
        // sous contrainte d'angle, le repère ne fait que glisser le point le long de l'axe
        const c = Math.cos(dir), sn = Math.sin(dir);
        if (guides.x && guides.x !== base && Math.abs(c) > 0.02) { p = [guides.x[0], base[1] + ((guides.x[0] - base[0]) / c) * sn]; delete guides.y; }
        else if (guides.y && guides.y !== base && Math.abs(sn) > 0.02) { p = [base[0] + ((guides.y[1] - base[1]) / sn) * c, guides.y[1]]; delete guides.x; }
        else { delete guides.x; delete guides.y; }
      }
      if (guides.x) p = [guides.x[0], p[1]];
      if (guides.y) p = [p[0], guides.y[1]];
      if (guides.x || guides.y) return { pt: p, type: 'repere', guides };
    }
    if (R.osnap.grille && dir !== null) {
      const g = R.grille || 5, l = Math.round(Math.hypot(p[0] - base[0], p[1] - base[1]) / g) * g, sg = Math.sign((p[0] - base[0]) * Math.cos(dir) + (p[1] - base[1]) * Math.sin(dir)) || 1;
      p = [base[0] + sg * l * Math.cos(dir), base[1] + sg * l * Math.sin(dir)];
    } else if (R.osnap.grille) { const g = R.grille || 5; p = [Math.round(p[0] / g) * g, Math.round(p[1] / g) * g]; }
    return { pt: p, type: null };
  }

  // ---------- attentes (commandes)
  demanderPoint(texte, options = {}) {
    this.message(texte);
    this.contrainteAngle = null;
    return new Promise((resoudre, rejeter) => {
      this.attente = { type: 'point', resoudre, rejeter, options };
      this.accroche = this.accrocher(this.curseur, this.maj);
      this.dessiner();
    });
  }
  demanderNombre(texte, defaut) {
    this.message(`${texte}${defaut !== undefined ? ` <${fmt(defaut)}>` : ''}`);
    return new Promise((resoudre, rejeter) => { this.attente = { type: 'nombre', resoudre, rejeter, options: { defaut } }; this.saisie.focus(); });
  }
  demanderChoix(texte, choix, defaut) {
    this.message(texte);
    return new Promise((resoudre, rejeter) => { this.attente = { type: 'choix', resoudre, rejeter, options: { choix, defaut, texte } }; this.saisie.focus(); });
  }
  demanderTexte(texte, defaut = '') {
    this.message(texte);
    return new Promise((resoudre, rejeter) => { this.attente = { type: 'texte', resoudre, rejeter, options: { defaut } }; this.saisie.value = defaut; this.saisie.focus(); this.saisie.select(); });
  }
  demanderEntite(texte, filtre = () => true, options = {}) {
    this.message(texte);
    return new Promise((resoudre, rejeter) => { this.attente = { type: 'entite', resoudre, rejeter, options: { filtre, ...options } }; });
  }
  // multi : chaque clic ajoute un objet, Entrée (ou clic droit) valide
  async demanderSelection(texte, { multi = false, min = 1 } = {}) {
    if (this.sel.length >= min) return this.selectionnees();
    this.message(multi ? `${texte}, puis Entrée` : texte);
    await new Promise((resoudre, rejeter) => { this.attente = { type: 'selection', resoudre, rejeter, options: { multi } }; });
    if (!this.sel.length) throw new Annule();
    return this.selectionnees();
  }
  resoudre(v) { const a = this.attente; this.attente = null; this.apercu = null; a?.resoudre(v); }

  pointTape(t) {
    const a = this.attente;
    if (!a || a.type !== 'point' || a.options.surNombre || !/^\s*[-@<\d]/.test(t)) return null;
    const r = this.resoudre, m = this.message, c = this.contrainteAngle;
    let res = null;
    this.resoudre = (v) => { res = v; }; this.message = () => {};
    try { this.interpreterSaisie(t); } catch { res = null; } finally { this.resoudre = r; this.message = m; this.contrainteAngle = c; }
    return Array.isArray(res) ? res : null;
  }
  interpreterSaisie(t) {
    const a = this.attente;
    const s = t.trim().replace(/[\s°]+/g, '');
    if (!a) {
      if (!t.trim()) { if (this.derniereCommande) this.lancer(this.derniereCommande); return; }
      const cmd = this.trouverCommande(t.trim());
      if (cmd) { this.lancer(cmd); } else this.message(`Commande inconnue : « ${t} »`);
      return;
    }
    if (a.type === 'texte') { if (t.trim()) this.resoudre(t.trim()); else if (a.options.defaut) this.resoudre(a.options.defaut); return; }
    if (a.type === 'nombre') {
      if (s === '' && a.options.defaut !== undefined) return this.resoudre(a.options.defaut);
      const n = parseFloat(s.replace(',', '.'));
      if (!isNaN(n)) return this.resoudre(n);
      return;
    }
    if (a.type === 'choix') {
      const k = s.toUpperCase();
      if (a.options.choix[k] !== undefined) return this.resoudre(a.options.choix[k]);
      if (s === '' && a.options.defaut !== undefined) return this.resoudre(a.options.defaut);
      return this.message(`${a.options.texte} — tape une des lettres proposées`);
    }
    const o = a.options;
    // un nom de commande complet tapé pendant une commande la remplace
    const autre = s.length > 2 && !/\d/.test(s) && this.trouverCommande(t.trim());
    if (autre) { this.lancer(autre); return; }
    if (a.type === 'selection') { if (s === '') this.resoudre(true); return; }
    if (o.surNombre && /^\d+(?:[.,]\d+)?$/.test(s)) { this.message(o.surNombre(parseFloat(s.replace(',', '.')))); this.dessiner(); return; }
    if (a.type === 'entite') { if (s === '') this.echap(); return; }
    if (a.type !== 'point') return;
    const cle = s.toUpperCase();
    if (o.choix?.[cle]) return this.resoudre({ choix: o.choix[cle] });
    if (o.valeur && /^[rR]\d+(?:[.,]\d+)?$/.test(s)) return this.resoudre({ rayon: parseFloat(s.slice(1).replace(',', '.')) });
    if (o.valeur && /^-?\d+(?:[.,]\d+)?$/.test(s)) return this.resoudre({ valeur: parseFloat(s.replace(',', '.')) });
    if (o.rayon && o.base && /^[dD]\d+(?:[.,]\d+)?$/.test(s)) return this.resoudre([o.base[0] + parseFloat(s.slice(1).replace(',', '.')) / 2, o.base[1]]);
    if (s === '') return a.options.finEntree ? this.resoudre(null) : undefined;
    if (/^[fFcC]$/.test(s) && a.options.fermer) return this.resoudre('fermer');
    const base = o.base ?? o.baseSaisie;
    const num = (x) => parseFloat(x.replace(',', '.'));
    const N = '(-?\\d+(?:\\.\\d+)?)';
    let m;
    // direction : vers le curseur (dernière position dans la zone de dessin)
    const direction = () => {
      const cible = this.accroche?.pt || this.curseur;
      let dx = cible[0] - base[0], dy = cible[1] - base[1];
      const l = Math.hypot(dx, dy);
      return l < 1e-6 ? [1, 0] : [dx / l, dy / l];
    };
    if ((m = s.match(/^<(-?[\d.,]+)$/))) { this.contrainteAngle = (num(m[1]) * Math.PI) / 180; this.message(`Angle bloqué à ${m[1]}° : longueur`); return; }
    if (base && (m = s.match(new RegExp(`^[@rR]${N}<${N}$`)))) { const d = num(m[1]), an = (num(m[2]) * Math.PI) / 180; return this.resoudre([base[0] + d * Math.cos(an), base[1] + d * Math.sin(an)]); }
    // deux nombres séparés par , ; x * ou espace
    const paire = t.trim().match(new RegExp(`^(@?)\\s*${N}\\s*[,;xX*\\s]\\s*${N}$`));
    if (paire) {
      const u = num(paire[2]), v = num(paire[3]);
      if (a.options.rect && base) {
        // rectangle : largeur × hauteur depuis le 1er coin, du côté où se trouve le curseur
        const sx = Math.sign((this.curseur[0] - base[0]) || 1), sy = Math.sign((this.curseur[1] - base[1]) || 1);
        return this.resoudre([base[0] + sx * Math.abs(u), base[1] + sy * Math.abs(v)]);
      }
      if (paire[1] && base) return this.resoudre([base[0] + u, base[1] + v]);
      return this.resoudre([u, v]);
    }
    if ((m = s.match(/^-?\d+(?:[.,]\d+)?$/))) {
      const d = num(s);
      if (a.options.rect && base) return this.resoudre({ longueur: d });
      if (a.options.rayon && base) return this.resoudre([base[0] + d, base[1]]);
      if (!base) return this.message('Clique le premier point (ou tape x,y)');
      const [dx, dy] = direction();
      return this.resoudre([base[0] + dx * d, base[1] + dy * d]);
    }
    this.message(`« ${t.trim()} » non compris`);
  }

  trouverCommande(t) {
    const x = norme(t);
    if (!x) return null;
    if (COMMANDES[x]) return x;
    return Object.keys(COMMANDES).find((k) => norme(COMMANDES[k][1]) === x) || Object.keys(COMMANDES).find((k) => norme(COMMANDES[k][0]) === x || (NOMS[k] || []).some((n) => norme(n) === x)) || null;
  }
  // Propositions pendant la frappe : nom français, nom Rhino ou raccourci
  proposer() {
    const brut = this.saisie.value, x = norme(brut), mots = brut.split(/\s+/).map(norme).filter(Boolean);
    if (!x || /^[\d@<.,-]/.test(brut.trim()) || (this.attente && x.length < 2) || this.attente?.type === 'texte') this.propositions = [];
    else {
      this.propositions = Object.keys(COMMANDES).map((k) => {
        const noms = [COMMANDES[k][0], k, ...(NOMS[k] || [])].map(norme);
        const note = norme(COMMANDES[k][1]) === x ? 0 : noms.some((n) => n === x) ? 1 : noms.some((n) => n.startsWith(x)) ? 2 : noms.some((n) => n.includes(x)) ? 3 : mots.every((m) => noms.some((n) => n.includes(m))) ? 4 : 9;
        return { k, note };
      }).filter((c) => c.note < 9).sort((a, b) => a.note - b.note).slice(0, 8).map((c) => c.k);
    }
    this.choixProp = 0;
    this.afficherPropositions();
  }
  afficherPropositions() {
    const d = this.liste;
    d.hidden = !this.propositions.length;
    d.innerHTML = this.propositions.map((k, i) => `<div data-k="${k}" class="${i === this.choixProp ? 'on' : ''}">${ICONES[k] || '<svg width="20" height="20"></svg>'}<b>${COMMANDES[k][0]}</b><i>${NOMS[k]?.[0] || ''}</i><kbd>${COMMANDES[k][1]}</kbd></div>`).join('');
  }
  fermerPropositions() { this.propositions = []; this.afficherPropositions(); }
  validerSaisie() {
    // Entrée tapée par habitude juste après une lettre de choix (déjà prise) : ignorée
    if (!this.saisie.value.trim() && Date.now() - (this.choixImmediat || 0) < 1500) { this.choixImmediat = 0; return; }
    const t = this.saisie.value, p = this.attente?.type === 'texte' ? null : this.propositions[this.choixProp];
    this.saisie.value = '';
    this.fermerPropositions();
    if (p) { this.lancer(p); } else this.interpreterSaisie(t);
  }

  async lancer(nom) {
    if (this.attente) { this.attente.rejeter(new Annule()); this.attente = null; }
    if (nom === 'annuler') return this.annuler();
    if (nom === 'supprimer') { if (this.sel.length) { this.memoriser(); this.etat.entites = this.etat.entites.filter((e) => !this.sel.includes(e.id)); this.sel = []; this.valider(); } return; }
    this.commande = nom;
    if (!['zoom', 'selection', 'pousser', 'zoomsel'].includes(nom)) this.derniereCommande = nom; // rappelée par Entrée à vide
    const jeton = (this.jeton = (this.jeton || 0) + 1); // une commande interrompue ne doit pas effacer la suivante
    this.onCommande?.(nom);
    try {
      await this['cmd_' + nom]();
    } catch (err) {
      if (!(err instanceof Annule)) { console.error(err); this.note = 'Erreur : ' + err.message; }
    }
    if (jeton !== this.jeton) return;
    this.libelle ||= COMMANDES[nom]?.[0]; // nom de l'étape dans l'historique
    this.commande = null;
    this.apercu = null;
    this.contrainteAngle = null;
    this.onCommande?.(null);
    this.inviteRepos();
    if (this.note) { this.message(this.note); this.note = null; }
    this.valider();
  }

  // ---------- commandes de dessin
  // Ligne continue (comme Fusion / Rhino Polyline) : longueur au clavier, accroche au départ, fermeture automatique
  async cmd_ligne() {
    const pts = [await this.demanderPoint('Début de la ligne')];
    this.dernier = pts[0];
    for (;;) {
      this.apercu = (p) => ({ type: 'poly', pts: [...pts, p] });
      const n = pts.length;
      const p = await this.demanderPoint(n >= 3 ? 'Point suivant ( Fermer=F )' : 'Point suivant',
      { base: pts[n - 1], finEntree: true, fermer: n >= 3, pointsTemp: pts });
      if (p === null) break;
      if (p === 'fermer' || (n >= 3 && Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) < 1e-6)) {
        this.memoriser(); this.sel = [this.ajouter({ type: 'poly', pts, ferme: true }).id];
        this.message('Forme fermée.'); return;
      }
      if (Math.hypot(p[0] - pts[n - 1][0], p[1] - pts[n - 1][1]) < 1e-6) continue;
      pts.push(p); this.dernier = p;
    }
    if (pts.length === 2) { this.memoriser(); this.sel = [this.ajouter({ type: 'ligne', a: pts[0], b: pts[1] }).id]; }
    else if (pts.length > 2) { this.memoriser(); this.sel = [this.ajouter({ type: 'poly', pts, ferme: false }).id]; }
  }
  cmd_polyligne() { return this.cmd_ligne(); }
  // Arc de Rhino : départ, fin, puis un point de l'arc — ou l'angle tapé, ou R300 pour le rayon
  async cmd_arc() {
    const p1 = await this.demanderPoint('Début de l’arc');
    this.apercu = (p) => ({ type: 'ligne', a: p1, b: p });
    let p2;
    do p2 = await this.demanderPoint('Fin de l’arc', { base: p1 }); while (Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) < 1e-6);
    const L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), M = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2], n = [-(p2[1] - p1[1]) / L, (p2[0] - p1[0]) / L];
    const parAngle = (deg) => {
      const cote = Math.sign((this.curseur[0] - M[0]) * n[0] + (this.curseur[1] - M[1]) * n[1]) || 1, h = (L / 2) * Math.tan((deg * DEG) / 4);
      return G.arcTroisPoints(p1, [M[0] + n[0] * h * cote, M[1] + n[1] * h * cote], p2);
    };
    for (;;) {
      this.apercu = (p) => G.arcTroisPoints(p1, p, p2) || { type: 'ligne', a: p1, b: p2 };
      const p = await this.demanderPoint('Point sur l’arc, angle, ou rayon ( R300 )', { valeur: true, infos: (q) => { const a = G.arcTroisPoints(p1, q, p2); return a ? `${fmt(G.balayage(a) / DEG)}°  ·  R ${fmt(a.r)}` : ''; } });
      let arc = null;
      if (Array.isArray(p)) arc = G.arcTroisPoints(p1, p, p2);
      else if (p.rayon !== undefined) { if (p.rayon >= L / 2) arc = parAngle((2 * Math.asin(L / 2 / p.rayon)) / DEG); }
      else if (Math.abs(p.valeur) > 0 && Math.abs(p.valeur) < 360) arc = parAngle(Math.abs(p.valeur));
      if (!arc) continue;
      this.memoriser(); this.sel = [this.ajouter(arc).id];
      return;
    }
  }
  // Arc par centre : centre, départ (rayon), puis la fin au clic ou l'angle tapé ; le sens suit la souris
  async cmd_arccentre() {
    const c = await this.demanderPoint('Centre de l’arc');
    this.apercu = (p) => ({ type: 'cercle', cx: c[0], cy: c[1], r: Math.hypot(p[0] - c[0], p[1] - c[1]) });
    let d;
    do d = await this.demanderPoint('Début de l’arc, ou rayon', { base: c }); while (Math.hypot(d[0] - c[0], d[1] - c[1]) < 1e-6);
    const r = Math.hypot(d[0] - c[0], d[1] - c[1]), a0 = Math.atan2(d[1] - c[1], d[0] - c[0]);
    let cumul = 0;
    const suivre = (p) => {
      const a = tourne(Math.atan2(p[1] - c[1], p[0] - c[0]) - a0);
      cumul += tourne(a - cumul);
      if (Math.abs(cumul) >= G.TAU) cumul = a;
      return cumul;
    };
    const arc = (s) => ({ type: 'arc', c, r, a0: G.normAngle(s > 0 ? a0 : a0 + s), a1: G.normAngle(s > 0 ? a0 + s : a0) });
    for (;;) {
      this.apercu = (p) => { const s = suivre(p); return Math.abs(s) > 1e-6 ? arc(s) : null; };
      const f = await this.demanderPoint('Fin de l’arc, ou angle', { base: c, valeur: true, angulaire: true, angleRef: a0, infos: (p) => `${fmt(Math.abs(suivre(p)) / DEG)}°  ·  R ${fmt(r)}` });
      let s = Array.isArray(f) ? suivre(f) : f.valeur !== undefined ? f.valeur * DEG * (cumul < 0 ? -1 : 1) : 0;
      if (Math.abs(s) < 1e-6 || Math.abs(s) >= G.TAU) continue;
      this.memoriser(); this.sel = [this.ajouter(arc(s)).id];
      return;
    }
  }
  async cmd_cercle() {
    const c = await this.demanderPoint('Centre du cercle');
    const ray = (p) => Math.hypot(p[0] - c[0], p[1] - c[1]);
    this.apercu = (p) => ({ type: 'cercle', cx: c[0], cy: c[1], r: ray(p) });
    let p;
    do p = await this.demanderPoint('Rayon, ou diamètre ( D600 )', { base: c, rayon: true, infos: (q) => `R ${fmt(ray(q))}  ·  Ø ${fmt(2 * ray(q))}` }); while (ray(p) < 1e-6);
    this.memoriser(); this.sel = [this.ajouter({ type: 'cercle', cx: c[0], cy: c[1], r: ray(p) }).id];
  }
  async cmd_rectangle() {
    const a = await this.demanderPoint('Premier coin du rectangle');
    const rect = (b) => ({ type: 'rect', x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) });
    this.apercu = rect;
    let b = await this.demanderPoint('Coin opposé, ou longueur', { base: a, rect: true, infos: (p) => `${fmt(Math.abs(p[0] - a[0]))} × ${fmt(Math.abs(p[1] - a[1]))}` });
    if (b.longueur !== undefined) {
      const L = b.longueur, sx = Math.sign((this.curseur[0] - a[0]) || 1);
      this.apercu = (p) => rect([a[0] + sx * L, p[1]]);
      const h = await this.demanderPoint('Largeur', { base: [a[0] + sx * L, a[1]], rect: true, infos: (p) => `${fmt(L)} × ${fmt(Math.abs(p[1] - a[1]))}` });
      const sy = Math.sign((this.curseur[1] - a[1]) || 1);
      b = [a[0] + sx * L, h.longueur !== undefined ? a[1] + sy * h.longueur : h[1]];
    }
    this.memoriser(); this.sel = [this.ajouter(rect(b)).id];
  }
  async courbe(mode) {
    const pts = [await this.demanderPoint(mode === 'ctrl' ? 'Premier point de contrôle' : 'Premier point de passage')];
    for (;;) {
      this.apercu = (p) => ({ type: 'courbe', mode, pts: [...pts, p] });
      const p = await this.demanderPoint(pts.length > 2 ? 'Point suivant ( Fermer=F )' : 'Point suivant', { base: pts[pts.length - 1], finEntree: true, fermer: pts.length > 2 });
      if (p === null) break;
      if (p === 'fermer') { this.memoriser(); this.sel = [this.ajouter({ type: 'courbe', mode, pts, ferme: true }).id]; return; }
      pts.push(p);
    }
    if (pts.length > 1) { this.memoriser(); this.sel = [this.ajouter({ type: 'courbe', mode, pts, ferme: false }).id]; }
  }
  cmd_courbe() { return this.courbe('interp'); }
  // Main levée : chaque trait (stylet ou souris) est gardé brut, avec la pression ; il est lissé à l'affichage, sans être modifié.
  // La commande reste active (comme un crayon) jusqu'à Échap ou une autre commande.
  async cmd_mainlevee() {
    for (;;) {
      this.message('Main levée : dessine au stylet (ou bouton gauche de la souris). Échap pour finir.');
      const t = await new Promise((resoudre, rejeter) => { this.attente = { type: 'trait', resoudre, rejeter, options: {} }; this.dessiner(); });
      this.attente = null;
      if (t.pts.length < 3 || G.longueurPolyligne(t.pts, false) < 2 * this.mmParPx) continue;
      const r1 = (v) => Math.round(v * 10) / 10, sansPression = t.pr.every((p) => p === t.pr[0]);
      const e = this.ajouter({ type: 'trait', pts: t.pts.map(([x, y]) => [r1(x), r1(y)]), ...(sansPression ? {} : { pr: t.pr.map((p) => Math.round(p * 100) / 100) }), lissage: this.reglages.lissageTrait ?? 30, outil: 'crayon' });
      this.sel = [e.id];
      this.libelle = 'Trait à main levée';
      this.valider();
    }
  }
  cmd_courbecp() { return this.courbe('ctrl'); }
  // Texte au sol : point d'insertion (coin bas gauche), le texte, puis la hauteur des lettres
  async cmd_texte() {
    const p = await this.demanderPoint('Texte : point d’insertion (coin bas gauche)');
    const texte = await this.demanderTexte('Texte à écrire, puis Entrée', this.reglages.dernierTexte || '');
    const h = await this.demanderNombre('Hauteur des lettres (mm)', this.reglages.hauteurTexte ?? 100);
    if (!(h > 0)) return;
    this.reglages.dernierTexte = texte; this.reglages.hauteurTexte = h;
    this.sel = [this.ajouter({ type: 'texte', x: p[0], y: p[1], texte, h, angle: 0 }).id];
    this.libelle = `Texte « ${texte} »`;
  }

  // ---------- transformations
  async transformerSel(texte, construire, copier = false) {
    const ents = await this.demanderSelection(texte);
    const f = await construire(ents);
    if (!f) return;
    this.memoriser();
    const res = [];
    for (const e of ents) {
      const t = G.transformer(e, f.fn, f.opts);
      if (copier || f.copier) res.push(this.ajouter(t).id);
      else { Object.keys(e).forEach((k) => delete e[k]); Object.assign(e, t); res.push(e.id); }
    }
    this.sel = res;
  }
  remplacer(e, t) { Object.keys(e).forEach((k) => k !== 'id' && delete e[k]); Object.assign(e, t, { id: e.id }); }
  surEntites(p, ents) {
    const tol = 8 * this.mmParPx;
    return ents.some((e) => G.segments(e).some((s) => distSeg(p, s) < tol) || G.contoursFermes(e).some((c) => G.dedans(p, c)));
  }
  // Déplacer / copier : cliquer un point de la forme (coin, milieu…) en fait le point de départ ;
  // cliquer directement ailleurs pose la forme à cet endroit
  async deplacerOuCopier(copie) {
    const ents = await this.demanderSelection(copie ? 'Objets à copier' : 'Objets à déplacer');
    const bs = ents.map(G.boite);
    const centre = [(Math.min(...bs.map((b) => b.x0)) + Math.max(...bs.map((b) => b.x1))) / 2, (Math.min(...bs.map((b) => b.y0)) + Math.max(...bs.map((b) => b.y1))) / 2];
    const vers = (b, p) => G.translation(p[0] - b[0], p[1] - b[1]);
    const bouge = (f) => ents.map((e) => G.transformer(e, f, { conserveRect: true }));
    let base = null, deja = false;
    for (;;) {
      this.apercu = (p) => (base ? bouge(vers(base, p)) : this.surEntites(p, ents) ? null : bouge(vers(centre, p)));
      const b = await this.demanderPoint(base ? (copie ? 'Point d’arrivée de la copie' : 'Point d’arrivée') : 'Point de départ', { base: base || undefined, baseSaisie: centre, finEntree: copie && deja });
      if (b === null) break;
      if (!base && this.accroche && Math.hypot(this.accroche.pt[0] - b[0], this.accroche.pt[1] - b[1]) < 1e-9 && this.surEntites(b, ents)) { base = b; continue; }
      const f = vers(base || centre, b);
      this.memoriser();
      if (copie) { this.sel = bouge(f).map((e) => this.ajouter(e).id); deja = true; base ||= centre; this.dessiner(); continue; }
      for (const e of ents) this.remplacer(e, G.transformer(e, f, { conserveRect: true }));
      break;
    }
  }
  cmd_deplacer() { return this.deplacerOuCopier(false); }
  cmd_copier() { return this.deplacerOuCopier(true); }
  // Rotation de Rhino : centre, puis angle tapé, ou deux points de référence ; Maj = pas de 90°
  async cmd_rotation() {
    const ents = await this.demanderSelection('Objets à tourner');
    const ids = ents.map((e) => e.id);
    const c = await this.demanderPoint('Centre de rotation');
    const tr = (deg) => ents.map((e) => G.transformer(e, G.rotation(c, deg * DEG), { conserveRect: Math.abs(deg / 90 - Math.round(deg / 90)) < 1e-7 }));
    let copie = false, a0 = null;
    const invite = () => `${a0 === null ? 'Angle, ou premier point de référence' : 'Angle, ou deuxième point de référence'} ( Copier=${copie ? 'Oui' : 'Non'}, C pour changer )`;
    for (;;) {
      const angle = (p) => Math.round((tourne(Math.atan2(p[1] - c[1], p[0] - c[0]) - a0) / DEG) * 1e7) / 1e7;
      if (a0 !== null) this.apercu = (p) => tr(angle(p));
      const r = await this.demanderPoint(invite(), { base: c, valeur: true, choix: { C: 'copie' }, ...(a0 === null ? {} : { angulaire: true, angleRef: a0, ignorer: ids, infos: (p) => `${fmt(angle(p))}°` }) });
      if (r.choix) { copie = !copie; continue; }
      if (r.rayon !== undefined) continue;
      if (Array.isArray(r) && a0 === null) { if (Math.hypot(r[0] - c[0], r[1] - c[1]) > 1e-6) a0 = Math.atan2(r[1] - c[1], r[0] - c[0]); continue; }
      const res = tr(Array.isArray(r) ? angle(r) : r.valeur);
      this.memoriser();
      if (copie) this.sel = res.map((e) => this.ajouter(e).id); else ents.forEach((e, i) => this.remplacer(e, res[i]));
      return;
    }
  }
  async cmd_miroir() {
    await this.transformerSel('Miroir : sélectionne les objets', async (ents) => {
      const a = await this.demanderPoint('Miroir : début de l’axe');
      this.apercu = (p) => ents.map((e) => G.transformer(e, G.miroir(a, p)));
      const b = await this.demanderPoint('Miroir : fin de l’axe', { base: a });
      return { fn: G.miroir(a, b), copier: true, opts: { conserveRect: Math.abs(a[0] - b[0]) < 1e-9 || Math.abs(a[1] - b[1]) < 1e-9 } };
    });
  }
  async cmd_echelle() {
    const ents = await this.demanderSelection('Objets à mettre à l’échelle');
    const c = await this.demanderPoint('Point de base');
    const tr = (s) => ents.map((e) => G.transformer(e, G.echelle(c, s), { uniforme: s, conserveRect: true }));
    const d = (p) => Math.hypot(p[0] - c[0], p[1] - c[1]);
    let d0 = null;
    for (;;) {
      if (d0) this.apercu = (p) => (d(p) > 1e-6 ? tr(d(p) / d0) : null);
      const r = await this.demanderPoint(d0 ? 'Facteur, ou deuxième point de référence' : 'Facteur, ou premier point de référence', { base: c, valeur: true, ...(d0 ? { infos: (p) => `× ${(d(p) / d0).toFixed(3).replace('.', ',')}` } : {}) });
      if (Array.isArray(r) && !d0) { if (d(r) > 1e-6) d0 = d(r); continue; }
      const s = Array.isArray(r) ? d(r) / d0 : r.valeur;
      if (!(s > 0)) continue;
      const res = tr(s);
      this.memoriser();
      ents.forEach((e, i) => this.remplacer(e, res[i]));
      return;
    }
  }
  async cmd_reseau() {
    const ents = await this.demanderSelection('Réseau : sélectionne les objets');
    const nx = Math.max(1, Math.round(await this.demanderNombre('Nombre en X', 3)));
    const dx = await this.demanderNombre('Pas en X (mm)', 150);
    const ny = Math.max(1, Math.round(await this.demanderNombre('Nombre en Y', 1)));
    const dy = ny > 1 ? await this.demanderNombre('Pas en Y (mm)', 150) : 0;
    this.memoriser();
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if (i || j) for (const e of ents) this.ajouter(G.transformer(e, G.translation(i * dx, j * dy), { conserveRect: true }));
  }
  async cmd_reseaupolaire() {
    const ents = await this.demanderSelection('Réseau polaire : sélectionne les objets');
    const c = await this.demanderPoint('Centre du réseau');
    const n = Math.max(2, Math.round(await this.demanderNombre('Nombre d’éléments', 6)));
    const total = await this.demanderNombre('Angle total (°)', 360);
    const pas = ((total === 360 ? 360 / n : total / (n - 1)) * Math.PI) / 180;
    this.memoriser();
    for (let i = 1; i < n; i++) for (const e of ents) this.ajouter(G.transformer(e, G.rotation(c, pas * i)));
  }

  // ---------- édition de courbes
  signeCote(pts, cote) {
    let best = 0, dm = Infinity;
    for (let i = 0; i < pts.length - 1; i++) { const dd = distSeg(cote, [pts[i], pts[i + 1]]); if (dd < dm) { dm = dd; best = i; } }
    const [a, b] = [pts[best], pts[best + 1]];
    return Math.sign((b[0] - a[0]) * (cote[1] - a[1]) - (b[1] - a[1]) * (cote[0] - a[0])) || 1;
  }
  calculDecalage(ent, d, cote, C) {
    const { id, ...e } = ent;
    if (!(d > 0)) return null;
    if (e.type === 'cercle' || e.type === 'arc') {
      const c = e.type === 'arc' ? e.c : [e.cx, e.cy], r = e.r + (Math.hypot(cote[0] - c[0], cote[1] - c[1]) < e.r ? -d : d);
      return r > 1e-6 ? { ...e, r } : null;
    }
    const ps = G.echantillonner(ent);
    if (!ps[0].ferme) {
      const pts = ps[0].pts, o = G.decalerOuvert(pts, d * this.signeCote(pts, cote));
      return e.type === 'ligne' ? { type: 'ligne', a: o[0], b: o[1] } : { type: e.type === 'poly' ? 'poly' : 'chemin', pts: o, ferme: false };
    }
    const s = ps.some((p) => G.dedans(cote, p.pts)) ? -d : d;
    if (e.type === 'rect') return e.w + 2 * s > 1e-6 && e.h + 2 * s > 1e-6 ? { ...e, x: e.x - s, y: e.y - s, w: e.w + 2 * s, h: e.h + 2 * s, ...(e.rayon ? { rayon: Math.max(0, e.rayon + s) } : {}) } : null;
    const co = new C.ClipperOffset(10, 0.02 * ECH);
    co.AddPaths(versC(G.contoursPourExtrusion([ent])), C.JoinType.jtMiter, C.EndType.etClosedPolygon);
    const sol = new C.Paths(); co.Execute(sol, s * ECH);
    if (!sol.length) return null;
    return sol.length === 1 ? { type: 'poly', pts: depuisC(sol)[0], ferme: true } : { type: 'region', contours: depuisC(sol) };
  }
  // Décalage de Rhino : la distance se change en la tapant, l'aperçu suit la souris, un clic valide
  async decalerAvec(cle, defaut, nom, calcul) {
    const C = await chargerClipper();
    const e = this.sel.length === 1 ? this.entite(this.sel[0]) : (await this.demanderEntite(nom === 'Épaisseur' ? 'Courbe à épaissir' : 'Courbe à décaler')).e;
    this.sel = [e.id];
    let passant = false, fixe = false;
    const valeur = (p) => (passant ? Math.round(Math.min(...G.segments(e).map((s) => distSeg(p, s))) * 10) / 10 : this.reglages[cle] ?? defaut);
    const invite = () => (fixe || passant ? `Côté : clic ou Entrée ( ${nom}=${passant ? 'souris' : fmt(this.reglages[cle] ?? defaut)} )` : `${nom} <${fmt(this.reglages[cle] ?? defaut)}>${cle === 'dernierDecalage' ? ' ( ParPoint=P )' : ''}`);
    for (;;) {
      this.apercu = (p) => calcul(e, valeur(p), p, C);
      const p = await this.demanderPoint(invite(), {
        surNombre: (n) => { if (n > 0) { this.reglages[cle] = n; passant = false; fixe = true; this.onChange?.('reglages'); } return invite(); },
        finEntree: true,
        choix: cle === 'dernierDecalage' ? { P: 'point' } : {}, infos: (q) => `${fmt(valeur(q))} mm`,
      });
      if (p?.choix) { passant = !passant; continue; }
      // Entrée : accepte la distance proposée, puis valide du côté où se trouve la souris
      if (p === null && !fixe && !passant) { fixe = true; continue; }
      const ou = p || this.accroche?.pt || this.curseur;
      const res = calcul(e, valeur(ou), ou, C);
      if (!res) { this.note = 'Décalage impossible : la valeur est trop grande pour cette forme'; return null; }
      this.memoriser();
      const n = this.ajouter(res);
      this.sel = [n.id];
      return n;
    }
  }
  async cmd_decaler() { await this.decalerAvec('dernierDecalage', 20, 'Distance', (e, d, p, C) => this.calculDecalage(e, d, p, C)); }
  choisirLigne(texte, surNombre) { return this.demanderEntite(texte, (x) => ['ligne', 'poly', 'rect', 'region', 'chemin'].includes(x.type), { surNombre }); }
  // Congé / chanfrein : clic près d'UN angle d'un contour (seul cet angle change), ou deux lignes séparées
  async raccorderAngle(nom, cle, defaut, surSommet, entreLignes) {
    const val = () => this.reglages[cle] ?? defaut;
    const invite = (quoi) => `${quoi} ( ${nom}=${fmt(val())} : tape une valeur pour la changer )`;
    const change = (quoi) => (n) => { this.reglages[cle] = n; this.onChange?.('reglages'); return invite(quoi); };
    for (;;) {
      const p1 = await this.choisirLigne(invite('Angle, ou première ligne'), change('Angle, ou première ligne'));
      if (p1.e.type !== 'ligne') {
        const s = G.sommetsDe(p1.e);
        if (!s) { this.message('Ce type de forme n’a pas d’angle'); continue; }
        let iBest = -1, dmin = 25 * this.mmParPx;
        s.pts.forEach((q, i) => { const d = Math.hypot(q[0] - p1.pt[0], q[1] - p1.pt[1]); if (d < dmin) { dmin = d; iBest = i; } });
        if (iBest < 0) { this.message('Clique plus près d’un angle'); continue; }
        const pts = surSommet(s.pts, iBest, val(), s.ferme);
        if (!pts) { this.message('Cet angle ne peut pas être traité (angle plat ou extrémité ouverte)'); continue; }
        this.memoriser();
        const id = p1.e.id;
        Object.keys(p1.e).forEach((k) => delete p1.e[k]);
        Object.assign(p1.e, { id, type: 'poly', pts, ferme: s.ferme });
        this.sel = [id]; this.dessiner();
        continue;
      }
      const p2 = await this.choisirLigne(invite('Deuxième ligne'), change('Deuxième ligne'));
      const res = entreLignes(p1, p2, val());
      if (!res) { this.message('Lignes parallèles : impossible'); continue; }
      this.memoriser();
      Object.assign(p1.e, res.l1); Object.assign(p2.e, res.l2);
      this.sel = [this.ajouter(res.arc || res.ligne).id];
      this.dessiner();
    }
  }
  cmd_conge() { return this.raccorderAngle('Rayon', 'dernierRayon', 20, G.arrondirSommet, (a, b, r) => G.conge(a.e, a.pt, b.e, b.pt, r)); }
  async arrondirTout(e, r) {
    if (e.type === 'rect') { this.memoriser(); e.rayon = r; this.sel = [e.id]; return; }
    const C = await chargerClipper();
    const cs = G.contoursFermes(e);
    if (!cs.length) return this.message('Le contour doit être fermé');
    const passe = (paths, d) => { const co = new C.ClipperOffset(2, 0.05 * ECH); co.AddPaths(paths, C.JoinType.jtRound, C.EndType.etClosedPolygon); const s = new C.Paths(); co.Execute(s, d * ECH); return s; };
    const res = passe(passe(passe(passe(versC(cs), -r), r), r), -r);
    this.memoriser();
    const n = { type: 'region', contours: depuisC(res) };
    Object.keys(e).forEach((k) => k !== 'id' && delete e[k]); Object.assign(e, n);
    this.sel = [e.id];
  }
  cmd_chanfrein() { return this.raccorderAngle('Distance', 'dernierChanfrein', 10, G.chanfreinSommet, (a, b, d) => G.chanfrein(a.e, a.pt, b.e, b.pt, d)); }
  async cmd_joindre() {
    const ents = await this.demanderSelection('Courbes à joindre', { multi: true, min: 2 });
    const j = G.joindre(ents);
    if (!j) return this.message('Rien à joindre (les courbes fermées sont déjà jointes)');
    this.memoriser();
    const ids = new Set(ents.filter((e) => G.echantillonner(e).some((p) => !p.ferme)).map((e) => e.id));
    this.etat.entites = this.etat.entites.filter((e) => !ids.has(e.id));
    const n = this.ajouter({ type: 'chemin', pts: j.pts, ferme: j.ferme, sommets: j.sommets });
    this.sel = [n.id];
    if (j.restants) this.message(`${j.restants} courbe(s) ne touchaient pas la chaîne et ont été ignorées`);
  }
  async cmd_eclater() {
    const ents = await this.demanderSelection('Éclater : sélectionne les objets');
    this.memoriser();
    const res = [];
    for (const e of ents) {
      const parts = G.eclater(e);
      if (parts.length === 1 && parts[0] === e) { res.push(e.id); continue; }
      this.etat.entites = this.etat.entites.filter((x) => x !== e);
      for (const p of parts) res.push(this.ajouter(p).id);
    }
    this.sel = res;
  }
  async cmd_epaissir() {
    const n = await this.decalerAvec('derniereEpaisseur', 19, 'Épaisseur', (e, ep, p, C) => {
      const ps = G.echantillonner(e);
      if (!ps[0].ferme) return G.epaissir(e, ep, this.signeCote(ps[0].pts, p));
      const o = this.calculDecalage(e, ep, p, C);
      return o && { type: 'region', contours: G.contoursPourExtrusion([e, o]) };
    });
    if (n?.meta?.cintre) this.note = `Panneau cintré : développé ${n.meta.developpe} mm`;
  }
  async booleen(op) {
    let ents;
    if (op === 'difference' && this.sel.length < 2) {
      const base = this.sel.length ? this.entite(this.sel[0]) : (await this.demanderEntite('Forme à garder', (e) => G.contoursFermes(e).length)).e;
      this.sel = [];
      ents = [base, ...(await this.demanderSelection('Formes à enlever', { multi: true })).filter((e) => e !== base)];
    } else ents = await this.demanderSelection('Formes fermées', { multi: true, min: 2 });
    const fermes = ents.filter((e) => G.contoursFermes(e).length);
    if (fermes.length < 2) { this.note = 'Il faut au moins deux formes fermées'; return; }
    const C = await chargerClipper();
    const T = { union: C.ClipType.ctUnion, difference: C.ClipType.ctDifference, intersection: C.ClipType.ctIntersection }[op];
    // une par une : l'intersection de trois formes est bien leur partie commune
    let sol = versC(G.contoursPourExtrusion([fermes[0]]));
    for (const e of fermes.slice(1)) sol = this.clip(C, T, sol, versC(G.contoursPourExtrusion([e])));
    this.memoriser();
    const ids = new Set(fermes.map((e) => e.id));
    this.etat.entites = this.etat.entites.filter((e) => !ids.has(e.id));
    this.sel = sol.length ? [this.ajouter({ type: 'region', contours: depuisC(sol) }).id] : [];
  }
  clip(C, type, sujet, outil) {
    const c = new C.Clipper(), s = new C.Paths();
    if (sujet.length) c.AddPaths(sujet, C.PolyType.ptSubject, true);
    if (outil.length) c.AddPaths(outil, C.PolyType.ptClip, true);
    c.Execute(type, s, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
    return s;
  }
  // CurveBoolean : on sélectionne les courbes fermées, puis on clique les zones à garder
  async cmd_courbebool() {
    const ents = (await this.demanderSelection('Courbes fermées', { multi: true, min: 2 })).filter((e) => G.contoursFermes(e).length);
    if (ents.length < 2) { this.note = 'Il faut au moins deux courbes fermées'; return; }
    const C = await chargerClipper();
    const formes = ents.map((e) => ({ cs: G.contoursFermes(e), p: versC(G.contoursPourExtrusion([e])) }));
    const dans = (f, p) => f.cs.filter((c) => G.dedans(p, c)).length % 2 === 1;
    const zone = (p) => {
      const oui = formes.filter((f) => dans(f, p)), non = formes.filter((f) => !dans(f, p));
      if (!oui.length) return null;
      let z = oui[0].p;
      for (const f of oui.slice(1)) z = this.clip(C, C.ClipType.ctIntersection, z, f.p);
      for (const f of non) z = this.clip(C, C.ClipType.ctDifference, z, f.p);
      // seulement le morceau sous la souris, avec ses trous
      const cs = depuisC(z), ext = cs.filter((c) => G.aire(c) > 0 && G.dedans(p, c)).sort((a, b) => G.aire(a) - G.aire(b))[0];
      return ext ? versC([ext, ...cs.filter((c) => G.aire(c) < 0 && G.dedans(c[0], ext))]) : z;
    };
    let garde = [];
    const region = (z) => (z?.length ? { type: 'region', contours: depuisC(z) } : null);
    this.sel = [];
    for (;;) {
      this.apercuPlein = true;
      this.apercu = (p) => [region(garde), region(zone(p))];
      let p;
      try { p = await this.demanderPoint('Clique les zones à garder, puis Entrée', { finEntree: true, brut: true }); } finally { this.apercuPlein = false; }
      if (p === null) break;
      const z = zone(p);
      if (z) garde = this.clip(C, C.ClipType.ctUnion, garde, z);
    }
    if (!garde.length) return;
    this.memoriser();
    const ids = new Set(ents.map((e) => e.id));
    this.etat.entites = this.etat.entites.filter((e) => !ids.has(e.id));
    this.sel = [this.ajouter(region(garde)).id];
  }
  // Aligner (AL) : comme Rhino. Lettre H, V, L, R, T, B ou C, puis la référence : une forme cliquée, un point accroché,
  // ou Entrée pour aligner les objets entre eux. Une valeur tapée avant le clic décale l'alignement.
  async cmd_aligner() {
    const ents = await this.demanderSelection('Clique l’objet à aligner (Maj+clic pour en ajouter)', { multi: false });
    const sens = await this.demanderChoix('Aligner ( H : centrer à l’horizontale (centres l’un au-dessus de l’autre) · V : centrer à la verticale (centres à la même hauteur) · C : centrer · L : à gauche · R : à droite · T : en haut · B : en bas )',
      { H: 'H', V: 'V', C: 'C', L: 'L', R: 'R', T: 'T', B: 'B', G: 'L', D: 'R' });
    const ids = ents.map((e) => e.id), bs = ents.map(G.boite);
    const tout = { x0: Math.min(...bs.map((b) => b.x0)), x1: Math.max(...bs.map((b) => b.x1)), y0: Math.min(...bs.map((b) => b.y0)), y1: Math.max(...bs.map((b) => b.y1)) };
    let decal = 0, garder = this.reglages.garderContrainte ?? true;
    const cible = (ref, b) => deplacementAlign(sens, decal, ref, b);
    const appliquer = (ref) => ents.map((e, i) => { const [dx, dy] = cible(ref, bs[i]); return G.transformer(e, G.translation(dx, dy), { conserveRect: true }); });
    const refDe = (p) => {
      const e = this.toucher(p);
      if (e && !ids.includes(e.id)) return G.boite(e);
      return { x0: p[0], x1: p[0], y0: p[1], y1: p[1] };
    };
    const nomSens = { H: 'centré à l’horizontale', V: 'centré à la verticale', C: 'centrés', L: 'à gauche', R: 'à droite', T: 'en haut', B: 'en bas' }[sens];
    const invite = () => `Aligner ${nomSens} : clique la forme ou le point de référence · Entrée : entre eux ( ${sens !== 'C' ? `Décalage=${fmt(decal)} mm, tape une valeur · ` : ''}K : lien ${garder ? 'gardé' : 'non gardé'} )`;
    this.apercu = (p) => appliquer(refDe(p));
    let p;
    for (;;) {
      p = await this.demanderPoint(invite(), { finEntree: true, ignorer: ids, choix: { K: 'lien' }, surNombre: (n) => { decal = n; return invite(); } });
      if (p?.choix) { garder = !garder; this.reglages.garderContrainte = garder; continue; }
      break;
    }
    const res = appliquer(p ? refDe(p) : tout);
    ents.forEach((e, i) => this.remplacer(e, res[i]));
    // la forme cliquée devient la référence d'une contrainte : si elle bouge, les objets la suivent
    const refE = p && this.toucher(p);
    if (garder && refE && !ids.includes(refE.id)) for (const id of ids) {
      // une seule contrainte par axe et par forme : la nouvelle remplace l'ancienne
      const axe = (s) => ({ H: 'x', T: 'y', B: 'y', V: 'y', L: 'x', R: 'x', C: 'xy' }[s]);
      this.etat.contraintes = this.etat.contraintes.filter((c) => !(c.cible === id && [...axe(c.sens)].some((a) => axe(sens).includes(a))));
      this.etat.contraintes.push({ cible: id, ref: refE.id, sens, decal, v: 2 });
    }
    this.libelle = `${garder && p ? 'Contrainte' : 'Aligner'} ${nomSens}`;
    this.sel = ids;
  }
  // Extruder (EX) : la forme fermée devient un panneau 3D qui reste lié au dessin
  // Surfaces fermées entre des traits (profils, comme Fusion) : on survole (orange), on clique les surfaces voulues, Entrée.
  // Chaque surface devient une région (avec ses trous), sélectionnée, sur le plan des traits qui la bordent.
  async choisirSurfaces() {
    const vis = [...this.affichees(), ...(this.reference || [])].filter((e) => e.type !== 'texte');
    const plans = new Map();
    for (const e of vis) { const pl = e.plan || { type: 'sol', decal: 0 }, k = (pl.type || 'sol') + ':' + (pl.decal || 0); (plans.get(k) || plans.set(k, { plan: pl, ents: [] }).get(k)).ents.push(e); }
    const groupes = [...plans.values()].map((g) => ({ ...g, zones: G.zonesFermees(g.ents) }));
    const sous = (p) => { let m = null; for (const g of groupes) { const z = G.zoneAuPoint(g.zones, p); if (z && (!m || z.aire < m.z.aire)) m = { g, z }; } return m; };
    const region = (z) => ({ type: 'region', contours: z.contours });
    const meme = (a, b) => a.z === b.z || (a.entite && a.entite === b.entite);
    // plusieurs choses sous le clic (surface, grand rectangle entier…) : menu « Lequel ? » au curseur
    const choisir = async (p) => {
      const m = sous(p), cs = [];
      for (const g of groupes) for (const c of G.candidatsSurface(g.ents, g.zones, p)) cs.push({ g, z: c.zone, entite: c.type ? c.entite : null, c });
      const i0 = cs.findIndex((x) => m && x.z === m.z); if (i0 > 0) cs.unshift(...cs.splice(i0, 1));
      if (cs.length < 2) return cs[0] || m;
      const avant = this.apercu, [sx, sy] = this.versEcran(p);
      this.apercu = () => pris.map((x) => region(x.z));
      const i = await menuChoix(sx, sy, cs.map((x) => G.libelleSurface(x.c)), (k) => { this.surbrillance = k === null ? null : region(cs[k].z); this.dessiner(); });
      this.surbrillance = null; this.apercu = avant;
      return i === null ? undefined : cs[i];
    };
    const pris = [];
    this.sel = [];
    for (;;) {
      this.apercuPlein = true;
      this.apercu = (p) => [...pris.map((x) => region(x.z)), (() => { const m = sous(p); return m && !pris.some((x) => x.z === m.z) ? region(m.z) : null; })()];
      let p;
      try { p = await this.demanderPoint(`Clique les surfaces à extruder (orange au survol), puis Entrée · ${pris.length} choisie(s)`, { finEntree: true, brut: true }); } finally { this.apercuPlein = false; }
      if (p === null) break;
      const m = await choisir(p);
      if (m === undefined) continue;
      if (!m) { this.note = 'Pas de surface fermée ici'; continue; }
      const i = pris.findIndex((x) => meme(x, m));
      if (i >= 0) pris.splice(i, 1); else pris.push(m);
    }
    this.apercu = null;
    if (!pris.length) return [];
    this.memoriser();
    const r2 = (c) => c.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]);
    let ents = pris.map(({ g, z, entite }) => entite ? this.entite(entite) : this.ajouter({ type: 'region', contours: z.contours.map(r2), meta: { profil: true }, calque: G.calqueVoisin(g.ents, z.contours[0][0]), ...(g.plan && (g.plan.type === 'face' || g.plan.decal) ? { plan: { ...g.plan } } : {}) }));
    // plusieurs surfaces du même plan : celles qui se touchent sont fusionnées (une pièce), les autres restent séparées (une pièce chacune)
    const memePlan = ents.every((e) => G.clePlan(e.plan) === G.clePlan(ents[0].plan));
    if (ents.length > 1 && memePlan) {
      const C = await chargerClipper().catch(() => null);
      if (C) {
        const K = 1000, vers = (l) => l.map((c) => c.map(([x, y]) => ({ X: Math.round(x * K), Y: Math.round(y * K) })));
        const unir = (l) => { let res = vers(G.contoursPourExtrusion([l[0]])); for (const e of l.slice(1)) { const c = new C.Clipper(), sol = new C.Paths(); c.AddPaths(res, C.PolyType.ptSubject, true); c.AddPaths(vers(G.contoursPourExtrusion([e])), C.PolyType.ptClip, true); c.Execute(C.ClipType.ctUnion, sol, C.PolyFillType.pftEvenOdd, C.PolyFillType.pftEvenOdd); res = sol; } return C.Clipper.CleanPolygons(res, 0.01 * K).filter((q) => q.length > 2).map((q) => q.map((w) => [Math.round(w.X / K * 100) / 100, Math.round(w.Y / K * 100) / 100])); };
        const c = new C.Clipper(), arbre = new C.PolyTree();
        for (const e of ents) c.AddPaths(vers(G.contoursPourExtrusion([e])), C.PolyType.ptSubject, true);
        c.Execute(C.ClipType.ctUnion, arbre, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
        const iles = [], parcourir = (n) => { for (const ext of n.Childs()) { iles.push(ext.Contour()); for (const t of ext.Childs()) parcourir(t); } };
        parcourir(arbre);
        const groupes = iles.map((ile) => ents.filter((e) => { const p = G.contoursPourExtrusion([e])[0]?.[0]; return p && C.Clipper.PointInPolygon({ X: Math.round(p[0] * K), Y: Math.round(p[1] * K) }, ile) !== 0; })).filter((g) => g.length);
        const garder = new Set(groupes.filter((g) => g.length === 1).map((g) => g[0].id));
        const nouvelles = groupes.map((g) => (g.length === 1 ? g[0] : { type: 'region', contours: unir(g), meta: { profil: true }, calque: g[0].calque, ...(g[0].plan ? { plan: { ...g[0].plan } } : {}) }));
        const temp = new Set(ents.filter((e) => e.meta?.profil && !garder.has(e.id)).map((e) => e.id));
        this.etat.entites = this.etat.entites.filter((e) => !temp.has(e.id));
        ents = nouvelles.map((n) => (n.id ? n : this.ajouter(n)));
      }
    }
    this.sel = ents.map((e) => e.id);
    this.libelle = `Surface${ents.length > 1 ? 's' : ''} fermée${ents.length > 1 ? 's' : ''}`;
    this.valider();
    return ents;
  }
  async cmd_surface() { await this.choisirSurfaces(); }
  // Groupes : choisir un membre prend tout le groupe (même identifiant que dans la 3D)
  avecGroupe(ids) {
    const gs = new Set(ids.map((id) => this.entite(id)?.groupe).filter(Boolean));
    return gs.size ? [...new Set([...ids, ...this.etat.entites.filter((e) => gs.has(e.groupe)).map((e) => e.id)])] : ids;
  }
  // RC : récupérer le bord extérieur d'une forme (jointe, région, contour…) en une courbe fermée simple, prête à extruder
  async cmd_recuperer() {
    const pre = this.selectionnees().filter((e) => G.contoursFermes(e).length);
    const ents = pre.length ? pre : [(await this.demanderEntite('Clique la forme dont tu veux la courbe extérieure', (e) => G.contoursFermes(e).length > 0)).e];
    const ids = ents.map((e) => {
      const c = G.bordExterieur(G.contoursFermes(e));
      return this.ajouter({ type: 'poly', ferme: true, pts: c.map((q) => [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]), calque: e.calque, ...(e.plan ? { plan: { ...e.plan } } : {}) }).id;
    });
    this.sel = ids;
    this.libelle = 'Récupérer la courbe'; this.valider();
    this.message(`Courbe extérieure récupérée (${ids.join(', ')}) : fermée, prête à extruder (EX).`);
  }
  async cmd_grouper() {
    const ents = await this.demanderSelection('Objets à grouper', { multi: true, min: 2 });
    if (ents.length < 2) { this.message('Grouper : il faut au moins 2 objets.'); return; }
    const n = Math.max(0, ...this.etat.entites.map((e) => +String(e.groupe || '').slice(1) || 0), ...(this.groupesExternes?.() || [])) + 1;
    for (const e of ents) e.groupe = 'G' + n;
    this.libelle = 'Grouper'; this.valider();
    this.message(`Groupe G${n} (${ents.length} objets) : un clic sur l’un les prend tous. UGR + Entrée pour dégrouper.`);
  }
  async cmd_degrouper() {
    const ents = await this.demanderSelection('Groupe à dégrouper');
    const gs = new Set(ents.map((e) => e.groupe).filter(Boolean));
    if (!gs.size) { this.message('Ces objets ne sont pas groupés.'); return; }
    for (const e of this.etat.entites) if (gs.has(e.groupe)) delete e.groupe;
    this.libelle = 'Dégrouper'; this.valider();
    this.message(`Dégroupé (${[...gs].join(', ')}).`);
  }
  async cmd_extruder() {
    const pre = this.selectionnees().filter((e) => G.contoursFermes(e).length);
    const ents = pre.length ? pre : await this.choisirSurfaces();
    if (!ents.length) { this.note = 'Extruder : il faut une forme fermée (rectangle, rond, polyligne fermée, contour)'; return; }
    const ep = await this.demanderNombre('Épaisseur du panneau (mm)', this.reglages.derniereExtrusion ?? 19);
    this.reglages.derniereExtrusion = ep;
    const vue = await this.demanderChoix('Le dessin est vu ( D : de dessus, panneau à plat · F : de face, panneau debout ) — Entrée : de dessus', { D: 'plat', F: 'face' }, 'plat');
    this.libelle = `Extruder ${fmt(ep)} mm`;
    this.onExtruder?.(ents, ep, vue);
  }
  async cmd_zoomsel() {
    const ents = this.selectionnees();
    if (!ents.length) return this.zoomEtendu();
    const bs = ents.map(G.boite), b = { x0: Math.min(...bs.map((x) => x.x0)), x1: Math.max(...bs.map((x) => x.x1)), y0: Math.min(...bs.map((x) => x.y0)), y1: Math.max(...bs.map((x) => x.y1)) };
    const W = (b.x1 - b.x0) * 1.4 + 60, H = (b.y1 - b.y0) * 1.4 + 60, ratio = this.svg.clientHeight / Math.max(1, this.svg.clientWidth);
    this.vue.w = Math.max(W, H / ratio); this.vue.x = (b.x0 + b.x1) / 2 - this.vue.w / 2; this.vue.y = -(b.y0 + b.y1) / 2 - (this.vue.w * ratio) / 2;
  }
  // Flèches de la sélection (comme le manipulateur de Fusion) : clic sur une flèche, puis la distance
  // Pointeur : arrête la commande en cours, on revient à la sélection (Échap fait pareil)
  async cmd_selection() { this.message('Pointeur : clique une forme, ou trace une fenêtre'); }
  async cmd_pousser() {
    const ents = await this.demanderSelection('Objets à déplacer');
    const dir = this.flecheDir || 'R', nom = { R: 'à droite', L: 'à gauche', T: 'vers le haut', B: 'vers le bas' }[dir], u = { R: [1, 0], L: [-1, 0], T: [0, 1], B: [0, -1] }[dir];
    this.flecheDir = null;
    this.apercu = null;
    const d = await this.demanderNombre(`Déplacer ${nom} de (mm)`, this.reglages.dernierePousse ?? 50);
    this.reglages.dernierePousse = d;
    for (const e of ents) this.remplacer(e, G.transformer(e, G.translation(u[0] * d, u[1] * d), { conserveRect: true }));
    this.libelle = `Déplacer ${fmt(d)} mm ${nom}`;
  }
  fleche(dir) { this.flecheDir = dir; this.lancer('pousser'); }
  // Échelle sur un axe (Scale1D de Rhino) : point fixe, puis la cote actuelle (2e point), puis la nouvelle cote tapée ou cliquée
  async cmd_echelle1d() {
    const ents = await this.demanderSelection('Objets à étirer');
    const base = await this.demanderPoint('Point fixe (le côté qui ne bouge pas)');
    let p1;
    do p1 = await this.demanderPoint('Cote actuelle : clique l’autre extrémité', { base }); while (Math.hypot(p1[0] - base[0], p1[1] - base[1]) < 1e-6);
    const L0 = Math.hypot(p1[0] - base[0], p1[1] - base[1]), u = [(p1[0] - base[0]) / L0, (p1[1] - base[1]) / L0];
    const droit = Math.abs(u[0]) < 1e-9 || Math.abs(u[1]) < 1e-9;
    const f = (s) => (p) => { const d = (p[0] - base[0]) * u[0] + (p[1] - base[1]) * u[1]; return [p[0] + u[0] * d * (s - 1), p[1] + u[1] * d * (s - 1)]; };
    // un rond étiré sur un axe n'est plus un rond : il devient un contour
    // un rond : 4 × n points, dont les quatre points cardinaux, pour que les cotes restent exactes
    const pointsRond = (e) => (e.type === 'cercle' ? ((n) => Array.from({ length: n }, (_, i) => [e.cx + e.r * Math.cos((2 * Math.PI * i) / n), e.cy + e.r * Math.sin((2 * Math.PI * i) / n)]))(4 * Math.max(24, Math.ceil(e.r / 10))) : G.echantillonner(e)[0].pts);
    const etire = (e, s) => (['cercle', 'arc'].includes(e.type) && Math.abs(s - 1) > 1e-12 ? G.transformer({ ...e, type: 'poly', pts: pointsRond(e), ferme: e.type === 'cercle' }, f(s)) : G.transformer(e, f(s), { conserveRect: droit }));
    const longueur = (p) => (p[0] - base[0]) * u[0] + (p[1] - base[1]) * u[1];
    this.apercu = (p) => (Math.abs(longueur(p)) > 1e-6 ? ents.map((e) => etire(e, longueur(p) / L0)) : null);
    const r = await this.demanderPoint(`Nouvelle cote (actuelle ${fmt(L0)}) : tape la longueur puis Entrée, ou clique`, { base, valeur: true, infos: (p) => `${fmt(longueur(p))} (× ${(longueur(p) / L0).toFixed(3).replace('.', ',')})` });
    const s = Array.isArray(r) ? longueur(r) / L0 : r.valeur / L0;
    if (!(Math.abs(s) > 1e-9)) return;
    const res = ents.map((e) => etire(e, s));
    ents.forEach((e, i) => this.remplacer(e, res[i]));
    this.libelle = `Étirer ${fmt(L0)} → ${fmt(L0 * s)}`;
  }
  async cmd_points() { this.pointsActifs = !this.pointsActifs; }
  async cmd_toutsel() { this.sel = this.cliquables().map((e) => e.id); }
  async cmd_zoom() { this.zoomEtendu(); }
  cmd_union() { return this.booleen('union'); }
  cmd_difference() { return this.booleen('difference'); }
  cmd_intersection() { return this.booleen('intersection'); }

  // ---------- interaction
  // tous les traits à portée du clic (pour le menu « Lequel ? »), du plus proche au plus loin
  touches(brut, filtre = () => true) {
    const tol = 8 * this.mmParPx, r = [];
    for (const e of this.cliquables()) {
      if (!filtre(e)) continue;
      let d = Infinity;
      for (const s of G.segments(e)) { const q = G.projeteSurSegment(brut, s); d = Math.min(d, Math.hypot(q[0] - brut[0], q[1] - brut[1])); }
      if (d < tol) r.push({ e, d });
    }
    return r.sort((a, b) => a.d - b.d).map((x) => x.e);
  }
  nomEntite(e) {
    const N = { ligne: 'ligne', poly: 'polyligne', rect: 'rectangle', cercle: 'cercle', arc: 'arc', courbe: 'courbe', trait: 'trait', chemin: 'contour', region: 'région', texte: 'texte', ellipse: 'ellipse' };
    const b = G.boite(e), r = (v) => Math.round(v * 10) / 10;
    return `${e.id} (${N[e.type] || e.type}) · ${r(b.x1 - b.x0)} × ${r(b.y1 - b.y0)}`;
  }
  async lequel(ents, pt) {
    if (ents.length < 2) return ents[0] || null;
    const [x, y] = this.versEcran(pt);
    const i = await menuChoix(x, y, ents.map((e) => this.nomEntite(e)), (k) => { this.surbrillance = k === null ? null : ents[k]; this.dessiner(); });
    this.surbrillance = null; this.dessiner();
    return i === null ? null : ents[i];
  }
  toucher(brut) {
    const tol = 8 * this.mmParPx;
    let best = null, dm = tol;
    const ents = this.cliquables();
    for (const e of ents) {
      for (const s of G.segments(e)) {
        const q = G.projeteSurSegment(brut, s), d = Math.hypot(q[0] - brut[0], q[1] - brut[1]);
        if (d < dm) { dm = d; best = e; }
      }
    }
    if (best) return best;
    // clic à l'intérieur d'une forme fermée (remplie) : la plus petite qui contient le point
    let aireMin = Infinity;
    for (const e of ents) {
      const cs = e.type === 'texte' ? [G.cadreTexte(e)] : G.contoursFermes(e);
      if (cs.some((c) => G.dedans(brut, c))) { const a = Math.abs(G.aire(cs[0])); if (a < aireMin) { aireMin = a; best = e; } }
    }
    return best;
  }
  poignees() {
    if (!this.pointsActifs || this.sel.length !== 1 || this.attente) return [];
    const e = this.entite(this.sel[0]);
    if (!e) return [];
    if (e.type === 'ligne') return [['a', e.a], ['b', e.b]];
    if (e.type === 'poly' || e.type === 'courbe') return e.pts.map((p, i) => [i, p]);
    if (e.type === 'rect') return [['c0', [e.x, e.y]], ['c1', [e.x + e.w, e.y]], ['c2', [e.x + e.w, e.y + e.h]], ['c3', [e.x, e.y + e.h]]];
    if (e.type === 'cercle') return [['centre', [e.cx, e.cy]], ['rayon', [e.cx + e.r, e.cy]]];
    if (e.type === 'arc') { const [p1, p3] = G.extremitesArc(e); return [['p1', p1], ['pm', G.pointArc(e, e.a0 + G.balayage(e) / 2)], ['p3', p3]]; }
    return [];
  }
  bougerPoignee(e, cle, p) {
    if (e.type === 'ligne') e[cle] = p;
    else if (e.type === 'poly' || e.type === 'courbe') e.pts[cle] = p;
    else if (e.type === 'rect') {
      const c = [[e.x, e.y], [e.x + e.w, e.y], [e.x + e.w, e.y + e.h], [e.x, e.y + e.h]];
      const oppose = c[(+cle[1] + 2) % 4];
      Object.assign(e, { x: Math.min(p[0], oppose[0]), y: Math.min(p[1], oppose[1]), w: Math.abs(p[0] - oppose[0]), h: Math.abs(p[1] - oppose[1]) });
    } else if (e.type === 'cercle') { if (cle === 'centre') { e.cx = p[0]; e.cy = p[1]; } else e.r = Math.max(0.1, Math.hypot(p[0] - e.cx, p[1] - e.cy)); }
    else if (e.type === 'arc') {
      const [p1, p3] = G.extremitesArc(e), pm = G.pointArc(e, e.a0 + G.balayage(e) / 2);
      const n = G.arcTroisPoints(cle === 'p1' ? p : p1, cle === 'pm' ? p : pm, cle === 'p3' ? p : p3);
      if (n) Object.assign(e, n);
    }
  }

  brancher() {
    const svg = this.svg;
    svg.addEventListener('contextmenu', (e) => e.preventDefault());

    svg.addEventListener('pointerdown', (ev) => {
      this.appui = { t: performance.now(), x: ev.clientX, y: ev.clientY, b: ev.button, mod: ev.shiftKey || ev.ctrlKey || ev.altKey };
      const fl = ev.target.closest?.('[data-fleche]');
      if (fl && ev.button === 0 && !this.attente) { ev.preventDefault(); return this.fleche(fl.dataset.fleche); }
      const brut = this.pointEcran(ev);
      this.curseur = brut;
      if (ev.button === 2 || ev.button === 1) { this.glisse = { pan: true, cx: ev.clientX, cy: ev.clientY, x: this.vue.x, y: this.vue.y }; return; }
      const a = this.attente;
      if (a?.type === 'trait' && ev.button === 0) {
        svg.setPointerCapture?.(ev.pointerId);
        this.trace = { pts: [brut], pr: [ev.pointerType === 'pen' ? ev.pressure : 0.5], stylet: ev.pointerType === 'pen' };
        this.dessiner();
        return;
      }
      const acc = this.accrocher(brut, ev.shiftKey);
      if (a?.type === 'nombre' || a?.type === 'texte' || a?.type === 'choix') return;
      this.accroche = acc;
      if (a?.type === 'point') { const pt = a.options.brut ? brut : acc.pt; this.dernier = pt; return this.resoudre(pt); }
      if (a?.type === 'entite') {
        const ts = this.touches(brut, a.options.filtre);
        if (ts.length > 1) { this.lequel(ts, brut).then((e) => { if (e && this.attente === a) this.resoudre({ e, pt: brut }); }); return; }
        const e = this.toucher(brut); if (e && a.options.filtre(e)) return this.resoudre({ e, pt: brut }); this.message('Clique sur une forme'); return;
      }
      // poignées
      const tol = 7 * this.mmParPx;
      const g = !a && this.poignees().find(([, p]) => Math.hypot(p[0] - brut[0], p[1] - brut[1]) < tol);
      if (g) { this.memoriser(); this.glisse = { poignee: g[0], e: this.entite(this.sel[0]) }; return; }
      const e = this.toucher(brut);
      // sur un contour, ou dans une forme déjà sélectionnée : clic-glisser déplace. Ailleurs, même dans une forme pleine : fenêtre de sélection
      const surContour = e && G.segments(e).some((s) => distSeg(brut, s) < 8 * this.mmParPx);
      if (e && !a && !ev.shiftKey && !ev.ctrlKey && (surContour || this.sel.includes(e.id))) {
        if (!this.sel.includes(e.id)) this.sel = this.avecGroupe([e.id]);
        this.dessiner(); this.onSelection?.(this.selectionnees());
        this.glisse = { deplacer: true, depart: acc.pt, ents: this.selectionnees(), x0: ev.clientX, y0: ev.clientY, seul: e.id };
      } else this.glisse = { boite: brut, fin: brut, x0: ev.clientX, y0: ev.clientY, ent: e };
    });
    // le curseur n'est suivi que dans la zone de dessin : aller taper dans la barre de commande ne change pas la direction
    const suivre = (ev) => {
      if (!this.svg.isConnected || !this.svg.clientWidth) return;
      const dansZone = ev.target === svg || svg.contains(ev.target);
      if (!dansZone && !this.glisse) return;
      if (this.trace) {
        const T = this.trace, mini = 0.35 * this.mmParPx;
        for (const q of ev.getCoalescedEvents?.().length ? ev.getCoalescedEvents() : [ev]) {
          const p = this.pointEcran(q), d = T.pts[T.pts.length - 1];
          if (Math.hypot(p[0] - d[0], p[1] - d[1]) < mini) continue;
          T.pts.push(p); T.pr.push(q.pointerType === 'pen' ? q.pressure : 0.5);
        }
        const el = svg.querySelector('.cad-trace');
        if (el) el.setAttribute('d', this.cheminTrait(T.pts, T.pr, this.mmParPx)); else this.dessiner();
        return;
      }
      const brut = this.pointEcran(ev);
      this.curseur = brut;
      this.maj = ev.shiftKey;
      const gl = this.glisse;
      const base = gl?.deplacer ? gl.depart : this.attente?.options?.base;
      this.accroche = this.accrocher(brut, ev.shiftKey, gl?.deplacer ? gl.ents.map((x) => x.id) : null);
      const p = this.accroche.pt;
      this.onCoord?.(`X ${fmt(p[0])}  Y ${fmt(p[1])}${base ? `  ·  d ${fmt(Math.hypot(p[0] - base[0], p[1] - base[1]))}  ∠ ${fmt((Math.atan2(p[1] - base[1], p[0] - base[0]) * 180) / Math.PI)}°` : ''}`);
      if (gl?.pan) { const k = this.mmParPx; this.vue.x = gl.x - (ev.clientX - gl.cx) * k; this.vue.y = gl.y - (ev.clientY - gl.cy) * k; }
      if (gl?.poignee !== undefined && gl.e) { this.bougerPoignee(gl.e, gl.poignee, p); this.onSelection?.(this.selectionnees()); this.onApercu?.(gl.e); }
      if (gl?.boite) gl.fin = brut;
      if (gl?.deplacer) gl.fin = p;
      this.dessiner();
    };
    window.addEventListener('pointermove', suivre);
    // Maj enfoncée ou relâchée sans bouger la souris : l'ortho réagit tout de suite
    for (const type of ['keydown', 'keyup']) window.addEventListener(type, (ev) => {
      if (ev.key !== 'Shift' || !this.svg.clientWidth || (!this.attente && !this.glisse?.deplacer)) return;
      this.maj = type === 'keydown';
      this.accroche = this.accrocher(this.curseur, this.maj, this.glisse?.deplacer ? this.glisse.ents.map((x) => x.id) : null);
      if (this.glisse?.deplacer) this.glisse.fin = this.accroche.pt;
      this.dessiner();
    });
    window.addEventListener('pointerup', (ev) => {
      if (this.trace) {
        const T = this.trace; this.trace = null; this.appui = null;
        if (this.attente?.type === 'trait') this.resoudre(T); else this.dessiner();
        return;
      }
      // double-clic sur une forme : ses cotes s'ouvrent à côté de la souris (diamètre d'un rond, largeur × hauteur…).
      // Détecté ici (deux clics sans bouger, sans Maj/Ctrl) : le dessin est redessiné à chaque clic, le « dblclick » du navigateur ne viendrait pas.
      const ap = this.appui, t = performance.now();
      this.appui = null;
      const clicNet = ap && ap.b === 0 && !ap.mod && t - ap.t < 400 && Math.hypot(ev.clientX - ap.x, ev.clientY - ap.y) < 4;
      const dc = this.dernierClic;
      const double = clicNet && dc && t - dc.t < 500 && Math.hypot(ev.clientX - dc.x, ev.clientY - dc.y) < 6;
      this.dernierClic = clicNet && !double ? { t, x: ev.clientX, y: ev.clientY } : null;
      if (double && !this.attente && this.onEditer && this.svg.contains(ev.target)) {
        const e = this.toucher(this.pointEcran(ev));
        if (e) { this.glisse = null; this.sel = [e.id]; this.dessiner(); this.onSelection?.(this.selectionnees()); return this.onEditer(e, ev); }
      }
      const gl = this.glisse;
      this.glisse = null;
      if (!gl) return;
      if (gl.poignee !== undefined) this.valider();
      // clic droit bref = Entrée (comme Rhino)
      if (gl.pan && ev.button === 2 && Math.hypot(ev.clientX - gl.cx, ev.clientY - gl.cy) < 4) return this.validerSaisie();
      if (gl.deplacer && gl.fin && Math.hypot(ev.clientX - gl.x0, ev.clientY - gl.y0) > 3) {
        const f = G.translation(gl.fin[0] - gl.depart[0], gl.fin[1] - gl.depart[1]);
        this.memoriser();
        if (ev.ctrlKey) this.sel = gl.ents.map((e) => this.ajouter(G.transformer(e, f, { conserveRect: true })).id);
        else for (const e of gl.ents) this.remplacer(e, G.transformer(e, f, { conserveRect: true }));
        this.libelle = ev.ctrlKey ? 'Copier' : 'Déplacer';
        this.valider();
        const lie = gl.ents.find((e) => (this.etat.contraintes || []).some((c) => c.cible === e.id));
        if (lie && !this.attente) this.message(`${lie.id} est contrainte : elle reste sur sa référence. Retire la contrainte (à gauche) pour la bouger librement sur cet axe.`);
      } else if (gl.deplacer) {
        const ts = this.touches(this.pointEcran(ev));
        if (ts.length > 1) { this.lequel(ts, this.pointEcran(ev)).then((e) => { if (e) { this.sel = this.avecGroupe([e.id]); this.valider(); this.onSelection?.(this.selectionnees()); } this.dessiner(); }); return; }
        this.sel = this.avecGroupe([gl.seul]); this.valider();
      }
      if (gl.boite) {
        const [a, b] = [gl.boite, gl.fin];
        const att = this.attente;
        const multi = att?.type === 'selection' && att.options.multi;
        // Maj ajoute, Ctrl enlève (comme Rhino)
        const combiner = (ids) => {
          if (!ev.ctrlKey) ids = this.avecGroupe(ids);
          if (ev.ctrlKey) this.sel = this.sel.filter((x) => !ids.includes(x));
          else if (ev.shiftKey || multi) this.sel = [...new Set([...this.sel, ...ids])];
          else this.sel = ids;
        };
        const ts = Math.hypot(ev.clientX - gl.x0, ev.clientY - gl.y0) < 4 ? this.touches(this.pointEcran(ev)) : [];
        if (ts.length > 1) {
          this.lequel(ts, this.pointEcran(ev)).then((e) => {
            if (e) {
              if (ev.shiftKey && this.sel.includes(e.id)) this.sel = this.sel.filter((x) => x !== e.id); else combiner([e.id]);
              this.valider();
              if (this.attente === att && att?.type === 'selection' && !multi && this.sel.length && !ev.shiftKey && !ev.ctrlKey) this.resoudre(true);
            }
            this.dessiner();
          });
          return;
        }
        if (Math.hypot(ev.clientX - gl.x0, ev.clientY - gl.y0) < 4) {
          if (gl.ent && ev.shiftKey && this.sel.includes(gl.ent.id)) this.sel = this.sel.filter((x) => x !== gl.ent.id);
          else combiner(gl.ent ? [gl.ent.id] : []);
        } else {
          // de gauche à droite : objets entièrement dedans ; de droite à gauche : tout ce que la fenêtre touche
          const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
          const croisee = b[0] < a[0], bords = [[[x0, y0], [x1, y0]], [[x1, y0], [x1, y1]], [[x1, y1], [x0, y1]], [[x0, y1], [x0, y0]]];
          const dans = ([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
          combiner(this.cliquables().filter((e) => {
            const segs = G.segments(e);
            return croisee ? segs.some((s) => dans(s[0]) || dans(s[1]) || bords.some((c) => G.intersectionSegments(s, c))) : segs.every((s) => dans(s[0]) && dans(s[1]));
          }).map((e) => e.id));
        }
        this.valider();
        if (att?.type === 'selection' && !multi && this.sel.length && !ev.shiftKey && !ev.ctrlKey) this.resoudre(true);
      }
      this.dessiner();
    });
    svg.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      const [x, y] = this.pointEcran(ev);
      const f = ev.deltaY < 0 ? 0.85 : 1 / 0.85;
      this.vue.x = x - (x - this.vue.x) * f; this.vue.y = -y - (-y - this.vue.y) * f; this.vue.w *= f;
      this.dessiner();
    }, { passive: false });
    this.saisie.addEventListener('input', () => {
      // choix par lettre (ex. Aligner R/L/T/B) : la lettre suffit, sans Entrée, dès qu'elle ne peut plus être le début d'un autre choix
      const a = this.attente, k = this.saisie.value.trim().toUpperCase();
      if (a?.type === 'choix' && k && a.options.choix[k] !== undefined && !Object.keys(a.options.choix).some((c) => c !== k && c.startsWith(k))) {
        this.saisie.value = ''; this.fermerPropositions(); this.choixImmediat = Date.now(); this.resoudre(a.options.choix[k]); this.dessiner(); return;
      }
      this.proposer(); this.dessiner();
    });
    this.saisie.addEventListener('blur', () => setTimeout(() => this.fermerPropositions(), 150));
    this.liste.addEventListener('pointerdown', (ev) => {
      const d = ev.target.closest('[data-k]');
      ev.preventDefault();
      if (d) { this.choixProp = this.propositions.indexOf(d.dataset.k); this.validerSaisie(); }
    });
    this.saisie.addEventListener('keydown', (ev) => {
      const n = this.propositions.length;
      if (ev.key === 'Enter') { this.validerSaisie(); ev.preventDefault(); }
      else if (n && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) { this.choixProp = (this.choixProp + (ev.key === 'ArrowDown' ? 1 : n - 1)) % n; this.afficherPropositions(); ev.preventDefault(); }
      else if (n && ev.key === 'Tab') { this.saisie.value = COMMANDES[this.propositions[this.choixProp]][0]; ev.preventDefault(); this.proposer(); }
      else if (ev.key === 'Escape') { this.saisie.value = ''; this.fermerPropositions(); this.echap(); }
      else if ((ev.key === 'Delete' || ev.key === 'Backspace') && !this.saisie.value && this.sel.length && !this.attente) { this.lancer('supprimer'); ev.preventDefault(); }
    });
  }
  echap() {
    if (this.attente) { this.attente.rejeter(new Annule()); this.attente = null; this.apercu = null; this.inviteRepos(); }
    else { this.sel = []; this.pointsActifs = false; this.onSelection?.([]); }
    this.dessiner();
  }
  // touche pressée hors du champ de saisie : on l'envoie dans la ligne de commande (comme Rhino)
  clavier(ev) {
    if (ev.key === 'Escape') return this.echap();
    if (ev.key === 'F8') { this.reglages.ortho = !this.reglages.ortho; this.onChange?.('reglages'); this.dessiner(); ev.preventDefault(); return; }
    if (ev.key === 'F10' || ev.key === 'F11') { this.pointsActifs = ev.key === 'F10'; this.dessiner(); ev.preventDefault(); return; }
    if ((ev.key === 'a' || ev.key === 'A') && ev.ctrlKey) { this.lancer('toutsel'); ev.preventDefault(); return; }
    // Ctrl+C / Ctrl+V / Ctrl+D : copier, coller, dupliquer (la copie arrive à côté, à droite, et reste sélectionnée)
    if (ev.ctrlKey && !this.attente && 'cvd'.includes(ev.key.toLowerCase())) {
      const k = ev.key.toLowerCase();
      if (k === 'c') { if (this.sel.length) { this.pressePapier = JSON.parse(JSON.stringify(this.selectionnees())); this.message(`${this.sel.length} objet(s) copié(s) · Ctrl+V pour coller`); } ev.preventDefault(); return; }
      const src = k === 'd' ? this.selectionnees() : this.pressePapier || [];
      if (!src.length) { ev.preventDefault(); return; }
      const bs = src.map(G.boite), dx = Math.max(...bs.map((b) => b.x1)) - Math.min(...bs.map((b) => b.x0)) + 50;
      if (k === 'v') this.pressePapier = src.map((e) => G.transformer(e, ([x, y]) => [x + dx, y], { conserveRect: true }));
      this.memoriser();
      const gMap = new Map(); let gN = Math.max(0, ...this.etat.entites.map((e) => +String(e.groupe || '').slice(1) || 0), ...(this.groupesExternes?.() || [])) + 1;
      this.sel = src.map((e) => { const n = this.ajouter({ ...G.transformer(e, ([x, y]) => [x + dx, y], { conserveRect: true }), calque: e.calque, ...(e.plan ? { plan: { ...e.plan } } : {}) }); if (e.groupe) n.groupe = gMap.get(e.groupe) || gMap.set(e.groupe, 'G' + gN++).get(e.groupe); else delete n.groupe; return n.id; });
      this.libelle = k === 'd' ? 'Dupliquer' : 'Coller';
      this.valider();
      ev.preventDefault(); return;
    }
    if ((ev.key === 'y' || ev.key === 'Y') && ev.ctrlKey) { this.refaire(); ev.preventDefault(); return; }
    if ((ev.key === 'z' || ev.key === 'Z') && ev.ctrlKey) { this.annuler(); ev.preventDefault(); return; }
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && this.sel.length && !this.attente) { this.lancer('supprimer'); ev.preventDefault(); return; }
    if (ev.key === 'Enter') { ev.preventDefault(); return this.validerSaisie(); }
    if (ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey) { ev.preventDefault(); this.saisie.focus(); this.saisie.value += ev.key; this.proposer(); }
  }

  zoomEtendu() {
    const ents = this.etat.entites;
    if (!ents.length) return;
    const bs = ents.map(G.boite);
    const b = { x0: Math.min(...bs.map((x) => x.x0)), x1: Math.max(...bs.map((x) => x.x1)), y0: Math.min(...bs.map((x) => x.y0)), y1: Math.max(...bs.map((x) => x.y1)) };
    const W = (b.x1 - b.x0) * 1.3 + 100, H = (b.y1 - b.y0) * 1.3 + 100;
    const ratio = this.svg.clientHeight / Math.max(1, this.svg.clientWidth);
    this.vue.w = Math.max(W, H / ratio);
    this.vue.x = (b.x0 + b.x1) / 2 - this.vue.w / 2;
    this.vue.y = -(b.y0 + b.y1) / 2 - (this.vue.w * ratio) / 2;
    this.dessiner();
  }

  // ---------- dessin
  chemin(e) { return G.echantillonner(e).map(({ pts, ferme }) => 'M' + pts.map(([x, y]) => `${r2(x)} ${r2(-y)}`).join(' L') + (ferme ? ' Z' : '')).join(' '); }
  dessiner() {
    const svg = this.svg, r = svg.getBoundingClientRect();
    if (!r.width) return;
    this.vue.h = this.vue.w * (r.height / r.width);
    svg.setAttribute('viewBox', `${this.vue.x} ${this.vue.y} ${this.vue.w} ${this.vue.h}`);
    const k = this.mmParPx, R = this.reglages;
    const pas = [1, 5, 10, 50, 100, 500, 1000, 5000].find((p) => p / k >= 14) || 5000;
    let s = `<defs><pattern id="cad-g" width="${pas}" height="${pas}" patternUnits="userSpaceOnUse"><path d="M ${pas} 0 L 0 0 0 ${pas}" fill="none" stroke="${sombre() ? '#25282c' : '#e8e4dd'}" stroke-width="${k}"/></pattern>
      <pattern id="cad-G" width="${pas * 10}" height="${pas * 10}" patternUnits="userSpaceOnUse"><rect width="${pas * 10}" height="${pas * 10}" fill="url(#cad-g)"/><path d="M ${pas * 10} 0 L 0 0 0 ${pas * 10}" fill="none" stroke="${sombre() ? '#33373d' : '#d2cdc4'}" stroke-width="${k}"/></pattern></defs>
      <rect x="${this.vue.x - this.vue.w}" y="${this.vue.y - this.vue.h * 2}" width="${this.vue.w * 3}" height="${this.vue.h * 5}" fill="url(#cad-G)"/>
      <line x1="${this.vue.x - this.vue.w}" y1="0" x2="${this.vue.x + 2 * this.vue.w}" y2="0" stroke="#c0392b" stroke-width="${k}" opacity=".45"/><line x1="0" y1="${this.vue.y - 2 * this.vue.h}" x2="0" y2="${this.vue.y + 3 * this.vue.h}" stroke="#3c8c4a" stroke-width="${k}" opacity=".45"/>`;
    if (!this.planActif) s += this.fond?.(k) || ''; // meubles construits sur les courbes
    // bords de la face où l'on dessine (repères, accrochables)
    for (const r of this.reference || []) s += `<path d="${this.chemin(r)}" fill="none" stroke="#8a8378" stroke-width="${2.5 * k}" opacity=".75"/>`;
    for (const c of this.etat.contraintes || []) {
      const e = this.entite(c.cible), r = this.entite(c.ref);
      if (!e || !r) continue;
      const b = G.boite(e), on = this.sel.includes(e.id) || this.sel.includes(r.id), x = b.x1 + 4 * k, y = -b.y1 - 4 * k;
      if (on) { const br = G.boite(r); s += `<line x1="${(b.x0 + b.x1) / 2}" y1="${-(b.y0 + b.y1) / 2}" x2="${(br.x0 + br.x1) / 2}" y2="${-(br.y0 + br.y1) / 2}" stroke="#7a4fa0" stroke-width="${k}" stroke-dasharray="${3 * k} ${3 * k}"/>`; }
      s += `<g class="badge-contrainte"><rect x="${x}" y="${y - 12 * k}" width="${16 * k}" height="${14 * k}" rx="${3 * k}" fill="#7a4fa0" opacity="${on ? 1 : 0.75}"/><text x="${x + 8 * k}" y="${y - 2 * k}" font-size="${10 * k}" fill="#fff" text-anchor="middle" font-family="Inter, sans-serif">${SYMBOLE_ALIGN[c.sens]}</text></g>`;
    }
    for (const e of this.affichees()) {
      const on = this.sel.includes(e.id), coul = encre(Calques.couleur(this.etat, e)), verrou = Calques.verrouille(this.etat, e);
      if (e.type === 'texte') {
        const a = e.angle || 0;
        s += `<text x="${e.x}" y="${-e.y}" font-size="${e.h}" font-family="Inter, sans-serif" font-weight="600" fill="${on ? '#d2691e' : coul}" ${verrou ? 'opacity=".45"' : ''} ${a ? `transform="rotate(${-a} ${e.x} ${-e.y})"` : ''} style="white-space:pre">${String(e.texte).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`;
        if (on) s += `<path d="M${G.cadreTexte(e).map(([x, y]) => `${x} ${-y}`).join(' L')} Z" fill="none" stroke="#d2691e" stroke-width="${k}" stroke-dasharray="${5 * k} ${3 * k}"/>`;
        continue;
      }
      if (e.type === 'trait') {
        // l'encre (trait brut, épaisseur selon la pression) et, par-dessus, la courbe lissée qui sert à construire
        s += `<path d="${this.cheminTrait(e.pts, e.pr, k)}" fill="${on ? '#d2691e' : coul}" fill-opacity="${on ? 0.35 : 0.3}" stroke="none" ${verrou ? 'opacity=".45"' : ''}/>`;
        s += `<path d="${this.chemin(e)}" fill="none" stroke="${on ? '#d2691e' : coul}" stroke-width="${(on ? 1.6 : 1.1) * k}" ${on ? `stroke-dasharray="${8 * k} ${3 * k}"` : ''} ${verrou ? 'opacity=".45"' : ''}/>`;
        continue;
      }
      const ferme = G.contoursFermes(e).length > 0;
      s += `<path d="${this.chemin(e)}" fill="${ferme ? (on ? 'rgba(232,140,60,.30)' : Calques.fond(coul)) : 'none'}" fill-rule="evenodd" stroke="${on ? '#d2691e' : coul}" stroke-width="${(on ? 2 : 1.25) * k}" ${on ? `stroke-dasharray="${8 * k} ${3 * k}"` : ''} ${verrou ? 'opacity=".45"' : ''}/>`;
      if (e.type === 'courbe' && on) s += `<polyline points="${e.pts.map(([x, y]) => `${x},${-y}`).join(' ')}" fill="none" stroke="#b5652d" stroke-width="${0.8 * k}" stroke-dasharray="${3 * k} ${3 * k}"/>`;
    }
    // glisser-déplacer : aperçu des formes à la nouvelle place
    const gl = this.glisse;
    if (gl?.deplacer && gl.fin) {
      const f = G.translation(gl.fin[0] - gl.depart[0], gl.fin[1] - gl.depart[1]);
      for (const e of gl.ents) s += `<path d="${this.chemin(G.transformer(e, f, { conserveRect: true }))}" fill="rgba(232,140,60,.15)" stroke="#b5652d" stroke-width="${1.5 * k}" stroke-dasharray="${6 * k} ${4 * k}"/>`;
    }
    // aperçu de la commande en cours
    if (this.apercu && this.accroche) {
      const ap = [].concat(this.apercu(this.accroche.pt) || []);
      for (const e of ap) if (e) s += `<path d="${this.chemin(e)}" fill="${this.apercuPlein ? 'rgba(232,140,60,.45)' : 'none'}" fill-rule="evenodd" stroke="#b5652d" stroke-width="${1.5 * k}" stroke-dasharray="${6 * k} ${4 * k}"/>`;
    }
    // objet survolé dans le menu « Lequel ? »
    if (this.surbrillance) s += `<path d="${this.chemin(this.surbrillance)}" fill="${G.contoursFermes(this.surbrillance).length ? 'rgba(30,136,255,.5)' : 'none'}" fill-rule="evenodd" stroke="#1e88ff" stroke-width="${4 * k}" stroke-linejoin="round"/>`;
    // poignées
    for (const [, p] of this.poignees()) s += `<rect x="${p[0] - 4 * k}" y="${-p[1] - 4 * k}" width="${8 * k}" height="${8 * k}" fill="#fff" stroke="#d2691e" stroke-width="${1.5 * k}"/>`;
    // cotes de la sélection
    for (const e of this.selectionnees().slice(0, 6)) s += this.coteEntite(e, k);
    // flèches de déplacement sur la sélection
    if (!this.attente && !this.glisse && this.sel.length) {
      const bs = this.selectionnees().map(G.boite), b = { x0: Math.min(...bs.map((x) => x.x0)), x1: Math.max(...bs.map((x) => x.x1)), y0: Math.min(...bs.map((x) => x.y0)), y1: Math.max(...bs.map((x) => x.y1)) };
      const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, g = 34 * k, L = 22 * k, w = 8 * k;
      const fl = (d, x, y, ux, uy) => `<g class="fleche" data-fleche="${d}" style="cursor:pointer"><circle cx="${x + ux * L / 2}" cy="${-(y + uy * L / 2)}" r="${16 * k}" fill="transparent"/><path d="M${x} ${-y} L${x + ux * L} ${-(y + uy * L)} M${x + ux * L - uy * w - ux * w} ${-(y + uy * L + ux * w - uy * w)} L${x + ux * L} ${-(y + uy * L)} L${x + ux * L + uy * w - ux * w} ${-(y + uy * L - ux * w - uy * w)}" stroke="#7a4fa0" stroke-width="${2.4 * k}" fill="none" stroke-linecap="round"/></g>`;
      s += fl('R', b.x1 + g * 0.4, cy, 1, 0) + fl('L', b.x0 - g * 0.4, cy, -1, 0) + fl('T', cx, b.y1 + g * 0.4, 0, 1) + fl('B', cx, b.y0 - g * 0.4, 0, -1);
    }
    // boîte de sélection
    if (this.glisse?.boite) {
      const [a, b] = [this.glisse.boite, this.glisse.fin];
      s += `<rect x="${Math.min(a[0], b[0])}" y="${-Math.max(a[1], b[1])}" width="${Math.abs(b[0] - a[0])}" height="${Math.abs(b[1] - a[1])}" fill="rgba(47,111,179,.08)" stroke="#2f6fb3" stroke-width="${k}" ${b[0] < a[0] ? `stroke-dasharray="${5 * k} ${3 * k}"` : ''}/>`;
    }
    // valeur en cours de frappe : on montre exactement ce que donnera Entrée
    const tape = this.saisie.value && this.pointTape(this.saisie.value);
    if (tape) {
      const o = this.attente.options, b = o.base;
      for (const e of [].concat(this.apercu?.(tape) || [])) if (e) s += `<path d="${this.chemin(e)}" fill="none" stroke="#2f6fb3" stroke-width="${2 * k}"/>`;
      s += `<circle cx="${tape[0]}" cy="${-tape[1]}" r="${4 * k}" fill="#2f6fb3"/><text x="${tape[0] + 10 * k}" y="${-tape[1] - 10 * k}" font-size="${13 * k}" font-weight="600" fill="#2f6fb3" font-family="JetBrains Mono, monospace" paint-order="stroke" stroke="${fondCad()}" stroke-width="${4 * k}">${b ? `${fmt(Math.hypot(tape[0] - b[0], tape[1] - b[1]))} · ${fmt(Math.atan2(tape[1] - b[1], tape[0] - b[0]) / DEG)}°` : `${fmt(tape[0])}, ${fmt(tape[1])}`}  ↵</text>`;
    }
    // centres des formes survolées, pour viser le milieu d'un rond ou d'un rectangle
    for (const c of this.centresVus || []) s += `<path d="M${c[0] - 5 * k} ${-c[1]} H${c[0] + 5 * k} M${c[0]} ${-c[1] - 5 * k} V${-c[1] + 5 * k}" stroke="#2f6fb3" stroke-width="${1.2 * k}" opacity=".75"/>`;
    // accrochage
    const acc = this.accroche;
    if (acc && ((this.attente && this.attente.type !== 'trait') || this.glisse?.poignee !== undefined || this.glisse?.deplacer)) {
      const [x, y] = acc.pt, t = 6 * k;
      if (acc.guides?.x) s += `<line x1="${acc.guides.x[0]}" y1="${-acc.guides.x[1]}" x2="${x}" y2="${-y}" stroke="#2f6fb3" stroke-width="${k}" stroke-dasharray="${4 * k} ${3 * k}"/>`;
      if (acc.guides?.y) s += `<line x1="${acc.guides.y[0]}" y1="${-acc.guides.y[1]}" x2="${x}" y2="${-y}" stroke="#2f6fb3" stroke-width="${k}" stroke-dasharray="${4 * k} ${3 * k}"/>`;
      if (acc.type && acc.type !== 'repere') {
        s += `<rect x="${x - t}" y="${-y - t}" width="${2 * t}" height="${2 * t}" fill="none" stroke="#2f6fb3" stroke-width="${1.6 * k}"/>`;
        s += `<text x="${x + t * 1.4}" y="${-y - t * 1.2}" font-size="${11 * k}" fill="#2f6fb3" font-family="Inter, sans-serif" paint-order="stroke" stroke="${fondCad()}" stroke-width="${3 * k}">${NOMS_ACCROCHE[acc.type] || ''}</text>`;
      }
      const o = this.attente?.options || {}, base = gl?.deplacer ? gl.depart : o.base;
      // rotation et arc : ligne de référence et ouverture de l'angle
      if (o.angulaire) {
        const l = Math.hypot(x - base[0], y - base[1]), ray = Math.min(l * 0.5, 60 * k), a = tourne(Math.atan2(y - base[1], x - base[0]) - o.angleRef), pts = [];
        for (let i = 0; i <= 32; i++) { const b = o.angleRef + (a * i) / 32; pts.push(`${base[0] + ray * Math.cos(b)},${-(base[1] + ray * Math.sin(b))}`); }
        s += `<line x1="${base[0]}" y1="${-base[1]}" x2="${base[0] + l * Math.cos(o.angleRef)}" y2="${-(base[1] + l * Math.sin(o.angleRef))}" stroke="#2f6fb3" stroke-width="${0.8 * k}" stroke-dasharray="${4 * k} ${3 * k}"/><polyline points="${pts.join(' ')}" fill="none" stroke="#2f6fb3" stroke-width="${1.2 * k}"/>`;
      }
      // mesure en direct, à côté de la souris
      const info = this.attente?.type !== 'entite' && (o.infos ? o.infos(acc.pt) : base ? `${fmt(Math.hypot(x - base[0], y - base[1]))}  ·  ${fmt(Math.atan2(y - base[1], x - base[0]) / DEG)}°` : '');
      if (info) s += `<text class="cad-mesure" x="${x + 14 * k}" y="${-y + 24 * k}" font-size="${13 * k}" font-weight="600" fill="${encre('#24221f')}" font-family="JetBrains Mono, monospace" paint-order="stroke" stroke="${fondCad()}" stroke-width="${4 * k}">${info}</text>`;
      if (base) s += `<line x1="${base[0]}" y1="${-base[1]}" x2="${x}" y2="${-y}" stroke="#2f6fb3" stroke-width="${0.8 * k}" opacity=".5"/>`;
    }
    if (this.trace) s += `<path class="cad-trace" d="${this.cheminTrait(this.trace.pts, this.trace.pr, k)}" fill="${encre(Calques.couleur(this.etat, { calque: this.etat.calqueActif }))}" fill-opacity=".85"/>`;
    svg.innerHTML = s;
  }
  // Ruban d'épaisseur variable (pression du stylet) autour d'un trait : 0,6 à 3 px à l'écran
  cheminTrait(pts, pr, k) {
    if (!pts?.length) return '';
    const n = pts.length, w = (i) => (0.6 + 2.4 * (pr ? pr[i] ?? 0.5 : 0.5)) * k, g = [], d = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, r = w(i);
      g.push(`${(pts[i][0] + nx * r).toFixed(2)} ${(-(pts[i][1] + ny * r)).toFixed(2)}`); d.push(`${(pts[i][0] - nx * r).toFixed(2)} ${(-(pts[i][1] - ny * r)).toFixed(2)}`);
    }
    return `M${g.join('L')}L${d.reverse().join('L')}Z`;
  }
  coteEntite(e, k) {
    const fs = 11 * k;
    const texte = (x, y, t) => `<text pointer-events="none" x="${x}" y="${-y}" font-size="${fs}" fill="#b5652d" text-anchor="middle" font-family="JetBrains Mono, monospace" paint-order="stroke" stroke="${fondCad()}" stroke-width="${3 * k}">${t}</text>`;
    if (e.type === 'ligne') { const m = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2]; return texte(m[0], m[1] + 8 * k, `${fmt(Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]))}`); }
    if (e.type === 'cercle') return texte(e.cx, e.cy, `Ø${fmt(e.r * 2)}`);
    if (e.type === 'texte') return texte(e.x, e.y - 0.2 * e.h - 14 * k, `texte h ${fmt(e.h)}`);
    if (e.type === 'arc') { const m = G.pointArc(e, e.a0 + G.balayage(e) / 2); return texte(m[0], m[1] + 8 * k, `R${fmt(e.r)}`); }
    const b = G.boite(e);
    let t = `${fmt(b.x1 - b.x0)} × ${fmt(b.y1 - b.y0)}`;
    if (e.meta?.cintre) t += ` · cintré, développé ${e.meta.developpe}`;
    return texte((b.x0 + b.x1) / 2, b.y1 + 10 * k, t);
  }
}
