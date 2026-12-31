'use strict';
// Массовое открытие и закрытие достижений: сразу или постепенно. Очередь переживает перезапуск.
const achievements = require('./achievements');
const { inSchedule } = require('./farmer');

/** Частые достижения первыми: так обычно и открывают их при обычной игре. */
async function rarity(fetchImpl, appid) {
  const res = await fetchImpl(`https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=${appid}`,
    { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(String(res.status));
  const json = await res.json();
  return new Map((json?.achievementpercentages?.achievements || []).map(a => [a.name, Number(a.percent)]));
}

function createJobs({ client, onGame, log, notify, persist = () => {}, lang = () => 'ru', onReject = () => {}, window = () => null, sleep, fetchImpl = fetch,
  tr = (s, ...a) => s.replace(/\{(\d)\}/g, (_, i) => a[i]), now = Date.now }) {
  let job = null;
  const wait = sleep || ((ms, stop) => new Promise(resolve => {
    const timer = setTimeout(resolve, ms);
    stop.wake = () => { clearTimeout(timer); resolve(); };
  }));

  /** Ждёт подключения, разрешённых часов и времени следующего открытия. false: задачу прервали. */
  async function ready(j) {
    for (;;) {
      if (j.stopped) return false;
      const hours = window();
      const pause = !client.steamID || (hours && !inSchedule({ schedule: true, ...hours }, now()));
      const left = (j.data.nextAt || 0) - now();
      j.paused = Boolean(pause);
      if (!pause && left <= 0) return true;
      await wait(pause ? 30000 : left, j);
      if (!pause) return !j.stopped;   // тестовый sleep не двигает время
    }
  }

  async function gradual(j, { appid, ids, name }) {
    const d = j.data;
    let todo = (await achievements.read(client, appid, lang())).list
      .filter(a => (!ids || ids.includes(a.id)) && a.unlocked !== d.unlock && !a.protected && !(d.unlock && a.archived));
    if (d.order === 'natural') {
      try {
        const percent = await rarity(fetchImpl, appid);
        const sign = d.unlock ? -1 : 1;
        todo.sort((a, b) => sign * ((percent.get(a.id) || 0) - (percent.get(b.id) || 0)));
      } catch { log(tr('{0}: редкость достижений недоступна, порядок как в игре', name)); }
    }
    // Одно достижение чужого DLC не должно останавливать всю игру, но два отказа подряд без успехов значат, что игра не принимает запись.
    let done = 0, refused = 0;
    for (const a of todo) {
      if (!(await ready(j))) return;
      try {
        d.changed += (await achievements.change(client, appid, [a.id], d.unlock)).changed;
        done++;
      } catch (e) {
        if (e.message !== achievements.REJECTED) throw e;
        if (!done && (++refused >= 2 || todo.length === 1)) throw e;
        continue;
      }
      await onGame(appid);
      j.label = `${name}: ${a.name}`;
      // Случайный разброс ±50%, чтобы интервалы не были одинаковыми.
      d.nextAt = now() + d.minutes * 60000 * (0.5 + Math.random());
      persist(d);
    }
  }

  async function run(j) {
    const d = j.data;
    while (d.index < d.games.length) {
      const game = d.games[d.index];
      j.label = game.name;
      try {
        if (!(await ready(j))) break;
        if (d.minutes > 0) await gradual(j, game);
        else {
          const result = await achievements.change(client, game.appid, game.ids, d.unlock);
          d.changed += result.changed;
          await onGame(game.appid, result);
          if (d.games.length > 1) d.nextAt = now() + 2000;
        }
      } catch (e) {
        if (!client.steamID && !j.stopped) continue;   // связь пропала: повторим эту игру
        d.failed++;
        if (e.message === achievements.REJECTED) onReject(game.appid);
        log(`${game.name}: ${tr(e.message)}`);
      }
      if (j.stopped) break;
      d.index++;
      persist(d);
    }
    if (job === j) job = null;
    if (j.suspended) return;          // выход из программы: очередь остаётся на диске
    persist(null);
    const summary = tr(d.unlock ? 'Открыто достижений: {0}' : 'Закрыто достижений: {0}', d.changed) +
      (d.failed ? tr(', игр с ошибкой: {0}', d.failed) : '') + (j.stopped ? tr(' (остановлено)') : '');
    log(summary);
    notify(summary);
  }

  function launch(data) {
    job = { data, label: '', stopped: false };
    job.promise = run(job);
    return job.promise;
  }

  const halt = suspended => {
    if (!job) return;
    job.stopped = true;
    job.suspended = suspended;
    job.wake?.();
  };

  return {
    state: () => job && { label: job.label, done: job.data.index, total: job.data.games.length, unlock: job.data.unlock, paused: job.paused === true },
    start(games, unlock, minutes = 0, order = 'game') {
      if (job) return { ok: false, text: tr('Дождитесь окончания текущей задачи или остановите её') };
      if (!games.length) return { ok: false, text: tr('Нет игр для обработки') };
      const data = { games, unlock, minutes, order, index: 0, changed: 0, failed: 0, nextAt: 0 };
      persist(data);
      return { ok: true, text: tr('Задача запущена'), promise: launch(data) };
    },
    resume(data) {
      if (job || !Array.isArray(data?.games) || data.index >= data.games.length) return;
      log(tr('Продолжаю очередь достижений'));
      return launch(data);
    },
    cancel: () => halt(false),
    suspend: () => halt(true),
  };
}

module.exports = { createJobs };
