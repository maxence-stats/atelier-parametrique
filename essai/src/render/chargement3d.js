// Vue 3D interactive d'un véhicule chargé : meubles en volume, palettes, passages de roues.
// Clic sur un colis = sélection ; glisser = déplacer au sol (pas de 10 mm) ; curseur d'étapes = ordre de chargement.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const K = 0.001;
const TEINTES3D = [0xf3d9c4, 0xd8e4cf, 0xd6dde9, 0xefe0b6, 0xe6d1e3, 0xcfe3e0, 0xf0cfcf, 0xdcd6cc];

function etiquette(texte) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 96;
  const x = c.getContext('2d');
  x.fillStyle = 'rgba(36,34,31,.85)'; x.beginPath(); x.roundRect(8, 8, 240, 80, 16); x.fill();
  x.fillStyle = '#fff'; x.font = 'bold 48px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(texte, 128, 50);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
  s.scale.set(0.36, 0.135, 1);
  s.renderOrder = 10;
  return s;
}

export class VueCamion {
  constructor(conteneur) {
    this.conteneur = conteneur;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    conteneur.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xeeebe6);
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.05, 60);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb8b2a8, 1.6));
    const sol = new THREE.DirectionalLight(0xffffff, 1.4);
    sol.position.set(-2, 5, 3); sol.castShadow = true;
    Object.assign(sol.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
    sol.shadow.mapSize.set(1024, 1024);
    this.scene.add(sol);
    this.groupe = new THREE.Group();
    this.scene.add(this.groupe);
    this.ray = new THREE.Raycaster();
    this.plan = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.onDeplacer = () => {};
    this.onSelection = () => {};
    this.etape = Infinity;
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', (e) => this.appui(e));
    el.addEventListener('pointermove', (e) => this.bouge(e));
    window.addEventListener('pointerup', () => this.relache());
    new ResizeObserver(() => this.taille()).observe(conteneur);
    this.taille();
    this.renderer.setAnimationLoop(() => { this.controls.update(); this.renderer.render(this.scene, this.camera); });
  }

  taille() {
    const w = this.conteneur.clientWidth, h = this.conteneur.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  construire(ch, camion) {
    for (const o of [...this.groupe.children]) { this.groupe.remove(o); o.traverse((c) => { c.geometry?.dispose(); }); }
    this.camion = camion; this.ch = ch;
    const L = camion.L * K, l = camion.l * K, H = camion.H * K;
    // plancher, parois translucides, arêtes, cabine
    const plancher = new THREE.Mesh(new THREE.BoxGeometry(L, 0.02, l), new THREE.MeshStandardMaterial({ color: 0x8e8a84, roughness: 0.9 }));
    plancher.position.set(L / 2, -0.01, l / 2); plancher.receiveShadow = true;
    const caisse = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(L, H, l)), new THREE.LineBasicMaterial({ color: 0x24221f }));
    caisse.position.set(L / 2, H / 2, l / 2);
    const paroi = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false });
    const fond = new THREE.Mesh(new THREE.PlaneGeometry(l, H), paroi); fond.rotation.y = Math.PI / 2; fond.position.set(0, H / 2, l / 2);
    const cote = new THREE.Mesh(new THREE.PlaneGeometry(L, H), paroi); cote.position.set(L / 2, H / 2, 0);
    const cabine = new THREE.Mesh(new THREE.BoxGeometry(0.9, H * 0.85, l * 0.95), new THREE.MeshStandardMaterial({ color: 0xd7d2ca, roughness: 0.6 }));
    cabine.position.set(-0.47, H * 0.45, l / 2);
    this.groupe.add(plancher, caisse, fond, cote, cabine);
    const r = camion.roues;
    if (r) {
      const ec = (camion.l - r.entre) / 2 * K;
      for (const z of [ec / 2, l - ec / 2]) {
        const pr = new THREE.Mesh(new THREE.BoxGeometry((r.x1 - r.x0) * K, r.h * K, ec), new THREE.MeshStandardMaterial({ color: 0x6f6a63 }));
        pr.position.set(((r.x0 + r.x1) / 2) * K, (r.h * K) / 2, z);
        this.groupe.add(pr);
      }
    }
    // colis
    this.colis = [];
    const ids = [...new Set(ch.places.map((p) => p.c.id))];
    ch.places.forEach((p, ordre) => {
      const g = new THREE.Group();
      const hPal = p.c.palette ? 144 : 0;
      if (hPal) {
        const pal = new THREE.Mesh(new THREE.BoxGeometry(p.w * K, hPal * K, p.p * K), new THREE.MeshStandardMaterial({ color: 0xc9a77c, roughness: 0.9 }));
        pal.position.y = (hPal * K) / 2; pal.castShadow = true;
        g.add(pal);
      }
      const hM = p.c.h - hPal;
      const geo = new THREE.BoxGeometry(p.w * K - 0.004, hM * K, p.p * K - 0.004);
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: TEINTES3D[ids.indexOf(p.c.id) % TEINTES3D.length], roughness: 0.7 }));
      m.position.y = (hPal + hM / 2) * K; m.castShadow = m.receiveShadow = true;
      const ar = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0x24221f }));
      ar.position.copy(m.position);
      const et = etiquette(p.c.id);
      et.position.y = (p.c.h + 60) * K;
      g.add(m, ar, et);
      g.position.set((p.x + p.w / 2) * K, p.z * K, (p.y + p.p / 2) * K);
      g.userData = { place: p, ordre, mesh: m };
      this.groupe.add(g);
      this.colis.push(g);
    });
    this.appliquerEtape();
    if (!this.cadre) {
      this.controls.target.set(L / 2, H / 4, l / 2);
      this.camera.position.set(L * 1.35, H * 2.6, l * 3.4);
      this.cadre = true;
    }
  }

  setEtape(n) { this.etape = n; this.appliquerEtape(); }
  appliquerEtape() {
    for (const g of this.colis || []) g.visible = g.userData.ordre < this.etape;
  }

  viser(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
  }
  appui(e) {
    if (e.button !== 0) return;
    this.viser(e);
    const hit = this.ray.intersectObjects(this.colis.filter((g) => g.visible).map((g) => g.userData.mesh), false)[0];
    this.selection(hit ? hit.object.parent : null);
    if (!hit || hit.object.parent.userData.place.niveau === 2) return;
    const pt = new THREE.Vector3();
    this.ray.ray.intersectPlane(this.plan, pt);
    this.glisse = { g: hit.object.parent, depart: pt.clone(), pos0: hit.object.parent.position.clone() };
    this.controls.enabled = false;
  }
  bouge(e) {
    if (!this.glisse) return;
    this.viser(e);
    const pt = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(this.plan, pt)) return;
    const { g, depart, pos0 } = this.glisse;
    const p = g.userData.place;
    let x = pos0.x + pt.x - depart.x, z = pos0.z + pt.z - depart.z;
    const pas = 0.01;
    x = Math.round(x / pas) * pas; z = Math.round(z / pas) * pas;
    // reste dans la caisse
    x = Math.min(Math.max(x, (p.w * K) / 2), this.camion.L * K - (p.w * K) / 2);
    z = Math.min(Math.max(z, (p.p * K) / 2), this.camion.l * K - (p.p * K) / 2);
    g.position.x = x; g.position.z = z;
    // les colis posés dessus suivent
    for (const o of this.colis) if (o.userData.place.sur === p) { o.position.x = x + (o.position.x - pos0.x - (x - pos0.x)); }
    const conflit = this.colis.some((o) => o !== g && o.visible && o.userData.place.niveau === 1 && Math.abs(o.position.x - x) * 1000 < (o.userData.place.w + p.w) / 2 - 1 && Math.abs(o.position.z - z) * 1000 < (o.userData.place.p + p.p) / 2 - 1);
    g.userData.mesh.material.emissive.set(conflit ? 0xaa2222 : 0x000000);
    this.glisse.conflit = conflit;
  }
  relache() {
    if (!this.glisse) return;
    const { g, conflit } = this.glisse;
    this.glisse = null;
    this.controls.enabled = true;
    const p = g.userData.place;
    this.onDeplacer(p.c.id, Math.round(g.position.x * 1000 - p.w / 2), Math.round(g.position.z * 1000 - p.p / 2), conflit);
  }
  selection(g) {
    for (const o of this.colis) o.userData.mesh.material.emissive.set(o === g ? 0x7a3d12 : 0x000000);
    this.onSelection(g ? g.userData.place.c.id : null);
  }
  detruire() { this.renderer.setAnimationLoop(null); this.renderer.dispose(); this.renderer.domElement.remove(); }
}
