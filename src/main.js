import { Visionneuse } from './render/visionneuse.js';
import { schemaCaisson, TYPOLOGIES } from './model/caisson.js';
import { nouveauProjet, ajouterModule, dupliquer, superposer, supprimer, aplatir, boiteModule, aimanter, genererModule } from './model/projet.js';
import { ficheDeDebit, nomenclatureQuinc, totaux, exportCSV } from './model/debit.js';
import { exporterExcel } from './export/excel.js';
import { genererPlan } from './plans/plans.js';
import { MATERIAUX, CHANTS, couleurApercu } from './data/materiaux.js';
import { CATALOGUE } from './data/quincaillerie.js';

const $ = (s) => document.querySelector(s);
const SCHEMA = schemaCaisson(CATALOGUE);
const CLE = 'atelier-projet-v2';

let projet;
try { projet = JSON.parse(localStorage.getItem(CLE)); } catch { projet = null; }
if (!projet || !projet.modules) { projet = nouveauProjet(); ajouterModule(projet, 'caisson-bas'); }
let sel = { moduleId: projet.modules[0]?.id || null, pieceId: null };
let plat, lignes, quinc, boite, onglet = '3d';
const optionsPlan = { portee: 'projet', facades: true, echelle: 0 };

const vue = new Visionneuse($('#canvas-3d'));
const sauver = () => { try { localStorage.setItem(CLE, JSON.stringify(projet)); } catch {} };
const moduleSel = () => projet.modules.find((m) => m.id === sel.moduleId);
const f2 = (n, d = 2) => n.toFixed(d).replace('.', ',');

function boiteTotale() {
  if (!plat.modules.length) return null;
  const bs = plat.modules.map(({ module, gen }) => boiteModule(module, gen));
  return bs.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1), z0: Math.min(a.z0, b.z0), z1: Math.max(a.z1, b.z1) }));
}

// ---------- Recalcul complet : projet → 3D + fiche + plans
function recalculer(inspecteur = true) {
  plat = aplatir(projet);
  lignes = ficheDeDebit(plat);
  quinc = nomenclatureQuinc(plat.quinc);
  boite = boiteTotale();
  vue.construire(plat, boite);
  vue.selectionner(sel);
  if (inspecteur) afficherInspecteur();
  afficherResume();
  if (onglet === 'plans') dessinerPlan();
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

  // Pièce sélectionnée
  if (m && sel.pieceId) {
    const gen = genererModule(m);
    const pan = gen.panneaux.find((p) => p.id === sel.pieceId);
    if (pan) box.appendChild(cartePiece(m, pan));
  }

  // Liste des meubles
  const cp = document.createElement('div');
  cp.className = 'carte';
  cp.innerHTML = `<div class="carte-titre"><h2 style="margin:0">Meubles du projet</h2></div><div class="modules"></div>
    <div class="note" style="margin-top:8px">${projet.modules.length ? 'Ajoute d’autres meubles par le menu « Ajouter ».' : 'Projet vide : utilise le menu « Ajouter ».'}</div>`;
  for (const x of projet.modules) {
    const d = document.createElement('div');
    d.className = 'mod' + (x.id === sel.moduleId ? ' actif' : '');
    d.innerHTML = `<span class="pastille">${x.id}</span>${TYPOLOGIES[x.typo].nom}<span class="dim">${x.params.largeur}×${x.params.hauteur}</span>`;
    d.onclick = () => choisir({ moduleId: x.id, pieceId: null });
    cp.querySelector('.modules').appendChild(d);
  }
  box.appendChild(cp);
  if (!m) return;

  // Meuble sélectionné
  const cm = document.createElement('div');
  cm.className = 'carte';
  cm.innerHTML = `<div class="carte-titre"><b>${m.id} · ${TYPOLOGIES[m.typo].nom}</b></div>
    <div class="ligne-btn">
      <button class="btn-mini" data-a="dup">⧉ Dupliquer à côté</button>
      <button class="btn-mini" data-a="sup">⬒ Superposer</button>
      <button class="btn-mini danger" data-a="del">✕ Supprimer</button>
    </div>
    <div style="margin-top:10px"><h2>Position (mm)</h2>
      <div class="trio">${['X', 'Y (hauteur)', 'Z'].map((l, i) => `<div><label>${l}</label><input type="number" step="10" data-pos="${i}" value="${m.position[i]}"></div>`).join('')}</div>
    </div>`;
  cm.querySelector('[data-a=dup]').onclick = () => { const n = dupliquer(projet, m.id); choisir({ moduleId: n.id, pieceId: null }); };
  cm.querySelector('[data-a=sup]').onclick = () => { const n = superposer(projet, m.id); choisir({ moduleId: n.id, pieceId: null }); };
  cm.querySelector('[data-a=del]').onclick = () => {
    if (!confirm(`Supprimer ${m.id} ?`)) return;
    supprimer(projet, m.id);
    choisir({ moduleId: projet.modules[0]?.id || null, pieceId: null });
  };
  cm.querySelectorAll('[data-pos]').forEach((inp) => (inp.onchange = () => {
    m.position[+inp.dataset.pos] = parseFloat(inp.value) || 0;
    recalculer(false);
  }));

  SCHEMA.forEach((g, gi) => {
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
  box.appendChild(cm);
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
    for (const [k, v] of Object.entries(MATERIAUX)) (fams[v.famille] ||= []).push([k, v.nom]);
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
  for (const [k, v] of Object.entries(MATERIAUX)) (fams[v.famille] ||= []).push(k);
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
      <button class="btn-mini" data-a="reset">Réinitialiser la pièce</button>
      <button class="btn-mini" data-a="fermer">Fermer</button>
    </div>`;
  d.querySelectorAll('[data-mat]').forEach((sw) => (sw.onclick = () => { s.materiau = sw.dataset.mat; recalculer(true); }));
  d.querySelectorAll('[data-ch]').forEach((se) => (se.onchange = () => {
    s.chants = s.chants || {};
    // les chants affichés tiennent déjà compte d'une rotation du fil : on les stocke dans le repère d'origine
    const r = se.dataset.ch;
    const orig = s.filTourne ? { L1: 'l1', L2: 'l2', l1: 'L1', l2: 'L2' }[r] : r;
    s.chants[orig] = se.value;
    recalculer(true);
  }));
  d.querySelector('[data-a=fil]').onclick = () => { s.filTourne = !s.filTourne; recalculer(true); };
  d.querySelector('[data-a=reset]').onclick = () => { delete m.surcharges[pan.id]; recalculer(true); };
  d.querySelector('[data-a=fermer]').onclick = () => choisir({ moduleId: m.id, pieceId: null });
  return d;
}

function choisir(s) {
  sel = { ...s, ouverts: sel.ouverts };
  recalculer(true);
}
vue.onSelection = (s) => { if (s.moduleId || !vue.modeDeplacement) choisir(s); };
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
const ACTIONS = {
  excel: async () => {
    try { await exporterExcel({ lignes, quinc, cartouche: projet.cartouche, nomFichier: `fiche-debit-${nomBase()}.xlsx` }); }
    catch (err) { alert(err.message); }
  },
  csv: () => telecharger(exportCSV(lignes, quinc), `fiche-debit-${nomBase()}.csv`, 'text/csv;charset=utf-8'),
  image: () => { const a = document.createElement('a'); a.href = vue.capture(2400, 1600); a.download = `rendu-${nomBase()}.png`; a.click(); },
  sauver: () => telecharger(JSON.stringify(projet, null, 2), `${nomBase()}.json`, 'application/json'),
  ouvrir: () => $('#fichier').click(),
  nouveau: () => {
    if (!confirm('Nouveau projet ? Le projet actuel sera remplacé (pense à l’enregistrer).')) return;
    projet = nouveauProjet(); ajouterModule(projet, 'caisson-bas');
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
    projet = p; vue.cadre = false;
    choisir({ moduleId: projet.modules[0]?.id || null, pieceId: null });
  } catch (err) { alert(err.message); }
  e.target.value = '';
};

// ---------- Outils 3D
$('#eclate').oninput = (e) => vue.setEclate(parseFloat(e.target.value));
$('#btn-recadrer').onclick = () => boite && vue.recadrer(boite);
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
};
document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, select, textarea')) return;
  if (e.key === 'Escape') choisir({ moduleId: null, pieceId: null });
  if (e.key.toLowerCase() === 'd' && e.ctrlKey && sel.moduleId) { e.preventDefault(); const n = dupliquer(projet, sel.moduleId); choisir({ moduleId: n.id, pieceId: null }); }
  if (e.key.toLowerCase() === 'g' && !e.ctrlKey) $('#btn-deplacer').click();
});

// ---------- Plans
let imagePlan = null;
function panneauPlans() {
  const c = projet.cartouche;
  const champs = [['societe', 'Société'], ['projet', 'Projet'], ['client', 'Client'], ['designation', 'Désignation'], ['numero', 'N° de plan'], ['indice', 'Indice'], ['date', 'Date'], ['dessine', 'Dessiné par'], ['verifie', 'Vérifié par']];
  $('#panneau-plans').innerHTML = `
    <div class="carte"><h2>Contenu de la feuille</h2>
      <div class="champ"><label>Portée</label><select id="pl-portee"><option value="projet">Projet entier</option>${projet.modules.map((m) => `<option value="${m.id}" ${optionsPlan.portee === m.id ? 'selected' : ''}>${m.id} · ${TYPOLOGIES[m.typo].nom}</option>`).join('')}</select></div>
      <div class="champ"><label>Échelle</label><select id="pl-echelle"><option value="0">Automatique</option>${[5, 10, 15, 20, 25, 50].map((e) => `<option value="${e}" ${optionsPlan.echelle === e ? 'selected' : ''}>1:${e}</option>`).join('')}</select></div>
      <label class="champ-case"><input type="checkbox" id="pl-facades" ${optionsPlan.facades ? 'checked' : ''}> Afficher les façades</label>
      <div class="ligne-btn"><button class="btn-mini" id="pl-photo">📷 Reprendre la perspective</button></div>
      <div class="note" style="margin-top:6px">La perspective reprend l’angle de la vue 3D : oriente le meuble dans l’onglet « Modèle 3D » puis clique ici.</div>
    </div>
    <div class="carte"><h2>Cartouche</h2>${champs.map(([k, l]) => `<div class="champ"><label>${l}</label><input type="text" data-cart="${k}" value="${(c[k] || '').replace(/"/g, '&quot;')}"></div>`).join('')}</div>
    <div class="ligne-btn">
      <button class="btn btn-plein" id="pl-imprimer">Imprimer / PDF (A3)</button>
      <button class="btn" id="pl-svg">Télécharger SVG</button>
    </div>
    <div class="note" style="margin-top:8px">Pour un PDF : « Imprimer » puis choisir « Enregistrer au format PDF », format A3 paysage, marges aucune.</div>`;
  $('#pl-portee').value = optionsPlan.portee;
  $('#pl-portee').onchange = (e) => { optionsPlan.portee = e.target.value; dessinerPlan(); };
  $('#pl-echelle').onchange = (e) => { optionsPlan.echelle = +e.target.value; dessinerPlan(); };
  $('#pl-facades').onchange = (e) => { optionsPlan.facades = e.target.checked; dessinerPlan(); };
  $('#pl-photo').onclick = () => { imagePlan = vue.capture(1400, 520); dessinerPlan(); };
  document.querySelectorAll('[data-cart]').forEach((i) => (i.oninput = () => { projet.cartouche[i.dataset.cart] = i.value; sauver(); dessinerPlan(); }));
  $('#pl-imprimer').onclick = () => window.print();
  $('#pl-svg').onclick = () => telecharger($('#feuille').innerHTML, `plan-${nomBase()}.svg`, 'image/svg+xml');
}
function dessinerPlan() {
  $('#feuille').innerHTML = genererPlan(plat, projet.cartouche, {
    moduleId: optionsPlan.portee === 'projet' ? null : optionsPlan.portee,
    facades: optionsPlan.facades, echelle: optionsPlan.echelle || 0, image: imagePlan,
  });
}
function changerOnglet(o) {
  onglet = o;
  document.querySelectorAll('.onglet').forEach((b) => b.classList.toggle('actif', b.dataset.onglet === o));
  $('#vue-3d').hidden = o !== '3d';
  $('#vue-plans').hidden = o !== 'plans';
  $('#inspecteur').hidden = o !== '3d';
  $('#panneau-plans').hidden = o !== 'plans';
  $('#btn-deplacer').disabled = $('#btn-hd').disabled = o !== '3d';
  if (o === 'plans') {
    if (!imagePlan) imagePlan = vue.capture(1400, 520);
    panneauPlans();
    dessinerPlan();
  }
}
document.querySelectorAll('.onglet').forEach((b) => (b.onclick = () => changerOnglet(b.dataset.onglet)));

recalculer(true);

// Réglages de démarrage par l'adresse, pratiques pour les captures : ?eclate=0.6 · ?onglet=plans · ?demo=cuisine · ?hd=1
const q = new URLSearchParams(location.search);
if (q.get('demo') === 'cuisine') {
  projet = nouveauProjet();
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
  vue.cadre = false;
  sel = { moduleId: null, pieceId: null };
  recalculer(true);
}
if (q.has('piece')) { const [mid, pid] = q.get('piece').split('/'); choisir({ moduleId: mid, pieceId: pid }); }
if (q.has('eclate')) { $('#eclate').value = q.get('eclate'); vue.setEclate(parseFloat(q.get('eclate'))); }
if (q.has('hd')) $('#btn-hd').click();
if (q.get('onglet') === 'plans') setTimeout(() => changerOnglet('plans'), 300);
if (q.get('test') === 'excel') exporterExcel({ lignes, quinc, cartouche: projet.cartouche, nomFichier: 'test.xlsx' })
  .then(async (b) => {
    $('#aide').textContent = 'EXCEL OK ' + b.size + ' octets';
    const t = document.createElement('textarea'); t.id = 'b64'; t.hidden = true;
    t.value = btoa(String.fromCharCode(...new Uint8Array(await b.arrayBuffer())));
    document.body.appendChild(t);
  })
  .catch((e) => ($('#aide').textContent = 'EXCEL ERREUR ' + e.message));
if (q.has('debug')) setTimeout(() => {
  const m = vue.mesh[sel.moduleId + '/' + sel.pieceId];
  $('#aide').textContent = JSON.stringify({ sel: vue.sel, cadre: vue.cadreSel.visible, em: m && m.material.emissive.getHexString(), nb: Object.keys(vue.mesh).length, frame: vue.renderer.info.render.frame, err: window.__err, box: vue.cadreSel.box, inScene: !!vue.cadreSel.parent, mv: vue.cadreSel.matrixWorld.elements.slice(12) });
}, 2500);
window.addEventListener('error', (e) => (window.__err = e.message));
