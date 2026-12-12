"""Assemble l'application en un seul fichier « Atelier.html » qui s'ouvre d'un double-clic (sans serveur).

Chaque module de src/ est enfermé dans sa propre portée (fonction), ses exports sont renvoyés dans un objet,
et ses imports locaux deviennent des lectures dans ces objets : deux modules peuvent donc utiliser les mêmes noms.
Les imports de bibliothèques (three, etc.) sont conservés une seule fois en tête.
Hors ligne : si le dossier lib/ existe (Three.js, ExcelJS, Clipper, polices), tout est recopié DANS Atelier.html,
qui marche alors sans Internet. Sinon, les bibliothèques restent chargées en ligne comme avant.
Usage : python outils/assembler.py            (dossier de l'appli = celui qui contient outils/)
        python outils/assembler.py essai      (assemble essai/Atelier.html depuis essai/src)
"""
import re
import sys
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
if len(sys.argv) > 1:
    RACINE = (RACINE / sys.argv[1]).resolve()
LIB = RACINE / "lib"
HORS_LIGNE = (LIB / "three-atelier.js").exists()
ORDRE = [
    "src/data/materiaux.js",
    "src/data/quincaillerie.js",
    "src/model/caisson.js",
    "src/croquis/ajustement.js",
    "src/cad/geometrie.js",
    "src/cad/menu.js",
    "src/model/banque.js",
    "src/model/bandeau.js",
    "src/model/fauteuil.js",
    "src/model/podium.js",
    "src/model/briques.js",
    "src/model/projet.js",
    "src/model/controle.js",
    "src/model/debit.js",
    "src/model/calepinage.js",
    "src/model/chargement.js",
    "src/model/dessin.js",
    "src/croquis/espace3d.js",  # après dessin.js : il en importe chargerClipper
    "src/model/montage.js",
    "src/export/excel.js",
    "src/plans/signature.js",
    "src/plans/plans.js",
    "src/render/materiaux3d.js",
    "src/render/modeles3d.js",
    "src/render/chargement3d.js",
    "src/render/visionneuse.js",
    "src/cad/editeur.js",
    "src/main.js",
]

def nom_module(chemin):
    return "__m_" + re.sub(r"[^a-zA-Z0-9]", "_", Path(chemin).with_suffix("").as_posix().replace("src/", ""))

imports_ext, blocs = [], []
for chemin in ORDRE:
    fichier = RACINE / chemin
    if not fichier.exists():
        continue
    code = fichier.read_text(encoding="utf-8-sig")
    exports, lignes = [], []
    for ligne in code.splitlines():
        m = re.match(r"\s*import (.*) from '([^']+)';\s*$", ligne)
        if m:
            quoi, source = m.group(1).strip(), m.group(2)
            if source.startswith("."):
                cible = (Path(chemin).parent / source).as_posix()
                cible = re.sub(r"[^/]+/\.\./", "", cible).replace("./", "")
                etoile = re.match(r"\*\s+as\s+(\w+)$", quoi)
                if etoile:
                    lignes.append(f"const {etoile.group(1)} = {nom_module(cible)};")
                    continue
                noms = quoi.strip("{} ").split(",")
                paires = []
                for n in noms:
                    n = n.strip()
                    if not n:
                        continue
                    if " as " in n:
                        a, b = [x.strip() for x in n.split(" as ")]
                        paires.append(f"{a}: {b}")
                    else:
                        paires.append(n)
                lignes.append(f"const {{ {', '.join(paires)} }} = {nom_module(cible)};")
            elif HORS_LIGNE and (source == "three" or source.startswith("three/addons/")):
                # Three.js embarqué : toutes ses classes sont dans window.__THREE_ATELIER
                etoile = re.match(r"\*\s+as\s+(\w+)$", quoi)
                lignes.append(f"const {etoile.group(1)} = window.__THREE_ATELIER;" if etoile else f"const {quoi.replace(' as ', ': ')} = window.__THREE_ATELIER;")
            elif ligne.strip() not in imports_ext:
                imports_ext.append(ligne.strip())
            continue
        m = re.match(r"^export (async function|function|class|const|let) ([A-Za-z_$][\w$]*)", ligne)
        if m:
            exports.append(m.group(2))
            ligne = ligne.replace("export ", "", 1)
        lignes.append(ligne)
    corps = "\n".join(lignes)
    blocs.append(f"const {nom_module(chemin)} = (() => {{\n{corps}\nreturn {{ {', '.join(exports)} }};\n}})();\n")

html = (RACINE / "index.html").read_text(encoding="utf-8")
css = (RACINE / "src/style.css").read_text(encoding="utf-8")
html = html.replace('<link rel="stylesheet" href="src/style.css">', "<style>\n" + css + "</style>")
avant = ""
if HORS_LIGNE:
    lire = lambda nom: (LIB / nom).read_text(encoding="utf-8-sig").replace("</script", "<\\/script")
    html = re.sub(r'\s*<link rel="stylesheet" href="lib/polices.css">', "\n<style>\n" + lire("polices.css") + "</style>", html)
    html = re.sub(r'\s*<script type="importmap">.*?</script>', "", html, flags=re.S)
    avant = "".join(f"<script>/* lib/{nom} */\n{lire(nom)}\n</script>\n" for nom in ["three-atelier.js", "clipper.js", "exceljs.min.js"] if (LIB / nom).exists())
script = avant + '<script type="module">\n' + "\n".join(imports_ext) + "\n\n" + "\n".join(blocs) + "</script>"
html = html.replace('<script type="module" src="src/main.js"></script>', script)
(RACINE / "Atelier.html").write_text(html, encoding="utf-8")
print("Atelier.html assemblé :", len(html), "caractères", "(hors ligne)" if HORS_LIGNE else "(bibliothèques en ligne)")
