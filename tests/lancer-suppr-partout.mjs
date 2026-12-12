import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
const b = await chromium.launch({executablePath:'/usr/bin/google-chrome'});
const p = await b.newPage({viewport:{width:1536,height:730}});
const errs=[]; p.on('pageerror',e=>errs.push(e.message)); const dialogs=[]; p.on('dialog',d=>{dialogs.push(d.message()); d.dismiss();});
await p.route(/^https?:\/\/(?!localhost)/, r=>r.abort());
await p.goto(process.argv[2]); await p.waitForTimeout(2500);
await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(3000);
// 3D : module choisi, curseur dans le champ de commande vide → Retour arrière
const n0 = await p.evaluate(()=>window.__nbModules());
await p.evaluate(()=>window.__choisirModule('M1'));
await p.focus('#cmd3d').catch(()=>{}); await p.keyboard.press('Backspace'); await p.waitForTimeout(300);
console.log('3D Retour arrière', n0, '→', await p.evaluate(()=>window.__nbModules()));
await p.keyboard.press('Control+z'); await p.waitForTimeout(400); console.log('après Ctrl+Z', await p.evaluate(()=>window.__nbModules()));
await p.evaluate(()=>window.__choisirModule('M1')); await p.locator('body').click({position:{x:5,y:700}}).catch(()=>{});
await p.evaluate(()=>window.__choisirModule('M1')); await p.keyboard.press('Delete'); await p.waitForTimeout(300);
console.log('3D Suppr', '→', await p.evaluate(()=>window.__nbModules()));
// Dessin
await p.click('[data-onglet="dessin"]'); await p.waitForTimeout(600);
const ne = await p.evaluate(()=>{ const c=window.__croquis3d; return null; });
const avant = await p.evaluate(()=>window.__cadSel([]));
// tracer un rectangle via commande puis le choisir
await p.evaluate(()=>{});
const box = await p.locator('#ds-svg').boundingBox();
await p.click('[data-cmd="rectangle"]'); await p.mouse.click(box.x+300,box.y+200); await p.mouse.click(box.x+500,box.y+350); await p.waitForTimeout(300); await p.keyboard.press('Escape');
const n1 = await p.evaluate(()=>window.__cadSel([]));
const id = await p.evaluate(()=>{ return null; });
await p.mouse.click(box.x+300,box.y+275); await p.waitForTimeout(200);
await p.focus('#cad-saisie'); await p.keyboard.press('Backspace'); await p.waitForTimeout(300);
console.log('Dessin', n1, '→', await p.evaluate(()=>window.__cadSel(undefined) ));
// Croquis
await p.click('[data-onglet="croquis"]'); await p.waitForTimeout(700);
const z = await p.locator('#vue-croquis canvas').boundingBox(); const cx=z.x+z.width/2, cy=z.y+z.height/2;
await p.mouse.move(cx-100,cy); await p.mouse.down(); await p.mouse.move(cx+100,cy,{steps:6}); await p.mouse.up();
await p.click('[data-o="fleche"]'); await p.mouse.click(cx,cy); await p.focus('#cad-saisie').catch(()=>{});
await p.keyboard.press('Backspace'); await p.waitForTimeout(200);
console.log('Croquis', await p.evaluate(()=>window.__croquis3d.d.traits.length), 'message:', JSON.stringify(await p.locator('.cq-info').textContent()));
console.log('dialogues', dialogs, 'erreurs', errs); await b.close();
