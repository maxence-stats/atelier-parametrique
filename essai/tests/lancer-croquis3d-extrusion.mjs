import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
const URL = process.argv[2];
const b = await chromium.launch({executablePath:'/usr/bin/google-chrome'});
const p = await b.newPage({viewport:{width:1536,height:730}});
const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
await p.route(/^https?:\/\/(?!localhost)/, r=>r.abort());
await p.goto(URL); await p.waitForTimeout(2500);
await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(2500);
await p.click('[data-onglet="croquis"]'); await p.waitForTimeout(800);
const z = await p.locator('#vue-croquis canvas').boundingBox(); const cx=z.x+z.width/2, cy=z.y+z.height/2;
const trace = async (pts) => { await p.mouse.move(...pts[0]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...q,{steps:5}); await p.mouse.up(); await p.waitForTimeout(150); };
await trace([[cx-200,cy-120],[cx+150,cy-120],[cx+150,cy+120],[cx-200,cy+120],[cx-198,cy-116]]);
await p.click('[data-o="extruder"]');
// toucher le bord de la forme et tirer vers le haut
await p.mouse.move(cx+150,cy); await p.mouse.down(); await p.mouse.move(cx+150,cy-40,{steps:8}); await p.waitForTimeout(700); await p.mouse.move(cx+150,cy-120,{steps:8}); await p.mouse.up(); await p.waitForTimeout(300);
const v1 = await p.evaluate(()=>window.__croquis3d.d.volumes);
console.log('volume après tirer', JSON.stringify(v1));
await p.screenshot({path:'/tmp/cq/e1.png'});
// pas 1 + bouton +
await p.click('[data-pas="1"]'); await p.click('[data-x="plus"]');
console.log('après +1', await p.evaluate(()=>window.__croquis3d.d.volumes[0].ep), await p.locator('.cq-ext .cq-ext-v').textContent());
// pavé : 19
await p.click('[data-x="pave"]'); await p.click('[data-k="1"]'); await p.click('[data-k="9"]'); await p.click('[data-k="ok"]');
console.log('pavé 19', await p.evaluate(()=>window.__croquis3d.d.volumes[0].ep));
await p.click('[data-x="ok"]'); await p.waitForTimeout(300);
await p.screenshot({path:'/tmp/cq/e2.png'});
// annuler → 
await p.click('[data-a="annuler"]'); await p.waitForTimeout(300);
console.log('annuler', await p.evaluate(()=>JSON.stringify(window.__croquis3d.d.volumes)));
await p.click('[data-a="refaire"]'); await p.waitForTimeout(300);
// choisir le volume et supprimer
await p.click('[data-o="fleche"]');
const pt = await p.evaluate(()=>{const c=window.__croquis3d; const m=c.groupeVolumes.children.find(o=>o.isMesh); m.geometry.computeBoundingBox(); const bx=m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld); const ce=bx.getCenter(bx.min.clone()); const [x,y]=c.versEcran(ce); const r=c.zone.getBoundingClientRect(); return [r.left+x,r.top+y]});
await p.mouse.click(pt[0],pt[1]); await p.waitForTimeout(200);
console.log('choisi', await p.evaluate(()=>[...window.__croquis3d.sel]));
await p.click('[data-a="suppr"]'); await p.waitForTimeout(200);
console.log('après suppr volumes', await p.evaluate(()=>JSON.stringify(window.__croquis3d.d.volumes)), 'traits', await p.evaluate(()=>window.__croquis3d.d.traits.length));
// touches simples
const d0 = await p.evaluate(()=>Math.round(window.__croquis3d.camera.position.distanceTo(window.__croquis3d.cible)));
await p.keyboard.press('+'); await p.keyboard.press('PageUp'); await p.waitForTimeout(100);
const d1 = await p.evaluate(()=>Math.round(window.__croquis3d.camera.position.distanceTo(window.__croquis3d.cible)));
await p.keyboard.down(' '); await p.click('[data-o="crayon"]'); const c0 = await p.evaluate(()=>window.__croquis3d.cible.x);
await p.mouse.move(cx,cy); await p.mouse.down(); await p.mouse.move(cx+150,cy,{steps:5}); await p.mouse.up(); await p.keyboard.up(' ');
console.log('zoom touches', d0, '→', d1, 'espace décale', c0 !== await p.evaluate(()=>window.__croquis3d.cible.x), 'traits', await p.evaluate(()=>window.__croquis3d.d.traits.length));
console.log('erreurs', errs); await b.close();
