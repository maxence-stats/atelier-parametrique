// Visionneuse 3D : scène studio, modules, quincailleries, cotes, vue éclatée, sélection, déplacement, rendu HD.
import * as G2 from '../cad/geometrie.js';
import { menuChoix } from '../cad/menu.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { materiauPanneau, materiauUni, uvSensDuFil, MAT_INOX, MAT_NICKEL, MAT_PLASTIQUE } from './materiaux3d.js';
import { couleurApercu } from '../data/materiaux.js';

const MAT_ARETE = new THREE.LineBasicMaterial({ color: 0x2a2826 });
const MAT_INVISIBLE = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const MAT_FIL_Q = new THREE.MeshBasicMaterial({ color: 0x2a2826, wireframe: true });
// Ghosted (comme Rhino) : pièces translucides, arêtes visibles, on voit à travers
const GHOSTS = new Map();
function matGhost(mat, coul) {
  const k = coul || mat || '-';
  if (!GHOSTS.has(k)) { const c = matOmbre(mat, coul).color?.clone?.() || new THREE.Color(0xcfc8bd); GHOSTS.set(k, new THREE.MeshLambertMaterial({ color: c, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide })); }
  return GHOSTS.get(k);
}
const MAT_GHOST_Q = new THREE.MeshBasicMaterial({ color: 0x9a9184, transparent: true, opacity: 0.25, depthWrite: false });
// remplissage de la coupe : faces arrière en hachures (calculées à l'écran)
const MAT_CAP = new THREE.MeshBasicMaterial({ color: 0x9c5a32, side: THREE.BackSide });
MAT_CAP.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  if (mod(gl_FragCoord.x + gl_FragCoord.y, 9.0) < 2.0) gl_FragColor.rgb *= 0.45; else gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0), 0.35);'); };
const MAT_OMBRE_Q = new THREE.MeshStandardMaterial({ color: 0x9a9da1, roughness: 0.5, metalness: 0.2 });
const cacheOmbre = {};
// Panneau dessiné : contour(s) extrudé(s) ; un contour horaire est un trou dans le contour qui le contient.
function aireSignee(c) { let a = 0; for (let i = 0; i < c.length; i++) { const p = c[i], q = c[(i + 1) % c.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
function dedans(pt, c) {
  let ok = false;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    const [xi, yi] = c[i], [xj, yj] = c[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) ok = !ok;
  }
  return ok;
}
function geometrieForme(pan) {
  const f = pan.forme, ep = f.profondeur ?? pan.ep;
  if (f.poches?.length) return geometriePoches(pan);
  const ext = f.contours.filter((c) => aireSignee(c) > 0), trous = f.contours.filter((c) => aireSignee(c) <= 0);
  const vers = (c) => c.map(([x, y]) => new THREE.Vector2(x - f.L / 2, y - f.H / 2));
  const formes = ext.map((c) => {
    const s = new THREE.Shape(vers(c));
    for (const t of trous) if (dedans(t[0], c)) s.holes.push(new THREE.Path(vers(t)));
    return s;
  });
  const unCote = f.arreteCote === 'haut' || f.arreteCote === 'bas';
  const b = Math.min(f.arrondi || f.chanfreinA || 0, unCote ? ep - 0.1 : ep / 2 - 0.1), segs = f.chanfreinA ? 1 : 4;
  let geo;
  if (b && unCote) geo = extrusionUnCote(formes, ep, b, segs, f.arreteCote === 'bas');
  else {
    // arêtes arrondies (pièces de massif) : chanfrein arrondi de rayon b, contour conservé
    geo = new THREE.ExtrudeGeometry(formes, b ? { depth: ep - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: segs, curveSegments: 4 } : { depth: ep, bevelEnabled: false, curveSegments: 4 });
    geo.translate(0, 0, b ? -(ep - 2 * b) / 2 : -ep / 2);
  }
  if (f.orientation === 'plat') geo.rotateX(-Math.PI / 2);
  if (f.orientation === 'cote') geo.rotateY(Math.PI / 2);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 600, uv.getY(i) / 600);
  geo.computeVertexNormals();
  return geo;
}

// Congé / chanfrein du chant sur une seule face : extrusion biseautée des deux côtés, coupée en son milieu (anneau à z = 0),
// on garde la moitié haute et on ferme le bas par le contour plein. 'bas' : même pièce retournée (miroir en z).
function extrusionUnCote(formes, ep, b, segs, bas) {
  const g = new THREE.ExtrudeGeometry(formes, { depth: 2 * (ep - b), steps: 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: segs, curveSegments: 4 });
  g.translate(0, 0, -(ep - b)); // milieu en z = 0, haut en z = ep
  const P = g.attributes.position, U = g.attributes.uv, pos = [], uv = [];
  for (let i = 0; i < P.count; i += 3) {
    if (P.getZ(i) < -1e-4 || P.getZ(i + 1) < -1e-4 || P.getZ(i + 2) < -1e-4) continue;
    for (let k = 0; k < 3; k++) { pos.push(P.getX(i + k), P.getY(i + k), P.getZ(i + k)); uv.push(U.getX(i + k), U.getY(i + k)); }
  }
  g.dispose();
  const cap = new THREE.ShapeGeometry(formes, 4).toNonIndexed(), C = cap.attributes.position, CU = cap.attributes.uv;
  for (let i = 0; i < C.count; i += 3) for (const k of [0, 2, 1]) { pos.push(C.getX(i + k), C.getY(i + k), 0); uv.push(CU.getX(i + k), CU.getY(i + k)); } // fond tourné vers le bas
  cap.dispose();
  const r = new THREE.BufferGeometry();
  const a = new Float32Array(pos);
  for (let i = 2; i < a.length; i += 3) a[i] -= ep / 2;
  if (bas) { for (let i = 2; i < a.length; i += 3) a[i] = -a[i]; for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { const t = a[i + 3 + k]; a[i + 3 + k] = a[i + 6 + k]; a[i + 6 + k] = t; } }
  const u = new Float32Array(uv);
  if (bas) for (let i = 0; i < u.length; i += 6) { for (let k = 0; k < 2; k++) { const t = u[i + 2 + k]; u[i + 2 + k] = u[i + 4 + k]; u[i + 4 + k] = t; } }
  r.setAttribute('position', new THREE.BufferAttribute(a, 3)); r.setAttribute('uv', new THREE.BufferAttribute(u, 2));
  return r;
}
// Panneau avec poches (Couper sur une profondeur) : tranches empilées, chaque tranche percée des poches assez profondes
function geometriePoches(pan) {
  const f = pan.forme, ep = f.profondeur ?? pan.ep, geos = [];
  const haut = f.poches.filter((q) => q.cote !== 'bas'), bas = f.poches.filter((q) => q.cote === 'bas');
  // niveaux le long de l'épaisseur (0 = dessous, ep = dessus)
  const niveaux = [...new Set([0, ep, ...haut.map((q) => ep - q.prof), ...bas.map((q) => q.prof)])].filter((z) => z >= 0 && z <= ep).sort((a, b) => a - b);
  const sgn = (c) => aireSignee(c);
  const vers = (c) => c.map(([x, y]) => new THREE.Vector2(x - f.L / 2, y - f.H / 2));
  const ext = f.contours.filter((c) => sgn(c) > 0), trous = f.contours.filter((c) => sgn(c) <= 0);
  for (let i = 0; i + 1 < niveaux.length; i++) {
    const z0 = niveaux[i], z1 = niveaux[i + 1], zm = (z0 + z1) / 2;
    const vides = [...haut.filter((q) => zm > ep - q.prof), ...bas.filter((q) => zm < q.prof)].flatMap((q) => q.contours);
    const formes = ext.map((c) => {
      const s = new THREE.Shape(vers(c));
      for (const t of [...trous, ...vides]) if (dedans(t[0], c)) s.holes.push(new THREE.Path(vers(sgn(t) > 0 ? [...t].reverse() : t)));
      return s;
    });
    const g = new THREE.ExtrudeGeometry(formes, { depth: z1 - z0, bevelEnabled: false, curveSegments: 4 });
    g.translate(0, 0, z0 - ep / 2);
    geos.push(g.index ? g.toNonIndexed() : g);
  }
  const geo = fusionner(geos);
  if (f.orientation === 'plat') geo.rotateX(-Math.PI / 2);
  if (f.orientation === 'cote') geo.rotateY(Math.PI / 2);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 600, uv.getY(i) / 600);
  geo.computeVertexNormals();
  return geo;
}
function fusionner(geos) {
  const n = geos.reduce((s, g) => s + g.attributes.position.count, 0), pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  let k = 0;
  for (const g of geos) { pos.set(g.attributes.position.array, k * 3); uv.set(g.attributes.uv.array, k * 2); k += g.attributes.position.count; g.dispose(); }
  const r = new THREE.BufferGeometry();
  r.setAttribute('position', new THREE.BufferAttribute(pos, 3)); r.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return r;
}
const matsLigne = new Map();
const matLigne = (c) => { if (!matsLigne.has(c)) matsLigne.set(c, new THREE.LineBasicMaterial({ color: c })); return matsLigne.get(c); };
const MAT_ESQ = new THREE.LineBasicMaterial({ color: 0x2f6fb3, depthTest: false, transparent: true, opacity: 0.8 });
const MAT_ESQ_SEL = new THREE.LineBasicMaterial({ color: 0xd2691e, depthTest: false });
const MAT_ARETE_SEL =new THREE.LineBasicMaterial({ color: 0xd2691e });
const MAT_PICK = new THREE.LineBasicMaterial({ visible: false });
const matsEsq = new Map();
const encreSombre = (c) => { if (!document.documentElement.classList.contains('sombre') || typeof c !== 'string' || !/^#[0-9a-f]{6}$/i.test(c)) return c; const n = parseInt(c.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 < 0.3 ? '#e2ddd5' : c; };
const matEsq = (c0) => { const c = encreSombre(c0); if (!matsEsq.has(c)) matsEsq.set(c, new THREE.LineBasicMaterial({ color: c, depthTest: false, transparent: true, opacity: 0.85 })); return matsEsq.get(c); };
// Texte posé au sol : une image du texte, à la couleur de son calque, plaquée sur le cadre du texte
function texteMesh(coins, texte, couleur) {
  const t = String(texte || ' '), cw = Math.max(64, Math.ceil(t.length * G2.LARGEUR_LETTRE * 100)), ch = 120;
  const c = Object.assign(document.createElement('canvas'), { width: cw, height: ch }), x = c.getContext('2d');
  x.font = '600 100px Inter, Arial, sans-serif';
  const w = x.measureText(t).width;
  x.fillStyle = couleur; x.textBaseline = 'alphabetic';
  x.save(); if (w > cw) x.scale(cw / w, 1); x.fillText(t, 0, 100); x.restore();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const g = new THREE.BufferGeometry().setFromPoints([coins[0], coins[1], coins[2], coins[0], coins[2], coins[3]]);
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, side: THREE.DoubleSide }));
  m.renderOrder = 6;
  return m;
}
function matOmbre(id, couleur) {
  const c = couleur || couleurApercu(id), k = id + c; // la couleur d'un matériau peut changer : on la met dans la clé
  if (!cacheOmbre[k]) {
    cacheOmbre[k] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    cacheOmbre[k].userData.partage = true;
  }
  return cacheOmbre[k];
}

const MM = 0.001;
// Vues disponibles dans chaque case : direction vers la caméra + haut de l'écran
const TYPES_VUE = {
  perspective: { nom: 'Perspective' },
  dessus:  { nom: 'Dessus',      dir: [0, 1, 0],  up: [0, 0, -1] },
  dessous: { nom: 'Dessous',     dir: [0, -1, 0], up: [0, 0, 1] },
  face:    { nom: 'Face',        dir: [0, 0, 1],  up: [0, 1, 0] },
  arriere: { nom: 'Arrière',     dir: [0, 0, -1], up: [0, 1, 0] },
  droite:  { nom: 'Côté droit',  dir: [1, 0, 0],  up: [0, 1, 0] },
  gauche:  { nom: 'Côté gauche', dir: [-1, 0, 0], up: [0, 1, 0] },
};
const DIST_ECLATE = 260; // mm
const MAT_HETRE = new THREE.MeshStandardMaterial({ color: 0xd9b98c, roughness: 0.8 });
const MAT_GALVA = new THREE.MeshStandardMaterial({ color: 0xa9adb1, metalness: 0.9, roughness: 0.45 });
const MAT_CUVE = new THREE.MeshStandardMaterial({ color: 0x9a9da1, metalness: 1, roughness: 0.38 });

// Environnement « studio photo » généré : dégradé + 3 boîtes à lumière.
function environnementStudio() {
  const W = 512, H = 256;
  const data = new Float32Array(W * H * 4);
  const dirDe = (lon, lat) => [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
  const boites = [
    { lon: 0.7, lat: 0.55, taille: 0.38, I: 7 },
    { lon: -2.0, lat: 0.35, taille: 0.55, I: 2.2 },
    { lon: 2.8, lat: 0.9, taille: 0.3, I: 3 },
  ].map((b) => ({ ...b, dir: dirDe(b.lon, b.lat) }));
  for (let y = 0; y < H; y++) {
    const lat = (0.5 - (y + 0.5) / H) * Math.PI;
    for (let x = 0; x < W; x++) {
      const lon = ((x + 0.5) / W) * 2 * Math.PI - Math.PI;
      const d = dirDe(lon, lat);
      let v = 0.22 + 0.55 * THREE.MathUtils.smoothstep(lat, -0.2, 0.8);
      for (const b of boites) {
        const ang = Math.acos(Math.min(1, d[0] * b.dir[0] + d[1] * b.dir[1] + d[2] * b.dir[2]));
        v += b.I * (1 - THREE.MathUtils.smoothstep(ang, b.taille * 0.75, b.taille));
      }
      const i = (y * W + x) * 4;
      data[i] = v; data[i + 1] = v * 0.985; data[i + 2] = v * 0.96; data[i + 3] = 1;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// Enveloppe convexe de points écran
function enveloppe(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const demi = (l) => {
    const h = [];
    for (const q of l) {
      while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (q[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (q[0] - h[h.length - 2][0]) <= 0) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return [...demi(p), ...demi([...p].reverse())];
}

export class Visionneuse {
  constructor(conteneur) {
    this.conteneur = conteneur;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.VSMShadowMap;
    conteneur.appendChild(this.renderer.domElement);

    this.labels = new CSS2DRenderer();
    Object.assign(this.labels.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none', overflow: 'hidden' });
    // jamais de barre de défilement autour des vues : sinon elle apparaît / disparaît et les vues clignotent (boucle de redimensionnement)
    conteneur.style.overflow = 'hidden';
    conteneur.appendChild(this.labels.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xe4e1dc);
    this.scene.fog = new THREE.Fog(0xe4e1dc, 9, 26);
    this.scene.environment = environnementStudio();
    this.scene.environmentIntensity = 0.9;

    this.camera = new THREE.PerspectiveCamera(32, 1, 0.05, 60);
    this.camera.position.set(1.7, 1.25, 2.3);
    // Fenêtres de vue (comme Rhino) : 4 cases, chacune avec sa caméra et ses contrôles ; double-clic sur le titre = agrandir
    this.disposition = '4';
    this.vues = ['dessus', 'perspective', 'face', 'droite'].map((t, i) => this.creerVue(t, i));
    this.controls = this.vues.find((v) => v.type === 'perspective').controls;
    this.controls.target.set(0, 0.4, 0);

    this.soleil = new THREE.DirectionalLight(0xfff4e8, 1.6);
    this.soleil.position.set(1.6, 3, 2.6);
    this.soleil.castShadow = true;
    this.soleil.shadow.mapSize.set(2048, 2048);
    this.soleil.shadow.radius = 8; this.soleil.shadow.blurSamples = 16;
    this.soleil.shadow.bias = -0.0004;
    Object.assign(this.soleil.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.5, far: 10 });
    this.scene.add(this.soleil, this.soleil.target);

    const sol = new THREE.Mesh(new THREE.CircleGeometry(14, 64), new THREE.MeshStandardMaterial({ color: 0xf2eee8, roughness: 0.95 }));
    sol.rotation.x = -Math.PI / 2;
    sol.receiveShadow = true;
    this.scene.add(sol);
    this.sol = sol;
    this.decor = new THREE.Group();
    this.scene.add(this.decor);
    this.ambiance = 'studio';

    this.meuble = new THREE.Group();
    this.meuble.scale.setScalar(MM);
    this.scene.add(this.meuble);
    this.cotes = new THREE.Group();
    this.cotes.scale.setScalar(MM);
    this.scene.add(this.cotes);

    this.cadreSel = new THREE.Box3Helper(new THREE.Box3(), 0xb5652d);
    this.cadreSel.visible = false;
    Object.assign(this.cadreSel.material, { fog: false, depthTest: false, transparent: true, opacity: 0.85 });
    this.cadreSel.renderOrder = 999;
    this.scene.add(this.cadreSel);

    this.gizmo = new TransformControls(this.camera, this.vues[1].div);
    this.gizmo.setTranslationSnap(10);
    this.gizmo.setSize(0.8);
    this.gizmo.addEventListener('dragging-changed', (e) => {
      for (const v of this.vues) v.controls.enabled = !e.value;
      this.enDeplacement = e.value;
      const ox = this.gizmo.object;
      if (e.value && ox?.userData.esquisses) ox.userData.depart = ox.position.clone();
      if (!e.value && ox?.userData.esquisses) { const d = ox.position.clone().sub(ox.userData.depart).toArray(); this.onGlisserEsquisse?.(ox.userData.esquisses, d, true); return; }
      if (e.value && this.gizmo.object) this.gizmo.object.userData.rotDepart = this.gizmo.object.quaternion.clone();
      if (!e.value && this.gizmo.object) {
        if (this.gizmo.mode === 'rotate') {
          const o = this.gizmo.object, q0 = o.userData.rotDepart;
          // un simple clic sur un arc (sans tourner) : on demande l'angle, comme Rhino
          if (q0 && q0.angleTo(o.quaternion) < 1e-4 && this.gizmo.axis) return this.onClicArc?.(o.userData.moduleId, this.gizmo.axis);
          return this.onTourner(o.userData.moduleId, this.anglesDe(o), true);
        }
        else this.onDeplacement(this.gizmo.object.userData.moduleId, this.gizmo.object.position.toArray(), true);
      }
    });
    this.gizmo.addEventListener('objectChange', () => {
      const o = this.gizmo.object;
      if (!o) return;
      if (o.userData.esquisses) { if (o.userData.depart) this.onGlisserEsquisse?.(o.userData.esquisses, o.position.clone().sub(o.userData.depart).toArray(), false); return; }
      if (this.gizmo.mode === 'rotate') { this.onTourner(o.userData.moduleId, this.anglesDe(o), false); this.majCadre(); return; }
      const p = this.onDeplacement(o.userData.moduleId, o.position.toArray(), false);
      if (p) o.position.set(...p);
      this.majCadre();
    });
    this.scene.add(this.gizmo.getHelper());

    this.visibles = { corps: true, facade: true, fond: true, plan: true, quincaillerie: true, cotes: false };
    this.modulesCaches = new Set();
    this.matsCaches = new Set();
    this.masques = new Set();
    this.mode = 'rendu';
    this.eclate = 0;
    this.sel = { moduleId: null, pieceId: null };
    this.onSelection = () => {};
    this.onFenetre = () => {};
    this.onEsquisse = () => {};
    this.onDoubleEsquisse = () => {};
    this.onDoubleMeuble = () => {};
    this.cadresMulti = new THREE.Group();
    this.scene.add(this.cadresMulti);
    this.onDeplacement = () => {};
    this.hd = false;

    this.raycaster = new THREE.Raycaster();
    this.onPousser = () => {};
    this.onVue = () => {};
    this.onTourner = () => {};
    this.setNavigation('rhino');

    // redimensionner une fois par image au plus, et seulement si la taille a vraiment changé (pas de boucle qui fait clignoter)
    let attente = 0, taille = '';
    new ResizeObserver(() => {
      if (attente) return;
      attente = requestAnimationFrame(() => { attente = 0; const t = conteneur.clientWidth + 'x' + conteneur.clientHeight; if (t === taille) return; taille = t; this.redimensionner(); });
    }).observe(conteneur);
    this.redimensionner();
    this.renderer.setAnimationLoop(() => this.boucle());
  }

  // ---------- Fenêtres de vue
  creerVue(type, i) {
    const div = document.createElement('div');
    div.className = 'vp';
    div.innerHTML = `<div class="vp-titre"><select>${Object.entries(TYPES_VUE).map(([k, v]) => `<option value="${k}">${v.nom}</option>`).join('')}</select></div>`;
    this.conteneur.appendChild(div);
    const vue = { i, div, type: null };
    const sel = div.querySelector('select');
    sel.onchange = () => this.setTypeVue(vue, sel.value);
    div.querySelector('.vp-titre').addEventListener('dblclick', (e) => { if (e.target.tagName !== 'SELECT') this.basculerMax(vue); });
    div.addEventListener('dblclick', (e) => { if (e.target.closest?.('.vp-titre') || this.outilPousser || this.outilSol || this.outilPoint) return;
      // double-clic sur une esquisse ou un meuble : ses cotes s'ouvrent ; dans le vide : agrandit la vue
      const es = this.esquisse?.visible && this.esquisse.children.length ? this.esquisseSous(e, vue, 10, true) : {};
      const hit = e.altKey && this.viser(e, vue);
      // seulement sur le trait : double-clic à l'intérieur d'un grand contour = agrandir la vue
      if (es.trait) return this.onDoubleEsquisse(es.trait, e);
      // sur un meuble : Alt+double-clic ouvre ses cotes (sinon la vue passe en grand, comme dans Rhino)
      if (hit && e.altKey) return this.onDoubleMeuble({ moduleId: hit.object.userData.moduleId, pieceId: hit.object.userData.pieceId }, e);
      this.basculerMax(vue); });
    let down = null;
    div.addEventListener('pointerenter', () => this.activerVue(vue));
    div.addEventListener('pointerdown', (e) => {
      this.activerVue(vue);
      down = [e.clientX, e.clientY];
      if ((this.outilSol || this.outilPoint) && e.button === 0) return;
      if (this.outilZone && e.button === 0 && this.zoneSous(e, vue)) return;
      if (this.outilArete && e.button === 0) return;
      if (this.outilFace && e.button === 0) return;
      if (this.outilPoints && e.button === 0 && this.debutGumballPts(e, vue)) return;
      if (this.outilPoints && e.button === 0) {
        const x0 = e.clientX, y0 = e.clientY, cadre = document.createElement('div'); cadre.className = 'fenetre-sel';
        const bouger = (ev) => { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return; if (!cadre.isConnected) document.body.appendChild(cadre); Object.assign(cadre.style, { left: Math.min(x0, ev.clientX) + 'px', top: Math.min(y0, ev.clientY) + 'px', width: Math.abs(ev.clientX - x0) + 'px', height: Math.abs(ev.clientY - y0) + 'px' }); };
        const fin = (ev) => { window.removeEventListener('pointermove', bouger); window.removeEventListener('pointerup', fin); cadre.remove(); if (Math.hypot(ev.clientX - x0, ev.clientY - y0) >= 4) this.choisirPointsFenetre(vue, x0, y0, ev.clientX, ev.clientY, ev); else this.choisirPointClic(vue, ev); };
        window.addEventListener('pointermove', bouger); window.addEventListener('pointerup', fin);
        return;
      }
      if (e.button === 0 && this.debutGlisserEsquisse(e, vue)) return;
      if (this.outilPousser && e.button === 0) this.debutPousser(e, vue);
      else if (e.button === 0 && (vue.type !== 'perspective' || this.navigation === 'rhino')) this.debutFenetre(e, vue);
    });
    div.addEventListener('pointerup', (e) => {
      if (this.poussee) return this.finPousser();
      if (this.glisseEsq) return;
      if (!down || this.enDeplacement || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
      if (this.outilSol && e.button === 0) return this.outilSol.clic(this.pointSol(e, vue), e, vue);
      if (this.outilPoint && e.button === 0) return this.outilPoint.clic(this.pointMesure(e, vue), e, vue);
      if (this.outilPoints && e.button === 0) return;
      if (this.outilFace && e.button === 0) return this.outilFace.clic(this.faceSous(e, vue), e, vue);
      if (this.outilArete && e.button === 0) return this.outilArete.clic(this.areteSous(e, vue, this.outilArete.esquisses), e, vue);
      if (this.outilZone && e.button === 0 && this.zoneSous(e, vue)) { this.apercuZone(null); const oz = this.outilZone; this.choisirZone(e, vue).then((z) => { this.apercuZone(null); if (z && this.outilZone === oz) oz.clic(z, e, vue); }); return; }
      this.clic(e, vue);
    });
    div.addEventListener('pointermove', (e) => { if (this.poussee) this.bougerPousser(e); else if (this.outilSol) this.outilSol.survol?.(this.pointSol(e, vue), e, vue); else if (this.outilPoint) this.outilPoint.survol?.(this.pointMesure(e, vue), e, vue); else if (this.outilFace && !this.enDeplacement) { const f = this.faceSous(e, vue); this.outilFace.survol?.(f, e, vue); vue.div.style.cursor = f ? 'pointer' : ''; } else if (this.outilArete && !this.enDeplacement) { const a = this.areteSous(e, vue, this.outilArete.esquisses); this.outilArete.survol?.(a, e, vue); vue.div.style.cursor = a ? 'pointer' : ''; } else if (this.outilZone && !this.enDeplacement && !document.querySelector('.menu-choix')) { const z = this.zoneSous(e, vue); this.apercuZone(z); vue.div.style.cursor = z ? 'pointer' : ''; } });
    div.addEventListener('pointerleave', () => { if (this.outilZone) this.apercuZone(null); });
    this.setTypeVue(vue, type);
    return vue;
  }

  setTypeVue(vue, type) {
    // une seule perspective : on échange avec la case qui l'a
    if (type === 'perspective' && this.vues) {
      const autre = this.vues.find((v) => v !== vue && v.type === 'perspective');
      if (autre) { const t = vue.type; vue.type = null; this.setTypeVue(autre, t); }
    }
    if (vue.controls && vue.type !== 'perspective') vue.controls.dispose();
    vue.type = type;
    vue.div.querySelector('select').value = type;
    if (type === 'perspective') {
      vue.camera = this.camera;
      if (!this.controlsPersp) {
        this.controlsPersp = new OrbitControls(this.camera, vue.div);
        this.controlsPersp.enableDamping = false; // pas d'inertie : la vue s'arrête quand la souris s'arrête (comme Rhino)
        this.controlsPersp.maxPolarAngle = Math.PI; // rotation libre : on peut passer sous la pièce (comme Rhino)
      } else { this.controlsPersp.disconnect(); this.controlsPersp.domElement = vue.div; this.controlsPersp.connect(); }
      vue.controls = this.controlsPersp;
      this.controls = this.controlsPersp;
    } else {
      if (this.controlsPersp && vue.controls === this.controlsPersp) this.controlsPersp.disconnect();
      vue.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -500, 500); // profondeur large : rien n'est coupé aux extrémités
      vue.controls = new OrbitControls(vue.camera, vue.div);
      vue.controls.enableRotate = false;
      vue.controls.screenSpacePanning = true;
      vue.controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
      this.cadrerOrtho(vue, this.boiteCadre);
    }
    this.redimensionner();
  }

  cadrerOrtho(vue, b) {
    if (vue.type === 'perspective') return;
    const t = TYPES_VUE[vue.type];
    const c = b ? new THREE.Vector3((b.x0 + b.x1) / 2, b.y1 / 2, (b.z0 + b.z1) / 2).multiplyScalar(MM) : new THREE.Vector3(0, 0.4, 0);
    const taille = b ? Math.max(b.x1 - b.x0, b.y1, b.z1 - b.z0) * MM : 1.5;
    vue.demi = taille * 0.75;
    vue.camera.position.copy(c).addScaledVector(new THREE.Vector3(...t.dir), 8);
    vue.camera.up.set(...t.up);
    vue.camera.lookAt(c);
    vue.camera.zoom = 1;
    vue.controls.target.copy(c);
    vue.controls.update();
    this.cadrerCamera(vue);
  }

  cadrerCamera(vue) {
    const r = vue.rect;
    if (!r || !r.w) return;
    if (vue.type === 'perspective') { this.camera.aspect = r.w / r.h; this.camera.updateProjectionMatrix(); return; }
    const d = vue.demi || 1, a = r.w / r.h;
    Object.assign(vue.camera, { left: -d * a, right: d * a, top: d, bottom: -d });
    vue.camera.updateProjectionMatrix();
  }

  basculerMax(vue) {
    this.disposition = this.disposition === '4' ? vue.i : '4';
    this.redimensionner();
    this.onVue(this.disposition);
  }
  setDisposition(d) { this.disposition = d; this.redimensionner(); }

  activerVue(vue) {
    if (!this.gizmo || this.vueActive === vue || this.enDeplacement || this.poussee) return;
    this.vueActive = vue;
    this.vues.forEach((v) => v.div.classList.toggle('active', v === vue));
    this.gizmo.camera = vue.camera;
    this.gizmo.disconnect();
    this.gizmo.domElement = vue.div; this.gizmo.connect(); // three r170 : connect() ne prend pas l'élément, il faut changer domElement
  }

  redimensionner() {
    const W = this.conteneur.clientWidth, H = this.conteneur.clientHeight;
    if (!W || !H || !this.vues) return;
    this.renderer.setSize(W, H);
    if (this.composer) this.composer.setSize(W, H);
    const g = 3;
    for (const v of this.vues) {
      let r;
      if (this.disposition === '4') {
        const col = v.i % 2, lig = Math.floor(v.i / 2);
        r = { x: col ? W / 2 + g / 2 : 0, y: lig ? H / 2 + g / 2 : 0, w: W / 2 - g / 2, h: H / 2 - g / 2 };
      } else r = v.i === this.disposition ? { x: 0, y: 0, w: W, h: H } : { x: 0, y: 0, w: 0, h: 0 };
      v.rect = r;
      Object.assign(v.div.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', display: r.w ? '' : 'none' });
      this.cadrerCamera(v);
    }
    const vp = this.vues.find((v) => v.type === 'perspective');
    const rp = vp?.rect;
    if (rp && rp.w) {
      Object.assign(this.labels.domElement.style, { left: rp.x + 'px', top: rp.y + 'px', width: rp.w + 'px', height: rp.h + 'px', inset: 'auto', overflow: 'hidden', display: this.cotes?.visible ? '' : 'none' });
      this.labels.setSize(rp.w, rp.h);
    }
  }

  // croquis de l'onglet Croquis 3D affiché avec les meubles (même repère en mm)
  majCroquis(g) {
    if (this.groupeCroquis) {
      this.meuble.remove(this.groupeCroquis);
      this.groupeCroquis.traverse((c) => { c.geometry?.dispose(); if (c.material && !c.material.map) c.material.dispose(); });
    }
    this.groupeCroquis = g;
    if (g) this.meuble.add(g);
  }
  construire(plat, boiteTotale) {
    this.gizmo.detach();
    for (const o of [...this.meuble.children]) {
      if (o === this.groupeCroquis) continue;
      o.traverse((c) => {
        if (c.geometry) c.geometry.dispose();
        if (c.userData.matPropre) c.userData.matRendu.dispose();
        if (c.material?.userData?.copie) c.material.dispose();
      });
      this.meuble.remove(o);
    }
    this.groupes = {};
    this.mesh = {};
    if (this.esquisse) this.meuble.add(this.esquisse);
    let graine = 0;
    for (const { module: m, gen } of plat.modules) {
      const g = new THREE.Group();
      g.position.set(...m.position);
      g.rotation.order = 'YXZ'; g.rotation.set(((m.rotX || 0) * Math.PI) / 180, ((m.rotation || 0) * Math.PI) / 180, ((m.rotZ || 0) * Math.PI) / 180);
      g.userData = { moduleId: m.id };
      this.meuble.add(g);
      this.groupes[m.id] = g;
      for (const pan of gen.panneaux) {
        let geo;
        if (pan.forme) geo = geometrieForme(pan);
        else {
          geo = new RoundedBoxGeometry(pan.taille[0], pan.taille[1], pan.taille[2], pan.rayon ? 5 : 2, pan.rayon ?? Math.min(1.2, pan.ep / 8));
          uvSensDuFil(geo, pan.axeFil, (graine++ * 137) % 600);
        }
        const coulCalque = this.couleurModule?.(m), coulArete = this.couleurArete?.(m);
        // « Contours » : pièces blanches, arêtes à la couleur du calque (comme un filaire coloré de Rhino)
        const matR = coulArete ? new THREE.MeshStandardMaterial({ color: 0xfbfaf8, roughness: 1, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }) : coulCalque ? materiauUni(coulCalque) : materiauPanneau(pan.materiau);
        const mesh = new THREE.Mesh(geo, matR);
        if (pan.rotY) mesh.rotation.y = pan.rotY;
        if (pan.rotX) mesh.rotation.x = pan.rotX;
        mesh.userData = { moduleId: m.id, pieceId: pan.id, categorie: pan.categorie, materiau: pan.materiau, coulCalque, contour: !!coulArete, coulArete, taille: pan.taille, base: new THREE.Vector3(...pan.centre), eclate: new THREE.Vector3(...pan.eclate), matPropre: true, matRendu: matR };
        mesh.castShadow = mesh.receiveShadow = true;
        const bx = pan.forme ? geo : new THREE.BoxGeometry(...pan.taille);
        const aretes = new THREE.LineSegments(new THREE.EdgesGeometry(bx, 25), coulArete ? matLigne(coulArete) : MAT_ARETE);
        if (!pan.forme) bx.dispose();
        aretes.userData.arete = true;
        mesh.add(aretes);
        g.add(mesh);
        this.mesh[m.id + '/' + pan.id] = mesh;
      }
      for (const q of gen.objets3d) {
        const o = this.quincaillerie(q);
        o.userData = { categorie: 'quincaillerie', moduleId: m.id, base: new THREE.Vector3(...q.position), eclate: new THREE.Vector3(...q.eclate) };
        o.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.userData.matRendu = c.material; } });
        g.add(o);
      }
    }
    this.construireCotes(boiteTotale);
    this.appliquer();
    this.selectionner(this.sel);
    if (!this.cadre && boiteTotale) {
      const b = boiteTotale;
      const cible = new THREE.Vector3((b.x0 + b.x1) / 2, (b.y1 / 2), (b.z0 + b.z1) / 2).multiplyScalar(MM);
      this.controls.target.copy(cible);
      const d = Math.max(b.x1 - b.x0, b.y1, b.z1 - b.z0) * MM * 3.2;
      this.camera.position.copy(cible).add(new THREE.Vector3(0.55, 0.38, 0.75).normalize().multiplyScalar(d));
      this.cadre = true;
      this.boiteCadre = b;
      for (const v of this.vues) this.cadrerOrtho(v, b);
    }
  }

  recadrer(b) {
    this.cadre = false;
    if (b) this.construireCotes(b);
    this.cadre = false;
    const cible = new THREE.Vector3((b.x0 + b.x1) / 2, b.y1 / 2, (b.z0 + b.z1) / 2).multiplyScalar(MM);
    this.controls.target.copy(cible);
    const d = Math.max(b.x1 - b.x0, b.y1, b.z1 - b.z0) * MM * 3.2;
    this.camera.position.copy(cible).add(new THREE.Vector3(0.55, 0.38, 0.75).normalize().multiplyScalar(d));
    this.cadre = true;
    this.boiteCadre = b;
    for (const v of this.vues) this.cadrerOrtho(v, b);
  }

  // Cadre UNE vue sur une boîte (mm) : vue à plat → centrée et zoomée ; perspective → même angle de vue,
  // la cible au centre et la distance juste suffisante. Les autres fenêtres ne bougent pas.
  cadrerVue(vue, b) {
    if (!vue || !b) return;
    if (vue.type !== 'perspective') {
      const t = TYPES_VUE[vue.type], c = new THREE.Vector3((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2).multiplyScalar(MM);
      const ext = new THREE.Vector3(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0).multiplyScalar(MM);
      // demi-hauteur visible : selon les axes vus dans cette vue, et le rapport de la fenêtre
      const up = new THREE.Vector3(...t.up), dir = new THREE.Vector3(...t.dir), droite = new THREE.Vector3().crossVectors(up, dir);
      const lw = Math.abs(droite.x) * ext.x + Math.abs(droite.y) * ext.y + Math.abs(droite.z) * ext.z, lh = Math.abs(up.x) * ext.x + Math.abs(up.y) * ext.y + Math.abs(up.z) * ext.z;
      const a = vue.rect?.w && vue.rect?.h ? vue.rect.w / vue.rect.h : 1;
      vue.demi = Math.max(lh / 2, lw / 2 / a, 0.05) * 1.25;
      vue.camera.position.copy(c).addScaledVector(dir, 8);
      vue.camera.up.copy(up); vue.camera.lookAt(c); vue.camera.zoom = 1;
      vue.controls.target.copy(c); vue.controls.update();
      this.cadrerCamera(vue);
      return;
    }
    const cam = this.camera, ctl = this.controlsPersp || this.controls;
    const c = new THREE.Vector3((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2).multiplyScalar(MM);
    const R = 0.5 * Math.hypot(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0) * MM;
    const dir = cam.position.clone().sub(ctl.target).normalize();
    const d = Math.max(0.3, (R / Math.sin(((cam.fov * Math.PI) / 180) / 2)) * 1.05);
    ctl.target.copy(c); cam.position.copy(c).addScaledVector(dir, d); ctl.update();
  }

  quincaillerie(q) {
    // Modèle officiel importé pour cet article ?
    const modele = q.article && this.modeles?.get(q.article);
    if (modele) {
      const c = modele.clone(true);
      if (q.sens > 0) c.scale.x = -1; // charnière / assemblage côté droit : symétrie
      const g = new THREE.Group();
      g.add(c);
      return g;
    }
    const g = new THREE.Group();
    const ajoute = (geo, mat, x = 0, y = 0, z = 0, rx = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.rotation.x = rx; m.rotation.z = rz;
      g.add(m); return m;
    };
    if (q.type === 'charniere') {
      const [px, , pz] = q.position;
      ajoute(new THREE.CylinderGeometry(19, 19, 1.5, 32), MAT_NICKEL, 0, 0, -0.75, Math.PI / 2);
      ajoute(new THREE.CylinderGeometry(17.5, 17.5, 12, 32), MAT_NICKEL, 0, 0, 6, Math.PI / 2);
      const xCote = q.cote - px - q.sens * 6;
      const zEmbase = q.zCorps - 37 - pz;
      const lBras = Math.abs(zEmbase) + 6;
      ajoute(new THREE.BoxGeometry(14, 16, lBras), MAT_NICKEL, xCote - q.sens * 4, 0, -lBras / 2);
      ajoute(new THREE.BoxGeometry(14, 16, 14), MAT_NICKEL, (xCote - q.sens * 4) / 2, 0, -4);
      ajoute(new THREE.BoxGeometry(10, 52, 22), MAT_PLASTIQUE, xCote + q.sens * 1, 0, zEmbase);
      ajoute(new THREE.BoxGeometry(12, 20, 30), MAT_NICKEL, xCote - q.sens * 2, 0, zEmbase + 6);
    } else if (q.type === 'poignee-barre') {
      const L = (q.entraxe || 160) + 40;
      ajoute(new THREE.CylinderGeometry(6, 6, L, 24), MAT_INOX, 0, 0, 32);
      for (const dy of [-(q.entraxe || 160) / 2, (q.entraxe || 160) / 2]) ajoute(new THREE.CylinderGeometry(4.5, 4.5, 32, 16), MAT_INOX, 0, dy, 16, Math.PI / 2);
    } else if (q.type === 'poignee-bouton') {
      ajoute(new THREE.CylinderGeometry(15, 13, 8, 32), MAT_INOX, 0, 0, 24, Math.PI / 2);
      ajoute(new THREE.CylinderGeometry(5, 6, 20, 16), MAT_INOX, 0, 0, 10, Math.PI / 2);
    } else if (q.type === 'pied') {
      ajoute(new THREE.CylinderGeometry(25, 27, 6, 32), MAT_PLASTIQUE, 0, 3);
      ajoute(new THREE.CylinderGeometry(14, 14, q.hauteur - 6, 24), MAT_PLASTIQUE, 0, 6 + (q.hauteur - 6) / 2);
    } else if (q.type === 'pied-inox') {
      ajoute(new THREE.CylinderGeometry(15, 15, q.hauteur, 32), MAT_INOX, 0, q.hauteur / 2);
    } else if (q.type === 'taquet') {
      ajoute(new THREE.BoxGeometry(10, 5, 8), MAT_NICKEL);
    } else if (q.type === 'tourillon') {
      ajoute(new THREE.CylinderGeometry(4, 4, 35, 12), MAT_HETRE, 0, 0, 0, 0, Math.PI / 2);
    } else if (q.type === 'clamex') {
      ajoute(new THREE.BoxGeometry(22, 9, 40), MAT_PLASTIQUE);
    } else if (q.type === 'excentrique') {
      ajoute(new THREE.CylinderGeometry(7.5, 7.5, 12, 20), MAT_NICKEL, -q.sens * 34, 0);
      ajoute(new THREE.CylinderGeometry(3.5, 3.5, 40, 10), MAT_NICKEL, -q.sens * 14, 0, 0, 0, Math.PI / 2);
    } else if (q.type === 'evier') {
      ajoute(new THREE.BoxGeometry(q.lc, 2, q.pc), MAT_INOX, 0, 1);
      ajoute(new THREE.BoxGeometry(q.lc - 70, 1, q.pc - 70), MAT_CUVE, 0, 2.2);
      ajoute(new THREE.CylinderGeometry(4, 4, 2, 16), MAT_PLASTIQUE, 0, 2.6, 0);
      const zR = -q.pc / 2 - 30;
      ajoute(new THREE.CylinderGeometry(16, 18, 60, 24), MAT_INOX, 0, 30, zR);
      const bec = ajoute(new THREE.TorusGeometry(90, 7, 12, 32, Math.PI), MAT_INOX, 0, 60, zR + 90);
      bec.rotation.y = Math.PI / 2;
    } else if (q.type === 'plaque') {
      ajoute(new THREE.BoxGeometry(q.l, 5, q.pr), new THREE.MeshPhysicalMaterial({ color: 0x111214, roughness: 0.15, clearcoat: 1 }), 0, 2.5);
      for (const [dx, dz, r] of [[-q.l / 4, -q.pr / 5, 90], [q.l / 4, -q.pr / 5, 70], [-q.l / 4, q.pr / 5, 70], [q.l / 4, q.pr / 5, 90]]) {
        const anneau = ajoute(new THREE.TorusGeometry(r, 1.2, 6, 48), new THREE.MeshBasicMaterial({ color: 0x55575c }), dx, 5.3, dz);
        anneau.rotation.x = Math.PI / 2;
      }
    } else if (q.type === 'rail') {
      ajoute(new THREE.BoxGeometry(q.longueur, 60, 10), MAT_GALVA);
    } else if (q.type === 'ferrure') {
      ajoute(new THREE.BoxGeometry(40, 60, 50), MAT_PLASTIQUE);
    }
    return g;
  }

  construireCotes(b) {
    for (const o of [...this.cotes.children]) { this.cotes.remove(o); o.traverse((c) => c.element && c.element.remove()); }
    if (!b) return;
    const mat = new THREE.LineBasicMaterial({ color: this.sombre ? 0xd8d4cd : 0x24221f });
    const off = 90;
    const ligne = (a, c, texte, tick) => {
      const pts = [new THREE.Vector3(...a), new THREE.Vector3(...c)];
      this.cotes.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
      for (const p of pts) {
        const t = new THREE.Vector3(...tick);
        this.cotes.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([p.clone().sub(t), p.clone().add(t)]), mat));
      }
      const div = document.createElement('div');
      div.className = 'cote-label'; div.textContent = texte;
      const lab = new CSS2DObject(div);
      lab.position.copy(pts[0]).add(pts[1]).multiplyScalar(0.5);
      this.cotes.add(lab);
    };
    const W = Math.round(b.x1 - b.x0), H = Math.round(b.y1), P = Math.round(b.z1 - b.z0);
    ligne([b.x0, 0, b.z1 + off], [b.x1, 0, b.z1 + off], `${W}`, [0, 0, 12]);
    ligne([b.x0 - off, 0, b.z1], [b.x0 - off, b.y1, b.z1], `${H}`, [12, 0, 0]);
    ligne([b.x0 - off, 0, b.z0], [b.x0 - off, 0, b.z1], `${P}`, [12, 0, 0]);
  }

  appliquer() {
    const mode = this.mode || 'rendu';
    MAT_ARETE.color.set(this.sombre && (mode === 'filaire' || mode === 'ghost') ? 0xd6d1c9 : this.sombre ? 0x141517 : 0x2a2826);
    const dEcl = this.eclate > 0 ? this.vecteursEclate() : new Map();
    for (const [mid, g] of Object.entries(this.groupes || {})) {
      const k = this.eclateSeul && this.sel.moduleId && this.sel.moduleId !== mid ? 0 : this.eclate;
      for (const o of g.children) {
        o.position.copy(o.userData.base).addScaledVector(dEcl.get(o) || o.userData.eclate, k * DIST_ECLATE);
        const u = o.userData;
        o.visible = this.visibles[u.categorie] !== false
          && !this.modulesCaches.has(mid)
          && !this.calquesCaches?.has(mid)
          && !(u.materiau && this.matsCaches.has(u.materiau))
          && !(u.pieceId && this.masques.has(mid + '/' + u.pieceId));
        // Mode d'affichage
        if (u.pieceId) {
          o.material = mode === 'filaire' ? MAT_INVISIBLE : mode === 'ombre' ? matOmbre(u.materiau, u.coulCalque) : mode === 'ghost' ? matGhost(u.materiau, u.coulCalque) : u.matRendu;
          o.castShadow = o.receiveShadow = mode !== 'filaire' && mode !== 'ghost';
          o.children.forEach((c) => { if (c.userData.arete) c.visible = mode !== 'rendu' || !!u.contour; });
          // coupe : la matière tranchée se remplit (faces arrière hachurées vues à travers le plan de coupe)
          let cap = o.children.find((c) => c.userData.cap);
          if (this.coupe && mode !== 'filaire' && mode !== 'ghost') { if (!cap) { cap = new THREE.Mesh(o.geometry, MAT_CAP); cap.userData.cap = true; cap.renderOrder = 1; o.add(cap); } cap.visible = true; }
          else if (cap) cap.visible = false;
        } else {
          o.traverse((c) => { if (c.isMesh && c.userData.matRendu) c.material = mode === 'filaire' ? MAT_FIL_Q : mode === 'ombre' ? MAT_OMBRE_Q : mode === 'ghost' ? MAT_GHOST_Q : c.userData.matRendu; });
        }
      }
    }
    this.soleil.castShadow = mode !== 'filaire' && mode !== 'ghost';
    this.renderer.clippingPlanes = this.coupe ? [this.coupe.plan] : [];
    if (this.mesh) this.selectionner(this.sel);
    this.cotes.visible = this.visibles.cotes && this.eclate < 0.02;
    if (this.esquisse) this.esquisse.visible = this.visibles.esquisse !== false;
    this.labels.domElement.style.display = this.cotes.visible ? '' : 'none';
    this.majCadre();
  }

  // Vue en coupe : plan sur l'axe X, Y (hauteur) ou Z, à une position en mm ; inverse = garder l'autre côté
  setCoupe(c) {
    if (!c) this.coupe = null;
    else {
      const n = [0, 0, 0]; n[c.axe] = c.inverse ? 1 : -1;
      const plan = new THREE.Plane(new THREE.Vector3(...n), (c.inverse ? -1 : 1) * c.pos * MM);
      this.coupe = { ...c, plan };
    }
    this.renderer.localClippingEnabled = !!this.coupe;
    this.appliquer();
  }
  gardeCoupe(pMonde) { return !this.coupe || this.coupe.plan.distanceToPoint(pMonde) >= -1e-6; }
  // Éclaté orthogonal : chaque pièce s'écarte sur X, Y ou Z seulement (jamais en biais).
  // Auto : meuble à plusieurs pièces = son sens prévu ramené à l'axe dominant ; pièce seule = perpendiculaire à sa face, en s'éloignant du centre.
  // Réglages (projet.eclate) : sens imposé par pièce / meuble ('+x' '-x' '+y' '-y' '+z' '-z' 'fixe' ; y = hauteur), niveau (× distance), groupes qui bougent ensemble.
  vecteursEclate() {
    const R = this.lireEclate?.() || {}, out = new Map(), infos = [];
    const AX = { x: 0, y: 1, z: 2 };
    const sensVec = (d) => { if (!d || d === 'auto') return null; if (d === 'fixe') return new THREE.Vector3(); const v = new THREE.Vector3(); v.setComponent(AX[d[1]], d[0] === '-' ? -1 : 1); return v; };
    const nbPieces = {};
    for (const o of Object.values(this.mesh || {})) nbPieces[o.userData.moduleId] = (nbPieces[o.userData.moduleId] || 0) + 1;
    const visible = (mid) => !(this.eclateSeul && this.sel.moduleId && this.sel.moduleId !== mid) && !this.modulesCaches.has(mid);
    for (const [mid, g] of Object.entries(this.groupes || {})) {
      for (const o of g.children) {
        if (!o.userData.base) continue;
        const c = o.userData.base.clone().applyQuaternion(g.quaternion).add(g.position);
        infos.push({ o, g, mid, cle: o.userData.pieceId ? mid + '/' + o.userData.pieceId : null, c });
      }
    }
    const vis = infos.filter((i) => visible(i.mid) && i.cle);
    const bb = new THREE.Box3(); vis.forEach((i) => bb.expandByPoint(i.c));
    const centre = vis.length ? bb.getCenter(new THREE.Vector3()) : new THREE.Vector3();
    const dominant = (v) => { const a = [Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)], j = a.indexOf(Math.max(...a)), r = new THREE.Vector3(); if (a[j] < 1e-6) return r; r.setComponent(j, Math.sign(v.getComponent(j)) * v.length()); return r; };
    const auto = (i) => {
      const u = i.o.userData;
      if (nbPieces[i.mid] > 1 || !u.taille) return dominant(u.eclate.clone().applyQuaternion(i.g.quaternion));
      // pièce seule : on la pousse perpendiculairement à sa plus petite cote, loin du centre de l'ensemble
      const q = i.g.quaternion.clone().multiply(i.o.quaternion), ext = [0, 0, 0];
      for (let a = 0; a < 3; a++) { const e = new THREE.Vector3(); e.setComponent(a, u.taille[a]); e.applyQuaternion(q); ext[0] += Math.abs(e.x); ext[1] += Math.abs(e.y); ext[2] += Math.abs(e.z); }
      const j = ext.indexOf(Math.min(...ext)), r = new THREE.Vector3(), d = i.c.getComponent(j) - centre.getComponent(j);
      r.setComponent(j, Math.abs(d) < 1 ? (j === 1 ? 1 : 1) : Math.sign(d));
      return r;
    };
    // groupes : tous les membres prennent le même déplacement
    const groupeDe = {};
    for (const gr of R.groupes || []) for (const m of gr.membres || []) groupeDe[m] = gr;
    const depGroupe = new Map();
    const deplacementGroupe = (gr) => {
      if (depGroupe.has(gr)) return depGroupe.get(gr);
      let v = sensVec(gr.sens);
      if (!v) {
        const mb = vis.filter((i) => (gr.membres || []).includes(i.cle) || (gr.membres || []).includes(i.mid));
        const b = new THREE.Box3(); mb.forEach((i) => b.expandByPoint(i.c));
        const d = mb.length ? b.getCenter(new THREE.Vector3()).sub(centre) : new THREE.Vector3(0, 1, 0);
        v = dominant(d); if (v.lengthSq() < 1e-9) v.set(0, 1, 0); v.normalize();
      }
      v = v.multiplyScalar(gr.niveau || 1); depGroupe.set(gr, v); return v;
    };
    const P = R.pieces || {};
    for (const i of infos) {
      let w;
      const gr = (i.cle && groupeDe[i.cle]) || groupeDe[i.mid];
      if (gr) w = deplacementGroupe(gr).clone();
      else {
        const r = (i.cle && P[i.cle]) || P[i.mid];
        const v = sensVec(r?.sens);
        w = v || (i.cle ? auto(i) : dominant(i.o.userData.eclate.clone().applyQuaternion(i.g.quaternion)));
        if (!i.cle && P[i.mid]) w = (v || w).clone();
        w.multiplyScalar(r?.niveau || 1);
      }
      out.set(i.o, w.applyQuaternion(i.g.quaternion.clone().invert()));
    }
    return out;
  }
  // Décalages de l'éclaté pour les plans : { 'M1/piece': [dx, dy, dz] } en mm, repère du projet (local = repère du meuble)
  decalagesEclate(niveau = 1, local = false) {
    const seul = this.eclateSeul; this.eclateSeul = false;
    const vecs = this.vecteursEclate(); this.eclateSeul = seul;
    const out = {};
    for (const [mid, g] of Object.entries(this.groupes || {})) for (const o of g.children) {
      const v = vecs.get(o);
      if (!v || !o.userData.pieceId) continue;
      const w = v.clone().multiplyScalar(niveau * DIST_ECLATE);
      if (!local) w.applyQuaternion(g.quaternion);
      out[mid + '/' + o.userData.pieceId] = [w.x, w.y, w.z];
    }
    return out;
  }
  // pièces à surligner pendant le réglage de l'éclaté (clés 'M1/piece' ou 'M1')
  setSurlignage(cles) { this.surlignerCles = cles ? new Set(cles) : null; this.majCadre(); }
  setEclate(k) { this.eclate = k; this.appliquer(); }
  setMode(m) { this.mode = m; this.appliquer(); this.selectionner(this.sel); }
  setEclateSeul(v) { this.eclateSeul = v; this.appliquer(); }
  setVisible(cat, v) { this.visibles[cat] = v; if (cat === 'esquisse' && this.esquisse) this.esquisse.visible = v; this.appliquer(); }

  viser(e, vue) {
    const r = vue.div.getBoundingClientRect();
    const p = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(p, vue.camera);
    // un meuble d'un calque verrouillé se voit mais ne se sélectionne pas
    const cibles = Object.values(this.mesh || {}).filter((m) => m.visible && !this.modulesVerrou?.has(m.userData.moduleId));
    return this.raycaster.intersectObjects(cibles, false)[0];
  }

  clic(e, vue, piece = e.ctrlKey && e.shiftKey) {
    // un outil qui attend une esquisse la cherche avant les meubles (elle peut être sous un plateau)
    const avant = this.preferEsquisse?.();
    // un trait d'esquisse à moins de 10 px passe avant le meuble (comme une courbe dans Rhino), même s'il est dessous
    // (pas pendant un outil qui attend une pièce : congé, chanfrein, percer…)
    const es = this.esquisse?.visible && this.esquisse.children.length ? this.esquisseSous(e, vue || this.vues[1], 10, true) : {};
    if (es.trait && (avant || !this.outilActif?.())) {
      this.vueDernierClic = vue;
      // plusieurs traits sous le clic : menu « Lequel ? » (comme Rhino), le trait survolé s'allume
      if (es.traits.length > 1 && this.nomEsquisse) {
        menuChoix(e.clientX, e.clientY, es.traits.map((id) => this.nomEsquisse(id)), (k) => this.surbrillanceEsquisse(k === null ? null : es.traits[k]))
          .then((i) => { if (i !== null) this.onEsquisse(es.traits[i], e); });
        return;
      }
      return this.onEsquisse(es.trait, e);
    }
    const hit = avant ? null : this.viser(e, vue || this.vues[1]);
    // pas de meuble sous la souris : l'intérieur d'une esquisse fermée ?
    if (!hit && es.dedans) return this.onEsquisse(es.dedans, e);
    if (avant) { const h2 = this.viser(e, vue || this.vues[1]); if (h2) return this.onSelection({ moduleId: h2.object.userData.moduleId, pieceId: null, piece: h2.object.userData.pieceId, pt: this.meuble.worldToLocal(h2.point.clone()).toArray() }, e); }
    // clic dans le vide d'une AUTRE vue : on ne fait que passer dans cette vue, la sélection reste (pour ZS)
    const autreVue = vue && this.vueDernierClic && vue !== this.vueDernierClic;
    this.vueDernierClic = vue;
    if (!hit && autreVue && !e.shiftKey && !e.ctrlKey) return;
    this.onSelection(hit ? { moduleId: hit.object.userData.moduleId, pieceId: piece ? hit.object.userData.pieceId : null, piece: hit.object.userData.pieceId, pt: this.meuble.worldToLocal(hit.point.clone()).toArray() } : { moduleId: null, pieceId: null }, piece ? null : e);
  }

  // ---------- Courbes de l'onglet Dessin, vues au sol (vue de dessus du dessin = sol de la pièce), sélection partagée
  // o.couleur(e) : couleur du calque · o.visible(e) : calque affiché
  setEsquisse(entites = [], sel = [], o = this.optionsEsquisse || {}) {
    this.optionsEsquisse = o; this.selEsquisse = sel;
    if (!this.esquisse) { this.esquisse = new THREE.Group(); this.esquisse.renderOrder = 5; }
    if (this.esquisse.parent !== this.meuble) this.meuble.add(this.esquisse);
    for (const x of [...this.esquisse.children]) { this.esquisse.remove(x); x.geometry.dispose(); if (x.isMesh) { x.material.map?.dispose(); x.material.dispose(); } }
    for (const e of entites) {
      if (o.visible && !o.visible(e)) continue;
      const on = sel.includes(e.id), coul = o.couleur?.(e) || '#2f6fb3';
      // plan de l'esquisse : au sol (vue de dessus, à une hauteur) ou de face (vertical, à une profondeur)
      const pl = e.plan || { type: 'sol', decal: 0 };
      const P3 = G2.plan3d(pl), dA = G2.decalAffichage(pl), en3d = (q) => new THREE.Vector3(...P3.en3d(q, dA));
      if (e.type === 'texte') {
        const coins = G2.cadreTexte(e).map(en3d);
        const m = texteMesh(coins, e.texte, on ? '#d2691e' : encreSombre(coul));
        m.userData = { esquisse: e.id, texteMesh: true };
        this.esquisse.add(m);
        const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([...coins, coins[0]]), on ? MAT_ESQ_SEL : MAT_PICK);
        l.userData = { esquisse: e.id, ferme: true, verrou: !!o.verrou?.(e) };
        this.esquisse.add(l);
        continue;
      }
      for (const { pts, ferme } of G2.echantillonner(e)) {
        const v = (ferme ? [...pts, pts[0]] : pts).map(en3d);
        const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(v), on ? MAT_ESQ_SEL : matEsq(coul));
        l.userData = { esquisse: e.id, ferme, verrou: !!o.verrou?.(e), dy: P3.axe === 1 ? dA : 0 };
        this.esquisse.add(l);
      }
    }
    this.esquisseSel = sel;
    this.esquisse.visible = this.visibles?.esquisse !== false;
    this.majGizmoEsquisse?.();
  }
  // point de la pièce (mm) → pixel à l'écran dans une vue
  versEcran(vue, [x, y, z]) {
    const r = vue.div.getBoundingClientRect(), p = this.meuble.localToWorld(new THREE.Vector3(x, y, z)).project(vue.camera);
    return [r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height];
  }
  // Esquisse sous la souris, mesurée en pixels à l'écran (comme Rhino) : à moins de 10 px du trait,
  // ou à l'intérieur d'une forme fermée (la plus petite gagne). Marche dans toutes les vues, à tout zoom.
  esquisseSous(e, vue, rayon = 10, detail = false) {
    const r = vue.div.getBoundingClientRect(), mx = e.clientX, my = e.clientY;
    this.esquisse.updateMatrixWorld(true);
    vue.camera.updateMatrixWorld();
    const v = new THREE.Vector3();
    let trait = null, dedansId = null, aireMin = Infinity; const proches = {};
    for (const l of this.esquisse.children) {
      if (l.userData.texteMesh || (l.userData.verrou && !this.preferEsquisse?.())) continue; // verrouillé : cliquable seulement par un outil qui attend une esquisse (Extruder, Percer)
      const pos = l.geometry.attributes.position, pts = [];
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(l.matrixWorld).project(vue.camera);
        if (v.z > 1) { pts.length = 0; break; } // derrière la caméra
        pts.push([r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height]);
      }
      if (pts.length < 2) continue;
      for (let i = 0; i < pts.length - 1; i++) {
        const [a, b] = [pts[i], pts[i + 1]], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1;
        const k = Math.max(0, Math.min(1, ((mx - a[0]) * dx + (my - a[1]) * dy) / L)), d = Math.hypot(a[0] + k * dx - mx, a[1] + k * dy - my);
        if (d <= rayon && (!trait || d < trait.d)) trait = { d, id: l.userData.esquisse };
        if (d <= rayon) { const id = l.userData.esquisse; if (!(id in proches) || d < proches[id]) proches[id] = d; }
      }
      if (l.userData.ferme && pts.length > 3) {
        let ok = false, aire = 0;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const [xi, yi] = pts[i], [xj, yj] = pts[j];
          if ((yi > my) !== (yj > my) && mx < ((xj - xi) * (my - yi)) / (yj - yi) + xi) ok = !ok;
          aire += xj * yi - xi * yj;
        }
        aire = Math.abs(aire / 2);
        if (ok && aire > 30 && aire < aireMin) { aireMin = aire; dedansId = l.userData.esquisse; }
      }
    }
    if (detail) return { trait: trait?.id || null, dedans: dedansId, traits: Object.keys(proches).sort((a, b) => proches[a] - proches[b]) };
    return trait?.id || dedansId;
  }
  // Esquisses prises dans une fenêtre de sélection (mêmes règles que pour les meubles)
  esquissesDansFenetre(vue, xa, ya, xb, yb) {
    if (!this.esquisse?.visible) return [];
    const r = vue.div.getBoundingClientRect(), croisee = xb < xa;
    const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb), y0 = Math.min(ya, yb), y1 = Math.max(ya, yb);
    const dans = ([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
    const coins = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], bords = coins.map((c, i) => [c, coins[(i + 1) % 4]]);
    this.esquisse.updateMatrixWorld(true); vue.camera.updateMatrixWorld();
    const v = new THREE.Vector3(), par = new Map();
    for (const l of this.esquisse.children) {
      if (l.userData.texteMesh || l.userData.verrou) continue;
      const pos = l.geometry.attributes.position, pts = [];
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(l.matrixWorld).project(vue.camera); pts.push([r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height]); }
      const id = l.userData.esquisse, avant = par.get(id);
      const tout = pts.every(dans), touche = pts.some(dans) || pts.some((p, i) => i < pts.length - 1 && bords.some((b) => G2.intersectionSegments([p, pts[i + 1]], b))) || (l.userData.ferme && coins.some((q) => G2.dedans(q, pts)));
      par.set(id, croisee ? (avant || touche) : (avant ?? true) && tout);
    }
    return [...par].filter(([, ok]) => ok).map(([id]) => id);
  }
  // Point du sol (ou d'un plan horizontal à une hauteur en mm) sous la souris, en mm ; null si la vue est parallèle au sol
  pointSol(e, vue, hauteur = 0) {
    const r = vue.div.getBoundingClientRect();
    const p = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(p, vue.camera);
    const plan = new THREE.Plane(new THREE.Vector3(0, 1, 0), -hauteur * MM), q = new THREE.Vector3();
    if (Math.abs(this.raycaster.ray.direction.y) < 1e-3 || !this.raycaster.ray.intersectPlane(plan, q)) return null;
    return this.meuble.worldToLocal(q).toArray();
  }
  // Déplacer (flèches) sur les esquisses sélectionnées : un repère au centre de la sélection, que les flèches tirent
  majGizmoEsquisse() {
    if (!this.gizmo || this.enDeplacement) return;
    const ids = this.selEsquisse || [];
    if (!(this.modeDeplacement && this.gizmo.mode === 'translate' && !this.sel?.moduleId && ids.length)) { if (this.gizmo.object?.userData.esquisses) this.gizmo.detach(); return; }
    const b = new THREE.Box3(), v = new THREE.Vector3();
    for (const l of this.esquisse?.children || []) if (ids.includes(l.userData.esquisse) && l.geometry.attributes.position) { const pos = l.geometry.attributes.position; for (let i = 0; i < pos.count; i++) b.expandByPoint(v.fromBufferAttribute(pos, i)); }
    if (b.isEmpty()) return;
    if (!this.reperEsq) this.reperEsq = new THREE.Object3D();
    if (this.reperEsq.parent !== this.meuble) this.meuble.add(this.reperEsq);
    b.getCenter(this.reperEsq.position);
    this.reperEsq.userData = { esquisses: [...ids] };
    this.gizmo.attach(this.reperEsq);
  }
  // Boîte (mm, repère meuble) des meubles donnés, et axes de l'écran d'une vue ramenés à l'axe X, Y ou Z le plus proche
  boiteModules(ids) {
    const v = new THREE.Vector3(), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const m of Object.values(this.mesh || {})) {
      if (!ids.includes(m.userData.moduleId)) continue;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const b = m.geometry.boundingBox;
      m.updateMatrixWorld(true);
      for (let i = 0; i < 8; i++) { const q = this.meuble.worldToLocal(v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(m.matrixWorld)).toArray(); for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], q[k]); max[k] = Math.max(max[k], q[k]); } }
    }
    return min[0] === Infinity ? null : { min, max };
  }
  // boîte des meubles + des esquisses données (mm, repère meuble)
  boiteSelection(ids = [], esq = []) {
    const b = ids.length ? this.boiteModules(ids) : null, min = b ? [...b.min] : [Infinity, Infinity, Infinity], max = b ? [...b.max] : [-Infinity, -Infinity, -Infinity], v = new THREE.Vector3();
    for (const l of this.esquisse?.children || []) {
      if (!esq.includes(l.userData.esquisse) || !l.geometry.attributes.position) continue;
      const pos = l.geometry.attributes.position, dy = l.userData.dy || 0;
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); const q = [v.x, v.y - dy, v.z]; for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], q[k]); max[k] = Math.max(max[k], q[k]); } }
    }
    return min[0] === Infinity ? null : { min, max };
  }
  axesEcran(vue) {
    const ax = (x, y, z) => { const d = new THREE.Vector3(x, y, z).applyQuaternion(vue.camera.quaternion).toArray(), k = [0, 1, 2].reduce((a, b) => (Math.abs(d[b]) > Math.abs(d[a]) ? b : a), 0); return { k, s: Math.sign(d[k]) || 1 }; };
    const droite = ax(1, 0, 0), haut = ax(0, 1, 0);
    if (haut.k === droite.k) { haut.k = [0, 1, 2].find((k) => k !== droite.k && k !== 2) ?? 1; haut.s = 1; }
    return { droite, haut };
  }
  // Arête sous la souris (à moins de 10 px à l'écran), dans toutes les vues : arêtes des pièces, et traits des esquisses si 'esq'.
  // Rend { moduleId, pieceId, a, b } en mm (repère meuble) ; à distance égale, l'arête la plus proche de la caméra gagne.
  areteSous(e, vue, esq = false) {
    const r = vue.div.getBoundingClientRect(), mx = e.clientX, my = e.clientY, v = new THREE.Vector3(), w = new THREE.Vector3();
    const visible = (o) => { for (let x = o; x; x = x.parent) if (!x.visible) return false; return true; };
    let best = null;
    const ecran = (p) => { v.copy(p).project(vue.camera); return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height, v.z]; };
    const tester = (A, B, info) => {
      const a = ecran(A), b = ecran(B);
      if (a[2] > 1 || b[2] > 1) return;
      const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
      if (L < 0.04) return; // arête vue en bout
      const k = Math.max(0, Math.min(1, ((mx - a[0]) * dx + (my - a[1]) * dy) / L)), d = Math.hypot(a[0] + k * dx - mx, a[1] + k * dy - my), z = a[2] + k * (b[2] - a[2]);
      if (d > 10) return;
      if (!best || d < best.d - 1.5 || (Math.abs(d - best.d) <= 1.5 && z < best.z)) best = { d, z, ...info, a: this.meuble.worldToLocal(A.clone()).toArray(), b: this.meuble.worldToLocal(B.clone()).toArray() };
    };
    vue.camera.updateMatrixWorld();
    for (const m of Object.values(this.mesh || {})) {
      if (!visible(m)) continue;
      const l = m.children.find((c) => c.userData.arete);
      if (!l) continue;
      l.updateMatrixWorld(true);
      const pos = l.geometry.attributes.position;
      for (let i = 0; i + 1 < pos.count; i += 2) tester(v.fromBufferAttribute(pos, i).applyMatrix4(l.matrixWorld).clone(), w.fromBufferAttribute(pos, i + 1).applyMatrix4(l.matrixWorld).clone(), { moduleId: m.userData.moduleId, pieceId: m.userData.pieceId });
    }
    if (esq && this.esquisse?.visible) for (const l of this.esquisse.children) {
      if (l.isMesh || !l.geometry.attributes.position) continue;
      const pos = l.geometry.attributes.position;
      for (let i = 0; i + 1 < pos.count; i++) tester(v.fromBufferAttribute(pos, i).applyMatrix4(l.matrixWorld).clone(), w.fromBufferAttribute(pos, i + 1).applyMatrix4(l.matrixWorld).clone(), { esquisse: l.userData.esquisse, dy: l.userData.dy || 0 });
    }
    if (best?.esquisse) { best.a[1] -= best.dy; best.b[1] -= best.dy; }
    return best;
  }
  // arêtes en surbrillance : [{ a, b, couleur }]
  apercuAretes(liste = []) {
    if (!this.aretesApercu) { this.aretesApercu = new THREE.Group(); this.aretesApercu.renderOrder = 21; }
    if (this.aretesApercu.parent !== this.meuble) this.meuble.add(this.aretesApercu);
    for (const o of [...this.aretesApercu.children]) { this.aretesApercu.remove(o); o.geometry.dispose(); o.material.dispose(); }
    for (const { a, b, couleur } of liste) {
      const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B);
      if (L < 0.01) continue;
      // trait épais en pixels (une ligne WebGL simple fait toujours 1 px)
      const geo = new LineGeometry(); geo.setPositions([...a, ...b]);
      const mat = new LineMaterial({ color: couleur || 0xe67e22, linewidth: 5, depthTest: false, transparent: true });
      mat.resolution.set(this.conteneur.clientWidth, this.conteneur.clientHeight);
      const t = new Line2(geo, mat);
      t.computeLineDistances();
      t.renderOrder = 21;
      this.aretesApercu.add(t);
    }
  }
  // Zones fermées des esquisses (profils, comme Fusion) : outilZone = { groupes: [{ plan, zones }], clic(z) }
  pointSurPlanEsq(e, vue, pl) {
    const r = vue.div.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), vue.camera);
    this.meuble.updateMatrixWorld(true);
    const ray = this.raycaster.ray.clone().applyMatrix4(this.meuble.matrixWorld.clone().invert());
    const P3 = G2.plan3d(pl), nrm = [0, 0, 0]; nrm[P3.axe] = 1;
    const plan = new THREE.Plane(new THREE.Vector3(...nrm), -((pl.decal || 0) + G2.decalAffichage(pl)));
    const n = plan.normal.dot(ray.direction);
    if (Math.abs(n) < 1e-4) return null; // plan vu par la tranche
    const q = ray.intersectPlane(plan, new THREE.Vector3());
    return q ? P3.de3d(q.toArray()) : null;
  }
  zoneSous(e, vue) {
    let mieux = null;
    for (const g of this.outilZone?.groupes || []) {
      const p = this.pointSurPlanEsq(e, vue, g.plan);
      if (!p) continue;
      const z = G2.zoneAuPoint(g.zones, p);
      if (z && (!mieux || z.aire < mieux.zone.aire)) mieux = { plan: g.plan, zone: z };
    }
    return mieux;
  }
  // Face d'une pièce sous la souris → plan d'esquisse (axe dominant de la normale, à la cote de la face) + ses bords
  faceSous(e, vue) {
    const hit = this.viser(e, vue);
    if (!hit?.face) return null;
    const mesh = hit.object;
    this.meuble.updateMatrixWorld(true);
    const inv = this.meuble.matrixWorld.clone().invert();
    const n = hit.face.normal.clone().transformDirection(mesh.matrixWorld).transformDirection(inv).normalize();
    const p = this.meuble.worldToLocal(hit.point.clone()).toArray();
    const k = [0, 1, 2].reduce((a, b) => (Math.abs(n.getComponent(b)) > Math.abs(n.getComponent(a)) ? b : a), 0);
    const type = ['cote', 'sol', 'face'][k], sens = n.getComponent(k) >= 0 ? 1 : -1;
    // cote de la face : on prend les sommets de la pièce sur ce plan (plus juste que le point touché)
    const a = mesh.children.find((c) => c.userData.arete), pos = a?.geometry.attributes.position, v = new THREE.Vector3();
    const M = inv.clone().multiply(mesh.matrixWorld);
    let decal = Math.round(p[k] * 10) / 10;
    const pts = [];
    if (pos) for (let i = 0; i < pos.count; i++) pts.push(v.fromBufferAttribute(pos, i).applyMatrix4(M).toArray());
    const proches = pts.map((q) => q[k]).filter((x) => Math.abs(x - p[k]) < 0.6);
    if (proches.length) decal = Math.round((proches.reduce((s2, x) => s2 + x, 0) / proches.length) * 10) / 10;
    const plan = { type, decal, sens, piece: mesh.userData.moduleId + '/' + mesh.userData.pieceId };
    const P3 = G2.plan3d(plan), segments = [];
    for (let i = 0; i + 1 < pts.length; i += 2) if (Math.abs(pts[i][k] - decal) < 0.3 && Math.abs(pts[i + 1][k] - decal) < 0.3) segments.push({ a: pts[i], b: pts[i + 1], a2: P3.de3d(pts[i]), b2: P3.de3d(pts[i + 1]) });
    return { plan, normale: n.toArray(), moduleId: mesh.userData.moduleId, pieceId: mesh.userData.pieceId, segments };
  }
  // Points de contrôle (SolidPtOn) : affichage, fenêtre de sélection, clic ; outilPoints = { points: [{ cle, p }], choisis: Set, change() }
  majPoints() {
    if (this.ptsObj) { this.ptsObj.parent?.remove(this.ptsObj); this.ptsObj.geometry.dispose(); this.ptsObj = null; }
    const o = this.outilPoints;
    if (!o?.points.length) return this.gumballPts();
    const geo = new THREE.BufferGeometry(), pos = [], col = [];
    for (const q of o.points) { pos.push(...q.p); const on = o.choisis.has(q.cle); col.push(...(on ? [0.91, 0.45, 0.13] : [0.1, 0.1, 0.1])); }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.matPts ||= new THREE.PointsMaterial({ size: 9, sizeAttenuation: false, vertexColors: true, depthTest: false, transparent: true });
    this.ptsObj = new THREE.Points(geo, this.matPts); this.ptsObj.renderOrder = 40;
    this.meuble.add(this.ptsObj);
    this.gumballPts();
  }
  // Points de contrôle d'une pièce comme SolidPtOn : coins et débuts/fins d'arcs du contour (pas chaque facette), sur les deux faces.
  // contoursPiece(cle) → { F: plan2dPiece, contours } ; repère meuble en mm
  pointsClesModule(id, contoursPiece) {
    const out = [], inv = new THREE.Matrix4().copy(this.meuble.matrixWorld).invert();
    this.meuble.updateMatrixWorld(true);
    for (const [k, m] of Object.entries(this.mesh || {})) {
      if (k.split('/')[0] !== id || !m.visible || !m.geometry) continue;
      const F = contoursPiece(k); if (!F?.contours?.length) continue;
      const sv = m.position.clone(); if (m.userData.base) m.position.copy(m.userData.base); m.updateMatrixWorld(true);
      const M = inv.clone().multiply(m.matrixWorld); m.geometry.computeBoundingBox();
      const axe = { face: 2, plat: 1, cote: 0 }[F.orientation || 'plat'], lo = m.geometry.boundingBox.min.getComponent(axe), hi = m.geometry.boundingBox.max.getComponent(axe);
      const local = ([u, v], t) => F.orientation === 'face' ? [u - F.L / 2, v - F.H / 2, t] : F.orientation === 'cote' ? [t, v - F.H / 2, -(u - F.L / 2)] : [u - F.L / 2, t, -(v - F.H / 2)];
      const pose = (p, t) => { const q = new THREE.Vector3(...local(p, t)).applyMatrix4(M); out.push([q.x, q.y, q.z].map((x) => Math.round(x * 10) / 10)); };
      const extremes = (c) => { const r = []; for (const [i, f] of [[0, Math.max], [0, Math.min], [1, Math.max], [1, Math.min]]) { const v = f(...c.map((p) => p[i])); r.push(c.find((p) => Math.abs(p[i] - v) < 1e-6)); } return r; };
      // poches (lamages) : leurs points sur la face où elles s'ouvrent et au fond
      for (const pq of F.poches || []) for (const c of pq.contours || []) {
        const ouv = pq.cote === 'bas' ? lo : hi, fond = pq.cote === 'bas' ? lo + pq.prof : hi - pq.prof;
        for (const p of extremes(c)) for (const t of [ouv, fond]) pose(p, t);
      }
      for (const c of F.contours) {
        const n = c.length, avant = out.length;
        for (let i = 0; i < n; i++) {
          const a = c[(i - 1 + n) % n], p = c[i], b = c[(i + 1) % n];
          const la = Math.hypot(p[0] - a[0], p[1] - a[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
          if (la < 1e-6 || lb < 1e-6) continue;
          const cos = ((p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1])) / (la * lb);
          const coin = cos < Math.cos((25 * Math.PI) / 180), bout = Math.max(la, lb) > 2.5 * Math.min(la, lb) && Math.abs(cos) < 0.9999;
          if (!coin && !bout) continue;
          for (const t of [lo, hi]) pose(p, t);
        }
        // contour tout en courbe (trou rond, oblong…) : ses 4 points extrêmes, comme les points d'un cercle dans Rhino
        if (out.length === avant) for (const p of extremes(c)) for (const t of [lo, hi]) pose(p, t);
      }
      m.position.copy(sv); m.updateMatrixWorld(true);
    }
    return out;
  }
  // Tous les sommets réels des pièces d'un module (coins, congés, trous, poches), repère meuble en mm, sans doublons
  sommetsModule(id) {
    const vu = new Map(), inv = new THREE.Matrix4().copy(this.meuble.matrixWorld).invert();
    this.meuble.updateMatrixWorld(true);
    for (const [k, m] of Object.entries(this.mesh || {})) {
      if (k.split('/')[0] !== id || !m.visible || !m.geometry) continue;
      const sv = m.position.clone(); if (m.userData.base) m.position.copy(m.userData.base); m.updateMatrixWorld(true);
      const M = inv.clone().multiply(m.matrixWorld), pos = m.geometry.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(M);
        const q = [v.x, v.y, v.z].map((x) => Math.round(x * 10) / 10), cle = q.join(',');
        if (!vu.has(cle)) vu.set(cle, q);
      }
      m.position.copy(sv); m.updateMatrixWorld(true);
    }
    return [...vu.values()];
  }
  // Gumball des points choisis (comme Rhino) : 6 flèches ±X ±Y ±Z ; clic = déplacer de la distance tapée, tirer = déplacer de ce qu'on tire
  // axes de l'écran 3D : x = largeur, y = hauteur (Z de Rhino, bleu), z = profondeur (Y de Rhino, vert, +Y = vers l'arrière)
  gumballPts() {
    if (this.gumPts) { this.gumPts.parent?.remove(this.gumPts); this.gumPts.traverse((x) => x.geometry?.dispose()); this.gumPts = null; }
    const o = this.outilPoints; if (!o?.choisis.size) return null;
    const ps = o.points.filter((q) => o.choisis.has(q.cle)).map((q) => q.p), all = o.points.map((q) => q.p);
    const c = [0, 1, 2].map((i) => ps.reduce((a, q) => a + q[i], 0) / ps.length);
    const ext = Math.max(...[0, 1, 2].map((i) => Math.max(...all.map((q) => q[i])) - Math.min(...all.map((q) => q[i]))));
    // taille fixe à l'écran (≈ 80 px) dans la vue où l'on a choisi les points
    const v = o.vue || this.vueActive || this.vues[0], c0 = this.versEcran(v, c);
    const pxmm = Math.max(...[0, 1, 2].map((i) => { const q = c.slice(); q[i] += 100; const e = this.versEcran(v, q); return Math.hypot(e[0] - c0[0], e[1] - c0[1]) / 100; }));
    const L = pxmm > 0 ? Math.max(20, Math.min(5000, 80 / pxmm)) : Math.max(120, ext * 0.4);
    const g = new THREE.Group(); g.position.set(...c); g.renderOrder = 45;
    const coul = [0xd62828, 0x1f6fd1, 0x2a9d3a];
    this.gumFleches = [];
    for (let i = 0; i < 3; i++) for (const sg of [1, -1]) {
      const d = new THREE.Vector3(); d.setComponent(i, sg);
      const mat = new THREE.MeshBasicMaterial({ color: coul[i], depthTest: false, transparent: true, opacity: o.sens ? (o.sens.i === i && o.sens.sg === sg ? 1 : 0.25) : sg > 0 ? 1 : 0.75 });
      const tige = new THREE.Mesh(new THREE.CylinderGeometry(L * 0.018, L * 0.018, L * 0.82, 8), mat);
      const pointe = new THREE.Mesh(new THREE.ConeGeometry(L * 0.07, L * 0.2, 14), mat);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
      tige.quaternion.copy(q); tige.position.copy(d.clone().multiplyScalar(L * 0.41));
      pointe.quaternion.copy(q); pointe.position.copy(d.clone().multiplyScalar(L * 0.9));
      tige.renderOrder = pointe.renderOrder = 46;
      g.add(tige, pointe);
      this.gumFleches.push({ i, sg, d: [d.x, d.y, d.z] });
    }
    this.gumL = L; this.gumC = c;
    this.meuble.add(g); this.gumPts = g;
    return g;
  }
  flecheGumballSous(vue, x, y) {
    if (!this.gumPts || !this.gumFleches) return null;
    const c = this.gumC, L = this.gumL, c2 = this.versEcran(vue, c);
    let best = null, dm = 11;
    for (const f of this.gumFleches) {
      const t = this.versEcran(vue, c.map((v, k) => v + f.d[k] * L)), dx = t[0] - c2[0], dy = t[1] - c2[1], n2 = dx * dx + dy * dy;
      if (n2 < 64) continue; // flèche vue de bout
      const u = Math.max(0.25, Math.min(1, ((x - c2[0]) * dx + (y - c2[1]) * dy) / n2)), d = Math.hypot(c2[0] + u * dx - x, c2[1] + u * dy - y);
      if (d < dm) { dm = d; best = { ...f, ecran: [dx, dy], n2, c2 }; }
    }
    return best;
  }
  debutGumballPts(e, vue) {
    const f = this.flecheGumballSous(vue, e.clientX, e.clientY); if (!f) return false;
    const o = this.outilPoints, x0 = e.clientX, y0 = e.clientY, L = this.gumL, base = this.gumPts.position.clone();
    let mm = 0;
    const etiq = document.createElement('div'); etiq.className = 'etiq-gumball';
    const bouger = (ev) => {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
      mm = Math.round((((ev.clientX - x0) * f.ecran[0] + (ev.clientY - y0) * f.ecran[1]) / f.n2) * L * f.sg);
      const p = base.clone(); p.setComponent(f.i, base.getComponent(f.i) + mm); this.gumPts.position.copy(p);
      if (!etiq.isConnected) document.body.appendChild(etiq);
      etiq.textContent = `${mm > 0 ? '+' : ''}${mm} mm en ${['X', 'Z', 'Y'][f.i]}`; Object.assign(etiq.style, { left: ev.clientX + 14 + 'px', top: ev.clientY + 10 + 'px' });
    };
    const fin = (ev) => {
      window.removeEventListener('pointermove', bouger); window.removeEventListener('pointerup', fin); etiq.remove();
      const axe = ['x', 'y', 'z'][f.i];
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) o.fleche?.(axe, f.sg);
      else if (mm) o.tirer?.(axe, mm); else this.gumPts.position.copy(base);
    };
    window.addEventListener('pointermove', bouger); window.addEventListener('pointerup', fin);
    return true;
  }
  choisirPointsFenetre(vue, xa, ya, xb, yb, e) {
    const o = this.outilPoints; if (!o) return; o.vue = vue;
    const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb), y0 = Math.min(ya, yb), y1 = Math.max(ya, yb);
    const pris = o.points.filter((q) => { const [x, y] = this.versEcran(vue, q.p); return x >= x0 && x <= x1 && y >= y0 && y <= y1; }).map((q) => q.cle);
    this.appliquerChoixPoints(pris, e);
  }
  choisirPointClic(vue, e) {
    const o = this.outilPoints; if (!o) return; o.vue = vue;
    let best = null, dm = 12;
    for (const q of o.points) { const [x, y] = this.versEcran(vue, q.p), d = Math.hypot(x - e.clientX, y - e.clientY); if (d < dm) { dm = d; best = q.cle; } }
    this.appliquerChoixPoints(best ? [best] : [], e);
  }
  appliquerChoixPoints(cles, e) {
    const o = this.outilPoints;
    if (e?.ctrlKey) cles.forEach((k) => o.choisis.delete(k));
    else if (e?.shiftKey) cles.forEach((k) => (o.choisis.has(k) && cles.length === 1 ? o.choisis.delete(k) : o.choisis.add(k)));
    else o.choisis = new Set(cles);
    this.majPoints(); o.change?.();
  }
  // Aperçu en direct d'une extrusion (ou d'une coupe, en rouge) pendant qu'on règle l'épaisseur / la profondeur
  apercuExtrusion(ent, ep, sens = 1, couper = false) {
    if (this.extApercu) { this.extApercu.parent?.remove(this.extApercu); this.extApercu.geometry.dispose(); this.extApercu = null; }
    if (!ent || !(ep > 0)) return;
    const cs = G2.contoursPourExtrusion([ent]);
    if (!cs.length) return;
    const aireS = (c) => c.reduce((a, p, i) => { const q = c[(i + 1) % c.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
    const ext = cs.filter((c) => aireS(c) > 0), trous = cs.filter((c) => aireS(c) <= 0);
    const formes = (ext.length ? ext : cs).map((c) => { const sh = new THREE.Shape(c.map(([x, y]) => new THREE.Vector2(x, y))); for (const t of trous) sh.holes.push(new THREE.Path(t.map(([x, y]) => new THREE.Vector2(x, y)))); return sh; });
    const geo = new THREE.ExtrudeGeometry(formes, { depth: ep, bevelEnabled: false, curveSegments: 6 });
    const P = G2.plan3d(ent.plan || { type: 'sol', decal: 0 }), pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setXYZ(i, ...P.en3d([pos.getX(i), pos.getY(i)], pos.getZ(i) * sens));
    geo.computeVertexNormals();
    this.matExt ||= new THREE.MeshBasicMaterial({ color: 0xe67e22, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
    this.matCoupeApercu ||= new THREE.MeshBasicMaterial({ color: 0xd32f2f, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false, depthTest: false });
    this.extApercu = new THREE.Mesh(geo, couper ? this.matCoupeApercu : this.matExt);
    this.extApercu.renderOrder = 15;
    this.meuble.add(this.extApercu);
  }
  // Arêtes de toutes les pièces visibles, projetées sur une vue (dessus, face, côté) : le fond du Dessin pour dessiner dessus
  projectionAretes(type) {
    const P = G2.plan3d({ type }), M = this.meuble.matrixWorld.clone().invert(), v = new THREE.Vector3(), vu = new Set(), res = [];
    this.meuble.updateMatrixWorld(true);
    for (const m of Object.values(this.mesh || {})) {
      if (!m.visible) continue;
      const a = m.children.find((c) => c.userData.arete); if (!a) continue;
      const T = M.clone().multiply(m.matrixWorld), pos = a.geometry.attributes.position;
      for (let i = 0; i + 1 < pos.count; i += 2) {
        const p = P.de3d(v.fromBufferAttribute(pos, i).applyMatrix4(T).toArray()), q = P.de3d(v.fromBufferAttribute(pos, i + 1).applyMatrix4(T).toArray());
        if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.5) continue;
        const r = (x) => Math.round(x * 2) / 2, k1 = `${r(p[0])},${r(p[1])}`, k2 = `${r(q[0])},${r(q[1])}`, k = k1 < k2 ? k1 + '|' + k2 : k2 + '|' + k1;
        if (vu.has(k)) continue; vu.add(k); res.push([p, q]);
      }
    }
    return res;
  }
  // Pièces parallèles au plan d'une esquisse (sans face choisie) et sous son contour : pour Couper depuis une vue.
  // Pour chacune : la cote du plan ramenée sur la face tournée vers l'observateur (sens du plan).
  piecesSousEsquisse(ent, ep = () => true) {
    const pl = ent.plan || { type: 'sol', decal: 0 }, res = [];
    for (const cle of Object.keys(this.mesh || {})) {
      if (!this.mesh[cle].visible) continue;
      const e0 = { ...ent, plan: { ...pl, decal: 0 } }, e1 = { ...ent, plan: { ...pl, decal: 1 } };
      const r0 = this.contoursDansPiece(cle, e0), r1 = this.contoursDansPiece(cle, e1);
      if (!r0?.contours.length) continue;
      const d = r1.origine.map((x, i) => x - r0.origine[i]), axe = d.findIndex((x) => Math.abs(Math.abs(x) - 1) < 1e-3);
      if (axe < 0 || d.some((x, i) => i !== axe && Math.abs(x) > 1e-3)) continue;
      const e = ep(cle); if (!e) continue;
      const g = this.mesh[cle].geometry; g.computeBoundingBox();
      const bb = g.boundingBox, lo = bb.min.getComponent(axe), hi = bb.max.getComponent(axe);
      const t = (pl.sens || 1) * d[axe] > 0 ? hi : lo, decal = (t - r0.origine[axe]) / d[axe];
      // chevauchement du contour et de la pièce, vus dans l'axe
      const ax = [0, 1, 2].filter((i) => i !== axe), pts = r0.contours.flat();
      const dans = ax.every((i) => Math.max(...pts.map((q) => q[i])) > bb.min.getComponent(i) + 0.1 && Math.min(...pts.map((q) => q[i])) < bb.max.getComponent(i) - 0.1);
      if (dans) res.push({ cle, decal: Math.round(decal * 100) / 100, prof: (pl.sens || 1) * decal });
    }
    return res;
  }
  // Différence booléenne : triangles des pièces qui percent, ramenés dans le repère d'une pièce de base (mm, centré, sans éclaté)
  empreinteDans(cle, clesCoupe) {
    const mesh = this.mesh?.[cle];
    if (!mesh) return null;
    const ms = [cle, ...clesCoupe].map((k) => this.mesh[k]).filter(Boolean), sv = ms.map((m) => m.position.clone());
    ms.forEach((m) => m.userData.base && m.position.copy(m.userData.base));
    this.meuble.updateMatrixWorld(true);
    const inv = mesh.matrixWorld.clone().invert(), tris = [];
    for (const k of clesCoupe) {
      const m = this.mesh[k]; if (!m?.geometry) continue;
      m.updateMatrixWorld(true);
      const M = inv.clone().multiply(m.matrixWorld), pos = m.geometry.attributes.position, idx = m.geometry.index, n = idx ? idx.count : pos.count;
      const v = (i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(M).toArray();
      for (let t = 0; t + 2 < n; t += 3) tris.push([0, 1, 2].map((j) => v(idx ? idx.getX(t + j) : t + j)));
    }
    ms.forEach((m, i) => m.position.copy(sv[i])); this.meuble.updateMatrixWorld(true);
    const g = mesh.geometry; g.computeBoundingBox();
    return { bb: [g.boundingBox.min.toArray(), g.boundingBox.max.toArray()], tris };
  }
  // Contours d'une esquisse dans le repère d'une pièce (mm, centré, sans éclaté) : pour la couper avec ce dessin
  contoursDansPiece(cle, ent) {
    const mesh = this.mesh?.[cle];
    if (!mesh) return null;
    const P = G2.plan3d(ent.plan || { type: 'sol', decal: 0 }), sv = mesh.position.clone();
    if (mesh.userData.base) mesh.position.copy(mesh.userData.base);
    this.meuble.updateMatrixWorld(true); mesh.updateMatrixWorld(true);
    const M = mesh.matrixWorld.clone().invert().multiply(this.meuble.matrixWorld);
    const loc = (q) => new THREE.Vector3(...q).applyMatrix4(M).toArray();
    const contours = G2.contoursPourExtrusion([ent]).map((c) => c.map((q) => loc(P.en3d(q))));
    const origine = loc(P.en3d(contours.length ? G2.contoursPourExtrusion([ent])[0][0] : [0, 0]));
    mesh.position.copy(sv); mesh.updateMatrixWorld(true);
    return { contours, origine };
  }
  surbrillanceEsquisse(id) {
    for (const o of this.surbEsq || []) { o.parent?.remove(o); }
    this.surbEsq = [];
    if (!this.outilZone) this.apercuZone(null);
    if (!id || !this.esquisse) return;
    const ent = this.entiteEsquisse?.(id), cs = ent ? G2.contoursFermes(ent) : [];
    if (cs.length) this.apercuZone({ plan: ent.plan || { type: 'sol', decal: 0 }, zone: { contours: cs } }, 'choix');
    this.matSurb ||= new THREE.LineBasicMaterial({ color: 0x1e88ff, depthTest: false, transparent: true });
    for (const l of [...this.esquisse.children]) {
      if (l.userData.esquisse !== id || !l.geometry || l.userData.texteMesh) continue;
      const o = new (l.isLineSegments ? THREE.LineSegments : l.isLineLoop ? THREE.LineLoop : THREE.Line)(l.geometry, this.matSurb);
      l.updateMatrixWorld(true); o.matrixAutoUpdate = false; o.matrix.copy(l.matrixWorld); o.renderOrder = 30;
      this.scene.add(o); this.surbEsq.push(o);
    }
  }
  // tout ce qui peut être pris sous le clic : surface entre les traits + formes entières (grand rectangle…)
  zonesSous(e, vue) {
    const out = [];
    for (const g of this.outilZone?.groupes || []) {
      const p = this.pointSurPlanEsq(e, vue, g.plan);
      if (p) out.push(...G2.candidatsSurface(g.ents || [], g.zones, p).map((c) => ({ ...c, plan: g.plan })));
    }
    // la plus petite surface d'abord (celle qu'on voit en orange au survol)
    const i = out.findIndex((c) => !c.type && c.zone === this.zoneSous(e, vue)?.zone);
    if (i > 0) out.unshift(...out.splice(i, 1));
    return out;
  }
  async choisirZone(e, vue) {
    const cs = this.zonesSous(e, vue);
    if (cs.length < 2) return cs[0] || this.zoneSous(e, vue);
    const i = await menuChoix(e.clientX, e.clientY, cs.map(G2.libelleSurface), (k) => this.apercuZone(k === null ? null : cs[k], 'choix'));
    return i === null ? null : cs[i];
  }
  apercuZone(z, couleur) {
    if (this.zoneMesh) { this.zoneMesh.parent?.remove(this.zoneMesh); this.zoneMesh.geometry.dispose(); this.zoneMesh = null; }
    if (!z) return;
    const [ext, ...trous] = z.zone.contours, forme = new THREE.Shape(ext.map(([x, y]) => new THREE.Vector2(x, y)));
    forme.holes = trous.map((h) => new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
    const geo = new THREE.ShapeGeometry(forme), pos = geo.attributes.position, pl = z.plan;
    const P3 = G2.plan3d(pl), dA = G2.decalAffichage(pl) + 0.5 * (pl.sens || 1);
    for (let i = 0; i < pos.count; i++) pos.setXYZ(i, ...P3.en3d([pos.getX(i), pos.getY(i)], dA));
    geo.computeBoundingSphere();
    this.zoneMat ||= new THREE.MeshBasicMaterial({ color: 0xe67e22, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthTest: false });
    this.zoneMatChoix ||= new THREE.MeshBasicMaterial({ color: 0x1e88ff, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthTest: false });
    this.zoneMesh = new THREE.Mesh(geo, couleur ? this.zoneMatChoix : this.zoneMat);
    this.zoneMesh.renderOrder = 20;
    this.meuble.add(this.zoneMesh);
  }
  // Point sur le plan de la vue (perpendiculaire à la caméra) passant par 'origine' (mm, repère meuble)
  pointPlanVue(e, vue, origine = [0, 0, 0]) {
    const r = vue.div.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), vue.camera);
    const n = new THREE.Vector3(); vue.camera.getWorldDirection(n);
    const o = this.meuble.localToWorld(new THREE.Vector3(...origine)), q = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, o), q)) return null;
    return this.meuble.worldToLocal(q).toArray();
  }
  // Point de mesure (mm) : accroché à moins de 12 px aux coins des pièces et aux points des esquisses, sinon la pièce, le sol ou le plan de la vue
  // Point précis pour Mesurer / Copier / Aligner : sommet ou milieu d'arête (≤ 10 px), sinon point le plus proche sur une arête
  // (≤ 8 px, calcul exact rayon / segment), sinon la face visée, sinon le sol ou le plan de la vue. Respecte la coupe.
  pointMesure(e, vue) {
    const r = vue.div.getBoundingClientRect(), v = new THREE.Vector3(), w = new THREE.Vector3();
    this.raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), vue.camera);
    const ray = this.raycaster.ray;
    const ecran = (p) => { const q = p.clone().project(vue.camera); return [r.left + ((q.x + 1) / 2) * r.width, r.top + ((1 - q.y) / 2) * r.height, q.z]; };
    const visible = (o) => { for (let x = o; x; x = x.parent) if (!x.visible) return false; return true; };
    let som = null, dS = 14, zS = 2, arete = null, dA = 10, genreS = 'coin'; // accroche magnétique : 14 px aux coins et milieux, 10 px aux arêtes
    const segs = [];
    for (const m of Object.values(this.mesh || {})) {
      if (!visible(m)) continue;
      const l = m.children.find((c) => c.userData.arete);
      if (!l) continue;
      l.updateMatrixWorld(true);
      const pos = l.geometry.attributes.position;
      for (let i = 0; i + 1 < pos.count; i += 2) segs.push([v.fromBufferAttribute(pos, i).applyMatrix4(l.matrixWorld).clone(), w.fromBufferAttribute(pos, i + 1).applyMatrix4(l.matrixWorld).clone(), 0]);
    }
    for (const l of this.esquisse?.visible ? this.esquisse.children : []) {
      if (l.isMesh || !l.geometry.attributes.position) continue;
      const pos = l.geometry.attributes.position, dy = (l.userData.dy || 0) * MM;
      for (let i = 0; i + 1 < pos.count; i++) segs.push([v.fromBufferAttribute(pos, i).applyMatrix4(l.matrixWorld).clone(), w.fromBufferAttribute(pos, i + 1).applyMatrix4(l.matrixWorld).clone(), dy]);
    }
    // milieux automatiques : centre de chaque pièce et de chacune de ses faces (pour centrer d'un clic)
    const ign = this.accrocheIgnore, boites = [], parMeuble = new Map();
    for (const [k, m] of Object.entries(this.mesh || {})) {
      const id = k.split('/')[0].split('.')[0];
      if (!visible(m) || ign?.has(id)) continue;
      const bb = new THREE.Box3().setFromObject(m); boites.push(bb);
      (parMeuble.get(id) || parMeuble.set(id, new THREE.Box3()).get(id)).union(bb);
    }
    // les pièces, puis le meuble entier
    for (const bb of [...boites, ...parMeuble.values()]) {
      const c = bb.getCenter(new THREE.Vector3());
      const cs = [[c, 'centre']];
      for (let i = 0; i < 3; i++) for (const t of [bb.min, bb.max]) { const q = c.clone(); q.setComponent(i, t.getComponent(i)); cs.push([q, 'centre face']); }
      // avec les repères affichés (Aligner) : les coins et milieux des boîtes aussi, là où on les voit
      if (this.accrochesObj?.length) {
        const a = bb.min, b = bb.max;
        for (let i = 0; i < 8; i++) cs.push([new THREE.Vector3(i & 1 ? b.x : a.x, i & 2 ? b.y : a.y, i & 4 ? b.z : a.z), 'coin']);
        for (const [x, y, z] of [[c.x, a.y, a.z], [c.x, b.y, a.z], [c.x, a.y, b.z], [c.x, b.y, b.z], [a.x, c.y, a.z], [b.x, c.y, a.z], [a.x, c.y, b.z], [b.x, c.y, b.z], [a.x, a.y, c.z], [b.x, a.y, c.z], [a.x, b.y, c.z], [b.x, b.y, c.z]]) cs.push([new THREE.Vector3(x, y, z), 'milieu']);
      }
      for (const [P, g] of cs) {
        if (!this.gardeCoupe(P)) continue;
        const s2 = ecran(P), d = Math.hypot(s2[0] - e.clientX, s2[1] - e.clientY) + 1.5;
        if (s2[2] <= 1 && d < dS) { dS = d; zS = s2[2]; som = P.clone(); genreS = g; }
      }
    }
    for (const [A, B, dy] of segs) {
      if (!this.gardeCoupe(A) && !this.gardeCoupe(B)) continue;
      for (const [P, genre] of [[A, 'coin'], [B, 'coin'], [A.clone().lerp(B, 0.5), 'milieu']]) {
        if (!this.gardeCoupe(P)) continue;
        const s2 = ecran(P), d = Math.hypot(s2[0] - e.clientX, s2[1] - e.clientY) + (genre === 'milieu' ? 1 : 0);
        // à l'écran, plusieurs sommets se superposent (vue de face…) : le plus proche de la caméra gagne
        if (s2[2] <= 1 && (d < dS - 0.5 || (som && Math.abs(d - dS) <= 0.5 && s2[2] < zS) || (!som && d < dS))) { dS = Math.min(d, dS); zS = s2[2]; som = P.clone().setY(P.y - dy); genreS = genre; }
      }
      if (som) continue;
      const a = ecran(A), b2 = ecran(B), dx = b2[0] - a[0], dyp = b2[1] - a[1], L = dx * dx + dyp * dyp;
      if (L < 1) continue;
      const k = Math.max(0, Math.min(1, ((e.clientX - a[0]) * dx + (e.clientY - a[1]) * dyp) / L)), d = Math.hypot(a[0] + k * dx - e.clientX, a[1] + k * dyp - e.clientY);
      if (d < dA) { const P = new THREE.Vector3(); ray.distanceSqToSegment(A, B, null, P); if (this.gardeCoupe(P)) { dA = d; arete = P.setY(P.y - dy); } }
    }
    const loc = (P) => this.meuble.worldToLocal(P.clone()).toArray().map((x) => Math.round(x * 100) / 100);
    if (som) return { p: loc(som), accroche: genreS };
    if (arete) return { p: loc(arete), accroche: 'arête' };
    const hits = this.raycaster.intersectObjects(Object.values(this.mesh || {}).filter(visible), false).filter((h) => this.gardeCoupe(h.point));
    if (hits[0]) return { p: loc(hits[0].point), accroche: 'face' };
    const s0 = vue.type !== 'face' && vue.type !== 'droite' && vue.type !== 'gauche' && vue.type !== 'arriere' ? this.pointSol(e, vue) : null;
    const q = s0 || this.pointPlanVue(e, vue);
    return q && { p: q };
  }
  // Points d'accroche affichés en permanence (Aligner…) : coins, milieux d'arêtes, centres des faces et des pièces, et du meuble entier
  afficherAccroches(on) {
    for (const o of this.accrochesObj || []) { o.parent?.remove(o); o.geometry.dispose(); }
    this.accrochesObj = [];
    if (!on) return;
    const ign = this.accrocheIgnore, visible = (o) => { for (let x = o; x; x = x.parent) if (!x.visible) return false; return true; };
    const boites = [], parMeuble = new Map();
    for (const [k, m] of Object.entries(this.mesh || {})) {
      const id = k.split('/')[0].split('.')[0];
      if (!visible(m) || ign?.has(id)) continue;
      const bb = new THREE.Box3().setFromObject(m); boites.push(bb);
      (parMeuble.get(id) || parMeuble.set(id, new THREE.Box3()).get(id)).union(bb);
    }
    const coins = [], milieux = [], centres = [];
    for (const bb of [...boites, ...parMeuble.values()]) {
      const a = bb.min, b = bb.max, c = bb.getCenter(new THREE.Vector3()), v = (x, y, z) => [x, y, z];
      for (let i = 0; i < 8; i++) coins.push(v(i & 1 ? b.x : a.x, i & 2 ? b.y : a.y, i & 4 ? b.z : a.z));
      for (const [x, y, z] of [[c.x, a.y, a.z], [c.x, b.y, a.z], [c.x, a.y, b.z], [c.x, b.y, b.z], [a.x, c.y, a.z], [b.x, c.y, a.z], [a.x, c.y, b.z], [b.x, c.y, b.z], [a.x, a.y, c.z], [b.x, a.y, c.z], [a.x, b.y, c.z], [b.x, b.y, c.z]]) milieux.push(v(x, y, z));
      centres.push(v(c.x, c.y, c.z));
      for (let i = 0; i < 3; i++) for (const t of [a, b]) { const q = c.clone(); q.setComponent(i, t.getComponent(i)); centres.push(v(q.x, q.y, q.z)); }
    }
    for (const [pts, couleur, taille] of [[coins, 0x333333, 6], [milieux, 0xe67e22, 7], [centres, 0x1e88ff, 8]]) {
      if (!pts.length) continue;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
      const o = new THREE.Points(g, new THREE.PointsMaterial({ color: couleur, size: taille, sizeAttenuation: false, depthTest: false, transparent: true, opacity: 0.9 }));
      o.renderOrder = 21; this.scene.add(o); this.accrochesObj.push(o);
    }
  }
  // étiquette à côté du curseur : Coin, Milieu, Centre face…
  etiquetteAccroche(e, genre) {
    let d = this.etiqAcc;
    if (!genre || !e) { if (d) d.hidden = true; return; }
    if (!d) { d = this.etiqAcc = document.createElement('div'); d.className = 'etiq-gumball'; document.body.appendChild(d); }
    d.hidden = false; d.textContent = { coin: 'Coin', milieu: 'Milieu', 'arête': 'Sur l’arête', face: 'Sur la face', centre: 'Centre', 'centre face': 'Centre de la face' }[genre] || genre;
    Object.assign(d.style, { left: e.clientX + 16 + 'px', top: e.clientY + 14 + 'px' });
  }
  // repère d'accroche bien visible : carré (coin), triangle (milieu), rond (arête), croix (face)
  marqueurAccroche(p, genre) {
    if (!this.marqueur) {
      const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
      this.marqueurCanvas = c;
      this.marqueur = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, sizeAttenuation: false }));
      this.marqueur.scale.set(0.05, 0.05, 1); this.marqueur.renderOrder = 22;
    }
    if (this.marqueur.parent !== this.meuble) this.meuble.add(this.marqueur);
    if (!p || !genre) { this.marqueur.visible = false; return; }
    if (this.marqueur.userData.genre !== genre) {
      const x = this.marqueurCanvas.getContext('2d');
      x.clearRect(0, 0, 64, 64); x.lineWidth = 6; x.strokeStyle = '#e67e22'; x.fillStyle = 'rgba(230,126,34,.25)';
      x.beginPath();
      if (genre === 'coin') x.rect(14, 14, 36, 36);
      else if (genre === 'milieu') { x.moveTo(32, 10); x.lineTo(54, 50); x.lineTo(10, 50); x.closePath(); }
      else if (genre === 'arête') x.arc(32, 32, 18, 0, Math.PI * 2);
      else if (genre === 'centre' || genre === 'centre face') { x.arc(32, 32, 20, 0, Math.PI * 2); x.moveTo(32, 4); x.lineTo(32, 60); x.moveTo(4, 32); x.lineTo(60, 32); }
      else { x.moveTo(14, 14); x.lineTo(50, 50); x.moveTo(50, 14); x.lineTo(14, 50); }
      x.fill(); x.stroke();
      this.marqueur.material.map.needsUpdate = true; this.marqueur.userData.genre = genre;
    }
    this.marqueur.position.set(...p); this.marqueur.visible = true;
  }
  // Cotes relevées avec Mesurer : un trait orange, deux petits repères et la valeur, visibles dans toutes les vues
  setMesures(liste = []) {
    if (!this.mesures) { this.mesures = new THREE.Group(); this.mesures.renderOrder = 9; }
    if (this.mesures.parent !== this.meuble) this.meuble.add(this.mesures);
    for (const o of [...this.mesures.children]) { this.mesures.remove(o); o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }
    // cote fine, façon plan : trait, petits repères aux bouts, valeur sans bulle
    const mat = new THREE.LineBasicMaterial({ color: 0xb5521b, depthTest: false });
    for (const { a, b } of liste) {
      const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = A.distanceTo(B);
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([A, B]), mat); l.renderOrder = 9; this.mesures.add(l);
      const pts = new THREE.Points(new THREE.BufferGeometry().setFromPoints([A, B]), new THREE.PointsMaterial({ color: 0xb5521b, size: 5, sizeAttenuation: false, depthTest: false }));
      pts.renderOrder = 9; this.mesures.add(pts);
      const t = String(Math.round(d * 10) / 10).replace('.', ',');
      const c = Object.assign(document.createElement('canvas'), { width: 256, height: 64 }), x = c.getContext('2d');
      x.font = '500 30px Inter, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.lineWidth = 6; x.strokeStyle = 'rgba(255,255,255,.95)'; x.strokeText(t, 128, 32);
      x.fillStyle = '#8a3c12'; x.fillText(t, 128, 32);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, sizeAttenuation: false }));
      sp.scale.set(0.1, 0.025, 1); sp.position.copy(A).lerp(B, 0.5); sp.renderOrder = 10; sp.userData.mesure = t + ' mm';
      this.mesures.add(sp);
    }
  }
  apercuMesure(a, b) {
    if (this.traceMesure) { this.meuble.remove(this.traceMesure); this.traceMesure.geometry.dispose(); this.traceMesure = null; }
    if (!a || !b) return;
    this.traceMesure = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...b)]), new THREE.LineBasicMaterial({ color: 0xd2691e, depthTest: false }));
    this.traceMesure.renderOrder = 9;
    this.meuble.add(this.traceMesure);
  }
  // Glisser une esquisse sélectionnée dans une vue orthogonale (face, côté : la monter / descendre ; dessus : la déplacer au sol)
  debutGlisserEsquisse(e, vue) {
    if (vue.type === 'perspective' || !this.selEsquisse?.length || this.outilActif?.() || e.shiftKey || e.ctrlKey || !this.onGlisserEsquisse) return false;
    const es = this.esquisse?.visible ? this.esquisseSous(e, vue, 8, true) : {};
    if (!es.trait || !this.selEsquisse.includes(es.trait)) return false;
    const a = this.pointPlanVue(e, vue);
    if (!a) return false;
    const ids = [...this.selEsquisse];
    let d = [0, 0, 0], bouge = false;
    const mv = (ev) => { const b = this.pointPlanVue(ev, vue); if (!b) return; d = b.map((x, i) => x - a[i]); if (!bouge && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return; bouge = true; this.onGlisserEsquisse(ids, d, false); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); this.glisseEsq = false; if (bouge) this.onGlisserEsquisse(ids, d, true); else this.clic(e, vue); };
    this.glisseEsq = true;
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    return true;
  }
  // Aperçu d'un tracé au sol pendant un outil de la 3D (points [x, z] en mm)
  apercuSol(pts) {
    if (this.traceSol) { this.meuble.remove(this.traceSol); this.traceSol.geometry.dispose(); this.traceSol = null; }
    if (!pts?.length) return;
    this.traceSol = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(([x, z]) => new THREE.Vector3(x, 2, z))), MAT_ESQ_SEL);
    this.traceSol.renderOrder = 7;
    this.meuble.add(this.traceSol);
  }
  // Export STL binaire (impression 3D, Cura) : pièces visibles, en mm, Z vers le haut ; ids = meubles à garder (null = tout)
  exporterSTL(ids = null, echelle = 1) {
    this.scene.updateMatrixWorld(true);
    const tris = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const versCura = (v) => [v.x * 1000 * echelle, -v.z * 1000 * echelle, v.y * 1000 * echelle];
    for (const m of Object.values(this.mesh || {})) {
      if (!m.visible || !m.parent?.visible) continue;
      if (ids && !ids.includes(String(m.userData.moduleId).split('.')[0])) continue;
      const g = m.geometry, pos = g.attributes.position, idx = g.index;
      const n = idx ? idx.count : pos.count;
      for (let i = 0; i < n; i += 3) {
        const [i0, i1, i2] = idx ? [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)] : [i, i + 1, i + 2];
        a.fromBufferAttribute(pos, i0).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(pos, i1).applyMatrix4(m.matrixWorld); c.fromBufferAttribute(pos, i2).applyMatrix4(m.matrixWorld);
        tris.push([versCura(a), versCura(b), versCura(c)]);
      }
    }
    const buf = new ArrayBuffer(84 + tris.length * 50), dv = new DataView(buf);
    const entete = 'Atelier parametrique - STL en mm';
    for (let i = 0; i < entete.length; i++) dv.setUint8(i, entete.charCodeAt(i));
    dv.setUint32(80, tris.length, true);
    let o = 84;
    for (const [p, q, r] of tris) {
      const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], w = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
      const nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...nn) || 1;
      for (const x of [nn[0] / l, nn[1] / l, nn[2] / l, ...p, ...q, ...r]) { dv.setFloat32(o, x, true); o += 4; }
      dv.setUint16(o, 0, true); o += 2;
    }
    return { buffer: buf, triangles: tris.length };
  }
  boiteEsquisse(ids) {
    const b = new THREE.Box3();
    for (const l of this.esquisse?.children || []) if (ids.includes(l.userData.esquisse)) { l.geometry.computeBoundingBox(); b.union(l.geometry.boundingBox); }
    return b.isEmpty() ? null : { x0: b.min.x, x1: b.max.x, y0: 0, y1: 400, z0: b.min.z, z1: b.max.z };
  }

  // ---------- Fenêtre de sélection (comme Rhino) : vers la droite = meubles entièrement dedans, vers la gauche = tout ce qu'elle touche
  debutFenetre(e, vue) {
    if (this.fenetre || this.gizmo.dragging) return;
    const x0 = e.clientX, y0 = e.clientY;
    const cadre = document.createElement('div');
    cadre.className = 'fenetre-sel';
    this.fenetre = { x0, y0 };
    const actif = (ev) => !this.gizmo.dragging && !this.enDeplacement && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 4;
    const bouger = (ev) => {
      if (!actif(ev)) { cadre.remove(); return; }
      if (!cadre.isConnected) document.body.appendChild(cadre);
      cadre.classList.toggle('croisee', ev.clientX < x0);
      Object.assign(cadre.style, { left: Math.min(x0, ev.clientX) + 'px', top: Math.min(y0, ev.clientY) + 'px', width: Math.abs(ev.clientX - x0) + 'px', height: Math.abs(ev.clientY - y0) + 'px' });
    };
    const finir = (ev) => {
      window.removeEventListener('pointermove', bouger, true);
      window.removeEventListener('pointerup', finir, true);
      window.removeEventListener('pointercancel', finir, true);
      cadre.remove();
      this.fenetre = null;
      if (ev.type === 'pointerup' && actif(ev)) this.onFenetre(this.modulesDansFenetre(vue, x0, y0, ev.clientX, ev.clientY), ev, this.esquissesDansFenetre(vue, x0, y0, ev.clientX, ev.clientY));
    };
    window.addEventListener('pointermove', bouger, true);
    window.addEventListener('pointerup', finir, true);
    window.addEventListener('pointercancel', finir, true);
  }
  modulesDansFenetre(vue, xa, ya, xb, yb) {
    const r = vue.div.getBoundingClientRect(), croisee = xb < xa;
    const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb), y0 = Math.min(ya, yb), y1 = Math.max(ya, yb);
    const dans = ([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
    const coins = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], bords = coins.map((c, i) => [c, coins[(i + 1) % 4]]);
    this.scene.updateMatrixWorld(true);
    vue.camera.updateMatrixWorld();
    const res = [];
    for (const [id, g] of Object.entries(this.groupes || {})) {
      if (this.modulesVerrou?.has(id)) continue;
      const contours = [];
      for (const m of Object.values(this.mesh || {})) {
        if (m.userData.moduleId !== id || !m.visible) continue;
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        const { min, max } = m.geometry.boundingBox, pts = [];
        for (let i = 0; i < 8; i++) {
          const p = new THREE.Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(m.matrixWorld).project(vue.camera);
          pts.push([r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height]);
        }
        contours.push(enveloppe(pts));
      }
      if (!contours.length) continue;
      const touche = (c) => c.some(dans) || coins.some((q) => G2.dedans(q, c)) || c.some((p, i) => bords.some((b) => G2.intersectionSegments([p, c[(i + 1) % c.length]], b)));
      if (croisee ? contours.some(touche) : contours.every((c) => c.every(dans))) res.push(id);
    }
    return res;
  }

  // ---------- Poussé-tiré : on tire une face extérieure du meuble, la cote correspondante suit
  debutPousser(e, vue) {
    const hit = this.viser(e, vue);
    if (!hit) return;
    const mid = hit.object.userData.moduleId, g = this.groupes[mid];
    const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    const ax = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
    const i = ax.indexOf(Math.max(...ax));
    const signe = Math.sign(n.getComponent(i));
    const boite = new THREE.Box3().setFromObject(g);
    const bord = signe > 0 ? boite.max.getComponent(i) : boite.min.getComponent(i);
    if (Math.abs(hit.point.getComponent(i) - bord) > 0.03) return; // face intérieure : ignorée
    const axe = new THREE.Vector3().setComponent(i, signe);
    const p0 = hit.point.clone(), p1 = hit.point.clone().addScaledVector(axe, 0.1);
    const ecran = (p) => { const q = p.clone().project(vue.camera); return new THREE.Vector2(q.x * vue.rect.w / 2, -q.y * vue.rect.h / 2); };
    const dirEcran = ecran(p1).sub(ecran(p0)); // pixels pour 100 mm
    if (dirEcran.length() < 2) return;
    this.poussee = { mid, axe: 'xyz'[i], signe, x0: e.clientX, y0: e.clientY, dirEcran, delta: 0 };
    for (const v of this.vues) v.controls.enabled = false;
    e.stopPropagation();
  }
  bougerPousser(e) {
    const p = this.poussee;
    const d = new THREE.Vector2(e.clientX - p.x0, e.clientY - p.y0);
    const mm = Math.round((d.dot(p.dirEcran) / p.dirEcran.lengthSq()) * 100 / 5) * 5;
    if (mm === p.delta) return;
    p.delta = mm;
    this.onPousser(p.mid, p.axe, p.signe, mm, false);
  }
  finPousser() {
    const p = this.poussee;
    this.poussee = null;
    for (const v of this.vues) v.controls.enabled = true;
    this.onPousser(p.mid, p.axe, p.signe, p.delta, true);
  }

  selectionner(sel) {
    this.sel = sel;
    for (const [cle, m] of Object.entries(this.mesh || {})) {
      const on = sel.pieceId && cle === sel.moduleId + '/' + sel.pieceId;
      const mat = m.material;
      if (mat === MAT_INVISIBLE) { m.children.forEach((c) => !c.userData.surligne && (c.material = on ? MAT_ARETE_SEL : m.userData.coulArete ? matLigne(m.userData.coulArete) : MAT_ARETE)); continue; }
      if (mat.userData.partage) {
        // matériau partagé (mode ombré) : on donne à la pièce sélectionnée sa propre copie teintée
        if (on) { m.material = mat.clone(); m.material.userData = { copie: true }; m.material.color.set(0xe8894a); }
        continue;
      }
      if (mat.userData.copie && !on) { m.material = matOmbre(m.userData.materiau, m.userData.coulCalque); continue; }
      if (!mat.userData.couleur) mat.userData.couleur = mat.color.clone();
      if (on) mat.color.set(0xe8894a); else mat.color.copy(mat.userData.couleur);
      if (mat.emissive) { mat.emissive.set(on ? 0xb5652d : 0x000000); mat.emissiveIntensity = on ? 0.25 : 0; }
    }
    const g = sel.moduleId && this.groupes?.[sel.moduleId];
    if (g && this.modeDeplacement) this.gizmo.attach(g); else { this.gizmo.detach(); this.majGizmoEsquisse(); }
    this.majCadre();
  }

  setDeplacement(v) { this.modeDeplacement = v; this.selectionner(this.sel); }
  // angles (degrés) d'un groupe de meuble, ordre YXZ : [autour de X, autour de la verticale, autour de Z]
  anglesDe(o) { const e = new THREE.Euler().setFromQuaternion(o.quaternion, 'YXZ'), r = (a) => Math.round(((a * 180) / Math.PI) * 100) / 100; return [r(e.x), r(e.y), r(e.z)]; }
  // tourne des meubles autour d'un point et d'un axe (0 x, 1 vertical, 2 profondeur) : nouvelles positions et angles
  tournerAutour(mods, pivot, axe, deg) {
    const ax = new THREE.Vector3(); ax.setComponent(axe, 1);
    const q = new THREE.Quaternion().setFromAxisAngle(ax, (deg * Math.PI) / 180), P = new THREE.Vector3(...pivot), r = (a) => Math.round(((a * 180) / Math.PI) * 100) / 100;
    return mods.map((m) => {
      const p = new THREE.Vector3(...m.position).sub(P).applyQuaternion(q).add(P);
      const qm = new THREE.Quaternion().setFromEuler(new THREE.Euler(((m.rotX || 0) * Math.PI) / 180, ((m.rotation || 0) * Math.PI) / 180, ((m.rotZ || 0) * Math.PI) / 180, 'YXZ'));
      const e = new THREE.Euler().setFromQuaternion(q.clone().multiply(qm), 'YXZ');
      return { position: p.toArray().map((v) => Math.round(v * 100) / 100), rotX: r(e.x), rotation: (((r(e.y) % 360) + 360) % 360), rotZ: r(e.z) };
    });
  }
  setModeGizmo(mode) {
    this.gizmo.setMode(mode);
    const r = mode === 'rotate';
    this.gizmo.showX = true; this.gizmo.showZ = true; this.gizmo.showY = true;
    this.gizmo.space = 'world';
    this.gizmo.setRotationSnap(((this.pasRotation || 15) * Math.PI) / 180);
    this.gizmo.setSize(r ? 1.1 : 0.8);
  }
  // Navigation : « rhino » = clic droit pour tourner (Maj + clic droit : panoramique), clic gauche réservé à la sélection
  setNavigation(style) {
    this.navigation = style;
    for (const v of this.vues) {
      if (v.type === 'perspective') v.controls.mouseButtons = style === 'rhino'
        ? { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE }
        : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    }
  }

  // Sélection : seulement les contours (arêtes) des pièces des meubles choisis, en trait orange épais, comme Rhino. Pas de boîte englobante.
  majCadre() {
    const g = this.sel.moduleId && this.groupes?.[this.sel.moduleId];
    if (g) { this.scene.updateMatrixWorld(true); this.cadreSel.box.setFromObject(g).expandByScalar(0.004); }
    this.cadreSel.visible = false; this.cadresMulti.visible = false;
    for (const o of this.surlignes || []) { o.parent?.remove(o); o.geometry.dispose(); }
    this.surlignes = [];
    if (this.hd) return;
    const ids = new Set([this.sel.moduleId, ...(this.sel.multi || [])].filter(Boolean)), cles = this.surlignerCles;
    if (!ids.size && !cles?.size) return;
    this.matSurligne ||= new LineMaterial({ color: 0xe8894a, linewidth: 2.5, transparent: true, depthTest: true });
    this.matSurligne.resolution.set(this.conteneur.clientWidth, this.conteneur.clientHeight);
    for (const m of Object.values(this.mesh || {})) {
      if (cles ? !(cles.has(m.userData.moduleId) || cles.has(m.userData.moduleId + '/' + m.userData.pieceId)) : !ids.has(m.userData.moduleId)) continue;
      const a = m.children.find((c) => c.userData.arete);
      if (!a) continue;
      const l = new LineSegments2(new LineSegmentsGeometry().setPositions(a.geometry.attributes.position.array), this.matSurligne);
      l.userData.surligne = true; l.renderOrder = 6;
      m.add(l); this.surlignes.push(l);
    }
  }


  // ---------- Ambiances de rendu : pièce (sol, murs, plinthe), lumières, fond
  // thème de l'interface : sombre (anthracite) ou clair ; fond des vues, sol, arêtes et filaire suivent
  setTheme(sombre) {
    this.sombre = !!sombre;
    const encre = this.sombre ? 0xcfcac2 : 0x2a2826;
    MAT_FIL_Q.color.set(encre); MAT_GHOST_Q.color.set(this.sombre ? 0xb8b2a8 : 0x9a9184);
    if (this.groupes) this.appliquer();
    this.setAmbiance(this.ambiance || 'studio');
  }
  setAmbiance(nom, boite) {
    this.ambiance = nom;
    this.boiteAmb = boite || this.boiteAmb;
    for (const o of [...this.decor.children]) { this.decor.remove(o); o.traverse((c) => { c.geometry?.dispose(); }); }
    const b = this.boiteAmb || { x0: -300, x1: 300, y1: 800, z0: 0, z1: 600 };
    const cx = ((b.x0 + b.x1) / 2) * MM, w = (b.x1 - b.x0) * MM;
    const A = {
      studio:   { fond: this.sombre ? 0x2a2c30 : 0xe4e1dc, env: 0.9, soleil: [0xfff4e8, 1.6, [1.6, 3, 2.6]], expo: 0.95, piece: false },
      jour:     { fond: 0xdfe6ec, env: 0.75, soleil: [0xfff1dc, 2.6, [2.5, 2.6, 3.2]], expo: 1.0, piece: true, mur: 0xeeebe4, solMat: 'chene', fenetre: true },
      soiree:   { fond: 0x2a2724, env: 0.18, soleil: [0xffc48a, 0.35, [1.2, 2.2, 2.5]], expo: 1.1, piece: true, mur: 0xd8cfc2, solMat: 'noyer', spots: true },
      showroom: { fond: 0x1c1c1e, env: 0.35, soleil: [0xffffff, 1.2, [0.4, 3.2, 2.2]], expo: 1.0, piece: false, showroom: true, spots: true },
    }[nom] || {};
    this.scene.background = new THREE.Color(A.fond);
    this.scene.fog = new THREE.Fog(A.fond, 9, 26);
    this.scene.environmentIntensity = A.env;
    this.renderer.toneMappingExposure = A.expo;
    this.soleil.color.set(A.soleil[0]); this.soleil.intensity = A.soleil[1]; this.soleil.position.set(cx + A.soleil[2][0], A.soleil[2][1], A.soleil[2][2]);
    this.soleil.target.position.set(cx, 0.5, 0.3);
    this.sol.material.color.set(A.showroom ? 0x2b2b2e : nom === 'soiree' ? 0x5a4a3c : this.sombre ? 0x34363b : 0xf2eee8);
    this.sol.visible = !A.piece;
    if (A.piece) {
      // sol parquet, mur du fond (z = 0) et mur de gauche, plinthe
      const tex = materiauPanneau(A.solMat === 'noyer' ? 'agglo-noyer' : 'agglo-chene').map.clone();
      tex.needsUpdate = true; tex.repeat.set(6, 6); tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      const L = Math.max(4, w + 3);
      const parquet = new THREE.Mesh(new THREE.PlaneGeometry(L, 4), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
      parquet.rotation.x = -Math.PI / 2; parquet.position.set(cx, 0, 2); parquet.receiveShadow = true;
      const matMur = new THREE.MeshStandardMaterial({ color: A.mur, roughness: 0.92 });
      const mur = new THREE.Mesh(new THREE.PlaneGeometry(L, 2.7), matMur);
      mur.position.set(cx, 1.35, 0); mur.receiveShadow = true;
      const murG = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.7), matMur);
      murG.rotation.y = Math.PI / 2; murG.position.set(b.x0 * MM - 0.6, 1.35, 2); murG.receiveShadow = true;
      const plinthe = new THREE.Mesh(new THREE.BoxGeometry(L, 0.08, 0.015), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }));
      plinthe.position.set(cx, 0.04, 0.008);
      this.decor.add(parquet, mur, murG, plinthe);
      if (A.fenetre) {
        // découpe lumineuse de fenêtre sur le mur de gauche
        const fen = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.3), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        fen.rotation.y = Math.PI / 2; fen.position.set(b.x0 * MM - 0.595, 1.45, 1.6);
        this.decor.add(fen);
      }
    }
    if (A.spots) {
      // spots encastrés au-dessus des meubles et ruban LED sous les meubles hauts
      const n = Math.max(2, Math.round(w / 0.8));
      for (let i = 0; i < n; i++) {
        const sp = new THREE.SpotLight(0xffd8a8, nom === 'showroom' ? 14 : 6, 5, Math.PI / 4, 0.85, 1.5);
        const x = b.x0 * MM + ((i + 0.5) * w) / n;
        sp.position.set(x, Math.max(2.5, b.y1 * MM + 0.3), 1.3);
        sp.target.position.set(x, 0, 0.35);
        this.decor.add(sp, sp.target);
      }
    }
    if (this.soleil.shadow.map) { this.soleil.shadow.map.dispose(); this.soleil.shadow.map = null; }
  }

  // Points de vue prédéfinis
  pointDeVue(nom, b) {
    if (!b) return;
    const c = new THREE.Vector3((b.x0 + b.x1) / 2, b.y1 / 2, (b.z0 + b.z1) / 2).multiplyScalar(MM);
    const d = Math.max(b.x1 - b.x0, b.y1, b.z1 - b.z0) * MM * 2.9;
    const dir = { face: [0, 0.12, 1], troisquarts: [0.55, 0.38, 0.75], plongee: [0.25, 1.1, 0.7], gauche: [-0.8, 0.3, 0.6] }[nom] || [0.55, 0.38, 0.75];
    this.controls.target.copy(c);
    this.camera.position.copy(c).add(new THREE.Vector3(...dir).normalize().multiplyScalar(d));
    this.camera.updateProjectionMatrix();
  }

  async basculerHD() {
    this.hd = !this.hd;
    if (this.hd && !this.composer) {
      const w = this.conteneur.clientWidth, h = this.conteneur.clientHeight;
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      const ao = new GTAOPass(this.scene, this.camera, w, h);
      ao.updateGtaoMaterial({ radius: 0.12, distanceFallOff: 1, thickness: 1, scale: 1.3 });
      ao.blendIntensity = 0.9;
      this.composer.addPass(ao);
      this.composer.addPass(new OutputPass());
      this.composer.setSize(w, h);
    }
    this.renderer.shadowMap.type = THREE.VSMShadowMap;
    this.soleil.shadow.mapSize.set(this.hd ? 4096 : 2048, this.hd ? 4096 : 2048);
    if (this.soleil.shadow.map) { this.soleil.shadow.map.dispose(); this.soleil.shadow.map = null; }
    this.majCadre();
    return this.hd;
  }

  boucle() {
    const H = this.conteneur.clientHeight;
    const persp = this.vues.find((v) => v.type === 'perspective');
    const seule = this.disposition !== '4' ? this.vues[this.disposition] : null;
    if (this.hd && seule && seule.type === 'perspective') {
      this.controls.update();
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, this.conteneur.clientWidth, H);
      const gv = this.gizmo.getHelper().visible;
      this.gizmo.getHelper().visible = false;
      const sv = this.sol.visible, dv = this.decor.visible;
      if (this.camera.position.y < 0.002) { this.sol.visible = false; this.decor.visible = false; }
      this.composer.render();
      this.sol.visible = sv; this.decor.visible = dv;
      this.gizmo.getHelper().visible = gv;
    } else {
      this.renderer.setScissorTest(true);
      for (const v of this.vues) {
        const r = v.rect;
        if (!r || !r.w) continue;
        v.controls.update();
        if (v.type !== 'perspective' && v.camera.zoom !== v.zoomVu) { v.zoomVu = v.camera.zoom; }
        this.renderer.setViewport(r.x, H - r.y - r.h, r.w, r.h);
        this.renderer.setScissor(r.x, H - r.y - r.h, r.w, r.h);
        const solVisible = this.sol.visible, decorVisible = this.decor.visible;
        // vues techniques : pas de sol ni d'ombre portée ; caméra sous le sol : on voit le dessous de la pièce
        if (v.type !== 'perspective' || v.camera.position.y < 0.002 || this.coupe) { this.sol.visible = false; this.decor.visible = false; }
        this.renderer.render(this.scene, v.camera);
        this.sol.visible = solVisible; this.decor.visible = decorVisible;
      }
      this.renderer.setScissorTest(false);
    }
    if (persp?.rect?.w) { this.labels.domElement.style.display = this.cotes.visible ? '' : 'none'; this.labels.render(this.scene, this.camera); }
    else this.labels.domElement.style.display = 'none';
  }

  // Perspective cadrée sur les meubles demandés (tous si rien), sur fond blanc : pour les plans
  captureCadree(ids = null, eclate = 0) {
    const etat = { pos: this.camera.position.clone(), quat: this.camera.quaternion.clone(), fond: this.scene.background, fog: this.scene.fog, sol: this.sol.visible, decor: this.decor.visible, aspect: this.camera.aspect };
    const cache = Object.entries(this.groupes || {}).filter(([id, g]) => g.visible && ids && !ids.includes(id)).map(([, g]) => g);
    cache.forEach((g) => (g.visible = false));
    // la perspective du plan : meubles assemblés (pas éclatés), sans les esquisses
    // (sauf plan d'éclaté : eclate = niveau voulu)
    const ecl = this.eclate, esqV = this.esquisse?.visible, seul = this.eclateSeul;
    if (ecl !== eclate) { this.eclate = eclate; this.eclateSeul = false; this.appliquer(); }
    // ni esquisses ni croquis 3D : seulement les meubles affichés
    const crqV = this.groupeCroquis?.visible;
    if (this.esquisse) this.esquisse.visible = false;
    if (this.groupeCroquis) this.groupeCroquis.visible = false;
    const remettre = () => { if (this.esquisse) this.esquisse.visible = esqV; if (this.groupeCroquis) this.groupeCroquis.visible = crqV; if (ecl !== eclate) { this.eclate = ecl; this.eclateSeul = seul; this.appliquer(); } };
    const b = new THREE.Box3();
    this.scene.updateMatrixWorld(true);
    for (const [id, g] of Object.entries(this.groupes || {})) if (!ids || ids.includes(id)) for (const m of g.children) if (m.visible) b.expandByObject(m);
    if (b.isEmpty()) { cache.forEach((g) => (g.visible = true)); remettre(); return null; }
    this.scene.background = new THREE.Color(0xffffff); this.scene.fog = null; this.sol.visible = false; this.decor.visible = false;
    const c = b.getCenter(new THREE.Vector3()), dir = new THREE.Vector3(0.75, 0.42, 1).normalize();
    this.camera.position.copy(c).addScaledVector(dir, 10);
    this.camera.lookAt(c);
    this.camera.updateMatrixWorld();
    // recule juste assez pour que les 8 coins tiennent dans l'image
    const inv = this.camera.quaternion.clone().invert();
    const coins = Array.from({ length: 8 }, (_, i) => new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).sub(c).applyQuaternion(inv));
    // l'image prend les proportions du meuble : pas de blanc inutile sur la feuille
    const ratio = Math.max(0.5, Math.min(2.4, Math.max(...coins.map((p) => Math.abs(p.x))) / Math.max(...coins.map((p) => Math.abs(p.y)))));
    const largeur = Math.round(1200 * Math.sqrt(ratio)), hauteur = Math.round(1200 / Math.sqrt(ratio));
    const tv = Math.tan((this.camera.fov * Math.PI) / 360) * 0.93, th = tv * ratio;
    let d = 0;
    for (const p of coins) {
      d = Math.max(d, Math.abs(p.x) / th + p.z, Math.abs(p.y) / tv + p.z);
    }
    this.camera.position.copy(c).addScaledVector(dir, d);
    this.camera.updateMatrixWorld();
    const url = this.capture(largeur, hauteur);
    this.camera.position.copy(etat.pos); this.camera.quaternion.copy(etat.quat); this.camera.updateMatrixWorld();
    this.scene.background = etat.fond; this.scene.fog = etat.fog; this.sol.visible = etat.sol; this.decor.visible = etat.decor;
    cache.forEach((g) => (g.visible = true)); remettre();
    return { url, ratio };
  }

  capture(largeur = 1400, hauteur = 900) {
    // Image propre (sans cotes, sans sélection) pour les plans.
    const multi = this.cadresMulti.visible; this.cadresMulti.visible = false; (this.surlignes || []).forEach((l) => (l.visible = false));
    const etat = { c: this.cotes.visible, s: this.cadreSel.visible, g: this.gizmo.getHelper().visible };
    this.cotes.visible = false; this.cadreSel.visible = false; this.gizmo.getHelper().visible = false;
    const taille = new THREE.Vector2();
    this.renderer.getSize(taille);
    const aspect = this.camera.aspect;
    this.renderer.setSize(largeur, hauteur, false);
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, largeur, hauteur);
    this.camera.aspect = largeur / hauteur; this.camera.updateProjectionMatrix();
    if (this.hd && this.composer) { this.composer.setSize(largeur, hauteur); this.composer.render(); } else this.renderer.render(this.scene, this.camera);
    const url = this.renderer.domElement.toDataURL('image/png');
    this.renderer.setSize(taille.x, taille.y, false);
    this.camera.aspect = aspect; this.camera.updateProjectionMatrix();
    if (this.composer) this.composer.setSize(taille.x, taille.y);
    this.redimensionner();
    this.cadresMulti.visible = multi; (this.surlignes || []).forEach((l) => (l.visible = true));
    this.cotes.visible = etat.c; this.cadreSel.visible = etat.s; this.gizmo.getHelper().visible = etat.g;
    return url;
  }
}
