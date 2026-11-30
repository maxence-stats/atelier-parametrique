// Bibliothèque de matériaux. Densités moyennes indicatives (kg/m³) et formats de panneaux bruts (mm), à ajuster selon fournisseur.
// aspect : melamine | bois | laque | metal. Pour « bois », essence = palette de texture procédurale.
export const MATERIAUX = {
  // Mélaminés
  'agglo-blanc':   { famille: 'Mélaminés', nom: 'Mélaminé blanc',        densite: 650, aspect: 'melamine', couleur: '#eeece7', format: [2800, 2070] },
  'agglo-gris':    { famille: 'Mélaminés', nom: 'Mélaminé gris perle',   densite: 650, aspect: 'melamine', couleur: '#c9c7c2', format: [2800, 2070] },
  'agglo-anthra':  { famille: 'Mélaminés', nom: 'Mélaminé anthracite',   densite: 650, aspect: 'melamine', couleur: '#3b3c3e', format: [2800, 2070] },
  'agglo-chene':   { famille: 'Mélaminés', nom: 'Mélaminé chêne naturel', densite: 650, aspect: 'bois', essence: 'chene', format: [2800, 2070] },
  'agglo-noyer':   { famille: 'Mélaminés', nom: 'Mélaminé noyer',        densite: 650, aspect: 'bois', essence: 'noyer', format: [2800, 2070] },
  // Plaqués / massifs
  'plaque-chene':  { famille: 'Plaqués bois', nom: 'MDF plaqué chêne vernis', densite: 720, aspect: 'bois', essence: 'chene', vernis: true, format: [2500, 1220] },
  'plaque-noyer':  { famille: 'Plaqués bois', nom: 'MDF plaqué noyer vernis', densite: 720, aspect: 'bois', essence: 'noyer', vernis: true, format: [2500, 1220] },
  'cp-bouleau':    { famille: 'Plaqués bois', nom: 'Contreplaqué bouleau',    densite: 680, aspect: 'bois', essence: 'bouleau', format: [2500, 1250] },
  'chene-massif':  { famille: 'Plaqués bois', nom: 'Chêne lamellé-collé',     densite: 700, aspect: 'bois', essence: 'chene', vernis: true, format: [3000, 650] },
  // Laqués
  'mdf-laque-blanc':  { famille: 'MDF laqués', nom: 'MDF laqué blanc mat',     densite: 750, aspect: 'laque', couleur: '#f1efea', format: [2800, 2070] },
  'mdf-laque-sauge':  { famille: 'MDF laqués', nom: 'MDF laqué vert sauge',    densite: 750, aspect: 'laque', couleur: '#8d9b86', format: [2800, 2070] },
  'mdf-laque-bleu':   { famille: 'MDF laqués', nom: 'MDF laqué bleu nuit',     densite: 750, aspect: 'laque', couleur: '#2e3a4f', format: [2800, 2070] },
  'mdf-laque-terra':  { famille: 'MDF laqués', nom: 'MDF laqué terracotta',    densite: 750, aspect: 'laque', couleur: '#b4664a', format: [2800, 2070] },
  'mdf-laque-noir':   { famille: 'MDF laqués', nom: 'MDF laqué noir',          densite: 750, aspect: 'laque', couleur: '#1f1f21', format: [2800, 2070] },
  // Plans de travail
  'strat-beton':   { famille: 'Plans de travail', nom: 'Stratifié béton clair', densite: 700, aspect: 'melamine', couleur: '#b9b5ad', format: [4100, 650] },
  'strat-chene':   { famille: 'Plans de travail', nom: 'Stratifié chêne',       densite: 700, aspect: 'bois', essence: 'chene', format: [4100, 650] },
  // Fonds
  'hdf-blanc':     { famille: 'Fonds', nom: 'HDF blanc', densite: 900, aspect: 'melamine', couleur: '#f3f2ef', format: [2800, 2070] },
};

export const CHANTS = {
  '':      { nom: '—', ep: 0 },
  'ABS1':  { nom: 'ABS 1 mm', ep: 1 },
  'ABS2':  { nom: 'ABS 2 mm', ep: 2 },
  'BOIS6': { nom: 'Alaise bois 6 mm', ep: 6 },
};

// Couleur représentative (pastilles de la bibliothèque).
export function couleurApercu(id) {
  const m = MATERIAUX[id];
  if (m.couleur) return m.couleur;
  return { chene: '#c49a6c', noyer: '#6e4a33', bouleau: '#e2cfae' }[m.essence] || '#ccc';
}
