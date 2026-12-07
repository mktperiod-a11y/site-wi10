// 예약 실행 중복 방지: 오늘(KST) 이미 성공한 실제 계산이 있으면 skip=true. 수동 실행은 항상 진행.
import fs from 'node:fs';
const kst = d => new Date(new Date(d).getTime() + 9 * 3600e3).toISOString().slice(0, 10);
const h = fs.existsSync('data/history.json') ? JSON.parse(fs.readFileSync('data/history.json', 'utf8')) : [];
const today = kst(Date.now());
const done = h.some(x => x.status === 'ok' && !x.replayed && kst(x.at) === today);
const skip = process.env.EVENT === 'schedule' && done;
console.log(skip ? `오늘(${today}) 이미 갱신했어요. 건너뜀` : `진행 (${today})`);
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `skip=${skip}\n`);
