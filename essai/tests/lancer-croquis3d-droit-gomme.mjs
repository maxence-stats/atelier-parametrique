import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
const b = await chromium.launch({executablePath:'/usr/bin/google-chrome'});
const p = await b.newPage({viewport:{width:1536,height:730}});
const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
await p.route(/^https?:\/\/(?!localhost)/, r=>r.abort());
await p.goto(process.argv[2]); await p.waitForTimeout(2500);
await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(2500);
await p.click('[data-onglet="croquis"]'); await p.waitForTimeout(800);
const z = await p.locator('#vue-croquis canvas').boundingBox(); const cx=z.x+z.width/2, cy=z.y+z.height/2;
const E=(f,a)=>p.evaluate(f,a);
const trace = async (pts) => { await p.mouse.move(...pts[0]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...q,{steps:4}); await p.mouse.up(); await p.waitForTimeout(120); };
const der = () => E(()=>{const t=window.__croquis3d.d.traits.at(-1); return {droit:!!t.droit, ferme:!!t.ferme, n:t.pts.length};});
const bruit=(i)=>Math.sin(i*2.7)*4;
console.log('bouton', await p.locator('[data-a="droit"] span').textContent());
// 1 rectangle tremblé
await trace([[cx-400,cy-150],[cx-300,cy-147],[cx-200,cy-152],[cx-198,cy-60],[cx-300,cy-57],[cx-402,cy-62],[cx-398,cy-146]]);
console.log('1 rect', await der());
// 2 rond tremblé
await trace(Array.from({length:31},(_,i)=>[cx-50+70*Math.cos(i/30*6.283)+bruit(i), cy-100+70*Math.sin(i/30*6.283)+bruit(i+3)]));
console.log('2 rond', await der());
// 3 forme en D : droite verticale + arc
const D=[[cx+150,cy-170],[cx+150,cy-100],[cx+150,cy-30]]; for(let i=1;i<=20;i++){const a=-Math.PI/2+i/20*Math.PI; D.push([cx+150+70*Math.cos(a)+bruit(i), cy-100-70*Math.sin(a)]);}
D.push([cx+152,cy-168]); await trace(D);
console.log('3 D', await der());
// 4 courbe ouverte libre (S)
await trace(Array.from({length:30},(_,i)=>[cx-400+i*12, cy+80+40*Math.sin(i/5)+bruit(i)]));
console.log('4 S', await der());
// 5 L ouvert
await trace([[cx+100,cy+20],[cx+103,cy+80],[cx+99,cy+140],[cx+180,cy+143],[cx+260,cy+138]]);
console.log('5 L', await der(), 'pts', await E(()=>JSON.stringify(window.__croquis3d.d.traits.at(-1).pts)));
const nAvant = await E(()=>window.__croquis3d.d.traits.filter(t=>t.droit).length);
console.log('droit sur', nAvant, '/', await E(()=>window.__croquis3d.d.traits.length));
// coupe Droit
await p.click('[data-a="droit"]'); console.log('bouton', await p.locator('[data-a="droit"] span').textContent());
await trace([[cx+300,cy+20],[cx+303,cy+80],[cx+299,cy+140],[cx+380,cy+143]]);
console.log('6 libre', await der());
await p.click('[data-a="droit"]');
// gomme fine : ligne droite puis frotter le milieu
await trace([[cx-300,cy+220],[cx-150,cy+221],[cx,cy+220]]);
const nb=await E(()=>window.__croquis3d.d.traits.length);
await p.click('[data-o="gommefine"]');
await trace([[cx-150,cy+200],[cx-150,cy+240]]);
console.log('gomme fine', nb,'→',await E(()=>window.__croquis3d.d.traits.length), await E(()=>JSON.stringify(window.__croquis3d.d.traits.slice(-2).map(t=>[t.pts[0],t.pts.at(-1)]))));
// gomme fine sur le rectangle (ouvre le cadre)
await trace([[cx-300,cy-165],[cx-300,cy-135]]);
console.log('rect coupé', await E(()=>window.__croquis3d.d.traits.filter(t=>t.ferme).length));
await p.screenshot({path:'/tmp/cq/s16.png'}); await p.click('[data-o="crayon"]'); await p.screenshot({path:'/tmp/cq/s16b.png'});
// gomme trait : efface tout le S
const n2=await E(()=>window.__croquis3d.d.traits.length);
await p.click('[data-o="gomme"]'); await trace([[cx-400+60, cy+60],[cx-400+60, cy+110]]);
console.log('gomme trait', n2,'→',await E(()=>window.__croquis3d.d.traits.length));
// annuler
await p.click('[data-a="annuler"]'); await p.waitForTimeout(200);
console.log('annuler', await E(()=>window.__croquis3d.d.traits.length));
console.log('erreurs', errs); await b.close();
