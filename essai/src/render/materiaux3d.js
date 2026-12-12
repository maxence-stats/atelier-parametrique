// Matériaux 3D : textures bois procédurales (aucun fichier image requis), mélaminé, laque, métal.
import * as THREE from 'three';
import { MATERIAUX, couleurApercu } from '../data/materiaux.js';

// Affichage 3D : 'texture' (rendu), 'uni' (chaque matériau dans sa couleur, sans texture), 'calque' (couleur du calque du meuble)
export const RENDU = { couleurs: 'texture' };
export function materiauUni(couleur) { return new THREE.MeshStandardMaterial({ color: couleur, roughness: 0.62 }); }

const TAILLE = 1024;
const cacheTextures = {};

// Bruit 1D lissé et périodique (raccord parfait de la texture).
function bruitPeriodique(n, graine, lissage) {
  let s = graine;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const brut = Array.from({ length: n }, rnd);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let acc = 0;
    for (let k = -lissage; k <= lissage; k++) acc += brut[(i + k + n) % n];
    out[i] = acc / (2 * lissage + 1);
  }
  return out;
}

const PALETTES = {
  chene:   { clair: [205, 168, 124], fonce: [150, 108, 70],  pores: [118, 84, 52] },
  bouleau: { clair: [232, 214, 182], fonce: [208, 184, 144], pores: [190, 164, 124] },
  epicea:  { clair: [236, 214, 176], fonce: [214, 182, 138], pores: [196, 160, 116] },
  noyer:   { clair: [128, 88, 62],   fonce: [78, 50, 34],    pores: [52, 34, 24] },
};

function textureBois(essence) {
  if (cacheTextures[essence]) return cacheTextures[essence];
  const pal = PALETTES[essence] || PALETTES.chene;
  const c = document.createElement('canvas');
  c.width = c.height = TAILLE;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(TAILLE, TAILLE);
  const ligne = bruitPeriodique(TAILLE, 7, 2);
  const ligneLarge = bruitPeriodique(TAILLE, 13, 24);
  const pores = bruitPeriodique(TAILLE * 8, 29, 0);
  const T = (k) => (2 * Math.PI * k) / TAILLE;
  for (let y = 0; y < TAILLE; y++) {
    for (let x = 0; x < TAILLE; x++) {
      // x = sens du fil, y = travers du fil
      const ondulation = 1.2 * Math.sin(T(1) * x + T(1) * y) + 0.5 * Math.sin(T(3) * x + 1.3) + 3 * ligneLarge[y];
      const cerne = Math.sin(T(22) * y + ondulation);
      let t = Math.pow(0.5 + 0.5 * cerne, 6);
      t = 0.4 * t + 0.5 * ligne[y] + 0.1 * ligneLarge[(y * 3) % TAILLE];
      const pore = pores[(y * 8 + Math.floor(x / 37)) % pores.length] > 0.93 ? 0.5 : 0;
      const i = (y * TAILLE + x) * 4;
      for (let k = 0; k < 3; k++) {
        let v = pal.clair[k] + (pal.fonce[k] - pal.clair[k]) * Math.min(1, t);
        v = v + (pal.pores[k] - v) * pore;
        img.data[i + k] = v;
      }
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  cacheTextures[essence] = tex;
  return tex;
}

export function materiauPanneau(id) {
  const m = MATERIAUX[id];
  if (!m) return materiauUni('#cccccc');
  if (m.aspect === 'uni' || RENDU.couleurs === 'uni') return materiauUni(couleurApercu(id));
  if (m.aspect === 'bois') {
    return new THREE.MeshPhysicalMaterial({
      map: textureBois(m.essence), roughness: m.vernis ? 0.45 : 0.58,
      clearcoat: m.vernis ? 0.6 : 0.15, clearcoatRoughness: m.vernis ? 0.25 : 0.5,
    });
  }
  if (m.aspect === 'tissu') {
    const c = new THREE.Color(m.couleur);
    return new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.95, sheen: 1, sheenRoughness: 0.45, sheenColor: c.clone().lerp(new THREE.Color(0xffffff), 0.35) });
  }
  if (m.aspect === 'laque') {
    return new THREE.MeshPhysicalMaterial({
      color: m.couleur, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08,
    });
  }
  return new THREE.MeshPhysicalMaterial({ color: m.couleur, roughness: 0.5, clearcoat: 0.05 });
}

export const MAT_INOX = new THREE.MeshStandardMaterial({ color: 0xd4d6d8, metalness: 1, roughness: 0.26 });
export const MAT_NICKEL = new THREE.MeshStandardMaterial({ color: 0xbfc3c7, metalness: 1, roughness: 0.35 });
export const MAT_PLASTIQUE = new THREE.MeshStandardMaterial({ color: 0x2b2b2d, roughness: 0.6 });

// UV en millimètres, alignées sur le sens du fil du panneau (1 répétition de texture = 600 mm).
export function uvSensDuFil(geo, axeFil, decalage) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
  const g = { x: 0, y: 1, z: 2 }[axeFil];
  const ECH = 600;
  for (let i = 0; i < pos.count; i++) {
    const n = [Math.abs(nor.getX(i)), Math.abs(nor.getY(i)), Math.abs(nor.getZ(i))];
    const axeN = n.indexOf(Math.max(...n));
    const plan = [0, 1, 2].filter((a) => a !== axeN);
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    let u, v;
    if (plan.includes(g)) {
      u = p[g];
      v = p[plan.find((a) => a !== g)];
    } else {
      u = p[plan[0]]; v = p[plan[1]];
    }
    uv.setXY(i, (u + decalage) / ECH, (v + decalage * 0.37) / ECH);
  }
  uv.needsUpdate = true;
}
