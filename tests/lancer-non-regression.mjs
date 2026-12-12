// Usage (conteneur de dev, Node + Playwright) : python3 -m http.server 8765 à la racine du dépôt, puis
// node essai/tests/lancer-non-regression.mjs http://localhost:8765/essai essai   (ECRIRE=1 pour réécrire la référence)
// Lance tests/non-regression.html d'un dossier d'appli servi en local ; ECRIRE=1 enregistre la référence.
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import { writeFileSync } from 'fs';
const [base, dossier] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const p = await b.newPage();
const err = []; p.on('pageerror', (e) => err.push(e.message)); p.on('console', (m) => m.type() === 'error' && err.push(m.text()));
await p.goto(base + '/tests/non-regression.html');
await p.waitForFunction(() => window.__resultat || window.__actuel, null, { timeout: 30000 }).catch(() => {});
await p.waitForTimeout(500);
const r = await p.evaluate(() => ({ resultat: window.__resultat, actuel: window.__actuel }));
if (process.env.ECRIRE) { writeFileSync(dossier + '/tests/references.json', JSON.stringify(r.actuel, null, 1)); console.log('référence écrite'); }
else console.log(JSON.stringify(r.resultat?.ok), JSON.stringify(r.resultat?.details || r.resultat).slice(0, 1500));
console.log('erreurs', err.slice(0, 5));
await b.close();
