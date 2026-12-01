// Éditeur de dessin précis (onglet Dessin), sur le modèle de Rhino :
// commandes avec invite, points cliqués ou tapés (x,y · @dx,dy · @d<angle · distance · <angle), accrochages,
// mode Ortho (F8 ou Maj), repères d'alignement, poignées d'édition, annuler.
import * as G from './geometrie.js';
import { chargerClipper } from '../model/dessin.js';

const ECH = 100;
const versC = (cs) => cs.map((c) => c.map(([x, y]) => ({ X: Math.round(x * ECH), Y: Math.round(y * ECH) })));
const depuisC = (ps) => ps.map((p) => p.map((q) => [q.X / ECH, q.Y / ECH]));
const r2 = (n) => Math.round(n * 100) / 100;
const fmt = (n) => (Math.round(n * 10) / 10).toString().replace('.', ',');

export const ACCROCHAGES = [['fin', 'Fin'], ['milieu', 'Milieu'], ['centre', 'Centre'], ['intersection', 'Int'], ['perpendiculaire', 'Perp'], ['tangente', 'Tan'], ['quadrant', 'Quad'], ['proche', 'Proche'], ['grille', 'Grille']];

export const COMMANDES = {
  ligne: ['Ligne', 'L'], polyligne: ['Polyligne', 'PL'], arc: ['Arc 3 points', 'A'], arccentre: ['Arc par centre', 'AC'], cercle: ['Cercle', 'C'], rectangle: ['Rectangle', 'R'],
  courbe: ['Courbe interpolée', 'CI'], courbecp: ['Courbe à points de contrôle', 'CP'],
  deplacer: ['Déplacer', 'M'], copier: ['Copier', 'CO'], rotation: ['Rotation', 'RO'], miroir: ['Miroir', 'MI'], echelle: ['Échelle', 'E'],
  reseau: ['Réseau', 'RE'], reseaupolaire: ['Réseau polaire', 'RP'],
  decaler: ['Décaler', 'O'], conge: ['Congé', 'F'], chanfrein: ['Chanfrein', 'CH'], joindre: ['Joindre', 'J'], eclater: ['Éclater', 'X'], epaissir: ['Épaissir (panneau cintré)', 'EP'],
  union: ['Union', 'U'], difference: ['Différence', 'D'], intersection: ['Intersection', 'I'], supprimer: ['Supprimer', 'DEL'], annuler: ['Annuler', 'Z'],
};

// Barre d'outils regroupée (comme les panneaux de Fusion 360 / Rhino) et icônes
export const BARRE = [
  ['Créer', ['ligne', 'rectangle', 'cercle', 'arc', 'arccentre', 'courbe', 'courbecp']],
  ['Modifier', ['deplacer', 'copier', 'rotation', 'miroir', 'echelle']],
  ['Répéter', ['reseau', 'reseaupolaire']],
  ['Courbes', ['decaler', 'conge', 'chanfrein', 'joindre', 'eclater', 'epaissir']],
  ['Combiner', ['union', 'difference', 'intersection']],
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
  union: I('<path d="M8 4.5 A5.5 5.5 0 1 0 8 15.5 A5.5 5.5 0 1 0 12 4.5 A5.5 5.5 0 0 0 8 4.5" fill="currentColor" fill-opacity=".25"/>'),
  difference: I('<circle cx="8" cy="10" r="5.5" fill="currentColor" fill-opacity=".25"/><circle cx="12" cy="10" r="5.5" fill="var(--surface)"/>'),
  intersection: I('<circle cx="8" cy="10" r="5.5"/><circle cx="12" cy="10" r="5.5"/><path d="M10 5.3 A5.5 5.5 0 0 1 10 14.7 A5.5 5.5 0 0 1 10 5.3" fill="currentColor" fill-opacity=".4"/>'),
  annuler: I('<path d="M5 8 H13 A4 4 0 0 1 13 16 H8"/><path d="M8 5 L5 8 L8 11"/>'),
  supprimer: I('<path d="M4 6 H16 M8 6 V4 H12 V6 M6 6 L7 17 H13 L14 6"/>'),
  select: I('<path d="M5 3 L15 11 L10.5 12 L13 17 L11 18 L8.5 13 L5 16 Z"/>'),
};

class Annule extends Error {}

export class EditeurCAD {
  constructor({ svg, invite, saisie, etat, reglages, onChange, onSelection, onCoord, onCommande }) {
    Object.assign(this, { svg, invite, saisie, etat, reglages, onChange, onSelection, onCoord, onCommande });
    this.vue = { x: -200, y: -1400, w: 2600, h: 1600 };
    this.sel = [];
    this.historique = [];
    this.attente = null; // { type:'point'|'nombre'|'entite', resoudre, rejeter, options }
    this.curseur = [0, 0];
    this.dernier = null;
    this.apercu = null;
    this.contrainteAngle = null;
    etat.entites ||= [];
    etat.compteur ||= 0;
    this.brancher();
    this.inviteRepos();
  }

  // ---------- utilitaires
  get mmParPx() { return this.vue.w / Math.max(1, this.svg.clientWidth); }
  nouvelId() { return 'E' + ++this.etat.compteur; }
  ajouter(e) { const n = { ...e, id: this.nouvelId() }; this.etat.entites.push(n); return n; }
  entite(id) { return this.etat.entites.find((e) => e.id === id); }
  selectionnees() { return this.sel.map((id) => this.entite(id)).filter(Boolean); }
  memoriser() { this.historique.push(JSON.stringify(this.etat.entites)); if (this.historique.length > 60) this.historique.shift(); }
  annuler() { const h = this.historique.pop(); if (h) { this.etat.entites = JSON.parse(h); this.sel = []; this.valider(); } }
  valider() { this.onChange?.(); this.dessiner(); this.onSelection?.(this.selectionnees()); }
  message(t) { this.invite.textContent = t; }
  inviteRepos() { this.message('Commande : (tape un nom ou une lettre — L, PL, A, C, R, CI, O, F, M, RO…)'); }

  pointEcran(e) {
    const pt = this.svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(this.svg.getScreenCTM().inverse());
    return [p.x, -p.y];
  }

  // ---------- accrochages
  accrocher(brut, shift, ignorer = null) {
    const tol = 10 * this.mmParPx, R = this.reglages;
    const base = this.attente?.options?.base;
    let p = brut;
    // Ortho (F8 / Maj) puis contrainte d'angle tapée
    if (base && (R.ortho !== shift)) {
      const pas = ((R.angleOrtho || 90) * Math.PI) / 180;
      const a = Math.round(Math.atan2(brut[1] - base[1], brut[0] - base[0]) / pas) * pas;
      const d = Math.hypot(brut[0] - base[0], brut[1] - base[1]);
      p = [base[0] + d * Math.cos(a), base[1] + d * Math.sin(a)];
    }
    if (base && this.contrainteAngle !== null) {
      const a = this.contrainteAngle, u = [Math.cos(a), Math.sin(a)];
      const t = (brut[0] - base[0]) * u[0] + (brut[1] - base[1]) * u[1];
      p = [base[0] + t * u[0], base[1] + t * u[1]];
    }
    const proches = this.etat.entites.filter((e) => {
      if (ignorer && ignorer.includes(e.id)) return false;
      const b = G.boite(e);
      return brut[0] > b.x0 - tol && brut[0] < b.x1 + tol && brut[1] > b.y0 - tol && brut[1] < b.y1 + tol;
    });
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
    if (cands.length) return { pt: cands[0].pt, type: cands[0].type };
    if (R.osnap.proche && segs.length) {
      const q = segs.map(({ s }) => G.projeteSurSegment(brut, s)).sort((a, b) => Math.hypot(a[0] - brut[0], a[1] - brut[1]) - Math.hypot(b[0] - brut[0], b[1] - brut[1]))[0];
      if (Math.hypot(q[0] - brut[0], q[1] - brut[1]) < tol * 0.6) return { pt: q, type: 'proche' };
    }
    // repères d'alignement (comme SmartTrack) : même x ou même y qu'un point clé
    const guides = {};
    if (R.reperes) {
      const cles = proches.length < 60 ? this.etat.entites.flatMap((e) => { const k = G.pointsCles(e); return [...k.fin, ...k.centre, ...k.milieu]; }) : [];
      if (base) cles.push(base);
      for (const q of cles) {
        if (Math.abs(q[0] - p[0]) < tol * 0.5 && !guides.x) { guides.x = q; }
        if (Math.abs(q[1] - p[1]) < tol * 0.5 && !guides.y) { guides.y = q; }
      }
      if (guides.x) p = [guides.x[0], p[1]];
      if (guides.y) p = [p[0], guides.y[1]];
      if (guides.x || guides.y) return { pt: p, type: 'repere', guides };
    }
    if (R.osnap.grille) { const g = R.grille || 5; p = [Math.round(p[0] / g) * g, Math.round(p[1] / g) * g]; }
    return { pt: p, type: null };
  }

  // ---------- attentes (commandes)
  demanderPoint(texte, options = {}) {
    this.message(texte);
    this.contrainteAngle = null;
    return new Promise((resoudre, rejeter) => { this.attente = { type: 'point', resoudre, rejeter, options }; this.dessiner(); });
  }
  demanderNombre(texte, defaut) {
    this.message(`${texte}${defaut !== undefined ? ` <${defaut}>` : ''}`);
    return new Promise((resoudre, rejeter) => { this.attente = { type: 'nombre', resoudre, rejeter, options: { defaut } }; this.saisie.focus(); });
  }
  demanderEntite(texte, filtre = () => true) {
    this.message(texte);
    return new Promise((resoudre, rejeter) => { this.attente = { type: 'entite', resoudre, rejeter, options: { filtre } }; });
  }
  async demanderSelection(texte) {
    if (this.sel.length) return this.selectionnees();
    this.message(texte + ' (clic, ou fenêtre + Entrée)');
    await new Promise((resoudre, rejeter) => { this.attente = { type: 'selection', resoudre, rejeter, options: {} }; });
    if (!this.sel.length) throw new Annule();
    return this.selectionnees();
  }
  resoudre(v) { const a = this.attente; this.attente = null; this.apercu = null; a?.resoudre(v); }

  interpreterSaisie(t) {
    const a = this.attente;
    const s = t.trim().replace(/\s+/g, '');
    if (!a) {
      if (!t.trim()) { if (this.derniereCommande) this.lancer(this.derniereCommande); return; }
      const cmd = this.trouverCommande(t.trim());
      if (cmd) { this.derniereCommande = cmd; this.lancer(cmd); } else this.message(`Commande inconnue : « ${t} »`);
      return;
    }
    if (a.type === 'nombre') {
      if (s === '' && a.options.defaut !== undefined) return this.resoudre(a.options.defaut);
      const n = parseFloat(s.replace(',', '.'));
      if (!isNaN(n)) return this.resoudre(n);
      return;
    }
    if (a.type === 'selection' && s === '') return this.resoudre(true);
    if (a.type !== 'point') return;
    if (s === '') return a.options.finEntree ? this.resoudre(null) : undefined;
    if (/^[fFcC]$/.test(s) && a.options.fermer) return this.resoudre('fermer');
    if (/^[bB]$/.test(s) && a.options.choixBase) return this.resoudre('base');
    const base = a.options.base;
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
    if ((m = s.match(/^<(-?[\d.,]+)$/))) { this.contrainteAngle = (num(m[1]) * Math.PI) / 180; this.message(`Angle bloqué à ${m[1]}° — tape la longueur ou clique`); return; }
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
    this.message('Saisie non comprise. Exemples : 600 (longueur) · 600,400 · @600,0 · @800<45 · <30');
  }

  trouverCommande(t) {
    const x = t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const alias = { line: 'ligne', polyline: 'polyligne', circle: 'cercle', rect: 'rectangle', curve: 'courbe', interpcrv: 'courbe', move: 'deplacer', copy: 'copier', rotate: 'rotation', mirror: 'miroir', scale: 'echelle', array: 'reseau', arraypolar: 'reseaupolaire', offset: 'decaler', fillet: 'conge', chamfer: 'chanfrein', join: 'joindre', explode: 'eclater', delete: 'supprimer', undo: 'annuler' };
    if (COMMANDES[x]) return x;
    if (alias[x]) return alias[x];
    const parRaccourci = Object.entries(COMMANDES).find(([, [, r]]) => r.toLowerCase() === x);
    return parRaccourci?.[0] || null;
  }

  async lancer(nom) {
    if (this.attente) { this.attente.rejeter(new Annule()); this.attente = null; }
    if (nom === 'annuler') return this.annuler();
    if (nom === 'supprimer') { if (this.sel.length) { this.memoriser(); this.etat.entites = this.etat.entites.filter((e) => !this.sel.includes(e.id)); this.sel = []; this.valider(); } return; }
    this.commande = nom;
    const jeton = (this.jeton = (this.jeton || 0) + 1); // une commande interrompue ne doit pas effacer la suivante
    this.onCommande?.(nom);
    try {
      await this['cmd_' + nom]();
    } catch (err) {
      if (!(err instanceof Annule)) { console.error(err); this.message('Erreur : ' + err.message); }
    }
    if (jeton !== this.jeton) return;
    this.commande = null;
    this.apercu = null;
    this.contrainteAngle = null;
    this.onCommande?.(null);
    this.inviteRepos();
    this.valider();
  }

  // ---------- commandes de dessin
  // Ligne continue (comme Fusion / Rhino Polyline) : longueur au clavier, accroche au départ, fermeture automatique
  async cmd_ligne() {
    const pts = [await this.demanderPoint('Ligne : clique le point de départ (ou tape x,y)')];
    this.dernier = pts[0];
    for (;;) {
      this.apercu = (p) => ({ type: 'poly', pts: [...pts, p] });
      const n = pts.length;
      const p = await this.demanderPoint(n === 1
        ? 'Ligne : clique le point suivant, ou tape une longueur puis Entrée (dans la direction de la souris) · @800<45 · <90 bloque l’angle'
        : `Ligne : point suivant (${n} posés) · longueur au clavier · clic sur le point de départ ou C pour fermer · Entrée pour finir`,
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
  async cmd_arc() {
    const p1 = await this.demanderPoint('Arc : point de départ');
    this.apercu = (p) => ({ type: 'ligne', a: p1, b: p });
    const p2 = await this.demanderPoint('Arc : point de passage', { base: p1 });
    this.apercu = (p) => G.arcTroisPoints(p1, p2, p) || { type: 'ligne', a: p1, b: p };
    const p3 = await this.demanderPoint('Arc : point de fin', { base: p2 });
    const arc = G.arcTroisPoints(p1, p2, p3);
    if (arc) { this.memoriser(); this.sel = [this.ajouter(arc).id]; }
  }
  async cmd_arccentre() {
    const c = await this.demanderPoint('Arc : centre');
    this.apercu = (p) => ({ type: 'cercle', cx: c[0], cy: c[1], r: Math.hypot(p[0] - c[0], p[1] - c[1]) });
    const d = await this.demanderPoint('Arc : point de départ (fixe le rayon)', { base: c });
    const r = Math.hypot(d[0] - c[0], d[1] - c[1]), a0 = Math.atan2(d[1] - c[1], d[0] - c[0]);
    this.apercu = (p) => ({ type: 'arc', c, r, a0: G.normAngle(a0), a1: G.normAngle(Math.atan2(p[1] - c[1], p[0] - c[0])) });
    const f = await this.demanderPoint('Arc : point de fin (sens trigonométrique)', { base: c });
    this.memoriser(); this.sel = [this.ajouter({ type: 'arc', c, r, a0: G.normAngle(a0), a1: G.normAngle(Math.atan2(f[1] - c[1], f[0] - c[0])) }).id];
  }
  async cmd_cercle() {
    const c = await this.demanderPoint('Cercle : centre');
    this.apercu = (p) => ({ type: 'cercle', cx: c[0], cy: c[1], r: Math.hypot(p[0] - c[0], p[1] - c[1]) });
    const p = await this.demanderPoint('Cercle : rayon (clic ou distance)', { base: c });
    this.memoriser(); this.sel = [this.ajouter({ type: 'cercle', cx: c[0], cy: c[1], r: Math.hypot(p[0] - c[0], p[1] - c[1]) }).id];
  }
  async cmd_rectangle() {
    const a = await this.demanderPoint('Rectangle : clique le premier coin (ou tape x,y)');
    const rect = (b) => ({ type: 'rect', x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) });
    this.apercu = rect;
    let b = await this.demanderPoint('Rectangle : clique le coin opposé, ou tape les cotes « 600,400 » puis Entrée (ou une longueur seule)', { base: a, rect: true });
    if (b.longueur !== undefined) {
      const L = b.longueur, sx = Math.sign((this.curseur[0] - a[0]) || 1);
      this.apercu = (p) => rect([a[0] + sx * L, p[1]]);
      const h = await this.demanderPoint(`Rectangle : longueur ${L} · tape la hauteur puis Entrée, ou clique`, { base: [a[0] + sx * L, a[1]], rect: true });
      const sy = Math.sign((this.curseur[1] - a[1]) || 1);
      b = [a[0] + sx * L, h.longueur !== undefined ? a[1] + sy * h.longueur : h[1]];
    }
    this.memoriser(); this.sel = [this.ajouter(rect(b)).id];
  }
  async courbe(mode) {
    const pts = [await this.demanderPoint(mode === 'ctrl' ? 'Premier point de contrôle' : 'Premier point de passage')];
    for (;;) {
      this.apercu = (p) => ({ type: 'courbe', mode, pts: [...pts, p] });
      const p = await this.demanderPoint(`Point suivant (${pts.length}) · F pour fermer`, { base: pts[pts.length - 1], finEntree: true, fermer: pts.length > 2 });
      if (p === null) break;
      if (p === 'fermer') { this.memoriser(); this.sel = [this.ajouter({ type: 'courbe', mode, pts, ferme: true }).id]; return; }
      pts.push(p);
    }
    if (pts.length > 1) { this.memoriser(); this.sel = [this.ajouter({ type: 'courbe', mode, pts, ferme: false }).id]; }
  }
  cmd_courbe() { return this.courbe('interp'); }
  cmd_courbecp() { return this.courbe('ctrl'); }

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
  // Déplacer / copier : la forme suit la souris depuis son centre ; clic = destination (B : choisir un autre point de base)
  async deplacerOuCopier(copie) {
    const ents = await this.demanderSelection(copie ? 'Copier : clique la forme à copier' : 'Déplacer : clique la forme à déplacer');
    const bs = ents.map(G.boite);
    let base = [(Math.min(...bs.map((b) => b.x0)) + Math.max(...bs.map((b) => b.x1))) / 2, (Math.min(...bs.map((b) => b.y0)) + Math.max(...bs.map((b) => b.y1))) / 2];
    let deja = false;
    for (;;) {
      this.apercu = (p) => ents.map((e) => G.transformer(e, G.translation(p[0] - base[0], p[1] - base[1]), { conserveRect: true }));
      const b = await this.demanderPoint(copie
        ? `Copier : clique où poser la copie · ou tape un décalage @dx,dy / une distance · B : point de base · Entrée : terminer`
        : 'Déplacer : clique la destination · ou tape @dx,dy / une distance · B : choisir le point de base',
      { base, finEntree: copie && deja, choixBase: true });
      if (b === null) break;
      if (b === 'base') { base = await this.demanderPoint('Point de base (accroche un coin, un centre…)'); continue; }
      const f = G.translation(b[0] - base[0], b[1] - base[1]);
      this.memoriser();
      if (copie) { this.sel = ents.map((e) => this.ajouter(G.transformer(e, f, { conserveRect: true })).id); deja = true; this.dessiner(); continue; }
      for (const e of ents) { const t = G.transformer(e, f, { conserveRect: true }); Object.keys(e).forEach((k) => k !== 'id' && delete e[k]); Object.assign(e, t, { id: e.id }); }
      break;
    }
  }
  cmd_deplacer() { return this.deplacerOuCopier(false); }
  cmd_copier() { return this.deplacerOuCopier(true); }
  async cmd_rotation() {
    await this.transformerSel('Rotation : sélectionne les objets', async (ents) => {
      const c = await this.demanderPoint('Centre de rotation');
      this.apercu = (p) => ents.map((e) => G.transformer(e, G.rotation(c, Math.atan2(p[1] - c[1], p[0] - c[0]))));
      const a = await this.demanderNombre('Angle en degrés (sens trigonométrique)', 90);
      const r = (a * Math.PI) / 180;
      const rect = Math.abs(a % 90) < 1e-9;
      return { fn: G.rotation(c, r), opts: { conserveRect: rect } };
    });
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
    await this.transformerSel('Échelle : sélectionne les objets', async () => {
      const c = await this.demanderPoint('Point de base');
      const s = await this.demanderNombre('Facteur d’échelle', 2);
      return { fn: G.echelle(c, s), opts: { uniforme: s, conserveRect: true } };
    });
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
  async cmd_decaler() {
    const ent = this.sel.length === 1 ? this.entite(this.sel[0]) : (await this.demanderEntite('Décaler : clique la courbe')).e;
    const d = await this.demanderNombre('Distance de décalage (mm)', this.reglages.dernierDecalage ?? 20);
    this.reglages.dernierDecalage = d;
    const cote = await this.demanderPoint('Côté du décalage (clic)');
    this.memoriser();
    let res = null;
    if (ent.type === 'cercle') { const dedansC = Math.hypot(cote[0] - ent.cx, cote[1] - ent.cy) < ent.r; res = { ...ent, r: ent.r + (dedansC ? -d : d) }; }
    else if (ent.type === 'arc') { const dedansC = Math.hypot(cote[0] - ent.c[0], cote[1] - ent.c[1]) < ent.r; res = { ...ent, r: ent.r + (dedansC ? -d : d) }; }
    else {
      const ps = G.echantillonner(ent);
      if (ps[0].ferme) {
        const C = await chargerClipper();
        const exterieur = !ps.some((p) => G.dedans(cote, p.pts));
        const co = new C.ClipperOffset(2, 0.1 * ECH);
        co.AddPaths(versC(ps.map((p) => p.pts)), C.JoinType.jtMiter, C.EndType.etClosedPolygon);
        const sol = new C.Paths(); co.Execute(sol, (exterieur ? d : -d) * ECH);
        res = { type: 'region', contours: depuisC(sol) };
      } else {
        const pts = ps[0].pts;
        // côté : signe du produit vectoriel avec le segment le plus proche
        let best = 0, dm = Infinity;
        for (let i = 0; i < pts.length - 1; i++) { const q = G.projeteSurSegment(cote, [pts[i], pts[i + 1]]); const dd = Math.hypot(q[0] - cote[0], q[1] - cote[1]); if (dd < dm) { dm = dd; best = i; } }
        const [a, b] = [pts[best], pts[best + 1]];
        const signe = Math.sign((b[0] - a[0]) * (cote[1] - a[1]) - (b[1] - a[1]) * (cote[0] - a[0])) || 1;
        res = ent.type === 'ligne' ? { type: 'ligne', ...(() => { const o = G.decalerOuvert([ent.a, ent.b], d * signe); return { a: o[0], b: o[1] }; })() } : { type: 'chemin', pts: G.decalerOuvert(pts, d * signe), ferme: false };
      }
    }
    if (res) this.sel = [this.ajouter(res).id];
  }
  async choisirLigne(texte) {
    const { e, pt } = await this.demanderEntite(texte, (x) => ['ligne', 'poly', 'rect', 'region', 'chemin'].includes(x.type));
    return { e, pt };
  }
  // Congé / chanfrein : clic près d'UN angle d'un contour (seul cet angle change), ou deux lignes séparées
  async raccorderAngle(nom, valeur, surSommet, entreLignes) {
    for (;;) {
      const p1 = await this.choisirLigne(`${nom} ${valeur} mm : clique près de l’angle à traiter (ou une 1re ligne) · Échap pour finir`);
      if (p1.e.type !== 'ligne') {
        const s = G.sommetsDe(p1.e);
        if (!s) { this.message('Ce type de forme n’a pas d’angle'); continue; }
        let iBest = -1, dmin = 25 * this.mmParPx;
        s.pts.forEach((q, i) => { const d = Math.hypot(q[0] - p1.pt[0], q[1] - p1.pt[1]); if (d < dmin) { dmin = d; iBest = i; } });
        if (iBest < 0) { this.message('Clique plus près d’un angle'); continue; }
        const pts = surSommet(s.pts, iBest, valeur, s.ferme);
        if (!pts) { this.message('Cet angle ne peut pas être traité (angle plat ou extrémité ouverte)'); continue; }
        this.memoriser();
        const id = p1.e.id;
        Object.keys(p1.e).forEach((k) => delete p1.e[k]);
        Object.assign(p1.e, { id, type: 'poly', pts, ferme: s.ferme });
        this.sel = [id]; this.dessiner();
        continue;
      }
      const p2 = await this.choisirLigne(`${nom} : clique la 2e ligne`);
      const res = entreLignes(p1, p2);
      if (!res) { this.message('Lignes parallèles : impossible'); continue; }
      this.memoriser();
      Object.assign(p1.e, res.l1); Object.assign(p2.e, res.l2);
      this.sel = [this.ajouter(res.arc || res.ligne).id];
      this.dessiner();
    }
  }
  async cmd_conge() {
    const r = await this.demanderNombre('Congé : rayon (mm) puis Entrée', this.reglages.dernierRayon ?? 20);
    this.reglages.dernierRayon = r;
    await this.raccorderAngle('Congé R', r, G.arrondirSommet, (a, b) => G.conge(a.e, a.pt, b.e, b.pt, r));
  }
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
  async cmd_chanfrein() {
    const d = await this.demanderNombre('Chanfrein : distance (mm) puis Entrée', this.reglages.dernierChanfrein ?? 10);
    this.reglages.dernierChanfrein = d;
    await this.raccorderAngle('Chanfrein', d, G.chanfreinSommet, (a, b) => G.chanfrein(a.e, a.pt, b.e, b.pt, d));
  }
  async cmd_joindre() {
    const ents = await this.demanderSelection('Joindre : sélectionne les courbes qui se touchent');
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
    const { e } = this.sel.length === 1 ? { e: this.entite(this.sel[0]) } : await this.demanderEntite('Épaissir : clique la courbe (axe du panneau cintré)');
    if (G.echantillonner(e)[0]?.ferme) return this.message('Épaissir s’applique à une courbe ouverte (arc, polyligne, courbe)');
    const ep = await this.demanderNombre('Épaisseur du panneau (mm)', 19);
    const cote = await this.demanderPoint('Côté de l’épaisseur (clic)');
    const pts = G.echantillonner(e)[0].pts;
    let best = 0, dm = Infinity;
    for (let i = 0; i < pts.length - 1; i++) { const q = G.projeteSurSegment(cote, [pts[i], pts[i + 1]]); const dd = Math.hypot(q[0] - cote[0], q[1] - cote[1]); if (dd < dm) { dm = dd; best = i; } }
    const [a, b] = [pts[best], pts[best + 1]];
    const signe = Math.sign((b[0] - a[0]) * (cote[1] - a[1]) - (b[1] - a[1]) * (cote[0] - a[0])) || 1;
    this.memoriser();
    this.sel = [this.ajouter(G.epaissir(e, ep, signe)).id];
    this.message(`Panneau cintré : développé ${G.longueurPolyligne(G.decalerOuvert(pts, (ep * signe) / 2), false).toFixed(0)} mm`);
  }
  async booleen(op) {
    const ents = await this.demanderSelection(`${op} : sélectionne les contours fermés (le 1er sélectionné est la base)`);
    const fermes = ents.filter((e) => G.contoursFermes(e).length);
    if (fermes.length < 2) return this.message('Il faut au moins deux contours fermés');
    const C = await chargerClipper();
    const c = new C.Clipper();
    c.AddPaths(versC(G.contoursFermes(fermes[0])), C.PolyType.ptSubject, true);
    for (const e of fermes.slice(1)) c.AddPaths(versC(G.contoursFermes(e)), C.PolyType.ptClip, true);
    const sol = new C.Paths();
    c.Execute({ union: C.ClipType.ctUnion, difference: C.ClipType.ctDifference, intersection: C.ClipType.ctIntersection }[op], sol, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
    this.memoriser();
    const ids = new Set(fermes.map((e) => e.id));
    this.etat.entites = this.etat.entites.filter((e) => !ids.has(e.id));
    this.sel = sol.length ? [this.ajouter({ type: 'region', contours: depuisC(sol) }).id] : [];
  }
  cmd_union() { return this.booleen('union'); }
  cmd_difference() { return this.booleen('difference'); }
  cmd_intersection() { return this.booleen('intersection'); }

  // ---------- interaction
  toucher(brut) {
    const tol = 8 * this.mmParPx;
    let best = null, dm = tol;
    for (const e of this.etat.entites) {
      for (const s of G.segments(e)) {
        const q = G.projeteSurSegment(brut, s), d = Math.hypot(q[0] - brut[0], q[1] - brut[1]);
        if (d < dm) { dm = d; best = e; }
      }
    }
    if (best) return best;
    // clic à l'intérieur d'une forme fermée (remplie) : la plus petite qui contient le point
    let aireMin = Infinity;
    for (const e of this.etat.entites) {
      const cs = G.contoursFermes(e);
      if (cs.some((c) => G.dedans(brut, c))) { const a = Math.abs(G.aire(cs[0])); if (a < aireMin) { aireMin = a; best = e; } }
    }
    return best;
  }
  poignees() {
    if (this.sel.length !== 1 || this.attente) return [];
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
      const brut = this.pointEcran(ev);
      this.curseur = brut;
      if (ev.button === 2 || ev.button === 1) { this.glisse = { pan: true, cx: ev.clientX, cy: ev.clientY, x: this.vue.x, y: this.vue.y }; return; }
      const a = this.attente;
      const acc = this.accrocher(brut, ev.shiftKey);
      if (a?.type === 'point') { this.dernier = acc.pt; return this.resoudre(acc.pt); }
      if (a?.type === 'entite') { const e = this.toucher(brut); if (e && a.options.filtre(e)) return this.resoudre({ e, pt: brut }); this.message('Clique sur une forme'); return; }
      // poignées
      const tol = 7 * this.mmParPx;
      const g = !a && this.poignees().find(([, p]) => Math.hypot(p[0] - brut[0], p[1] - brut[1]) < tol);
      if (g) { this.memoriser(); this.glisse = { poignee: g[0], e: this.entite(this.sel[0]) }; return; }
      const e = this.toucher(brut);
      if (e) {
        if (ev.shiftKey || ev.ctrlKey) this.sel = this.sel.includes(e.id) ? this.sel.filter((x) => x !== e.id) : [...this.sel, e.id];
        else if (!this.sel.includes(e.id)) this.sel = [e.id];
        this.dessiner(); this.onSelection?.(this.selectionnees());
        if (a?.type === 'selection' && !ev.shiftKey && !ev.ctrlKey) return this.resoudre(true);
        // glisser une forme sélectionnée = la déplacer (Ctrl ou Alt en relâchant = copie), avec accrochages
        if (!a && this.sel.includes(e.id)) this.glisse = { deplacer: true, depart: acc.pt, ents: this.selectionnees(), x0: ev.clientX, y0: ev.clientY };
      } else this.glisse = { boite: brut, fin: brut };
    });
    // le curseur n'est suivi que dans la zone de dessin : aller taper dans la barre de commande ne change pas la direction
    const suivre = (ev) => {
      if (!this.svg.isConnected || !this.svg.clientWidth) return;
      const dansZone = ev.target === svg || svg.contains(ev.target);
      if (!dansZone && !this.glisse) return;
      const brut = this.pointEcran(ev);
      this.curseur = brut;
      const gl = this.glisse;
      const base = gl?.deplacer ? gl.depart : this.attente?.options?.base;
      this.accroche = this.accrocher(brut, ev.shiftKey, gl?.deplacer ? gl.ents.map((x) => x.id) : null);
      const p = this.accroche.pt;
      this.onCoord?.(`X ${fmt(p[0])}  Y ${fmt(p[1])}${base ? `  ·  d ${fmt(Math.hypot(p[0] - base[0], p[1] - base[1]))}  ∠ ${fmt((Math.atan2(p[1] - base[1], p[0] - base[0]) * 180) / Math.PI)}°` : ''}`);
      if (gl?.pan) { const k = this.mmParPx; this.vue.x = gl.x - (ev.clientX - gl.cx) * k; this.vue.y = gl.y - (ev.clientY - gl.cy) * k; }
      if (gl?.poignee !== undefined && gl.e) { this.bougerPoignee(gl.e, gl.poignee, p); this.onSelection?.(this.selectionnees()); }
      if (gl?.boite) gl.fin = brut;
      if (gl?.deplacer) gl.fin = p;
      this.dessiner();
    };
    window.addEventListener('pointermove', suivre);
    window.addEventListener('pointerup', (ev) => {
      const gl = this.glisse;
      this.glisse = null;
      if (!gl) return;
      if (gl.poignee !== undefined) this.valider();
      if (gl.deplacer && gl.fin && Math.hypot(ev.clientX - gl.x0, ev.clientY - gl.y0) > 3) {
        const f = G.translation(gl.fin[0] - gl.depart[0], gl.fin[1] - gl.depart[1]);
        this.memoriser();
        if (ev.ctrlKey || ev.altKey) this.sel = gl.ents.map((e) => this.ajouter(G.transformer(e, f, { conserveRect: true })).id);
        else for (const e of gl.ents) { const t = G.transformer(e, f, { conserveRect: true }); Object.keys(e).forEach((k) => k !== 'id' && delete e[k]); Object.assign(e, t, { id: e.id }); }
        this.valider();
      }
      if (gl.boite) {
        const [a, b] = [gl.boite, gl.fin];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 4 * this.mmParPx) { if (!this.attente || this.attente.type === 'selection') { this.sel = []; this.valider(); } }
        else {
          // de gauche à droite : objets entièrement dedans ; de droite à gauche : objets touchés (comme Rhino)
          const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
          const croisee = b[0] < a[0];
          this.sel = this.etat.entites.filter((e) => {
            const bb = G.boite(e);
            return croisee ? bb.x1 >= x0 && bb.x0 <= x1 && bb.y1 >= y0 && bb.y0 <= y1 : bb.x0 >= x0 && bb.x1 <= x1 && bb.y0 >= y0 && bb.y1 <= y1;
          }).map((e) => e.id);
          this.valider();
          if (this.attente?.type === 'selection' && this.sel.length) this.resoudre(true);
        }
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
    this.saisie.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { const t = this.saisie.value; this.saisie.value = ''; this.interpreterSaisie(t); ev.preventDefault(); }
      if (ev.key === 'Escape') { this.saisie.value = ''; this.echap(); }
    });
  }
  echap() {
    if (this.attente) { this.attente.rejeter(new Annule()); this.attente = null; this.apercu = null; this.inviteRepos(); }
    else { this.sel = []; this.onSelection?.([]); }
    this.dessiner();
  }
  // touche pressée hors du champ de saisie : on l'envoie dans la ligne de commande (comme Rhino)
  clavier(ev) {
    if (ev.key === 'Escape') return this.echap();
    if (ev.key === 'F8') { this.reglages.ortho = !this.reglages.ortho; this.onChange?.('reglages'); this.dessiner(); ev.preventDefault(); return; }
    if ((ev.key === 'z' || ev.key === 'Z') && ev.ctrlKey) { this.annuler(); ev.preventDefault(); return; }
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && this.sel.length && !this.attente) { this.lancer('supprimer'); ev.preventDefault(); return; }
    if (ev.key === 'Enter' && !this.attente) { if (this.derniereCommande) this.lancer(this.derniereCommande); return; }
    if (ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey) { ev.preventDefault(); this.saisie.focus(); this.saisie.value += ev.key; }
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
    let s = `<defs><pattern id="cad-g" width="${pas}" height="${pas}" patternUnits="userSpaceOnUse"><path d="M ${pas} 0 L 0 0 0 ${pas}" fill="none" stroke="#e8e4dd" stroke-width="${k}"/></pattern>
      <pattern id="cad-G" width="${pas * 10}" height="${pas * 10}" patternUnits="userSpaceOnUse"><rect width="${pas * 10}" height="${pas * 10}" fill="url(#cad-g)"/><path d="M ${pas * 10} 0 L 0 0 0 ${pas * 10}" fill="none" stroke="#d2cdc4" stroke-width="${k}"/></pattern></defs>
      <rect x="${this.vue.x - this.vue.w}" y="${this.vue.y - this.vue.h * 2}" width="${this.vue.w * 3}" height="${this.vue.h * 5}" fill="url(#cad-G)"/>
      <line x1="${this.vue.x - this.vue.w}" y1="0" x2="${this.vue.x + 2 * this.vue.w}" y2="0" stroke="#c0392b" stroke-width="${k}" opacity=".45"/><line x1="0" y1="${this.vue.y - 2 * this.vue.h}" x2="0" y2="${this.vue.y + 3 * this.vue.h}" stroke="#3c8c4a" stroke-width="${k}" opacity=".45"/>`;
    for (const e of this.etat.entites) {
      const on = this.sel.includes(e.id);
      const ferme = G.contoursFermes(e).length > 0;
      s += `<path d="${this.chemin(e)}" fill="${ferme ? (on ? 'rgba(232,140,60,.30)' : 'rgba(86,150,220,.22)') : 'none'}" fill-rule="evenodd" stroke="${on ? '#d2691e' : '#24221f'}" stroke-width="${(on ? 2 : 1.25) * k}" ${on ? `stroke-dasharray="${8 * k} ${3 * k}"` : ''}/>`;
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
      for (const e of ap) if (e) s += `<path d="${this.chemin(e)}" fill="none" stroke="#b5652d" stroke-width="${1.5 * k}" stroke-dasharray="${6 * k} ${4 * k}"/>`;
    }
    // poignées
    for (const [, p] of this.poignees()) s += `<rect x="${p[0] - 4 * k}" y="${-p[1] - 4 * k}" width="${8 * k}" height="${8 * k}" fill="#fff" stroke="#d2691e" stroke-width="${1.5 * k}"/>`;
    // cotes de la sélection
    for (const e of this.selectionnees().slice(0, 6)) s += this.coteEntite(e, k);
    // boîte de sélection
    if (this.glisse?.boite) {
      const [a, b] = [this.glisse.boite, this.glisse.fin];
      s += `<rect x="${Math.min(a[0], b[0])}" y="${-Math.max(a[1], b[1])}" width="${Math.abs(b[0] - a[0])}" height="${Math.abs(b[1] - a[1])}" fill="rgba(47,111,179,.08)" stroke="#2f6fb3" stroke-width="${k}" ${b[0] < a[0] ? `stroke-dasharray="${5 * k} ${3 * k}"` : ''}/>`;
    }
    // accrochage
    const acc = this.accroche;
    if (acc && (this.attente || this.glisse?.poignee !== undefined || this.glisse?.deplacer)) {
      const [x, y] = acc.pt, t = 6 * k;
      if (acc.guides?.x) s += `<line x1="${acc.guides.x[0]}" y1="${-acc.guides.x[1]}" x2="${x}" y2="${-y}" stroke="#2f6fb3" stroke-width="${k}" stroke-dasharray="${4 * k} ${3 * k}"/>`;
      if (acc.guides?.y) s += `<line x1="${acc.guides.y[0]}" y1="${-acc.guides.y[1]}" x2="${x}" y2="${-y}" stroke="#2f6fb3" stroke-width="${k}" stroke-dasharray="${4 * k} ${3 * k}"/>`;
      if (acc.type && acc.type !== 'repere') {
        s += `<rect x="${x - t}" y="${-y - t}" width="${2 * t}" height="${2 * t}" fill="none" stroke="#2f6fb3" stroke-width="${1.6 * k}"/>`;
        s += `<text x="${x + t * 1.4}" y="${-y - t * 1.2}" font-size="${11 * k}" fill="#2f6fb3" font-family="Inter, sans-serif">${{ fin: 'Fin', milieu: 'Milieu', centre: 'Centre', quadrant: 'Quad', intersection: 'Int', perpendiculaire: 'Perp', tangente: 'Tan', proche: 'Proche', point: 'Point', depart: 'Départ — fermer' }[acc.type] || ''}</text>`;
      }
      const base = this.attente?.options?.base;
      if (base) s += `<line x1="${base[0]}" y1="${-base[1]}" x2="${x}" y2="${-y}" stroke="#2f6fb3" stroke-width="${0.8 * k}" opacity=".5"/>`;
    }
    svg.innerHTML = s;
  }
  coteEntite(e, k) {
    const fs = 11 * k;
    const texte = (x, y, t) => `<text x="${x}" y="${-y}" font-size="${fs}" fill="#b5652d" text-anchor="middle" font-family="JetBrains Mono, monospace" paint-order="stroke" stroke="#fbfaf8" stroke-width="${3 * k}">${t}</text>`;
    if (e.type === 'ligne') { const m = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2]; return texte(m[0], m[1] + 8 * k, `${fmt(Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]))}`); }
    if (e.type === 'cercle') return texte(e.cx, e.cy, `Ø${fmt(e.r * 2)}`);
    if (e.type === 'arc') { const m = G.pointArc(e, e.a0 + G.balayage(e) / 2); return texte(m[0], m[1] + 8 * k, `R${fmt(e.r)}`); }
    const b = G.boite(e);
    let t = `${fmt(b.x1 - b.x0)} × ${fmt(b.y1 - b.y0)}`;
    if (e.meta?.cintre) t += ` · cintré, développé ${e.meta.developpe}`;
    return texte((b.x0 + b.x1) / 2, b.y1 + 10 * k, t);
  }
}
