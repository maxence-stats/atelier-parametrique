// Menu « Lequel ? » sous le curseur (comme Rhino) quand plusieurs objets se superposent sous un clic.
// Survol d'une ligne = surbrillance (survol(i), survol(null) en sortant), clic ou touche 1…9 = choix, Échap ou clic ailleurs = rien.
export function menuChoix(x, y, libelles, survol = () => {}) {
  document.querySelector('.menu-choix')?.dispatchEvent(new Event('fermer'));
  return new Promise((resoudre) => {
    const m = document.createElement('div');
    m.className = 'menu-choix';
    m.innerHTML = '<div class="titre">Lequel ?</div>' + libelles.map((t, i) => `<button data-i="${i}"><b>${i + 1}</b> ${t}</button>`).join('');
    document.body.append(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(4, Math.min(x + 10, innerWidth - r.width - 4)) + 'px';
    m.style.top = Math.max(4, Math.min(y + 10, innerHeight - r.height - 4)) + 'px';
    let fini = false;
    const fin = (v) => {
      if (fini) return; fini = true;
      m.remove(); survol(null);
      window.removeEventListener('keydown', touche, true); window.removeEventListener('pointerdown', dehors, true);
      resoudre(v);
    };
    const touche = (e) => {
      if (e.key === 'Escape') fin(null);
      else if (/^[1-9]$/.test(e.key) && +e.key <= libelles.length) fin(+e.key - 1);
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    const dehors = (e) => { if (!m.contains(e.target)) fin(null); };
    m.addEventListener('fermer', () => fin(null));
    m.addEventListener('pointerover', (e) => { const b = e.target.closest('[data-i]'); if (b) survol(+b.dataset.i); });
    m.addEventListener('pointerleave', () => survol(null));
    m.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); const b = e.target.closest('[data-i]'); if (b) fin(+b.dataset.i); });
    m.addEventListener('pointerup', (e) => e.stopPropagation());
    window.addEventListener('keydown', touche, true);
    setTimeout(() => { if (!fini) window.addEventListener('pointerdown', dehors, true); }, 0);
  });
}
