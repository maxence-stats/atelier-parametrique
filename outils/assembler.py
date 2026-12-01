"""Assemble l'application en un seul fichier « Atelier.html » qui s'ouvre d'un double-clic (sans serveur).

Les modules de src/ sont concaténés dans l'ordre des dépendances ; les imports locaux sont retirés,
les imports de bibliothèques (three, etc.) sont conservés une seule fois en tête.
Usage : python outils/assembler.py
"""
import re
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
ORDRE = [
    "src/data/materiaux.js",
    "src/data/quincaillerie.js",
    "src/model/caisson.js",
    "src/model/projet.js",
    "src/model/debit.js",
    "src/model/calepinage.js",
    "src/model/chargement.js",
    "src/model/dessin.js",
    "src/model/montage.js",
    "src/export/excel.js",
    "src/plans/plans.js",
    "src/render/materiaux3d.js",
    "src/render/modeles3d.js",
    "src/render/chargement3d.js",
    "src/render/visionneuse.js",
    "src/main.js",
]

imports_ext, corps = [], []
for chemin in ORDRE:
    code = (RACINE / chemin).read_text(encoding="utf-8-sig")
    for ligne in code.splitlines():
        m = re.match(r"\s*import .* from '([^']+)';\s*$", ligne)
        if m:
            if not m.group(1).startswith("."):
                if ligne.strip() not in imports_ext:
                    imports_ext.append(ligne.strip())
            continue
        corps.append(re.sub(r"^export (const|function|class|async function)", r"\1", ligne))
    corps.append("")

html = (RACINE / "index.html").read_text(encoding="utf-8")
css = (RACINE / "src/style.css").read_text(encoding="utf-8")
html = html.replace('<link rel="stylesheet" href="src/style.css">', "<style>\n" + css + "</style>")
script = '<script type="module">\n' + "\n".join(imports_ext) + "\n\n" + "\n".join(corps) + "</script>"
html = html.replace('<script type="module" src="src/main.js"></script>', script)
(RACINE / "Atelier.html").write_text(html, encoding="utf-8")
print("Atelier.html assemblé :", len(html), "caractères")
