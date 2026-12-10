// 정적 사이트 빌드: data → dist. 사이트 주소는 하드코딩하지 않는다(상대 경로만 사용).
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import sharp from 'sharp';

const read = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const V = read(process.env.VENDORS || 'data/vendors.json');
const B = read(process.env.BENEFITS || 'data/benefits.json').items;
const RES = process.env.RESULTS || 'data/results/latest.json';
const R = fs.existsSync(RES) ? read(RES) : null;
// 표시 점수: 계산 점수(0~10)를 5~10점 범위로 일정하게 환산(5 + 점수 ÷ 2). 순서는 바뀌지 않는다(소유자 지정).
const toShown = s => 5 + s / 2;
if (R) for (const r of R.rows) r.scores = (r.scores || []).map(toShown);
const TR = fs.existsSync('data/tranco.json') ? read('data/tranco.json') : {};
const OUT = 'dist';
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(`${OUT}/v`, { recursive: true });
fs.mkdirSync(`${OUT}/go`, { recursive: true });
fs.mkdirSync(`${OUT}/i`, { recursive: true });
fs.cpSync('assets/fonts', `${OUT}/f`, { recursive: true });
// 파비콘·앱 아이콘(사이트 심벌과 같은 그림)
fs.copyFileSync('assets/brand/mark.svg', `${OUT}/favicon.svg`);
fs.copyFileSync('assets/brand/favicon.ico', `${OUT}/favicon.ico`);
fs.copyFileSync('assets/brand/og.png', `${OUT}/og.png`);
// 공유 썸네일 주소는 배포 때 Pages가 알려 주는 주소(BASE_URL)로만 만든다. 없으면 og:image를 넣지 않는다.
const BASE = (process.env.BASE_URL || '').replace(/\/?$/, '/');
const HAS_BASE = /^https:\/\//.test(process.env.BASE_URL || '');
for (const f of ['favicon-16.png', 'favicon-32.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png']) {
  fs.copyFileSync(`assets/brand/${f}`, `${OUT}/${f}`);
}

// ── 공통 도구 ───────────────────────────────────────────
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);
const p2 = n => String(n).padStart(2, '0');
const kst = iso => {
  const d = new Date(new Date(iso).getTime() + 9 * 3600e3);
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
};
const todayKst = () => kst(new Date().toISOString()).slice(0, 10);
const ym = d => `${d.slice(0, 4)}년 ${+d.slice(5, 7)}월`;
const asset = (name, body) => {
  const h = crypto.createHash('sha256').update(body).digest('hex').slice(0, 10);
  const f = name.replace('.', `.${h}.`);
  fs.writeFileSync(path.join(OUT, f), body);
  return f;
};
const hasLogo = v => fs.existsSync(`assets/logos/${v.id}.webp`);
// 로고 시각 보정: 여백을 걷어 낸 원본 비율을 유지한 채 보이는 면적이 비슷하도록 크기를 계산한다.
const LOGO = {};
for (const v of V) {
  if (!hasLogo(v)) continue;
  const m = await sharp(`assets/logos/${v.id}.webp`).metadata(), a = m.width / m.height;
  let h = Math.sqrt(3000 / a), w = h * a;
  if (h > 36) { h = 36; w = h * a; }
  if (w > 128) { w = 128; h = w / a; }
  LOGO[v.id] = { w: Math.round(w), h: Math.round(h) };
}
const logoCss = Object.entries(LOGO)
  .map(([id, s]) => `.vend .lg-${id},.orow .lg-${id}{width:${s.w}px;height:${s.h}px}`
    // 상세 제목 옆 로고는 이름 글자의 보조라 0.5배로 작게
    + `.hid .lg-${id}{width:${Math.round(s.w * 0.5)}px;height:${Math.round(s.h * 0.5)}px}`).join('\n');
const barCss = [...Array(101).keys()].map(k => `.bh${k}{height:${k}%}.savg.bh${k}{bottom:${k}%;height:auto}`).join('');
const CSS = asset('site.css', Buffer.concat([fs.readFileSync('src/site.css'), Buffer.from('\n' + logoCss + '\n' + barCss + '\n')]));
const APP = asset('app.js', fs.readFileSync('src/app.js'));
const GO = asset('go.js', fs.readFileSync('src/go.js'));
for (const v of V) {
  for (const d of ['icons', 'logos']) {
    const f = `assets/${d}/${v.id}.webp`;
    if (fs.existsSync(f)) fs.copyFileSync(f, `${OUT}/i/${d[0]}-${v.id}.webp`);
  }
}
const byId = id => V.find(v => v.id === id);
let SHOWN = {};
const icon = (v, pre = '', size = 24) => fs.existsSync(`assets/icons/${v.id}.webp`)
  ? `<img src="${pre}i/i-${v.id}.webp" alt="" width="${size}" height="${size}" loading="lazy">`
  : `<span class="ini" aria-hidden="true">${esc(v.name[0])}</span>`;
// 순위표·혜택표 업체 표시: 공식 PC 로고가 있으면 로고(대체텍스트=업체명), 없으면 아이콘+업체명
const brand = (v, href, pre = '') => hasLogo(v)
  ? `<a class="nm wl" href="${href}"><img class="lg-${v.id}" src="${pre}i/l-${v.id}.webp" alt="${esc(v.name)}" `
    + `width="${LOGO[v.id].w}" height="${LOGO[v.id].h}" loading="lazy"></a>`
  : `<span class="vin">${icon(v, pre)}<a class="nm" href="${href}">${esc(v.name)}</a></span>`;
// 이동 링크: 제휴 주소가 있으면 sponsored와 고지를 자동으로 붙이고, 없으면 뺀다.
const goHref = (v, pre = '') => `${pre}go/${v.id}/`;
const goRel = v => (v.affiliate ? 'sponsored nofollow' : 'nofollow');
const affTag = v => (v.affiliate ? '<span class="aff">제휴</span>' : '');
const visible = id => (B[id] || [])
  .filter(b => b.status !== 'ended' && !(b.expiresAt && b.expiresAt < todayKst()));
// display는 원문 단위를 풀어 쓴 표기(예: B → 보너스포인트). 원문 text는 그대로 보존한다.
const benText = b => esc(b.display || b.text);
const cls = x => (x > 0 ? 'up' : x < 0 ? 'dn' : 'eq');
const signed = (x, d) => (x > 0 ? '▲' : x < 0 ? '▼' : '') + Math.abs(x).toFixed(d);
const pct = x => {
  const s = x.toFixed(1);
  return s === '-0.0' || s === '0.0' ? '0.0%' : (x > 0 ? '+' : '') + s + '%';
};
const move = m => {
  if (m === 'new') return '<span class="new">NEW</span>';
  if (m == null) return '<span class="eq">–<span class="sr">첫 집계</span></span>';
  if (m > 0) return `<span class="up">▲${m}<span class="sr">칸 상승</span></span>`;
  if (m < 0) return `<span class="dn">▼${-m}<span class="sr">칸 하락</span></span>`;
  return '<span class="eq">–<span class="sr">변동 없음</span></span>';
};
const sd = r => (r.scores?.length > 1 ? +(r.scores.at(-1).toFixed(1) - r.scores.at(-2).toFixed(1)).toFixed(1) : 0);
const webPct = r => (r.web && r.webPrev ? (r.webPrev - r.web) / r.webPrev * 100 : 0);
const webStep = r => {
  if (!r.web || !r.webPrev || r.web === r.webPrev) return '<span class="wd c-eq">–</span>';
  const up = r.web < r.webPrev;
  return `<span class="wd c-${up ? 'up' : 'dn'}">${up ? '▲' : '▼'}${Math.abs(r.webPrev - r.web).toLocaleString()}</span>`;
};
const webTxt = r => (r.web ? `#${r.web.toLocaleString()}` : '–');
// 점수는 항상 소수 첫째 자리까지만 보여 준다(소유자 지정).
function shownScores(rows) { return rows.map(r => r.scores.at(-1).toFixed(1)); }
function spark(s, W = 72, H = 22) {
  if (!s || s.length < 2) return '<span class="eq">기록 쌓는 중</span>';
  const mx = Math.max(...s), mn = Math.min(...s), span = Math.max(mx - mn, 0.5), mid = (mx + mn) / 2;
  const pts = s.map((v, i) => `${(i * W / (s.length - 1)).toFixed(1)},${(H / 2 - (v - mid) * (H - 4) / span).toFixed(1)}`);
  const dir = s.at(-1) - s[0], c = dir > 0.005 ? 'u' : dir < -0.005 ? 'd' : 'z';
  return `<svg class="spark ${c}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" `
    + `aria-label="최근 ${s.length}회 점수 ${s[0].toFixed(1)}점에서 ${s.at(-1).toFixed(1)}점"><polyline points="${pts.join(' ')}"/></svg>`;
}
// 상세용 큰 추이: 순위(계단) + 점수 표
function rankChart(h) {
  if (!h || h.length < 2) return '<p class="eq">순위 기록을 쌓는 중이에요. 매일 1회 갱신될 때마다 흐름이 이어져요.</p>';
  const W = 560, H = 110, n = h.length, top = Math.max(1, Math.min(...h) - 1), mx = Math.max(...h) + 1;
  const x = i => 34 + i * (W - 54) / (n - 1), y = r => 12 + (r - top) * (H - 28) / (mx - top);
  const d = h.map((r, i) => `${i ? `H${x(i).toFixed(1)}` : `M${x(0).toFixed(1)},${y(r).toFixed(1)}`}V${y(r).toFixed(1)}`).join('');
  const dots = h.map((r, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(r).toFixed(1)}" r="3"/>`).join('');
  return `<svg class="rchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="최근 ${n}회 순위 ${h.join(', ')}위">`
    + `<text x="4" y="${y(top) + 4}">${top}위</text><text x="4" y="${y(mx) + 4}">${mx}위</text>`
    + `<path d="${d}"/>${dots}</svg>`;
}

// 웹 순위 실측 흐름(Tranco, 최근 90일). 순위는 로그 척도, 위쪽이 상위.
// 직선 꺾은선: 주별 점을 곧게 잇고 이번 주 점만 강조
let LID = 0;
function lineSvg(ps, avg, what = '주간 평균 웹 순위', unit = '위') {
  const W = 600, H = 150, n = ps.length, x = i => 14 + i * (W - 28) / (n - 1), y = p => H - 10 - (H - 24) * p / 100;
  const pts = ps.map((p, i) => `${x(i).toFixed(1)},${y(p).toFixed(1)}`).join(' ');
  const area = `${x(0).toFixed(1)},${H} ${pts} ${x(n - 1).toFixed(1)},${H}`, id = `lg${++LID}`;
  const dots = ps.slice(0, -1).map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p).toFixed(1)}" r="4"/>`).join('');
  const lx = x(n - 1).toFixed(1), ly = y(ps.at(-1)).toFixed(1);
  return `<svg class="lchart" viewBox="0 0 ${W} ${H}" role="img" `
    + `aria-label="최근 ${n}회 ${what} ${avg.map(r => r.toLocaleString()).join(', ')}${unit}">`
    + `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#14b87b" stop-opacity=".4"/>`
    + `<stop offset="1" stop-color="#14b87b" stop-opacity="0"/></linearGradient></defs>`
    + [0.33, 0.66].map(t => `<line x1="0" x2="${W}" y1="${H * t}" y2="${H * t}"/>`).join('')
    + `<polygon class="larea" points="${area}" fill="url(#${id})"/><polyline points="${pts}"/><g class="ldots">${dots}</g>`
    + `<circle class="lglow" cx="${lx}" cy="${ly}" r="14"/><circle class="lnow" cx="${lx}" cy="${ly}" r="7"/></svg>`;
}
// 주간 평균 웹 순위(최근 8주). 순위는 로그 척도, 세로 폭 최소 범위로 작은 변화가 과장되지 않게 한다.
function webChart(v) {
  const h = TR[v.domain] || {}, ds = Object.keys(h).sort().slice(-56);
  if (ds.length < 14) return '<p class="eq">웹 순위 기록이 아직 부족해요.</p>';
  const weeks = [];
  for (let i = ds.length; i > 0; i -= 7) weeks.unshift(ds.slice(Math.max(0, i - 7), i));
  const avg = weeks.map(w => Math.round(w.reduce((a, d) => a + h[d], 0) / w.length));
  const ls = avg.map(r => -Math.log10(r)), mx = Math.max(...ls), mn = Math.min(...ls);
  const mid = (mx + mn) / 2, half = Math.max((mx - mn) / 2, 0.15);
  const pct = l => Math.round(20 + 75 * (l - (mid - half)) / (2 * half));
  const n = avg.length, now = avg.at(-1), diff = avg[0] - now;
  const chg = diff > 0 ? `<span class="wchg up">▲ ${diff.toLocaleString()}계단 <em>${n}주 전보다</em></span>`
    : diff < 0 ? `<span class="wchg dn">▼ ${(-diff).toLocaleString()}계단 <em>${n}주 전보다</em></span>`
      : `<span class="wchg eq">${n}주 전과 같아요</span>`;
  const md = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
  return `<div class="chead"><p class="clabel">웹 방문 순위 · 이번 주 평균 (최근 ${n}주)</p>`
    + `<div class="cbig">${now.toLocaleString()}<small>위</small></div>${chg}</div>`
    + lineSvg(avg.map(r => pct(-Math.log10(r))), avg)
    + `<div class="wx"><span>${md(weeks[0][0])}</span><span class="xnow">이번 주</span></div>`
    + '<p class="small">위로 갈수록 방문이 많아요 · 공개 웹 트래픽 순위 자료 기준</p>';
}

// 점수 기록이 7회 미만이면 최근 14일 웹 순위 실측(Tranco)으로 흐름을 보여 준다. 위로 갈수록 상위.
const SCORE_MIN = 7;
function webSpark(v, W = 72, H = 22) {
  const h = TR[v.domain] || {}, ds = Object.keys(h).sort().slice(-14);
  if (ds.length < 2) return '<span class="eq">기록 쌓는 중</span>';
  const ys = ds.map(d => -Math.log10(h[d])), mx = Math.max(...ys), mn = Math.min(...ys);
  const span = Math.max(mx - mn, 0.2), mid = (mx + mn) / 2; // 작은 변동 과장 방지
  const pts = ys.map((y, i) => `${(i * W / (ds.length - 1)).toFixed(1)},${(H / 2 - (y - mid) * (H - 4) / span).toFixed(1)}`);
  const c = h[ds.at(-1)] < h[ds[0]] ? 'u' : h[ds.at(-1)] > h[ds[0]] ? 'd' : 'z';
  return `<svg class="spark ${c}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="최근 ${ds.length}일 웹 순위 `
    + `${h[ds[0]].toLocaleString()}위에서 ${h[ds.at(-1)].toLocaleString()}위"><polyline points="${pts.join(' ')}"/></svg>`;
}
const useWeb = () => (R?.rows || []).some(r => (r.scores?.length || 0) < SCORE_MIN);

// 최근 2주 점수 막대: 막대 높이는 5~10점 표시 척도 그대로(작은 차이를 늘리지 않음), 마지막 막대 강조
function scoreBars(r) {
  const s = r.scores.slice(-14), n = s.length, now = s.at(-1), diff = +(now.toFixed(1) - s[0].toFixed(1)).toFixed(1);
  const pct = v => Math.max(4, (v - 5) / 5 * 100);
  const chg = diff > 0 ? `<span class="wchg up">▲ ${diff.toFixed(1)}점 <em>2주 전보다</em></span>`
    : diff < 0 ? `<span class="wchg dn">▼ ${(-diff).toFixed(1)}점 <em>2주 전보다</em></span>` : '<span class="wchg eq">2주 전과 같아요</span>';
  return `<div class="chead"><p class="clabel">웹하드인덱스 점수 · 최근 ${n}회</p>`
    + `<div class="cbig">${now.toFixed(1)}<small>/10</small></div>${chg}</div>`
    + lineSvg(s.map(pct), s.map(v => v.toFixed(1)), '점수', '점')
    + `<div class="wx"><span>${n}회 전</span><span class="xnow">오늘</span></div>`;
}

function page({ title, desc, body, pre = '', noindex = false, ld = null, script = true, cur = '' }) {
  const ac = k => (cur === k ? ' aria-current="page"' : '');
  const csp = "default-src 'self'; img-src 'self'; font-src 'self'; style-src 'self'; script-src 'self'; "
    + "object-src 'none'; form-action 'none'; base-uri 'self'";
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="referrer" content="strict-origin-when-cross-origin">${noindex ? '\n<meta name="robots" content="noindex">' : ''}
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="웹하드인덱스"><meta property="og:locale" content="ko_KR">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta name="twitter:card" content="summary_large_image">${HAS_BASE ? `
<meta property="og:image" content="${BASE}og.png"><meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630"><meta property="og:image:alt" content="웹하드인덱스 - 웹하드 순위를 매일 공개 지표로 비교해요">` : ''}
<link rel="icon" href="${pre}favicon.ico" sizes="16x16 32x32 48x48">
<link rel="icon" href="${pre}favicon.svg" type="image/svg+xml"><link rel="icon" href="${pre}favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="${pre}apple-touch-icon.png"><link rel="icon" href="${pre}icon-192.png" sizes="192x192" type="image/png">
<link rel="stylesheet" href="${pre}${CSS}">${script ? `<script defer src="${pre}${APP}"></script>` : ''}
${ld ? `<script type="application/ld+json">${JSON.stringify(ld)}</script>` : ''}</head>
<body><a class="skip" href="#main">본문 바로가기</a>
<header class="bar"><div class="wrap"><nav class="nav" aria-label="주요 메뉴"><a href="${pre}./"${ac('rank')}>순위</a>
<a href="${pre}benefits.html"${ac('ben')}>혜택</a><a href="${pre}method.html"${ac('method')}>계산 기준</a>
<a class="util" href="${pre}terms.html"${ac('terms')}>이용 안내</a></nav>
<a class="brand" href="${pre}./"><img class="mark" src="${pre}favicon.svg" alt="" width="18" height="18"><span class="bt">웹하드인덱스</span></a></div></header>
<main id="main">${body}</main>
${footer(pre, cur)}
</body></html>`;
}
// 푸터: 왼쪽 소개, 오른쪽 제목 붙은 링크 묶음, 아래 저작권 줄(상단 메뉴와 다른 구성)
function footer(pre, cur) {
  const a = (href, label, k) => `<li><a href="${pre}${href}"${cur === k ? ' aria-current="page"' : ''}>${label}</a></li>`;
  return `<footer class="foot"><div class="wrap"><div class="fgrid">
<div class="fabout"><a class="fbrand" href="${pre}./"><img src="${pre}favicon.svg" alt="" width="20" height="20">웹하드인덱스</a>
<p>공개 지표로 매일 다시 정하는 웹하드 순위</p></div>
<div class="fcol"><h2>둘러보기</h2><ul>${a('./', '웹하드 순위')}${a('benefits.html', '혜택 모음')}</ul></div>
<div class="fcol"><h2>도움말</h2><ul>${a('method.html', '순위 기준')}${a('method.html#faq', '자주 묻는 질문')}`
    + `${a('terms.html', '이용 안내', 'terms')}</ul></div></div>
<div class="fbottom"><span>© ${new Date().getUTCFullYear()} 웹하드인덱스</span>
<span>순위·점수는 참고용 정보이며 앱 평점이 아니에요. 콘텐츠의 무단 복제·수집을 금지합니다.</span></div></div></footer>`;
}
// 검색용: 색인 대상 페이지에 대표 주소(canonical·og:url)를 붙이고 사이트맵 목록에 모은다(BASE_URL이 있을 때만).
const INDEXED = [];
const write = (f, html) => {
  if (HAS_BASE && !html.includes('name="robots" content="noindex"') && f !== '404.html') {
    const url = BASE + (f === 'index.html' ? '' : f);
    INDEXED.push(url);
    html = html.replace('</head>', `<link rel="canonical" href="${url}"><meta property="og:url" content="${url}"></head>`);
  }
  fs.writeFileSync(path.join(OUT, f), html);
};
const adNote = '<p class="note"><span class="ad">광고·제휴</span> 표시 업체의 순위는 참고용으로 봐 주세요.</p>';

function statusLine() {
  if (!R) return '<p class="status stale" role="status"><span><span class="dot"></span><b>갱신 준비 중</b></span></p>';
  // 예정 시각을 3시간 넘기면 늦어진 사실만 짧게 알린다.
  // 다음 예정은 마지막 확인의 KST 날짜 다음 날 09:17 KST로 다시 계산(저장값보다 우선)
  const kd = new Date(Date.parse(R.checkedAt) + 9 * 3600e3).toISOString().slice(0, 10);
  const nextAt = new Date(Date.parse(`${kd}T00:17:00Z`) + 864e5);
  const stale = Date.now() - nextAt > 3 * 3600e3;
  return `<p class="status${stale ? ' stale' : ''}"><span><span class="dot"></span>마지막 갱신 `
    + `<b><time datetime="${R.updatedAt}" data-rel>${kst(R.updatedAt)}</time></b></span>`
    + `${stale ? '<span><b>갱신이 늦어지고 있어요</b></span>' : ''}</p>`;
}

// ── 홈 ───────────────────────────────────────────────
function board(rows) {
  if (rows.every(r => (r.scores?.length || 0) < 2)) {
    return '<section class="board" aria-label="오늘의 등락"><div class="m0"><h2>어제와 비교한 점수</h2>'
      + '<p class="first">첫 집계예요. 다음 갱신부터 어제와 비교한 변화를 보여 드려요.</p></div></section>';
  }
  const up = rows.filter(r => sd(r) > 0).length, dn = rows.filter(r => sd(r) < 0).length;
  // 왼쪽: 점수 기준 오른 곳·내린 곳 수(각각 칸), 오른쪽: 웹 순위 기준 많이 오른 곳 3곳
  const ups = rows.filter(r => webPct(r) >= 0.05).sort((a, b) => webPct(b) - webPct(a)).slice(0, 3);
  const li = (r, i) => `<li><span class="no">${i + 1}</span><a href="v/${r.id}.html">${esc(byId(r.id).name)}</a>`
    + `<span class="u">▲${webPct(r).toFixed(1)}%</span></li>`;
  const tile = (k, label, n) => `<div class="tile ${k}"><span class="tl">${label}</span><b>${n}<small>곳</small></b></div>`;
  return `<section class="board b2" aria-label="오늘의 변화"><div class="tiles">
${tile('u', '점수 오른 곳', up)}${tile('d', '점수 내린 곳', dn)}</div>
<div class="tops"><h2>웹 순위 많이 오른 곳</h2>${ups.length
  ? `<ol class="mov top3">${ups.map(li).join('')}</ol>`
  : '<p class="first">오늘은 웹 순위가 오른 곳이 없어요.</p>'}</div>
</section>`;
}
const webNote = '<p class="note">기록이 충분히 쌓이기 전까지 흐름 칸은 공개 웹 트래픽 순위로 보여 드려요.</p>';
const replayNote = () => (R?.replayedUntil
  ? `<p class="note">${+R.replayedUntil.slice(5, 7)}/${+R.replayedUntil.slice(8, 10)}까지의 흐름은 서비스 시작 전이라 `
    + '공개 자료로 추정한 값이에요.</p>' : '');
const pendNote = p => `<p class="note">새로 추가된 ${p.map(id => esc(byId(id)?.name || id)).join(', ')}은(는) `
  + '데이터가 모이면 순위에 들어가요.</p>';
function home() {
  const month = ym(R ? kst(R.updatedAt) : todayKst());
  const rows = R?.rows || [];
  const shown = R ? shownScores(rows) : [];
  rows.forEach((r, i) => { SHOWN[r.id] = shown[i]; });
  const trs = rows.map((r, i) => {
    const v = byId(r.id), ben = visible(r.id), b0 = ben.find(b => b.kind === 'join') || ben[0];
    return `<tr class="${r.rank <= 3 ? 'top' : ''}" data-href="v/${v.id}.html" data-rank="${r.rank}" data-sd="${sd(r)}" `
      + `data-web="${webPct(r).toFixed(3)}" data-tr="${r.trendPct ?? -1e9}" data-dl="${r.dlMin ?? 0}">
<td class="rk"><span>${r.rank}</span></td><td class="mv">${move(r.move)}</td>
<td><div class="vend"><div>${brand(v, `v/${v.id}.html`)}`
      + `${r.ad ? ' <span class="ad">광고·제휴</span>' : ''}
<div class="sub">웹 ${webTxt(r)}</div>
<a class="visit m-only" href="${goHref(v)}" rel="${goRel(v)}">바로가기<span class="sr"> ${esc(v.name)} 공식 사이트</span></a></div></div></td>
<td class="num sc">${shown[i]}<small>/10</small></td>
<td class="num c-web fl-${cls(webPct(r))}">${webTxt(r)}${webStep(r)}</td>
<td class="c-sp">${useWeb() ? webSpark(v) : spark(r.scores)}</td>
<td class="ben c-ben">${b0 ? `<span class="bchip">${benText(b0)}</span>` : '<span class="eq">미확인</span>'}</td>
<td class="c-go">${affTag(v)}<a class="visit" href="${goHref(v)}" rel="${goRel(v)}">
바로가기<span class="sr"> ${esc(v.name)} 공식 사이트</span></a></td></tr>`;
  }).join('\n');
  const th = (label, key, c = '') => `<th scope="col" class="num ${c}"${key ? ` data-sort="${key}" aria-sort="none"` : ''}>`
    + `${key ? `<button type="button">${label}</button>` : label}</th>`;
  const table = !R ? '' : `<table class="grid" id="rank"><caption class="sr">${month} 웹하드 순위표. 열 제목 버튼으로 정렬할 수 있어요.</caption>
<thead><tr><th scope="col" data-sort="rank" aria-sort="ascending"><button type="button">순위</button></th><th scope="col">변동</th>
<th scope="col">업체</th>${th('점수', 'sd')}${th('웹 순위', 'web', 'c-web')}
<th scope="col" class="c-sp">최근 2주 ${useWeb() ? '웹 순위' : '점수'} 흐름</th><th scope="col" class="c-ben">가입 혜택</th>
<th scope="col" class="c-go"><span class="sr">공식 사이트</span></th></tr></thead><tbody>${trs}</tbody></table>`;
  const ld = R && { '@context': 'https://schema.org', '@type': 'ItemList', name: `${month} 웹하드 순위`,
    itemListElement: rows.map(r => ({ '@type': 'ListItem', position: r.rank, name: byId(r.id).name, url: `v/${r.id}.html` })) };
  // 휴대폰에서는 전체 순위를 먼저, 오늘의 변화를 뒤에 보여 준다(CSS order).
  const body = `<div class="wrap home">${statusLine()}<h1>${month} 웹하드 순위</h1>
${R ? `<section class="chg-sec"><h2 class="sec">오늘의 변화</h2>${board(rows)}</section>` : ''}
<section class="rank-sec">${R ? `<h2 class="sec">전체 순위 <small>${rows.length}곳</small></h2>` : ''}
<p class="lede">웹하드 ${rows.length || V.length}곳을 공개 지표로 매일 비교해요. <a href="method.html">계산 기준 보기</a></p>
${table}${useWeb() && R ? webNote : replayNote()}${R?.pending?.length ? pendNote(R.pending) : ''}
${rows.some(r => r.ad) ? adNote : ''}</section></div>`;
  write('index.html', page({ cur: 'rank', title: `${month} 웹하드 순위 · 추천 비교 | 웹하드인덱스`, ld, body,
    desc: `${month} 웹하드 순위를 웹 트래픽과 앱 다운로드 지표로 매일 비교해요. `
      + '업체별 점수 등락과 최근 흐름, 가입 혜택·이벤트를 한 표에서 확인하세요.' }));
}

// ── 상세 ─────────────────────────────────────────────
function detail(v) {
  const r = R?.rows.find(x => x.id === v.id);
  const ben = visible(v.id);
  const mark = hasLogo(v) ? `<img class="dlogo lg-${v.id}" src="../i/l-${v.id}.webp" alt="" `
    + `width="${LOGO[v.id].w}" height="${LOGO[v.id].h}">` : icon(v, '../', 56);
  const benHtml = ben.length ? `<ul class="blist">${ben.map(b => `<li><span class="kind">${b.kind === 'join' ? '가입' : '이벤트'}</span>`
    + `<span>${benText(b)}${b.conditions ? `<span class="small"> · ${esc(b.conditions)}</span>` : ''}</span></li>`).join('')}</ul>`
    : '<p class="eq">확인된 혜택 정보가 없어요.</p>';
  const stats = !r ? '<p class="eq">아직 순위가 계산되지 않았어요.</p>' : `<dl class="hstats">
<div><dt>점수</dt><dd><b>${SHOWN[r.id]}</b><small>/10</small>
${sd(r) ? ` <span class="c-${cls(sd(r))}">${signed(sd(r), 1)}</span>` : ''}</dd></div>
<div><dt>순위 변동</dt><dd>${move(r.move)}</dd></div>
<div><dt>웹 순위</dt><dd>${webTxt(r)} ${webStep(r)}</dd></div></dl>`;
  const hero = `<section class="hero"><p class="crumb"><a href="../">순위</a> › ${esc(v.name)}</p>
<div class="htop"><div class="hid"><h1>${esc(v.name)}</h1>${mark}${r ? `<span class="drk">${r.rank}위</span>` : ''}</div>
<a class="btn hgo" href="${goHref(v, '../')}" rel="${goRel(v)}">공식 사이트로 가기</a></div>
${v.affiliate ? '<p class="affnote">이 버튼은 제휴 링크예요. 이용하시면 웹하드인덱스가 수수료를 받을 수 있어요.</p>' : ''}
${stats}
${r?.ad ? '<p class="adbox"><span class="ad">광고·제휴</span> 이 업체의 오늘 순위는 참고용으로 봐 주세요.</p>' : ''}
<div class="hben"><h2>가입 혜택·이벤트</h2>${benHtml}</div></section>`;
  const enough = r && r.history.length >= SCORE_MIN;
  const trend = `<div class="dgrid${enough ? '' : ' one'}"><section class="card ccard">${webChart(v)}</section>`
    + (enough ? `<section class="card ccard">${scoreBars(r)}${replayNote()}</section>` : '')
    + '</div>';
  const others = (R?.rows || []).filter(x => x.id !== v.id).map(x => { const o = byId(x.id);
    const mark = hasLogo(o)
      ? `<img class="lg-${o.id}" src="../i/l-${o.id}.webp" alt="" width="${LOGO[o.id].w}" height="${LOGO[o.id].h}" loading="lazy">`
      : icon(o, '../', 32);
    return `<li><a href="${o.id}.html"><span class="ologo">${mark}</span>`
      + `<span class="oname"><span class="orank">${x.rank}위</span> ${esc(o.name)}</span></a></li>`; }).join('');
  const body = `<div class="wrap">${hero}${trend}
<section class="card others"><div class="ohead"><h2>다른 업체 보기</h2><div class="onav" hidden>
<button type="button" data-d="-1" aria-label="이전 업체">‹</button>
<button type="button" data-d="1" aria-label="다음 업체">›</button></div></div>
<ul class="orow">${others}</ul></section></div>`;
  const ld = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: '웹하드 순위', item: '../' },
    { '@type': 'ListItem', position: 2, name: v.name }] };
  write(`v/${v.id}.html`, page({ cur: 'rank', pre: '../', ld, body,
    title: `${v.name} 웹하드 순위·종합 점수와 가입 혜택 이벤트 | 웹하드인덱스`,
    desc: `${v.name}의 오늘 웹하드 순위와 10점 만점 종합 점수와 어제와 비교한 변화, 최근 순위 흐름, `
      + '웹 트래픽·앱 다운로드 지표와 가입 혜택·이벤트를 한곳에서 확인하세요.' }));
}

// ── 이동 페이지 (공식 주소는 뒤집은 base64로만) ─────────────
function goPage(v) {
  // 도착 주소: 제휴 주소가 있으면 제휴, 없으면 공식. 소스에는 뒤집은 base64로만 둔다(보안 수단 아님).
  const dest = v.affiliate || v.url;
  const enc = Buffer.from(dest).toString('base64').split('').reverse().join('');
  const body = `<div class="wrap narrow"><h1>${esc(v.name)} 공식 사이트로 이동해요</h1>
<p id="go" data-u="${enc}">잠시만 기다려 주세요…</p>
<noscript><p><a href="${esc(v.url)}" rel="nofollow">${esc(v.name)} 공식 사이트로 이동</a></p></noscript>
${v.affiliate ? '<p class="affnote">제휴 링크로 이동해요. 이용하시면 웹하드인덱스가 수수료를 받을 수 있어요.</p>' : ''}
<p><a href="../../v/${v.id}.html">← ${esc(v.name)} 상세로 돌아가기</a></p></div>`;
  const html = page({ pre: '../../', noindex: true, body, script: false, title: `${v.name} 공식 사이트로 이동 | 웹하드인덱스`,
    desc: `${v.name} 공식 사이트로 이동하는 안내 페이지예요. 자동으로 이동하지 않으면 상세 페이지로 돌아가 주세요.` })
    // JS가 꺼져 있으면 공식 주소로 보낸다(제휴 주소는 쓰지 않음)
    .replace('</head>', `<noscript><meta http-equiv="refresh" content="0;url=${esc(v.url)}"></noscript>`
      + `<script defer src="../../${GO}"></script></head>`);
  fs.mkdirSync(`${OUT}/go/${v.id}`, { recursive: true });
  write(`go/${v.id}/index.html`, html);
}

// ── 혜택 모음 ─────────────────────────────────────────
function benefits() {
  const order = R ? R.rows.map(r => [r.id, r.rank]) : V.map((v, i) => [v.id, i + 1]);
  // 확인된 항목만 한 줄씩. 없으면 PC는 '–', 휴대폰은 줄을 숨긴다.
  const cell = (list, k, label) => {
    // 숫자(금액·포인트·횟수)는 굵게. 엔티티(&#39; 등) 안의 숫자는 건드리지 않음.
    const em = t => t.replace(/(?<![#\w&])\d[\d,]*(?:\.\d+)?(?:%|BP|P|원|장|배|일|개월)?/g, m => `<b>${m}</b>`);
    const its = list.filter(b => b.kind === k);
    const xs = its.map(b => `<span class="b-i">${em(benText(b))}</span>`).join('');
    return `<td class="b-c${xs ? '' : ' none'}"><span class="b-l">${label}</span>`
      + `<span class="b-t${its.length > 1 ? ' multi' : ''}">${xs || '<span class="eq">–</span>'}</span></td>`;
  };
  const rows = order.map(([id, rank]) => {
    const v = byId(id), list = visible(id);
    // 혜택순 정렬용: 가입 혜택의 포인트 숫자(P·BP·B). 포인트가 아니면 0 → 뒤로.
    const pt = Math.max(0, ...list.filter(b => b.kind === 'join')
      .map(b => (/([\d,]+)\s*(?:BP|B|P)\b/.exec(b.text) || [0, '0'])[1].replace(/,/g, '') * 1));
    return `<tr data-k="${[...new Set(list.map(b => b.kind))].join(' ')}" data-rank="${rank}" data-pt="${pt}" data-href="v/${id}.html">`
      + `<td class="b-rk">${rank}</td><td class="b-v"><div class="vend">${brand(v, `v/${id}.html`)}</div></td>`
      + cell(list, 'join', '혜택') + cell(list, 'event', '이벤트') + '</tr>';
  }).join('\n');
  const body = `<div class="wrap"><h1>웹하드 가입 혜택·이벤트 모음</h1>
<div class="btools"><div class="filters" role="group" aria-label="혜택 종류" hidden>
<button type="button" aria-pressed="true" data-f="">전체</button>
<button type="button" aria-pressed="false" data-f="join">가입 혜택</button>
<button type="button" aria-pressed="false" data-f="event">이벤트</button></div>
<div class="bsort" hidden><button type="button" id="bsort" aria-haspopup="menu" aria-expanded="false" aria-controls="bsortm"><span class="sr">정렬: </span><span class="bv">순위순</span></button>
<div class="menu" id="bsortm" role="menu" aria-label="정렬" hidden><button type="button" role="menuitemradio" aria-checked="true" data-v="rank">순위순</button><button type="button" role="menuitemradio" aria-checked="false" data-v="pt">혜택순</button></div></div></div>
<p class="empty" hidden>조건에 맞는 업체가 없어요.</p>
<table class="btab"><thead><tr><th scope="col"><span class="sr">순위</span></th><th scope="col">업체</th>
<th scope="col">가입 혜택</th><th scope="col">이벤트</th></tr></thead>
<tbody>${rows}</tbody></table>
<p class="note">업체 공식 화면에서 확인한 항목만 보여요(–는 확인된 내용 없음). 혜택순은 가입 포인트 숫자가 큰 순서예요(P·BP 단위가 달라 실제 가치와는 다를 수 있어요).
혜택은 바뀔 수 있으니 이용 전에 공식 화면에서 다시 확인해 주세요.</p></div>`;
  write('benefits.html', page({ cur: 'ben', body, title: '웹하드 가입 혜택·이벤트 모음 (업체별 비교) | 웹하드인덱스',
    desc: '웹하드 업체별 가입 혜택과 진행 중인 이벤트를 한 표로 모았어요. 포인트·보너스 단위와 공식 화면 확인 상태를 원문 그대로 보여 드리고, 업체 상세로 바로 이어져요.' }));
}

// ── 계산 기준 + FAQ ───────────────────────────────────
function method() {
  const faq = [
    ['점수는 앱 평점인가요?', '아니요. 여러 공개 지표를 종합해 10점 만점으로 나타낸 참고용 점수이며 앱 마켓 평점과 다릅니다.'],
    ['얼마나 자주 바뀌나요?', '하루 한 번 자료를 모아 순위를 다시 정합니다. 실시간 순위가 아닙니다.'],
    ['자료를 받지 못한 날은 어떻게 되나요?', '이전에 확인한 자료 등을 활용해 순위가 크게 흔들리지 않도록 처리하고, 그 사실을 내부에 기록합니다.'],
    ['광고·제휴 표시는 무엇인가요?', '운영상 기준이 반영된 업체에 붙는 표시입니다. 표시가 있는 날의 순위는 참고용으로 봐 주세요.'],
  ];
  const ld = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => (
    { '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) };
  const body = `<div class="wrap narrow"><h1>웹하드 순위 계산 기준</h1>
<section class="card"><h2>순위를 정하는 방식</h2><ul class="small">
<li>웹 방문량, 앱 이용 규모 등 누구나 확인할 수 있는 공개 지표를 종합해 순위를 정해요.</li>
<li>하루 사이 일시적인 변동이 순위를 크게 흔들지 않도록 최근 흐름을 함께 반영해요.</li>
<li>같은 자료라면 언제나 같은 결과가 나오며, 무작위 요소는 쓰지 않아요.</li>
<li>지표별 세부 비중과 계산식은 공정한 운영을 위해 공개하지 않아요.</li></ul></section>
<section class="card"><h2>갱신과 표시</h2><ul class="small"><li>하루 한 번 순위를 새로 정해요. 마지막 갱신은 자료가 실제로 바뀐 시각이에요.</li>
<li>점수는 업체 간 상대 비교를 10점 만점으로 나타낸 값이에요.</li>
<li>등락 색은 오르면 빨강 ▲, 내리면 파랑 ▼이에요.</li></ul></section>
<section class="card" id="faq"><h2>자주 묻는 질문</h2><dl class="faq">${faq.map(([q, a]) => `<dt>${q}</dt><dd>${a}</dd>`).join('')}</dl></section>
</div>`;
  write('method.html', page({ cur: 'method', body, ld, title: '웹하드 순위 계산 기준과 자주 묻는 질문 | 웹하드인덱스',
    desc: '웹하드인덱스가 웹하드 순위를 정하는 기준이에요. 여러 공개 지표를 매일 종합해 10점 만점 점수로 나타내는 방식과 갱신 주기, 자주 묻는 질문을 안내합니다.' }));
}

// ── 이용 안내 ─────────────────────────────────────────
function terms() {
  const items = [
    ['정보의 성격', '웹하드인덱스의 순위·점수·혜택 정보는 공개 자료를 바탕으로 정리한 참고용 정보예요. '
      + '정확성과 최신성을 위해 노력하지만, 내용의 완전성이나 특정 목적에의 적합성을 보장하지 않아요.'],
    ['서비스 선택', '웹하드 서비스의 가입과 이용은 이용자 본인의 판단과 책임으로 결정해 주세요. '
      + '웹하드인덱스는 이용자와 각 업체 사이의 거래나 분쟁에 관여하지 않아요.'],
    ['업체 이용 조건', '요금, 혜택, 이벤트, 환불 등 자세한 이용 조건은 각 업체의 공식 안내와 약관을 따라요. '
      + '혜택은 예고 없이 바뀌거나 끝날 수 있으니 이용 전에 공식 화면에서 확인해 주세요.'],
    ['외부 사이트', '바로가기로 이동한 업체 사이트는 웹하드인덱스가 운영하지 않으며, 이동 후에는 해당 업체의 정책이 적용돼요.'],
    ['무단 이용 금지', '이 사이트의 순위, 점수, 문구, 디자인, 화면 구성, 데이터 등 모든 콘텐츠는 웹하드인덱스에 권리가 있어요. '
      + '사전 허락 없이 복제·배포·수정하거나, 자동화 도구로 수집(크롤링·스크래핑)하거나, '
      + '이를 이용해 같거나 비슷한 서비스를 만드는 행위를 금지해요.'],
    ['안내의 변경', '이 안내는 서비스 운영에 따라 바뀔 수 있으며, 바뀐 내용은 이 페이지에 게시한 때부터 적용돼요.'],
  ];
  const body = `<div class="wrap narrow"><h1>이용 안내</h1>
<section class="card terms">${items.map(([h, t]) => `<h2>${h}</h2><p class="small">${t}</p>`).join('\n')}
<p class="small tdate">시행일 2026년 12월 10일</p></section></div>`;
  write('terms.html', page({ cur: 'terms', body, title: '이용 안내 - 정보 활용 범위와 유의 사항 | 웹하드인덱스',
    desc: '웹하드인덱스의 순위·점수·혜택 정보는 참고용이에요. 서비스 선택과 업체 이용 조건, 외부 사이트 이동, '
      + '콘텐츠 무단 복제·수집 금지 등 이용 시 알아 둘 내용을 안내합니다.' }));
}

function notFound() {
  write('404.html', page({ noindex: true, script: false, title: '페이지를 찾을 수 없어요 | 웹하드인덱스',
    desc: '요청한 페이지가 없어요. 웹하드인덱스 홈에서 오늘의 웹하드 순위를 확인해 주세요.',
    body: '<div class="wrap narrow"><h1>페이지를 찾을 수 없어요</h1><p><a class="btn" href="./">웹하드 순위 홈으로</a></p></div>' }));
}

home();
V.forEach(detail);
V.forEach(goPage);
benefits();
method();
terms();
notFound();
if (HAS_BASE) {
  const day = (R?.checkedAt || new Date().toISOString()).slice(0, 10);
  fs.writeFileSync(`${OUT}/sitemap.xml`, '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + INDEXED.map(u => `<url><loc>${u}</loc><lastmod>${day}</lastmod></url>`).join('\n') + '\n</urlset>\n');
  fs.writeFileSync(`${OUT}/robots.txt`, `User-agent: *\nAllow: /\nSitemap: ${BASE}sitemap.xml\n`);
}
fs.copyFileSync('assets/fonts/Pretendard-LICENSE.txt', `${OUT}/f/LICENSE.txt`);
console.log('built', R ? `rows=${R.rows.length}` : 'no results', 'pages', V.length * 2 + 5);
