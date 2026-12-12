import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
const URL = process.argv[2];
const b = await chromium.launch({executablePath:'/usr/bin/google-chrome'});
const p = await b.newPage({viewport:{width:1536,height:730}});
const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
await p.route(/^https?:\/\/(?!localhost)/, r=>r.abort());
await p.goto(URL); await p.waitForTimeout(2500);
await p.click('[data-onglet="croquis"]'); await p.waitForTimeout(800);
const C = () => p.evaluate(()=>window.__croquis3d);
const z = await p.locator('#vue-croquis canvas').boundingBox(); const cx=z.x+z.width/2, cy=z.y+z.height/2;
const trace = async (pts) => { await p.mouse.move(...pts[0]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...q,{steps:4}); await p.mouse.up(); await p.waitForTimeout(150); };
await trace([[cx-200,cy-80],[cx+100,cy-80]]);
await trace([[cx-200,cy+80],[cx+100,cy+80]]);
const n0 = await p.evaluate(()=>window.__croquis3d.d.traits.length);
// choisir + supprimer
await p.click('[data-o="fleche"]');
await p.mouse.click(cx-50, cy-80); await p.waitForTimeout(150);
console.log('choisis', await p.evaluate(()=>window.__croquis3d.sel.size), 'suppr actif', await p.evaluate(()=>!document.querySelector('[data-a="suppr"]').disabled));
await p.click('[data-a="suppr"]'); await p.waitForTimeout(200);
console.log('traits', n0, '→', await p.evaluate(()=>window.__croquis3d.d.traits.length));
// touche Suppr
await p.mouse.click(cx-50, cy+80); await p.keyboard.press('Delete'); await p.waitForTimeout(150);
console.log('après Suppr', await p.evaluate(()=>window.__croquis3d.d.traits.length));
await p.click('[data-a="annuler"]'); await p.waitForTimeout(300);
console.log('après annuler', await p.evaluate(()=>window.__croquis3d.d.traits.length));
// perdre la vue puis tout voir
await p.click('[data-o="main"]');
await p.mouse.move(cx,cy); await p.mouse.down(); await p.mouse.move(cx+600,cy+300,{steps:6}); await p.mouse.up();
const cible0 = await p.evaluate(()=>window.__croquis3d.cible.toArray().map(Math.round));
await p.click('[data-a="tout"]'); await p.waitForTimeout(600);
console.log('main a décalé', cible0, '→ tout voir', await p.evaluate(()=>window.__croquis3d.cible.toArray().map(Math.round)));
// zoom boutons
const d0 = await p.evaluate(()=>Math.round(window.__croquis3d.camera.position.distanceTo(window.__croquis3d.cible)));
await p.click('[data-z="-1"]'); await p.waitForTimeout(150);
console.log('zoom +', d0, '→', await p.evaluate(()=>Math.round(window.__croquis3d.camera.position.distanceTo(window.__croquis3d.cible))));
// bouton droit en plein trait → décaler
await p.click('[data-o="crayon"]');
const c1 = await p.evaluate(()=>window.__croquis3d.cible.x);
await p.mouse.move(cx,cy); await p.mouse.down(); await p.mouse.move(cx+20,cy,{steps:2});
await p.mouse.down({button:'right'}); await p.mouse.move(cx+200,cy,{steps:5}); await p.mouse.up({button:'right'}); await p.mouse.up();
console.log('décalage en cours de trait', c1 !== await p.evaluate(()=>window.__croquis3d.cible.x), 'traits', await p.evaluate(()=>window.__croquis3d.d.traits.length));
// journal
await p.click('.cq-diag-btn'); await p.mouse.move(cx,cy); await p.mouse.wheel(0,120); await p.keyboard.down('Control'); await p.keyboard.press('Equal'); await p.keyboard.up('Control');
await p.mouse.click(cx,cy,{button:'right'}); await p.waitForTimeout(200);
console.log(await p.locator('.cq-diag pre').textContent());
await p.screenshot({path:'/tmp/cq/w.png'});
console.log('erreurs', errs); await b.close();
