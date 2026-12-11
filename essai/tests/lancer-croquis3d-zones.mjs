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
const cercle = (x,y,r) => Array.from({length:25},(_,i)=>[x+r*Math.cos(i/24*2*Math.PI), y+r*Math.sin(i/24*2*Math.PI)+(i===24?2:0)]);
await trace([[cx-250,cy-150],[cx+250,cy-150],[cx+250,cy+150],[cx-250,cy+150],[cx-248,cy-146]]);
await trace(cercle(cx-100,cy,60));
await trace(cercle(cx+120,cy,60));
console.log('fermés', await p.evaluate(()=>window.__croquis3d.d.traits.map(t=>!!t.ferme)));
await p.click('[data-o="extruder"]');
const V = () => p.evaluate(()=>JSON.stringify(window.__croquis3d.d.volumes));
// entre-deux : toucher entre les ronds et le bord
await p.mouse.move(cx,cy+110); await p.mouse.down(); await p.mouse.move(cx,cy+60,{steps:6}); await p.mouse.up(); await p.click('[data-x="ok"]'); await p.waitForTimeout(500);
console.log('entre-deux', await V());
await p.screenshot({path:'/tmp/cq/r1.png'});
// rond intérieur : il faut viser le trou à travers (vue a tourné) → revenir en face
await p.click('[data-a="face"]'); await p.waitForTimeout(700);
const pos = await p.evaluate(()=>{const c=window.__croquis3d; const t=c.d.traits[1]; const p=c.plan(t.plan); const m=t.pts.reduce((s,q)=>[s[0]+q[0]/t.pts.length,s[1]+q[1]/t.pts.length],[0,0]); const [x,y]=c.versEcran(c.versMonde(p,m)); const r=c.zone.getBoundingClientRect(); return [r.left+x,r.top+y]});
await p.mouse.move(...pos); await p.mouse.down(); await p.mouse.move(pos[0],pos[1]-80,{steps:6}); await p.mouse.up(); await p.click('[data-x="ok"]'); await p.waitForTimeout(500);
console.log('rond', await V());
// dessiner sur la face d'un volume
await p.click('[data-o="crayon"]');
await p.click('[data-a="tout"]'); await p.waitForTimeout(600);
const f = await p.evaluate(()=>{const c=window.__croquis3d; const m=c.groupeVolumes.children.find(o=>o.isMesh && o.userData.volume.trous); m.geometry.computeBoundingBox(); const b=m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld); const pt=b.getCenter(b.min.clone()); pt.y = b.max.y - 30; pt.z = b.max.z; const [x,y]=c.versEcran(pt); const r=c.zone.getBoundingClientRect(); return [r.left+x,r.top+y]});
await trace([[f[0]-60,f[1]],[f[0]+60,f[1]+5]]);
console.log('plans', await p.evaluate(()=>{const c=window.__croquis3d; return c.d.plans.map(p=>p.nom+':'+p.o.map(Math.round))}), 'actif', await p.evaluate(()=>window.__croquis3d.plan().nom), 'traits', await p.evaluate(()=>window.__croquis3d.d.traits.length));
await p.screenshot({path:'/tmp/cq/r2.png'});
console.log('erreurs', errs); await b.close();
