// tests/unit/halfBars.test.mjs — RM-85 박자 단위 고르기 넓히기 (1바 줄 · 하프 코러스)
//
// 연습 영상을 박자 단위로 쪼개 외우려면 마디(8카운트) 안의 반 — 1바(4카운트) — 경계가 보여야 한다.
// 프레이즈 구조에 `halfBars` 칸을 더해, 켜면 모든 행의 4카운트와 5카운트 사이에 가는 줄을 긋는다.
// 하프 코러스(8x8)는 숫자가 `short` 프리셋과 같아 새 프리셋 대신 그 이름에 함께 적는다.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PHRASING, PHRASING_PRESETS, normalizePhrasing, isEmptyPhrasing, serializePhrasing, halfBarAt
} from '../../src/domain/phrasing.js';
import * as PhrasingCmd from '../../src/usecases/phrasingCommands.js';
import { createStore, NONE, BOARD_MAIN } from '../../src/usecases/store.js';
import { createRenderer } from '../../src/app/render.js';
import { createBoardView } from '../../src/ui/boardView.js';
import { buildProjectFile } from '../../src/domain/project/serialize.js';
import { normalizeProject } from '../../src/domain/project/normalize.js';

const ON = { on: true, rowsPerPhrase: 4, phrasesPerChorus: 4, startRow: 1, halfBars: true };

test('[RM-85 요구 1] halfBars 는 기본 false 이고 true 일 때만 참이다', () => {
  assert.equal(DEFAULT_PHRASING.halfBars, false);
  assert.equal(normalizePhrasing(null).halfBars, false);
  assert.equal(normalizePhrasing({ halfBars: 'yes' }).halfBars, false, 'true 가 아니면 거짓');
  assert.equal(normalizePhrasing({ halfBars: true }).halfBars, true);
  assert.equal(isEmptyPhrasing({ halfBars: true }), false, '켜 두었으면 비어 있지 않다 — 저장한다');
});

test('[RM-85 요구 2] 기본값(false)이면 저장 바이트가 그대로다 — 네 칸 파일은 네 칸으로 다시 저장된다', () => {
  const four = { on: true, rowsPerPhrase: 6, phrasesPerChorus: 1, startRow: 1 };
  assert.deepEqual(Object.keys(serializePhrasing(four)), ['on', 'rowsPerPhrase', 'phrasesPerChorus', 'startRow']);
  assert.equal(JSON.stringify(serializePhrasing(normalizePhrasing(four))), JSON.stringify(four),
    '옛 파일을 열고 다시 저장해도 halfBars:false 가 끼지 않는다');
  assert.equal(serializePhrasing(DEFAULT_PHRASING), null);
  assert.deepEqual(serializePhrasing(ON), ON, '켜면 꼬리에 halfBars:true 가 붙는다');
  assert.deepEqual(Object.keys(serializePhrasing(ON)).at(-1), 'halfBars');

  const base = {
    rows: 8, cols: 8, categories: {}, moveLibrary: [], placements: [], routines: [],
    youtubeUrl: '', youtubeTitle: '', clickupUrl: '', customLinks: []
  };
  const file = buildProjectFile({ ...base, phrasing: ON }, { fileName: 'a', savedAt: 'S' });
  assert.deepEqual(normalizeProject(file, { ids: { next: (() => { let i = 0; return () => `id${++i}`; })() } }).phrasing, ON,
    '저장 → 열기 왕복에 1바 줄이 남는다');
});

test('[RM-85 요구 3] 반 지점 — 칸 수의 반 뒤에 긋고, 홀수 · 4 미만 · 꺼짐이면 긋지 않는다', () => {
  assert.equal(halfBarAt(ON, 8), 4, '8카운트면 4와 5 사이');
  assert.equal(halfBarAt(ON, 6), 3);
  assert.equal(halfBarAt(ON, 16), 8);
  assert.equal(halfBarAt(ON, 4), 2);
  assert.equal(halfBarAt(ON, 7), null, '홀수 칸에는 경계가 칸 한가운데라 긋지 않는다');
  assert.equal(halfBarAt(ON, 2), null, '2칸 행의 반은 1카운트 — 1바가 아니다');
  assert.equal(halfBarAt(ON, NaN), null);
  assert.equal(halfBarAt({ ...ON, on: false }, 8), null, '표시를 끄면 1바 줄도 꺼진다');
  assert.equal(halfBarAt({ ...ON, halfBars: false }, 8), null);
  assert.equal(halfBarAt(null, 8), null);
});

test('[RM-85 요구 4] toggleHalfBars — 켜면 표시도 켜고, 끄면 1바 줄만 끈다', () => {
  const store = createStore();
  assert.deepEqual(PhrasingCmd.toggleHalfBars(store, { on: true }), { phrasing: true });
  assert.deepEqual(PhrasingCmd.phrasingState(store), { ...DEFAULT_PHRASING, on: true, halfBars: true });
  assert.deepEqual(PhrasingCmd.toggleHalfBars(store, { on: true }), NONE, '같은 값이면 다시 그릴 까닭이 없다');
  assert.deepEqual(PhrasingCmd.toggleHalfBars(store), { phrasing: true }, '인자가 없으면 뒤집는다');
  assert.deepEqual(PhrasingCmd.phrasingState(store), { ...DEFAULT_PHRASING, on: true, halfBars: false },
    '끌 때 프레이즈 색 표시는 그대로 둔다');
  // 프리셋을 골라도 1바 줄은 남는다 — 곡 구조와 박자 경계는 따로다.
  PhrasingCmd.toggleHalfBars(store, { on: true });
  PhrasingCmd.applyPhrasingPreset(store, 'blues');
  assert.equal(PhrasingCmd.phrasingState(store).halfBars, true);
});

test('[RM-85 요구 5] 하프 코러스(8x8)는 short 프리셋의 이름에 있고, 숫자로 고른 프리셋이 하나뿐이다', () => {
  const short = PHRASING_PRESETS.find(p => p.id === 'short');
  assert.match(short.label, /하프 코러스/);
  assert.equal(short.rowsPerPhrase * short.phrasesPerChorus, 8, '하프 코러스 = 8마디(8x8)');
  const keys = PHRASING_PRESETS.map(p => `${p.rowsPerPhrase}x${p.phrasesPerChorus}`);
  assert.equal(new Set(keys).size, keys.length, '같은 숫자의 프리셋이 둘이면 matchedPresetId 가 모호해진다');
  const store = createStore();
  PhrasingCmd.applyPhrasingPreset(store, 'short');
  assert.equal(PhrasingCmd.matchedPresetId(store), 'short');
});

test('[RM-85 요구 6] 렌더러가 1바 줄 자리를 메인 보드에 넘기고, 보드 뷰가 뿌리에 data-half-bar 를 단다', () => {
  const store = createStore();
  const got = [];
  const views = {
    board: { [BOARD_MAIN]: { syncPhrasing: () => {}, syncHalfBars: (at) => got.push(at) } }
  };
  const apply = createRenderer(store, views);
  apply({ phrasing: true });
  PhrasingCmd.toggleHalfBars(store, { on: true });
  apply({ phrasing: true });
  assert.deepEqual(got, [null, 4], '꺼져 있으면 null, 켜면 8칸 보드의 4');

  // 보드 뷰 — 뿌리 요소의 dataset 과 CSS 변수만 만진다(행을 다시 그리지 않는다).
  const props = new Map();
  const el = {
    dataset: {},
    style: { setProperty: (k, v) => props.set(k, v), removeProperty: (k) => props.delete(k) },
    querySelectorAll: () => []
  };
  const view = createBoardView({ el, boardId: BOARD_MAIN });
  view.syncHalfBars(4);
  assert.equal(el.dataset.halfBar, '4');
  assert.equal(props.get('--halfBarAt'), '4');
  view.syncHalfBars(null);
  assert.equal('halfBar' in el.dataset, false);
  assert.equal(props.has('--halfBarAt'), false);
});
