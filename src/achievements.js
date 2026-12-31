'use strict';
// Чтение и запись достижений теми же сообщениями, что и у клиента Steam.
// Формат схемы разобран по Steam Achievement Manager (zlib) и ASF-SAM.
const protobuf = require('protobufjs');
const BinaryKVParser = require('binarykvparser');
const SteamUser = require('steam-user');

const T = protobuf.parse(`
  syntax = "proto2";
  message GetStats { optional fixed64 game_id = 1; optional uint32 crc_stats = 2; optional int32 schema_local_version = 3; optional fixed64 steam_id_for_user = 4; }
  message Stat { optional uint32 stat_id = 1; optional uint32 stat_value = 2; }
  message Block { optional uint32 achievement_id = 1; repeated fixed32 unlock_time = 2; }
  message GetStatsResponse { optional fixed64 game_id = 1; optional int32 eresult = 2 [default = 2]; optional uint32 crc_stats = 3; optional bytes schema = 4; repeated Stat stats = 5; repeated Block achievement_blocks = 6; }
  message Store { optional fixed64 game_id = 1; optional fixed64 settor_steam_id = 2; optional fixed64 settee_steam_id = 3; optional uint32 crc_stats = 4; optional bool explicit_reset = 5; repeated Stat stats = 6; }
  message StoreResponse { optional fixed64 game_id = 1; optional int32 eresult = 2 [default = 2]; optional uint32 crc_stats = 3; repeated Stat stats_failed_validation = 4; optional bool stats_out_of_date = 5; }
  message ProgressRequest { optional uint64 steamid = 1; optional string language = 2; repeated uint32 appids = 3; }
  message Progress { optional uint32 appid = 1; optional uint32 unlocked = 2; optional uint32 total = 3; }
  message ProgressResponse { repeated Progress achievement_progress = 1; }
`, { keepCase: true }).root;

const encode = (name, data) => Buffer.from(T.lookupType(name).encode(data).finish());
const decode = (name, body) => T.lookupType(name).decode(body.toBuffer ? body.toBuffer() : body);

function request(client, header, body, timeout = 30000) {
  return new Promise((resolve, reject) => {
    if (!client.steamID) return reject(new Error('Нет подключения к Steam'));
    const timer = setTimeout(() => reject(new Error('Steam не ответил вовремя')), timeout);
    client._send(header, body, response => { clearTimeout(timer); resolve(response); });
  });
}

const STEAM_LANG = { ru: 'russian', uk: 'ukrainian', en: 'english' };

/** Строка на языке интерфейса; если перевода нет, на английском. */
const text = (node, fallback, lang = 'ru') => {
  if (typeof node === 'string' && node) return node;
  if (!node || typeof node !== 'object') return fallback;
  return node[STEAM_LANG[lang]] || node.english || Object.entries(node).find(([k, v]) => k !== 'token' && typeof v === 'string' && v)?.[1] || fallback;
};

/** Узел, в котором лежит "stats": он может быть корнем или вложен под номером игры. */
function findApp(node) {
  if (!node || typeof node !== 'object') return null;
  if (node.stats) return node;
  for (const child of Object.values(node)) {
    const found = findApp(child);
    if (found) return found;
  }
  return null;
}

/** Достижения из бинарной схемы: каждое это один бит в стате типа ACHIEVEMENTS. */
function parseSchema(buffer, lang) {
  const app = findApp(BinaryKVParser.parse(buffer));
  if (!app) return [];
  const groups = app.groups || {};
  const list = [];
  for (const [key, stat] of Object.entries(app.stats)) {
    const type = String(stat?.type_int ?? stat?.type ?? '').toUpperCase();
    const isAch = ['4', '5', 'ACHIEVEMENTS', 'GROUPACHIEVEMENTS', 'GROUP_ACHIEVEMENTS'].includes(type) ||
      ['4', '5', 'ACHIEVEMENTS'].includes(String(stat?.type ?? '').toUpperCase());
    if (!isAch || !stat.bits) continue;
    for (const [index, bit] of Object.entries(stat.bits)) {
      const n = Number(bit?.bit ?? index);
      if (!bit?.name || !(n >= 0 && n <= 31)) continue;
      const d = bit.display || {};
      const group = groups[bit.groupid];
      list.push({
        id: String(bit.name), statId: Number(key), bit: n,
        name: text(d.name, String(bit.name), lang), desc: text(d.desc, '', lang),
        icon: d.icon || '', gray: d.icon_gray || '', hidden: Number(d.hidden) === 1,
        protected: ((Number(bit.permission) | Number(stat.permission)) & 3) !== 0,
        archived: Number(bit.archived) === 1 || Number(group?.archived) === 1,
        dlc: Number(group?.dlcappid) || 0,
      });
    }
  }
  return list;
}

async function read(client, appid, lang) {
  const body = encode('GetStats', { game_id: appid, crc_stats: 0, schema_local_version: -1, steam_id_for_user: client.steamID.getSteamID64() });
  const res = decode('GetStatsResponse', await request(client, { msg: SteamUser.EMsg.ClientGetUserStats, proto: { routing_appid: appid } }, body));
  if (res.eresult !== 1 || !res.schema?.length) return { appid, crc: 0, values: new Map(), list: [] };
  const values = new Map(res.stats.map(s => [s.stat_id, s.stat_value >>> 0]));
  const times = new Map(res.achievement_blocks.map(b => [b.achievement_id, b.unlock_time]));
  const list = parseSchema(Buffer.from(res.schema), lang).map(a => {
    const time = times.get(a.statId)?.[a.bit] || 0;
    // Бит в значении стата главнее: после закрытия Steam оставляет старое время.
    const unlocked = values.has(a.statId) ? Boolean(values.get(a.statId) & (1 << a.bit)) : time > 0;
    return { ...a, unlocked, time: unlocked ? time : 0 };
  });
  return { appid, crc: res.crc_stats, values, list };
}

const REJECTED = 'Steam отклонил изменение (игра защищает достижения)';

async function store(client, game, changes, unlock) {
  const values = new Map();
  for (const a of changes) {
    const old = values.get(a.statId) ?? game.values.get(a.statId) ?? 0;
    values.set(a.statId, (unlock ? old | (1 << a.bit) : old & ~(1 << a.bit)) >>> 0);
  }
  const me = client.steamID.getSteamID64();
  const body = encode('Store', {
    game_id: game.appid, settor_steam_id: me, settee_steam_id: me, crc_stats: game.crc, explicit_reset: false,
    stats: [...values].map(([stat_id, stat_value]) => ({ stat_id, stat_value })),
  });
  const res = decode('StoreResponse', await request(client, { msg: SteamUser.EMsg.ClientStoreUserStats2, proto: { routing_appid: game.appid } }, body));
  return res.eresult === 1 && !res.stats_failed_validation.length;
}

/**
 * Открывает (unlock = true) или закрывает достижения. ids = null означает все.
 * Защищённые (их выдаёт только сервер игры) и архивные пропускаются.
 */
async function change(client, appid, ids, unlock) {
  const game = await read(client, appid);
  const wanted = game.list.filter(a => (!ids || ids.includes(a.id)) && a.unlocked !== unlock);
  let todo = wanted.filter(a => !a.protected && !(unlock && a.archived));
  let skipped = wanted.length - todo.length;
  let refused = 0;
  if (todo.length && !(await store(client, game, todo, unlock))) {
    // Steam отклоняет всю запись из-за достижений DLC, которого нет на аккаунте.
    const base = todo.filter(a => !a.dlc);
    const fresh = await read(client, appid);
    if (base.length === todo.length || !base.length || !(await store(client, fresh, base, unlock))) {
      throw new Error(REJECTED);
    }
    refused = todo.length - base.length;
    skipped += refused;
    todo = base;
  }
  return { changed: todo.length, skipped, refused };
}

/** Прогресс сразу по многим играм, пачками по 100. Игры при этом не запускаются. */
async function progress(client, appids) {
  const out = new Map();
  for (let i = 0; i < appids.length; i += 100) {
    const body = encode('ProgressRequest', { steamid: client.steamID.getSteamID64(), language: 'english', appids: appids.slice(i, i + 100) });
    const header = { msg: SteamUser.EMsg.ServiceMethodCallFromClient, proto: { target_job_name: 'Player.GetAchievementsProgress#1' } };
    const res = decode('ProgressResponse', await request(client, header, body));
    for (const p of res.achievement_progress) out.set(p.appid, { done: p.unlocked || 0, total: p.total || 0 });
  }
  return out;
}

module.exports = { REJECTED, parseSchema, read, change, progress, encode, decode };
