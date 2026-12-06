// Storyboard de montage : propositions d'ordre de pose (chantier) et d'ordre d'assemblage (atelier).
// Chaque étape = des meubles (pose) ou des pièces d'un meuble (assemblage), un titre et une consigne.
import { article, libelle } from '../data/quincaillerie.js';

// Ordre de pose d'une implantation : colonnes et bas de gauche à droite, puis hauts, puis plans de travail, puis réglages.
export function etapesPose(plat) {
  const mods = plat.modules.map(({ module: m, gen }) => ({ m, gen }));
  const bas = mods.filter(({ m }) => m.position[1] < 1000 && m.typo !== 'libre').sort((a, b) => a.m.position[0] - b.m.position[0]);
  const hauts = mods.filter(({ m }) => m.position[1] >= 1000).sort((a, b) => a.m.position[0] - b.m.position[0]);
  const libres = mods.filter(({ m }) => m.typo === 'libre' && m.position[1] < 1000);
  const etapes = [];
  bas.forEach(({ m, gen }, i) => {
    const voisin = i > 0 ? bas[i - 1].m.id : null;
    const t = [];
    if (m.params.pieds) t.push(`régler les vérins à niveau (hauteur ${m.params.hPieds} mm, contrôler au niveau à bulle)`);
    if (voisin) t.push(`jumeler avec ${voisin} (vis de jumelage, façades affleurantes)`);
    else t.push('caler contre le mur et vérifier l’équerrage, c’est le meuble de référence');
    if (gen.encombrement.hauteur > 1500) t.push('fixer en tête au mur (équerres anti-basculement)');
    etapes.push({ titre: `Poser ${m.id} · ${gen.nomMeuble.split(' · ')[1]}`, modules: [m.id], texte: t.join(' ; ') + '.' });
  });
  for (const { m, gen } of hauts) {
    const fix = article('fixation', m.params.fixation);
    etapes.push({
      titre: `Accrocher ${m.id} · ${gen.nomMeuble.split(' · ')[1]}`, modules: [m.id],
      texte: fix.forme === 'rail'
        ? `Fixer le rail de suspension de niveau à ${Math.round(m.position[1] + gen.encombrement.hauteur - 40)} mm du sol (chevilles adaptées au support), accrocher ${m.id}, régler les ferrures en hauteur et en profondeur.`
        : `Fixer ${m.id} au mur à ${Math.round(m.position[1])} mm du sol (fixations adaptées au support).`,
    });
  }
  const plans = bas.filter(({ m }) => m.params.plan);
  if (plans.length) etapes.push({ titre: 'Poser les plans de travail', modules: plans.map(({ m }) => m.id), texte: `Poser et fixer par-dessous les plans (${plans.map(({ m }) => m.id).join(', ')}) ; joint silicone le long du mur${plans.some(({ m }) => m.params.evier) ? ' ; encastrer l’évier et raccorder' : ''}.` });
  for (const { m, gen } of libres) etapes.push({ titre: `Poser ${m.id} · ${gen.nomMeuble.split(' · ')[1]}`, modules: [m.id], texte: 'Positionner et fixer le panneau.' });
  const avecPortes = mods.filter(({ m }) => m.params.porte);
  if (avecPortes.length) etapes.push({ titre: 'Régler les façades', modules: avecPortes.map(({ m }) => m.id), texte: 'Régler les charnières (hauteur, profondeur, latéral) pour des joints réguliers de 2 mm ; poser les poignées ; nettoyer et protéger.' });
  return etapes;
}

// Ordre d'assemblage d'un caisson à l'atelier
export function etapesAssemblage(m, gen) {
  const ids = gen.panneaux.map((p) => p.id);
  const p = m.params;
  const ass = libelle(article('assemblage', p.assemblage));
  const e = [];
  const garder = (l) => l.filter((x) => ids.includes(x));
  e.push({ titre: 'Préparer les pièces', pieces: [], apercu: true, texte: `Contrôler les pièces selon la fiche de débit (repères, chants, usinages). Préparer : ${ass}.` });
  e.push({ titre: 'Côté gauche + dessous', pieces: garder(['cote-gauche', 'dessous']), texte: `Assembler le dessous sur le côté gauche (${ass}), à l’équerre.` });
  if (p.fond === 'rainure') e.push({ titre: 'Glisser le fond', pieces: garder(['fond']), texte: 'Glisser le fond dans les rainures des côtés et du dessous avant de fermer le caisson.' });
  e.push({ titre: 'Côté droit', pieces: garder(['cote-droite']), texte: 'Fermer avec le côté droit, contrôler l’équerrage par les diagonales.' });
  e.push({ titre: p.dessus === 'plein' ? 'Dessus' : 'Traverses', pieces: garder(['dessus', 'traverse-av', 'traverse-ar']), texte: 'Assembler le dessus (ou les traverses) et serrer.' });
  if (p.fond === 'visse') e.push({ titre: 'Visser le fond', pieces: garder(['fond']), texte: 'Visser le fond en périphérie (pas de 150 mm), caisson d’équerre.' });
  const et = ids.filter((x) => x.startsWith('etagere'));
  if (et.length) e.push({ titre: 'Étagères', pieces: et, texte: `Poser les taquets (4 par étagère) et les ${et.length} étagère(s).` });
  if (p.pieds) e.push({ titre: 'Pieds', pieces: [], quinc: true, texte: `Fixer les 4 pieds réglables (${p.hPieds} mm).` });
  const portes = ids.filter((x) => x.startsWith('porte'));
  if (portes.length) e.push({ titre: 'Portes', pieces: portes, quinc: true, texte: `Clipser les embases sur les côtés, monter les charnières (${libelle(article('charniere', p.charniere))}) sur ${portes.length > 1 ? 'les portes' : 'la porte'}, accrocher et régler ; poser la poignée.` });
  if (ids.includes('plan')) e.push({ titre: 'Plan de travail', pieces: ['plan'], texte: 'Poser le plan de travail (souvent sur chantier).' });
  return e;
}
