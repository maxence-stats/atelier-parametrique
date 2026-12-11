import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
const URL = process.argv[2];
const b = await chromium.launch({executablePath:'/usr/bin/google-chrome'});
const p = await b.newPage({viewport:{width:1280,height:800}});
const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
await p.route(/^https?:\/\/(?!localhost)/, r=>r.abort());
await p.goto(URL); await p.waitForTimeout(2500);
await p.evaluate(()=>localStorage.clear());
await p.click('[data-onglet="croquis"]'); await p.waitForTimeout(800);
await p.screenshot({path:'/tmp/cq/0.png'});
const z = await p.locator('#vue-croquis canvas').boundingBox();
const cx = z.x+z.width/2, cy = z.y+z.height/2;
const trace = async (pts) => { await p.mouse.move(...pts[0]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...q, {steps:4}); await p.mouse.up(); await p.waitForTimeout(150); };
// rectangle fermé
await trace([[cx-200,cy-120],[cx+150,cy-120],[cx+150,cy+120],[cx-200,cy+120],[cx-199,cy-117]]);
const d1 = await p.evaluate(()=>{const d=window.__croquis3d.d; return {n:d.traits.length, ferme:d.traits[0]?.ferme}});
console.log('rect', d1);
// arête verticale à droite
await p.click('[data-o="arete"]');
await trace([[cx+150,cy+120],[cx+152,cy+20],[cx+151,cy-120]]);
await p.waitForTimeout(800);
const d2 = await p.evaluate(()=>{const d=window.__croquis3d.d; const pl=d.plans.find(x=>x.id===d.actif); return {plans:d.plans.length, actif:pl.nom, o:pl.o, u:pl.u, v:pl.v, angle:pl.angle}});
console.log('arete', JSON.stringify(d2), 'coin rect', await p.evaluate(()=>{const d=window.__croquis3d.d; return JSON.stringify(d.traits.find(t=>t.arete).pts)}));
await p.screenshot({path:'/tmp/cq/1.png'});
// dessiner sur la face de côté
await trace([[cx-150,cy+100],[cx-150,cy-100],[cx+100,cy-60],[cx+100,cy+100]]);
// tourner avec la boule
const bo = await p.locator('.cq-boule').boundingBox();
await p.mouse.move(bo.x+46,bo.y+46); await p.mouse.down(); await p.mouse.move(bo.x+46-70,bo.y+46-40,{steps:10}); await p.mouse.up();
await p.waitForTimeout(300);
await p.screenshot({path:'/tmp/cq/2.png'});
// zoom molette + décaler clic droit
await p.mouse.move(cx,cy); await p.mouse.wheel(0,-300); await p.waitForTimeout(200);
await p.mouse.down({button:'right'}); await p.mouse.move(cx+80,cy+40,{steps:5}); await p.mouse.up({button:'right'});
await p.waitForTimeout(300);
await p.screenshot({path:'/tmp/cq/3.png'});
// angle +15
await p.click('[data-g="15"]').catch(e=>console.log('pas de pilule')); await p.waitForTimeout(700);
console.log('angle', await p.evaluate(()=>{const d=window.__croquis3d.d; return d.plans.find(x=>x.id===d.actif).angle}));
// annuler
await p.click('[data-a="annuler"]'); await p.waitForTimeout(400);
console.log('après annuler', await p.evaluate(()=>{const d=window.__croquis3d.d; return [d.traits.length, d.plans.find(x=>x.id===d.actif).angle]}));
// face + gomme
await p.click('[data-a="face"]'); await p.waitForTimeout(700);
await p.click('[data-o="gomme"]');
const avant = await p.evaluate(()=>window.__croquis3d.d.traits.length);
// trouver un point écran d'un trait du plan actif
const pt = await p.evaluate(()=>{const c=window.__croquis3d; const l=c.groupeTraits.children.find(l=>l.userData.trait.plan===c.d.actif && !l.userData.trait.arete); const [x,y]=c.versEcran(l.userData.pts[1]); const r=c.zone.getBoundingClientRect(); return [r.left+x,r.top+y]});
await p.mouse.click(pt[0],pt[1]); await p.waitForTimeout(300);
console.log('gomme', avant, '→', await p.evaluate(()=>window.__croquis3d.d.traits.length));
// plans list
await p.click('[data-a="plans"]'); await p.waitForTimeout(200);
await p.screenshot({path:'/tmp/cq/4.png'});
await p.click('[data-p="+sol"]'); await p.waitForTimeout(700);
await p.click('[data-o="arete"]');
await trace([[cx-200,cy],[cx,cy+3],[cx+200,cy]]); await p.waitForTimeout(700);
console.log('sol→face', JSON.stringify(await p.evaluate(()=>{const d=window.__croquis3d.d; const pl=d.plans.find(x=>x.id===d.actif); return {nom:pl.nom,u:pl.u,v:pl.v}})));
await p.screenshot({path:'/tmp/cq/5.png'});
console.log('erreurs', errs);
await b.close();
