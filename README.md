# Atelier Paramétrique

Outil de conception de mobilier paramétrique dans le navigateur, pensé depuis la pratique d'un bureau d'études agencement :
on compose des meubles en panneaux (caissons, colonnes, éviers, casiers), et la 3D, les plans cotés, la fiche de débit,
la quincaillerie et le poids se génèrent à partir de la même liste de panneaux.

**▶ Ouvrir l'application : https://maxence-stats.github.io/atelier-parametrique/**

![Composition de cuisine](captures/v2-cuisine-3d.png)
![Plan coté avec cartouche](captures/v2-plan-cote.png)

## Fonctions
- Modèles paramétriques : dimensions, épaisseurs, fond rainuré ou vissé, étagères, portes, pieds, plan de travail, évier, rail de suspension.
- Composition : ajout, duplication, superposition, déplacement avec aimantation.
- Réglages pièce par pièce : matériau, chants, sens du fil.
- Bibliothèque de quincaillerie (charnières, assemblages Lamello / tourillons / Minifix, poignées, pieds, rails).
- Plans A3 en projection européenne (face, dessus, gauche, perspective, cartouche), impression PDF et SVG.
- Fiche de débit Excel mise en page : débit par matériau, panneaux bruts à commander, chants, quincaillerie.

- V3 : plans de fabrication par meuble (coupes A-A / B-B hachurées, porte vue de l'intérieur avec usinages, détail de charnière, repères et nomenclature), A4/A3 portrait/paysage, cotes ajoutées à la main, dossier complet à imprimer ; modes 3D Filaire / Ombré / Rendu, calques par meuble et par matériau, éclaté d'un seul meuble, aimantation et alignement en hauteur ; onglet Fiche de débit.

![Plan de fabrication](captures/v3-plan-fabrication.png)

- Dessin et 3D façon Rhino / Fusion : un seul historique (Ctrl+Z / Ctrl+Y partout), cotes au double-clic (Ø d'un rond, largeur × hauteur…), calques d'esquisse en arborescence avec couleurs, texte et rectangles posés au sol depuis la 3D, tracés sélectionnables dans toutes les vues.
- Fichier : Enregistrer sous (choix du dossier, Chrome / Edge), Ctrl+S réenregistre dans le même fichier, Ctrl+O ; export STL pour l'impression 3D (Cura), à l'échelle choisie.
- Calques des meubles et extrusions (arborescence, couleur, caché, verrouillé, calque actif) ; couleurs en 3D : textures, couleurs unies ou couleur des calques ; création de matériaux en couleur unie, couleur et aspect modifiables pour chaque matériau.

Conventions de mise en plan et sources : [docs/mise-en-plan.md](docs/mise-en-plan.md). Détails techniques : voir [LISEZMOI.md](LISEZMOI.md). Réalisé avec Three.js et ExcelJS, sans étape de compilation.
