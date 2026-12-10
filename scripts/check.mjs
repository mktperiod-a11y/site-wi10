// 배포 전 검사: 금지 문자열, 내부 링크, 6개 폭 렌더링(가로 스크롤·깨진 이미지·콘솔/CSP 오류·터치 영역), JS 끔.
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = 'dist', fails = [];
const files = (d = ROOT) => fs.readdirSync(d, { withFileTypes: true })
  .flatMap(e => e.isDirectory() ? files(path.join(d, e.name)) : [path.join(d, e.name)]);
const all = files(), html = all.filter(f => f.endsWith('.html'));
// 1) 금지 문자열: 제외 업체·개인정보 패턴. 값은 출력하지 않고 위치·개수만.
const banned = ['미투디스크', '파일캐스트', '파일이즈', '애플파일', '스마트파일', '피디팝', '꿀파일', '티플', 'tple.co.kr',
  'me2disk', 'filecast', 'fileis', 'applefile', 'smartfile', 'pdpop', 'ggulfile'];
const priv = [/\btple\b/, /[\w.+-]+@[\w-]+\.[\w.]+/, /github\.com\//i, /\/home\/|\/root\//, /\{\{|__BASE_URL__/];
const scan = [...all.filter(f => /\.(html|js|css|txt|xml)$/.test(f) && !f.includes('/f/'))];
for (const f of scan) {
  const s = fs.readFileSync(f, 'utf8').toLowerCase();
  const n = banned.filter(b => s.includes(b.toLowerCase())).length + priv.filter(re => re.test(s)).length;
  if (n) fails.push(`금지 문자열 ${n}종: ${f}`);
}
for (const f of all.filter(f => f.endsWith('.html'))) {
  const s = fs.readFileSync(f, 'utf8');
  for (const m of s.matchAll(/(?:href|src)="([^"#]+)"/g)) {
    const u = m[1];
    const own = process.env.BASE_URL && u.startsWith(process.env.BASE_URL.replace(/\/?$/, '/')); // 대표 주소(canonical)
    if (/^https?:/.test(u)) { if (!f.includes('/go/') && !own) fails.push(`외부 링크: ${f}`); continue; }
    let t = path.join(path.dirname(f), u); if (u.endsWith('/') || u === './') t = path.join(t, 'index.html');
    if (!fs.existsSync(t)) fails.push(`깨진 링크: ${f} → ${u}`);
  }
  if (!/<title>.{30,60}<\/title>/.test(s) && !f.endsWith('404.html') && !f.includes('/go/')) fails.push(`title 길이: ${f}`);
  const d = s.match(/name="description" content="([^"]*)"/)?.[1] || '';
  if ((d.length < 80 || d.length > 150) && !f.includes('/go/') && !f.endsWith('404.html')) fails.push(`description 길이 ${d.length}: ${f}`);
}
// 1-b) 이동 링크(P절): ①제휴 주소 원문·평문 base64가 결과물에 없음 ②data-u가 도착 주소(제휴→공식)로 풀림
// ③JS 꺼짐 시 공식 주소로 보냄 ④sponsored는 제휴 업체에만. 도착 주소는 아래 브라우저 검사에서 확인.
const VS = JSON.parse(fs.readFileSync(process.env.VENDORS || 'data/vendors.json', 'utf8'));
const allText = scan.map(f => fs.readFileSync(f, 'utf8')).join('\n');
for (const v of VS) {
  const gp = `${ROOT}/go/${v.id}/index.html`;
  if (!fs.existsSync(gp)) { fails.push(`이동 페이지 없음: ${v.id}`); continue; }
  const g = fs.readFileSync(gp, 'utf8'), dest = v.affiliate || v.url;
  if (v.affiliate && (allText.includes(v.affiliate) || allText.includes(Buffer.from(v.affiliate).toString('base64'))))
    fails.push(`제휴 주소 원문 노출: ${v.id}`);
  const enc = g.match(/data-u="([^"]+)"/)?.[1];
  if (!enc || Buffer.from(enc.split('').reverse().join(''), 'base64').toString() !== dest) fails.push(`이동 주소 불일치: ${v.id}`);
  if (!g.includes(`<noscript><meta http-equiv="refresh" content="0;url=${v.url}">`)) fails.push(`JS 꺼짐 대체 없음: ${v.id}`);
  const rels = [...fs.readFileSync(`${ROOT}/index.html`, 'utf8').matchAll(new RegExp(`href="go/${v.id}/" rel="([^"]+)"`, 'g'))];
  if (!rels.length || rels.some(m => m[1].includes('sponsored') !== !!v.affiliate)) fails.push(`rel 표시 오류: ${v.id}`);
}
// 1-c) 파비콘(Q절): 파일 4종과 모든 페이지 연결
for (const f of ['favicon.ico', 'favicon.svg', 'icon-192.png', 'apple-touch-icon.png']) {
  if (!fs.existsSync(`${ROOT}/${f}`)) fails.push(`파비콘 파일 없음: ${f}`);
}
for (const f of html) { const s = fs.readFileSync(f, 'utf8');
  if (!['favicon.ico', 'favicon.svg', 'icon-192.png', 'apple-touch-icon.png'].every(x => s.includes(x))) fails.push(`파비콘 연결 누락: ${f}`); }
// 2) 렌더링
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const srv = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => { if (e) { s.writeHead(404); return s.end();
    } s.writeHead(200, { 'content-type': types[path.extname(f)] }); s.end(d); });
}).listen(0);
const port = srv.address().port;
const { chromium } = require('playwright'); const b = await chromium.launch();
const pages = ['index.html', 'v/ondisk.html', 'v/wedisk.html', 'benefits.html', 'method.html', '404.html'];
for (const w of [360, 390, 768, 1024, 1440]) for (const pg of pages) {
  const p = await b.newPage({ viewport: { width: w, height: 800 } }); const errs = [];
  p.on('console', m => m.type() === 'error' && errs.push(m.text())); p.on('pageerror', e => errs.push(e.message));
  await p.goto(`http://localhost:${port}/${pg}`, { waitUntil: 'networkidle' });
  const r = await p.evaluate(() => {
    document.querySelectorAll('img').forEach(i => i.loading = 'eager');
    const small = [...document.querySelectorAll('a,button')].filter(e => { const b = e.getBoundingClientRect();
      return b.width && getComputedStyle(e).display !== 'inline' && (b.height < 24 || b.width < 24); }).length;
    const big = [...document.querySelectorAll('.wl img')].filter(i => { const b = i.getBoundingClientRect();
      return b.width > 170 || b.height > 50; }).length;
    return { hs: document.documentElement.scrollWidth > innerWidth, small, big };
  });
  await p.waitForTimeout(150);
  const broken = await p.evaluate(() => [...document.images].filter(i => i.complete && !i.naturalWidth).length);
  if (r.hs) fails.push(`가로 스크롤 ${w}px ${pg}`); if (broken) fails.push(`깨진 이미지 ${broken} ${w}px ${pg}`);
  if (r.big) fails.push(`로고 크기 초과 ${r.big} ${w}px ${pg}`);
  if (r.small) fails.push(`작은 터치 대상 ${r.small} ${w}px ${pg}`);
  if (errs.length) fails.push(`콘솔 오류 ${w}px ${pg}: ${errs[0].slice(0, 80)}`);
  await p.close();
}
// 2-b) 이동 페이지 도착 주소 브라우저 확인
for (const v of VS) {
  const p = await b.newPage(); let hit = null;
  await p.route(u => !u.href.startsWith(`http://localhost:${port}`), rt => { hit = hit || rt.request().url(); rt.abort(); });
  await p.goto(`http://localhost:${port}/go/${v.id}/`).catch(() => {}); await p.waitForTimeout(300);
  if (!hit || new URL(hit).host !== new URL(v.affiliate || v.url).host) fails.push(`이동 도착 주소 이상: ${v.id}`);
  await p.close();
}
// 2-1) 혜택 필터: 칩을 누르면 실제로 보이는 줄 수가 조건과 맞아야 함
{ const p = await b.newPage({ viewport: { width: 360, height: 800 } });
  await p.goto(`http://localhost:${port}/benefits.html`);
  for (const f of ['join', 'event']) {
    await p.click(`.filters button[data-f="${f}"]`);
    const r = await p.evaluate(k => { const rs = [...document.querySelectorAll('.btab tbody tr')];
      const want = rs.filter(x => x.dataset.k.split(' ').includes(k)).length;
      return { want, shown: rs.filter(x => x.getBoundingClientRect().height > 0).length }; }, f);
    if (r.want !== r.shown) fails.push(`혜택 필터(${f}) 보이는 줄 ${r.shown} ≠ 조건 ${r.want}`);
  }
  await p.click('.filters button[data-f=""]');
  const order = async v => { await p.click('#bsort'); await p.click(`#bsortm [data-v="${v}"]`);
    return p.$$eval('.btab tbody tr', rs => rs.map(r => [+r.dataset.rank, +r.dataset.pt])); };
  const byPt = await order('pt'), byRank = await order('rank');
  if (byPt.some((x, i) => i && (byPt[i - 1][1] < x[1] || (byPt[i - 1][1] === x[1] && byPt[i - 1][0] > x[0]))))
    fails.push('혜택순 정렬 순서 이상');
  if (byRank.some((x, i) => i && byRank[i - 1][0] > x[0])) fails.push('순위순 정렬 순서 이상');
  await p.close(); }
// 3) JS 끔: 순위·변동·갱신 시각이 HTML에 있음
const ctx = await b.newContext({ javaScriptEnabled: false }); const p = await ctx.newPage();
await p.goto(`http://localhost:${port}/index.html`);
const nojs = await p.evaluate(() => ({ rows: document.querySelectorAll('#rank tbody tr').length,
  time: !!document.querySelector('.status'), detail: document.querySelectorAll('a[href^="v/"]').length }));
if (fs.existsSync('data/results/latest.json') || process.env.RESULTS) { if (!nojs.rows || !nojs.detail) fails.push('JS 끔: 순위표 없음'); }
if (!nojs.time) fails.push('JS 끔: 상태 줄 없음');
await b.close(); srv.close();
console.log(fails.length ? `실패 ${fails.length}\n- ` + fails.join('\n- ')
  : `통과: html ${html.length}개, 렌더 ${pages.length * 5}회, JS 끔 순위 ${nojs.rows}줄`);
process.exit(fails.length ? 1 : 0);
