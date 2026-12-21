// src/ui/domContract.js — 셀렉터·클래스명·dataset 키 상수 (ui 계층의 공유 리프)
//
// 원본 index.html 에 흩어진 문자열 리터럴 40여 곳(2392-2560 · 3295-3446 · 3728-3930 · 5129-5205)을 모았다.
// 렌더가 만든 것을 컨트롤러가 closest() 로 되읽는 **암묵 계약**을 명시 API 로 만든 파일이다.
//
// ⚠ 이 파일은 아무것도 import 하지 않는다. 그리고 input/** 이 import 할 수 있는 유일한 ui 파일이다
//    (tools/check-arch.mjs 의 SAME_RANK_EXCEPTIONS).
//
// ⚠⚠ **값을 절대 바꾸지 마라.** 여기 있는 문자열은 index.html 의 CSS(7-1212)와 마크업(1214-1381)이
//     쓰는 것과 같은 문자열이고, CSS 는 이번 리팩터에서 한 줄도 바뀌지 않는다.
//     클래스명 하나만 달라져도 화면이 조용히 깨진다(에러가 나지 않는다).

// ─────────────────────────────────────────────────────────────────────────────
// CLS — 클래스명. 값은 CSS 셀렉터와 글자 단위로 같다.
// ─────────────────────────────────────────────────────────────────────────────

/** @type {Readonly<Record<string, string>>} */
export const CLS = Object.freeze({
  // ── 보드 골격 (buildBoardSkeleton 3295-3328) ──
  boardHeader: 'board-header',
  corner: 'corner',
  headerCells: 'header-cells',
  noteHeader: 'note-header',
  boardRow: 'board-row',
  rowLabel: 'row-label',
  track: 'track',
  trackSpacer: 'track-spacer',
  cellOverlay: 'cell-overlay',
  noteCell: 'note-cell',
  /** 비고 칸 안의 내용 감싸개(inline-block). 비고 열 폭을 이것의 offsetWidth 로 잰다(RM-42). */
  noteContent: 'note-content',

  // ── 배치 블록 (createPlacementEl 3420-3444) ──
  placement: 'placement',
  tooltip: 'tooltip',
  /** 왼쪽 가장자리 — 시작점 트리밍(RM-12). 2026-11-03 전에는 `move-handle`(끌면 옮기기)이었다 — 옮기기는 이제 몸통 끌기다. */
  trimHandle: 'trim-handle',
  label: 'label',
  resizeHandle: 'resize-handle',
  /** 고른 블록에만 뜨는 `✎`(2026-09-20). 누르면 동작 고르기 팝업이 열린다. */
  nameBtn: 'name-btn',

  // ── 배치 블록의 상태 클래스 ──
  isRoutine: 'is-routine',    // 3423 — 루틴 블록
  isPending: 'is-pending',    // 이름을 아직 안 붙인 블록(받아 적기, 2026-09-12). 점선 테두리에 `?`
  isSelected: 'is-selected',  // 3424 · 2463 · 4537 — 선택. ⚠ 메인 보드에만 붙는다
  isDragging: 'is-dragging',  // 3425 · 3746 · 3893
  isResizing: 'is-resizing',  // 3746 — is-dragging 과 **함께** 붙고 따로 떨어진다(3771)
  isPlaying: 'is-playing',    // 재생 위치가 지나가는 중인 블록. ⚠ ui/playhead 의 rAF 루프만 붙였다 뗀다(채널 B)

  // ── 트랙의 상태 클래스 ──
  dropHover: 'drop-hover',    // 2399 · 3864 · 3982
  drawHover: 'draw-hover',    // ⚠ CSS(384)에만 있고 JS 에서 붙이는 곳이 0곳이다 — 죽은 클래스

  // ── 보드 위 비영속 오버레이 (ui/overlays) ──
  previewBlock: 'preview-block',              // 3914 · 3810
  resizePreviewBlock: 'resize-preview-block', // 3810 — preview-block 과 **함께** 붙는다
  snapIndicator: 'snap-indicator',            // 3909
  marqueeRect: 'marquee-rect',                // RM-14 — 빈 칸 끌기의 점선 네모(행마다 한 조각, data-marquee="1")
  floatingTooltip: 'floating-tooltip',        // 2777 — ⚠ CSS 규칙이 없다(전부 인라인 스타일)
  resizeCountBadge: 'resize-count-badge',     // 2783
  ghostDrag: 'ghost-drag',                    // 3842 · 3938 — 터치 드래그 고스트
  moveChip: 'move-chip',                      // 3075 · 3938 — 고스트는 'ghost-drag move-chip'

  // ── 팔레트 (renderPalette 3055-3181) ──
  moveCard: 'move-card',
  paletteActive: 'palette-active',  // 3066 — 활성 동작 카드
  moveMeta: 'move-meta',
  moveName: 'move-name',
  moveActions: 'move-actions',
  categoryShell: 'category-shell',
  categorySelect: 'category-select',
  categoryDot: 'category-dot',
  starBtn: 'star-btn',
  iconBtn: 'icon-btn',
  editBtn: 'edit-btn',
  active: 'active',   // ★ 버튼과 정렬 버튼이 공유하는 활성 표시

  // ── 동작 컨텍스트 메뉴 (openMoveContextMenu 3247-3286) ──
  contextMenu: 'context-menu',
  contextMenuTitle: 'context-menu-title',

  // ── 빠른 배치 팝업 (quickPicker) ──
  quickPopup: 'quick-popup',
  quickPopupHeader: 'quick-popup-header',
  quickPopupTitle: 'quick-popup-title',
  quickPopupItem: 'quick-popup-item',
  quickPopupDivider: 'quick-popup-divider',
  kbActive: 'kb-active',              // 1878 · 2134 — 키보드 커서
  newAction: 'new-action',            // ⚠ CSS(947)에만 있고 JS 에서 붙이는 곳이 0곳이다 — 죽은 클래스
  quickBtnActive: 'quick-btn-active', // 1683 · 4842 — `빠른 배치` 토글 버튼

  // ── 루틴 ──
  routineCard: 'routine-card',
  routineChip: 'routine-chip',
  routineActions: 'routine-actions',
  routineNameText: 'routine-name-text',
  routineMetaText: 'routine-meta-text',
  isEditing: 'is-editing',                    // 4702 — 편집 중인 루틴 카드
  routineActionPopup: 'routine-action-popup', // 1728
  rapTitle: 'rap-title',                      // 1732
  rapCounts: 'rap-counts',                    // 2026-11-02 RM-16 — 「몇 번째 카운트에서」 단추 격자
  partPopup: 'part-popup',                    // 2026-11-03 RM-23 — 파트 만들기 · 고치기 팝업(ui/partView)
  partPopupRow: 'part-popup-row',
  partSwatch: 'part-swatch',
  partSwatchOn: 'is-on',
  routineEditorPanel: 'routine-editor-panel',
  reToolbar: 're-toolbar',
  reCloseBtn: 're-close-btn',

  // ── 저장 목록 ──
  savedList: 'saved-list',
  savedItem: 'saved-item',
  sortModeBtn: 'sort-mode-btn',
  sortDirBtn: 'sort-dir-btn',

  // ── 링크바 (renderLinksBar 5129-5215) ──
  linksBar: 'links-bar',
  linkRow: 'link-row',
  linkBadge: 'link-badge',
  linkTitleChip: 'link-title-chip',
  linkTitleFetching: 'link-title-fetching',
  linkOpenBtn: 'link-open-btn',
  linkDelBtn: 'link-del-btn',
  linkLabelInput: 'link-label-input',
  linkAddBtn: 'link-add-btn',
  linkResetBtn: 'link-reset-btn',
  ytUrlGroup: 'yt-url-group',
  badgeYt: 'yt',
  badgeClickup: 'clickup',
  badgeCustom: 'custom',

  // ── 셸/레이아웃 (마크업 1214-1381 · init 1545-1662) ──
  app: 'app',
  sidebar: 'sidebar',
  sidebarScroll: 'sidebar-scroll',
  panel: 'panel',
  panelHeader: 'panel-header',
  workspace: 'workspace',
  boardsContainer: 'boards-container',
  mainBoardArea: 'main-board-area',
  boardWrap: 'board-wrap',
  board: 'board',
  resizeDivider: 'resize-divider',
  scrollLocks: 'scroll-locks',
  scrollLockBtn: 'scroll-lock-btn',
  lockIcon: 'lock-icon',
  locked: 'locked',
  toolbar: 'toolbar',
  topActions: 'top-actions',
  sizePill: 'size-pill',
  sizePillLabel: 'size-pill-label',
  legend: 'legend',
  paletteList: 'palette-list',
  fileInput: 'file-input',

  // ── 영상 패널 · 재생 헤드 (2026-09 신설) ──
  // ⚠ 값은 index.html 의 새 CSS 블록과 글자 단위로 같다. 기존 값처럼 바꾸지 마라.
  videoPanel: 'video-panel',
  videoStatus: 'video-status',
  isCollapsed: 'is-collapsed',   // .video-panel.is-collapsed — 본문을 접는다(헤더만 남는다)
  isError: 'is-error',           // .video-status.is-error — 재생기 오류 문구
  playhead: 'playhead',          // 재생 헤드. z-index 6 = .snap-indicator 와 동급

  // ── `?` 정리함 (RM-24 · 2026-11-03) — ui/pendingTray 가 줄을 만든다. CSS 는 index.html 의 `.inline-prompt` 규칙 옆 ──
  pendingRow: 'pending-row',
  pendingRowPick: 'pending-row-pick',
  pendingRowSame: 'pending-row-same',
  pendingRowNote: 'pending-row-note',
  pendingRowName: 'pending-row-name',
  pendingRowCat: 'pending-row-cat',
  isCurrent: 'is-current',       // .pending-row.is-current — 지금 고른 줄(영상이 되풀이하는 블록)

  // ── 공통 유틸 클래스 (마크업과 JS 가 함께 쓴다) ──
  row: 'row', wrap: 'wrap', stack: 'stack', section: 'section', softCard: 'soft-card',
  compactGrid: 'compact-grid', ghost: 'ghost', accent: 'accent', danger: 'danger',
  primary: 'primary', special: 'special', warn: 'warn', muted: 'muted', helper: 'helper',
});

// ─────────────────────────────────────────────────────────────────────────────
// SEL — querySelector/closest 에 그대로 넘기는 셀렉터.
// 원본에 **복합 셀렉터**로 적혀 있던 것은 쪼개지 않고 문자열 그대로 옮겼다(순서 포함).
// ─────────────────────────────────────────────────────────────────────────────

/** @type {Readonly<Record<string, string|((groupId: string) => string)>>} */
export const SEL = Object.freeze({
  // ── 보드 히트테스트 ──
  rowLabel: '.row-label',          // 2026-11-02 RM-16 — 행 라벨 우클릭 · 길게 누르기의 과녁
  track: '.track',                 // closest 12곳(2395·2404·2412·2609·2619·2631·2647·2668·2688·2729·2744·3789 …)
  placement: '.placement',         // 1529 · 2439 · 2468 · 2533 · 2586 · 2591 · 3382
  trimHandle: '.trim-handle',      // RM-12 — 원본 2477 · 2490 · 2523 의 `.move-handle` 자리
  resizeHandle: '.resize-handle',  // 2498 · 2514
  nameBtn: '.name-btn',            // 2026-09-20 — 클릭·더블클릭·터치가 모두 이것을 먼저 비켜 간다
  /**
   * ⚠ 원본 2608·2621·2690·2727 이 한 덩어리로 쓰는 복합 셀렉터. **순서까지 그대로**다.
   * 그리기 시작 전에 "블록/핸들 위면 그만둔다"를 한 번에 판정한다.
   */
  placementOrHandles: '.placement, .resize-handle, .trim-handle',
  /** 블록 양쪽 가장자리 손잡이 둘(RM-12) — 클릭 · 영상 이동이 비켜 가는 과녁. */
  edgeHandles: '.trim-handle, .resize-handle',
  /** ⚠ 팔레트 카드의 dblclick/dragstart 가드(3068·3080). 카드 안의 폼 요소를 걸러낸다. */
  selectOrButton: 'select, button',

  // ── 보드 내부 조회 ──
  trackSpacer: '.track-spacer',    // 3376
  noteCell: '.note-cell',          // 3352
  tooltip: '.tooltip',             // 2798
  placementDragging: '.placement.is-dragging',   // 3897
  placementResizing: '.placement.is-resizing',   // 3771
  trackDropHover: '.track.drop-hover',           // 3928

  // ── 오버레이 정리용 속성 셀렉터. ⚠ 값 '1' 까지 포함한 문자열이다 ──
  previewNodes: '[data-preview="1"]',              // 3924
  marqueeNodes: '[data-marquee="1"]',              // RM-14
  resizePreviewNodes: '[data-resize-preview="1"]', // 3825

  // ── 문서 전역 ──
  floatingTooltip: '.floating-tooltip',  // 3348 — renderRows 말미의 강제 숨김
  contextMenu: '.context-menu',          // 2300 — 바깥 클릭 판정
  app: '.app',                           // 1600
  sidebar: '.sidebar',                   // 1601
  sidebarScroll: '.sidebar-scroll',      // 1546

  // ── 링크바 ──
  linkTitleChips: '.link-title-chip, .link-title-fetching', // 5134 — 복합, 순서 그대로
  linkOpenBtn: '.link-open-btn',                            // 5136 · 5157

  // ── 목록 행의 버튼 (innerHTML 로 만든 뒤 순서 구조분해) ──
  buttons: 'button',  // 4272 · 4294 · 4320

  /**
   * 한 그룹의 모든 배치 세그먼트. **CSS.escape 를 쓰는 쪽**(원본 3731 · 3745 · 3893).
   * @param {string} groupId
   * @returns {string}
   */
  placementsOfGroup(groupId) {
    return `.placement[data-group-id="${cssEscapeLocal(groupId)}"]`;
  },

  /**
   * 같은 것을 **CSS.escape 없이** 만드는 쪽(원본 2462 · 4536).
   * ⚠ 원본의 비대칭을 그대로 남긴다. 따옴표 안의 속성값이라 두 형태가 같은 노드에 매칭되지만,
   *   호출부가 어느 줄에서 왔는지 잃지 않도록 두 함수를 나눠 둔다.
   * @param {string} groupId
   * @returns {string}
   */
  placementsOfGroupRaw(groupId) {
    return `.placement[data-group-id="${groupId}"]`;
  },

  /**
   * `?` 정리함의 한 줄(RM-24). 줄은 그룹의 groupId 를 `data-group-id` 로 단다.
   * @param {string} groupId
   * @returns {string}
   */
  pendingRowOf(groupId) {
    return `.pending-row[data-group-id="${cssEscapeLocal(groupId)}"]`;
  },
  /** 정리함 줄의 이름 단추 — 이름 입력(askName)이 이 위에 뜬다. */
  pendingRowName: '.pending-row-name',
});

/**
 * SEL.placementsOfGroup 전용 CSS.escape. domContract 는 import 가 0개여야 하므로
 * ui/widgets.cssEscape 를 쓰지 않고 같은 내용을 여기 한 번 더 둔다.
 * @param {string} value
 * @returns {string}
 */
function cssEscapeLocal(value) {
  const text = String(value);
  return (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') ? CSS.escape(text) : text;
}

// ─────────────────────────────────────────────────────────────────────────────
// DATA — dataset 키(카멜)와 그에 대응하는 HTML 속성명(케밥).
// el.dataset[DATA.groupId] 와 `[${DATA.groupIdAttr}=…]` 는 같은 것을 가리킨다.
// ─────────────────────────────────────────────────────────────────────────────

/** @type {Readonly<Record<string, string>>} */
export const DATA = Object.freeze({
  // 트랙의 행 번호. ⚠ dataset 이라 **문자열**이다 — 읽는 쪽이 Number() 한다(2440 · 2620 …).
  row: 'row',
  rowAttr: 'data-row',

  // 배치 블록이 자기 그룹을 밝히는 키(3426). 컨트롤러가 closest 로 되읽는 유일한 식별자.
  groupId: 'groupId',
  groupIdAttr: 'data-group-id',

  // 배치 이름(3427). 플로팅 툴팁이 .tooltip 이 없을 때의 폴백으로 읽는다(2799).
  name: 'name',
  nameAttr: 'data-name',

  // 루틴 블록만 갖는 키(3428). 일반 동작 배치에는 **아예 없다**.
  routineId: 'routineId',
  routineIdAttr: 'data-routine-id',

  // 보드가 손가락 그리기를 받을 상태인가(RM-11). ui/boardView.syncTouchDraw 가 '1'|'0' 으로 쓰고,
  // CSS 가 `.board[data-touch-draw="1"] .track { touch-action: none }` 으로 트랙의 스크롤을 막는다.
  touchDraw: 'touchDraw',
  touchDrawAttr: 'data-touch-draw',

  // ── 프레이즈·코러스 표시(2026-09-13). ui/boardView.syncPhrasing 이 쓰고 CSS 가 읽는다.
  //    ⚠ 값은 보여 주기용이 아니라 **CSS 선택자용**이다 — 번호는 dataset, 색은 CSS 변수로 간다.
  phrase: 'phrase',
  phraseAttr: 'data-phrase',
  chorus: 'chorus',
  chorusAttr: 'data-chorus',
  phraseStart: 'phraseStart',
  phraseStartAttr: 'data-phrase-start',
  chorusStart: 'chorusStart',
  chorusStartAttr: 'data-chorus-start',
  /** 마디 이름 칸의 `코러스-프레이즈` 꼬리표. ::after 가 attr() 로 읽는다. */
  phraseTag: 'phraseTag',
  phraseTagAttr: 'data-phrase-tag',
  /** 1바(4카운트) 줄을 긋는 보드(2026-12-22, RM-85). 값은 「몇 번째 카운트 뒤」 — CSS 는 --halfBarAt 변수로 자리를 읽는다 */
  halfBar: 'halfBar',
  halfBarAttr: 'data-half-bar',

  // ── 파트(섹션) 표시(2026-11-03, RM-23). ui/boardView.syncParts 가 쓰고 CSS 가 읽는다 — 프레이즈와 같은 결.
  //    ⚠ 파트가 있는 마디에는 프레이즈 표시가 붙지 않는다(domain/parts.boardMarkOf — 파트가 이긴다).
  /** 행이 파트 안이다. 값은 파트 이름(툴팁 · 시험이 읽는다). 색은 CSS 변수 --partColor. */
  part: 'part',
  partAttr: 'data-part',
  /** 파트의 첫 마디 — 윗변을 굵게 칠한다 */
  partStart: 'partStart',
  partStartAttr: 'data-part-start',
  /** 마디 이름 칸의 파트 이름 꼬리표(첫 마디에만). ::after 가 attr() 로 읽는다 */
  partTag: 'partTag',
  partTagAttr: 'data-part-tag',
  /** 접힌 파트가 감춘 행 — CSS 가 display:none 으로 숨긴다(행을 지우지 않는다 — 자가치유 가드 · 행 번호가 그대로다) */
  partHidden: 'partHidden',
  partHiddenAttr: 'data-part-hidden',
  /** 접힌 파트의 첫 마디. 트랙에 한 줄 요약(data-part-summary)이 뜬다 */
  partFolded: 'partFolded',
  partFoldedAttr: 'data-part-folded',
  partSummary: 'partSummary',
  partSummaryAttr: 'data-part-summary',
  /** 범위 고르기 중인 마디 이름 칸(ui/partView 가 쓰고 지운다 — 팝업이 닫히면 없다) */
  partPick: 'partPick',
  partPickAttr: 'data-part-pick',

  // 겹침 행의 레이어 수(3379). CSS 가 [data-layers] 로 구분선을 그린다.
  // ⚠ 0 이 아니라 **키 자체를 delete** 해서 끈다(3380).
  layers: 'layers',
  layersAttr: 'data-layers',

  // 스크롤 잠금(1552-1572). CSS 가 [data-locked="1"] 로 반응한다. 값은 '0' | '1'.
  locked: 'locked',
  lockedAttr: 'data-locked',

  // 비영속 오버레이 표식. 값은 언제나 문자열 '1'(FLAG_ON).
  preview: 'preview',
  marquee: 'marquee',               // RM-14 — data-marquee
  previewAttr: 'data-preview',
  resizePreview: 'resizePreview',
  resizePreviewAttr: 'data-resize-preview',

  // .boards-container 가 켜고 끄는 두 표식(2026-09 신설). 값은 'on' | 'off'.
  //   [data-routine="on"] → 영상 패널을 숨긴다(루틴 편집기와 동시 개방 금지)
  //   [data-video="on"]   → 좁은 화면에서 보드 컨테이너를 세로로 세운다(영상이 위로 올라간다)
  // ⚠ 둘 다 ui/videoPanel.js 가 store 에서 재도출해 쓴다. 다른 곳에서 만지지 마라.
  routineOpen: 'routine',
  routineOpenAttr: 'data-routine',
  videoOpen: 'video',
  videoOpenAttr: 'data-video',
  /** 위 두 표식의 값. dataset 은 문자열이라 불리언을 쓸 수 없다(FLAG_ON 의 '1' 과는 다른 어휘다). */
  ON: 'on',
  OFF: 'off',

  // confirmOnce 의 2단계 확인 상태(1701). 값 '1', 끌 때는 delete.
  pendingConfirm: 'pendingConfirm',
  pendingConfirmAttr: 'data-pending-confirm',

  /** 위 표식 dataset 들의 "켜짐" 값. 원본이 전부 문자열 '1' 을 쓴다. */
  FLAG_ON: '1',
});
