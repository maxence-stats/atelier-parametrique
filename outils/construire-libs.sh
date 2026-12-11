#!/bin/sh
# Reconstruit les bibliothèques embarquées de lib/ (à faire seulement pour changer de version ; demande Node/npm).
# Le PC de travail n'en a pas besoin : lib/ est versionné, et assembler.py le recopie dans Atelier.html.
# Usage : sh outils/construire-libs.sh essai
set -e
OUTILS="$(cd "$(dirname "$0")" && pwd)"
DEST="$OUTILS/../${1:-.}/lib"
T=$(mktemp -d); cd "$T"
npm init -y >/dev/null
npm i esbuild@0.24 three@0.170.0 exceljs@4.4.0 clipper-lib@6.4.2 >/dev/null
cp "$OUTILS/three-atelier-entree.js" entree.js
B="/* Three.js r170 (MIT) + extensions utilisées par Atelier — généré par outils/construire-libs.sh */"
npx esbuild entree.js --bundle --minify --format=esm --banner:js="$B" --outfile="$DEST/three-atelier.module.js"
npx esbuild entree.js --bundle --minify --format=iife --global-name=__THREE_ATELIER --banner:js="$B" --outfile="$DEST/three-atelier.js"
cp node_modules/exceljs/dist/exceljs.min.js node_modules/clipper-lib/clipper.js "$DEST/"
echo "lib/ reconstruit dans $DEST (polices.css : inchangé, voir LISEZMOI-LIB.md)"
