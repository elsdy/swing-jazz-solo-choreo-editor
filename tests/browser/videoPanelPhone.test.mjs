// tests/browser/videoPanelPhone.test.mjs — 폰 폭 영상 패널의 실제 배치 (RM-69 · RM-73)
//
// 단위 시험(videoPanelMarkup)은 CSS **글**만 잰다. 이 시험은 진짜 브라우저에 앱을 띄워 상자를 잰다.
// 의존성을 더하지 않으려고 headless Chrome 을 직접 띄우고 CDP(Chrome DevTools Protocol)를 Node 내장 WebSocket 으로
// 부른다. 앱 파일은 이 시험이 띄우는 작은 정적 서버가 내준다(server.py 의 데이터 폴더를 건드리지 않게).
// Chrome 을 못 찾으면(또는 Node 에 WebSocket 이 없으면) 까닭을 적고 건너뛴다 — `CHROME_PATH` 로 길을 줄 수 있다.
//
// 잰 값(2026-12-05, 고치기 전): 390×720 에서 `.video-body` 의 첫 줄(영상 칸) 2px, 영상 칸 높이 200px,
// 연습 줄이 영상 칸 안에서 시작해 151px 겹침 · 360 폭에 제목 칩이 붙은 링크를 넣으면 본문 열 720px.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** 쓸 Chrome 의 길. 못 찾으면 null. */
// @complexity time=O(1) space=O(1) cc=5
function findChrome() {
  const fixed = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ].filter(Boolean);
  for (const p of fixed) if (existsSync(p)) return p;
  for (const name of ['google-chrome', 'chromium', 'chromium-browser']) {
    const r = spawnSync('which', [name], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  }
  return null;
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.md': 'text/markdown' };

/** 저장소를 내주는 정적 서버. 저장소 밖 길은 거절한다. */
// @complexity time=O(1) space=O(1) cc=4
function startStatic() {
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
    let file = join(ROOT, path || 'index.html');
    if (!file.startsWith(ROOT) || !existsSync(file)) { res.writeHead(404); res.end(); return; }
    if (statSync(file).isDirectory()) file = join(file, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/** headless Chrome 을 띄우고 DevTools 주소를 받는다. */
// @complexity time=O(1) space=O(1) cc=3
function launchChrome(exe, profile) {
  const proc = spawn(exe, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--mute-audio', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  return new Promise((resolve, reject) => {
    let err = '';
    const timer = setTimeout(() => reject(new Error(`Chrome 이 DevTools 주소를 내지 않았다:\n${err}`)), 15000);
    proc.stderr.on('data', (d) => {
      err += d;
      const m = err.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(timer); resolve({ proc, ws: m[1] }); }
    });
    proc.on('exit', (code) => { clearTimeout(timer); reject(new Error(`Chrome 이 끝났다(${code}):\n${err}`)); });
  });
}

/** 한 탭에 붙는 아주 작은 CDP 손님 — send 와 한 번 기다리기만. */
// @complexity time=O(1) space=O(1) cc=3
async function attachPage(browserWs) {
  const ws = new WebSocket(browserWs);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0;
  const waiting = new Map();
  const events = [];
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && waiting.has(msg.id)) { const w = waiting.get(msg.id); waiting.delete(msg.id); msg.error ? w.no(new Error(msg.error.message)) : w.ok(msg.result); }
    else if (msg.method) events.push(msg);
  };
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => {
    const mid = ++id;
    waiting.set(mid, { ok, no });
    ws.send(JSON.stringify({ id: mid, method, params, sessionId }));
  });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = (method, params) => send(method, params, sessionId);
  /** 페이지 안에서 식을 돌려 값을 받는다(약속이면 기다린다). */
  const evaluate = async (expr) => {
    const r = await page('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  return { page, evaluate, close: () => ws.close() };
}

/** 폭 · 높이를 맞추고 앱을 연 뒤, 테마를 바르고 영상 패널을 연다. 링크 줄에 제목 칩을 넣을 수도 있다. */
const OPEN_PANEL = (theme, chip) => `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 50 && !document.querySelector('[data-command="videoPanel"]'); i++) await sleep(100);
  if (${JSON.stringify(theme)}) document.documentElement.dataset.theme = ${JSON.stringify(theme)};
  else delete document.documentElement.dataset.theme;
  document.querySelectorAll('[class^=coachmark], [class*=" coachmark"]').forEach((e) => e.remove());
  const btn = [...document.querySelectorAll('[data-command="videoPanel"]')].find((b) => b.offsetParent);
  if (btn && !document.querySelector('[data-video="on"]')) btn.click();
  if (${chip}) {
    document.getElementById('youtubeUrlInput').value = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    const a = document.createElement('a');
    a.className = 'link-title-chip'; a.href = '#';
    a.textContent = 'Frankie Manning Shim Sham Solo Jazz Routine — Full Lesson with Counts and Breakdown (Slow and Fast)';
    document.getElementById('ytUrlGroup').appendChild(a);
    const first = document.querySelector('#videoBody > details.vstep');
    if (first) first.open = true;
  }
  await sleep(300);
  const box = (el) => { const b = el.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }; };
  const body = document.getElementById('videoBody');
  const frame = document.getElementById('videoFrame');
  const prac = document.getElementById('videoPractice');
  const play = document.getElementById('practicePlayBtn');
  const pb = play.getBoundingClientRect();
  const hit = document.elementFromPoint(pb.left + pb.width / 2, pb.top + pb.height / 2);
  return {
    opened: Boolean(document.querySelector('[data-video="on"]')),
    rows: getComputedStyle(body).gridTemplateRows.split(' ').map(parseFloat),
    cols: getComputedStyle(body).gridTemplateColumns.split(' ').map(parseFloat),
    body: box(body), frame: box(frame), practice: box(prac), play: box(play),
    hitIsPlay: Boolean(hit && (hit === play || play.contains(hit))),
    reset: box(document.getElementById('ytResetBtn')),
    innerWidth,
  };
})()`;

const CHROME = findChrome();
const SKIP = !CHROME ? 'Chrome 을 찾지 못했다 — CHROME_PATH 로 길을 주면 돈다'
  : typeof WebSocket !== 'function' ? 'Node 에 내장 WebSocket 이 없다(Node 22 이상이 필요하다)' : false;
if (SKIP) console.log(`# videoPanelPhone 건너뜀: ${SKIP}`);

test('폰 폭 영상 패널 (헤드리스 Chrome)', { skip: SKIP, timeout: 90000 }, async (t) => {
  const server = await startStatic();
  const profile = mkdtempSync(join(tmpdir(), 'choreo-browser-'));
  const { proc, ws } = await launchChrome(CHROME, profile);
  const cdp = await attachPage(ws);
  const url = `http://127.0.0.1:${server.address().port}/index.html`;

  /** 한 경우를 연다 — 매번 새로 읽어 앞 경우의 상태가 남지 않게 한다. */
  // @complexity time=O(1) space=O(1) cc=1
  async function measure(width, height, theme, chip) {
    await cdp.page('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await cdp.page('Emulation.setTouchEmulationEnabled', { enabled: width < 800 });
    await cdp.page('Page.enable');
    await cdp.page('Page.navigate', { url });
    await cdp.evaluate(`new Promise((r) => { const go = () => setTimeout(r, 400); document.readyState === 'complete' ? go() : addEventListener('load', go); })`);
    return cdp.evaluate(OPEN_PANEL(theme, chip));
  }

  try {
    // 밝은 테마는 솜사탕(candy — 하나뿐인 밝은 테마), 어두운 테마는 기본(표식 없음)이다.
    for (const [name, theme] of [['밝은', 'candy'], ['어두운', '']]) {
      await t.test(`[RM-69 요구 0] 390×720 에서 영상 칸이 16:9 높이를 차지하고 연습 줄은 그 밑에서 시작한다 (${name} 테마)`, async () => {
        const m = await measure(390, 720, theme, false);
        assert.ok(m.opened, '영상 패널이 열려야 한다');
        const want = m.frame.width * 9 / 16;
        assert.ok(Math.abs(m.frame.height - want) <= 2, `영상 칸 높이 ${m.frame.height} 가 폭×9/16 = ${want.toFixed(1)} 이어야 한다`);
        assert.ok(Math.abs(m.rows[0] - m.frame.height) <= 2, `영상 칸 줄 ${m.rows[0]}px 가 영상 칸 높이 ${m.frame.height}px 와 같아야 한다`);
        const overlap = m.frame.bottom - m.practice.top;
        assert.ok(overlap <= 0.5, `연습 줄이 영상 칸을 ${overlap.toFixed(1)}px 덮는다`);
        assert.ok(m.play.top >= m.frame.bottom - 0.5, '연습 줄의 재생 단추가 영상 칸 아래에 있어야 한다');
        assert.ok(m.hitIsPlay, '재생 단추 가운데를 누르면 그 단추가 잡혀야 한다');
      });
    }
    for (const [w, h] of [[360, 900], [390, 844], [430, 932]]) {
      await t.test(`[RM-73 요구 1] ${w}×${h} 에서 제목 칩이 붙은 링크 줄이 본문 열을 넓히지 않는다`, async () => {
        const m = await measure(w, h, '', true);
        assert.equal(m.cols.length, 1, '본문은 한 열이다');
        assert.ok(m.cols[0] <= m.body.width, `본문 열 ${m.cols[0]}px 가 본문 폭 ${m.body.width}px 를 넘는다`);
        assert.ok(m.reset.right <= m.innerWidth, `링크 줄의 초기화 단추(right ${m.reset.right})가 화면(${m.innerWidth}) 밖에 있다`);
      });
    }
  } finally {
    cdp.close();
    proc.kill();
    await new Promise((r) => proc.once('exit', r));
    server.close();
    rmSync(profile, { recursive: true, force: true });
  }
});
