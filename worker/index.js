// RING BREAK のオンラインランキングAPI(Cloudflare Workers + D1)
// GET  /scores?mode=endless|stage … DAY(今日)と WEEK(今週)の上位10件
// POST /scores  … スコアを登録して、DAY・WEEKの順位と上位10件を返す
// モード: ENDLESS はスコア順。STAGE は到達ステージ(クリアは5)→スコア順
// 区切りは日本時間。DAYは毎日0:00、WEEKは毎週月曜0:00でリセットされる(記録はしばらく残し、集計の範囲で区切る)

const ORIGINS = ['https://caprame.com', 'https://www.caprame.com'];
const TOP = 10;
const DAY = 86400000;
const JST = 9 * 3600000;
const KEEP_DAYS = 35;      // これより古い記録は消す
const SAME_GAP = 15000;    // 同じ端末・同じ回線からの連続送信の最短間隔(ミリ秒)
const HOUR_MAX = 40;       // 同じ回線から1時間に送れる回数
// 3文字の名前で使わせない組み合わせ
const NG = new Set(['ASS', 'FUK', 'FUC', 'FCK', 'FAG', 'CUM', 'SEX', 'TIT', 'KKK', 'NIG', 'NGR', 'KYS', 'JAP', 'DIK', 'DIC', 'COK', 'VAG', 'PUS', 'XXX', 'NAZ']);

function periodStarts(now) {
  const dayStart = Math.floor((now + JST) / DAY) * DAY;     // 日本時間の今日0:00(を日本時間のまま数えた値)
  const dow = (new Date(dayStart).getUTCDay() + 6) % 7;      // 月曜=0
  return { day: dayStart - JST, week: dayStart - dow * DAY - JST };
}

function cors(origin) {
  const h = { 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
  if (ORIGINS.includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}
function json(data, status, origin) {
  return new Response(JSON.stringify(data), { status: status || 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors(origin) } });
}

const MODES = ['endless', 'stage'];
// STAGEで倒したボス・終わった時のボス(ゲーム側の種類名)
const BOSS_IDS = ['emp', 'block', 'cores', 'split', 'hive', 'pend', 'div', 'kraken', 'shark', 'whale', 'angler'];
const bossList = v => (Array.isArray(v) ? v : []).filter(x => BOSS_IDS.includes(x)).slice(0, 4).join(',') || null;
async function top(db, mode, since) {
  const order = mode === 'stage' ? 'stage DESC, score DESC, created ASC' : 'score DESC, created ASC';
  const r = await db.prepare('SELECT id, name, score, time, level, stage, clear_time, bosses, lost, created FROM scores WHERE mode = ? AND created >= ? ORDER BY ' + order + ' LIMIT ?').bind(mode, since, TOP).all();
  return r.results;
}
async function boards(db, mode, now) {
  const p = periodStarts(now);
  const [day, week] = await Promise.all([top(db, mode, p.day), top(db, mode, p.week)]);
  return { mode, day: { start: p.day, entries: day }, week: { start: p.week, entries: week } };
}

const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

// スコアがありえる範囲か(ゲームの得点の仕組みから上限を出す)
function plausible(s) {
  if (s.time < 5) return false;
  if (s.mode === 'stage') {
    // ボス撃破ボーナス(1体あたり最大 1000×ステージ + 速さのボーナス)の分を足す
    const bonus = (s.stage - 1) * 6000;
    s = { ...s, score: Math.max(0, s.score - bonus) };
    if (s.stage >= 5 && s.level < 20) return false;
    if (s.stage > 1 && s.level < (s.stage - 1) * 5) return false;
  }
  // 1ブロックで入る点: 壊す10 + 経験値2 + 当てた回数(硬さぶん)。硬さは1分ごとに+1
  const hpMax = 1 + Math.floor(s.time / 60);
  const maxScore = s.blocks * (12 + hpMax) + s.caps * 55 + 500;
  if (s.score > maxScore) return false;
  // ブロックの数: リングは最短6秒ごと、1本あたり最大32個程度
  if (s.blocks > (4 + s.time / 5) * 32) return false;
  // レベル: 必要経験値の合計(3, 5, 7, ...)が壊したブロック数を超えない
  const L = s.level - 1;
  if (L * 3 + L * (L - 1) > s.blocks + 3) return false;
  if (s.caps > s.blocks) return false;
  return true;
}

async function hashIp(ip) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('ringbreak:' + ip));
  return [...new Uint8Array(b)].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
}

async function submit(req, env, origin) {
  if (!ORIGINS.includes(origin)) return json({ error: 'origin' }, 403, origin);
  let b;
  try { b = await req.json(); } catch (e) { return json({ error: 'bad_json' }, 400, origin); }
  const s = {
    name: String(b.name || '').toUpperCase(),
    score: b.score, time: b.time, level: b.level, blocks: b.blocks, caps: b.caps,
    gear: b.gear === 'big' ? 'big' : 'std',
    ver: String(b.ver || '').slice(0, 16),
    dev: String(b.dev || ''),
    mode: MODES.includes(b.mode) ? b.mode : 'endless',
    stage: b.mode === 'stage' ? b.stage : 0,
    clear_time: b.mode === 'stage' && b.stage === 5 && Number.isInteger(b.clear_time) ? b.clear_time : null,
    bosses: b.mode === 'stage' ? bossList(b.bosses) : null,
    lost: b.mode === 'stage' && BOSS_IDS.includes(b.lost) ? b.lost : null
  };
  if (s.mode === 'stage' && !int(s.stage, 1, 5)) return json({ error: 'values' }, 400, origin);
  if (!/^[A-Z]{3}$/.test(s.name)) return json({ error: 'name' }, 400, origin);
  if (NG.has(s.name)) return json({ error: 'ng_name' }, 400, origin);
  if (!/^[a-z0-9-]{8,40}$/.test(s.dev)) return json({ error: 'dev' }, 400, origin);
  if (!int(s.score, 1, 10000000) || !int(s.time, 0, 36000) || !int(s.level, 1, 999) || !int(s.blocks, 0, 1000000) || !int(s.caps, 0, 100000)) return json({ error: 'values' }, 400, origin);
  if (!plausible(s)) return json({ error: 'rejected' }, 400, origin);

  const db = env.DB, now = Date.now();
  const iph = await hashIp(req.headers.get('CF-Connecting-IP') || '');
  const lim = await db.prepare('SELECT SUM(created > ?) AS recent, SUM(iph = ?) AS hour FROM scores WHERE created > ? AND (dev = ? OR iph = ?)').bind(now - SAME_GAP, iph, now - 3600000, s.dev, iph).first();
  if ((lim && lim.recent > 0) || (lim && lim.hour >= HOUR_MAX)) return json({ error: 'too_fast' }, 429, origin);

  const ins = await db.prepare('INSERT INTO scores (name, score, time, level, blocks, caps, gear, ver, dev, iph, created, mode, stage, clear_time, bosses, lost) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(s.name, s.score, s.time, s.level, s.blocks, s.caps, s.gear, s.ver, s.dev, iph, now, s.mode, s.stage, s.clear_time, s.bosses, s.lost).run();
  const id = ins.meta.last_row_id;
  const p = periodStarts(now);
  const better = s.mode === 'stage'
    ? '(stage > ? OR (stage = ? AND (score > ? OR (score = ? AND id < ?))))'
    : '(? = ? AND (score > ? OR (score = ? AND id < ?)))';
  const rankSql = 'SELECT COUNT(*) + 1 AS r FROM scores WHERE mode = ? AND created >= ? AND ' + better;
  const args = [s.stage, s.stage, s.score, s.score, id];
  const [rd, rw, bd] = await Promise.all([
    db.prepare(rankSql).bind(s.mode, p.day, ...args).first(),
    db.prepare(rankSql).bind(s.mode, p.week, ...args).first(),
    boards(db, s.mode, now)
  ]);
  // 古い記録をときどき消す
  if (Math.random() < 0.05) await db.prepare('DELETE FROM scores WHERE created < ?').bind(now - KEEP_DAYS * DAY).run();
  return json({ id, rank: { day: rd.r, week: rw.r }, ...bd }, 200, origin);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const origin = req.headers.get('Origin') || '';
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (url.pathname === '/scores') {
      try {
        if (req.method === 'GET') {
          const mode = MODES.includes(url.searchParams.get('mode')) ? url.searchParams.get('mode') : 'endless';
          return json(await boards(env.DB, mode, Date.now()), 200, origin);
        }
        if (req.method === 'POST') return await submit(req, env, origin);
      } catch (e) {
        return json({ error: 'server' }, 500, origin);
      }
      return json({ error: 'method' }, 405, origin);
    }
    return json({ name: 'RING BREAK ranking API' }, 200, origin);
  }
};
