'use strict';
const $ = id => document.getElementById(id);
const collect = I18N.collect(document.body);
let lang = null;

async function refresh() {
  const s = await window.farmer.action('mini');
  if (!s) return;
  const L = (text, ...args) => I18N.t(s.lang, text, ...args);
  if (lang !== s.lang) { lang = s.lang; collect(s.lang); }
  applyTheme(s);
  document.body.style.opacity = s.opacity / 100;
  $('state').textContent = s.blocked ? L('Пауза') : s.waiting ? L('Ждём расписания') : s.playing ? L('Игр запущено: {0}', s.playing) :
    s.status === 'online' ? L('Фарм остановлен') : L('Нет подключения');
  $('line1').textContent = s.name || L('Карточек осталось: {0}', s.left);
  $('line2').textContent = s.job ? L('Достижения: {0}', s.job.label) : L('За сеанс: карточек {0}, часов {1}', s.cards, s.hours);
  for (const b of document.querySelectorAll('[data-mode]')) b.classList.toggle('on', b.dataset.mode === s.mode);
}

for (const b of document.querySelectorAll('[data-mode]')) b.onclick = () => window.farmer.action('mode', { mode: b.dataset.mode }).then(refresh);
$('open').onclick = () => window.farmer.action('show');
$('close').onclick = () => window.farmer.action('settings', { mini: false });
refresh();
window.farmer.onChange(refresh);
setInterval(refresh, 30000);
