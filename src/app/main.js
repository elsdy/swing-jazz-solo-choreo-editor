// src/app/main.js — 진입점 + 조립 루트 (app 계층)
//
// index.html 의 <script type="module"> 가 가리키는 유일한 파일이다.
// 원본 init(1521-1690) 한 줄 한 줄에 대응하며, ui ↔ input 교차(설계서 §0)를 **주입으로 잇는
// 앱에서 유일한 자리**다. 여기 말고 어디에서도 ui 와 input 이 서로를 보지 않는다.
//
// ⚠ 지켜야 하는 순서 5가지 (틀리면 조용히 동작이 달라진다)
//  ① createStore({ ids: browserEnv }) 가 **가장 먼저**다. 원본은 DEFAULT_MOVES(1444)를 모듈 로드
//     시점에 만들며 uid 를 10번 먼저 소비한다 — id 소비 순서가 골든 결정성의 전제다.
//  ② dragSession·pointerSession·overlays 싱글턴은 **앱 전체에 하나씩**이다.
//     dragSession 을 두 개 만들면 팔레트 드래그가 루틴 보드에 안 떨어진다(원본 3084-3085 가
//     state.drag 와 reState.drag 에 **같은 객체**를 대입한다).
//  ③ touchDrag 를 boardController **보다 먼저** 만들어 넘긴다.
//  ④ 루틴 보드의 히스토리 커밋은 반드시 commit('routine') + routineCommands.syncFromEditor 다
//     (원본 saveHistoryRe 2912). 빠뜨리면 편집기 undo/redo 가 메인 보드에 반영되지 않는다.
//  ⑤ 루틴 보드의 boardController 는 **init 이 끝난 뒤** 만든다 — 원본 initRoutineEditorEvents
//     IIFE(4889)가 init() 이후에 평가되어 document mouseup 이 메인 것보다 나중에 붙는다.
//
// ⚠ bindHotkeys 를 따로 부르지 마라 — bindControls 가 부른다(두 번 부르면 undo 가 두 번 돈다).

import { createRenderer } from './render.js';

import { createStore, mergeDirty, notice, NONE, BOARD_MAIN, BOARD_ROUTINE } from '../usecases/store.js';
import { adjacentPendingGroupId, isPending } from '../domain/placements.js';
import { suggestMoves } from '../domain/moveMatch.js';
import * as History from '../usecases/historyCommands.js';
import * as BoardCmd from '../usecases/boardCommands.js';
import * as PartCmd from '../usecases/partCommands.js';
import * as PaletteCmd from '../usecases/paletteCommands.js';
import * as CategoryCmd from '../usecases/categoryCommands.js';
import * as RoutineCmd from '../usecases/routineCommands.js';
import * as ProjectCmd from '../usecases/projectCommands.js';
import * as LinkCmd from '../usecases/linkCommands.js';
import * as VideoCmd from '../usecases/videoCommands.js';
import * as CaptureCmd from '../usecases/captureCommands.js';
import * as PoseCmd from '../usecases/poseCommands.js';

import * as Grid from '../domain/grid.js';
import { normalizeLinks } from '../domain/links.js';
import { countToTime, groupToSpan, isTempoUsable, secondsPerCount, timeToCount } from '../domain/tempo.js';
import { EMPTY_CLICK_PLAN, countRangeLabel, planClicks, ratesFor } from '../domain/practice.js';

import { STORAGE_KEYS } from '../ports/storage.js';
import { projectTime } from '../ports/media.js';
import { browserEnv, browserFileIO, debounce, longPress } from '../adapters/browser.js';
import {
  createRecentList, createFavoritesRepo, loadLocalMeta, loadLinksRaw, saveLinksRaw, localKv
} from '../adapters/localStore.js';
import { normalizeHotkeys, toSaved as savedHotkeys } from '../domain/hotkeys.js';
import { nudgeDelta } from '../domain/keyboardEdit.js';
import { runnerGaps } from '../domain/commands.js';
import { fetchTitle } from '../adapters/youtubeOembed.js';
import { mediaSourceFromUrl, pickPlayer, pickPlayerKind } from '../adapters/media/pickPlayer.js';
import { createClockPlayer } from '../adapters/media/clockPlayer.js';
import { createCountClicks } from '../adapters/audio/countClicks.js';

import { createBoardView, syncTouchDraw } from '../ui/boardView.js';
import { touchDrawArmed } from '../domain/boardGesture.js';
import { createOverlays, ensureOverlaySingletons } from '../ui/overlays.js';
import { createPaletteView } from '../ui/paletteView.js';
import { installIconMasks } from '../ui/icon.js';
import { createCategoryView } from '../ui/categoryView.js';
import { createQuickPicker, ROUTINE_OPTIONS } from '../ui/quickPicker.js';
import { createToolbarView } from '../ui/toolbarView.js';
import { createSelectionBar } from '../ui/selectionBar.js';
import { createSavedListsView } from '../ui/savedListsView.js';
import { createLinksBarView } from '../ui/linksBarView.js';
import { createRoutineListView } from '../ui/routineListView.js';
import { createRoutineEditorView } from '../ui/routineEditorView.js';
import { createRoutineActionPopup } from '../ui/routineActionPopup.js';
import { createPlacementActionPopup } from '../ui/placementActionPopup.js';
import { createRowActionPopup } from '../ui/rowActionPopup.js';
import { createPartView } from '../ui/partView.js';
import { fill, str } from '../domain/strings.js';
import { createDocsHub } from '../ui/docsHub.js';
import { createSettingsView } from '../ui/settingsView.js';
import { createPhrasingView } from '../ui/phrasingView.js';
import { createClipLibrary } from '../adapters/clipLibrary.js';
import { createClipServer } from '../adapters/clipServer.js';
import { createProjectServer } from '../adapters/projectServer.js';
import { createModelServer } from '../adapters/modelServer.js';
import { createLlmServer } from '../adapters/llmServer.js';
import { createComposeView } from '../ui/composeView.js';
import { createModeBar, entryStates } from '../ui/modeBar.js';
import { createCoachFlow, createCoachmarks } from '../ui/coachmarks.js';
import { loadCoachSeen, saveCoachSeen } from '../adapters/localStore.js';
import { createBpmBadge } from '../ui/bpmBadge.js';
import { createTrashView } from '../ui/trashView.js';
import { createHistoryView } from '../ui/historyView.js';
import { createSpeechInput } from '../adapters/speechInput.js';
import * as VoiceCmd from '../usecases/voiceNameCommands.js';
import * as TrayCmd from '../usecases/pendingTrayCommands.js';
import { createFileMenu } from '../ui/fileMenu.js';
import { commandFace, syncCommandTitles } from '../ui/commandButtons.js';
import { createCommandPalette } from '../ui/commandPalette.js';
import { createDraftStore, debounceSave, DRAFT_NAME } from '../adapters/draftStore.js';
import { createIdbSnapshots, draftSlotOf } from '../adapters/idbSnapshots.js';
import { createThumbBar } from '../ui/thumbBar.js';
import { thumbBarState } from './thumbState.js';
import { flowTotal, nextAfter, noteTransition, topTransitions } from '../domain/flowStats.js';
import * as TodoCmd from '../usecases/stepTodoCommands.js';
import { loadFlowStats, saveFlowStats } from '../adapters/localStore.js';
import { loadTheme, saveTheme } from '../adapters/localStore.js';
// 이 환경(2026-11-02, RM-27). 탐지는 어댑터, 표와 판정은 도메인, 알림 여부는 이 브라우저의 설정이다.
import { loadSupportNotice, saveSupportNotice } from '../adapters/localStore.js';
import { detectCapabilities } from '../adapters/capabilities.js';
import { fingerprintOf, shouldNotify, unsupportedFeatures, unsupportedMessage } from '../domain/supportMatrix.js';
import { themeAttr, normalizeTheme } from '../domain/themes.js';
import { createProjectPanel } from '../ui/projectPanel.js';
import { createVersionListView } from '../ui/versionListView.js';
import { createPracticeLogView } from '../ui/practiceLogView.js';
import * as VersionCmd from '../usecases/versionCommands.js';
import { versionSummaries } from '../domain/project/versions.js';
import { clipsByProgress, clipsSummary, formatTakenAt } from '../domain/project/media.js';
import * as PlanCmd from '../usecases/planCommands.js';
import * as SheetCmd from '../usecases/sheetCommands.js';
import * as PhrasingCmd from '../usecases/phrasingCommands.js';
import { PHRASING_PRESETS, PHRASE_COLORS, CHORUS_COLORS, phrasingSummary } from '../domain/phrasing.js';
import { loadClipSetting, saveClipSetting } from '../adapters/localStore.js';
import { clipDirParts, findStoredClip, splitClipPath } from '../domain/clips.js';
import { createVideoPanel, formatClock } from '../ui/videoPanel.js';
import { createStatusBar } from '../ui/statusBar.js';
import { createOnceHints, createHintBubble } from '../ui/onceHint.js';
import { loadOnceHints, saveOnceHints } from '../adapters/localStore.js';
import { createNoticeRouter } from './noticeRouter.js';
import { createPracticeBar } from '../ui/practiceBar.js';
import { createPendingTray } from '../ui/pendingTray.js';
import { createPoseView } from '../ui/poseView.js';
import { createPoseOverlay } from '../ui/poseOverlay.js';
import { createMediapipePose } from '../adapters/pose/mediapipePose.js';
import { buildTracks, framesOfTrack, pickSubjectAt } from '../domain/poseTracks.js';
// 자세 분석 짝 파일 · 가동 범위 표 · 테이크 견주기(RM-30)
import { makePoseRecord, normalizePoseRecord } from '../ports/pose.js';
import { compareTakes, summarize, summarizeByCount, summaryRows } from '../domain/rom.js';
import { createPlayhead } from '../ui/playhead.js';
import { SEL, DATA } from '../ui/domContract.js';
import { confirmOnce } from '../ui/widgets.js';
import { createToastView } from '../ui/toastView.js';
import { askName, askText } from '../ui/inlinePrompt.js';
import { readCellW } from '../ui/cssVars.js';
import { initLayout, isStacked, syncCellSize } from '../ui/layout.js';

import { createDragSession } from '../input/dragSession.js';
import { createPointerSession } from '../input/pointerSession.js';
import { createPlacementTouchDrag } from '../input/touchDrag.js';
import { createBoardController } from '../input/boardController.js';
import { createPaletteInput } from '../input/paletteInput.js';
import { bindControls } from '../input/controls.js';
import * as hitTest from '../input/hitTest.js';
import { applyLanguage, languageInfo } from '../domain/language.js';
import { loadLanguage, saveLanguage } from '../adapters/localStore.js';
import { applyMarkupLanguage } from '../ui/markupLanguage.js';

// ─────────────────────────────────────────────────────────────────────────────
// 0. DOM — 원본 1457-1516 의 const 22개
// ─────────────────────────────────────────────────────────────────────────────

// 화면 언어(RM-78) — **어떤 뷰보다 먼저** 고른다. 뷰가 그릴 때 읽는 글자 표(domain/strings · commands)를 덮고,
// 마크업에 한국어로 남은 표의 글자를 갈아 적는다. 기본은 한국어(덮지 않음). 바꾸면 새로고침으로 적용한다.
const uiLanguage = applyLanguage(loadLanguage());
applyMarkupLanguage(document, languageInfo(uiLanguage));

const byId = (id) => document.getElementById(id);

const boardEl = byId('board');           // 1457
const reBoardEl = byId('reBoard');       // 1458

// 원본 2776-2785 는 툴팁·배지를 **모듈 로드 시점**에 body 에 붙인다(init 보다 먼저).
// 여기서 미리 확보해야 body 자식 순서가 원문과 같아진다.
ensureOverlaySingletons();

// ─────────────────────────────────────────────────────────────────────────────
// 1. store — ⚠ 가장 먼저. makeDefaultMoves 가 uid 를 10번 소비한다(원본 1444 + init 1522)
// ─────────────────────────────────────────────────────────────────────────────

const store = createStore({ ids: browserEnv });

// loadLocalMeta(1523) — 최근목록 2종(동작 · 카테고리) + 즐겨찾기 3종. 읽는 순서는 원본과 같다.
// ⚠ 프로젝트 최근 목록은 여기 없다(RM-33, 2026-11-02) — 아래 `snapshots` 가 IndexedDB 에서 비동기로 읽어
//   `browserRecentsReady` 가 채운다. 안무표 10개의 내용을 첫 화면을 그리려고 파싱하던 일이 그것으로 끝났다.
const meta = loadLocalMeta();
store.patch('recents', meta.recents);
store.patch('favorites', meta.favorites);

/**
 * 서버 없이 연 앱이 안무표를 브라우저 안에 담는 자리(RM-33) — 최근 프로젝트의 목록 · 내용과 작업 문서, IndexedDB 세 칸.
 * IndexedDB 가 없거나 못 열면 안에서 옛 localStorage 두 키로 떨어진다(호출부는 모른다).
 * ⚠ 서버가 있어도 이 칸은 산다 — 보관 폴더가 목록의 주인이지만, 서버가 생기기 전에 브라우저에만 저장해 둔 것을 합쳐 보인다.
 */
const snapshots = createIdbSnapshots();

// ─────────────────────────────────────────────────────────────────────────────
// 2. 어댑터 + storage 파사드
//
// ⚠ 유스케이스가 부르는 이름(saveRecents/saveRoutineFavorites/saveLinks/saveFavorites)과
//   어댑터가 내놓는 모양(RecentList.save · FavoritesRepo.saveRoutines({routineIds}))이 다르다.
//   **그 다리를 놓는 곳이 여기다.** 인자 모양을 그대로 이으면 터진다.
// ⚠ saveFavorites 는 palette·category 두 커맨드에 **같은 함수 인스턴스**를 넘긴다 —
//   원본 saveFavorites(4227-4230)가 choreo_fav_moves 와 choreo_fav_cats 두 키를 함께 쓴다.
// ─────────────────────────────────────────────────────────────────────────────

// ⚠ 프로젝트 목록은 여기 없다 — `snapshots`(IndexedDB) 가 담는다(RM-33). 동작 · 카테고리 목록은 상한 3이라 작아 localStorage 그대로.
const recentLists = {
  moves: createRecentList(STORAGE_KEYS.savedMoves, ProjectCmd.RECENT_LIMITS.moves),
  categories: createRecentList(STORAGE_KEYS.savedCategories, ProjectCmd.RECENT_LIMITS.categories)
};
const favoritesRepo = createFavoritesRepo();

/** 원본 saveFavorites(4227-4230). 두 키를 함께 쓴다. */
const saveFavorites = (fav) => favoritesRepo.save(fav);

/**
 * 프로젝트 최근 목록 한 벌을 IndexedDB 에 맞춘다(RM-33). 유스케이스는 동기처럼 부르고 Promise 를 돌려받는다 —
 * projectCommands.persist 가 Promise 를 그대로 흘려보내므로 거부는 **여기서** 받는다. 불러오기의 try 로 들어가게
 * 두면 안무표는 이미 열렸는데 「올바른 프로젝트 파일이 아닙니다」가 뜬다(옛 localStorage 경로의 실제 증상).
 * ⚠ 구조 커밋에서는 받아서 기록만 한다 — 사용자에게 알리는 것은 동작 변경이라 따로 커밋한다.
 */
// @complexity time=O(1) space=O(1) cc=1
function persistProjectRecents(list) {
  return snapshots.saveRecents(list).catch((err) => { onRecentsStoreFailed(err); });
}
/**
 * 목록 담기가 거부됐을 때 — **조용히 넘어가지 않는다**(RM-33). 옛 localStorage 경로에서는 저장 경로는 미처리 예외,
 * 불러오기 경로는 「올바른 프로젝트 파일이 아닙니다」로 뭉개졌다. 이제 무엇이 안 됐는지 그대로 알린다.
 */
// @complexity time=O(1) space=O(1) cc=1
function onRecentsStoreFailed(err) {
  console.warn('[storage] 최근 프로젝트 목록을 브라우저에 담지 못했다', err);
  render({ notify: ProjectCmd.recentsStoreFailedNotice(err) });
}

const storage = {
  saveRecents: (kind, list) => (kind === 'projects' ? persistProjectRecents(list) : recentLists[kind].save(list)),
  saveRoutineFavorites: (ids) => favoritesRepo.saveRoutines({ routineIds: ids }), // 4639-4641
  saveLinks: (serialized) => saveLinksRaw(serialized),                            // 5100-5106
  saveFavorites
};

// ⚠ 히스토리는 storage **뒤에** 만든다 — 메인 undo/redo 가 링크를 되돌린 뒤 saveLinks 로 되쓰기
//   때문이다(2026-09). linkCommands·projectCommands 와 **같은 storage 인스턴스**여야 `전체 초기화`가
//   쓴 값과 undo 가 되쓰는 값이 같은 키(choreo_links)에 간다. 만드는 시점은 순서 규칙 ①과 무관하다
//   (createHistory 는 uid 를 소비하지 않는다).
const hist = History.createHistory(store, { storage });

// ─────────────────────────────────────────────────────────────────────────────
// 3. presenter — views 는 아래에서 채우는 **가변 객체**다(뷰 ↔ render 순환을 여기서 끊는다)
// ─────────────────────────────────────────────────────────────────────────────

const flags = new URLSearchParams(window.location.search);
const views = { board: {} };
const renderCore = createRenderer(store, views, {
  dev: flags.get('dev') === '1',
  paranoid: flags.get('render') === 'full'   // 이행 기간 안전장치. 기본 off = Dirty 그대로
});

/**
 * 그리고 나서 **작업 중인 문서를 담는다**(2026-09-20). 22절이 실제 담는 자리를 붙이고,
 * 그전까지 `saveDraftSoon` 은 아무 일도 하지 않는다(부팅 도중의 렌더까지 담지 않게).
 *
 * ⚠ 커맨드는 전부 render 를 거치므로 여기 한 곳이면 빠짐이 없다. 재생 헤드는 이 길을 타지
 *   않으므로(채널 B) 초당 60번 담는 일은 생기지 않는다.
 * ⚠ 담기는 **묶어서** 한다(debounceSave). 받아 적는 동안은 초당 여러 번 그려진다.
 * @type {(() => void)}
 */
let saveDraftSoon = () => {};

/** @type {(d: import('../usecases/store.js').Dirty, opts?: object) => void} */
// @complexity time=O(1) space=O(1) cc=1
const render = (dirty, opts) => {
  renderCore(dirty, opts);
  syncTouchDrawBoth();
  saveDraftSoon();
};

/**
 * 두 보드에 「손가락 그리기를 받는다」를 적는다(RM-11 동작 ③). 동작 고르기 · 빠른 배치 켜기는 모두 커맨드를
 * 거쳐 render 로 오므로 여기 한 곳이면 빠짐이 없다. 값이 같으면 DOM 을 건드리지 않는다.
 */
// @complexity time=O(1) space=O(1) cc=1
function syncTouchDrawBoth() {
  const { activePaletteMove, quickPlaceMode } = store.session;
  syncTouchDraw(boardEl, touchDrawArmed({ activeMove: activePaletteMove[BOARD_MAIN], quickPlaceMode: quickPlaceMode[BOARD_MAIN] }));
  syncTouchDraw(reBoardEl, touchDrawArmed({ activeMove: activePaletteMove[BOARD_ROUTINE], quickPlaceMode: quickPlaceMode[BOARD_ROUTINE] }));
}

/**
 * 알림은 언제나 렌더 뒤다(app/render 의 마지막 단계). 급(block·toast·status)은 유스케이스가 정하고
 * 어디에 띄울지는 app/noticeRouter 가 정한다(RM-04 · RM-19).
 *   block  → 앱 안 모달(ui/toastView) — 브라우저 alert 는 더 쓰지 않는다
 *   toast  → 토스트
 *   status → 창 맨 아래 상태줄(ui/statusBar, 21절에서 선다). 그 전에 오는 것은 토스트로 떨어진다
 *
 * ⚠ 「되돌리기」 버튼은 **그 지우기가 아직 맨 위 단계일 때만** 되돌린다. 토스트가 떠 있는 몇 초 사이에
 *   다른 것을 놓으면 Undo 가 그것을 되돌리게 된다 — 지운 것을 살리려다 방금 한 일을 잃는다.
 *   그래서 토스트를 띄울 때의 히스토리 깊이를 적어 두고, 누를 때 깊이가 그대로인지 본다. 지우기 배선은
 *   모두 커밋까지 끝낸 Dirty 를 돌려주므로(withUndoToast) 띄우는 시점의 깊이가 곧 지운 뒤의 깊이다.
 */
const toastView = createToastView({
  onAction: (action) => {
    if (action.command !== 'undo') return;
    const stack = hist.stack(action.boardId);
    if (stack.past.length !== action.depth || stack.future.length) {
      toastView.show(notice('toast', '그 뒤에 다른 작업을 해서 되돌리지 않았습니다. Ctrl+Z 로 한 단계씩 되돌리세요.'));
      return;
    }
    render(undo(action.boardId));
  }
});
views.notify = createNoticeRouter({
  toast: toastView,
  modal: toastView,                       // block 급은 toastView 가 앱 안 모달로 그린다
  // 상태줄은 21절에서 선다 — 그 전(부팅 첫 렌더)에 오는 status 급은 토스트로 떨어진다.
  statusBar: { show: (n) => { if (views.status) views.status.show(n); else toastView.show(n); } },
  historyDepth: (boardId) => hist.stack(boardId).past.length
});

/**
 * 지우기 뒤에 「지웠습니다 · 되돌리기」 토스트를 붙인다(RM-04). 실제로 지운 것이 있을 때만 붙인다.
 * ⚠ 히스토리 커밋까지 **여기서** 끝낸다 — 토스트가 그려지는 순간의 깊이를 되돌리기 판정에 쓰기 때문이다.
 *   호출부가 뒤이어 다시 커밋해도 같은 스냅샷이라 단계가 쌓이지 않는다(historyCommands 의 같은 값 거르기).
 * @param {import('../usecases/store.js').Dirty} dirty 지우기 커맨드의 결과
 * @param {string} message
 * @param {'main'|'routine'} [boardId]
 */
function withUndoToast(dirty, message, boardId = BOARD_MAIN) {
  if (!dirty || !Object.keys(dirty).some(k => k !== 'notify')) return dirty;
  return mergeDirty(mergeDirty(dirty, commitHistory(boardId)), {
    notify: notice('toast', message, { label: '되돌리기', command: 'undo', boardId })
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. 커맨드 ctx + 히스토리 커밋 헬퍼
// ─────────────────────────────────────────────────────────────────────────────

const paletteCtx = { store, ids: browserEnv, storage: { saveFavorites } };
const categoryCtx = { store, storage: { saveFavorites } };
const linkCtx = { store, ids: browserEnv, storage };

/**
 * 원본 saveHistory(2863) / saveHistoryRe(2904).
 * ⚠ 루틴 쪽은 마지막에 syncCurrentRoutine(2912)이 붙는다 — 빠뜨리면 편집기 undo/redo 가
 *   메인 보드에 반영되지 않는다. 루틴 히스토리를 커밋하는 **모든** 경로가 이 함수를 쓴다.
 */
function commitHistory(boardId) {
  const dirty = History.commit(hist, boardId);
  if (boardId !== BOARD_ROUTINE) return dirty;
  return mergeDirty(dirty, RoutineCmd.syncFromEditor(routineDeps));
}

/** 원본 undo(2875) / undoRe(2915). 되돌릴 것이 없으면 NONE 이라 syncCurrentRoutine 도 없다(2916). */
function undo(boardId) {
  const dirty = History.undo(hist, boardId);
  if (dirty === NONE || boardId !== BOARD_ROUTINE) return dirty;
  return mergeDirty(dirty, RoutineCmd.syncFromEditor(routineDeps));   // 2923
}

/** 원본 redo(2881) / redoRe(2926). */
function redo(boardId) {
  const dirty = History.redo(hist, boardId);
  if (dirty === NONE || boardId !== BOARD_ROUTINE) return dirty;
  return mergeDirty(dirty, RoutineCmd.syncFromEditor(routineDeps));   // 2935
}

const canUndo = (boardId) => History.canUndo(hist, boardId);
const canRedo = (boardId) => History.canRedo(hist, boardId);

const routineDeps = {
  store,
  env: browserEnv,
  storage,
  commitHistory,
  resetHistory: (boardId) => History.reset(hist, boardId)   // 4804-4805·4817
};

/**
 * 원본 4273 `fileNameInput.value = …`. saveProject 와 '이름 복사' 버튼이 같은 함수를 쓴다.
 * ⚠ 2026-09-20 부터 앱바 제목이 이 값의 사본이다. 여기서 함께 맞추지 않으면 저장·불러오기
 *   뒤에 제목만 옛 이름으로 남는다 — 입력칸의 `input` 이벤트는 손으로 칠 때만 온다.
 */
const setProjectFileName = (fileName) => {
  byId('fileNameInput').value = fileName;
  views.fileMenu?.syncName();
};

const projectDeps = {
  store,
  env: browserEnv,               // ⚠ nowIso() 가 필요하다 — browserEnv 가 갖고 있다
  files: browserFileIO,
  storage,
  setProjectFileName,
  commitHistory,
  // RM-29 — 판본 열기는 연 판을 되돌리기의 바닥으로 삼는다(versionCommands.openVersion)
  resetHistory: (boardId) => History.reset(hist, boardId)
};

// ─────────────────────────────────────────────────────────────────────────────
// 5. 보드 뷰 ×2 → 오버레이 ×2 → 오버레이 파사드
//
// ⚠ input/** 은 오버레이를 **앱 전체 하나**로 보고 보드에 매인 메서드의 첫 인자로 boardId 를
//   넘긴다. ui/overlays 는 보드마다 한 인스턴스이므로 여기서 그 다리를 놓는다.
// ⚠ updatePreview 의 카운트 규칙(원본 3906): 세그먼트는 totalCellsFrom 으로 **자르고**,
//   블록에 적는 숫자는 **자르지 않은 값**이다. 둘을 같게 만들면 표시가 달라진다.
// ─────────────────────────────────────────────────────────────────────────────

const boardViews = {
  [BOARD_MAIN]: createBoardView({
    el: boardEl,
    boardId: BOARD_MAIN,
    noteRoot: () => byId('mainBoardWrap'),          // 원본 1479 가 getter 다
    getViewDeps: () => store.viewDeps(BOARD_MAIN),
    getDrag: () => dragSession.current(BOARD_MAIN)  // viewDeps 에 drag 가 없다(3425 의 .is-dragging)
  }),
  [BOARD_ROUTINE]: createBoardView({
    el: reBoardEl,
    boardId: BOARD_ROUTINE,
    noteRoot: () => byId('reBoardWrap'),            // 원본 1495
    getViewDeps: () => store.viewDeps(BOARD_ROUTINE),
    getDrag: () => dragSession.current(BOARD_ROUTINE)
  })
};
views.board = boardViews;

const boardOverlays = {
  [BOARD_MAIN]: createOverlays({ el: boardEl, rowRefs: boardViews[BOARD_MAIN].rowRefs, boardId: BOARD_MAIN }),
  [BOARD_ROUTINE]: createOverlays({ el: reBoardEl, rowRefs: boardViews[BOARD_ROUTINE].rowRefs, boardId: BOARD_ROUTINE })
};
const ov = (boardId) => boardOverlays[boardId];

/** input/** 이 보는 오버레이. body 싱글턴(툴팁·배지·고스트)은 어느 인스턴스로 불러도 같다. */
const overlays = {
  clearPreview: (boardId) => ov(boardId).clearPreview(),
  updatePreview: (boardId, row, startIndex, count) => {
    const board = store.board(boardId);
    const capped = Math.min(count, Grid.totalCellsFrom(row, startIndex, board));   // 3906
    ov(boardId).showPreview(Grid.buildSegments(row, startIndex, capped, board), count);
  },
  // 묶음 끌기(RM-14) — 블록마다의 놓일 자리를 한꺼번에 그리고, 첫 조각에 「N개 함께」를 적는다
  updateBundlePreview: (boardId, items, label) => {
    const board = store.board(boardId);
    const segments = items.flatMap(it =>
      Grid.buildSegments(it.row, it.startIndex, Math.min(it.count, Grid.totalCellsFrom(it.row, it.startIndex, board)), board));
    ov(boardId).showPreview(segments, items.length, label);
  },
  clearTrackHighlights: (boardId) => ov(boardId).clearTrackHighlights(),
  // 네모 고르기(RM-14) — 끄는 동안 점선 네모만 그리고 행은 다시 그리지 않는다
  showMarquee: (boardId, rect) => ov(boardId).showMarquee(rect),
  clearMarquee: (boardId) => ov(boardId).clearMarquee(),
  markDraggingGroup: (boardId, groupId) => ov(boardId).markDraggingGroup(groupId),
  unmarkDraggingGroups: (boardId) => ov(boardId).unmarkDraggingGroups(),
  showFloatingTooltip: (placementEl) => ov(BOARD_MAIN).showFloatingTooltip(placementEl),
  hideFloatingTooltip: () => ov(BOARD_MAIN).hideFloatingTooltip(),
  // 리사이즈(input/pointerSession)
  showResizeCountBadge: (anchorEl, count) => ov(BOARD_MAIN).showResizeCountBadge(anchorEl, count),
  hideResizeCountBadge: () => ov(BOARD_MAIN).hideResizeCountBadge(),
  clearResizePreview: (boardId) => ov(boardId).clearResizePreview(),
  renderResizePreview: (boardId, segments, count) => ov(boardId).showResizePreview(segments, count),
  // 고스트 2벌 — 이름이 다르다(배치 이동 ↔ 팔레트 칩). 합치지 마라
  showPlacementGhost: (spec) => ov(BOARD_MAIN).showPlacementGhost(spec),
  movePlacementGhost: (x, y) => ov(BOARD_MAIN).movePlacementGhost(x, y),
  removePlacementGhost: () => ov(BOARD_MAIN).hidePlacementGhost(),
  showChipGhost: (spec) => ov(BOARD_MAIN).showPaletteGhost(spec),
  moveChipGhost: (x, y) => ov(BOARD_MAIN).movePaletteGhost(x, y),
  removeChipGhost: () => ov(BOARD_MAIN).hidePaletteGhost()
};

// ─────────────────────────────────────────────────────────────────────────────
// 6. 제스처 세션 — 각각 앱 전체에 **하나**
// ─────────────────────────────────────────────────────────────────────────────

const dragSession = createDragSession();

const pointerSession = createPointerSession({
  getBoardEl: (boardId) => (boardId === BOARD_MAIN ? boardEl : reBoardEl),
  getBoard: (boardId) => store.board(boardId),
  getPlacements: (boardId) => store.board(boardId).placements,
  readCellW: () => readCellW(),           // input 은 ui/cssVars 를 import 할 수 없다
  overlays,
  // 원본 3766. ⚠ newCount 는 **미클램프 previewCount** — 상한 클램프는 커맨드가 한다(3832).
  // 왼쪽 가장자리(RM-12)는 시작점 트리밍이다 — 길이가 그대로면 커맨드가 NONE 을 돌려주고 히스토리도 늘지 않는다.
  commit: (boardId, groupId, newCount, edge) => {
    if (edge === 'left') {
      render(commitIfChanged(BoardCmd.trimGroupStartTo(store, { boardId, groupId, newCount }, { ids: browserEnv }), boardId));
      return;
    }
    render(BoardCmd.resizeGroupTo(store, { boardId, groupId, newCount }, { ids: browserEnv }));
    render(commitHistory(boardId));
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. 보드별 커맨드 파사드 — boardId 를 미리 묶는다(boardController · touchDrag 공용)
// ─────────────────────────────────────────────────────────────────────────────

function boardCommandsFor(boardId) {
  const ids = { ids: browserEnv };
  return {
    placeMove: (args) => BoardCmd.placeMoveAt(store, { boardId, ...args }, ids),
    placeRoutine: (args) => BoardCmd.placeRoutineAt(store, { boardId, ...args }, ids),
    moveGroup: (args) => BoardCmd.moveGroupTo(store, { boardId, ...args }, {
      ids: browserEnv,
      unmarkDragging: () => overlays.unmarkDraggingGroups(boardId)   // 3665
    }),
    copyGroup: (args) => BoardCmd.copyGroupTo(store, { boardId, ...args }, ids),
    removeGroup: (args) => withUndoToast(BoardCmd.removeGroup(store, { boardId, ...args }), '블록을 지웠습니다.', boardId),
    // 고르기 셋(RM-14) — 그냥 클릭 · Ctrl/Cmd+클릭 · Shift+클릭. 네모와 묶음 끌기는 아래.
    selectOnly: (args) => BoardCmd.selectOnly(store, { boardId, ...args }),
    toggleSelection: (args) => BoardCmd.toggleSelection(store, { boardId, ...args }),
    selectRange: (args) => BoardCmd.selectRange(store, { boardId, ...args }),
    selectInRect: (args) => BoardCmd.selectInRect(store, { boardId, ...args }),
    // 고른 묶음을 같은 거리로 — 화살표(nudge)와 같은 규칙. 커밋은 컨트롤러가 옮겼을 때만 한 번.
    moveSelection: (args) => BoardCmd.moveSelectionBy(store, { boardId, ...args }, {
      ids: browserEnv,
      unmarkDragging: () => overlays.unmarkDraggingGroups(boardId)
    }),
    commitHistory: () => commitHistory(boardId)
  };
}
const boardCommands = {
  [BOARD_MAIN]: boardCommandsFor(BOARD_MAIN),
  [BOARD_ROUTINE]: boardCommandsFor(BOARD_ROUTINE)
};

// ─────────────────────────────────────────────────────────────────────────────
// 8. 빠른 배치 팝업 ×2 — 루틴판은 노브 4개가 전부 false(보존 대상 결함 #10)
// ─────────────────────────────────────────────────────────────────────────────

function quickPickerDeps(boardId) {
  return {
    store,
    ids: browserEnv,
    render,
    commit: (bid) => commitHistory(bid ?? boardId),       // 뷰는 opts.boardId 를 넘긴다(1903·2240)
    clearPreview: () => overlays.clearPreview(boardId),   // 1779 / 4776
    commands: {
      placeMove: (bid, moveId, row, cellIndex, count) =>
        BoardCmd.placeMoveAt(store, { boardId: bid, moveId, startRow: row, startIndex: cellIndex, totalCount: count }, { ids: browserEnv }),
      createAndPlace: (bid, name, categoryKey, row, cellIndex, count) =>
        PaletteCmd.createAndPlace(paletteCtx, bid, name, categoryKey, row, cellIndex, count),
      // 이미 놓인 블록의 `✎` 로 열었을 때(2026-09-20). 고르는 화면은 같고 고른 뒤가 다르다 —
      // 놓는 대신 그 블록의 동작을 정한다. 목록에 없는 이름은 여기서도 동작 목록에 등록된다.
      setGroupMove: (bid, groupId, moveId) => BoardCmd.setGroupMove(store, { boardId: bid, groupId, moveId }),
      createAndSetGroupMove: (bid, groupId, name, categoryKey) =>
        PaletteCmd.createAndSetGroupMove(paletteCtx, bid, groupId, name, categoryKey),
      addCategory: (key, label, color) => CategoryCmd.addCategory(categoryCtx, key, label, color),
      toggleMoveFavorite: (moveName) => PaletteCmd.toggleMoveFavorite(paletteCtx, moveName),
      toggleCategoryFavorite: (key) => CategoryCmd.toggleCategoryFavorite(categoryCtx, key)
    }
  };
}
const quickPickers = {
  [BOARD_MAIN]: createQuickPicker(quickPickerDeps(BOARD_MAIN)),
  [BOARD_ROUTINE]: createQuickPicker(quickPickerDeps(BOARD_ROUTINE), ROUTINE_OPTIONS)
};

// ─────────────────────────────────────────────────────────────────────────────
// 9. 패널 뷰들
//
// ⚠ paletteView 는 생성 즉시 document 에 메뉴 닫기 리스너 2개를 건다(원본 bindControls 2299-2304).
//   bindControls 보다 먼저 만들어야 등록 순서가 원문과 같다.
// ─────────────────────────────────────────────────────────────────────────────

const paletteView = createPaletteView({
  paletteListEl: byId('paletteList'),
  sortButtons: {
    alpha: byId('sortAlphaBtn'), added: byId('sortAddedBtn'),
    category: byId('sortCategoryBtn'), dir: byId('sortDirBtn')
  },
  store,
  render,
  commit: (boardId) => commitHistory(boardId),
  commands: {
    activatePaletteMove: (moveId) => PaletteCmd.activatePaletteMove(paletteCtx, moveId),
    setMoveCategory: (moveId, next) => PaletteCmd.setMoveCategory(paletteCtx, moveId, next),
    deleteMove: (moveId) => withUndoToast(PaletteCmd.deleteMove(paletteCtx, moveId), '동작을 지웠습니다.'),
    toggleMoveFavorite: (moveName) => PaletteCmd.toggleMoveFavorite(paletteCtx, moveName), // ⚠ 이름
    renameMove: (moveId, next) => PaletteCmd.renameMove(paletteCtx, moveId, next),
    setMoveCategoryKey: (moveId, next) => PaletteCmd.setMoveCategoryKey(paletteCtx, moveId, next)
  },
  // 카드 입력 배선은 input/paletteInput 이 만들고 여기서 주입한다(설계서 §0 의 교차 해소).
  // ⚠ 뷰는 훅이 하나(attachCardInput)이고 input 은 둘(카드 · 이름)이다 — 그 다리도 여기다.
  attachCardInput: (card, move, parts) => {
    paletteInput.attachCardInput(card, move);
    paletteInput.attachNameTrigger(parts?.nameEl || card.querySelector('.move-name'), move.id);
  }
});
views.palette = paletteView;

views.category = createCategoryView({
  legendEl: byId('legend'),
  categoryManagerEl: byId('categoryManager'),
  newMoveCategoryEl: byId('newMoveCategory'),
  store,
  render,
  commit: (boardId) => commitHistory(boardId),
  commands: {
    previewColor: (key, color) => CategoryCmd.previewColor(categoryCtx, key, color),
    commitColor: () => CategoryCmd.commitColor(categoryCtx),          // ⚠ 인자 없이 부른다
    renameLabel: (key, rawLabel) => CategoryCmd.renameLabel(categoryCtx, key, rawLabel),
    removeCategory: (key) => withUndoToast(CategoryCmd.removeCategory(categoryCtx, key), '카테고리를 지웠습니다.'),
    toggleCategoryFavorite: (key) => CategoryCmd.toggleCategoryFavorite(categoryCtx, key)
  }
});

views.toolbar = createToolbarView({ store, canUndo, canRedo });

/**
 * 보관 폴더의 목록을 최근 프로젝트 목록으로 삼는다(2026-09-13).
 *
 * **폴더가 주인이다** — 브라우저에 안무표 내용을 이고 있던 것이 용량 한계에 부딪히던 문제를 여기서
 * 끝낸다(버그 기록: 최근 10개의 payload 전체를 localStorage 에 넣으면서 예외 처리가 없다).
 * ⚠ 서버가 없으면 **아무것도 하지 않는다** — 지금까지의 localStorage 목록이 그대로 보인다.
 * ⚠ 항목에 `data` 를 넣지 않는다. 열 때 이름으로 읽어 온다(openFromFolder).
 * ⚠ **자동으로 담아 둔 작업 문서(`_작업중`)는 목록에서 뺀다**(2026-09-20). 그것은 저장본이
 *   아니라 초안이다 — 목록에 올리면 저장한 적 없는 것이 저장본인 척 서고, 사용자가 저장해 둔
 *   것을 밀어낸다(실제로 그랬다: 목록에 `_작업중` 하나만 남고 09-13 저장본이 사라져 보였다).
 * ⚠ **덮어쓰지 않고 합친다**(2026-09-20). 폴더가 주인인 것은 맞지만, 서버가 생기기 전에
 *   브라우저에만 저장해 둔 것이 있으면 덮어쓰기가 그것을 화면에서 지운다 — 파일은 살아 있는데
 *   사라진 것처럼 보이는 것이 이 기능에서 가장 나쁜 실패다. 같은 이름은 **폴더 쪽이 이긴다.**
 */
/**
 * 브라우저 칸(IndexedDB)의 최근 프로젝트 목록을 채운다(RM-33) — 부팅 때 한 번.
 *   ① 옛 localStorage 두 키(choreo_saved_files · choreo_draft)를 옮긴다. 다시 읽어 맞을 때만 옛 키를 비운다.
 *   ② 목록(이름 · 시각)만 읽어 `data: null` 로 세운다 — 내용은 열 때 이름으로 읽어 온다(openFromFolder).
 * ⚠ 비동기라 첫 순간 목록이 비어 보이다가 채워진다. refreshProjectFolder(보관 폴더 목록)와 24절(작업 문서 되살리기)은
 *   **이것이 끝난 뒤** 돈다 — 먼저 돌면 합칠 때 브라우저 쪽이 빠지거나, 옮기기 전의 빈 칸을 읽는다.
 * ⚠ 부팅 중에 사용자가 이미 저장한 것이 있으면 그것을 앞에 둔다 — 담아 둔 목록이 방금 한 일을 덮으면 안 된다.
 */
// @complexity time=O(n) space=O(n) cc=5
const browserRecentsReady = (async () => {
  try {
    const moved = await snapshots.migrateFromLocalStorage();
    if (moved.moved && !moved.cleared) console.warn('[storage] 옛 localStorage 의 목록을 옮겼지만 확인이 어긋나 옛 키를 남겼다', moved.reason);
    const list = await snapshots.listRecents();
    if (!list.length) return;
    const have = store.get().recents.projects || [];
    const taken = new Set(have.map(p => p.fileName));
    const fromBrowser = list
      .filter(e => !taken.has(e.fileName))
      .map(e => ({ fileName: e.fileName, savedAt: e.savedAt, data: null, from: 'browser' }));
    store.patch('recents', { projects: [...have, ...fromBrowser] });
    render({ savedLists: ['projects'] });
  } catch (err) {
    console.warn('[storage] 브라우저에 담긴 최근 프로젝트 목록을 읽지 못했다', err);
  }
})();

function refreshProjectFolder() {
  views.trash?.render();                          // 휴지통도 폴더가 주인이다 — 같은 때 다시 읽는다
  views.history?.render();                        // 지난 판도(RM-25) — 저장 · 되살리기마다 이력이 는다
  // ⚠ 브라우저 칸의 목록이 먼저 서야 합칠 수 있다(RM-33) — 그 전에 합치면 브라우저 쪽이 빠진다.
  return browserRecentsReady.then(() => projectServer.list()).then((items) => {
    const fromFolder = items
      .filter(it => it.name.replace(/\.json$/i, '') !== DRAFT_NAME)
      .map(it => ({
        fileName: it.name.replace(/\.json$/i, ''),
        savedAt: new Date(it.mtime * 1000).toISOString(),
        data: null,
        from: 'folder'
      }));
    const taken = new Set(fromFolder.map(p => p.fileName));
    const fromBrowser = (store.get().recents.projects || [])
      .filter(p => p.fileName !== DRAFT_NAME && !taken.has(p.fileName));
    const merged = [...fromFolder, ...fromBrowser];
    if (merged.length === 0) return;                    // 양쪽 다 비었으면 건드릴 것이 없다
    store.patch('recents', { projects: merged });
    render({ savedLists: ['projects'] });
  });
}

/**
 * 최근 목록의 한 줄을 연다. 이 세션에 저장 · 불러와 내용을 들고 있으면 그대로, 아니면 이름으로 읽어 와서 —
 * 보관 폴더에서 온 줄은 서버에서, 브라우저 칸에서 온 줄(RM-33)은 IndexedDB 에서(없으면 서버도 한 번 본다).
 * @param {any} data 항목이 들고 있는 내용(부팅 때 읽어 온 줄은 null)
 * @param {{fileName?:string, from?:'folder'|'browser'}} item 항목 전체
 * @param {(deps:any, payload:any) => any} run 실제 커맨드
 * @returns {any} 동기로 열었으면 Dirty, 읽어 와야 하면 undefined(렌더는 여기서 한다)
 */
// @complexity time=O(1) space=O(1) cc=7
function openFromFolder(data, item, run) {
  // ⚠ 링크 줄 펴기를 **여기 안에서** 한다. 바깥에서 감싸면 폴더 경로는 읽기가 끝나기 전에
  //   재어 버려서, 링크가 든 파일인데도 접힌 채 열린다(둘 중 한 경로만 도는 것이 더 나쁘다).
  if (data) return openLinksIfAny(run(projectDeps, data));
  const name = item && item.fileName;
  if (!name) return undefined;
  const fromFolder = item.from === 'folder';
  const readBack = fromFolder
    ? projectServer.read(name)
    : snapshots.getRecent(name).then((payload) => payload || projectServer.read(name));
  readBack.then((payload) => {
    if (!payload) {
      render({ notify: notice('toast', fromFolder ? `보관 폴더에서 '${name}' 을 읽지 못했습니다.` : `이 브라우저에 담긴 '${name}' 을 읽지 못했습니다.`) });
      return;
    }
    render(run(projectDeps, payload));
    openLinksIfAny(undefined);
    // 폴더에서 **연** 것은 그 파일이 곧 지금 보는 문서다 — 자동 담기를 거기로 돌린다(2026-09-22).
    // ⚠ `부분 불러오기` 로 겹쳐 넣은 경우에는 묶지 않는다. 그건 「이 파일을 연 것」이 아니라 지금
    //   문서에 남의 것을 섞은 것이라, 그 파일을 덮어쓰면 남의 안무표가 사라진다.
    if (run === ProjectCmd.loadProjectFromRecent) { draftStore.bind(name); syncSaveTargetNote(); }
  });
  return undefined;
}

/**
 * 파일 서랍의 `지난 판` 에서 하나를 골라 **묶인 파일을 그 판으로 되돌리고 곧바로 다시 연다**(RM-25).
 *
 * 차례가 곧 안전이다 — 되살리면 파일의 표식(mtimeNs)이 바뀌므로:
 *   ① 기다리던 담기를 버리고(1.2초 타이머에 걸린 옛 화면) ② 나가 있던 담기가 끝나기를 기다린 뒤
 *   ③ 서버가 되살리고(지금 판은 서버가 먼저 이력에 남긴다) ④ 그 파일을 다시 읽어 ⑤ 전체 불러오기와 같은 길로
 *   열고 ⑥ 되돌리기 스택을 새 문서 기준으로 비우고 ⑦ 자동 담기에 새 표식을 넣는다.
 * ⑦ 이 빠지면 다음 담기가 409 로 멈추거나, 표식 없이 나가 **옛 화면으로 되살린 판을 덮어쓴다.**
 * ①·② 가 빠지면 옛 화면을 실은 담기가 ⑦ 의 표식을 달고 끼어든다 — tests/unit/domain.test 의 draftStore 시험이 잰다.
 * ⑥ — 되살림은 Undo 로 되돌리지 않는다(부팅 되살리기와 같은 까닭). 돌아가는 길은 ③ 이 남긴 이력 한 장이다.
 *
 * @param {string} file 이력 목록 항목의 `file`
 * @returns {Promise<boolean>} 되살려 열었으면 true. 실패하면 토스트로 알리고 false — 뷰가 버튼을 되돌린다
 */
// @complexity time=O(n) space=O(n) cc=6
async function restoreFromHistory(file) {
  const fail = (why) => { render({ notify: notice('toast', why) }); return false; };
  draftSaver.cancel();
  await draftStore.settled();
  const res = await projectServer.restore(file, 'history');
  if (!res) return fail('지난 판으로 되살리지 못했습니다 — 서버가 응답하지 않았습니다.');
  const name = String(res.name || '').replace(/\.json$/i, '');
  const got = await projectServer.readWithMeta(name);
  if (!got) return fail(`되살린 '${name}' 을 다시 읽지 못했습니다.`);
  const dirty = ProjectCmd.loadProjectFromRecent(projectDeps, got.data);
  render(dirty);
  if (dirty.notify) return false;                 // 못 여는 판(깨졌거나 더 새 판의 앱이 담은 것) — 문구는 커맨드가 띄웠다
  openLinksIfAny(undefined);
  render(History.reset(hist, BOARD_MAIN));
  draftStore.adopt(name, got.mtimeNs);
  draftBlocked = false;
  draftStopReason = '';
  syncSaveTargetNote();
  refreshProjectFolder();
  render({ notify: notice('toast', `'${name}' 을 지난 판으로 되살렸습니다. 되살리기 전 판은 지난 판 목록에 남았습니다.`) });
  return true;
}

/**
 * 링크가 든 안무표를 열었으면 링크 줄을 펴 준다(2026-09-20).
 *
 * 링크 줄은 모든 폭에서 접고 시작한다 — 비어 있는 두 줄이 도구와 격자를 갈라놓기 때문이다.
 * 그런데 저장해 둔 주소가 든 파일을 그대로 접힌 채 열면 "주소가 사라졌다" 가 된다.
 * ⚠ **펴기만 한다.** 접는 쪽까지 하면 손으로 편 것을 다음 불러오기가 도로 접는다.
 * @template T
 * @param {T} dirty 그대로 돌려준다 — 호출부가 커맨드 결과를 잃지 않게
 * @returns {T}
 */
// ⚠ 유튜브 주소만으로는 펴지 않는다(RM-20) — 그 칸은 링크 줄이 아니라 영상 패널 `① 영상 고르기` 에 있다.
// @complexity time=O(1) space=O(1) cc=3
function openLinksIfAny(dirty) {
  const l = store.links;
  if (l.clickupUrl || l.customLinks.length) views.layout?.setLinksOpen(true);
  return dirty;
}

views.savedLists = createSavedListsView({
  store,
  render,
  setProjectFileName,                                   // 안 넘기면 '이름 복사'가 조용히 죽는다
  commands: {
    // ⚠ 보관 폴더에서 온 항목은 `data` 가 없다 — 이름으로 읽어 와서 연다. 읽기는 비동기라
    //   **여기서 render 를 부르고 undefined 를 돌려준다**(render 는 falsy 를 조용히 넘긴다).
    loadProjectFromRecent: (data, item) => openFromFolder(data, item, ProjectCmd.loadProjectFromRecent),
    mergeProjectFromRecent: (data, item) => openFromFolder(data, item, ProjectCmd.mergeProjectFromRecent),
    loadMoveListFromRecent: (data) => ProjectCmd.loadMoveListFromRecent(projectDeps, data),
    loadCategoriesFromRecent: (data) => ProjectCmd.loadCategoriesFromRecent(projectDeps, data),
    // ⚠ 프로젝트는 폴더가 목록의 주인이라 **파일까지 지운다**(2026-09-13 결정). 목록에서만 지우면
    //   새로고침에 도로 나타나 「지웠다」가 거짓이 된다. 동작·카테고리 목록은 폴더가 없으므로 그대로.
    removeRecent: (kind, fileName) => {
      const dirty = ProjectCmd.removeRecent(projectDeps, kind, fileName);
      // 2026-09-22 부터 서버는 지우지 않고 휴지통(.trash/)으로 옮긴다 — 옮겨진 것을 휴지통 줄에 바로 보인다.
      if (kind === 'projects') projectServer.remove(fileName).then(() => views.trash?.render());
      return dirty;
    },
    setRecentSort: (mode) => ProjectCmd.setRecentSort(projectDeps, mode)
  }
});

// 휴지통(2026-09-22) — 최근 목록의 `삭제` 가 옮겨 둔 것을 되살린다. 복구는 서버가 기존 파일을 먼저
// 이력에 남기므로 무엇도 지우지 않는다. 되살아나면 폴더 목록을 다시 읽어 목록에 세운다.
views.trash = createTrashView({
  listTrash: () => projectServer.trash(),
  restore: (file) => projectServer.restore(file, 'trash'),
  onRestored: () => { refreshProjectFolder(); }
});

// 지난 판(RM-25) — 서버가 덮어쓰기 전에 남긴 묶인 안무표의 판을 고르는 자리. 묶인 이름은 게터로 준다 —
// draftStore 는 아래(24절 앞)에서 서는데 render 는 그 뒤에야 불린다(refreshProjectFolder · syncSaveTargetNote).
views.history = createHistoryView({
  listHistory: (name) => projectServer.history(name),
  boundName: () => draftStore.bound(),
  restore: restoreFromHistory
});

views.linksBar = createLinksBarView({
  store,
  render,
  titleFetchState: () => LinkCmd.titleFetchState(store),  // 안 넘기면 스피너가 영영 안 뜬다
  // 2026-09 — 링크 편집의 커밋 지점(change·✕·추가·삭제)은 뷰가 소유한다. 커맨드는 히스토리를
  // 쌓지 않는다(usecases 규약). Dirty.history 는 Undo/Redo 버튼만 건드리므로 입력 중에도 안전하다.
  commitHistory: () => render(commitHistory(BOARD_MAIN)),
  // 2026-09 — YouTube 칸(RM-20 부터 영상 패널 `① 영상 고르기` 맨 위 — 소유는 그대로 linksBarView)이 그대로 영상 소스다.
  // ⚠ 확정(change · ✕)에만 불린다. 반환 Dirty 를 그려야 패널이 새 소스를 싣는다.
  onYoutubeUrlCommit: (rawUrl) => render(VideoCmd.setSource(store, { url: rawUrl })),
  debounce,
  fetchTitle,
  commands: {
    setYoutubeUrl: (rawUrl) => LinkCmd.setYoutubeUrl(linkCtx, rawUrl),
    resolveYoutubeTitle: (url, result) => LinkCmd.resolveYoutubeTitle(linkCtx, url, result),
    resetYoutube: () => LinkCmd.resetYoutube(linkCtx),
    setClickupUrl: (rawUrl) => LinkCmd.setClickupUrl(linkCtx, rawUrl),
    resetClickup: () => LinkCmd.resetClickup(linkCtx),
    addCustomLink: () => LinkCmd.addCustomLink(linkCtx),
    updateCustomLink: (id, fields) => LinkCmd.updateCustomLink(linkCtx, id, fields),
    removeCustomLink: (id) => LinkCmd.removeCustomLink(linkCtx, id)
  }
});

views.routineList = createRoutineListView({
  store,
  render,
  dragSession,                                       // ⚠ 같은 인스턴스
  onDragEnd: () => {                                 // 4712
    overlays.clearTrackHighlights(BOARD_MAIN);
    overlays.clearPreview(BOARD_MAIN);
  },
  commands: {
    toggleFavorite: (routineId) => RoutineCmd.toggleFavorite(routineDeps, routineId),
    renameRoutine: (routineId, next) => RoutineCmd.renameRoutine(routineDeps, routineId, next),
    openRoutineEditor: (routineId) => RoutineCmd.openEditor(routineDeps, routineId),
    deleteRoutine: (routineId) => withUndoToast(RoutineCmd.deleteRoutine(routineDeps, routineId), '루틴을 지웠습니다.'),
    setRoutineColor: (routineId, color) => RoutineCmd.setRoutineColor(routineDeps, routineId, color)
  }
});

views.routineEditor = createRoutineEditorView({
  store,
  render,
  canUndo,
  canRedo,
  closeQuickPicker: () => quickPickers[BOARD_ROUTINE].close(),   // 4881
  commands: {
    clear: () => mergeDirty(BoardCmd.clearRoutineBoard(store), commitHistory(BOARD_ROUTINE)), // 4830-4835
    close: () => RoutineCmd.closeEditor(routineDeps),
    rename: (routineId, next) => RoutineCmd.renameRoutine(routineDeps, routineId, next),
    setSize: (size) => RoutineCmd.setRoutineSize(routineDeps, size)
  }
});

const routineActionPopup = createRoutineActionPopup({
  render,
  commands: {
    openRoutineEditor: (routineId) => RoutineCmd.openEditor(routineDeps, routineId),
    // 1751-1752 두 줄 전부. 히스토리 커밋을 빼면 루틴 블록 삭제만 Undo 가 안 된다.
    removeGroup: (groupId) => withUndoToast(
      BoardCmd.removeGroup(store, { boardId: BOARD_MAIN, groupId }), '블록을 지웠습니다.'
    )
  }
});

// 안무 블록의 동작 팝업(2026-09-21). 손가락으로 한 번 탭하면 뜨고(창 폭과 무관 — RM-11), 마우스에서는 우클릭으로 닿는다.
// ⚠ `openPicker` 는 **같은 quickPicker 인스턴스**를 쓴다(`✎` 가 부르는 그것) — 동작을 고르는
//   화면이 두 벌이 되면 한쪽만 고쳐진다.
// RM-12(2026-11-03) — 루틴 편집 보드에도 하나 둔다. 두 번 누르기가 더는 지우지 않아, 고르기가 없는 그 보드에서 블록 하나를
//   지우는 길이 이 팝업뿐이다. 그 보드에는 고르기가 없어 toggleSelection 을 넘기지 않고(「☐ 선택하기」 줄이 빠진다),
//   재생 헤드는 안무표의 시간이라 splitAtPlayhead 도 넘기지 않는다(자르기는 「몇 번째 카운트에서」로 고른다).
/**
 * @param {string} boardId
 * @returns {ReturnType<typeof createPlacementActionPopup>}
 */
// @complexity time=O(1) space=O(1) cc=2
function makePlacementActionPopup(boardId) {
  const isMain = boardId === BOARD_MAIN;
  return createPlacementActionPopup({
    render,
    isSelected: (groupId) => store.get().selection?.has(groupId) || false,
    commands: {
      ...(isMain ? { toggleSelection: (groupId) => BoardCmd.toggleSelection(store, { boardId, groupId }) } : {}),
      // ⚠ 삭제와 히스토리 커밋 둘 다. 커밋을 빼면 이 길로 지운 것만 되돌리기가 안 된다.
      removeGroup: (groupId) => withUndoToast(
        BoardCmd.removeGroup(store, { boardId, groupId }), '블록을 지웠습니다.', boardId
      ),
      // 복사와 히스토리 커밋 둘 다 — Alt+끌기 복사(copyGroupTo)와 같은 커맨드를 바로 뒤 칸으로 부른다(RM-11).
      copyAfter: (groupId) => commitIfChanged(
        BoardCmd.copyGroupAfter(store, { boardId, groupId }, { ids: browserEnv }), boardId
      ),
      openPicker: (groupId, x, y) => quickPickers[boardId].openForGroup(groupId, x, y),
      // 분할 · 병합(RM-16). 재생 헤드가 이 블록 안에 없거나 박자가 없으면 null — 팝업이 카운트 고르기로 떨어진다.
      ...(isMain ? {
        splitAtPlayhead: (groupId) => {
          const sec = playheadSec();
          if (sec === null) return null;
          const dirty = BoardCmd.splitGroupAt(store, { boardId, groupId, sec }, { ids: browserEnv });
          return dirty.boards ? commitIfChanged(dirty, boardId) : null;
        },
      } : {}),
      splitAtCount: (groupId, countInGroup) =>
        commitIfChanged(BoardCmd.splitGroupAt(store, { boardId, groupId, countInGroup }, { ids: browserEnv }), boardId),
      mergePartner: (groupId) => BoardCmd.mergePartnerOf(store, { boardId, groupId }),
      mergeWithNeighbor: (groupId) =>
        commitIfChanged(BoardCmd.mergeWithNeighbor(store, { boardId, groupId }, { ids: browserEnv }), boardId)
    }
  });
}
const placementActionPopup = makePlacementActionPopup(BOARD_MAIN);

// 파트(섹션) 팝업(2026-11-03, RM-23). 마디 이름을 누르면 범위 고르기 · 접고 펴기, 마디 메뉴에서 긋기 · 고치기.
// ⚠ 긋기 · 고치기 · 지우기 · 옮기기 · 한 번 더는 커밋까지 끝낸다(블록과 파트가 한 스냅샷 — 되돌리기 한 단계).
//   접기 · 펴기는 화면의 일이라 커밋하지 않는다.
const partView = createPartView({
  render,
  boardEl: () => boardEl,
  partOf: (row) => PartCmd.partOf(store, row),
  draftOf: (row) => PartCmd.draftPart(store, row),
  maxEndOf: (part) => PartCmd.partMaxEnd(store, part),
  isFolded: (startRow) => PartCmd.foldedStarts(store).has(startRow),
  commands: {
    add: (args) => commitIfChanged(PartCmd.addPart(store, args), BOARD_MAIN),
    update: (args) => commitIfChanged(PartCmd.updatePart(store, args), BOARD_MAIN),
    remove: (args) => withUndoToast(PartCmd.removePart(store, args), str('part.removed')),
    fold: (args) => PartCmd.togglePartFold(store, args),
    move: (args) => commitIfChanged(PartCmd.movePart(store, args, { ids: browserEnv }), BOARD_MAIN),
    repeat: (args) => commitIfChanged(PartCmd.repeatPart(store, args, { ids: browserEnv }), BOARD_MAIN)
  }
});

// 행 라벨의 마디 메뉴(2026-11-02, RM-16). 우클릭 · 길게 누르기로 뜬다 — 메인 보드만(루틴 보드의 행은 편집기 크기가 정한다).
// ⚠ 다섯 줄 모두 커밋까지 끝낸다. 지우기는 블록 지우기와 같이 「되돌리기」 토스트를 붙인다.
const rowActionPopup = createRowActionPopup({
  render,
  labelOf: (row) => `${store.board(BOARD_MAIN).cols}x${row}`,
  // 맨 아래 한 줄 — 파트 안이면 `파트 고치기…`, 아니면 `파트로 묶기…`(RM-23)
  extraItem: (row) => (PartCmd.partOf(store, row)
    ? { label: str('part.menu.edit'), run: (x, y) => partView.openEdit(row, x, y) }
    : { label: str('part.menu.new'), run: (x, y) => partView.openNew(row, x, y) }),
  commands: {
    insertAbove: (row) => commitIfChanged(BoardCmd.insertRowAt(store, { boardId: BOARD_MAIN, row }, { ids: browserEnv }), BOARD_MAIN),
    deleteRow: (row) => withUndoToast(BoardCmd.deleteRowAt(store, { boardId: BOARD_MAIN, row }, { ids: browserEnv }), '마디를 지웠습니다.'),
    duplicateRow: (row) => commitIfChanged(BoardCmd.duplicateRowAt(store, { boardId: BOARD_MAIN, row }, { ids: browserEnv }), BOARD_MAIN),
    moveUp: (row) => commitIfChanged(BoardCmd.moveRowBy(store, { boardId: BOARD_MAIN, row, delta: -1 }, { ids: browserEnv }), BOARD_MAIN),
    moveDown: (row) => commitIfChanged(BoardCmd.moveRowBy(store, { boardId: BOARD_MAIN, row, delta: 1 }, { ids: browserEnv }), BOARD_MAIN)
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 10. 팔레트 입력 — paletteView 의 attachCardInput 이 이것을 늦게 부른다(첫 렌더 시점)
// ─────────────────────────────────────────────────────────────────────────────

const paletteInput = createPaletteInput({
  store,
  render,
  mainBoardEl: boardEl,
  overlays,
  hitTest,
  dragSession,
  longPress,
  openMoveContextMenu: (moveId, x, y) => paletteView.openContextMenu(moveId, x, y),
  askText,                                           // ui/inlinePrompt — input 은 ui 를 import 하지 않는다
  commands: {
    cancelActivePaletteMove: () => PaletteCmd.cancelActivePaletteMove(paletteCtx), // ⚠ 반환을 버린다
    renameMove: (moveId, next) => PaletteCmd.renameMove(paletteCtx, moveId, next),
    placeMoveOnMain: (args) => BoardCmd.placeMoveAt(store, { boardId: BOARD_MAIN, ...args }, { ids: browserEnv }),
    commitMainHistory: () => commitHistory(BOARD_MAIN)
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 11. 보드 컨트롤러 — ⚠ touchDrag 를 **먼저** 만들어 넘긴다
// ─────────────────────────────────────────────────────────────────────────────

function makeBoardController(boardId, extra = {}) {
  const el = boardId === BOARD_MAIN ? boardEl : reBoardEl;
  const commands = boardCommands[boardId];
  const touchDrag = createPlacementTouchDrag({
    el, boardId, store, commands, render, overlays, hitTest, dragSession
  });
  return createBoardController({
    el, boardId, store, commands, render, overlays, hitTest,
    dragSession, pointerSession, touchDrag,
    quickPicker: quickPickers[boardId],
    ...extra
  });
}

// 원본 1525 bindBoardDelegatedEvents(mainCtx)
// ⚠ 「손가락인가」는 컨트롤러가 그 누름의 pointerType 으로 안다(RM-11) — 창 폭(isStacked)은 넘기지 않는다.
//   폭은 배치(사이드바 접기 · 영상 패널 · 팝업 자리)의 일이고 ui/layout 의 몫이다.
makeBoardController(BOARD_MAIN, { routineActionPopup, placementActionPopup, rowActionPopup, longPress, rowLabelTap: partView.tapLabel });

// ─────────────────────────────────────────────────────────────────────────────
// 12. bindControls (원본 1524) — ⚠ bindHotkeys 는 이 안에서 불린다
// ─────────────────────────────────────────────────────────────────────────────

// bindControls 가 쓰는 요소 묶음(input/controls.js 상단 JSDoc 의 키 목록 그대로).
// ⚠ 링크바(#youtubeUrlInput 등)는 여기 없다 — ui/linksBarView 가 통째로 소유한다.
const CONTROL_IDS = [
  'paletteSearch', 'sortAlphaBtn', 'sortAddedBtn', 'sortCategoryBtn', 'sortDirBtn',
  'addMoveBtn', 'newMoveName', 'newMoveCategory',
  'saveBtn', 'loadFileBtn', 'mergeFileBtn', 'saveMoveListBtn', 'loadMoveListBtn',
  'saveCategoriesBtn', 'loadCategoriesBtn', 'clearBtn', 'clearBoardBtn',
  'fileLoader', 'mergeFileLoader', 'moveListLoader', 'categoryLoader',
  'fileNameInput', 'moveListFileNameInput', 'categoryFileNameInput',
  'boardColsInput', 'boardColsDec', 'boardColsInc',
  'defaultCountInput', 'defaultCountDec', 'defaultCountInc',
  'quickPlaceBtn', 'addRoutineBtn'
];
const els = Object.fromEntries(CONTROL_IDS.map(id => [id, byId(id)]));
els.mainBoardEl = boardEl;   // 빈 영역 클릭 선택 해제(1527-1529)

// ── 단축키 (2026-09-20) ──────────────────────────────────────────────────────
//
// 무엇을 들을 수 있는지는 domain/hotkeys 가 정하고, 어디에 담을지는 여기가 정한다.
// ⚠ 안무표가 아니라 **이 브라우저의 취향**이다 — 프로젝트 파일에도 초안에도 들어가지 않는다.
// ⚠ 기본값과 같은 것은 담지 않는다(toSaved) — 손대지 않은 사람에게는 키 자체가 안 생긴다.
let hotkeyMap = normalizeHotkeys(localKv.get(STORAGE_KEYS.hotkeys, null));

/** 바꾼 표를 받아 담는다. 설정 화면이 부르고, 다음 입력부터 바로 듣는다(controls 가 게터로 읽는다). */
function applyHotkeys(next) {
  hotkeyMap = normalizeHotkeys(next);
  const saved = savedHotkeys(hotkeyMap);
  // 전부 기본값으로 돌아왔으면 키를 지운다 — 빈 객체를 남겨 두면 "손댔다"는 흔적만 남는다.
  if (Object.keys(saved).length === 0) localKv.remove(STORAGE_KEYS.hotkeys);
  else localKv.set(STORAGE_KEYS.hotkeys, saved);
  // 툴팁이 글쇠를 싣는다 — 바꾼 즉시 고쳐 쓴다(RM-09).
  syncCommandTitles(document, keysNow);
  views.thumb?.render();
}

/**
 * 지금 편집 중인 보드(RM-13). 루틴 편집기가 열려 있으면 루틴, 아니면 메인.
 * ⚠ 글쇠만 이것을 따른다 — 버튼은 자기가 놓인 보드를 `data-board` 로 안다.
 * @returns {'main'|'routine'}
 */
const activeBoardId = () => (store.get().session.editingRoutineId ? BOARD_ROUTINE : BOARD_MAIN);

/** 글쇠 · 버튼이 건넨 보드 이름을 보드 id 로. 모르는 값이면 메인. */
const boardIdOf = (board) => (board === BOARD_ROUTINE ? BOARD_ROUTINE : BOARD_MAIN);

// ── 키보드 편집의 보관 자리 (RM-13) ────────────────────────────────────────────
// ⚠ 담아 둔 블록은 **이 창 안에만** 있다(시스템 클립보드에 쓰지 않는다). 안무표가 아니라 편집 중의 손 짐이라
//   저장 · 되돌리기 · 초안 어디에도 들어가지 않고, 새로고침하면 빈다.
/** @type {import('../domain/keyboardEdit.js').ClipBlock[]} */
let clipboard = [];
/** 마지막으로 누른 메인 보드의 빈 칸. 고른 블록이 없을 때 붙여넣기가 여기 놓인다. */
let pasteCell = null;

/** 보드 위 한 점의 칸. 메인 보드 밖이면 null. 빈 칸 누름을 기억할 때만 쓴다. */
function rememberPasteCell(clientX, clientY) {
  const hit = hitTest.hitTest(clientX, clientY, { boardEl, board: store.get().boards[BOARD_MAIN], boardId: BOARD_MAIN });
  pasteCell = hit.inBoard && Number.isFinite(hit.row) && Number.isFinite(hit.col) ? { row: hit.row, startIndex: hit.col } : null;
}

/** 바꾼 것이 있으면 그 보드의 히스토리에 한 단계를 쌓는다 — 글쇠 한 번이 되돌리기 한 단계다. */
function commitIfChanged(dirty, boardId) {
  if (!dirty || !Object.keys(dirty).some(k => k !== 'notify')) return dirty;
  return mergeDirty(dirty, commitHistory(boardId));
}

/**
 * 고른 블록을 한 방향으로 옮긴다. ⚠ 고른 것이 없으면 거짓 — 화살표의 스크롤을 막지 않는다.
 * @param {string} board
 * @param {'left'|'right'|'up'|'down'|'barLeft'|'barRight'} dir
 */
function nudge(board, dir) {
  const boardId = boardIdOf(board);
  if (!BoardCmd.copySelection(store, { boardId }).length) return false;
  const delta = nudgeDelta(dir, store.get().boards[boardId].cols);
  render(commitIfChanged(BoardCmd.nudgeSelection(store, { boardId, delta }, { ids: browserEnv }), boardId));
  return true;
}

/** 명령 하나의 지금 글쇠. 툴팁 · 일람이 읽는다. */
const keysNow = (id) => hotkeyMap[id];
// 선택 액션 바(RM-14) — 단추 글자 · 툴팁은 등록부에서, 누름은 bindCommandButtons 의 data-command 길로 간다.
// ⚠ 연습 바는 이보다 뒤에 만들어진다 — canRun 은 누를 때마다 views.practice 를 다시 읽는다.
views.selectionBar = createSelectionBar({
  store,
  keysOf: keysNow,
  canRun: (id) => (id === 'practiceSelection' ? Boolean(views.practice?.canPracticeSelection?.()) : true),
});

/**
 * 재생 헤드가 서 있는 초(RM-16 자르기). 세로선이 그려지는 조건(박자가 있고 영상이나 박자 시계가 돈다)과 같을 때만
 * 값이고, 아니면 null — 그때는 블록 팝업의 「몇 번째 카운트에서」가 길이다.
 * ⚠ 재생기 · 시계는 이 표보다 뒤에 만들어지므로 누르는 시점에 읽는다(영상 쪽 줄과 같은 까닭).
 */
// @complexity time=O(1) space=O(1) cc=5
function playheadSec() {
  if (!VideoCmd.isTempoReady(store)) return null;
  if (!(hasMediaSource() || playerKind === 'clock')) return null;
  const sec = currentVideoSec();
  return Number.isFinite(sec) ? sec : null;
}

/**
 * 프로젝트 저장 — `프로젝트 저장` 버튼과 명령 팔레트가 같은 이 함수를 부른다(RM-09).
 * ⚠ 다운로드는 유스케이스가 그대로 한다(정적 호스팅에서도 저장이 되어야 한다). 보관 폴더 쓰기는
 *   **여기서** 한다 — 비동기이고 어댑터를 아는 자리가 app/main 뿐이기 때문이다(clipServer 와 같은 규약).
 * @param {{fileName: string}} options
 */
function saveProjectNow(options) {
  const dirty = ProjectCmd.saveProject(projectDeps, options);
  // 방금 저장한 항목은 목록 맨 앞이고 **메모리에는** 내용을 들고 있다(pushRecent). 담기는 자리(IndexedDB)만 목록과 내용을 가른다(RM-33).
  const fileName = (store.get().recents.projects[0] || {}).fileName;
  const payload = (store.get().recents.projects[0] || {}).data;
  if (fileName && payload) {
    projectServer.save(fileName, payload).then((saved) => {
      if (!saved) return;
      // **여기서 묶는다**(2026-09-22). 이 순간부터 자동 담기가 `_작업중` 이 아니라 이 파일로 간다 —
      // 「이름을 붙이고 며칠을 작업해도 저장본이 없다」가 이 한 줄로 끝난다.
      // ⚠ 서버가 실제로 받아 줬을 때만 묶는다. 폴더에 없는 이름에 묶으면 다음 부팅의 되살리기가 빈손이다.
      draftStore.bind(fileName);
      syncSaveTargetNote();
      refreshProjectFolder();
    });
  }
  return dirty;
}

// ── 명령 등록부의 실행 (RM-09) ──────────────────────────────────────────────
//
// 무엇이 있는지(id · 라벨 · 글쇠)는 domain/commands 가 정하고, **무엇을 하는지는 여기 한 표**가 정한다.
// 글쇠(input/controls 의 bindHotkeys)도 `data-command` 버튼(bindCommandButtons)도 이 표 하나를 거친다.
// ⚠ 줄은 등록부의 id 와 **하나씩 맞아야 한다.** 빠지면 부팅 때 콘솔에 적고(warnMissingRunners),
//   `node tools/check-principles.mjs`(D-14)가 글자로 맞춰 세어 붉어진다 — 이름으로 잇는 배선은 빠져도 조용하다.
// ⚠ 반환값은 「기본 동작을 막을까」다(글쇠일 때만 쓴다). 그리기는 각 줄이 스스로 한다.
// ⚠ 영상 쪽 줄은 **늦게 묶는다** — 이 표가 views.video 보다 먼저 만들어지므로 누르는 시점에 읽는다.
/** 내보내기 유스케이스의 협력자(RM-21) — 글자는 store 에서, 클립보드 · 내려받기 · 인쇄 창은 브라우저 어댑터가. */
const sheetDeps = Object.freeze({ store, files: browserFileIO, env: browserEnv });

/** @type {Readonly<Record<string, (ctx: {board: string, source: string}) => boolean>>} */
const COMMAND_RUNNERS = Object.freeze({
  capture: () => Boolean(views.video && views.video.captureToggle()),
  skip: () => Boolean(views.video && views.video.captureSkip()),
  // ⚠⚠ **`스페이스`(재생·일시정지)가 파사드에서 빠져 2026-09-20~22 내내 안 먹었다.** 그때는 표가 셋이었다.
  play: () => Boolean(views.video && views.video.togglePlay()),
  // ⚠ Escape 는 **받아 적는 중이면 그것부터 닫는다**(2026-09-13). 아니면 예전대로 팔레트의 고른 동작을 푼다.
  //   언제나 거짓 — 예전에도 Escape 의 기본 동작을 막지 않았다(열린 메뉴들이 같은 글쇠를 따로 듣는다).
  stop: () => {
    if (views.video && views.video.stopCapture()) return false;
    const dirty = PaletteCmd.cancelActivePaletteMove(paletteCtx);
    if (dirty) render(dirty);
    return false;
  },
  undo: ({ board }) => { render(undo(board === BOARD_ROUTINE ? BOARD_ROUTINE : BOARD_MAIN)); return true; },
  redo: ({ board }) => { render(redo(board === BOARD_ROUTINE ? BOARD_ROUTINE : BOARD_MAIN)); return true; },
  // ▶ 영상으로 채우기 — 채우기 줄의 버튼은 여닫고, 엄지 바의 버튼은 패널이 닫혀 있을 때만 보이므로 결국 연다.
  videoPanel: () => { render(VideoCmd.togglePanel(store)); return true; },
  // 📁 파일을 고르는 창은 영상 패널이 쥔 <input type=file> 이 띄운다. 닫혀 있으면 먼저 연다.
  videoFile: () => {
    if (!VideoCmd.panelState(store).open) render(VideoCmd.openPanel(store));
    return Boolean(views.video && views.video.openFile());
  },
  // ⚠ 메인과 루틴은 **각자의** 퀵피커를 닫는다. 그대로 넘기면 첫 인자가 truthy 라 미리보기가 남는다(1692).
  // ── 키보드 편집(RM-13) — 지금 보드에서 고른 블록에 먹는다. 고른 것이 없으면 거짓(스크롤 · 글자 복사를 막지 않는다).
  nudgeLeft: (ctx) => nudge(ctx.board, 'left'),
  nudgeRight: (ctx) => nudge(ctx.board, 'right'),
  nudgeUp: (ctx) => nudge(ctx.board, 'up'),
  nudgeDown: (ctx) => nudge(ctx.board, 'down'),
  nudgeBarLeft: (ctx) => nudge(ctx.board, 'barLeft'),
  nudgeBarRight: (ctx) => nudge(ctx.board, 'barRight'),
  deleteSelection: ({ board }) => {
    const boardId = boardIdOf(board);
    const count = BoardCmd.copySelection(store, { boardId }).length;
    if (!count) return false;
    render(withUndoToast(BoardCmd.removeSelection(store, { boardId }), count > 1 ? `블록 ${count}개를 지웠습니다.` : '블록을 지웠습니다.', boardId));
    return true;
  },
  // ── 선택 액션 바(RM-14) — 바에만 단추가 있고 글쇠는 없다. 팔레트로도 부른다.
  // 고른 블록 반복은 영상 패널의 `고른 블록 반복` 과 같은 길(ui/practiceBar)이다. 박자 · 재생기가 없으면 거짓.
  practiceSelection: () => Boolean(views.practice?.practiceSelection?.()),
  routineFromSelection: () => {
    if (!store.selection.size) return false;
    render(RoutineCmd.createFromSelection(routineDeps));
    return true;
  },
  copySelection: ({ board }) => {
    const clip = BoardCmd.copySelection(store, { boardId: boardIdOf(board) });
    if (!clip.length) return false;
    clipboard = clip;
    render({ notify: notice('status', clip.length > 1 ? `블록 ${clip.length}개를 담았습니다.` : '블록을 담았습니다.') });
    return true;
  },
  paste: ({ board }) => {
    if (!clipboard.length) return false;
    const boardId = boardIdOf(board);
    const at = BoardCmd.pasteAnchor(store, { boardId, fallback: boardId === BOARD_MAIN ? pasteCell : null });
    render(commitIfChanged(BoardCmd.pasteClip(store, { boardId, clip: clipboard, at }, { ids: browserEnv }), boardId));
    return true;
  },
  // 복제는 담아 둔 것을 건드리지 않는다 — 붙여넣기와 **같은 커맨드**(pasteClip)에 지금 고른 것을 넘긴다.
  duplicate: ({ board }) => {
    const boardId = boardIdOf(board);
    const clip = BoardCmd.copySelection(store, { boardId });
    if (!clip.length) return false;
    const at = BoardCmd.pasteAnchor(store, { boardId });
    render(commitIfChanged(BoardCmd.pasteClip(store, { boardId, clip, at }, { ids: browserEnv }), boardId));
    return true;
  },
  // 재생 헤드에서 자르기(RM-16) — 메인 안무표만(세로선은 메인에만 선다). 박자가 없으면 알림만 뜬다.
  // @complexity time=O(t·n log n) space=O(n) cc=2
  splitAtPlayhead: () => {
    const sec = playheadSec();
    if (sec === null) { render({ notify: notice('status', '재생 헤드가 없습니다 — 박자를 맞추고 영상(또는 박자 시계)을 켜거나, 블록 팝업에서 몇 번째 카운트인지 고르세요.') }); return true; }
    render(commitIfChanged(BoardCmd.splitAtPlayhead(store, { boardId: BOARD_MAIN, sec }, { ids: browserEnv }), BOARD_MAIN));
    return true;
  },
  selectAll: ({ board }) => {
    const dirty = BoardCmd.selectAll(store, { boardId: boardIdOf(board) });
    if (dirty === NONE) return false;
    render(dirty);
    return true;
  },
  // 블록 위 이름 입력(RM-15) — Enter · F2 · 글자 한 자(initial) · 영상 패널의 `고른 블록에 이름 붙이기` 가 모두 여기로 온다.
  nameBlock: (ctx) => openNaming(ctx),
  quickPlace: ({ board }) => {
    const boardId = board === BOARD_ROUTINE ? BOARD_ROUTINE : BOARD_MAIN;
    render(BoardCmd.toggleQuickPlaceMode(store, { boardId }, { closeQuickPicker: () => quickPickers[boardId].close() }));
    return true;
  },
  saveProject: () => { render(saveProjectNow({ fileName: byId('fileNameInput').value })); return true; },
  rename: () => { views.fileMenu?.open(); return true; },
  // ── 내보내기(RM-21) — 파일 메뉴의 버튼 셋. 누르면 메뉴를 닫는다(내려받기 · 인쇄 창이 메뉴 위로 뜨지 않게).
  //   클립보드는 비동기라 알림을 then 으로 그린다. 글자 · 파일은 유스케이스가, 클립보드 · 내려받기 · 인쇄 창은 browserFileIO 가.
  copySheet: () => {
    views.fileMenu?.close();
    SheetCmd.copySheetText(sheetDeps, { fileName: byId('fileNameInput').value }).then(render);
    return true;
  },
  downloadSheetHtml: () => {
    views.fileMenu?.close();
    render(SheetCmd.downloadSheetHtml(sheetDeps, { fileName: byId('fileNameInput').value }));
    return true;
  },
  printSheet: () => {
    views.fileMenu?.close();
    render(SheetCmd.printSheet(sheetDeps));
    return true;
  },
  // 명령을 찾는 두 화면 — 등록부를 읽기만 한다. 실행은 다시 이 표로 돌아온다.
  palette: () => { views.commandPalette?.openPalette(); return true; },
  shortcuts: () => { views.commandPalette?.openSheet(); return true; },
  openSettings: () => { views.settings?.open(); return true; },
  openDocs: () => { views.docs?.open(); return true; }
});

/**
 * 등록부의 명령 하나를 실행한다. 모르는 id 는 아무 일도 하지 않고 거짓.
 * @param {string} id
 * @param {{board?: string, source?: string}} [ctx]
 * @returns {boolean} 기본 동작을 막을까
 */
function runCommand(id, ctx = {}) {
  const run = COMMAND_RUNNERS[id];
  if (typeof run !== 'function') return false;
  return Boolean(run({ board: ctx.board || BOARD_MAIN, source: ctx.source || '', initial: ctx.initial || '', anchor: ctx.anchor || null }));
}

// ── 블록 위 이름 입력 (RM-15) ─────────────────────────────────────────────────
//
// 고른 블록 위에 이름 입력(ui/inlinePrompt.askName)을 띄우고, 닫힌 방식에 따라 붙이고 · 되돌리기 한 단계를 쌓고 ·
// Tab 이면 표 위 차례의 다음 `?` 로 선택을 옮겨 다시 연다. 추천은 domain/moveMatch.suggestMoves(동작 고르기 창과 같은 규칙).
// ⚠ 메인 보드만이다 — 고르기는 메인 보드에만 있다. 루틴 편집기가 열려 있으면 거짓을 돌려줘 글쇠의 기본 동작을 막지 않는다.
// ⚠ 한글 자모 · IME 글쇠(`Process`)로 열릴 때는 **빈 입력**으로 열고 기본 동작을 막지 않는다 — 첫 자모를 값으로 옮기면
//   글자가 두 번 들어간다. 그런데 막지 않아도 **조합은 이어지지 않는다**(RM-50 · RM-51 이 실제 macOS 2벌식으로 쟀다):
//   body 에서 시작한 글쇠는 입력기가 조합 없이 맺어, 「스윙」이 「ㅅㅡ윙」, 「한」이 「ㅎㅏㄴ」으로 흩어져 들어간다.
//   조합은 입력기의 일이라 앱이 고칠 수 없다 — 그래서 askName 에 jamoRejoin 을 켜, 맺힌 뒤 흩어진 자모를
//   2벌식 규칙(domain/hangul.joinJamo)으로 다시 묶는다. 만든 글쇠 이벤트 시험은 이 길을 못 잡는다 — 실기로 잰다(PRINCIPLES).

/** 한글 자모 · IME 글쇠인가 — 첫 자를 값으로 옮기지 않고 빈 입력으로 열고, 맺힌 뒤 자모를 다시 묶는다. */
const isImeKey = (ch) => ch === 'Process' || /[\u3131-\u318e\u1100-\u11ff\ua960-\ua97f\ud7b0-\ud7ff]/.test(ch);

/** 메인 보드에서 지금 고른 그룹 — 보드 위에 있는 것만, 루틴 블록은 뺀다(루틴 이름은 루틴 목록이 주인). */
// @complexity time=O(n+s) space=O(n) cc=4
function selectedGroupsOnMain() {
  const state = store.get();
  const heads = new Map();
  for (const p of state.boards[BOARD_MAIN].placements) if (!heads.has(p.groupId)) heads.set(p.groupId, p);
  return [...(state.selection || [])].filter(id => heads.has(id) && heads.get(id).type !== 'routine');
}

/** 그룹의 첫 조각 요소. 다시 그린 뒤에 찾아야 한다 — 행을 다시 그리면 요소가 바뀐다. */
const blockElOf = (groupId) => boardEl.querySelector(SEL.placementsOfGroup(groupId));

/** 고른 그룹들 가운데 표 위 차례로 맨 뒤의 것 — 여럿에 붙인 뒤 Tab 이 그 뒤부터 잇는다. */
// @complexity time=O(s·n log n) space=O(n) cc=3
function lastByOrder(groupIds) {
  const placements = store.get().boards[BOARD_MAIN].placements;
  const firstOf = (gid) => placements.filter(p => p.groupId === gid).sort((a, b) => a.row - b.row || a.startIndex - b.startIndex)[0];
  return [...groupIds].sort((a, b) => { const x = firstOf(a), y = firstOf(b); return x.row - y.row || x.startIndex - y.startIndex; }).pop();
}

/**
 * 이름 입력을 연다. @returns {boolean} 열었고 글쇠의 기본 동작을 막을까
 * @param {{ board?: string, initial?: string, anchor?: Element|null }} ctx
 */
// @complexity time=O(n) space=O(n) cc=12
function openNaming(ctx = {}) {
  if (boardIdOf(ctx.board) !== BOARD_MAIN) return false;
  const chosen = selectedGroupsOnMain();
  if (!chosen.length) return false;
  const placements = store.get().boards[BOARD_MAIN].placements;
  const ime = isImeKey(ctx.initial || '');
  const first = ime ? '' : (ctx.initial || '');
  const suggest = (q) => suggestMoves(store.get().library, q, store.get().favorites.moveNames);
  const after = (named, via, from) => {
    if (named) render(commitHistory(BOARD_MAIN));          // 블록 하나(한 번)에 되돌리기 한 단계
    views.video?.syncSelection();                            // `이름 붙일 것 N개` 가 줄어든다
    if (via === 'tab' || via === 'shift-tab') stepToPending(from, via === 'tab' ? 'next' : 'prev');
  };

  if (chosen.length > 1) {
    // 여럿을 골랐으면 그중 이름 없는 것에만 한 이름 — 영상 패널의 `고른 블록에 이름 붙이기` 와 같은 커맨드다.
    const pending = chosen.filter(gid => placements.some(p => p.groupId === gid && isPending(p)));
    if (!pending.length) { render({ notify: notice('status', '고른 블록은 모두 이름이 있습니다.') }); return true; }
    const title = pending.length > 1 ? `고른 블록 ${pending.length}개의 이름` : '이 블록의 이름';
    askName({ anchor: ctx.anchor || blockElOf(pending[0]), title, value: first, suggest, jamoRejoin: ime }).then(({ value, via }) => {
      const { named, ...dirty } = CaptureCmd.nameSelected(store, { label: value }) || {};
      render(dirty);
      after(named, via, lastByOrder(pending));
    });
    return !ime;
  }

  const gid = chosen[0];
  const head = placements.find(p => p.groupId === gid);
  askName({
    anchor: ctx.anchor || blockElOf(gid),
    title: '이 블록의 이름',
    value: first || (isPending(head) ? '' : head.name),
    selectAll: !first,                                       // 이름 있는 블록은 통째로 골라 갈아 끼운다
    suggest,
    jamoRejoin: ime                                          // 한글 낱자로 열었을 때만 흩어진 자모를 다시 묶는다(RM-50)
  }).then(({ value, via }) => {
    const { named, ...dirty } = CaptureCmd.nameGroupTo(store, { boardId: BOARD_MAIN, groupId: gid, label: value }) || {};
    render(dirty);
    after(named, via, gid);
  });
  return !ime;
}

/** 표 위 차례의 다음(앞) `?` 를 골라 보이고 입력을 다시 연다. 더 없으면 알린다. */
// @complexity time=O(n log n) space=O(n) cc=4
function stepToPending(fromGroupId, dir) {
  const next = adjacentPendingGroupId(store.get().boards[BOARD_MAIN].placements, fromGroupId, dir);
  if (!next) {
    render({ notify: notice('status', dir === 'next' ? '이름 없는 블록을 다 채웠습니다.' : '앞에 이름 없는 블록이 없습니다.') });
    return;
  }
  render(BoardCmd.selectOnly(store, { boardId: BOARD_MAIN, groupId: next }));
  const el = blockElOf(next);
  if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  openNaming({ board: BOARD_MAIN });
}

// 등록부와 실행 표가 어긋났는지 부팅 때 한 번 본다. ⚠ 던지지 않는다 — 명령 하나가 빠졌다고 앱이 안 뜨면 그게 더 나쁘다.
{
  const { missing, unknown } = runnerGaps(COMMAND_RUNNERS);
  if (missing.length) console.warn('[명령] 등록부에 있는데 실행이 없다 — 그 글쇠와 버튼은 아무 일도 하지 않는다:', missing.join(' · '));
  if (unknown.length) console.warn('[명령] 실행만 있고 등록부에 없다 — 아무도 부르지 않는다:', unknown.join(' · '));
}

// 마크업의 `data-command` 버튼에 등록부의 툴팁을 단다(RM-09). 글쇠를 바꾸면 applyHotkeys 가 다시 단다.
syncCommandTitles(document, keysNow);

// Ctrl+K 명령 팔레트 · `?` 단축키 일람(RM-09). 둘 다 등록부를 읽기만 하고, 고른 명령은 runCommand 로 돌아온다.
views.commandPalette = createCommandPalette({ run: (id) => runCommand(id, { source: 'palette' }), keysOf: keysNow });

bindControls({
  els,
  store,
  render,
  confirmOnce,
  fileIO: browserFileIO,
  runCommand,
  // 단축키가 먹는 보드(RM-13) — 루틴 편집기가 열려 있으면 루틴 보드다. 버튼은 `data-board` 로 따로 가른다.
  activeBoardId,
  rememberCell: rememberPasteCell,
  // 글자 한 자로 이름 입력을 열지(RM-15) — 메인 보드에 고른 블록이 있을 때만.
  hasSelection: () => selectedGroupsOnMain().length > 0,
  // ⚠ 게터다 — 설정에서 바꾸면 다음 입력부터 바로 들어야 한다(값으로 주면 묶은 시점에 갇힌다).
  hotkeys: () => hotkeyMap,
  commands: {
    setSearchQuery: (value) => PaletteCmd.setSearchQuery(paletteCtx, value),
    setSortMode: (mode) => PaletteCmd.setSortMode(paletteCtx, mode),
    setSortDir: (dir) => PaletteCmd.setSortDir(paletteCtx, dir),
    addMove: (rawName, category) => PaletteCmd.addMove(paletteCtx, rawName, category),
    commitHistory,
    saveMoveList: (options) => ProjectCmd.saveMoveList(projectDeps, options),
    saveCategories: (options) => ProjectCmd.saveCategories(projectDeps, options),
    loadProjectFromFile: (input) => openLinksIfAny(ProjectCmd.loadProjectFromFile(projectDeps, input)),
    mergeProjectFromFile: (input) => openLinksIfAny(ProjectCmd.mergeProjectFromFile(projectDeps, input)),
    loadMoveListFromFile: (input) => ProjectCmd.loadMoveListFromFile(projectDeps, input),
    loadCategoriesFromFile: (input) => ProjectCmd.loadCategoriesFromFile(projectDeps, input),
    // ⚠ 링크 초기화까지 포함(4484-4490). saveLinks 는 storage 파사드의 것과 같은 함수다.
    // 전체 초기화는 「새 문서」다 — 묶임을 풀어 자동 담기가 임시 칸으로 돌아가게 한다(2026-09-22).
    // ⚠ 묶여 있던 **파일은 지우지 않는다.** 초기화는 화면을 비우는 일이고, 파일을 지우는 길은
    //   최근 목록의 `삭제`(휴지통) 하나다.
    clearBoard: () => {
      draftStore.unbind();
      syncSaveTargetNote();
      return BoardCmd.clearBoard(store, { storage });
    },
    // 안무표만 비우기(2026-09-21) — 링크·영상은 건드리지 않는다.
    clearPlacements: () => BoardCmd.clearPlacements(store),
    setBoardRows: (args) => BoardCmd.setBoardRows(store, { boardId: BOARD_MAIN, ...args }),
    setDefaultCount: (value) => BoardCmd.setDefaultCount(store, { value }),
    clearSelection: () => BoardCmd.clearSelection(store),
    createRoutine: () => RoutineCmd.createRoutine(routineDeps)
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 13. 첫 렌더 시퀀스 — 원본 init 1530-1540 과 한 줄씩 대응
// ─────────────────────────────────────────────────────────────────────────────

views.toolbar.render();                                   // 1530 syncBoardSizeUI 의 입력창·제목
// 1530 syncBoardSizeUI 안의 updateMobileCellSize(2943). ⚠ 보드 골격보다 **먼저** CSS 변수를 쓴다.
syncCellSize({
  cols: store.board(BOARD_MAIN).cols,
  boardEl,
  noteRoot: byId('mainBoardWrap')
});
views.category.renderOptions();                           // 1531 renderCategoryOptions
views.category.renderManager();                           //      → 2967 의 무조건 사슬
views.category.renderLegend();                            // 1532
views.palette.render();                                   // 1533
views.board[BOARD_MAIN].renderAll(true);                  // 1534 renderBoard(true)
views.savedLists.renderAll();                             // 1535-1537 renderSavedList ×3
views.routineList.render();                               // 1538

// 1539 initLinksBar → loadLinks() + renderLinksBar()
// ⚠ 커맨드가 아니라 store 직행이고 normalizeLinks 를 **옵션 없이** 부른다 —
//   옵션을 주면 저장된 커스텀 링크의 id 가 새로 발급돼 동작이 바뀐다.
store.patch('links', normalizeLinks(loadLinksRaw()));
views.linksBar.render();

render(commitHistory(BOARD_MAIN));                        // 1540 saveHistory()

// ─────────────────────────────────────────────────────────────────────────────
// 14. 셸 리스너 (원본 1542-1678) — ⚠ 첫 렌더가 끝난 **뒤**여야 document 리스너 순서가 같다
// ─────────────────────────────────────────────────────────────────────────────

views.layout = initLayout({ getCols: () => store.board(BOARD_MAIN).cols });

// ─────────────────────────────────────────────────────────────────────────────
// 15. 루틴 편집기 (원본 initRoutineEditorEvents IIFE 4889 — init 이후에 평가된다)
// ─────────────────────────────────────────────────────────────────────────────

// longPress — 손가락으로 몸통을 길게 눌러 옮긴다(RM-12). 옛 이동 손잡이는 길게 누르지 않아도 됐다.
// placementActionPopup — 손가락 탭 · 우클릭의 블록 팝업. 두 번 누르기가 더는 지우지 않아 이 보드의 `× 지우기` 길이다(RM-12).
makeBoardController(BOARD_ROUTINE, { longPress, placementActionPopup: makePlacementActionPopup(BOARD_ROUTINE) });
views.routineEditor.sync();   // 패널은 마크업이 이미 display:none 이라 무동작이다(상태와 한 번 맞춘다)

// ─────────────────────────────────────────────────────────────────────────────
// 16. 영상 패널 — 재생기(어댑터) · 패널 뷰 · 재생 헤드 (2026-09 신설)
//
// ⚠ **어댑터를 아는 자리는 여기 하나다.** 뷰는 MediaPlayer 계약만 보고, 유스케이스는 초만 받는다.
// ⚠ 재생기는 **패널이 실제로 보이는 순간에** 만든다. 한 번도 안 연 사용자에게 유튜브 요청이
//   나가면 안 된다(createYouTubePlayer 는 생성만으로는 DOM·네트워크를 건드리지 않고,
//   첫 load(source) 에서 <script> 가 붙는다).
// ⚠ kind 가 같으면 pickPlayer 를 **다시 부르지 않는다** — load() 만 불러야 iframe 이 재로드되지 않는다.
// ⚠ 재생 위치·재생 상태는 store 에 넣지 않는다. 시각은 어댑터의 표본을 rAF 에서 보간해 쓴다(채널 B).
// ─────────────────────────────────────────────────────────────────────────────

const videoFrameEl = byId('videoFrame');
/** 자세 오버레이 캔버스. 재생기를 갈아 끼워도 이것만은 프레임 안에 남는다. */
const videoPoseCanvasEl = byId('videoPoseCanvas');

/**
 * 지금 실제로 쓰는 영상 URL(유튜브). 링크바가 원본이고 `media.source` 는 그 확정 사본이다.
 * ⚠ 폴백이 있는 이유: 이 기능 이전에 저장한 프로젝트 파일에는 media 블록이 아예 없다.
 *   그런 파일을 열면 링크바에는 주소가 있는데 media.source 는 null 이므로, 그때는 링크바를 읽는다.
 * ⚠ 파일 소스면 빈 문자열이다 — 파일에는 URL 이 없다(아래 localFile 이 그 실물이다).
 */
function videoSourceUrl() {
  const source = VideoCmd.mediaState(store).source;
  if (source && source.kind === 'file') return '';
  return source ? source.url : (store.links.youtubeUrl || '');
}

/**
 * 이 세션에서 실제로 고른 로컬 영상 파일. **store 에 들어가지 않는다** — blob URL 은 이 실행에서만 살고,
 * 파일 객체는 직렬화할 수 없다. store 에는 파일명만 남는다(usecases/videoCommands.setFileSource).
 * ⚠ blob URL 은 만든 쪽이 revoke 한다. 갈아 끼울 때 앞의 것을 놓지 않으면 파일 크기만큼 메모리가 샌다.
 * @type {{name: string, url: string}|null}
 */
let localFile = null;

/** 저장된 파일 소스와 이 세션에서 고른 파일이 같은가. 다시 열었을 때는 이름만 있고 파일이 없다. */
function localFileLoaded() {
  const source = VideoCmd.mediaState(store).source;
  return !!(source && source.kind === 'file' && localFile && localFile.name === source.name);
}

/** 파일 소스가 실제로 재생 가능한가 — 이 세션에서 고른 파일이거나, 서버가 그 경로를 가지고 있거나. */
function fileSourceReady() {
  const source = VideoCmd.mediaState(store).source;
  if (!source || source.kind !== 'file') return false;
  return localFileLoaded() || !!(clipServerConfig && source.path && serverClipOk === source.path);
}

/**
 * 재생기에 실을 MediaSource. store 의 소스 참조(파일명/URL)를 이 세션의 실물(blob URL/videoId)로 바꾼다.
 * 파일 소스인데 아직 안 골랐으면 null — 소스 없음과 같이 널 재생기로 간다(패널은 "다시 골라 달라"고 안내한다).
 * @returns {import('../ports/media.js').MediaSource|null}
 */
function currentMediaSource() {
  const source = VideoCmd.mediaState(store).source;
  if (source && source.kind === 'file') {
    if (localFileLoaded()) return { kind: 'file', url: localFile.url, name: localFile.name };
    // 서버 모드: 보관 경로가 있으면 서버가 스트리밍한다(Range 지원). 파일을 다시 고를 필요가 없다.
    if (clipServerConfig && source.path && serverClipOk === source.path) {
      return { kind: 'file', url: clipServer.urlFor(source.path), name: source.name };
    }
    return null;
  }
  return mediaSourceFromUrl(videoSourceUrl());
}

/** 재생기에 실을 것이 있는가. 재생 헤드는 이것이 거짓이면 그리지 않는다. */
const hasMediaSource = () => currentMediaSource() != null;

/** 소스 없음 = 널 재생기. 덕분에 아래 어느 줄에도 `player?.` 가 생기지 않는다. */
let player = pickPlayer(null, {});
let playerKind = 'null';
/** 마지막으로 load() 에 넘긴 소스의 식별자(videoId 나 blob URL). 같으면 다시 싣지 않는다(iframe 재로드 방지). */
let loadedVideoKey = '';
/**
 * 지금 화면의 자세 분석이 어느 영상(loadedVideoKey)의 것인가. 비었으면 분석이 없다.
 * ⚠ loadedVideoKey 와 따로 둔다 — 재생기 종류가 바뀌면(서버 클립 확인 중 null 을 거쳐 file) loadedVideoKey 가
 *   비어 「영상이 바뀌었다」를 놓쳤다. 그래서 다른 클립 위에 옛 관절이 남았다(RM-30 브라우저 시험에서 잼).
 */
let poseOwnerKey = '';
/**
 * 되살리기를 이미 해 본 영상(loadedVideoKey). 「분석 지우기」 뒤에 저절로 되살아나지 않게 한다 — 영상을 다시 열면
 * (실리는 소스가 바뀌면) 비워서 되살아난다. 16-c 의 것이지만 ensurePlayer 가 부팅 중에도 비우므로 여기 둔다(TDZ).
 */
let poseRestoredFor = '';
/** 길이는 상태가 바뀔 때만 다시 읽는다 — getDuration 폴링은 iframe 경계를 넘는다. */
let videoDurationSec = null;
let unsubscribeVideoState = () => {};
let unsubscribeVideoTime = () => {};

/**
 * 구간 반복. 표본이 반복 구간의 끝을 넘으면 처음으로 되감는다 — 뜻(loop · 마디 반복 · In/Out)은 store 의 화면 상태이고
 * 실행은 어댑터를 아는 이 자리의 몫이다. 표본은 재생 중 100ms 마다 오므로 최대 0.1초 넘어간 뒤 돌아온다.
 * 구간은 VideoCmd.loopSpan 이 정한다: 마디 반복(RM-22)이 잡혀 있으면 **그 카운트 구간을 지금 박자로** 바꾼 것,
 * 아니면 In~Out 이다. 초를 들고 있지 않으므로 보정점을 고치면 반복 구간도 그 자리에서 따라온다.
 * ⚠ seek 은 표본을 동기로 다시 쏘지만 그때는 sec 이 처음이라 이 조건에 다시 걸리지 않는다(재귀 없음).
 * @param {import('../ports/media.js').TimeSample} sample
 * @returns {boolean} 되감았으면 참 — 이 표본은 이제 낡았다(onVideoTime 이 소리 계획에 넘기지 않는다)
 */
function enforceLoop(sample) {
  if (!sample || !sample.playing) return false;
  if (!VideoCmd.panelState(store).loop) return false;
  const span = VideoCmd.loopSpan(store);
  if (!span) return false;
  if (sample.sec >= span.endSec) { player.seek(span.startSec); return true; }
  return false;
}

/**
 * 카운트 소리(RM-22). 표본마다 다음 0.35초 안의 카운트를 미리 예약한다 — 언제 칠지는 domain/practice.planClicks 가,
 * 소리는 adapters/audio 가 낸다. 되감기 · 탐색 · 배속 바꿈 · 멈춤이면 걸어 둔 예약을 버리고 다시 건다.
 * ⚠ 반복 구간의 끝에서 예약을 자른다(planClicks) — 되감기가 0.1초 늦게 일어나도 끝 박이 한 번 더 울리지 않는다.
 */
const countClicks = createCountClicks();
let clickPlan = EMPTY_CLICK_PLAN;

function resetClicks() {
  countClicks.cancel();
  clickPlan = EMPTY_CLICK_PLAN;
}

function tickClicks(sample) {
  const p = VideoCmd.panelState(store);
  if (!p.clicks) {
    if (clickPlan !== EMPTY_CLICK_PLAN) resetClicks();
    return;
  }
  const plan = planClicks(clickPlan, {
    sample,
    tempo: VideoCmd.mediaState(store).tempo,
    cols: store.board(BOARD_MAIN).cols,
    loop: p.loop ? VideoCmd.loopSpan(store) : null
  });
  if (plan.reset) countClicks.cancel();
  clickPlan = plan.state;
  countClicks.schedule(plan.events);
}

/** 재생기의 표본 하나. 되감았으면 그 표본은 낡은 것이라 소리 계획에 넘기지 않는다(되감은 자리의 표본이 이미 지나갔다). */
function onVideoTime(sample) {
  if (enforceLoop(sample)) return;
  tickClicks(sample);
}

/** 조작 줄의 배속을 재생기에 건다. 재생기를 새로 만들었거나 준비가 끝났을 때도 다시 건다(준비 전 배속은 버려진다). */
function applyRate() {
  const rate = VideoCmd.panelState(store).rate;
  if (Array.isArray(player.capabilities.rates) && player.capabilities.rates.includes(rate)) player.setRate(rate);
}

/**
 * 영상이 없고 박자만 있을 때 박자 시계(가상 재생기)를 쓸까(RM-22). 주소를 넣었는데 못 알아본 것 · 파일을 다시
 * 골라야 하는 것은 「영상 없음」이 아니다 — 그때는 널 재생기가 안내를 맡는다.
 */
function wantsClockPlayer() {
  return !VideoCmd.mediaState(store).source && !videoSourceUrl() && VideoCmd.isTempoReady(store);
}

/** 박자 시계가 멈출 자리 — 안무표의 끝. */
function boardEndSec() {
  if (!VideoCmd.isTempoReady(store)) return null;
  const b = store.board(BOARD_MAIN);
  return countToTime(b.rows * b.cols, VideoCmd.mediaState(store).tempo);
}

/** 소스 하나를 "같은 것을 또 싣지 않기" 위한 문자열로 접는다. */
function mediaSourceKey(source) {
  if (!source) return '';
  return source.kind === 'file' ? `file:${source.url}` : `yt:${source.videoId}:${source.startSec || 0}`;
}

/** 지금 소스에 맞는 재생기를 준비한다. 멱등이며, 바뀐 것이 없으면 아무 일도 하지 않는다. */
// @complexity time=O(n)? space=O(n)? cc=10
function ensurePlayer() {
  const source = currentMediaSource();
  const kind = source ? pickPlayerKind(source) : (wantsClockPlayer() ? 'clock' : 'null');

  if (kind !== playerKind) {
    resetClicks();
    unsubscribeVideoState();
    unsubscribeVideoTime();
    player.destroy();
    // ⚠ YT.Player 는 넘겨받은 <div> 를 <iframe> 으로 **갈아치운다** — 새로 만들 때마다 빈 자리를
    //   다시 마련해야 한다(먼젓번 컨테이너는 이미 사라졌다). 파일 재생기는 그 안에 <video> 를 넣는다.
    // ⚠ innerHTML 로 비우면 **프레임 안에 놓아 둔 우리 것까지 지워진다**(index.html 이 자세 오버레이
    //   캔버스·띄우기 손잡이·영상 자리 옮기기를 프레임 안에 두었다 — 프레임과 같이 움직여야 해서다).
    //   그래서 **`data-keep` 이 붙은 것만 남기고** 나머지를 걷는다. YT 는 host <div> 를 <iframe> 으로
    //   갈아치우므로 "우리가 만든 host" 를 기억해 두는 것으로는 부족하다.
    // ⚠ 2026-09-20 에 표식 방식으로 바꿨다. 그전에는 캔버스 하나만 이름으로 비교해서, 재생기를 처음
    //   만드는 순간 `제자리로` 손잡이(#videoFloatBar)가 조용히 사라졌다 — 띄워 놓고 되돌릴 길이
    //   없어지는 버그였고, 화면에는 "버튼이 원래 없는 것"처럼 보여 드러나지 않았다.
    for (const child of [...videoFrameEl.children]) {
      if (!child.dataset.keep) child.remove();
    }
    const host = document.createElement('div');
    videoFrameEl.appendChild(host);
    // preload:'auto' — 로컬 파일·로컬 서버가 소스라 대역폭이 아깝지 않고, 끝까지 미리 받아 두어야 In/Out 탐색과
    // 구간 반복이 끊기지 않는다("영상을 통째로 불러온다"). 유튜브 어댑터는 이 옵션을 모른 채 무시한다.
    player = kind === 'clock'
      ? createClockPlayer({ container: host, getDurationSec: boardEndSec })
      : pickPlayer(source, { container: host, preload: 'auto' });
    playerKind = kind;
    applyRate();
    loadedVideoKey = '';
    // 재생 상태는 도메인이 아니라 store 를 거치지 않는다 — 문구만 직접 다시 그린다.
    unsubscribeVideoState = player.onState(() => {
      videoDurationSec = player.getDuration();
      applyRate();
      views.video?.renderStatus();
      views.practice?.renderPlay();
      // PiP 는 OS 쪽에서 닫히기도 한다 — 우리가 켠 것만 알고 있으면 버튼이 거짓말을 한다.
      views.video?.renderPip();
    });
    unsubscribeVideoTime = player.onTime(onVideoTime);
    // 박자 시계는 실을 것이 없어 load → onState 가 오지 않는다 — 문구(「영상 없이…」)를 여기서 맞춘다.
    // ⚠ 이 자리는 패널 렌더의 끝(onSync)이라 상태 문구가 이미 옛 재생기로 그려진 뒤다.
    views.video?.renderStatus();
  }

  const key = mediaSourceKey(source);
  if (key !== loadedVideoKey) {
    // ⚠ 영상이 바뀌면 옛 관절은 거짓이 된다 — 다른 영상 위에 남의 자세를 그리게 된다.
    //   loadedVideoKey 가 아니라 분석의 주인과 견준다(위 poseOwnerKey 의 ⚠). 부팅 중에는 주인이 비어 있어
    //   16-b 의 `let` 을 읽지 않는다(TDZ).
    //   걷은 것은 **다시 그려야** 화면에서도 빠진다 — 이 자리는 패널 렌더의 끝(onSync)이라 이미 옛 분석으로
    //   그려진 뒤다. 그리는 중에 다시 그리지 않게 마이크로태스크로 미룬다(지우고 안 그려 글이 남던 것도 RM-30 에서 잼).
    if (poseOwnerKey && poseOwnerKey !== key) {
      const dirty = dropPoseAnalysis();
      queueMicrotask(() => render(dirty));
    }
    // ⚠ 유튜브로 갈아타면 실시간은 돌 수 없다(iframe 의 픽셀을 못 읽는다) — 루프를 여기서 맞춘다.
    liveStop();
    loadedVideoKey = key;
    poseRestoredFor = '';
    player.load(source);
    // 지난번 분석을 짝 파일에서 되살린다(RM-30). ⚠ 마이크로태스크로 미룬다 — 부팅 중의 첫 호출은 16-b 의
    //   `let` 들이 서기 전이라 그 자리에서 읽으면 TDZ 로 부팅이 통째로 멈춘다.
    queueMicrotask(restorePoseRecord);
  }
}

/**
 * 영상 보관 — 두 가지 길이 있고 시작할 때 서버를 한 번 찔러 보고 고른다.
 *   서버 모드   `python3 server.py` 가 떠 있으면 업로드는 서버가 `<root>/<subdir>/<프로젝트>/` 에 저장하고
 *              재생은 `/clips/<path>` 스트리밍이다. 설정의 폴더는 서버의 것이다.
 *   브라우저 모드 정적 호스팅이면 File System Access API 로 사용자가 고른 폴더에 복사한다(크롬 계열).
 * 두 길의 path 모양이 같아서 프로젝트 파일은 어느 쪽에서 열어도 통한다.
 */
const clipLibrary = createClipLibrary();
const clipServer = createClipServer();
// 프로젝트 파일 보관(2026-09-13). 영상과 같은 root 아래 형제 폴더(<root>/projects/)를 쓴다.
// ⚠ 서버가 없으면 모든 함수가 null·빈 배열이다 — 그때는 지금까지처럼 다운로드와 localStorage 로 돈다.
const projectServer = createProjectServer();
/** 서버가 있으면 그 설정, 없으면 null. probe 가 끝나기 전에는 null 이라 브라우저 모드처럼 군다. */
let clipServerConfig = null;

// 작업 중인 문서를 담는 자리. **되살리고 담기를 켜는 것은 맨 마지막(24절)** 이고 여기서는 만들기만 한다 —
// 파일 메뉴(`views.fileMenu`)가 부팅 중에 「어디에 담기는가」를 읽으므로 그보다 먼저 서 있어야 한다.
// ⚠ 순서를 되돌리지 마라: 이 줄이 그 뷰보다 늦으면 부팅이 TDZ ReferenceError 로 통째로 멈춘다
//   (버그 기록 「페이지가 통째로 멈춘다」 두 건이 정확히 그 부류다).
// ⚠ **게터로 준다.** clipServerConfig 는 probe 가 끝나야 채워지는데 이 줄은 그 전에 돈다 —
//   값으로 주면 서버가 있어도 영영 브라우저에 담는다(실측으로 그랬다).
const draftStore = createDraftStore({
  getServer: () => (clipServerConfig ? projectServer : null),
  // 브라우저 칸은 IndexedDB 의 작업 문서 칸이다(RM-33). 없으면 어댑터가 안에서 옛 localStorage 키로 떨어진다.
  browserSlot: draftSlotOf(snapshots),
  // 다른 곳에서 그 파일이 바뀌었다 — 담기가 멈췄다는 것을 **화면이 말해야 한다.**
  // ⚠ 멈춘 줄 모르고 한 시간을 더 작업하는 것이 이 기능에서 가장 나쁜 실패다.
  onConflict: () => { draftBlocked = true; draftStopReason = 'conflict'; syncSaveTargetNote(); }
});
/**
 * 작업 문서 담기가 실패하고 있는가(RM-33). 쿼터 초과 · 저장소 막힘이면 참이 되고, 다음 담기가 되면 거짓으로 돌아온다.
 * ⚠ 담기는 멈추지 않는다(편집을 막지 않는다) — 파일 메뉴의 「어디에 담기는가」 줄이 그 사실을 말할 뿐이다.
 *   전에는 false 만 돌려주고 아무도 몰라, 새로고침 한 번에 그날의 일을 잃었다.
 */
let draftSaveFailed = false;
// @complexity time=O(1) space=O(1) cc=2
const draftSaver = debounceSave((payload) => draftStore.save(payload).then((ok) => {
  if (Boolean(!ok) !== draftSaveFailed) { draftSaveFailed = !ok; syncSaveTargetNote(); }
  return ok;
}));

/**
 * 담기가 막혔는가(2026-09-22). 더 새 판이 담아 둔 작업 문서를 만나면 참이 되고, 그때부터 이 세션은
 * **담지 않는다** — 못 읽는 것을 읽은 척하고 덮어쓰면 그것이 곧 데이터 손실이다.
 * ⚠ 화면에도 적어야 한다. 담기가 멈춘 것을 모른 채 한 시간을 작업하는 것이 제일 나쁘다.
 */
let draftBlocked = false;

/**
 * 담기를 멈춘 까닭(2026-09-22). `''` 면 멈추지 않았다.
 *   'future'   더 새 판이 담아 둔 것이라 읽지 못했다
 *   'conflict' 다른 탭·기기에서 그 파일이 바뀌어 덮어쓰지 않기로 했다
 */
let draftStopReason = '';

/**
 * 지금 무엇에 담기고 있나 — 파일 메뉴의 「어디에 담기는가」 와 상태줄이 **같은 값**을 읽는다(RM-19).
 * ⚠ 게터다. 묶임은 저장·열기로 세션 중에 바뀐다.
 */
const saveTarget = () => ({
  bound: draftStore.bound(), kind: draftStore.kind, blocked: draftBlocked, reason: draftStopReason, failed: draftSaveFailed
});

/** 묶인 파일이 바뀌었다 — 파일 메뉴의 「어디에 담기는가」 줄 · 상태줄 · 서랍의 지난 판 목록을 다시 적는다. */
function syncSaveTargetNote() {
  views.fileMenu?.syncName();
  views.status?.render();
  views.history?.render();                        // 묶인 이름이 바뀌면 목록도 바뀐다(RM-25) — 비면 감춘다
}
/** 서버에 있다고 확인한 경로. 소스가 바뀌면 다시 확인한다. */
let serverClipOk = '';
/** 서버에 없다고 확인한 경로. 패널이 "없다"고 말하는 근거다. */
let serverClipMissing = '';
/** 마지막 보관 폴더 읽기 시도의 결과. 패널이 "파일이 없다"와 "권한만 다시 받으면 된다"를 구분해 말한다. */
let libraryState = 'idle';

/** 실물 파일을 이 세션의 소스로 붙인다. blob URL 은 여기서만 만들고, 앞의 것은 놓는다. */
function attachLocalFile(file) {
  if (localFile) URL.revokeObjectURL(localFile.url);
  localFile = { name: file.name, url: URL.createObjectURL(file) };
}

/** 지금 프로젝트 이름(파일 이름 칸). 보관 폴더 아래 프로젝트별 하위 폴더 이름이 된다. */
const projectNameForClips = () => (byId('fileNameInput')?.value || '').trim();

/**
 * 사용자가 영상 파일을 골랐다. 보관 폴더가 지정돼 있으면 거기 복사하고 그 상대 경로까지 소스에 남긴다.
 * 복사는 비동기라 먼저 blob 으로 바로 띄우고(기다리게 하지 않는다), 복사가 끝나면 path 만 덧붙인다.
 * ⚠ 여기가 URL.createObjectURL 을 부르는 자리다 — 만든 곳이 revoke 까지 책임진다.
 * @param {File} file
 */
function chooseLocalFile(file) {
  if (!file) return;
  attachLocalFile(file);
  libraryState = 'idle';
  trimError = '';
  exportError = '';
  // 같은 이름을 다시 골라도(다시 열었을 때가 그렇다) 소스는 그대로라 NONE 이 온다 — 그래도 재생기는 새 blob 을 실어야 한다.
  render(VideoCmd.setFileSource(store, { name: file.name }));
  views.video?.render();

  // 보관 — 서버가 있으면 서버로 올리고, 아니면 브라우저 폴더에 복사한다. 어느 쪽이든 끝나면 path 만 덧붙인다.
  const stillCurrent = () => {
    const cur = VideoCmd.mediaState(store).source;
    return !!(cur && cur.kind === 'file' && cur.name === file.name && localFile && localFile.name === file.name);
  };
  const attachPath = (path) => {
    if (!stillCurrent()) return;                 // 그 사이 사용자가 다른 소스로 바꿨으면 낡은 결과다
    serverClipOk = clipServerConfig ? path : serverClipOk;
    render(VideoCmd.setFileSource(store, { name: file.name, path }));
    commitHistoryAndRender();
  };
  if (clipServerConfig) {
    // ⚠ 올리기 전에 **이미 있는지 먼저 본다**(2026-09-13). 그전에는 같은 영상을 열 때마다 새로 올려
    //   ` (2)`, ` (3)` 이 쌓였다 — 한 폴더에서 754MB 중 530MB 가 같은 파일의 사본이었고, 폰에서는
    //   100MB 를 5G 로 다시 올리는 값까지 들었다. 목록 한 번이 그 전부를 아낀다.
    const project = projectNameForClips();
    clipServer.list(project).then((clips) => {
      if (!stillCurrent()) return;
      const hit = findStoredClip(clips, { name: file.name, size: file.size });
      if (hit && hit.path) { attachPath(hit.path); return; }
      return clipServer.upload(file, project, file.name).then((saved) => { if (saved) attachPath(saved.path); });
    });
    return;
  }
  // 브라우저 모드. 권한은 조용히 확인만 한다(파일 선택 대화상자가 닫힌 뒤라 제스처가 끝났을 수 있다).
  clipLibrary.ensurePermission(false).then(async (ok) => {
    if (!ok) return;
    const { subdir } = loadClipSetting();
    let saved;
    try {
      saved = await clipLibrary.saveClip(file, clipDirParts(subdir, projectNameForClips()), file.name);
    } catch {
      // blob 으로는 이미 재생 중이라 막을 일은 아니다. 다만 다음에 열면 영상이 없으니 알아야 한다(RM-04 —
      // 전에는 조용히 삼켜서, 보관된 줄 알았던 영상이 새로고침 뒤에 사라졌다).
      render({ notify: notice('toast', '영상을 보관 폴더에 복사하지 못했습니다. 지금은 이 창에서만 재생됩니다.') });
      return;
    }
    attachPath(saved.path);
  });
}

/** 파일 경로를 덧붙인 것도 되돌릴 수 있게 히스토리를 한 단계 남긴다. */
function commitHistoryAndRender() {
  render(commitHistory(BOARD_MAIN));
}

/**
 * 보관 폴더에서 저장된 경로의 파일을 읽어 소스로 붙인다.
 * @param {boolean} interactive 참이면 권한을 묻는다(클릭 콜스택 안에서만 의미가 있다)
 */
async function openFromLibrary(interactive) {
  const source = VideoCmd.mediaState(store).source;
  if (!source || source.kind !== 'file' || !source.path) return;
  if (fileSourceReady()) return;
  if (clipServerConfig) {
    // 서버 모드: 있는지 물어보고, 있으면 URL 로 바로 싣는다(파일을 내려받지 않는다).
    const ok = await clipServer.exists(source.path);
    const now = VideoCmd.mediaState(store).source;
    if (!now || now.kind !== 'file' || now.path !== source.path) return;
    if (ok) { serverClipOk = source.path; serverClipMissing = ''; libraryState = 'idle'; }
    else { serverClipMissing = source.path; libraryState = 'missing'; }
    views.video?.render();
    return;
  }
  if (!(await clipLibrary.ensurePermission(interactive))) return;
  const file = await clipLibrary.openClip(source.path);
  // 그 사이 소스가 바뀌었으면 낡은 결과다.
  const now = VideoCmd.mediaState(store).source;
  if (!now || now.kind !== 'file' || now.path !== source.path) return;
  if (!file) {
    libraryState = 'missing';
    views.video?.renderStatus();
    return;
  }
  libraryState = 'idle';
  attachLocalFile(new File([file], source.name, { type: file.type }));
  views.video?.render();
}

/** 소스에 보관 경로가 있고 아직 못 읽었으면 조용히 시도한다. 권한이 이미 있으면 대화상자 없이 붙는다. */
let libraryAutoTriedFor = '';
function tryLibraryQuietly() {
  const source = VideoCmd.mediaState(store).source;
  const key = source && source.kind === 'file' && source.path ? source.path : '';
  if (!key || fileSourceReady() || key === libraryAutoTriedFor) return;
  libraryAutoTriedFor = key;
  openFromLibrary(false);
}

/** 잘라내기 진행 상태. store 를 거치지 않는 값이라(안무가 아니다) 패널의 renderCut 이 게터로 읽는다. */
let trimBusy = false;
/** 마지막 잘라내기 실패 이유(서버 문구). 다음 시도나 소스 변경이 지운다. */
let trimError = '';

/**
 * 지금 잘라낼 수 있는가, 안 되면 왜인가. In/Out 유무는 패널이 스스로 본다.
 * @returns {'ready'|'busy'|'not-file'|'no-server'|'no-ffmpeg'|'not-stored'}
 */
function trimState() {
  if (trimBusy) return 'busy';
  const source = VideoCmd.mediaState(store).source;
  if (!source || source.kind !== 'file') return 'not-file';
  if (!clipServerConfig) return 'no-server';
  if (!clipServerConfig.ffmpeg) return 'no-ffmpeg';
  if (!source.path || (serverClipOk !== source.path && !localFileLoaded())) return 'not-stored';
  return 'ready';
}

/**
 * In~Out 을 잘라 다시 인코딩한 새 클립을 서버에 만들게 하고, 끝나면 그 클립으로 소스를 갈아 끼운다.
 * 원본은 서버에 그대로 남는다. 템포·마커의 시각은 applyTrim 커맨드가 In 만큼 당긴다.
 * ⚠ 기다리는 동안 사용자가 다른 소스로 바꿨으면 결과를 버린다(낡은 결과). 파일은 이미 만들어졌으니 보관 폴더에는 남는다.
 * @param {{inSec:number, outSec:number}} range
 */
async function trimCurrentClip(range) {
  const source = VideoCmd.mediaState(store).source;
  if (trimState() !== 'ready' || !source || !source.path) return;
  trimBusy = true;
  trimError = '';
  views.video?.renderCut();
  player.pause();
  const res = await clipServer.trim(source.path, range.inSec, range.outSec);
  trimBusy = false;
  const now = VideoCmd.mediaState(store).source;
  if (!now || now.kind !== 'file' || now.path !== source.path) { views.video?.renderCut(); return; }
  if (!res.ok) {
    trimError = res.error || '알 수 없는 오류';
    views.video?.renderCut();
    return;
  }
  serverClipOk = res.path;
  serverClipMissing = '';
  libraryState = 'idle';
  render(VideoCmd.applyTrim(store, { name: res.name, path: res.path, inSec: range.inSec, outSec: range.outSec }));
  commitHistoryAndRender();
}

/** 마지막 내보내기(RM-31) 실패 이유(서버 문구). 다음 시도나 소스 변경이 지운다. */
let exportError = '';

/**
 * 안무표에서 고른 대목을 잘라 낸 새 클립을 서버에 만들게 하고, 끝나면 **영상 목록에 더하기만** 한다(RM-31).
 * 지금 영상·박자·마커·In/Out 은 그대로다 — applyTrim 을 부르지 않는다. 초 구간은 패널이 박자로 계산해 준다.
 * 한 번에 하나만 자른다(trimBusy 를 함께 쓴다 — 자르기와 내보내기가 같은 ffmpeg 을 돌린다).
 * ⚠ 기다리는 동안 다른 영상으로 갈아탔으면 결과를 버린다 — 그 영상의 박자로 계산한 구간이라 새 클립의 박자가
 *   거짓말이 된다. 파일은 이미 만들어졌으니 보관 폴더에는 남는다.
 * @param {{startSec:number, endSec:number, label:string}} req
 */
async function exportExcerpt(req) {
  const source = VideoCmd.mediaState(store).source;
  if (trimState() !== 'ready' || !source || !source.path) return;
  trimBusy = true;
  exportError = '';
  views.video?.renderCut();
  const res = await clipServer.trim(source.path, req.startSec, req.endSec, req.label);
  trimBusy = false;
  const now = VideoCmd.mediaState(store).source;
  if (!now || now.kind !== 'file' || now.path !== source.path) { views.video?.renderCut(); return; }
  if (!res.ok) {
    exportError = res.error || '알 수 없는 오류';
    views.video?.renderCut();
    return;
  }
  const dirty = VideoCmd.addExcerptClip(store, { name: res.name, path: res.path, label: req.label, startSec: req.startSec, endSec: req.endSec });
  render({ ...dirty, notify: notice('toast', `「${req.label}」 클립을 영상 목록에 더했습니다.`) });
  commitHistoryAndRender();
}

/**
 * 영상을 그 시각으로 옮긴다(play 면 재생까지). `In 으로`·`Out 으로`·마커의 ▶ 가 쓴다.
 * ⚠ play() 는 클릭 콜스택 안에서 불러야 한다(needsUserGesture) — 그래서 seek 을 기다리지 않는다.
 * @param {number} sec
 * @param {{play?: boolean}} [opts]
 */
function seekVideoTo(sec, opts = {}) {
  player.seek(Math.max(0, sec));
  if (opts.play) player.play();
}

// 서버가 있는지 한 번 본다. 있으면 설정과 패널이 서버 모드로 다시 그려진다(패널이 열려 있으면 경로도 확인한다).
// ⚠ 이 약속을 남겨 둔다 — 22절의 「담아 둔 것 되살리기」가 **서버인지 아닌지 정해진 뒤에**
//   읽어야 한다. 정해지기 전에 읽으면 서버에 담아 둔 것을 못 보고 브라우저 것만 본다.
const clipServerReady = clipServer.probe().then((cfg) => {
  clipServerConfig = cfg;
  if (!cfg) return;
  libraryAutoTriedFor = '';
  views.settings?.render();
  views.video?.render();
  // 짝 파일은 서버에만 있다(RM-30) — 서버를 안 뒤에야 되살리고, 사이드바의 「자세 분석」 칩을 채운다.
  restorePoseRecord();
  refreshPoseIndex();
  // 서버가 있으면 **보관 폴더가 최근 프로젝트 목록의 주인**이다(2026-09-13).
  // ⚠ 여기서만 부른다 — 매 렌더마다 폴더를 읽으면 목록이 스크롤 중에 다시 그려진다.
  refreshProjectFolder();
});

/** 보간된 현재 미디어 시각(초). 표본은 캐시된 값이라 매 프레임 불러도 iframe 경계를 넘지 않는다. */
/**
 * 고른 테마를 `<html>` 에 바른다(2026-09-21).
 * ⚠ 기본 테마면 **속성을 지운다** — 표식이 없어야 테마를 고른 적 없는 사람의 화면이 그대로다.
 * ⚠ 어느 테마인지의 주인은 domain/themes 이고, 여기는 담고 바르기만 한다.
 * @param {string} id
 */
// @complexity time=O(1) space=O(1) cc=2
function applyTheme(id) {
  const attr = themeAttr(id);
  if (attr) document.documentElement.dataset.theme = attr;
  else delete document.documentElement.dataset.theme;
}
applyTheme(loadTheme());
// 스타일시트의 `::before` · `::after` 가 쓰는 아이콘 마스크(`--icon-이름`)를 스프라이트에서 만든다(RM-18). 그리기 전에 한 번.
installIconMasks(document);

/**
 * 어떤 버튼 다음에 어떤 버튼을 눌렀나(2026-09-21). 표는 domain/flowStats 가 세고 어댑터가 담는다 —
 * 여기 있는 것은 "직전에 무엇을 눌렀나" 하나뿐이다.
 *
 * ⚠⚠ **이 표로 화면을 움직이지 않는다.** 버튼의 자리·순서·개수는 그대로이고, `다음` 표식 하나를
 *   어디에 붙일지만 정한다. 손에 익은 자리가 통계 때문에 옮겨 다니면 과녁이 흔들리는 것이다.
 * ⚠ 표본이 모자라면 `nextAfter` 가 null 을 준다 — 그때는 아무 말도 하지 않는다.
 * ⚠ 이 브라우저의 버릇이라 프로젝트 파일에 넣지 않는다(STORAGE_KEYS.flowStats 주석).
 */
const flowLog = (() => {
  let stats = loadFlowStats();
  /** 직전에 누른 것. 첫 누름에는 셀 짝이 없다. */
  let last = null;
  return {
    note(id) {
      if (!id) return;
      if (last && last !== id) {
        stats = noteTransition(stats, last, id);
        saveFlowStats(stats);
      }
      last = id;
    },
    /** 지금 짚어 줄 다음 버튼(없으면 null). */
    suggest: () => (last ? (nextAfter(stats, last)?.id || null) : null),
    top: (limit) => topTransitions(stats, limit),
    total: () => flowTotal(stats),
    clear() { stats = {}; last = null; saveFlowStats(stats); }
  };
})();

const currentVideoSec = () => projectTime(player.getTimeSample(), performance.now(), videoDurationSec);

const playhead = createPlayhead({
  scrollRoot: byId('mainBoardWrap'),
  // ⚠ 접힌 파트가 감춘 행(RM-23)은 null — 숨은 트랙은 크기가 0 이라 따라가기가 안무표를 맨 위로 튕긴다.
  //   헤드는 접힌 파트를 지나는 동안 숨는다(파트의 첫 줄은 요약이 덮고 있어 거기에도 그리지 않는다).
  getTrack: (row) => {
    const ref = boardViews[BOARD_MAIN].rowRefs.get(row);
    if (!ref || ref.rowEl.dataset[DATA.partHidden] || ref.rowEl.dataset[DATA.partFolded]) return null;
    return ref.track;
  },
  getCols: () => store.board(BOARD_MAIN).cols,
  getTempo: () => VideoCmd.mediaState(store).tempo,
  // ⚠ 템포가 준비되지 않았으면 **아예 그리지 않는다**. bpm 0 에서 그리면 거짓 위치가 선다.
  // 영상이 없어도 박자 시계(RM-22)가 돌고 있으면 그린다 — 그것이 「영상 없이 표만으로 연습」이다.
  isActive: () => VideoCmd.isTempoReady(store) && (hasMediaSource() || playerKind === 'clock'),
  isFollowing: () => VideoCmd.panelState(store).follow,
  getCurrentSec: currentVideoSec,
  // 재생 위치가 지나가는 블록을 켠다. 칸이 바뀔 때만 불리므로 여기서 필터링해도 싸다.
  getPlacementsInRow: (row) => store.board(BOARD_MAIN).placements.filter(p => p.row === row)
});

// 렌더러가 보드를 다시 그린 뒤 헤드 캐시를 버리게 한다. 헤드를 그리는 것은 여전히 rAF 루프뿐이다.
views.playhead = { invalidate: () => playhead.invalidate() };

// ─────────────────────────────────────────────────────────────────────────────
// 16-b. 자세 분석 (2026-09-12)
//
// ⚠ **관절점은 store 에 넣지 않는다.** 30초를 12fps 로 보면 프레임 360장이라 숫자 수만 개다 —
//   undo 스냅샷이 그만큼 불어나고 되돌릴 값도 아니다. 여기 모듈 변수로 들고, store 에는 요약만 간다
//   (usecases/poseCommands.js 경계 ①). 재생 위치를 store 에 안 넣는 것과 같은 이유다.
// ⚠ 그리는 것은 rAF 오버레이의 몫이다(채널 B). 이 자리는 "돌리고 결과를 들고 있는" 일만 한다.
// ⚠ 유튜브에는 안 된다 — iframe 안의 픽셀을 읽을 수 없다. 자르기와 같은 조건이다.
// ─────────────────────────────────────────────────────────────────────────────

/** 초당 몇 장을 볼 것인가. 가동 범위에는 10~15면 충분하고, 높일수록 그만큼 오래 걸린다. */
const POSE_FPS = 12;

/** 분석 결과. **store 밖**이다(위 주석). */
let poseFrames = [];
/** 누가 누구인지 이어 붙인 것. 앵커가 바뀔 때마다 다시 만든다. */
let poseTracks = null;
/** 추정기는 처음 쓸 때 만든다 — 한 번도 안 쓰는 사람에게 11MB 를 올리지 않는다. */
let poseEstimator = null;
let poseRunning = false;

/** 지금 프레임 안에 있는 `<video>`. 유튜브면 iframe 이라 null 이다. */
const videoElement = () => videoFrameEl.querySelector('video');

function ensurePoseEstimator() {
  if (!poseEstimator) poseEstimator = createMediapipePose({ baseUrl: '/models', numPoses: 2 });
  return poseEstimator;
}

/**
 * 지금 분석할 수 있는가, 없으면 왜인가. 문구는 ui/poseView.js 가 만든다.
 * @returns {'ready'|'busy'|'no-server'|'no-model'|'not-file'|'not-loaded'}
 */
function poseReadiness() {
  if (poseRunning) return 'busy';
  if (!clipServerConfig) return 'no-server';
  if (!clipServerConfig.pose) return 'no-model';
  const source = VideoCmd.mediaState(store).source;
  if (!source || source.kind !== 'file') return 'not-file';
  if (!fileSourceReady() || !videoElement()) return 'not-loaded';
  return 'ready';
}

/** 앵커에서 궤적을 다시 잇는다. 한 사람뿐이면 앵커 없이도 저절로 선다(domain/poseTracks.autoAnchors). */
function rebuildPoseTracks() {
  poseTracks = buildTracks(poseFrames, PoseCmd.poseState(store).anchors);
  return poseTracks;
}

// ─────────────────────────────────────────────────────────────────────────────
// 재생하며 실시간으로 보기 (2026-09-13)
//
// 미리 분석해 두는 길은 두 가지를 안고 간다 — "분석 안 한 구간은 아무것도 안 보인다"와
// "CG 가 초당 12번만 바뀐다". 둘 다 영상을 훑는 내내 걸리는 마찰이다. GPU 로 36.6fps 를
// 재고 나서 그 둘을 없앨 수 있게 됐다(결정 기록: 「자세 분석은 재생하며 실시간으로 돈다」).
//
// ⚠ **같은 그림을 두 번 보지 않는다.** 한 장에 27~178ms 가 드는데, 브라우저가 아직 새 프레임을
//   내놓지 않았으면 그 값이 통째로 버려진다. `requestVideoFrameCallback` 이 있으면 그것이
//   "새 프레임이 나왔다"를 정확히 알려 주고, 없으면 currentTime 이 움직였는지로 가른다.
// ⚠ **유튜브에는 안 된다.** iframe 안의 그림은 이쪽에서 읽을 수 없다(픽셀을 못 만진다).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 실시간으로 뽑은 한 장을 언제까지 믿을 것인가. 이보다 낡으면 그리지 않는다.
 * CPU 한 장이 178ms(실측)이므로 그 세 배쯤을 둔다 — 느린 기기에서 깜빡이지 않으면서,
 * 검출이 정말 멎으면 곧 사라진다.
 */
const LIVE_STALE_SEC = 0.6;

/** 실시간으로 뽑은 마지막 한 장. store 에 넣지 않는다 — 초당 30번 바뀐다. */
let liveFrame = null;
/** rVFC 핸들 또는 rAF 핸들. 둘 중 어느 쪽으로 도는지는 rVFC 지원 여부가 정한다. */
let liveHandle = null;
let liveUsesVfc = false;
/** 마지막으로 본 영상 시각. rAF 경로에서 "새 그림인가"를 가르는 유일한 근거다. */
let liveLastSec = -1;
/** fps 실측 — 최근 1초에 몇 장을 봤나. 사람이 "왜 끊기지"를 물을 자리에 숫자로 답한다. */
let liveCount = 0;
let liveWindowStart = 0;

/** 지금 실시간으로 돌 수 있는 상태인가. 하나라도 어긋나면 돌지 않는다. */
function liveCanRun() {
  const p = PoseCmd.poseState(store);
  return p.live && playerKind === 'file' && !!videoElement() && !poseRunning;
}

/** 한 장 본다. **이 함수가 이 기능의 값 전부를 쓴다** — 부르는 빈도가 곧 비용이다. */
function liveTick(nowMs, mediaSec) {
  const estimator = poseEstimator;
  const video = videoElement();
  if (!estimator || !video || typeof estimator.detectNow !== 'function') return;
  const sec = Number.isFinite(mediaSec) ? mediaSec : video.currentTime || 0;
  const res = estimator.detectNow(video, sec);
  if (!res.ok) return;
  liveFrame = { sec, subjects: res.subjects };
  poseOverlay.invalidate();

  // 초당 한 번만 store 를 건드린다 — 매 장마다 쓰면 화면이 그만큼 다시 그려진다.
  liveCount += 1;
  if (!liveWindowStart) liveWindowStart = nowMs;
  if (nowMs - liveWindowStart >= 1000) {
    const fps = (liveCount * 1000) / (nowMs - liveWindowStart);
    render(PoseCmd.setLiveStats(store, { fps, delegate: estimator.getState().delegate }));
    liveCount = 0;
    liveWindowStart = nowMs;
  }
}

function liveLoopVfc(nowMs, meta) {
  liveHandle = null;
  if (!liveCanRun()) return liveStop();
  liveTick(nowMs, meta && Number.isFinite(meta.mediaTime) ? meta.mediaTime : undefined);
  liveSchedule();
}

function liveLoopRaf(nowMs) {
  liveHandle = null;
  if (!liveCanRun()) return liveStop();
  const video = videoElement();
  const sec = video ? video.currentTime || 0 : 0;
  // 새 그림일 때만 본다. 멈춰 있으면 한 번만 보고 그 뒤로는 쉰다.
  if (sec !== liveLastSec) {
    liveLastSec = sec;
    liveTick(nowMs, sec);
  }
  liveSchedule();
}

function liveSchedule() {
  const video = videoElement();
  if (!video) return;
  if (liveUsesVfc && typeof video.requestVideoFrameCallback === 'function') {
    liveHandle = video.requestVideoFrameCallback(liveLoopVfc);
  } else {
    liveHandle = window.requestAnimationFrame(liveLoopRaf);
  }
}

/** 실시간을 켠다. 모델을 아직 안 올렸으면 여기서 올린다(11MB 는 처음 한 번뿐이다). */
async function liveStart() {
  if (liveHandle !== null) return;
  const video = videoElement();
  if (!video) return;
  const estimator = ensurePoseEstimator();
  const loaded = await estimator.load();
  if (!loaded.ok) {
    render(PoseCmd.failAnalysis(store, { error: loaded.error }));
    render(PoseCmd.setLive(store, { live: false }));
    return;
  }
  render(PoseCmd.setLiveStats(store, { fps: 0, delegate: estimator.getState().delegate }));
  if (!liveCanRun()) return;
  liveUsesVfc = typeof video.requestVideoFrameCallback === 'function';
  liveLastSec = -1;
  liveCount = 0;
  liveWindowStart = 0;
  liveSchedule();
}

/** 실시간을 끈다. 뽑아 둔 한 장도 버린다 — 남기면 멈춘 뼈대가 영상 위에 얼어붙는다. */
function liveStop() {
  if (liveHandle !== null) {
    const video = videoElement();
    if (liveUsesVfc && video && typeof video.cancelVideoFrameCallback === 'function') video.cancelVideoFrameCallback(liveHandle);
    else window.cancelAnimationFrame(liveHandle);
  }
  liveHandle = null;
  liveFrame = null;
  poseOverlay.invalidate();
}

/** 켜짐/꺼짐이 바뀌었을 수 있다 — 상태를 보고 맞춘다. 멱등이다. */
function liveSync() {
  if (liveCanRun()) liveStart();
  else liveStop();
}

/**
 * 그 시각에 가장 가까운 분석 프레임. 오버레이가 매 프레임 부르므로 이분 탐색이다.
 * @param {number} sec
 * @returns {{sec:number, subjects:Array, activeIndex:number}|null}
 */
function poseFrameAt(sec) {
  // ⚠ 실시간이 켜져 있으면 **그것이 답이다.** 미리 분석해 둔 것이 있어도 지금 그림이 맞다.
  //   activeIndex 는 -1 이다 — 추적(누가 누구인가)은 구간을 훑어야 나오는 값이라 한 장으로는 모른다.
  // ⚠ **묻는 시각으로 돌려준다.** 오버레이는 |found.sec - sec| 이 0.2초를 넘으면 안 그리는데,
  //   CPU 로 서면 한 장에 178ms(실측)라 그 문턱에 걸려 화면이 깜빡인다 — 가장 필요한 순간에 사라진다.
  //   대신 **너무 낡았으면 아예 null 을 준다**: 검출이 멎었을 때 멈춘 뼈대가 영상 위에 얼어붙는 편이
  //   아무것도 안 보이는 것보다 나쁘다.
  if (liveFrame) {
    if (Math.abs(liveFrame.sec - sec) > LIVE_STALE_SEC) return null;
    return { sec, subjects: liveFrame.subjects, activeIndex: -1 };
  }
  if (!poseFrames.length) return null;
  let lo = 0, hi = poseFrames.length - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (poseFrames[m].sec < sec) lo = m + 1; else hi = m;
  }
  let i = lo;
  if (i > 0 && Math.abs(poseFrames[i - 1].sec - sec) < Math.abs(poseFrames[i].sec - sec)) i -= 1;
  const activeId = PoseCmd.poseState(store).activeId;
  const map = (poseTracks && poseTracks.byFrame[i]) || {};
  const activeIndex = activeId && map[activeId] !== undefined ? map[activeId] : -1;
  return { sec: poseFrames[i].sec, subjects: poseFrames[i].subjects, activeIndex };
}

/** 분석 결과를 버린다. 소스가 바뀌면 옛 관절을 새 영상 위에 그리게 되므로 반드시 함께 지운다. */
function dropPoseAnalysis() {
  // ⚠ 화면에서만 지운다(결정 Q37) — 짝 파일은 그대로 두고, 다음에 이 영상을 열면 되살아난다.
  // 앵커를 고친 지 얼마 안 돼 아직 남기지 않았으면 지우기 전에 그 영상의 짝 파일로 남긴다 — 버리지 않는다.
  if (poseSaveTimer) flushPoseSave();
  poseOwnerKey = '';
  poseFrames = [];
  poseTracks = null;
  const dirty = PoseCmd.clearAnalysis(store);
  poseOverlay.invalidate();
  return dirty;
}

/**
 * In~Out 구간(없으면 영상 전체)에서 관절을 찾는다.
 * ⚠ `<video>` 를 시각으로 탐색하며 한 장씩 보므로 **탭이 보이는 동안에만** 된다 — 브라우저는 보이지 않는
 *   탭의 영상을 디코드하지 않는다. 배경 탭에서 누르면 프레임이 0장으로 끝난다.
 */
async function runPoseAnalysis() {
  const video = videoElement();
  if (!video || poseReadiness() !== 'ready') return;
  const range = VideoCmd.inOutRange(store);
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : videoDurationSec;
  const fromSec = range ? range.inSec : 0;
  const toSec = range ? range.outSec : (Number.isFinite(duration) ? duration : 0);
  if (!(toSec > fromSec)) {
    // 길이를 모르는 것과 In~Out 이 뒤집힌 것은 사용자가 할 일이 다르다.
    render(PoseCmd.failAnalysis(store, {
      error: !Number.isFinite(duration) || duration <= 0
        ? '영상 길이를 아직 모릅니다. 이 탭이 화면에 보이는 상태에서 영상이 뜬 뒤 다시 누르세요.'
        : '분석할 구간이 없습니다. In~Out 을 다시 찍어 보세요.'
    }));
    return;
  }

  poseRunning = true;
  poseFrames = [];
  poseTracks = null;
  render(PoseCmd.startAnalysis(store, { fromSec, toSec }));

  const estimator = ensurePoseEstimator();
  const loaded = await estimator.load();
  if (!loaded.ok) {
    poseRunning = false;
    render(PoseCmd.failAnalysis(store, { error: loaded.error }));
    return;
  }
  const res = await estimator.analyze(video, {
    fromSec, toSec, fps: POSE_FPS, maxSubjects: 2,
    onProgress: (done, total) => render(PoseCmd.setProgress(store, { done, total }))
  });
  poseRunning = false;
  if (!res.ok) {
    render(PoseCmd.failAnalysis(store, { error: res.error }));
    return;
  }
  if (!res.frames.length) {
    render(PoseCmd.failAnalysis(store, { error: '프레임을 한 장도 읽지 못했습니다. 이 탭이 화면에 보이는 상태에서 다시 눌러 보세요.' }));
    return;
  }
  poseFrames = res.frames;
  // 견주기가 같은 잣대끼리만 견주게 모델 · 좌표계 · 화면비를 함께 든다(RM-30).
  poseMeta = {
    model: estimator.id || '', space: res.space || 'world',
    aspect: video.videoWidth > 0 && video.videoHeight > 0 ? video.videoWidth / video.videoHeight : 1,
    fps: POSE_FPS
  };
  // 새로 분석했으니 짝 파일에서 되살릴 것이 아니다 — 늦게 온 되살리기가 이 결과를 덮지 않게 표시한다.
  poseRestoredFor = loadedVideoKey;
  poseOwnerKey = loadedVideoKey;
  const tracks = rebuildPoseTracks();
  render(PoseCmd.finishAnalysis(store, {
    frames: poseFrames.length, maxSubjects: maxSubjectsOf(poseFrames),
    trackIds: tracks.ids, ambiguous: tracks.ambiguous.length, lost: tracks.lost.length
  }));
  poseOverlay.invalidate();
  savePoseRecord();
}

/** 영상 위를 눌렀다 — 그 자리의 사람을 지금 보는 궤적의 앵커로 삼는다. */
function onPosePick(sec, point) {
  const found = poseFrameAt(sec);
  if (!found || found.subjects.length === 0) return;
  const index = pickSubjectAt({ sec: found.sec, subjects: found.subjects }, point);
  if (index === null) return;
  render(PoseCmd.addAnchor(store, { sec: found.sec, subject: index }));
  rebuildPoseTracks();
  views.pose?.render();
  poseOverlay.invalidate();
  schedulePoseSave();
}

// ─────────────────────────────────────────────────────────────────────────────
// 16-c. 자세 분석 짝 파일 · 가동 범위 표 · 테이크 견주기 (RM-30 · 2026-11-03)
//
// ⚠ 원본 관절점은 **클립 곁 짝 파일**(`<subdir>/<프로젝트>/.pose/<파일>.json`)에만 남는다 — 안무표 · store ·
//   되돌리기에는 들어가지 않는다(결정 Q36). 요약은 남기지 않고 열 때마다 원본에서 다시 센다.
// ⚠ 서버가 없으면 이 묶음은 아무것도 남기지 않는다 — 짝 파일은 서버 모드에서만 있다(화면의 표는 그대로 뜬다).
// ⚠ 열쇠는 클립 id 가 아니라 **보관 경로**다. 경로가 없는 클립(보관 폴더에 안 넣은 파일)은 남기지 않는다.
// ─────────────────────────────────────────────────────────────────────────────

/** 지금 분석의 잣대. 견주기가 같은 모델 · 좌표계 · 화면비끼리만 견주도록 기록과 함께 남긴다. */
let poseMeta = { model: '', space: 'world', aspect: 1, fps: POSE_FPS };
/** 짝 파일이 있는 클립 경로. 서버의 클립 목록이 정하고, 남기거나 되살리면 곧바로 더한다. */
let posePaths = new Set();
/** 목록을 읽어 온 프로젝트 폴더들. 같으면 다시 읽지 않는다. */
let posePathsKey = '';
/** 견줄 테이크의 기록 — 경로마다 한 번 읽는다. `{status:'loading'|'ok'|'missing', frames?, record?}` */
const poseCompareCache = new Map();
/** 앵커 고침을 묶어 남기는 타이머. 짝 파일이 수 MB 라 누를 때마다 쓰지 않는다. */
let poseSaveTimer = null;
/** 그 타이머가 남길 영상의 보관 경로 — 기다리는 사이 영상을 바꿔도 옳은 자리에 남기려고 미리 잡아 둔다. */
let poseSavePath = '';
/** 늦게 끝난 옛 저장이 새 저장의 표시를 덮지 않게 차례를 센다. */
let poseSaveSeq = 0;
const POSE_SAVE_DELAY_MS = 1200;
/** 가동 범위 · 견주기 계산의 기억. 렌더마다 다시 세지 않는다 — 입력(프레임 · 궤적 · 박자 · 마커)이 같으면 같은 답이다. */
let poseRomMemo = { refs: [], sig: '', value: null };
let poseCompareMemo = { refs: [], sig: '', value: null };

/** 지금 영상의 보관 경로. 짝 파일의 열쇠이고, 없으면 빈 글자다. */
// @complexity time=O(1) space=O(1) cc=4
function poseClipPath() {
  const source = VideoCmd.mediaState(store).source;
  return source && source.kind === 'file' && source.path ? source.path : '';
}

/** 프레임에 사람이 가장 많이 잡힌 수. */
// @complexity time=O(n) space=O(1) cc=3
function maxSubjectsOf(frames) {
  let n = 0;
  for (const f of frames) if (f.subjects.length > n) n = f.subjects.length;
  return n;
}

/** 기록 하나에서 「그때 보던 사람」만 남긴 프레임. 궤적이 서지 않으면 프레임 그대로(summarize 가 첫 사람을 본다). */
// @complexity time=O(n·k) space=O(n) cc=3
function framesOfRecord(record) {
  const tracks = buildTracks(record.frames, record.anchors);
  const id = tracks.ids.includes(record.activeId) ? record.activeId : (tracks.ids[0] || '');
  return id ? framesOfTrack(record.frames, tracks, id) : record.frames;
}

/** 입력이 같은가 — 참조 몇 개와 글자 하나로 가른다. */
// @complexity time=O(r) space=O(1) cc=3
function sameInputs(memo, refs, sig) {
  return memo.sig === sig && memo.refs.length === refs.length && memo.refs.every((r, i) => r === refs[i]);
}

/** 지금 화면의 분석을 짝 파일 기록으로 — 원본 프레임 · 앵커 · 잣대. */
// @complexity time=O(n) space=O(n) cc=1
function poseRecordNow() {
  const p = PoseCmd.poseState(store);
  return makePoseRecord({
    ...poseMeta, fromSec: p.fromSec, toSec: p.toSec, anchors: p.anchors, activeId: p.activeId, frames: poseFrames
  });
}

/** 분석 결과를 짝 파일에 남긴다. 실패해도 화면의 결과는 그대로다 — 한 줄로 말할 뿐이다. */
// @complexity time=O(n) space=O(n) cc=8
async function savePoseRecord() {
  const path = poseClipPath();
  if (!path || !clipServerConfig || !poseFrames.length) return;
  const seq = ++poseSaveSeq;
  render(PoseCmd.setStored(store, { stored: 'saving' }));
  const res = await clipServer.savePose(path, poseRecordNow());
  // ⚠ 쓰는 사이 영상을 바꿨거나 더 새 저장이 나갔으면 그 표시를 덮지 않는다.
  if (seq !== poseSaveSeq || poseClipPath() !== path || !poseFrames.length) return;
  render(PoseCmd.setStored(store, { stored: res.ok ? 'saved' : 'failed' }));
  if (!res.ok) return;
  poseCompareCache.delete(path);          // 다른 테이크에서 이 테이크를 견줄 때 옛 기록을 쓰지 않게
  if (!posePaths.has(path)) { posePaths.add(path); views.project?.render(); }
}

/** 앵커를 고쳤다 — 잠시 모았다가 한 번 남긴다. 지금 영상의 것만 남긴다. */
// @complexity time=O(1) space=O(1) cc=3
function schedulePoseSave() {
  const path = poseClipPath();
  if (!path || !clipServerConfig || !poseFrames.length) return;
  clearTimeout(poseSaveTimer);
  poseSavePath = path;
  poseSaveTimer = setTimeout(() => {
    poseSaveTimer = null;
    if (poseClipPath() === path) savePoseRecord();
  }, POSE_SAVE_DELAY_MS);
}

/**
 * 기다리던 저장을 지금 그 영상의 자리로 내보낸다 — 분석을 화면에서 걷기 직전에 부른다.
 * ⚠ 이때는 store 의 영상이 이미 다음 클립일 수 있어 poseClipPath() 가 아니라 잡아 둔 경로로 쓴다.
 *   화면이 곧 비므로 「남겼습니다」 표시는 하지 않고, 목록의 칩만 맞춘다.
 */
// @complexity time=O(n) space=O(n) cc=4
function flushPoseSave() {
  clearTimeout(poseSaveTimer);
  poseSaveTimer = null;
  const path = poseSavePath;
  if (!path || !clipServerConfig || !poseFrames.length) return;
  clipServer.savePose(path, poseRecordNow()).then((res) => {
    if (!res.ok) return;
    poseCompareCache.delete(path);
    if (!posePaths.has(path)) { posePaths.add(path); views.project?.render(); }
  });
}

/**
 * 지금 영상의 짝 파일이 있으면 분석 결과를 되살린다(다시 분석하지 않는다). 멱등 — 영상마다 한 번만 해 본다.
 * 서버가 클립 크기를 대조해 다른 파일의 짝이면 없는 것으로 준다.
 */
// @complexity time=O(n·k) space=O(n) cc=10
async function restorePoseRecord() {
  const path = poseClipPath();
  const mark = loadedVideoKey;
  if (!path || !clipServerConfig || poseRunning || poseFrames.length || poseRestoredFor === mark) return;
  poseRestoredFor = mark;
  const record = normalizePoseRecord(await clipServer.loadPose(path));
  // ⚠ 읽는 사이 영상을 바꿨거나 분석을 새로 돌렸으면 늦게 온 기록을 얹지 않는다.
  if (!record || loadedVideoKey !== mark || poseClipPath() !== path || poseRunning || poseFrames.length) return;
  poseFrames = record.frames;
  poseOwnerKey = mark;
  poseMeta = { model: record.model, space: record.space, aspect: record.aspect, fps: record.fps };
  poseTracks = buildTracks(poseFrames, record.anchors);
  render(PoseCmd.restoreAnalysis(store, {
    frames: poseFrames.length, maxSubjects: maxSubjectsOf(poseFrames),
    trackIds: poseTracks.ids, activeId: record.activeId, anchors: record.anchors,
    ambiguous: poseTracks.ambiguous.length, lost: poseTracks.lost.length,
    fromSec: record.fromSec, toSec: record.toSec
  }));
  poseOverlay.invalidate();
  if (!posePaths.has(path)) { posePaths.add(path); views.project?.render(); }
}

/**
 * 짝 파일이 있는 클립 경로를 서버 목록에서 다시 읽는다. 클립들이 놓인 프로젝트 폴더가 바뀌었을 때만 읽는다.
 * ⚠ 사이드바가 그릴 때 부른다(getClips) — 폴더가 같으면 글자 비교 하나로 끝난다.
 */
// @complexity time=O(c) space=O(c) cc=7
function refreshPoseIndex() {
  if (!clipServerConfig) return;
  const dirs = new Set();
  for (const c of VideoCmd.clipList(store).clips) {
    const parts = c.source && c.source.kind === 'file' ? splitClipPath(c.source.path) : [];
    if (parts.length >= 3) dirs.add(parts[1]);
  }
  const list = [...dirs].sort();
  const key = list.join('\n');
  if (key === posePathsKey) return;
  posePathsKey = key;
  Promise.all(list.map(d => clipServer.list(d))).then((lists) => {
    if (posePathsKey !== key) return;
    const next = new Set();
    for (const items of lists) for (const item of items) if (item.pose) next.add(item.path);
    // 방금 남긴 · 되살린 것은 목록이 늦게 와도 지킨다.
    const own = poseClipPath();
    if (own && poseFrames.length && posePaths.has(own)) next.add(own);
    posePaths = next;
    views.project?.render();
    views.pose?.render();
  });
}

/** 지금 분석에서 보던 사람만 남긴 프레임. */
// @complexity time=O(n) space=O(n) cc=3
function poseSubjectFrames() {
  const p = PoseCmd.poseState(store);
  if (!poseTracks) rebuildPoseTracks();
  return p.activeId ? framesOfTrack(poseFrames, poseTracks, p.activeId) : poseFrames;
}

/**
 * 가동 범위 표(poseView 의 getRom). 구간은 분석 구간 전체 · 분석 구간에 걸친 마커 · 박자가 있으면 마디마다.
 * 마디는 summarizeByCount 로 한 번에 나눈다 — 카운트 ↔ 초는 이 영상의 박자다.
 * @param {string} scope 'all' | 'm:<마커 id>' | 'b:<행>'
 */
// @complexity time=O(n·j) space=O(n·j) cc=12
function poseRomView(scope) {
  if (!poseFrames.length) return null;
  const p = PoseCmd.poseState(store);
  const media = VideoCmd.mediaState(store);
  const tempo = media.tempo;
  const cols = store.board(BOARD_MAIN).cols;
  const markers = media.markers || [];
  const bpm = isTempoUsable(tempo) ? tempo.bpm : 0;
  const refs = [poseFrames, poseTracks, markers, tempo];
  const sig = `${p.activeId}|${cols}|${p.fromSec}|${p.toSec}`;
  if (!sameInputs(poseRomMemo, refs, sig)) {
    const frames = poseSubjectFrames();
    const opts = { model: poseMeta.model, aspect: poseMeta.aspect };
    const scopes = [{ id: 'all', label: str('pose.rom.all') }];
    const sums = new Map([['all', summarize(frames, opts)]]);
    for (const m of markers) {
      if (m.outSec <= p.fromSec || m.inSec >= p.toSec) continue;      // 분석 밖의 마커는 셀 것이 없다
      const id = `m:${m.id}`;
      scopes.push({ id, label: fill('pose.rom.marker', { label: m.label || countRangeLabel(m, cols) }) });
      sums.set(id, summarize(frames, { ...opts, fromSec: m.inSec, toSec: m.outSec }));
    }
    if (bpm > 0) {
      const rowOf = (sec) => Math.floor(timeToCount(sec, tempo) / cols);
      for (const { count: row, summary } of summarizeByCount(frames, rowOf, opts)) {
        if (row < 0) continue;                                         // 박자 기준점보다 앞(카운트가 없는 자리)
        const id = `b:${row}`;
        scopes.push({ id, label: fill('pose.rom.bar', { bar: countRangeLabel({ fromCount: row * cols, toCount: (row + 1) * cols }, cols) }) });
        sums.set(id, summary);
      }
    }
    poseRomMemo = { refs, sig, value: { scopes, sums } };
  }
  const { scopes, sums } = poseRomMemo.value;
  const chosen = sums.has(scope) ? scope : 'all';
  return { scopes, scope: chosen, rows: summaryRows(sums.get(chosen)), bpm };
}

/** 견줄 후보 한 줄의 이름 — 테이크 이름과 찍은 날. */
// @complexity time=O(1) space=O(1) cc=2
function poseTakeLabel(clip) {
  const date = formatTakenAt(clip.takenAt, new Date().getFullYear());
  return date ? `${clip.name} · ${date}` : clip.name;
}

/** 견줄 테이크의 짝 파일을 읽어 둔다. 다 읽으면 자세 구획만 다시 그린다. */
// @complexity time=O(n·k) space=O(n) cc=2
function loadComparePose(path) {
  poseCompareCache.set(path, { status: 'loading' });
  clipServer.loadPose(path).then((raw) => {
    const record = normalizePoseRecord(raw);
    poseCompareCache.set(path, record ? { status: 'ok', record, frames: framesOfRecord(record) } : { status: 'missing' });
    views.pose?.render();
  });
}

/** 견줄 테이크를 고른다. 못 읽었던 것을 다시 고르면 다시 읽어 본다. */
// @complexity time=O(c) space=O(1) cc=4
function selectPoseCompare(id) {
  const media = VideoCmd.clipList(store);
  const clip = media.clips.find(c => c.id === id);
  const path = clip && clip.source ? clip.source.path : '';
  if (path && poseCompareCache.get(path)?.status === 'missing') poseCompareCache.delete(path);
  return PoseCmd.setCompare(store, { id, self: media.activeId });
}

/**
 * 테이크 견주기(poseView 의 getCompare). 두 테이크는 **마커 이름**으로 짝짓고(결정 Q35), 마커가 없으면 구간 전체만 견준다.
 * 전 · 후는 찍은 날이 이른 쪽이 전이고, 날을 모르면 고른 테이크가 전 · 지금 테이크가 후다.
 */
// @complexity time=O((p+1)·(n+m)) space=O(n+m) cc=14
function poseCompareView() {
  const p = PoseCmd.poseState(store);
  const media = VideoCmd.clipList(store);
  const self = media.clips.find(c => c.id === media.activeId) || null;
  const candidates = media.clips
    .filter(c => c.id !== media.activeId && c.source && c.source.kind === 'file' && posePaths.has(c.source.path))
    .map(c => ({ id: c.id, label: poseTakeLabel(c) }));
  const view = { candidates, selectedId: '', status: 'idle', reason: '', before: '', after: '', sections: [] };
  const other = candidates.some(c => c.id === p.compareId) ? media.clips.find(c => c.id === p.compareId) : null;
  if (!other) return view;
  view.selectedId = other.id;
  if (!poseFrames.length) return { ...view, status: 'need-self' };
  const entry = poseCompareCache.get(other.source.path);
  if (!entry) loadComparePose(other.source.path);
  if (!entry || entry.status === 'loading') return { ...view, status: 'loading' };
  if (entry.status !== 'ok') return { ...view, status: 'missing' };
  const selfMarkers = self ? self.markers : [];
  const refs = [poseFrames, poseTracks, entry, selfMarkers, other.markers];
  const sig = `${p.activeId}|${self ? self.takenAt : ''}|${other.takenAt}|${self ? self.name : ''}|${other.name}`;
  if (!sameInputs(poseCompareMemo, refs, sig)) {
    const mine = { frames: poseSubjectFrames(), model: poseMeta.model, aspect: poseMeta.aspect, markers: selfMarkers, name: self ? self.name : '' };
    const theirs = { frames: entry.frames, model: entry.record.model, aspect: entry.record.aspect, markers: other.markers, name: other.name };
    const mineFirst = !!(self && self.takenAt && other.takenAt && self.takenAt < other.takenAt);
    const [before, after] = mineFirst ? [mine, theirs] : [theirs, mine];
    const res = compareTakes(before, after);
    poseCompareMemo = {
      refs, sig,
      value: res.ok
        ? { status: 'ok', reason: '', before: before.name, after: after.name, sections: res.sections }
        : { status: 'rejected', reason: res.reason || '', before: before.name, after: after.name, sections: [] }
    };
  }
  return { ...view, ...poseCompareMemo.value };
}

/** 사이드바의 「견주기」 — 그 테이크를 견줄 것으로 고르고 영상 패널의 자세 분석 칸을 연다. */
// @complexity time=O(c) space=O(1) cc=1
function comparePoseFromList(clipId) {
  render(selectPoseCompare(clipId));
  render(VideoCmd.openPanel(store));
  views.video?.openTool('step6');
}

const poseOverlay = createPoseOverlay({
  canvas: videoPoseCanvasEl,
  frame: videoFrameEl,
  getVideoSize: () => {
    const v = videoElement();
    return v ? { w: v.videoWidth || 0, h: v.videoHeight || 0 } : { w: 0, h: 0 };
  },
  getCurrentSec: currentVideoSec,
  isActive: () => VideoCmd.panelState(store).open && PoseCmd.hasOverlay(store),
  getFrameAt: poseFrameAt,
  getShowMesh: () => PoseCmd.poseState(store).showMesh,
  onPick: onPosePick
});

views.pose = createPoseView({
  store,
  render,
  getReadiness: poseReadiness,
  onRun: runPoseAnalysis,
  onChange: () => { rebuildPoseTracks(); poseOverlay.invalidate(); },
  getRom: poseRomView,
  getCompare: poseCompareView,
  commands: {
    clearAnalysis: () => dropPoseAnalysis(),
    setActiveTrack: (args) => PoseCmd.setActiveTrack(store, args),
    addTrack: () => PoseCmd.addTrack(store),
    // 앵커를 비우면 궤적이 바뀐다 — 짝 파일도 묶어서 다시 남긴다(RM-30)
    clearAnchors: () => { const d = PoseCmd.clearAnchors(store); schedulePoseSave(); return d; },
    setCompare: (args) => selectPoseCompare(args.id),
    setMesh: (args) => PoseCmd.setMesh(store, args),
    // ⚠ 켜고 끄는 것은 store 를 바꾸고, **루프를 맞추는 것은 liveSync 가** 한다(멱등).
    //   커맨드가 직접 루프를 건드리면 어댑터를 아는 자리가 usecases 로 새어 들어간다.
    setLive: (args) => { const d = PoseCmd.setLive(store, args); liveSync(); return d; }
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 16-1. 말로 이름 붙이기 (2026-09-22) — 마이크 → 동작 이름
//
// 두 지연을 **갈라 둔 것**이 이 묶음의 전부다.
//   말 → 글자   0.3초   어댑터(Web Speech). 실시간이어야 한다
//   글자 → 이름 즉시     domain/moveMatch 가 확신하면 그 자리에서 (공짜)
//               1~2초   확신이 안 서면 LLM 에 **모아서**. 그동안 블록에는 들은 대로 적혀 있다
//
// ⚠ 흐름이 LLM 을 기다리지 않는다. 이름이 곧장 보이므로 받아 적기가 멈추지 않고, 고쳐 끼우는
//   것은 뒤에서 일어난다. 그래서 LLM 이 느리거나 없어도(서버 없이 연 경우) 기능 자체는 산다.
// ⚠ `now` 가 **영상의 초**다. 벽시계로 재면 재생을 멈췄다 이어 갈 때 구간과 어긋난다.
// ─────────────────────────────────────────────────────────────────────────────

/** LLM 에 모아 묻기까지 기다리는 시간. 한마디씩 왕복하면 같은 값에 열 배를 쓴다. */
const VOICE_FLUSH_MS = 1200;

const voiceInput = (() => {
  let flushTimer = null;
  let busy = false;

  async function flush() {
    clearTimeout(flushTimer);
    flushTimer = null;
    if (busy) return;                                  // 앞 묶음이 아직 안 돌아왔다
    const { queue, dirty } = VoiceCmd.takeLlmQueue(store);
    if (!queue.length) return;
    render(dirty);
    busy = true;
    try {
      const st = store.get();
      const res = await llmServer.name(queue.map((q) => q.heard), {
        moves: st.library.map((m) => m.name),
        categories: Object.fromEntries(Object.entries(st.categories).map(([k, v]) => [k, v.label]))
      });
      // ⚠ 실패는 **조용히 넘긴다.** 들은 대로 적힌 이름이 이미 블록에 있으므로 잃은 것이 없고,
      //   받아 적는 중에 오류 상자를 띄우면 그게 더 방해다.
      if (res.ok) {
        const applied = VoiceCmd.applyLlmNames(store, queue, res.names);
        if (applied.changed) {
          render(applied);
          render(commitHistory(BOARD_MAIN));           // 고쳐 끼운 것도 Undo 한 단계다
        }
      }
    } finally {
      busy = false;
      if (VoiceCmd.llmQueue(store).length) schedule();
    }
  }

  function schedule() {
    clearTimeout(flushTimer);
    flushTimer = setTimeout(flush, VOICE_FLUSH_MS);
  }

  const speech = createSpeechInput({
    now: () => currentVideoSec(),
    onUtterance: (u) => {
      // 중간 결과는 흘려보낸다 — 쓰는 것은 확정된 한마디와 그것이 **시작된** 시각뿐이다.
      if (!u.final) return;
      // `?` 정리함이 열려 있으면 들은 말은 고른 `?` 의 이름이다(RM-24). 받아 적는 중이면 hearForTray 가 마다해 아래 길로 간다.
      if (views.pendingTray?.isOpen() && views.pendingTray.hear(u.text)) return;
      render(VoiceCmd.hearUtterance(store, { text: u.text, atSec: u.startedAt }));
    },
    onState: () => { views.video?.syncVoice(); views.thumb?.render(); views.status?.render(); }
  });

  return {
    available: () => speech.available(),
    wanted: () => speech.wanted(),
    listening: () => speech.listening(),
    error: () => speech.error(),
    toggle: () => speech.toggle(),
    stop: () => speech.stop(),
    heard: () => VoiceCmd.heardName(store),
    /** 구간이 놓였다 — 들은 대로 붙은 이름이면 LLM 줄에 세운다. */
    notePlaced(dirty) {
      if (!dirty || !dirty.needsLlm || !dirty.voiceGroupId) return;
      render(VoiceCmd.queueForLlm(store, { groupId: dirty.voiceGroupId, heard: dirty.heard }));
      if (VoiceCmd.llmQueue(store).length >= VoiceCmd.MAX_LLM_BATCH) flush();
      else schedule();
    }
  };
})();

views.video = createVideoPanel({
  store,
  voice: voiceInput,
  render,
  commitHistory: () => render(commitHistory(BOARD_MAIN)),
  getSourceUrl: videoSourceUrl,
  getSource: () => VideoCmd.mediaState(store).source,
  getFileLoaded: fileSourceReady,
  onFileChosen: chooseLocalFile,
  onOpenFromLibrary: () => openFromLibrary(true),
  getLibraryState: () => libraryState,
  getPlayerState: () => player.getState(),
  getPlayerKind: () => player.kind,
  getCurrentSec: currentVideoSec,
  // 받아 적기를 열 때 안무표를 영상 길이만큼 늘리는 데 쓴다(2026-09-20). 상태가 바뀔 때만
  // 다시 읽어 둔 값이라(getDuration 폴링은 iframe 경계를 넘는다) 공짜다. 모르면 null 이다.
  getDurationSec: () => videoDurationSec,
  // `P` 와 패널이 함께 쓴다(2026-09-20). ⚠ play() 는 사용자 제스처 콜스택 안이어야 하는데
  //   keydown 도 제스처라 그대로 통한다 — await 로 한 박자 늦추지 않는다.
  onTogglePlay: () => {
    const st = player.getState();
    if (st.play === 'playing') player.pause();
    else player.play();
  },
  onSeek: seekVideoTo,
  // 화면 속 화면(2026-09-13). 포트의 **선택 멤버**라 없는 재생기(YouTube iframe)는 조용히 'unavailable' 이다.
  // 줄에 「서버에 보관됨」을 적으려면 지금 어느 보관 방식인지 알아야 한다.
  getStorageMode: () => (clipServerConfig ? 'server' : (loadClipSetting().folderName ? 'folder' : 'browser')),
  getPipState: () => (typeof player.pipState === 'function' ? player.pipState() : 'unavailable'),
  // ⚠ 브라우저는 **클릭 콜스택 안에서만** PiP 를 켜 준다 — await 로 한 박자 늦추면 조용히 거절당한다.
  //   그래서 여기서 곧바로 부르고, 결과는 돌아온 뒤 버튼에만 반영한다.
  onTogglePip: () => {
    if (typeof player.togglePip !== 'function') return;
    player.togglePip().then(() => views.video?.renderPip());
  },
  flow: { note: (id) => { flowLog.note(id); }, suggest: () => flowLog.suggest() },
  getTrimState: trimState,
  getTrimError: () => trimError,
  onTrim: trimCurrentClip,
  getExportError: () => exportError,
  onExportExcerpt: exportExcerpt,
  // ⚠ 매 렌더 불린다(패널이 열린 채 URL 만 바뀌는 경로가 있다). 아래 셋은 전부 멱등이다.
  // 창 크기가 바뀌어 띠를 다시 놓은 뒤 — 조작 줄의 접힘(RM-63)을 그 폭으로 다시 고른다(RM-66).
  onSettled: () => { views.thumb?.render(); },
  onSync: (shown) => {
    if (shown) {
      tryLibraryQuietly();
      ensurePlayer();
      playhead.start();
      poseOverlay.start();
      liveSync();                                       // 멱등 — 켤 수 있으면 켜고 아니면 끈다
    } else {
      poseOverlay.stop();
      liveStop();                                       // 안 보이는 화면에 GPU 를 물고 있지 않는다
      // ⚠ 반드시 멈춘다 — display:none 인 iframe 도 오디오는 계속 나온다(패널 닫기·루틴 편집기 열기).
      player.pause();
      playhead.stop();
    }
    // 패널이 안무표를 좁혔거나 넓혔다. 순서가 중요하다 — 셀 폭을 **먼저** 다시 재고, 그 결과를
    // 재생 헤드가 다음 프레임에 다시 읽게 한다(채널 B). 반대로 하면 헤드가 옛 칸 폭에 선다.
    // ⚠ 이 재측정을 videoCommands 의 Dirty 로 올리면 안 된다 — app/render 는 layout 을 맨 먼저
    //   처리하는데 패널의 hidden 은 그 뒤에 뒤집혀서, 바뀌기 전 폭을 재게 된다.
    views.layout?.syncCellSize();
    playhead.invalidate();
    poseOverlay.invalidate();
  },
  commands: {
    // 패널을 닫으면 `?` 정리함도 닫는다 — 열어 둔 채 숨으면 마디 반복이 정리함의 것으로 남는다(RM-24).
    togglePanel: () => mergeDirty(closeTrayIfOpen(), VideoCmd.togglePanel(store)),
    closePanel: () => mergeDirty(closeTrayIfOpen(), VideoCmd.closePanel(store)),
    pendingCount: () => CaptureCmd.pendingCount(store),
    trayOpen: () => TrayCmd.trayState(store).open,
    openTray: () => { views.pendingTray?.open(); return NONE; },
    setCollapsed: (args) => VideoCmd.setCollapsed(store, args),
    // 큰 창으로 띄우기(2026-09-13). 자리·폭은 끌기를 **놓는 순간** 한 번만 들어온다.
    setFloating: (args) => VideoCmd.setFloating(store, args),
    setFloatBox: (args) => VideoCmd.setFloatBox(store, args),
    setFollow: (args) => VideoCmd.setFollow(store, args),
    markTempoPoint: (args) => VideoCmd.markTempoPoint(store, args),
    clearTempoPoints: () => VideoCmd.clearTempoPoints(store),
    tapTempo: (args) => VideoCmd.tapTempo(store, args),
    commitTaps: (args) => VideoCmd.commitTaps(store, args),
    clearTaps: () => VideoCmd.clearTaps(store),
    setTempo: (args) => VideoCmd.setTempo(store, args),
    setBeatsPerCount: (args) => VideoCmd.setBeatsPerCount(store, args),
    reanchorTo: (args) => VideoCmd.reanchorTo(store, args),
    clearTempo: () => VideoCmd.clearTempo(store),
    clearFileSource: () => VideoCmd.clearFileSource(store),
    addTempoPoint: (args) => VideoCmd.addTempoPoint(store, args),
    clearTempoMap: () => VideoCmd.clearTempoMap(store),
    setInPoint: (args) => VideoCmd.setInPoint(store, args),
    setOutPoint: (args) => VideoCmd.setOutPoint(store, args),
    setInOut: (args) => VideoCmd.setInOut(store, args),
    clearInOut: () => VideoCmd.clearInOut(store),
    setLoop: (args) => VideoCmd.setLoop(store, args),
    toggleInOutLoop: () => VideoCmd.toggleInOutLoop(store),
    addMarker: (args) => VideoCmd.addMarker(store, args),
    removeMarker: (args) => VideoCmd.removeMarker(store, args),
    clearMarkers: () => VideoCmd.clearMarkers(store),
    applyMarkerToTempo: (args) => VideoCmd.applyMarkerToTempo(store, args),
    // 영상 목록(2026-09-12). 같은 안무를 여러 번 찍으면 영상이 여러 개 달린다.
    selectClip: (args) => VideoCmd.selectClip(store, args),
    renameClip: (args) => VideoCmd.renameClip(store, args),
    removeClip: (args) => withUndoToast(VideoCmd.removeClip(store, args), '영상을 목록에서 뺐습니다.'),
    // 받아 적기(2026-09-12). 메인 보드에만 놓는다 — 루틴 편집기와 영상 패널은 동시에 열리지 않는다.
    captureToggle: (args) => {
      const dirty = CaptureCmd.captureToggle(store, args, { ids: browserEnv });
      voiceInput.notePlaced(dirty);          // 말로 붙은 이름이면 LLM 이 고칠 줄에 세운다
      return dirty;
    },
    // 연속 받아 적기(2026-09-13): 경계 찍기 · 건너뛰기 · 그만
    captureSkip: (args) => CaptureCmd.captureSkip(store, args),
    stopCapture: () => {
      // 받아 적기를 끝내면 마이크도 끈다 — 붙일 구간이 없는데 듣고 있으면 음성만 나간다.
      voiceInput.stop();
      return CaptureCmd.stopCapture(store);
    },
    markersToBlocks: () => CaptureCmd.markersToBlocks(store, {}, { ids: browserEnv }),
    nameSelected: (label) => CaptureCmd.nameSelected(store, { label }),
    // `고른 블록에 이름 붙이기` 는 블록 위 이름 입력(RM-15)을 그 단추 위에 연다 — 추천 목록 · Tab 이 같다.
    openNaming: (anchor) => openNaming({ board: BOARD_MAIN, anchor }),
    // 표 전체 옮기기(2026-09-20). 받아 적기와 같은 자리에 두지만 박자와는 무관하다 —
    // 놓인 블록을 카운트 축에서 통째로 민다.
    canShiftAll: () => store.board(BOARD_MAIN).placements.length > 0,
    shiftAll: (args) => BoardCmd.shiftAllCounts(store, { boardId: BOARD_MAIN, ...args }, { ids: browserEnv }),
    // 단계별 할 일(2026-09-21). 규칙은 domain/stepTodos 가 갖고 여기서는 이어 주기만 한다.
    addStepTodo: (args) => TodoCmd.addStepTodo(store, args, { ids: browserEnv }),
    toggleStepTodo: (args) => TodoCmd.toggleStepTodo(store, args),
    removeStepTodo: (args) => TodoCmd.removeStepTodo(store, args)
  }
});

// 연습 조작 줄(RM-22 · 2026-10-01) — 마디 반복 · 배속 · 미러 · 카운트 소리. 영상 패널 안에 있지만 따로 그린다:
// 재생기 · 소리 장치에 닿는 손잡이라 여기서 감싸 넘긴다(뷰는 어댑터를 모른다).
views.practice = createPracticeBar({
  store,
  render,
  getPlayerKind: () => player.kind,
  getPlayerState: () => player.getState(),
  getRates: () => ratesFor(player.capabilities.rates),
  getLoopSpan: () => VideoCmd.loopSpan(store),
  clicksAvailable: () => countClicks.available(),
  onTogglePlay: () => {
    const st = player.getState();
    if (st.play === 'playing') player.pause();
    else player.play();
  },
  // 반복 구간을 잡고 → 그 시작으로 가서 → 재생한다. 「8x3만 다시」 가 한 번 누름이다.
  onPractice: (range) => {
    render(VideoCmd.setPracticeRange(store, range));
    const span = VideoCmd.loopSpan(store);
    if (!span) return;
    resetClicks();
    seekVideoTo(span.startSec, { play: true });
  },
  commands: {
    setLoop: (args) => VideoCmd.setLoop(store, args),
    clearPracticeRange: () => VideoCmd.clearPracticeRange(store),
    setRate: (args) => {
      const dirty = VideoCmd.setRate(store, args);
      resetClicks();                                   // 옛 배속으로 계산한 예약은 틀린 박이다
      applyRate();
      return dirty;
    },
    setMirror: (args) => VideoCmd.setMirror(store, args),
    // ⚠ 소리 장치는 **이 누름의 콜스택 안에서** 깨운다 — 브라우저는 누르기 전의 소리를 막는다.
    setClicks: (args) => {
      const dirty = VideoCmd.setClicks(store, args);
      if (VideoCmd.panelState(store).clicks) countClicks.unlock();
      else resetClicks();
      return dirty;
    }
  }
});

// `?` 정리함(RM-24 · 2026-11-03) — 받아 적기로 쌓인 이름 없는 블록을 영상 패널 ③ 안의 목록으로 몰아 붙인다.
// 줄을 고르면 그 블록의 대목(앞뒤 한 카운트 여유)을 마디 반복으로 되풀이하고, 닫으면 열 때의 반복으로 되돌린다.
// 영상을 옮기는 일 · 마이크 · LLM 줄은 어댑터에 닿으므로 여기서 감싸 넘긴다(뷰는 명령도 어댑터도 모른다).
views.pendingTray = createPendingTray({
  render,
  commitHistory: () => render(commitHistory(BOARD_MAIN)),
  suggest: (q) => suggestMoves(store.get().library, q, store.get().favorites.moveNames),
  notify: (text) => render({ notify: notice('status', text) }),
  onPicked: (groupId, info) => {
    const el = blockElOf(groupId);
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (!info.looped) return;
    const span = VideoCmd.loopSpan(store);
    if (!span) return;
    resetClicks();
    seekVideoTo(span.startSec, { play: true });
  },
  onClosed: () => voiceInput.stop(),
  onHeard: (info) => {
    for (const gid of info.groupIds || []) voiceInput.notePlaced({ needsLlm: info.needsLlm, voiceGroupId: gid, heard: info.heard });
  },
  commands: {
    state: () => TrayCmd.trayState(store),
    queue: () => TrayCmd.trayQueue(store),
    tempoReady: () => VideoCmd.isTempoReady(store),
    categories: () => Object.entries(store.get().categories || {}).map(([key, c]) => ({ key, label: (c && c.label) || key })),
    selectedPending: () => {
      const pending = new Set(TrayCmd.trayQueue(store).map(r => r.groupId));
      return BoardCmd.selectedOn(store, BOARD_MAIN).find(gid => pending.has(gid)) || null;
    },
    open: () => TrayCmd.openTray(store),
    close: () => TrayCmd.closeTray(store),
    pick: (args) => TrayCmd.pickPending(store, args),
    name: (args) => TrayCmd.namePending(store, args, { ids: browserEnv }),
    hear: (args) => VoiceCmd.hearForTray(store, args),
    setCategory: (args) => TrayCmd.setTrayCategory(store, args)
  }
});

/** 영상 패널을 닫기 전에 정리함부터 닫는다 — 마디 반복을 열 때로 되돌리고 마이크를 끈다. */
// @complexity time=O(1) space=O(1) cc=2
function closeTrayIfOpen() {
  if (views.pendingTray && views.pendingTray.isOpen()) views.pendingTray.close();
  return NONE;
}

/**
 * 배치 시작 카운트로 영상을 옮기고 그 자리에서 재생한다.
 *
 * ⚠ YouTube 의 착지 오차는 0.5초라(capabilities.seekToleranceSec) 180bpm 에서 1카운트보다 크다 —
 *   "정확한 카운트로 점프"는 원리적으로 불가능하다. 대신 착지가 부정확할 뿐 **진행 자체는 정확**하므로,
 *   프리롤(`ceil(tolerance / spc) + 2` 카운트)만큼 앞을 겨냥해 탐색한 뒤 재생으로 통과시킨다
 *   (docs/PORTS.md '탐색은 정확하지 않다').
 * ⚠ 그래서 여기서 재생까지 한다. 멈춘 채 탐색만 하면 표본이 갱신되지 않아(폴링은 재생 중에만 돈다)
 *   재생 헤드가 옛 자리에 남는다. "누른 곳을 들려준다"가 이 조작의 뜻이기도 하다.
 * ⚠ play() 는 **클릭 콜스택 안에서** 불러야 한다(capabilities.needsUserGesture) — await 뒤로
 *   미루면 브라우저가 차단한다. 그래서 seek 을 기다리지 않고 곧바로 부른다.
 */
// @complexity time=O(1) space=O(1) cc=3
function seekToSpanStart(startSec) {
  const tempo = VideoCmd.mediaState(store).tempo;
  const tolerance = player.capabilities.seekToleranceSec;
  const spc = secondsPerCount(tempo);
  const preRoll = (Number.isFinite(tolerance) && spc > 0) ? (Math.ceil(tolerance / spc) + 2) * spc : 0;
  player.seek(Math.max(0, startSec - preRoll));
  player.play();
}

// 배치를 누르면 그 시각으로 영상이 이동한다.
// ⚠ **영상 패널이 열려 있을 때만** 동작한다 — 닫혀 있으면 첫 두 줄에서 물러나므로 선택 동작이
//   오늘과 한 글자도 다르지 않다. boardController 의 click 리스너와 같은 엘리먼트에 따로 붙으므로
//   그쪽의 stopPropagation 은 이 핸들러를 막지 않는다(stopImmediatePropagation 이 아니다).
boardEl.addEventListener('click', (e) => {
  if (!VideoCmd.panelState(store).open) return;
  if (!VideoCmd.isTempoReady(store)) return;
  if (e.target.closest(SEL.edgeHandles)) return;
  const placementEl = e.target.closest(SEL.placement);
  if (!placementEl) return;
  const groupId = placementEl.dataset[DATA.groupId];
  const board = store.board(BOARD_MAIN);
  const segments = board.placements.filter(p => p.groupId === groupId);
  const span = groupToSpan(segments, board.cols, VideoCmd.mediaState(store).tempo);
  if (!span) return;
  seekToSpanStart(span.startSec);
});

// 넓은 화면에서는 **열고 시작한다**(2026-09-12).
//
// 안무표를 채우는 길은 둘이고(docs/EDITING_FLOWS.md '방향은 둘뿐이다') 그중 하나가 영상에서
// 시작하는 길이다 — 영상을 보며 받아 적고, 마커를 찍고, 박자를 맞춘다. 패널을 닫아 두면 그 길의
// 입구가 화면에 아예 없어서, 도구가 "표를 먼저 적는 길" 하나만 있는 것처럼 보인다.
//
// ⚠ 좁은 화면(≤1040, 사이드바가 시트로 내려가는 폭)에서는 닫고 시작한다. 거기서는 패널이 안무표
//   **위로** 쌓여 세로를 절반 가까이 가져가므로, 열어 두는 것이 곧 안무표를 가리는 것이 된다.
// ⚠ 이 값은 여전히 휘발성이다 — 닫아 두어도 저장되지 않고 다음에 열면 다시 열려 있다. 켜고 끄는
//   기억을 남기면 "한 번 닫으면 그 길이 다시 안 보인다"가 되어 애초의 까닭을 스스로 무너뜨린다.
if (!isStacked()) VideoCmd.openPanel(store);
// 첫 동기화. 닫혀 있으면 패널은 hidden 그대로이고 재생기는 만들어지지 않는다.
views.video.render();
// ⚠ 자세 구획도 여기서 한 번 그린다. Dirty 라우팅을 타지 않는 첫 렌더라, 빠뜨리면 `인물` 줄이
//   분석 전에도 떠 있고 버튼의 잠김 상태가 마크업 그대로 남는다.
views.pose.render();
// ⚠ 여기서 격자 폭을 **다시** 잰다. 13절의 syncCellSize 는 보드를 그리기 전이라 잴 것이 없었고
//   (scrollWidth 0), 그 뒤 이 자리에서 패널이 열려 안무표에 남는 폭이 또 달라졌다.
//   이 한 줄이 없으면 처음 뜬 화면에서만 표가 가로로 넘친 채 남는다.
views.layout.syncCellSize();

// ─────────────────────────────────────────────────────────────────────────────
// 17. 문서 허브 — 상단 액션 줄에 '문서' 버튼을 붙인다
// ─────────────────────────────────────────────────────────────────────────────

views.docs = createDocsHub({ container: document.querySelector('.top-actions') });

// ─────────────────────────────────────────────────────────────────────────────
// 18. 설정 — 영상 보관 폴더. 어댑터(clipLibrary·localStore)를 아는 자리는 여기다.
// ─────────────────────────────────────────────────────────────────────────────

const llmServer = createLlmServer();
// 자세 분석 모델은 **받아 두는 것까지만** 여기서 다룬다. 실제로 관절점을 뽑는 추정기는 아직 없다
// (ports/pose.js 계약과 domain/pose·rom·poseTracks 만 있다) — 설정에서 위치를 정해 두면 그것이 붙을 자리다.
const modelServer = createModelServer();

// ── 「처음 한 번」 안내(RM-19) ──────────────────────────────────────────────
// 늘 떠 있던 안내 문장(사이드바 셋 · 영상 패널 열하나)을 걷은 자리다. 그 단계에 **처음 손을 대는 순간**(누름 · 포커스)
// 한 번만 말풍선이 뜨고, 서랍은 처음 펼칠 때 뜬다. 본 기록은 이 브라우저에만 남는다(adapters/localStore).
// ⚠ 영상 패널의 단계는 `details.vstep` 의 `data-step`(step1~step6)이 곧 열쇠다 — 차례 ①②③과 도구 탭 셋(RM-20)이 함께 쓴다.
//   자리 차례가 아니라 열쇠로 찾는다 — 도구가 탭 줄로 옮겨 가도 말풍선이 엉뚱한 단계에 붙지 않게. 단계를 더하면 ONCE_HINTS 에 문장을 더한다.
const hintBubble = createHintBubble({
  resolveAnchor: (key) => {
    if (/^step\d$/.test(key)) return document.querySelector(`details.vstep[data-step="${key}"]`);
    if (key === 'practice') return byId('videoPractice');
    const id = { routine: 'routineList', category: 'categoryManager', file: 'savedList' }[key];
    return id ? (byId(id)?.closest('details.drawer') || null) : null;
  }
});
const onceHints = createOnceHints({
  load: loadOnceHints,
  save: saveOnceHints,
  present: (key, text) => hintBubble.show(key, text)
});
document.querySelectorAll('details.vstep[data-step]').forEach((step) => {
  const key = step.dataset.step;
  const first = () => { if (VideoCmd.panelState(store).open) onceHints.show(key); };
  step.addEventListener('pointerdown', first, true);
  step.addEventListener('focusin', first, true);
  // 도구(RM-20)는 몸통 밖의 탭 단추로 펼친다 — 펼쳐지는 순간을 「처음 손을 댄 때」로 친다.
  if (step.classList.contains('vtool')) step.addEventListener('toggle', () => { if (step.open) first(); });
});
byId('videoPractice')?.addEventListener('pointerdown', () => onceHints.show('practice'), true);
for (const [key, id] of Object.entries({ routine: 'routineList', category: 'categoryManager', file: 'savedList' })) {
  const drawer = byId(id)?.closest('details.drawer');
  drawer?.addEventListener('toggle', () => { if (drawer.open) onceHints.show(key); });
}

/**
 * 지금 이 환경의 능력(RM-27). 서버 응답은 probe 가 받아 둔 것을 다시 쓰고(두 번 두드리지 않는다), GPU 는 추정기가
 * 섰을 때만 안다 — 켤 때 모델을 띄우지 않으므로 그 전에는 「모름」이다.
 */
// @complexity time=O(1) space=O(1) cc=2
const currentCapabilities = () => detectCapabilities({
  serverConfig: clipServerConfig,
  poseDelegate: poseEstimator ? poseEstimator.getState().delegate : ''
});

views.settings = createSettingsView({
  container: document.querySelector('.top-actions'),
  // 처음 한 번 안내의 본 기록을 비우는 단추(RM-19). 세는 것도 담는 것도 바깥(onceHints)이다.
  hints: { reset: () => { onceHints.reset(); hintBubble.close(); }, count: () => onceHints.seenKeys().length },
  getCapabilities: currentCapabilities,
  getSupportNotify: () => loadSupportNotice().enabled,
  setSupportNotify: (on) => saveSupportNotice({ enabled: !!on }),
  getClipSetting: loadClipSetting,
  saveClipSetting,
  clips: clipLibrary,
  llm: llmServer,
  models: modelServer,
  // 배운 것을 사람이 읽고 지우는 자리(2026-09-21). 화면은 이 표로 움직이지 않는다.
  flow: { top: (n) => flowLog.top(n), total: () => flowLog.total(), clear: () => flowLog.clear() },
  getTheme: () => normalizeTheme(loadTheme()),
  // 테마를 바른 뒤 차례 줄을 다시 그린다(RM-55) — 기본 테마로 돌아오면 길과 단추의 옛 좌표를 걷는다.
  setTheme: (id) => { const next = normalizeTheme(id); saveTheme(next); applyTheme(next); views.video?.redrawFlow(); },
  // 화면 언어(RM-78). 담기만 하고 지금 화면은 그대로 둔다 — 적용은 새로고침(reload)이 한다.
  // 지금 도는 언어(uiLanguage)를 함께 주어, 고른 것과 다르면 화면이 「새로고침하면 바뀐다」를 알린다.
  getLanguage: () => loadLanguage() || uiLanguage,
  activeLanguage: uiLanguage,
  setLanguage: (id) => saveLanguage(id),
  reload: () => window.location.reload(),
  // ⚠ 서버 모드면 설정은 **서버의 것**이라 앱은 읽기만 한다(2026-09-13). 보관 위치를 클라이언트가
  //   정하면 브라우저마다 다른 답을 들고 같은 서버를 서로 다르게 설정하게 된다 — 폰과 PC 가 같은
  //   서버를 보면서 갈렸다. 바꾸는 자리는 서버의 관리 화면(/admin) 하나다.
  //   setConfig 는 남겨 둔다: 모델 폴더처럼 서버가 자기 창으로 고르게 하는 갈래가 아직 쓴다.
  server: {
    isActive: () => !!clipServerConfig,
    getConfig: () => clipServer.getConfig(),
    setConfig: async (next) => {
      const cfg = await clipServer.setConfig(next);
      if (cfg) clipServerConfig = cfg;
      return cfg;
    }
  },
  getProjectName: projectNameForClips,
  previewDirParts: clipDirParts,
  getHotkeys: () => hotkeyMap,
  saveHotkeys: applyHotkeys,
  // 「안내 다시 보기」(RM-26). 코치마크는 아래 채우기 줄 뒤에 만들어지므로 부를 때 찾는다.
  coach: { replay: () => coach?.replay() },
  // 폴더를 새로 지정했으면 지금 소스가 보관 경로를 가진 경우 곧바로 읽어 본다.
  // LLM 키를 넣거나 뺐으면 `말로 채우기` 의 막힘도 다시 잰다(RM-26).
  onChange: () => { libraryAutoTriedFor = ''; serverClipOk = ''; views.video?.render(); syncEntryStates(); }
});

// ─────────────────────────────────────────────────────────────────────────────
// 19. 말로 채우기 — 음성/텍스트 → LLM 다듬기 → 스키마 → 배치. LLM 은 서버가 부른다(키는 서버에만).
// ─────────────────────────────────────────────────────────────────────────────

const composeView = createComposeView({
  // ⚠ 앱바가 아니라 **채우기 줄**이다(2026-09-21). 말로 채우기는 앱 수준 조작이 아니라
  //   안무표를 채우는 네 길 중 하나다 — `영상으로 채우기` 와 같은 줄에 있어야 한다.
  container: byId('modeComposeSlot'),
  llm: llmServer,
  getContext: () => {
    const st = store.get();
    const board = store.board(BOARD_MAIN);
    return {
      cols: board.cols, rows: board.rows,
      moves: st.library.map(m => m.name),
      categories: Object.fromEntries(Object.entries(st.categories).map(([k, v]) => [k, v.label]))
    };
  },
  previewPlan: (plan) => PlanCmd.previewPlan(store, plan),
  applyPlan: (plan, args) => PlanCmd.applyPlan(paletteCtx, plan, args),
  render,
  commitHistory: () => render(commitHistory(BOARD_MAIN)),
  getCols: () => store.board(BOARD_MAIN).cols,
  hasPlacements: () => store.board(BOARD_MAIN).placements.length > 0
});

// ─────────────────────────────────────────────────────────────────────────────
// 20. 프레이즈·코러스 — 곡 구조를 색으로 드러낸다. 칠하는 곳은 boardView.syncPhrasing 이고
//     이 뷰는 숫자를 받는 창이다. 첫 렌더는 아래 한 줄이 겸한다(켜져 있는 파일을 열었을 때).
// ─────────────────────────────────────────────────────────────────────────────

views.phrasing = createPhrasingView({
  // ⚠ 캔버스 바가 아니라 **채우기 줄**이다(2026-09-21). 곡 구조는 표의 크기 설정보다 "무엇으로
  //   채울까" 쪽에 가깝다 — 마디를 갈래로 묶어 놓고 그 갈래대로 채우기 때문이다.
  container: byId('phrasingSlot'),
  getPhrasing: () => PhrasingCmd.phrasingState(store),
  getRows: () => store.board(BOARD_MAIN).rows,
  getPresetId: () => PhrasingCmd.matchedPresetId(store),
  summarize: phrasingSummary,
  presets: PHRASING_PRESETS,
  palettes: { phrase: PHRASE_COLORS, chorus: CHORUS_COLORS },
  commands: {
    toggle: (args) => PhrasingCmd.togglePhrasing(store, args),
    set: (patch) => PhrasingCmd.setPhrasing(store, patch),
    applyPreset: (presetId) => PhrasingCmd.applyPhrasingPreset(store, presetId),
    toggleHalfBars: (args) => PhrasingCmd.toggleHalfBars(store, args)
  },
  render,
  commitHistory: () => render(commitHistory(BOARD_MAIN))
});

// 파일을 열거나 Undo 로 돌아온 구조도 그려야 한다 — 첫 화면에 한 번 맞춘다.
render({ phrasing: true });

// 링크 줄은 모든 폭에서 접고 시작한다(2026-09-20) — 비어 있는 두 줄이 도구와 격자를 갈라놓았다.
// ⚠ **든 것이 있으면 펴고 시작한다.** 저장해 둔 주소가 화면에서 사라지면 잃은 것으로 보인다.
// ⚠ 여기 한 번뿐이다. 렌더마다 부르면 손으로 접은 것이 도로 펴진다.
openLinksIfAny(undefined);

// ─────────────────────────────────────────────────────────────────────────────
// 21. 채우기 줄 — 앱바 아래 한 줄과 빈 안무표 안내 (2026-09-21)
//
// ⚠ 줄 위의 버튼은 **전부 이미 있던 것**이다. `말로 채우기`(19절)와 `프레이즈`(20절)는
//   위에서 이 줄의 슬롯에 붙었고, `영상으로 채우기`·`빠른 배치` 는 마크업이 이 줄로 옮겨
//   왔다(id 가 그대로라 배선은 한 줄도 바뀌지 않는다). 이 뷰가 쥔 것은 `✋ 직접 놓기` 뿐이다.
// ─────────────────────────────────────────────────────────────────────────────

views.fileMenu = createFileMenu({
  // 자동 담기가 「저장했다」는 착각을 주던 것을 끝내는 한 줄이다(2026-09-22) — 무엇에 담기는지를 적는다.
  getSaveTarget: saveTarget
});

// 상태줄(RM-19) — 창 맨 아래 한 줄. 판정을 새로 하지 않고 이미 있는 것을 모아 읽는다:
//   받는 중 captureSec · 듣는 중 음성 어댑터 · 루틴 편집 중 session · 담기 자리 saveTarget · 되돌릴 수 있음 히스토리.
// ⚠ app/render 가 video · history · routineEditor 에서 render() 를 부른다. 음성 · 담기는 Dirty 를 타지 않으므로
//   speech.onState 와 syncSaveTargetNote 가 직접 부른다.
views.status = createStatusBar({
  getState: () => ({
    capture: { startSec: CaptureCmd.captureStartSec(store) },
    voice: views.video?.voiceState?.(),
    routine: { editing: !!store.get().session.editingRoutineId },
    save: saveTarget(),
    history: { canUndo: canUndo(BOARD_MAIN) }
  }),
  formatClock
});

views.start = createModeBar({
  hasPlacements: () => store.board(BOARD_MAIN).placements.length > 0,
  openExample
});

// ─────────────────────────────────────────────────────────────────────────────
// 처음 켠 사람의 첫 화면(2026-11-02, RM-26) — 예제 안무 · 코치마크 · 막힌 입구의 까닭
// ─────────────────────────────────────────────────────────────────────────────

/** 예제 안무표 파일. 저장소의 `examples/` 에 있고 정적 서버 · server.py 둘 다 그대로 내준다. */
const EXAMPLE_URL = 'examples/shim-sham.json';

/**
 * `예제 열기` — 예제 안무표를 **최근 목록에서 여는 것과 같은 길**(loadProjectFromRecent)로 연다.
 * 되돌리기 한 번이면 연 앞의 안무표로 돌아간다(applyProjectData 가 커밋 하나를 쌓는다).
 * ⚠ 내용이 있으면 버튼이 `정말요?` 로 한 번 묻는다 — 지금 것은 되돌리기로 살지만, 묻지 않고 바꾸면 놀란다.
 * ⚠ 자동 담기의 묶임을 푼다. 묶인 채 열면 예제가 1.2초 뒤 그 사용자 파일을 덮어쓴다(데이터 손실).
 * @param {HTMLElement} btn 누른 버튼(확인 문구를 그 자리에 띄운다)
 */
// @complexity time=O(n) space=O(n) cc=3
function openExample(btn) {
  const run = async () => {
    let data = null;
    try {
      const res = await fetch(EXAMPLE_URL);
      if (res.ok) data = await res.json();
    } catch { data = null; }
    if (!data) { render({ notify: notice('toast', '예제 안무표를 읽지 못했습니다.') }); return; }
    draftStore.unbind();
    render(openLinksIfAny(ProjectCmd.loadProjectFromRecent(projectDeps, data)));
    syncSaveTargetNote();
  };
  if (store.board(BOARD_MAIN).placements.length > 0) confirmOnce(btn, str('markup.openExampleMenuBtn'), run);
  else run();
}

/** 처음 한 번 안내. 본 기록은 이 브라우저의 것이라 localStorage 어댑터가 읽고 쓴다. */
const coach = createCoachmarks({
  flow: createCoachFlow({
    seen: { load: loadCoachSeen, save: saveCoachSeen },
    context: () => ({ hasPlacements: store.board(BOARD_MAIN).placements.length > 0 })
  })
});

/** 서버 · LLM 상태로 채우기 줄의 막힌 입구를 흐리게 두고 까닭을 적는다. 서버가 없으면 LLM 은 묻지 않는다. */
// @complexity time=O(1) space=O(1) cc=2
async function syncEntryStates() {
  const server = !!clipServerConfig;
  const llm = server ? await llmServer.getConfig().catch(() => null) : null;
  views.start?.setEntryStates(entryStates({ server, llm }));
}

// 기준 박자 배지 — 오른쪽 위 고정석(2026-09-22). 누르면 박자를 정하는 자리로 보낸다.
// ⚠ 새 커맨드를 만들지 않는다. `영상으로 채우기` 와 같은 진입점이다.
views.bpm = createBpmBadge({
  store,
  onOpenTempo: () => {
    flowLog.note('tempo');
    render(VideoCmd.openPanel(store));
    const step = byId('videoTempoStep');
    if (step) {
      if ('open' in step) step.open = true;
      if (step.scrollIntoView) step.scrollIntoView({ block: 'nearest' });
    }
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 22. 프로젝트 칸 — 사이드바 맨 위 (2026-09-20)
//
// **한 프로젝트는 한 안무다.** 그 안에 영상이 날짜를 달고 쌓이고, 그 목록이 곧 진행 기록이다.
// ⚠ 새 커맨드는 `setClipMeta` 하나뿐이고 나머지(고르기·이름·빼기)는 영상 패널과 같은 것을 부른다.
// ⚠ 올해를 여기서 넘긴다 — 도메인은 시계를 모른다(check-arch 가 `Date` 를 막는다).
// ─────────────────────────────────────────────────────────────────────────────

views.project = createProjectPanel({
  getProjectName: projectNameForClips,
  setProjectName: setProjectFileName,
  getClips: () => {
    const media = VideoCmd.clipList(store);
    refreshPoseIndex();       // 클립들의 폴더가 바뀌었을 때만 서버 목록을 다시 읽는다(RM-30)
    return { activeId: media.activeId, clips: media.clips };
  },
  byProgress: clipsByProgress,
  summarize: (clips) => clipsSummary(clips, new Date().getFullYear()),
  formatDate: (takenAt) => formatTakenAt(takenAt, new Date().getFullYear()),
  commands: {
    select: (id) => render(VideoCmd.selectClip(store, { id })),
    rename: (id, name) => { render(VideoCmd.renameClip(store, { id, name })); commitHistoryAndRender(); },
    setMeta: (id, patch) => { render(VideoCmd.setClipMeta(store, { id, ...patch })); commitHistoryAndRender(); },
    remove: (id) => { render(withUndoToast(VideoCmd.removeClip(store, { id }), '영상을 목록에서 뺐습니다.')); }
  },
  openVideoPanel: () => render(VideoCmd.openPanel(store)),
  // RM-29 — 그 영상과 찍은 날을 채운 연습 기록 초안을 연다(store 에는 `기록 적기` 를 눌러야 쌓인다)
  logTake: (clipId) => views.practiceLog?.openDraft(VersionCmd.logDraft(projectDeps, { today: localToday(), clipId })),
  // RM-30 — 자세 분석을 짝 파일로 남긴 테이크에 칩을 달고, 다른 테이크와 견주는 단추를 둔다
  hasPose: (clip) => !!(clip.source && clip.source.path && posePaths.has(clip.source.path)),
  comparePose: comparePoseFromList,
  confirmOnce
});

// ─────────────────────────────────────────────────────────────────────────────
// 22-1. 판본과 연습 기록 — 프로젝트 칸 아래 (RM-29 · 2026-11-03)
//
// ⚠ 판본 · 기록은 되돌리기를 타지 않는다 — 그래서 commitHistory 를 부르지 않는다. 판본 **열기**만 안무표를 바꾸므로
//   openVersion 이 전체 불러오기와 같은 길로 한 단계를 쌓는다.
// ⚠ 「오늘」은 사람의 날(지역 날짜)이다 — 도메인은 시계를 모르므로 여기서 잰다.
// ─────────────────────────────────────────────────────────────────────────────

/** 지역 날짜 `YYYY-MM-DD`(연습한 날). toISOString 은 UTC 라 새벽에 하루가 밀린다. */
// @complexity time=O(1) space=O(1) cc=1
function localToday() {
  return localDateOf(new Date());
}

/** Date → 지역 날짜 `YYYY-MM-DD`. */
// @complexity time=O(1) space=O(1) cc=1
function localDateOf(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 판본의 뜬 시각(UTC ISO) → 지역 날짜. ⚠ `slice(0, 10)` 은 UTC 날이라 한국의 아침 9시 전에 뜬 판본이 어제로 보였다. */
// @complexity time=O(1) space=O(1) cc=2
function localDateOfIso(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : localDateOf(d);
}

const formatDay = (at) => formatTakenAt(at, new Date().getFullYear());

views.versions = createVersionListView({
  getVersions: () => versionSummaries(store.versions),
  getBase: () => store.get().versionBase,
  isKept: () => VersionCmd.currentIsKept(projectDeps),
  formatDate: (createdAt) => formatDay(localDateOfIso(createdAt)),
  commands: {
    snapshot: () => render(VersionCmd.snapshotVersion(projectDeps)),
    open: (id) => render(VersionCmd.openVersion(projectDeps, { id })),
    edit: (id, patch) => render(VersionCmd.editVersionMeta(projectDeps, { id, ...patch })),
    remove: (id) => render(VersionCmd.deleteVersion(projectDeps, { id }))
  },
  confirmOnce
});

views.practiceLog = createPracticeLogView({
  getLogs: () => store.practiceLogs,
  getContext: () => ({
    cols: store.board(BOARD_MAIN).cols,
    versions: versionSummaries(store.versions),
    clips: VideoCmd.clipList(store).clips
  }),
  formatDate: formatDay,
  commands: {
    draft: () => VersionCmd.logDraft(projectDeps, { today: localToday() }),
    save: (log) => render(VersionCmd.saveLog(projectDeps, log)),
    remove: (id) => render(VersionCmd.deleteLog(projectDeps, { id }))
  },
  confirmOnce
});

// ─────────────────────────────────────────────────────────────────────────────
// 23. 엄지 바 — 폰에서 지금 할 일을 화면 맨 아래에 (2026-09-20)
//
// ⚠ 새 커맨드를 만들지 않는다. 전부 이미 있는 진입점과 같은 것을 부른다 — 폰에는 키보드가 없어
//   `B`·`K`·`N`·`P`·`Esc` 로 하던 일이 손가락으로 와야 하는데, 그 버튼들이 영상 패널 안쪽에
//   있어 스크롤해야 닿았다. 자리만 옮긴 것이다.
// ⚠ 영상 패널·레이아웃이 다 만들어진 뒤에 붙인다(그 둘의 메서드를 쓴다).
// ─────────────────────────────────────────────────────────────────────────────

views.thumb = createThumbBar({
  // store 에서 읽는 값은 app/thumbState 가 짓는다(RM-36) — 여기서는 뷰 · 문서에서만 아는 것을 넘긴다.
  getState: () => thumbBarState(store, {
    // 넓은 화면에서는 이 줄이 화면 맨 아래가 아니라 **영상 띠 바로 아래**에 붙어 있다.
    // ⚠ app/render 가 영상 패널을 엄지 바보다 먼저 그리므로 이 값은 늘 이번 프레임의 것이다.
    docked: views.video?.detachMode?.() === 'band',
    taps: views.video?.tapCount?.() || 0,
    tapBpm: views.video?.tapBpm?.() ?? null,
    voice: views.video?.voiceState?.(),
    sheetOpen: document.body.dataset.sheet === 'on'
  }),
  actions: {
    // 같은 명령의 입구다(RM-09) — 이 버튼은 패널이 닫혀 있을 때만 보이므로 여닫기가 곧 열기다.
    openPanel: () => { runCommand('videoPanel'); },
    // ⚠ 뷰의 메서드를 거친다 — 지금 몇 초인지는 영상 패널만 알고(재생기는 뷰가 쥔다),
    //   그리기와 히스토리 커밋까지 그쪽에서 끝난다. 여기서 커맨드를 직접 부르면 그 둘이 빠진다.
    // ⚠ 조작 줄의 누름도 같은 표에 센다 — 사람의 차례는 단계와 조작을 오가며 이어진다.
    //   `탭` 연타·`끊기` 연타는 flowStats 가 같은 id 끼리는 세지 않으므로 표를 더럽히지 않는다.
    togglePlay: () => { flowLog.note('play'); views.video?.togglePlay(); },
    capture: () => { flowLog.note('capture'); views.video?.captureToggle(); views.thumb?.render(); },
    skip: () => { flowLog.note('skip'); views.video?.captureSkip(); views.thumb?.render(); },
    stop: () => { flowLog.note('stop'); views.video?.stopCapture(); views.thumb?.render(); },
    // 박자 잡기도 영상을 보면서 하는 일이다 — 영상 밑 조작 줄에서 바로 두드린다(2026-09-21).
    rewind: () => { flowLog.note('rewind'); views.video?.rewind(); views.thumb?.render(); },
    tap: () => { flowLog.note('tap'); views.video?.tap(); views.thumb?.render(); },
    voice: () => { flowLog.note('voice'); views.video?.voiceToggle(); views.thumb?.render(); views.status?.render(); },
    toggleSheet: () => { byId('sidebarSheetBtn')?.click(); },
    quickPlace: () => { runCommand('quickPlace'); }
  },
  // 글자 · 툴팁은 등록부의 것이다(RM-09). 툴팁에 지금 글쇠가 실린다.
  face: (id) => commandFace(id, keysNow)
});
// 창 폭이 바뀌면 줄의 칸 폭도 바뀐다 — 다시 그려 좁은 칸의 접힘(`처음으로` → 아이콘만)을 다시 고른다(RM-63).
// ⚠ resize 를 여기서 따로 듣지 않는다 — 영상 패널이 띠를 놓은 **뒤에** 부르는 onSettled 에 걸었다(RM-66).
//   띠 놓기는 다음 틀로 미뤄지므로, 여기서 들으면 조작 줄의 옛 폭을 재서 접지 않고 잘린다.

// ─────────────────────────────────────────────────────────────────────────────
// 24. 작업 중인 문서 — 새로고침해도 이어진다 (2026-09-20)
//
// 지금까지 앱은 **끄면 잊었다.** `프로젝트 저장` 을 누르지 않고 새로고침하면 안무표도, 고른
// 영상도, 찍어 둔 박자와 마커도 사라졌다. 영상을 보며 받아 적는 일은 길게 이어지므로 그 사이의
// 새로고침 한 번이 그날의 일을 지웠다.
//
// ⚠ 맨 마지막에 붙인다. 그 전의 렌더(부팅 도중의 첫 그림)까지 담으면 **되살리기 전의 빈 상태**가
//   담긴 것을 덮어쓴다 — 되살릴 것을 스스로 지우는 순서가 된다.
// ⚠ 영상 파일은 담지 않는다(담을 수도 없다). 담기는 것은 `media.source` 의 **이름과 경로**이고,
//   실물은 되살린 뒤 tryLibraryQuietly 가 보관 폴더에서 다시 읽어 온다 — 이미 있던 길이다.
// ─────────────────────────────────────────────────────────────────────────────

// ⚠ 담는 자리(draftStore·draftSaver)는 **위 clipServerConfig 옆에서** 만든다 — 파일 메뉴가 부팅
//   중에 「어디에 담기는가」를 읽기 때문이다. 여기서는 되살리고 담기를 켜는 것만 한다.
(async () => {
  await clipServerReady;              // 서버인지 아닌지 정해진 뒤에 읽는다
  await browserRecentsReady;          // 옛 localStorage 의 초안이 IndexedDB 로 옮겨진 뒤에 읽는다(RM-33) — 먼저 읽으면 빈 칸이다
  const saved = await draftStore.load();
  // ⚠ **비어 있을 때만** 되살린다. 부팅 중에 사용자가 이미 파일을 열었거나 동작을 놓았으면
  //   그쪽이 이긴다 — 담아 둔 것이 방금 한 일을 덮으면 그게 데이터 손실이다.
  const untouched = store.board(BOARD_MAIN).placements.length === 0;
  if (saved && untouched) {
    const restored = ProjectCmd.restoreDraft(projectDeps, saved);
    render(restored);
    // ⚠⚠ **더 새 판이 담은 것이면 담기를 켜지 않는다**(2026-09-22). 못 읽는 것을 읽은 척하고
    //   1.2초 뒤에 덮어쓰면 그것이 곧 데이터 손실이다 — 미래 스키마 거절이 실제로 막는 손실 경로가
    //   이 한 줄이다. 문구는 restoreDraft 가 notify 로 이미 띄웠다.
    if (restored.blocked) { draftBlocked = true; draftStopReason = 'future'; syncSaveTargetNote(); firstScreenReady(); return; }
    // ⚠⚠ **되살린 것은 되돌릴 일이 아니다.** 되살리기는 커밋을 하나 쌓는데(applyProjectData 의
    //   commitMainHistory), 그 앞에 있는 것은 **빈 안무표**다 — 새로고침한 직후 Ctrl+Z 를 한 번
    //   누르면 표가 통째로 비고, 그 빈 상태가 1.2초 뒤 초안으로 담긴다. 사용자가 한 적 없는 일을
    //   되돌릴 수 있게 두면 안 된다. 되살린 이 상태를 **바닥**으로 삼는다.
    render(History.reset(hist, BOARD_MAIN));
    // 담긴 이름을 앱바·이름칸에 되돌린다. 영상 실물은 아래 한 줄이 보관 폴더에서 다시 읽는다.
    if (typeof saved.fileName === 'string' && saved.fileName) setProjectFileName(saved.fileName);
    tryLibraryQuietly();
  }
  // 되살린 **뒤에** 담기를 켠다(위 ⚠ 두 번째 줄).
  saveDraftSoon = () => draftSaver.schedule(
    () => ProjectCmd.draftSnapshot(projectDeps, { fileName: projectNameForClips() })
  );
  syncSaveTargetNote();                 // 「어디에 담기는가」는 서버 판정이 끝난 지금이 참이다

  // 이 환경에서 안 되는 것을 **한 번** 알린다(RM-27). 서버 판정이 끝난 뒤라야 「서버 없음」이 참이다.
  // 환경 지문이 지난번과 같으면 조용하고, 설정의 「안 되는 것 알림」을 끄면 뜨지 않는다.
  const caps = currentCapabilities();
  const missing = unsupportedFeatures(caps);
  const fingerprint = fingerprintOf(caps);
  const pref = loadSupportNotice();
  if (shouldNotify({ enabled: pref.enabled, fingerprint, lastFingerprint: pref.seen, anyUnsupported: missing.length > 0 })) {
    views.notify(notice('toast', unsupportedMessage(missing)));
    saveSupportNotice({ seen: fingerprint });
  }
  firstScreenReady();
})();

/**
 * RM-26: 되살리기가 끝난 **뒤에** 예제를 열 수 있게 한다 — 그 전에 열면 되살릴 것을 예제가 이긴다.
 * 안내도 되살린 뒤에 띄운다(되살린 안무표가 있으면 ① 채우기 줄은 건너뛴다).
 */
// @complexity time=O(1) space=O(1) cc=1
function firstScreenReady() {
  views.start.setExampleReady(true);
  syncEntryStates();
  coach.start();
}

// 창을 닫거나 탭을 숨길 때는 기다리지 않고 담는다 — 묶는 시간(1.2초) 안에 닫으면 그만큼이 샌다.
// ⚠ `beforeunload` 가 아니라 `visibilitychange` 다. 모바일 브라우저는 탭을 접을 때
//   beforeunload 를 부르지 않고 그대로 죽이는 일이 있다.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'hidden') return;
  draftSaver.flush();
  if (views.pendingTray?.isOpen()) voiceInput.stop();       // 정리함의 마이크는 탭을 숨기면 끈다(RM-24)
});
window.addEventListener('pagehide', () => { draftSaver.flush(); });
