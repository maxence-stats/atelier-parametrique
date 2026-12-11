import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
const b = await chromium.launch({executablePath:'/usr/bin/google-chrome'});
const p = await b.newPage({viewport:{width:1536,height:730}});
const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
await p.route(/^https?:\/\/(?!localhost)/, r=>r.abort());
await p.goto(process.argv[2]); await p.waitForTimeout(2500);
await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(2500);
await p.click('[data-onglet="croquis"]'); await p.waitForTimeout(800);
const z = await p.locator('#vue-croquis canvas').boundingBox(); const cx=z.x+z.width/2, cy=z.y+z.height/2;
const trace = async (pts) => { await p.mouse.move(...pts[0]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...q,{steps:5}); await p.mouse.up(); await p.waitForTimeout(150); };
await trace([[cx-200,cy],[cx+200,cy]]);
// tourner
await p.keyboard.down('Alt'); await p.mouse.move(cx,cy+150); await p.mouse.down(); await p.mouse.move(cx+150,cy+100,{steps:6}); await p.mouse.up(); await p.keyboard.up('Alt'); await p.waitForTimeout(200);
await p.click('[data-o="libre"]');
// partir du bout droit du trait
const bout = await p.evaluate(()=>{const c=window.__croquis3d; const l=c.groupeTraits.children[0]; const X=l.userData.pts[l.userData.pts.length-1]; const [x,y]=c.versEcran(X); const r=c.zone.getBoundingClientRect(); return [r.left+x,r.top+y]});
await trace([bout,[bout[0]+10,bout[1]-150],[bout[0]+40,bout[1]-250]]);
const r = await p.evaluate(()=>{const c=window.__croquis3d; const t=c.d.traits[1]; const pl=c.plan(t.plan); const X=c.versMonde(pl,t.pts[0]); return {plans:c.d.plans.length, libre:pl.libre, debut:X.toArray().map(Math.round), liste:null}});
console.log('3D libre', JSON.stringify(r));
await p.click('[data-a="plansvis"]'); await p.waitForTimeout(200);
console.log('plans cachés', await p.evaluate(()=>window.__croquis3d.groupePlan.children.length), await p.locator('[data-a="plansvis"] span').textContent());
await p.screenshot({path:'/tmp/cq/l1.png'});
await p.click('[data-a="plans"]'); console.log('liste', await p.locator('.cq-liste button').allTextContents());
console.log('erreurs', errs); await b.close();
