// tests/unit/domain.test.mjs — 골든이 못 덮는 **신규 코드**의 단위 테스트
//
//   node --test tests/          이 파일 하나를 돌린다 (의존성 0, DOM 0)
//
// 골든(tests/golden/*.json)은 index.html 원문에서 뽑은 것이라 원문에 없던 코드는 한 줄도 덮지 못한다.
// 여기서 검사하는 것이 정확히 그 여집합이다:
//   · domain/tempo.js          — 원본에 대응물이 아예 없는 신설 모듈(카운트 ↔ 초)
//   · ports/media.js           — 신설 포트. 계약 위반을 잡는 게 이 파일의 존재 이유다
//   · usecases/store.mergeDirty — 원본에 없던 Dirty 대수(代數). 결합법칙이 깨지면 렌더가 조용히 샌다
//   · domain/project/migrations — version 필드의 첫 독자. v1 파일이 오늘처럼 열려야 한다
//   · domain/grid 의 카운트 축   — linearOf/cellOf 는 신설이고 tempo 가 그 위에 서 있다
//   · domain/boardOps 의 충돌 규칙 — 2026-09-07 에 **의도적으로** 원본과 갈라졌다. 골든은 시나리오별
//     결과만 못박지만, 여기서는 그 결과를 낳는 성질("네 조작이 하나의 규칙")을 직접 단언한다
//   · 영상 패널(2026-09) — adapters/media 의 YouTube 어댑터가 포트 계약을 채우는지, pickPlayer 의
//     URL 분기, videoCommands 의 두 점 앵커·탭 템포, 그리고 **media 가 없는 옛 파일의 왕복**

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  DESKTOP_CELL_W, MAX_FIT_CELL_W, MIN_FIT_CELL_W, boardSignature, buildSegments, cellOf, fitCellWidth, linearOf, totalCellsFrom
} from '../../src/domain/grid.js';
import {
  DEFAULT_TEMPO, driftCounts, tapSpread, cellToTime, countToTime, isTempoUsable, normalizeTempo,
  placementToSpan, secondsPerCount, tempoFromTwoPoints, timeToCell, timeToCount,
  tempoPoints, addTempoPoint, removeTempoPoint, clearTempoPointsOf, reanchor, normalizeTempoPoints,
  rowsForDuration, boundarySpanToCountRange, spanToCountRange, boundaryCount, CAPTURE_GRID_COUNTS
} from '../../src/domain/tempo.js';
import {
  cleanSpoken, normalizeSpoken, choseongOf, similarity,
  matchSpoken, spokenCandidates, resolveSpokenName, SURE_SCORE, FLOOR_SCORE
} from '../../src/domain/moveMatch.js';
import * as VoiceCmd from '../../src/usecases/voiceNameCommands.js';
import {
  noteDriftSample, clearDriftSamples, driftReport,
  MAX_DRIFT_SAMPLES, MIN_DRIFT_SAMPLES, LAG_COUNTS, SLOPE_MIN
} from '../../src/domain/captureDrift.js';
import {
  MEDIA_PLAYER_MEMBERS, assertMediaPlayer, isMediaPlayer, normalizeClipSegments
} from '../../src/ports/media.js';
import {
  DEFAULT_ROUTINE_COLOR, MIN_CONTRAST, TEXT_DARK, TEXT_LIGHT, bestContrastOn,
  addCategory, categoryColor, contrastRatio, darken, normalize as normalizeCategories, normalizeInOrder,
  parseHexColor, resolvePlacementColor, textColorOn
} from '../../src/domain/categories.js';
import { DEFAULT_CATEGORIES } from '../../src/domain/defaults.js';
import { ROUTINE_COLORS } from '../../src/domain/routines.js';
import { createNullMediaPlayer } from '../../src/adapters/nullMediaPlayer.js';
import { createDraftStore, debounceSave, DRAFT_KEY, DRAFT_NAME, BOUND_KEY } from '../../src/adapters/draftStore.js';
import * as ProjectCmd from '../../src/usecases/projectCommands.js';
import { clipsByProgress, clipsSummary, formatTakenAt, normalizeTakenAt } from '../../src/domain/project/media.js';
import {
  DEFAULT_HOTKEYS, EDITABLE_ACTIONS, HOTKEY_ACTIONS, MAX_KEYS_PER_ACTION,
  checkKey, commandForKey, eventKey, keysLabel, normalizeHotkeys, normalizeKey, ownerOf, setKeys, toSaved
} from '../../src/domain/hotkeys.js';
import { COMMANDS, commandById, commandTitle, runnerGaps } from '../../src/domain/commands.js';
import {
  BOARD_MAIN, BOARD_ROUTINE, NONE, assertDirty, createStore, mergeDirty
} from '../../src/usecases/store.js';
import {
  DOC_FIELDS, ROUTINE_UNDO_FIELDS, SCHEMA_VERSION, UNDO_FIELDS
} from '../../src/domain/project/schema.js';
import { applySnapshot, pickUndoFields, toLinkBundle } from '../../src/domain/project/snapshot.js';
import * as History from '../../src/usecases/historyCommands.js';
import { clearBoard, setBoardRows, shiftAllCounts, splitAtPlayhead } from '../../src/usecases/boardCommands.js';
import { serializeLinks } from '../../src/domain/links.js';
import { LABELS as CLEAR_LABELS } from '../../src/domain/strings.js';
// 두 단추의 글자는 글자 표가 주인이다(RM-84) — controls.js 는 누를 때 그 키를 읽어 confirmOnce 에 준다.
const CLEAR_BTN_LABEL = CLEAR_LABELS['markup.clearBtn'];
const CLEAR_BOARD_BTN_LABEL = CLEAR_LABELS['markup.clearBoardBtn'];
import { detectSchemaVersion, migrateProjectFile } from '../../src/domain/project/migrations.js';
import {
  DEFAULT_MEDIA, SOURCELESS_CLIP_ID, activeClipOf, clipCoverage, clipIdOf, defaultClipName,
  isEmptyMedia, normalizeMedia, normalizeMediaSource, serializeMedia
} from '../../src/domain/project/media.js';
import { buildProjectFile } from '../../src/domain/project/serialize.js';
import { normalizeParts } from '../../src/domain/parts.js';
import { createYouTubePlayer, YT_CAPABILITIES } from '../../src/adapters/media/youtubePlayer.js';
import { mediaSourceFromUrl, pickPlayer, pickPlayerKind, toMediaSource } from '../../src/adapters/media/pickPlayer.js';
import { createFilePlayer, FILE_CAPABILITIES } from '../../src/adapters/media/filePlayer.js';
import { createClipLibrary } from '../../src/adapters/clipLibrary.js';
import { createProjectServer } from '../../src/adapters/projectServer.js';
import { safeSegment, projectDirName, clipDirParts, joinClipPath, splitClipPath, numberedName, findStoredClip, posePathOf, POSE_DIR } from '../../src/domain/clips.js';
import { DEFAULT_CLIP_SUBDIR, CLIP_UNFILED_DIR } from '../../src/ports/clips.js';
import { nameKey, matchMove, normalizePlan, cellLabel } from '../../src/domain/choreoPlan.js';
import * as PlanCmd from '../../src/usecases/planCommands.js';
import { createLlmServer } from '../../src/adapters/llmServer.js';
import * as VideoCmd from '../../src/usecases/videoCommands.js';
import {
  DEFAULT_PHRASING, PHRASE_COLORS, CHORUS_COLORS, PHRASING_PRESETS,
  normalizePhrasing, isEmptyPhrasing, serializePhrasing, phraseMark, phrasingSummary
} from '../../src/domain/phrasing.js';
import * as PhrasingCmd from '../../src/usecases/phrasingCommands.js';
const { clipList } = VideoCmd;
import * as CaptureCmd from '../../src/usecases/captureCommands.js';
import { isPending, pendingGroupIds, nameGroup, shiftAllPlacements } from '../../src/domain/placements.js';
import * as Kin from '../../src/domain/kinematics.js';
import { normalizeProject } from '../../src/domain/project/normalize.js';
import { counterEnv } from '../../src/ports/env.js';
import * as Flow from '../../src/domain/flowStats.js';
import * as Themes from '../../src/domain/themes.js';
import * as Todos from '../../src/domain/stepTodos.js';
import * as Track from '../../src/domain/flowTrack.js';
import {
  COPY_POLICY, MOVE_POLICY, PLACE_POLICY, RESIZE_POLICY,
  copyGroup, moveGroup, place, removeGroup, resizeGroup, trimGroupStart
} from '../../src/domain/boardOps.js';

const COLS_CASES = [1, 8, 128];

// ── undo × 링크 테스트가 공유하는 표본 ──────────────────────────────────────
/** 링크 4필드가 전부 채워진 표본. **매번 새 객체**를 준다(테스트끼리 배열을 공유하면 안 된다). */
const LINKS_SAMPLE = () => ({
  youtubeUrl: 'https://www.youtube.com/watch?v=abc',
  youtubeTitle: '스윙 솔로 안무',
  clickupUrl: 'https://app.clickup.com/t/123',
  customLinks: [{ id: 'c1', label: '안무 메모', url: 'https://example.com/memo' }]
});
/** `전체 초기화`(linkCommands.clearLinks)가 남기는 값. */
const EMPTY_LINKS = () => ({ youtubeUrl: '', youtubeTitle: '', clickupUrl: '', customLinks: [] });

/** saveLinks 주입을 기록하는 가짜 저장 포트. 인자는 **깊은 복제로** 붙잡는다(나중 변형에 오염되지 않게). */
function fakeLinkStorage() {
  const calls = [];
  return { calls, saveLinks(payload) { calls.push(JSON.parse(JSON.stringify(payload))); } };
}

/** 배치 1개 + 링크 4필드가 채워진 store. DOM 도 어댑터도 쓰지 않는다. */
function seededStore() {
  const store = createStore();
  store.setBoard(BOARD_MAIN, {
    placements: [{ id: 'p1', groupId: 'g1', name: 'Suzie Q', category: 'step', row: 1, startIndex: 0, length: 4 }]
  });
  store.patch('links', LINKS_SAMPLE());
  return store;
}
const TEMPOS = [
  normalizeTempo({ bpm: 120, beatsPerCount: 1, anchorSec: 0, anchorCount: 0 }),
  normalizeTempo({ bpm: 187.5, beatsPerCount: 2, anchorSec: 12.34, anchorCount: 17 }),
  normalizeTempo({ bpm: 400, beatsPerCount: 0.125, anchorSec: -3, anchorCount: -40 })
];

// ─────────────────────────────────────────────────────────────────────────────
// domain/grid — 카운트 축
// ─────────────────────────────────────────────────────────────────────────────

test('grid: linearOf ↔ cellOf 는 음수 구간(intro 행)에서도 서로의 역이다', () => {
  for (const cols of COLS_CASES) {
    for (let n = -300; n <= 300; n++) {
      const { row, index } = cellOf(n, cols);
      assert.ok(index >= 0 && index < cols, `cols=${cols} n=${n} index=${index} 가 [0,cols) 밖`);
      assert.equal(linearOf(row, index, cols), n, `cols=${cols} n=${n} 왕복 실패`);
    }
  }
});

test('grid: intro 행(row 0)은 분기 없이 음수 카운트 구간 [-cols,-1] 로 떨어진다', () => {
  for (const cols of COLS_CASES) {
    for (let i = 0; i < cols; i++) {
      const n = linearOf(0, i, cols);
      assert.ok(n >= -cols && n <= -1, `cols=${cols} i=${i} → ${n}`);
    }
    assert.equal(linearOf(1, 0, cols), 0, '본문 첫 칸이 원점이다');
  }
});

test('grid: totalCellsFrom 은 카운트 축의 뺄셈과 같은 값이다', () => {
  for (const cols of COLS_CASES) {
    for (const rows of [1, 4, 8, 33]) {
      const board = { rows, cols, hasIntroRow: true };
      for (let row = 0; row <= rows; row++) {
        for (const startIndex of [0, Math.floor(cols / 2), cols - 1]) {
          // 보드 끝 = 마지막 행의 다음 행 0칸. 그 카운트에서 현재 카운트를 빼면 남은 칸 수다.
          const expected = linearOf(rows + 1, 0, cols) - linearOf(row, startIndex, cols);
          assert.equal(totalCellsFrom(row, startIndex, board), expected);
        }
      }
    }
  }
});

test('grid: buildSegments 는 보드 안에서 요청 카운트를 정확히 나눠 담는다', () => {
  const board = { rows: 8, cols: 8, hasIntroRow: true };
  for (const start of [{ row: 0, index: 0 }, { row: 1, index: 3 }, { row: 8, index: 7 }]) {
    for (const count of [0, 1, 7, 8, 9, 64, 200]) {
      const segs = buildSegments(start.row, start.index, count, board);
      const capped = Math.max(0, Math.min(count, totalCellsFrom(start.row, start.index, board)));
      assert.equal(segs.reduce((s, x) => s + x.length, 0), capped);
      // 세그먼트는 카운트 축에서 빈틈 없이 이어진다
      let cursor = linearOf(start.row, start.index, board.cols);
      for (const seg of segs) {
        assert.equal(linearOf(seg.row, seg.startIndex, board.cols), cursor);
        cursor += seg.length;
      }
    }
  }
  assert.equal(boardSignature(board), '8x8');
});

// ─────────────────────────────────────────────────────────────────────────────
// domain/tempo — 원본에 대응물이 없는 신설 모듈
// ─────────────────────────────────────────────────────────────────────────────

test('tempo: countToTime ↔ timeToCount 는 -300..300 카운트에서 왕복한다', () => {
  for (const tempo of TEMPOS) {
    assert.ok(isTempoUsable(tempo));
    for (let count = -300; count <= 300; count++) {
      const sec = countToTime(count, tempo);
      assert.ok(Math.abs(timeToCount(sec, tempo) - count) < 1e-9, `count=${count} 왕복 실패`);
    }
  }
});

test('tempo: cellToTime ↔ timeToCell 은 cols 1/8/128 에서 같은 칸으로 되돌아온다', () => {
  for (const cols of COLS_CASES) {
    for (const tempo of TEMPOS) {
      for (let n = -300; n <= 300; n += 7) {
        const { row, index } = cellOf(n, cols);
        const sec = cellToTime(row, index, cols, tempo);
        const back = timeToCell(sec, cols, tempo);
        assert.equal(back.row, row, `cols=${cols} n=${n} row`);
        assert.equal(back.index, index, `cols=${cols} n=${n} index`);
        // 칸 경계에 정확히 선 시각이므로 진행률은 0 이어야 한다(부동소수 오차를 흡수한 뒤)
        assert.ok(back.fraction < 1e-6, `cols=${cols} n=${n} fraction=${back.fraction}`);
      }
    }
  }
});

test('tempo: timeToCell 의 fraction 은 언제나 [0,1) 이다 — intro 행(음수 카운트) 포함', () => {
  const cols = 8;
  const tempo = TEMPOS[0];
  const spc = secondsPerCount(tempo);
  for (let n = -40; n < 40; n++) {
    for (const frac of [0, 0.001, 0.25, 0.5, 0.999]) {
      const cell = timeToCell(countToTime(n, tempo) + frac * spc, cols, tempo);
      assert.ok(cell.fraction >= 0 && cell.fraction < 1, `n=${n} frac=${frac} → ${cell.fraction}`);
      assert.equal(linearOf(cell.row, cell.index, cols), n);
      // intro 행은 정확히 [-cols,-1] 한 행 분량이다(그보다 더 음수면 그 위의 가상 행이 된다)
      if (n >= -cols && n < 0) assert.equal(cell.row, 0, 'intro 행은 음수 카운트 구간이다');
    }
  }
});

test('tempo: placementToSpan 은 8카운트를 정확히 8 * secondsPerCount 로 만든다', () => {
  for (const cols of COLS_CASES) {
    for (const tempo of TEMPOS) {
      const spc = secondsPerCount(tempo);
      const span = placementToSpan({ row: 2, startIndex: 0, length: 8 }, cols, tempo);
      assert.ok(Math.abs((span.endSec - span.startSec) - 8 * spc) < 1e-9);
      assert.ok(Math.abs(span.startSec - cellToTime(2, 0, cols, tempo)) < 1e-12);
    }
  }
});

test('tempo: tempoFromTwoPoints 는 역전·동일시각·동일카운트를 전부 null 로 거부한다', () => {
  const ok = tempoFromTwoPoints({ count: 0, sec: 1 }, { count: 32, sec: 17 });
  assert.ok(ok && ok.bpm > 0, '정상 두 점은 템포를 만든다');
  assert.equal(ok.anchorSec, 1);
  assert.equal(ok.anchorCount, 0);

  assert.equal(tempoFromTwoPoints({ count: 32, sec: 17 }, { count: 0, sec: 1 }), null, '카운트 역전');
  assert.equal(tempoFromTwoPoints({ count: 0, sec: 17 }, { count: 32, sec: 1 }), null, '시각 역전');
  assert.equal(tempoFromTwoPoints({ count: 0, sec: 5 }, { count: 32, sec: 5 }), null, '동일 시각');
  assert.equal(tempoFromTwoPoints({ count: 8, sec: 1 }, { count: 8, sec: 5 }), null, '동일 카운트');
  assert.equal(isTempoUsable(DEFAULT_TEMPO), false, 'bpm 0 은 아직 미설정이다');
});

// ─────────────────────────────────────────────────────────────────────────────
// ports/media — 계약 위반을 잡는 것이 존재 이유다
// ─────────────────────────────────────────────────────────────────────────────

test('media: 널 재생기는 MediaPlayer 계약을 통과한다', () => {
  assert.equal(MEDIA_PLAYER_MEMBERS.length, 14);
  const player = createNullMediaPlayer();
  assert.equal(assertMediaPlayer(player), player, '통과하면 받은 것을 그대로 돌려준다');
  assert.equal(isMediaPlayer(player), true);
});

test('media: 멤버 하나를 뺀 가짜 14벌이 전부 거부된다', () => {
  for (const member of MEDIA_PLAYER_MEMBERS) {
    const fake = { ...createNullMediaPlayer() };
    delete fake[member];
    assert.equal(isMediaPlayer(fake), false, `${member} 를 빼도 통과했다`);
    assert.throws(
      () => assertMediaPlayer(fake, '가짜'),
      (err) => err instanceof TypeError && err.message.includes(member),
      `${member} 이름이 오류 메시지에 없다`
    );
  }
  assert.equal(isMediaPlayer(null), false);
  assert.equal(isMediaPlayer({}), false);
});

test('media: normalizeClipSegments 는 쓰레기를 전부 흡수한다', () => {
  const out = normalizeClipSegments([
    null, 42, 'seg', { startSec: 'x', endSec: 1 }, { startSec: 0, endSec: NaN },
    { id: 'a', startSec: 0, endSec: 0 },              // 영길이 → 버린다
    { id: 'b', startSec: 5, endSec: 2 },              // 역전 → 뒤집어 살린다
    { startSec: 1, endSec: 2 },                       // id 없음 → 인덱스로 발급
    { id: 'b', startSec: 8, endSec: 9, label: 7 },    // 중복 id → 접미
    { id: 'c', startSec: 1, endSec: 2, meta: { k: 1 } }
  ]);
  assert.deepEqual(out.map(s => s.id), ['b', 'seg7', 'b#8', 'c']);
  assert.deepEqual(out[0], { id: 'b', startSec: 2, endSec: 5 });
  assert.equal(out[2].label, '7', 'label 은 문자열로 정규화된다');
  assert.deepEqual(out[3].meta, { k: 1 }, 'meta 는 그대로 통과한다');
  for (const seg of out) assert.ok(seg.endSec > seg.startSec);
  assert.deepEqual(normalizeClipSegments(null), []);
  assert.deepEqual(normalizeClipSegments({ length: 2 }), []);
});

// ─────────────────────────────────────────────────────────────────────────────
// usecases/store — Dirty 대수
// ─────────────────────────────────────────────────────────────────────────────

const DIRTY_SAMPLES = [
  NONE,
  { palette: true },
  { boards: { main: { rows: [1, 2] } } },
  { boards: { main: { rows: 'all' }, routine: { skeleton: true } } },
  { boards: { routine: { rows: [3] } }, savedLists: ['moves'] },
  { savedLists: ['projects', 'moves'], history: true },
  { notify: { kind: 'toast', message: '첫 번째' } },
  { notify: { kind: 'status', message: '두 번째' }, toolbar: true },
  { notify: { kind: 'toast', message: '지웠습니다', action: { label: '되돌리기', command: 'undo', boardId: 'main' } } }
];

test('store: mergeDirty 는 결합법칙을 지킨다', () => {
  for (const a of DIRTY_SAMPLES) {
    for (const b of DIRTY_SAMPLES) {
      for (const c of DIRTY_SAMPLES) {
        assert.deepEqual(
          mergeDirty(mergeDirty(a, b), c),
          mergeDirty(a, mergeDirty(b, c)),
          `결합법칙 실패: ${JSON.stringify([a, b, c])}`
        );
      }
    }
  }
});

test('store: mergeDirty 는 입력을 한 글자도 변형하지 않는다', () => {
  const before = DIRTY_SAMPLES.map(d => JSON.stringify(d));
  for (const a of DIRTY_SAMPLES) for (const b of DIRTY_SAMPLES) mergeDirty(a, b);
  assert.deepEqual(DIRTY_SAMPLES.map(d => JSON.stringify(d)), before);

  // 반환된 중첩 구조도 입력과 공유되지 않는다 — 결과를 고쳐도 원본이 안전해야 한다
  const src = { boards: { main: { rows: [1, 2] } }, savedLists: ['moves'] };
  const merged = mergeDirty(NONE, src);
  merged.boards.main.rows.push(99);
  merged.savedLists.push('categories');
  assert.deepEqual(src.boards.main.rows, [1, 2]);
  assert.deepEqual(src.savedLists, ['moves']);
});

test("store: mergeDirty 의 rows 는 'all' 이 흡수하고 배열은 순서를 지키는 합집합이다", () => {
  const all = { boards: { main: { rows: 'all' } } };
  assert.equal(mergeDirty({ boards: { main: { rows: [1, 2] } } }, all).boards.main.rows, 'all');
  assert.equal(mergeDirty(all, { boards: { main: { rows: [1, 2] } } }).boards.main.rows, 'all');
  assert.deepEqual(
    mergeDirty({ boards: { main: { rows: [3, 1] } } }, { boards: { main: { rows: [1, 5] } } }).boards.main.rows,
    [3, 1, 5]
  );
  // ⚠ 한쪽만 있을 때는 중복도 제거하지 않는다(원본 affectedRows 의 중복이 골든에 박혀 있다)
  assert.deepEqual(mergeDirty(NONE, { boards: { main: { rows: [2, 2, 3] } } }).boards.main.rows, [2, 2, 3]);
  assert.equal(mergeDirty({ boards: { main: { skeleton: true } } }, NONE).boards.main.skeleton, true);
});

test('store: mergeDirty 의 savedLists 는 합집합, notify 는 나중 것이 이긴다', () => {
  assert.deepEqual(
    mergeDirty({ savedLists: ['projects', 'moves'] }, { savedLists: ['moves', 'categories'] }).savedLists,
    ['projects', 'moves', 'categories']
  );
  const merged = mergeDirty(
    { notify: { kind: 'block', message: '첫 번째' } },
    { notify: { kind: 'toast', message: '두 번째' } }
  );
  assert.equal(merged.notify.message, '두 번째');
  assert.deepEqual(mergeDirty(NONE, NONE), {});
});

// ─────────────────────────────────────────────────────────────────────────────
// domain/project/migrations — version 필드의 첫 독자
// ─────────────────────────────────────────────────────────────────────────────

const V1_FILE = Object.freeze({
  version: 1,
  savedAt: '2024-05-05T05:05:05.000Z',
  fileName: 'demo',
  rows: 4,
  cols: 8,
  categories: { step: { label: 'step', color: '#22c55e' } },
  moveLibrary: [{ id: 'm1', name: '스텝', category: 'step' }],
  placements: [{ id: 'p1', groupId: 'g1', name: '스텝', category: 'step', row: 1, startIndex: 0, length: 4, subRow: 0 }],
  routines: [{ id: 'rt', name: '루틴 1', rows: 2, cols: 8, placements: [], color: '#6366f1', isFavorite: true }],
  youtubeUrl: 'https://youtu.be/abc',
  youtubeTitle: '제목',
  clickupUrl: '',
  customLinks: [{ id: 'l1', label: '메모', url: 'https://example.com' }]
});

test('migrations: version 1 파일은 진입 규약(평평한 최상위)이 그대로 유지된 채 열린다', () => {
  const snapshot = JSON.stringify(V1_FILE);
  const res = migrateProjectFile(V1_FILE, { now: () => '1970-01-01T00:00:00.000Z' });
  assert.equal(res.ok, true);
  assert.equal(res.from, 1);
  assert.equal(res.to, SCHEMA_VERSION);
  assert.equal(JSON.stringify(V1_FILE), snapshot, '입력을 변형하지 않는다');

  // usecases/projectCommands.readProjectData 가 하는 되펼치기 한 줄
  const opened = { ...res.value, ...res.value.doc };
  for (const key of ['rows', 'cols', 'categories', 'moveLibrary', 'placements', 'routines',
    'youtubeUrl', 'youtubeTitle', 'clickupUrl', 'customLinks', 'fileName', 'savedAt']) {
    assert.deepEqual(opened[key], V1_FILE[key], `${key} 가 왕복에서 바뀌었다`);
  }
  assert.deepEqual(res.value.doc.links, {
    youtubeUrl: V1_FILE.youtubeUrl, youtubeTitle: V1_FILE.youtubeTitle,
    clickupUrl: V1_FILE.clickupUrl, customLinks: V1_FILE.customLinks
  });
  // 레코드를 날조하지 않는다 — v1 에는 역사가 없다
  assert.deepEqual(res.value.versions, []);
  assert.deepEqual(res.value.practiceLogs, []);
  // v3(RM-29) — 최상위 MediaRef 목록은 이름이 `mediaRefs` 로 바뀌었다(최상위 media 는 평평한 파일에서 media 블록의 자리다)
  assert.deepEqual(res.value.mediaRefs, []);
  assert.equal('media' in res.value, false);
});

test('migrations: 파일에 든 판본·기록은 v1→v2 에서 빈 배열로 덮이지 않는다', () => {
  // RM-29 — 판본 · 기록이 든 v1 모양의 파일(평평한 최상위에 versions · practiceLogs). 예전 v1→v2 는 둘을 [] 로 덮어썼다.
  const versions = [{ id: 'v1', parentId: null, createdAt: '2026-11-01T00:00:00.000Z', label: 'A안', note: '', doc: { rows: 4 } }];
  const practiceLogs = [{ id: 'L1', at: '2026-11-02', attempts: 3 }];
  const file = { ...V1_FILE, versions, practiceLogs };
  const res = migrateProjectFile(structuredClone(file));
  assert.equal(res.ok, true);
  assert.deepEqual(res.value.versions, versions, '판본이 빈 배열로 덮였다');
  assert.deepEqual(res.value.practiceLogs, practiceLogs, '기록이 빈 배열로 덮였다');
  // 최상위 참조 목록은 새 이름(mediaRefs)으로 옮겨지고, 최상위 media 는 비어 안무 안 media 와 이름이 겹치지 않는다
  assert.deepEqual(res.value.mediaRefs, []);
  assert.equal('media' in res.value, false);
  // 펼쳐 연 모양을 정규화해도 남는다(readProjectData → normalizeProject 의 길)
  const n = normalizeProject({ ...res.value, ...res.value.doc }, { ids: counterEnv() });
  assert.equal(n.versions.length, 1);
  assert.equal(n.practiceLogs[0].attempts, 3);
  // 손상된 것(배열이 아닌 것)은 빈 목록으로 접는다
  const bad = migrateProjectFile({ ...V1_FILE, versions: 'x', practiceLogs: { a: 1 } });
  assert.deepEqual([bad.value.versions, bad.value.practiceLogs], [[], []]);
});

test('migrations: 열린 v1 파일이 normalizeProject 를 그대로 통과한다', () => {
  const opened = { ...migrateProjectFile(V1_FILE).value };
  const flat = { ...opened, ...opened.doc };
  const normalized = normalizeProject(flat, { ids: counterEnv() });
  assert.notEqual(normalized, null, 'v1 파일이 열리지 않았다');
  assert.equal(normalized.rows, 4);
  assert.equal(normalized.cols, 8);
  assert.equal(normalized.placements.length, 1);
  assert.equal(normalized.moveLibrary.length, 1);
  assert.deepEqual([...normalized.favoriteRoutineIds], ['rt']);
  assert.equal(normalized.fileName, 'demo');
});

test('migrations: version 이 없으면 v1 로 치되 열지는 않고, 미래 버전은 거부한다', () => {
  assert.equal(detectSchemaVersion({}), 1, '「v1 로 친다면」의 값 — 열어도 되는지는 따로 가른다');
  assert.equal(detectSchemaVersion({ version: 0 }), 1);
  assert.equal(detectSchemaVersion({ version: 2 }), 2);
  assert.equal(migrateProjectFile({}).code, 'NO_VERSION', 'version 없는 임의 JSON 은 열지 않는다(RM-77)');
  assert.equal(migrateProjectFile({ version: 0 }).code, 'UNKNOWN_VERSION', 'RM-77');
  assert.equal(migrateProjectFile(null).code, 'NOT_AN_OBJECT');
  assert.equal(migrateProjectFile([]).code, 'NOT_AN_OBJECT');
  assert.equal(migrateProjectFile({ version: SCHEMA_VERSION + 1 }).code, 'FUTURE_SCHEMA');
  // 이미 최신이면 단계가 하나도 적용되지 않는다
  const latest = migrateProjectFile({ version: SCHEMA_VERSION, doc: {} });
  assert.equal(latest.ok, true);
  assert.deepEqual(latest.applied, []);
});

// ─────────────────────────────────────────────────────────────────────────────
// domain/categories — 색 대비. 눈으로 고른 임계값을 대신하는 자리다.
//
// 예전에는 YIQ 밝기 > 90 이면 검은 글자였는데, 그 임계값은 커밋 세 번 만에 남은 값이라
// 기본 팔레트 14색이 전부 90 을 넘었다 — 흰 글자 분기가 죽은 코드였다.
// 이제 두 후보의 대비비를 재서 큰 쪽을 쓰고, **팔레트 전체를 여기서 대입해 검증한다.**
// 색을 새로 넣거나 바꾸면 이 테스트가 먼저 막는다. → docs/PRINCIPLES.md 의 U-4
// ─────────────────────────────────────────────────────────────────────────────

test('parseHexColor 는 3자리·6자리를 받고 그 밖은 null 이다', () => {
  assert.deepEqual(parseHexColor('#abc'), { r: 0xaa, g: 0xbb, b: 0xcc });
  assert.deepEqual(parseHexColor('22c55e'), { r: 0x22, g: 0xc5, b: 0x5e });
  assert.deepEqual(parseHexColor('#22C55E'), { r: 0x22, g: 0xc5, b: 0x5e });
  for (const bad of ['', '#ggg', '#12345', 'rgb(1,2,3)', null, undefined, 42]) {
    assert.equal(parseHexColor(bad), null, `${String(bad)} 는 해석되면 안 된다`);
  }
});

test('contrastRatio 는 흑백에서 21, 같은 색에서 1 이다', () => {
  assert.equal(Math.round(contrastRatio('#000000', '#ffffff')), 21);
  assert.equal(contrastRatio('#22c55e', '#22c55e'), 1);
  assert.equal(contrastRatio('#zzz', '#fff'), null);
});

test('textColorOn 은 더 잘 읽히는 쪽을 고른다', () => {
  assert.equal(textColorOn('#ffffff'), TEXT_DARK);
  assert.equal(textColorOn('#000000'), TEXT_LIGHT);
  // 해석할 수 없는 색은 CSS 기본값과 같은 어두운 글자로 떨어진다
  assert.equal(textColorOn('nope'), TEXT_DARK);
  // 고른 색이 실제로 더 나은 쪽임을 정의대로 확인한다
  for (const bg of ['#22c55e', '#6366f1', '#0f172a', '#facc15']) {
    const chosen = contrastRatio(bg, textColorOn(bg));
    const other = contrastRatio(bg, textColorOn(bg) === TEXT_DARK ? TEXT_LIGHT : TEXT_DARK);
    assert.ok(chosen >= other, `${bg}: 고른 글자색이 더 나쁘다 (${chosen} < ${other})`);
  }
});

test('기본 팔레트 전 색이 MIN_CONTRAST 를 넘는다', () => {
  const palette = [
    ...Object.entries(DEFAULT_CATEGORIES).map(([key, v]) => [`카테고리 ${key}`, v.color]),
    ...ROUTINE_COLORS.map((c, i) => [`루틴 ${i + 1}`, c]),
    ['카테고리 폴백', categoryColor({}, '없는키')],
    ['루틴 폴백', DEFAULT_ROUTINE_COLOR],
  ];
  for (const [name, color] of palette) {
    const ratio = bestContrastOn(color);
    assert.ok(
      ratio !== null && ratio >= MIN_CONTRAST,
      `${name} ${color} 의 대비비가 ${ratio?.toFixed(2)} 로 ${MIN_CONTRAST} 미만이다. ` +
      `색을 바꾸거나 글자색 후보를 늘려라 — 눈으로 넘기지 마라.`
    );
  }
});

test('darken 은 검정 쪽으로 섞고 범위를 벗어난 값을 클램프한다', () => {
  assert.equal(darken('#ffffff', 0), '#ffffff');
  assert.equal(darken('#ffffff', 1), '#000000');
  assert.equal(darken('#808080', 0.5), '#404040');
  assert.equal(darken('#ffffff', -1), '#ffffff');   // 클램프
  assert.equal(darken('nope', 0.5), 'nope');        // 해석 못 하면 그대로
});

test('resolvePlacementColor 는 루틴 색을 실제로 칠하고 글자색을 함께 준다', () => {
  const routines = [{ id: 'r1', color: '#ec4899' }];
  const categories = { step: { label: 'step', color: '#22c55e' } };

  const move = resolvePlacementColor({ category: 'step' }, { categories, routines });
  assert.equal(move.background, '#22c55e');
  assert.equal(move.base, '#22c55e');
  assert.equal(move.apply, true);
  assert.equal(move.textColor, textColorOn('#22c55e'));

  const routine = resolvePlacementColor({ type: 'routine', routineId: 'r1' }, { categories, routines });
  assert.ok(routine.background.includes('#ec4899'), '루틴 색이 배경에 들어가야 한다');
  assert.ok(routine.background.startsWith('linear-gradient'), '루틴은 그러데이션이다');
  assert.equal(routine.base, '#ec4899');
  assert.equal(routine.apply, true, '예전에는 apply:false 라 색이 묻혔다 — 되돌아가면 안 된다');
  assert.equal(routine.textColor, textColorOn('#ec4899'));

  // 루틴을 못 찾으면 기본색으로 떨어지되 여전히 칠한다
  const missing = resolvePlacementColor({ type: 'routine', routineId: '없음' }, { categories, routines });
  assert.equal(missing.base, DEFAULT_ROUTINE_COLOR);
  assert.equal(missing.apply, true);
});

// ─────────────────────────────────────────────────────────────────────────────
// undo 스냅샷 × 링크 — 골든이 한 줄도 덮지 못하는 자리
//
// tests/golden/placement-algorithms.json 의 연산 15종에는 undo/redo 가 **없다**. 그래서
// `전체 초기화`가 지운 링크를 Undo 로 되살리는 이 경로의 유일한 안전망이 아래 테스트들이다.
// DOM 도 어댑터도 쓰지 않는다 — usecases + domain 만으로 돌아간다.
// ─────────────────────────────────────────────────────────────────────────────

/** 링크·템포가 undo 로 되돌아오려면 스냅샷 필드여야 한다. 루틴 보드에는 링크바도 영상도 없다. */
test('schema: UNDO_FIELDS 에 links·media·phrasing·stepTodos 가 있고 ROUTINE_UNDO_FIELDS 에는 없다', () => {
  assert.ok(UNDO_FIELDS.includes('links'), 'links 가 빠지면 전체 초기화한 링크가 Undo 로 안 돌아온다');
  assert.ok(UNDO_FIELDS.includes('media'), 'media 가 빠지면 애써 찍은 템포·앵커가 Undo 로 안 돌아온다');
  assert.ok(UNDO_FIELDS.includes('phrasing'), 'phrasing 이 빠지면 맞춰 둔 곡 구조가 Undo 로 안 돌아온다');
  assert.ok(UNDO_FIELDS.includes('stepTodos'), 'stepTodos 가 빠지면 적어 둔 할 일이 Undo 로 안 돌아온다');
  assert.ok(!ROUTINE_UNDO_FIELDS.includes('links'), '루틴 편집기에는 링크바가 없다');
  assert.ok(!ROUTINE_UNDO_FIELDS.includes('media'), '루틴 보드에는 시간 매핑이 없다');
  assert.ok(!ROUTINE_UNDO_FIELDS.includes('phrasing'), '루틴 보드는 곡이 아니라 동작 묶음이다');
  assert.ok(!ROUTINE_UNDO_FIELDS.includes('stepTodos'), '할 일은 영상 작업 차례의 것이라 루틴 보드에 없다');
  // 두 목록의 집합이 같아야 한다 — 한쪽에만 있으면 "파일엔 있는데 Undo 는 못 하는" 결함이 다시 생긴다.
  assert.deepEqual([...UNDO_FIELDS].sort(), [...DOC_FIELDS].sort());
  // 키 순서 = 스냅샷 JSON 바이트 순서. 앞 6개는 원본 리터럴 순서 그대로이고 신설은 꼬리에 붙는다.
  assert.deepEqual([...UNDO_FIELDS],
    ['rows', 'cols', 'placements', 'moveLibrary', 'categories', 'routines', 'links', 'media', 'phrasing', 'stepTodos', 'parts']);
  assert.deepEqual([...ROUTINE_UNDO_FIELDS], ['rows', 'cols', 'placements']);
});

/**
 * 얕은 복제로 두면 스냅샷과 현재 상태가 customLinks **배열을 공유**해, 스냅샷이 조용히
 * "지금 값"을 따라간다 = undo 가 아무것도 되돌리지 못한다. 이 테스트가 그 문을 지킨다.
 */
test('snapshot: pickUndoFields 는 links 를 값으로 복제한다(배열 공유 금지)', () => {
  const state = {
    rows: 8, cols: 8, placements: [], moveLibrary: [], categories: {}, routines: [],
    links: LINKS_SAMPLE()
  };
  const picked = pickUndoFields(state);
  const frozen = JSON.stringify(picked);

  // 스냅샷을 뜬 **뒤** 상태를 헤집는다 — 원본이 하는 제자리 변형까지 흉내낸다.
  state.links.customLinks.push({ id: 'c2', label: '나중', url: 'https://example.com/later' });
  state.links.customLinks[0].label = '바뀐 레이블';
  state.links.youtubeUrl = '';
  state.links.customLinks.length = 0;

  assert.equal(JSON.stringify(picked), frozen, '스냅샷이 현재 상태를 따라 변했다 — 얕은 복제다');
  assert.notEqual(picked.links, state.links);
  assert.notEqual(picked.links.customLinks, state.links.customLinks);
  assert.equal(picked.links.customLinks[0].label, '안무 메모');
});

test('snapshot: toLinkBundle 은 언제나 4필드를 채운 새 객체를 준다', () => {
  assert.deepEqual(toLinkBundle(), { youtubeUrl: '', youtubeTitle: '', clickupUrl: '', customLinks: [] });
  assert.deepEqual(toLinkBundle(null), { youtubeUrl: '', youtubeTitle: '', clickupUrl: '', customLinks: [] });
  assert.deepEqual(toLinkBundle({ customLinks: '배열아님' }).customLinks, []);
  const src = { youtubeUrl: 'u', customLinks: [{ id: 'a' }] };
  const bundle = toLinkBundle(src);
  assert.notEqual(bundle.customLinks, src.customLinks);
  assert.notEqual(bundle.customLinks[0], src.customLinks[0]);
});

/**
 * applySnapshot(main) 의 links 는 routines 와 달리 **언제나** 패치에 있어야 한다.
 * "키가 없으면 지금 값 유지" 로 두면 링크를 지운 상태를 되돌릴 수 없다 — 고친 결함이 그대로 남는다.
 */
test('snapshot: applySnapshot(main) 은 links 가 없는 옛 스냅샷도 빈 4필드로 되돌린다', () => {
  const legacy = JSON.stringify({ rows: 8, cols: 8, placements: [], moveLibrary: [], categories: {}, routines: [] });
  const patch = applySnapshot(legacy, { kind: 'main' });
  assert.deepEqual(patch.links, { youtubeUrl: '', youtubeTitle: '', clickupUrl: '', customLinks: [] });
  assert.ok(!('routines' in patch) || Array.isArray(patch.routines));

  // 루틴 패치에는 links 가 없어야 한다(루틴 undo 가 링크를 건드리면 안 된다).
  const routineSnap = JSON.stringify({ rows: 4, cols: 8, placements: [] });
  assert.deepEqual(Object.keys(applySnapshot(routineSnap, { kind: 'routine' })), ['rows', 'cols', 'placements']);
});

// ── 핵심 시나리오 ────────────────────────────────────────────────────────────

test('history: 전체 초기화가 지운 배치와 링크가 Undo 로 함께 돌아오고 Redo 로 다시 비워진다', () => {
  const store = seededStore();
  const storage = fakeLinkStorage();
  const hist = History.createHistory(store, { storage });

  History.commit(hist, BOARD_MAIN);                       // 초기 스냅샷(배치 1 + 링크 4필드)
  assert.equal(History.canUndo(hist, BOARD_MAIN), false, '첫 스냅샷만으로는 되돌릴 것이 없다');

  clearBoard(store, { storage });                          // 배치 + 링크가 함께 비워지고 즉시 저장된다
  History.commit(hist, BOARD_MAIN);
  assert.equal(store.board(BOARD_MAIN).placements.length, 0);
  assert.deepEqual(store.get().links, { youtubeUrl: '', youtubeTitle: '', clickupUrl: '', customLinks: [] });
  assert.deepEqual(storage.calls.at(-1), serializeLinks(EMPTY_LINKS()), '전체 초기화가 빈 링크를 즉시 썼다');

  const dirty = History.undo(hist, BOARD_MAIN);
  assert.equal(store.board(BOARD_MAIN).placements.length, 1, '배치가 안 돌아왔다');
  assert.deepEqual(store.get().links, LINKS_SAMPLE(), '링크가 안 돌아왔다 — 이 결함을 고친 것이다');
  assert.equal(dirty.links, true, 'Dirty.links 가 꺼져 있으면 상태만 바뀌고 입력창은 옛 값을 보여 준다');
  assert.deepEqual(storage.calls.at(-1), serializeLinks(LINKS_SAMPLE()),
    'undo 가 localStorage 에 되쓰지 않으면 새로고침에서 지워진 값이 되살아난다');

  const redoDirty = History.redo(hist, BOARD_MAIN);
  assert.equal(store.board(BOARD_MAIN).placements.length, 0);
  assert.deepEqual(store.get().links, EMPTY_LINKS());
  assert.equal(redoDirty.links, true);
  assert.deepEqual(storage.calls.at(-1), serializeLinks(EMPTY_LINKS()));
});

test('history: 메인 복원 Dirty 는 링크바를 포함해 restoreSnapshot 의 렌더 목록을 전부 켠다', () => {
  const store = seededStore();
  const hist = History.createHistory(store);
  History.commit(hist, BOARD_MAIN);
  store.patch('links', { clickupUrl: '' });
  History.commit(hist, BOARD_MAIN);

  const dirty = assertDirty(History.undo(hist, BOARD_MAIN), 'undo(main)');
  assert.equal(dirty.links, true);
  assert.equal(dirty.history, true);
  assert.equal(dirty.selection, true);
  assert.deepEqual(dirty.boards, { [BOARD_MAIN]: { rows: 'all', skeleton: true } });

  // 되돌릴 것이 없으면 원본처럼 아무 일도 하지 않는다(버튼 갱신조차 없다).
  const empty = History.createHistory(store);
  History.commit(empty, BOARD_MAIN);
  assert.equal(History.undo(empty, BOARD_MAIN), NONE);
  assert.equal(History.redo(empty, BOARD_MAIN), NONE);
});

test('history: 복원 시 주입된 saveLinks 가 실제로 불리고, 주입이 없으면 조용히 넘어간다', () => {
  const store = seededStore();
  const storage = fakeLinkStorage();
  const hist = History.createHistory(store, { storage });
  History.commit(hist, BOARD_MAIN);
  store.patch('links', EMPTY_LINKS());
  History.commit(hist, BOARD_MAIN);

  storage.calls.length = 0;
  History.undo(hist, BOARD_MAIN);
  assert.equal(storage.calls.length, 1, 'undo 가 saveLinks 를 정확히 한 번 불러야 한다');
  const payload = storage.calls[0];
  // serializeLinks 가 만드는 그 모양·그 키 순서여야 한다(linkCommands·projectCommands 와 같은 값).
  assert.deepEqual(Object.keys(payload), ['youtubeUrl', 'youtubeTitle', 'clickupUrl', 'customLinks']);
  assert.deepEqual(payload, serializeLinks(LINKS_SAMPLE()));

  // 제목 조회 상태도 함께 맞춘다 — 조회 중에 Undo 하면 스피너가 영영 남는다.
  assert.deepEqual(store.get().session.youtubeTitleFetch, { status: 'idle', title: LINKS_SAMPLE().youtubeTitle });

  // 주입이 없어도(골든 어댑터) 던지지 않는다.
  const bare = History.createHistory(seededStore());
  assert.equal(bare.storage, null);
  History.commit(bare, BOARD_MAIN);
  bare.store.patch('links', EMPTY_LINKS());
  History.commit(bare, BOARD_MAIN);
  assert.doesNotThrow(() => History.undo(bare, BOARD_MAIN));
  assert.deepEqual(bare.store.get().links, LINKS_SAMPLE());

  // storage 는 있는데 saveLinks 가 없는 어댑터도 마찬가지다.
  const partial = History.createHistory(seededStore(), { storage: {} });
  History.commit(partial, BOARD_MAIN);
  partial.store.patch('links', EMPTY_LINKS());
  History.commit(partial, BOARD_MAIN);
  assert.doesNotThrow(() => History.undo(partial, BOARD_MAIN));
});

test('history: 링크만 바꾸고 커밋하면 Undo 한 번이 링크만 되돌리고 배치는 그대로다', () => {
  const store = seededStore();
  const hist = History.createHistory(store, { storage: fakeLinkStorage() });
  History.commit(hist, BOARD_MAIN);

  const placementsBefore = JSON.stringify(store.board(BOARD_MAIN).placements);
  store.patch('links', { clickupUrl: 'https://app.clickup.com/t/999' });   // ClickUp 입력창 change
  History.commit(hist, BOARD_MAIN);
  assert.equal(History.canUndo(hist, BOARD_MAIN), true);

  History.undo(hist, BOARD_MAIN);
  assert.equal(store.get().links.clickupUrl, LINKS_SAMPLE().clickupUrl);
  assert.equal(JSON.stringify(store.board(BOARD_MAIN).placements), placementsBefore, '배치까지 되돌아갔다');
  assert.equal(History.canUndo(hist, BOARD_MAIN), false, '링크 편집이 undo 단계를 하나만 만들어야 한다');
});

test('history: 값이 바뀌지 않은 커밋은 스택을 늘리지 않는다(중복 판정)', () => {
  const store = seededStore();
  const hist = History.createHistory(store, { storage: fakeLinkStorage() });
  const stack = hist.stack(BOARD_MAIN);

  History.commit(hist, BOARD_MAIN);
  const depth = stack.past.length;

  // 같은 값으로 change 가 여러 번 들어와도(blur → Enter → blur) 스택은 그대로다.
  for (let i = 0; i < 5; i++) History.commit(hist, BOARD_MAIN);
  assert.equal(stack.past.length, depth, '값이 같은 커밋이 스택을 늘렸다 — change 마다 undo 단계가 쌓인다');
  assert.equal(History.canUndo(hist, BOARD_MAIN), false);

  // 중복이어도 Dirty 는 { history:true } 다(원본이 중복 분기에서도 버튼을 갱신한다).
  assert.deepEqual(History.commit(hist, BOARD_MAIN), { history: true });

  // 실제로 값이 바뀌면 한 칸 늘고, 커스텀 링크 배열 안쪽 변경도 감지된다.
  store.patch('links', { customLinks: [{ id: 'c1', label: '고친 레이블', url: 'https://example.com/memo' }] });
  History.commit(hist, BOARD_MAIN);
  assert.equal(stack.past.length, depth + 1);
  History.undo(hist, BOARD_MAIN);
  assert.deepEqual(store.get().links, LINKS_SAMPLE());
});

test('history: 루틴 편집기 undo 는 링크를 건드리지 않는다', () => {
  const store = seededStore();
  const storage = fakeLinkStorage();
  const hist = History.createHistory(store, { storage });

  store.setBoard(BOARD_ROUTINE, { placements: [{ id: 'r1', groupId: 'rg1', name: 'Boogie', category: 'step', row: 0, startIndex: 0, length: 2 }] });
  History.commit(hist, BOARD_ROUTINE);
  store.setBoard(BOARD_ROUTINE, { placements: [] });
  History.commit(hist, BOARD_ROUTINE);

  store.patch('links', { youtubeUrl: 'https://www.youtube.com/watch?v=zzz' });  // 편집기를 여는 동안 바뀐 링크
  storage.calls.length = 0;

  const dirty = assertDirty(History.undo(hist, BOARD_ROUTINE), 'undo(routine)');
  assert.equal(store.board(BOARD_ROUTINE).placements.length, 1, '루틴 배치는 되돌아와야 한다');
  assert.equal(store.get().links.youtubeUrl, 'https://www.youtube.com/watch?v=zzz', '루틴 undo 가 링크를 되돌렸다');
  assert.deepEqual(store.get().links.customLinks, LINKS_SAMPLE().customLinks);
  assert.equal(storage.calls.length, 0, '루틴 undo 는 localStorage 를 건드리면 안 된다');
  assert.equal(dirty.links, undefined);
  assert.deepEqual(dirty, { boards: { [BOARD_ROUTINE]: { rows: 'all', skeleton: true } }, routineEditor: true, history: true });

  // 메인 스택은 루틴 조작에 흔들리지 않는다.
  assert.equal(History.canUndo(hist, BOARD_MAIN), false);
});

/**
 * 복원된 links 의 **키 순서와 값**이 원래 상태와 같아야 한다. 스냅샷 중복 판정이 JSON 문자열
 * 비교라서, 복원이 링크의 키 순서를 흔들면 "undo 직후의 커밋"이 중복으로 걸러지지 않고
 * 유령 undo 단계가 쌓인다(Undo 를 눌렀는데 같은 화면이 두 번 나오고, redo 스택까지 날아간다).
 * 카테고리는 **정렬되지 않은 기본값 그대로** 시작한다 — RM-07 전에는 여기서 미리 정렬해 결함을 피해 갔다.
 */
test('history: undo 로 복원한 links 는 원래 스냅샷과 글자 단위로 같다(키 순서 안정성)', () => {
  const store = seededStore();
  const hist = History.createHistory(store, { storage: fakeLinkStorage() });
  const stack = hist.stack(BOARD_MAIN);

  History.commit(hist, BOARD_MAIN);
  const first = stack.past[0];
  clearBoard(store, { storage: fakeLinkStorage() });
  History.commit(hist, BOARD_MAIN);

  History.undo(hist, BOARD_MAIN);
  assert.deepEqual(Object.keys(store.get().links), ['youtubeUrl', 'youtubeTitle', 'clickupUrl', 'customLinks'],
    '복원된 links 의 키 순서가 초기 상태·serializeLinks 와 달라졌다');

  const depth = stack.past.length;
  History.commit(hist, BOARD_MAIN);
  assert.equal(stack.past.length, depth, '복원 직후의 커밋이 중복으로 걸러지지 않았다 — 유령 undo 단계가 쌓인다');
  assert.equal(stack.past.at(-1), first, '복원된 상태의 스냅샷이 원래 스냅샷과 글자 단위로 같아야 한다');
});

/**
 * RM-07(2026-10-01) — 메인 Undo 직후의 커밋은 단계를 쌓지 않고 Redo 를 살려 둔다.
 * 원인은 되살리기가 태우던 categories.normalize 의 키 정렬이었다. 기본 카테고리는 가나다순이 아니고,
 * 사용자가 더한 카테고리는 끝에 붙으므로, 정렬하면 되살린 상태의 서명이 스냅샷과 달라졌다.
 * 카테고리가 놓인 세 가지 처음 — 기본값 그대로 · 사용자가 끝에 더함 · 파일을 불러와 이미 가나다순 — 모두에서
 * Undo → 커밋 → Redo 가 한 단계씩 맞아야 한다.
 */
const CATEGORY_STARTS = [
  ['기본값 그대로(가나다순 아님)', store => store],
  ['사용자가 끝에 더한 카테고리', store => {
    store.update({ categories: addCategory(store.get().categories, 'aerial', '에어리얼', '#ff8800') });
    return store;
  }],
  ['불러온 파일(이미 가나다순)', store => {
    store.update({ categories: normalizeCategories(DEFAULT_CATEGORIES) });
    return store;
  }]
];
for (const [label, prepare] of CATEGORY_STARTS) {
  test(`history: undo 직후의 커밋은 유령 단계를 만들지 않고 redo 가 산다 — ${label}`, () => {
    const store = prepare(seededStore());
    const orderBefore = Object.keys(store.get().categories);
    const hist = History.createHistory(store, { storage: fakeLinkStorage() });
    const stack = hist.stack(BOARD_MAIN);

    History.commit(hist, BOARD_MAIN);
    clearBoard(store, { storage: fakeLinkStorage() });
    History.commit(hist, BOARD_MAIN);
    History.undo(hist, BOARD_MAIN);

    assert.deepEqual(Object.keys(store.get().categories), orderBefore,
      'Undo 한 번에 카테고리 순서가 바뀌었다 — 동작 목록 「카테고리별」 묶음 순서가 흔들린다');
    const depth = stack.past.length;
    History.commit(hist, BOARD_MAIN);
    assert.equal(stack.past.length, depth, 'Undo 직후의 커밋이 유령 단계를 쌓았다');
    assert.equal(History.canRedo(hist, BOARD_MAIN), true, 'Undo 직후의 커밋이 redo 스택을 날렸다');

    History.redo(hist, BOARD_MAIN);
    assert.equal(store.board(BOARD_MAIN).placements.length, 0, 'Redo 가 막 되돌린 그 자리(비운 보드)로 가야 한다');
    History.undo(hist, BOARD_MAIN);
    assert.equal(store.board(BOARD_MAIN).placements.length, 1);
    assert.equal(History.canUndo(hist, BOARD_MAIN), false, 'Undo 한 번이 정확히 한 단계여야 한다');
    assert.deepEqual(store.get().links, LINKS_SAMPLE());
  });
}

/** 루틴 편집기 스택은 따로 논다 — 같은 규칙(Undo 직후 커밋은 단계를 쌓지 않는다)이 거기서도 지켜지는지 한 번 본다. */
test('history: 루틴 편집기도 undo 직후의 커밋이 유령 단계를 만들지 않는다', () => {
  const store = seededStore();
  const hist = History.createHistory(store, { storage: fakeLinkStorage() });
  const stack = hist.stack(BOARD_ROUTINE);

  store.setBoard(BOARD_ROUTINE, { placements: [{ id: 'r1', groupId: 'rg1', name: 'Boogie', category: 'step', row: 0, startIndex: 0, length: 2 }] });
  History.commit(hist, BOARD_ROUTINE);
  store.setBoard(BOARD_ROUTINE, { placements: [] });
  History.commit(hist, BOARD_ROUTINE);
  History.undo(hist, BOARD_ROUTINE);

  const depth = stack.past.length;
  History.commit(hist, BOARD_ROUTINE);
  assert.equal(stack.past.length, depth, '루틴 편집기에서 Undo 직후의 커밋이 유령 단계를 쌓았다');
  assert.equal(History.canRedo(hist, BOARD_ROUTINE), true);
});

/** 정렬 규칙은 두 갈래다 — 되살리기는 순서를 지키고(normalizeInOrder), 파일 불러오기는 지금처럼 가나다순(normalize). */
test('categories: normalizeInOrder 는 순서를 지키고 normalize 는 가나다순으로 정렬한다', () => {
  const keys = Object.keys(DEFAULT_CATEGORIES);
  assert.deepEqual(Object.keys(normalizeInOrder(DEFAULT_CATEGORIES)), keys);
  assert.deepEqual(Object.keys(normalizeCategories(DEFAULT_CATEGORIES)), [...keys].sort((a, b) => a.localeCompare(b)));
  // 채우기 규칙은 둘이 같다 — label 이 없으면 키, color 가 없으면 기본값 → 회색.
  const raw = { zz: { color: '#000000' }, step: {}, bad: 'x' };
  assert.deepEqual(normalizeInOrder(raw), { zz: { label: 'zz', color: '#000000' }, step: { label: 'step', color: DEFAULT_CATEGORIES.step.color } });
  assert.deepEqual(normalizeCategories(raw), { step: { label: 'step', color: DEFAULT_CATEGORIES.step.color }, zz: { label: 'zz', color: '#000000' } });
  // 빈 사전이면 둘 다 기본값의 **정렬하지 않은** 복제다(원본 그대로).
  assert.deepEqual(Object.keys(normalizeInOrder({})), keys);
  assert.deepEqual(Object.keys(normalizeCategories({})), keys);
});

/**
 * `전체 초기화` 버튼의 라벨은 index.html 과 글자 표(markup.clearBtn)에 **손으로 맞춘 쌍**이다.
 * confirmOnce 가 확인 뒤 표의 글자로 버튼을 되돌리므로, 한쪽만 바꾸면 확인 2차 클릭
 * 뒤에 버튼 이름이 조용히 달라진다. 다른 검사 스크립트는 이 쌍을 보지 않는다.
 */
test('controls: #clearBtn 의 마크업 글자와 CLEAR_BTN_LABEL 이 같다', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const m = /<button id="clearBtn"[^>]*>([^<]*)<\/button>/.exec(html);
  assert.ok(m, 'index.html 에서 #clearBtn 을 찾지 못했다');
  assert.equal(m[1], CLEAR_BTN_LABEL);
  // 링크까지 지운다는 사실이 라벨에 드러나야 한다(확인 문구 '정말요?' 만으로는 알 수 없다).
  assert.ok(CLEAR_BTN_LABEL.includes('링크'), '전체 초기화가 링크바까지 비운다는 안내가 사라졌다');
});

/** 안무표만 비우는 버튼도 같은 규약이다 — 라벨이 어긋나면 confirmOnce 가 엉뚱한 글자로 되돌린다. */
test('controls: #clearBoardBtn 의 마크업 글자와 CLEAR_BOARD_BTN_LABEL 이 같다', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const m = /<button id="clearBoardBtn"[^>]*>([^<]*)<\/button>/.exec(html);
  assert.ok(m, 'index.html 에서 #clearBoardBtn 을 찾지 못했다');
  assert.equal(m[1], CLEAR_BOARD_BTN_LABEL);
  // 두 버튼이 **다른 일**을 한다는 것이 라벨만으로 갈려야 한다.
  assert.notEqual(CLEAR_BOARD_BTN_LABEL, CLEAR_BTN_LABEL);
  assert.ok(!CLEAR_BOARD_BTN_LABEL.includes('링크'), '안무표만 비우기는 링크를 건드리지 않는다');
});

// ─────────────────────────────────────────────────────────────────────────────
// 배치 충돌 규칙 — place · moveGroup · copyGroup · resizeGroup 이 하나의 규칙을 쓴다
//
// 2026-09-07 에 RESIZE_POLICY 의 keepLane·overwriteSameLane 을 false 로 뒤집었다. 그 전까지
// 리사이즈만 원래 레인을 고수하고, 그 레인에서 겹친 그룹을 clearSegmentsArea 로 **통째로 지웠다**.
// 배치·이동·복사는 처음부터 findFreeLane 으로 빈 레인을 찾아 쌓았으므로, 같은 겹침이 조작 종류에
// 따라 다른 결과를 냈다 — 개발 원칙 D-2 위반이자 docs/deviations.md 의 "특히 걸리는 하나".
//
// 골든(resize-05/12/13)은 그 세 시나리오의 **결과**를 못박는다. 여기서 못박는 것은 그 결과를 낳는
// **성질**이다: 네 조작의 레인 결정이 같은가, 겹친 그룹의 세그먼트가 하나도 사라지지 않는가,
// 그리고 정책이 정말 데이터인가(플래그를 되돌리면 옛 동작이 그대로 재현되는가).
// ─────────────────────────────────────────────────────────────────────────────

/** 결정적 uid. 조작 하나마다 새로 만든다(호출 횟수가 조작마다 달라 공유하면 id 가 어긋난다). */
const conflictIds = () => counterEnv({ prefix: 'n' });

/** 8칸 × 4행. 메인은 intro 행(row 0)이 있고 루틴 보드는 없다 — 충돌 규칙은 그 차이와 무관해야 한다. */
const CONFLICT_MAIN = Object.freeze({ rows: 4, cols: 8, hasIntroRow: true });
const CONFLICT_ROUTINE = Object.freeze({ rows: 4, cols: 8, hasIntroRow: false });

/** 배치 리터럴 한 줄. groupId 를 name 으로도 쓴다(어느 그룹이 살아남았는지 이름만 봐도 알게). */
function seg(groupId, row, startIndex, length, subRow) {
  return { id: `${groupId}@${row}.${startIndex}`, groupId, name: groupId, category: 'step', row, startIndex, length, subRow };
}

/** 사람이 읽는 보드 형태. 정렬해 비교하므로 배열 순서에는 의존하지 않는다. */
function shapeOf(placements) {
  return placements
    .map(p => `${p.groupId} r${p.row} s${p.startIndex} len${p.length} lane${p.subRow}`)
    .sort();
}

/** 그룹의 레인. 세그먼트마다 레인이 다르면 그 자체가 결함이므로 여기서 먼저 걸러 낸다. */
function laneOfGroup(placements, groupId) {
  const segs = placements.filter(p => p.groupId === groupId);
  assert.ok(segs.length, `그룹 ${groupId} 가 보드에서 사라졌다`);
  const lanes = [...new Set(segs.map(p => p.subRow || 0))];
  assert.deepEqual(lanes, [lanes[0]], `그룹 ${groupId} 의 세그먼트가 서로 다른 레인에 흩어졌다(repack Phase2 가 통일해야 한다)`);
  return lanes[0];
}

/**
 * 네 정책 전부가 "겹친 그룹을 보존한다"고 선언한다.
 * keepLane/overwriteSameLane 가지는 resizeGroup 에만 있고 나머지 셋은 그 개념 자체가 없다 —
 * 그래서 셋은 키가 없는 것으로(!== true), 리사이즈는 **명시적 false** 로 검사한다.
 * 리사이즈에서 키가 사라지면 "누가 실수로 지웠나 / 일부러 되돌렸나"를 구분할 수 없으므로 존재도 함께 단언한다.
 */
/**
 * 겹쳐서 아래층으로 내려간 그룹이 **여러 행에 걸쳐 있을 때**, 위층을 지우면 그 그룹의 모든 행이
 * 함께 맨 위로 올라와야 한다. 2026-09-20 까지는 그러지 않았다 — repackLanes 가 인자로 받은 행만
 * 재배정하는데 Phase 2 가 그룹의 subRow 를 **maxSub 으로** 통일하는 바람에, 방금 내린 레인이
 * 다른 행의 낡은 값에 밀려 도로 올라갔다. 화면에서는 "하나밖에 없는데 행이 두 줄"로 보였고,
 * 더블클릭으로 지우려는 과녁이 그만큼 흔들렸다.
 */
test('boardOps: 겹침이 사라지면 여러 행에 걸친 그룹도 한 번에 맨 위층으로 올라온다', () => {
  const board = {
    rows: 8, cols: 8, hasIntroRow: true,
    placements: [
      seg('A', 2, 0, 4, 0),          // 위층: 2행에만 있다
      seg('B', 2, 2, 6, 1),          // 아래층: 2·3·4행에 걸친 한 그룹
      seg('B', 3, 0, 8, 1),
      seg('B', 4, 0, 8, 1)
    ]
  };
  const out = removeGroup(board, { groupId: 'A' });
  const lanes = out.placements.filter(p => p.groupId === 'B').map(p => p.subRow);
  assert.deepEqual(lanes, [0, 0, 0], 'B 가 세 행 모두에서 맨 위층으로 올라오지 않았다 — 행이 두 줄로 남는다');
  // 레인이 바뀐 행은 전부 다시 그려야 한다. 데이터만 고치면 화면은 옛 층에 남는다.
  assert.deepEqual([...out.renderRows].sort((a, b) => a - b), [2, 3, 4]);
});

test('boardOps: 네 조작의 정책이 모두 겹친 그룹을 보존한다(D-2)', () => {
  const policies = [['PLACE', PLACE_POLICY], ['MOVE', MOVE_POLICY], ['COPY', COPY_POLICY], ['RESIZE', RESIZE_POLICY]];
  for (const [name, policy] of policies) {
    assert.notEqual(policy.overwriteSameLane, true, `${name}_POLICY 가 겹친 그룹을 지운다 — 네 조작이 다시 갈라졌다`);
    assert.notEqual(policy.keepLane, true, `${name}_POLICY 가 레인을 고수한다 — 겹쳐도 아래로 내려가지 않는다`);
  }
  assert.equal(Object.hasOwn(RESIZE_POLICY, 'overwriteSameLane'), true,
    'RESIZE_POLICY 에서 overwriteSameLane 키가 사라졌다 — 옛 동작을 되살릴 가지가 없어졌다면 lanes.clearSegmentsArea 의 주석부터 고쳐라');
  assert.equal(Object.hasOwn(RESIZE_POLICY, 'keepLane'), true, 'RESIZE_POLICY 에서 keepLane 키가 사라졌다');
});

test('boardOps: 기존 블록을 움직이는 세 조작(이동·복사·늘이기)이 모두 층을 다시 채운다(D-2, RM-02)', () => {
  // 2026-09-23 결정 D-1 — 겹침이 사라지면 층은 곧바로 위로 당긴다. 복사만 이 스위치가 꺼져 있었는데(원본 그대로)
  // 골든은 하나도 깨지지 않았다 — 행동만 보는 시험은 빈 행에 복사하는 경우만 있어 차이를 못 봤다. 그래서 선언을 직접 읽는다.
  // ⚠ 목록에서 새로 놓기(PLACE_POLICY)는 아직 꺼져 있다 — RM-02 계획서 「갈리는 대목」, 따로 정한다.
  for (const [name, policy] of [['MOVE', MOVE_POLICY], ['COPY', COPY_POLICY], ['RESIZE', RESIZE_POLICY]]) {
    assert.equal(policy.repack, true, `${name}_POLICY 가 층을 다시 채우지 않는다 — 그 조작만 위층에 떠 있는 블록을 남긴다`);
  }
});

/**
 * 같은 보드·같은 겹침을 네 조작으로 만들면 **같은 레인**이 나온다.
 * 블로커 B 가 row1 [2..5] lane0 에 있고, 네 조작 모두 row1 [0..3] 을 차지하려 한다 — 2·3 에서 겹친다.
 * 답은 넷 다 lane1 이어야 하고, B 는 넷 다 lane0 에 그대로 있어야 한다.
 */
test('boardOps: 같은 겹침에서 네 조작이 같은 레인을 고르고 상대를 살려 둔다', () => {
  const blocker = () => seg('B', 1, 2, 4, 0);
  const donor = () => seg('S', 3, 0, 4, 0);   // 이동·복사의 원본. 겹침과 무관한 자리에 둔다.

  const results = {
    place: place(
      { ...CONFLICT_MAIN, placements: [blocker()] },
      { move: { name: 'S', category: 'step' }, startRow: 1, startIndex: 0, totalCount: 4 },
      conflictIds()
    ),
    move: moveGroup(
      { ...CONFLICT_MAIN, placements: [blocker(), donor()] },
      { groupId: 'S', targetRow: 1, targetStartIndex: 0 },
      conflictIds()
    ),
    copy: copyGroup(
      { ...CONFLICT_MAIN, placements: [blocker(), donor()] },
      { groupId: 'S', targetRow: 1, targetStartIndex: 0 },
      conflictIds()
    ),
    // 리사이즈는 목적지를 인자로 받지 않는다 — 같은 자리에서 2 → 4 로 늘리면 같은 [0..3] 을 덮는다.
    resize: resizeGroup(
      { ...CONFLICT_MAIN, placements: [blocker(), seg('S', 1, 0, 2, 0)] },
      { groupId: 'S', newCount: 4 },
      conflictIds()
    )
  };

  for (const [op, result] of Object.entries(results)) {
    const placed = result.placements.filter(p => p.row === 1 && p.startIndex === 0);
    assert.equal(placed.length, 1, `${op}: row1 [0..3] 에 놓인 세그먼트가 정확히 하나여야 한다`);
    assert.equal(placed[0].length, 4, `${op}: 길이가 4카운트가 아니다`);
    assert.equal(placed[0].subRow, 1, `${op}: 겹친 B 위에 쌓이지 않았다(lane1 이어야 한다)`);
    assert.equal(laneOfGroup(result.placements, 'B'), 0, `${op}: 블로커 B 가 밀려났거나 사라졌다`);
    assert.equal(result.placements.filter(p => p.groupId === 'B').length, 1, `${op}: 블로커 B 의 세그먼트가 지워졌다`);
  }
});

/**
 * ⚠ 이번 변경의 **핵심 증상**. clearSegmentsArea 는 겹친 세그먼트가 아니라 그 groupId 전체를 지웠다.
 * 그래서 여러 행에 걸친 그룹은 **한 칸만 겹쳐도 다른 행의 조각까지** 통째로 사라졌다.
 * T 는 row2 [7..7] + row3 [0..2] 두 조각짜리 그룹이고, S 를 3카운트로 늘리면 row2 의 7 한 칸만 겹친다.
 * row3 조각은 겹치는 것이 아무것도 없으므로 손대면 안 된다.
 */
test('boardOps: 리사이즈로 한 칸만 겹쳐도 상대 그룹의 다른 행 조각이 살아남는다', () => {
  const board = {
    ...CONFLICT_MAIN,
    placements: [seg('T', 2, 7, 1, 0), seg('T', 3, 0, 3, 0), seg('S', 2, 5, 1, 0)]
  };
  const result = resizeGroup(board, { groupId: 'S', newCount: 3 }, conflictIds());

  assert.deepEqual(shapeOf(result.placements), [
    'S r2 s5 len3 lane1',   // 늘린 쪽이 아래층으로 내려간다
    'T r2 s7 len1 lane0',   // 겹친 조각도 그대로
    'T r3 s0 len3 lane0'    // ⚠ 겹치지도 않은 조각 — 옛 동작에서 여기가 사라졌다
  ]);
  assert.equal(result.placements.length, 3, '세그먼트 개수가 3이 아니다 — 무언가 지워졌거나 늘어났다');
  // 아무것도 지우지 않았으니 row3 은 다시 그릴 이유가 없다. 옛 동작은 T 를 지우느라 [2,3] 을 그렸다.
  assert.deepEqual(result.renderRows, [2], 'renderRows 에 손대지 않은 행이 섞였다');
});

/**
 * 왼쪽 가장자리 트리밍(RM-12, 2026-11-03). newCount 는 **끝 칸에서 거꾸로 센** 새 길이다.
 * 끝 칸 고정 · 겹치면 쌓기(늘이기와 같은 RESIZE_POLICY — D-2) · 보드 앞 끝에서 자르기 · 여러 행 그룹의 시작 행 바뀜을 못박는다.
 */
test('boardOps: 시작점 트리밍은 끝 칸을 고정하고 시작·길이를 함께 바꾸며, 겹치면 아래층으로 쌓는다', () => {
  const S = () => seg('S', 1, 4, 2, 0);                                   // r1 [4..5]
  // (1) 앞으로 당기면 시작이 당겨지고 끝(5)은 그대로 · 뒤로 밀면 짧아진다
  assert.deepEqual(shapeOf(trimGroupStart({ ...CONFLICT_MAIN, placements: [S()] }, { groupId: 'S', newCount: 4 }, conflictIds()).placements),
    ['S r1 s2 len4 lane0']);
  assert.deepEqual(shapeOf(trimGroupStart({ ...CONFLICT_MAIN, placements: [S()] }, { groupId: 'S', newCount: 1 }, conflictIds()).placements),
    ['S r1 s5 len1 lane0']);
  // (2) 당긴 자리에 B 가 있으면 B 를 지우지 않고 S 가 아래층으로 내려간다
  const stacked = trimGroupStart({ ...CONFLICT_MAIN, placements: [seg('B', 1, 0, 3, 0), S()] }, { groupId: 'S', newCount: 5 }, conflictIds());
  assert.deepEqual(shapeOf(stacked.placements), ['B r1 s0 len3 lane0', 'S r1 s1 len5 lane1']);
  // (3) 보드 앞 끝에서 자른다 — 메인은 인트로 행(0)의 첫 칸, 루틴 보드는 1행의 첫 칸
  const head = (board) => trimGroupStart({ ...board, placements: [seg('S', 1, 1, 2, 0)] }, { groupId: 'S', newCount: 99 }, conflictIds()).placements;
  assert.deepEqual(shapeOf(head(CONFLICT_MAIN)), ['S r0 s0 len8 lane0', 'S r1 s0 len3 lane0']);
  assert.deepEqual(shapeOf(head(CONFLICT_ROUTINE)), ['S r1 s0 len3 lane0']);
  // (4) 여러 행 그룹 — r2 [6..7] + r3 [0..2] 를 끝에서 2칸으로 줄이면 시작 행이 3 으로 바뀌고 r2 조각은 사라진다
  const multi = trimGroupStart({ ...CONFLICT_MAIN, placements: [seg('M', 2, 6, 2, 0), seg('M', 3, 0, 3, 0)] }, { groupId: 'M', newCount: 2 }, conflictIds());
  assert.deepEqual(shapeOf(multi.placements), ['M r3 s1 len2 lane0']);
  assert.deepEqual([...multi.renderRows].sort(), [2, 3], '사라진 조각의 행도 다시 그린다');
  // (5) 없는 그룹 · 1 보다 작은 길이는 아무것도 바꾸지 않는다
  for (const newCount of [0, -1, NaN]) {
    const r = trimGroupStart({ ...CONFLICT_MAIN, placements: [S()] }, { groupId: 'S', newCount }, conflictIds());
    assert.deepEqual(shapeOf(r.placements), ['S r1 s4 len2 lane0']);
  }
  assert.deepEqual(shapeOf(trimGroupStart({ ...CONFLICT_MAIN, placements: [S()] }, { groupId: 'X', newCount: 3 }, conflictIds()).placements),
    ['S r1 s4 len2 lane0']);
});

/**
 * 리사이즈한 쪽만 내려간다. 겹치지 않으면 레인이 그대로다.
 * ⚠ "그대로"는 **충돌 규칙**의 이야기다. RESIZE_POLICY.repack:true 가 뒤따르므로,
 *   혼자 lane2 에 떠 있던 그룹은 겹침과 무관하게 lane0 으로 당겨진다(레인 번호 정규화). 그것도 함께 못박는다.
 */
test('boardOps: 리사이즈는 겹칠 때만 아래층으로 내려간다', () => {
  // (1) 같은 행·같은 레인이지만 겹치지 않는다 → lane0 유지
  const apart = resizeGroup(
    { ...CONFLICT_MAIN, placements: [seg('X', 1, 6, 2, 0), seg('S', 1, 0, 2, 0)] },
    { groupId: 'S', newCount: 4 },   // [0..3] 은 X[6..7] 과 겹치지 않는다
    conflictIds()
  );
  assert.deepEqual(shapeOf(apart.placements), ['S r1 s0 len4 lane0', 'X r1 s6 len2 lane0']);

  // (2) 한 칸이라도 닿으면 내려간다
  const touching = resizeGroup(
    { ...CONFLICT_MAIN, placements: [seg('X', 1, 6, 2, 0), seg('S', 1, 0, 2, 0)] },
    { groupId: 'S', newCount: 7 },   // [0..6] — X 의 6 한 칸과 닿는다
    conflictIds()
  );
  assert.deepEqual(shapeOf(touching.placements), ['S r1 s0 len7 lane1', 'X r1 s6 len2 lane0']);

  // (3) 겹치는 것이 없어도 repack 이 레인 번호를 0부터 다시 매긴다 — 충돌 규칙이 아니라 repack 의 일이다
  const alone = resizeGroup(
    { ...CONFLICT_MAIN, placements: [seg('S', 1, 0, 2, 2)] },
    { groupId: 'S', newCount: 4 },
    conflictIds()
  );
  assert.deepEqual(shapeOf(alone.placements), ['S r1 s0 len4 lane0'], 'repack 이 빈 레인 0·1 을 남겨 뒀다');
});

/**
 * 축소는 아무도 지우지 않는다 — 옛 정책으로 돌려도 결과가 **글자 단위로 같다**.
 * (축소는 덮는 칸이 줄기만 하므로 새 충돌을 만들 수 없다. 지우던 것은 언제나 확대 쪽 이야기였다.)
 * T 는 row1 [6..7] + row2 [0..5] 두 조각이고 X 가 row2 [0..3] lane1 에 있다.
 * T 를 2카운트로 줄이면 row2 조각이 사라지고, 비게 된 lane0 으로 X 가 당겨 올라간다.
 */
test('boardOps: 축소는 아무도 지우지 않는다(옛 정책과 결과가 같다)', () => {
  const board = () => ({
    ...CONFLICT_MAIN,
    placements: [seg('T', 1, 6, 2, 0), seg('T', 2, 0, 6, 0), seg('X', 2, 0, 4, 1)]
  });
  const expected = [
    'T r1 s6 len2 lane0',
    'X r2 s0 len4 lane0'   // repack 이 빈 lane0 으로 끌어올린다
  ];
  const now = resizeGroup(board(), { groupId: 'T', newCount: 2 }, conflictIds());
  assert.deepEqual(shapeOf(now.placements), expected);
  assert.equal(now.placements.filter(p => p.groupId === 'X').length, 1, '축소가 남의 그룹을 지웠다');

  const legacy = resizeGroup(board(), { groupId: 'T', newCount: 2 }, conflictIds(), { overwriteSameLane: true, keepLane: true });
  assert.deepEqual(shapeOf(legacy.placements), expected, '축소 경로가 정책에 따라 갈라졌다 — 축소는 원래 두 정책이 같아야 한다');
});

/**
 * 정책은 **데이터**다. 두 플래그를 옛 값으로 덮어쓰면 삭제 동작이 그대로 재현된다.
 * 위 "한 칸만 겹쳐도 살아남는다" 와 같은 보드를 쓴다 — 같은 입력에서 정책만으로 결과가 갈린다는 것이 요점이다.
 * 이 테스트가 깨졌다면 resizeGroup 본문에서 가지 하나가 사라진 것이고,
 * 그러면 boardOps.RESIZE_POLICY · lanes.clearSegmentsArea 의 주석과 골든 meta.intentionalChanges 가 거짓이 된다.
 */
test('boardOps: RESIZE_POLICY 를 옛 값으로 덮어쓰면 삭제 동작이 재현된다', () => {
  const board = {
    ...CONFLICT_MAIN,
    placements: [seg('T', 2, 7, 1, 0), seg('T', 3, 0, 3, 0), seg('S', 2, 5, 1, 0)]
  };
  const legacy = resizeGroup(board, { groupId: 'S', newCount: 3 }, conflictIds(), { overwriteSameLane: true, keepLane: true });

  assert.deepEqual(shapeOf(legacy.placements), ['S r2 s5 len3 lane0'],
    '옛 동작이 재현되지 않았다 — 그룹 통째 삭제 + 원래 레인 고수여야 한다');
  assert.equal(legacy.placements.filter(p => p.groupId === 'T').length, 0, 'T 가 남아 있다면 옛 삭제 경로가 죽은 것이다');
  // 겹치지도 않은 row3 까지 다시 그리게 되는 것이 옛 동작의 흔적이다(그 행의 조각이 사라졌으므로).
  assert.deepEqual(legacy.renderRows, [2, 3]);

  // 기본값과 정말로 다른가 — 같다면 위 단언들이 우연히 맞은 것이다.
  const now = resizeGroup(board, { groupId: 'S', newCount: 3 }, conflictIds());
  assert.notDeepEqual(shapeOf(now.placements), shapeOf(legacy.placements), '기본 정책과 옛 정책의 결과가 같아졌다');
});

/**
 * 루틴 보드(hasIntroRow:false)도 같은 규칙이다. 골든 resize-12 와 같은 배치를 도메인에서 직접 돌린다.
 * 스텝을 10카운트로 늘리면 row2 [2..7] + row3 [0..3] 두 조각이 되고 row3 조각이 턴과 정면으로 겹친다.
 * ⚠ 겹치지 않는 row2 조각까지 lane1 로 내려간다 — findFreeLane 이 그룹의 세그먼트를 **함께** 보기 때문이고,
 *   이동·복사가 이미 쓰는 규칙과 같다. 그룹의 레인은 조각마다 달라질 수 없다.
 */
test('boardOps: 루틴 보드에서도 겹치면 그룹 전체가 한 레인 아래로 내려간다', () => {
  const board = {
    ...CONFLICT_ROUTINE,
    placements: [seg('STEP', 2, 2, 2, 0), seg('TURN', 3, 0, 4, 0)]
  };
  const result = resizeGroup(board, { groupId: 'STEP', newCount: 10 }, conflictIds());

  assert.deepEqual(shapeOf(result.placements), [
    'STEP r2 s2 len6 lane1',
    'STEP r3 s0 len4 lane1',
    'TURN r3 s0 len4 lane0'
  ]);
  assert.equal(laneOfGroup(result.placements, 'STEP'), 1, '두 행에 걸친 그룹의 레인이 조각마다 달라졌다');
  assert.equal(laneOfGroup(result.placements, 'TURN'), 0, '겹친 턴이 지워졌거나 밀려났다');
});

// ─────────────────────────────────────────────────────────────────────────────
// 영상 패널 (2026-09) — adapters/media · usecases/videoCommands · media 저장 블록
//
// 골든이 한 줄도 못 덮는다(원본 index.html 에 대응물이 없다). 여기서 지키는 것은 넷이다.
//   ① YouTube 어댑터가 MediaPlayer 계약을 실제로 만족하는가 — DOM 없이도 검사된다
//   ② pickPlayer 가 URL 하나로 어댑터를 고르는가(못 알아보면 널 재생기, 오류가 아니다)
//   ③ 두 점 앵커·탭 템포가 store 를 어떻게 바꾸는가, 그리고 **재생 위치가 들어가지 않는가**
//   ④ media 가 없는 옛 파일이 지금과 똑같이 열리고, 빈 media 가 저장 바이트를 늘리지 않는가
// ─────────────────────────────────────────────────────────────────────────────

/**
 * YT IFrame API 의 최소 스텁. **onReady 를 생성자 안에서 동기로** 부른다 —
 * 실제 YT 는 비동기로 부르지만, 어댑터가 두 순서를 모두 견디는지 확인하는 편이 더 강한 검사다
 * (어댑터는 `ev.target` 으로 플레이어를 붙잡는다).
 */
function fakeYT() {
  const made = [];
  function Player(container, cfg) {
    const self = this;
    made.push(self);
    self.container = container;
    self.cfg = cfg;
    self.sec = Number(cfg.playerVars && cfg.playerVars.start) || 0;
    self.rate = 1;
    self.destroyed = false;
    self.muted = false;
    self.cued = null;
    self.getCurrentTime = () => self.sec;
    self.getDuration = () => 120;
    self.getPlaybackRate = () => self.rate;
    self.setPlaybackRate = (r) => { self.rate = r; };
    self.playVideo = () => cfg.events.onStateChange({ data: 1, target: self });
    self.pauseVideo = () => cfg.events.onStateChange({ data: 2, target: self });
    // ⚠ 일부러 요청보다 0.4초 앞에 착지한다 — YT 의 키프레임 스냅을 흉내낸 것이고,
    //   그 오차가 capabilities.seekToleranceSec(0.5) 안이라는 것이 계약이다.
    self.seekTo = (sec) => { self.sec = Math.max(0, sec - 0.4); };
    self.cueVideoById = (arg) => { self.cued = arg; self.sec = arg.startSeconds || 0; };
    self.mute = () => { self.muted = true; };
    self.unMute = () => { self.muted = false; };
    self.destroy = () => { self.destroyed = true; };
    cfg.events.onReady({ target: self });
  }
  return { YT: { Player }, made };
}

/** container 스텁. destroy 가 "컨테이너를 비운 채 남긴다"를 검사하려면 innerHTML 이 필요하다. */
const fakeContainer = () => ({ innerHTML: '<p>자리표시</p>' });

/** 어댑터가 API 스크립트를 실제로 받아왔다고 치는 주입점. 네트워크를 한 번도 타지 않는다. */
function stubbedPlayer(extra = {}) {
  const yt = fakeYT();
  const container = fakeContainer();
  const player = createYouTubePlayer({
    container,
    win: { location: { origin: 'http://localhost:8000' } },
    doc: {},
    loadApi: () => Promise.resolve({ ok: true, YT: yt.YT }),
    playConfirmMs: 20,
    sampleIntervalMs: 10,
    ...extra
  });
  return { player, yt, container };
}

test('youtubePlayer: 생성만으로 MediaPlayer 계약을 만족한다(DOM 도 네트워크도 없이)', () => {
  // 인자 하나 없이 node 에서 만들어도 던지지 않아야 한다 — 계약 검사가 곧 이 어댑터의 자기검증이다.
  const bare = createYouTubePlayer();
  assert.equal(assertMediaPlayer(bare, 'youtubePlayer'), bare);
  assert.ok(isMediaPlayer(bare));
  assert.equal(bare.kind, 'youtube');
  for (const key of MEDIA_PLAYER_MEMBERS) assert.ok(bare[key] != null, `${key} 가 없다`);

  // capabilities 는 불변이고 seekToleranceSec 은 옵셔널이 아니다(YT 는 키프레임에 스냅한다).
  assert.equal(Object.isFrozen(bare.capabilities), true);
  assert.equal(bare.capabilities.seekToleranceSec, 0.5);
  assert.equal(bare.capabilities.needsUserGesture, true);
  assert.equal(bare.capabilities.canSeek, true);
  assert.ok(Array.isArray(YT_CAPABILITIES.rates) && YT_CAPABILITIES.rates.includes(1));

  // 소스가 없을 때의 상태는 오류가 아니라 정상이다.
  assert.deepEqual(bare.getState(), { load: 'idle', play: 'unstarted', error: null });
  assert.equal(bare.getDuration(), null, '0 을 돌려주면 "0초짜리"라는 거짓말이 된다');
  assert.equal(bare.getTimeSample(), null);
  bare.destroy();
  bare.destroy();   // 멱등
});

test('youtubePlayer: API 로드 실패는 던지지 않고 {load:"error"} 로 드러난다', async () => {
  const player = createYouTubePlayer({
    container: fakeContainer(),
    win: {}, doc: {},
    loadApi: () => Promise.resolve({ ok: false, code: 'network', message: 'blocked' })
  });
  await player.load({ kind: 'youtube', videoId: 'abc' });   // reject 하지 않는다
  const state = player.getState();
  assert.equal(state.load, 'error');
  assert.equal(state.error.code, 'network', '뷰는 이 코드를 보고 한국어 문구를 고른다');

  // 오류 상태에서도 play 는 던지지 않고 결과 문자열을 준다.
  assert.equal(await player.play(), 'error');
  player.destroy();
});

test('youtubePlayer: 준비되면 재생·탐색이 되고 seek 은 실제 착지 시각을 돌려준다', async () => {
  // ⚠ 아래 테스트들이 destroy 를 반드시 부르는 이유: 재생 중이면 폴링 인터벌이 돌고 있어서
  //   그걸 안 걷으면 node 의 테스트 러너가 종료되지 않는다.
  const { player, yt, container } = stubbedPlayer();
  await player.load({ kind: 'youtube', videoId: 'abc', startSec: 5 });

  assert.equal(player.getState().load, 'ready');
  assert.equal(player.getDuration(), 120);
  assert.equal(yt.made.length, 1);
  assert.equal(yt.made[0].cfg.playerVars.enablejsapi, 1);
  assert.equal(yt.made[0].cfg.playerVars.origin, 'http://localhost:8000');

  assert.equal(await player.play(), 'started');
  assert.equal(player.getState().play, 'playing');

  // ★ 요청 30 → 착지 29.6. "요청 ≠ 결과"를 타입으로 인정하는 자리이며, 오차가 허용치 안이다.
  const landed = await player.seek(30);
  assert.equal(landed, 29.6);
  assert.ok(Math.abs(landed - 30) <= player.capabilities.seekToleranceSec);

  // seek 직후 표본이 갱신되어 있어야 한다(계약 3보장 중 하나).
  assert.equal(player.getTimeSample().sec, 29.6);
  assert.equal(player.getTimeSample().playing, true);

  player.pause();
  assert.equal(player.getState().play, 'paused');

  player.setRate(1.5);
  assert.equal(yt.made[0].rate, 1.5);
  player.setMuted(true);
  assert.equal(yt.made[0].muted, true);

  player.destroy();
  assert.equal(yt.made[0].destroyed, true, 'destroy 가 iframe 을 안 걷었다');
  assert.equal(container.innerHTML, '', 'destroy 는 컨테이너를 비운 채로 남긴다');
  player.destroy();   // 멱등
});

test('youtubePlayer: onTime 은 구독 즉시 1회 보내고 해제하면 끊긴다', async () => {
  const { player } = stubbedPlayer();
  await player.load({ kind: 'youtube', videoId: 'abc' });

  const seen = [];
  const off = player.onTime(s => seen.push(s));
  assert.equal(seen.length, 1, '구독 즉시 1회 보장이 깨졌다');
  assert.ok(Number.isFinite(seen[0].atMs) && Number.isFinite(seen[0].sec));

  await player.seek(10);
  assert.equal(seen.length, 2, 'seek 직후 1회 보장이 깨졌다');

  off();
  await player.seek(20);
  assert.equal(seen.length, 2, '해제한 구독자에게 계속 보냈다');
  player.destroy();
});

test('youtubePlayer: 같은 kind 의 소스 교체는 iframe 을 다시 만들지 않는다', async () => {
  const { player, yt } = stubbedPlayer();
  await player.load({ kind: 'youtube', videoId: 'abc' });
  await player.load({ kind: 'youtube', videoId: 'def', startSec: 12 });

  assert.equal(yt.made.length, 1, 'iframe 을 다시 만들면 재생이 눈에 띄게 끊긴다');
  assert.deepEqual(yt.made[0].cued, { videoId: 'def', startSeconds: 12 });
  assert.equal(player.getState().load, 'ready');

  // 소스를 비우는 것은 오류가 아니라 정상 경로다.
  await player.load(null);
  assert.deepEqual(player.getState(), { load: 'idle', play: 'unstarted', error: null });
  player.destroy();
});

test('youtubePlayer: 준비 전 play/seek 은 던지지 않고 마지막 의도 1개만 큐잉된다', async () => {
  // ⚠ API 로드를 **손으로 열어야** 하는 게이트로 막는다. 즉시 resolve 하는 스텁을 쓰면 첫 await 에서
  //   로딩이 끝나 버려 "준비 전"이라는 상황 자체가 만들어지지 않는다(그러면 이 테스트는 아무것도 안 지킨다).
  const yt = fakeYT();
  let openGate;
  const gate = new Promise((resolve) => { openGate = resolve; });
  const player = createYouTubePlayer({
    container: fakeContainer(),
    win: { location: { origin: 'http://localhost:8000' } },
    doc: {},
    loadApi: () => gate.then(() => ({ ok: true, YT: yt.YT })),
    playConfirmMs: 20,
    sampleIntervalMs: 10
  });
  try {
    assert.equal(await player.play(), 'no-source', '소스가 없는 것과 준비가 안 된 것은 다른 말이다');

    // 로딩이 끝나기 전에 seek → play 순서로 눌렀다면, 이뤄지는 것은 **마지막 하나**다.
    const loading = player.load({ kind: 'youtube', videoId: 'abc' });
    assert.equal(player.getState().load, 'loading');
    assert.equal(await player.seek(50), 50, '준비 전 seek 은 요청값을 그대로 돌려준다(던지지 않는다)');
    assert.equal(await player.play(), 'not-ready');

    openGate();
    await loading;
    assert.equal(player.getState().play, 'playing', '큐잉된 마지막 의도(play)가 적용되지 않았다');
    assert.equal(yt.made[0].sec, 0, 'seek 은 마지막 의도가 아니므로 적용되면 안 된다');
  } finally {
    // ⚠ finally 로 감싼다. 단언이 실패한 채 destroy 를 건너뛰면 폴링 인터벌이 살아남아
    //   테스트 러너가 영영 끝나지 않는다(실패가 "느린 테스트"로 둔갑한다).
    player.destroy();
  }
});

test('pickPlayer: URL 을 알아보면 YouTube, 못 알아보면 널 재생기다', () => {
  assert.deepEqual(mediaSourceFromUrl('https://youtu.be/dQw4w9WgXcQ'), { kind: 'youtube', videoId: 'dQw4w9WgXcQ' });
  assert.deepEqual(mediaSourceFromUrl('https://www.youtube.com/watch?v=abc123&t=1m30s'),
    { kind: 'youtube', videoId: 'abc123', startSec: 90 });
  // startSec 0 은 키를 만들지 않는다(비교·저장이 단순해진다).
  assert.deepEqual(Object.keys(mediaSourceFromUrl('https://www.youtube.com/watch?v=abc123')), ['kind', 'videoId']);

  for (const bad of [null, undefined, '', '   ', '그냥 글자', 'https://example.com/a.mp4', 'https://vimeo.com/1']) {
    assert.equal(mediaSourceFromUrl(bad), null, `${bad} 를 소스로 인정했다`);
    assert.equal(pickPlayerKind(bad), 'null');
  }
  assert.equal(pickPlayerKind('https://youtu.be/abc'), 'youtube');

  // 못 알아본 URL 이어도 **완전한 MediaPlayer** 가 나온다 — 호출부에 `player?.` 가 생기지 않는다.
  const nullish = pickPlayer('그냥 글자');
  assert.equal(nullish.kind, 'null');
  assert.ok(isMediaPlayer(nullish));
  const yt = pickPlayer('https://youtu.be/abc');
  assert.equal(yt.kind, 'youtube');
  yt.destroy();
});

// ── videoCommands ───────────────────────────────────────────────────────────

test('videoCommands: 패널 상태는 휘발성이고 media 를 건드리지 않는다', () => {
  const store = createStore();
  assert.deepEqual(VideoCmd.panelState(store).open, false, '켜야 보이는 기능이므로 기본은 닫힘이다');

  assert.deepEqual(VideoCmd.togglePanel(store), { video: true });
  assert.equal(VideoCmd.panelState(store).open, true);
  assert.deepEqual(VideoCmd.openPanel(store), NONE, '값이 안 바뀌면 헛렌더를 만들지 않는다');
  assert.deepEqual(VideoCmd.setCollapsed(store), { video: true });
  assert.equal(VideoCmd.panelState(store).collapsed, true);
  assert.deepEqual(VideoCmd.setFollow(store, { follow: false }), { video: true });
  assert.equal(VideoCmd.panelState(store).follow, false);

  // 화면 상태를 아무리 만져도 안무(media)는 그대로다 = undo 스택에 아무 일도 없다.
  assert.deepEqual(store.get().media, DEFAULT_MEDIA);
  assertDirty(VideoCmd.closePanel(store));
});

test('videoCommands: 재생 위치·재생 상태는 store 어디에도 없다', () => {
  const store = createStore();
  VideoCmd.openPanel(store);
  const text = JSON.stringify({ media: store.get().media, video: store.get().session.video });
  for (const banned of ['currentSec', 'playing', 'playhead', 'currentTime']) {
    assert.ok(!text.includes(banned), `${banned} 가 store 에 들어왔다 — 초당 60회 재렌더가 된다`);
  }
  // In/Out·loop(2026-09-10)도 화면 상태다 — 시각이 아니라 "찍어 둔 지점"이고 확정 전 값이라 여기 산다.
  // captureSec(2026-09-12, 받아 적기)도 같은 성격이다 — 끝을 찍는 순간 블록이 되고 그때부터 안무다.
  // floating·float*(2026-09-13, 큰 창으로 띄우기)는 **창의 자리와 폭**이지 재생 위치가 아니다.
  // practice·rate·mirror·clicks(2026-10-01, 마디 반복 연습기 RM-22)는 연습 손잡이다 — 반복 구간도 초가 아니라 카운트다.
  assert.deepEqual(Object.keys(store.get().session.video).sort(),
    ['captureSec', 'clicks', 'collapsed', 'floatW', 'floatX', 'floatY', 'floating',
     'follow', 'inSec', 'loop', 'mirror', 'open', 'outSec', 'practice', 'rate', 'taps', 'tempoPoints']);
});

test('videoCommands: 두 점을 찍으면 bpm 과 앵커가 동시에 정해진다', () => {
  const store = createStore();
  // "여기가 8x1 의 1"(선형 0, 2초) — 아직 확정이 아니므로 히스토리 커밋 신호가 없다.
  const first = VideoCmd.markTempoPoint(store, { count: 0, sec: 2 });
  assert.deepEqual(first, { video: true });
  assert.equal(first.committed, undefined);
  assert.equal(VideoCmd.isTempoReady(store), false, '한 점만으로는 변환하면 안 된다');

  // "여기가 8x5 의 1"(선형 32, 12초) → 32카운트 / 10초 = 192bpm
  const second = VideoCmd.markTempoPoint(store, { count: 32, sec: 12 });
  assert.equal(second.committed, true, '확정 신호가 없으면 호출부가 히스토리를 커밋할 자리를 모른다');
  assert.equal(VideoCmd.isTempoReady(store), true);

  const tempo = VideoCmd.mediaState(store).tempo;
  assert.equal(tempo.bpm, 192);
  assert.equal(tempo.anchorSec, 2, '앞선 점이 앵커가 된다');
  assert.equal(tempo.anchorCount, 0);
  assert.deepEqual(VideoCmd.panelState(store).tempoPoints, [], '확정 뒤에는 찍던 점이 남지 않는다');

  // 카운트 0 은 2초, 카운트 32 는 12초 — 찍은 두 점을 그대로 되돌려준다.
  assert.equal(countToTime(0, tempo), 2);
  assert.ok(Math.abs(countToTime(32, tempo) - 12) < 1e-9);
});

test('videoCommands: 뒤집힌 두 점은 거부하고 마지막 점부터 다시 센다', () => {
  const store = createStore();
  VideoCmd.markTempoPoint(store, { count: 32, sec: 12 });
  const bad = VideoCmd.markTempoPoint(store, { count: 0, sec: 2 });   // 순서가 뒤집혔다
  assert.equal(bad.committed, undefined);
  assert.equal(VideoCmd.isTempoReady(store), false, '뒤집힌 두 점으로 음수 bpm 이 만들어졌다');
  assert.deepEqual(VideoCmd.panelState(store).tempoPoints, [{ count: 0, sec: 2 }],
    '실수로 뒤쪽을 먼저 찍었을 때 마지막 점에서 다시 셀 수 있어야 한다');

  // 이어서 뒤쪽 점을 찍으면 정상 확정된다.
  assert.equal(VideoCmd.markTempoPoint(store, { count: 16, sec: 7 }).committed, true);
  assert.equal(VideoCmd.mediaState(store).tempo.bpm, 192);

  // 취소는 찍던 점만 버린다.
  VideoCmd.markTempoPoint(store, { count: 0, sec: 0 });
  assert.deepEqual(VideoCmd.clearTempoPoints(store), { video: true });
  assert.deepEqual(VideoCmd.clearTempoPoints(store), NONE);
});

test('videoCommands: 탭 템포는 확정할 때만 media 에 쓰고 간격이 벌어지면 새로 센다', () => {
  const store = createStore();
  assert.deepEqual(VideoCmd.commitTaps(store), NONE, '탭 2개 미만은 아무 일도 하지 않는다');

  for (const at of [10, 10.5, 11, 11.5]) VideoCmd.tapTempo(store, { atSec: at });
  assert.equal(VideoCmd.mediaState(store).tempo.bpm, 0, '두드리는 동안 media 가 바뀌면 undo 가 쌓인다');

  const done = VideoCmd.commitTaps(store);
  assert.equal(done.committed, true);
  assert.equal(VideoCmd.mediaState(store).tempo.bpm, 120, '평균 간격 0.5초 = 120bpm');
  assert.deepEqual(VideoCmd.panelState(store).taps, []);

  // TAP_RESET_SEC 보다 벌어지면 앞의 탭을 버린다(딴짓하다 돌아와 다시 두드린 경우).
  VideoCmd.tapTempo(store, { atSec: 100 });
  VideoCmd.tapTempo(store, { atSec: 100 + VideoCmd.TAP_RESET_SEC + 1 });
  assert.deepEqual(VideoCmd.panelState(store).taps, [100 + VideoCmd.TAP_RESET_SEC + 1]);
  assert.deepEqual(VideoCmd.clearTaps(store), { video: true });

  // 앵커는 탭이 건드리지 않는다 — 탭은 "얼마나 빠른가"만 답한다.
  assert.equal(VideoCmd.mediaState(store).tempo.anchorSec, 0);
});

test('videoCommands: 소스는 링크바 URL 그대로이고 템포를 건드리지 않는다', () => {
  const store = createStore();
  VideoCmd.markTempoPoint(store, { count: 0, sec: 2 });
  VideoCmd.markTempoPoint(store, { count: 32, sec: 12 });

  assert.deepEqual(VideoCmd.setSource(store, { url: '  https://youtu.be/abc  ' }), { video: true });
  assert.deepEqual(VideoCmd.mediaState(store).source, { kind: 'youtube', url: 'https://youtu.be/abc' });
  assert.equal(VideoCmd.mediaState(store).tempo.bpm, 192, '소스만 바꿨는데 애써 찍은 템포가 날아갔다');
  assert.deepEqual(VideoCmd.setSource(store, { url: 'https://youtu.be/abc' }), NONE);

  // 빈 URL 은 "소스 없음"이지 오류가 아니다.
  assert.deepEqual(VideoCmd.setSource(store, { url: '' }), { video: true });
  assert.equal(VideoCmd.mediaState(store).source, null);

  // 재앵커는 bpm 을 그대로 두고 앵커만 옮긴다.
  VideoCmd.reanchorTo(store, { count: 64, sec: 25 });
  assert.equal(VideoCmd.mediaState(store).tempo.bpm, 192);
  assert.equal(VideoCmd.mediaState(store).tempo.anchorCount, 64);
  assert.deepEqual(VideoCmd.reanchorTo(store, { count: NaN, sec: 1 }), NONE);
});


// ─────────────────────────────────────────────────────────────────────────────
// 로컬 영상 파일(2026-09-09) — <video> 어댑터가 계약을 채우는지, 파일 소스가 이름만 남기는지
// ─────────────────────────────────────────────────────────────────────────────

/**
 * <video> 의 최소 스텁. 이벤트를 **동기로** 쏜다(실제는 비동기) — 어댑터가 두 순서를 다 견뎌야 한다.
 * `load()` 를 부르면 loadedmetadata 가, src 가 'bad' 로 끝나면 error 가 온다.
 */
function fakeVideoDoc() {
  const made = [];
  function createElement(tag) {
    const listeners = new Map();
    const el = {
      tag, src: '', currentTime: 0, duration: 90, playbackRate: 1, muted: false, paused: true, ended: false,
      error: null, controls: false, playsInline: false, preload: '',
      addEventListener(type, fn) { listeners.set(type, fn); },
      removeEventListener(type) { listeners.delete(type); },
      removeAttribute(name) { if (name === 'src') el.src = ''; },
      emit(type) { const fn = listeners.get(type); if (fn) fn({ type, target: el }); },
      load() {
        if (!el.src) return;
        if (el.src.endsWith('bad')) { el.error = { code: 4, message: 'no supported source' }; el.emit('error'); }
        else el.emit('loadedmetadata');
      },
      play() { el.paused = false; el.emit('play'); return el.blockPlay ? Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' })) : Promise.resolve(); },
      pause() { el.paused = true; el.emit('pause'); }
    };
    made.push(el);
    return el;
  }
  return { doc: { createElement }, made };
}

/** container 스텁. appendChild 로 들어온 것을 기억하고 innerHTML='' 로 비운다. */
function fakeVideoContainer() {
  const c = { children: [], innerHTML: '<p>자리표시</p>', appendChild(el) { c.children.push(el); } };
  return c;
}

function stubbedFilePlayer(extra = {}) {
  const env = fakeVideoDoc();
  const container = fakeVideoContainer();
  const player = createFilePlayer({ container, doc: env.doc, sampleIntervalMs: 10, ...extra });
  return { player, env, container };
}

test('filePlayer: 생성만으로 MediaPlayer 계약을 만족한다(DOM 없이)', () => {
  const bare = createFilePlayer();
  assert.equal(assertMediaPlayer(bare, 'filePlayer'), bare);
  assert.ok(isMediaPlayer(bare));
  assert.equal(bare.kind, 'file');
  for (const key of MEDIA_PLAYER_MEMBERS) assert.ok(bare[key] != null, `${key} 가 없다`);
  assert.equal(Object.isFrozen(bare.capabilities), true);
  // <video> 는 키프레임 스냅이 없다 — YouTube(0.5)보다 10배 정확하고, 180bpm 의 1카운트(0.333s) 안에 든다.
  assert.equal(bare.capabilities.seekToleranceSec, 0.05);
  assert.ok(FILE_CAPABILITIES.seekToleranceSec < YT_CAPABILITIES.seekToleranceSec);
  assert.equal(bare.capabilities.needsUserGesture, true);
  assert.deepEqual(bare.getState(), { load: 'idle', play: 'unstarted', error: null });
  assert.equal(bare.getDuration(), null);
  assert.equal(bare.getTimeSample(), null);
  bare.destroy();
  bare.destroy();   // 멱등
});

test('filePlayer: 소스 없이 만든 재생기는 컨테이너 없이 load 하면 오류 상태다(던지지 않는다)', async () => {
  const player = createFilePlayer({ doc: fakeVideoDoc().doc });
  await player.load({ kind: 'file', url: 'blob:x' });
  assert.equal(player.getState().load, 'error');
  assert.equal(player.getState().error.code, 'unsupported');
  assert.equal(await player.play(), 'error');
  // 유튜브 소스를 파일 재생기에 넣는 것도 예외가 아니라 상태다.
  const other = stubbedFilePlayer().player;
  await other.load({ kind: 'youtube', videoId: 'abc' });
  assert.equal(other.getState().error.code, 'unsupported');
  other.destroy();
});

test('filePlayer: 준비되면 재생·탐색이 되고 seek 은 실제 착지 시각을 돌려준다', async () => {
  const { player, env, container } = stubbedFilePlayer();
  await player.load({ kind: 'file', url: 'blob:good', name: 'a.mp4' });

  assert.equal(player.getState().load, 'ready');
  assert.equal(player.getDuration(), 90);
  assert.equal(env.made.length, 1, '<video> 는 하나만 만든다');
  assert.equal(container.children[0], env.made[0], '컨테이너 **안에** 넣는다(갈아치우지 않는다)');
  assert.equal(env.made[0].controls, true, '재생·정지는 브라우저 기본 컨트롤이다');

  assert.equal(await player.play(), 'started');
  assert.equal(player.getState().play, 'playing');
  assert.equal(player.getTimeSample().playing, true);

  // 착지는 요청 그대로다. 길이를 넘는 요청은 길이에서 멈춘다.
  assert.equal(await player.seek(12.34), 12.34);
  assert.equal(await player.seek(500), 90);
  assert.equal(await player.seek(-3), 0);

  // 같은 kind 의 다른 소스 — <video> 를 다시 만들지 않고 src 만 바꾼다(계약).
  await player.load({ kind: 'file', url: 'blob:other' });
  assert.equal(env.made.length, 1);
  assert.equal(env.made[0].src, 'blob:other');

  player.pause();
  assert.equal(player.getState().play, 'paused');

  // 배속은 표본에만 들어간다.
  player.setRate(1.5);
  assert.equal(env.made[0].playbackRate, 1.5);
  assert.equal(player.getTimeSample().rate, 1.5);
  player.setRate(-1);
  assert.equal(player.getTimeSample().rate, 1.5, '이상한 배속은 무시한다');

  player.destroy();
  assert.equal(container.innerHTML, '', 'destroy 는 컨테이너를 비운 채 남긴다');
  assert.equal(env.made[0].src, '', 'src 를 비워 디코더를 놓는다');
});

test('filePlayer: PiP 는 표준·아이폰 두 방식을 다 알고, 못 쓰면 unavailable 이다', async () => {
  // 영상이 실리기 전에는 켤 자리가 없다 — 요소도 없고, 메타데이터 전에는 크롬이 거절한다(실측).
  const cold = stubbedFilePlayer();
  assert.equal(cold.player.pipState(), 'unavailable');

  // ── 표준(크롬·엣지·사파리 데스크톱) ──
  const std = stubbedFilePlayer();
  await std.player.load({ kind: 'file', url: 'blob:good', name: 'a.mp4' });
  assert.equal(std.player.getState().load, 'ready', '메타데이터가 실려야 PiP 를 잰다');
  const el = std.env.made[0];
  // 문서가 허락하고 요소가 API 를 가졌을 때만 쓸 수 있다 — 둘 중 하나만 있으면 안 된다.
  assert.equal(std.player.pipState(), 'unavailable', 'API 가 없는데 쓸 수 있다고 했다');
  std.env.doc.pictureInPictureEnabled = true;
  el.requestPictureInPicture = async () => { std.env.doc.pictureInPictureElement = el; };
  assert.equal(std.player.pipState(), 'off');

  assert.equal(await std.player.togglePip(), 'on');
  assert.equal(std.player.pipState(), 'on');
  std.env.doc.exitPictureInPicture = async () => { std.env.doc.pictureInPictureElement = null; };
  assert.equal(await std.player.togglePip(), 'off');

  // 문서가 막아 둔 영상은 존중한다.
  el.disablePictureInPicture = true;
  assert.equal(std.player.pipState(), 'unavailable');

  // ── 아이폰 사파리: 표준이 없고 webkit 만 있다 ──
  const ios = stubbedFilePlayer();
  await ios.player.load({ kind: 'file', url: 'blob:good', name: 'a.mp4' });
  const iel = ios.env.made[0];
  iel.webkitSupportsPresentationMode = true;
  iel.webkitPresentationMode = 'inline';
  iel.webkitSetPresentationMode = (mode) => { iel.webkitPresentationMode = mode; };
  assert.equal(ios.player.pipState(), 'off');
  assert.equal(await ios.player.togglePip(), 'on');
  assert.equal(iel.webkitPresentationMode, 'picture-in-picture');
  assert.equal(await ios.player.togglePip(), 'off');
  assert.equal(iel.webkitPresentationMode, 'inline');

  // 거절해도 던지지 않는다 — 사용자에게는 "안 켜졌다"가 전부다.
  const nope = stubbedFilePlayer();
  await nope.player.load({ kind: 'file', url: 'blob:good', name: 'a.mp4' });
  nope.env.doc.pictureInPictureEnabled = true;
  nope.env.made[0].requestPictureInPicture = async () => { throw new Error('차단됨'); };
  assert.equal(await nope.player.togglePip(), 'off');

  // 재생기를 버린 뒤에는 조용히 unavailable 이다.
  std.player.destroy();
  assert.equal(std.player.pipState(), 'unavailable');
  assert.equal(await std.player.togglePip(), 'unavailable');
});

test('filePlayer: 디코드 실패는 {load:"error"} 로, 자동재생 차단은 "blocked" 로 드러난다', async () => {
  const bad = stubbedFilePlayer();
  await bad.player.load({ kind: 'file', url: 'blob:bad' });
  assert.equal(bad.player.getState().load, 'error');
  assert.equal(bad.player.getState().error.code, 'unsupported', '뷰는 이 코드를 보고 한국어 문구를 고른다');
  bad.player.destroy();

  const blocked = stubbedFilePlayer();
  await blocked.player.load({ kind: 'file', url: 'blob:good' });
  blocked.env.made[0].blockPlay = true;
  assert.equal(await blocked.player.play(), 'blocked');
  blocked.player.destroy();
});

test('filePlayer: 준비 전의 play/seek 은 마지막 의도 하나만 큐잉되고 onTime 은 구독 즉시 1회다', async () => {
  const { player, env } = stubbedFilePlayer();
  // load 가 resolve 하기 전(loadedmetadata 전)에 의도를 넣는다 — 스텁은 load() 안에서 동기로 준비되므로
  // src 를 비워 두고 직접 흉내낸다.
  assert.equal(await player.play(), 'no-source');
  const loading = player.load({ kind: 'file', url: '' });     // 빈 url = unsupported
  await loading;
  assert.equal(player.getState().load, 'error');

  const fresh = stubbedFilePlayer();
  await fresh.player.load({ kind: 'file', url: 'blob:good' });
  const seen = [];
  const off = fresh.player.onTime((s) => seen.push(s.sec));
  assert.equal(seen.length, 1, '구독 즉시 1회');
  fresh.env.made[0].currentTime = 7;
  fresh.env.made[0].emit('timeupdate');
  assert.deepEqual(seen.slice(-1), [7], 'timeupdate 도 표본을 뜨는 계기다');
  off();
  fresh.env.made[0].emit('timeupdate');
  assert.equal(seen.length, 2, '해제한 뒤에는 오지 않는다');
  fresh.player.destroy();
  player.destroy();
  void env;
});

test('pickPlayer: 파일 소스 객체를 알아보고 <video> 어댑터를 고른다', () => {
  assert.equal(pickPlayerKind({ kind: 'file', url: 'blob:x', name: 'a.mp4' }), 'file');
  assert.equal(pickPlayerKind({ kind: 'file', name: 'a.mp4' }), 'null', 'blob URL 이 없는 파일 참조는 아직 실을 수 없다');
  assert.equal(pickPlayerKind({ kind: 'youtube', videoId: 'abc' }), 'youtube');
  assert.equal(pickPlayerKind({ kind: '???' }), 'null');
  assert.equal(pickPlayerKind(null), 'null');
  assert.deepEqual(toMediaSource('https://youtu.be/abc'), { kind: 'youtube', videoId: 'abc' });
  assert.equal(toMediaSource(42), null);

  const file = pickPlayer({ kind: 'file', url: 'blob:x' });
  assert.equal(file.kind, 'file');
  assert.ok(isMediaPlayer(file));
  file.destroy();
});

test('media: 파일 소스는 파일명만 남고 blob URL 은 버린다', () => {
  assert.deepEqual(normalizeMediaSource({ kind: 'file', name: ' a.mp4 ', url: 'blob:http://x/1' }), { kind: 'file', name: 'a.mp4' });
  assert.equal(normalizeMediaSource({ kind: 'file', url: 'blob:http://x/1' }), null, '이름 없는 파일 참조는 소스 없음이다');
  assert.equal(normalizeMediaSource({ kind: 'file', name: '' }), null);
  assert.deepEqual(normalizeMediaSource({ kind: 'youtube', url: 'u', name: 'ignored' }), { kind: 'youtube', url: 'u' });
  assert.equal(isEmptyMedia({ source: { kind: 'file', name: 'a.mp4' } }), false);
});

test('videoCommands: 파일 소스는 유튜브보다 우선하고, 놓으면 링크바 주소로 돌아간다', () => {
  const store = createStore();
  VideoCmd.markTempoPoint(store, { count: 0, sec: 2 });
  VideoCmd.markTempoPoint(store, { count: 32, sec: 12 });
  store.patch('links', { ...store.get().links, youtubeUrl: 'https://youtu.be/abc' });
  VideoCmd.setSource(store, { url: 'https://youtu.be/abc' });

  assert.deepEqual(VideoCmd.setFileSource(store, { name: 'practice.mp4' }), { video: true });
  assert.deepEqual(VideoCmd.mediaState(store).source, { kind: 'file', name: 'practice.mp4' });
  assert.equal(VideoCmd.mediaState(store).tempo.bpm, 192, '파일로 바꿨는데 템포가 날아갔다');
  assert.deepEqual(VideoCmd.setFileSource(store, { name: 'practice.mp4' }), NONE, '같은 이름은 바뀐 게 없다');
  assert.deepEqual(VideoCmd.setFileSource(store, { name: '' }), NONE);

  // 링크바만 비우는 것은 파일을 놓는 것이 아니다.
  assert.deepEqual(VideoCmd.setSource(store, { url: '' }), NONE);
  assert.equal(VideoCmd.mediaState(store).source.kind, 'file');
  // 유튜브 주소를 새로 넣으면 그것이 마지막에 고른 것이다.
  assert.deepEqual(VideoCmd.setSource(store, { url: 'https://youtu.be/zzz' }), { video: true });
  assert.equal(VideoCmd.mediaState(store).source.kind, 'youtube');

  VideoCmd.setFileSource(store, { name: 'b.mp4' });
  assert.deepEqual(VideoCmd.clearFileSource(store), { video: true });
  assert.deepEqual(VideoCmd.mediaState(store).source, { kind: 'youtube', url: 'https://youtu.be/abc' }, '링크바의 주소로 돌아온다');
  assert.deepEqual(VideoCmd.clearFileSource(store), NONE, '파일 소스가 아니면 할 일이 없다');

  store.patch('links', { ...store.get().links, youtubeUrl: '' });
  VideoCmd.setFileSource(store, { name: 'c.mp4' });
  VideoCmd.clearFileSource(store);
  assert.equal(VideoCmd.mediaState(store).source, null, '링크바가 비어 있으면 소스 없음이다');

  // 저장 포맷: 파일 소스는 이름만 들어간다.
  VideoCmd.setFileSource(store, { name: 'd.mp4' });
  const written = serializeMedia(store.get().media);
  assert.deepEqual(written.clips[written.clips.length - 1].source, { kind: 'file', name: 'd.mp4' });
  assert.equal(written.activeId, 'file:d.mp4', '마지막에 고른 영상이 활성이다');
});


// ─────────────────────────────────────────────────────────────────────────────
// 템포 지도(2026-09-09) — 보정점이 있으면 구간별 선형, 없으면 옛 선형식 그대로
// ─────────────────────────────────────────────────────────────────────────────

test('tempo: 보정점이 없으면 countToTime 은 옛 선형식과 한 자리도 다르지 않다', () => {
  for (const tempo of TEMPOS) {
    const spc = secondsPerCount(tempo);
    for (let count = -100; count <= 100; count += 3) {
      const expected = tempo.anchorSec + (count - tempo.anchorCount) * spc;
      assert.equal(countToTime(count, tempo), expected);
    }
    assert.deepEqual(tempoPoints(tempo), [{ count: tempo.anchorCount, sec: tempo.anchorSec }]);
  }
});

test('tempo: 보정점 사이는 구간별 선형이고 양 끝 밖은 bpm 기울기로 뻗으며 왕복이 성립한다', () => {
  const base = normalizeTempo({ bpm: 120, beatsPerCount: 1, anchorSec: 10, anchorCount: 0 });   // spc 0.5
  // 8카운트가 4초가 아니라 5초 걸리는(느려진) 구간, 그 다음 8카운트는 3초(빨라진) 구간.
  const t = addTempoPoint(addTempoPoint(base, { count: 8, sec: 15 }), { count: 16, sec: 18 });
  assert.ok(t);
  assert.deepEqual(t.points, [{ count: 8, sec: 15 }, { count: 16, sec: 18 }]);
  assert.deepEqual(tempoPoints(t), [{ count: 0, sec: 10 }, { count: 8, sec: 15 }, { count: 16, sec: 18 }]);

  assert.equal(countToTime(0, t), 10);
  assert.equal(countToTime(4, t), 12.5, '느려진 구간의 중간');
  assert.equal(countToTime(8, t), 15);
  assert.equal(countToTime(12, t), 16.5, '빨라진 구간의 중간');
  assert.equal(countToTime(16, t), 18);
  assert.equal(countToTime(24, t), 22, '마지막 점 뒤는 bpm 기울기(0.5s/카운트)');
  assert.equal(countToTime(-8, t), 6, '첫 점 앞도 bpm 기울기');

  for (let count = -40; count <= 40; count += 0.25) {
    const back = timeToCount(countToTime(count, t), t);
    assert.ok(Math.abs(back - count) < 1e-9, `count=${count} 왕복 실패: ${back}`);
  }
  // 격자 변환도 그대로 따라온다.
  const cell = timeToCell(16.5, 8, t);
  assert.equal(linearOf(cell.row, cell.index, 8), 12);
  assert.ok(cell.fraction < 1e-9);
});

test('tempo: 되감기는 보정점은 null 로 거부하고, 같은 카운트는 갈아 끼우며, 앵커와 같은 카운트는 앵커를 덮는다', () => {
  const base = normalizeTempo({ bpm: 120, beatsPerCount: 1, anchorSec: 10, anchorCount: 0 });
  const t = addTempoPoint(base, { count: 8, sec: 15 });
  assert.equal(addTempoPoint(t, { count: 12, sec: 14 }), null, '뒤 카운트인데 앞 시각');
  assert.equal(addTempoPoint(t, { count: 4, sec: 16 }), null, '앞 카운트인데 뒤 시각');
  assert.equal(addTempoPoint(t, { count: -4, sec: 11 }), null, '앵커보다 앞 카운트인데 앵커보다 뒤 시각');
  assert.equal(addTempoPoint(t, { count: 8, sec: 15 }).points.length, 1, '같은 카운트는 개수가 늘지 않는다');
  assert.equal(addTempoPoint(t, { count: 8, sec: 14 }).points[0].sec, 14, '같은 카운트는 갈아 끼운다');
  assert.equal(addTempoPoint(t, { count: 8, sec: NaN }), null);

  const overridden = addTempoPoint(t, { count: 0, sec: 9 });
  assert.deepEqual(tempoPoints(overridden), [{ count: 0, sec: 9 }, { count: 8, sec: 15 }], '앵커 카운트의 보정점이 앵커를 덮는다');
  assert.equal(countToTime(0, overridden), 9);

  assert.deepEqual(removeTempoPoint(t, 8).points, []);
  assert.deepEqual(removeTempoPoint(t, 99).points, t.points, '없는 점을 빼도 그대로다');
  assert.deepEqual(clearTempoPointsOf(overridden).points, []);
  assert.equal(clearTempoPointsOf(overridden).bpm, 120);
});

test('tempo: reanchor 는 보정점을 지우지 않고 지도 전체를 같은 만큼 민다', () => {
  const base = normalizeTempo({ bpm: 120, beatsPerCount: 1, anchorSec: 10, anchorCount: 0 });
  const t = addTempoPoint(base, { count: 8, sec: 15 });
  // 카운트 8 이 실제로는 17초였다 — 2초 늦게 시작한 것이다. 전체가 2초 밀린다.
  const moved = reanchor(t, { count: 8, sec: 17 });
  assert.equal(moved.anchorSec, 17);
  assert.equal(moved.anchorCount, 8);
  assert.deepEqual(moved.points, [{ count: 0, sec: 12 }], '옛 앵커는 보정점으로 남고 새 앵커 자리의 점은 앵커가 대신한다');
  assert.deepEqual(reanchor(base, { count: 8, sec: 17 }).points, [], '보정점이 없었으면 여전히 없다');
  assert.equal(countToTime(0, moved), 12, '앵커 앞 구간도 같이 밀렸다');
  assert.equal(countToTime(4, moved), 14.5, '느려진 구간의 모양이 그대로다');
});

test('tempo: normalizeTempoPoints 는 손상된 입력을 오름차순 무겹침 배열로 만든다', () => {
  assert.deepEqual(normalizeTempoPoints(undefined), []);
  assert.deepEqual(normalizeTempoPoints('x'), []);
  assert.deepEqual(normalizeTempoPoints([{ count: 8, sec: 15 }, { count: 0, sec: 10 }, null, { count: 'a', sec: 1 }, { count: 4, sec: 20 }, { count: 8, sec: 16 }]),
    [{ count: 0, sec: 10 }, { count: 4, sec: 20 }], '정렬하고, 같은 카운트는 뒤가 이기고, 앞 점보다 되감기는 뒤 점은 버린다');
  // 앵커보다 앞 카운트인데 초는 뒤인 점은 tempoPoints 가 합칠 때 버린다.
  const t = normalizeTempo({ bpm: 120, anchorSec: 10, anchorCount: 0, points: [{ count: -8, sec: 12 }, { count: 8, sec: 15 }] });
  assert.deepEqual(tempoPoints(t), [{ count: 0, sec: 10 }, { count: 8, sec: 15 }]);
  const tail = normalizeTempo({ bpm: 120, anchorSec: 10, anchorCount: 16, points: [{ count: 0, sec: 5 }, { count: 8, sec: 12 }] });
  assert.deepEqual(tempoPoints(tail), [{ count: 0, sec: 5 }, { count: 16, sec: 10 }], '앵커가 맨 뒤면 되감기는 앞 점을 버린다');
});

test('media: 빈 보정점은 파일에 쓰이지 않고, 있는 보정점은 왕복한다', () => {
  // ⚠ 2026-09-12 부터 tempo·markers 는 **클립 안**에 있다(영상마다 시간축이 다르다).
  const plain = serializeMedia({ tempo: { bpm: 180, beatsPerCount: 1, anchorSec: 2, anchorCount: 0 }, source: null });
  assert.equal('points' in plain.clips[0].tempo, false, '보정점을 안 쓴 파일에 points 키가 생기면 바이트가 는다');
  const withPts = serializeMedia({ tempo: { bpm: 180, anchorSec: 2, anchorCount: 0, points: [{ count: 8, sec: 5 }] }, source: null });
  assert.deepEqual(withPts.clips[0].tempo.points, [{ count: 8, sec: 5 }]);
  assert.deepEqual(activeClipOf(normalizeMedia(withPts)).tempo.points, [{ count: 8, sec: 5 }]);
});

test('videoCommands: 보정점은 undo 를 타고, 거부는 rejected 로 알리며, 두 점 찍기는 보정점을 새로 시작한다', () => {
  const store = createStore();
  assert.deepEqual(VideoCmd.addTempoPoint(store, { count: 8, sec: 5 }), NONE, 'bpm 미설정이면 넣지 않는다');
  VideoCmd.markTempoPoint(store, { count: 0, sec: 2 });
  VideoCmd.markTempoPoint(store, { count: 32, sec: 12 });     // 192bpm, spc 0.3125

  assert.deepEqual(VideoCmd.addTempoPoint(store, { count: 8, sec: 5 }), { video: true });
  assert.deepEqual(VideoCmd.mediaState(store).tempo.points, [{ count: 8, sec: 5 }]);
  const rejected = VideoCmd.addTempoPoint(store, { count: 16, sec: 4 });
  assert.equal(rejected.rejected, true);
  assert.equal(rejected.video, undefined, '거부는 Dirty 가 아니다');
  assert.deepEqual(VideoCmd.mediaState(store).tempo.points, [{ count: 8, sec: 5 }], '거부되면 아무것도 바뀌지 않는다');
  assert.deepEqual(VideoCmd.addTempoPoint(store, { count: NaN, sec: 1 }), NONE);

  assert.deepEqual(VideoCmd.removeTempoPoint(store, { count: 99 }), NONE);
  VideoCmd.addTempoPoint(store, { count: 16, sec: 8 });
  assert.deepEqual(VideoCmd.removeTempoPoint(store, { count: 8 }), { video: true });
  assert.deepEqual(VideoCmd.mediaState(store).tempo.points, [{ count: 16, sec: 8 }]);

  // undo: media 는 UNDO_FIELDS 안이다.
  const hist = History.createHistory(store);
  History.commit(hist, BOARD_MAIN);
  VideoCmd.addTempoPoint(store, { count: 24, sec: 11 });
  History.commit(hist, BOARD_MAIN);
  assert.equal(VideoCmd.mediaState(store).tempo.points.length, 2);
  History.undo(hist, BOARD_MAIN);
  assert.equal(VideoCmd.mediaState(store).tempo.points.length, 1, '보정점이 Undo 로 되돌아오지 않았다');
  History.redo(hist, BOARD_MAIN);
  assert.equal(VideoCmd.mediaState(store).tempo.points.length, 2);
  History.undo(hist, BOARD_MAIN);

  assert.deepEqual(VideoCmd.clearTempoMap(store), { video: true });
  assert.deepEqual(VideoCmd.mediaState(store).tempo.points, []);
  assert.deepEqual(VideoCmd.clearTempoMap(store), NONE);

  // 두 점으로 bpm 을 새로 재면 옛 보정점은 그 bpm 과 어긋난 값이라 비운다.
  VideoCmd.addTempoPoint(store, { count: 8, sec: 5 });
  VideoCmd.markTempoPoint(store, { count: 0, sec: 1 });
  VideoCmd.markTempoPoint(store, { count: 32, sec: 21 });
  assert.deepEqual(VideoCmd.mediaState(store).tempo.points, []);
});


// ─────────────────────────────────────────────────────────────────────────────
// 영상 보관 폴더(2026-09-09) — 경로 규칙은 순수 함수, 어댑터는 가짜 핸들·가짜 IndexedDB 로 검사한다
// ─────────────────────────────────────────────────────────────────────────────

test('clips: 경로 조각은 파일 시스템에 못 쓰는 글자를 바꾸고 빈 조각은 대체 이름으로 떨어진다', () => {
  assert.equal(safeSegment(' a/b:c*d?e"f<g>h|i '), 'a_b_c_d_e_f_g_h_i');
  assert.equal(safeSegment(''), CLIP_UNFILED_DIR);
  assert.equal(safeSegment(null, 'x'), 'x');
  assert.equal(safeSegment('..hidden'), 'hidden', '앞의 점은 뗀다(숨김 폴더·상위 폴더 탈출 방지)');
  assert.equal(projectDirName('내 안무.json'), '내 안무');
  assert.equal(projectDirName(''), CLIP_UNFILED_DIR);
  assert.deepEqual(clipDirParts('', 'demo'), [DEFAULT_CLIP_SUBDIR, 'demo'], '하위 폴더가 비면 기본 이름');
  assert.deepEqual(clipDirParts('clips', ''), ['clips', CLIP_UNFILED_DIR]);
  assert.equal(joinClipPath(['video-clip', 'demo'], 'take 1.mp4'), 'video-clip/demo/take 1.mp4');
  assert.deepEqual(splitClipPath('video-clip/../demo//a.mp4'), ['video-clip', 'demo', 'a.mp4'], '.. 과 빈 조각은 버린다');
  assert.deepEqual(splitClipPath(null), []);
  assert.equal(numberedName('a.mp4', 2), 'a (2).mp4');
  assert.equal(numberedName('noext', 3), 'noext (3)');
});

test('media: 파일 소스의 path 는 있을 때만 남고 setFileSource 는 path 가 바뀌면 다른 소스로 본다', () => {
  assert.deepEqual(normalizeMediaSource({ kind: 'file', name: 'a.mp4', path: ' video-clip/x/a.mp4 ' }), { kind: 'file', name: 'a.mp4', path: 'video-clip/x/a.mp4' });
  assert.deepEqual(normalizeMediaSource({ kind: 'file', name: 'a.mp4', path: '' }), { kind: 'file', name: 'a.mp4' });
  const store = createStore();
  assert.deepEqual(VideoCmd.setFileSource(store, { name: 'a.mp4' }), { video: true });
  assert.deepEqual(VideoCmd.setFileSource(store, { name: 'a.mp4', path: 'video-clip/x/a.mp4' }), { video: true }, '복사가 끝나 경로가 붙는 것은 변경이다');
  assert.deepEqual(VideoCmd.setFileSource(store, { name: 'a.mp4', path: 'video-clip/x/a.mp4' }), NONE);
  assert.deepEqual(serializeMedia(store.get().media).clips[0].source, { kind: 'file', name: 'a.mp4', path: 'video-clip/x/a.mp4' });
  assert.equal(clipList(store).clips.length, 1, '같은 파일에 경로만 붙은 것은 같은 영상이다 — 클립이 늘면 마커가 갈라진다');
});

/**
 * File System Access API 의 최소 가짜. 디렉터리는 중첩 Map 이고 파일은 {name, chunks} 다.
 * requestPermission 은 interactive 없이도 'granted' 를 주는지 검사할 수 있게 상태를 노출한다.
 */
function fakeDirHandle(name, perm = 'granted') {
  const dirs = new Map();
  const files = new Map();
  const h = {
    kind: 'directory', name, dirs, files, perm,
    queryPermission: async () => h.perm,
    requestPermission: async () => { h.asked = true; return h.perm === 'prompt' ? (h.perm = 'granted') : h.perm; },
    getDirectoryHandle: async (n, o = {}) => {
      if (!dirs.has(n)) { if (!o.create) throw new Error('NotFound'); dirs.set(n, fakeDirHandle(n)); }
      return dirs.get(n);
    },
    getFileHandle: async (n, o = {}) => {
      if (!files.has(n)) {
        if (!o.create) throw new Error('NotFound');
        const f = { name: n, chunks: [] };
        files.set(n, { kind: 'file', name: n,
          createWritable: async () => ({ write: async (b) => { f.chunks.push(b); }, close: async () => {} }),
          getFile: async () => ({ name: n, type: 'video/mp4', size: f.chunks.reduce((a, b) => a + (b.size || 0), 0) }) });
      }
      return files.get(n);
    }
  };
  return h;
}

/** IndexedDB 의 최소 가짜. 요청 콜백을 마이크로태스크로 부른다(실제와 같이 비동기). */
function fakeIndexedDb() {
  const data = new Map();
  const mkReq = (fn) => {
    const req = {};
    queueMicrotask(() => { try { req.result = fn(); req.onsuccess && req.onsuccess(); } catch (e) { req.error = e; req.onerror && req.onerror(); } });
    return req;
  };
  const db = {
    objectStoreNames: { contains: () => true },
    transaction: () => {
      const tx = {};
      queueMicrotask(() => queueMicrotask(() => tx.oncomplete && tx.oncomplete()));
      tx.objectStore = () => ({
        get: (k) => mkReq(() => data.get(k)),
        put: (v, k) => mkReq(() => { data.set(k, v); }),
        delete: (k) => mkReq(() => { data.delete(k); })
      });
      return tx;
    },
    close() {}
  };
  return { data, open: () => mkReq(() => db) };
}

test('clipLibrary: 지원하지 않는 브라우저에서는 모든 호출이 없음으로 답하고 던지지 않는다', async () => {
  const lib = createClipLibrary({ win: {} });
  assert.equal(lib.isSupported(), false);
  assert.equal(await lib.getFolder(), null);
  assert.equal(await lib.pickFolder(), null);
  assert.equal(await lib.ensurePermission(true), false);
  assert.equal(await lib.openClip('video-clip/x/a.mp4'), null);
  await lib.forgetFolder();
  await assert.rejects(() => lib.saveClip({}, ['video-clip'], 'a.mp4'), '폴더가 없으면 복사는 실패로 알린다(호출부가 조용히 삼킨다)');
});

test('clipLibrary: 폴더를 고르면 핸들이 남고, 복사는 하위 폴더를 만들며 같은 이름에 (2) 를 붙이고, 경로로 다시 읽는다', async () => {
  const root = fakeDirHandle('내 문서');
  const idb = fakeIndexedDb();
  const win = { indexedDB: idb, showDirectoryPicker: async () => root };
  const lib = createClipLibrary({ win });
  assert.equal(lib.isSupported(), true);
  assert.equal(await lib.getFolder(), null, '아직 안 골랐다');

  assert.deepEqual(await lib.pickFolder(), { name: '내 문서' });
  assert.equal(idb.data.get('folder'), root, '핸들이 IndexedDB 에 남는다');

  const file = { name: 'take.mp4', size: 3 };
  const a = await lib.saveClip(file, ['video-clip', 'demo'], 'take.mp4');
  assert.equal(a.path, 'video-clip/demo/take.mp4');
  const b = await lib.saveClip(file, ['video-clip', 'demo'], 'take.mp4');
  assert.equal(b.path, 'video-clip/demo/take (2).mp4', '이미 있는 파일은 건드리지 않는다');
  assert.ok(root.dirs.get('video-clip').dirs.get('demo').files.has('take (2).mp4'));

  const opened = await lib.openClip('video-clip/demo/take.mp4');
  assert.equal(opened && opened.name, 'take.mp4');
  assert.equal(await lib.openClip('video-clip/demo/없음.mp4'), null, '없는 파일은 null 이지 예외가 아니다');
  assert.equal(await lib.openClip('../etc/passwd'), null, '폴더 밖으로 나가지 않는다');

  // 새 세션: 핸들은 IndexedDB 에서 돌아오고, 권한이 prompt 면 조용한 확인은 거짓·대화형은 참이다.
  root.perm = 'prompt';
  const again = createClipLibrary({ win });
  assert.deepEqual(await again.getFolder(), { name: '내 문서' });
  assert.equal(await again.ensurePermission(false), false, '조용한 확인은 묻지 않는다');
  assert.equal(root.asked, undefined);
  assert.equal(await again.ensurePermission(true), true);
  assert.equal(root.asked, true);

  await again.forgetFolder();
  assert.equal(await again.getFolder(), null);
  assert.equal(idb.data.has('folder'), false);
});


// ─────────────────────────────────────────────────────────────────────────────
// 말로 채우기(2026-09-09) — LLM 플랜을 격자 항목으로, 격자 항목을 기존 배치 경로로
// ─────────────────────────────────────────────────────────────────────────────

const LIB = [
  { id: 'm1', name: 'Jazz Square', category: 'step' },
  { id: 'm2', name: 'Charleston', category: 'step' },
  { id: 'm3', name: '킥볼체인지', category: 'jump' }
];
const CATS = { step: { label: 'step', color: '#0f0' }, jump: { label: 'jump', color: '#f00' } };

test('choreoPlan: 이름은 느슨하게 맞추되 짧은 조각으로는 아무 데나 걸리지 않는다', () => {
  assert.equal(nameKey(' Jazz  Square '), 'jazzsquare');
  assert.equal(matchMove(LIB, 'Jazz Square').id, 'm1', '정확히 같은 것');
  assert.equal(matchMove(LIB, 'jazz square').id, 'm1', '대소문자·공백 무시');
  assert.equal(matchMove(LIB, '킥볼 체인지').id, 'm3');
  assert.equal(matchMove(LIB, '킥볼체인지 두 번').id, 'm3', '포함 관계(3글자 이상)');
  assert.equal(matchMove(LIB, 'ab'), null, '두 글자로는 포함 매칭을 하지 않는다');
  assert.equal(matchMove(LIB, 'Shorty George'), null);
  assert.equal(matchMove([], 'x'), null);
});

test('choreoPlan: normalizePlan 은 마디·카운트를 격자 좌표로 바꾸고 넘치는 카운트는 다음 마디로 넘긴다', () => {
  const plan = {
    title: '연습', notes: ['둘째 동작 길이는 임의'],
    moves: [
      { bar: 1, count: 1, length: 8, name: 'charleston', category: '', note: '' },
      { bar: 1, count: 12, length: 4, name: 'Jazz Square', category: 'step', note: '오른쪽' },
      { bar: 3, count: 5, length: 6, name: 'Shorty George', category: 'nope', note: '' },
      { bar: 0, count: 3, length: 2, name: '킥볼체인지', category: '', note: '' },
      { bar: -1, count: 1, length: 1, name: 'x', category: '', note: '' },
      { bar: 2, count: 'a', length: 1, name: 'y', category: '', note: '' },
      { bar: 2, count: 1, length: 0, name: '', category: '', note: '' }
    ]
  };
  const p = normalizePlan(plan, { cols: 8, rows: 2, library: LIB, categories: CATS });
  assert.equal(p.title, '연습');
  assert.deepEqual(p.notes, ['둘째 동작 길이는 임의']);
  assert.equal(p.items.length, 4);
  assert.deepEqual(p.items[0], { row: 1, index: 0, length: 8, name: 'Charleston', category: 'step', note: '', moveId: 'm2', created: false }, '느슨히 맞춘 이름은 목록 표기로');
  assert.deepEqual([p.items[1].row, p.items[1].index], [2, 3], '8x1 의 12카운트 = 8x2 의 4카운트');
  assert.equal(p.items[1].note, '오른쪽');
  assert.equal(p.items[2].created, true);
  assert.equal(p.items[2].category, 'step', '모르는 카테고리는 첫 카테고리로');
  assert.deepEqual([p.items[3].row, p.items[3].index], [0, 2], 'intro 행');
  assert.deepEqual(p.newMoves, ['Shorty George']);
  assert.equal(p.dropped.length, 3);
  assert.equal(p.rowsNeeded, 4, '8x3 의 5카운트부터 6카운트면 8x4 의 2카운트까지 걸친다');
  assert.equal(normalizePlan({ moves: [{ bar: 2, count: 8, length: 2, name: 'Charleston' }] }, { cols: 8, rows: 1, library: LIB, categories: CATS }).rowsNeeded, 3, '마디를 넘어가는 길이는 다음 행까지 요구한다');
  assert.equal(cellLabel(0, 2, 8), 'intro · 3');
  assert.equal(cellLabel(2, 0, 8), '8x2 · 1');
  assert.deepEqual(normalizePlan(null, { cols: 8, rows: 8, library: [], categories: {} }).items, []);
});

test('planCommands: applyPlan 은 기존 배치 경로로 놓고, 행을 늘리고, replace 는 배치만 비운다', () => {
  const store = createStore({ ids: counterEnv() });
  const ctx = { store, ids: counterEnv(), dialogs: {}, storage: {} };
  const plan = { title: '', notes: [], moves: [
    { bar: 1, count: 1, length: 8, name: 'Charleston', category: '', note: '' },
    { bar: 10, count: 1, length: 4, name: '새 동작', category: 'turn', note: '' }
  ] };
  const before = store.board('main').rows;
  const d = PlanCmd.applyPlan(ctx, plan);
  assert.equal(d.placed, 2);
  assert.equal(d.skipped, 0);
  assert.ok(d.boards && d.boards.main, 'Dirty 에 보드가 있다');
  assert.equal(d.palette, true, '새 동작이 생겨 팔레트를 다시 그린다');
  assert.equal(store.board('main').rows, 10, `행이 ${before} → 10 으로 늘었다`);
  assert.ok(store.get().library.some(m => m.name === '새 동작'), '새 동작이 목록에 생겼다');
  assert.equal(store.board('main').placements.filter(p => p.row === 1).length, 1);

  // 두 번 놓으면 겹쳐 쌓인다(지우지 않는다) — 손으로 놓을 때와 같은 규칙.
  PlanCmd.applyPlan(ctx, plan);
  assert.equal(store.board('main').placements.filter(p => p.row === 1).length, 2);

  // replace: 배치만 비우고 새로. 행은 줄이지 않는다.
  store.patch('links', { ...store.get().links, youtubeUrl: 'https://youtu.be/abc' });
  const r = PlanCmd.applyPlan(ctx, { moves: [{ bar: 1, count: 1, length: 2, name: 'Charleston' }] }, { mode: 'replace' });
  assert.equal(r.placed, 1);
  assert.equal(store.board('main').placements.length, 1);
  assert.equal(store.get().links.youtubeUrl, 'https://youtu.be/abc', '링크는 그대로다(전체 초기화가 아니다)');
  assert.equal(store.board('main').rows, 10);

  assert.deepEqual(PlanCmd.applyPlan(ctx, { moves: [] }), NONE);
  const pv = PlanCmd.previewPlan(store, plan);
  assert.equal(pv.items.length, 2);
});

test('llmServer: 서버가 없으면 404 를 알아듣는 문구로, 있으면 결과를 그대로 준다', async () => {
  const calls = [];
  const fake = (bodyFor) => async (url, init) => {
    calls.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : null });
    const r = bodyFor(url);
    return { ok: r.status < 400, status: r.status, json: async () => r.json };
  };
  const gone = createLlmServer({ fetchImpl: fake(() => ({ status: 404, json: null })) });
  assert.equal(await gone.getConfig(), null);
  const rf = await gone.refine('x', {});
  assert.equal(rf.ok, false);
  assert.match(rf.error, /server\.py/);

  const up = createLlmServer({ fetchImpl: fake((url) => {
    if (url.endsWith('/api/llm/config')) return { status: 200, json: { provider: 'ollama', model: 'm', baseUrl: 'b', hasKey: false, keyFromEnv: false, available: true } };
    if (url.endsWith('/api/llm/refine')) return { status: 200, json: { ok: true, prompt: '8x1 1카운트부터 8카운트: Charleston' } };
    if (url.endsWith('/api/llm/compose')) return { status: 200, json: { ok: true, plan: { title: '', moves: [], notes: [] } } };
    return { status: 502, json: { ok: false, error: '모델이 답하지 않았습니다' } };
  }) });
  assert.equal((await up.getConfig()).provider, 'ollama');
  assert.deepEqual(await up.refine('찰스턴 여덟', { cols: 8 }), { ok: true, prompt: '8x1 1카운트부터 8카운트: Charleston' });
  assert.deepEqual(calls[calls.length - 1].body, { text: '찰스턴 여덟', context: { cols: 8 } });
  assert.equal((await up.compose('p', {})).ok, true);
  assert.equal((await up.setConfig({ provider: 'openai' })).provider, 'ollama', 'PUT 도 같은 가짜 응답을 받는다');
  const none = createLlmServer({ fetchImpl: null });
  assert.equal((await none.refine('x', {})).ok, false);
});

test('videoCommands: 템포가 undo 스냅샷을 타고 되돌아온다', () => {
  const store = createStore();
  const hist = History.createHistory(store);
  History.commit(hist, BOARD_MAIN);                        // 템포 미설정 상태

  VideoCmd.markTempoPoint(store, { count: 0, sec: 2 });
  VideoCmd.markTempoPoint(store, { count: 32, sec: 12 });
  History.commit(hist, BOARD_MAIN);                        // 확정 시점에만 커밋한다
  assert.equal(activeClipOf(store.get().media).tempo.bpm, 192);

  History.undo(hist, BOARD_MAIN);
  assert.equal(activeClipOf(store.get().media).tempo.bpm, 0, '템포가 Undo 로 되돌아오지 않았다');
  History.redo(hist, BOARD_MAIN);
  assert.equal(activeClipOf(store.get().media).tempo.bpm, 192);
  assert.equal(activeClipOf(store.get().media).tempo.anchorSec, 2);
});

test('videoCommands: 전체 초기화가 링크와 함께 영상 소스·템포도 비운다', () => {
  // 회귀(2026-09): `전체 초기화(링크 포함)` 가 링크바의 youtubeUrl 만 비우고 media.source 를
  // 남겼다. 그러면 링크바는 비었는데 패널은 옛 영상을 계속 싣고, 다음 저장이 사용자가 지운
  // 주소를 파일에 다시 썼다 — 같은 사실이 두 곳에서 갈라지는 상태다.
  const saved = [];
  const storage = { saveLinks: (next) => saved.push(next) };
  const store = createStore();
  store.update({ links: LINKS_SAMPLE() });
  VideoCmd.setSource(store, { url: 'https://www.youtube.com/watch?v=abc' });
  VideoCmd.markTempoPoint(store, { count: 0, sec: 2 });
  VideoCmd.markTempoPoint(store, { count: 32, sec: 12 });
  assert.equal(activeClipOf(store.get().media).tempo.bpm, 192);

  const hist = History.createHistory(store, { storage });
  History.commit(hist, BOARD_MAIN);

  const dirty = clearBoard(store, { storage });
  assert.equal(dirty.video, true, 'Dirty.video 가 없으면 패널이 안 다시 그려져 iframe 이 그대로 남는다');
  assert.equal(activeClipOf(store.get().media).source, null, '링크를 비웠는데 영상 소스가 남았다');
  assert.equal(activeClipOf(store.get().media).tempo.bpm, 0, '지운 영상의 앵커가 다음 영상에 조용히 적용된다');
  assert.equal(isEmptyMedia(store.get().media), true);

  // 되돌리면 배치처럼 함께 살아난다(media 는 undo 스냅샷 안에 있다).
  History.commit(hist, BOARD_MAIN);
  History.undo(hist, BOARD_MAIN);
  assert.equal(activeClipOf(store.get().media).tempo.bpm, 192, 'Undo 로 템포가 안 돌아왔다');
  assert.deepEqual(activeClipOf(store.get().media).source, { kind: 'youtube', url: 'https://www.youtube.com/watch?v=abc' });
});

test('videoCommands: 영상을 한 번도 안 쓴 전체 초기화는 Dirty 가 예전과 같다', () => {
  // 이 기능이 들어오기 전과 글자 하나 달라지면 안 된다 — 골든 150 이 이 Dirty 를 재생한다.
  const store = createStore();
  store.update({ links: LINKS_SAMPLE() });
  const dirty = clearBoard(store, { storage: { saveLinks() {} } });
  assert.equal('video' in dirty, false, '영상을 안 쓴 사용자에게 video 플래그가 새어 나갔다');
  assert.deepEqual(VideoCmd.clearMedia(store), NONE);
});

// ── 저장 포맷 ───────────────────────────────────────────────────────────────

test('media: 빈 블록은 저장 바이트를 한 글자도 늘리지 않는다', () => {
  const source = {
    rows: 8, cols: 8, categories: {}, moveLibrary: [], placements: [], routines: [],
    youtubeUrl: '', youtubeTitle: '', clickupUrl: '', customLinks: []
  };
  const before = JSON.stringify(buildProjectFile(source, { fileName: 'a', savedAt: 'S' }));
  const withEmpty = JSON.stringify(
    buildProjectFile({ ...source, media: normalizeMedia(null) }, { fileName: 'a', savedAt: 'S' }));
  assert.equal(withEmpty, before, '빈 media 가 파일에 새어 나갔다');
  assert.ok(!before.includes('"media"'));

  // 값이 있으면 customLinks 뒤에 붙는다(키 순서 = 바이트 순서).
  const filled = buildProjectFile(
    { ...source, media: { tempo: { bpm: 180, beatsPerCount: 1, anchorSec: 2, anchorCount: 0 }, source: null } },
    { fileName: 'a', savedAt: 'S' });
  assert.deepEqual(Object.keys(filled).slice(-2), ['customLinks', 'media']);
  assert.equal(activeClipOf(filled.media).tempo.bpm, 180);
  assert.deepEqual(Object.keys(filled.media), ['activeId', 'clips']);
  assert.deepEqual(Object.keys(filled.media.clips[0]), ['id', 'name', 'source', 'tempo'], 'markers 는 비면 키째로 빠진다');

  // passthrough 로 남의 media 가 되살아나면 안 된다.
  const guarded = buildProjectFile(source, { passthrough: { media: { tempo: { bpm: 999 } }, 미래필드: 1 } });
  assert.equal('media' in guarded, false);
  assert.equal(guarded.미래필드, 1, '알 수 없는 키는 여전히 왕복해야 한다');
});

test('parts: 한 번도 안 쓴 문서의 저장 파일에는 parts 키가 없고 바이트가 예전과 같다', () => {
  // media 시험과 같은 꼴 — parts 를 뺀 source 와 빈 parts 를 더한 source 가 글자 하나 다르지 않아야 한다(RM-23).
  const source = {
    rows: 8, cols: 8, categories: {}, moveLibrary: [], placements: [], routines: [],
    youtubeUrl: '', youtubeTitle: '', clickupUrl: '', customLinks: []
  };
  const before = JSON.stringify(buildProjectFile(source, { fileName: 'a', savedAt: 'S' }));
  const withEmpty = JSON.stringify(buildProjectFile({ ...source, parts: normalizeParts(null) }, { fileName: 'a', savedAt: 'S' }));
  assert.equal(withEmpty, before, '빈 parts 가 파일에 새어 나갔다 — 저장할 때 늘 `parts: []` 를 내보내면 여기가 붉다');
  assert.ok(!before.includes('"parts"'));

  // parts 가 없는 옛 파일을 열었다 다시 저장해도 parts 키가 생기지 않는다(등록표의 optional 이 빠지면 여기가 잡는다)
  const opened = normalizeProject(V1_FILE, { ids: { uid: () => 'x' }, defaultCategories: DEFAULT_CATEGORIES });
  assert.deepEqual(opened.parts, []);
  const resaved = buildProjectFile({ ...V1_FILE, ...opened }, { fileName: 'demo', savedAt: 'S' });
  assert.equal('parts' in resaved, false, '옛 파일을 열었다 저장하자 parts 키가 생겼다');

  // 값이 있으면 맨 뒤에 붙는다(키 순서 = 바이트 순서)
  const filled = buildProjectFile({ ...source, parts: [{ name: 'A', startRow: 1, endRow: 2, color: '#38bdf8' }] }, { fileName: 'a', savedAt: 'S' });
  assert.deepEqual(Object.keys(filled).slice(-1), ['parts']);
  assert.deepEqual(filled.parts, [{ name: 'A', startRow: 1, endRow: 2, color: '#38bdf8' }]);
});

test('media: normalizeMedia 는 손상된 입력을 기본값으로 접고 isEmptyMedia 가 그것을 알아본다', () => {
  for (const bad of [null, undefined, 42, '문자열', [], { tempo: 'x', source: 7 }]) {
    assert.deepEqual(normalizeMedia(bad), DEFAULT_MEDIA, `${JSON.stringify(bad)} 가 기본값으로 안 접혔다`);
    assert.equal(isEmptyMedia(bad), true);
    assert.equal(serializeMedia(bad), null);
  }
  // 모르는 kind·빈 url 은 소스 없음이다(오류가 아니다).
  assert.equal(normalizeMediaSource({ kind: 'vimeo', url: 'x' }), null);
  assert.equal(normalizeMediaSource({ kind: 'youtube', url: '' }), null);
  assert.deepEqual(normalizeMediaSource({ kind: 'youtube', url: 'u', 잡음: 1 }), { kind: 'youtube', url: 'u' });

  // bpm 0(미설정)이어도 앵커를 옮겼으면 비어 있지 않다 — 사용자가 찍은 값이라 저장해야 한다.
  assert.equal(isEmptyMedia({ tempo: { anchorSec: 3 } }), false);
  assert.equal(isEmptyMedia({ source: { kind: 'youtube', url: 'u' } }), false);
  // 언제나 새 객체다(스냅샷이 store 와 객체를 공유하면 undo 가 죽는다).
  const src = { tempo: { bpm: 100 }, source: { kind: 'youtube', url: 'u' } };
  assert.notEqual(normalizeMedia(src).tempo, src.tempo);
  assert.notEqual(normalizeMedia(src).source, src.source);
});

test('media: media 가 없는 옛 파일이 지금과 똑같이 열리고 왕복해도 커지지 않는다', () => {
  // V1_FILE 에는 media 가 아예 없다 — 이 기능이 들어오기 전의 파일이다.
  assert.equal('media' in V1_FILE, false);

  const res = migrateProjectFile(V1_FILE, { now: () => '1970-01-01T00:00:00.000Z' });
  assert.equal(res.ok, true);
  assert.equal(res.value.doc.media, null, '없던 것을 날조하지 않는다');

  const flat = { ...res.value, ...res.value.doc };
  const normalized = normalizeProject(flat, { ids: counterEnv() });
  assert.notEqual(normalized, null, '옛 파일이 열리지 않았다');
  assert.deepEqual(normalized.media, DEFAULT_MEDIA, 'media 가 없으면 미설정으로 떨어져야 한다');

  // 열었다 다시 저장했을 때 media 키가 생기지 않아야 한다(= 바이트가 안 늘어난다).
  const resaved = buildProjectFile({
    rows: normalized.rows, cols: normalized.cols, categories: normalized.categories,
    moveLibrary: normalized.moveLibrary, placements: normalized.placements, routines: normalized.routines,
    ...toLinkBundle(flat), media: normalized.media
  }, { fileName: 'demo', savedAt: 'S' });
  assert.equal('media' in resaved, false);
});

test('media: 우리가 쓴 media 블록은 v1→v2 왕복에서 살아남는다', () => {
  const withMedia = {
    ...V1_FILE,
    media: { tempo: { bpm: 180, beatsPerCount: 2, anchorSec: 1.5, anchorCount: 8 }, source: { kind: 'youtube', url: 'https://youtu.be/abc' } }
  };
  const res = migrateProjectFile(withMedia, { now: () => '1970-01-01T00:00:00.000Z' });
  assert.deepEqual(res.value.doc.media, withMedia.media, '최상위 media:[] 가 우리 블록을 덮어썼다');
  assert.deepEqual(res.value.mediaRefs, [], '최상위 MediaRef 목록은 v3 에서 mediaRefs 로 이름을 바꿨다(RM-29)');
  assert.equal('media' in res.value, false, '최상위 media 자리가 비었다 — 이름이 겹치지 않는다');

  // readProjectData 의 되펼치기에서는 doc 쪽이 이긴다 — 우리가 읽고 싶은 값이 나온다.
  const flat = { ...res.value, ...res.value.doc };
  // 메모리 안의 Tempo 는 언제나 points 를, MediaBlock 은 언제나 markers 를 가진다(비어 있으면 []).
  // 파일에는 빈 points·markers 가 쓰이지 않는다(아래 테스트).
  // ⚠ 2026-09-12: 옛 평평한 모양은 **클립 하나**로 감싸여 들어온다(이름은 기본값 `테이크 1`).
  // ⚠ 2026-09-20: 메모리 안의 클립은 `takenAt`·`note` 를 언제나 가진다(모르면 빈 문자열).
  //   파일에는 비어 있으면 안 쓰인다 — 그 대조는 아래 `저장 바이트` 테스트가 한다.
  assert.deepEqual(normalizeProject(flat, { ids: counterEnv() }).media, {
    activeId: 'yt:https://youtu.be/abc',
    clips: [{
      id: 'yt:https://youtu.be/abc',
      name: '테이크 1',
      takenAt: '',
      note: '',
      source: withMedia.media.source,
      tempo: { ...withMedia.media.tempo, points: [] },
      markers: []
    }]
  });
});

test('snapshot: applySnapshot(main) 은 media 가 없는 옛 스냅샷도 미설정으로 되돌린다', () => {
  const legacy = JSON.stringify({ rows: 8, cols: 8, placements: [], moveLibrary: [], categories: {}, routines: [] });
  assert.deepEqual(applySnapshot(legacy, { kind: 'main' }).media, DEFAULT_MEDIA);
  // 루틴 패치에는 media 가 없어야 한다(루틴 보드에는 시간 매핑이 없다).
  const routineSnap = JSON.stringify({ rows: 4, cols: 8, placements: [] });
  assert.equal('media' in applySnapshot(routineSnap, { kind: 'routine' }), false);

  // pickUndoFields 는 media 를 **값으로 복제**한다(스냅샷이 지금 값을 따라가면 undo 가 죽는다).
  const state = {
    rows: 8, cols: 8, placements: [], moveLibrary: [], categories: {}, routines: [],
    links: LINKS_SAMPLE(), media: normalizeMedia({ tempo: { bpm: 120, beatsPerCount: 1, anchorSec: 0, anchorCount: 0 }, source: null })
  };
  const picked = pickUndoFields(state);
  state.media.clips[0].tempo.bpm = 999;
  assert.equal(activeClipOf(picked.media).tempo.bpm, 120, '스냅샷이 현재 상태를 따라 변했다 — 얕은 복제다');
});

// ─────────────────────────────────────────────────────────────────────────────
// In/Out · 마커 · 잘라내기(2026-09-10) — 마커는 안무의 일부(media), In/Out 은 화면 상태(session)
// ─────────────────────────────────────────────────────────────────────────────

import { normalizeMarkers, addMarker as addMarkerOf, removeMarker as removeMarkerOf, shiftMarkersForTrim, markerIdOf, markersAt } from '../../src/domain/markers.js';
import { shiftTempo } from '../../src/domain/tempo.js';
import { createClipServer } from '../../src/adapters/clipServer.js';
import { formatRange } from '../../src/ui/videoPanel.js';

test('markers: normalizeMarkers 는 쓰레기를 거르고 뒤집힌 구간을 세우며 inSec 순으로 정렬한다', () => {
  const out = normalizeMarkers([
    null, 'x', { inSec: 'a', outSec: 2, fromCount: 0, toCount: 8 },           // 숫자 아님
    { inSec: 5, outSec: 5, fromCount: 0, toCount: 8 },                        // 길이 0 (초)
    { inSec: 1, outSec: 2, fromCount: 8, toCount: 8 },                        // 길이 0 (카운트)
    { inSec: 20, outSec: 10, fromCount: 16, toCount: 8, label: 7 },           // 뒤집힘 → 세운다
    { inSec: 2, outSec: 4.5, fromCount: 0.4, toCount: 7.6 }                   // 카운트는 정수로
  ]);
  assert.deepEqual(out.map(m => [m.inSec, m.outSec, m.fromCount, m.toCount, m.label]),
    [[2, 4.5, 0, 8, ''], [10, 20, 8, 16, '7']]);
  assert.equal(out[0].id, markerIdOf(out[0]), 'id 는 값에서 결정론적으로 만든다');
  // 같은 id(같은 구간·같은 시각)는 뒤의 것이 이긴다.
  const dup = normalizeMarkers([{ inSec: 1, outSec: 2, fromCount: 0, toCount: 8, label: 'a' }, { inSec: 1, outSec: 3, fromCount: 0, toCount: 8, label: 'b' }]);
  assert.equal(dup.length, 1);
  assert.equal(dup[0].label, 'b');
});

test('markers: addMarker 는 모양이 틀리면 null 이고 removeMarker·markersAt 이 짝을 이룬다', () => {
  assert.equal(addMarkerOf([], { inSec: 1 }), null);
  const one = addMarkerOf([], { inSec: 1, outSec: 3, fromCount: 0, toCount: 8, label: '찰스턴' });
  const two = addMarkerOf(one, { inSec: 3, outSec: 6, fromCount: 8, toCount: 16 });
  assert.equal(two.length, 2);
  assert.deepEqual(markersAt(two, 2.5).map(m => m.label), ['찰스턴']);
  assert.deepEqual(markersAt(two, 3), [two[1]], 'outSec 은 배타적');
  assert.deepEqual(markersAt(two, 'x'), []);
  assert.equal(removeMarkerOf(two, one[0].id).length, 1);
  assert.equal(removeMarkerOf(two, 'nope').length, 2);
});

test('markers: shiftMarkersForTrim 은 잘린 구간 밖은 버리고 걸친 것은 잘라 넣은 뒤 In 만큼 당긴다', () => {
  const list = normalizeMarkers([
    { inSec: 0, outSec: 5, fromCount: 0, toCount: 8 },      // 앞에서 걸침 → [10,5)? 아니, 겹치지 않음(out 5 <= in 10) → 버림
    { inSec: 8, outSec: 14, fromCount: 8, toCount: 16 },    // 앞에 걸침 → [10,14) → [0,4)
    { inSec: 15, outSec: 20, fromCount: 16, toCount: 24 },  // 안 → [5,10)
    { inSec: 28, outSec: 35, fromCount: 24, toCount: 32 },  // 뒤에 걸침 → [28,30) → [18,20)
    { inSec: 40, outSec: 50, fromCount: 32, toCount: 40 }   // 뒤 → 버림
  ]);
  const out = shiftMarkersForTrim(list, 10, 30);
  assert.deepEqual(out.map(m => [m.inSec, m.outSec, m.fromCount, m.toCount]), [[0, 4, 8, 16], [5, 10, 16, 24], [18, 20, 24, 32]]);
  assert.notEqual(out[1].id, list[2].id, '시각이 바뀌었으니 다른 마커다');
  assert.deepEqual(shiftMarkersForTrim(list, 30, 10), list, '뒤집힌 인자는 아무것도 하지 않는다');
});

test('tempo: shiftTempo 는 앵커와 보정점의 초만 같은 만큼 밀고 bpm·카운트는 그대로다', () => {
  const t = normalizeTempo({ bpm: 120, beatsPerCount: 2, anchorSec: 12, anchorCount: 0, points: [{ count: 8, sec: 20 }, { count: 16, sec: 28.5 }] });
  const s = shiftTempo(t, -10);
  assert.equal(s.bpm, 120);
  assert.equal(s.beatsPerCount, 2);
  assert.equal(s.anchorSec, 2);
  assert.equal(s.anchorCount, 0);
  assert.deepEqual(s.points, [{ count: 8, sec: 10 }, { count: 16, sec: 18.5 }]);
  // 미설정(bpm 0)이어도 앵커 초는 민다.
  assert.equal(shiftTempo({ anchorSec: 5 }, -3).anchorSec, 2);
  assert.equal(shiftTempo(t, 'x').anchorSec, 12, '유한하지 않은 delta 는 0');
});

test('media: 마커는 영상 하나에 살고, 비어 있으면 파일에 쓰이지 않으며, 있으면 왕복한다', () => {
  // ⚠ 2026-09-12: 마커는 media 바로 아래가 아니라 **클립 안**에 있다 — "영상의 12.3초"라는 뜻이라
  //   영상이 바뀌면 함께 가야 한다.
  assert.deepEqual(activeClipOf(normalizeMedia(null)).markers, []);
  assert.equal(isEmptyMedia({ markers: [] }), true);
  assert.equal(isEmptyMedia({ markers: [{ inSec: 0, outSec: 1, fromCount: 0, toCount: 8 }] }), false);
  const plain = serializeMedia({ tempo: { bpm: 120 }, source: null });
  assert.equal('markers' in plain.clips[0], false, '빈 마커는 키째로 빠진다');
  const withMk = serializeMedia({ tempo: { bpm: 120 }, source: null, markers: [{ inSec: 1, outSec: 2, fromCount: 0, toCount: 8, label: 'a' }] });
  assert.equal(Object.keys(withMk).join(','), 'activeId,clips', 'MEDIA_FIELDS 순서');
  assert.equal(Object.keys(withMk.clips[0]).join(','), 'id,name,source,tempo,markers', 'CLIP_FIELDS 순서');
  assert.deepEqual(activeClipOf(normalizeMedia(withMk)).markers, withMk.clips[0].markers);
});

test('videoCommands: In/Out·반복은 화면 상태라 media 를 건드리지 않고, 뒤집힌 지점은 반대편을 비운다', () => {
  const store = createStore();
  const before = JSON.stringify(store.get().media);
  assert.deepEqual(VideoCmd.setInPoint(store, { sec: 10 }), { video: true });
  assert.equal(VideoCmd.inOutRange(store), null, 'Out 이 없다');
  VideoCmd.setOutPoint(store, { sec: 20 });
  assert.deepEqual(VideoCmd.inOutRange(store), { inSec: 10, outSec: 20 });
  // Out 보다 뒤에 In 을 찍으면 Out 이 비워진다(조용히 뒤집지 않는다).
  VideoCmd.setInPoint(store, { sec: 25 });
  assert.equal(VideoCmd.panelState(store).outSec, null);
  assert.equal(VideoCmd.panelState(store).inSec, 25);
  VideoCmd.setOutPoint(store, { sec: 5 });
  assert.equal(VideoCmd.panelState(store).inSec, null, 'In 보다 앞에 Out 을 찍으면 In 이 비워진다');
  assert.deepEqual(VideoCmd.setInOut(store, { inSec: 3, outSec: 1 }), NONE);
  VideoCmd.setInOut(store, { inSec: 1, outSec: 3 });
  assert.deepEqual(VideoCmd.setLoop(store), { video: true });
  assert.equal(VideoCmd.panelState(store).loop, true);
  assert.deepEqual(VideoCmd.setLoop(store, { loop: true }), NONE, '같은 값은 헛렌더가 없다');
  VideoCmd.clearInOut(store);
  assert.equal(VideoCmd.inOutRange(store), null);
  assert.equal(JSON.stringify(store.get().media), before, 'media 는 그대로');
  assert.deepEqual(VideoCmd.setInPoint(store, { sec: NaN }), NONE);
});

test('videoCommands: 마커는 In~Out 과 카운트 구간으로 만들어 media 에 들어가고 undo 를 탄다', () => {
  const store = createStore();
  const hist = History.createHistory(store, { storage: fakeLinkStorage() });
  assert.deepEqual(VideoCmd.addMarker(store, { fromCount: 0, toCount: 8 }), NONE, 'In/Out 이 없으면 만들지 않는다');
  VideoCmd.setInOut(store, { inSec: 10, outSec: 14 });
  History.commit(hist, 'main');
  assert.deepEqual(VideoCmd.addMarker(store, { fromCount: 0, toCount: 8, label: '찰스턴' }), { video: true });
  History.commit(hist, 'main');
  const [m] = VideoCmd.mediaState(store).markers;
  assert.deepEqual([m.inSec, m.outSec, m.fromCount, m.toCount, m.label], [10, 14, 0, 8, '찰스턴']);
  assert.equal(VideoCmd.inOutRange(store).inSec, 10, 'In/Out 은 마커를 만든 뒤에도 남는다(같은 구간을 다른 마디에도 맵핑할 수 있다)');
  // 소스·템포를 바꿔도 마커는 살아남는다(setMedia 가 블록을 통째로 갈아 끼우므로 실수하기 쉬운 자리다).
  VideoCmd.setSource(store, { url: 'https://youtu.be/x' });
  VideoCmd.setTempo(store, { tempo: { bpm: 120 } });
  VideoCmd.reanchorTo(store, { count: 0, sec: 1 });
  VideoCmd.clearTempo(store);
  assert.equal(VideoCmd.mediaState(store).markers.length, 1);
  // 되돌리기 — 소스·템포 변경은 커밋하지 않았으므로 마커를 넣기 전 스냅샷으로 돌아간다.
  History.undo(hist, 'main');
  assert.equal(VideoCmd.mediaState(store).markers.length, 0);
  History.redo(hist, 'main');
  assert.equal(VideoCmd.mediaState(store).markers.length, 1);
  assert.deepEqual(VideoCmd.removeMarker(store, { id: 'nope' }), NONE);
  assert.deepEqual(VideoCmd.removeMarker(store, { id: m.id }), { video: true });
  assert.deepEqual(VideoCmd.clearMarkers(store), NONE);
  // 저장 파일에는 마커가 실리고, 없으면 키가 없다.
  VideoCmd.addMarkerAt(store, { inSec: 1, outSec: 2, fromCount: 8, toCount: 16 });
  assert.equal(serializeMedia(store.get().media).clips[0].markers.length, 1);
  VideoCmd.clearMarkers(store);
  assert.equal('markers' in (serializeMedia(store.get().media) || {}).clips[0], false);
});

test('videoCommands: applyMarkerToTempo 는 bpm 이 없으면 두 점 앵커로, 있으면 보정점 둘로 넣고 어긋나면 둘 다 넣지 않는다', () => {
  const store = createStore();
  // 8카운트가 4초 → 1카운트 0.5초 → 120bpm(1카운트 = 1박).
  VideoCmd.addMarkerAt(store, { inSec: 10, outSec: 14, fromCount: 0, toCount: 8 });
  const [m] = VideoCmd.mediaState(store).markers;
  assert.deepEqual(VideoCmd.applyMarkerToTempo(store, { id: m.id }), { video: true });
  let t = VideoCmd.mediaState(store).tempo;
  assert.equal(t.bpm, 120);
  assert.equal(t.anchorSec, 10);
  assert.equal(t.anchorCount, 0);
  assert.deepEqual(t.points, []);
  // 이제 bpm 이 있으니 다음 마커는 보정점 둘이 된다.
  VideoCmd.addMarkerAt(store, { inSec: 20, outSec: 25, fromCount: 16, toCount: 24 });
  const m2 = VideoCmd.mediaState(store).markers[1];
  assert.deepEqual(VideoCmd.applyMarkerToTempo(store, { id: m2.id }), { video: true });
  t = VideoCmd.mediaState(store).tempo;
  assert.deepEqual(t.points, [{ count: 16, sec: 20 }, { count: 24, sec: 25 }]);
  // 어긋난 마커(앞 카운트인데 뒤 시각) — 둘 다 넣지 않고 rejected.
  VideoCmd.addMarkerAt(store, { inSec: 30, outSec: 33, fromCount: 8, toCount: 12 });
  const m3 = VideoCmd.mediaState(store).markers.find(x => x.fromCount === 8);
  const res = VideoCmd.applyMarkerToTempo(store, { id: m3.id });
  assert.equal(res.rejected, true);
  assert.deepEqual(VideoCmd.mediaState(store).tempo.points, t.points, '반만 들어가지 않았다');
  assert.deepEqual(VideoCmd.applyMarkerToTempo(store, { id: 'nope' }), NONE);
});

test('videoCommands: applyTrim 은 새 클립을 소스로 삼고 템포·마커의 시각을 In 만큼 당기며 In/Out 을 비운다', () => {
  const store = createStore();
  VideoCmd.setFileSource(store, { name: 'take.mov', path: 'video-clip/p/take.mov' });
  VideoCmd.setTempo(store, { tempo: { bpm: 120, anchorSec: 12, anchorCount: 0 } });
  VideoCmd.addTempoPoint(store, { count: 16, sec: 21 });
  VideoCmd.addMarkerAt(store, { inSec: 12, outSec: 16, fromCount: 0, toCount: 8, label: 'a' });
  VideoCmd.addMarkerAt(store, { inSec: 40, outSec: 44, fromCount: 32, toCount: 40, label: '밖' });
  VideoCmd.setInOut(store, { inSec: 10, outSec: 30 });
  assert.deepEqual(VideoCmd.applyTrim(store, { name: 'x.mp4', path: 'p', inSec: 30, outSec: 10 }), NONE, '뒤집힌 구간은 거부');
  const dirty = VideoCmd.applyTrim(store, { name: 'take [0m10.0s-0m30.0s].mp4', path: 'video-clip/p/take [0m10.0s-0m30.0s].mp4', inSec: 10, outSec: 30 });
  assert.deepEqual(dirty, { video: true });
  const media = VideoCmd.mediaState(store);
  assert.deepEqual(media.source, { kind: 'file', name: 'take [0m10.0s-0m30.0s].mp4', path: 'video-clip/p/take [0m10.0s-0m30.0s].mp4' });
  assert.equal(media.tempo.bpm, 120);
  assert.equal(media.tempo.anchorSec, 2);
  assert.deepEqual(media.tempo.points, [{ count: 16, sec: 11 }]);
  assert.deepEqual(media.markers.map(m => [m.inSec, m.outSec, m.label]), [[2, 6, 'a']], '잘린 구간 밖의 마커는 버린다');
  assert.equal(VideoCmd.inOutRange(store), null);
  assert.equal(VideoCmd.panelState(store).loop, false);
});

test('clipServer: probe 는 ffmpeg 유무를 알리고 trim 은 성공·실패를 ok 로 돌려준다(던지지 않는다)', async () => {
  const calls = [];
  const fake = async (url, init = {}) => {
    calls.push({ url, init });
    if (url.endsWith('/api/health')) return { ok: true, json: async () => ({ ok: true, mode: 'server', root: '/r', subdir: 'video-clip', dir: '/r/video-clip', ffmpeg: true }) };
    if (url.endsWith('/api/clips/trim')) {
      const body = JSON.parse(init.body);
      if (body.inSec >= body.outSec) return { ok: false, status: 400, json: async () => ({ ok: false, error: 'bad range' }) };
      return { ok: true, status: 201, json: async () => ({ ok: true, path: 'video-clip/p/a [0m1.0s-0m2.0s].mp4', name: 'a [0m1.0s-0m2.0s].mp4', url: '/clips/x', durationSec: 1 }) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const api = createClipServer({ fetchImpl: fake });
  const cfg = await api.probe();
  assert.equal(cfg.ffmpeg, true);
  const good = await api.trim('video-clip/p/a.mov', 1, 2);
  assert.equal(good.ok, true);
  assert.equal(good.name, 'a [0m1.0s-0m2.0s].mp4');
  assert.equal(calls[1].init.method, 'POST');
  assert.deepEqual(JSON.parse(calls[1].init.body), { path: 'video-clip/p/a.mov', inSec: 1, outSec: 2 });
  const bad = await api.trim('video-clip/p/a.mov', 2, 1);
  assert.deepEqual(bad, { ok: false, error: 'bad range' });
  const boom = await createClipServer({ fetchImpl: async () => { throw new Error('down'); } }).trim('p', 0, 1);
  assert.equal(boom.ok, false);
  assert.equal((await createClipServer({ fetchImpl: null }).trim('p', 0, 1)).ok, false);
  // ffmpeg 필드가 없는 옛 서버는 false 다.
  const old = createClipServer({ fetchImpl: async () => ({ ok: true, json: async () => ({ ok: true, mode: 'server', root: '/r', subdir: 's', dir: '/r/s' }) }) });
  assert.equal((await old.probe()).ffmpeg, false);
});

/**
 * 탭의 품질을 **카운트 단위로** 옮기는 두 함수. 화면이 "BPM 175.2 대 174.8" 대신
 * "표 끝에서 1.0카운트" 라고 말할 수 있는 근거다 — 사람이 고를 수 있는 단위가 그쪽이다.
 */
test('tempo: tapSpread 는 고른 탭에 0, 흔들린 탭에 양수를 준다', () => {
  assert.equal(tapSpread([0, 0.5, 1.0, 1.5]), 0);
  assert.ok(tapSpread([0, 0.4, 1.0, 1.5]) > 0.1);
  // 간격이 둘은 있어야 흔들림을 말한다(탭 3번).
  assert.equal(tapSpread([0, 0.5]), null);
  assert.equal(tapSpread([0, 0.5, 0.5]), null, '뒤로 가거나 멈춘 탭은 읽지 않는다');
  assert.equal(tapSpread('아니다'), null);
});

test('tempo: driftCounts 는 BPM 차이를 표 끝의 카운트로 옮긴다', () => {
  // 0.2% 차이 × 416카운트 ≈ 0.95카운트 — 한 칸 가까이 밀린다.
  const d = driftCounts(175.2, 174.8, 416);
  assert.ok(d > 0.9 && d < 1.0, `기대 ~0.95, 실제 ${d}`);
  assert.equal(driftCounts(175, 175, 416), 0);
  // 같은 차이라도 짧은 표에서는 아무도 못 느낀다 — 그것이 이 함수가 존재하는 이유다.
  assert.ok(driftCounts(175.2, 174.8, 8) < 0.02);
  assert.equal(driftCounts(0, 175, 416), null);
  assert.equal(driftCounts(175, 175, 0), null);
});

/**
 * 작업 차례 기록. **표본이 모자라면 아무 말도 하지 않는다**가 이 표의 전부다 —
 * 한 번 눌러 본 길을 "늘 하는 일"로 내세우면 처음 한 실수가 그대로 굳는다.
 */
/**
 * 테마. **기본값은 표식을 쓰지 않는다** — 그래야 고른 적 없는 사람의 화면이 이 기능이 들어오기
 * 전과 한 픽셀도 다르지 않다(CSS 가 `:root[data-theme="…"]` 로만 걸린다).
 */
/**
 * 단계별 할 일. **빈 표는 파일에 실리지 않는다** — 한 번도 안 적은 사람의 저장 바이트가
 * 이 기능이 들어오기 전과 같아야 한다(media·phrasing 과 같은 규약).
 */
test('stepTodos: 빈 글은 버리고, 마지막을 지우면 그 단계의 열쇠도 사라진다', () => {
  let t = {};
  let n = 0;
  const uid = () => 't' + (++n);
  t = Todos.addTodo(t, 'step4', '  ', uid);
  assert.deepEqual(t, {}, '빈 할 일은 할 일이 아니다');
  t = Todos.addTodo(t, 'step4', '인트로 잘라내기', uid);
  t = Todos.addTodo(t, 'step4', '마커 다시', uid);
  assert.equal(Todos.openCount(t, 'step4'), 2);
  t = Todos.toggleTodo(t, 'step4', 't1');
  assert.equal(Todos.openCount(t, 'step4'), 1, '끝낸 것은 남은 수에서 빠진다');
  t = Todos.removeTodo(t, 'step4', 't1');
  t = Todos.removeTodo(t, 'step4', 't2');
  assert.deepEqual(t, {}, '마지막을 지우면 빈 배열이 아니라 열쇠째 사라진다');
  assert.equal(Todos.serializeStepTodos(t), null, '빈 표는 파일에 키를 만들지 않는다');
});

test('stepTodos: 바뀐 것이 없으면 **받은 표를 그대로** 돌려준다', () => {
  // 유스케이스가 이 참조 비교 하나로 헛 커밋을 거른다(헛 커밋은 Undo 를 더럽힌다).
  const t = Todos.addTodo({}, 'step1', '하나', () => 'a');
  assert.equal(Todos.toggleTodo(t, 'step1', '없는id'), t);
  assert.equal(Todos.removeTodo(t, 'step9', 'a'), t);
  assert.equal(Todos.clearDoneTodos(t, 'step1'), t, '끝낸 것이 없으면 정리할 것도 없다');
});

test('stepTodos: 손상된 값을 흡수하고 단계마다 상한을 지킨다', () => {
  assert.deepEqual(Todos.normalizeStepTodos(null), {});
  assert.deepEqual(Todos.normalizeStepTodos({ s: [{ text: '' }, { text: '살아남는다' }] }),
    { s: [{ id: '', text: '살아남는다', done: false }] });
  let big = {};
  for (let i = 0; i < Todos.MAX_TODOS_PER_STEP + 5; i++) big = Todos.addTodo(big, 's', 'x' + i, () => 'id' + i);
  assert.equal(big.s.length, Todos.MAX_TODOS_PER_STEP);
});

/** 길은 좌표만 만든다 — 색도 애니메이션도 CSS 의 몫이라, 값으로 검사할 수 있다. */
test('flowTrack: 마디는 고르게 놓이고 길은 닫힌 리본을 함께 준다', () => {
  const t = Track.flowTrack({ width: 1000, height: 96, count: 6 });
  assert.equal(t.points.length, 6);
  const gaps = t.points.slice(1).map((p, i) => Math.round(p.x - t.points[i].x));
  assert.equal(new Set(gaps).size, 1, '가로 간격이 고르지 않으면 읽기가 어렵다');
  assert.ok(t.points.every(p => p.y > 0 && p.y < 96), '마디가 그릴 칸을 벗어났다');
  assert.ok(t.center.startsWith('M'));
  assert.ok(t.ribbon.endsWith('Z'), '리본은 닫힌 도형이어야 칠해진다');
  // 못 그릴 크기는 조용히 null — 화면이 아직 안 그려졌을 때 0 으로 나누지 않는다.
  assert.equal(Track.flowTrack({ width: 0, height: 96, count: 6 }), null);
  assert.equal(Track.flowTrack({ width: 400, height: 96, count: 1 }), null);
  assert.equal(Track.flowTrack({ width: NaN, height: 96, count: 6 }), null);
});

/**
 * 테마의 마디(지름 34px)와 그 아래 이름(여백 4 + 줄 14)이 띠 높이를 넘으면 `overflow:hidden` 인 띠가 잘라
 * 이름이 사라진다(RM-58). 띠가 낮으면 활을 낮춰서라도 띠 안에 넣는다 — 띠는 늘이지 않는다(결정 2026-11-03).
 */
test('[RM-58 요구 1] flowTrack: 마디와 이름이 띠 높이 안에 든다', () => {
  const cases = [
    { height: 104 }, { height: 60 },
    // 40 에는 기본 마디(34) + 이름(18) 이 들어갈 수 없다 — 작은 마디로 셈만 잰다.
    { height: 40, nodeR: 8, labelH: 12 }
  ];
  for (const c of cases) {
    const nodeR = c.nodeR ?? Track.FLOW_NODE_R;
    const labelH = c.labelH ?? Track.FLOW_LABEL_H;
    for (let count = 2; count <= 6; count++) {
      const t = Track.flowTrack({ width: 1068, count, ...c });
      for (const p of t.points) {
        assert.ok(p.y - nodeR >= 0, `높이 ${c.height} · 마디 ${count}: 마디 위가 띠 위로 나갔다(y=${p.y})`);
        assert.ok(p.y + nodeR + labelH <= c.height, `높이 ${c.height} · 마디 ${count}: 이름이 띠 아래로 나갔다(y=${p.y})`);
      }
    }
  }
  // 104(지금 테마 띠)에서는 그림이 그대로다 — 끝 마디가 가운데 마디보다 아래, 활 26px.
  const t = Track.flowTrack({ width: 1068, height: 104, count: 3 });
  assert.deepEqual(t.points.map(p => Math.round(p.y)), [65, 39, 65]);
  // 60 에서는 활이 낮아질 뿐 여전히 가운데가 솟는다.
  const low = Track.flowTrack({ width: 1068, height: 60, count: 3 });
  assert.ok(low.points[1].y < low.points[0].y, '낮은 띠에서도 가운데 마디가 솟아야 한다');
  // 마디와 이름이 아예 안 들어가는 띠는 마디를 띠 위에 붙인다 — 마디가 보이는 것이 이름보다 먼저다.
  const tiny = Track.flowTrack({ width: 1068, height: 30, count: 3 });
  assert.ok(tiny.points.every(p => p.y === Track.FLOW_NODE_R), '못 담는 띠에서는 마디를 위에 붙인다');
  // 기본 테마(마디 · 이름 몫 0)는 RM-58 전과 같은 좌표다 — 낮은 줄(43px)에서도 활이 그대로다(요구 4).
  const basic = Track.flowTrack({ width: 1068, height: 43, count: 3, nodeR: 0, labelH: 0 });
  assert.deepEqual(basic.points.map(p => Math.round(p.y * 100) / 100), [27.95, 15.05, 27.95]);
});

test('themes: 모르는 값은 기본으로 떨어지고, 기본은 표식이 없다', () => {
  assert.equal(Themes.normalizeTheme('neon'), 'neon');
  assert.equal(Themes.normalizeTheme('없는테마'), Themes.DEFAULT_THEME);
  assert.equal(Themes.normalizeTheme(null), Themes.DEFAULT_THEME);
  assert.equal(Themes.normalizeTheme(42), Themes.DEFAULT_THEME);
  assert.equal(Themes.themeAttr('neon'), 'neon');
  assert.equal(Themes.themeAttr('basic'), '', '기본은 빈 문자열 — 호출부가 속성을 지운다');
  assert.equal(Themes.themeAttr('쓰레기'), '');
  // 목록에 id 가 겹치면 고르는 화면이 둘 중 하나를 못 보인다.
  const ids = Themes.THEMES.map(t => t.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes(Themes.DEFAULT_THEME), '기본값이 목록에 없으면 되돌릴 길이 없다');
});

test('flowStats: 같은 길을 충분히 갔을 때만 다음을 짚어 준다', () => {
  let s = {};
  for (let i = 0; i < 4; i++) s = Flow.noteTransition(s, 'step2', 'step3');
  assert.equal(Flow.nextAfter(s, 'step2'), null, '넷은 아직 우연과 구분되지 않는다');
  s = Flow.noteTransition(s, 'step2', 'step3');
  assert.equal(Flow.nextAfter(s, 'step2').id, 'step3', '다섯 번째에 말한다');
  // 1등이 절반을 넘지 못하면 말하지 않는다 — 셋으로 갈린 길에 `다음` 을 붙이면 늘 틀린 안내가 된다.
  let split = {};
  for (let i = 0; i < 3; i++) split = Flow.noteTransition(split, 'step3', 'step4');
  for (let i = 0; i < 3; i++) split = Flow.noteTransition(split, 'step3', 'step5');
  assert.equal(Flow.nextAfter(split, 'step3'), null);
});

test('flowStats: 같은 버튼을 이어 누른 것은 차례가 아니다', () => {
  const s = Flow.noteTransition({}, 'capture', 'capture');
  assert.deepEqual(s, {}, '`끊기` 연타가 표를 더럽히면 안 된다');
});

test('flowStats: 손상된 값을 흡수하고 표가 무한히 자라지 않는다', () => {
  assert.deepEqual(Flow.normalizeFlowStats(null), {});
  assert.deepEqual(Flow.normalizeFlowStats({ a: { b: -2, c: 'x', d: 3 } }), { a: { d: 3 } });
  let s = {};
  for (let i = 0; i < Flow.MAX_NEXT_PER_ID + 5; i++) {
    for (let k = 0; k <= i; k++) s = Flow.noteTransition(s, 'from', `to${i}`);
  }
  assert.ok(Object.keys(s.from).length <= Flow.MAX_NEXT_PER_ID);
  assert.ok(Flow.topTransitions(s, 3).length <= 3);
});

test('videoPanel: formatRange 는 같은 행이면 짧게, 행을 넘으면 양 끝을 말한다', () => {
  assert.equal(formatRange(0, 8, 8), '8x1의 1~8카운트');
  assert.equal(formatRange(2, 3, 8), '8x1의 3카운트');
  assert.equal(formatRange(6, 12, 8), '8x1의 7카운트 ~ 8x2의 4카운트');
  assert.equal(formatRange(-8, 0, 8), 'intro의 1~8카운트');
});

// ─────────────────────────────────────────────────────────────────────────────
// 자세 분석(2026-09-10) — 관절 각도 · 인물 잇기 · 가동 범위.
// 모델(MediaPipe 등)은 어댑터의 몫이라 여기 없다. 아래는 전부 "점이 주어졌을 때" 의 순수 계산이다.
// ─────────────────────────────────────────────────────────────────────────────

import {
  angleAt, torsoTilt, jointAngles, spaceOf, boxOf, centroidOf,
  JOINT_SPECS, JOINT_PAIRS, MEASURE_KEYS, TORSO_TILT, measureLabel
} from '../../src/domain/pose.js';
import {
  assertPoseEstimator, isPoseEstimator, POSE_ESTIMATOR_MEMBERS,
  normalizePosePoint, normalizePoseFrame, normalizePoseFrames,
  makePoseRecord, normalizePoseRecord, POSE_RECORD_FORMAT
} from '../../src/ports/pose.js';
import {
  subjectCounts, isSinglePerson, autoAnchors, pickSubjectAt, buildTracks, framesOfTrack,
  trackIdOf, MAX_JUMP, COAST_FRAMES
} from '../../src/domain/poseTracks.js';
import {
  summarize, summarizeByCount, seriesOf, symmetry, findings, compare, framesIn, DEFAULT_RULES,
  summaryRows, pairMarkersByLabel, compareTakes
} from '../../src/domain/rom.js';

/** 점 하나. [x, y, z, score] → PosePoint. */
const pt = (x, y, z = 0, score = 1) => ({ x, y, z, score });

/** 상자만 있으면 되는 사람(추적 테스트용). 중심 (cx, cy), 높이 h. */
function personAt(cx, cy, h = 0.4, score = 1) {
  const half = h / 2;
  return {
    points: {
      leftShoulder: pt(cx - 0.05, cy - half, 0, score), rightShoulder: pt(cx + 0.05, cy - half, 0, score),
      leftHip: pt(cx - 0.05, cy + half, 0, score), rightHip: pt(cx + 0.05, cy + half, 0, score)
    },
    world: null,
    score
  };
}

/** 팔꿈치 각이 원하는 값이 되도록 만든 사람. world 좌표로 준다. */
function armSubject(elbowDeg, score = 1) {
  const rad = (elbowDeg * Math.PI) / 180;
  return {
    points: {
      leftShoulder: pt(0, 0, 0, score), leftElbow: pt(0, 1, 0, score), leftWrist: pt(0, 2, 0, score),
      leftHip: pt(0, 2, 0, score), rightShoulder: pt(1, 0, 0, score), rightHip: pt(1, 2, 0, score)
    },
    world: {
      leftShoulder: pt(0, 0, 0), leftElbow: pt(0, 1, 0),
      // 팔꿈치에서 어깨 쪽 벡터는 (0,-1,0). 손목을 그 벡터에서 elbowDeg 만큼 돌린 자리에 둔다.
      leftWrist: pt(Math.sin(rad), 1 - Math.cos(rad), 0)
    },
    score
  };
}

test('pose: angleAt 은 직각·일직선·겹친 점을 각각 90°·180°·null 로 낸다', () => {
  assert.equal(Math.round(angleAt(pt(0, 0), pt(0, 1), pt(1, 1))), 90);
  assert.equal(Math.round(angleAt(pt(0, 0), pt(0, 1), pt(0, 2))), 180);
  assert.equal(Math.round(angleAt(pt(0, 0), pt(0, 1), pt(0, 0))), 0, '되접히면 0°');
  // 3차원에서도 같다 — z 만 다른 두 벡터의 직각.
  assert.equal(Math.round(angleAt(pt(1, 0, 0), pt(0, 0, 0), pt(0, 0, 1))), 90);
  assert.equal(angleAt(pt(0, 0), pt(0, 0), pt(1, 1)), null, '길이 0 인 변은 각이 없다(0 이 아니다)');
  assert.equal(angleAt(null, pt(0, 1), pt(1, 1)), null);
  assert.equal(angleAt(pt(0, 0), pt(0, 1), undefined), null);
});

test('pose: torsoTilt 는 y 축 방향 규약과 무관하게 곧추선 자세를 0° 로 낸다', () => {
  const upright = (yShoulder, yHip) => torsoTilt({
    leftShoulder: pt(-0.1, yShoulder), rightShoulder: pt(0.1, yShoulder),
    leftHip: pt(-0.1, yHip), rightHip: pt(0.1, yHip)
  });
  assert.equal(Math.round(upright(0, 1)), 0, 'y 가 아래로 자라는 모델');
  assert.equal(Math.round(upright(1, 0)), 0, 'y 가 위로 자라는 모델 — 같은 답이어야 한다');
  // 45° 기운 몸통.
  const leaned = torsoTilt({
    leftShoulder: pt(0.9, 0), rightShoulder: pt(1.1, 0),
    leftHip: pt(-0.1, 1), rightHip: pt(0.1, 1)
  });
  assert.equal(Math.round(leaned), 45);
  assert.equal(torsoTilt({ leftShoulder: pt(0, 0), rightShoulder: pt(1, 0) }), null, '엉덩이가 없으면 못 잰다');
});

test('pose: jointAngles 는 world 를 먼저 쓰고 신뢰도는 세 점 중 가장 낮은 값이다', () => {
  const s = armSubject(90);
  const { space, angles, scores } = jointAngles(s);
  assert.equal(space, 'world');
  assert.equal(Math.round(angles.leftElbow), 90);
  assert.equal(angles.rightElbow, null, 'world 에 오른팔이 없으면 각이 없다');
  assert.equal(scores.leftElbow, 1);

  // world 가 없으면 화면 좌표로 떨어지고 그 사실이 space 에 드러난다.
  const flat = { points: s.points, world: null, score: 1 };
  assert.equal(spaceOf(flat).space, 'screen');
  assert.equal(Math.round(jointAngles(flat).angles.leftElbow), 180, '화면 좌표의 팔은 일직선이다');

  // 세 점 중 하나만 흐려도 그 각의 신뢰도가 내려간다 — 평균에 넣을지 호출부가 이걸로 정한다.
  const dim = armSubject(90);
  dim.points.leftWrist = pt(0, 2, 0, 0.2);
  assert.equal(jointAngles(dim).scores.leftElbow, 0.2);
  assert.equal(MEASURE_KEYS.length, Object.keys(JOINT_SPECS).length + 1, '관절 + 몸통 기울기');
  assert.equal(measureLabel(TORSO_TILT), '상체 기울기');
  assert.equal(measureLabel('leftKnee'), '왼 무릎');
  assert.deepEqual(JOINT_PAIRS.map(([l]) => l).sort(),
    Object.keys(JOINT_SPECS).filter(k => JOINT_SPECS[k].side === 'left').sort());
});

test('pose: boxOf·centroidOf 는 흐린 점을 빼고 재고, 쓸 점이 없으면 null 이다', () => {
  const s = personAt(0.5, 0.5, 0.4);
  assert.deepEqual(centroidOf(s), { x: 0.5, y: 0.5 });
  assert.equal(Math.round(boxOf(s).h * 100), 40);
  // 화면 밖으로 나간 점(score 0)은 상자를 늘리지 않는다.
  s.points.leftWrist = pt(9, 9, 0, 0);
  assert.equal(Math.round(boxOf(s).h * 100), 40);
  assert.equal(boxOf({ points: { a: pt(0, 0, 0, 0) } }), null);
  assert.equal(centroidOf({ points: {} }), null);
});

test('ports/pose: 계약 검사와 정규화가 쓰레기를 전부 흡수한다', () => {
  const ok = { id: 'x', describe() {}, getState() {}, load() {}, analyze() {}, destroy() {} };
  assert.equal(isPoseEstimator(ok), true);
  for (const key of POSE_ESTIMATOR_MEMBERS) {
    const broken = { ...ok };
    delete broken[key];
    assert.equal(isPoseEstimator(broken), false, `${key} 를 빼도 통과했다`);
  }
  assert.throws(() => assertPoseEstimator({}, '가짜'), /가짜 계약 위반/);

  assert.equal(normalizePosePoint({ x: 'a', y: 1 }), null, '좌표가 숫자가 아니면 없는 점이다');
  assert.deepEqual(normalizePosePoint({ x: 1, y: 2 }), { x: 1, y: 2, z: 0, score: 1 });
  assert.equal(normalizePosePoint({ x: 1, y: 2, visibility: 0.4 }).score, 0.4, 'MediaPipe 의 visibility 도 받는다');
  assert.equal(normalizePosePoint({ x: 1, y: 2, score: 5 }).score, 1, '0..1 로 가둔다');

  assert.equal(normalizePoseFrame({ subjects: [] }), null, 'sec 이 없으면 프레임이 아니다');
  assert.deepEqual(normalizePoseFrame({ sec: 1, subjects: [{ points: {} }, null, 'x'] }).subjects, [],
    '점이 하나도 없는 사람은 목록에서 뺀다');
  // 시각 오름차순으로 세우고 같은 시각은 뒤의 것이 이긴다.
  const frames = normalizePoseFrames([
    { sec: 2, subjects: [{ points: { nose: { x: 0, y: 0 } } }] },
    { sec: 1, subjects: [{ points: { nose: { x: 1, y: 1 } } }] },
    { sec: 2, subjects: [{ points: { nose: { x: 9, y: 9 } } }] },
    'nope'
  ]);
  assert.deepEqual(frames.map(f => f.sec), [1, 2]);
  assert.equal(frames[1].subjects[0].points.nose.x, 9);
  assert.deepEqual(normalizePoseFrames(null), []);
});

test('poseTracks: 한 사람만 나오면 사용자가 아무것도 고르지 않아도 궤적이 선다', () => {
  const frames = [0, 1, 2].map(i => ({ sec: i, subjects: [personAt(0.3 + i * 0.05, 0.5)] }));
  assert.equal(isSinglePerson(frames), true);
  assert.deepEqual(subjectCounts(frames), { max: 1, framesWithMultiple: 0, total: 3 });
  assert.deepEqual(autoAnchors(frames), [{ sec: 0, subject: 0, id: 'p1' }]);

  const tracks = buildTracks(frames, []);         // 앵커 없이 불러도 자동으로 채운다
  assert.deepEqual(tracks.ids, ['p1']);
  assert.deepEqual(tracks.byFrame, [{ p1: 0 }, { p1: 0 }, { p1: 0 }]);
  assert.deepEqual(tracks.ambiguous, []);
  assert.deepEqual(tracks.lost, []);
});

test('poseTracks: 한 프레임이라도 둘이 잡히면 자동으로 고르지 않는다', () => {
  const frames = [
    { sec: 0, subjects: [personAt(0.3, 0.5)] },
    { sec: 1, subjects: [personAt(0.35, 0.5), personAt(0.9, 0.5)] }   // 뒤로 누가 지나갔다
  ];
  assert.equal(isSinglePerson(frames), false);
  assert.deepEqual(autoAnchors(frames), [], '누구인지 알 수 없으므로 아무도 고르지 않는다');
  assert.deepEqual(buildTracks(frames, []).ids, [], '앵커가 없으면 궤적도 없다');
});

test('poseTracks: 화면을 누르면 그 자리의 사람이 골라지고, 아무도 없으면 null 이다', () => {
  const frame = { sec: 0, subjects: [personAt(0.25, 0.5), personAt(0.75, 0.5)] };
  assert.equal(pickSubjectAt(frame, { x: 0.75, y: 0.45 }), 1, '상자 안이면 그 사람');
  assert.equal(pickSubjectAt(frame, { x: 0.25, y: 0.55 }), 0);
  assert.equal(pickSubjectAt(frame, { x: 0.3, y: 0.5 }), 0, '상자 밖이어도 가까우면 잡아 준다');
  assert.equal(pickSubjectAt(frame, { x: 0.5, y: 0.99 }), null, '너무 멀면 아무도 아니다');
  assert.equal(pickSubjectAt(null, { x: 0, y: 0 }), null);
});

test('poseTracks: 중간에서 한 번 찍으면 앞뒤로 이어지고, 두 사람이 스치면 그 구간을 헷갈렸다고 말한다', () => {
  // A 는 왼→오른쪽, B 는 오른→왼쪽. sec 2 에서 거의 겹친다.
  const xs = [0.2, 0.35, 0.5, 0.65, 0.8];
  const frames = xs.map((x, i) => ({
    sec: i,
    subjects: [personAt(x, 0.5), personAt(xs[xs.length - 1 - i], 0.52)]
  }));
  // 사용자가 sec 2 가 아니라 sec 0 에서 왼쪽 사람을 찍었다고 하자.
  const tracks = buildTracks(frames, [{ sec: 0, subject: 0, id: 'p1' }, { sec: 0, subject: 1, id: 'p2' }]);
  assert.deepEqual(tracks.ids, ['p1', 'p2']);
  assert.equal(tracks.byFrame.length, 5);
  for (const f of tracks.byFrame) {
    assert.notEqual(f.p1, undefined);
    assert.notEqual(f.p2, undefined);
    assert.notEqual(f.p1, f.p2, '한 사람이 두 궤적일 수는 없다');
  }
  // 스치는 대목이 ambiguous 로 드러난다 — 숨기지 않는다.
  assert.ok(tracks.ambiguous.length > 0, '겹치는 구간을 조용히 넘어갔다');
  const span = tracks.ambiguous.find(s => s.id === 'p1');
  assert.ok(span.fromSec <= 2 && span.toSec >= 2, `헷갈린 구간이 교차 시점을 안 덮는다: ${JSON.stringify(span)}`);

  // 중간 앵커에서 거슬러 올라가기: sec 3 에서 찍어도 sec 0 까지 이어진다.
  const back = buildTracks(frames, [{ sec: 3, subject: 0, id: 'p1' }]);
  assert.equal(back.byFrame[0].p1, 0, '앞쪽으로도 이어야 한다');
  assert.equal(back.byFrame[4].p1, 0);
});

test('poseTracks: 뒤 앵커가 그 지점부터 이긴다 — 궤적이 남에게 옮겨 붙었을 때의 복구 경로', () => {
  const frames = [0, 1, 2, 3].map(i => ({
    sec: i, subjects: [personAt(0.2 + i * 0.02, 0.5), personAt(0.8 - i * 0.02, 0.5)]
  }));
  const one = buildTracks(frames, [{ sec: 0, subject: 0, id: 'p1' }]);
  assert.deepEqual(one.byFrame.map(f => f.p1), [0, 0, 0, 0]);
  // sec 2 에서 "아니다, 저 사람이다" 로 다시 찍으면 그 뒤가 바뀐다(템포의 `여기로 다시 맞추기` 와 같은 규약).
  const fixed = buildTracks(frames, [{ sec: 0, subject: 0, id: 'p1' }, { sec: 2, subject: 1, id: 'p1' }]);
  assert.deepEqual(fixed.byFrame.map(f => f.p1), [0, 0, 1, 1]);
});

test('poseTracks: 잠깐 가려지면 기다렸다 다시 잡고, 오래 사라지면 포기하며 그 구간을 남긴다', () => {
  const seen = (i) => ({ sec: i, subjects: [personAt(0.5, 0.5)] });
  const gone = (i) => ({ sec: i, subjects: [] });
  const short = [seen(0), gone(1), gone(2), seen(3)];
  const t1 = buildTracks(short, [{ sec: 0, subject: 0, id: 'p1' }]);
  assert.equal(t1.byFrame[3].p1, 0, `${COAST_FRAMES} 프레임 안의 가려짐은 견뎌야 한다`);
  assert.deepEqual(t1.lost, [{ id: 'p1', fromSec: 1, toSec: 2 }]);

  const long = [seen(0), ...Array.from({ length: COAST_FRAMES + 2 }, (_, k) => gone(k + 1)), seen(COAST_FRAMES + 3)];
  const t2 = buildTracks(long, [{ sec: 0, subject: 0, id: 'p1' }]);
  assert.equal(t2.byFrame[t2.byFrame.length - 1].p1, undefined, '오래 사라지면 포기한다');

  // 놓친 프레임은 버리지 않고 "사람 없음" 으로 남는다 — 커버리지가 부풀지 않게.
  const only = framesOfTrack(short, t1, 'p1');
  assert.deepEqual(only.map(f => f.subjects.length), [1, 0, 0, 1]);
  assert.equal(only.length, short.length);
});

test('poseTracks: 몸 크기로 나눈 거리를 쓰므로 줌이 달라도 같게 동작한다', () => {
  // 같은 "몸 하나만큼" 의 이동을, 작게 찍힌 사람과 크게 찍힌 사람 양쪽에서.
  const small = [{ sec: 0, subjects: [personAt(0.2, 0.5, 0.1)] }, { sec: 1, subjects: [personAt(0.2 + 0.1, 0.5, 0.1)] }];
  const big = [{ sec: 0, subjects: [personAt(0.2, 0.5, 0.4)] }, { sec: 1, subjects: [personAt(0.2 + 0.4, 0.5, 0.4)] }];
  for (const frames of [small, big]) {
    const t = buildTracks(frames, [{ sec: 0, subject: 0, id: 'p1' }]);
    assert.equal(t.byFrame[1].p1, 0, '몸 하나만큼의 이동은 따라가야 한다');
  }
  // 몸 크기의 MAX_JUMP 배를 넘으면 다른 사람으로 본다.
  const jump = [{ sec: 0, subjects: [personAt(0.1, 0.5, 0.1)] }, { sec: 1, subjects: [personAt(0.1 + 0.1 * (MAX_JUMP + 1), 0.5, 0.1)] }];
  assert.equal(buildTracks(jump, [{ sec: 0, subject: 0, id: 'p1' }]).byFrame[1].p1, undefined);
  assert.equal(trackIdOf(2), 'p2');
});

test('rom: 가동 범위는 max-min 이고, 못 본 프레임은 분모에 남아 커버리지로 드러난다', () => {
  // 팔꿈치가 60° → 120° 로 움직인 6프레임 중 둘은 흐려서(신뢰도 0.1) 표본에서 빠진다.
  const frames = [
    { sec: 0, subjects: [armSubject(60)] },
    { sec: 1, subjects: [armSubject(90)] },
    { sec: 2, subjects: [armSubject(120)] },
    { sec: 3, subjects: [armSubject(170, 0.1)] },     // 흐림 — 값이 튀지만 안 쓴다
    { sec: 4, subjects: [] },                          // 놓침
    { sec: 5, subjects: [armSubject(100)] }
  ];
  const s = summarize(frames);
  const elbow = s.measures.leftElbow;
  assert.equal(Math.round(elbow.min), 60);
  assert.equal(Math.round(elbow.max), 120, '신뢰도 낮은 170° 는 최대값이 되면 안 된다');
  assert.equal(Math.round(elbow.range), 60);
  assert.equal(Math.round(elbow.median), 95, '중앙값은 60·90·100·120 의 가운데');
  assert.equal(elbow.samples, 4);
  assert.equal(s.frames, 6);
  assert.equal(Math.round(elbow.coverage * 100), 67, '6프레임 중 4개만 봤다는 사실이 남아야 한다');
  assert.equal(s.space, 'world');
  assert.equal(s.measures.rightElbow.range, null, '한 번도 못 잰 관절은 null 이지 0 이 아니다');

  // 구간 자르기는 toSec 배타적(마커·배치와 같은 규약).
  assert.deepEqual(framesIn(frames, { fromSec: 1, toSec: 3 }).map(f => f.sec), [1, 2]);
  assert.equal(summarize(frames, { fromSec: 0, toSec: 3 }).frames, 3);
  assert.equal(summarize([]).frames, 0);
});

test('rom: 카운트별로 나누고 시계열은 걸러 낸 자리를 null 로 남긴다', () => {
  const frames = [0, 1, 2, 3].map(i => ({ sec: i, subjects: [armSubject(60 + i * 20)] }));
  // 2초가 1카운트인 곡이라고 하자 — 변환은 주입받는다(rom.js 는 Tempo 를 모른다).
  const rows = summarizeByCount(frames, (sec) => Math.floor(sec / 2));
  assert.deepEqual(rows.map(r => r.count), [0, 1]);
  assert.equal(Math.round(rows[0].summary.measures.leftElbow.min), 60);
  assert.equal(Math.round(rows[1].summary.measures.leftElbow.max), 120);

  const dim = [{ sec: 0, subjects: [armSubject(90)] }, { sec: 1, subjects: [armSubject(90, 0.1)] }, { sec: 2, subjects: [] }];
  assert.deepEqual(seriesOf(dim, 'leftElbow').map(p => p.value === null ? null : Math.round(p.value)), [90, null, null]);
});

test('rom: 좌우 차와 눈에 띄는 대목을 고르되 못 본 관절에 대고 말하지 않는다', () => {
  // 왼 무릎은 크게, 오른 무릎은 거의 안 움직인 기록을 손으로 만든다.
  const knee = (l, r, score = 1) => ({
    points: {
      leftHip: pt(0, 0, 0, score), leftKnee: pt(0, 1, 0, score), leftAnkle: pt(0, 2, 0, score),
      rightHip: pt(1, 0, 0, score), rightKnee: pt(1, 1, 0, score), rightAnkle: pt(1, 2, 0, score)
    },
    world: {
      leftHip: pt(0, 0, 0), leftKnee: pt(0, 1, 0), leftAnkle: pt(Math.sin(l * Math.PI / 180), 1 - Math.cos(l * Math.PI / 180), 0),
      rightHip: pt(1, 0, 0), rightKnee: pt(1, 1, 0), rightAnkle: pt(1 + Math.sin(r * Math.PI / 180), 1 - Math.cos(r * Math.PI / 180), 0)
    },
    score
  });
  const s = summarize([
    { sec: 0, subjects: [knee(100, 175)] },
    { sec: 1, subjects: [knee(160, 178)] }
  ]);
  const pair = symmetry(s).find(x => x.left === 'leftKnee');
  assert.equal(Math.round(pair.leftRange), 60);
  assert.equal(Math.round(pair.rightRange), 3);
  assert.equal(Math.round(pair.diff), 57);
  assert.equal(pair.flagged, true, '좌우 차가 크면 표시한다');
  assert.equal(pair.label, '무릎', '좌우를 뗀 이름으로 말한다');

  const f = findings(s);
  assert.ok(f.some(x => x.kind === 'asymmetry' && x.key === 'leftKnee'));
  assert.ok(f.some(x => x.kind === 'still' && x.key === 'rightKnee'), '거의 안 움직인 관절을 짚어야 한다');
  // 커버리지가 낮으면 'still' 대신 'low-coverage' 하나만 낸다 — 못 본 것을 안 움직였다고 하지 않는다.
  const dark = summarize([{ sec: 0, subjects: [knee(100, 100, 0.1)] }, { sec: 1, subjects: [] }]);
  const df = findings(dark);
  assert.ok(df.some(x => x.kind === 'low-coverage' && x.key === 'leftKnee'));
  assert.equal(df.some(x => x.kind === 'still'), false);
  assert.equal(df.some(x => x.kind === 'asymmetry'), false);
  // 눈금은 밖에서 갈아 끼운다.
  assert.equal(symmetry(s, { asymmetryDeg: 90 }).find(x => x.left === 'leftKnee').flagged, false);
  assert.equal(DEFAULT_RULES.minScore, 0.5);
});

test('rom: 좌표계가 다른 두 기록은 비교를 거절한다', () => {
  const worldRun = summarize([{ sec: 0, subjects: [armSubject(60)] }, { sec: 1, subjects: [armSubject(120)] }]);
  const flat = (deg) => ({ points: armSubject(deg).points, world: null, score: 1 });
  const screenRun = summarize([{ sec: 0, subjects: [flat(60)] }, { sec: 1, subjects: [flat(120)] }]);
  assert.equal(worldRun.space, 'world');
  assert.equal(screenRun.space, 'screen');
  assert.deepEqual(compare(worldRun, screenRun), { ok: false, reason: 'space-mismatch' });
  assert.equal(compare(null, worldRun).ok, false);

  // 같은 좌표계면 관절마다 얼마나 늘었는지를 낸다 — 이것이 "좋아지고 있는가" 의 답이다.
  const better = summarize([{ sec: 0, subjects: [armSubject(40)] }, { sec: 1, subjects: [armSubject(160)] }]);
  const res = compare(worldRun, better);
  assert.equal(res.ok, true);
  const elbow = res.items.find(i => i.key === 'leftElbow');
  assert.equal(Math.round(elbow.before), 60);
  assert.equal(Math.round(elbow.after), 120);
  assert.equal(Math.round(elbow.delta), 60, '가동 범위가 60° 늘었다');
  assert.equal(elbow.trusted, true);
  // 한 번도 못 잰 관절은 delta 가 null 이고 믿을 수 없다고 표시된다.
  const right = res.items.find(i => i.key === 'rightElbow');
  assert.equal(right.delta, null);
  assert.equal(right.trusted, false);

  // 모델 · 화면 비율도 잣대다(RM-30) — 다른 모델로 잰 · 가로와 세로로 찍은 두 기록은 없던 변화를 만든다.
  const frames = [{ sec: 0, subjects: [armSubject(60)] }, { sec: 1, subjects: [armSubject(120)] }];
  const full = summarize(frames, { model: 'mediapipe/full', aspect: 16 / 9 });
  assert.deepEqual(compare(full, summarize(frames, { model: 'mediapipe/heavy', aspect: 16 / 9 })), { ok: false, reason: 'model-mismatch' });
  assert.deepEqual(compare(full, summarize(frames, { model: 'mediapipe/full', aspect: 9 / 16 })), { ok: false, reason: 'aspect-mismatch' });
  assert.equal(compare(full, summarize(frames, { model: 'mediapipe/full', aspect: 16 / 9 })).ok, true);
  assert.equal(compare(full, worldRun).ok, true, '모델 · 비율을 모르는 옛 요약과는 그대로 견준다');
});

// ── 자세 분석 짝 파일 · 요약 표 · 테이크 견주기 (RM-30) ─────────────────────────

test('clips: 자세 짝 파일은 클립 곁 숨은 폴더에 있고 server.py 와 같은 모양이다', () => {
  assert.equal(POSE_DIR, '.pose');
  assert.equal(posePathOf('video-clip/내 안무/take 1.mp4'), 'video-clip/내 안무/.pose/take 1.mp4.json');
  assert.equal(posePathOf('/video-clip//p/../a.mov'), 'video-clip/p/.pose/a.mov.json', '조각은 splitClipPath 로 거른다');
  assert.equal(posePathOf(''), '');
  assert.equal(posePathOf(null), '');
  // 두 번 적힌 규칙 — 한쪽만 고치면 짝을 못 찾는다.
  const py = readFileSync(new URL('../../server.py', import.meta.url), 'utf8');
  assert.match(py, /^POSE_DIR = '\.pose'$/m);
  assert.match(py, /f'\{clip\.name\}\.json'/);
});

test('ports/pose: 짝 파일 기록은 소수를 줄여 남기고, 되읽으면 같은 궤적과 앵커가 선다', () => {
  // 두 사람이 엇갈려 걷는 6프레임. 앵커는 프레임 시각과 소수 끝자리만 다르다(줄이면 같아진다).
  const frames = [0, 1, 2, 3, 4, 5].map(i => ({
    sec: i / 12 + 1e-7,
    subjects: [personAt(0.2 + i * 0.01, 0.5), personAt(0.8 - i * 0.01, 0.5)]
  }));
  const anchors = [{ sec: frames[2].sec, subject: 1, id: 'p2' }, { sec: frames[0].sec, subject: 0, id: 'p1' }];
  const rec = makePoseRecord({ model: 'mediapipe/full', space: 'world', aspect: 16 / 9, fps: 12, fromSec: 0, toSec: 0.5, anchors, activeId: 'p2', frames });
  assert.equal(rec.format, POSE_RECORD_FORMAT);
  assert.equal(rec.aspect, 1.7778);
  assert.equal(rec.frames[1].sec, 0.0833, '시각은 소수 넷째 자리까지');
  assert.equal(rec.anchors[0].sec, 0, '앵커도 프레임과 같은 자리로 줄인다 — 아니면 한 장 뒤에 붙는다');
  assert.equal(rec.frames[0].subjects[0].world, null);

  const back = normalizePoseRecord(JSON.parse(JSON.stringify({ clipBytes: 99, ...rec })));
  assert.ok(back);
  assert.deepEqual([back.model, back.space, back.aspect, back.fps, back.fromSec, back.toSec, back.activeId],
    ['mediapipe/full', 'world', 1.7778, 12, 0, 0.5, 'p2']);
  assert.equal(back.frames.length, 6);
  const before = buildTracks(frames, anchors);
  const after = buildTracks(back.frames, back.anchors);
  assert.deepEqual([...after.ids].sort(), [...before.ids].sort(), '앵커는 시각 순으로 세워 남기므로 id 차례만 다를 수 있다');
  assert.deepEqual(after.byFrame, before.byFrame, '되살린 궤적이 처음 분석한 궤적과 같다');

  // 모르는 판 · 프레임이 없는 기록 · 쓰레기는 없는 것으로 친다(다시 분석하게 둔다).
  assert.equal(normalizePoseRecord({ ...rec, format: 99 }), null);
  assert.equal(normalizePoseRecord({ ...rec, frames: [] }), null);
  assert.equal(normalizePoseRecord('x'), null);
  assert.equal(normalizePoseRecord([rec]), null);
  const loose = normalizePoseRecord({ format: 1, frames: rec.frames, aspect: -1, space: 'weird', anchors: [{ sec: 'a' }, { sec: 1, subject: 0, id: 'p1' }] });
  assert.equal(loose.aspect, 1);
  assert.equal(loose.space, 'screen');
  assert.deepEqual(loose.anchors, [{ sec: 1, subject: 0, id: 'p1' }]);
});

test('rom: 요약 표 줄은 관절마다 범위 · 최소~최대 · 커버리지이고 못 본 관절도 빼지 않고 믿지 않는다', () => {
  const s = summarize([
    { sec: 0, subjects: [armSubject(60)] }, { sec: 1, subjects: [armSubject(120)] },
    { sec: 2, subjects: [armSubject(90)] }, { sec: 3, subjects: [] }
  ], { model: 'mediapipe/full', aspect: 0.5625 });
  assert.equal(s.model, 'mediapipe/full');
  assert.equal(s.aspect, 0.5625);
  const rows = summaryRows(s);
  assert.equal(rows.length, MEASURE_KEYS.length, '못 본 관절도 줄이 있다');
  const elbow = rows.find(r => r.key === 'leftElbow');
  assert.deepEqual([Math.round(elbow.range), Math.round(elbow.min), Math.round(elbow.max)], [60, 60, 120]);
  assert.equal(elbow.coverage, 0.75);
  assert.equal(elbow.trusted, true);
  assert.equal(elbow.label, measureLabel('leftElbow'));
  const right = rows.find(r => r.key === 'rightElbow');
  assert.equal(right.range, null);
  assert.equal(right.trusted, false, '한 번도 못 잰 관절은 믿지 않는다');
  assert.equal(summaryRows(s, { minCoverage: 0.9 }).find(r => r.key === 'leftElbow').trusted, false, '눈금은 밖에서 갈아 끼운다');
  assert.equal(summaryRows(null).every(r => r.range === null && !r.trusted), true);
});

test('rom: 두 테이크는 마커 이름으로 짝짓고, 마커가 없으면 구간 전체만 견주며 잣대가 다르면 거절한다', () => {
  // 지난 테이크: 0~2초 「턴」에서 팔이 60~120°, 2~4초 「킥」에서 90°만. 오늘 테이크는 마커 시각이 다르다.
  const take = (turn, kick) => [
    { sec: 0, subjects: [armSubject(turn[0])] }, { sec: 1, subjects: [armSubject(turn[1])] },
    { sec: 2, subjects: [armSubject(kick[0])] }, { sec: 3, subjects: [armSubject(kick[1])] },
    { sec: 4, subjects: [armSubject(kick[1])] }, { sec: 5, subjects: [armSubject(kick[1])] }
  ];
  const before = { frames: take([60, 120], [90, 90]), model: 'mediapipe/full', aspect: 1.7778,
    markers: [{ label: '킥', inSec: 2, outSec: 4 }, { label: ' 턴 ', inSec: 0, outSec: 2 }, { label: '', inSec: 4, outSec: 6 }] };
  const after = { frames: take([40, 160], [80, 100]).map(f => ({ ...f, sec: f.sec })), model: 'mediapipe/full', aspect: 1.7778,
    markers: [{ label: '턴', inSec: 0, outSec: 2 }, { label: 'KICK', inSec: 2, outSec: 4 }, { label: '킥', inSec: 2, outSec: 6 }] };

  const pairs = pairMarkersByLabel(before.markers, after.markers);
  assert.deepEqual(pairs.map(p => p.label), ['턴', '킥'], '이름이 같은 것끼리, 지난 테이크의 시각 순 — 빈 이름표는 빠진다');
  assert.deepEqual(pairs[1].after, { inSec: 2, outSec: 6 });
  assert.deepEqual(pairMarkersByLabel([{ label: 'A', inSec: 0, outSec: 1 }, { label: 'a', inSec: 2, outSec: 3 }], [{ label: 'a', inSec: 5, outSec: 6 }]).length, 1,
    '같은 이름이 여럿이면 나온 차례대로 하나씩');

  const res = compareTakes(before, after);
  assert.equal(res.ok, true);
  assert.deepEqual(res.sections.map(s => [s.label, s.marker]), [['', false], ['턴', true], ['킥', true]]);
  const elbowOf = (sec) => sec.items.find(i => i.key === 'leftElbow');
  assert.equal(Math.round(elbowOf(res.sections[1]).delta), 60, '턴: 60° → 120°');
  assert.equal(Math.round(elbowOf(res.sections[2]).before), 0);
  assert.equal(Math.round(elbowOf(res.sections[2]).after), 20, '킥: 0° → 20°');

  // 마커가 없으면 전체 한 줄만.
  const plain = compareTakes({ ...before, markers: [] }, { ...after, markers: undefined });
  assert.deepEqual(plain.sections.map(s => s.marker), [false]);
  // 모델 · 화면 비율이 다르면 거절한다(둘 다 알 때만).
  assert.deepEqual(compareTakes(before, { ...after, model: 'mediapipe/lite' }), { ok: false, reason: 'model-mismatch' });
  assert.deepEqual(compareTakes(before, { ...after, aspect: 0.5625 }), { ok: false, reason: 'aspect-mismatch' });
  assert.equal(compareTakes(before, { ...after, model: '' }).ok, true, '모델을 모르는 옛 기록은 그대로 견준다');
  assert.equal(compareTakes(before, { ...after, aspect: 1.79 }).ok, true, '화면 비율은 눈금 안의 차를 견딘다');
  assert.deepEqual(compareTakes(null, after), { ok: false, reason: 'missing' });
});

import { createModelServer } from '../../src/adapters/modelServer.js';

test('modelServer: 서버가 없거나 답이 이상하면 null 이고, 받기 실패는 이유를 돌려준다(던지지 않는다)', async () => {
  const calls = [];
  const status = { dir: '/m', poseModel: 'full', ready: false, missing: 1, missingBytes: 9398198, version: '1.0.1', sizes: {}, files: [] };
  const fake = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', body: init.body });
    if (url.endsWith('/api/models')) return { ok: true, json: async () => status };
    if (url.endsWith('/api/models/config')) return { ok: true, json: async () => ({ ...status, poseModel: JSON.parse(init.body).poseModel || 'full' }) };
    if (url.endsWith('/api/models/fetch')) {
      const key = JSON.parse(init.body).key;
      return key === 'nope'
        ? { ok: false, status: 400, json: async () => ({ ok: false, error: 'unknown model key' }) }
        : { ok: true, status: 201, json: async () => ({ ok: true, key, bytes: 155439, cached: false }) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const api = createModelServer({ fetchImpl: fake });
  assert.deepEqual(await api.getStatus(), status);
  assert.equal((await api.setConfig({ poseModel: 'lite' })).poseModel, 'lite');
  assert.equal(calls[1].method, 'PUT');
  assert.deepEqual(await api.fetchOne('bundle'), { ok: true, key: 'bundle', bytes: 155439, cached: false });
  assert.deepEqual(await api.fetchOne('nope'), { ok: false, error: 'unknown model key' });

  // 정적 호스팅이면 /api/models 에 index.html 이 온다 — 모양으로 가려 null 로 접는다.
  const staticServer = createModelServer({ fetchImpl: async () => ({ ok: true, json: async () => ({ hello: 'world' }) }) });
  assert.equal(await staticServer.getStatus(), null);
  const down = createModelServer({ fetchImpl: async () => { throw new Error('down'); } });
  assert.equal(await down.getStatus(), null);
  assert.equal((await down.fetchOne('bundle')).ok, false);
  assert.equal(await createModelServer({ fetchImpl: null }).getStatus(), null);
  assert.equal((await createModelServer({ fetchImpl: null }).fetchOne('bundle')).ok, false);

  // 파일 주소는 조각마다 인코딩한다 — 슬래시는 살리고 한글·공백은 감싼다.
  assert.equal(api.urlFor('wasm/vision_wasm_internal.wasm'), '/models/wasm/vision_wasm_internal.wasm');
  assert.equal(createModelServer({ fetchImpl: null, base: 'http://x' }).urlFor('a b/c.task'), 'http://x/models/a%20b/c.task');
});

test('pose: 정규 좌표의 가로 눌림을 되돌려야 각이 실제와 맞는다(2026-09-11 합성 영상이 잡은 결함)', () => {
  // 480x640 그림에서 픽셀로 그린 직각. 정규 좌표로 옮기면 가로가 0.75배로 눌린다.
  const W = 480, H = 640;
  const px = (x, y) => ({ x: x / W, y: y / H, z: 0, score: 1 });
  const bent = {
    points: { leftShoulder: px(240, 100), leftElbow: px(240, 200), leftWrist: px(340, 200) },
    world: null, score: 1
  };
  // aspect 를 모르면 정사각형으로 쳐서 90° 가 나온다(가로·세로 길이가 같은 이 예는 그대로다).
  assert.equal(Math.round(jointAngles(bent).angles.leftElbow), 90);

  // 45° 로 그린 팔. 정규 좌표 그대로 재면 일그러지고, aspect 를 주면 정확히 돌아온다.
  const deg = 45;
  const r = 120;
  // 팔꿈치(240,200)에서 어깨(240,100) 쪽 벡터 (0,-1) 을 45° 돌린 자리가 손목이다.
  const wx = 240 + r * Math.sin((deg * Math.PI) / 180);
  const wy = 200 - r * Math.cos((deg * Math.PI) / 180);
  const arm = (aspect) => ({
    points: { leftShoulder: px(240, 100), leftElbow: px(240, 200), leftWrist: px(wx, wy) },
    world: null, score: 1, aspect
  });
  const raw = jointAngles(arm(1)).angles.leftElbow;
  const fixed = jointAngles(arm(W / H)).angles.leftElbow;
  assert.notEqual(Math.round(raw), deg, '눌린 채로 재면 실제 각이 아니다');
  assert.equal(Math.round(fixed), deg, 'aspect 를 주면 그린 각이 그대로 돌아온다');

  // 되돌린 좌표는 각도 계산에만 쓴다 — 오버레이·클릭 판정은 원래 좌표 그대로여야 화면과 맞는다.
  assert.equal(spaceOf(arm(W / H)).pts.leftWrist.x, (wx / W) * (W / H));
  assert.equal(centroidOf(arm(W / H)).x, boxOf(arm(W / H)).x + boxOf(arm(W / H)).w / 2);
  assert.deepEqual(centroidOf(arm(W / H)), centroidOf(arm(1)), '중심점은 aspect 에 흔들리지 않는다');

  // world 가 있으면 aspect 는 무시된다(이미 미터 공간이다).
  const withWorld = { ...arm(W / H), world: { leftShoulder: px(0, 0), leftElbow: px(0, 1), leftWrist: px(1, 1) } };
  assert.equal(spaceOf(withWorld).space, 'world');
  assert.equal(spaceOf(withWorld).pts, withWorld.world);

  // 포트가 이상한 aspect 를 흡수한다.
  const frame = (aspect) => normalizePoseFrame({ sec: 0, subjects: [{ points: { nose: { x: 0.5, y: 0.5 } }, aspect }] });
  assert.equal(frame(0).subjects[0].aspect, 1, '0 은 나눗셈을 깨뜨린다');
  assert.equal(frame(-2).subjects[0].aspect, 1);
  assert.equal(frame('x').subjects[0].aspect, 1);
  assert.equal(frame(undefined).subjects[0].aspect, 1, '모르면 정사각형으로 친다(옛 동작)');
  assert.equal(frame(0.75).subjects[0].aspect, 0.75);
});

// ─────────────────────────────────────────────────────────────────────────────
// 몸 메시(2026-09-12) — 관절에 몸을 씌운다. 몸매 복원이 아니라 평균 몸을 관절 길이에 맞춰 늘리는 것이다
// ─────────────────────────────────────────────────────────────────────────────

import {
  buildBodyMesh, meshOfSubject, projectVertices, rotatePoint, frameFor, LIMBS, RADII, TORSO_SIDES
} from '../../src/domain/bodyMesh.js';

/** 똑바로 선 사람. y 는 **아래로** 자란다(MediaPipe 규약) — 코가 가장 작고 발목이 가장 크다. */
function standing(extra = {}) {
  const p = (x, y, z = 0) => ({ x, y, z, score: 1 });
  return {
    points: {
      nose: p(0, -0.60), leftShoulder: p(0.18, -0.50), rightShoulder: p(-0.18, -0.50),
      leftElbow: p(0.22, -0.22), rightElbow: p(-0.22, -0.22),
      leftWrist: p(0.24, 0.05), rightWrist: p(-0.24, 0.05),
      leftHip: p(0.11, 0), rightHip: p(-0.11, 0),
      leftKnee: p(0.12, 0.42), rightKnee: p(-0.12, 0.42),
      leftAnkle: p(0.12, 0.84), rightAnkle: p(-0.12, 0.84),
      leftFootIndex: p(0.12, 0.92, 0.12), rightFootIndex: p(-0.12, 0.92, 0.12),
      ...extra
    },
    world: null, score: 1, aspect: 1
  };
}

test('bodyMesh: 몸통 네 점이 있어야 몸을 세우고, 없으면 빈 메시다', () => {
  const full = buildBodyMesh(standing().points);
  assert.ok(full.vertices.length > 100, `꼭짓점이 ${full.vertices.length} 개뿐이다`);
  assert.ok(full.quads.length > 50);
  assert.ok(full.parts.includes('torso'));
  assert.ok(full.parts.includes('head'));
  assert.equal(Math.round(full.scale * 1000), 500, '몸통 길이는 어깨 중점 ~ 엉덩이 중점이다');

  for (const missing of ['leftShoulder', 'rightShoulder', 'leftHip', 'rightHip']) {
    const pts = { ...standing().points };
    delete pts[missing];
    assert.deepEqual(buildBodyMesh(pts).parts, [], `${missing} 없이 몸을 세웠다`);
  }
  assert.deepEqual(buildBodyMesh(null).vertices, []);
  // 같은 자리에 어깨와 엉덩이가 겹치면 크기가 0이라 세울 수 없다.
  const flat = standing().points;
  assert.deepEqual(buildBodyMesh({ ...flat, leftShoulder: { ...flat.leftHip }, rightShoulder: { ...flat.rightHip } }).parts, []);
});

test('bodyMesh: 없는 관절의 부위는 지어내지 않는다', () => {
  const pts = { ...standing().points };
  delete pts.leftWrist;                       // 손목이 가려진 프레임
  delete pts.rightAnkle;
  const mesh = buildBodyMesh(pts);
  assert.equal(mesh.parts.includes('leftElbow-leftWrist'), false, '없는 손목으로 아래팔을 만들었다');
  assert.equal(mesh.parts.includes('rightKnee-rightAnkle'), false);
  assert.equal(mesh.parts.includes('rightAnkle-rightFootIndex'), false, '발목이 없으면 발도 없다');
  assert.ok(mesh.parts.includes('leftShoulder-leftElbow'), '있는 부위는 그대로 만든다');
  assert.ok(mesh.parts.includes('torso'));
  // 코가 없으면 머리와 목이 없다.
  const noHead = { ...standing().points };
  delete noHead.nose;
  assert.equal(buildBodyMesh(noHead).parts.includes('head'), false);
});

test('bodyMesh: 굵기는 몸통 길이에 비례한다 — 멀리 찍혀도 같은 모양이다', () => {
  const base = standing().points;
  const scaled = {};
  for (const [k, v] of Object.entries(base)) scaled[k] = { ...v, x: v.x * 3, y: v.y * 3, z: v.z * 3 };
  const a = buildBodyMesh(base);
  const b = buildBodyMesh(scaled);
  assert.equal(a.vertices.length, b.vertices.length);
  assert.equal(Math.round(b.scale / a.scale), 3);
  // 꼭짓점이 통째로 3배면 모양이 같다는 뜻이다.
  for (let i = 0; i < a.vertices.length; i++) {
    assert.ok(Math.abs(b.vertices[i].x - a.vertices[i].x * 3) < 1e-9, `${i}번 꼭짓점이 비례하지 않는다`);
  }
  // 굵기 표를 바꾸면 그만큼 굵어진다.
  const fat = buildBodyMesh(base, { radii: { thigh: [RADII.thigh[0] * 2, RADII.thigh[1] * 2] } });
  assert.equal(fat.vertices.length, a.vertices.length, '굵기만 바뀌고 꼭짓점 수는 그대로다');
});

test('bodyMesh: 팔을 위로 들어도 통이 무너지지 않는다(축이 나란해지는 자리)', () => {
  // 위팔이 몸의 위쪽 축과 정확히 나란한 자세 — 수직 벡터를 기준으로 고르면 여기서 길이 0이 된다.
  const up = { x: 0, y: -1, z: 0 };
  const [u, v] = frameFor(up, up);
  assert.ok(u && v, '나란한 기준에서도 축을 세워야 한다');
  assert.ok(Math.abs(u.x * up.x + u.y * up.y + u.z * up.z) < 1e-9, '고른 축은 방향에 수직이어야 한다');

  const pts = { ...standing().points };
  pts.leftElbow = { x: 0.18, y: -0.80, z: 0, score: 1 };   // 어깨 바로 위
  pts.leftWrist = { x: 0.18, y: -1.10, z: 0, score: 1 };
  const mesh = buildBodyMesh(pts);
  assert.ok(mesh.parts.includes('leftShoulder-leftElbow'));
  for (const q of mesh.vertices) {
    assert.ok(Number.isFinite(q.x) && Number.isFinite(q.y) && Number.isFinite(q.z), 'NaN 꼭짓점이 생겼다');
  }
});

test('bodyMesh: 그릴 때 머리가 위로 간다 — y 축 규약을 못박는다', () => {
  // ⚠ 2026-09-12 에 여기를 뒤집어 두어 사람이 물구나무로 그려졌다. 규약은 추측하지 않고 테스트가 지킨다.
  const subject = standing();
  const mesh = meshOfSubject(subject);
  const view = { width: 400, height: 600, pad: 10 };
  const nose = projectVertices([subject.points.nose], view).points[0];
  const ankle = projectVertices([subject.points.leftAnkle], view).points[0];
  // 같은 상자에 맞춰야 비교가 된다 — 둘을 함께 투영한다.
  const both = projectVertices([subject.points.nose, subject.points.leftAnkle], view).points;
  assert.ok(both[0].y < both[1].y, `코(${both[0].y})가 발목(${both[1].y})보다 아래에 그려진다 — 물구나무다`);
  assert.ok(nose && ankle);

  const projected = projectVertices(mesh.vertices, view);
  assert.equal(projected.points.length, mesh.vertices.length);
  for (const p of projected.points) {
    assert.ok(p.x >= -1 && p.x <= view.width + 1, `가로가 상자를 넘었다: ${p.x}`);
    assert.ok(p.y >= -1 && p.y <= view.height + 1, `세로가 상자를 넘었다: ${p.y}`);
  }
});

test('bodyMesh: 돌리기와 직접 대응 투영', () => {
  const p = { x: 1, y: 2, z: 0 };
  const turned = rotatePoint(p, 90, 0);
  assert.ok(Math.abs(turned.x) < 1e-9, '90도 돌리면 x 가 z 로 간다');
  assert.ok(Math.abs(turned.z - 1) < 1e-9);
  assert.equal(turned.y, 2, '세로축 회전은 y 를 건드리지 않는다');
  assert.deepEqual(rotatePoint(p, 0, 0), { x: 1, y: 2, z: 0 });

  // direct 는 맞추지 않고 0..1 을 그대로 곱한다 — 영상 위에 겹칠 때의 대응이다.
  const direct = projectVertices([{ x: 0.25, y: 0.5, z: 0 }], { width: 400, height: 200, direct: true });
  assert.deepEqual([direct.points[0].x, direct.points[0].y], [100, 100]);
  // xScale 로 가로 눌림을 되돌린다.
  const squeezed = projectVertices([{ x: 0.5, y: 0.5, z: 0 }], { width: 400, height: 200, direct: true, xScale: 0.5 });
  assert.equal(squeezed.points[0].x, 100);
  assert.deepEqual(projectVertices([], { width: 10, height: 10 }).points, []);
});

test('bodyMesh: world 가 있으면 world 로, screen 을 고르면 화면 좌표로 만든다', () => {
  const subject = standing();
  subject.world = Object.fromEntries(Object.entries(subject.points).map(([k, v]) => [k, { ...v, x: v.x * 10 }]));
  assert.equal(meshOfSubject(subject).space, 'world');
  assert.equal(meshOfSubject(subject, { space: 'screen' }).space, 'screen');
  // 화면 좌표를 고르면 가로 눌림이 되돌려진 값이 쓰인다.
  // ⚠ 몸통 길이(scale)로는 확인할 수 없다 — 어깨·엉덩이 중점의 x 가 같아 세로 길이뿐이라 가로를 눌러도 안 변한다.
  //   실제로 달라지는 것은 어깨 **너비**이므로 꼭짓점으로 본다.
  const plain = meshOfSubject({ ...subject, aspect: 1 }, { space: 'screen' });
  subject.aspect = 0.5;
  const screen = meshOfSubject(subject, { space: 'screen' });
  const world = meshOfSubject(subject);
  assert.equal(screen.vertices.length, plain.vertices.length, '좌표계가 달라도 모양의 구성은 같다');
  assert.equal(screen.vertices.length, world.vertices.length);
  const widest = (m) => Math.max(...m.vertices.map(v => Math.abs(v.x)));
  assert.ok(widest(screen) < widest(plain) * 0.75, `가로 눌림이 반영되지 않았다: ${widest(screen)} vs ${widest(plain)}`);
  assert.equal(LIMBS.length, 10);
  assert.equal(TORSO_SIDES, 10);
});

// ─────────────────────────────────────────────────────────────────────────────
// 자세 분석의 화면 상태(2026-09-12) — 관절점은 store 밖이고 여기에는 요약만 산다
// ─────────────────────────────────────────────────────────────────────────────

import * as PoseCmd from '../../src/usecases/poseCommands.js';
import { createPoseOverlay } from '../../src/ui/poseOverlay.js';

test('poseCommands: 분석 상태는 휘발성이고 undo 스냅샷에 관절점이 들어가지 않는다', () => {
  const store = createStore();
  assert.equal(PoseCmd.poseState(store).state, 'idle');
  assert.equal(PoseCmd.hasOverlay(store), false);

  assert.deepEqual(PoseCmd.startAnalysis(store, { fromSec: 2, toSec: 8 }), { video: true });
  assert.equal(PoseCmd.poseState(store).state, 'running');
  assert.deepEqual([PoseCmd.poseState(store).fromSec, PoseCmd.poseState(store).toSec], [2, 8]);

  assert.deepEqual(PoseCmd.setProgress(store, { done: 5, total: 40 }), { video: true });
  assert.deepEqual(PoseCmd.setProgress(store, { done: 5, total: 40 }), NONE, '같은 값은 헛렌더가 없다');
  assert.equal(PoseCmd.hasOverlay(store), false, '아직 도는 중이면 그릴 것이 없다');

  PoseCmd.finishAnalysis(store, { frames: 40, maxSubjects: 1, trackIds: ['p1'], ambiguous: 0, lost: 2 });
  const done = PoseCmd.poseState(store);
  assert.equal(done.state, 'done');
  assert.equal(done.frames, 40);
  assert.equal(done.activeId, 'p1', '궤적이 하나면 저절로 그것을 본다');
  assert.equal(done.lost, 2);
  assert.equal(PoseCmd.hasOverlay(store), true);

  // ⚠ 관절점이 store 에 새어 들어가면 undo 스냅샷이 통째로 불어난다.
  const text = JSON.stringify(store.get().session.pose);
  for (const banned of ['leftShoulder', 'points', 'world', 'vertices']) {
    assert.ok(!text.includes(banned), `${banned} 가 store 에 들어왔다`);
  }
  assert.ok(text.length < 400, `요약이 ${text.length}자나 된다 — 결과를 통째로 넣은 것 아닌가`);
  // media(안무)는 건드리지 않는다 — 분석은 undo 를 타지 않는다.
  assert.equal(isEmptyMedia(store.get().media), true);
});

test('poseCommands: 짝 파일에서 되살린 분석은 끝난 분석과 같고, 견줄 테이크는 자기 자신을 고르지 않는다', () => {
  const store = createStore();
  const d = PoseCmd.restoreAnalysis(store, {
    frames: 360, maxSubjects: 2, trackIds: ['p1', 'p2'], activeId: 'p2',
    anchors: [{ sec: 0, subject: 0, id: 'p1' }, { sec: 1, subject: 1, id: 'p2' }, { sec: 'x', subject: 0, id: 'p3' }],
    ambiguous: 1, lost: 0, fromSec: 2, toSec: 32
  });
  assert.deepEqual(d, { video: true });
  const p = PoseCmd.poseState(store);
  assert.deepEqual([p.state, p.frames, p.activeId, p.stored, p.fromSec, p.toSec], ['done', 360, 'p2', 'restored', 2, 32]);
  assert.deepEqual(p.anchors.map(a => a.id), ['p1', 'p2'], '모양이 틀린 앵커는 버린다');
  assert.equal(PoseCmd.hasOverlay(store), true, '되살리면 곧바로 오버레이가 선다 — 다시 분석하지 않는다');
  const lone = createStore();
  PoseCmd.restoreAnalysis(lone, { trackIds: ['p1'], activeId: 'p9' });
  assert.equal(PoseCmd.poseState(lone).activeId, 'p1', '남긴 궤적이 이제 없으면 첫 궤적을 본다');

  // 짝 파일과의 관계 — 모르는 값은 무시한다.
  assert.deepEqual(PoseCmd.setStored(store, { stored: 'saved' }), { video: true });
  assert.equal(PoseCmd.poseState(store).stored, 'saved');
  assert.equal(PoseCmd.setStored(store, { stored: 'weird' }), NONE);
  assert.deepEqual(PoseCmd.POSE_STORED, ['', 'saving', 'saved', 'restored', 'failed']);

  // 견줄 테이크 — 자기 자신은 고르지 않는다(모든 차이가 0 이라 「나아지지 않았다」로 읽힌다).
  assert.equal(PoseCmd.setCompare(store, { id: 'file:a.mp4', self: 'file:a.mp4' }), NONE);
  assert.deepEqual(PoseCmd.setCompare(store, { id: 'file:b.mp4', self: 'file:a.mp4' }), { video: true });
  assert.equal(PoseCmd.poseState(store).compareId, 'file:b.mp4');

  // 관절점은 여전히 store 밖이다 — 되살린 상태도 요약 몇 줄뿐이다.
  const text = JSON.stringify(store.get().session.pose);
  for (const banned of ['leftShoulder', 'points', 'world', 'frames":[']) assert.ok(!text.includes(banned), `${banned} 가 store 에 들어왔다`);
  assert.ok(text.length < 400, `요약이 ${text.length}자나 된다`);

  // 「분석 지우기」는 화면의 결과와 견줄 테이크를 함께 지운다(짝 파일은 app/main 이 건드리지 않는다 — Q37).
  PoseCmd.clearAnalysis(store);
  assert.deepEqual([PoseCmd.poseState(store).state, PoseCmd.poseState(store).stored, PoseCmd.poseState(store).compareId], ['idle', '', '']);
  // 새로 분석을 시작하면 짝 파일 표시는 모름으로 돌아간다.
  PoseCmd.setStored(store, { stored: 'failed' });
  PoseCmd.startAnalysis(store, { fromSec: 0, toSec: 1 });
  assert.equal(PoseCmd.poseState(store).stored, '');
});

test('clipServer: 자세 짝 파일 savePose · loadPose 는 던지지 않고, 없는 짝은 null 이다', async () => {
  const calls = [];
  const saved = new Map();
  const fake = async (url, init = {}) => {
    calls.push({ url, init });
    const m = /\/api\/pose\/(.+)$/.exec(url);
    if (!m) return { ok: false, status: 404, json: async () => ({}) };
    const key = decodeURIComponent(m[1]);
    if (init.method === 'PUT') {
      if (key.includes('nope')) return { ok: false, status: 404, json: async () => ({ ok: false, error: 'no such clip' }) };
      saved.set(key, JSON.parse(init.body));
      return { ok: true, status: 200, json: async () => ({ ok: true, path: 'video-clip/p/.pose/a b.mp4.json', size: 123 }) };
    }
    if (!saved.has(key)) return { ok: false, status: 404, json: async () => ({ ok: false, error: 'no pose record' }) };
    return { ok: true, status: 200, json: async () => ({ clipBytes: 9, ...saved.get(key) }) };
  };
  const api = createClipServer({ fetchImpl: fake });
  assert.equal(await api.loadPose('video-clip/p/a b.mp4'), null, '없는 짝은 null');
  const rec = { format: 1, frames: [{ sec: 0, subjects: [] }] };
  assert.deepEqual(await api.savePose('video-clip/p/a b.mp4', rec), { ok: true, path: 'video-clip/p/.pose/a b.mp4.json', size: 123 });
  assert.equal(calls[1].init.method, 'PUT');
  assert.ok(calls[1].url.endsWith('/api/pose/video-clip/p/a%20b.mp4'), '경로 조각마다 인코딩한다');
  assert.deepEqual(await api.loadPose('video-clip/p/a b.mp4'), { clipBytes: 9, ...rec });
  assert.deepEqual(await api.savePose('video-clip/p/nope.mp4', rec), { ok: false, error: 'no such clip' });
  assert.equal((await api.savePose('', rec)).ok, false);
  assert.equal(await api.loadPose(''), null);
  const down = createClipServer({ fetchImpl: async () => { throw new Error('down'); } });
  assert.deepEqual(await down.savePose('video-clip/p/a.mp4', rec), { ok: false, error: 'down' });
  assert.equal(await down.loadPose('video-clip/p/a.mp4'), null);
  // frames 가 없는 몸은 짝 파일이 아니다.
  const odd = createClipServer({ fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ hello: 1 }) }) });
  assert.equal(await odd.loadPose('video-clip/p/a.mp4'), null);
});

test('poseCommands: 실패와 지우기, 그리고 메시 토글', () => {
  const store = createStore();
  PoseCmd.startAnalysis(store, { fromSec: 0, toSec: 3 });
  PoseCmd.failAnalysis(store, { error: '모델 없음' });
  assert.equal(PoseCmd.poseState(store).state, 'error');
  assert.equal(PoseCmd.poseState(store).error, '모델 없음');
  assert.equal(PoseCmd.failAnalysis(store, {}).video, true);
  assert.equal(PoseCmd.poseState(store).error, '알 수 없는 오류');

  assert.equal(PoseCmd.poseState(store).showMesh, true);
  PoseCmd.setMesh(store);
  assert.equal(PoseCmd.poseState(store).showMesh, false);
  assert.deepEqual(PoseCmd.setMesh(store, { on: false }), NONE);

  PoseCmd.clearAnalysis(store);
  assert.equal(PoseCmd.poseState(store).state, 'idle');
  assert.equal(PoseCmd.poseState(store).showMesh, false, '지워도 메시 선호는 남긴다 — 화면 취향이지 결과가 아니다');
  assert.deepEqual(PoseCmd.clearAnalysis(store), NONE);
});

test('poseCommands: 앵커는 지금 보는 궤적에 붙고, 같은 시각은 갈아 끼운다', () => {
  const store = createStore();
  PoseCmd.startAnalysis(store, { fromSec: 0, toSec: 10 });
  PoseCmd.finishAnalysis(store, { frames: 20, maxSubjects: 2, trackIds: ['p1'] });

  PoseCmd.addAnchor(store, { sec: 1, subject: 0 });
  assert.deepEqual(PoseCmd.poseState(store).anchors, [{ sec: 1, subject: 0, id: 'p1' }]);
  // 같은 시각·같은 궤적을 다시 찍으면 갈아 끼워진다(둘로 늘지 않는다).
  PoseCmd.addAnchor(store, { sec: 1, subject: 1 });
  assert.deepEqual(PoseCmd.poseState(store).anchors, [{ sec: 1, subject: 1, id: 'p1' }]);
  // 다른 시각은 쌓이고 시각 순으로 선다.
  PoseCmd.addAnchor(store, { sec: 0.5, subject: 0 });
  assert.deepEqual(PoseCmd.poseState(store).anchors.map(a => a.sec), [0.5, 1]);

  // 사람을 하나 더 고르면 새 궤적이 생기고 그 뒤 앵커는 그쪽에 붙는다.
  PoseCmd.addTrack(store);
  assert.deepEqual(PoseCmd.poseState(store).trackIds, ['p1', 'p2']);
  assert.equal(PoseCmd.poseState(store).activeId, 'p2');
  PoseCmd.addAnchor(store, { sec: 2, subject: 1 });
  assert.equal(PoseCmd.poseState(store).anchors.find(a => a.sec === 2).id, 'p2');

  assert.deepEqual(PoseCmd.setActiveTrack(store, { id: '없는것' }), NONE);
  assert.deepEqual(PoseCmd.setActiveTrack(store, { id: 'p1' }), { video: true });
  assert.deepEqual(PoseCmd.addAnchor(store, { sec: NaN, subject: 0 }), NONE);
  assert.deepEqual(PoseCmd.addAnchor(store, { sec: 1, subject: -1 }), NONE);

  PoseCmd.clearAnchors(store);
  assert.deepEqual(PoseCmd.poseState(store).anchors, []);
  assert.deepEqual(PoseCmd.poseState(store).trackIds, [], '앵커가 곧 궤적의 근거다');
});

test('poseOverlay: 캔버스를 프레임이 아니라 영상이 그려진 칸에 맞춘다', () => {
  // 가짜 DOM. 레터박스 계산만 보는 것이므로 필요한 속성만 갖춘다.
  const style = {};
  const canvas = {
    width: 0, height: 0, hidden: false, style,
    getContext: () => ({
      clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {}, arc() {},
      closePath() {}, fillText() {}, strokeText() {}, set lineWidth(v) {}, set strokeStyle(v) {},
      set fillStyle(v) {}, set font(v) {}, set lineJoin(v) {}
    }),
    addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: canvas.width, height: canvas.height })
  };
  const frame = { clientWidth: 400, clientHeight: 225 };          // 16:9 프레임
  let videoSize = { w: 480, h: 640 };                              // 세로 영상
  const overlay = createPoseOverlay({
    canvas, frame,
    getVideoSize: () => videoSize,
    getCurrentSec: () => 0,
    isActive: () => true,
    getFrameAt: () => null,
    win: { requestAnimationFrame: () => 1, cancelAnimationFrame: () => {} }
  });

  overlay.draw();
  // contain: 높이에 맞춰 들어가므로 225 높이, 가로는 480/640*225 = 168.75 → 169.
  assert.equal(canvas.height, 225);
  assert.equal(canvas.width, 169);
  assert.equal(style.top, '0px');
  assert.equal(style.left, `${Math.round((400 - 169) / 2)}px`, '좌우 가운데에 놓여야 한다');

  // 가로 영상이면 폭에 맞춰 들어가고 위아래에 여백이 생긴다.
  videoSize = { w: 1920, h: 1080 };
  overlay.invalidate();
  overlay.draw();
  assert.equal(canvas.width, 400);
  assert.equal(canvas.height, 225);
  assert.equal(style.top, '0px');
  assert.equal(style.left, '0px');

  // 원본 크기를 모르면 그리지 않는다 — 0으로 나누지 않는다.
  videoSize = { w: 0, h: 0 };
  overlay.invalidate();
  overlay.draw();
  assert.equal(canvas.hidden, true);

  // 멈춰 있으면 루프가 돌지 않는다.
  assert.equal(overlay.isRunning(), false);
  overlay.start();
  assert.equal(overlay.isRunning(), true);
  overlay.stop();
  assert.equal(overlay.isRunning(), false);
  assert.equal(canvas.hidden, true);
});

test('modelServer: 폴더 고르기는 취소와 실패를 구분해서 돌려준다(던지지 않는다)', async () => {
  const base = { dir: '/m', poseModel: 'full', ready: false, missing: 1, missingBytes: 9398198,
                 version: '1.0.1', sizes: {}, canChoose: true, suggestions: [], files: [] };
  const make = (reply) => createModelServer({ fetchImpl: async (url, init = {}) => {
    if (url.endsWith('/api/models/choose')) { assert.equal(init.method, 'POST'); return reply; }
    return { ok: true, json: async () => base };
  } });

  // 골랐다 — 서버가 그 자리에서 보관 위치로 삼고 새 상태를 준다.
  const picked = await make({ ok: true, status: 200, json: async () => ({ ok: true, ...base, dir: '/새폴더' }) }).chooseDir();
  assert.equal(picked.ok, true);
  assert.equal(picked.status.dir, '/새폴더');

  // 취소는 오류가 아니다.
  const canceled = await make({ ok: true, status: 200, json: async () => ({ ok: false, canceled: true }) }).chooseDir();
  assert.deepEqual(canceled, { ok: false, canceled: true, error: '' });

  // 창을 못 띄우는 환경은 오류이고 이유가 온다.
  const unsupported = await make({ ok: false, status: 503, json: async () => ({ ok: false, error: '이 운영체제에서는…' }) }).chooseDir();
  assert.equal(unsupported.ok, false);
  assert.equal(unsupported.canceled, false);
  assert.equal(unsupported.error, '이 운영체제에서는…');

  // 서버가 죽었거나 fetch 자체가 없어도 던지지 않는다.
  const down = createModelServer({ fetchImpl: async () => { throw new Error('down'); } });
  assert.equal((await down.chooseDir()).ok, false);
  assert.equal((await createModelServer({ fetchImpl: null }).chooseDir()).ok, false);

  // 상태에 새 필드가 실려 온다.
  const st = await make({ ok: true, status: 200, json: async () => ({ ok: true, ...base }) }).getStatus();
  assert.equal(st.canChoose, true);
  assert.deepEqual(st.suggestions, []);
});

// ─────────────────────────────────────────────────────────────────────────────
// 받아 적기 (2026-09-12) — docs/EDITING_FLOWS.md 1단계
//
// 여기서 지키는 것은 "이름이 맨 나중"이라는 순서 뒤집기다. 도메인이 이름 없는 배치를 허용하는지,
// 초 구간이 카운트 구간으로 제대로 접히는지, 그리고 그 블록이 저장·불러오기를 살아서 건너는지.
// ─────────────────────────────────────────────────────────────────────────────

/** bpm 120, 1카운트 = 0.5초, 0카운트 = 0초인 표본. 초 ↔ 카운트가 암산되는 값으로 고른다. */
function captureStore() {
  const store = createStore({ ids: counterEnv() });
  VideoCmd.setTempo(store, { tempo: { bpm: 120, beatsPerCount: 1, anchorSec: 0, anchorCount: 0 } });
  return store;
}

test('받아 적기: 경계를 찍으면 앞 구간이 놓이고 그 자리에서 다음이 열린다', () => {
  // 안무는 이어져 있다 — 한 동작의 끝이 곧 다음의 시작이라 동작마다 두 번 누르지 않는다.
  const store = captureStore();
  const ids = counterEnv();
  const first = CaptureCmd.captureToggle(store, { sec: 0 }, { ids });
  assert.equal(first.started, true, '첫 번째는 시작만 연다');
  assert.deepEqual(store.board(BOARD_MAIN).placements, [], '아직 표는 그대로다');

  // B B B — 네 번 찍으면 구간 셋.
  for (const sec of [4, 8, 12]) {
    const r = CaptureCmd.captureToggle(store, { sec }, { ids });
    assert.equal(r.placed, true, `${sec}초에서 앞 구간이 놓여야 한다`);
    assert.equal(CaptureCmd.captureStartSec(store), sec, '경계가 다음 구간의 시작이 된다');
  }
  const groups = [...new Set(store.board(BOARD_MAIN).placements.map(p => p.groupId))];
  assert.equal(groups.length, 3, '탭 4번이면 구간 3개다');

  // 0~4초 = 0~8카운트, 4~8 = 8~16, 8~12 = 16~24. 전부 8카운트짜리 이름 없는 블록.
  const rows = groups.map(g => store.board(BOARD_MAIN).placements.find(p => p.groupId === g));
  assert.deepEqual(rows.map(p => p.row), [1, 2, 3]);
  assert.equal(rows.every(p => p.length === 8), true);
  assert.equal(rows.every(p => isPending(p)), true);
});

test('받아 적기: 되감아 앞쪽을 찍으면 구간을 만들지 않고 경계만 옮긴다', () => {
  // 뒤로 간 것은 "다시 여기서부터" 라는 뜻이지 거꾸로 된 구간을 만들라는 뜻이 아니다.
  const store = captureStore();
  const ids = counterEnv();
  CaptureCmd.captureToggle(store, { sec: 8 }, { ids });
  const back = CaptureCmd.captureToggle(store, { sec: 4 }, { ids });
  assert.equal(back.placed, undefined, '거꾸로 된 구간을 만들지 않는다');
  assert.equal(CaptureCmd.captureStartSec(store), 4, '경계는 되감은 자리로 옮겨진다');
  assert.deepEqual(store.board(BOARD_MAIN).placements, []);
});

test('받아 적기: 너무 짧으면 구간을 만들지 않되 **흐름은 끊지 않는다**', () => {
  // 손이 떨려 두 번 눌린 것이다. 그전처럼 시작점을 지우면 연속으로 찍던 흐름이 거기서 끊긴다.
  const store = captureStore();
  const ids = counterEnv();
  CaptureCmd.captureToggle(store, { sec: 4 }, { ids });
  const out = CaptureCmd.captureToggle(store, { sec: 4.01 }, { ids });
  assert.equal(out.placed, undefined);
  assert.equal(CaptureCmd.captureStartSec(store), 4.01, '받아 적기는 계속된다');
  assert.deepEqual(store.board(BOARD_MAIN).placements, []);
  // 이어서 제대로 찍으면 그 자리부터 구간이 선다.
  CaptureCmd.captureToggle(store, { sec: 8 }, { ids });
  assert.equal(store.board(BOARD_MAIN).placements.length > 0, true);
});

test('받아 적기: 건너뛰기는 앞 구간을 놓지 않고 경계만 옮긴다', () => {
  const store = captureStore();
  const ids = counterEnv();
  CaptureCmd.captureToggle(store, { sec: 0 }, { ids });
  CaptureCmd.captureToggle(store, { sec: 4 }, { ids });          // 구간 1개
  const skipped = CaptureCmd.captureSkip(store, { sec: 8 });      // 4~8초는 안무가 아니다
  assert.equal(skipped.skipped, true);
  assert.equal(CaptureCmd.captureStartSec(store), 8);
  CaptureCmd.captureToggle(store, { sec: 12 }, { ids });          // 구간 2개째
  const groups = [...new Set(store.board(BOARD_MAIN).placements.map(p => p.groupId))];
  assert.equal(groups.length, 2, '건너뛴 구간은 블록이 되지 않는다');
  // 8x1(0~8카운트)과 8x3(16~24카운트). 가운데 8x2 는 비어 있다.
  assert.deepEqual([...new Set(store.board(BOARD_MAIN).placements.map(p => p.row))].sort(), [1, 3]);

  // 아직 시작도 안 했으면 그냥 여는 것과 같다.
  const fresh = captureStore();
  const open = CaptureCmd.captureSkip(fresh, { sec: 2 });
  assert.equal(open.started, true);
  assert.equal(CaptureCmd.captureStartSec(fresh), 2);
});

test('받아 적기: 그만 누르면 열려 있던 마지막 구간은 버린다', () => {
  const store = captureStore();
  const ids = counterEnv();
  CaptureCmd.captureToggle(store, { sec: 0 }, { ids });
  CaptureCmd.captureToggle(store, { sec: 4 }, { ids });
  const before = store.board(BOARD_MAIN).placements.length;
  assert.deepEqual(CaptureCmd.stopCapture(store), { video: true });
  assert.equal(CaptureCmd.captureStartSec(store), null);
  assert.equal(store.board(BOARD_MAIN).placements.length, before, '이미 놓인 것은 그대로 남는다');
  assert.deepEqual(CaptureCmd.stopCapture(store), NONE, '끝난 뒤 또 누르면 무동작이다');
});

test('받아 적기: 박자가 없으면 시작조차 찍히지 않는다(초를 카운트로 바꿀 수 없다)', () => {
  const store = createStore({ ids: counterEnv() });
  const out = CaptureCmd.captureToggle(store, { sec: 4 }, { ids: counterEnv() });
  assert.equal(out.needsTempo, true);
  assert.equal(CaptureCmd.captureStartSec(store), null);
  assert.equal(CaptureCmd.canCapture(store), false);
});

test('받아 적기: 옛 이름 cancelCapture 도 같은 일을 한다', () => {
  const store = captureStore();
  assert.equal(CaptureCmd.cancelCapture, CaptureCmd.stopCapture);
  assert.deepEqual(CaptureCmd.cancelCapture(store), NONE, '찍은 것이 없으면 무동작');
  CaptureCmd.captureToggle(store, { sec: 4 }, { ids: counterEnv() });
  assert.deepEqual(CaptureCmd.cancelCapture(store), { video: true });
  assert.equal(CaptureCmd.captureStartSec(store), null);
});

test('받아 적기: 보정점이 있으면 흔들리는 템포를 따라 자리가 잡힌다', () => {
  const store = captureStore();
  // 8카운트가 4초가 아니라 6초에 온다고 보정점을 찍는다 — 그 구간은 느려진 셈이다.
  VideoCmd.addTempoPoint(store, { count: 8, sec: 6 });
  CaptureCmd.captureToggle(store, { sec: 6 }, { ids: counterEnv() });
  CaptureCmd.captureToggle(store, { sec: 10 }, { ids: counterEnv() });
  const placed = store.board(BOARD_MAIN).placements;
  assert.equal(placed[0].row, 2, '보정점 덕에 6초가 8카운트(8x2의 1)로 떨어진다');
  assert.equal(placed[0].startIndex, 0);
});

test('받아 적기: 찍어 둔 마커를 전부 블록으로 옮긴다(이름표가 있으면 그 이름으로)', () => {
  const store = captureStore();
  VideoCmd.addMarkerAt(store, { inSec: 0, outSec: 4, fromCount: 0, toCount: 8, label: '찰스턴' });
  VideoCmd.addMarkerAt(store, { inSec: 4, outSec: 8, fromCount: 8, toCount: 16, label: '' });
  const out = CaptureCmd.markersToBlocks(store, {}, { ids: counterEnv() });
  assert.equal(out.placed, 2);
  const groups = [...new Set(store.board(BOARD_MAIN).placements.map(p => p.groupId))];
  assert.equal(groups.length, 2);
  const named = store.board(BOARD_MAIN).placements.filter(p => p.name === '찰스턴');
  assert.equal(named.length, 1);
  assert.equal(named[0].pending, undefined, '이름이 있으면 이름 없는 블록이 아니다');
  assert.equal(named[0].length, 8);
  assert.equal(pendingGroupIds(store.board(BOARD_MAIN).placements).length, 1, '이름표 없는 마커 하나가 이름 없는 블록이 된다');
  assert.equal(VideoCmd.mediaState(store).markers.length, 2, '마커는 그대로 남는다');
  assert.deepEqual(CaptureCmd.markersToBlocks(createStore({ ids: counterEnv() }), {}, { ids: counterEnv() }), NONE);
});

test('이름 없는 블록: 저장·불러오기를 살아서 건너고 이름을 붙이면 pending 이 사라진다', () => {
  const store = captureStore();
  CaptureCmd.captureToggle(store, { sec: 4 }, { ids: counterEnv() });
  CaptureCmd.captureToggle(store, { sec: 8 }, { ids: counterEnv() });
  const board = store.board(BOARD_MAIN);
  const state = store.get();
  const file = buildProjectFile({
    rows: board.rows, cols: board.cols, categories: state.categories,
    moveLibrary: state.library, placements: board.placements, routines: state.routines,
    ...state.links, media: state.media
  });

  const back = normalizeProject(JSON.parse(JSON.stringify(file)), { ids: counterEnv() });
  assert.equal(back.placements.length, 1);
  assert.equal(back.placements[0].pending, true, '이름 없는 블록은 버려지지 않는다');
  assert.equal(back.placements[0].name, '');

  // pending 표시가 없는 빈 이름은 예전대로 버린다(손상된 파일과 구분하는 유일한 수단이다).
  const damaged = normalizeProject({ ...file, placements: [{ ...file.placements[0], pending: undefined }] }, { ids: counterEnv() });
  assert.equal(damaged.placements.length, 0);

  const named = nameGroup(back.placements, back.placements[0].groupId, '  찰스턴  ');
  assert.equal(named[0].name, '찰스턴');
  assert.equal(named[0].pending, undefined);
  assert.equal(isPending(named[0]), false);
  assert.equal(nameGroup(back.placements, back.placements[0].groupId, '   '), back.placements, '빈 이름은 아무것도 바꾸지 않는다');
});

test('이름 있는 배치의 JSON 바이트는 그대로다(pending 키는 참일 때만 붙는다)', () => {
  const ids = counterEnv();
  const board = { rows: 8, cols: 8, hasIntroRow: true, placements: [] };
  const withName = place(board, { move: { name: '찰스턴', category: 'basic' }, startRow: 1, startIndex: 0, totalCount: 4 }, ids);
  assert.equal(Object.keys(withName.placements[0]).includes('pending'), false);
  const nameless = place(board, { move: { name: '', category: 'basic', pending: true }, startRow: 1, startIndex: 0, totalCount: 4 }, ids);
  assert.deepEqual(Object.keys(nameless.placements[0]),
    ['id', 'groupId', 'name', 'category', 'pending', 'row', 'startIndex', 'length', 'subRow']);
});

test('받아 적기: 고른 블록에 이름을 붙이면 이름 있는 블록만 남는다(이름 있던 것은 안 건드린다)', () => {
  const store = captureStore();
  const capIds = counterEnv();
  CaptureCmd.captureToggle(store, { sec: 0 }, { ids: capIds });
  CaptureCmd.captureToggle(store, { sec: 4 }, { ids: capIds });
  // 이름 있는 블록도 하나 놓고 둘 다 고른다.
  const board = store.board(BOARD_MAIN);
  // ⚠ counterEnv() 는 부를 때마다 1부터 다시 센다 — 같은 보드에 두 번 놓을 때는 **하나를 돌려 써야**
  //   groupId 가 겹치지 않는다(겹치면 두 블록이 한 그룹이 되어 이름이 함께 바뀐다).
  const named = place(board, { move: { name: '킥볼체인지', category: Object.keys(store.get().categories)[0] }, startRow: 3, startIndex: 0, totalCount: 2 }, capIds);
  store.setBoard(BOARD_MAIN, { placements: named.placements });
  const groups = [...new Set(store.board(BOARD_MAIN).placements.map(p => p.groupId))];
  store.update({ selection: new Set(groups) });

  assert.equal(CaptureCmd.pendingCount(store), 1);
  // 이름은 화면 층의 인라인 입력이 묻고 label 로 넘긴다(RM-04 — 전에는 prompt 창이었다)
  const out = CaptureCmd.nameSelected(store, { label: '찰스턴' });
  assert.equal(out.named, 1, '이름 없는 블록만 바뀐다');
  const after = store.board(BOARD_MAIN).placements;
  assert.equal(CaptureCmd.pendingCount(store), 0);
  assert.deepEqual([...new Set(after.map(p => p.name))].sort(), ['찰스턴', '킥볼체인지']);
  assert.equal(after.every(p => p.pending === undefined), true);

  // 취소와 빈 이름은 아무것도 바꾸지 않는다.
  store.update({ selection: new Set(groups) });
  assert.deepEqual(CaptureCmd.nameSelected(store, { label: null }), NONE);
  assert.deepEqual(CaptureCmd.nameSelected(store, { label: '  ' }), NONE);
});

// ─────────────────────────────────────────────────────────────────────────────
// 넓은 화면의 셀 폭 맞추기 (2026-09-12)
//
// 영상 패널을 기본으로 열면서 생겼다. 1280px 창에서 8칸 표가 162px 모자랐고, 그대로 두면 6·7·8
// 카운트가 가로 스크롤 뒤로 숨는다. 여기서 지키는 것은 셋이다 — 필요할 때만 줄인다, 하한에서
// 멈춘다, 자리가 다시 생기면 도로 커진다.
// ─────────────────────────────────────────────────────────────────────────────

test('fitCellWidth: 모자라면 줄이고 **남으면 늘린다**', () => {
  // 고정분(행 라벨 88 + 비고 60 + 틈 24) = 172. 8칸 × 76 = 608 → 780 이 필요하다.
  const base = { cols: 8, currentCellW: DESKTOP_CELL_W, neededW: 780 };
  assert.equal(fitCellWidth({ ...base, availableW: 780 }), null, '딱 맞으면 CSS 기본값 그대로 둔다');
  // 618 = 1280px 창에서 영상 패널을 열었을 때 실제로 주어지던 폭.
  assert.equal(fitCellWidth({ ...base, availableW: 618 }), 55, '(618 − 172) / 8 = 55.75 → 55');
  // 2026-09-21 — 영상이 안무표 위 띠로 올라가 폭이 통째로 남게 되자, 76px 에서 멈추던 옛 규칙은
  // 오른쪽에 250px 를 빈 채로 두었다. 이제 남는 자리를 쓴다.
  assert.equal(fitCellWidth({ ...base, availableW: 900 }), 91, '(900 − 172) / 8 = 91 — 남으면 늘린다');
  assert.equal(fitCellWidth({ ...base, availableW: 5000 }), MAX_FIT_CELL_W, '상한에서 멈춘다');
});

test('fitCellWidth: 하한에서 멈춘다 — 그 아래는 줄이는 게 아니라 못 쓰게 만드는 것이다', () => {
  // 32칸 안무표를 좁은 자리에 넣으려 하면 하한에 닿는다(그 뒤로는 원래대로 가로로 민다).
  const out = fitCellWidth({ cols: 32, currentCellW: DESKTOP_CELL_W, neededW: 32 * 76 + 172, availableW: 600 });
  assert.equal(out, MIN_FIT_CELL_W);
  // 고정분만으로 이미 넘쳐도 음수나 0 이 나오지 않는다(격자가 통째로 사라지는 사고를 막는다).
  assert.equal(fitCellWidth({ cols: 8, currentCellW: DESKTOP_CELL_W, neededW: 780, availableW: 100 }), MIN_FIT_CELL_W);
});

test('fitCellWidth: 한 번 줄인 뒤 자리가 생기면 도로 커진다(현재 폭에서 재도 된다)', () => {
  // 이미 55px 로 줄어 있는 상태에서 잰 값. 고정분은 셀 폭과 무관하므로 같은 식이 성립한다.
  const shrunk = { cols: 8, currentCellW: 55, neededW: 8 * 55 + 172 };
  assert.equal(fitCellWidth({ ...shrunk, availableW: 780 }), null, '기준값(76)에 딱 맞으면 CSS 에 맡긴다');
  assert.equal(fitCellWidth({ ...shrunk, availableW: 900 }), 91, '더 남으면 기준값을 넘어서까지 커진다');
  assert.equal(fitCellWidth({ ...shrunk, availableW: 700 }), 66, '조금 생기면 그만큼만 커진다');
  assert.equal(fitCellWidth({ ...shrunk, availableW: 618 }), 55, '그대로면 그대로다');
});

test('fitCellWidth: 못 재는 값은 조용히 넘긴다', () => {
  const ok = { cols: 8, currentCellW: 76, neededW: 780, availableW: 618 };
  assert.equal(fitCellWidth({ ...ok, cols: 0 }), null);
  assert.equal(fitCellWidth({ ...ok, availableW: 0 }), null, '아직 안 그려진 보드');
  assert.equal(fitCellWidth({ ...ok, currentCellW: NaN }), null);
  assert.equal(fitCellWidth({ ...ok, neededW: undefined }), null);
});

// ─────────────────────────────────────────────────────────────────────────────
// 영상 목록 (2026-09-12) — 같은 안무를 여러 번 찍는다
//
// 그전에는 영상이 하나였고, 영상을 바꿔도 마커가 **지워지지 않고 남아** 다른 영상의 같은 초를
// 가리켰다. 그게 날아가는 것보다 나빴다. 여기서 지키는 것은 넷이다 —
// 영상마다 마커·박자가 따로 살 것, 같은 영상은 하나로 볼 것, bpm(곡의 성질)은 물려줄 것,
// 옛 파일이 클립 하나로 들어올 것.
// ─────────────────────────────────────────────────────────────────────────────

test('영상 목록: 영상을 바꾸면 마커가 따라오지 않고, 되돌아오면 그대로 붙어 있다', () => {
  const store = createStore();
  VideoCmd.setFileSource(store, { name: 'take1.mov' });
  VideoCmd.setTempo(store, { tempo: { bpm: 120, anchorSec: 12, anchorCount: 0 } });
  VideoCmd.addMarkerAt(store, { inSec: 12, outSec: 16, fromCount: 0, toCount: 8, label: '찰스턴' });

  VideoCmd.setFileSource(store, { name: 'take2.mov' });
  assert.equal(VideoCmd.mediaState(store).markers.length, 0, '다른 영상에 남의 마커가 붙어 있다');
  assert.equal(VideoCmd.mediaState(store).tempo.bpm, 120, 'bpm 은 곡의 성질이라 따라온다');
  assert.equal(VideoCmd.mediaState(store).tempo.anchorSec, 0, '시작 지점은 영상의 성질이라 안 따라온다');
  assert.equal(clipList(store).clips.length, 2);

  // 되돌아가면 그 영상의 마커가 그대로 있다.
  VideoCmd.setFileSource(store, { name: 'take1.mov' });
  assert.equal(VideoCmd.mediaState(store).markers.length, 1);
  assert.equal(VideoCmd.mediaState(store).tempo.anchorSec, 12);
  assert.equal(clipList(store).clips.length, 2, '같은 영상을 다시 골랐는데 클립이 늘었다');
});

test('영상 목록: 이름은 파일 이름과 따로 관리하고 기본값은 순번이다', () => {
  const store = createStore();
  VideoCmd.setFileSource(store, { name: 'IMG_4821.MOV' });
  VideoCmd.setFileSource(store, { name: 'IMG_4822.MOV' });
  assert.deepEqual(clipList(store).clips.map(c => c.name), ['테이크 1', '테이크 2']);
  assert.equal(defaultClipName(0), '테이크 1');

  const id = clipList(store).clips[1].id;
  assert.deepEqual(VideoCmd.renameClip(store, { id, name: '  9/12 두 번째  ' }), { video: true });
  assert.equal(clipList(store).clips[1].name, '9/12 두 번째');
  assert.deepEqual(VideoCmd.renameClip(store, { id, name: '   ' }), NONE, '빈 이름은 거절한다');
  assert.deepEqual(VideoCmd.renameClip(store, { id: '없는id', name: 'x' }), NONE);
  // 파일 이름은 그대로 남아 목록에서 함께 보인다.
  assert.deepEqual(clipList(store).clips[1].source, { kind: 'file', name: 'IMG_4822.MOV' });
});

test('영상 목록: 갈아타면 In/Out 과 받아 적던 시작점이 비워진다(남의 영상 시각이다)', () => {
  const store = createStore();
  VideoCmd.setFileSource(store, { name: 'a.mov' });
  VideoCmd.setFileSource(store, { name: 'b.mov' });
  VideoCmd.setInOut(store, { inSec: 10, outSec: 20 });
  const first = clipList(store).clips[0].id;
  assert.deepEqual(VideoCmd.selectClip(store, { id: first }), { video: true });
  assert.equal(VideoCmd.inOutRange(store), null, '남의 영상의 In/Out 이 남았다');
  assert.equal(VideoCmd.mediaState(store).source.name, 'a.mov');
  assert.deepEqual(VideoCmd.selectClip(store, { id: first }), NONE, '이미 그 영상이면 할 일이 없다');
  assert.deepEqual(VideoCmd.selectClip(store, { id: '없는id' }), NONE);
});

test('영상 목록: 지우면 그 영상의 마커도 함께 가고 다음 영상이 활성이 된다', () => {
  const store = createStore();
  VideoCmd.setFileSource(store, { name: 'a.mov' });
  VideoCmd.setTempo(store, { tempo: { bpm: 100 } });
  VideoCmd.addMarkerAt(store, { inSec: 1, outSec: 2, fromCount: 0, toCount: 8 });
  VideoCmd.setFileSource(store, { name: 'b.mov' });
  const [a, b] = clipList(store).clips.map(c => c.id);

  assert.deepEqual(VideoCmd.removeClip(store, { id: '없는id' }), NONE);
  assert.deepEqual(VideoCmd.removeClip(store, { id: b }), { video: true });
  assert.deepEqual(clipList(store).clips.map(c => c.id), [a]);
  assert.equal(clipList(store).activeId, a, '지운 것이 활성이었으면 남은 것으로 옮겨 간다');
  assert.equal(VideoCmd.mediaState(store).markers.length, 1, 'a 의 마커는 a 에 남아 있어야 한다');

  assert.deepEqual(VideoCmd.removeClip(store, { id: a }), { video: true });
  assert.equal(isEmptyMedia(store.get().media), true, '마지막 영상을 지우면 빈 블록이다');
});

test('영상 목록: 어디를 덮는지는 마커가 말하고, 마커가 없으면 "모른다"다', () => {
  assert.equal(clipCoverage({ markers: [] }), null, '0% 가 아니라 모른다 — 영상만 올리고 안 찍었을 수 있다');
  assert.deepEqual(
    clipCoverage({ markers: [{ fromCount: 8, toCount: 16 }, { fromCount: 0, toCount: 8 }, { fromCount: 32, toCount: 40 }] }),
    { fromCount: 0, toCount: 40, markers: 3 });
});

test('영상 목록: 소스 없이 찍은 박자는 주소를 넣으면 그 영상의 것이 된다(클립이 갈라지지 않는다)', () => {
  const store = createStore();
  VideoCmd.markTempoPoint(store, { count: 0, sec: 2 });
  VideoCmd.markTempoPoint(store, { count: 32, sec: 12 });          // 192bpm
  assert.equal(clipList(store).clips.length, 1);
  assert.equal(clipList(store).clips[0].id, SOURCELESS_CLIP_ID);

  VideoCmd.setSource(store, { url: 'https://youtu.be/abc' });
  assert.equal(clipList(store).clips.length, 1, '주소를 나중에 넣었을 뿐인데 클립이 둘이 됐다');
  assert.equal(clipList(store).clips[0].id, clipIdOf({ kind: 'youtube', url: 'https://youtu.be/abc' }));
  assert.equal(VideoCmd.mediaState(store).tempo.bpm, 192, '먼저 찍어 둔 박자가 남의 클립에 남았다');
});

test('영상 목록: 옛 파일(영상 하나)은 클립 하나로 들어오고 다시 저장해도 내용이 같다', () => {
  const old = {
    tempo: { bpm: 120, beatsPerCount: 1, anchorSec: 2, anchorCount: 0 },
    source: { kind: 'file', name: 'take.mov' },
    markers: [{ id: 'mk:0:8:1000', inSec: 1, outSec: 2, fromCount: 0, toCount: 8, label: 'a' }]
  };
  const m = normalizeMedia(old);
  assert.equal(m.clips.length, 1);
  assert.equal(m.clips[0].name, '테이크 1');
  assert.equal(m.activeId, 'file:take.mov');
  assert.deepEqual(activeClipOf(m).markers, old.markers);
  // 새 모양으로 다시 읽어도 같은 값이다(왕복이 멱등이다).
  assert.deepEqual(normalizeMedia(serializeMedia(m)), m);
});

// ─────────────────────────────────────────────────────────────────────────────
// 속도·가속도 (2026-09-12, domain/kinematics.js)
//
// 여기서 지키는 것은 하나다 — **답을 아는 신호를 넣어 그 답이 나오는가.** 실제 영상에서 나온 숫자가
// "그럴듯해 보인다"는 것은 검증이 아니다. 등속·등가속·원운동은 손으로 답을 낼 수 있으므로,
// 미분이 맞는지는 그 셋으로 못박고, 잡음·끊긴 구간은 성질로 못박는다.
// ─────────────────────────────────────────────────────────────────────────────

/** 3차원 점 시계열을 만든다. fn(t) → {x,y,z}. */
function pointSamples(fn, { fps = 30, seconds = 2 } = {}) {
  const out = [];
  const n = Math.round(fps * seconds);
  for (let i = 0; i < n; i++) {
    const sec = i / fps;
    out.push({ sec, ...fn(sec) });
  }
  return out;
}

/** 가장자리(미분이 null 인 자리)를 뺀 가운데 값들. */
function middle(rows, key) {
  return rows.map(r => r[key]).filter(v => v !== null && Number.isFinite(v));
}

test('kinematics: 등속 운동은 속도가 일정하고 가속도가 0 이다', () => {
  const s = pointSamples(t => ({ x: 2 * t, y: 0, z: 0 }));      // 2 m/s
  const rows = Kin.derive(s);
  const speeds = middle(rows, 'speed');
  const accels = middle(rows, 'accel');
  assert.ok(speeds.length > 50);
  for (const v of speeds) assert.ok(Math.abs(v - 2) < 1e-9, `속도가 2 가 아니다: ${v}`);
  for (const a of accels) assert.ok(Math.abs(a) < 1e-9, `가속도가 0 이 아니다: ${a}`);
});

test('kinematics: 등가속 운동은 가속도가 그 값으로 나온다', () => {
  // x = ½at², a = 6 m/s². 중앙차분은 등가속에서 **정확하다**(2차항까지 맞다).
  const s = pointSamples(t => ({ x: 0.5 * 6 * t * t, y: 0, z: 0 }));
  const rows = Kin.derive(s);
  for (const a of middle(rows, 'accel')) assert.ok(Math.abs(a - 6) < 1e-6, `가속도가 6 이 아니다: ${a}`);
  // 속도는 시각에 비례해 자란다(v = at).
  const last = rows[rows.length - 2];
  assert.ok(Math.abs(last.speed - 6 * last.sec) < 1e-6);
});

test('kinematics: 원운동의 구심가속도는 ω²r 이다', () => {
  const r = 0.5, w = 4;                                          // 반지름 0.5m, 4 rad/s
  const s = pointSamples(t => ({ x: r * Math.cos(w * t), y: r * Math.sin(w * t), z: 0 }), { fps: 120, seconds: 2 });
  const rows = Kin.derive(s, { maxGapSec: 1 });
  const speeds = middle(rows, 'speed');
  const accels = middle(rows, 'accel');
  const avgSpeed = speeds.reduce((a, b) => a + b, 0) / speeds.length;
  const avgAccel = accels.reduce((a, b) => a + b, 0) / accels.length;
  assert.ok(Math.abs(avgSpeed - w * r) < 0.01, `속도 ${avgSpeed} ≠ ωr ${w * r}`);
  assert.ok(Math.abs(avgAccel - w * w * r) < 0.05, `가속도 ${avgAccel} ≠ ω²r ${w * w * r}`);
});

test('kinematics: 끊긴 구간을 건너뛰며 미분하지 않는다', () => {
  // 1초 동안 가만히 있다가 **0.5초를 놓치고** 저만치 가 있다. 이어 붙이면 없던 급가속이 생긴다.
  const s = [
    { sec: 0.0, x: 0, y: 0, z: 0 }, { sec: 0.1, x: 0, y: 0, z: 0 }, { sec: 0.2, x: 0, y: 0, z: 0 },
    { sec: 0.8, x: 3, y: 0, z: 0 }, { sec: 0.9, x: 3, y: 0, z: 0 }, { sec: 1.0, x: 3, y: 0, z: 0 }
  ];
  const rows = Kin.derive(s, { maxGapSec: 0.25 });
  assert.equal(rows[2].speed, null, '0.6초 벌어진 자리를 이어 미분했다');
  assert.equal(rows[3].speed, null);
  // 간격을 넉넉히 잡으면 이어 붙는다(규칙이 값이지 우연이 아님을 보인다).
  const loose = Kin.derive(s, { maxGapSec: 1 });
  assert.ok(loose[2].speed > 0);
});

test('kinematics: 평활화가 잡음이 만든 가짜 가속도를 걷어낸다', () => {
  // 가만히 있는 점에 ±2mm 떨림. 참 가속도는 0 인데, 날것으로 두 번 미분하면 큰 값이 나온다.
  // ⚠ 떨림을 `+1,-1,+1,-1…` 로 만들면 안 된다 — 중앙차분은 앞뒤 표본을 보는데 그 둘이 언제나
  //   같은 값이라 속도가 **정확히 0** 으로 나온다(나이퀴스트 주파수에서 중앙차분은 눈이 먼다).
  //   실제 랜드마크 떨림은 그렇게 규칙적이지 않으므로, 결정론적이되 폭넓은 수열을 쓴다.
  const jitter = [0.3, -1, 0.8, 0.1, -0.6, 1, -0.2, -0.9, 0.5, 0.7,
                  -1, 0.2, 0.9, -0.4, -0.7, 0.6, 1, -0.3, -0.8, 0.4];
  const s = jitter.map((j, i) => ({ sec: i / 30, x: j * 0.002, y: 0, z: 0 }));
  const raw = Kin.derive(s);
  const smoothed = Kin.derive(Kin.smooth(s, ['x', 'y', 'z'], 5));
  const peak = (rows) => Math.max(...middle(rows, 'accel'));
  // 재 보면 ±2mm·30fps 의 떨림만으로 **1.6 m/s² 쯤의 가짜 가속도**가 선다(가만히 있는 점인데도).
  // 평활화 창 5 면 0.4 쯤으로 내려간다. 실제 춤의 봉우리가 20 m/s² 대이므로 그 위에서는 읽을 수
  // 있지만, 이 바닥값을 모르면 작은 값을 동작으로 착각하게 된다.
  assert.ok(peak(raw) > 1, `가만히 있는 점인데 가짜 가속도가 안 생겼다: ${peak(raw)}`);
  assert.ok(peak(smoothed) < peak(raw) / 3, `평활화가 잡음을 못 걷어냈다: ${peak(raw)} → ${peak(smoothed)}`);
  assert.ok(peak(smoothed) < 1, `평활화 뒤에도 바닥값이 1 m/s² 를 넘으면 작은 동작을 못 읽는다: ${peak(smoothed)}`);
});

test('kinematics: 평활화는 시각을 건드리지 않고 가장자리에서 값을 버리지 않는다', () => {
  const s = pointSamples(t => ({ x: t, y: 0, z: 0 }), { fps: 10, seconds: 1 });
  const out = Kin.smooth(s, ['x'], 5);
  assert.equal(out.length, s.length);
  assert.deepEqual(out.map(r => r.sec), s.map(r => r.sec));
  for (const r of out) assert.ok(Number.isFinite(r.x));
  assert.deepEqual(Kin.smooth(s, ['x'], 1), s, '창이 1 이면 그대로다');
});

test('kinematics: 각속도는 도/초로 나오고 부호가 아니라 크기다', () => {
  // 90도에서 180도로 1초에 걸쳐 편다 → 90°/s.
  const s = [];
  for (let i = 0; i <= 30; i++) s.push({ sec: i / 30, deg: 90 + 90 * (i / 30) });
  const rows = Kin.deriveAngle(s);
  for (const v of middle(rows, 'degPerSec')) assert.ok(Math.abs(v - 90) < 1e-6);
  // 되감아도(줄어들어도) 크기는 같다.
  const back = s.map((p, i) => ({ sec: p.sec, deg: 180 - 90 * (i / 30) }));
  for (const v of middle(Kin.deriveAngle(back), 'degPerSec')) assert.ok(Math.abs(v - 90) < 1e-6);
});

test('kinematics: 요약은 어떻게 쟀는지를 함께 돌려준다(단위·평활화·커버리지)', () => {
  // world 좌표를 가진 사람 하나. 오른손목만 2 m/s 로 움직인다.
  const frames = [];
  for (let i = 0; i < 45; i++) {
    const t = i / 15;
    const pt = (x, y) => ({ x, y, z: 0, score: 0.9 });
    frames.push({
      sec: t,
      subjects: [{
        score: 0.9,
        points: { rightWrist: pt(0.5, 0.5), leftWrist: pt(0.4, 0.5) },
        world: { rightWrist: { x: 2 * t, y: 0, z: 0, score: 0.9 }, leftWrist: { x: 0, y: 0, z: 0, score: 0.9 } }
      }]
    });
  }
  const sum = Kin.summarizeMotion(frames, { points: ['rightWrist', 'leftWrist'], keys: [] });
  assert.equal(sum.space, 'world');
  assert.deepEqual(sum.unit, { speed: 'm/s', accel: 'm/s²' });
  assert.equal(sum.smoothing, 5, '평활화 창을 값으로 돌려줘야 다른 요약과 견줄 수 있다');
  assert.ok(Math.abs(sum.points.rightWrist.peakSpeed - 2) < 0.01);
  assert.ok(Math.abs(sum.points.leftWrist.peakSpeed) < 1e-9, '안 움직인 점은 0 이다');
  assert.equal(sum.points.rightWrist.coverage, 1);

  // 신뢰도가 낮은 프레임은 표본에서 빠지고 **커버리지가 그 사실을 말한다**.
  const half = frames.map((f, i) => i % 2 ? f : {
    ...f, subjects: [{ ...f.subjects[0], points: { ...f.subjects[0].points, rightWrist: { x: 0.5, y: 0.5, z: 0, score: 0.1 } } }]
  });
  const partial = Kin.summarizeMotion(half, { points: ['rightWrist'], keys: [] });
  assert.ok(partial.points.rightWrist.coverage < 0.6);
});

test('kinematics: 재는 방법이 다르면 견주기를 거절한다', () => {
  const a = { space: 'world', smoothing: 5, points: { rightWrist: { peakSpeed: 2, peakAccel: 10 } } };
  const b = { space: 'screen', smoothing: 5, points: { rightWrist: { peakSpeed: 3, peakAccel: 12 } } };
  assert.deepEqual(Kin.compareMotion(a, b), { ok: false, reason: 'space' });
  assert.deepEqual(Kin.compareMotion(a, { ...a, smoothing: 9 }), { ok: false, reason: 'smoothing' });
  const ok = Kin.compareMotion(a, { ...a, points: { rightWrist: { peakSpeed: 3, peakAccel: 12 } } });
  assert.equal(ok.ok, true);
  assert.equal(ok.points.rightWrist.deltaPeakSpeed, 1);
  assert.equal(ok.points.rightWrist.deltaPeakAccel, 2);
});

// ─────────────────────────────────────────────────────────────────────────────
// 프로젝트 파일 보관 (2026-09-13) — adapters/projectServer
//
// 그전에는 `프로젝트 저장` 이 브라우저 다운로드 폴더로 떨어뜨리는 것이 전부였고 앱은 그 자리를
// 몰랐다. 여기서 지키는 것은 계약 셋이다 — **던지지 않는다**(서버가 없으면 null·빈 배열),
// 이름을 URL 에 안전하게 싣는다, 덮어쓰기가 기본이다.
// ─────────────────────────────────────────────────────────────────────────────

/** 요청을 기록하는 가짜 fetch. res 를 함수로 주면 경로별로 다르게 답한다. */
function fakeFetch(res) {
  const calls = [];
  const impl = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', body: init.body });
    const out = typeof res === 'function' ? res(url, init) : res;
    if (out instanceof Error) throw out;
    return out;
  };
  impl.calls = calls;
  return impl;
}
/** ⚠ `headers` 도 흉내 낸다 — 어댑터가 X-Choreo-Mtime-Ns 를 읽는다(2026-09-22). */
const okJson = (data, headers = {}) => ({
  ok: true, status: 200, json: async () => data,
  headers: { get: (k) => headers[k] ?? null }
});
/** 다른 곳에서 바뀌었다 — 서버가 409 로 거절하고 지금 판의 표식을 돌려준다. */
const conflictJson = (mtimeNs) => ({
  ok: false, status: 409, json: async () => ({ ok: false, error: 'changed elsewhere', mtimeNs }),
  headers: { get: () => null }
});

test('projectServer: 서버가 없으면 던지지 않고 null·빈 배열이다', async () => {
  const none = createProjectServer({ fetchImpl: null });
  assert.equal(await none.save('가', { a: 1 }), null);
  assert.deepEqual(await none.list(), []);
  assert.equal(await none.read('가'), null);
  assert.equal(await none.dirOf(), '');

  // fetch 가 던져도 마찬가지다 — 정적 호스팅에서 기능만 꺼지고 앱은 살아야 한다.
  const boom = createProjectServer({ fetchImpl: fakeFetch(new Error('network')) });
  assert.equal(await boom.save('가', {}), null);
  assert.deepEqual(await boom.list(), []);
});

test('projectServer: 한글·공백 이름을 URL 에 싣고 JSON 본문으로 보낸다', async () => {
  // 실측으로 인코딩 없이 보내면 요청 줄이 깨져 400 이 난다.
  const f = fakeFetch(okJson({ ok: true, name: '9월 공연.json', size: 12, dir: '/p' }));
  const api = createProjectServer({ fetchImpl: f });
  const saved = await api.save('9월 공연', { version: 1 });
  assert.deepEqual(saved, { name: '9월 공연.json', size: 12, dir: '/p', mtimeNs: '' });
  assert.equal(f.calls[0].method, 'PUT');
  assert.equal(f.calls[0].url, `/api/projects?name=${encodeURIComponent('9월 공연')}`);
  assert.ok(!f.calls[0].url.includes(' '), '공백이 날것으로 실렸다');
  assert.deepEqual(JSON.parse(f.calls[0].body), { version: 1 });

  assert.equal(await api.save('   ', {}), null, '빈 이름은 보내지도 않는다');
  assert.equal(f.calls.length, 1);
});

test('projectServer: 목록은 서버가 준 순서 그대로 돌려준다(정렬은 서버 몫)', async () => {
  const items = [{ name: 'b.json', size: 2, mtime: 200 }, { name: 'a.json', size: 1, mtime: 100 }];
  const api = createProjectServer({ fetchImpl: fakeFetch(okJson({ ok: true, dir: '/p', projects: items })) });
  assert.deepEqual(await api.list(), items);
  assert.equal(await api.dirOf(), '/p');

  // 모양이 틀린 응답은 빈 배열로 흡수한다(던지지 않는다).
  const weird = createProjectServer({ fetchImpl: fakeFetch(okJson({ ok: true })) });
  assert.deepEqual(await weird.list(), []);
});

test('projectServer: 지우기는 DELETE 로 가고 서버가 없으면 false 다', async () => {
  const f = fakeFetch(okJson({ ok: true, name: '9월 공연.json', dir: '/p' }));
  const api = createProjectServer({ fetchImpl: f });
  assert.equal(await api.remove('9월 공연'), true);
  assert.equal(f.calls[0].method, 'DELETE');
  assert.equal(f.calls[0].url, `/api/projects?name=${encodeURIComponent('9월 공연')}`);

  assert.equal(await api.remove(''), false, '빈 이름은 보내지도 않는다');
  assert.equal(f.calls.length, 1);
  assert.equal(await createProjectServer({ fetchImpl: null }).remove('가'), false);
});

test('projectServer: 없는 파일을 읽으면 null 이고, 있으면 내용 그대로다', async () => {
  const api = createProjectServer({
    // 경로에도 인코딩이 걸리므로 가짜 서버도 디코드해서 본다.
    fetchImpl: fakeFetch((url) => (decodeURIComponent(url).includes('있는것')
      ? okJson({ version: 1, fileName: '있는것' })
      : { ok: false, status: 404, json: async () => ({ ok: false }) }))
  });
  assert.deepEqual(await api.read('있는것'), { version: 1, fileName: '있는것' });
  assert.equal(await api.read('없는것'), null);
  assert.equal(await api.read(''), null, '빈 이름은 보내지도 않는다');
});

// ─────────────────────────────────────────────────────────────────────────────
// 같은 영상을 두 번 올리지 않는다 (2026-09-13)
//
// 실측: 한 폴더에 754MB 가 쌓였는데 그중 530MB 가 같은 파일의 사본이었다(같은 영상을 열 때마다
// ` (2)`, ` (3)` 이 붙었다). 폰에서는 100MB 를 5G 로 다시 올리는 값까지 들었다.
// ─────────────────────────────────────────────────────────────────────────────

test('findStoredClip: 이름과 크기가 같으면 이미 있는 것을 쓴다', () => {
  const clips = [
    { name: '다른 것.mp4', size: 500, path: 'video-clip/p/다른 것.mp4' },
    { name: '9월 공연.mp4', size: 102431603, path: 'video-clip/p/9월 공연.mp4' }
  ];
  assert.equal(findStoredClip(clips, { name: '9월 공연.mp4', size: 102431603 }).path,
    'video-clip/p/9월 공연.mp4');

  // 크기가 다르면 다른 영상이다 — 같은 이름이어도 새로 올려야 한다(다시 찍은 테이크).
  assert.equal(findStoredClip(clips, { name: '9월 공연.mp4', size: 999 }), null);
  assert.equal(findStoredClip(clips, { name: '없는 것.mp4', size: 102431603 }), null);
});

test('findStoredClip: 이미 쌓인 번호 사본도 같은 것으로 본다', () => {
  // 이 기능이 생기기 전에 만들어진 사본들이다. 하나를 골라 쓰면 더 늘지 않는다.
  const clips = [
    { name: '필소굿 (3).mp4', size: 102431603, path: 'video-clip/p/필소굿 (3).mp4' },
    { name: '필소굿 (2).mp4', size: 102431603, path: 'video-clip/p/필소굿 (2).mp4' }
  ];
  assert.equal(findStoredClip(clips, { name: '필소굿.mp4', size: 102431603 }).name, '필소굿 (3).mp4');

  // ⚠ ` (1)` 은 서버가 붙이는 번호가 아니다(2 부터다) — 사용자 파일 이름의 일부이므로 남의 사본으로 보지 않는다.
  assert.equal(findStoredClip([{ name: '필소굿 (1).mp4', size: 7, path: 'x' }],
    { name: '필소굿.mp4', size: 7 }), null, '(1) 을 서버 사본으로 오인했다');
  // 반대로 이름 자체가 ' (1)' 로 끝나는 파일의 사본은 찾아야 한다.
  assert.equal(findStoredClip([{ name: '필소굿 (1) (2).mp4', size: 7, path: 'ok' }],
    { name: '필소굿 (1).mp4', size: 7 }).path, 'ok');

  // 확장자가 다르면 다른 파일이다.
  assert.equal(findStoredClip([{ name: '필소굿 (2).mov', size: 10, path: 'x' }],
    { name: '필소굿.mp4', size: 10 }), null);

  // 이름에 정규식 기호가 있어도 터지지 않는다(괄호·점은 파일 이름에 흔하다).
  const tricky = [{ name: 'a+b (2) [x].mp4', size: 7, path: 'video-clip/p/a+b (2) [x].mp4' }];
  assert.equal(findStoredClip(tricky, { name: 'a+b [x].mp4', size: 7 }), null);
  assert.equal(findStoredClip([{ name: 'a+b (2).mp4', size: 7, path: 'ok' }],
    { name: 'a+b.mp4', size: 7 }).path, 'ok');
});

test('findStoredClip: 모르는 입력은 조용히 null 이다(올리는 쪽으로 떨어진다)', () => {
  assert.equal(findStoredClip(null, { name: 'a.mp4', size: 1 }), null);
  assert.equal(findStoredClip([], { name: 'a.mp4', size: 1 }), null);
  assert.equal(findStoredClip([{ name: 'a.mp4', size: 0 }], { name: 'a.mp4', size: 0 }), null,
    '크기 0 은 판단 근거가 못 된다');
  assert.equal(findStoredClip([{ name: 'a.mp4', size: 5 }], { name: '', size: 5 }), null);
});

// ─────────────────────────────────────────────────────────────────────────────
// 재생하며 실시간으로 보기 (2026-09-13)
//
// 미리 분석해 두던 것을 대신하는 것이 아니라 **나란히 선다** — 구간 요약(가동 범위·가속도)은
// 한 장으로는 못 재므로 미리 훑는 길이 그대로 필요하다.
// ─────────────────────────────────────────────────────────────────────────────

test('poseCommands: 실시간을 켜면 미리 분석한 것이 없어도 오버레이가 돈다', () => {
  const store = createStore();
  assert.equal(PoseCmd.hasOverlay(store), false, '아무것도 없는데 그리려 한다');

  assert.deepEqual(PoseCmd.setLive(store, { live: true }), { video: true });
  assert.equal(PoseCmd.poseState(store).live, true);
  // ★ 이것이 이 기능의 핵심이다 — 분석해 둔 프레임이 0장이어도 그릴 것이 있다.
  assert.equal(PoseCmd.hasOverlay(store), true);

  // 같은 값을 다시 주면 아무것도 하지 않는다(렌더를 부르지 않는다).
  assert.deepEqual(PoseCmd.setLive(store, { live: true }), {});
  // 인자 없이 부르면 토글이다.
  PoseCmd.setLive(store);
  assert.equal(PoseCmd.poseState(store).live, false);
  assert.equal(PoseCmd.hasOverlay(store), false);
});

test('poseCommands: 실시간 실측값은 초당 한 번만 store 를 흔든다', () => {
  const store = createStore();
  PoseCmd.setLive(store, { live: true });

  assert.deepEqual(PoseCmd.setLiveStats(store, { fps: 36.62, delegate: 'GPU' }), { video: true });
  assert.equal(PoseCmd.poseState(store).liveFps, 36.6, '소수 한 자리로 접어 화면 흔들림을 줄인다');
  assert.equal(PoseCmd.poseState(store).delegate, 'GPU');

  // 같은 값이면 Dirty 가 비어 있다 — 안 그러면 초마다 화면 전체가 다시 그려진다.
  assert.deepEqual(PoseCmd.setLiveStats(store, { fps: 36.62, delegate: 'GPU' }), {});
  assert.deepEqual(PoseCmd.setLiveStats(store, { fps: 5.6, delegate: 'CPU' }), { video: true });

  // 끄면 실측값은 지우고 어느 장치로 섰는지는 남긴다(다시 켤 때 곧바로 말해 줄 수 있다).
  PoseCmd.setLive(store, { live: false });
  assert.equal(PoseCmd.poseState(store).liveFps, 0);
  assert.equal(PoseCmd.poseState(store).delegate, 'CPU');
});

test('poseCommands: `분석 지우기` 는 결과만 지우고 보기 방식은 남긴다', () => {
  const store = createStore();
  PoseCmd.setLive(store, { live: true });
  PoseCmd.setLiveStats(store, { fps: 30, delegate: 'GPU' });
  PoseCmd.setMesh(store, { on: false });
  PoseCmd.finishAnalysis(store, { frames: 120, maxSubjects: 2, trackIds: ['t1'], ambiguous: 0, lost: 0 });

  PoseCmd.clearAnalysis(store);
  const p = PoseCmd.poseState(store);
  assert.equal(p.frames, 0, '결과는 지워야 한다');
  assert.equal(p.state, 'idle');
  // ⚠ 「지우기」는 결과를 지우는 것이지 보기 방식을 되돌리는 것이 아니다.
  assert.equal(p.live, true, '실시간이 꺼졌다');
  assert.equal(p.showMesh, false, '메시/뼈대 선택이 되돌아갔다');
  assert.equal(p.delegate, 'GPU');
});

// ─────────────────────────────────────────────────────────────────────────────
// 프레이즈·코러스(2026-09-13) — 마디 번호 → 몇 번째 프레이즈·코러스인가
// 사용자가 말한 두 경우를 그대로 시나리오로 둔다: 32마디 곡(4마디 × 4프레이즈)과 블루스(6마디 × 1프레이즈).
// ─────────────────────────────────────────────────────────────────────────────

const P44 = { on: true, rowsPerPhrase: 4, phrasesPerChorus: 4, startRow: 1 };
const P61 = { on: true, rowsPerPhrase: 6, phrasesPerChorus: 1, startRow: 1 };

test('phrasing: 32마디 곡은 4마디마다 프레이즈, 16마디마다 코러스가 넘어간다', () => {
  // 8x1..8x4 = 코러스1 프레이즈1, 8x5..8x8 = 코러스1 프레이즈2 … 8x17 = 코러스2 프레이즈1
  const at = (row) => phraseMark(row, P44);
  assert.deepEqual([at(1).chorus, at(1).phraseInChorus, at(1).rowInPhrase], [1, 1, 1]);
  assert.deepEqual([at(4).chorus, at(4).phraseInChorus, at(4).rowInPhrase], [1, 1, 4]);
  assert.deepEqual([at(5).chorus, at(5).phraseInChorus], [1, 2]);
  assert.deepEqual([at(16).chorus, at(16).phraseInChorus], [1, 4]);
  assert.deepEqual([at(17).chorus, at(17).phraseInChorus], [2, 1]);
  assert.equal(at(17).phrase, 5, '전역 프레이즈 번호는 계속 올라간다');
  assert.equal(at(17).tag, '2-1');

  // 경계 표시 — 테두리를 굵게 그릴 자리다.
  assert.ok(at(1).isPhraseStart && at(1).isChorusStart);
  assert.ok(at(4).isPhraseEnd && !at(4).isChorusEnd);
  assert.ok(at(16).isPhraseEnd && at(16).isChorusEnd);
  assert.ok(at(17).isChorusStart);
  assert.ok(!at(5).isChorusStart, '프레이즈는 시작이지만 코러스는 아니다');
});

test('phrasing: 블루스는 6마디마다 코러스와 프레이즈가 함께 넘어간다', () => {
  const at = (row) => phraseMark(row, P61);
  assert.deepEqual([at(1).chorus, at(1).phraseInChorus], [1, 1]);
  assert.deepEqual([at(6).chorus, at(6).phraseInChorus], [1, 1]);
  assert.ok(at(6).isChorusEnd);
  assert.deepEqual([at(7).chorus, at(7).phrase], [2, 2], '코러스마다 프레이즈가 하나씩 지나간다');
  assert.equal(at(13).chorus, 3);
});

test('phrasing: 색은 전역 번호로 고른다 — 코러스당 4프레이즈면 자리마다 색이 고정되고, 블루스는 코러스마다 바뀐다', () => {
  // 32마디 곡: 각 코러스의 1번째 프레이즈는 언제나 같은 색이다(A·A·B·A 를 색으로 읽는다).
  assert.equal(phraseMark(1, P44).phraseColor, PHRASE_COLORS[0]);
  assert.equal(phraseMark(17, P44).phraseColor, PHRASE_COLORS[0], '다음 코러스의 1번 프레이즈도 같은 색');
  assert.equal(phraseMark(5, P44).phraseColor, PHRASE_COLORS[1]);
  assert.notEqual(phraseMark(1, P44).chorusColor, phraseMark(17, P44).chorusColor, '코러스 색은 넘어간다');

  // 블루스: 코러스가 곧 프레이즈라 둘 다 넘어간다.
  assert.notEqual(phraseMark(1, P61).phraseColor, phraseMark(7, P61).phraseColor);
  assert.notEqual(phraseMark(1, P61).chorusColor, phraseMark(7, P61).chorusColor);
  // 팔레트 길이를 4·6 으로 어긋나게 둔 값 — 두 색이 한꺼번에 되돌아오지 않는다.
  assert.equal(PHRASE_COLORS.length, 4);
  assert.equal(CHORUS_COLORS.length, 6);
});

test('phrasing: 꺼져 있거나 시작 마디 앞이면 표시가 없다', () => {
  assert.equal(phraseMark(1, { ...P44, on: false }), null, '꺼져 있으면 어느 마디도 칠하지 않는다');
  assert.equal(phraseMark(1, null), null);
  assert.equal(phraseMark(0, P44), null, 'intro 행(0)은 어느 프레이즈도 아니다');
  assert.equal(phraseMark(NaN, P44), null);

  // 인트로가 2마디인 곡: 3마디부터 코러스 1이 시작한다.
  const late = { ...P44, startRow: 3 };
  assert.equal(phraseMark(2, late), null);
  assert.deepEqual([phraseMark(3, late).chorus, phraseMark(3, late).phraseInChorus, phraseMark(3, late).rowInPhrase], [1, 1, 1]);
  assert.equal(phraseMark(19, late).chorus, 2);
});

test('phrasing: 손상된 값은 범위 안으로 가두고, 기본값이면 파일에 쓰지 않는다', () => {
  assert.deepEqual(normalizePhrasing(null), DEFAULT_PHRASING);
  assert.deepEqual(normalizePhrasing('x'), DEFAULT_PHRASING);
  assert.equal(normalizePhrasing({ rowsPerPhrase: 0 }).rowsPerPhrase, 1);
  assert.equal(normalizePhrasing({ rowsPerPhrase: 999 }).rowsPerPhrase, 64);
  assert.equal(normalizePhrasing({ phrasesPerChorus: 999 }).phrasesPerChorus, 32);
  assert.equal(normalizePhrasing({ startRow: 0 }).startRow, 1);
  assert.equal(normalizePhrasing({ rowsPerPhrase: 4.7 }).rowsPerPhrase, 4, '소수는 내림한다');
  assert.equal(normalizePhrasing({ on: 'yes' }).on, false, 'on 은 true 일 때만 참이다');

  assert.equal(isEmptyPhrasing(null), true);
  assert.equal(serializePhrasing(null), null, '한 번도 안 만졌으면 저장 파일의 바이트가 늘지 않는다');
  assert.equal(isEmptyPhrasing({ ...DEFAULT_PHRASING, on: true }), false);
  // ⚠ 껐어도 숫자를 맞춰 뒀으면 저장한다 — 껐다 켜는 사이에 그 값이 날아가면 안 된다.
  assert.deepEqual(serializePhrasing({ on: false, rowsPerPhrase: 6, phrasesPerChorus: 1, startRow: 1 }),
    { on: false, rowsPerPhrase: 6, phrasesPerChorus: 1, startRow: 1 });
  assert.deepEqual(Object.keys(serializePhrasing(P61)), ['on', 'rowsPerPhrase', 'phrasesPerChorus', 'startRow']);

  assert.match(phrasingSummary(P44, 32), /한 코러스 = 16마디/);
  assert.match(phrasingSummary(P44, 32), /코러스 2개/);
  assert.match(phrasingSummary({ ...P44, startRow: 40 }, 32), /거기까지 오지 않습니다/);
});

test('phrasingCommands: 프리셋·토글·직접 입력이 store 를 바꾸고 Undo 를 탄다', () => {
  const store = createStore({ ids: counterEnv() });
  assert.deepEqual(PhrasingCmd.phrasingState(store), DEFAULT_PHRASING);
  assert.equal(PhrasingCmd.matchedPresetId(store), 'standard', '기본값 4×4 는 32마디 곡 프리셋이다');

  // 프리셋은 켜기까지 한다 — 고르는 것은 "이렇게 보여 달라"는 뜻이다.
  assert.deepEqual(PhrasingCmd.applyPhrasingPreset(store, 'blues'), { phrasing: true });
  assert.deepEqual(PhrasingCmd.phrasingState(store), { on: true, rowsPerPhrase: 6, phrasesPerChorus: 1, startRow: 1, halfBars: false });
  assert.equal(PhrasingCmd.matchedPresetId(store), 'blues');
  assert.deepEqual(PhrasingCmd.applyPhrasingPreset(store, '없는프리셋'), NONE);

  // 껐다 켜도 숫자는 그대로다.
  assert.deepEqual(PhrasingCmd.togglePhrasing(store), { phrasing: true });
  assert.equal(PhrasingCmd.phrasingState(store).on, false);
  assert.equal(PhrasingCmd.phrasingState(store).rowsPerPhrase, 6, '껐다고 맞춰 둔 구조가 날아가면 안 된다');
  PhrasingCmd.togglePhrasing(store, { on: true });
  assert.equal(PhrasingCmd.phrasingState(store).on, true);
  assert.deepEqual(PhrasingCmd.togglePhrasing(store, { on: true }), NONE, '같은 값은 다시 그릴 이유가 없다');

  // 직접 입력은 범위 안으로 가둔다. 프리셋과 안 맞으면 `직접 정한 값` 이다.
  PhrasingCmd.setPhrasing(store, { rowsPerPhrase: 0, phrasesPerChorus: 3 });
  assert.deepEqual(PhrasingCmd.phrasingState(store), { on: true, rowsPerPhrase: 1, phrasesPerChorus: 3, startRow: 1, halfBars: false });
  assert.equal(PhrasingCmd.matchedPresetId(store), '');

  // Undo: phrasing 은 UNDO_FIELDS 안이다.
  const hist = History.createHistory(store);
  History.commit(hist, 'main');
  PhrasingCmd.applyPhrasingPreset(store, 'standard');
  History.commit(hist, 'main');
  assert.equal(PhrasingCmd.phrasingState(store).rowsPerPhrase, 4);
  History.undo(hist, 'main');
  assert.equal(PhrasingCmd.phrasingState(store).rowsPerPhrase, 1, '곡 구조가 Undo 로 돌아오지 않았다');
  History.redo(hist, 'main');
  assert.equal(PhrasingCmd.phrasingState(store).rowsPerPhrase, 4);

  // 프리셋 목록은 화면에 그대로 나가는 문구다 — 둘 다 있는지만 확인한다.
  assert.deepEqual(PHRASING_PRESETS.map(p => p.id), ['standard', 'blues', 'short', 'eights']);
});

test('phrasing: 저장 파일을 왕복해도 구조가 남고, 안 쓴 파일은 키가 생기지 않는다', () => {
  const base = {
    rows: 8, cols: 8, categories: {}, moveLibrary: [], placements: [], routines: [],
    youtubeUrl: '', youtubeTitle: '', clickupUrl: '', customLinks: []
  };
  const plain = buildProjectFile(base, { fileName: 'a', savedAt: 'S' });
  assert.equal('phrasing' in plain, false, '한 번도 안 켠 파일에 키가 생기면 바이트가 는다');

  const withIt = buildProjectFile({ ...base, phrasing: P61 }, { fileName: 'a', savedAt: 'S' });
  assert.deepEqual(withIt.phrasing, { on: true, rowsPerPhrase: 6, phrasesPerChorus: 1, startRow: 1 });
  assert.deepEqual(normalizeProject(withIt, { ids: counterEnv() }).phrasing, { ...withIt.phrasing, halfBars: false },
    '파일에 없는 halfBars(RM-85)는 열 때 false 로 채워진다');
  // 옛 파일(키 없음)은 기본값으로 열린다 — 거부하지 않는다.
  assert.deepEqual(normalizeProject(plain, { ids: counterEnv() }).phrasing, DEFAULT_PHRASING);
});

// ─────────────────────────────────────────────────────────────────────────────
// 영상 길이에 맞춰 안무표가 저절로 늘어난다 (2026-09-20)
//
// 받아 적는 중에 영상은 아직인데 표가 끝나면 뒷부분을 놓을 자리가 없다 — placeBlockAt 이
// 보드 밖이라고 조용히 버린다. 여는 순간 영상 길이만큼 한 번에 늘리고, 보정점으로 어긋나면
// 받을 때마다 모자라는 만큼 더 늘린다.
//
// 표본은 captureStore 와 같다: bpm 120 · 1카운트 0.5초 · 8카운트 마디 = 한 마디 4초.
// ─────────────────────────────────────────────────────────────────────────────

const T120 = normalizeTempo({ bpm: 120, beatsPerCount: 1, anchorSec: 0, anchorCount: 0 });

test('rowsForDuration: 영상 길이를 마디 수로 바꾼다', () => {
  assert.equal(rowsForDuration(60, 8, T120), 15, '60초 ÷ 4초/마디 = 15마디');
  assert.equal(rowsForDuration(4, 8, T120), 1, '딱 한 마디짜리는 1이다');
  assert.equal(rowsForDuration(4.5, 8, T120), 2, '마디 한가운데서 끝나도 그 마디까지 센다');
  // 앵커가 0초가 아니면 0초는 음수 카운트다. 세는 것은 끝뿐이라 영향이 없다.
  const late = normalizeTempo({ bpm: 120, beatsPerCount: 1, anchorSec: 10, anchorCount: 0 });
  assert.equal(rowsForDuration(70, 8, late), 15, '앵커 10초 + 60초 = 여전히 15마디');

  assert.equal(rowsForDuration(0, 8, T120), null, '길이 0은 셀 수 없다');
  assert.equal(rowsForDuration(-5, 8, T120), null, '음수도 셀 수 없다');
  assert.equal(rowsForDuration(NaN, 8, T120), null);
  assert.equal(rowsForDuration(60, 8, DEFAULT_TEMPO), null, 'bpm 이 없으면 셀 수 없다');
});

test('받아 적기: 여는 순간 영상 길이만큼 마디를 늘린다', () => {
  const store = captureStore();
  const ids = counterEnv();
  assert.equal(store.board(BOARD_MAIN).rows, 8, '기본은 8마디다');

  const opened = CaptureCmd.captureToggle(store, { sec: 0, durationSec: 60 }, { ids });
  assert.equal(opened.started, true);
  assert.equal(opened.grew, 15, '늘린 마디 수를 알려야 화면이 한 줄 적을 수 있다');
  assert.equal(store.board(BOARD_MAIN).rows, 15);
  assert.deepEqual(store.board(BOARD_MAIN).placements, [], '여는 것만으로 블록이 생기지는 않는다');

  // 14마디째(52~56초)도 이제 자리가 있다 — 전에는 8마디 밖이라 버려졌다.
  // ⚠ 경계 모델이라 52초의 누름은 **0~52초 구간**을 놓는다(1~13마디). 56초의 누름이 14마디다.
  CaptureCmd.captureToggle(store, { sec: 52, durationSec: 60 }, { ids });
  const placed = CaptureCmd.captureToggle(store, { sec: 56, durationSec: 60 }, { ids });
  assert.equal(placed.placed, true);
  const last = store.board(BOARD_MAIN).placements[store.board(BOARD_MAIN).placements.length - 1];
  assert.equal(last.row, 14, '마지막 구간이 14마디에 놓여야 한다');
  const maxRow = Math.max(...store.board(BOARD_MAIN).placements.map(p => p.row));
  assert.equal(maxRow, 14, '늘어난 표 안에 전부 들어가야 한다 — 잘려 나간 것이 없다');
});

test('받아 적기: 늘리기만 하고 줄이지는 않는다', () => {
  // 일부러 넓혀 둔 표를 영상 길이에 맞춰 잘라내면 그 자리의 블록이 함께 잘린다.
  const store = captureStore();
  setBoardRows(store, { boardId: BOARD_MAIN, rows: 32 });
  const opened = CaptureCmd.captureToggle(store, { sec: 0, durationSec: 60 }, { ids: counterEnv() });
  assert.equal(opened.grew, undefined, '줄일 일이면 아무것도 늘리지 않는다');
  assert.equal(store.board(BOARD_MAIN).rows, 32);
});

test('받아 적기: 영상 길이를 모르면 그대로 두고, 받을 때 모자라는 만큼 늘린다', () => {
  const store = captureStore();
  const ids = counterEnv();
  // 라이브·아직 안 실린 영상은 getDuration() 이 null 이다.
  const opened = CaptureCmd.captureToggle(store, { sec: 40, durationSec: null }, { ids });
  assert.equal(opened.started, true);
  assert.equal(opened.grew, undefined);
  assert.equal(store.board(BOARD_MAIN).rows, 8, '길이를 모르면 늘리지 않는다');

  // 40~44초 = 80~88카운트 = 11마디. 8마디짜리 표에는 자리가 없었다.
  const placed = CaptureCmd.captureToggle(store, { sec: 44 }, { ids });
  assert.equal(placed.placed, true, '자리가 없어도 버리지 않는다');
  assert.equal(placed.grew, 11, '모자라는 만큼만 늘린다');
  assert.equal(store.board(BOARD_MAIN).rows, 11);
  assert.equal(store.board(BOARD_MAIN).placements[0].row, 11);
});

test('받아 적기: 박자를 잘못 잡아도 상한 위로는 늘리지 않는다', () => {
  // 두 점을 잘못 찍어 bpm 이 열 배가 되면 한 시간짜리 영상이 수만 마디를 요구한다.
  const store = captureStore();
  const opened = CaptureCmd.captureToggle(store, { sec: 0, durationSec: 60 * 60 * 24 }, { ids: counterEnv() });
  assert.equal(opened.grew, CaptureCmd.MAX_AUTO_ROWS, '상한까지만 늘린다');
  assert.equal(opened.capped, true, '더 안 늘린다는 것을 화면이 말할 수 있어야 한다');
  assert.equal(store.board(BOARD_MAIN).rows, CaptureCmd.MAX_AUTO_ROWS);
});

// ─────────────────────────────────────────────────────────────────────────────
// 받아 적은 구간은 서로 겹치지 않는다 (2026-09-20 버그 수정)
//
// 증상: 받아쓰기로 순서대로 적었는데 한 마디가 두 줄로 쌓이고, 블록이 하나뿐인 행인데도
//       2층이 선점돼 있었다. 순서대로 받아 적은 안무에 겹칠 것이 있을 리 없으므로 언제나 버그다.
// 원인: spanToCountRange 의 끝 규칙(`ceil-1` = "칸 중간에서 끝나도 그 칸을 덮는다")은 마커처럼
//       혼자 떨어진 구간에는 맞지만, 경계 하나가 앞 구간의 끝이면서 뒤 구간의 시작인 받아쓰기
//       에서는 그 칸을 둘이 함께 갖는다. 밀려난 그룹은 제 행 전부에서 2층을 쓰므로, 꼬리만
//       남은 행이 "하나뿐인데 2층" 이 된다.
// ─────────────────────────────────────────────────────────────────────────────

test('boundarySpanToCountRange: 경계가 칸 한가운데여도 앞뒤가 한 칸도 겹치지 않는다', () => {
  const lin = (c) => linearOf(c.row, c.index, 8);
  // 8.5카운트에서 끊었다. 옛 규칙(spanToCountRange)은 칸 8 을 앞뒤가 둘 다 가졌다.
  const old1 = spanToCountRange(0, 4.25, 8, T120);
  const old2 = spanToCountRange(4.25, 8.1, 8, T120);
  assert.equal(lin(old1.to), 8);
  assert.equal(lin(old2.from), 8, '옛 규칙은 칸 8 을 둘이 갖는다 — 이것이 버그였다');

  const a = boundarySpanToCountRange(0, 4.25, 8, T120);
  const b = boundarySpanToCountRange(4.25, 8.1, 8, T120);
  assert.equal(lin(a.to) + 1, lin(b.from), '앞 구간의 다음 칸에서 뒤 구간이 시작해야 한다');
  assert.equal(a.empty, false);
  assert.equal(b.empty, false);

  // 빈틈도 없다 — 경계가 어디에 떨어지든 칸이 버려지지 않는다.
  const bounds = [0, 1.1, 2.7, 3.3, 9.9, 13.05];
  for (let i = 2; i < bounds.length; i++) {
    const prev = boundarySpanToCountRange(bounds[i - 2], bounds[i - 1], 8, T120);
    const next = boundarySpanToCountRange(bounds[i - 1], bounds[i], 8, T120);
    if (prev.empty || next.empty) continue;
    assert.equal(lin(prev.to) + 1, lin(next.from), `${bounds[i - 1]}초 경계에서 어긋났다`);
  }

  // 두 경계가 서로 다른 칸으로 반올림되면 한 칸짜리가 나온다(8.4 는 칸 8, 9.2 는 칸 9).
  assert.equal(boundarySpanToCountRange(4.2, 4.6, 8, T120).empty, false);

  // 두 경계가 **같은 칸**으로 반올림되면 놓을 것이 없다 — 억지로 한 칸을 만들면 그 칸을 또 겹쳐 문다.
  // ⚠ bpm 120 에서는 0.1초 안쪽이라 MIN_SPAN_SEC 이 먼저 거르지만, 느린 곡에서는 실제로 닿는다:
  //   bpm 60 · 1박 카운트면 1카운트가 1초라 0.3초 차이도 같은 칸으로 간다.
  assert.equal(boundarySpanToCountRange(4.1, 4.2, 8, T120).empty, true, '8.2 와 8.4 는 둘 다 칸 8 이다');
  const slow = normalizeTempo({ bpm: 60, beatsPerCount: 1, anchorSec: 0, anchorCount: 0 });
  assert.equal(boundarySpanToCountRange(3.1, 3.4, 8, slow).empty, true, '느린 곡에서는 MIN_SPAN_SEC 를 넘겨도 같은 칸이다');

  // ── 반올림이라는 것 (2026-09-22, 사용자 요청으로 내림에서 되돌렸다) ────────────────
  // "7박과 8박 사이에서 끊으면 8박에서 시작한다" — 반 칸을 넘겨 가까운 쪽 칸으로 붙는다.
  // 미리 누른 쪽: 카운트 8(=4.0초)을 0.3칸 앞질러 3.85초에 눌러도 칸 8 에서 시작한다.
  assert.equal(lin(boundarySpanToCountRange(3.85, 8, 8, T120).from), 8, '반 칸까지 일찍 눌러도 칸 8 이다');
  // 늦게 누른 쪽: 0.4칸 늦은 4.2초도 칸 8 이다.
  assert.equal(lin(boundarySpanToCountRange(4.2, 8, 8, T120).from), 8, '반 칸까지 늦게 눌러도 칸 8 이다');
  // ⚠ 잃은 것: 반 칸을 넘겨 늦으면(4.45초 = 8.9칸) 이제 칸 9 로 간다. 내림일 때는 흡수하던 값이다.
  //   치우침이 일정하면 변환이 아니라 `전체 ← 1카운트` 로 뒤에 통째로 민다.
  assert.equal(lin(boundarySpanToCountRange(4.45, 8, 8, T120).from), 9, '반 칸을 넘기면 다음 칸이다');
});

test('받아 적기: 경계를 아무 데서나 찍어도 한 마디가 두 줄이 되지 않는다', () => {
  const store = captureStore();
  const ids = counterEnv();
  // 사람이 누르는 시각은 칸 경계에 맞지 않는다 — 전부 칸 한가운데에 떨어지는 값으로 고른다.
  for (const sec of [0, 4.25, 8.1, 12.9, 15.4]) {
    CaptureCmd.captureToggle(store, { sec, durationSec: 60 }, { ids });
  }
  const ps = store.board(BOARD_MAIN).placements;
  assert.ok(ps.length > 0, '블록이 놓여야 한다');

  // ① 어느 행도 두 층을 쓰지 않는다.
  const layersByRow = new Map();
  for (const p of ps) {
    if (!layersByRow.has(p.row)) layersByRow.set(p.row, new Set());
    layersByRow.get(p.row).add(p.subRow);
  }
  for (const [row, layers] of layersByRow) {
    assert.equal(layers.size, 1, `${row}행이 ${layers.size}층으로 쌓였다 — 받아 적은 구간은 겹치지 않는다`);
  }

  // ② 2층을 쓰는 블록이 하나도 없다("하나뿐인데 선점" 의 원인).
  assert.equal(ps.every(p => p.subRow === 0), true, '밀려난 블록이 있으면 안 된다');

  // ③ 칸을 두 번 쓰는 곳이 없다 — 층으로 숨지 않았는지 칸 단위로 다시 센다.
  const seen = new Set();
  for (const p of ps) {
    for (let i = 0; i < p.length; i++) {
      const key = `${p.row}:${p.startIndex + i}`;
      assert.equal(seen.has(key), false, `${key} 칸을 두 블록이 갖는다`);
      seen.add(key);
    }
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 표 전체 옮기기 (2026-09-20)
//
// 받아 적기는 반응 지연을 한 칸까지만 흡수한다. 그 이상 밀린 날 블록을 하나씩 고치는 대신
// 표 전체를 같은 만큼 움직인다. 지켜야 하는 것은 둘 — 그룹이 조각으로 다시 잘리는 것,
// 그리고 **하나라도 밖으로 나가면 아무것도 옮기지 않는 것**이다.
// ─────────────────────────────────────────────────────────────────────────────

test('shiftAllPlacements: 마디에 걸친 그룹은 조각을 다시 잘라 옮긴다', () => {
  let n = 0;
  const ids = () => `s${++n}`;
  const board = { rows: 4, cols: 8, hasIntroRow: true };
  // 8x1 의 4카운트에서 시작하는 10칸 그룹 = 5 + 5 두 조각.
  const ps = [
    { id: 'a', groupId: 'g1', name: 'A', category: 'step', row: 1, startIndex: 3, length: 5, subRow: 0 },
    { id: 'b', groupId: 'g1', name: 'A', category: 'step', row: 2, startIndex: 0, length: 5, subRow: 0 }
  ];
  const shape = (arr) => arr.map(p => `${p.row}:${p.startIndex}+${p.length}`).join(' ');

  // 한 칸 당기면 첫 조각이 6칸이 된다 — 조각 나누는 자리가 달라진다.
  assert.equal(shape(shiftAllPlacements(ps, board, -1, ids)), '1:2+6 2:0+4');
  assert.equal(shape(shiftAllPlacements(ps, board, 1, ids)), '1:4+4 2:0+6');
  // 카운트 총합은 언제나 보존된다.
  for (const d of [-1, 1, -3, 2]) {
    const moved = shiftAllPlacements(ps, board, d, ids);
    assert.equal(moved.reduce((t, p) => t + p.length, 0), 10, `${d} 칸 옮겼더니 길이가 달라졌다`);
    assert.equal(new Set(moved.map(p => p.groupId)).size, 1, '그룹이 갈라지면 안 된다');
  }

  // 인트로 행(row 0)은 격자 안이다 — 거기까지는 당겨진다.
  assert.equal(shape(shiftAllPlacements(ps, board, -4, ids)), '0:7+1 1:0+8 2:0+1');

  // 이름·카테고리·pending·subRow 는 살아남는다.
  const pending = [{ id: 'c', groupId: 'g2', name: '', category: 'step', row: 2, startIndex: 0, length: 4, subRow: 1, pending: true }];
  const [one] = shiftAllPlacements(pending, board, 1, ids);
  assert.equal(isPending(one), true);
  assert.equal(one.subRow, 1);
  assert.equal(one.groupId, 'g2');
});

test('shiftAllPlacements: 하나라도 밖으로 나가면 아무것도 옮기지 않는다', () => {
  let n = 0;
  const ids = () => `s${++n}`;
  const board = { rows: 4, cols: 8, hasIntroRow: true };
  const ps = [
    { id: 'a', groupId: 'g1', name: 'A', category: 'step', row: 1, startIndex: 0, length: 4, subRow: 0 },
    { id: 'b', groupId: 'g2', name: 'B', category: 'step', row: 4, startIndex: 4, length: 4, subRow: 0 }
  ];
  // g2 가 표 끝(4마디 8카운트)에 붙어 있다 — 한 칸도 못 민다. g1 만 옮기면 안무가 잘린다.
  assert.equal(shiftAllPlacements(ps, board, 1, ids), null);
  // 앞으로는 인트로가 있어 당겨진다.
  assert.notEqual(shiftAllPlacements(ps, board, -1, ids), null);
  // 인트로 앞으로는 못 간다(8칸짜리 인트로 + g1 이 0칸에서 시작).
  assert.equal(shiftAllPlacements(ps, board, -9, ids), null);
});

test('shiftAllCounts: 막히면 blocked 를 주고 보드를 건드리지 않는다', () => {
  const store = captureStore();
  const ids = counterEnv();
  // 8마디 표 맨 끝에 블록을 하나 놓는다(60~64초 = 120~127카운트 = 16마디… 이므로 먼저 늘린다).
  setBoardRows(store, { boardId: BOARD_MAIN, rows: 2 });
  CaptureCmd.captureToggle(store, { sec: 0 }, { ids });
  CaptureCmd.captureToggle(store, { sec: 8 }, { ids });   // 0~16카운트 = 2마디 전부
  const before = JSON.stringify(store.board(BOARD_MAIN).placements);

  const blocked = shiftAllCounts(store, { boardId: BOARD_MAIN, delta: 1 }, { ids });
  assert.equal(blocked.blocked, true, '표 끝을 넘으므로 막혀야 한다');
  assert.equal(JSON.stringify(store.board(BOARD_MAIN).placements), before, '막혔으면 한 글자도 안 바뀐다');

  const moved = shiftAllCounts(store, { boardId: BOARD_MAIN, delta: -1 }, { ids });
  assert.equal(moved.moved, true);
  assert.deepEqual(moved.boards[BOARD_MAIN], { rows: 'all' }, '전부 옮겼으니 전 행을 다시 그린다');
  assert.equal(store.board(BOARD_MAIN).placements[0].startIndex, 7, '인트로 마지막 칸으로 당겨진다');
  assert.equal(store.board(BOARD_MAIN).placements[0].row, 0);

  // 놓인 것이 없으면 아무 일도 하지 않는다.
  store.setBoard(BOARD_MAIN, { placements: [] });
  const none = shiftAllCounts(store, { boardId: BOARD_MAIN, delta: 1 }, { ids });
  assert.equal(none.moved, undefined);
  assert.equal(none.blocked, undefined);
  assert.equal(none.boards, undefined, '그릴 것이 없으면 Dirty 도 비어야 한다');
});

// ─────────────────────────────────────────────────────────────────────────────
// 단축키 (2026-09-20)
//
// 그전에는 글쇠가 input/controls.js 에 문자열로 박혀 있었다. 여기서 지키는 것은 셋 —
//   ① 글쇠 이름이 **한 가지로만** 나온다(같은 조합이 두 이름을 가지면 저장값과 대조가 어긋난다)
//   ② 한 글쇠는 한 동작만 갖는다
//   ③ 고정 동작(Undo·Redo·Esc)은 저장값이 무엇이든 기본값이다 — 되돌리기를 빼앗기면 복구할 길이 없다
// ─────────────────────────────────────────────────────────────────────────────

test('normalizeKey: 같은 조합은 언제나 같은 이름이 된다', () => {
  assert.equal(normalizeKey({ key: ' ' }), 'Space', '스페이스는 보이는 이름으로');
  assert.equal(normalizeKey({ key: 'Spacebar' }), 'Space', '옛 브라우저 이름도 같은 곳으로');
  assert.equal(normalizeKey({ key: 'b' }), 'B');
  assert.equal(normalizeKey({ key: 'B' }), 'B');
  assert.equal(normalizeKey({ key: 'Escape' }), 'Escape', '여러 글자 이름은 그대로');

  // 조합은 Ctrl → Cmd → Alt → Shift 차례로만 붙는다.
  assert.equal(normalizeKey({ key: 'z', ctrl: true }), 'Ctrl+Z');
  assert.equal(normalizeKey({ key: 'z', meta: true, shift: true }), 'Cmd+Shift+Z');
  assert.equal(normalizeKey({ key: 'z', shift: true, meta: true }), 'Cmd+Shift+Z', '인자 순서가 이름을 바꾸면 안 된다');

  // Shift 는 **조합으로만** 센다 — 대문자로 친 사람이 아무것도 못 누르면 안 된다.
  assert.equal(normalizeKey({ key: 'B', shift: true }), 'B');
  // 화살표만은 Shift 홀로도 센다 — Shift+← 는 한 마디 이동이다(RM-13)
  assert.equal(normalizeKey({ key: 'ArrowLeft', shift: true }), 'Shift+ArrowLeft');
  assert.equal(normalizeKey({ key: 'ArrowLeft' }), 'ArrowLeft');
  assert.equal(normalizeKey({ key: 'Escape', shift: true }), 'Escape', '화살표 밖의 이름 글쇠는 그대로');
  assert.equal(normalizeKey({ key: '' }), '');

  // eventKey 는 KeyboardEvent 모양을 그대로 받는 껍질이다.
  assert.equal(eventKey({ key: ' ' }), 'Space');
  assert.equal(eventKey({ key: 'z', ctrlKey: true }), 'Ctrl+Z');
  assert.equal(eventKey(null), '');
});

test('normalizeHotkeys: 손상된 값을 고치고 고정 동작은 지킨다', () => {
  assert.deepEqual(normalizeHotkeys(null), { ...DEFAULT_HOTKEYS }, '없으면 기본값 전부');
  assert.deepEqual(normalizeHotkeys('배열도 객체도 아니다'), { ...DEFAULT_HOTKEYS });

  // 모르는 id 는 버리고 빠진 id 는 채운다.
  const partial = normalizeHotkeys({ play: ['P'], 없는동작: ['Q'] });
  assert.deepEqual(partial.play, ['P']);
  assert.deepEqual(partial.capture, ['B', 'K'], '안 건드린 것은 기본값');
  assert.equal('없는동작' in partial, false);

  // 고정 동작은 저장값이 무엇이든 기본값이다 — 되돌리기를 빼앗기면 복구할 길이 없다.
  const stolen = normalizeHotkeys({ undo: ['Q'], stop: ['Q'] });
  assert.deepEqual(stolen.undo, DEFAULT_HOTKEYS.undo);
  assert.deepEqual(stolen.stop, DEFAULT_HOTKEYS.stop);

  // 쓸 수 없는 글쇠(브라우저·앱이 먼저 가져가는 것)는 걸러진다. 다 걸러지면 **비운 채로** 둔다.
  assert.deepEqual(normalizeHotkeys({ play: ['Escape'] }).play, [], '못 쓰는 글쇠는 빠진다');
  assert.deepEqual(normalizeHotkeys({ play: [] }).play, [], '일부러 비운 것은 비운 채로');
  // ⚠ 값이 **아예 없는 것**과 일부러 비운 것은 다른 뜻이다.
  assert.deepEqual(normalizeHotkeys({}).play, DEFAULT_HOTKEYS.play, '빠진 id 는 기본값으로 채운다');

  // 한 동작 안의 중복은 합치고 상한까지만 남긴다.
  const many = normalizeHotkeys({ capture: ['Q', 'Q', 'W', 'E', 'R'] });
  assert.deepEqual(many.capture, ['Q', 'W', 'E']);
  assert.equal(many.capture.length, MAX_KEYS_PER_ACTION);

  // 정규화를 거친 표에는 **겹치는 글쇠가 없다**.
  const clashed = normalizeHotkeys({ capture: ['Q'], skip: ['Q'], play: ['Q'] });
  const all = HOTKEY_ACTIONS.flatMap(a => clashed[a.id]);
  assert.equal(new Set(all).size, all.length, '같은 글쇠가 두 동작에 남았다');
});

test('setKeys: 방금 고른 쪽이 이기고 다른 동작에서 빠진다', () => {
  const base = normalizeHotkeys(null);
  assert.deepEqual(base.capture, ['B', 'K']);

  // `B` 를 건너뛰기에 준다 — 받아 적기에서는 빠져야 한다.
  const moved = setKeys(base, 'skip', ['B']);
  assert.deepEqual(moved.skip, ['B']);
  assert.deepEqual(moved.capture, ['K'], '사용자가 방금 누른 쪽이 이긴다');
  assert.equal(ownerOf(moved, 'B'), 'skip');
  assert.equal(ownerOf(moved, 'B', 'skip'), '', '자기 자신은 세지 않는다');

  // 고정 동작은 바뀌지 않는다.
  assert.deepEqual(setKeys(base, 'undo', ['Q']).undo, DEFAULT_HOTKEYS.undo);

  // 마지막 글쇠를 다른 동작에 빼앗기면 **빈 채로 남는다.**
  // ⚠ 여기서 기본값으로 되돌리면 연쇄가 난다(2026-09-20 에 실제로 그랬다): 받아 적기가 비면서
  //   기본값 `B`·`K` 를 도로 집어 가고, 그 바람에 방금 재생에 준 `K` 와 건너뛰기의 `B` 까지
  //   빼앗겨 **표 전체가 초기화**됐다. 한 자리를 옮겼을 뿐인데.
  const takenAll = setKeys(setKeys(base, 'skip', ['B']), 'play', ['K']);
  assert.deepEqual(takenAll.capture, [], '빈 채로 남아야 한다');
  assert.deepEqual(takenAll.skip, ['B'], '남의 자리를 건드리면 안 된다');
  assert.deepEqual(takenAll.play, ['K'], '방금 고른 것이 그대로 있어야 한다');
});

test('toSaved: 손대지 않은 것은 담지 않는다', () => {
  assert.deepEqual(toSaved(normalizeHotkeys(null)), {}, '기본값이면 저장 바이트가 0 이다');
  const changed = setKeys(normalizeHotkeys(null), 'play', ['P']);
  assert.deepEqual(toSaved(changed), { play: ['P'] });
  // 고정 동작은 담기지 않는다(저장값이 그것을 되살릴 일이 없어야 한다).
  assert.equal('undo' in toSaved(changed), false);
  assert.equal('stop' in toSaved(changed), false);
});

test('단축키 표: 바꿀 수 있는 것과 기본 글쇠', () => {
  // 기본 재생 글쇠는 스페이스다(2026-09-20 에 P 에서 바꿨다 — 사용자 요청).
  assert.deepEqual(DEFAULT_HOTKEYS.play, ['Space']);
  // 명령 팔레트 · 단축키 일람(RM-09)도 바꿀 수 있다 — 글쇠를 비우면 그 화면은 버튼 · 팔레트로만 열린다.
  // 키보드 편집(RM-13)에서는 복제(Ctrl+D)와 저장(Ctrl+S)만 바꿀 수 있다 — 둘 다 브라우저가 따로 쓰는 글쇠다.
  // 재생 헤드에서 자르기(RM-16, S)도 바꿀 수 있는 홑글쇠다.
  assert.deepEqual(EDITABLE_ACTIONS.map(a => a.id), ['capture', 'skip', 'play', 'duplicate', 'splitAtPlayhead', 'palette', 'shortcuts', 'saveProject']);
  assert.equal(HOTKEY_ACTIONS.every(a => a.keys.length > 0), true, '글쇠 없는 동작을 두지 않는다');
  assert.equal(keysLabel(['B', 'K']), 'B · K');
  assert.equal(keysLabel([]), '없음');
  assert.equal(checkKey('Escape').ok, false);
  assert.equal(checkKey('Space').ok, true);
});

test('명령 등록부: id 는 하나씩이고 단축키 표는 등록부에서 파생된다(RM-09)', () => {
  const ids = COMMANDS.map(c => c.id);
  assert.equal(new Set(ids).size, ids.length, '같은 id 가 두 줄');
  // ⚠ 저장되는 이름이다 — 사용자가 바꾼 글쇠가 이 id 로 담겨 있다. 바꾸면 옛 설정이 말없이 기본값으로 돌아간다.
  for (const id of ['capture', 'skip', 'play']) assert.ok(commandById(id), `저장되는 id '${id}' 가 사라졌다`);
  // 단축키 표는 등록부에서 글쇠가 있는 줄을 **같은 객체로** 고른 것이다 — 따로 적은 사본이 아니다.
  for (const a of HOTKEY_ACTIONS) assert.equal(a, commandById(a.id));
  assert.deepEqual(HOTKEY_ACTIONS.map(a => a.id), COMMANDS.filter(c => c.keys.length).map(c => c.id));
  // 화면에 적지 않는 글쇠는 고정 명령에만 둔다(사용자가 바꾸는 줄에 숨은 글쇠가 있으면 설정 화면이 거짓말이 된다).
  for (const c of COMMANDS) if (c.alsoKeys.length) assert.equal(c.fixed, true, c.id);
  assert.equal(commandById('없는명령'), undefined);
});

test('commandForKey: 글쇠 → 명령, 글자를 치는 중에는 whileTyping 인 것만', () => {
  const map = normalizeHotkeys(null);
  assert.equal(commandForKey(map, 'B').id, 'capture');
  assert.equal(commandForKey(map, 'Space').id, 'play');
  assert.equal(commandForKey(map, 'Escape').id, 'stop');
  assert.equal(commandForKey(map, 'Ctrl+Z').id, 'undo');
  assert.equal(commandForKey(map, 'Cmd+Shift+Z').id, 'redo');
  // 예전 글쇠 처리가 듣던 조합도 그대로 듣는다(화면에는 관례 둘만 적는다)
  assert.equal(commandForKey(map, 'Ctrl+Shift+Z').id, 'redo');
  assert.equal(commandForKey(map, 'Cmd+Y').id, 'redo');
  assert.equal(commandForKey(map, 'Q'), null);
  assert.equal(commandForKey(map, ''), null);
  // 입력칸 안 — 홑글쇠는 듣지 않고 Escape 는 듣는다
  assert.equal(commandForKey(map, 'B', true), null);
  assert.equal(commandForKey(map, 'Space', true), null);
  assert.equal(commandForKey(map, 'Escape', true).id, 'stop');
  // 입력칸 안의 Ctrl+Z 는 글자를 되돌린다 — 안무표가 아니다(2026-10-01 RM-13, 옛 결함 #11)
  assert.equal(commandForKey(map, 'Ctrl+Z', true), null, '이름칸의 Ctrl+Z 가 안무표를 되돌린다');
  assert.equal(commandForKey(map, 'Cmd+Shift+Z', true), null);
  assert.equal(commandForKey(map, 'Ctrl+Z', false).id, 'undo');
  // 팔레트는 이름칸에 글을 치다가도 열리고(조합 글쇠), 일람의 `?` 는 글자를 칠 때 먹지 않는다
  assert.equal(commandForKey(map, 'Ctrl+K', true).id, 'palette');
  assert.equal(commandForKey(map, 'Cmd+K').id, 'palette');
  assert.equal(commandForKey(map, '?').id, 'shortcuts');
  assert.equal(commandForKey(map, '?', true), null, '이름에 ? 를 치는 사람이 있다');
  // 재생 헤드에서 자르기(RM-16)는 홑글쇠 S — 이름칸에 글을 치는 중에는 먹지 않고, Ctrl+S(저장)와는 다른 글쇠다
  assert.equal(commandForKey(map, 'S').id, 'splitAtPlayhead');
  assert.equal(commandForKey(map, 'S', true), null, '이름에 s 를 치면 블록이 잘린다');
  assert.equal(commandForKey(map, 'Ctrl+S', true).id, 'saveProject');
  assert.equal(normalizeKey({ key: '?', shift: true }), '?', 'Shift+/ 는 그대로 ? 다');
  // 사용자가 바꾼 글쇠를 따른다
  const moved = setKeys(map, 'play', ['P']);
  assert.equal(commandForKey(moved, 'P').id, 'play');
  assert.equal(commandForKey(moved, 'Space'), null);
});

test('commandTitle · runnerGaps: 툴팁은 지금 글쇠를 싣고, 실행 표의 빈자리를 센다', () => {
  const undoCmd = commandById('undo');
  assert.match(commandTitle(undoCmd), /^되돌리기 .*\(Ctrl\+Z · Cmd\+Z\)$/);
  assert.match(commandTitle(commandById('play'), ['P']), /\(P\)$/, '바꾼 글쇠가 툴팁에 실린다');
  assert.doesNotMatch(commandTitle(commandById('play'), []), /\(/, '글쇠가 없으면 괄호도 없다');
  assert.equal(commandTitle(undefined), '');

  const all = Object.fromEntries(COMMANDS.map(c => [c.id, () => true]));
  assert.deepEqual(runnerGaps(all), { missing: [], unknown: [] });
  const { play, ...noPlay } = all;
  assert.deepEqual(runnerGaps({ ...noPlay, playy: () => true }), { missing: ['play'], unknown: ['playy'] });
});

// ─────────────────────────────────────────────────────────────────────────────
// 프로젝트 = 한 안무, 그 안에 영상이 날짜를 달고 쌓인다 (2026-09-20)
//
// 숙련도를 따로 매기지 않는다 — 날짜가 축이면 목록이 그대로 진행 순서가 되고, 사람이 올릴 때마다
// 정해 줘야 하는 칸이 하나 줄어든다. 여기서 지키는 것은 셋 —
//   ① 날짜는 `YYYY-MM-DD` 하나만 받는다(느슨하면 정렬이 조용히 어긋난다)
//   ② 안 쓴 사람의 **저장 바이트가 늘지 않는다**
//   ③ 목록은 최근이 위, 날짜 없는 것은 아래, 같은 날은 올린 차례
// ─────────────────────────────────────────────────────────────────────────────

test('클립 메타: 날짜는 모양이 맞는 것만 받는다', () => {
  assert.equal(normalizeTakenAt('2026-09-12'), '2026-09-12');
  assert.equal(normalizeTakenAt('  2026-09-12 '), '2026-09-12', '앞뒤 공백은 지운다');
  assert.equal(normalizeTakenAt('2026-13-01'), '', '13월은 없다');
  assert.equal(normalizeTakenAt('2026-09-32'), '', '32일도 없다');
  assert.equal(normalizeTakenAt('26-9-1'), '', '두 자리 해·한 자리 달은 받지 않는다');
  assert.equal(normalizeTakenAt('2026/09/12'), '', '구분자가 다르면 받지 않는다');
  assert.equal(normalizeTakenAt(null), '');
  assert.equal(normalizeTakenAt(''), '');
});

test('클립 메타: 안 쓴 사람의 저장 바이트가 늘지 않는다', () => {
  // 이 규칙이 깨지면 기능을 안 쓴 사용자의 파일에 `"takenAt":""` 이 생겨 diff 가 난다.
  const base = {
    rows: 8, cols: 8, categories: {}, moveLibrary: [], placements: [], routines: [],
    youtubeUrl: '', youtubeTitle: '', clickupUrl: '', customLinks: [],
    media: { activeId: 'c1', clips: [{ id: 'c1', name: '테이크 1', source: { kind: 'youtube', url: 'https://youtu.be/x' } }] }
  };
  const plain = buildProjectFile(base, { fileName: 'a', savedAt: 'S' });
  const clip = plain.media.clips[0];
  assert.equal('takenAt' in clip, false, '날짜를 안 적었으면 키가 없어야 한다');
  assert.equal('note' in clip, false, '메모를 안 적었으면 키가 없어야 한다');

  // 적으면 그대로 실린다. 키 순서는 CLIP_FIELDS 고정이라 `name` 바로 뒤다.
  const withMeta = buildProjectFile({
    ...base,
    media: { activeId: 'c1', clips: [{ ...base.media.clips[0], takenAt: '2026-09-12', note: '무대 어두움' }] }
  }, { fileName: 'a', savedAt: 'S' });
  const saved = withMeta.media.clips[0];
  assert.equal(saved.takenAt, '2026-09-12');
  assert.equal(saved.note, '무대 어두움');
  assert.deepEqual(Object.keys(saved).slice(0, 4), ['id', 'name', 'takenAt', 'note'], '키 순서가 곧 저장 바이트다');
});

test('clipsByProgress: 최근이 위, 모르는 것은 아래, 같은 날은 올린 차례', () => {
  const clips = [
    { id: 'a', name: '첫 연습', takenAt: '2026-08-02' },
    { id: 'b', name: '공연본', takenAt: '2026-09-12' },
    { id: 'c', name: '날짜 없음', takenAt: '' },
    { id: 'd', name: '2주차', takenAt: '2026-08-20' },
    { id: 'e', name: '공연본 2', takenAt: '2026-09-12' }
  ];
  assert.deepEqual(clipsByProgress(clips).map(c => c.id), ['b', 'e', 'd', 'a', 'c']);
  // 원본을 바꾸지 않는다.
  assert.deepEqual(clips.map(c => c.id), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(clipsByProgress(null), []);
  // 날짜가 하나도 없으면 올린 차례 그대로다.
  const noDates = [{ id: 'x', takenAt: '' }, { id: 'y', takenAt: '' }];
  assert.deepEqual(clipsByProgress(noDates).map(c => c.id), ['x', 'y']);
});

test('clipsSummary·formatTakenAt: 화면에 나가는 한 줄', () => {
  const clips = [
    { id: 'a', takenAt: '2026-08-02' },
    { id: 'b', takenAt: '2026-09-12' },
    { id: 'c', takenAt: '' }
  ];
  assert.equal(clipsSummary(clips, 2026), '영상 3벌 · 8월 2일 ~ 9월 12일');
  assert.equal(clipsSummary([{ id: 'a', takenAt: '2026-09-12' }], 2026), '영상 1벌 · 9월 12일');
  assert.equal(clipsSummary([{ id: 'a', takenAt: '' }], 2026), '영상 1벌', '날짜가 없으면 개수만');
  assert.equal(clipsSummary([], 2026), '영상 없음');

  // 해는 올해와 다를 때만 붙인다 — 매 줄에 2026 을 적으면 정작 다른 해가 안 읽힌다.
  assert.equal(formatTakenAt('2026-09-12', 2026), '9월 12일');
  assert.equal(formatTakenAt('2025-09-12', 2026), '2025년 9월 12일');
  assert.equal(formatTakenAt('', 2026), '');
});

test('setClipMeta: 준 것만 바꾸고 빈 문자열은 지운다는 뜻이다', () => {
  const store = createStore({ ids: counterEnv() });
  VideoCmd.setFileSource(store, { name: '연습.mp4' });
  const id = VideoCmd.clipList(store).clips[0].id;

  VideoCmd.setClipMeta(store, { id, takenAt: '2026-09-12', note: '무대 어두움' });
  let clip = VideoCmd.clipList(store).clips[0];
  assert.equal(clip.takenAt, '2026-09-12');
  assert.equal(clip.note, '무대 어두움');

  // 날짜만 고치면 메모는 그대로다.
  VideoCmd.setClipMeta(store, { id, takenAt: '2026-09-13' });
  clip = VideoCmd.clipList(store).clips[0];
  assert.equal(clip.takenAt, '2026-09-13');
  assert.equal(clip.note, '무대 어두움', '안 준 칸을 지우면 안 된다');

  // 빈 문자열은 「지운다」는 뜻이다(undefined 와 다르다).
  VideoCmd.setClipMeta(store, { id, takenAt: '' });
  assert.equal(VideoCmd.clipList(store).clips[0].takenAt, '');

  // 모양이 아닌 날짜는 도메인이 비운다 — 커맨드가 튕기지 않는다(치는 중간 상태가 있다).
  VideoCmd.setClipMeta(store, { id, takenAt: '2026-0' });
  assert.equal(VideoCmd.clipList(store).clips[0].takenAt, '');

  // 없는 클립이나 안 바뀌는 값은 아무 일도 하지 않는다.
  assert.equal(VideoCmd.setClipMeta(store, { id: '없는id', takenAt: '2026-01-01' }).video, undefined);
  VideoCmd.setClipMeta(store, { id, note: '같은 메모' });
  assert.equal(VideoCmd.setClipMeta(store, { id, note: '같은 메모' }).video, undefined);
});

// ─────────────────────────────────────────────────────────────────────────────
// 작업 중인 문서를 담아 두는 자리 (2026-09-20)
//
// 앱은 지금까지 끄면 잊었다. 여기서 지키는 것은 셋 —
//   ① 서버가 있으면 서버, 없으면 브라우저 (그리고 그 판정이 **매번** 다시 된다)
//   ② 어떤 실패도 던지지 않는다 (담기가 편집을 멈추면 안 된다)
//   ③ 잦은 호출은 한 번으로 묶이고, 마지막 것이 이긴다
// ─────────────────────────────────────────────────────────────────────────────

/** localStorage 흉내. 쿼터 초과를 흉내 낼 수 있게 `fail` 을 둔다. */
function fakeStorage() {
  const map = new Map();
  return {
    fail: false,
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { if (this.fail) throw new Error('QuotaExceededError'); map.set(k, v); },
    removeItem(k) { map.delete(k); },
    size: () => map.size
  };
}

/** projectServer 흉내. */
function fakeServer() {
  const box = { data: null, calls: [], files: new Map() };
  return {
    box,
    async save(name, payload, opts) { box.calls.push(['save', name, opts && opts.auto ? 'auto' : '']); box.files.set(name, payload); box.data = payload; return { name }; },
    async read(name) { box.calls.push(['read', name]); return box.files.has(name) ? box.files.get(name) : null; },
    async remove(name) { box.calls.push(['remove', name]); box.files.delete(name); box.data = null; return true; }
  };
}

test('draftStore: 서버가 있으면 서버, 없으면 브라우저 — 판정은 매번 다시 한다', async () => {
  const storage = fakeStorage();
  const srv = fakeServer();
  let serverOn = false;   // probe 가 끝나기 전에는 null 이다
  const store = createDraftStore({ getServer: () => (serverOn ? srv : null), storage });

  assert.equal(store.kind, 'browser');
  assert.equal(await store.save({ a: 1 }), true);
  assert.equal(storage.getItem(DRAFT_KEY), '{"a":1}', '서버가 없으면 브라우저에 담는다');
  assert.equal(srv.box.data, null);

  // probe 가 끝났다. **값으로 받았다면 여기서도 브라우저였을 것** — 그것이 실제로 났던 버그다.
  serverOn = true;
  assert.equal(store.kind, 'server');
  assert.equal(await store.save({ a: 2 }), true);
  assert.deepEqual(srv.box.data, { a: 2 });
  // 세 번째 칸은 자동 담기인가다(2026-09-22) — 서버가 그것으로 이력을 얼마나 자주 남길지 정한다.
  assert.deepEqual(srv.box.calls.at(-1), ['save', DRAFT_NAME, 'auto']);

  // 읽기는 서버가 이긴다.
  assert.deepEqual(await store.load(), { a: 2 });
});

test('draftStore: 서버에 없으면 브라우저를 폴백으로 본다', async () => {
  // 서버 없이 쓰다가 서버를 켠 첫날 — 담아 둔 것이 브라우저에만 있다.
  const storage = fakeStorage();
  storage.setItem(DRAFT_KEY, JSON.stringify({ 옛것: true }));
  const srv = fakeServer();                      // 서버는 비어 있다
  const store = createDraftStore({ getServer: () => srv, storage });
  assert.deepEqual(await store.load(), { 옛것: true }, '서버가 비었으면 브라우저 것을 되살려야 한다');
});

test('draftStore: 어떤 실패도 던지지 않는다', async () => {
  // ① 브라우저 쿼터 초과
  const storage = fakeStorage();
  storage.fail = true;
  const browserOnly = createDraftStore({ getServer: () => null, storage });
  assert.equal(await browserOnly.save({ a: 1 }), false, '던지지 않고 false 여야 한다');

  // ② 서버가 도중에 꺼졌다 — 브라우저로 떨어진다
  const ok = fakeStorage();
  const dead = { async save() { throw new Error('ECONNREFUSED'); }, async read() { throw new Error('x'); }, async remove() { throw new Error('x'); } };
  const store = createDraftStore({ getServer: () => dead, storage: ok });
  assert.equal(await store.save({ b: 2 }), true, '서버가 죽어도 그날의 일은 남아야 한다');
  assert.equal(ok.getItem(DRAFT_KEY), '{"b":2}');
  // 읽기가 죽어도 던지지 않고 **브라우저로 떨어진다** — 방금 거기에 떨어뜨려 둔 것이 있다.
  assert.deepEqual(await store.load(), { b: 2 }, '읽기가 죽으면 브라우저 것을 본다');

  // ③ 깨진 JSON
  const broken = fakeStorage();
  broken.setItem(DRAFT_KEY, '{이건 JSON 이 아니다');
  const s3 = createDraftStore({ getServer: () => null, storage: broken });
  assert.equal(await s3.load(), null);
});

test('debounceSave: 잦은 호출을 한 번으로 묶고 마지막 것이 이긴다', async () => {
  const saved = [];
  let now = 0;
  const timers = new Map();
  let nextId = 1;
  const setTimer = (fn, ms) => { const id = nextId++; timers.set(id, { fn, at: now + ms }); return id; };
  const clearTimer = (id) => { timers.delete(id); };
  const tick = (ms) => {
    now += ms;
    for (const [id, t] of [...timers]) if (t.at <= now) { timers.delete(id); t.fn(); }
  };

  const saver = debounceSave(async (p) => { saved.push(p); return true; }, { waitMs: 1000, setTimer, clearTimer });
  saver.schedule(() => 1);
  saver.schedule(() => 2);
  saver.schedule(() => 3);
  assert.deepEqual(saved, [], '묶는 동안에는 한 번도 담지 않는다');
  tick(1000);
  assert.deepEqual(saved, [3], '마지막 것 하나만 담는다');

  // flush 는 기다리지 않는다(창을 닫기 직전).
  saver.schedule(() => 4);
  await saver.flush();
  assert.deepEqual(saved, [3, 4]);
  // 예약된 것이 없으면 flush 는 아무것도 담지 않는다.
  await saver.flush();
  assert.deepEqual(saved, [3, 4]);

  // cancel 뒤에는 시간이 지나도 담지 않는다.
  saver.schedule(() => 5);
  saver.cancel();
  tick(5000);
  assert.deepEqual(saved, [3, 4]);
});

test('draftSnapshot·restoreDraft: 담고 되살리면 안무표가 그대로다', () => {
  const store = createStore({ ids: counterEnv() });
  const deps = {
    store,
    env: { nowIso: () => '2026-09-20T00:00:00.000Z', uid: counterEnv().uid },
    dialogs: { alert() {}, confirm: () => true },
    files: { downloadJson() {} },
    // applyProjectData 가 실제로 부르는 것만 채운다 — 없으면 거기서 TypeError 가 난다.
    storage: { save() {}, load: () => null, saveRoutineFavorites() {}, saveLinks() {} },
    commitHistory() {}
  };
  setBoardRows(store, { boardId: BOARD_MAIN, rows: 12 });
  VideoCmd.setTempo(store, { tempo: { bpm: 132, beatsPerCount: 1, anchorSec: 0, anchorCount: 0 } });
  const ids = counterEnv();
  CaptureCmd.captureToggle(store, { sec: 0 }, { ids });
  CaptureCmd.captureToggle(store, { sec: 4 }, { ids });

  const before = JSON.stringify(store.board(BOARD_MAIN).placements.map(p => [p.row, p.startIndex, p.length]));
  const snap = ProjectCmd.draftSnapshot(deps, { fileName: '받아적는중' });
  assert.equal(snap.fileName, '받아적는중');
  assert.ok(Array.isArray(snap.placements) && snap.placements.length > 0, '배치가 담겨야 한다');

  // 딴 상태로 만든 뒤 되살린다.
  store.setBoard(BOARD_MAIN, { placements: [] });
  setBoardRows(store, { boardId: BOARD_MAIN, rows: 8 });
  ProjectCmd.restoreDraft(deps, snap);
  assert.equal(JSON.stringify(store.board(BOARD_MAIN).placements.map(p => [p.row, p.startIndex, p.length])), before);
  assert.equal(store.board(BOARD_MAIN).rows, 12, '마디 수도 돌아와야 한다');
  assert.equal(VideoCmd.mediaState(store).tempo.bpm, 132, '박자도 돌아와야 한다');

  // 모양이 아니면 아무 일도 하지 않는다.
  const kept = JSON.stringify(store.board(BOARD_MAIN).placements);
  ProjectCmd.restoreDraft(deps, null);
  ProjectCmd.restoreDraft(deps, { placements: '배열이 아니다' });
  assert.equal(JSON.stringify(store.board(BOARD_MAIN).placements), kept);
});

// ─────────────────────────────────────────────────────────────────────────────
// 짝수 카운트 격자와 속도 어긋남 (2026-09-22)
//
// 사용자 보고: "반올림으로 바꿨더니 뒤로 밀려 첫 칸을 침범한다. 모든 동작은 두 카운트 단위로만
// 시작하니, 홀수 카운트로 떨어지면 가장 가까운 짝수 카운트로 붙여 달라. 그리고 속도가 바뀐 것을
// 알아챌 수 있게 표시해 달라."
// ─────────────────────────────────────────────────────────────────────────────

test('CAPTURE_GRID_COUNTS: 경계가 홀수 카운트로 떨어지면 가장 가까운 짝수 카운트로 붙는다', () => {
  const lin = (c) => linearOf(c.row, c.index, 8);
  assert.equal(CAPTURE_GRID_COUNTS, 2, '두 카운트 격자다');

  // 카운트 7.7(3.85초)은 격자 없이는 8, 격자로는 8 — 둘 다 맞는다.
  assert.equal(lin(boundarySpanToCountRange(3.85, 8, 8, T120, 2).from), 8);
  // 카운트 8.6(4.3초)은 격자 없이는 **9**(홀수)다. 격자가 8 로 되돌린다 — 이것이 요청의 핵심이다.
  assert.equal(lin(boundarySpanToCountRange(4.3, 8, 8, T120).from), 9, '격자가 없으면 홀수 칸으로 간다');
  assert.equal(lin(boundarySpanToCountRange(4.3, 8, 8, T120, 2).from), 8, '격자가 짝수 칸으로 되돌린다');
  // 카운트 9.4(4.7초)는 10 에 가깝다 — 되돌리는 것이 아니라 **가까운 쪽**으로 간다.
  assert.equal(lin(boundarySpanToCountRange(4.7, 8, 8, T120, 2).from), 10);

  // ⚠ 두 번 반올림하면 안 된다: 카운트 2.6 은 3 을 거쳐 4 로 가지만, 2.6 은 4 보다 2 에 가깝다.
  assert.equal(lin(boundarySpanToCountRange(1.3, 8, 8, T120, 2).from), 2, '원래 실수에서 한 번에 붙인다');
});

test('CAPTURE_GRID_COUNTS: 격자를 써도 앞뒤가 겹치지도 벌어지지도 않는다', () => {
  const lin = (c) => linearOf(c.row, c.index, 8);
  const bounds = [0, 1.1, 2.7, 3.3, 4.9, 9.9, 13.05];
  for (let i = 2; i < bounds.length; i++) {
    const prev = boundarySpanToCountRange(bounds[i - 2], bounds[i - 1], 8, T120, 2);
    const next = boundarySpanToCountRange(bounds[i - 1], bounds[i], 8, T120, 2);
    if (prev.empty || next.empty) continue;
    assert.equal(lin(prev.to) + 1, lin(next.from), `${bounds[i - 1]}초 경계에서 어긋났다`);
  }
  // 두 경계가 **같은 짝수 칸**으로 붙으면 놓을 것이 없다 — 두 카운트보다 짧은 동작은 없다는 전제다.
  assert.equal(boundarySpanToCountRange(0.55, 1.1, 8, T120, 2).empty, true);
});

test('boundaryCount: 격자에 붙이고 남은 거리를 버리지 않고 돌려준다', () => {
  const a = boundaryCount(4.45, T120, 2);          // 카운트 8.9 → 격자 8
  assert.equal(a.snapped, 8);
  assert.ok(Math.abs(a.offset - 0.9) < 1e-9, '늦게 눌렀으면 offset 이 양수다');
  const b = boundaryCount(3.85, T120, 2);          // 카운트 7.7 → 격자 8
  assert.equal(b.snapped, 8);
  assert.ok(b.offset < 0, '미리 눌렀으면 offset 이 음수다');
  assert.equal(boundaryCount(Number.NaN, T120, 2), null, '읽을 수 없으면 null 이다');
});

// RM-60 — `Number(null)`·`Number('')` 은 0 이라 `Number.isFinite(Number(sec))` 로 거르면 못 읽는 초가 「0초」로 통과했다.
test('[RM-60 요구 0] boundaryCount: null · undefined · 빈 글 초는 읽을 수 없어 null 이고 0 은 0초다', () => {
  for (const sec of [null, undefined, '', '4.5', '  ', true, [], {}]) {
    assert.equal(boundaryCount(sec, T120, 2), null, `${JSON.stringify(sec)} 는 초가 아니다`);
  }
  const zero = boundaryCount(0, T120, 2);
  assert.ok(zero, '0 은 0초다 — 읽을 수 있다');
  assert.equal(zero.raw, timeToCount(0, T120));
});

test('[RM-60 요구 1] splitAtPlayhead 는 sec 가 null 이면 카운트 0 에서 자르지 않는다', () => {
  // 0초 = 카운트 0. 블록 「a」 는 intro 행 7카운트(-2)에서 1행 2카운트(1)까지 — 카운트 0 경계를 가로지른다.
  const store = createStore();
  const seg = (row, startIndex, length) => ({ id: `a-${row}`, groupId: 'a', name: 'a', category: 'basic', row, startIndex, length, subRow: 0 });
  store.setBoard(BOARD_MAIN, { rows: 4, cols: 8, hasIntroRow: true, placements: [seg(0, 6, 2), seg(1, 0, 2)] });
  VideoCmd.setTempo(store, { tempo: { bpm: 120, beatsPerCount: 1, anchorSec: 0, anchorCount: 0, points: [] } });
  const before = JSON.stringify(store.get().boards[BOARD_MAIN].placements);
  for (const sec of [null, undefined, '']) {
    const dirty = splitAtPlayhead(store, { boardId: BOARD_MAIN, sec }, { ids: () => 'n1' });
    assert.equal(dirty.boards, undefined, `sec=${JSON.stringify(sec)} 로 자르면 안 된다`);
    assert.equal(JSON.stringify(store.get().boards[BOARD_MAIN].placements), before, '배치가 그대로다');
  }
  // 대조 — 0 은 0초라서 같은 자리에서 자른다(수 0 은 그대로 읽는다)
  assert.ok(splitAtPlayhead(store, { boardId: BOARD_MAIN, sec: 0 }, { ids: () => 'n1' }).boards, '0초는 카운트 0 에서 자른다');
});

test('noteDriftSample: 최근 것만 들고, 읽을 수 없는 값에는 같은 배열을 그대로 돌려준다', () => {
  let list = [];
  for (let k = 0; k < MAX_DRIFT_SAMPLES + 5; k++) list = noteDriftSample(list, { at: k * 2, off: 0.1 });
  assert.equal(list.length, MAX_DRIFT_SAMPLES, '상한을 넘으면 오래된 것부터 버린다');
  assert.equal(list[0].at, 5 * 2, '버려진 것은 앞쪽이다');

  // ⚠ 참조가 같아야 호출부가 "바뀐 것이 없다"를 비교 한 번으로 안다(stepTodos 와 같은 규약).
  const before = list;
  assert.equal(noteDriftSample(list, { at: 'x', off: 1 }), before);
  assert.equal(noteDriftSample(list, { at: 1, off: Number.NaN }), before);
  assert.deepEqual(clearDriftSamples(), []);
});

test('driftReport: 표본이 모자라면 아무 말도 하지 않는다', () => {
  let list = [];
  for (let k = 0; k < MIN_DRIFT_SAMPLES - 1; k++) list = noteDriftSample(list, { at: k * 4, off: 0.9 });
  const r = driftReport(list, 130);
  assert.equal(r.state, 'idle', '두세 개로 추세를 말하면 손 떨림이 그대로 추세가 된다');
  assert.equal(r.bpmEstimate, null);
  assert.equal(driftReport(null, 130).state, 'idle', '배열이 아니어도 던지지 않는다');
});

test('driftReport: 고르게 치우친 것은 손이고, 갈수록 커지는 것은 속도다', () => {
  // ① 늘 같은 만큼 늦다 → 손의 반응 지연. `표 전체 옮기기` 가 답이다.
  let lag = [];
  for (let k = 0; k < 8; k++) lag = noteDriftSample(lag, { at: k * 4, off: LAG_COUNTS + 0.1 });
  const a = driftReport(lag, 130);
  assert.equal(a.state, 'lag');
  assert.equal(a.bpmEstimate, null, '손이 늦은 것을 BPM 탓으로 돌리지 않는다');

  // ② 누를수록 뒤로 밀린다 → 영상이 우리 BPM 보다 **느리다**(잰 카운트가 격자보다 앞서 나간다).
  let slow = [];
  for (let k = 0; k < 8; k++) slow = noteDriftSample(slow, { at: k * 4, off: k * 4 * 0.03 });
  const b = driftReport(slow, 130);
  assert.equal(b.state, 'slow');
  assert.ok(Math.abs(b.bpmEstimate - 130 / 1.03) < 0.5, `추정 BPM 이 130/1.03 이어야 한다 (${b.bpmEstimate})`);

  // ③ 반대 방향이면 빠르다.
  let fast = [];
  for (let k = 0; k < 8; k++) fast = noteDriftSample(fast, { at: k * 4, off: -k * 4 * 0.03 });
  const c = driftReport(fast, 130);
  assert.equal(c.state, 'fast');
  assert.ok(c.bpmEstimate > 130, '빠르면 추정 BPM 이 더 크다');

  // ④ 작은 흔들림은 아무 말도 하지 않는다.
  let ok = [];
  for (let k = 0; k < 8; k++) ok = noteDriftSample(ok, { at: k * 4, off: k % 2 ? 0.05 : -0.05 });
  assert.equal(driftReport(ok, 130).state, 'ok');
  assert.ok(SLOPE_MIN > 0);
});

test('driftReport: 한 점이 엉뚱한 칸에 붙은 판에서는 기울기를 믿지 않는다', () => {
  let list = [];
  for (let k = 0; k < 8; k++) list = noteDriftSample(list, { at: k * 4, off: 0 });
  list = noteDriftSample(list, { at: 32, off: 1.9 });     // 경계 하나가 두 칸 어긋나 붙었다
  const r = driftReport(list, 130);
  assert.notEqual(r.state, 'slow', '흩어짐이 크면 속도라고 단정하지 않는다');
  assert.equal(r.bpmEstimate, null);
});

test('받아 적기: 홀수 박으로 떨어지는 누름도 짝수 박에서 시작하는 블록이 된다', () => {
  const store = captureStore();
  const ids = counterEnv();
  // 0초 · 4.3초(카운트 8.6) · 8.4초(카운트 16.8) — 가운데와 끝이 홀수 칸(9 · 17)으로 반올림된다.
  CaptureCmd.captureToggle(store, { sec: 0 }, { ids });
  CaptureCmd.captureToggle(store, { sec: 4.3 }, { ids });
  CaptureCmd.captureToggle(store, { sec: 8.4 }, { ids });
  const ps = store.board(BOARD_MAIN).placements.slice().sort(
    (a, b) => linearOf(a.row, a.startIndex, 8) - linearOf(b.row, b.startIndex, 8)
  );
  assert.equal(ps.length, 2, '경계 셋이면 구간 둘이다');
  for (const p of ps) {
    assert.equal(linearOf(p.row, p.startIndex, 8) % 2, 0, `${p.row}행 ${p.startIndex}칸 — 홀수 박에서 시작했다`);
  }
  assert.equal(linearOf(ps[0].row, ps[0].startIndex, 8), 0);
  assert.equal(linearOf(ps[1].row, ps[1].startIndex, 8), 8, '카운트 8.6 은 9 가 아니라 8 이다');
});

test('받아 적기: 어긋난 거리를 모아 두었다가 끝내면 버린다', () => {
  const store = captureStore();
  const ids = counterEnv();
  assert.equal(CaptureCmd.captureDrift(store).state, 'idle', '시작 전에는 할 말이 없다');
  for (const sec of [0, 4.3, 8.4, 12.5, 16.6]) CaptureCmd.captureToggle(store, { sec }, { ids });
  const samples = CaptureCmd.captureDriftSamples(store);
  assert.equal(samples.length, 5, '여는 누름부터 전부 담는다');
  assert.ok(samples.every((s) => Number.isFinite(s.at) && Number.isFinite(s.off)));

  CaptureCmd.stopCapture(store);
  assert.deepEqual(CaptureCmd.captureDriftSamples(store), [], '끝내면 지난 판의 표본이 남지 않는다');
  assert.equal(CaptureCmd.captureDrift(store).state, 'idle');
});

test('받아 적기: 되감거나 두 번 눌린 경계는 표본에 담지 않는다', () => {
  const store = captureStore();
  const ids = counterEnv();
  CaptureCmd.captureToggle(store, { sec: 0 }, { ids });
  CaptureCmd.captureToggle(store, { sec: 0.01 }, { ids });     // 손이 떨려 두 번 눌렸다
  assert.equal(CaptureCmd.captureDriftSamples(store).length, 1, '여는 누름 하나뿐이다');
  CaptureCmd.captureToggle(store, { sec: 4.3 }, { ids });
  assert.equal(CaptureCmd.captureDriftSamples(store).length, 2, '블록이 놓인 누름은 담는다');
});

// ─────────────────────────────────────────────────────────────────────────────
// 말로 이름 붙이기 (2026-09-22)
//
// 사용자 요청: "마이크를 써서 동작 이름을 대략적으로 정할 수 없을까? LLM 을 써도 될 것 같은데."
// 여기서 지키는 것은 둘이다 — ① 확신이 설 때만 목록의 표기로 바꾼다(엉뚱한 이름을 조용히 붙이지
// 않는다) ② 못 맞춰도 **들은 대로라도** 적는다(`?` 로 남으면 영상을 다시 봐야 한다).
// ─────────────────────────────────────────────────────────────────────────────

test('cleanSpoken: 말버릇만 떼고 읽을 꼴은 살린다', () => {
  assert.equal(cleanSpoken('어 찰스턴'), '찰스턴');
  assert.equal(cleanSpoken('음... 그 쇼티조지'), '쇼티조지');
  assert.equal(cleanSpoken('  Kick Ball Change  '), 'Kick Ball Change', '대소문자·띄어쓰기를 살린다');
  // ⚠ 말버릇을 **토큰 단위로만** 지운다. 부분 문자열로 지우면 이름이 잘린다.
  assert.equal(cleanSpoken('그레이프바인'), '그레이프바인', '`그` 로 시작한다고 잘라 먹지 않는다');
  // ⚠ 전부 말버릇이면 원문을 돌려준다 — 빈 이름을 만들면 블록이 `?` 로 남는다.
  assert.equal(cleanSpoken('어 음 그'), '어 음 그');
  assert.equal(cleanSpoken(''), '');
  assert.equal(cleanSpoken(null), '');
});

test('normalizeSpoken·choseongOf: 비교용으로 씻는다', () => {
  assert.equal(normalizeSpoken('Kick Ball Change'), 'kickballchange');
  assert.equal(normalizeSpoken('kick-ball-change'), 'kickballchange');
  assert.equal(normalizeSpoken('재즈 스퀘어'), '재즈스퀘어');
  assert.equal(choseongOf('찰스턴'), 'ㅊㅅㅌ');
  assert.equal(choseongOf('찰스톤'), 'ㅊㅅㅌ', '받침만 다르면 초성은 같다');
  assert.equal(choseongOf('Suzie Q'), 'Suzie Q', '한글이 아닌 글자는 그대로 둔다');
});

test('similarity: 잘린 이름이 확신 구간에 올라오지 않는다', () => {
  assert.equal(similarity('찰스턴', '찰스턴'), 1);
  assert.ok(similarity('찰스톤', '찰스턴') >= SURE_SCORE, '받침만 틀린 인식은 확신이다');
  // ⚠ 이것이 이 함수에서 제일 중요한 줄이다. 「쇼티조지」 안에 「조지」가 들어 있다고 `조지` 로
  //   붙여 버리면 LLM 이 `Shorty George` 로 고칠 기회를 뺏는다.
  assert.ok(similarity('쇼티조지', '조지') < SURE_SCORE, '품는다고 잘린 이름을 확신하지 않는다');
  // ⚠ 두 글자는 초성이 너무 헐겁다 — 「재즈」와 「조지」는 둘 다 `ㅈㅈ` 다.
  assert.ok(similarity('재즈', '조지') < SURE_SCORE, '두 글자는 초성만으로 맞추지 않는다');
  assert.equal(similarity('', '찰스턴'), 0);
});

const MOVES = ['찰스턴', 'Kick Ball Change', 'Suzie Q', 'Shorty George', '재즈 스퀘어', '조지'];

test('resolveSpokenName: 확신하면 목록의 표기로, 아니면 들은 대로 두고 LLM 에 맡긴다', () => {
  const sure = resolveSpokenName('어 찰스턴', MOVES);
  assert.equal(sure.name, '찰스턴');
  assert.equal(sure.needsLlm, false, '목록에 있는 이름은 LLM 을 부르지 않는다 — 공짜로 끝난다');

  const slip = resolveSpokenName('찰스톤', MOVES);
  assert.equal(slip.name, '찰스턴', '받침만 틀린 인식은 그 자리에서 고친다');
  assert.equal(slip.needsLlm, false);

  // 한글로 옮겨 적은 영어 — 글자가 한 자도 안 겹쳐 규칙으로는 못 한다. 그래서 LLM 의 몫이다.
  const eng = resolveSpokenName('킥볼체인지', MOVES);
  assert.equal(eng.name, '킥볼체인지', '못 맞춰도 들은 대로는 적는다');
  assert.equal(eng.needsLlm, true);
  assert.equal(eng.matched, null);

  const cut = resolveSpokenName('음 그 쇼티조지', MOVES);
  assert.equal(cut.name, '쇼티조지', '`조지` 로 잘리지 않는다');
  assert.equal(cut.needsLlm, true);

  assert.equal(resolveSpokenName('', MOVES).needsLlm, false, '빈 말은 아무것도 부르지 않는다');
});

test('matchSpoken·spokenCandidates: 바닥 점수 아래는 남남이다', () => {
  assert.equal(matchSpoken('전혀 상관없는 말', MOVES), null);
  assert.equal(matchSpoken('', MOVES), null);
  assert.equal(matchSpoken('찰스턴', []), null, '목록이 비면 맞출 것이 없다');
  const cands = spokenCandidates('찰스', MOVES, 3);
  assert.ok(cands.length <= 3);
  assert.ok(cands.every((c) => c.score >= FLOOR_SCORE));
  assert.ok(cands.every((c, i) => i === 0 || cands[i - 1].score >= c.score), '점수순이다');
});

// ── 유스케이스: 들은 말 → 열려 있는 구간 ─────────────────────────────────────────

function voiceStore() {
  const store = captureStore();
  const cat = Object.keys(store.get().categories)[0];
  store.update({ library: MOVES.map((name, i) => ({ id: `v${i}`, name, category: cat })) });
  return store;
}

test('hearUtterance: 말한 이름은 지금 열려 있는 구간의 것이 된다', () => {
  const store = voiceStore();
  const ids = counterEnv();
  CaptureCmd.captureToggle(store, { sec: 0 }, { ids });        // 구간 1 을 연다
  const heard = VoiceCmd.hearUtterance(store, { text: '어 찰스턴', atSec: 1.2 });
  assert.equal(heard.name, '찰스턴');
  assert.equal(VoiceCmd.heardName(store).name, '찰스턴', '화면이 «지금 무엇으로 붙을지» 를 읽을 수 있어야 한다');

  CaptureCmd.captureToggle(store, { sec: 4 }, { ids });        // 구간 1 을 놓고 구간 2 를 연다
  const ps = store.board(BOARD_MAIN).placements;
  assert.equal(ps.length, 1);
  assert.equal(ps[0].name, '찰스턴', '들은 이름이 붙었다');
  assert.ok(!ps[0].pending, '이름이 붙었으므로 `?` 블록이 아니다');
  assert.equal(VoiceCmd.heardName(store), null, '붙였으면 비운다 — 다음 구간이 물려받으면 안 된다');
});

test('hearUtterance: 한 구간에 두 번 말하면 나중 것이 이긴다', () => {
  const store = voiceStore();
  const ids = counterEnv();
  CaptureCmd.captureToggle(store, { sec: 0 }, { ids });
  VoiceCmd.hearUtterance(store, { text: '찰스턴', atSec: 1 });
  VoiceCmd.hearUtterance(store, { text: '재즈 스퀘어', atSec: 2 });   // 잘못 말하고 고쳐 말했다
  CaptureCmd.captureToggle(store, { sec: 4 }, { ids });
  assert.equal(store.board(BOARD_MAIN).placements[0].name, '재즈 스퀘어');
});

test('hearUtterance: 이미 놓인 구간의 말은 버린다 — 밀린 이름보다 없는 편이 낫다', () => {
  const store = voiceStore();
  const ids = counterEnv();
  CaptureCmd.captureToggle(store, { sec: 0 }, { ids });
  CaptureCmd.captureToggle(store, { sec: 4 }, { ids });        // 여기서 구간 2 가 열린다(4초부터)
  const late = VoiceCmd.hearUtterance(store, { text: '찰스턴', atSec: 3.2 });   // 말은 3.2초에 시작됐다
  assert.equal(late.stale, true);
  assert.equal(VoiceCmd.heardName(store), null, '앞 구간의 말이 다음 구간에 붙지 않는다');
});

test('LLM 줄: 못 맞춘 것만 세우고, 꺼내면서 비운다', () => {
  const store = voiceStore();
  const ids = counterEnv();
  CaptureCmd.captureToggle(store, { sec: 0 }, { ids });
  VoiceCmd.hearUtterance(store, { text: '찰스턴', atSec: 1 });           // 맞췄다 — 줄에 안 선다
  const placed1 = CaptureCmd.captureToggle(store, { sec: 4 }, { ids });
  assert.ok(!placed1.needsLlm, '목록에 있는 이름은 LLM 을 부르지 않는다');

  VoiceCmd.hearUtterance(store, { text: '킥볼체인지', atSec: 5 });        // 못 맞췄다
  const placed2 = CaptureCmd.captureToggle(store, { sec: 8 }, { ids });
  assert.equal(placed2.needsLlm, true);
  assert.equal(placed2.heard, '킥볼체인지');
  assert.ok(placed2.voiceGroupId, '고쳐 끼우려면 어느 블록인지 알아야 한다');

  VoiceCmd.queueForLlm(store, { groupId: placed2.voiceGroupId, heard: placed2.heard });
  assert.equal(VoiceCmd.llmQueue(store).length, 1);
  const taken = VoiceCmd.takeLlmQueue(store);
  assert.equal(taken.queue.length, 1);
  assert.equal(VoiceCmd.llmQueue(store).length, 0, '꺼내면서 비운다 — 같은 것을 두 번 묻지 않는다');
});

test('applyLlmNames: 조용히 갈아 끼우되 사람이 고친 것은 건드리지 않는다', () => {
  const store = voiceStore();
  const ids = counterEnv();
  CaptureCmd.captureToggle(store, { sec: 0 }, { ids });
  VoiceCmd.hearUtterance(store, { text: '킥볼체인지', atSec: 1 });
  const placed = CaptureCmd.captureToggle(store, { sec: 4 }, { ids });
  const asked = [{ groupId: placed.voiceGroupId, heard: '킥볼체인지' }];

  // ① 사람이 손대지 않았으면 갈아 끼운다.
  const ok = VoiceCmd.applyLlmNames(store, asked, [{ heard: '킥볼체인지', name: 'Kick Ball Change', sure: true }]);
  assert.equal(ok.changed, 1);
  assert.equal(store.board(BOARD_MAIN).placements[0].name, 'Kick Ball Change');

  // ② 같은 답이 또 와도 이제 이름이 달라졌으므로 아무 일도 하지 않는다.
  assert.equal(VoiceCmd.applyLlmNames(store, asked, [{ heard: '킥볼체인지', name: 'Kick Ball Change', sure: true }]), NONE);
});

test('applyLlmNames: 모르겠다는 답과 사람이 고친 블록은 그대로 둔다', () => {
  const store = voiceStore();
  const ids = counterEnv();
  CaptureCmd.captureToggle(store, { sec: 0 }, { ids });
  VoiceCmd.hearUtterance(store, { text: '뭔지모를말', atSec: 1 });
  const placed = CaptureCmd.captureToggle(store, { sec: 4 }, { ids });
  const asked = [{ groupId: placed.voiceGroupId, heard: '뭔지모를말' }];

  // ⚠ `sure: false` 는 버린다 — 모르겠다고 한 것을 억지로 붙이면 들은 대로가 더 낫다.
  assert.equal(VoiceCmd.applyLlmNames(store, asked, [{ heard: '뭔지모를말', name: 'Charleston', sure: false }]), NONE);
  assert.equal(store.board(BOARD_MAIN).placements[0].name, '뭔지모를말');

  // ⚠ 사람이 먼저 고쳐 놓았으면 1초 뒤에 기계가 덮지 않는다. 덮으면 그건 고장이다.
  const gid = placed.voiceGroupId;
  store.setBoard(BOARD_MAIN, {
    placements: store.board(BOARD_MAIN).placements.map(p => (p.groupId === gid ? { ...p, name: '내가 고친 이름' } : p))
  });
  assert.equal(VoiceCmd.applyLlmNames(store, asked, [{ heard: '뭔지모를말', name: 'Charleston', sure: true }]), NONE);
  assert.equal(store.board(BOARD_MAIN).placements[0].name, '내가 고친 이름');
});

test('hearForTray: 정리함이 열려 있고 받아 적는 중이 아니면 들은 말이 고른 ? 에 붙는다', () => {
  const store = voiceStore();
  const ids = counterEnv();
  // 받아 적기로 ? 셋을 쌓는다 — 0~4초 · 4~8초 · 8~10초(120bpm 이라 앞 둘은 같은 모양의 한 마디, 셋째는 4카운트)
  CaptureCmd.captureToggle(store, { sec: 0 }, { ids });
  CaptureCmd.captureToggle(store, { sec: 4 }, { ids });
  CaptureCmd.captureToggle(store, { sec: 8 }, { ids });
  CaptureCmd.captureToggle(store, { sec: 10 }, { ids });

  // ① 받아 적는 중이면 물러선다 — 들은 말은 열린 구간(hearUtterance)만 받는다
  const [g1, g2, g3] = [...new Set(store.board(BOARD_MAIN).placements.map(p => p.groupId))];
  assert.equal(VoiceCmd.hearForTray(store, { text: '찰스턴', groupId: g3 }), NONE, '받아 적는 중이면 NONE');
  assert.ok(store.board(BOARD_MAIN).placements.every(p => p.pending), '아무것도 붙지 않았다');
  CaptureCmd.stopCapture(store);

  // ② 분명히 맞는 말 — 정식 이름과 그 동작의 갈래로 붙고, LLM 은 부르지 않는다
  const cat = store.get().library.find(m => m.name === '찰스턴').category;
  const sure = VoiceCmd.hearForTray(store, { text: '어 찰스톤', groupId: g3 });
  assert.equal(sure.name, '찰스턴');
  assert.equal(sure.needsLlm, false);
  assert.equal(sure.groupId, g3);
  assert.ok(store.board(BOARD_MAIN).placements.filter(p => p.groupId === g3).every(p => p.name === '찰스턴' && p.category === cat && !p.pending));

  // ③ 헷갈리는 말 — 들은 대로 붙이고 needsLlm 으로 알린다. 같은 모양의 ? 무리(g1 · g2)에 함께 붙는다
  const unsure = VoiceCmd.hearForTray(store, { text: '킥볼체인지', groupId: g1 });
  assert.equal(unsure.needsLlm, true);
  assert.equal(unsure.heard, '킥볼체인지');
  assert.equal(unsure.groupId, g1);
  assert.deepEqual(unsure.groupIds, [g1, g2], '무리에도 붙인 그룹을 모두 돌려준다 — LLM 줄은 그룹마다');
  assert.ok(store.board(BOARD_MAIN).placements.filter(p => p.groupId !== g3).every(p => p.name === '킥볼체인지' && !p.pending));
  assert.equal(store.get().library.some(m => m.name === '킥볼체인지'), false, '들은 대로의 이름은 동작 목록에 넣지 않는다');

  // ④ 이미 이름이 있는 블록 · 없는 그룹 · 빈 말은 아무 일도 없다
  assert.equal(VoiceCmd.hearForTray(store, { text: '찰스턴', groupId: g1 }), NONE, '이름 있는 블록은 덮지 않는다');
  assert.equal(VoiceCmd.hearForTray(store, { text: '찰스턴', groupId: '없음' }), NONE);
  assert.equal(VoiceCmd.hearForTray(store, { text: '  ', groupId: g1 }), NONE);
});

test('받아 적기를 끝내면 들어 둔 이름은 비우고 LLM 줄은 남긴다', () => {
  const store = voiceStore();
  const ids = counterEnv();
  CaptureCmd.captureToggle(store, { sec: 0 }, { ids });
  VoiceCmd.hearUtterance(store, { text: '킥볼체인지', atSec: 1 });
  const placed = CaptureCmd.captureToggle(store, { sec: 4 }, { ids });
  VoiceCmd.queueForLlm(store, { groupId: placed.voiceGroupId, heard: '킥볼체인지' });
  VoiceCmd.hearUtterance(store, { text: '수지큐', atSec: 5 });

  CaptureCmd.stopCapture(store);
  assert.equal(VoiceCmd.heardName(store), null, '열려 있던 구간은 버려지므로 그 이름도 갈 곳이 없다');
  assert.equal(VoiceCmd.llmQueue(store).length, 1, '이미 놓인 블록의 것은 아직 고쳐 끼울 곳이 있다');
});

// ─────────────────────────────────────────────────────────────────────────────
// 묶인 파일 — 자동 담기가 이름을 따라간다 (2026-09-22)
//
// 그전까지는 무슨 일을 하든 `_작업중` 한 칸이었다. 실측으로 이름 붙은 안무(배치 57개)가 저장본
// 없이 그 한 칸에만 살아 있었고, 사용자는 자동 담기를 보고 「저장됐다」고 여겼다. 이제 한 번
// 저장하거나 폴더에서 열면 그 파일에 **묶이고** 그 뒤의 담기는 그 파일로 간다.
// ─────────────────────────────────────────────────────────────────────────────

test('draftStore: 묶이면 그 이름의 파일에 담고, 묶이기 전에는 임시 칸에 담는다', async () => {
  const storage = fakeStorage();
  const srv = fakeServer();
  const store = createDraftStore({ getServer: () => srv, storage });

  // ① 묶이기 전 — `_작업중`
  assert.equal(store.bound(), '');
  assert.equal(store.target(), DRAFT_NAME);
  await store.save({ n: 1 });
  assert.deepEqual(srv.box.calls.at(-1), ['save', DRAFT_NAME, 'auto'], '자동 담기는 auto 를 실어 보낸다');

  // ② 저장했다 — 묶인다
  store.bind('해피핏 공연 루틴');
  assert.equal(store.bound(), '해피핏 공연 루틴');
  assert.equal(store.target(), '해피핏 공연 루틴');
  assert.equal(storage.getItem(BOUND_KEY), '해피핏 공연 루틴');
  await store.save({ n: 2 });
  assert.deepEqual(srv.box.calls.at(-1), ['save', '해피핏 공연 루틴', 'auto']);

  // ③ 읽기도 묶인 파일에서. `_작업중` 에 남아 있는 옛것을 보지 않는다.
  assert.deepEqual(await store.load(), { n: 2 });

  // ④ 묶임을 풀면 임시 칸으로 돌아간다(전체 초기화가 이 길이다).
  store.unbind();
  assert.equal(store.target(), DRAFT_NAME);
  assert.deepEqual(await store.load(), { n: 1 }, '임시 칸의 것이 그대로 있다');
});

test('draftStore: 묶인 파일이 없어져도 임시 칸으로 떨어지지 않는다 — 다른 문서가 열리면 안 된다', async () => {
  const storage = fakeStorage();
  const srv = fakeServer();
  const store = createDraftStore({ getServer: () => srv, storage });
  await store.save({ 임시: true });                       // `_작업중` 에 남는다
  store.bind('지워진 안무');
  // 묶인 파일은 서버에 없다(휴지통으로 갔거나 폴더를 바꿨다).
  // ⚠ 여기서 `_작업중` 을 대신 되살리면 **다른 문서**가 열린다. 브라우저 칸은 같은 문서의 사본이라 폴백으로 맞다.
  assert.equal(await store.load(), null, '서버의 임시 칸을 대신 읽으면 안 된다');
  await store.save({ 이어서: true });                     // 브라우저에도 사본이 생긴다
  assert.deepEqual(await store.load(), { 이어서: true }, '브라우저 사본은 폴백으로 맞다');
});

test('draftStore: 묶임은 이름이 비거나 임시 칸과 같으면 걸리지 않고, clear 는 파일을 지우지 않는다', async () => {
  const storage = fakeStorage();
  const srv = fakeServer();
  const store = createDraftStore({ getServer: () => srv, storage });
  store.bind('   ');
  assert.equal(store.bound(), '', '빈 이름에 묶지 않는다');
  store.bind(DRAFT_NAME);
  assert.equal(store.bound(), '', '임시 칸 이름 자체에는 묶지 않는다');

  store.bind('공연본');
  await store.save({ a: 1 });
  await store.clear();
  assert.equal(store.bound(), '', 'clear 는 묶임을 푼다');
  // ⚠ 묶여 있던 **파일은 지우지 않는다** — 그것은 사용자가 이름을 붙인 안무표다.
  assert.ok(!srv.box.calls.some(c => c[0] === 'remove' && c[1] === '공연본'), '이름 붙은 파일을 지웠다');
  assert.deepEqual(srv.box.calls.filter(c => c[0] === 'remove').at(-1), ['remove', DRAFT_NAME]);
  assert.deepEqual(await new Promise(r => r(srv.read('공연본'))), { a: 1 }, '파일이 그대로 있어야 한다');
});

test('draftStore: 저장소를 못 쓰면 묶지 못하고 언제나 임시 칸이다', async () => {
  const srv = fakeServer();
  const store = createDraftStore({ getServer: () => srv, storage: null });
  store.bind('아무 이름');
  assert.equal(store.bound(), '');
  assert.equal(store.target(), DRAFT_NAME, '사파리 프라이빗에서도 담기 자체는 돌아야 한다');
  assert.equal(await store.save({ a: 1 }), true);
});

// ── 미래 스키마 거절 (2026-09-22) ───────────────────────────────────────────────
//
// 도메인은 처음부터 "미래 스키마는 거부한다"(migrations.js 원칙 3)고 적어 두었는데 유스케이스가
// 날값을 통과시켜 문이 열려 있었다. 폰의 캐시된 옛 앱이 PC 가 쓴 새 파일을 열어 담는 순간 새
// 필드가 조용히 사라지는 순서가 실제로 가능하다 — 같은 서버를 둘이 보는 설계이기 때문이다.

/** projectCommands 가 실제로 부르는 것만 채운 deps(위 draftSnapshot 시험과 같은 모양). */
function futureDeps(store) {
  return {
    store,
    env: { nowIso: () => '2026-09-22T00:00:00.000Z', uid: counterEnv().uid },
    dialogs: { alert() {}, confirm: () => true },
    files: { downloadJson() {} },
    storage: { save() {}, load: () => null, saveRecents() {}, saveRoutineFavorites() {}, saveLinks() {} },
    commitHistory() {}
  };
}

test('미래 스키마 파일은 열지 않고 왜인지 말한다', () => {
  const store = createStore({ ids: counterEnv() });
  const deps = futureDeps(store);
  const future = { version: SCHEMA_VERSION + 1, fileName: '내일의 안무', doc: { placements: [] }, placements: [] };

  for (const run of [ProjectCmd.loadProjectFromRecent, ProjectCmd.mergeProjectFromRecent]) {
    const dirty = run(deps, future);
    assert.equal(dirty.notify.kind, 'block', '못 여는 파일은 막는 급이다(RM-04)');
    assert.match(dirty.notify.message, /더 새 판/, run.name);
    assert.equal(dirty.boards, undefined, `${run.name}: 열지 않아야 한다`);
  }
  const fromFile = ProjectCmd.loadProjectFromFile(deps, { data: future, fileName: '내일의 안무.json' });
  assert.match(fromFile.notify.message, /더 새 판/);
  assert.equal(store.get().recents.projects.length, 0, '거절한 파일을 최근 목록에 넣지 않는다');
  assert.match(ProjectCmd.mergeProjectFromFile(deps, { data: future, fileName: 'x.json' }).notify.message, /더 새 판/);
});

test('미래 스키마 작업 문서는 되살리지 않고 담기를 막으라고 알린다', () => {
  const store = createStore({ ids: counterEnv() });
  const deps = futureDeps(store);
  const future = { version: SCHEMA_VERSION + 1, placements: [], doc: { placements: [] } };
  const dirty = ProjectCmd.restoreDraft(deps, future);
  // ⚠ 이 `blocked` 하나가 손실 경로를 막는다 — app/main 이 이것을 보고 담기를 켜지 않는다.
  assert.equal(dirty.blocked, true);
  assert.match(dirty.notify.message, /더 새 판/);
  assert.equal(store.board(BOARD_MAIN).placements.length, 0);

  // 읽을 수 있는 것은 그대로 되살린다(관용은 남긴다).
  const ok = ProjectCmd.restoreDraft(deps, { version: 1, placements: [], rows: 4, cols: 8, moveLibrary: [], categories: {} });
  assert.ok(!ok.blocked);
});

// ─────────────────────────────────────────────────────────────────────────────
// 더 새 것을 덮지 않는다 (2026-09-22)
//
// 묶인 파일은 두 탭·두 기기가 동시에 볼 수 있다(그러라고 만든 설계다). 그때 담기가 1.2초마다
// 서로를 덮으면 둘 다 조용히 일을 잃는다. 읽거나 쓸 때마다 그 판의 표식을 들고 있다가 다음
// 쓰기에 같이 보내고, 지금 파일이 그것과 다르면 서버가 거절한다.
// ─────────────────────────────────────────────────────────────────────────────

test('projectServer: 아는 판을 함께 보내고, 409 는 「다른 곳에서 바뀜」으로 읽는다', async () => {
  // 읽으면 그 판의 표식이 헤더로 온다.
  const r = fakeFetch(okJson({ version: 1 }, { 'X-Choreo-Mtime-Ns': '111' }));
  const api = createProjectServer({ fetchImpl: r });
  assert.deepEqual(await api.readWithMeta('공연'), { data: { version: 1 }, mtimeNs: '111' });
  assert.deepEqual(await api.read('공연'), { version: 1 }, 'read 는 예전처럼 내용만 돌려준다');

  // 쓸 때 그 표식을 되돌려준다.
  const w = fakeFetch(okJson({ ok: true, name: '공연.json', size: 9, dir: '/p', mtimeNs: 222 }));
  const api2 = createProjectServer({ fetchImpl: w });
  const saved = await api2.save('공연', { a: 1 }, { auto: true, ifMtimeNs: '111' });
  assert.deepEqual(saved, { name: '공연.json', size: 9, dir: '/p', mtimeNs: '222' });
  assert.match(w.calls[0].url, /&auto=1&ifMtimeNs=111$/, w.calls[0].url);

  // 표식이 없으면 조건 없이 쓴다(사람이 누른 저장·처음 만드는 파일).
  const w2 = fakeFetch(okJson({ ok: true, name: 'x.json', size: 1, dir: '/p' }));
  await createProjectServer({ fetchImpl: w2 }).save('x', {});
  assert.ok(!w2.calls[0].url.includes('ifMtimeNs'), '조건을 안 걸어야 할 자리에 걸었다');

  // 409 는 null 이 아니라 **충돌**이다 — 「서버 없음」과 구별돼야 화면이 다른 말을 할 수 있다.
  const c = fakeFetch(conflictJson(333));
  const hit = await createProjectServer({ fetchImpl: c }).save('공연', {}, { ifMtimeNs: '111' });
  assert.deepEqual(hit, { conflict: true, mtimeNs: '333' });
  assert.equal(await createProjectServer({ fetchImpl: null }).save('공연', {}), null, '서버가 없으면 null 이다');
});

test('draftStore: 다른 곳에서 바뀌면 담기를 멈추고 알린다 — 내 판본은 브라우저에 남는다', async () => {
  const storage = fakeStorage();
  const hits = [];
  let conflictNext = false;
  const srv = {
    files: new Map([['공연본', { n: 1 }]]),
    ns: '111',
    async readWithMeta(name) { return this.files.has(name) ? { data: this.files.get(name), mtimeNs: this.ns } : null; },
    async read(name) { return this.files.get(name) ?? null; },
    async save(name, payload, opts) {
      hits.push(opts.ifMtimeNs);
      if (conflictNext) return { conflict: true, mtimeNs: '999' };
      this.files.set(name, payload);
      this.ns = String(Number(this.ns) + 1);
      return { name, mtimeNs: this.ns };
    },
    async remove() { return true; }
  };
  const told = [];
  const store = createDraftStore({ getServer: () => srv, storage, onConflict: (i) => told.push(i.name) });
  store.bind('공연본');

  // 읽으면서 그 판의 표식을 받아 둔다.
  assert.deepEqual(await store.load(), { n: 1 });
  await store.save({ n: 2 });
  assert.equal(hits.at(-1), '111', '읽은 판의 표식을 그대로 되돌려줘야 한다');
  await store.save({ n: 3 });
  assert.equal(hits.at(-1), '112', '쓴 뒤에는 새 표식으로 갱신돼야 한다');
  assert.equal(store.stopped(), false);

  // 다른 곳에서 바뀌었다.
  conflictNext = true;
  await store.save({ n: 4 });
  assert.equal(store.stopped(), true, '덮어쓰지 않고 멈춰야 한다');
  assert.deepEqual(told, ['공연본'], '화면이 말할 수 있게 알려야 한다');
  // ⚠ 내 판본은 브라우저 칸에 떨어져 있다 — 멈춘다고 그날의 일을 버리지 않는다.
  assert.deepEqual(JSON.parse(storage.getItem(DRAFT_KEY)), { n: 4 });

  // 한 번 멈추면 **다시 서버를 건드리지 않는다** — 조용한 재시도는 결국 덮어쓰기가 된다.
  const before = hits.length;
  conflictNext = false;
  await store.save({ n: 5 });
  assert.equal(hits.length, before, '멈춘 뒤에도 서버에 썼다');
  assert.deepEqual(srv.files.get('공연본'), { n: 3 }, '남의 판을 덮었다');
});

test('draftStore: 쓰기를 한 줄로 세운다 — 자기 자신과 충돌하지 않는다', async () => {
  const storage = fakeStorage();
  const seen = [];
  let ns = 10;
  let release;
  const gate = new Promise((r) => { release = r; });
  const srv = {
    async readWithMeta() { return null; },
    async read() { return null; },
    async save(name, payload, opts) {
      seen.push(opts.ifMtimeNs);
      if (seen.length === 1) await gate;          // 첫 쓰기를 붙잡아 둔다
      ns += 1;
      return { name, mtimeNs: String(ns) };
    },
    async remove() { return true; }
  };
  const store = createDraftStore({ getServer: () => srv, storage, onConflict: () => { throw new Error('충돌하면 안 된다'); } });
  const a = store.save({ n: 1 });
  const b = store.save({ n: 2 });                  // 앞의 것이 아직 안 끝났다
  // ⚠ 쓰기는 꼬리에 이어 붙으므로 한 틱 뒤에야 첫 것이 서버에 닿는다.
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(seen.length, 1, '두 번째가 앞의 것을 기다리지 않고 나갔다');
  release();
  await Promise.all([a, b]);
  assert.deepEqual(seen, [null, '11'], '두 번째는 첫 응답의 표식을 들고 나가야 한다');
});

// ─────────────────────────────────────────────────────────────────────────────
// 지난 판 되살리기(RM-25, 2026-11-02) — 되살리면 파일의 표식이 바뀐다. 어댑터는 그 표식을 버리지 않고,
// 자동 담기는 그것을 「아는 판」으로 받아들이며, 되살리는 동안 나가 있던 · 기다리던 담기는 끼어들지 못한다.
// ─────────────────────────────────────────────────────────────────────────────

test('projectServer: 되살리기는 서버 응답의 mtimeNs·size 를 버리지 않고 돌려주고, 이력 목록은 kind 를 그대로 싣는다', async () => {
  const f = fakeFetch(okJson({ ok: true, name: '공연.json', size: 777, mtime: 1, mtimeNs: '1700000000000000123', dir: '/p' }));
  const api = createProjectServer({ fetchImpl: f });
  assert.deepEqual(await api.restore('공연.20261102-120000.json', 'history'),
    { name: '공연.json', size: 777, mtimeNs: '1700000000000000123' });
  assert.equal(f.calls[0].method, 'POST');
  assert.deepEqual(JSON.parse(f.calls[0].body), { file: '공연.20261102-120000.json', from: 'history' });
  // ⚠ 표식은 글자 그대로다 — 숫자로 바꾸면 끝자리가 깎인다(D-15).
  assert.equal(typeof (await api.restore('x.json', 'history')).mtimeNs, 'string');

  const h = fakeFetch(okJson({ ok: true, items: [
    { file: '공연.20261102-120000.auto.json', name: '공연', stamp: '20261102-120000', kind: 'auto', size: 10, mtime: 2 },
    { file: '공연.20261101-090000.json', name: '공연', stamp: '20261101-090000', kind: 'manual', size: 9, mtime: 1 }
  ] }));
  const items = await createProjectServer({ fetchImpl: h }).history('공연');
  assert.deepEqual(items.map((it) => it.kind), ['auto', 'manual']);
  assert.match(h.calls[0].url, /\/api\/projects\/\.history\?name=%EA%B3%B5%EC%97%B0$/);
  assert.equal(await createProjectServer({ fetchImpl: null }).restore('x.json', 'history'), null, '서버가 없으면 null 이다');
});

test('draftStore: 되살리는 동안 나가 있던 담기와 기다리던 담기가 되살린 판을 옛 화면으로 덮지 않는다 — 그 뒤 담기는 새 판의 표식으로 409 없이 이어진다', async () => {
  const storage = fakeStorage();
  // 가짜 서버 — 파일 하나, 판의 표식은 쓸 때마다 1 씩 는다. ifMtimeNs 가 지금 표식과 다르면 409.
  const srv = {
    file: { n: 0 }, ns: 100, calls: [],
    async readWithMeta() { return { data: this.file, mtimeNs: String(this.ns) }; },
    async read() { return this.file; },
    async save(name, payload, opts) {
      this.calls.push({ payload, ifMtimeNs: opts.ifMtimeNs });
      if (this.calls.length === 1) await gate;          // 첫 담기(옛 화면)를 붙잡아 둔다 — 「나가 있던 담기」
      if (opts.ifMtimeNs && String(opts.ifMtimeNs) !== String(this.ns)) return { conflict: true, mtimeNs: String(this.ns) };
      this.file = payload; this.ns += 1;
      return { name, mtimeNs: String(this.ns) };
    },
    async remove() { return true; }
  };
  let release;
  const gate = new Promise((r) => { release = r; });
  const conflicts = [];
  const store = createDraftStore({ getServer: () => srv, storage, onConflict: (i) => conflicts.push(i.name) });
  store.bind('공연');
  await store.load();                                   // 표식 100 을 안다

  // 가짜 타이머 — 기다리던 담기(옛 화면 payload 하나)를 걸어 둔다.
  const timers = new Map(); let nextId = 1;
  const saver = debounceSave((p) => store.save(p), {
    waitMs: 1200,
    setTimer: (fn, ms) => { const id = nextId++; timers.set(id, fn); return id; },
    clearTimer: (id) => { timers.delete(id); }
  });
  const inFlight = store.save({ n: 1, screen: 'old' });   // 나가 있던 담기(gate 에 붙잡힘)
  saver.schedule(() => ({ n: 2, screen: 'old' }));         // 기다리던 담기
  assert.equal(timers.size, 1);

  // ── 되살리기 흐름(main.restoreFromHistory 와 같은 차례) ──
  saver.cancel();                                          // ① 기다리던 담기를 버린다
  assert.equal(timers.size, 0);
  const settled = store.settled();                         // ② 나가 있던 담기가 끝나기를 기다린다
  release();
  await settled;
  await inFlight;
  assert.deepEqual(srv.file, { n: 1, screen: 'old' }, '나가 있던 담기는 되살리기 **앞에** 끝나야 한다');
  srv.file = { n: 9, screen: 'restored' }; srv.ns = 500;   // ③ 서버가 되살렸다(표식이 바뀐다)
  const got = await srv.readWithMeta('공연');               // ④ 다시 읽는다
  store.adopt('공연', got.mtimeNs);                         // ⑦ 새 표식을 받아들인다

  // 버렸던 타이머를 돌려도(남아 있었다면) 아무것도 담지 않는다.
  for (const fn of [...timers.values()]) fn();
  await store.settled();
  assert.deepEqual(srv.file, { n: 9, screen: 'restored' }, '기다리던 담기가 되살린 판을 옛 화면으로 덮었다');
  assert.equal(srv.calls.length, 1, '옛 payload 를 실은 담기가 새 표식을 달고 서버에 닿았다');

  // 이어서 다시 연 화면 내용으로 담으면 되살린 판의 표식을 싣고 409 없이 이어진다.
  assert.equal(await store.save({ n: 10, screen: 'restored+edit' }), true);
  assert.equal(srv.calls.at(-1).ifMtimeNs, '500', '되살린 판의 mtimeNs 를 ifMtimeNs 로 실어야 한다');
  assert.equal(store.stopped(), false);
  assert.deepEqual(conflicts, [], 'onConflict 가 불리면 안 된다');
  assert.deepEqual(srv.file, { n: 10, screen: 'restored+edit' });
  assert.equal(store.bound(), '공연', 'adopt 는 bind 도 한다');

  // 충돌로 멈춰 있었어도 되살린 판은 내가 고른 새 판이다 — adopt 가 멈춤을 푼다.
  srv.ns = 999;                                           // 다른 곳에서 바뀐 것처럼
  await store.save({ n: 11 });
  assert.equal(store.stopped(), true);
  store.adopt('공연', '999');
  assert.equal(store.stopped(), false);
  assert.equal(await store.save({ n: 12 }), true);
  assert.deepEqual(srv.file, { n: 12 });
});
