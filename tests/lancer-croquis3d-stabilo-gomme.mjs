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
const trace = async (pts) => { await p.mouse.move(...pts[0]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...q,{steps:6}); await p.mouse.up(); await p.waitForTimeout(150); };
// un rectangle fermé
await trace([[cx-300,cy-150],[cx-60,cy-150],[cx-60,cy+100],[cx-300,cy+100],[cx-298,cy-148]]);
await p.click('[data-o="remplir"]');
console.log('réglages visibles', await p.locator('.cq-r-stab').first().isVisible(), 'épaisseurs cachées', !(await p.locator('.cq-ep').isVisible()));
// opacité 60, épaisseur 40
await p.locator('[data-r="o"]').fill('60'); await p.locator('[data-r="lg"]').fill('40');
// couleur perso
await p.locator('.cq-perso input').evaluate((i)=>{ i.value='#22aa88'; i.dispatchEvent(new Event('input',{bubbles:true})); i.dispatchEvent(new Event('change',{bubbles:true})); });
console.log('récentes', await p.locator('.cq-recentes button').count(), await E(()=>window.__croquis3d.style.c));
// deux bandes qui se croisent + une bande en zigzag sur elle-même
await trace([[cx+50,cy-120],[cx+400,cy+120]]);
await trace([[cx+50,cy+120],[cx+400,cy-120]]);
await trace([[cx+80,cy+180],[cx+300,cy+200],[cx+90,cy+210],[cx+310,cy+230]]);
console.log('bandes', await E(()=>JSON.stringify(window.__croquis3d.d.traits.filter(t=>t.stabilo).map(t=>[t.c,t.o,t.lg]))));
console.log('surfaces stabilo', await E(()=>window.__croquis3d.groupeStabilos.children.length));
// touche dans le rectangle = remplissage avec opacité
await p.mouse.click(cx-180,cy-20); await p.waitForTimeout(200);
console.log('remplis', await E(()=>JSON.stringify(window.__croquis3d.d.remplis)));
// on écrit au crayon par-dessus : rien ne s'efface
await p.click('[data-o="crayon"]'); await trace([[cx+60,cy],[cx+380,cy+10]]);
console.log('après crayon : bandes', await E(()=>window.__croquis3d.d.traits.filter(t=>t.stabilo).length), 'remplis', await E(()=>window.__croquis3d.d.remplis.length));
await p.screenshot({path:'/tmp/cq/s18.png'});
// gomme : taille 40 efface plus large
await p.click('[data-o="gommefine"]');
console.log('taille gomme visible', await p.locator('.cq-r-gomme').isVisible());
await p.locator('[data-r="gomme"]').fill('40'); await p.mouse.move(cx+220,cy+5); 
console.log('curseur', await p.locator('.cq-curseur').evaluate(e=>e.style.width+' '+!e.hidden));
await trace([[cx+220,cy-30],[cx+220,cy+40]]);
console.log('crayon coupé en', await E(()=>window.__croquis3d.d.traits.filter(t=>!t.stabilo&&!t.ferme).map(t=>t.pts.length).join(',')));
await p.click('[data-o="fleche"]'); await p.waitForTimeout(100);
await p.screenshot({path:'/tmp/cq/s18b.png'});
await p.click('[data-onglet="3d"]'); await p.waitForTimeout(800);
console.log('dans 3D', await E(()=>window.__vue.groupeCroquis.children.length));
console.log('erreurs', errs); await b.close();
