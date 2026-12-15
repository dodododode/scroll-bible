// 인스타 숫자를 reels/insights.json 에 저장 (릴스 자동 올리기 실행마다).
// - 계정: 팔로워·팔로잉·게시물 수
// - 오늘(한국 날짜): 도달·조회·프로필 방문·링크 누름·반응 계정·팔로우 변화
// - 올린 릴스별(reels/state.json 의 posted.*.media_id): 조회·도달·좋아요·댓글·저장·공유, 릴스는 평균 시청 시간
// 필요한 값: IG_TOKEN (없으면 건너뜀), IG_USER_ID(선택: 없으면 토큰으로 찾음).
// 안 되는 지표는 하나씩 다시 물어보고, 그래도 안 되면 errors 에 이유만 남김. 실행을 실패시키지 않음.
// 시험용: IG_API_BASE 를 주면 그 주소로 요청 (가짜 서버 시험).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const dir = path.dirname(fileURLToPath(import.meta.url));
const readJson = (p, d) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return d; } };
const state = readJson(path.join(dir, 'state.json'), {});
const outPath = path.join(dir, 'insights.json');
const out = readJson(outPath, {});
out.account ||= {}; out.daily ||= {}; out.media ||= {};

const MASTER = (process.env.IG_TOKEN || '').trim();
if (!MASTER) { console.log('IG_TOKEN 없음 → 통계 건너뜀'); process.exit(0); }
// IG 토큰은 post_reels.py 가 자동 갱신해 reels/token.enc 에 암호화해 둠 (키 = IG_TOKEN) → 있으면 그걸 씀
function savedToken() {
  const enc = path.join(dir, 'token.enc');
  if (!fs.existsSync(enc)) return null;
  try {
    return execFileSync('openssl', ['enc', '-aes-256-cbc', '-pbkdf2', '-iter', '200000', '-a', '-A', '-d', '-pass', 'env:K'],
      { input: fs.readFileSync(enc), env: { ...process.env, K: MASTER }, stdio: ['pipe', 'pipe', 'ignore'] }).toString().trim() || null;
  } catch { return null; }
}
const TOKEN = savedToken() || MASTER;
// EAA… = 페이스북/시스템 사용자 토큰, IG… = 인스타 로그인 토큰
const HOST = TOKEN.startsWith('IG') ? 'graph.instagram.com' : 'graph.facebook.com';
const API = process.env.IG_API_BASE || `https://${HOST}/v23.0`;
const hide = s => String(s).split(TOKEN).join('***').split(MASTER).join('***');

async function get(p, params = {}) {
  const q = new URLSearchParams({ ...params, access_token: TOKEN });
  let res, json;
  try {
    res = await fetch(`${API}/${p}?${q}`, { signal: AbortSignal.timeout(30000) });
    json = await res.json().catch(() => ({}));
  } catch (e) { throw new Error(hide(e.message)); }
  if (!res.ok || json.error) {
    const er = json.error || {};
    throw new Error(hide(er.message ? `${er.message}${er.code && !er.message.includes(`#${er.code}`) ? ` (#${er.code})` : ''}` : `HTTP ${res.status}`));
  }
  return json;
}

// 여러 지표를 한 번에 묻고, 실패하면 하나씩 다시 물음 (하나 때문에 나머지가 안 보이지 않게)
async function insights(p, metrics, extra = {}) {
  const pick = data => Object.fromEntries((data || []).map(m => [m.name,
    m.total_value ? (m.total_value.breakdowns?.length ? breakdown(m.total_value) : m.total_value.value)
      : (m.values?.length ? m.values[m.values.length - 1].value : null)]));
  try { return pick((await get(`${p}/insights`, { metric: metrics.join(','), ...extra })).data); }
  catch {
    const r = {};
    for (const m of metrics) {
      try { Object.assign(r, pick((await get(`${p}/insights`, { metric: m, ...extra })).data)); }
      catch (e) { (r.errors ||= {})[m] = e.message; }
    }
    return r;
  }
}
// follows_and_unfollows 는 팔로우/언팔로우로 나뉘어 옴
function breakdown(tv) {
  const o = { total: tv.value ?? null };
  for (const b of tv.breakdowns) for (const r of b.results || []) o[(r.dimension_values || []).join('_').toLowerCase() || 'value'] = r.value;
  return o;
}

async function findUser() {
  const env = (process.env.IG_USER_ID || '').trim();
  if (env) return env;
  if (TOKEN.startsWith('IG')) return (await get('me', { fields: 'user_id' })).user_id;
  const tries = [
    async () => (await get('me/assigned_instagram_accounts')).data?.[0]?.id,
    async () => (await get('me/accounts', { fields: 'instagram_business_account' })).data?.find(p => p.instagram_business_account)?.instagram_business_account.id,
  ];
  for (const t of tries) { try { const id = await t(); if (id) return id; } catch { /* 다음 방법 */ } }
  throw new Error('토큰으로 인스타 계정을 못 찾음 (IG_USER_ID 비밀값을 넣으면 해결)');
}

const kstDate = d => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
const now = new Date();
const today = kstDate(now);
out.updated_at = now.toISOString();
out.api = HOST;
out.errors = {};

let USER = null;
try { USER = await findUser(); } catch (e) { out.errors.account = e.message; }

if (USER) {
  try {
    const a = await get(USER, { fields: 'username,followers_count,follows_count,media_count' });
    out.account = { username: a.username, followers: a.followers_count, following: a.follows_count, posts: a.media_count };
  } catch (e) { out.errors.account = e.message; }
  console.log('계정', JSON.stringify(out.account));

  // 오늘 한국 날짜 0시부터 지금까지
  const since = Math.floor(Date.parse(`${today}T00:00:00+09:00`) / 1000);
  const day = await insights(USER,
    ['reach', 'views', 'profile_views', 'profile_links_taps', 'accounts_engaged', 'follows_and_unfollows'],
    { period: 'day', metric_type: 'total_value', since: String(since), until: String(Math.floor(now / 1000)) });
  if (day.errors) { out.errors.daily = day.errors; delete day.errors; }
  out.daily[today] = { followers: out.account.followers ?? null, posts: out.account.posts ?? null, ...day, at: now.toISOString() };
  console.log('오늘', JSON.stringify(out.daily[today]));
}

for (const [id, p] of Object.entries(state.posted || {})) {
  if (!p?.media_id) continue;
  const m = { media_id: p.media_id, posted_at: p.at ?? null };
  try {
    const f = await get(p.media_id, { fields: 'media_product_type,permalink,like_count,comments_count' });
    Object.assign(m, { type: f.media_product_type ?? null, link: f.permalink ?? null, likes: f.like_count ?? null, comments: f.comments_count ?? null });
  } catch (e) { (out.errors.media ||= {})[id] = { fields: e.message }; }
  const metrics = m.type === 'REELS' || !m.type
    ? ['views', 'reach', 'likes', 'comments', 'saved', 'shares', 'ig_reels_avg_watch_time']
    : ['views', 'reach', 'likes', 'comments', 'saved', 'shares'];
  const r = await insights(p.media_id, metrics);
  if (r.errors) { (out.errors.media ||= {})[id] = { ...(out.errors.media?.[id] || {}), ...r.errors }; delete r.errors; }
  // like_count/comments_count 가 있으면 그 값을 우선 (insights 쪽이 안 될 때가 많음)
  for (const k of ['likes', 'comments']) if (m[k] == null && r[k] != null) m[k] = r[k];
  delete r.likes; delete r.comments;
  if (r.ig_reels_avg_watch_time != null) r.avg_watch_sec = Math.round(r.ig_reels_avg_watch_time / 100) / 10; // ms → 초
  Object.assign(m, r, { at: now.toISOString() });
  out.media[id] = m;
  console.log(id, JSON.stringify(m));
}

if (!Object.keys(out.errors).length) delete out.errors;
else console.log('안 된 것', JSON.stringify(out.errors));
fs.writeFileSync(outPath, JSON.stringify(out, null, 2) + '\n');
console.log('저장:', path.relative(process.cwd(), outPath));
