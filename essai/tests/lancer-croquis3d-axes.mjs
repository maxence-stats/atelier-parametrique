import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
const b = await chromium.launch({executablePath:'/usr/bin/google-chrome'});
const p = await b.newPage({viewport:{width:1536,height:730}});
const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
await p.route(/^https?:\/\/(?!localhost)/, r=>r.abort());
await p.goto(process.argv[2]); await p.waitForTimeout(2500);
await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(2500);
await p.click('[data-onglet="croquis"]'); await p.waitForTimeout(800);
const z = await p.locator('#vue-croquis canvas').boundingBox(); const cx=z.x+z.width/2, cy=z.y+z.height/2;
await p.keyboard.down('Alt'); await p.mouse.move(cx,cy); await p.mouse.down(); await p.mouse.move(cx+110,cy+90,{steps:8}); await p.mouse.up(); await p.keyboard.up('Alt');
await p.click('[data-o="persp"]');
// trait tremblé et légèrement courbe vers la droite-bas
let pts=[]; for(let k=0;k<=20;k++){ pts.push([cx-150+k*12+Math.sin(k)*4, cy+100+k*3+Math.sin(k/3)*10]); }
await p.mouse.move(...pts[0]); await p.mouse.down(); for (const q of pts.slice(1,12)) await p.mouse.move(...q);
const msg = await p.locator('.cq-info').textContent();
const apercu = await p.evaluate(()=>!!window.__croquis3d.direct && window.__croquis3d.direct.children.length);
for (const q of pts.slice(12)) await p.mouse.move(...q); await p.mouse.up(); await p.waitForTimeout(200);
console.log('pendant:', msg, 'objets aperçu', apercu);
const t1 = await p.evaluate(()=>JSON.stringify(window.__croquis3d.d.traits.at(-1)));
console.log('posé', t1, 'pastille', await p.locator('.cq-axe').isVisible());
await p.click('[data-axe="z"]'); await p.waitForTimeout(200);
console.log('corrigé Z', await p.evaluate(()=>JSON.stringify(window.__croquis3d.d.traits.at(-1))), 'nb', await p.evaluate(()=>window.__croquis3d.d.traits.length));
const avant = await p.evaluate(()=>JSON.stringify(window.__croquis3d.d.traits[0].p3));
await p.click('[data-axe="ok"]');
// second trait depuis le bout : vertical tremblé
const bout = await p.evaluate(()=>{const c=window.__croquis3d; const X=c.cible.clone().set(...c.d.traits[0].p3[1]); const [x,y]=c.versEcran(X); const r=c.zone.getBoundingClientRect(); return [r.left+x,r.top+y]});
await p.mouse.move(bout[0]+8,bout[1]+6); await p.mouse.down(); for(let k=1;k<=15;k++) await p.mouse.move(bout[0]+8+Math.sin(k)*5, bout[1]+6-k*12); await p.mouse.up(); await p.waitForTimeout(200);
console.log('vertical', await p.evaluate(()=>JSON.stringify(window.__croquis3d.d.traits.at(-1))), 'premier inchangé', avant === await p.evaluate(()=>JSON.stringify(window.__croquis3d.d.traits[0].p3)));
await p.screenshot({path:'/tmp/cq/a1.png'});
await p.click('[data-a="plans"]'); console.log('plans', await p.locator('.cq-liste button').allTextContents());
console.log('erreurs', errs); await b.close();
