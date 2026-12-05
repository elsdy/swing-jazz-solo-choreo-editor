// tests/unit/moveIdLink.test.mjs — 배치가 동작을 id 로 가리킨다(RM-76)
//
// 배치는 지금까지 동작을 **이름으로** 찾았다. 그래서 같은 이름의 동작이 둘이면 하나를 지워도 둘의 배치가 함께
// 사라지고, 한쪽의 카테고리 · 이름을 바꾸면 남의 배치까지 바뀌었다(docs/deviations.md 「이름·키 기준 매칭」).
// 이 파일은 두 갈래를 잰다.
//   ① 이음 — 동작에서 나온 배치가 moveId 를 들고, 옛 파일 · 옛 브라우저 상태 · 병합이 손실 없이 이어진다
//   ② 동작 — 지우기 · 이름 바꾸기 · 카테고리 바꾸기가 자기 배치만 건드린다

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSegmentPlacements, linkPlacementsToMoves, moveOwnerOf, nameGroup } from '../../src/domain/placements.js';
import { createStore, BOARD_MAIN } from '../../src/usecases/store.js';
import { writeDoc } from '../../src/usecases/docFields.js';
import * as Board from '../../src/usecases/boardCommands.js';
import * as Project from '../../src/usecases/projectCommands.js';
import * as History from '../../src/usecases/historyCommands.js';
import * as Moves from '../../src/domain/moves.js';
import * as Palette from '../../src/usecases/paletteCommands.js';

function counter(prefix = 'id') {
  let n = 0;
  return { uid: () => `${prefix}${++n}`, nowIso: () => '2026-12-05T00:00:00.000Z' };
}
const io = (store, hist) => ({
  store, env: counter('n'), dialogs: { alert: () => {} },
  storage: { saveRoutineFavorites() {}, saveLinks() {}, saveRecents() {}, loadRecents: () => [] },
  files: { downloadJson: () => {} },
  commitHistory: hist ? (boardId) => History.commit(hist, boardId) : undefined
});

const CATS = { step: { label: 'step', color: '#22c55e' }, turn: { label: 'turn', color: '#94a3b8' } };
/** moveId 가 없던 판의 프로젝트 파일 — 같은 이름 「턴」 이 둘이다. */
function oldFile() {
  return {
    version: 1, savedAt: '2026-11-01T00:00:00.000Z', fileName: '옛 안무',
    rows: 4, cols: 8, categories: CATS,
    moveLibrary: [
      { id: 'mA', name: '턴', category: 'turn' },
      { id: 'mB', name: '턴', category: 'step' },
      { id: 'mC', name: '스텝', category: 'step' }
    ],
    placements: [
      { id: 'p1', groupId: 'g1', name: '턴', category: 'turn', row: 1, startIndex: 0, length: 4, subRow: 0 },
      { id: 'p2', groupId: 'g2', name: '스텝', category: 'step', row: 2, startIndex: 0, length: 4, subRow: 0 },
      { id: 'p3', groupId: 'g3', name: '목록에 없는 이름', category: 'step', row: 3, startIndex: 0, length: 2, subRow: 0 },
      { id: 'p4', groupId: 'g4', name: '', pending: true, category: 'step', row: 3, startIndex: 4, length: 2, subRow: 0 }
    ],
    routines: [], youtubeUrl: '', youtubeTitle: '', clickupUrl: '', customLinks: []
  };
}

// ── ① 이음 ──────────────────────────────────────────────────────────────────

test('makeSegmentPlacements: moveId 는 있을 때만 맨 뒤 키로 붙고, 없으면 바이트가 그대로다', () => {
  const seg = [{ row: 1, startIndex: 0, length: 2 }];
  const ids = counter();
  const withId = makeSegmentPlacements(seg, { groupId: 'g', name: '턴', category: 'turn', moveId: 'mA' }, ids);
  assert.deepEqual(Object.keys(withId[0]), ['id', 'groupId', 'name', 'category', 'row', 'startIndex', 'length', 'subRow', 'moveId']);
  const without = makeSegmentPlacements(seg, { groupId: 'g', name: '턴', category: 'turn' }, ids);
  assert.deepEqual(Object.keys(without[0]), ['id', 'groupId', 'name', 'category', 'row', 'startIndex', 'length', 'subRow']);
});

test('동작 목록에서 놓은 배치는 그 동작의 id 를 든다 — 이름이 같은 다른 동작과 섞이지 않는다', () => {
  const store = createStore({ ids: counter() });
  store.update({ categories: CATS, library: [{ id: 'mA', name: '턴', category: 'turn' }, { id: 'mB', name: '턴', category: 'step' }] });
  Board.placeMoveAt(store, { boardId: BOARD_MAIN, moveId: 'mB', startRow: 1, startIndex: 0, totalCount: 4 }, { ids: counter('x') });
  const placed = store.board(BOARD_MAIN).placements;
  assert.equal(placed.length, 1);
  assert.equal(placed[0].moveId, 'mB');
});

test('옮기기 · 복사를 거쳐도 moveId 가 따라간다', () => {
  const store = createStore({ ids: counter() });
  store.update({ categories: CATS, library: [{ id: 'mB', name: '턴', category: 'step' }] });
  const ids = { ids: counter('x') };
  Board.placeMoveAt(store, { boardId: BOARD_MAIN, moveId: 'mB', startRow: 1, startIndex: 0, totalCount: 4 }, ids);
  const gid = store.board(BOARD_MAIN).placements[0].groupId;
  Board.moveGroupTo(store, { boardId: BOARD_MAIN, groupId: gid, targetRow: 2, targetStartIndex: 2 }, ids);
  Board.copyGroupTo(store, { boardId: BOARD_MAIN, groupId: gid, targetRow: 3, targetStartIndex: 0 }, ids);
  const all = store.board(BOARD_MAIN).placements;
  assert.ok(all.length >= 2);
  for (const p of all) assert.equal(p.moveId, 'mB', JSON.stringify(p));
});

test('옛 파일(moveId 없음)을 열면 손실 없이 이름이 같은 첫 동작에 이어지고, 다시 저장하면 moveId 가 실린다', () => {
  const store = createStore();
  const deps = io(store);
  Project.loadProjectFromRecent(deps, oldFile());
  const placed = store.board(BOARD_MAIN).placements;
  assert.equal(placed.length, 4, '배치가 하나도 빠지지 않는다');
  const by = Object.fromEntries(placed.map(p => [p.id, p]));
  assert.equal(by.p1.moveId, 'mA', '같은 이름이 둘이면 목록의 첫 동작');
  assert.equal(by.p2.moveId, 'mC');
  assert.equal('moveId' in by.p3, false, '목록에 없는 이름은 잇지 않는다');
  assert.equal('moveId' in by.p4, false, '이름 없는 블록은 어느 동작의 것도 아니다');
  assert.deepEqual(placed.map(p => p.name), ['턴', '스텝', '목록에 없는 이름', ''], '이름은 그대로');

  let saved = null;
  deps.files = { downloadJson: (payload) => { saved = payload; } };
  try { Project.saveProject(deps, { fileName: '옛 안무' }); } catch { /* 최근 목록 쓰기는 관심 밖 */ }
  assert.equal(saved.placements.find(p => p.id === 'p1').moveId, 'mA');
  assert.equal(saved.version, 1, 'moveId 는 판 번호를 올리지 않는다 — 옛 앱은 모르는 키를 버리고 이름으로 읽는다');
});

test('브라우저에 담아 둔 옛 상태(restoreDraft)도 같은 길로 이어진다', () => {
  const store = createStore();
  Project.restoreDraft(io(store), oldFile());
  assert.equal(store.board(BOARD_MAIN).placements.find(p => p.id === 'p2').moveId, 'mC');
});

test('목록에 없는 moveId(다른 프로젝트에서 온 조각)는 이름으로 다시 잇는다', () => {
  const lib = [{ id: 'mA', name: '턴' }];
  const out = linkPlacementsToMoves([
    { id: 'p', groupId: 'g', name: '턴', category: 'turn', moveId: 'zz' },
    { id: 'q', groupId: 'h', name: '없음', category: 'turn', moveId: 'zz' }
  ], lib);
  assert.equal(out[0].moveId, 'mA');
  assert.equal('moveId' in out[1], false, '닿을 동작이 없으면 낡은 id 를 걷는다');
});

test('이미 맞게 이어진 배치는 같은 배열 그대로 돌려준다(쓸데없이 다시 그리지 않는다)', () => {
  const list = [{ id: 'p', groupId: 'g', name: '턴', category: 'turn', moveId: 'mB' }];
  assert.equal(linkPlacementsToMoves(list, [{ id: 'mA', name: '턴' }, { id: 'mB', name: '턴' }]), list);
});

test('루틴 블록과 이름 없는 블록은 어느 동작의 것도 아니다', () => {
  const owner = moveOwnerOf([{ id: 'mA', name: '루틴 1' }]);
  assert.equal(owner({ name: '루틴 1', type: 'routine', routineId: 'r1' }), null);
  assert.equal(owner({ name: '', pending: true }), null);
});

test('이름 붙이기: 동작으로 붙이면 그 id 를 들고, 손으로 적으면 옛 moveId 를 걷는다', () => {
  const list = [{ id: 'p', groupId: 'g', name: '턴', category: 'turn', moveId: 'mA' }];
  assert.equal(nameGroup(list, 'g', '스텝', 'step', 'mC')[0].moveId, 'mC');
  assert.equal('moveId' in nameGroup(list, 'g', '아무 글자')[0], false);
});

test('병합(부분 불러오기)으로 들어온 배치는 병합된 목록에 이름으로 이어진다', () => {
  const store = createStore();
  const deps = io(store);
  writeDoc(store, { categories: CATS, moveLibrary: [{ id: 'k1', name: '턴', category: 'turn' }], placements: [] });
  const incoming = oldFile();
  incoming.placements = incoming.placements.map(p => ({ ...p, moveId: 'mA' }));   // 들어온 쪽의 id — 여기 목록엔 없다
  Project.mergeProjectFromRecent(deps, incoming);
  const turn = store.board(BOARD_MAIN).placements.find(p => p.name === '턴');
  assert.equal(turn.moveId, 'k1', '이름이 겹쳐 버려진 들어온 동작 대신 지금 목록의 동작에 잇는다');
});

test('동작 목록 파일을 통째로 바꾸면 배치를 새 목록에 다시 잇는다', () => {
  const store = createStore();
  const deps = io(store);
  Project.loadProjectFromRecent(deps, oldFile());
  Project.loadMoveListFromRecent(deps, { version: 1, moveLibrary: [{ id: 'new1', name: '턴', category: 'turn' }], categories: CATS });
  const p1 = store.board(BOARD_MAIN).placements.find(p => p.id === 'p1');
  assert.equal(p1.moveId, 'new1');
});

test('되돌리기 스냅숏이 moveId 를 함께 되돌린다', () => {
  const store = createStore({ ids: counter() });
  const hist = History.createHistory(store);
  store.update({ categories: CATS, library: [{ id: 'mB', name: '턴', category: 'step' }] });
  History.commit(hist, BOARD_MAIN);
  Board.placeMoveAt(store, { boardId: BOARD_MAIN, moveId: 'mB', startRow: 1, startIndex: 0, totalCount: 4 }, { ids: counter('x') });
  History.commit(hist, BOARD_MAIN);
  const after = JSON.stringify(store.board(BOARD_MAIN).placements);
  History.undo(hist, BOARD_MAIN);
  assert.equal(store.board(BOARD_MAIN).placements.length, 0);
  History.redo(hist, BOARD_MAIN);
  assert.equal(JSON.stringify(store.board(BOARD_MAIN).placements), after);
});

// ── ② 지우기 · 이름 · 카테고리는 자기 배치만 ────────────────────────────────


/** 같은 이름 「턴」 동작 둘(mA · mB)과 각자의 배치, 그리고 moveId 없는 옛 배치 하나(이름으로 mA 의 것). */
function twins() {
  const library = [{ id: 'mA', name: '턴', category: 'turn' }, { id: 'mB', name: '턴', category: 'step' }];
  const placements = [
    { id: 'a1', groupId: 'ga', name: '턴', category: 'turn', row: 1, startIndex: 0, length: 4, subRow: 0, moveId: 'mA' },
    { id: 'b1', groupId: 'gb', name: '턴', category: 'step', row: 2, startIndex: 0, length: 4, subRow: 0, moveId: 'mB' },
    { id: 'o1', groupId: 'go', name: '턴', category: 'turn', row: 3, startIndex: 0, length: 4, subRow: 0 }
  ];
  return { library, placements };
}

test('같은 이름 동작 하나를 지우면 그 동작의 배치만 사라진다', () => {
  const { library, placements } = twins();
  const res = Moves.removeMove(library, placements, 'mB');
  assert.equal(res.ok, true);
  assert.deepEqual(res.placements.map(p => p.id), ['a1', 'o1'], 'mA 의 배치와 이름으로 mA 에 닿는 옛 배치는 남는다');
  assert.deepEqual(res.affectedRows, [2]);
  const resA = Moves.removeMove(library, placements, 'mA');
  assert.deepEqual(resA.placements.map(p => p.id), ['b1']);
});

test('카테고리를 바꾸면 이름이 같은 남의 배치 색은 그대로다', () => {
  const { library, placements } = twins();
  const res = Moves.setMoveCategory(library, placements, 'mB', 'turn');
  const by = Object.fromEntries(res.placements.map(p => [p.id, p]));
  assert.equal(by.b1.category, 'turn');
  assert.equal(by.a1.category, 'turn');
  assert.equal(by.o1.category, 'turn');
  const res2 = Moves.setMoveCategory(library, placements, 'mA', 'step');
  const by2 = Object.fromEntries(res2.placements.map(p => [p.id, p]));
  assert.equal(by2.a1.category, 'step');
  assert.equal(by2.o1.category, 'step');
  assert.equal(by2.b1.category, 'step', 'mB 는 원래 step');
  const res3 = Moves.setMoveCategory(library, placements, 'mB', 'jump');
  const by3 = Object.fromEntries(res3.placements.map(p => [p.id, p]));
  assert.equal(by3.a1.category, 'turn', 'mA 의 배치가 mB 를 따라 바뀌면 안 된다');
  assert.equal(by3.o1.category, 'turn');
  assert.deepEqual(res3.affectedRows, [2]);
});

test('이름을 바꾸면 그 동작의 배치만 새 이름이 되고, 이음이 적힌다', () => {
  const { library, placements } = twins();
  const res = Moves.renameMove(library, placements, 'mA', '피벗 턴');
  const by = Object.fromEntries(res.placements.map(p => [p.id, p]));
  assert.equal(by.a1.name, '피벗 턴');
  assert.equal(by.o1.name, '피벗 턴', 'moveId 없는 옛 배치도 이름으로 mA 의 것이었다');
  assert.equal(by.o1.moveId, 'mA', '바꾼 김에 이음을 적는다 — 이제 이름이 달라도 mA 를 따라간다');
  assert.equal(by.b1.name, '턴', 'mB 의 배치는 그대로');
  assert.deepEqual(res.affectedRows, [1, 3]);
});

test('유스케이스: 같은 이름 동작 하나를 지워도 다른 동작의 블록이 안무표에 남는다', () => {
  const store = createStore({ ids: counter() });
  const { library, placements } = twins();
  store.update({ categories: { ...CATS, jump: { label: 'jump', color: '#ef4444' } }, library });
  store.setBoard(BOARD_MAIN, { placements });
  const ctx = { store, dialogs: { alert: () => {} }, ids: counter('m') };
  Palette.deleteMove(ctx, 'mA');
  assert.deepEqual(store.board(BOARD_MAIN).placements.map(p => p.id), ['b1']);
  assert.deepEqual(store.get().library.map(m => m.id), ['mB']);
});
