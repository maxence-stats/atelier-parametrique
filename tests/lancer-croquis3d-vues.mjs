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
for (const k of ['dessus','gauche','droite','derriere','devant','persp']) {
  await p.click(`[data-vue="${k}"]`); await p.waitForTimeout(550);
  const r = await p.evaluate(()=>{const c=window.__croquis3d; return [c.camera.position.clone().sub(c.cible).normalize().toArray().map(x=>x.toFixed(2)).join(','), c.nomAuto(c.plan())]});
  if (k!=='persp') await trace([[cx-100,cy],[cx+100,cy+30]]);
  console.log(k, r, 'traits', await p.evaluate(()=>window.__croquis3d.d.traits.length));
}
await p.screenshot({path:'/tmp/cq/v1.png'});
console.log('erreurs', errs); await b.close();
