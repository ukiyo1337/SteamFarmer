'use strict';
// Общее для главного и мини-окна: темы и цвет акцента.
let frameTheme;
function applyTheme({ theme, accent, accentColor }) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.accent = accent;
  if(frameTheme!==theme && !document.body.classList.contains('mini')){
    const css=getComputedStyle(root);
    const hex=k=>css.getPropertyValue(k).trim().replace(/^#(.)(.)(.)$/,'#$1$1$2$2$3$3');
    const pair=hex('--bg')+':'+hex('--text');
    if(/^#[\da-f]{6}:#[\da-f]{6}$/i.test(pair))window.chrome?.webview?.postMessage('frame:'+pair);
    frameTheme=theme;
  }
  for (const name of ['--accent', '--on']) root.style.removeProperty(name);
  if (accent !== 'custom') return;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(accentColor.slice(i, i + 2), 16));
  root.style.setProperty('--accent', accentColor);
  // Тёмный или светлый текст на кнопках, в зависимости от яркости выбранного цвета.
  root.style.setProperty('--on', 0.299 * r + 0.587 * g + 0.114 * b > 120 ? '#140f08' : '#ffffff');
}
