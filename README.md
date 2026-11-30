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

Détails techniques : voir [LISEZMOI.md](LISEZMOI.md). Réalisé avec Three.js et ExcelJS, sans étape de compilation.
