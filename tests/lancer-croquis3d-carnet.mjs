import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
const b = await chromium.launch({executablePath:'/usr/bin/google-chrome'});
const p = await b.newPage({viewport:{width:1536,height:730}});
const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
await p.route(/^https?:\/\/(?!localhost)/, r=>r.abort());
await p.goto(process.argv[2]); await p.waitForTimeout(2500);
await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(2500);
await p.click('[data-onglet="croquis"]'); await p.waitForTimeout(800);
const z = await p.locator('#vue-croquis canvas').boundingBox(); const cx=z.x+z.width/2, cy=z.y+z.height/2;
const E=(f)=>p.evaluate(f);
const trace = async (pts) => { await p.mouse.move(...pts[0]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...q,{steps:5}); await p.mouse.up(); await p.waitForTimeout(150); };
// rectangle épais rouge
await p.click('[data-w="3"]'); await p.click('[data-coul="#e0574f"]');
await trace([[cx-250,cy-120],[cx+200,cy-120],[cx+200,cy+120],[cx-250,cy+120],[cx-248,cy-116]]);
// rond fin bleu dedans
await p.click('[data-w="1"]'); await p.click('[data-coul="#4ea3ff"]');
await trace(Array.from({length:25},(_,i)=>[cx-80+60*Math.cos(i/24*6.283), cy+60*Math.sin(i/24*6.283)+(i===24?2:0)]));
console.log('styles', await E(()=>JSON.stringify(window.__croquis3d.d.traits.map(t=>[t.c,t.w,t.ferme,t.droit]))));
// pinceau vert
await p.click('[data-o="pinceau"]'); await p.click('[data-coul="#4caf6a"]'); await p.click('[data-w="2"]');
await trace([[cx+50,cy-60],[cx+120,cy-20],[cx+160,cy+60]]);
console.log('pinceau', await E(()=>JSON.stringify(window.__croquis3d.d.traits.at(-1).pinceau)));
// stabilo jaune : traverse l'entre-deux et le rond
await p.click('[data-o="remplir"]'); await p.click('[data-coul="#f2c94c"]');
await p.mouse.click(cx+150,cy+90); await p.waitForTimeout(150); await p.mouse.click(cx-80,cy); await p.waitForTimeout(150);
console.log('remplis', await E(()=>JSON.stringify(window.__croquis3d.d.remplis)));
// extruder l'entre-deux puis matière bois
await p.click('[data-o="extruder"]');
await p.mouse.move(cx+120,cy-90); await p.mouse.down(); await p.mouse.move(cx+120,cy-150,{steps:6}); await p.mouse.up(); await p.click('.cq-ext [data-x="ok"]'); await p.waitForTimeout(400);
await p.click('[data-o="fleche"]');
const pt = await E(()=>{const c=window.__croquis3d; const m=c.groupeVolumes.children.find(o=>o.isMesh); m.geometry.computeBoundingBox(); const bb=m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld); const q=bb.getCenter(bb.min.clone()); q.x=bb.max.x-60; q.z=bb.max.z; const [x,y]=c.versEcran(q); const r=c.zone.getBoundingClientRect(); return [r.left+x,r.top+y]});
await p.mouse.click(...pt); await p.waitForTimeout(200);
console.log('matière visible', await p.locator('.cq-matiere').isVisible());
await p.click('[data-mat="bois"]'); await p.waitForTimeout(200);
console.log('volume', await E(()=>JSON.stringify(window.__croquis3d.d.volumes)));
await p.click('[data-a="lumiere"]'); await p.click('[data-a="lumiere"]'); await p.waitForTimeout(200);
console.log('lumière', await E(()=>window.__croquis3d.d.lumiere));
await p.screenshot({path:'/tmp/cq/s1.png'});
console.log('erreurs', errs); await b.close();
