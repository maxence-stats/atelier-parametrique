// Modèles 3D officiels de quincaillerie importés par l'utilisateur (STEP, GLB/GLTF, OBJ, STL).
// Les fichiers restent dans le navigateur (IndexedDB) ; chaque article du catalogue peut recevoir son modèle,
// avec une échelle (unité du fichier), des rotations par quarts de tour et un décalage pour le caler sur le point de référence.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';

const NOM_BASE = 'atelier-modeles', STORE = 'fichiers';
function db() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(NOM_BASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((ok, ko) => {
    const t = d.transaction(STORE, mode);
    const res = fn(t.objectStore(STORE));
    t.oncomplete = () => ok(res?.result ?? res);
    t.onerror = () => ko(t.error);
  });
}
export const REGLAGES_MODELE = { unite: 'mm', rot: [0, 0, 0], decal: [0, 0, 0] };
// Copie en mémoire : sert aussi de repli quand le navigateur refuse IndexedDB (fichier ouvert en local, navigation privée)
const memoire = {};
export async function listerModeles() {
  try {
    const d = await db();
    const lus = await new Promise((ok) => {
      const out = {};
      const c = d.transaction(STORE).objectStore(STORE).openCursor();
      c.onsuccess = () => { const cur = c.result; if (cur) { out[cur.key] = cur.value; cur.continue(); } else ok(out); };
      c.onerror = () => ok({});
    });
    return { ...lus, ...memoire };
  } catch { return { ...memoire }; }
}
export async function enregistrerModele(id, v) {
  memoire[id] = v;
  try { await tx('readwrite', (s) => s.put(v, id)); } catch (e) { console.warn('Modèle gardé en mémoire seulement', e); }
}
export async function supprimerModele(id) {
  delete memoire[id];
  try { await tx('readwrite', (s) => s.delete(id)); } catch {}
}

// ---------- Lecture des formats
let occtPromesse;
function chargerOCCT() {
  occtPromesse ||= new Promise((ok, ko) => {
    const base = 'https://cdn.jsdelivr.net/npm/occt-import-js@0.0.22/dist/';
    const s = document.createElement('script');
    s.src = base + 'occt-import-js.js';
    s.onload = () => window.occtimportjs({ locateFile: (n) => base + n }).then(ok, ko);
    s.onerror = () => ko(new Error('Lecteur STEP indisponible (connexion Internet ?)'));
    document.head.appendChild(s);
  });
  return occtPromesse;
}
const MAT = new THREE.MeshStandardMaterial({ color: 0xc4c8cc, metalness: 0.85, roughness: 0.32 });

async function lireBrut(entree) {
  const ext = entree.ext.toLowerCase();
  const buf = entree.buffer;
  if (ext === 'glb' || ext === 'gltf') {
    const g = await new GLTFLoader().parseAsync(buf, '');
    return g.scene;
  }
  if (ext === 'obj') {
    const o = new OBJLoader().parse(new TextDecoder().decode(buf));
    o.traverse((c) => { if (c.isMesh) c.material = MAT; });
    return o;
  }
  if (ext === 'stl') return new THREE.Mesh(new STLLoader().parse(buf), MAT);
  if (ext === 'step' || ext === 'stp') {
    const occt = await chargerOCCT();
    const res = occt.ReadStepFile(new Uint8Array(buf), null);
    if (!res.success) throw new Error('Fichier STEP illisible');
    const g = new THREE.Group();
    for (const m of res.meshes) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(m.attributes.position.array, 3));
      if (m.attributes.normal) geo.setAttribute('normal', new THREE.Float32BufferAttribute(m.attributes.normal.array, 3));
      if (m.index) geo.setIndex(Array.from(m.index.array));
      if (!m.attributes.normal) geo.computeVertexNormals();
      const mat = m.color ? new THREE.MeshStandardMaterial({ color: new THREE.Color(...m.color), metalness: 0.6, roughness: 0.4 }) : MAT;
      g.add(new THREE.Mesh(geo, mat));
    }
    return g;
  }
  throw new Error('Format non pris en charge : ' + ext);
}

// Objet prêt à poser, en millimètres, réglages appliqués
export async function preparerModele(entree) {
  const brut = await lireBrut(entree);
  const r = { ...REGLAGES_MODELE, ...(entree.reglages || {}) };
  const echelle = { mm: 1, cm: 10, m: 1000, in: 25.4 }[r.unite] || 1;
  const pivot = new THREE.Group();
  brut.scale.multiplyScalar(echelle);
  brut.rotation.set(...r.rot.map((d) => (d * Math.PI) / 180));
  pivot.add(brut);
  pivot.position.set(...r.decal);
  const g = new THREE.Group();
  g.add(pivot);
  g.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.userData.matRendu = c.material; } });
  return g;
}
