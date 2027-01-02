'use strict';
// Уведомления в Telegram через собственного бота пользователя.
const store = require('./store');

const TOKEN = /^\d{5,}:[\w-]{20,}$/;

function createTelegram({ file, vault, log = () => {}, fetchImpl = fetch, delay = 3000 }) {
  const saved = store.load(file) || {};
  let token = '', chat = saved.chat || null, name = saved.name || '';
  try { token = saved.secret ? vault.decrypt(saved.secret) : saved.token || ''; } catch {}
  let lines = [], timer = null, generation = 0;

  const save = () => store.save(file, !token ? {} :
    { chat, name, ...(vault.available() ? { secret: vault.encrypt(token) } : {}) });

  async function call(key, method, body) {
    const res = await fetchImpl(`https://api.telegram.org/bot${key}/${method}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
      signal: AbortSignal.timeout(20000),
    });
    const json = await res.json().catch(() => null);
    if (!json?.ok) throw new Error(String(res.status));
    return json.result;
  }

  async function flush() {
    clearTimeout(timer);
    timer = null;
    const text = lines.splice(0).join('\n').slice(0, 4000);
    if (!text || !token || !chat) return false;
    // Ошибку не подставляем в журнал целиком: в адресе запроса есть ключ бота.
    try { await call(token, 'sendMessage', { chat_id: chat, text }); return true; }
    catch (e) { log(/^\d+$/.test(e.message) ? e.message : 'network'); return false; }
  }

  return {
    state: () => ({ connected: Boolean(token && chat), name }),
    /** key: ключ от BotFather. Чат берётся из последнего личного сообщения боту. */
    async connect(key, hello) {
      key = String(key || '').trim();
      if (!TOKEN.test(key)) return { ok: false, error: 'token' };
      const request = ++generation;
      try {
        const updates = await call(key, 'getUpdates');
        if (request !== generation) return { ok: false, error: 'network' };
        const found = [...updates].reverse().map(u => u.message?.chat).find(c => c?.type === 'private');
        if (!found) return { ok: false, error: 'nochat' };
        await call(key, 'sendMessage', { chat_id: found.id, text: hello });
        if (request !== generation) return { ok: false, error: 'network' };
        clearTimeout(timer);
        timer = null;
        lines = [];
        token = key;
        chat = found.id;
        name = found.first_name || found.username || '';
        save();
        return { ok: true, name };
      } catch (e) {
        return { ok: false, error: e.message === '401' || e.message === '404' ? 'token' : 'network' };
      }
    },
    /** Несколько выпадений подряд уходят одним сообщением. */
    send(text) {
      if (!token || !chat) return;
      lines.push(text);
      timer ||= setTimeout(flush, delay);
    },
    flush,
    disconnect() {
      generation++;
      clearTimeout(timer);
      timer = null;
      token = name = '';
      chat = null;
      lines = [];
      save();
    },
  };
}

module.exports = { createTelegram };
