# Bibliothèques embarquées (fonctionnement 100 % hors ligne)

| Fichier | Contenu | Licence |
| --- | --- | --- |
| three-atelier.js / three-atelier.module.js | Three.js r170 + extensions utilisées (contrôles, lignes épaisses, post-traitement, chargeurs), en un seul fichier | MIT |
| exceljs.min.js | ExcelJS 4.4.0 (export de la fiche de débit) | MIT |
| clipper.js | Clipper 6.4.2 (booléens et décalages 2D exacts) | Boost |
| polices.css | Inter, JetBrains Mono, Caveat (sous-ensembles latin et latin étendu), intégrées en base64 | SIL Open Font License |

`outils/assembler.py` recopie tout cela dans `Atelier.html`, qui marche alors sans Internet.
`index.html` (version servie par GitHub Pages) les charge depuis ce dossier.
Pour changer de version : `sh outils/construire-libs.sh essai` (sur une machine qui a Node).
