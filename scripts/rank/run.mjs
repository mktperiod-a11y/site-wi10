// 매일 순위 계산. 계산 설정은 환경변수(RANK_RECIPE, Actions Secret)에서만 읽고 저장소의 SHA256과 대조한다.
// 출력: data/state.json(직전 상태), data/history.json(최근 실행 이력), data/results/latest.json(화면용), data/baseline.json(최초 1회)
// 설정 값·조정량은 어떤 파일에도 쓰지 않는다.
import fs from 'node:fs';
import { compute } from './engine.mjs';
import { hash } from './recipe.mjs';

const readJson = (p, d) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : d);
const writeJson = (p, o) => fs.writeFileSync(p, JSON.stringify(o, null, 1) + '\n');
const V = readJson('data/vendors.json');
const history = readJson('data/history.json', []);
const now = new Date().toISOString();
const KEEP = 120;

function fail(reason) {
  history.push({ at: now, status: 'failed', reason });
  writeJson('data/history.json', history.slice(-KEEP));
  console.error(`계산 실패: ${reason}. 마지막 정상 결과는 그대로 둡니다.`);
  process.exit(1);
}

let recipe;
try { recipe = JSON.parse(process.env.RANK_RECIPE || ''); } catch { fail('계산 설정 Secret 없음 또는 형식 오류'); }
const allowed = readJson('data/recipe-hashes.json').allowed;
if (!allowed.includes(hash(recipe))) fail('계산 설정 해시 불일치');

const obs = readJson('data/observations.json');
const tranco = readJson('data/tranco.json', {});
const prev = readJson('data/state.json', null);
const lastResult = readJson('data/results/latest.json', null);
const ids = V.map(v => v.id);
const DAY = 864e5;

// Tranco 이력에서 기준일 이전 가장 가까운 날짜의 순위
const rankAt = (h, date) => {
  const ds = Object.keys(h).filter(d => d <= date).sort();
  return ds.length ? h[ds.at(-1)] : null;
};
const raw = {}, info = {};
for (const v of V) {
  const o = obs.vendors[v.id] || {}, h = tranco[v.domain] || {};
  const r = (raw[v.id] = {}), i = (info[v.id] = {});
  if (o.web?.status === 'ok') {
    const d = o.web.date, past = new Date(Date.parse(d) - recipe.windowWeeks * 7 * DAY).toISOString().slice(0, 10);
    const prevDay = new Date(Date.parse(d) - DAY).toISOString().slice(0, 10);
    const pr = Object.keys(h).some(x => x <= past) ? rankAt(h, past) : null;
    r.web = { status: 'ok', value: -Math.log(o.web.value) };
    r.trend = pr ? { status: 'ok', value: Math.log(pr / o.web.value) } : { status: 'failed' };
    Object.assign(i, { web: o.web.value, webPrev: rankAt(h, prevDay), webDate: d,
      trendPct: pr ? (pr / o.web.value - 1) * 100 : null });
  } else {
    r.web = r.trend = { status: o.web?.status === 'absent' ? 'absent' : 'failed' };
    Object.assign(i, { web: lastResult?.rows.find(x => x.id === v.id)?.web ?? null, webPrev: null, trendPct: null });
  }
  r.dl = o.dl?.status === 'ok' ? { status: 'ok', value: o.dl.value } : { status: o.dl?.status || 'failed' };
  const dlVal = o.dl?.status === 'ok' ? o.dl.value : o.dl?.status === 'absent' ? null : prev?.rawValues?.[v.id]?.dl;
  i.dlMin = dlVal ?? 0;
  i.dl = dlVal == null ? null : dlVal >= 1e4 ? `${(dlVal / 1e4).toLocaleString('ko-KR')}만+` : `${dlVal.toLocaleString('ko-KR')}+`;
}

const out = compute({ ids, raw, prev, recipe });

// 첫 집계 이전 13일을 1회만 다시 계산해 흐름을 채운다(실측 웹 순위 + 다운로드는 현재 값으로 채움).
// 기록에는 replayed 표시를 남기고, 화면에서 재계산 구간임을 알린다.
if (!history.some(h => h.replayed)) {
  const firstAt = (history.find(h => h.status === 'ok')?.at || now).slice(0, 10);
  const days = [...Array(13)].map((_, k) => new Date(Date.parse(firstAt) - (13 - k) * DAY).toISOString().slice(0, 10));
  let rp = null; const replay = [];
  for (const d of days) {
    const rr = {};
    for (const v of V) {
      const h = tranco[v.domain] || {}, cur = h[d];
      const past = new Date(Date.parse(d) - recipe.windowWeeks * 7 * DAY).toISOString().slice(0, 10);
      const pr = cur && Object.keys(h).some(x => x <= past) ? rankAt(h, past) : null;
      rr[v.id] = { web: cur ? { status: 'ok', value: -Math.log(cur) } : { status: 'failed' },
        trend: pr ? { status: 'ok', value: Math.log(pr / cur) } : { status: 'failed' }, dl: raw[v.id].dl };
    }
    const o2 = compute({ ids, raw: rr, prev: rp, recipe: { ...recipe, priority: recipe.priority } });
    rp = o2.state;
    replay.push({ at: `${d}T00:17:00.000Z`, status: 'ok', replayed: true,
      ranks: Object.fromEntries(o2.rows.map(r => [r.id, r.rank])),
      scores: Object.fromEntries(o2.rows.map(r => [r.id, +(r.score / 10).toFixed(3)])) });
  }
  history.unshift(...replay);
  console.log(`첫 집계 이전 ${replay.length}일 재계산 추가`);
}
const score10 = s => +(s / 10).toFixed(3);
const sig = rows => JSON.stringify(rows.map(r => [r.id, r.rank, score10(r.score), r.ad]));
const changed = !lastResult || sig(out.rows) !== lastResult.sig;
const collected = Object.fromEntries(ids.map(id => [id, {
  web: obs.vendors[id]?.web?.status === 'ok' ? obs.vendors[id].web.date : obs.vendors[id]?.web?.status,
  dl: obs.vendors[id]?.dl?.status }]));
history.push({ at: now, status: 'ok', changed, collected, notes: out.notes, pending: out.pending,
  ranks: Object.fromEntries(out.rows.map(r => [r.id, r.rank])),
  scores: Object.fromEntries(out.rows.map(r => [r.id, score10(r.score)])) });
const okRuns = history.filter(h => h.status === 'ok');
const rows = out.rows.map(r => ({
  id: r.id, rank: r.rank, move: prev ? r.move : null, ad: r.ad, ...info[r.id],
  history: okRuns.slice(-14).map(h => h.ranks?.[r.id]).filter(Boolean),
  scores: okRuns.slice(-14).map(h => h.scores?.[r.id]).filter(x => x != null) }));
// 다음 예정: 내일 같은 시각(UTC 00:17)
// 다음 예정: 이번 실행의 KST 날짜 다음 날 09:17 KST(=00:17 UTC). 같은 KST 날짜의 예비 실행은 건너뛰기 때문.
const kstDay = new Date(Date.parse(now) + 9 * 3600e3).toISOString().slice(0, 10);
const next = new Date(`${kstDay}T00:17:00Z`);
next.setUTCDate(next.getUTCDate() + 1);
const result = { updatedAt: changed ? now : lastResult.updatedAt, checkedAt: now, nextAt: next.toISOString(),
  sig: sig(out.rows), pending: out.pending, rows,
  replayedUntil: history.filter(h => h.replayed).at(-1)?.at.slice(0, 10) ?? null };

fs.mkdirSync('data/results', { recursive: true });
writeJson('data/state.json', out.state);
writeJson('data/history.json', history.slice(-KEEP));
writeJson('data/results/latest.json', result);
if (!fs.existsSync('data/baseline.json')) writeJson('data/baseline.json', { at: now, state: out.state, result });
console.log(`계산 성공: ${rows.length}곳, ${changed ? '변동 있음' : '확인함 · 변동 없음'}, 메모 ${out.notes.length}건`);
