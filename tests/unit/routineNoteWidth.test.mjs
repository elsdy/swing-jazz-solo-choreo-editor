// tests/unit/routineNoteWidth.test.mjs — RM-74 루틴 편집 보드의 비고 폭을 패널이 보인 뒤에 다시 잰다
//
// 렌더 차례는 ② boards → ④ 패널이다. 루틴 보드는 ②에서 편집 패널이 아직 display:none 인 채로 그려져,
// 비고 칸 폭이 0 으로 재어지고 --noteW 가 하한 60px 에 머물렀다. ④에서 routineEditor.sync 로 패널을 보인
// 뒤, 편집 중일 때만 루틴 보드의 비고 폭을 한 번 더 잰다. 차례 자체(layout → boards → selection → 패널 → notify)는 그대로다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRenderer } from '../../src/app/render.js';
import { createStore, BOARD_MAIN, BOARD_ROUTINE } from '../../src/usecases/store.js';
import { createBoardView } from '../../src/ui/boardView.js';

/** 부른 차례를 적는 가짜 뷰들. */
function fakeViews() {
  const calls = [];
  const spy = (name) => () => { calls.push(name); };
  const boardOf = (id) => ({
    rebuild: spy(`board.${id}.rebuild`),
    updateRows: spy(`board.${id}.updateRows`),
    syncPhrasing: spy(`board.${id}.syncPhrasing`),
    setSelected: spy(`board.${id}.setSelected`),
    adjustNoteColumnWidth: spy(`board.${id}.adjustNoteColumnWidth`)
  });
  const views = {
    board: { [BOARD_MAIN]: boardOf(BOARD_MAIN), [BOARD_ROUTINE]: boardOf(BOARD_ROUTINE) },
    routineEditor: { sync: spy('routineEditor.sync'), syncHistory: spy('routineEditor.syncHistory') }
  };
  return { calls, views };
}

test('[RM-74 요구 0] 패널을 연 렌더는 루틴 보드 비고 폭을 패널 표시 뒤에 다시 잰다', () => {
  const store = createStore();
  store.patch('session', { editingRoutineId: 'r1' });
  const { calls, views } = fakeViews();
  const apply = createRenderer(store, views);
  apply({ routineEditor: true, boards: { [BOARD_ROUTINE]: { skeleton: true, rows: 'all' } } });
  const seen = calls.filter(c => ['board.routine.updateRows', 'routineEditor.sync', 'board.routine.adjustNoteColumnWidth'].includes(c));
  assert.deepEqual(seen, ['board.routine.updateRows', 'routineEditor.sync', 'board.routine.adjustNoteColumnWidth'],
    '패널을 보인 뒤에 루틴 보드 비고 폭을 다시 잰다');
});

test('[RM-74 요구 1] 패널을 닫는 렌더는 비고 폭을 다시 재지 않는다', () => {
  const store = createStore();   // editingRoutineId: null
  const { calls, views } = fakeViews();
  const apply = createRenderer(store, views);
  apply({ routineEditor: true });
  assert.ok(calls.includes('routineEditor.sync'), '패널은 닫힌다');
  assert.equal(calls.filter(c => c === 'board.routine.adjustNoteColumnWidth').length, 0,
    '숨은 칸을 재어 60px 를 써 두지 않는다');
});

test('[RM-74 요구 2] 다시 재기는 루틴 보드에만이고 메인 보드 측정은 그대로다', () => {
  const store = createStore();
  store.patch('session', { editingRoutineId: 'r1' });
  const { calls, views } = fakeViews();
  const apply = createRenderer(store, views);
  apply({ routineEditor: true, boards: { [BOARD_ROUTINE]: { skeleton: true, rows: 'all' } } });
  assert.equal(calls.filter(c => c === 'board.main.adjustNoteColumnWidth').length, 0, '메인 보드 --noteW 는 건드리지 않는다');
  assert.equal(calls.filter(c => c === 'board.routine.adjustNoteColumnWidth').length, 1, '루틴 보드는 한 번');

  // routineEditor 가 없는 렌더(메인 boards 만)에서는 루틴 다시 재기가 없다 — 편집 중이어도.
  calls.length = 0;
  apply({ boards: { [BOARD_MAIN]: { rows: [1] } } });
  assert.equal(calls.filter(c => c === 'board.routine.adjustNoteColumnWidth').length, 0);
  assert.equal(calls.filter(c => c === 'board.main.adjustNoteColumnWidth').length, 0);
});

test('[RM-74] boardView 는 presenter 가 부를 adjustNoteColumnWidth 를 내놓고, 그 보드의 noteRoot · 비고 칸으로 잰다', () => {
  const cells = ['c1', 'c2'];
  const root = { id: 'reBoardWrap' };
  const el = { querySelectorAll: () => cells };
  const got = [];
  const view = createBoardView({
    el, boardId: BOARD_ROUTINE, noteRoot: () => root,
    cssVars: { setNoteWidth: (r, c) => { got.push([r, c]); return 172; } }
  });
  assert.equal(typeof view.adjustNoteColumnWidth, 'function');
  assert.equal(view.adjustNoteColumnWidth(), 172);
  assert.deepEqual(got, [[root, cells]]);
});
