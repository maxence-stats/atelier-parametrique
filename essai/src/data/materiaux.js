// Bibliothèque de matériaux. Masses volumiques et formats bruts modifiables dans l'onglet « Matériaux »
// (les réglages sont enregistrés avec le projet). Valeurs par défaut : voir docs/materiaux.md pour les sources.
// aspect : melamine | bois | laque. fil : le décor a un sens (le calepinage le respecte).
// parement : panneau support recouvert de feuilles de stratifié → double calepinage (support + feuilles).
export const MATERIAUX = {
  // Mélaminés
  'agglo-blanc':   { famille: 'Mélaminés', nom: 'Mélaminé blanc',         densite: 650, aspect: 'melamine', couleur: '#eeece7', format: [2800, 2070] },
  'agglo-gris':    { famille: 'Mélaminés', nom: 'Mélaminé gris perle',    densite: 650, aspect: 'melamine', couleur: '#c9c7c2', format: [2800, 2070] },
  'agglo-anthra':  { famille: 'Mélaminés', nom: 'Mélaminé anthracite',    densite: 650, aspect: 'melamine', couleur: '#3b3c3e', format: [2800, 2070] },
  'agglo-chene':   { famille: 'Mélaminés', nom: 'Mélaminé chêne naturel', densite: 650, aspect: 'bois', essence: 'chene', fil: true, format: [2800, 2070] },
  'agglo-noyer':   { famille: 'Mélaminés', nom: 'Mélaminé noyer',         densite: 650, aspect: 'bois', essence: 'noyer', fil: true, format: [2800, 2070] },
  // Plaqués / massifs
  'plaque-chene':  { famille: 'Plaqués bois', nom: 'MDF plaqué chêne vernis', densite: 720, aspect: 'bois', essence: 'chene', vernis: true, fil: true, format: [2500, 1220] },
  'plaque-noyer':  { famille: 'Plaqués bois', nom: 'MDF plaqué noyer vernis', densite: 720, aspect: 'bois', essence: 'noyer', vernis: true, fil: true, format: [2500, 1220] },
  'cp-bouleau':    { famille: 'Plaqués bois', nom: 'Contreplaqué bouleau',    densite: 680, aspect: 'bois', essence: 'bouleau', fil: true, format: [2500, 1250] },
  'cp-cintrable':  { famille: 'Plaqués bois', nom: 'Contreplaqué cintrable peuplier', densite: 450, aspect: 'bois', essence: 'bouleau', format: [2500, 1220] },
  'epicea-3plis':  { famille: 'Plaqués bois', nom: 'Épicéa 3 plis massif', densite: 470, aspect: 'bois', essence: 'epicea', vernis: true, fil: true, format: [5000, 2050] },
  'chene-massif':  { famille: 'Plaqués bois', nom: 'Chêne lamellé-collé',     densite: 700, aspect: 'bois', essence: 'chene', vernis: true, fil: true, format: [3000, 650] },
  // Laqués
  'mdf-laque-blanc':  { famille: 'MDF laqués', nom: 'MDF laqué blanc mat',  densite: 750, aspect: 'laque', couleur: '#f1efea', format: [2800, 2070] },
  'mdf-laque-sauge':  { famille: 'MDF laqués', nom: 'MDF laqué vert sauge', densite: 750, aspect: 'laque', couleur: '#8d9b86', format: [2800, 2070] },
  'mdf-laque-bleu':   { famille: 'MDF laqués', nom: 'MDF laqué bleu nuit',  densite: 750, aspect: 'laque', couleur: '#2e3a4f', format: [2800, 2070] },
  'mdf-laque-terra':  { famille: 'MDF laqués', nom: 'MDF laqué terracotta', densite: 750, aspect: 'laque', couleur: '#b4664a', format: [2800, 2070] },
  'mdf-laque-rose':   { famille: 'MDF laqués', nom: 'MDF laqué rose poudré', densite: 750, aspect: 'laque', couleur: '#e3b9ae', format: [2800, 2070] },
  'mdf-laque-bordeaux': { famille: 'MDF laqués', nom: 'MDF laqué rouge brique', densite: 750, aspect: 'laque', couleur: '#9c3b32', format: [2800, 2070] },
  'mdf-laque-vert-fonce': { famille: 'MDF laqués', nom: 'MDF laqué vert sapin', densite: 750, aspect: 'laque', couleur: '#2f4a3a', format: [2800, 2070] },
  'mdf-laque-noir':   { famille: 'MDF laqués', nom: 'MDF laqué noir',       densite: 750, aspect: 'laque', couleur: '#1f1f21', format: [2800, 2070] },
  // Panneaux plaqués de stratifié (double calepinage)
  'agglo-hpl-blanc':  { famille: 'Stratifiés', nom: 'Aggloméré + stratifié blanc (2 faces)', densite: 690, aspect: 'melamine', couleur: '#f4f3ef', format: [2800, 2070], parement: { feuille: 'hpl-blanc', faces: 2 } },
  'agglo-hpl-chene':  { famille: 'Stratifiés', nom: 'Aggloméré + stratifié chêne (2 faces)', densite: 690, aspect: 'bois', essence: 'chene', fil: true, format: [2800, 2070], parement: { feuille: 'hpl-chene', faces: 2 } },
  'hpl-blanc':        { famille: 'Stratifiés', nom: 'Feuille stratifié HPL blanc 0,8', densite: 1400, aspect: 'melamine', couleur: '#f6f5f2', format: [3050, 1320], ep: 0.8, feuille: true },
  'hpl-chene':        { famille: 'Stratifiés', nom: 'Feuille stratifié HPL chêne 0,8', densite: 1400, aspect: 'bois', essence: 'chene', fil: true, format: [3050, 1320], ep: 0.8, feuille: true },
  // Plans de travail
  'strat-beton':   { famille: 'Plans de travail', nom: 'Stratifié béton clair', densite: 700, aspect: 'melamine', couleur: '#b9b5ad', format: [4100, 650] },
  'strat-chene':   { famille: 'Plans de travail', nom: 'Stratifié chêne',       densite: 700, aspect: 'bois', essence: 'chene', fil: true, format: [4100, 650] },
  // Garnissage (coussins : mousse + housse) — hors calepinage
  'garni-velours-rouille': { famille: 'Garnissage', nom: 'Coussin velours côtelé rouille', densite: 60, aspect: 'tissu', couleur: '#9a5536', format: [2000, 1400], horsCalepinage: true },
  'garni-boucle-ecru':     { famille: 'Garnissage', nom: 'Coussin bouclette écrue',       densite: 60, aspect: 'tissu', couleur: '#e6dfd2', format: [2000, 1400], horsCalepinage: true },
  'garni-lin-gris':        { famille: 'Garnissage', nom: 'Coussin lin gris',              densite: 60, aspect: 'tissu', couleur: '#8f8c86', format: [2000, 1400], horsCalepinage: true },
  // Fonds
  'hdf-blanc':     { famille: 'Fonds', nom: 'HDF blanc', densite: 900, aspect: 'melamine', couleur: '#f3f2ef', format: [2800, 2070] },
};

// Valeurs d'origine (pour « Réinitialiser »)
export const MATERIAUX_ORIGINE = JSON.parse(JSON.stringify(MATERIAUX));

// Applique les réglages enregistrés du projet (masses volumiques, formats, matériaux ajoutés).
export function appliquerBibliotheque(biblio = {}) {
  for (const k of Object.keys(MATERIAUX)) if (!MATERIAUX_ORIGINE[k]) delete MATERIAUX[k];
  for (const [k, v] of Object.entries(MATERIAUX_ORIGINE)) MATERIAUX[k] = JSON.parse(JSON.stringify(v));
  for (const [k, v] of Object.entries(biblio)) MATERIAUX[k] = { ...(MATERIAUX[k] || {}), ...v };
}

export const CHANTS = {
  '':      { nom: '—', ep: 0 },
  'ABS1':  { nom: 'ABS 1 mm', ep: 1 },
  'ABS2':  { nom: 'ABS 2 mm', ep: 2 },
  'BOIS6': { nom: 'Alaise bois 6 mm', ep: 6 },
};

// Couleur représentative (pastilles de la bibliothèque).
export function couleurApercu(id) {
  const m = MATERIAUX[id];
  if (!m) return '#ccc';
  if (m.couleur) return m.couleur;
  return { chene: '#c49a6c', noyer: '#6e4a33', bouleau: '#e2cfae' }[m.essence] || '#ccc';
}
