// src/usecases/boardCommands.js — 보드 전이 + 보드 크기 + 선택 (usecases 계층)
//
// 원본 index.html 의 drop/dblclick/더블탭/마우스업/터치엔드 확정 핸들러 본문(2419-2432 · 2467-2474 ·
// 2533-2549 · 2667-2683 · 2705-2712), applyBoardSizeFromInput(2952-2962), applyReBoardSizeFromInput
// (4862-4877), finalizeResize(3828-3834), clearBoard(4481-4492), reClearBtn(4830-4835),
// 선택 토글(2453-2465), clearSelection(4531-4539), 빠른 배치 토글 2벌(1679-1694 · 4838-4849),
// defaultCount 핸들러(2371-2378)에서 **상태 전이 부분만** 옮겼다.
// DOM 조회도 렌더 호출도 한 줄 없다 — 무엇을 다시 그릴지는 Dirty 로 돌려준다.

import * as boardOps from '../domain/boardOps.js';
import { allGroupIds, cellAfter, clipOf, pastePlan, planNudge } from '../domain/keyboardEdit.js';
import { groupsInRect, presentAnchor, presentOnly, selectionAfterClick } from '../domain/selection.js';
import { clamp, clampToGrid, totalCellsFrom } from '../domain/grid.js';
import { affectedRowsByGroup, getGroup, groupCount, nameGroup, shiftAllPlacements } from '../domain/placements.js';
import { boundaryCount, isTempoUsable } from '../domain/tempo.js';
import { linearOf } from '../domain/grid.js';
import { BOARD_MAIN, BOARD_ROUTINE, NONE, boardOf, mergeDirty, notice } from './store.js';
import { clearLinks } from './linkCommands.js';
import { clearMedia, mediaState } from './videoCommands.js';
import { clipParts, shiftPartsForDelete, shiftPartsForDuplicate, shiftPartsForInsert } from '../domain/parts.js';

// ─────────────────────────────────────────────────────────────────────────────
// 공통 규약
//
// 시그니처는 전부 (store, args, deps) => Dirty 다.
//   store : usecases/store.js 의 createStore(...) 결과
//   args  : { boardId, ... }  — boardId 는 'main' | 'routine'
//   deps  : 주입 포트. 필요한 커맨드만 받는다.
//             ids             : uid 생성기 ( ()=>string 또는 {uid} ) — 배치를 새로 만드는 5개 커맨드
//             unmarkDragging  : () => void — ui/overlays 의 unmarkDraggingGroups(원본 3665, moveGroupTo 전용)
//             saveLinks       : (links) => void — 원본 saveLinks(5100-5106) 전체 (clearBoard 전용)
//             closeQuickPicker: () => void — 원본 closeQuickPicker/closeReQuickPicker (빠른배치 끌 때)
//
// ⚠ **히스토리는 여기서 커밋하지 않는다.** 원본에서 saveHistory()/saveHistoryRe() 는 전이 함수 바깥
//   (drop 핸들러 2421·2428·2431, dblclick 2473, clearBoard 4491, applyBoardSizeFromInput 2961 …)에
//   있었고, 새 구조에서도 호출부가 historyCommands.commit(hist, boardId) 를 부른 뒤 두 Dirty 를
//   mergeDirty 로 합친다. 커맨드가 히스토리를 알면 usecases 끼리 얽혀 골든 재생이 어려워진다.
//
// ⚠ renderRows 3상태 그대로 옮긴다(STAGE1 계약): number[] → 그대로, 'all' → 'all',
//   **null → boards 항목 자체를 만들지 않는다(NONE)**. changedRows 는 렌더에 쓰지 않는다.
// ─────────────────────────────────────────────────────────────────────────────

/** boardOps 결과를 store 에 적용하고 boards Dirty 로 바꾼다. renderRows===null 이면 무동작. */
function applyBoardResult(store, boardId, result) {
  if (result.renderRows === null) return null;              // 조기 반환 — 원본은 렌더도 부르지 않았다
  store.setBoard(boardId, { placements: result.placements });
  return { boards: { [boardId]: { rows: result.renderRows } } };
}

// ─────────────────────────────────────────────────────────────────────────────
// 배치 전이 6개
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 팔레트 동작 하나를 놓는다. placeMove(3578-3605) 호출부 전부(drop 2420 · 그리기 확정 2677·2710 ·
 * 퀵피커 1901·1910·1933·4947·4948·4961 · 빠른 동작 생성 2238)의 상태 전이부.
 *
 * ⚠ 동작 조회는 여기가 한다(원본 3579 의 state.moveLibrary.find). 못 찾으면 null 을 그대로 넘겨
 *   boardOps.place 가 원본과 같은 무동작(renderRows:null)을 내게 한다 — 호출 자체를 건너뛰지 않는다.
 * ⚠ 라이브러리는 루틴 보드에서도 **메인의 것 하나**다(원본 reCtx 경로도 state.moveLibrary 를 본다).
 *
 * @param {object} store
 * @param {{ boardId:'main'|'routine', moveId:string, startRow:number, startIndex:number, totalCount:number }} args
 * @param {{ ids:(()=>string)|{uid:()=>string} }} deps
 * @returns {object} Dirty
 */
export function placeMoveAt(store, args, deps = {}) {
  const { boardId, moveId, startRow, startIndex, totalCount } = args;
  const state = store.get();
  const move = state.library.find(m => m.id === moveId) || null;   // 3579
  const result = boardOps.place(
    boardOf(state, boardId),
    { move, startRow, startIndex, totalCount },
    deps.ids
  );
  return applyBoardResult(store, boardId, result) || NONE;
}

/**
 * 동작 목록을 거치지 않고 블록 하나를 놓는다(2026-09-12, 받아 적기). 원본에 대응물이 없다.
 *
 * placeMoveAt 과 유일하게 다른 점은 **무엇을 놓을지가 id 가 아니라 값으로 들어온다**는 것이다.
 * 그래서 이름이 없어도 놓을 수 있고(`pending: true`), 그것이 "이름을 먼저 정해야 한다"는 순서를 푸는
 * 지점이다 — docs/EDITING_FLOWS.md 의 막히는 곳 ②.
 *
 * ⚠ 이름을 준 경우에도 동작 목록에 **등록하지 않는다.** 등록은 사람이 이름을 확정하는 순간의 일이고
 *   (2단계), 여기서 슬쩍 등록하면 받아 적는 동안 목록이 오타로 채워진다.
 * ⚠ 카테고리가 없거나 모르는 값이면 첫 카테고리로 떨어뜨린다 — normalizePlacements 와 같은 규칙이다.
 *
 * @param {object} store
 * @param {{ boardId?:'main'|'routine', name?:string, category?:string,
 *           startRow:number, startIndex:number, totalCount:number }} args
 * @param {{ ids:(()=>string)|{uid:()=>string} }} deps
 * @returns {object} Dirty
 */
export function placeBlockAt(store, args, deps = {}) {
  const { boardId = BOARD_MAIN, startRow, startIndex, totalCount } = args;
  const state = store.get();
  const name = String(args.name == null ? '' : args.name).trim();
  const category = state.categories[args.category] ? args.category : Object.keys(state.categories)[0];
  const result = boardOps.place(
    boardOf(state, boardId),
    { move: { name, category, pending: !name }, startRow, startIndex, totalCount },
    deps.ids
  );
  return applyBoardResult(store, boardId, result) || NONE;
}

/**
 * 루틴 블록 하나를 보드에 놓는다. placeRoutineOnBoard(3607-3634) — 원본 호출부는 drop 하나(2430)뿐이고
 * 거기서 `ctx === mainCtx` 를 확인한다. 그 판정은 input/boardInput 이 BOARD_POLICY.allowsRoutineBlocks
 * 로 하고, 여기서는 다시 막지 않는다(이중 판정이 되면 원본과 분기 지점이 달라진다).
 *
 * @param {{ boardId?:'main'|'routine', routineId:string, startRow:number, startIndex:number }} args
 * @param {{ ids:(()=>string)|{uid:()=>string} }} deps
 * @returns {object} Dirty
 */
export function placeRoutineAt(store, args, deps = {}) {
  const { boardId = BOARD_MAIN, routineId, startRow, startIndex } = args;
  const state = store.get();
  const routine = state.routines.find(r => r.id === routineId) || null;  // 3608
  const result = boardOps.placeRoutineBlock(
    boardOf(state, boardId),
    { routine, startRow, startIndex },
    deps.ids
  );
  return applyBoardResult(store, boardId, result) || NONE;
}

/**
 * 그룹을 옮긴다. movePlacementGroup(3636-3671).
 *
 * ⚠ 원본 3665 는 repack **뒤**·renderRows **앞**에 unmarkDraggingGroups(ctx) 를 부른다. DOM 조작이라
 *   도메인에서 뺐고 여기서도 직접 하지 않는다 — 주입된 deps.unmarkDragging 을 store 갱신 직후에
 *   호출해 그 순서를 정확히 재현한다(Dirty 적용은 이 함수가 반환한 뒤이므로 렌더는 그 다음이다).
 *
 * @param {{ boardId:'main'|'routine', groupId:string, targetRow:number, targetStartIndex:number }} args
 * @param {{ ids:(()=>string)|{uid:()=>string}, unmarkDragging?:()=>void }} deps
 * @returns {object} Dirty
 */
export function moveGroupTo(store, args, deps = {}) {
  const { boardId, groupId, targetRow, targetStartIndex } = args;
  const result = boardOps.moveGroup(
    boardOf(store.get(), boardId),
    { groupId, targetRow, targetStartIndex },
    deps.ids
  );
  const dirty = applyBoardResult(store, boardId, result);
  if (!dirty) return NONE;
  if (typeof deps.unmarkDragging === 'function') deps.unmarkDragging();  // 3665
  return dirty;
}

/**
 * 그룹을 복사한다. copyPlacementGroup(3673-3704).
 * ⚠ 이동과 달리 unmarkDraggingGroups 가 없다. 붙여 넣은 행을 다시 채우는 것(repack)은 2026-09-29 부터 COPY_POLICY 가 한다(RM-02).
 *
 * @param {{ boardId:'main'|'routine', groupId:string, targetRow:number, targetStartIndex:number }} args
 * @param {{ ids:(()=>string)|{uid:()=>string} }} deps
 * @returns {object} Dirty
 */
export function copyGroupTo(store, args, deps = {}) {
  const { boardId, groupId, targetRow, targetStartIndex } = args;
  const result = boardOps.copyGroup(
    boardOf(store.get(), boardId),
    { groupId, targetRow, targetStartIndex },
    deps.ids
  );
  return applyBoardResult(store, boardId, result) || NONE;
}

/**
 * 그룹 하나를 **바로 뒤 칸에** 복사한다 — 블록 동작 팝업의 「⧉ 뒤에 복사」(RM-11). 손가락에는 Alt+끌기가 없어
 * 같은 커맨드(copyGroupTo — RM-02 가 층 정리까지 맡긴 복사)를 놓을 자리만 정해 부른다. 자리는 붙여넣기와 같은
 * 규칙(domain/keyboardEdit.cellAfter — 그 블록이 끝난 다음 칸)이다. 고른 것과 담아 둔 것은 건드리지 않는다.
 * @param {object} store
 * @param {{ boardId:'main'|'routine', groupId:string }} args
 * @param {{ ids:(()=>string)|{uid:()=>string} }} deps
 * @returns {object} Dirty — 표 끝이라 못 놓으면 상태줄 알림만
 */
// @complexity time=O(p) space=O(p) cc=2
export function copyGroupAfter(store, args, deps = {}) {
  const { boardId, groupId } = args;
  const at = cellAfter(boardOf(store.get(), boardId), [groupId]);
  if (!at) return { notify: notice('status', '표 끝이라 복사하지 않았습니다.') };
  return copyGroupTo(store, { boardId, groupId, targetRow: at.row, targetStartIndex: at.startIndex }, deps);
}

/**
 * 리사이즈를 확정한다. finalizeResize(3828-3834) + rebuildGroup(3706-3726).
 *
 * ⚠ 카운트 결정(제스처 → 숫자)은 domain/gestureMath.resolveResizeCount 가 하고 input 이 부른다.
 *   여기서는 원본 3832 와 같은 **호출부 클램프**만 한다 — boardOps.resizeGroup 은 RESIZE_POLICY.clamp
 *   가 false 라 스스로 자르지 않는다.
 * ⚠ 원본 3832 의 `r.previewCount || r.originalCount` 폴백을 newCount 가 falsy 일 때로 재현한다.
 *   originalCount 는 startResize(3736)가 잰 groupCount 와 같다(리사이즈는 그룹을 옮기지 않는다).
 * ⚠ 클램프 기준점 (originRow, originStartIndex) 는 startResize(3735)가 getGroup(groupId)[0] 에서
 *   가져온 값이므로 지금 그룹의 첫 세그먼트와 같다.
 *
 * @param {{ boardId:'main'|'routine', groupId:string, newCount:number }} args
 * @param {{ ids:(()=>string)|{uid:()=>string} }} deps
 * @returns {object} Dirty
 */
export function resizeGroupTo(store, args, deps = {}) {
  const { boardId, groupId, newCount } = args;
  const board = boardOf(store.get(), boardId);
  const first = getGroup(board.placements, groupId)[0];
  if (!first) return NONE;                                              // rebuildGroup 3708
  const maxTotal = totalCellsFrom(first.row, first.startIndex, board);  // 3831
  const raw = newCount || groupCount(board.placements, groupId);        // 3832 의 `||` 폴백
  const finalCount = clamp(raw, 1, maxTotal);                           // 3832
  const result = boardOps.resizeGroup(board, { groupId, newCount: finalCount }, deps.ids);
  return applyBoardResult(store, boardId, result) || NONE;
}

/**
 * 시작점 트리밍을 확정한다 — 왼쪽 가장자리를 끌어 놓은 때(RM-12). 끝 칸은 그대로다.
 *
 * resizeGroupTo 와 같은 **호출부 클램프**를 한다: newCount 가 비면(0 · 빈 값) 지금 길이, 그리고 1 ..(보드 첫 칸부터 끝 칸까지).
 * 보드 앞 끝 자르기는 boardOps.trimGroupStart 도 하지만, 여기서 먼저 잘라 두어야 「바뀌지 않음」을 알아본다 —
 * 길이가 그대로면 아무것도 하지 않고 NONE 이다(커밋할 것도 없다).
 *
 * @param {{ boardId:'main'|'routine', groupId:string, newCount:number }} args
 * @param {{ ids:(()=>string)|{uid:()=>string} }} deps
 * @returns {object} Dirty
 */
// @complexity time=O(n log n) space=O(n) cc=3
export function trimGroupStartTo(store, args, deps = {}) {
  const { boardId, groupId, newCount } = args;
  const board = boardOf(store.get(), boardId);
  const span = spanOfGroup(board, groupId);
  if (!span) return NONE;
  const front = linearOf(board.hasIntroRow ? 0 : 1, 0, board.cols);
  const end = span.from + span.total - 1;
  const finalCount = clamp(newCount || span.total, 1, end - front + 1);
  if (finalCount === span.total) return NONE;
  const result = boardOps.trimGroupStart(board, { groupId, newCount: finalCount }, deps.ids);
  return applyBoardResult(store, boardId, result) || NONE;
}

/**
 * 그룹을 삭제한다. removePlacementGroup(3567-3576).
 *
 * ⚠ 원본 3570-3572 는 메인 보드일 때 selectedGroupIds 에서도 지우고
 *   updateCreateRoutineFromSelectionBtn() 을 부른다. 이것을 빠뜨리면
 *   '배치 2개 선택 → 하나 삭제 → 툴바가 계속 「루틴으로 편성 (2)」' 회귀가 난다.
 *   → 선택 정리는 이 커맨드가 하고 Dirty 에 { selection, toolbar } 를 함께 싣는다.
 * ⚠ 그룹이 없어도 renderRows 는 [] 이지 null 이 아니다(골든 remove-03) — NONE 으로 뭉개지 않는다.
 * ⚠ 툴바 갱신은 **조건 없이** 실린다(원본도 그룹이 선택돼 있었는지 보지 않는다).
 *
 * @param {{ boardId:'main'|'routine', groupId:string }} args
 * @returns {object} Dirty
 */
export function removeGroup(store, args) {
  const { boardId, groupId } = args;
  const result = boardOps.removeGroup(boardOf(store.get(), boardId), { groupId });
  const dirty = applyBoardResult(store, boardId, result);
  if (!dirty) return NONE;
  if (!store.policy(boardId).allowsSelection) return dirty;             // ctx !== mainCtx (3570)
  const next = new Set(store.get().selection);
  for (const removed of result.selectionRemoved) next.delete(removed);  // 3571
  // 앵커도 함께 — 지운 블록을 가리키는 앵커가 남으면 다음 Shift+클릭이 유령에서 센다(RM-14)
  store.update({ selection: next, selectionAnchor: presentAnchor(boardOf(store.get(), boardId), store.get().selectionAnchor) });
  return { ...dirty, selection: true, toolbar: true };                  // 3572
}

/**
 * **이미 놓인 블록**의 동작을 정한다(2026-09-20). 자리도 길이도 건드리지 않는다 — 이름과 카테고리만.
 *
 * 받아 적기가 만든 `?` 블록에 나중에 이름을 붙이는 길이고(`✎`), 이름이 있던 블록의 동작을 갈아
 * 끼우는 길이기도 하다. 그래서 `pending` 여부를 **묻지 않는다** — 고른 사람이 고친 것이다.
 *
 * ⚠ 동작 목록에 없는 id 면 아무것도 하지 않는다(`placeMoveAt` 이 move 를 못 찾았을 때와 같다).
 * ⚠ 레인은 건드리지 않는다. 길이가 그대로라 겹침이 달라질 일이 없다 — repack 을 부르면 오히려
 *   이름만 바꿨는데 블록이 다른 층으로 뛴다.
 *
 * @param {object} store
 * @param {{ boardId?:'main'|'routine', groupId:string, moveId:string }} args
 * @returns {object} Dirty
 */
export function setGroupMove(store, args) {
  const { boardId = BOARD_MAIN, groupId, moveId } = args;
  const state = store.get();
  const move = state.library.find(m => m.id === moveId);
  if (!move) return NONE;
  const board = boardOf(state, boardId);
  const rows = affectedRowsByGroup(board.placements, groupId);
  if (!rows.length) return NONE;
  const placements = nameGroup(board.placements, groupId, move.name, move.category, move.id);
  if (placements === board.placements) return NONE;
  store.setBoard(boardId, { placements });
  return { boards: { [boardId]: { rows: [...new Set(rows)] } } };
}

// ─────────────────────────────────────────────────────────────────────────────
// 보드 크기
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 보드별 크기 변경 후의 UI 동기화 — 두 원본 함수의 **비대칭을 그대로** 표로 만든 것.
 *   메인 syncBoardSizeUI(2940-2943) : boardColsInput.value + boardTitle + updateMobileCellSize()
 *   루틴 syncReBoardSizeUI(2944-2950): reColsInput/reRowsInput/reTitle/reSubtitle 뿐
 * ⚠ 루틴에 layout 을 켜지 않는 것이 원본이다. updateMobileCellSize 는 state.cols(메인)만 읽으므로
 *   루틴 크기 변경으로 부를 이유가 없고, 원본도 부르지 않는다.
 */
const BOARD_SIZE_DIRTY = Object.freeze({
  [BOARD_MAIN]: Object.freeze({ layout: true, toolbar: true }),
  [BOARD_ROUTINE]: Object.freeze({ routineEditor: true })
});

/**
 * 보드 크기를 바꾸고 격자 밖 배치를 정리한다.
 *   메인 applyBoardSizeFromInput(2952-2962) — rows 만 바뀐다(입력 id 는 boardColsInput 이지만 값은 행 수다)
 *   루틴 applyReBoardSizeFromInput(4862-4877) — rows·cols 둘 다
 *
 * ⚠⚠ 행 초과 배치의 처분이 **정반대**다. BOARD_POLICY.overflowRows 가 그 표다.
 *     메인 'drop' : `p.row <= rows && p.startIndex < cols` 로 **삭제**한다(2956).
 *     루틴 'keep' : 열 초과만 자르고 행 초과는 **남긴다**(행을 늘리면 복원된다, 4869-4874).
 * ⚠ layout 을 boards 보다 먼저 적용해야 한다(CSS 변수 → 골격 순서). presenter 가 그 순서를 지킨다.
 * ⚠ 루틴 쪽은 호출부가 뒤이어 routineCommands.syncFromEditor(4875)와 히스토리 커밋(4876)을 불러야
 *   원본과 같다.
 *
 * @param {{ boardId:'main'|'routine', rows?:number, cols?:number }} args  없는 값은 그대로 둔다
 * @returns {object} Dirty
 */
export function setBoardRows(store, args) {
  const { boardId, rows, cols } = args;
  const board = boardOf(store.get(), boardId);
  const nextRows = rows === undefined ? board.rows : Math.max(1, rows);  // 2953 / 4863-4864
  const nextCols = cols === undefined ? board.cols : Math.max(1, cols);
  const nextBoard = { rows: nextRows, cols: nextCols };
  const placements = clampToGrid(
    board.placements,
    nextBoard,
    { overflowRows: store.policy(boardId).overflowRows }                 // 2956 / 4871
  );
  store.setBoard(boardId, { ...nextBoard, placements });
  const dirty = {
    ...BOARD_SIZE_DIRTY[boardId],
    boards: { [boardId]: { skeleton: true, rows: 'all' } }               // renderBoard(true) 2960 / 4876
  };
  // 마디를 줄이면 그 밖의 파트도 잘린다(RM-23) — 같은 스냅샷 안이라 되돌리기 한 번에 함께 돌아온다
  return withParts(store, boardId, dirty, parts => clipParts(parts, nextRows));
}

// ─────────────────────────────────────────────────────────────────────────────
// 보드 비우기 — 메인과 루틴은 **별개 커맨드**다
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 안무표의 블록만 비운다(2026-09-21). **링크·영상·동작 목록은 그대로 둔다.**
 *
 * `clearBoard`(전체 초기화)와 갈라 둔 까닭: 받아 적기를 한 판 망쳤을 때 필요한 것은 블록을
 * 비우는 것뿐이다. 거기서 영상과 박자까지 날아가면, 애써 맞춘 싱크를 다시 잡아야 해서
 * 아무도 그 버튼을 못 쓴다 — 실제로 그래서 "안무표 초기화"를 따로 달라는 말이 나왔다.
 *
 * ⚠ 비어 있으면 NONE 이다. 헛 커밋이 Undo 스택에 빈 단계를 만들지 않게 한다.
 * ⚠ 선택 집합도 함께 알린다 — 지워진 블록을 가리키는 선택이 남으면 툴바가 `루틴으로 편성 (2)` 를
 *   계속 보인다(removeGroup 이 같은 까닭으로 selection 을 손본다).
 * @param {object} store
 * @returns {object} Dirty
 */
export function clearPlacements(store) {
  const board = boardOf(store.get(), BOARD_MAIN);
  if (!board.placements.length) return NONE;
  // ⚠ `rows` 는 중복을 남긴 채 넘긴다 — clearBoard(원본 4482)와 같은 모양이라 렌더 경로가 같다.
  const rows = board.placements.map(p => p.row);
  store.setBoard(BOARD_MAIN, { placements: [] });
  store.update({ selection: new Set(), selectionAnchor: null });   // RM-03 — 알리기만 하고 비우지 않아 (2) 가 남았다 · RM-14 앵커도
  return { boards: { [BOARD_MAIN]: { rows } }, selection: true, toolbar: true };
}

/**
 * 메인 보드를 비운다. clearBoard(4481-4492).
 *
 * ⚠ 메인만 링크 4필드를 함께 지우고 saveLinks() 를 부른다(PR#17). 링크는 undo 스냅샷 밖이므로
 *   되돌리면 배치는 살아나도 링크는 살아나지 않는다 — 보존 대상 결함(00-DELTA #6)이다.
 * ⚠ 링크 초기화는 **여기서 다시 구현하지 않고** linkCommands.clearLinks 에 위임한다
 *   (linkCommands 파일 주석이 못박은 소유권). 두 벌로 두면 원본 renderLinksBar(4488)가 지우던
 *   제목 조회 스피너(session.youtubeTitleFetch)가 여기 경로에서만 남는다 —
 *   '전체 초기화' 뒤에도 '제목 불러오는 중…' 이 붙어 있는 회귀가 그것이다.
 * ⚠ 2026-09 영상 블록도 같은 이유로 videoCommands.clearMedia 에 위임한다. 링크바의 주소를
 *   비우면서 `media.source` 를 남기면 **같은 사실이 두 곳에서 갈라진다** — 링크바는 비었는데
 *   패널은 옛 영상을 계속 싣고, 다음 저장이 사용자가 지운 주소를 파일에 다시 쓴다.
 *   영상을 한 번도 안 쓴 사용자에게는 clearMedia 가 NONE 이라 Dirty 가 예전과 똑같다.
 * ⚠ 저장 포트의 모양도 한 벌로 맞춘다: 오늘 프로젝트/링크 경로가 모두
 *   `storage.saveLinks(serializeLinks(links))` 로 부르므로 여기도 같은 자리를 쓴다.
 *   예전 시그니처(deps.saveLinks)도 계속 받아 app/main 배선이 어느 쪽이든 동작한다.
 * ⚠ renderRows 에 넘기는 행 목록은 **중복을 제거하지 않은** placements.map(p => p.row) 그대로다(4482).
 * ⚠ 선택 집합도 비운다(RM-03, 2026-10-01). 원본은 손대지 않아 지워진 블록을 가리키는 선택이 남고
 *   툴바가 눌러도 아무 일 없는 `루틴으로 편성 (2)` 를 계속 보였다(deviations 「이어서 고칠 것 2번」).
 * ⚠ saveHistory(4491)는 여기서 부르지 않는다 — 이 파일의 공통 규약대로 호출부가
 *   historyCommands.commit(hist, 'main') 을 부른 뒤 두 Dirty 를 mergeDirty 로 합친다.
 *
 * @param {{ saveLinks?:(links:object)=>void, storage?:{saveLinks?:(links:object)=>void} }} deps
 *   원본 saveLinks(5100-5106) 전체에 해당
 * @returns {object} Dirty
 */
export function clearBoard(store, deps = {}) {
  const board = boardOf(store.get(), BOARD_MAIN);
  const rows = board.placements.map(p => p.row);            // 4482 ⚠ Set 없음
  store.setBoard(BOARD_MAIN, { placements: [] });           // 4483
  store.update({ selection: new Set(), selectionAnchor: null });   // RM-03 — 원본에 없다 · RM-14 앵커도
  const saveLinks = deps.storage?.saveLinks ?? deps.saveLinks;
  const linksDirty = clearLinks({ store, storage: { saveLinks } });  // 4484-4489
  return mergeDirty(
    mergeDirty(
      { boards: { [BOARD_MAIN]: { rows } }, selection: true, toolbar: true }, // 4490 + RM-03
      linksDirty                                            // 4488 renderLinksBar()
    ),
    clearMedia(store)                                       // 2026-09 — 링크를 비우면 영상도 비운다
  );
}

/**
 * 루틴 편집 보드를 비운다. reClearBtn 인라인 핸들러(4830-4835).
 * ⚠ 링크를 건드리지 않는다 — clearBoard 와의 차이가 이것뿐이라 한 함수로 합치면 동작이 바뀐다.
 * ⚠ 호출부가 뒤이어 히스토리 커밋(4834)을 불러야 하고, 그 커밋이 syncFromEditor 를 동반한다.
 * @returns {object} Dirty
 */
export function clearRoutineBoard(store) {
  const board = boardOf(store.get(), BOARD_ROUTINE);
  const rows = board.placements.map(p => p.row);            // 4831 ⚠ Set 없음
  store.setBoard(BOARD_ROUTINE, { placements: [] });        // 4832
  return { boards: { [BOARD_ROUTINE]: { rows } } };         // 4833
}

// ─────────────────────────────────────────────────────────────────────────────
// 선택 — selectionCommands.js 라는 파일을 따로 만들지 않는다.
// removeGroup 이 선택 집합을 정리해야 하므로(3570) 소유자가 여기여야 한다.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 클릭 한 번의 뜻을 store 에 적는다(RM-14). 판정은 domain/selection.selectionAfterClick 이 한다.
 * ⚠ 루틴 배치는 여기 오지 않는다(2447-2452 가 팝업으로 가로챈다) — 그 판정은 input 의 몫이다.
 * ⚠ 선택 표시는 행 재렌더가 아니라 클래스 토글이다 → Dirty 는 boards 가 아니라 selection 이다
 *   (다시 그리면 드래그·툴팁·포커스 동작이 바뀐다).
 */
// @complexity time=O(p) space=O(g) cc=2
function clickSelection(store, boardId, groupId, mode) {
  if (!store.policy(boardId).allowsSelection) return NONE;   // 2446 `if (ctx !== mainCtx) return;`
  const state = store.get();
  const next = selectionAfterClick(boardOf(state, boardId), { selection: state.selection, anchor: state.selectionAnchor }, groupId, mode);
  store.update({ selection: next.selection, selectionAnchor: next.anchor });
  return { selection: true, toolbar: true };                 // 2463-2465
}

/**
 * 그냥 클릭 — **그것만** 고른다(RM-14 · Q84 편집기 관습). 2026-11-02 전에는 클릭이 더하기/빼기였다.
 * @param {{ boardId:'main'|'routine', groupId:string }} args
 * @returns {object} Dirty
 */
// @complexity time=O(p) space=O(g) cc=1
export function selectOnly(store, args) {
  return clickSelection(store, args.boardId, args.groupId, 'only');
}

/**
 * Ctrl/Cmd+클릭 — 더하기/빼기. 보드 click 핸들러(2453-2465)의 도메인 부분이었던 것이고, 블록 팝업의 `☐ 선택하기` 도 이것이다.
 * @param {{ boardId:'main'|'routine', groupId:string }} args
 * @returns {object} Dirty
 */
// @complexity time=O(p) space=O(g) cc=1
export function toggleSelection(store, args) {
  return clickSelection(store, args.boardId, args.groupId, 'toggle');
}

/**
 * Shift+클릭 — 앵커부터 누른 블록까지를 지금 고른 것에 더한다. 앵커가 없으면 그것 하나.
 * @param {{ boardId:'main'|'routine', groupId:string }} args
 * @returns {object} Dirty
 */
// @complexity time=O(p) space=O(g) cc=1
export function selectRange(store, args) {
  return clickSelection(store, args.boardId, args.groupId, 'range');
}

/**
 * 네모(빈 칸 끌기)에 닿은 그룹을 고른다 — 앞서 고른 것은 풀린다. 앵커는 그중 시간이 가장 이른 것.
 * 아무것도 닿지 않으면 빈 곳 누름과 같다(선택과 앵커를 푼다). 이미 비어 있었으면 NONE.
 * @param {{ boardId:'main'|'routine', rect:import('../domain/selection.js').CellRect }} args
 * @returns {object} Dirty
 */
// @complexity time=O(p) space=O(g) cc=4
export function selectInRect(store, args) {
  const { boardId, rect } = args;
  if (!store.policy(boardId).allowsSelection) return NONE;
  const state = store.get();
  const ids = groupsInRect(boardOf(state, boardId), rect);
  if (!ids.length && !state.selection.size && state.selectionAnchor === null) return NONE;
  store.update({ selection: new Set(ids), selectionAnchor: ids[0] || null });
  return { selection: true, toolbar: true };
}

/**
 * 선택을 모두 해제한다. clearSelection(4534-4539). 앵커도 함께 푼다(RM-14).
 * ⚠ 비어 있으면 아무 일도 하지 않는다 — 원본의 조기 반환(4535)이라 Dirty 도 NONE 이다.
 * @returns {object} Dirty
 */
// @complexity time=O(1) space=O(1) cc=2
export function clearSelection(store) {
  const state = store.get();
  if (!state.selection.size && state.selectionAnchor === null) return NONE;   // 4535
  store.update({ selection: new Set(), selectionAnchor: null });               // 4537
  return { selection: true, toolbar: true };                 // 4538-4539
}

// ─────────────────────────────────────────────────────────────────────────────
// 세션 토글
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 빠른 배치 모드 토글. 메인 quickPlaceBtn(1679-1694) / 루틴 reQuickPlaceBtn(4838-4849).
 *
 * ⚠ 두 벌의 차이는 **정확히 두 가지**다.
 *   1) 켤 때 메인만 renderPalette() 를 부른다(1687). 루틴판에는 없다 — renderPalette(3066)가 읽는
 *      activePaletteMove 는 메인 것 하나뿐이라 루틴 쪽을 비워도 팔레트 표시가 달라지지 않는다.
 *   2) 버튼이 둘이라 갱신 대상이 다르다(toolbar ↔ routineEditor).
 * ⚠ 끌 때의 퀵피커 닫기는 DOM 이라 주입받는다(closeQuickPicker / closeReQuickPicker).
 * ⚠ 모드는 보드마다 독립이다 — 하나로 합치면 메인에서 켠 채 루틴 편집기를 열었을 때
 *   루틴 보드가 빈 칸 클릭에 반응한다.
 *
 * @param {{ boardId:'main'|'routine' }} args
 * @param {{ closeQuickPicker?:()=>void }} deps
 * @returns {object} Dirty
 */
export function toggleQuickPlaceMode(store, args, deps = {}) {
  const { boardId } = args;
  const session = store.get().session;
  const on = !session.quickPlaceMode[boardId];               // 1681 / 4839
  store.patch('session', {
    quickPlaceMode: { ...session.quickPlaceMode, [boardId]: on },
    // 켤 때만 그 보드의 활성 팔레트 동작을 해제한다(1686 / 4843)
    activePaletteMove: on
      ? { ...session.activePaletteMove, [boardId]: null }
      : session.activePaletteMove
  });
  if (!on && typeof deps.closeQuickPicker === 'function') deps.closeQuickPicker();  // 1692 / 4847
  const dirty = boardId === BOARD_MAIN ? { toolbar: true } : { routineEditor: true };
  if (on && boardId === BOARD_MAIN) dirty.palette = true;   // 1687 renderPalette() — 메인 전용
  return dirty;
}

/**
 * 기본 카운트를 바꾼다. defaultCountInput change(2371-2375)와 ∓ 버튼(2376-2377).
 *
 * ⚠ 원본의 판정은 `if (v >= 1)` 하나다. NaN 은 false 로 떨어져 값이 바뀌지 않고, 입력칸만
 *   현재 값으로 되돌아간다(2374). Dirty 를 항상 { toolbar:true } 로 두면 세 진입점이 모두 재현된다
 *   — 유효할 때는 입력칸이 이미 같은 값이라 화면이 그대로이고, 무효할 때는 되돌아간다.
 * ⚠ 상한(64)은 ∓ 버튼 핸들러의 것이라 input 계층에 남는다. change 경로에는 상한이 없다(원본 그대로).
 *
 * @param {{ value:number }} args
 * @returns {object} Dirty
 */
export function setDefaultCount(store, args) {
  const { value } = args;
  if (value >= 1) store.patch('session', { defaultCount: value });  // 2373
  return { toolbar: true };                                         // 2374 의 되돌리기 포함
}

// ─────────────────────────────────────────────────────────────────────────────
// 전체 밀기·당기기 (2026-09-20)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 보드의 배치 전부를 카운트 축에서 `delta` 만큼 옮긴다. 음수면 앞으로 당긴다.
 *
 * 받아 적은 뒤 "통째로 한 칸 밀렸다"를 고치는 자리다. 받아 적기의 초→칸 변환은 누른 자리를 가장
 * 가까운 칸으로 붙여 반 칸까지만 흡수하므로(domain/tempo.boundarySpanToCountRange), 그 이상 밀린
 * 날은 여기서 고친다.
 *
 * ⚠ **하나라도 격자 밖으로 나가면 아무것도 옮기지 않는다.** 반만 옮기면 표 끝의 동작이나
 *   인트로 앞의 동작이 소리 없이 사라진다. 그때는 `blocked` 로 알리고 화면이 까닭을 적는다.
 * ⚠ 히스토리 커밋은 호출부가 한다(이 파일의 공통 규약). 한 번 누름이 Undo 한 단계다.
 *
 * @param {object} store
 * @param {{ boardId?:'main'|'routine', delta:number }} args
 * @param {{ ids:(()=>string)|{uid:()=>string} }} deps
 * @returns {import('./store.js').Dirty & {moved?:boolean, blocked?:boolean}}
 */
export function shiftAllCounts(store, args, deps = {}) {
  const { boardId = BOARD_MAIN, delta } = args;
  const step = Math.trunc(Number(delta));
  if (!Number.isFinite(step) || step === 0) return NONE;
  const board = boardOf(store.get(), boardId);
  if (!board.placements.length) return NONE;
  const next = shiftAllPlacements(board.placements, board, step, deps.ids);
  if (next === null) return { ...NONE, blocked: true };
  store.setBoard(boardId, { placements: next });
  // 전부 옮겼으니 전 행을 다시 그린다 — 어느 행이 바뀌었는지 세는 것보다 싸고 틀릴 여지가 없다.
  return { boards: { [boardId]: { rows: 'all' } }, moved: true };
}

// ─────────────────────────────────────────────────────────────────────────────
// 키보드 편집 (2026-10-01, RM-13) — 고른 블록을 화살표로 옮기고, 지우고, 담고, 붙이고, 모두 고른다
//
// ⚠ 새 배치 규칙이 **없다.** 자리 계산은 domain/keyboardEdit 이 하고, 옮기기 · 지우기 · 붙이기는 끌기가
//   쓰는 그 커맨드(moveGroupTo · removeGroup · boardOps.pasteBlock = copyGroup 과 같은 규칙)를 그대로 부른다.
//   그래서 겹치면 아래 층으로 쌓이고, 겹침이 사라지면 층이 위로 당겨지는 것이 마우스와 같다(D-1 · D-2).
// ⚠ 고르기는 메인 보드에만 있다(BOARD_POLICY.allowsSelection). 루틴 보드에서는 고른 것이 없으니 다섯 다
//   아무 일도 하지 않는다 — 루틴 보드의 고르기는 RM-14 의 몫이다.
// ⚠ 히스토리 커밋은 이 파일의 공통 규약대로 호출부(app/main)가 한다. 글쇠 한 번이 되돌리기 한 단계다.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 이 보드에서 지금 고른 그룹 id — 보드 위에 실제로 있는 것만(domain/selection.presentOnly). 선택 액션 바의 「N개 고름」도 이것을 센다.
 * @param {object} store
 * @param {'main'|'routine'} boardId
 * @returns {string[]}
 */
// @complexity time=O(p+k) space=O(g) cc=2
export function selectedOn(store, boardId) {
  if (!store.policy(boardId).allowsSelection) return [];
  const state = store.get();
  return presentOnly(boardOf(state, boardId), state.selection);
}

/**
 * 고른 묶음을 delta 카운트만큼 **같은 거리로** 옮긴다 — 화살표(nudgeSelection)와 손잡이 끌기(RM-14 묶음 이동)가 같은 함수다.
 * ⚠ 하나라도 표 밖이나 잘릴 자리로 가면 **아무것도 옮기지 않는다**(keyboardEdit.planNudge) — 서로의 간격이 말없이 바뀌지 않게.
 * ⚠ 옮겼는지는 Dirty 에 `boards` 가 있는지로 안다 — 호출부는 그때만 히스토리를 한 번 커밋한다(끌어 놓기 한 번 = 되돌리기 한 단계).
 * @param {object} store
 * @param {{ boardId?:'main'|'routine', delta:number }} args
 * @param {{ ids:(()=>string)|{uid:()=>string}, unmarkDragging?:()=>void }} deps
 * @returns {object} Dirty — 고른 것이 없으면 NONE, 막혔으면 notify 만
 */
// @complexity time=O(k·p) space=O(k) cc=5
export function moveSelectionBy(store, args, deps = {}) {
  const { boardId = BOARD_MAIN, delta } = args;
  const picked = selectedOn(store, boardId);
  if (!picked.length || !delta) return NONE;
  const plan = planNudge(boardOf(store.get(), boardId), picked, delta);
  if (!plan) return { notify: notice('status', '표 끝이라 더 옮기지 않았습니다.') };
  let dirty = NONE;
  for (const step of plan) {
    dirty = mergeDirty(dirty, moveGroupTo(store, { boardId, groupId: step.groupId, targetRow: step.row, targetStartIndex: step.startIndex }, deps));
  }
  return dirty;
}

/**
 * 고른 블록을 delta 카운트만큼 옮긴다(←/→ ±1 · ↑/↓ ±행 · Shift+←/→ ±8). moveSelectionBy 와 같다 — 글쇠 쪽 이름.
 * @param {object} store
 * @param {{ boardId?:'main'|'routine', delta:number }} args
 * @param {{ ids:(()=>string)|{uid:()=>string} }} deps
 * @returns {object} Dirty
 */
// @complexity time=O(k·p) space=O(k) cc=1
export function nudgeSelection(store, args, deps = {}) {
  return moveSelectionBy(store, args, deps);
}

/**
 * 고른 블록을 모두 지운다(Delete · Backspace). 지운 것은 고른 목록에서도 빠진다(removeGroup 이 한다, D-16).
 * @param {object} store
 * @param {{ boardId?:'main'|'routine' }} args
 * @returns {object} Dirty — 고른 것이 없으면 NONE
 */
export function removeSelection(store, args = {}) {
  const { boardId = BOARD_MAIN } = args;
  let dirty = NONE;
  for (const groupId of selectedOn(store, boardId)) dirty = mergeDirty(dirty, removeGroup(store, { boardId, groupId }));
  return dirty;
}

/**
 * 고른 블록을 담는다(Ctrl+C). 상태를 바꾸지 않고 담을 값만 돌려준다 — 담는 자리는 조립 층이 쥔다.
 * @param {object} store
 * @param {{ boardId?:'main'|'routine' }} args
 * @returns {import('../domain/keyboardEdit.js').ClipBlock[]} 고른 것이 없으면 빈 배열
 */
export function copySelection(store, args = {}) {
  const { boardId = BOARD_MAIN } = args;
  return clipOf(boardOf(store.get(), boardId), selectedOn(store, boardId));
}

/**
 * 붙일 자리 — 고른 블록 바로 뒤, 고른 것이 없으면 마지막으로 누른 빈 칸(`fallback`). 둘 다 없으면 null.
 * @param {object} store
 * @param {{ boardId?:'main'|'routine', fallback?:{row:number, startIndex:number}|null }} args
 * @returns {{row:number, startIndex:number}|null}
 */
export function pasteAnchor(store, args = {}) {
  const { boardId = BOARD_MAIN, fallback = null } = args;
  const picked = selectedOn(store, boardId);
  if (picked.length) return cellAfter(boardOf(store.get(), boardId), picked);
  return fallback || null;
}

/**
 * 담아 둔 블록을 at 부터 붙인다(Ctrl+V · Ctrl+D 가 함께 쓴다). 붙인 블록이 새로 **고른 것**이 된다 —
 * 한 번 더 누르면 그 뒤에 또 붙는다.
 * @param {object} store
 * @param {{ boardId?:'main'|'routine', clip:import('../domain/keyboardEdit.js').ClipBlock[], at:{row:number, startIndex:number}|null }} args
 * @param {{ ids:(()=>string)|{uid:()=>string} }} deps
 * @returns {object} Dirty
 */
export function pasteClip(store, args, deps = {}) {
  const { boardId = BOARD_MAIN, clip, at } = args;
  if (!Array.isArray(clip) || !clip.length) return NONE;
  if (!at) return { notify: notice('status', '붙일 자리가 없습니다. 블록이나 빈 칸을 누른 뒤 다시 붙여 넣으세요.') };
  const plan = pastePlan(boardOf(store.get(), boardId), clip, at);
  if (!plan.length) return { notify: notice('status', '표 끝이라 붙이지 않았습니다.') };
  let dirty = NONE;
  const pasted = [];
  for (const step of plan) {
    const result = boardOps.pasteBlock(boardOf(store.get(), boardId), { block: step.block, targetRow: step.row, targetStartIndex: step.startIndex }, deps.ids);
    const applied = applyBoardResult(store, boardId, result);
    if (!applied) continue;
    pasted.push(result.groupId);
    dirty = mergeDirty(dirty, applied);
  }
  if (pasted.length && store.policy(boardId).allowsSelection) {
    store.update({ selection: new Set(pasted), selectionAnchor: pasted[0] });
    dirty = mergeDirty(dirty, { selection: true, toolbar: true });
  }
  // 묶음의 뒤쪽이 표 밖으로 나가 빠졌으면 말한다 — 말없이 빠지면 둘을 붙였는데 하나만 보인다.
  const dropped = clip.length - pasted.length;
  if (pasted.length && dropped > 0) dirty = mergeDirty(dirty, { notify: notice('status', `표 끝을 넘는 ${dropped}개는 붙이지 않았습니다.`) });
  return dirty;
}

/**
 * 이 보드의 블록을 모두 고른다(Ctrl+A). 루틴 보드는 고르기가 없어 NONE.
 * @param {object} store
 * @param {{ boardId?:'main'|'routine' }} args
 * @returns {object} Dirty
 */
export function selectAll(store, args = {}) {
  const { boardId = BOARD_MAIN } = args;
  if (!store.policy(boardId).allowsSelection) return NONE;
  const ids = allGroupIds(boardOf(store.get(), boardId));
  if (!ids.length) return NONE;
  store.update({ selection: new Set(ids), selectionAnchor: store.get().selectionAnchor ?? ids[0] });
  return { selection: true, toolbar: true };
}

// ─────────────────────────────────────────────────────────────────────────────
// 분할 · 병합 · 마디 편집 (2026-11-02, RM-16)
//
// 전이는 전부 domain/boardOps 에 있다(splitGroup · mergeGroups · insertRow · deleteRow · duplicateRow · moveRow).
// 여기서 하는 일은 셋 — 재생 헤드 초를 카운트로 바꾸기(템포는 store 의 활성 클립 것), 행 수를 보드에 적기,
// 사라진 그룹을 고른 목록에서 걷어 내기(D-16). 히스토리 커밋은 이 파일의 공통 규약대로 호출부가 한 번 한다 —
// 한 번 누름이 되돌리기 한 단계다.
// ⚠ 마커 · 보정점은 건드리지 않는다(계획서 결정). 끼우거나 지운 마디 뒤를 가리키던 마커 수만 한 줄로 알린다.
// ─────────────────────────────────────────────────────────────────────────────

/** 사라진 그룹을 고른 목록에서 걷어 내고 Dirty 에 selection · toolbar 를 싣는다(removeGroup 과 같은 자리). */
// @complexity time=O(s+r) space=O(s) cc=4
function dropFromSelection(store, boardId, dirty, removed) {
  if (!removed?.length || !store.policy(boardId).allowsSelection) return dirty;
  const next = new Set(store.get().selection);
  for (const id of removed) next.delete(id);
  store.update({ selection: next });
  return { ...dirty, selection: true, toolbar: true };
}

/**
 * 재생 헤드(초)가 가리키는 **카운트 경계**(선형). 템포가 없으면 null.
 * 받아 적기와 같이 가장 가까운 경계로 붙인다 — 반 칸까지는 반응 지연으로 본다.
 */
// @complexity time=O(p) space=O(1) cc=3
function playheadBoundary(store, sec) {
  const tempo = mediaState(store).tempo;
  if (!isTempoUsable(tempo)) return null;
  const b = boundaryCount(sec, tempo, 1);
  return b ? b.snapped : null;
}

/** 그룹의 선형 시작 카운트와 길이. 없으면 null. */
// @complexity time=O(n) space=O(k) cc=2
function spanOfGroup(board, groupId) {
  const group = getGroup(board.placements, groupId);
  if (!group.length) return null;
  const from = linearOf(group[0].row, group[0].startIndex, board.cols);
  return { from, total: groupCount(board.placements, groupId) };
}

/**
 * 블록 하나를 둘로 나눈다. 자르는 자리는 둘 중 하나로 받는다 —
 *   · `countInGroup`: 뒤 조각이 시작할 그룹 안 카운트 번호(1부터). 2..길이 만 뜻이 있다(팝업의 「몇 번째 카운트에서」)
 *   · `sec`: 재생 헤드의 초. 템포로 카운트 경계를 셈해 그 경계가 블록 안에 있을 때만 자른다
 * 자리가 블록 안이 아니면 NONE — 호출부(팝업)가 카운트 고르기로 떨어진다. 템포가 없는데 초로 불렀으면 알림만.
 *
 * @param {object} store
 * @param {{ boardId?:'main'|'routine', groupId:string, countInGroup?:number, sec?:number }} args
 * @param {{ ids:(()=>string)|{uid:()=>string} }} deps
 * @returns {object} Dirty
 */
// @complexity time=O(n log n) space=O(n) cc=5
export function splitGroupAt(store, args, deps = {}) {
  const { boardId = BOARD_MAIN, groupId, countInGroup, sec } = args;
  const board = boardOf(store.get(), boardId);
  const span = spanOfGroup(board, groupId);
  if (!span) return NONE;
  let frontCount;
  if (Number.isFinite(countInGroup)) frontCount = Math.trunc(countInGroup) - 1;
  else if (Number.isFinite(sec)) {
    const boundary = playheadBoundary(store, sec);
    if (boundary === null) return { notify: notice('status', '박자가 없어 재생 헤드로는 자를 수 없습니다. 블록 팝업에서 몇 번째 카운트인지 고르세요.') };
    frontCount = boundary - span.from;
  } else return NONE;
  const result = boardOps.splitGroup(board, { groupId, frontCount }, deps.ids);
  return applyBoardResult(store, boardId, result) || NONE;
}

/**
 * 재생 헤드(초)에 걸친 블록을 모두 그 자리에서 나눈다 — `S` 글쇠. 층이 여럿이면 층마다 하나씩이다.
 * 헤드가 블록의 첫 카운트에 있거나 빈 칸이면 아무것도 자르지 않고 알린다.
 *
 * @param {object} store
 * @param {{ boardId?:'main'|'routine', sec:number }} args
 * @param {{ ids:(()=>string)|{uid:()=>string} }} deps
 * @returns {object} Dirty
 */
// @complexity time=O(t·n log n) space=O(n) cc=7
export function splitAtPlayhead(store, args, deps = {}) {
  const { boardId = BOARD_MAIN, sec } = args;
  const boundary = playheadBoundary(store, sec);
  if (boundary === null) return { notify: notice('status', '박자가 없어 재생 헤드로는 자를 수 없습니다. 블록 팝업에서 몇 번째 카운트인지 고르세요.') };
  const board = boardOf(store.get(), boardId);
  const targets = [...new Set(board.placements.map(p => p.groupId))].filter(groupId => {
    const span = spanOfGroup(board, groupId);
    return span && boundary > span.from && boundary <= span.from + span.total - 1;
  });
  let dirty = NONE;
  for (const groupId of targets) {
    const result = boardOps.splitGroup(boardOf(store.get(), boardId), { groupId, frontCount: boundary - spanOfGroup(boardOf(store.get(), boardId), groupId).from }, deps.ids);
    dirty = mergeDirty(dirty, applyBoardResult(store, boardId, result) || NONE);
  }
  if (dirty === NONE || !dirty.boards) return { notify: notice('status', '재생 헤드에 걸친 블록이 없습니다.') };
  return dirty;
}

/**
 * 이 블록과 합칠 이웃의 그룹 번호 — 바로 뒤, 없으면 바로 앞. 없으면 null(팝업이 줄을 감춘다).
 * @param {object} store
 * @param {{ boardId?:'main'|'routine', groupId:string }} args
 * @returns {string|null}
 */
// @complexity time=O(n log n) space=O(n) cc=1
export function mergePartnerOf(store, args) {
  const { boardId = BOARD_MAIN, groupId } = args;
  const board = boardOf(store.get(), boardId);
  return boardOps.mergePartner(board.placements, board.cols, groupId);
}

/**
 * 블록을 옆에 붙은 같은 이름 · 같은 층의 블록과 합친다. 사라진 그룹은 고른 목록에서 빠진다.
 * @param {object} store
 * @param {{ boardId?:'main'|'routine', groupId:string }} args
 * @param {{ ids:(()=>string)|{uid:()=>string} }} deps
 * @returns {object} Dirty — 짝이 없으면 알림만
 */
// @complexity time=O(n log n) space=O(n) cc=3
export function mergeWithNeighbor(store, args, deps = {}) {
  const { boardId = BOARD_MAIN, groupId } = args;
  const withGroupId = mergePartnerOf(store, { boardId, groupId });
  if (!withGroupId) return { notify: notice('status', '옆에 붙은 같은 이름 · 같은 층의 블록이 없습니다.') };
  const result = boardOps.mergeGroups(boardOf(store.get(), boardId), { groupId, withGroupId }, deps.ids);
  const dirty = applyBoardResult(store, boardId, result);
  if (!dirty) return NONE;
  return dropFromSelection(store, boardId, dirty, result.selectionRemoved);
}

/**
 * 메인 보드의 마디가 바뀐 뒤 파트 범위를 따라가게 한다(RM-23) — **같은 커맨드 · 같은 스냅샷 안**이다.
 * 둘을 따로 커밋하면 되돌리기 한 번 뒤에 파트만 엉뚱한 곳에 남는다. 파트가 없으면 Dirty 를 그대로 돌려준다
 * (파트를 안 쓴 사람의 Dirty 는 글자 하나 달라지지 않는다 — 골든이 이 Dirty 를 재생한다).
 * ⚠ 받는 목록은 정규화하지 않은 그대로다 — 비교도 그대로 한다.
 */
// @complexity time=O(n) space=O(n) cc=4
function withParts(store, boardId, dirty, shift) {
  if (boardId !== BOARD_MAIN) return dirty;
  const parts = store.get().parts;
  if (!Array.isArray(parts) || !parts.length) return dirty;
  const next = shift(parts);
  if (JSON.stringify(next) === JSON.stringify(parts)) return dirty;
  store.update({ parts: next });
  return { ...dirty, parts: true };
}

/** 행 수가 바뀐 전이의 결과를 보드에 적는다 — 골격부터 다시 세운다(setBoardRows 와 같은 Dirty). */
// @complexity time=O(1) space=O(1) cc=2
function applyRowsResult(store, boardId, result) {
  if (result.renderRows === null) return null;
  store.setBoard(boardId, { rows: result.rows, placements: result.placements });
  return { ...BOARD_SIZE_DIRTY[boardId], boards: { [boardId]: { skeleton: true, rows: 'all' } } };
}

/** 끼우거나 지운 마디 뒤를 가리키는 마커가 있으면 한 줄로 알린다(마커는 옮기지 않는다 — 계획서 결정). */
// @complexity time=O(m) space=O(m) cc=4
function staleMarkerNotice(store, boardId, boundaryRow, dirty) {
  if (boardId !== BOARD_MAIN) return dirty;
  const cols = boardOf(store.get(), boardId).cols;
  const boundary = linearOf(boundaryRow, 0, cols);
  const stale = (mediaState(store).markers || []).filter(m => m.toCount > boundary).length;
  if (!stale) return dirty;
  return mergeDirty(dirty, { notify: notice('status', `영상 마커 ${stale}개는 옛 자리를 가리킵니다 — 마커는 옮기지 않습니다.`) });
}

/**
 * `row` 위에 빈 마디 하나를 끼운다. 그 행부터의 블록이 한 마디 밀리고 마지막 행 번호가 하나 는다.
 * @param {object} store
 * @param {{ boardId?:'main'|'routine', row:number }} args
 * @param {{ ids:(()=>string)|{uid:()=>string} }} deps
 * @returns {object} Dirty
 */
// @complexity time=O(n log n) space=O(n) cc=2
export function insertRowAt(store, args, deps = {}) {
  const { boardId = BOARD_MAIN, row } = args;
  const result = boardOps.insertRow(boardOf(store.get(), boardId), { row }, deps.ids);
  const dirty = applyRowsResult(store, boardId, result);
  if (!dirty) return NONE;
  return staleMarkerNotice(store, boardId, row, withParts(store, boardId, dirty, parts => shiftPartsForInsert(parts, row)));
}

/**
 * `row` 마디를 지운다. 그 마디에만 있던 블록은 사라지고(고른 목록에서도 빠진다), 이어지는 블록은 그만큼 짧아진다.
 * 인트로 행과 마지막 남은 몸통 행은 지우지 않는다(알림).
 * @param {object} store
 * @param {{ boardId?:'main'|'routine', row:number }} args
 * @param {{ ids:(()=>string)|{uid:()=>string} }} deps
 * @returns {object} Dirty
 */
// @complexity time=O(n log n) space=O(n) cc=4
export function deleteRowAt(store, args, deps = {}) {
  const { boardId = BOARD_MAIN, row } = args;
  const board = boardOf(store.get(), boardId);
  if (board.rows <= 1 && row === 1) return { notify: notice('status', '마지막 남은 마디는 지우지 않습니다.') };
  const result = boardOps.deleteRow(board, { row }, deps.ids);
  const dirty = applyRowsResult(store, boardId, result);
  if (!dirty) return NONE;
  const shifted = withParts(store, boardId, dirty, parts => shiftPartsForDelete(parts, row));
  return staleMarkerNotice(store, boardId, row, dropFromSelection(store, boardId, shifted, result.selectionRemoved));
}

/**
 * `row` 마디를 바로 아래에 복제한다 — 새 마디가 끼고 그 마디의 블록이 새 그룹 번호로 복사된다.
 * @param {object} store
 * @param {{ boardId?:'main'|'routine', row:number }} args
 * @param {{ ids:(()=>string)|{uid:()=>string} }} deps
 * @returns {object} Dirty
 */
// @complexity time=O(n log n) space=O(n) cc=2
export function duplicateRowAt(store, args, deps = {}) {
  const { boardId = BOARD_MAIN, row } = args;
  const result = boardOps.duplicateRow(boardOf(store.get(), boardId), { row }, deps.ids);
  const dirty = applyRowsResult(store, boardId, result);
  if (!dirty) return NONE;
  return staleMarkerNotice(store, boardId, row + 1, withParts(store, boardId, dirty, parts => shiftPartsForDuplicate(parts, row)));
}

/**
 * `row` 마디를 위(-1) · 아래(+1)의 이웃 마디와 맞바꾼다. 맨 위 · 맨 아래에서는 알림만.
 * @param {object} store
 * @param {{ boardId?:'main'|'routine', row:number, delta:number }} args
 * @param {{ ids:(()=>string)|{uid:()=>string} }} deps
 * @returns {object} Dirty
 */
// @complexity time=O(n log n) space=O(n) cc=3
export function moveRowBy(store, args, deps = {}) {
  const { boardId = BOARD_MAIN, row, delta } = args;
  const result = boardOps.moveRow(boardOf(store.get(), boardId), { row, delta }, deps.ids);
  const dirty = applyBoardResult(store, boardId, result);
  if (!dirty) return { notify: notice('status', delta < 0 ? '맨 위 마디라 더 올리지 않았습니다.' : '맨 아래 마디라 더 내리지 않았습니다.') };
  return dirty;
}
