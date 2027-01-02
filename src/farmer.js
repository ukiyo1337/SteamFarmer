'use strict';
// Логика фарма. Клиент Steam и fetch передаются снаружи, чтобы модуль можно было тестировать.
const { EventEmitter } = require('events');
const i18n = require('../ui/i18n');

const MAX_GAMES = 32;                 // лимит Steam на одновременно "запущенные" игры
const CHECK_MS = 10 * 60 * 1000;      // как часто проверять остаток карточек
const RETRY_MS = 60 * 1000;          // первая пауза после ошибки, дальше удваивается
const RETRY_MAX_MS = 30 * 60 * 1000;
const GAP_MIN = 1;                   // разрыв между тиками больше минуты: компьютер спал

/** Разбор одной страницы /badges. Бросает ошибку, если это не страница значков. */
function parseBadges(html) {
  if (!/badge_row|badges_sheet/.test(html) || /g_steamID\s*=\s*false/.test(html)) {
    throw new Error('Steam не отдал страницу значков (сессия истекла или лимит запросов)');
  }
  const games = [];
  for (const row of html.split(/class="badge_row[ "]/).slice(1)) {
    const id = row.match(/\/gamecards\/(\d+)/);
    const drops = row.match(/(\d+) card drops? remaining/);
    if (!id || !drops) continue;
    const title = row.match(/class="badge_title">\s*([^<]+)/);
    games.push({ appid: Number(id[1]), drops: Number(drops[1]), name: title ? decode(title[1].replace(/&nbsp;/g, ' ').trim()) : '' });
  }
  const pages = [...html.matchAll(/[?&]p=(\d+)/g)].map(m => Number(m[1]));
  return { games, pages: Math.max(1, ...pages) };
}

function decode(s) {
  return s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

class Farmer extends EventEmitter {
  constructor({ client, settings, save, fetchImpl = fetch, now = Date.now }) {
    super();
    this.client = client;
    this.settings = settings;
    this.save = save;
    this.fetch = fetchImpl;
    this.now = now;
    this.library = new Map();   // appid -> {appid, name, minutes}
    this.queue = [];            // игры с оставшимися карточками
    this.playing = [];
    this.online = false;
    this.blocked = false;
    this.cookies = null;
    this.nextCheck = 0;
    this.failures = 0;
    this.lastTick = now();
    this.session = 0;
    this.checkId = 0;
    this.busy = false;
    this.checked = false;       // получен ли хотя бы раз список карточек
    this.fresh = false;         // есть непросмотренный результат проверки карточек
    this.solo = false;          // «все сразу» ничего не даёт: пробуем по одной
    this.logs = [];
  }

  tr(text, ...args) {
    return i18n.t(this.settings.lang, text, ...args);
  }

  log(text) {
    this.logs.push({ t: this.now(), text });
    if (this.logs.length > 100) this.logs.shift();
    this.emit('log', text);
  }

  setOnline(value) {
    if (!value) this.invalidate();
    this.online = value;
    this.playing = [];          // после переподключения Steam ничего не помнит
    if (value) this.apply();
  }

  setBlocked(value) {
    if (value === this.blocked) return;
    this.blocked = value;
    this.playing = [];
    this.log(this.tr(value ? 'Аккаунт играет на другом устройстве, фарм на паузе' : 'Игра на другом устройстве закрыта, продолжаю'));
    this.apply();
  }

  setMode(mode) {
    if (!['off', 'idle', 'cards'].includes(mode)) return;
    this.checkId++;
    this.busy = false;
    this.settings.mode = mode;
    this.save();
    this.log(this.tr({ off: 'Фарм остановлен', idle: 'Запущен фарм часов', cards: 'Запущен фарм карточек' }[mode]));
    if (mode === 'cards') { this.nextCheck = 0; this.checked = false; this.solo = false; }
    this.apply();
  }

  /** Какие игры должны быть запущены прямо сейчас. */
  plan() {
    const s = this.settings;
    if (!this.online || this.blocked || s.mode === 'off' || !inSchedule(s, this.now())) return [];
    const max = this.limit();
    if (s.mode === 'cards') {
      const warm = s.warmHours * 60;
      const queue = this.candidates();
      if (s.parallel && !this.solo && queue.length) return queue.slice(0, max).map(g => g.appid);
      // Пока есть игры, которым ещё не давали шанса, отложенные ждут своей очереди.
      const untried = queue.some(g => !g.stuckAt);
      const ready = queue.find(g => this.minutes(g.appid) >= warm && !(untried && g.stuckAt));
      if (ready) return [ready.appid];
      if (queue.length) return queue.slice(0, max).map(g => g.appid);
      if (!(this.checked && s.idleAfterCards)) return [];
    }
    return s.selected
      .filter(id => !s.targets[id] || this.minutes(id) < s.targets[id] * 60)
      .slice(0, max);
  }

  /** Свой статус занимает один из 32 слотов. */
  limit() {
    return Math.min(this.settings.maxGames || MAX_GAMES, this.settings.title ? MAX_GAMES - 1 : MAX_GAMES);
  }

  /** Очередь без чёрного списка; пока приоритетные игры дают карточки, то только они. */
  candidates() {
    const s = this.settings;
    const list = this.sorted().filter(g => !s.blacklist.includes(g.appid));
    const top = list.filter(g => s.priority.includes(g.appid) && !g.stuckAt);
    return top.length ? top : list;
  }

  /**
   * Игры, долго не дающие карточек, уступают место следующим и встают в конец очереди.
   * Вызывается только после свежей проверки, чтобы не убрать игру с ещё не замеченным выпадением.
   */
  rotate() {
    const s = this.settings;
    const limit = (s.rotateHours || 0) * 60;
    if (!this.fresh || !this.playing.length || s.mode !== 'cards') return;
    this.fresh = false;
    if (!limit) return;
    const running = this.queue.filter(g => this.playing.includes(g.appid));
    const stuck = running.filter(g => g.idle >= limit);
    if (!stuck.length) return;
    const waiting = this.queue.some(g => !this.playing.includes(g.appid) && !s.blacklist.includes(g.appid));
    if (waiting) {
      for (const g of stuck) Object.assign(g, { stuckAt: this.now(), idle: 0 });
      this.log(stuck.length === 1 ? this.tr('«{0}»: долго нет карточек, перехожу к следующей игре', stuck[0].name) :
        this.tr('Игр без карточек: {0}. Меняю их на следующие', stuck.length));
    } else if (s.parallel && !this.solo && running.length > 1 && stuck.length === running.length) {
      // Менять не на что: все игры уже запущены. Остаётся пробовать их по одной.
      this.solo = true;
      for (const g of running) g.idle = 0;
      this.log(this.tr('Все сразу давно ничего не дают, пробую по одной по кругу'));
    }
    this.apply();
  }

  sorted() {
    const s = this.settings;
    const rank = g => (s.priority.includes(g.appid) ? 0 : 1);
    return [...this.queue].sort((a, b) => (a.stuckAt || 0) - (b.stuckAt || 0) || rank(a) - rank(b) ||
      (s.order === 'fewest' ? a.drops - b.drops : 0));
  }

  minutes(appid) {
    return this.library.get(appid)?.minutes || 0;
  }

  apply() {
    const next = this.plan();
    const title = next.length ? this.settings.title : '';
    if (next.join() === this.playing.join() && title === this.sentTitle) return;
    // Если играют на другом устройстве, ничего не отправляем, чтобы не выкинуть пользователя из игры.
    if (this.online && !this.blocked) this.client.gamesPlayed(title ? [title, ...next] : next);
    this.playing = next;
    this.sentTitle = title;
    this.since = this.now();
    this.emit('change');
  }

  /** Вызывается раз в несколько секунд. */
  async tick() {
    const now = this.now();
    const passed = (now - this.lastTick) / 60000;
    this.lastTick = now;
    if (passed > GAP_MIN) {
      // Время сна не засчитываем и заново отправляем список игр.
      this.log(this.tr('Был перерыв в работе (сон компьютера), это время не засчитано'));
      this.since = now;
      this.playing = [];
    } else if (this.online && !this.blocked) {
      for (const id of this.playing) {
        const game = this.library.get(id);
        if (game) game.minutes += passed;
      }
      if (this.playing.length) this.emit('hours', this.playing.length * passed / 60);
      const s = this.settings;
      // Время без выпадений считаем только после прогрева: раньше карточки и не должны падать.
      if (s.mode === 'cards') {
        for (const g of this.queue) {
          if (this.playing.includes(g.appid) && this.minutes(g.appid) >= s.warmHours * 60) g.idle = (g.idle || 0) + passed;
        }
      }
      if (s.mode === 'cards' && s.parallel && s.restartMinutes > 0 && this.playing.length > 1 &&
          now - this.since >= s.restartMinutes * 60000) {
        // Карточки иногда выпадают при закрытии игры. Запустим снова на следующем тике.
        this.client.gamesPlayed([]);
        this.playing = [];
        return;
      }
      if (this.settings.mode === 'cards' && now >= this.nextCheck) await this.checkCards();
    }
    this.apply();
    this.rotate();
  }

  async page(number) {
    const url = `https://steamcommunity.com/profiles/${this.client.steamID.getSteamID64()}/badges/?l=english&p=${number}`;
    const res = await this.fetch(url, {
      headers: { Cookie: [...this.cookies, 'Steam_Language=english'].join('; ') },
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw new Error(this.tr('steamcommunity.com ответил {0}', res.status));
    return parseBadges(await res.text());
  }

  async checkCards() {
    if (this.busy || !this.cookies) return;
    const request = ++this.checkId;
    this.busy = true;
    this.nextCheck = this.now() + (this.settings.checkMinutes ? this.settings.checkMinutes * 60000 : CHECK_MS);
    try {
      const first = await this.page(1);
      if (request !== this.checkId) return;
      const found = [...first.games];
      for (let p = 2; p <= first.pages; p++) {
        await new Promise(r => setTimeout(r, 1500)); // бережём лимиты Steam
        if (request !== this.checkId) return;
        found.push(...(await this.page(p)).games);
        if (request !== this.checkId) return;
      }
      await this.loadLibrary();
      if (request !== this.checkId) return;
      this.mergeQueue(found.filter(g => g.drops > 0));
      this.failures = 0;
    } catch (err) {
      if (request !== this.checkId) return;
      const delay = Math.min(RETRY_MS * 2 ** this.failures++, RETRY_MAX_MS);
      this.nextCheck = this.now() + delay;
      this.log(this.tr('Не удалось проверить карточки: {0}. Повтор через {1} мин', this.tr(err.message), delay / 60000));
      if (this.online) { this.cookies = null; this.client.webLogOn(); }
    } finally {
      if (request === this.checkId) this.busy = false;
    }
  }

  /** Обновляет очередь, сохраняя порядок уже известных игр. */
  mergeQueue(found) {
    const had = this.checked && this.candidates().length > 0;
    const fresh = new Map(found.map(g => [g.appid, g]));
    const merged = [];
    for (const old of this.queue) {
      const g = fresh.get(old.appid);
      if (!g) { this.log(this.tr('«{0}»: все карточки получены', old.name)); this.emit('drop', old.name, old.drops); continue; }
      if (g.drops < old.drops) {
        this.log(this.tr('«{0}»: выпало карточек: {1}, осталось {2}', old.name, old.drops - g.drops, g.drops));
        this.emit('drop', old.name, old.drops - g.drops);
        merged.push({ ...old, ...g, idle: 0, stuckAt: 0 });
      } else merged.push({ ...old, ...g });
      fresh.delete(old.appid);
    }
    merged.push(...fresh.values());
    if (!this.checked) {
      const total = merged.reduce((n, g) => n + g.drops, 0);
      this.log(total ? this.tr('Найдено карточек к выпадению: {0} в играх: {1}', total, merged.length) : this.tr('Карточек к выпадению нет'));
    }
    this.queue = merged;
    this.checked = this.fresh = true;
    const left = this.candidates().length;
    if (had && !left && this.settings.mode === 'cards') this.emit('done');
    this.apply();
    if (!left && this.settings.mode === 'cards') this.emit('nothing');
  }

  loadLibrary() {
    const session = this.session;
    return new Promise((resolve, reject) => {
      this.client.getUserOwnedApps(this.client.steamID, { includePlayedFreeGames: true }, (err, res) => {
        if (session !== this.session) return resolve(false);
        if (err) return reject(err);
        if (!Array.isArray(res?.apps)) return reject(new Error('Missing Steam library data'));
        for (const a of res.apps) {
          if (!Number.isInteger(a?.appid) || typeof a.name !== 'string') continue;
          // Локальный счётчик может опережать Steam, поэтому берём максимум.
          const minutes = Math.max(a.playtime_forever || 0, this.minutes(a.appid));
          this.library.set(a.appid, { appid: a.appid, name: a.name, minutes, ...(a.playtime_2weeks>0?{recentMinutes:a.playtime_2weeks}:{}), last: a.rtime_last_played || 0 });
        }
        resolve(true);
      });
    });
  }

  /** Новый предмет в инвентаре: проверить скоро, но не сбивая паузу после ошибок. */
  newItems() {
    if (!this.failures) this.nextCheck = Math.min(this.nextCheck, this.now() + 10000);
  }

  invalidate() {
    this.session++;
    this.checkId++;
    this.busy = false;
    this.cookies = null;
    this.nextCheck = 0;
  }

  reset() {
    this.invalidate();
    this.library.clear();
    this.queue = [];
    this.playing = [];
    this.online = this.blocked = this.checked = this.fresh = this.solo = false;
    this.cookies = null;
    this.nextCheck = this.failures = 0;
  }
}

/** Разрешён ли фарм сейчас. Интервал может переходить через полночь. */
function inSchedule(s, time) {
  if (!s.schedule) return true;
  const d = new Date(time);
  const now = d.getHours() * 60 + d.getMinutes();
  const [from, to] = [s.from, s.to].map(t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)));
  return from <= to ? now >= from && now < to : now >= from || now < to;
}

module.exports = { Farmer, parseBadges, inSchedule, MAX_GAMES };
