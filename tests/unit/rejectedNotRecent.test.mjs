// tests/unit/rejectedNotRecent.test.mjs — 형식이 틀려 거절한 파일은 최근 목록에 넣지 않는다 (RM-83)
//
// 판 번호(version)는 있는데 몸이 안무표 모양이 아닌 파일은 `잘못된 프로젝트 파일 형식입니다.` 로 거절된다.
// 그런데 파일에서 여는 두 길(전체 · 부분 불러오기)은 거절한 뒤에도 그 파일을 최근 목록 맨 앞에 넣어,
// 다시 누르면 같은 오류가 나는 항목이 열 칸을 차지하고 정상 항목을 밀어냈다(docs/deviations.md 「저장과 복원의 비대칭」).
// 이 파일이 지키는 것: 거절한 파일은 최근 목록에 들어가지 않고, 이미 있던 항목도 밀려나지 않는다.
// 열리는 파일은 전처럼 최근 목록 맨 앞에 들어간다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, BOARD_MAIN } from '../../src/usecases/store.js';
import * as Project from '../../src/usecases/projectCommands.js';

function env() {
  let n = 0;
  return { nowIso: () => '2026-12-21T00:00:00.000Z', uid: () => 'id' + (++n), now: () => 0, localDate: () => '2026-12-21' };
}
const deps = store => ({
  store, env: env(), dialogs: { alert: () => {} }, files: { downloadJson() {} },
  storage: { saveRoutineFavorites() {}, saveLinks() {}, saveRecents() {} }
});

/** 판 번호는 맞는데 몸이 틀린 파일 — 전체 불러오기는 동작 목록이 없어서, 부분 불러오기는 배치가 배열이 아니라서 거절한다 */
const BROKEN = () => ({ version: 1, rows: 4, cols: 8, placements: 'nope' });

/** 이 앱이 쓴 꼴의 멀쩡한 파일 */
const GOOD = () => ({
  version: 1, rows: 4, cols: 8, moveLibrary: [{ id: 'm1', name: 'Swing Out', category: 'basic' }],
  placements: [{ id: 'q1', groupId: 'g1', name: 'Swing Out', category: 'basic', row: 0, startIndex: 0, length: 2, subRow: 0 }]
});

test('형식이 틀려 거절한 파일은 전체 · 부분 불러오기 모두 최근 목록에 넣지 않는다 [RM-83]', () => {
  for (const [what, run] of [
    ['전체 불러오기', Project.loadProjectFromFile],
    ['부분 불러오기', Project.mergeProjectFromFile]
  ]) {
    const store = createStore();
    const d = deps(store);
    const dirty = run(d, { data: BROKEN(), fileName: '깨진.json' });
    assert.equal(dirty.notify?.kind, 'block', `${what}: 거절은 막는 급이다`);
    assert.match(dirty.notify.message, /잘못된 프로젝트 파일 형식/, what);
    assert.equal(store.get().recents.projects.length, 0, `${what}: 거절한 파일을 최근 목록에 넣었다`);
  }
});

test('거절한 파일이 이미 있던 최근 항목을 밀어내지 않는다 · 멀쩡한 파일은 전처럼 들어간다 [RM-83]', () => {
  const store = createStore();
  const d = deps(store);
  Project.loadProjectFromFile(d, { data: GOOD(), fileName: '좋은.json' });
  assert.deepEqual(store.get().recents.projects.map(r => r.fileName), ['좋은'], '멀쩡한 파일이 최근 목록에 들어가야 한다');
  Project.loadProjectFromFile(d, { data: BROKEN(), fileName: '깨진.json' });
  Project.mergeProjectFromFile(d, { data: BROKEN(), fileName: '깨진2.json' });
  assert.deepEqual(store.get().recents.projects.map(r => r.fileName), ['좋은'], '거절한 파일이 목록을 바꿨다');
  assert.deepEqual(store.board(BOARD_MAIN).placements.map(p => p.id), ['q1'], '거절한 파일이 안무표를 바꿨다');
});
