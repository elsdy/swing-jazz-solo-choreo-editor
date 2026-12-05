// src/domain/placements.js — placement 질의와 생성 (순수 함수)
//
// 원본 index.html 의 getAffectedRowsByGroup(3386) · getAffectedRowsByMoveName(3390) ·
// placementRangeLabel 계산부(3410-3418) · groupCount(3479) · getGroup(3483) 과,
// 6곳에 흩어져 있던 placement 리터럴 생성(3585·3627·3660·3694·3717·4668)을 makeSegmentPlacements 하나로 모았다.
// 동작 하나의 배치 전수 치환(3120·3191·3273 — RM-76 부터 이름이 아니라 moveId 기준)도 여기 있다.

import { buildSegments, cellOf, linearOf } from './grid.js';

/**
 * @typedef {Object} Placement
 * @property {string} id
 * @property {string} groupId
 * @property {string} name
 * @property {string} category
 * @property {true} [pending]  이름을 아직 안 붙인 블록(받아 적기). 참일 때만 키가 있다
 * @property {'routine'} [type]
 * @property {string} [routineId]
 * @property {number} row
 * @property {number} startIndex
 * @property {number} length
 * @property {number} [subRow]
 * @property {string} [moveId]  그 배치가 가리키는 동작 목록의 id(RM-76). 동작에서 나온 배치에만 있고 **언제나 맨 뒤 키**다
 */

// ─────────────────────────────────────────────────────────────────────────────
// 질의
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 한 그룹의 세그먼트를 (row, startIndex) 순으로 정렬해 돌려준다. 입력 배열은 건드리지 않는다.
 * @see index.html:3483
 * @param {Placement[]} placements
 * @param {string} groupId
 * @returns {Placement[]}
 */
export function getGroup(placements, groupId) {
  return placements.filter(p => p.groupId === groupId).sort((a, b) => a.row - b.row || a.startIndex - b.startIndex);
}

/**
 * 그룹의 총 카운트(모든 세그먼트 length 합).
 * @see index.html:3479
 * @param {Placement[]} placements
 * @param {string} groupId
 * @returns {number}
 */
export function groupCount(placements, groupId) {
  return placements.filter(p => p.groupId === groupId).reduce((sum, p) => sum + p.length, 0);
}

/**
 * groupId 별로 세그먼트를 묶는다. 값 배열은 **원본 배열 순서**를 유지한다(정렬하지 않는다).
 * mergeProjectData(4139-4144)의 groupMap 생성과 syncCurrentRoutine(4655-4659)의 그룹 순회가 쓰던 형태.
 * @see index.html:4139
 * @param {Placement[]} placements
 * @returns {Map<string, Placement[]>}
 */
export function groupsOf(placements) {
  const map = new Map();
  placements.forEach(p => {
    if (!map.has(p.groupId)) map.set(p.groupId, []);
    map.get(p.groupId).push(p);
  });
  return map;
}

/**
 * 그룹이 걸쳐 있는 행 목록. ⚠ 중복을 제거하지 않는다(원본 그대로) — 호출부가 필요하면 Set 으로 감싼다.
 * @see index.html:3386
 * @param {Placement[]} placements
 * @param {string} groupId
 * @returns {number[]}
 */
export function affectedRowsByGroup(placements, groupId) {
  return placements.filter(p => p.groupId === groupId).map(p => p.row);
}

/**
 * 같은 이름의 배치가 있는 행 목록. ⚠ 중복 제거 없음(원본 그대로). 골든 probe(getAffectedRowsByMoveName)만 쓴다 —
 * 동작 이름 · 카테고리 · 삭제는 RM-76 부터 affectedRowsByMove(moveId 기준)를 쓴다.
 * @see index.html:3390
 * @param {Placement[]} placements
 * @param {string} name
 * @returns {number[]}
 */
export function affectedRowsByMoveName(placements, name) {
  return placements.filter(p => p.name === name).map(p => p.row);
}

/**
 * placementRangeLabel(3410-3418)의 계산부. 문자열 포맷은 placementRangeLabel / ui.rangeLabel 이 맡는다.
 * @see index.html:3411
 * @param {Placement[]} placements
 * @param {string} groupId
 * @param {number} [cols] 주면 startCount(카운트 축 좌표)를 함께 계산한다. 표기 문자열에는 쓰이지 않는다
 * @returns {{ segments: Placement[], first: Placement, totalLength: number, startCount: number|null }|null}
 *          그룹이 없으면 null (원본은 이 경우 '' 를 반환했다)
 */
export function groupRanges(placements, groupId, cols) {
  const segs = placements
    .filter(p => p.groupId === groupId)
    .sort((a, b) => a.row - b.row || a.startIndex - b.startIndex);
  if (!segs.length) return null;
  const first = segs[0];
  const totalLength = segs.reduce((sum, s) => sum + s.length, 0);
  return {
    segments: segs,
    first,
    totalLength,
    startCount: cols == null ? null : linearOf(first.row, first.startIndex, cols)
  };
}

/**
 * 비고란 표기. ⚠ PR #17 이후 형식이다: 행별 나열이 아니라 **첫 행 기준 `8x0 : 1 [6]`**
 * (`${cols}x${첫행} : ${첫칸+1} [${전체카운트}]`). 그룹이 없으면 빈 문자열.
 * 원본은 cols 를 ctx 에서 읽었다 — 여기서는 인자로 받는다.
 * @see index.html:3410
 * @param {Placement[]} placements
 * @param {string} groupId
 * @param {number} cols
 * @returns {string}
 */
export function placementRangeLabel(placements, groupId, cols) {
  const range = groupRanges(placements, groupId, cols);
  if (!range) return '';
  return `${cols}x${range.first.row} : ${range.first.startIndex + 1} [${range.totalLength}]`;
}

// ─────────────────────────────────────────────────────────────────────────────
// 생성 — placement 키 순서를 고정하는 유일한 팩토리
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 세그먼트 목록 → placement 목록.
 *
 * ⚠⚠ 키 순서를 여기 한 곳에서 고정한다: id, groupId, name, category, [type, routineId],
 *    row, startIndex, length, [subRow]. saveHistory(2864)가 JSON.stringify 문자열 비교로 중복
 *    스냅샷을 거르므로 키 순서가 달라지면 undo 깊이와 프로젝트 파일 바이트가 달라진다.
 *    원본 placeMove(3585-3590)의 순서를 글자 그대로 따랐다.
 *
 * ⚠ type/routineId 는 `meta.type === 'routine'` 일 때만 붙는다. 원본 move/copy/rebuild
 *   (3662·3696·3719)가 `...(meta.type === 'routine' ? { type: 'routine', routineId } : {})` 였다.
 *
 * ⚠ withSubRow:false 는 syncCurrentRoutine(4668-4671)만 쓴다 — 그 경로는 subRow 키를 **아예 넣지 않는다**.
 *   보존해야 하는 결함(FINAL-architecture.md §5 #1). 여기서 `subRow: 0` 을 채우면 루틴 블록이 있는
 *   모든 프로젝트의 JSON 바이트가 달라진다.
 *
 * ⚠ pending 은 **참일 때만** 키가 붙는다(2026-09-12, 받아 적기). 이름 없이 자리부터 잡은 블록에만
 *   생기는 키라 이름 있는 배치의 JSON 바이트는 그대로고, 자리는 category 바로 뒤다 —
 *   루틴 블록은 언제나 이름이 있으므로 type/routineId 와 겹치지 않는다.
 *
 * @see index.html:3585
 * @see index.html:3627
 * @see index.html:3660
 * @see index.html:3694
 * @see index.html:3717
 * @see index.html:4668
 * @param {{row:number,startIndex:number,length:number}[]} segments
 * ⚠ moveId 는 **있을 때만, 맨 뒤에** 붙는다(2026-12-05, RM-76). 동작 목록에서 나온 배치가 그 동작의 id 를 들고 다녀
 *   이름이 같은 다른 동작과 섞이지 않게 한다. 맨 뒤라 moveId 가 없는 배치(루틴 · 이름 없는 블록)의 바이트는 그대로다.
 *
 * @param {{ groupId: string, name: string, category: string, pending?: boolean, type?: string, routineId?: string, moveId?: string }} meta
 * @param {(() => string) | { uid: () => string }} ids  uid 생성기. 도메인은 uid()를 직접 만들지 않는다
 * @param {{ subRow?: number, withSubRow?: boolean }} [options]
 * @returns {Placement[]}
 */
// @complexity time=O(n) space=O(n) cc=5
export function makeSegmentPlacements(segments, meta, ids, options = {}) {
  const { subRow = 0, withSubRow = true } = options;
  const nextId = typeof ids === 'function' ? ids : ids.uid;
  return segments.map(seg => ({
    id: nextId(),
    groupId: meta.groupId,
    name: meta.name,
    category: meta.category,
    ...(meta.pending ? { pending: true } : {}),
    ...(meta.type === 'routine' ? { type: 'routine', routineId: meta.routineId } : {}),
    row: seg.row,
    startIndex: seg.startIndex,
    length: seg.length,
    ...(withSubRow ? { subRow } : {}),
    ...(meta.moveId ? { moveId: meta.moveId } : {})
  }));
}

// ─────────────────────────────────────────────────────────────────────────────
// 배치 → 동작 잇기 (2026-12-05, RM-76)
//
// 배치는 동작의 id(moveId)를 들고 다닌다. 그런데 옛 파일 · 브라우저에 담긴 옛 상태 · 손으로 적어 놓은 블록에는
// moveId 가 없다. 그런 배치는 **이름이 같은 첫 동작**의 것으로 본다 — 이름 하나에 동작 하나였던 지금까지의
// 뜻과 같다. moveId 가 있어도 목록에 그 동작이 없으면(다른 프로젝트에서 붙여 넣은 조각 · 동작 목록 파일을
// 통째로 바꾼 뒤) 역시 이름으로 잇는다. 루틴 블록과 이름 없는 블록은 어느 동작의 것도 아니다.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 배치가 어느 동작의 것인지 알려 주는 함수를 만든다. 목록을 한 번 훑어 두고 배치마다 O(1) 로 답한다.
 * @param {{id:string,name:string}[]} library
 * @returns {(p: Placement) => string|null} 그 배치의 동작 id. 어느 동작의 것도 아니면 null
 */
// @complexity time=O(m) space=O(m) cc=8
export function moveOwnerOf(library) {
  const ids = new Set();
  const firstByName = new Map();
  for (const m of library || []) {
    ids.add(m.id);
    if (!firstByName.has(m.name)) firstByName.set(m.name, m.id);
  }
  return (p) => {
    if (!p || p.type === 'routine' || p.pending) return null;
    if (p.moveId && ids.has(p.moveId)) return p.moveId;
    return firstByName.has(p.name) ? firstByName.get(p.name) : null;
  };
}

/**
 * 배치마다 moveId 를 목록에 맞춰 적는다 — 옛 파일을 열 때의 이음(마이그레이션)이다.
 * 이름으로 이어지는 배치에는 그 동작의 id 를 맨 뒤 키로 붙이고, 어느 동작에도 닿지 않는 배치의 낡은 moveId 는 걷는다.
 * 이미 맞는 배치는 그 객체 그대로 둔다.
 * @param {Placement[]} placements
 * @param {{id:string,name:string}[]} library
 * @returns {Placement[]} 바뀐 것이 없으면 입력 배열을 그대로 돌려준다
 */
// @complexity time=O(n+m) space=O(n+m) cc=5
export function linkPlacementsToMoves(placements, library) {
  const ownerOf = moveOwnerOf(library);
  let changed = false;
  const next = (placements || []).map(p => {
    const owner = ownerOf(p);
    if ((p.moveId || null) === owner) return p;
    changed = true;
    const { moveId: _old, ...rest } = p;
    return owner ? { ...rest, moveId: owner } : rest;
  });
  return changed ? next : placements;
}

// ─────────────────────────────────────────────────────────────────────────────
// 전수 치환 — 한 동작의 이름/카테고리 (moveId 기준, RM-76)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 한 동작의 배치만 골라 고친다 — 동작 이름 · 카테고리 변경이 쓴다(2026-12-05, RM-76).
 * 고르는 기준은 moveOwnerOf 다: moveId 가 그 동작이거나, moveId 가 없는 옛 배치면 이름이 같은 **첫** 동작이 그 동작일 때.
 * 고친 배치에는 moveId 를 적는다 — 이름이 바뀌어도 그 뒤로 이 동작을 따라가게.
 * ⚠ 예전(원본 3120·3191·3273)에는 `p.name === move.name` 으로 골라, 같은 이름의 **다른** 동작 배치까지 바꿨다.
 * ⚠ 루틴 이름 변경(4686)은 이 함수가 아니다 — 그쪽은 routineId 로 골라 **제자리 변형**한다(domain/routines.js).
 * @param {Placement[]} placements
 * @param {{id:string,name:string}[]} library  고치기 **전**의 동작 목록
 * @param {string} moveId
 * @param {{name?:string, category?:string}} patch
 * @returns {Placement[]}
 */
// @complexity time=O(n+m) space=O(n+m) cc=3
export function rewriteMovePlacements(placements, library, moveId, patch) {
  const ownerOf = moveOwnerOf(library);
  return placements.map(p => {
    if (ownerOf(p) !== moveId) return p;
    const { moveId: _old, ...rest } = p;
    return { ...rest, ...patch, moveId };
  });
}

/**
 * 한 동작의 배치가 있는 행 목록(moveOwnerOf 기준). ⚠ 중복 제거 없음 — affectedRowsByMoveName 과 같은 꼴이다.
 * @param {Placement[]} placements
 * @param {{id:string,name:string}[]} library
 * @param {string} moveId
 * @returns {number[]}
 */
// @complexity time=O(n+m) space=O(n+m) cc=1
export function affectedRowsByMove(placements, library, moveId) {
  const ownerOf = moveOwnerOf(library);
  return placements.filter(p => ownerOf(p) === moveId).map(p => p.row);
}

// ─────────────────────────────────────────────────────────────────────────────
// 이름 없는 블록 (2026-09-12, 받아 적기)
//
// 영상을 보며 "지금 뭔가 했다"를 먼저 찍고 이름은 나중에 붙인다. 그 사이 동안 블록은 자리와 길이만
// 가진 채 표 위에 있다. 이름이 비어 있다는 사실을 `pending: true` 로 **명시**한다 — 빈 문자열만으로
// 판정하면 손상된 파일에서 이름이 날아간 배치와 구분되지 않고, 그러면 정규화가 지워야 할지 살려야
// 할지 알 수 없다.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 이름을 아직 안 붙인 블록인가.
 * @param {Placement} p
 * @returns {boolean}
 */
export function isPending(p) {
  return Boolean(p && p.pending);
}

/**
 * 이름 없는 블록의 groupId 들(등장 순, 중복 제거). 2단계의 "한 곳에서 이름 붙이기"가 읽을 목록이다.
 * @param {Placement[]} placements
 * @returns {string[]}
 */
export function pendingGroupIds(placements) {
  const seen = new Set();
  const out = [];
  for (const p of placements || []) {
    if (!isPending(p) || seen.has(p.groupId)) continue;
    seen.add(p.groupId);
    out.push(p.groupId);
  }
  return out;
}

/**
 * 표 위의 차례(행 → 칸)로 **지금 그룹의 다음(또는 앞) 이름 없는 그룹**의 groupId. 더 없으면 null (RM-15).
 *
 * `pendingGroupIds` 는 저장 차례다 — 받아 적기는 시간순으로 쌓지만, 옮기거나 붙여넣거나 마커를 블록으로 바꾸면
 * 저장 차례와 표 위 차례가 어긋난다. Tab 으로 줄줄이 채울 때 사람은 표를 읽는 차례로 가야 하므로 여기서 다시 세운다.
 * 그룹은 **첫 조각**(가장 앞의 row → startIndex)으로 줄 세운다 — 마디에 걸친 그룹도 한 번만 나온다.
 *
 * ⚠ 지금 그룹(`groupId`)은 이름 없는 것이 아니어도 된다 — Tab 은 이름을 붙인 **뒤에** 다음을 찾으므로 그때는 이미
 *   pending 이 아니다. 자기 자신은 결과에서 뺀다.
 * ⚠ 지금 그룹이 표에 없으면(지웠다 · 처음 연다) `next` 는 맨 앞의 `?`, `prev` 는 맨 뒤의 `?` 다.
 *
 * @param {Placement[]} placements
 * @param {string|null|undefined} groupId 지금 고른 그룹. 없으면 null
 * @param {'next'|'prev'} [dir]
 * @returns {string|null}
 */
// @complexity time=O(n log n) space=O(n) cc=9
export function adjacentPendingGroupId(placements, groupId, dir = 'next') {
  const firsts = new Map();                      // groupId → 첫 조각
  for (const p of placements || []) {
    const cur = firsts.get(p.groupId);
    if (!cur || p.row < cur.row || (p.row === cur.row && p.startIndex < cur.startIndex)) firsts.set(p.groupId, p);
  }
  const order = (a, b) => a.row - b.row || a.startIndex - b.startIndex;
  const pendings = [...firsts.values()].filter(p => isPending(p) && p.groupId !== groupId).sort(order);
  if (!pendings.length) return null;
  const here = groupId == null ? null : firsts.get(groupId) || null;
  if (dir === 'prev') {
    const before = here ? pendings.filter(p => order(p, here) < 0) : pendings;
    return before.length ? before[before.length - 1].groupId : null;
  }
  const after = here ? pendings.filter(p => order(p, here) > 0) : pendings;
  return after.length ? after[0].groupId : null;
}

/**
 * 그 그룹에 이름을 붙인다(pending 키는 사라진다). 이름이 비면 아무것도 하지 않는다 —
 * 지우는 것은 삭제이지 이름 붙이기가 아니다.
 * ⚠ moveId(RM-76): 동작 목록의 동작으로 이름을 붙이면 그 id 를 주고, 손으로 적은 글자면 주지 않는다 —
 *   주지 않으면 원래 있던 moveId 도 **걷는다**(이름이 바뀌었으니 옛 동작을 가리키면 안 된다).
 *   걷힌 배치는 moveOwnerOf 가 이름으로 이어 준다.
 * @param {Placement[]} placements
 * @param {string} groupId
 * @param {string} name
 * @param {string} [category]  주지 않으면 원래 카테고리를 그대로 둔다
 * @param {string} [moveId]    동작 목록의 동작으로 붙일 때 그 id
 * @returns {Placement[]} 바뀐 것이 없으면 입력 배열을 그대로 돌려준다
 */
// @complexity time=O(n) space=O(n) cc=6
export function nameGroup(placements, groupId, name, category, moveId) {
  const label = String(name == null ? '' : name).trim();
  if (!label) return placements;
  let touched = false;
  const next = (placements || []).map(p => {
    if (p.groupId !== groupId) return p;
    touched = true;
    const { pending, moveId: _old, ...rest } = p;
    return { ...rest, name: label, ...(category ? { category } : {}), ...(moveId ? { moveId } : {}) };
  });
  return touched ? next : placements;
}

// ─────────────────────────────────────────────────────────────────────────────
// 전체 밀기·당기기 — 받아 적은 뒤 타이밍을 통째로 고친다 (2026-09-20)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 보드의 **모든 배치**를 카운트 축에서 `delta` 만큼 옮긴다. 음수면 앞으로 당긴다.
 *
 * 받아 적기는 누른 자리를 가장 가까운 칸으로 붙이므로 앞뒤로 반 칸까지만 흡수한다
 * (domain/tempo.boundarySpanToCountRange). 곡이 빠르거나 그날 손이 늦으면 통째로 한두 칸이 밀리는데, 그때 블록을 하나씩 옮기는 대신
 * 표 전체를 같은 만큼 움직이는 길이다. 변환에 상수 보정을 박는 것과 다르다 — 이건 사람이
 * 결과를 보고 고치는 것이라, 제때 누른 표까지 함께 당겨지지 않는다.
 *
 * **그룹 단위로 다시 자른다.** 한 그룹이 마디 경계에 걸쳐 있으면 배치가 여러 조각인데,
 * 한 칸 옮기면 조각 나누는 자리도 달라진다(8칸 그룹이 2조각에서 3조각이 되기도 한다).
 * 그래서 조각의 row/startIndex 를 손대는 대신 **선형 카운트로 펴서 옮기고 다시 자른다.**
 *
 * ⚠ **하나라도 격자 밖으로 나가면 아무것도 옮기지 않는다**(`null`). 반만 옮기면 안무가
 *   소리 없이 잘린다 — 표 끝에서 밀면 마지막 동작이, 인트로 앞에서 당기면 첫 동작이 사라진다.
 *   호출부는 null 을 보고 "더 갈 곳이 없다"를 알린다.
 * ⚠ 인트로 행(row 0)은 격자 안이다. 메인 보드의 하한은 1행이 아니라 **0행**이고, 선형
 *   카운트로는 `-cols` 다(domain/tempo 머리말의 "intro 는 분기가 아니라 음수 구간").
 * ⚠ id 는 새로 받는다(조각 수가 달라질 수 있다). groupId·이름·카테고리·pending·subRow 는 살린다.
 *
 * @param {Placement[]} placements
 * @param {import('./grid.js').BoardGrid} board
 * @param {number} delta 옮길 카운트 수. `-1` 이면 한 칸 당기고 `+1` 이면 한 칸 민다
 * @param {(() => string) | { uid: () => string }} ids
 * @returns {Placement[]|null} 옮긴 배치 전부. 하나라도 밖으로 나가면 null
 */
export function shiftAllPlacements(placements, board, delta, ids) {
  const step = Math.trunc(Number(delta));
  if (!Number.isFinite(step) || step === 0) return placements;
  if (!placements.length) return placements;

  const cols = board.cols;
  const minLinear = (board.hasIntroRow ? 0 : 1) * cols - cols;   // 0행이면 -cols, 1행이면 0
  const maxLinear = board.rows * cols - 1;                        // 마지막 마디의 마지막 칸

  const out = [];
  for (const [groupId, segs] of groupsOf(placements)) {
    // 조각을 선형 카운트로 편다. 조각은 언제나 이어져 있다(makeSegmentPlacements 가 그렇게 만든다).
    const starts = segs.map(p => (p.row - 1) * cols + p.startIndex);
    const from = Math.min(...starts);
    const total = segs.reduce((n, p) => n + p.length, 0);
    const nextFrom = from + step;
    const nextTo = nextFrom + total - 1;
    if (nextFrom < minLinear || nextTo > maxLinear) return null;   // 하나라도 밖이면 전부 취소

    const head = segs[0];
    // ⚠ 조각 나누는 규칙은 grid.buildSegments 하나다 — 여기서 다시 적지 않는다.
    //   위에서 격자 안을 이미 확인했으므로 buildSegments 의 `row <= board.rows` 가 자르는 일은 없다.
    const start = cellOf(nextFrom, cols);
    const segments = buildSegments(start.row, start.index, total, board);
    out.push(...makeSegmentPlacements(
      segments,
      {
        groupId,
        name: head.name,
        category: head.category,
        ...(isPending(head) ? { pending: true } : {}),
        ...(head.type === 'routine' ? { type: 'routine', routineId: head.routineId } : {}),
        ...(head.moveId ? { moveId: head.moveId } : {})
      },
      ids,
      { subRow: head.subRow || 0 }
    ));
  }
  return out;
}
