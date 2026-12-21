// src/usecases/projectCommands.js — 저장 / 불러오기 / 부분 채우기 (usecases 계층)
//
// 원본 index.html 의 saveProjectFile(4038-4045) · saveMoveListFile(4047-4056) · saveCategoriesFile(4058-4066) ·
// mergeProjectData 절차부(4068-4071·4172-4179) · applyProjectData 절차부(4341-4342·4371-4386) ·
// handleProjectImport(4389-4406) · handleMergeImport(4408-4425) · handleMoveListImport(4427-4451) ·
// handleCategoryImport(4453-4479) · 최근목록 불러오기/삭제 콜백(4274-4281·4295-4308·4321-4335) ·
// savedSortMode 전환(2344-2355)에서 상태 전이 부분만 옮겼다.
// 파일 선택 껍데기(files[0] → text() → JSON.parse)와 localStorage 접근은 adapters 의 몫이다.

import { NONE, mergeDirty, boardOf, BOARD_MAIN, notice } from './store.js';
import { StorageError } from '../ports/storage.js';
import { DEFAULT_CATEGORIES } from '../domain/defaults.js';
import { normalize as normalizeCategories, categoryNames } from '../domain/categories.js';
import { normalizeLibrary } from '../domain/moves.js';
import { linkPlacementsToMoves } from '../domain/placements.js';
import { normalizeLinks, serializeLinks } from '../domain/links.js';
import { DOC_FIELDS } from '../domain/project/schema.js';
import { docView, writeDoc, docDirty } from './docFields.js';
import { LEGACY_FILE_VERSION } from '../domain/project/schema.js';
import { buildProjectFile, buildMoveListFile, buildCategoryFile } from '../domain/project/serialize.js';
import { normalizeProject } from '../domain/project/normalize.js';
import { migrateProjectFile } from '../domain/project/migrations.js';
import { mergeProject } from '../domain/project/merge.js';
import { str } from '../domain/strings.js';

/**
 * 이 파일의 커맨드가 받는 협력자. 전부 주입이다.
 * @typedef {Object} ProjectDeps
 * @property {ReturnType<import('./store.js').createStore>} store
 * @property {{ uid: () => string, now: () => number, nowIso: () => string, localDate?: () => string }} env
 *   ⚠ nowIso() 는 `new Date().toISOString()` 의 포트면이다. ports/env.js 의 counterEnv 에는 없으므로
 *     테스트는 `{ ...counterEnv(), nowIso: () => '2024-01-01T00:00:00.000Z' }` 로 감싸 넘겨라.
 *   ⚠ localDate() 는 이 기계의 지역 날짜 `YYYY-MM-DD` 다(RM-62). 이름 칸이 빈 저장의 기본 이름에만 쓴다 —
 *     빈 이름으로 저장하는 테스트는 `localDate: () => '2026-11-03'` 도 넘겨라.
 * @property {object} [dialogs]  ⚠ 2026-10-01(RM-04)부터 쓰지 않는다 — 실패는 Dirty.notify 로 돌려준다
 * @property {{ downloadJson: (payload: unknown, fileName: string) => unknown }} files
 * @property {{ saveRecents: (kind: RecentKind, list: unknown[]) => unknown,
 *              saveRoutineFavorites: (ids: Iterable<string>) => unknown,
 *              saveLinks: (links: object) => unknown }} storage
 *   ⚠ saveRoutineFavorites · saveLinks 와 동작/카테고리의 saveRecents 는 동기다(오늘 localStorage.setItem 그대로).
 *     실패는 던지거나 `{ ok:false }` 로 알린다 — 임포트 경로는 둘 다 오늘의 catch 와 같은 문구의 알림(Dirty.notify)으로 흡수한다.
 *   ⚠ 프로젝트의 saveRecents 는 2026-11-02(RM-33)부터 **Promise 를 돌려준다**(IndexedDB). 그 거부는 여기서 잡히지 않고
 *     돌려준 쪽(app/main 의 storage 다리)이 받아 따로 알린다 — 불러오기의 try 가 그것을 「올바른 프로젝트 파일이 아닙니다」로
 *     뭉개지 않게 하기 위해서다(persist 참고).
 * @property {(fileName: string) => void} [setProjectFileName]  원본 4379 `fileNameInput.value = …`
 * @property {(boardId: 'main'|'routine') => import('./store.js').Dirty|void} [commitHistory] 원본 saveHistory()
 */

/** @typedef {'projects'|'moves'|'categories'} RecentKind */

/**
 * 최근목록 상한. 프로젝트 10개, 동작목록·카테고리 각 3개(원본 4042·4053·4063).
 * ⚠ 프로젝트 항목은 메모리에서는 payload 를 품지만(이 세션에 저장 · 불러온 것), 담기는 자리(adapters/idbSnapshots)는
 *   목록과 내용을 갈라 둔다. 부팅 때 읽어 온 항목은 `data: null` 이고 열 때 이름으로 읽어 온다(app/main.openFromFolder).
 *   adapters/idbSnapshots.RECENT_LIMIT 가 같은 값이다 — 한쪽을 고치면 다른 쪽도.
 */
export const RECENT_LIMITS = Object.freeze({ projects: 10, moves: 3, categories: 3 });

/** 원본의 `new Date().toISOString()`. usecases 는 Date 를 쓸 수 없으므로 포트를 통한다. */
function nowIso(env) {
  if (!env || typeof env.nowIso !== 'function') {
    throw new TypeError('ProjectDeps.env.nowIso() 가 필요하다 — adapters/browser.js 의 browserEnv 가 제공한다');
  }
  return env.nowIso();
}

/**
 * 사람에게 보이는 날짜 — 이 기계의 지역 날짜 `YYYY-MM-DD`(RM-62).
 * ⚠ nowIso(env) 를 앞 열 글자로 자르지 않는다. 그것은 UTC 날짜라 한국 00:00~08:59 에는 어제다(개발 원칙 D-22).
 */
// @complexity time=O(1) space=O(1) cc=3
function localDate(env) {
  if (!env || typeof env.localDate !== 'function') {
    throw new TypeError('ProjectDeps.env.localDate() 가 필요하다 — adapters/browser.js 의 browserEnv 가 제공한다');
  }
  return env.localDate();
}

/** 원본 saveHistory() + updateHistoryButtons() 한 쌍. */
function commitMainHistory(deps) {
  const extra = typeof deps.commitHistory === 'function' ? deps.commitHistory(BOARD_MAIN) : null;
  return mergeDirty({ history: true }, extra);
}

/**
 * 히스토리·직렬화가 기대하는 **평평한 state 뷰**. store 는 보드를 boards.main 아래 두지만
 * 프로젝트 파일과 undo 스냅샷은 원본 state 의 평평한 모양(rows/cols/placements/moveLibrary/…)을 쓴다.
 * 링크 4필드는 최상위로 펼친다(저장 키 순서를 바꾸지 않기 위해).
 */
// @complexity time=O(n) space=O(n) cc=1
function mainView(state) {
  // 등록표의 모든 필드(docFields.docView) + 링크 4필드를 최상위로 펼친 것(buildProjectFile 의 입력 모양).
  // ⚠ 손으로 적던 때 phrasing 이 여기서 빠져 **파일에 실리지 않았다**(2026-09-28 에 RM-01 의 왕복 시험이 찾았다).
  const doc = docView(state);
  return { ...doc, ...doc.links };
}

/**
 * 판본 · 연습 기록의 꼬리를 buildProjectFile 에 넘기는 옵션(RM-29). 저장 · 작업 문서 두 길이 **같은 것을** 넘긴다 —
 * 한쪽만 넘기면 새로고침(작업 문서 되살리기)이나 파일 저장에서 판본이 조용히 샌다(등록표 밖이라 docFields 왕복 시험이 못 잡는다).
 * @param {object} state store.get()
 */
// @complexity time=O(1) space=O(1) cc=1
function historyOptions(state) {
  return { versions: state.versions, practiceLogs: state.practiceLogs, baseVersionId: state.versionBase };
}

/**
 * 지금 안무의 **파일 본문**(평평한 모양) — 판본을 뜰 때와 「지금 본문이 판본 어딘가에 남았나」를 잴 때 쓴다(usecases/versionCommands).
 * 파일 이름 · 시각 · 판본 꼬리는 싣지 않는다 — 안무 본문만이다.
 * @param {object} state store.get()
 * @returns {object}
 */
// @complexity time=O(n) space=O(n) cc=1
export function currentDocBody(state) {
  return buildProjectFile(mainView(state), { favoriteRoutineIds: state.favorites.routineIds });
}

/**
 * 파일 본문(평평한 모양)을 지금 안무표로 연다 — **판본 열기 전용**(RM-29). 전체 불러오기와 같은 길(applyProjectData)이라
 * 선택이 비고 되돌리기에 한 단계가 쌓인다. 다른 것은 둘: 판본 · 기록 목록을 그대로 두고, 이름칸을 건드리지 않는다.
 * @param {ProjectDeps} deps
 * @param {object} body
 * @returns {import('./store.js').Dirty}
 */
// @complexity time=O(n) space=O(n) cc=1
export function openDocBody(deps, body) {
  return applyProjectData(deps, body, { withHistory: false, keepName: true });
}

// ─────────────────────────────────────────────────────────────────────────────
// 작업 중인 문서 — 새로고침해도 이어진다 (2026-09-20)
//
// 지금까지 앱은 **끄면 잊었다.** `프로젝트 저장` 을 누르지 않고 새로고침하면 안무표도, 방금
// 고른 영상도, 찍어 둔 박자와 마커도 사라졌다. 영상을 보며 받아 적는 일은 길게 이어지는 작업이라
// 그 사이의 새로고침 한 번이 그날의 일을 지웠다.
//
// 그래서 **파일과 같은 모양**(buildProjectFile)으로 한 벌을 늘 담아 둔다. 새 포맷을 만들지 않는
// 것이 요점이다 — 담는 것과 저장하는 것이 다른 모양이면 한쪽만 고치는 날이 오고, 그날 복원은
// 조용히 어긋난다. 담는 자리는 호출부가 정한다(서버가 있으면 서버, 없으면 브라우저).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 지금 상태를 **프로젝트 파일과 같은 모양**으로 뜬다. 저장하지 않는다 — 바이트만 만든다.
 *
 * ⚠ `saveProject` 와 같은 buildProjectFile 을 쓴다. 담아 둔 것을 되살리는 길이 곧 파일을 여는
 *   길이므로(loadProjectFromRecent), 두 모양이 어긋나면 복원이 실패한다.
 * ⚠ 최근 목록을 건드리지 않는다. 자동으로 담는 것은 「저장했다」가 아니다.
 *
 * @param {ProjectDeps} deps
 * @param {{ fileName?: string }} [options] 지금 이름칸의 값. 비어 있으면 파일에도 빈 이름이 간다
 * @returns {object} buildProjectFile 의 결과
 */
export function draftSnapshot(deps, options = {}) {
  const { store, env } = deps;
  const state = store.get();
  const raw = typeof options.fileName === 'string' ? options.fileName : '';
  return buildProjectFile(mainView(state), {
    fileName: raw.trim(),
    savedAt: nowIso(env),
    favoriteRoutineIds: state.favorites.routineIds,
    ...historyOptions(state)      // RM-29 — 새로고침해도 판본 · 기록이 이어진다
  });
}

/**
 * 담아 둔 것을 되살린다. **파일을 여는 것과 같은 길**을 탄다(loadProjectFromRecent).
 * ⚠ 되살릴 것이 없거나 모양이 아니면 아무 일도 하지 않는다 — 깨진 것을 반쯤 열면 더 나쁘다.
 * ⚠ **더 새 판이 담은 것이면 `blocked` 로 알린다**(2026-09-22). 호출부는 그때 담기를 켜지 **않는다** —
 *   못 읽는 것을 읽은 척하고 1.2초 뒤에 덮어쓰면 그것이 곧 데이터 손실이다. 이 한 가지가
 *   미래 스키마 거절이 실제로 막는 손실 경로다.
 * @param {ProjectDeps} deps
 * @param {any} data
 * @returns {import('./store.js').Dirty & {blocked?:boolean}}
 */
export function restoreDraft(deps, data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.placements)) return NONE;
  const read = readProjectData(data, deps.env);
  if (!read.ok) return { ...NONE, blocked: true, notify: notice('block', read.message) };
  return applyProjectData(deps, read.data);
}

/**
 * 저장소가 `{ ok:false }` 로 실패를 알리면 오늘 throw 가 잡히던 자리와 같게 예외로 바꾼다.
 * ⚠ **Promise 는 그대로 돌려준다**(RM-33). 비동기 저장(프로젝트 최근 목록 → IndexedDB)의 거부는 이 함수를 지나
 *   같은 try 로 들어오지 않는다 — 들어오게 하면 안무표는 이미 열렸는데 「올바른 프로젝트 파일이 아닙니다」가 뜨고,
 *   기다리게 하면 커맨드가 비동기가 되어 렌더 순서가 밀린다. 거부는 돌려준 쪽(storage 다리)이 받아 알린다.
 */
// @complexity time=O(1) space=O(1) cc=5
function persist(result, what) {
  if (result && typeof result.then === 'function') return result;
  if (result && typeof result === 'object' && result.ok === false) {
    throw new StorageError(result.code || 'UNAVAILABLE', `${what} 저장 실패`, result.cause);
  }
  return result;
}

/**
 * 최근 프로젝트 목록을 브라우저에 담지 못했을 때의 알림(RM-33, 2026-11-02).
 * 「무엇이 안 됐고 무엇은 됐는지」를 함께 말한다 — 파일은 이미 받아졌거나 열렸고, 빠진 것은 목록의 한 줄뿐이다.
 * ⚠ 불러오기 경로의 「올바른 프로젝트 파일이 아닙니다」와 섞지 않는다 — 그것은 파일이 틀렸을 때의 말이다.
 * @param {{code?: string}|null|undefined} err StorageError(QUOTA_EXCEEDED · UNAVAILABLE …)
 * @returns {import('./store.js').Notice}
 */
// @complexity time=O(1) space=O(1) cc=2
export function recentsStoreFailedNotice(err) {
  const why = err && err.code === 'QUOTA_EXCEEDED' ? '저장 공간이 가득 차' : '저장소를 쓸 수 없어';
  return notice('toast', `${why} 최근 프로젝트 목록을 이 브라우저에 담지 못했습니다 — 파일은 받아졌고 안무표도 그대로입니다.`);
}

/**
 * 최근목록 맨 앞에 넣고 같은 이름을 지운 뒤 상한만큼 자른다(4042·4053·4063·4398·4417·4443·4471).
 * ⚠ **임포트와 저장 경로 전용**이다. 최근목록에서 항목을 여는 경로는 목록을 건드리지 않는다 —
 *   통합하면 항목을 열 때마다 순서가 맨 앞으로 바뀐다(원본에 없는 동작).
 * @returns {import('./store.js').Dirty}
 */
function pushRecent(deps, kind, entry) {
  const { store, storage } = deps;
  const list = [entry, ...store.get().recents[kind].filter(f => f.fileName !== entry.fileName)]
    .slice(0, RECENT_LIMITS[kind]);
  store.patch('recents', { [kind]: list });
  persist(storage.saveRecents(kind, list), kind);
  return { savedLists: [kind] };
}

/**
 * 더 새 판의 앱이 쓴 파일을 만났을 때의 문구(2026-09-22).
 * 「무엇이 왜 안 되고 무엇을 하면 되는지」 셋을 한 문장에 담는다 — 새로고침이 실제 해결책이다.
 */
export const FUTURE_FILE_MESSAGE =
  '이 파일은 더 새 판의 앱에서 저장됐습니다. 지금 앱으로 열면 새 필드가 사라지므로 열지 않았습니다 — '
  + '페이지를 새로고침해 최신 앱으로 여세요.';

/** 임포트한 파일 이름에서 확장자를 뗀다(4396·4415·4440·4468). 파일의 **원래 이름**을 넘겨라. */
function baseName(fileName) {
  return String(fileName == null ? '' : fileName).replace(/\.[^.]+$/, '');
}

/**
 * 역직렬화 경계에서 **정확히 한 번** 마이그레이션을 태운다.
 *
 * 배선 지점 3곳: 전체 임포트(4394) · 부분 임포트(4413) · 최근목록 항목 로드(4274-4275).
 * ⚠ 세 번째를 빠뜨리면 임포트가 최근목록에 v2 를 넣는데 로드는 v1 로 읽어
 *   choreo_saved_files 안에서 두 포맷이 섞인다.
 * ⚠ **미래 스키마는 거절한다**(2026-09-22 배선). `domain/project/migrations.js` 의 설계 원칙 3 —
 *   "열고 다시 저장하는 순간 다운그레이드로 필드가 소멸한다" — 이 도메인에만 있고 여기서는 날값을
 *   통과시켜 문이 열려 있었다. 폰의 캐시된 옛 앱이 PC 가 쓴 새 파일을 열어 담는 순간 새 필드가
 *   조용히 사라지는 순서가 실제로 가능하다(같은 서버를 둘이 보는 설계다).
 * ⚠ **판 번호가 없거나 모르는 판이면 거절한다**(RM-77, 2026-12-05). 앱은 처음 판부터 모든 파일에 양의 정수 version 을
 *   박았으니, 없는 것은 남의 JSON 이고(NO_VERSION) 모양이 틀린 것은 어느 규칙으로 읽을지 모른다(UNKNOWN_VERSION).
 *   그전에는 v1 로 쳐서 열어, `placements` · `moveLibrary` 배열만 있으면 지금 안무표를 통째로 갈아엎었다.
 *   거절한 파일은 최근 목록에도 넣지 않는다 — 호출부 넷이 `!read.ok` 에서 바로 돌아간다(더 새 판과 같은 길).
 * ⚠ NOT_AN_OBJECT · NO_MIGRATION_PATH 는 **여전히 날값을 통과**시킨다 — 뒤의 정규화가 「잘못된 프로젝트 파일 형식입니다.」로
 *   거르는 오늘 길 그대로다(형식이 틀린 파일도 최근 목록에 들어가던 비대칭은 RM-83 이 걷었다 — 그 거절에 REJECTED 표지를 단다).
 * ⚠ 되펼치는 한 줄 `{ ...res.value, ...res.value.doc }` 은 v2 문서를 v1 진입 규약(평평한 최상위)으로
 *   되돌린다. v2 는 링크 4필드 미러를 최상위에 유지하므로 applyLinksData 도 그대로 먹는다.
 * @returns {{ok:true, data:any}|{ok:false, message:string}}
 */
// @complexity time=O(m) space=O(n) cc=5
function readProjectData(raw, env) {
  const res = migrateProjectFile(raw, { now: () => nowIso(env) });
  if (res.ok) return { ok: true, data: { ...res.value, ...res.value.doc } };
  if (res.code === 'FUTURE_SCHEMA') return { ok: false, message: FUTURE_FILE_MESSAGE };
  if (res.code === 'NO_VERSION') return { ok: false, message: str('file.notChoreo') };          // RM-77
  if (res.code === 'UNKNOWN_VERSION') return { ok: false, message: str('file.unknownVersion') }; // RM-77
  return { ok: true, data: raw };
}

// ─────────────────────────────────────────────────────────────────────────────
// 저장
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 프로젝트 파일 저장(saveProjectFile 4038-4045).
 * ⚠ 내려받기(4041)가 최근목록 쓰기(4043)보다 **먼저**다. 쿼터가 차면 "파일은 받아졌는데 목록엔 없음"이
 *   되는데 그게 오늘 동작이다.
 * ⚠ 기본 파일명의 날짜는 env.localDate()(지역 날짜), payload.savedAt 은 env.nowIso()(UTC ISO)다.
 *   원본은 둘 다 `new Date().toISOString()` 에서 잘라 0~9시(KST)에 이름이 어제로 붙었다(RM-62).
 * @see index.html:4038
 * @param {ProjectDeps} deps
 * @param {{ fileName?: string }} [options] fileNameInput 의 날값
 * @returns {import('./store.js').Dirty}
 */
// @complexity time=O(n) space=O(n) cc=3
export function saveProject(deps, options = {}) {
  const { store, env, files } = deps;
  const state = store.get();
  const raw = typeof options.fileName === 'string' ? options.fileName : '';
  const fileName = (raw.trim() || `project_${localDate(env)}`).replace(/\.+$/g, '');
  const payload = buildProjectFile(mainView(state), {
    fileName,
    savedAt: nowIso(env),
    favoriteRoutineIds: state.favorites.routineIds,
    ...historyOptions(state)      // RM-29 — 판본 · 기록이 있을 때만 꼬리가 붙고 version 이 3 이 된다
  });
  files.downloadJson(payload, `${fileName}-project.json`);
  return pushRecent(deps, 'projects', { fileName, savedAt: payload.savedAt, data: payload });
}

/**
 * 동작목록 파일 저장(saveMoveListFile 4047-4056). moves 는 이름순, categories 는 키순으로 나간다.
 * @see index.html:4047
 * @param {ProjectDeps} deps
 * @param {{ fileName?: string }} [options] moveListFileNameInput 의 날값
 * @returns {import('./store.js').Dirty}
 */
// @complexity time=O(n) space=O(n) cc=3
export function saveMoveList(deps, options = {}) {
  const { store, env, files } = deps;
  const state = store.get();
  const raw = typeof options.fileName === 'string' ? options.fileName : '';
  const fileName = (raw.trim() || `moves_${localDate(env)}`).replace(/\.+$/g, '');
  const payload = buildMoveListFile(
    { moveLibrary: state.library, categories: state.categories },
    { fileName, savedAt: nowIso(env) }
  );
  files.downloadJson(payload, `${fileName}-moves.json`);
  return pushRecent(deps, 'moves', { fileName, savedAt: payload.savedAt, data: payload });
}

/**
 * 카테고리 파일 저장(saveCategoriesFile 4058-4066).
 * @see index.html:4058
 * @param {ProjectDeps} deps
 * @param {{ fileName?: string }} [options] categoryFileNameInput 의 날값
 * @returns {import('./store.js').Dirty}
 */
// @complexity time=O(n) space=O(n) cc=3
export function saveCategories(deps, options = {}) {
  const { store, env, files } = deps;
  const state = store.get();
  const raw = typeof options.fileName === 'string' ? options.fileName : '';
  const fileName = (raw.trim() || `categories_${localDate(env)}`).replace(/\.+$/g, '');
  const payload = buildCategoryFile({ categories: state.categories }, { fileName, savedAt: nowIso(env) });
  files.downloadJson(payload, `${fileName}-categories.json`);
  return pushRecent(deps, 'categories', { fileName, savedAt: payload.savedAt, data: payload });
}

// ─────────────────────────────────────────────────────────────────────────────
// 전체 불러오기
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 형식이 틀려 **거절한** 불러오기 결과에 다는 표지(RM-83, 2026-12-21). Dirty 의 모양은 그대로 두고(assertDirty 가
 * 모르는 키를 막는다) 그 객체만 기억한다 — 파일에서 여는 두 길이 이 표지를 보고 최근 목록에 넣지 않는다.
 * ⚠ mergeDirty 는 새 객체를 돌려주므로 합치기 **전에** 잰다.
 * @type {WeakSet<object>}
 */
const REJECTED = new WeakSet();

// @complexity time=O(1) space=O(1) cc=1
function rejectInvalidFormat() {
  const dirty = { notify: notice('block', '잘못된 프로젝트 파일 형식입니다.') };
  REJECTED.add(dirty);
  return dirty;
}

/**
 * applyProjectData(4341-4387)의 절차부. 마이그레이션은 이미 끝난 데이터를 받는다.
 *
 * 순서가 곧 계약이다(4342 → 4386):
 *   ① normalizeProject 가 null → '잘못된 프로젝트 파일 형식입니다.'(block) 만 돌려주고 아무것도 안 한다
 *   ② rows·cols·categories·moveLibrary·placements·routines·favoriteRoutineIds 일곱을 대입
 *   ③ ⚠ routines 유무 **두 갈래 모두에서** saveRoutineFavorites() (4373·4377)
 *   ④ fileNameInput.value = fileName (4379)
 *   ④' media 대입 — 신설(2026-09). 원본 대응 줄이 없다. `부분 채우기` 에는 **없다**
 *   ⑤ applyLinksData(data) — 링크 정규화 + choreo_links 저장 + 링크바 렌더 (4380)
 *   ⑥ 렌더 5종(4381-4385) ⑦ saveHistory() (4386)
 * ⚠ renderCategoryOptions 는 categories 대입 **직후**(4346)라 항상 함께 더러워진다.
 */
// @complexity time=O(n) space=O(n) cc=6
function applyProjectData(deps, data, options = {}) {
  const { withHistory = true, keepName = false } = options;
  const { store, env, storage } = deps;
  const normalized = normalizeProject(data, { ids: env, defaultCategories: DEFAULT_CATEGORIES });
  if (!normalized) return rejectInvalidFormat();                     // 4342 — RM-83 표지

  // 등록표의 필드를 한 번에 쓴다(docFields.writeDoc — 보드 칸은 setBoard, 나머지는 update). 원본 대응 줄:
  // rows 4343 · cols 4344 · categories 4345 · library 4347 · placements 4349-4361 · routines 4363-4375.
  // media · phrasing · stepTodos 는 신설이라 원본 대응 줄이 없다 — 없는 옛 파일은 기본값으로 떨어지므로 열리는 모습이 같다.
  // ⚠ 링크는 여기서 쓰지 않는다 — 아래 applyLinksData 가 항목까지 정규화하고 즉시 저장한다(4380).
  // ⚠ 손으로 적던 때 phrasing 이 여기서 빠져 **열어도 돌아오지 않았다**(2026-09-28 에 RM-01 의 왕복 시험이 찾았다).
  const fields = {};
  for (const key of DOC_FIELDS) if (key !== 'links') fields[key] = normalized[key];
  // ⚠ 선택도 함께 비운다(RM-03) — Undo 복원(historyCommands.restoreMain)과 같은 자리·같은 방식이다.
  //   원본은 비우지 않아, 열기 전에 고른 블록을 가리키는 선택이 남고 `루틴으로 편성 (2)` 가 떠 있었다.
  //   부분 채우기(mergeProjectData)는 기존 블록이 남으므로 선택을 건드리지 않는다.
  // 판본 · 기록(RM-29)은 등록표 밖이라 여기서 따로 쓴다. 파일을 열면 그 파일의 것으로 갈아 끼우고(없으면 빈 목록),
  // 판본을 열 때(openDocBody)는 **그대로 둔다** — 판본 하나를 열었다고 다른 판본과 기록이 사라지면 안 된다.
  const history = withHistory
    ? { versions: normalized.versions, practiceLogs: normalized.practiceLogs, versionBase: normalized.baseVersionId }
    : {};
  writeDoc(store, fields, { selection: new Set(), selectionAnchor: null, ...history });   // RM-14 — 앵커도 비운다
  if (withHistory) store.patch('session', { versionSig: '' });
  store.patch('session', { partFolds: new Set() });   // RM-23 — 접힘은 화면의 일이다. 다른 안무표를 열면 모두 펴진다
  store.patch('favorites', { routineIds: normalized.favoriteRoutineIds }); // 4372·4376
  storage.saveRoutineFavorites([...normalized.favoriteRoutineIds]);  // 4373·4377 (두 갈래 모두)

  if (!keepName && typeof deps.setProjectFileName === 'function') {
    deps.setProjectFileName(normalized.fileName);                    // 4379
  }

  // applyLinksData(4380 → 5118-5127): 항목까지 정규화하고(id 없으면 발급) 즉시 저장한다
  const links = normalizeLinks(data, { normalizeCustomItems: true, ids: env });
  store.update({ links });
  storage.saveLinks(serializeLinks(links));                          // 5125 saveLinks()

  // 다시 그릴 것 — 필드마다의 dirty(docFields)를 합친 것 + 툴바(4381 syncBoardSizeUI → boardColsInput.value / boardTitle).
  // 원본 대응: categorySelect 4346 · links 5126 · layout 4381 · legend 4382 · palette 4383 · boards 4384 · routineList 4385.
  // ⚠ 손으로 적던 때 phrasing 이 빠져, 불러온 프레이즈 표시가 행에 다시 입혀지지 않았다(boards.skeleton 이 dataset 을 날린다).
  const dirty = { ...docDirty(), selection: true, toolbar: true, versions: true };
  return mergeDirty(dirty, commitMainHistory(deps));                 // 4386
}

/**
 * 파일에서 전체 불러오기(handleProjectImport 4389-4406).
 *
 * ⚠ 형식이 틀려 거절한 파일은 최근목록에 **넣지 않는다**(RM-83, 2026-12-21). 원본은 applyProjectData 안의 alert 로
 *   되돌아온 뒤에도 4396-4400 을 계속 실행해, 다시 눌러도 같은 오류가 나는 항목이 정상 항목을 밀어냈다.
 * ⚠ catch 는 오늘 JSON.parse 와 localStorage.setItem 을 함께 감싸던 것이다(4401-4403).
 *   파싱은 어댑터가 하므로 여기서는 저장 실패가 같은 문구로 흡수된다.
 * @see index.html:4389
 * @param {ProjectDeps} deps
 * @param {{ data: unknown, fileName: string }} input  fileName 은 확장자를 포함한 **원래 파일 이름**
 * @returns {import('./store.js').Dirty}
 */
// @complexity time=O(n) space=O(n) cc=6
export function loadProjectFromFile(deps, input) {
  let dirty = NONE;
  try {
    const read = readProjectData(input.data, deps.env);              // 4394 (+ 마이그레이션)
    if (!read.ok) return { ...NONE, notify: notice('block', read.message) };
    const data = read.data;
    const applied = applyProjectData(deps, data);                    // 4395
    if (REJECTED.has(applied)) return applied;                       // RM-83 — 거절한 파일은 최근목록에 넣지 않는다
    dirty = mergeDirty(dirty, applied);
    const fileName = baseName(input.fileName);                       // 4396
    const savedAt = data && data.savedAt ? data.savedAt : nowIso(deps.env); // 4397
    dirty = mergeDirty(dirty, pushRecent(deps, 'projects', { fileName, savedAt, data })); // 4398-4400
  } catch {
    dirty = mergeDirty(dirty, { notify: notice('block', '올바른 프로젝트 파일이 아닙니다.') });            // 4402
  }
  return dirty;
}

/**
 * 최근 프로젝트 항목으로 전체 불러오기(renderSavedList 의 '전체 불러오기' 4275).
 * ⚠ 최근목록을 건드리지 않는다 — 임포트 경로와 통합하지 말 것.
 * @see index.html:4275
 * @param {ProjectDeps} deps
 * @param {unknown} data  최근목록 항목의 data
 * @returns {import('./store.js').Dirty}
 */
export function loadProjectFromRecent(deps, data) {
  const read = readProjectData(data, deps.env);
  if (!read.ok) return { ...NONE, notify: notice('block', read.message) };
  return applyProjectData(deps, read.data);
}

// ─────────────────────────────────────────────────────────────────────────────
// 부분 채우기(병합)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * mergeProjectData(4068-4180)의 절차부.
 *
 * ⚠ 진입 엄격도가 전체 불러오기와 다르다: placements 가 배열이기만 하면 통과한다(4069).
 * ⚠ 도메인이 돌려준 categories·moveLibrary·routines·placements **넷 다** 대입해야 원본과 같다.
 * ⚠ 알림이 **맨 마지막**이다(4174-4179: 렌더 5종 → saveHistory → alert). presenter 가 notify 를
 *   마지막에 적용하므로 Dirty.notify 로 실으면 이 순서가 지켜진다. 「병합 완료」는 참고(status) 급이다.
 * ⚠ '잘못된 프로젝트 파일 형식입니다.'(4069)는 원본이 즉시 alert 했다. 실패하면 다른 것을 아무것도
 *   그리지 않으므로 Dirty.notify 로 옮겨도 뜨는 순서가 같다(RM-04) — 막는(block) 급이다.
 */
// @complexity time=O(n) space=O(n) cc=3
function mergeProjectData(deps, data) {
  const { store, env } = deps;
  const state = store.get();
  const main = boardOf(state, BOARD_MAIN);
  const res = mergeProject({
    rows: main.rows,
    cols: main.cols,
    categories: state.categories,
    moveLibrary: state.library,
    routines: state.routines,
    placements: main.placements
  }, data, { ids: env });

  if (!res.ok) return rejectInvalidFormat();                         // 4069 — RM-83 표지

  store.setBoard(BOARD_MAIN, { placements: res.placements });        // 4169
  store.update({
    categories: res.categories,                                      // 4073
    library: res.moveLibrary,                                        // 4079
    routines: res.routines                                           // 4106
  });

  const total = res.added + res.stacked;                             // 4176
  const message = `병합 완료: ${total}개 그룹 배치됨`
    + (res.stacked ? ` (${res.stacked}개 충돌 → 아래 레이어)` : ''); // 4177-4178

  const dirty = {
    categorySelect: true,                                            // 4174
    legend: true,                                                    // 4174
    palette: true,                                                   // 4174
    boards: { [BOARD_MAIN]: { rows: 'all', skeleton: true } },        // 4174 renderBoard(true)
    routineList: true                                                // 4175
  };
  return mergeDirty(
    mergeDirty(dirty, commitMainHistory(deps)),                      // 4175 saveHistory
    { notify: notice('status', message) }                            // 4179 (반드시 마지막)
  );
}

/**
 * 파일에서 부분 채우기(handleMergeImport 4408-4425). 최근목록 맨 앞에 넣는 것도 임포트 경로 전용이다.
 * ⚠ 형식이 틀려 거절한 파일은 최근목록에 넣지 않는다(RM-83) — 전체 불러오기와 같다.
 * @see index.html:4408
 * @param {ProjectDeps} deps
 * @param {{ data: unknown, fileName: string }} input  fileName 은 확장자 포함 원래 파일 이름
 * @returns {import('./store.js').Dirty}
 */
// @complexity time=O(n) space=O(n) cc=6
export function mergeProjectFromFile(deps, input) {
  let dirty = NONE;
  try {
    const read = readProjectData(input.data, deps.env);              // 4413 (+ 마이그레이션)
    if (!read.ok) return { ...NONE, notify: notice('block', read.message) };
    const data = read.data;
    const merged = mergeProjectData(deps, data);                     // 4414
    if (REJECTED.has(merged)) return merged;                         // RM-83 — 거절한 파일은 최근목록에 넣지 않는다
    dirty = mergeDirty(dirty, merged);
    const fileName = baseName(input.fileName);                       // 4415
    const savedAt = data && data.savedAt ? data.savedAt : nowIso(deps.env); // 4416
    dirty = mergeDirty(dirty, pushRecent(deps, 'projects', { fileName, savedAt, data })); // 4417-4419
  } catch {
    dirty = mergeDirty(dirty, { notify: notice('block', '올바른 프로젝트 파일이 아닙니다.') });            // 4421
  }
  return dirty;
}

/**
 * 최근 프로젝트 항목으로 부분 채우기(renderSavedList 의 '부분 불러오기' 4274).
 * ⚠ 매니페스트 exports 에 빠져 있던 항목이다 — 이게 없으면 최근목록의 '부분 불러오기' 버튼이 배선되지 않는다.
 * @see index.html:4274
 * @param {ProjectDeps} deps
 * @param {unknown} data
 * @returns {import('./store.js').Dirty}
 */
export function mergeProjectFromRecent(deps, data) {
  const read = readProjectData(data, deps.env);
  if (!read.ok) return { ...NONE, notify: notice('block', read.message) };
  return mergeProjectData(deps, read.data);
}

// ─────────────────────────────────────────────────────────────────────────────
// 동작목록 / 카테고리 파일
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 동작목록 적용 공통부(4433-4439 ≡ 4297-4300).
 * ⚠ categories 는 파일에 있을 때만 갈아끼운다. 그 다음에야 normalizeLibrary 가 불리는 순서가
 *   fallback 카테고리를 결정한다(원본이 전역 state.categories 를 읽던 순서 그대로).
 * ⚠ renderBoard(true) 가 포함된다(4438·4300) — 동작 이름만 바뀌어도 보드를 통째로 다시 그린다.
 */
function applyMoveListData(deps, data, rawMoves) {
  const { store, env } = deps;
  if (data && data.categories) {
    store.update({ categories: normalizeCategories(data.categories) }); // 4433·4297
  }
  const categories = store.get().categories;
  store.update({ library: normalizeLibrary(rawMoves, categories, env) }); // 4435·4299
  // 목록을 통째로 바꿨으니 배치의 moveId 를 새 목록에 다시 잇는다(RM-76) — 새 목록에 없는 id 는 이름으로 이어진다.
  const main = boardOf(store.get(), BOARD_MAIN);
  const linked = linkPlacementsToMoves(main.placements, store.get().library);
  if (linked !== main.placements) store.setBoard(BOARD_MAIN, { placements: linked });

  const dirty = {
    categorySelect: true,                                            // 4434·4298
    legend: true,                                                    // 4436·4300
    palette: true,                                                   // 4437·4300
    boards: { [BOARD_MAIN]: { rows: 'all', skeleton: true } }         // 4438·4300
  };
  return mergeDirty(dirty, commitMainHistory(deps));                  // 4439·4300
}

/**
 * 파일에서 동작목록 불러오기(handleMoveListImport 4427-4451).
 * ⚠ 최상위가 **바레 배열**인 파일도 받아준다(4435). 이 관용은 임포트 경로 전용이며
 *   최근목록 로드(4299)에는 없다 — 합치지 말 것.
 * ⚠ 최근목록에 넣는 snapshot(4442)은 buildMoveListFile 과 **다르다**: 정렬하지 않고 현재 상태를
 *   그대로 담는다. 그래서 serialize.js 를 쓰지 않고 여기서 리터럴로 만든다.
 * @see index.html:4427
 * @param {ProjectDeps} deps
 * @param {{ data: unknown, fileName: string }} input
 * @returns {import('./store.js').Dirty}
 */
export function loadMoveListFromFile(deps, input) {
  const { store, env } = deps;
  let dirty = NONE;
  try {
    const data = input.data;
    const rawMoves = Array.isArray(data) ? data : ((data && (data.moves || data.moveLibrary)) || []); // 4435
    dirty = mergeDirty(dirty, applyMoveListData(deps, data, rawMoves));

    const fileName = baseName(input.fileName);                       // 4440
    const savedAt = (data && data.savedAt) || nowIso(env);           // 4441
    const state = store.get();
    const snapshot = {                                               // 4442
      version: LEGACY_FILE_VERSION,
      savedAt,
      fileName,
      categories: state.categories,
      moves: state.library
    };
    dirty = mergeDirty(dirty, pushRecent(deps, 'moves', { fileName, savedAt, data: snapshot })); // 4443-4445
  } catch {
    dirty = mergeDirty(dirty, { notify: notice('toast', '동작 파일을 읽을 수 없습니다.') });               // 4447
  }
  return dirty;
}

/**
 * 최근 동작목록 항목 불러오기(renderSavedMoveList 4295-4301). 목록을 건드리지 않는다.
 * @see index.html:4295
 * @param {ProjectDeps} deps
 * @param {any} data
 * @returns {import('./store.js').Dirty}
 */
export function loadMoveListFromRecent(deps, data) {
  const rawMoves = (data && (data.moves || data.moveLibrary)) || [];  // 4299 (바레 배열 관용 없음)
  return applyMoveListData(deps, data, rawMoves);
}

/**
 * 카테고리 적용 공통부(4459-4467 ≡ 4323-4328).
 * ⚠ `data.categories || data` — 카테고리 사전만 든 파일도 받는다(4459·4323).
 * ⚠ 동작 라이브러리를 새 사전 기준으로 다시 정규화하고(4461·4325), 보드 배치의 category 도
 *   없는 키면 첫 카테고리로 되돌린다(4462-4463·4326-4327).
 */
function applyCategoryData(deps, data) {
  const { store, env } = deps;
  const categories = normalizeCategories((data && data.categories) || data); // 4459·4323
  store.update({ categories });
  store.update(s => ({ library: normalizeLibrary(s.library, categories, env) })); // 4461·4325

  const fallback = categoryNames(categories)[0];                     // 4462·4326
  const main = boardOf(store.get(), BOARD_MAIN);
  store.setBoard(BOARD_MAIN, {
    placements: main.placements.map(p => ({                          // 4463·4327
      ...p,
      category: categories[p.category] ? p.category : fallback
    }))
  });

  const dirty = {
    categorySelect: true,                                            // 4460·4324
    legend: true,                                                    // 4464·4328
    palette: true,                                                   // 4465·4328
    boards: { [BOARD_MAIN]: { rows: 'all', skeleton: true } }         // 4466·4328
  };
  return mergeDirty(dirty, commitMainHistory(deps));                  // 4467·4328
}

/**
 * 파일에서 카테고리 불러오기(handleCategoryImport 4453-4479).
 * ⚠ 최근목록 snapshot(4470)도 정렬 없이 현재 사전을 그대로 담는다(buildCategoryFile 과 다르다).
 * @see index.html:4453
 * @param {ProjectDeps} deps
 * @param {{ data: unknown, fileName: string }} input
 * @returns {import('./store.js').Dirty}
 */
export function loadCategoriesFromFile(deps, input) {
  const { store, env } = deps;
  let dirty = NONE;
  try {
    const data = input.data;
    dirty = mergeDirty(dirty, applyCategoryData(deps, data));

    const fileName = baseName(input.fileName);                       // 4468
    const savedAt = (data && data.savedAt) || nowIso(env);           // 4469
    const snapshot = {                                               // 4470
      version: LEGACY_FILE_VERSION,
      savedAt,
      fileName,
      categories: store.get().categories
    };
    dirty = mergeDirty(dirty, pushRecent(deps, 'categories', { fileName, savedAt, data: snapshot })); // 4471-4473
  } catch {
    dirty = mergeDirty(dirty, { notify: notice('toast', '카테고리 파일을 읽을 수 없습니다.') });           // 4475
  }
  return dirty;
}

/**
 * 최근 카테고리 항목 불러오기(renderSavedCategoryList 4321-4329). 목록을 건드리지 않는다.
 * @see index.html:4321
 * @param {ProjectDeps} deps
 * @param {any} data
 * @returns {import('./store.js').Dirty}
 */
export function loadCategoriesFromRecent(deps, data) {
  return applyCategoryData(deps, data);
}

// ─────────────────────────────────────────────────────────────────────────────
// 최근목록 관리
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 최근목록 항목 삭제(4278-4280·4304-4306·4332-4334). confirmOnce 2단계 확인은 ui/widgets 가 이미 통과시킨다.
 * ⚠ 원본에 try/catch 가 없다 — 저장 실패는 그대로 터진다. 여기서 삼키면 오늘 동작이 바뀐다.
 * @see index.html:4278
 * @param {ProjectDeps} deps
 * @param {RecentKind} kind
 * @param {string} fileName
 * @returns {import('./store.js').Dirty}
 */
export function removeRecent(deps, kind, fileName) {
  const { store, storage } = deps;
  const list = store.get().recents[kind].filter(f => f.fileName !== fileName);
  store.patch('recents', { [kind]: list });
  persist(storage.saveRecents(kind, list), kind);
  return { savedLists: [kind] };
}

/**
 * 최근 프로젝트 목록 정렬 전환(2344-2355). 'recent' | 'alpha'.
 * ⚠ 보존해야 하는 결함: 이 값은 **프로젝트 목록에만** 걸린다(4265). 동작목록(4290)·카테고리(4316)
 *   목록은 정렬하지 않으므로 Dirty 에 'moves'/'categories' 를 실으면 안 된다 — 실으면 화면 순서가 바뀐다.
 * @see index.html:2344
 * @param {ProjectDeps} deps
 * @param {'recent'|'alpha'} mode
 * @returns {import('./store.js').Dirty}
 */
export function setRecentSort(deps, mode) {
  deps.store.patch('session', { recentSortMode: mode });
  return { savedLists: ['projects'] };
}
