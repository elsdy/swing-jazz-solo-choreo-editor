// tests/layout/layout.test.mjs — 화면 배치 회귀 시험(RM-79). 폰 폭 · 넓은 폭 · 인쇄 · 네 테마에서 화면이 어긋나는지 잰다.
//
// 왜: 최근 한 달의 고침 여섯(RM-46 · 47 · 54 · 55 · 56 · 42)과 남은 버그(RM-59 · 69 · 70 · 73 · 74)가 모두
//   「폰 폭 · 인쇄 · 테마에서 화면이 어긋나는」 부류였고, 사람 눈으로만 잡혔다. 단위 시험(node 만)에는 배치가 없어서다.
//   그래서 실제 브라우저로 앱을 띄워 잰다 — 다만 의존성 0 을 지키려고 **Playwright 가 이 기계에 있을 때만** 돈다.
//   없으면 건너뛴다(붉지 않음). 찾는 길은 tests/layout/browser.mjs 머리말.
//
// 무엇을 재나(갈래는 tests/layout/probes.mjs): 문서 가로 넘침 · 잘린 단추 · 형제 패널 겹침 · 접힌 격자 줄(짜부라진 영상 칸) ·
//   인쇄에 보이는 손잡이 · 단추 · 잘린 비고 글자.
// 어디서: 화면 셋(폰 390×720 손가락 · 태블릿 900×800 · 넓은 1440×900) × 장면 셋(예제 안무표 · 영상 패널에 긴 제목 칩이 붙은 유튜브 링크 ·
//   루틴 편집 보드) × 테마 넷(기본 · 네온 · 장미 · 솜사탕) + 인쇄(세 화면 폭). 페이지는 화면 × 장면마다 한 번만 열고,
//   테마는 <html data-theme> 만 바꿔 다시 잰다(앱의 applyTheme 이 하는 일과 같다 — CSS 만 바뀐다).
//   바깥 망은 모두 막는다(유튜브 제목 조회 oEmbed 만 긴 제목으로 꾸며 답한다) — 같은 입력에 같은 결과가 나오게.
//   예제 안무표(examples/shim-sham.json)는 응답을 가로채 루틴 하나 · 긴 유튜브 제목을 더해 내준다 — 파일은 그대로다.
//
// 알려진 실패(KNOWN_FAILURES): 이 시험을 만들 때 main 에 남아 있던 버그는 그 자리를 표에 적어 초록으로 둔다.
//   그 버그를 고친 항목이 병합되면 표의 그 줄이 **아무것도 맞추지 못해 붉어진다**(「고쳐졌으니 지워라」) —
//   그 병합에서 표의 줄을 지운다. CHOREO_LAYOUT_STRICT=1 이면 표를 보지 않고 찾은 것 전부로 붉어진다(잡는 힘 확인용).

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { launchChromium, startAppServer } from './browser.mjs';
import {
  NAME_INIT_SCRIPT, probeOverflowAndClipped, probeSiblingOverlap, probeTrackCollapse, probePrintVisible, probeNoteClipped
} from './probes.mjs';

/**
 * 이 시험을 만들 때(2026-12-05, main dece4a61) 남아 있던 버그. 고친 항목이 병합되면 그 줄을 지운다.
 * match 는 찾은 것 { scene, check, where } 하나를 받는다.
 * ⚠ RM-70(인쇄에 .resize-divider 손잡이)은 넣지 않았다 — 이 main 에서는 손잡이가 화면 · 인쇄 모두 display:none 이라
 *   (index.html 의 1040 아래 블록이 2026-09-12 부터 숨긴다) 재현되지 않는다. 인쇄 갈래(printVisible)는 그대로 지킨다.
 */
export const KNOWN_FAILURES = Object.freeze([
  {
    // 390 만 적혀 있었으나 900(1040 아래 쌓인 판 전부)에서도 같은 줄이 2px 로 접힌다 — 이 시험이 처음 잰 것.
    rm: 'RM-69', what: '1040 아래 폭에서 영상 칸 줄이 2px 로 접혀 영상이 연습 줄 · 그 밑 줄들을 덮음',
    match: (f) => (f.scene.startsWith('video@390') || f.scene.startsWith('video@900')) &&
      ((f.check === 'trackCollapse' && f.where === '#videoFrame') ||
       (f.check === 'overlap' && f.where.startsWith('#videoFrame ↔ ')))
  },
  {
    rm: 'RM-73', what: '폰 폭에서 유튜브 링크 줄이 영상 패널 열을 넓혀 오른쪽 단추가 잘림',
    match: (f) => f.scene.startsWith('video@390') && f.check === 'clipped'
  },
  {
    rm: 'RM-74', what: '루틴 편집 보드를 처음 열면 비고 열이 60px 로 잘림',
    match: (f) => f.scene.startsWith('routine@') && f.check === 'noteClipped' && f.where.startsWith('#reBoard')
  }
]);

const VIEWPORTS = Object.freeze([
  { id: 390, viewport: { width: 390, height: 720 }, hasTouch: true },
  { id: 900, viewport: { width: 900, height: 800 }, hasTouch: true },
  { id: 1440, viewport: { width: 1440, height: 900 }, hasTouch: false }
]);
const THEMES = Object.freeze(['basic', 'neon', 'rose', 'candy']);
/** 형제끼리 겹치면 안 되는 칸 — 앱 뼈대의 줄과 영상 패널 본문 격자. */
const SIBLING_BOXES = Object.freeze(['.app', '.video-body']);
const GRID_BOXES = Object.freeze(['.video-body']);
const LONG_TITLE = 'Frankie Manning Shim Sham — Lindy Hop Solo Jazz Routine Full Length Tutorial with Counts and Breakdown';
/** 루틴 편집 보드의 비고가 길어지게 하는 루틴 하나(예제 안무표에는 루틴이 없다). */
const ROUTINE = Object.freeze({
  id: 'layout-r1', name: '긴 비고 루틴', rows: 2, cols: 8, color: '#52d9c8', isFavorite: false,
  placements: [
    { id: 'lr-p1', groupId: 'lr-g1', name: 'Air Step', category: 'jump', row: 1, startIndex: 0, length: 2, subRow: 0 },
    { id: 'lr-p2', groupId: 'lr-g2', name: 'Air Step', category: 'jump', row: 1, startIndex: 2, length: 2, subRow: 0 },
    { id: 'lr-p3', groupId: 'lr-g3', name: 'Boogie Back', category: 'step', row: 1, startIndex: 4, length: 4, subRow: 0 }
  ]
});

const hasPython = spawnSync('python3', ['--version']).status === 0;
let browser = null;
let skipReason = hasPython ? '' : 'python3 없음';
let server = null;
let findings = null;
let pwInfo = '';

before(async () => {
  if (skipReason) return;
  const got = await launchChromium();
  if (!got.browser) { skipReason = got.reason; return; }
  browser = got.browser;
  pwInfo = `Playwright ${got.version} (${got.from})`;
  server = await startAppServer();
});

after(async () => {
  if (browser) await browser.close();
  if (server) await server.stop();
});

/**
 * 장면 하나를 연다: 새 문맥 · 바깥 망 막기 · 처음 안내 끄기 · 예제 안무표(+루틴) 열기.
 * @param {typeof VIEWPORTS[number]} vp
 */
// @complexity time=O(1) space=O(1) cc=1
async function openApp(vp) {
  const context = await browser.newContext({ viewport: vp.viewport, hasTouch: vp.hasTouch, deviceScaleFactor: 1 });
  await context.addInitScript({ content: NAME_INIT_SCRIPT + "\ntry { localStorage.setItem('choreo_coach_seen', 'true'); } catch {}" });
  await context.route(/^https?:\/\/(?!127\.0\.0\.1[:/])/, (route) => {
    if (route.request().url().startsWith('https://www.youtube.com/oembed')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ title: LONG_TITLE }) });
    }
    return route.abort();
  });
  await context.route('**/examples/shim-sham.json', async (route) => {
    const res = await route.fetch();
    const doc = await res.json();
    doc.routines = [ROUTINE];
    doc.youtubeTitle = LONG_TITLE;
    await route.fulfill({ json: doc });
  });
  const page = await context.newPage();
  await page.goto(server.base + '/');
  await page.waitForSelector('#openExampleBtn', { state: 'attached' });
  // 예제를 다 연 표지 — 꾸며 넣은 루틴의 카드가 선다. 서버가 앞 장면의 안무표를 되살려 보드가 차 있으면
  // `예제 열기` 는 confirmOnce(첫 누름은 「정말요?」)라 한 번 더 누른다.
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => document.getElementById('openExampleBtn').click());
    try { await page.waitForSelector('.routine-card', { state: 'attached', timeout: 1500 }); break; } catch (e) { if (i === 2) throw e; }
  }
  return { context, page };
}

/** 두 프레임을 기다린다 — 테마 · 미디어를 바꾼 뒤 스타일과 배치가 다시 잡히게. */
// @complexity time=O(1) space=O(1) cc=1
function settle(page) {
  return page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/**
 * 지금 화면에서 장면 갈래에 맞는 측정을 테마 넷으로 돌린다.
 * @param {any} page @param {string} scene @param {string[]} kinds
 */
// @complexity time=O(t·k) space=O(f) cc=7
async function measureThemes(page, scene, kinds) {
  const out = [];
  for (const theme of THEMES) {
    await page.evaluate((t) => {
      if (t === 'basic') delete document.documentElement.dataset.theme;
      else document.documentElement.dataset.theme = t;
    }, theme);
    await settle(page);
    const got = [];
    if (kinds.includes('flow')) got.push(...await page.evaluate(probeOverflowAndClipped));
    if (kinds.includes('flow')) got.push(...await page.evaluate(probeSiblingOverlap, { containers: SIBLING_BOXES }));
    if (kinds.includes('flow')) got.push(...await page.evaluate(probeTrackCollapse, { containers: GRID_BOXES }));
    if (kinds.includes('note')) got.push(...await page.evaluate(probeNoteClipped));
    for (const f of got) out.push({ scene: `${scene}/${theme}`, ...f });
  }
  return out;
}

/**
 * 장면 셋 × 화면 셋을 모두 재어 찾은 것을 모은다. 화면마다 문맥 하나를 나란히 돌린다.
 * @returns {Promise<object[]>}
 */
// @complexity time=O(v·s·t) space=O(f) cc=3
async function collectFindings() {
  const perViewport = await Promise.all(VIEWPORTS.map(async (vp) => {
    const out = [];
    // ① 예제 안무표 — 뼈대 배치 · 넘침 · 비고, 그리고 인쇄
    {
      const { context, page } = await openApp(vp);
      out.push(...await measureThemes(page, `main@${vp.id}`, ['flow', 'note']));
      await page.emulateMedia({ media: 'print' });
      await settle(page);
      for (const f of await page.evaluate(probePrintVisible)) out.push({ scene: `print@${vp.id}`, ...f });
      await context.close();
    }
    // ② 영상 패널 + 긴 제목이 붙은 유튜브 링크
    {
      const { context, page } = await openApp(vp);
      await page.evaluate(() => document.getElementById('videoPanelBtn').click());
      // 예제 안무표에는 유튜브 링크가 이미 걸려 있고, 제목만 길게 꾸며 두었다(아래 openApp) — 제목 칩이 서기를 기다린다.
      await page.waitForSelector('#ytUrlGroup .link-title-chip', { state: 'attached', timeout: 5000 });
      out.push(...await measureThemes(page, `video@${vp.id}`, ['flow']));
      await context.close();
    }
    // ③ 루틴 편집 보드를 처음 연 그대로(다시 그리기 없이)
    {
      const { context, page } = await openApp(vp);
      await page.evaluate(() => document.querySelector('.routine-card .edit-btn').click());
      await page.waitForSelector('#reBoardWrap .note-cell', { state: 'attached' });
      out.push(...await measureThemes(page, `routine@${vp.id}`, ['note']));
      await context.close();
    }
    return out;
  }));
  return perViewport.flat();
}

/** 찾은 것을 한 줄씩. */
// @complexity time=O(f) space=O(f) cc=1
function describe(list) {
  return list.map((f) => `  [${f.scene}] ${f.check}: ${f.detail}`).join('\n');
}

test('화면 배치: 폰 · 태블릿 · 넓은 폭 · 인쇄 · 네 테마에서 넘침 · 잘림 · 겹침 · 접힌 줄 · 인쇄 손잡이가 없다(알려진 실패 빼고)', { timeout: 60000 }, async (t) => {
  if (!browser) { t.skip(`화면 배치 시험 건너뜀 — ${skipReason}`); return; }
  t.diagnostic(pwInfo);
  findings = await collectFindings();
  const strict = process.env.CHOREO_LAYOUT_STRICT === '1';
  const known = strict ? [] : KNOWN_FAILURES;
  const unknown = findings.filter((f) => !known.some((k) => k.match(f)));
  const stale = known.filter((k) => !findings.some((f) => k.match(f)));
  for (const k of known) {
    const hits = findings.filter((f) => k.match(f));
    if (hits.length) t.diagnostic(`알려진 실패 ${k.rm}(${k.what}) — ${hits.length}건, 예: [${hits[0].scene}] ${hits[0].detail}`);
  }
  assert.equal(unknown.length, 0, `새로 어긋난 배치 ${unknown.length}건:\n${describe(unknown)}`);
  assert.equal(stale.length, 0,
    `알려진 실패 표의 줄이 이제 아무것도 맞추지 못한다 — 그 항목이 고쳐졌으니 tests/layout/layout.test.mjs 의 KNOWN_FAILURES 에서 지운다: ${stale.map((k) => `${k.rm}(${k.what})`).join(', ')}`);
});

/**
 * 재는 함수가 눈멀지 않았는지 — 일부러 어긋나게 지은 작은 쪽에서 갈래마다 하나씩 붉게 잡히는지 본다.
 * 알려진 실패 표가 비면 「잡는 힘」의 증거가 이것뿐이라 따로 둔다(검사기가 조용히 아무것도 안 잡는 것이 가장 나쁜 고장이다).
 */
test('화면 배치: 재는 함수가 일부러 어긋낸 쪽에서 갈래마다 붉게 잡는다', { timeout: 30000 }, async (t) => {
  if (!browser) { t.skip(`화면 배치 시험 건너뜀 — ${skipReason}`); return; }
  const context = await browser.newContext({ viewport: { width: 390, height: 720 } });
  await context.addInitScript({ content: NAME_INIT_SCRIPT });
  const page = await context.newPage();
  try {
    await page.setContent(`<!doctype html><html><head><style>
      body { margin: 0; }
      #wide { width: 600px; height: 10px; }
      #clip { width: 100px; overflow: hidden; white-space: nowrap; }
      #clip button { margin-left: 150px; }
      #stack { display: grid; }
      #frame { aspect-ratio: 16 / 9; position: relative; }
      #frame > i { position: absolute; inset: 0; }
      #after { height: 40px; }
      #grip { width: 48px; height: 4px; }
      .note-cell { width: 40px; white-space: nowrap; }
      @media print { button { display: none; } }
    </style></head><body>
      <div id="wide"></div>
      <div id="clip"><button id="lost">잘린 단추</button></div>
      <div id="stack"><div id="frame"><i></i></div><div id="after">연습 줄</div></div>
      <div id="grip" class="handle"></div>
      <div id="noteWrap"><div class="note-cell">Air Step (8x1 : 1 [2]) Boogie Back</div></div>
    </body></html>`);
    // #frame 의 줄을 일부러 접는다 — 자식이 모두 absolute 인 aspect-ratio 칸을 min-content 줄에 두면 생기는 꼴(RM-69).
    await page.addStyleTag({ content: '#stack { grid-template-rows: 2px auto; }' });
    const got = [
      ...await page.evaluate(probeOverflowAndClipped),
      ...await page.evaluate(probeSiblingOverlap, { containers: ['#stack'] }),
      ...await page.evaluate(probeTrackCollapse, { containers: ['#stack'] }),
      ...await page.evaluate(probeNoteClipped)
    ];
    await page.emulateMedia({ media: 'print' });
    got.push(...await page.evaluate(probePrintVisible));
    const checks = new Set(got.map((f) => `${f.check} ${f.where}`));
    for (const want of ['overflowX document', 'clipped #lost', 'overlap #frame ↔ #after', 'trackCollapse #frame', 'noteClipped #noteWrap .note-cell', 'printVisible #grip']) {
      assert.ok(checks.has(want), `${want} 를 잡지 못했다 — 잡은 것: ${[...checks].join(' / ')}`);
    }
    assert.ok(!checks.has('printVisible #lost'), '인쇄에서 숨긴 단추는 세지 않는다');
  } finally {
    await context.close();
  }
});
