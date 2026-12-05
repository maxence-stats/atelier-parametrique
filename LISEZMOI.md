# Atelier Paramétrique — V2

Application de conception de mobilier paramétrique. On compose un projet avec plusieurs meubles. La 3D, les plans cotés,
la fiche de débit, la quincaillerie et le poids se calculent tous à partir de la même liste de panneaux.

## Lancer
Double-clic sur **Atelier.html** (ou sur `Lancer l'application.bat`, qui réassemble d'abord le code depuis `src/`).
Une connexion Internet est nécessaire (Three.js et ExcelJS sont chargés en ligne). Le projet est gardé dans le navigateur
entre deux ouvertures. « Fichier › Enregistrer sous » (Ctrl+Maj+S) ouvre la fenêtre de Windows pour choisir le dossier ;
ensuite Ctrl+S réenregistre dans le même fichier .json. Ctrl+O ouvre un projet. Ctrl+Z / Ctrl+Y défont et refont
n'importe quelle étape, dans le Dessin comme dans la 3D (30 étapes partent dans le fichier).

## Utilisation
- **Ajouter** : caisson bas, caisson évier (plan de travail + évier), caisson haut (rail de suspension), colonne, casier.
- **Clic sur une pièce** : matériau (bibliothèque), chants et sens du fil réglables pour cette pièce seulement.
- **Déplacer** (touche G) : flèches dans la 3D, pas de 10 mm, aimantation aux voisins et au mur. Ctrl+D duplique.
- **Affichage** : cacher façades, corps, fonds, plans de travail, quincaillerie, cotes.
- **Plans** : face, dessus, gauche, perspective et cartouche sur un A3 ; impression PDF ou export SVG.
- **Fichier** : fiche de débit Excel mise en page (s'ouvre dans Google Sheets), CSV pour optimiseur, image PNG.

## Organisation du code
- `src/model/caisson.js` : modèle paramétrique des caissons → liste de panneaux + quincailleries.
- `src/model/projet.js` : composition (ajout, duplication, superposition, aimantation, réglages par pièce).
- `src/model/debit.js` : fiche de débit (regroupement, cotes de débit, m², kg) et CSV.
- `src/export/excel.js` : classeur Excel (Fiche de débit · Récap matières · Chants · Quincaillerie).
- `src/plans/plans.js` : plans cotés en SVG (projection européenne).
- `src/data/` : bibliothèques de matériaux et de quincaillerie.
- `src/render/` : la 3D (scène studio, textures bois, quincailleries, cotes, déplacement, rendu HD).
- `outils/assembler.py` : regroupe `src/` en un seul fichier `Atelier.html`.

## Hypothèses par défaut
Côtés pleine hauteur, dessus et dessous entre côtés, fond HDF 8 mm en rainure à 16 mm du dos, portes en recouvrement
total avec 2 mm de jeu, charnières à 100 mm des chants (2 à 5 selon la hauteur). Les quincailleries sont dessinées
de façon simplifiée ; les références marquées « à vérifier » doivent être contrôlées sur le catalogue fabricant.
