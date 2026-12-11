// Prototype 1 à la vraie souris : trait → bandeau → courbe → tirer un point → la 3D suit ; Ctrl+Z.
// Usage (conteneur de dev) : python3 outils/assembler.py essai puis node essai/tests/lancer-prototype1.mjs file://$PWD/essai/Atelier.html
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
const URL = process.argv[2];
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1500, height: 900 } });
const err = []; p.on('pageerror', (e) => err.push(e.message)); p.on('console', (m) => m.type() === 'error' && err.push(m.text()));
await p.route('**/*', (r) => (/^https?:\/\/(?!localhost)/.test(r.request().url()) ? r.abort() : r.continue()));
await p.goto(URL + '?leger');
await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(3000);
const etat = () => p.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => { try { return JSON.parse(localStorage.getItem(k))?.modules; } catch { return false; } }))));
const ok = (nom, v, info = '') => console.log(v ? '✓' : '✗', nom, info);
await p.click('[data-onglet="dessin"]'); await p.waitForTimeout(800);
await p.click('#cad-barre [data-cmd="mainlevee"]'); await p.waitForTimeout(200);
const svg = await p.locator('#ds-svg').boundingBox();
const x0 = svg.x + svg.width * 0.2, y0 = svg.y + svg.height * 0.55;
await p.mouse.move(x0, y0); await p.mouse.down();
for (let i = 0; i <= 120; i++) await p.mouse.move(x0 + i * 6, y0 - Math.sin(i / 25) * 120 + ((i * 7919) % 5) - 2);
await p.mouse.up(); await p.waitForTimeout(300);
await p.keyboard.press('Escape'); await p.waitForTimeout(500);
let s = await etat();
const tr = s.esquisse.entites.find((e) => e.type === 'trait');
ok('trait enregistré', !!tr, tr && `${tr.pts.length} points bruts, lissage ${tr.lissage}`);
// sélection du trait (clic sur lui) puis panneau
await p.mouse.click(x0 + 60 * 6, y0 - Math.sin(60 / 25) * 120); await p.waitForTimeout(400);
ok('panneau du trait', await p.locator('#tr-lissage').count() === 1);
await p.locator('#tr-lissage').fill('60'); await p.locator('#tr-lissage').dispatchEvent('change'); await p.waitForTimeout(300);
s = await etat(); ok('lissage réglé à 60', s.esquisse.entites.find((e) => e.type === 'trait').lissage === 60);
// bandeau sur le trait
await p.selectOption('#mc-typo', 'bandeau'); await p.click('#mc-go'); await p.waitForTimeout(800);
s = await etat(); const m = s.modules.find((x) => x.typo === 'bandeau');
ok('bandeau créé sur le trait', m && m.source === tr.id, m && `${m.params.trace?.pts?.length} points de tracé, largeur ${m.params.largeur}`);
// reprendre la sélection du trait (le panneau change après création du meuble)
await p.mouse.click(x0 + 60 * 6, y0 - Math.sin(60 / 25) * 120); await p.waitForTimeout(400);
await p.locator('#tr-tol').fill('1'); await p.click('#tr-conv'); await p.waitForTimeout(800);
s = await etat(); const c = s.esquisse.entites.find((e) => e.type === 'courbe' && e.depuis);
const m2 = s.modules.find((x) => x.typo === 'bandeau');
ok('courbe à points de contrôle', !!c, c && `${c.pts.length} points, écart ${c.depuis.ecart} mm`);
ok('le bandeau suit la courbe', m2.source === c.id);
ok('trait brut gardé, caché', s.esquisse.entites.find((e) => e.id === tr.id)?.masque === true);
await p.screenshot({ path: '/tmp/t/p1-dessin.png' });
// tirer le point de contrôle du milieu : repérer sa poignée (rect blanc)
const poignees = await p.locator('#ds-svg rect[fill="#fff"]').all();
ok('poignées visibles', poignees.length === c.pts.length, `${poignees.length}`);
const k = Math.floor(poignees.length / 2), bb = await poignees[k].boundingBox();
const avant = JSON.stringify(m2.params.trace.pts.slice(0, 5)) + m2.params.trace.pts.length;
const largeurAvant = m2.params.largeur;
await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down();
for (let i = 1; i <= 10; i++) await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2 + i * 12);
await p.waitForTimeout(200);
await p.screenshot({ path: '/tmp/t/p1-tirer.png' });
await p.mouse.up(); await p.waitForTimeout(800);
s = await etat(); const c2 = s.esquisse.entites.find((e) => e.id === c.id), m3 = s.modules.find((x) => x.typo === 'bandeau');
ok('point déplacé', JSON.stringify(c2.pts[k]) !== JSON.stringify(c.pts[k]), `${c.pts[k]} → ${c2.pts[k]}`);
ok('le bandeau s’est recalculé', JSON.stringify(m3.params.trace.pts) !== JSON.stringify(m2.params.trace.pts), `profondeur ${m2.params.profondeur} → ${m3.params.profondeur}`);
// annuler
await p.keyboard.press('Control+z'); await p.waitForTimeout(800);
s = await etat(); ok('Ctrl+Z remet le point', JSON.stringify(s.esquisse.entites.find((e) => e.id === c.id).pts[k]) === JSON.stringify(c.pts[k]));
// 3D
await p.click('[data-onglet="3d"]'); await p.waitForTimeout(1500);
await p.screenshot({ path: '/tmp/t/p1-3d.png' });
const ctl = await p.locator('#controle, .controle, [class*="controle"]').first().textContent().catch(() => '');
console.log('contrôle :', ctl.replace(/\s+/g, ' ').slice(0, 160));
console.log('erreurs', err.slice(0, 6));
await b.close();
