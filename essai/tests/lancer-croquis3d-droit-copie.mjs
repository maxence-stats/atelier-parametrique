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
let seed=3; const rnd=()=>{seed=(seed*16807)%2147483647; return (seed/2147483647-0.5)*8;};
// rectangle tremblé un peu penché
const C=[[cx-200,cy-110],[cx+160,cy-100],[cx+150,cy+110],[cx-205,cy+100]]; const pts=[];
for (let i=0;i<4;i++){ const a=C[i], b2=C[(i+1)%4]; for(let k=0;k<12;k++) pts.push([a[0]+(b2[0]-a[0])*k/12+rnd(), a[1]+(b2[1]-a[1])*k/12+rnd()]); }
pts.push([C[0][0]+6,C[0][1]+8]);
await p.mouse.move(...pts[0]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...q,{steps:2}); await p.mouse.up(); await p.waitForTimeout(200);
const t = await E(()=>window.__croquis3d.d.traits[0]);
console.log('rectangle', t.ferme, t.droit, JSON.stringify(t.pts));
// trait courbe (arc) : ne doit pas être redressé
const arc=[]; for(let k=0;k<=30;k++){ const a=Math.PI*k/30; arc.push([cx-150+150*(1-Math.cos(a)), cy+180-60*Math.sin(a)]); }
await p.mouse.move(...arc[0]); await p.mouse.down(); for (const q of arc.slice(1)) await p.mouse.move(...q); await p.mouse.up(); await p.waitForTimeout(200);
console.log('arc redressé ?', await E(()=>!!window.__croquis3d.d.traits[1].droit), 'pts', await E(()=>window.__croquis3d.d.traits[1].pts.length));
// profondeur
console.log('prof visible', await p.locator('.cq-prof').isVisible(), await p.locator('.cq-prof').textContent());
await p.click('[data-pf="pave"]'); await p.click('[data-k="5"]'); await p.click('[data-k="6"]'); await p.click('[data-k="0"]'); await p.click('[data-k="ok"]');
console.log('plan actif', await E(()=>{const c=window.__croquis3d; const R=c.repere(c.plan()); return [c.nomAuto(c.plan()), R.o.dot(R.n)]}));
// dupliquer le rectangle en profondeur
await p.click('[data-vue="persp"]'); await p.waitForTimeout(600);
await p.click('[data-o="fleche"]');
const ptR = await E(()=>{const c=window.__croquis3d; const l=c.groupeTraits.children.find(o=>o.userData.trait.id===c.d.traits[0].id); const [x,y]=c.versEcran(l.userData.pts[3]); const r=c.zone.getBoundingClientRect(); return [r.left+x,r.top+y]});
await p.mouse.click(...ptR); await p.waitForTimeout(150);
console.log('copie visible', await p.locator('.cq-copie').isVisible());
await p.click('[data-c="dup"]');
await p.mouse.move(cx,cy); await p.mouse.down(); await p.mouse.move(cx+40,cy+60,{steps:6}); await p.mouse.up();
console.log('dist glissée', await E(()=>window.__croquis3d.dec?.dist));
await p.click('[data-dv="pave"]'); await p.click('[data-k="5"]'); await p.click('[data-k="6"]'); await p.click('[data-k="0"]'); await p.click('[data-k="ok"]');
await p.click('[data-dv="ok"]'); await p.waitForTimeout(200);
const r = await E(()=>{const c=window.__croquis3d; return c.d.traits.filter(t=>t.pts?.length===4).map(t=>{const R=c.repere(c.plan(t.plan)); return [t.id, Math.round(R.o.dot(R.n)), JSON.stringify(t.pts[0])]})});
console.log('rectangles', JSON.stringify(r));
await p.screenshot({path:'/tmp/cq/d1.png'});
// annuler la copie
await p.click('[data-a="annuler"]'); await p.waitForTimeout(300);
console.log('après annuler', await E(()=>window.__croquis3d.d.traits.length));
console.log('erreurs', errs); await b.close();
