'use strict';
// Что делать, когда фарм закончился: перейти на следующий аккаунт или сообщить, что всё готово.

function createAutopilot({ accounts, service, switchTo, finished, delay = 5000, now = Date.now }) {
  let visited = new Set(), done = false, timer = null, farmed = false;

  async function advance() {
    timer = null;
    const current = service();
    const round = visited;
    if (!current) return;
    // Пока идёт задача с достижениями, ждём: после следующей проверки карточек попробуем снова.
    if (!accounts.queue || done || current.settings.mode !== 'cards' || current.jobRunning()) return;
    const stopAt = current.settings.stopAt;
    if (stopAt && stopAt <= now()) return;
    const last = accounts.current;
    visited.add(last);
    let id;
    while ((id = accounts.next(visited))) {
      visited.add(id);
      await switchTo(id);
      if (round !== visited || accounts.current !== id || !service()) return;
      const next = service();
      if (!next.loggedIn()) continue;
      if (stopAt) {
        const minutes = (stopAt - now()) / 60000;
        if (minutes <= 0) { await next.action('mode', { mode: 'off' }); return; }
        await next.action('timer', { minutes });
      } else if (next.settings.stopAt) await next.action('timer', { minutes: 0 });
      if (round === visited) await next.action('mode', { mode: 'cards' });
      return;
    }
    done = true;
    if (!service().loggedIn()) await switchTo(last);
    if (round === visited) finished(farmed);
  }

  return {
    cardsDone() {
      farmed = true;
      if (!accounts.queue) finished(true);
    },
    nothingLeft() {
      if (accounts.queue && !done && !timer) timer = setTimeout(() => {
        advance().catch(e => service()?.log?.(e.message));
      }, delay);
    },
    timerDone: () => finished(true),
    /** Пользователь сам сменил режим или аккаунт: круг начинается заново. */
    reset() {
      clearTimeout(timer);
      timer = null;
      visited = new Set();
      done = farmed = false;
    },
  };
}

module.exports = { createAutopilot };
