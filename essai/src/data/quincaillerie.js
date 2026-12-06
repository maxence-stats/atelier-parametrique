// Catalogue de quincaillerie. Les modèles 3D sont pour l'instant simplifiés (forme = type de dessin) ;
// le champ `fichier3d` accueillera les vrais fichiers fabricants (GLB/STEP) quand ils seront importés.
// Les références sont indicatives : à vérifier sur le catalogue fabricant avant commande.
export const CATALOGUE = {
  charniere: [
    { id: 'blum-cliptop-110', marque: 'Blum', nom: 'CLIP top BLUMOTION 110°, recouvrement total', ref: '71B3550', poids: 0.11, forme: 'charniere', embase: 'Embase croisée Blum CLIP 0 mm' },
    { id: 'blum-cliptop-155', marque: 'Blum', nom: 'CLIP top 155° grand angle', ref: 'à vérifier', poids: 0.14, forme: 'charniere', embase: 'Embase croisée Blum CLIP 0 mm' },
    { id: 'hettich-sensys-110', marque: 'Hettich', nom: 'Sensys 110° amortie intégrée', ref: 'à vérifier', poids: 0.11, forme: 'charniere', embase: 'Embase Hettich Sensys 0 mm' },
    { id: 'grass-tiomos-110', marque: 'Grass', nom: 'Tiomos 110° amortie', ref: 'à vérifier', poids: 0.12, forme: 'charniere', embase: 'Embase Grass Tiomos 0 mm' },
  ],
  assemblage: [
    { id: 'tourillon', marque: '—', nom: 'Tourillon hêtre Ø8×35 + colle', ref: '', poids: 0.002, forme: 'tourillon', usinage: 'Perçages tourillons Ø8', parJoint: (P) => Math.max(2, Math.round(P / 150)) },
    { id: 'clamex-p14', marque: 'Lamello', nom: 'Clamex P-14 (démontable)', ref: 'à vérifier', poids: 0.012, forme: 'clamex', usinage: 'Rainures P-System (Zeta P2)', parJoint: (P) => Math.max(2, Math.round(P / 250)) },
    { id: 'tenso-p14', marque: 'Lamello', nom: 'Tenso P-14 (serrage sans serre-joint)', ref: 'à vérifier', poids: 0.01, forme: 'clamex', usinage: 'Rainures P-System (Zeta P2)', parJoint: (P) => Math.max(2, Math.round(P / 250)) },
    { id: 'divario-p18', marque: 'Lamello', nom: 'Divario P-18 (démontable)', ref: 'à vérifier', poids: 0.012, forme: 'clamex', usinage: 'Rainures P-System (Zeta P2)', parJoint: (P) => Math.max(2, Math.round(P / 250)) },
    { id: 'minifix', marque: 'Häfele', nom: 'Excentrique Minifix 15 + tige', ref: 'à vérifier', poids: 0.015, forme: 'excentrique', usinage: 'Perçages Ø15 excentriques + Ø8 tiges', parJoint: (P) => Math.max(2, Math.round(P / 250)) },
  ],
  poignee: [
    { id: 'barre-160', marque: '—', nom: 'Poignée barre inox brossé, entraxe 160', poids: 0.12, forme: 'barre', entraxe: 160 },
    { id: 'barre-320', marque: '—', nom: 'Poignée barre inox brossé, entraxe 320', poids: 0.2, forme: 'barre', entraxe: 320 },
    { id: 'bouton', marque: '—', nom: 'Bouton inox Ø30', poids: 0.04, forme: 'bouton' },
    { id: 'tip-on', marque: 'Blum', nom: 'TIP-ON (ouverture par pression, sans poignée)', ref: 'à vérifier', poids: 0.03, forme: 'aucune' },
  ],
  fixation: [
    { id: 'aucune', marque: '—', nom: 'Aucune', poids: 0, forme: 'aucune' },
    { id: 'rail-camar', marque: 'Camar', nom: 'Rail de suspension acier + 2 ferrures réglables (type 807)', ref: 'à vérifier', poids: 1.2, forme: 'rail' },
    { id: 'rail-hettich', marque: 'Hettich', nom: 'Rail de suspension + 2 ferrures réglables', ref: 'à vérifier', poids: 1.2, forme: 'rail' },
  ],
  pied: [
    { id: 'verin-100', marque: '—', nom: 'Vérin réglable plastique', poids: 0.08, forme: 'pied' },
    { id: 'verin-inox', marque: '—', nom: 'Pied réglable inox Ø30', poids: 0.2, forme: 'pied-inox' },
  ],
};

export const article = (famille, id) => CATALOGUE[famille].find((a) => a.id === id) || CATALOGUE[famille][0];
export const libelle = (a) => (a.marque && a.marque !== '—' ? `${a.marque} ${a.nom}` : a.nom);
