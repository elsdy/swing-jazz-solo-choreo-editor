// tests/unit/fileVersionCheck.test.mjs — 안무 파일의 판 번호(version)를 읽어 거른다 (RM-77 (a))
//
// 앱은 처음 판(2026-03-19 Draft v1.0)부터 저장하는 모든 파일에 `version` 을 박았다(프로젝트 1 · 판본이 들면 3).
// 그런데 그 값을 읽는 쪽은 「더 새 판이면 거절」 하나뿐이라, 판 번호가 없거나 모양이 틀린 JSON 도
// `placements` · `moveLibrary` 배열만 있으면 안무표를 통째로 갈아엎으며 열렸다(docs/deviations.md 「저장과 복원의 비대칭」).
// 이 파일이 지키는 것:
//   ① 판 번호가 없는 JSON · 모르는 판 번호(문자열 · 0 · 음수 · 소수 · null)는 열지 않고 왜인지 말한다
//   ② 거절한 파일은 지금 안무표를 건드리지 않고 최근 목록에도 넣지 않는다
//   ③ 이 앱이 쓴 파일(version 1 · 3, 판본 없는 것 · 있는 것, 예제 파일)은 그대로 열린다

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createStore, BOARD_MAIN } from '../../src/usecases/store.js';
import * as Project from '../../src/usecases/projectCommands.js';
import { migrateProjectFile } from '../../src/domain/project/migrations.js';
import { buildProjectFile } from '../../src/domain/project/serialize.js';
import { LEGACY_FILE_VERSION, VERSIONED_FILE_VERSION } from '../../src/domain/project/schema.js';

function env() {
  let n = 0;
  return { nowIso: () => '2026-12-05T00:00:00.000Z', uid: () => 'id' + (++n), now: () => 0, localDate: () => '2026-12-05' };
}
const deps = store => ({
  store, env: env(), dialogs: { alert: () => {} }, files: { downloadJson() {} },
  storage: { saveRoutineFavorites() {}, saveLinks() {}, saveRecents() {} }
});

/** 안무표 모양은 맞지만 판 번호가 없는 JSON — 다른 도구가 쓴 파일 · 손으로 지은 파일 */
const SHAPED_NO_VERSION = () => ({
  rows: 4, cols: 8, moveLibrary: [{ id: 'm9', name: 'Tuck Turn', category: 'basic' }],
  placements: [{ id: 'q1', groupId: 'g9', name: 'Tuck Turn', category: 'basic', row: 0, startIndex: 0, length: 2, subRow: 0 }]
});

/** 블록 하나가 놓인 지금 안무표 */
function seeded() {
  const store = createStore();
  store.setBoard(BOARD_MAIN, {
    placements: [{ id: 'p1', groupId: 'g1', name: 'Swing Out', category: 'basic', row: 0, startIndex: 0, length: 2, subRow: 0 }]
  });
  return store;
}

test('migrateProjectFile: 판 번호가 없으면 NO_VERSION, 모르는 판 번호면 UNKNOWN_VERSION', () => {
  assert.equal(migrateProjectFile(SHAPED_NO_VERSION()).code, 'NO_VERSION');
  for (const version of ['1', 0, -1, 1.5, null, true, [1], {}]) {
    const res = migrateProjectFile({ ...SHAPED_NO_VERSION(), version });
    assert.equal(res.ok, false, `version ${JSON.stringify(version)} 을 열었다`);
    assert.equal(res.code, 'UNKNOWN_VERSION', `version ${JSON.stringify(version)}`);
  }
});

test('판 번호가 없는 JSON 은 네 길 모두 열지 않고 왜인지 말한다 — 안무표 · 최근 목록이 그대로다', () => {
  const store = seeded();
  const d = deps(store);
  const runs = [
    ['전체 불러오기(파일)', () => Project.loadProjectFromFile(d, { data: SHAPED_NO_VERSION(), fileName: '남의.json' })],
    ['부분 불러오기(파일)', () => Project.mergeProjectFromFile(d, { data: SHAPED_NO_VERSION(), fileName: '남의.json' })],
    ['전체 불러오기(최근)', () => Project.loadProjectFromRecent(d, SHAPED_NO_VERSION())],
    ['부분 불러오기(최근)', () => Project.mergeProjectFromRecent(d, SHAPED_NO_VERSION())]
  ];
  for (const [what, run] of runs) {
    const dirty = run();
    assert.equal(dirty.notify?.kind, 'block', `${what}: 못 여는 파일은 막는 급이다`);
    assert.match(dirty.notify.message, /안무 파일이 아닙니다/, what);
    assert.equal(dirty.boards, undefined, `${what}: 다시 그리라고 했다 — 열었다`);
    assert.deepEqual(store.board(BOARD_MAIN).placements.map(p => p.id), ['p1'], `${what}: 지금 안무표가 바뀌었다`);
  }
  assert.equal(store.get().recents.projects.length, 0, '거절한 파일을 최근 목록에 넣었다');
});

test('모르는 판 번호는 열지 않고 「알 수 없는 판」이라고 말한다', () => {
  const store = seeded();
  const dirty = Project.loadProjectFromFile(deps(store), { data: { ...SHAPED_NO_VERSION(), version: 'v2' }, fileName: 'x.json' });
  assert.equal(dirty.notify?.kind, 'block');
  assert.match(dirty.notify.message, /알 수 없는 판/);
  assert.deepEqual(store.board(BOARD_MAIN).placements.map(p => p.id), ['p1']);
});

test('판 번호가 없는 작업 문서는 되살리지 않고 담기를 막으라고 알린다', () => {
  const store = createStore();
  const dirty = Project.restoreDraft(deps(store), SHAPED_NO_VERSION());
  assert.equal(dirty.blocked, true, '되살리지 못한 것을 1.2초 뒤 덮어쓰면 그것이 손실이다');
  assert.equal(store.board(BOARD_MAIN).placements.length, 0);
});

test('이 앱이 쓴 파일은 그대로 열린다 — 판본 없는 v1 · 판본 든 v3 · 예제 파일', () => {
  const source = { ...SHAPED_NO_VERSION(), categories: { basic: { label: 'basic', color: '#38bdf8' } }, routines: [] };
  const v1 = buildProjectFile(source, { fileName: '판본 없음', savedAt: '2026-12-05T00:00:00.000Z' });
  assert.equal(v1.version, LEGACY_FILE_VERSION);
  const v3 = buildProjectFile(source, {
    fileName: '판본 있음', savedAt: '2026-12-05T00:00:00.000Z',
    versions: [{ id: 'v1', name: '처음', createdAt: '2026-12-05T00:00:00.000Z', doc: { ...source } }]
  });
  assert.equal(v3.version, VERSIONED_FILE_VERSION, '준비: 판본이 들면 3 으로 쓴다');
  const example = JSON.parse(readFileSync(new URL('../../examples/shim-sham.json', import.meta.url), 'utf8'));

  for (const [what, file, want] of [['v1', v1, 'q1'], ['v3', v3, 'q1'], ['예제', example, null]]) {
    const store = seeded();
    const dirty = Project.loadProjectFromFile(deps(store), { data: structuredClone(file), fileName: `${what}.json` });
    assert.notEqual(dirty.notify?.kind, 'block', `${what}: ${dirty.notify?.message}`);
    const ids = store.board(BOARD_MAIN).placements.map(p => p.id);
    assert.ok(!ids.includes('p1'), `${what}: 열리지 않았다`);
    if (want) assert.deepEqual(ids, [want], what);
    assert.equal(store.get().recents.projects.length, 1, `${what}: 연 파일이 최근 목록에 들어가야 한다`);
    // 최근 목록에 담긴 것을 다시 열어도 열린다(담긴 것은 마이그레이션 뒤의 값이다)
    const again = seeded();
    const re = Project.loadProjectFromRecent(deps(again), store.get().recents.projects[0].data);
    assert.notEqual(re.notify?.kind, 'block', `${what}(최근): ${re.notify?.message}`);
  }
});
