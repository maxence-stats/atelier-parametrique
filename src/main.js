import { Visionneuse } from './render/visionneuse.js';
import { schemaCaisson, TYPOLOGIES, SCHEMA_LIBRE, CONSTRUCTION } from './model/caisson.js';
import { etapesPose, etapesAssemblage } from './model/montage.js';
import { listerModeles, enregistrerModele, supprimerModele, preparerModele, REGLAGES_MODELE } from './render/modeles3d.js';
import { chargerClipper, contours, boiteForme, booleen, decaler, aligner, deplacer, pourExtrusion } from './model/dessin.js';
import { nouveauProjet, ajouterModule, dupliquer, superposer, supprimer, aplatir, boiteModule, aimanter, genererModule } from './model/projet.js';
import { ficheDeDebit, nomenclatureQuinc, totaux, exportCSV } from './model/debit.js';
import { exporterExcel } from './export/excel.js';
import { genererFeuille, FORMATS } from './plans/plans.js';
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

let projet;
try { projet = JSON.parse(localStorage.getItem(CLE)); } catch { projet = null; }
if (!projet || !projet.modules) { projet = nouveauProjet(); ajouterModule(projet, 'caisson-bas'); }
function preparerProjet() {
  projet.cotesManuelles ||= {};
  projet.biblio ||= {};
  projet.stockChutes ||= [];
  projet.reglagesCal = { ...REGLAGES_DEFAUT, ...(projet.reglagesCal || {}) };
  projet.chargement = { ...REGLAGES_CHARGEMENT, ...(projet.chargement || {}) };
  projet.esquisse ||= { formes: [], compteur: 0 };
  projet.montage ||= { mode: 'pose', moduleId: null, etapes: [] };
  projet.camions = JSON.parse(JSON.stringify({ ...CAMIONS_DEFAUT, ...(projet.camions || {}) }));
  appliquerBibliotheque(projet.biblio);
}
preparerProjet();
const matsChoisissables = () => Object.entries(MATERIAUX).filter(([, v]) => !v.feuille);
let sel = { moduleId: projet.modules[0]?.id || null, pieceId: null };
let plat, lignes, quinc, boite, onglet = '3d';
const optionsPlan = { portee: 'projet', format: 'A3', orientation: 'paysage', facades: true, echelle: 0, nomenclature: true };

const vue = new Visionneuse($('#canvas-3d'));
const sauver = () => { try { localStorage.setItem(CLE, JSON.stringify(projet)); } catch {} };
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
  plat = aplatir(projet);
  lignes = ficheDeDebit(plat);
  plat.lignesFiche = lignes;
  quinc = nomenclatureQuinc(plat.quinc);
  boite = boiteTotale();
  vue.construire(plat, boite);
  if (vue.ambiance !== 'studio') vue.setAmbiance(vue.ambiance, boite);
  vue.selectionner(sel);
  if (inspecteur) afficherInspecteur();
  afficherResume();
  if (typeof majVcb === 'function') majVcb();
  if (onglet === 'plans') dessinerPlan();
  if (onglet === 'fiche') afficherFiche();
  if (onglet === 'calepinage') afficherCalepinage();
  if (onglet === 'materiaux') afficherMateriaux();
  if (onglet === 'chargement') afficherChargement();
  sauver();
}

function afficherResume() {
  const t = totaux(lignes, quinc);
  const m2 = Object.values(t.parMat).reduce((s, v) => s + v.surface, 0);
  $('#resume').innerHTML = `${projet.modules.length} meuble${projet.modules.length > 1 ? 's' : ''} · ${t.pieces} pièces<br>${f2(m2)} m² · ${f2(t.poidsTotal, 1)} kg` +
    (boite ? `<br>${Math.round(boite.x1 - boite.x0)} × ${Math.round(boite.y1)} × ${Math.round(boite.z1 - boite.z0)} mm` : '');
}

// ---------- Inspecteur (panneau gauche)
function afficherInspecteur() {
  const box = $('#inspecteur');
  box.innerHTML = '';
  const m = moduleSel();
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
  const oeil = (cache) => (cache ? '◌' : '●');
  let h = `<div class="carte-titre"><h2 style="margin:0">Calques</h2><div class="segment" id="cq-onglets"><button data-t="meubles" class="${(sel.calques || 'meubles') === 'meubles' ? 'actif' : ''}">Meubles</button><button data-t="materiaux" class="${sel.calques === 'materiaux' ? 'actif' : ''}">Matériaux</button></div></div>`;
  if ((sel.calques || 'meubles') === 'meubles') {
    h += projet.modules.map((x) => `<div class="calque ${vue.modulesCaches.has(x.id) ? 'cache' : ''} ${x.id === sel.moduleId ? 'mod actif' : ''}" data-mod="${x.id}" style="cursor:pointer">
      <button class="oeil" data-oeil-mod="${x.id}" title="Afficher / cacher">${oeil(vue.modulesCaches.has(x.id))}</button>
      <span class="pastille" style="font-family:var(--mono);font-size:11px;background:var(--texte);color:#fff;border-radius:4px;padding:1px 5px">${x.id}</span>${nomTypo(x)}
      <span class="fin"><small>${x.params.largeur}×${x.params.hauteur}</small></span></div>`).join('') || '<div class="note">Projet vide : menu « Ajouter ».</div>';
  } else {
    const parMat = {};
    for (const l of lignes) parMat[l.materiauId] = (parMat[l.materiauId] || 0) + l.qte;
    h += Object.entries(parMat).map(([k, n]) => `<div class="calque ${vue.matsCaches.has(k) ? 'cache' : ''}">
      <button class="oeil" data-oeil-mat="${k}">${oeil(vue.matsCaches.has(k))}</button>
      <span class="pastille-mat" style="background:${couleurApercu(k)}"></span>${MATERIAUX[k].nom}
      <span class="fin"><small>${n} p.</small><button class="btn-mini" data-fiche-mat="${k}" title="Fiche de débit de ce matériau (Excel)">⤓</button></span></div>`).join('');
  }
  if (vue.masques.size) h += `<div class="ligne-btn"><button class="btn-mini" data-a="reafficher">Réafficher les ${vue.masques.size} pièce(s) masquée(s)</button></div>`;
  c.innerHTML = h;
  c.querySelectorAll('#cq-onglets button').forEach((b) => (b.onclick = () => { sel.calques = b.dataset.t; afficherInspecteur(); }));
  c.querySelectorAll('[data-mod]').forEach((d) => (d.onclick = (e) => { if (!e.target.closest('.oeil')) choisir({ moduleId: d.dataset.mod, pieceId: null }); }));
  c.querySelectorAll('[data-oeil-mod]').forEach((b) => (b.onclick = () => { basculer(vue.modulesCaches, b.dataset.oeilMod); }));
  c.querySelectorAll('[data-oeil-mat]').forEach((b) => (b.onclick = () => { basculer(vue.matsCaches, b.dataset.oeilMat); }));
  c.querySelectorAll('[data-fiche-mat]').forEach((b) => (b.onclick = () => exporterFiche({ materiau: b.dataset.ficheMat })));
  c.querySelector('[data-a=reafficher]')?.addEventListener('click', () => { vue.masques.clear(); vue.appliquer(); afficherInspecteur(); });
  return c;
}
function basculer(ens, k) { if (ens.has(k)) ens.delete(k); else ens.add(k); vue.appliquer(); afficherInspecteur(); }

function carteModule(m) {
  const cm = document.createElement('div');
  cm.className = 'carte';
  const autres = projet.modules.filter((x) => x.id !== m.id);
  cm.innerHTML = `<div class="carte-titre"><b>${m.id} · ${nomTypo(m)}</b></div>
    <div class="ligne-btn">
      <button class="btn-mini" data-a="dup">⧉ Dupliquer à côté</button>
      <button class="btn-mini" data-a="sup">⬒ Superposer</button>
      <button class="btn-mini danger" data-a="del">✕ Supprimer</button>
    </div>
    <div style="margin-top:10px"><h2>Position (mm)</h2>
      <div class="trio">${['X', 'Y (hauteur)', 'Z'].map((l, i) => `<div><label>${l}</label><input type="number" step="10" data-pos="${i}" value="${m.position[i]}"></div>`).join('')}</div>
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

  (m.typo === 'libre' ? SCHEMA_LIBRE : SCHEMA).forEach((g, gi) => {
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
  return cm;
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
    input = `<div class="unite"><input type="number" min="${c.min}" max="${c.max}" step="${c.pas}" value="${p[c.cle]}"><span>${c.unite}</span></div>`;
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
  d.querySelector('[data-a=fermer]').onclick = () => choisir({ moduleId: m.id, pieceId: null });
  return d;
}

function choisir(s) {
  sel = { ...s, ouverts: sel.ouverts, calques: sel.calques };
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

vue.onSelection = (s) => {
  if (modeAligner) {
    if (s.moduleId && s.moduleId !== sel.moduleId) {
      const m = moduleSel(), ref = projet.modules.find((x) => x.id === s.moduleId);
      aligner3D(m, ref, modeAligner);
      finAligner();
      recalculer(true);
    }
    return;
  }
  if (s.moduleId || !vue.modeDeplacement) choisir(s);
};

// ---------- Poussé-tiré (comme SketchUp) : la face tirée change la cote, la face opposée reste en place
let baseTirer = null;
let attenteTirer = false;
$('#btn-pousser').onclick = () => {
  vue.outilPousser = !vue.outilPousser;
  $('#btn-pousser').classList.toggle('actif', vue.outilPousser);
  $('#aide').textContent = vue.outilPousser ? 'Poussé-tiré : clique-glisse une face extérieure d’un meuble (pas de 5 mm)' : AIDE;
};
vue.onPousser = (mid, axe, signe, mm, fin) => {
  const m = projet.modules.find((x) => x.id === mid);
  if (!m || m.typo === 'libre') return;
  if (!baseTirer) baseTirer = { params: { ...m.params }, position: [...m.position] };
  const b = baseTirer;
  const dim = { x: 'largeur', y: 'hauteur', z: 'profondeur' }[axe];
  const champ = SCHEMA[0].champs.find((c) => c.cle === dim);
  const v = Math.max(champ.min, Math.min(champ.max, b.params[dim] + mm));
  const reel = v - b.params[dim];
  m.params[dim] = v;
  const i = { x: 0, y: 1, z: 2 }[axe];
  m.position = [...b.position];
  if (axe === 'y') { if (signe < 0) m.position[1] = Math.max(0, b.position[1] - reel); }
  else m.position[i] = b.position[i] + (signe * reel) / 2;
  $('#aide').textContent = `${m.id} · ${champ.label} : ${v} mm (${reel >= 0 ? '+' : ''}${reel})`;
  if (fin) { baseTirer = null; recalculer(true); return; }
  if (!attenteTirer) { attenteTirer = true; requestAnimationFrame(() => { attenteTirer = false; recalculer(false); }); }
};

// ---------- Saisie de distance au clavier (comme la boîte de mesure de SketchUp)
const AXES_VCB = { x: ['X', '#c0392b'], y: ['Y (hauteur)', '#2f6fb3'], z: ['Z (profondeur)', '#3c8c4a'] };
let axeVcb = 'x';
function majVcb() {
  $('#vcb').hidden = !(onglet === '3d' && sel.moduleId);
  $('#vcb-axe').textContent = AXES_VCB[axeVcb][0];
  $('#vcb-axe').style.background = AXES_VCB[axeVcb][1];
}
$('#vcb-val').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight') { axeVcb = 'x'; majVcb(); e.preventDefault(); }
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { axeVcb = 'y'; majVcb(); e.preventDefault(); }
  if (e.key === 'ArrowLeft') { axeVcb = 'z'; majVcb(); e.preventDefault(); }
  if (e.key === 'Escape') { e.target.value = ''; e.target.blur(); }
  if (e.key === 'Enter') {
    const d = parseFloat(e.target.value.replace(',', '.'));
    if (isNaN(d) || !sel.moduleId) return;
    let m = moduleSel();
    if (e.ctrlKey) { m = dupliquer(projet, m.id); m.position = [...moduleSel().position]; sel.moduleId = m.id; }
    m.position[{ x: 0, y: 1, z: 2 }[axeVcb]] += d;
    if (m.position[1] < 0) m.position[1] = 0;
    e.target.value = ''; e.target.blur();
    choisir({ moduleId: m.id, pieceId: null });
  }
});
document.addEventListener('keydown', (e) => {
  if (onglet !== '3d' || !sel.moduleId || e.target.matches('input, select, textarea')) return;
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
vue.onDeplacement = (id, pos, fin) => {
  const m = projet.modules.find((x) => x.id === id);
  if (!m) return null;
  const p = aimanter(projet, id, pos);
  p[1] = Math.max(0, p[1]);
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
menuAjouter.insertAdjacentHTML('beforeend', '<hr><div class="note" style="padding:4px 10px">Bientôt : tables, chaises, panneaux claire-voie, caissons d’angle.</div>');

const VISIBLES = [['facade', 'Façades (portes)'], ['corps', 'Corps et étagères'], ['fond', 'Fonds'], ['plan', 'Plans de travail'], ['quincaillerie', 'Quincaillerie et assemblages'], ['cotes', 'Cotes 3D']];
for (const [k, n] of VISIBLES) {
  const l = document.createElement('label');
  l.innerHTML = `<input type="checkbox" checked> ${n}`;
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
function telecharger(contenu, nom, type) {
  const blob = contenu instanceof Blob ? contenu : new Blob([contenu], { type });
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
const ACTIONS = {
  excel: () => exporterFiche(),
  csv: () => telecharger(exportCSV(lignes, quinc), `fiche-debit-${nomBase()}.csv`, 'text/csv;charset=utf-8'),
  image: () => { const a = document.createElement('a'); a.href = vue.capture(2400, 1600); a.download = `rendu-${nomBase()}.png`; a.click(); },
  sauver: () => telecharger(JSON.stringify(projet, null, 2), `${nomBase()}.json`, 'application/json'),
  ouvrir: () => $('#fichier').click(),
  nouveau: () => {
    if (!confirm('Nouveau projet ? Le projet actuel sera remplacé (pense à l’enregistrer).')) return;
    projet = nouveauProjet(); preparerProjet(); ajouterModule(projet, 'caisson-bas');
    vue.cadre = false;
    choisir({ moduleId: projet.modules[0].id, pieceId: null });
  },
};
document.querySelectorAll('[data-action]').forEach((b) => (b.onclick = () => { fermerMenus(); ACTIONS[b.dataset.action](); }));
$('#fichier').onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const p = JSON.parse(await f.text());
    if (!p.modules) throw new Error('Fichier de projet invalide');
    projet = p; preparerProjet(); vue.cadre = false;
    choisir({ moduleId: projet.modules[0]?.id || null, pieceId: null });
  } catch (err) { alert(err.message); }
  e.target.value = '';
};

// ---------- Outils 3D
$('#eclate').oninput = (e) => vue.setEclate(parseFloat(e.target.value));
$('#eclate-seul').onchange = (e) => vue.setEclateSeul(e.target.checked);
document.querySelectorAll('#modes button').forEach((b) => (b.onclick = () => {
  document.querySelectorAll('#modes button').forEach((x) => x.classList.toggle('actif', x === b));
  vue.setMode(b.dataset.mode);
}));
$('#btn-recadrer').onclick = () => boite && vue.recadrer(boite);
$('#vue-pdv').onchange = (e) => { if (e.target.value) vue.pointDeVue(e.target.value, boite); e.target.value = ''; };
$('#vue-amb').onchange = (e) => {
  vue.setAmbiance(e.target.value, boite);
  if (e.target.value !== 'studio') { vue.setVisible('cotes', false); }
};
$('#btn-photo').onclick = () => ACTIONS.image();
$('#btn-hd').onclick = async () => {
  const on = await vue.basculerHD();
  $('#btn-hd').classList.toggle('actif', on);
};
$('#btn-deplacer').onclick = () => {
  const on = !vue.modeDeplacement;
  vue.setDeplacement(on);
  $('#btn-deplacer').classList.toggle('actif', on);
};
$('#replier').onclick = () => {
  $('#espace').classList.toggle('replie');
  $('#replier').textContent = $('#espace').classList.contains('replie') ? '›' : '‹';
  if (onglet === 'plans') ajusterZoom();
};
document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, select, textarea')) return;
  if (e.key === 'Escape') {
    if (modeAligner) finAligner();
    else if (vue.outilPousser) $('#btn-pousser').click();
    else if (outil) choisirOutil(null);
    else choisir({ moduleId: null, pieceId: null });
  }
  if (e.key.toLowerCase() === 'd' && e.ctrlKey && sel.moduleId) { e.preventDefault(); const n = dupliquer(projet, sel.moduleId); choisir({ moduleId: n.id, pieceId: null }); }
  if (e.key.toLowerCase() === 'g' && !e.ctrlKey && onglet === '3d') $('#btn-deplacer').click();
});

// ---------- Plans
let imagePlan = null, feuilleCourante = null;
const zoom = { z: 1, x: 20, y: 20 };
let outil = null, clicsCote = [];
const cleFeuille = () => optionsPlan.portee;

function panneauPlans() {
  const c = projet.cartouche;
  const champs = [['signature', 'Signature'], ['societe', 'Établissement'], ['projet', 'Projet'], ['client', 'Client'], ['designation', 'Titre'], ['numero', 'N° de document'], ['indice', 'Indice'], ['date', 'Date'], ['dessine', 'Dessiné par'], ['verifie', 'Vérifié par']];
  $('#panneau-plans').innerHTML = `
    <div class="carte"><h2>Feuille</h2>
      <div class="champ"><label>Contenu</label><select id="pl-portee"><option value="projet">Implantation (projet)</option>${projet.modules.map((m) => `<option value="${m.id}">Fabrication ${m.id} · ${nomTypo(m)}</option>`).join('')}</select></div>
      <div class="champ"><label>Format</label><div class="segment" id="pl-format">${Object.keys(FORMATS).map((f) => `<button data-v="${f}" class="${optionsPlan.format === f ? 'actif' : ''}">${f}</button>`).join('')}</div></div>
      <div class="champ"><label>Orientation</label><div class="segment" id="pl-orient"><button data-v="paysage" class="${optionsPlan.orientation === 'paysage' ? 'actif' : ''}">Paysage</button><button data-v="portrait" class="${optionsPlan.orientation === 'portrait' ? 'actif' : ''}">Portrait</button></div></div>
      <div class="champ"><label>Échelle</label><select id="pl-echelle"><option value="0">Automatique</option>${[2, 5, 10, 15, 20, 25, 50].map((e) => `<option value="${e}" ${optionsPlan.echelle === e ? 'selected' : ''}>1:${e}</option>`).join('')}</select></div>
      <label class="champ-case"><input type="checkbox" id="pl-nom" ${optionsPlan.nomenclature ? 'checked' : ''}> Nomenclature</label>
      <label class="champ-case"><input type="checkbox" id="pl-facades" ${optionsPlan.facades ? 'checked' : ''}> Façades (implantation)</label>
      <div class="ligne-btn"><button class="btn-mini" id="pl-photo">📷 Reprendre la perspective</button></div>
      <div class="note" style="margin-top:6px">La feuille « Fabrication » d’un meuble donne la vue de face sans façade avec repères, les coupes A-A et B-B hachurées, la porte vue de l’intérieur avec ses usinages et un détail agrandi de la charnière. Les pièces masquées dans la 3D disparaissent aussi des plans.</div>
    </div>
    <div class="carte"><h2>Cartouche</h2>${champs.map(([k, l]) => `<div class="champ"><label>${l}</label><input type="text" data-cart="${k}" value="${(c[k] || '').replace(/"/g, '&quot;')}"></div>`).join('')}</div>
    <div class="ligne-btn">
      <button class="btn btn-plein" id="pl-imprimer">Imprimer / PDF</button>
      <button class="btn" id="pl-dossier" title="Implantation + une feuille de fabrication par meuble">Imprimer le dossier complet</button>
      <button class="btn" id="pl-svg">SVG</button>
    </div>
    <div class="note" style="margin-top:8px">PDF : « Imprimer » puis « Enregistrer au format PDF », marges : aucune. Les cotes ajoutées à la main (en orange) sont gardées avec le projet.</div>`;
  $('#pl-portee').value = optionsPlan.portee;
  $('#pl-portee').onchange = (e) => { optionsPlan.portee = e.target.value; dessinerPlan(true); };
  document.querySelectorAll('#pl-format button').forEach((b) => (b.onclick = () => { optionsPlan.format = b.dataset.v; panneauPlans(); dessinerPlan(true); }));
  document.querySelectorAll('#pl-orient button').forEach((b) => (b.onclick = () => { optionsPlan.orientation = b.dataset.v; panneauPlans(); dessinerPlan(true); }));
  $('#pl-echelle').onchange = (e) => { optionsPlan.echelle = +e.target.value; dessinerPlan(); };
  $('#pl-nom').onchange = (e) => { optionsPlan.nomenclature = e.target.checked; dessinerPlan(); };
  $('#pl-facades').onchange = (e) => { optionsPlan.facades = e.target.checked; dessinerPlan(); };
  $('#pl-photo').onclick = () => { imagePlan = vue.capture(1400, 900); dessinerPlan(); };
  document.querySelectorAll('[data-cart]').forEach((i) => (i.oninput = () => { projet.cartouche[i.dataset.cart] = i.value; sauver(); dessinerPlan(); }));
  $('#pl-imprimer').onclick = () => imprimer([optionsPlan.portee]);
  $('#pl-dossier').onclick = () => imprimer(['projet', ...projet.modules.map((m) => m.id)]);
  $('#pl-svg').onclick = () => telecharger(feuilleCourante.svg, `plan-${nomBase()}-${optionsPlan.portee}.svg`, 'image/svg+xml');
}

function feuillePour(portee, numero) {
  return genererFeuille({
    plat, lignes, cartouche: projet.cartouche,
    options: {
      ...optionsPlan, moduleId: portee === 'projet' ? null : portee, image: portee === 'projet' ? imagePlan : null,
      cotesManuelles: projet.cotesManuelles[portee] || [], masques: [...vue.masques], feuille: numero || '1/1',
    },
  });
}
function dessinerPlan(recentrer) {
  if (optionsPlan.portee !== 'projet' && !projet.modules.some((m) => m.id === optionsPlan.portee)) optionsPlan.portee = 'projet';
  feuilleCourante = feuillePour(optionsPlan.portee);
  $('#feuille').innerHTML = feuilleCourante.svg;
  if (recentrer || !zoom.init) ajusterZoom(); else appliquerZoom();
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
$('#feuille-wrap').addEventListener('wheel', (e) => {
  e.preventDefault();
  const r = $('#feuille-wrap').getBoundingClientRect();
  zoomer(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top);
}, { passive: false });
let glisse = null;
$('#feuille-wrap').addEventListener('pointerdown', (e) => {
  if (outil && e.button === 0) return;
  glisse = { x: e.clientX, y: e.clientY, zx: zoom.x, zy: zoom.y };
});
window.addEventListener('pointermove', (e) => {
  if (glisse) { zoom.x = glisse.zx + e.clientX - glisse.x; zoom.y = glisse.zy + e.clientY - glisse.y; appliquerZoom(); }
  if (outil === 'cote' && clicsCote.length) apercuCote(e);
});
window.addEventListener('pointerup', () => (glisse = null));

function choisirOutil(o) {
  outil = outil === o ? null : o;
  clicsCote = [];
  $('#pl-cote').classList.toggle('actif', outil === 'cote');
  $('#pl-gomme').classList.toggle('actif', outil === 'gomme');
  $('#feuille-wrap').classList.toggle('outil', !!outil);
  $('#pl-aide').textContent = outil === 'cote' ? '1er point (s’accroche aux angles)…' : outil === 'gomme' ? 'Clique sur une cote orange pour l’effacer.' : '';
  document.querySelector('#feuille .apercu')?.remove();
}
$('#pl-cote').onclick = () => choisirOutil('cote');
$('#pl-gomme').onclick = () => choisirOutil('gomme');

function pointPapier(e) {
  const svg = $('#feuille svg');
  const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
  return pt.matrixTransform(svg.getScreenCTM().inverse());
}
function vueSous(p) {
  return feuilleCourante.vues.find((v) => !v.clipCercle && p.x >= v.X(v.ext.u0) - 8 && p.x <= v.X(v.ext.u1) + 8 && p.y >= v.Y(v.ext.v1) - 8 && p.y <= v.Y(v.ext.v0) + 8);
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
  if (!outil || !feuilleCourante) return;
  const p = pointPapier(e);
  const liste = (projet.cotesManuelles[cleFeuille()] ||= []);
  if (outil === 'gomme') {
    let iBest = -1, dmin = 3;
    liste.forEach((c, i) => {
      const v = feuilleCourante.vues.find((x) => x.id === c.vue);
      if (!v) return;
      const d = c.sens === 'h'
        ? (p.x >= Math.min(v.X(c.a[0]), v.X(c.b[0])) - 2 && p.x <= Math.max(v.X(c.a[0]), v.X(c.b[0])) + 2 ? Math.abs(p.y - v.Y(c.pos)) : 99)
        : (p.y >= Math.min(v.Y(c.a[1]), v.Y(c.b[1])) - 2 && p.y <= Math.max(v.Y(c.a[1]), v.Y(c.b[1])) + 2 ? Math.abs(p.x - v.X(c.pos)) : 99);
      if (d < dmin) { dmin = d; iBest = i; }
    });
    if (iBest >= 0) { liste.splice(iBest, 1); sauver(); dessinerPlan(); }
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
  sauver();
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

function imprimer(portees) {
  const n = portees.length;
  const [a, b] = FORMATS[optionsPlan.format];
  const [L, H] = optionsPlan.orientation === 'portrait' ? [b, a] : [a, b];
  $('#style-page').textContent = `@page { size: ${L}mm ${H}mm; margin: 0 }`;
  $('#impression').innerHTML = portees.map((p, i) => feuillePour(p, `${i + 1}/${n}`).svg).join('');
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

// ---------- Dessin (onglet) : esquisse 2D paramétrique → extrusion en panneau
let dsOutil = 'select', dsSel = [], dsTemp = null, dsPoly = null, dsGlisse = null;
const dsVue = { x: -100, y: -900, w: 1600, h: 1000 };
const esq = () => projet.esquisse;
const dsSvg = () => $('#ds-svg');
const mmParPx = () => dsVue.w / Math.max(1, dsSvg().clientWidth);
function dsPoint(e) {
  const pt = dsSvg().createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
  const p = pt.matrixTransform(dsSvg().getScreenCTM().inverse());
  return [p.x, -p.y];
}
function dsAccroche([x, y]) {
  const tol = 8 * mmParPx();
  for (const f of esq().formes) for (const c of contours(f)) for (const [px, py] of c) if (Math.hypot(px - x, py - y) < tol) return [px, py];
  const g = parseFloat($('#ds-grille').value) || 5;
  return [Math.round(x / g) * g, Math.round(y / g) * g];
}
const dPath = (cs) => cs.map((c) => 'M' + c.map(([x, y]) => `${+x.toFixed(2)} ${+(-y).toFixed(2)}`).join(' L') + ' Z').join(' ');
function dessinerEsquisse() {
  const svg = dsSvg();
  const r = svg.getBoundingClientRect();
  if (r.width) dsVue.h = dsVue.w * (r.height / r.width);
  svg.setAttribute('viewBox', `${dsVue.x} ${dsVue.y} ${dsVue.w} ${dsVue.h}`);
  const k = mmParPx();
  const pas = [10, 50, 100, 500, 1000].find((p) => p / k >= 12) || 1000;
  const fs = 11 * k;
  let s = `<defs><pattern id="ds-g" width="${pas}" height="${pas}" patternUnits="userSpaceOnUse"><path d="M ${pas} 0 L 0 0 0 ${pas}" fill="none" stroke="#e7e3dc" stroke-width="${k}"/></pattern>
    <pattern id="ds-G" width="${pas * 10}" height="${pas * 10}" patternUnits="userSpaceOnUse"><rect width="${pas * 10}" height="${pas * 10}" fill="url(#ds-g)"/><path d="M ${pas * 10} 0 L 0 0 0 ${pas * 10}" fill="none" stroke="#d3cec5" stroke-width="${k}"/></pattern></defs>
    <rect x="${dsVue.x}" y="${dsVue.y}" width="${dsVue.w}" height="${dsVue.h}" fill="url(#ds-G)"/>
    <line x1="${dsVue.x}" y1="0" x2="${dsVue.x + dsVue.w}" y2="0" stroke="#b5652d" stroke-width="${k}" opacity=".5"/><line x1="0" y1="${dsVue.y}" x2="0" y2="${dsVue.y + dsVue.h}" stroke="#b5652d" stroke-width="${k}" opacity=".5"/>`;
  for (const f of esq().formes) {
    const on = dsSel.includes(f.id);
    s += `<path data-id="${f.id}" d="${dPath(contours(f))}" fill="${on ? '#f3d2b8' : '#ece8e1'}" fill-opacity=".85" fill-rule="evenodd" stroke="${on ? '#b5652d' : '#24221f'}" stroke-width="${(on ? 2 : 1.3) * k}" style="cursor:move"/>`;
    const b = boiteForme(f);
    if (on || f.type !== 'poly') {
      const lab = f.type === 'cercle' ? `Ø${Math.round(f.r * 2)}` : `${Math.round(b.x1 - b.x0)} × ${Math.round(b.y1 - b.y0)}`;
      s += `<text x="${(b.x0 + b.x1) / 2}" y="${-b.y1 - 6 * k}" font-size="${fs}" text-anchor="middle" fill="${on ? '#b5652d' : '#6d685f'}" font-family="JetBrains Mono, monospace" pointer-events="none">${lab}</text>`;
    }
  }
  if (dsTemp) s += `<path d="${dPath(contours(dsTemp))}" fill="#b5652d" fill-opacity=".12" stroke="#b5652d" stroke-width="${1.5 * k}" stroke-dasharray="${6 * k} ${4 * k}"/>`;
  if (dsPoly?.length) {
    s += `<polyline points="${dsPoly.map(([x, y]) => `${x},${-y}`).join(' ')}" fill="none" stroke="#b5652d" stroke-width="${1.5 * k}"/>`;
    s += `<circle cx="${dsPoly[0][0]}" cy="${-dsPoly[0][1]}" r="${5 * k}" fill="#b5652d"/>`;
  }
  svg.innerHTML = s;
}
function panneauDessin() {
  const sel = dsSel.map((id) => esq().formes.find((f) => f.id === id)).filter(Boolean);
  const f = sel.length === 1 ? sel[0] : null;
  const num = (k, l) => `<div><label>${l}</label><input type="number" data-fp="${k}" value="${Math.round(f[k] * 10) / 10}"></div>`;
  const matOpts = matsChoisissables().map(([k, v]) => `<option value="${k}">${v.nom}</option>`).join('');
  $('#panneau-dessin').innerHTML = `
    <div class="carte"><h2>Sélection (${sel.length})</h2>
      ${f && f.type === 'rect' ? `<div class="trio" style="grid-template-columns:repeat(2,1fr)">${num('x', 'X')}${num('y', 'Y')}${num('w', 'Largeur')}${num('h', 'Hauteur')}</div>` : ''}
      ${f && f.type === 'cercle' ? `<div class="trio">${num('cx', 'Centre X')}${num('cy', 'Centre Y')}${num('r', 'Rayon')}</div>` : ''}
      ${f && f.type === 'poly' ? `<div class="note">Contour libre (${f.contours.length} contour${f.contours.length > 1 ? 's' : ''}). Déplace-le à la souris.</div>` : ''}
      ${!sel.length ? '<div class="note">Clique une forme pour la sélectionner (Maj+clic pour en ajouter). Molette : zoom · clic droit : déplacer la vue.</div>' : ''}
      <div class="ligne-btn">
        <button class="btn-mini" data-op="dupliquer" ${sel.length ? '' : 'disabled'}>⧉ Dupliquer</button>
        <button class="btn-mini danger" data-op="supprimer" ${sel.length ? '' : 'disabled'}>✕ Supprimer</button>
      </div>
    </div>
    <div class="carte"><h2>Opérations</h2>
      <div class="champ"><label>Décaler (offset)</label><div style="display:flex;gap:6px"><input type="number" id="ds-dec" value="${sel.length ? 20 : 20}"><button class="btn-mini" data-op="decaler" ${sel.length ? '' : 'disabled'}>OK</button></div></div>
      <div class="note" style="margin-bottom:6px">Positif : vers l’extérieur · négatif : vers l’intérieur.</div>
      <div class="ligne-btn">
        <button class="btn-mini" data-op="union" ${sel.length > 1 ? '' : 'disabled'}>∪ Union</button>
        <button class="btn-mini" data-op="difference" ${sel.length > 1 ? '' : 'disabled'} title="La première forme sélectionnée moins les suivantes">− Différence</button>
        <button class="btn-mini" data-op="intersection" ${sel.length > 1 ? '' : 'disabled'}>∩ Intersection</button>
      </div>
      <h2 style="margin-top:12px">Aligner sur la 1re sélectionnée</h2>
      <div class="ligne-btn">${[['gauche', '⇤ Gauche'], ['centreH', '↔ Centre'], ['droite', '⇥ Droite'], ['haut', '⤒ Haut'], ['centreV', '↕ Milieu'], ['bas', '⤓ Bas']].map(([m, l]) => `<button class="btn-mini" data-al2="${m}" ${sel.length > 1 ? '' : 'disabled'}>${l}</button>`).join('')}</div>
    </div>
    <div class="carte"><h2>Extruder en panneau</h2>
      <div class="champ"><label>Nom</label><input type="text" id="ex-nom" value="Panneau dessiné"></div>
      <div class="champ"><label>Épaisseur</label><div class="unite"><input type="number" id="ex-ep" value="21"><span>mm</span></div></div>
      <div class="champ"><label>Matériau</label><select id="ex-mat">${matOpts}</select></div>
      <div class="champ"><label>Orientation</label><select id="ex-or"><option value="face">Debout, de face</option><option value="plat">À plat</option><option value="cote">Debout, de côté</option></select></div>
      <button class="btn btn-plein" id="ex-go" ${sel.length ? '' : 'disabled'}>Extruder la sélection</button>
      <div class="note" style="margin-top:6px">Le panneau rejoint le projet : 3D, fiche de débit, calepinage (au rectangle englobant), plans et chargement.</div>
    </div>
    <div class="ligne-btn"><button class="btn-mini danger" id="ds-tout">Effacer l’esquisse</button></div>`;
  document.querySelectorAll('[data-fp]').forEach((i) => (i.onchange = () => { const v = parseFloat(i.value); if (!isNaN(v) && (i.dataset.fp !== 'r' || v > 0) && (!['w', 'h'].includes(i.dataset.fp) || v > 0)) f[i.dataset.fp] = v; majEsquisse(); }));
  document.querySelectorAll('[data-op]').forEach((b) => (b.onclick = () => operation(b.dataset.op)));
  document.querySelectorAll('[data-al2]').forEach((b) => (b.onclick = () => { aligner(sel, b.dataset.al2); majEsquisse(); }));
  $('#ex-go').onclick = () => {
    const ex = pourExtrusion(sel);
    projet.compteur++;
    const m = { id: 'M' + projet.compteur, typo: 'libre', params: { ...TYPOLOGIES.libre.defauts, nom: $('#ex-nom').value || 'Panneau dessiné', ep: parseFloat($('#ex-ep').value) || 21, materiau: $('#ex-mat').value, orientation: $('#ex-or').value, contours: ex.contours, L: ex.L, H: ex.H }, position: [0, 0, 0], surcharges: {} };
    const droite = projet.modules.length ? Math.max(...projet.modules.map((x) => x.position[0] + (x.params.largeur || 0) / 2)) : 0;
    m.position = [droite + 50 + ex.L / 2, 0, 200];
    projet.modules.push(m);
    sel.length && ($('#ds-aide').textContent = `${m.id} créé : ouvre l’onglet Modèle 3D pour le placer.`);
    sel.forEach(() => {});
    recalculer(false);
  };
  $('#ds-tout').onclick = () => { if (confirm('Effacer toutes les formes de l’esquisse ?')) { esq().formes = []; dsSel = []; majEsquisse(); } };
}
function majEsquisse() { sauver(); dessinerEsquisse(); panneauDessin(); }
async function operation(op) {
  const sel = dsSel.map((id) => esq().formes.find((f) => f.id === id)).filter(Boolean);
  const nouv = (cs) => ({ id: 'F' + ++esq().compteur, type: 'poly', contours: cs });
  if (op === 'supprimer') { esq().formes = esq().formes.filter((f) => !dsSel.includes(f.id)); dsSel = []; return majEsquisse(); }
  if (op === 'dupliquer') {
    const copies = sel.map((f) => { const c = JSON.parse(JSON.stringify(f)); c.id = 'F' + ++esq().compteur; deplacer(c, 20, -20); return c; });
    esq().formes.push(...copies); dsSel = copies.map((c) => c.id); return majEsquisse();
  }
  let C;
  try { C = await chargerClipper(); } catch (err) { return alert(err.message); }
  if (op === 'decaler') {
    const d = parseFloat($('#ds-dec').value) || 0;
    const res = sel.map((f) => nouv(decaler(C, f, d))).filter((f) => f.contours.length);
    esq().formes.push(...res); dsSel = res.map((f) => f.id);
  } else {
    const cs = booleen(C, sel, op);
    esq().formes = esq().formes.filter((f) => !dsSel.includes(f.id));
    if (cs.length) { const f = nouv(cs); esq().formes.push(f); dsSel = [f.id]; } else dsSel = [];
  }
  majEsquisse();
}
function choisirOutilDessin(o) {
  dsOutil = o; dsPoly = null; dsTemp = null;
  document.querySelectorAll('#ds-outils button').forEach((b) => b.classList.toggle('actif', b.dataset.o === o));
  $('#ds-aide').textContent = { select: 'Clique une forme · glisse pour la déplacer', rect: 'Clique-glisse pour tracer un rectangle', cercle: 'Clique au centre puis glisse le rayon', poly: 'Clique les sommets · double-clic ou clic sur le 1er point pour fermer' }[o];
  dessinerEsquisse();
}
document.querySelectorAll('#ds-outils button').forEach((b) => (b.onclick = () => choisirOutilDessin(b.dataset.o)));
$('#ds-grille').onchange = () => dessinerEsquisse();
{
  const svg = dsSvg();
  svg.addEventListener('contextmenu', (e) => e.preventDefault());
  svg.addEventListener('pointerdown', (e) => {
    if (e.button === 2 || e.button === 1) { dsGlisse = { pan: true, cx: e.clientX, cy: e.clientY, x: dsVue.x, y: dsVue.y }; return; }
    const p = dsAccroche(dsPoint(e));
    if (dsOutil === 'select') {
      const id = e.target.dataset?.id;
      if (id) {
        if (e.shiftKey) dsSel = dsSel.includes(id) ? dsSel.filter((x) => x !== id) : [...dsSel, id];
        else if (!dsSel.includes(id)) dsSel = [id];
        dsGlisse = { deplacer: true, depart: p, dernier: p };
      } else dsSel = [];
      dessinerEsquisse(); panneauDessin();
    } else if (dsOutil === 'rect') { dsGlisse = { depart: p }; dsTemp = { type: 'rect', x: p[0], y: p[1], w: 0, h: 0 }; }
    else if (dsOutil === 'cercle') { dsGlisse = { depart: p }; dsTemp = { type: 'cercle', cx: p[0], cy: p[1], r: 0 }; }
    else if (dsOutil === 'poly') {
      dsPoly ||= [];
      if (dsPoly.length >= 3 && Math.hypot(p[0] - dsPoly[0][0], p[1] - dsPoly[0][1]) < 8 * mmParPx()) return fermerPoly();
      dsPoly.push(p); dessinerEsquisse();
    }
  });
  window.addEventListener('pointermove', (e) => {
    if (onglet !== 'dessin') return;
    const brut = dsPoint(e), p = dsAccroche(brut);
    $('#ds-coord').textContent = `X ${Math.round(p[0])}  Y ${Math.round(p[1])}`;
    if (!dsGlisse) return;
    if (dsGlisse.pan) {
      const k = mmParPx();
      dsVue.x = dsGlisse.x - (e.clientX - dsGlisse.cx) * k; dsVue.y = dsGlisse.y - (e.clientY - dsGlisse.cy) * k;
      return dessinerEsquisse();
    }
    if (dsGlisse.deplacer) {
      const dx = p[0] - dsGlisse.dernier[0], dy = p[1] - dsGlisse.dernier[1];
      if (dx || dy) { for (const f of esq().formes) if (dsSel.includes(f.id)) deplacer(f, dx, dy); dsGlisse.dernier = p; dessinerEsquisse(); }
      return;
    }
    const [x0, y0] = dsGlisse.depart;
    if (dsTemp?.type === 'rect') Object.assign(dsTemp, { x: Math.min(x0, p[0]), y: Math.min(y0, p[1]), w: Math.abs(p[0] - x0), h: Math.abs(p[1] - y0) });
    if (dsTemp?.type === 'cercle') dsTemp.r = Math.hypot(p[0] - x0, p[1] - y0);
    dessinerEsquisse();
  });
  window.addEventListener('pointerup', () => {
    if (onglet !== 'dessin' || !dsGlisse) return;
    if (dsTemp && ((dsTemp.type === 'rect' && dsTemp.w > 0 && dsTemp.h > 0) || (dsTemp.type === 'cercle' && dsTemp.r > 0))) {
      const f = { ...dsTemp, id: 'F' + ++esq().compteur };
      esq().formes.push(f); dsSel = [f.id];
    }
    const etaitDeplacement = dsGlisse.deplacer;
    dsTemp = null; dsGlisse = null;
    if (etaitDeplacement) sauver();
    majEsquisse();
  });
  svg.addEventListener('dblclick', () => { if (dsOutil === 'poly') fermerPoly(); });
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const [x, y] = dsPoint(e);
    const f = e.deltaY < 0 ? 0.85 : 1 / 0.85;
    dsVue.x = x - (x - dsVue.x) * f; dsVue.y = -y - (-y - dsVue.y) * f; dsVue.w *= f;
    dessinerEsquisse();
  }, { passive: false });
}
function fermerPoly() {
  if (dsPoly && dsPoly.length >= 3) {
    let c = dsPoly;
    let a = 0; for (let i = 0; i < c.length; i++) { const p = c[i], q = c[(i + 1) % c.length]; a += p[0] * q[1] - q[0] * p[1]; }
    if (a < 0) c = [...c].reverse();
    const f = { id: 'F' + ++esq().compteur, type: 'poly', contours: [c] };
    esq().formes.push(f); dsSel = [f.id];
  }
  dsPoly = null; majEsquisse();
}
document.addEventListener('keydown', (e) => {
  if (onglet !== 'dessin' || e.target.matches('input, select, textarea')) return;
  const t = { v: 'select', r: 'rect', c: 'cercle', p: 'poly' }[e.key.toLowerCase()];
  if (t && !e.ctrlKey) choisirOutilDessin(t);
  if ((e.key === 'Delete' || e.key === 'Backspace') && dsSel.length) operation('supprimer');
  if (e.key === 'Escape') { dsPoly = null; dsTemp = null; dessinerEsquisse(); }
});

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
  const nomEt = (e) => (e.modules ? e.modules.join(', ') : (e.pieces || []).join(', '));
  $('#montage-page').innerHTML = `
    <div class="fiche-entete"><div><div class="note">${projet.cartouche.projet} · ${mt.etapes.length} étapes</div><h1>Storyboard de montage</h1></div>
      <div class="fiche-filtres">
        <div class="segment" id="mt-mode"><button data-v="pose" class="${mt.mode === 'pose' ? 'actif' : ''}">Pose du projet</button><button data-v="assemblage" class="${mt.mode === 'assemblage' ? 'actif' : ''}">Assemblage d’un meuble</button></div>
        ${mt.mode === 'assemblage' ? `<select id="mt-mod">${projet.modules.filter((m) => m.typo !== 'libre').map((m) => `<option value="${m.id}" ${mt.moduleId === m.id ? 'selected' : ''}>${m.id} · ${nomTypo(m)}</option>`).join('')}</select>` : ''}
        <button class="btn" id="mt-prop">Proposer les étapes</button>
        <button class="btn" id="mt-img">Générer les images</button>
        <button class="btn btn-plein" id="mt-pdf">Imprimer / PDF</button>
      </div></div>
    ${mt.etapes.map((e, i) => `<div class="etape">
      <div class="img">${imagesMontage[i] ? `<img src="${imagesMontage[i]}" alt="Étape ${i + 1}">` : 'Image à générer'}</div>
      <div><div class="num">ÉTAPE ${i + 1} / ${mt.etapes.length}</div>
        <input type="text" data-t="${i}" value="${e.titre.replace(/"/g, '&quot;')}">
        <textarea data-x="${i}">${e.texte}</textarea>
        <div class="pastilles">${nomEt(e).split(', ').filter(Boolean).map((x) => `<span class="badge gris">${x}</span>`).join('')}</div></div>
      <div class="outils"><button class="btn-mini" data-h="${i}" title="Monter">↑</button><button class="btn-mini" data-b="${i}" title="Descendre">↓</button><button class="btn-mini danger" data-s="${i}" title="Supprimer">✕</button></div>
    </div>`).join('')}
    <div class="ligne-btn"><button class="btn-mini" id="mt-ajout">+ Ajouter une étape (meuble sélectionné dans la 3D)</button></div>`;
  document.querySelectorAll('#mt-mode button').forEach((b) => (b.onclick = () => { mt.mode = b.dataset.v; mt.etapes = []; afficherMontage(); }));
  $('#mt-mod')?.addEventListener('change', (e) => { mt.moduleId = e.target.value; proposerEtapes(); afficherMontage(); });
  $('#mt-prop').onclick = () => { proposerEtapes(); afficherMontage(); };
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
  $('#standards-page').innerHTML = `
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
function afficherMateriaux() {
  const lignesMat = Object.entries(MATERIAUX);
  $('#materiaux-page').innerHTML = `
    <div class="fiche-entete"><div><div class="note">Les valeurs sont enregistrées avec le projet et servent au poids, à la fiche de débit et au calepinage.</div><h1>Bibliothèque de matériaux</h1></div>
      <div class="fiche-filtres"><button class="btn" id="mat-reset">Revenir aux valeurs par défaut</button></div></div>
    <div class="groupe-mat"><h3><span>Matériaux</span><small>${lignesMat.length}</small></h3>
    <table class="fiche edit"><thead><tr><th></th><th>Nom</th><th>Famille</th><th class="n">Masse vol. kg/m³</th><th class="n">Format brut L × l (mm)</th><th>Fil</th><th>Double calepinage</th></tr></thead><tbody>
    ${lignesMat.map(([k, m]) => `<tr><td><span class="pastille-mat" style="display:inline-block;width:16px;height:16px;border-radius:3px;background:${couleurApercu(k)};box-shadow:0 0 0 1px var(--ligne)"></span></td>
      <td>${m.nom}${projet.biblio[k] ? ' <span class="badge">modifié</span>' : ''}</td><td>${m.famille}</td>
      <td class="n"><input type="number" data-k="${k}" data-champ="densite" value="${m.densite}" step="10"></td>
      <td class="n"><input type="number" data-k="${k}" data-champ="f0" value="${m.format[0]}" step="10"> × <input type="number" data-k="${k}" data-champ="f1" value="${m.format[1]}" step="10"></td>
      <td><input type="checkbox" data-k="${k}" data-champ="fil" ${m.fil ? 'checked' : ''}></td>
      <td class="us">${m.parement ? `+ ${m.parement.faces} feuille(s) ${MATERIAUX[m.parement.feuille]?.nom || ''}` : m.feuille ? 'feuille de parement' : ''}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="groupe-mat"><h3><span>Ajouter un matériau</span></h3>
      <div class="ajout-mat">
        <div><label>Nom</label><input type="text" id="nm-nom" placeholder="ex. Mélaminé lin"></div>
        <div><label>Famille</label><select id="nm-fam">${[...new Set(Object.values(MATERIAUX).map((m) => m.famille))].map((f) => `<option>${f}</option>`).join('')}</select></div>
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
  document.querySelectorAll('[data-k]').forEach((i) => (i.onchange = () => {
    const k = i.dataset.k, c = i.dataset.champ, m = MATERIAUX[k];
    const b = (projet.biblio[k] ||= {});
    if (c === 'densite') b.densite = parseFloat(i.value) || m.densite;
    if (c === 'f0' || c === 'f1') { b.format = [...(b.format || m.format)]; b.format[c === 'f0' ? 0 : 1] = parseFloat(i.value) || m.format[c === 'f0' ? 0 : 1]; }
    if (c === 'fil') b.fil = i.checked;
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
    const id = 'perso-' + nom.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + Date.now().toString(36);
    projet.biblio[id] = { famille: $('#nm-fam').value, nom, densite: parseFloat($('#nm-dens').value) || 650, aspect: 'melamine', couleur: $('#nm-coul').value,
      format: [parseFloat($('#nm-L').value) || 2800, parseFloat($('#nm-l').value) || 2070], fil: $('#nm-fil').checked, perso: true };
    appliquerBibliotheque(projet.biblio);
    recalculer(true);
  };
}

function changerOnglet(o) {
  onglet = o;
  document.querySelectorAll('.onglet').forEach((b) => b.classList.toggle('actif', b.dataset.onglet === o));
  $('#vue-3d').hidden = o !== '3d';
  $('#vue-plans').hidden = o !== 'plans';
  $('#vue-fiche').hidden = o !== 'fiche';
  $('#vue-calepinage').hidden = o !== 'calepinage';
  $('#vue-materiaux').hidden = o !== 'materiaux';
  $('#inspecteur').hidden = o !== '3d';
  $('#panneau-plans').hidden = o !== 'plans';
  $('#panneau-calepinage').hidden = o !== 'calepinage';
  $('#vue-standards').hidden = o !== 'standards';
  if (o === 'standards') afficherStandards();
  $('#vue-montage').hidden = o !== 'montage';
  if (o === 'montage') afficherMontage();
  $('#vue-dessin').hidden = o !== 'dessin';
  $('#panneau-dessin').hidden = o !== 'dessin';
  if (o === 'dessin') { setTimeout(() => { dessinerEsquisse(); panneauDessin(); choisirOutilDessin(dsOutil); }, 0); }
  $('#vue-chargement').hidden = o !== 'chargement';
  $('#panneau-chargement').hidden = o !== 'chargement';
  if (o === 'calepinage') { panneauCalepinage(); afficherCalepinage(); }
  if (o === 'chargement') { panneauChargement(); afficherChargement(); }
  if (o === 'materiaux') afficherMateriaux();
  $('#espace').classList.toggle('sans-panneau', ['fiche', 'materiaux', 'montage', 'standards'].includes(o));
  $('#btn-deplacer').disabled = $('#btn-hd').disabled = o !== '3d';
  if (o !== 'plans' && outil) choisirOutil(null);
  if (o === 'plans') {
    if (!imagePlan) imagePlan = vue.capture(1400, 900);
    panneauPlans();
    dessinerPlan(true);
  }
  if (o === 'fiche') afficherFiche();
}
document.querySelectorAll('.onglet').forEach((b) => (b.onclick = () => changerOnglet(b.dataset.onglet)));

recalculer(true);
chargerModeles();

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
if (q.has('testalign')) { aligner3D(projet.modules[3], projet.modules[0], 'haut'); recalculer(true); }
if (q.has('testtirer')) { vue.onPousser('M3', 'x', 1, 150, false); vue.onPousser('M3', 'x', 1, 150, true); }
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
  // Esquisse de démonstration : panneau claire-voie (rectangle moins des lumières oblongues)
  esq().formes = [{ id: 'F1', type: 'rect', x: 0, y: 0, w: 900, h: 600 }];
  esq().compteur = 1;
  for (let i = 0; i < 5; i++) esq().formes.push({ id: 'F' + ++esq().compteur, type: 'rect', x: 110 + i * 150, y: 100, w: 80, h: 400 });
  esq().formes.push({ id: 'F' + ++esq().compteur, type: 'cercle', cx: 450, cy: 560, r: 30 });
  dsSel = esq().formes.map((f) => f.id);
  if (q.get('demodessin') === '2') {
    operation('difference').then(() => {
      const f = esq().formes[0];
      const ex = pourExtrusion([f]);
      projet.compteur++;
      projet.modules.push({ id: 'M' + projet.compteur, typo: 'libre', params: { ...TYPOLOGIES.libre.defauts, nom: 'Claire-voie', materiau: 'plaque-chene', contours: ex.contours, L: ex.L, H: ex.H }, position: [1700 + ex.L / 2, 0, 300], surcharges: {} });
      vue.cadre = false;
      recalculer(true);
    });
  }
}
if (q.has('portee')) optionsPlan.portee = q.get('portee');
if (q.has('format')) optionsPlan.format = q.get('format');
if (q.has('orient')) optionsPlan.orientation = q.get('orient');
if (q.get('onglet')) setTimeout(() => changerOnglet(q.get('onglet')), 300);
if (q.get('test') === 'excel') exporterExcel({ lignes, quinc, cartouche: projet.cartouche, nomFichier: 'test.xlsx' })
  .then((b) => ($('#aide').textContent = 'EXCEL OK ' + b.size + ' octets'))
  .catch((e) => ($('#aide').textContent = 'EXCEL ERREUR ' + e.message));
window.addEventListener('error', (e) => { if (q.has('debug')) $('#aide').textContent = 'ERREUR ' + e.message; });
