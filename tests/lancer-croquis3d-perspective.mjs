import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
const b = await chromium.launch({executablePath:'/usr/bin/google-chrome'});
const p = await b.newPage({viewport:{width:1536,height:730}});
const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
await p.route(/^https?:\/\/(?!localhost)/, r=>r.abort());
await p.goto(process.argv[2]); await p.waitForTimeout(2500);
await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(2500);
await p.click('[data-onglet="croquis"]'); await p.waitForTimeout(800);
const z = await p.locator('#vue-croquis canvas').boundingBox(); const cx=z.x+z.width/2, cy=z.y+z.height/2;
// vue 3/4 plongeante
await p.keyboard.down('Alt'); await p.mouse.move(cx,cy); await p.mouse.down(); await p.mouse.move(cx+110,cy+90,{steps:8}); await p.mouse.up(); await p.keyboard.up('Alt');
await p.click('[data-o="persp"]');
const ecr = (P) => p.evaluate((P)=>{const c=window.__croquis3d; const X=c.cible.clone().set(...P); const [x,y]=c.versEcran(X); const r=c.zone.getBoundingClientRect(); return [r.left+x,r.top+y]}, P);
const L=600, C=[[0,0,0],[L,0,0],[L,0,-L],[0,0,-L],[0,L,0],[L,L,0],[L,L,-L],[0,L,-L]];
const E=[[0,1],[1,2],[2,3],[3,0],[0,4],[1,5],[2,6],[3,7],[4,5],[5,6],[6,7],[7,4]];
let seed=1; const rnd=()=>{seed=(seed*16807)%2147483647; return (seed/2147483647-0.5)*6;};
for (const [i,j] of E) {
  const a = await ecr(C[i]), bb = await ecr(C[j]);
  const pts = Array.from({length:12},(_,k)=>[a[0]+(bb[0]-a[0])*k/11 + (k&&k<11?rnd():0), a[1]+(bb[1]-a[1])*k/11 + (k&&k<11?rnd():0)]);
  pts[0]=[a[0]+rnd()/2,a[1]+rnd()/2]; pts[11]=[bb[0]+rnd()/2,bb[1]+rnd()/2];
  await p.mouse.move(...pts[0]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...q); await p.mouse.up(); await p.waitForTimeout(80);
}
const r = await p.evaluate(()=>{const c=window.__croquis3d; const s=c.d.traits.filter(t=>t.p3); return {segs:s.length, axes:s.map(t=>t.axe).join(''), faces:c.d.traits.filter(t=>t.segs).length, sommets:c.sommets().length, coins:c.sommets().map(v=>v.toArray().map(Math.round).join(',')).slice(0,8)}});
console.log(JSON.stringify(r));
await p.screenshot({path:'/tmp/cq/p1.png'});
// extruder la face du dessus
await p.click('[data-o="extruder"]');
const top = await ecr([300,600,-300]);
await p.mouse.move(...top); await p.mouse.down(); await p.mouse.move(top[0],top[1]-60,{steps:6}); await p.mouse.up(); await p.click('[data-x="ok"]'); await p.waitForTimeout(400);
console.log('volume', await p.evaluate(()=>JSON.stringify(window.__croquis3d.d.volumes)));
await p.keyboard.down('Alt'); await p.mouse.move(cx,cy+200); await p.mouse.down(); await p.mouse.move(cx-200,cy+200,{steps:8}); await p.mouse.up(); await p.keyboard.up('Alt');
await p.screenshot({path:'/tmp/cq/p2.png'});
console.log('erreurs', errs); await b.close();
