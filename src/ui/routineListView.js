// src/ui/routineListView.js — 사이드바의 루틴 카드 목록 (ui 계층)
//
// 원본 index.html 의 renderRoutineList(4691-4771)과 그 안의 buildCard, routineListEl(1460)을 옮겼다.
//
// ⚠ 뷰는 상태를 읽고 DOM 을 만들 뿐 커맨드를 직접 부르지 않는다 — 전부 주입받은 commands 를 거친다.
// ⚠ dragstart 에서 `mainCtx.drag = {...}` 를 직접 쓰던 4707-4708 은 ui → input 교차 import 가 되므로
//   주입받은 dragSession 에 넘긴다. dataTransfer 조작 순서(drag 대입 → effectAllowed → setData)는 원문 그대로다.
//   ⚠ 루틴 드래그를 받는 보드는 **메인뿐**이다(원본은 mainCtx.drag 에만 넣는다) —
//     input/dragSession 의 boards 표도 같은 값(['main'])을 적고 있다.
// ⚠ dragend(4712)의 화면 정리(clearTrackHighlights + clearPreview)는 dragSession 의 일이 아니다.
//   ui/overlays 가 하는 일이므로 app/main 이 onDragEnd 로 감싸 넘긴다.

import { iconLabel, iconOnly } from './icon.js';
import { CLS } from './domContract.js';
import { askText } from './inlinePrompt.js';
import { DEFAULT_ROUTINE_COLOR } from '../domain/categories.js';
import { ROUTINE_COLORS } from '../domain/routines.js';
import { fill, str } from '../domain/strings.js';
import { positionPopup } from './popup.js';
import { escapeHtml, confirmOnce, makeInlineStarBtn } from './widgets.js';

// 루틴 칩의 기본색은 domain/categories 가 갖는다 — 안무표 블록과 같은 값을 써야
// 목록 칩과 블록 색이 갈리지 않는다(원본 4715 는 여기에 리터럴을 또 뒀다).

/** 즐겨찾기 머리글의 인라인 스타일. 원본 4756. */
const FAV_HEADER_STYLE = 'font-size:var(--fs-1);font-weight:800;color:var(--now);padding:4px 2px 2px;letter-spacing:0.04em;';
/** 즐겨찾기와 나머지 사이의 구분선. 원본 4763. */
const DIVIDER_STYLE = 'height:1px;background:var(--line);margin:6px 0 4px;';
/** 루틴이 하나도 없을 때의 안내. 원본 4694 — 문구·인라인 스타일까지 원문 그대로. */

/**
 * @typedef {object} RoutineListDeps
 * @property {any} store createStore 인스턴스(읽기 전용으로 쓴다). routines · favorites.routineIds ·
 *   session.editingRoutineId 세 곳을 읽는다.
 * @property {{
 *   toggleFavorite: (routineId: string) => any,
 *   renameRoutine: (routineId: string, next: string|null) => any,
 *   openRoutineEditor: (routineId: string) => any,
 *   deleteRoutine: (routineId: string) => any,
 *   setRoutineColor: (routineId: string, color: string) => any
 * }} commands app/main 이 routineCommands 를 묶어 넘긴다.
 * @property {(dirty: any) => void} render presenter 의 apply
 * @property {{ begin: (kind: string, payload?: object, options?: { boards?: string[] }) => any, end: () => void }} dragSession
 *   input/dragSession 인스턴스(앱 전체에 하나). 원본 4708 의 `mainCtx.drag = {type:'routine', routineId}` 자리다.
 * @property {() => void} [onDragEnd] 원본 4712 의 나머지 두 줄
 *   `clearTrackHighlights(mainCtx); clearPreview(mainCtx);`. ui/overlays 로 만들어 app/main 이 넘긴다.
 * @property {HTMLElement} [root] 목록을 담을 요소. 기본값은 #routineList(원본 1460)
 */

/**
 * 루틴 카드 목록 뷰를 만든다.
 *
 * @param {RoutineListDeps} deps
 * @returns {{ render(): void, closeColorPicker(): void }}
 */
export function createRoutineListView(deps) {
  const {
    store,
    commands,
    render,
    dragSession,
    onDragEnd = () => {},
    root = document.getElementById('routineList')
  } = deps;

  // ── 루틴 색 견본판(RM-34) ──
  // 칩을 누르면 여덟 색 견본이 칩 옆에 뜬다. 고르면 setRoutineColor 를 부르고 닫는다.
  // ⚠ ui/popup.js 의 bindOutsideClose 를 쓰지 않는다 — 그 함수는 자기가 닫았을 때만 리스너를 떼는 원본의 누수를
  //   일부러 보존한 것이다. 여기서는 닫을 때마다 떼고(phrasingView 와 같은 방식), 여는 칩은 「안쪽」으로 친다 —
  //   그러지 않으면 pointerdown 이 먼저 닫고 click 이 다시 열어 칩으로는 닫을 수 없다.
  /** @type {HTMLElement|null} */
  let colorPopup = null;
  /** @type {HTMLElement|null} */
  let colorAnchor = null;
  function onOutsideDown(e) {
    if (!colorPopup) return;
    if (colorPopup.contains(e.target) || (colorAnchor && colorAnchor.contains(e.target))) return;
    closeColorPicker();
  }
  function onKey(e) {
    if (e.key === 'Escape' && colorPopup) { e.stopPropagation(); closeColorPicker(); }
  }
  function closeColorPicker() {
    if (!colorPopup) return;
    colorPopup.remove();
    colorPopup = null;
    colorAnchor = null;
    document.removeEventListener('pointerdown', onOutsideDown);
    document.removeEventListener('keydown', onKey, true);
  }
  /**
   * @param {any} routine
   * @param {HTMLElement} chip
   */
  function openColorPicker(routine, chip) {
    const reopenSame = colorPopup && colorAnchor === chip;
    closeColorPicker();
    if (reopenSame) return;                                         // 같은 칩을 다시 누르면 닫기만 한다

    const popup = document.createElement('div');
    popup.className = `${CLS.routineActionPopup} routine-color-popup`;
    popup.setAttribute('role', 'dialog');
    popup.setAttribute('aria-label', str('routine.color.popup.aria'));
    const title = document.createElement('div');
    title.className = CLS.rapTitle;
    title.textContent = fill('routine.color.popup.title', { name: routine.name });
    popup.appendChild(title);

    const grid = document.createElement('div');
    grid.className = 'rcp-swatches';
    const current = String(routine.color || DEFAULT_ROUTINE_COLOR).toLowerCase();
    ROUTINE_COLORS.forEach((color, i) => {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.style.background = color;
      sw.title = fill('routine.swatch.title', { n: i + 1 });
      sw.setAttribute('aria-label', fill('routine.color.popup.swatch', { n: i + 1 }));
      const isCurrent = color.toLowerCase() === current;
      sw.setAttribute('aria-pressed', String(isCurrent));
      if (isCurrent) sw.classList.add('is-current');
      sw.addEventListener('click', () => {
        closeColorPicker();
        render(commands.setRoutineColor(routine.id, color));
      });
      grid.appendChild(sw);
    });
    popup.appendChild(grid);

    document.body.appendChild(popup);
    colorPopup = popup;
    colorAnchor = chip;
    const rect = chip.getBoundingClientRect();
    positionPopup(popup, rect.right, rect.top);
    // 지금 처리 중인 클릭이 곧바로 자기를 닫지 않도록 다음 틱에 붙인다(popup.js 와 같은 이유).
    setTimeout(() => { if (colorPopup === popup) document.addEventListener('pointerdown', onOutsideDown); }, 0);
    document.addEventListener('keydown', onKey, true);
    const first = popup.querySelector('button.is-current') || popup.querySelector('button');
    if (first) first.focus();
  }

  /**
   * 카드 하나(원본 4700-4751). 만드는 순서·붙이는 순서가 전부 원문 그대로다.
   * @param {any} routine
   * @returns {HTMLElement}
   */
  // @complexity time=O(1) space=O(1) cc=3
  function buildCard(routine) {
    const card = document.createElement('div');
    // 4702 — 편집 중인 루틴만 .is-editing
    card.className = CLS.routineCard + (store.session.editingRoutineId === routine.id ? ' ' + CLS.isEditing : '');
    card.draggable = true;                                          // 4703
    card.dataset.routineId = routine.id;                            // 4704

    // 드래그 → 메인 보드에 루틴 배치 (4707-4712)
    card.addEventListener('dragstart', (e) => {
      // 4708 — `mainCtx.drag = { type:'routine', routineId }`. 메인 보드만 받는다.
      dragSession.begin('routine', { routineId: routine.id }, { boards: ['main'] });
      e.dataTransfer.effectAllowed = 'copy';                        // 4709
      e.dataTransfer.setData('text/plain', routine.id);             // 4710
    });
    card.addEventListener('dragend', () => {                        // 4712
      dragSession.end();          // mainCtx.drag = null
      onDragEnd();                // clearTrackHighlights(mainCtx) + clearPreview(mainCtx)
    });

    const chip = document.createElement('div');
    chip.className = CLS.routineChip;                               // 4715
    chip.style.background = routine.color || DEFAULT_ROUTINE_COLOR; // 4716
    // RM-34 — 칩을 누르면 색 견본판. 칩 영역에만 둔다(이름의 두 번 누르기 · 카드 끌기와 겹치지 않게).
    chip.setAttribute('role', 'button');
    chip.tabIndex = 0;
    chip.title = str('routine.color.title');
    chip.setAttribute('aria-label', str('routine.color.title'));
    chip.draggable = false;
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      openColorPicker(routine, chip);
    });
    chip.addEventListener('dblclick', (e) => e.stopPropagation());
    chip.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openColorPicker(routine, chip);
      }
    });

    const info = document.createElement('div');
    // 4719 — innerHTML 이라 이름은 escapeHtml 을 거친다. `박자 × `의 곱셈기호(×)는 원문 그대로.
    info.innerHTML = `<div class="${CLS.routineNameText}">${escapeHtml(routine.name)}</div><div class="${CLS.routineMetaText}">${escapeHtml(fill('routine.size', { cols: routine.cols, rows: routine.rows }))}</div>`;
    info.style.minWidth = '0';                                      // 4720
    info.addEventListener('dblclick', (e) => {                      // 4721 — 이름은 그 카드 위에서 적는다(RM-04)
      askText({ anchor: info, at: { x: e.clientX, y: e.clientY }, title: str('routine.name.title'), value: routine.name })
        .then((next) => render(commands.renameRoutine(routine.id, next)));
    });

    const actions = document.createElement('div');
    actions.className = CLS.routineActions;                         // 4724

    // 4726-4731 — 루틴 카드 판 ★ 버튼: title '즐겨찾기' / stopPropagation true / 클래스 토글 **없음**
    // (toggleFavorite 이 돌려주는 Dirty.routineList 로 목록이 다시 그려지며 별이 켜진다)
    const starBtn = makeInlineStarBtn(
      () => store.favorites.routineIds.has(routine.id),
      () => { render(commands.toggleFavorite(routine.id)); },
      { title: str('routine.favorite.title'), stopPropagation: true, toggleClass: false }
    );

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = CLS.editBtn;                                // 4735
    iconOnly(editBtn, 'pencil', str('routine.edit.title'));         // 4736 — 「✏」 글자였다(~2026-11-03, RM-18). 이름은 문자열 표(RM-10)
    editBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      render(commands.openRoutineEditor(routine.id));               // 4738
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = CLS.iconBtn;                                 // 4742
    iconOnly(delBtn, 'x', str('routine.delete.title'));             // 4743 · 4744 — 이름은 문자열 표(RM-10), 그림은 스프라이트(RM-18)
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      // 4747 — 2초 안에 두 번 눌러야 지워진다. 되돌릴 것은 아이콘(confirmOnce 가 안의 노드를 그대로 되돌린다).
      confirmOnce(delBtn, str('routine.delete.title'), () => { render(commands.deleteRoutine(routine.id)); });
    });

    actions.append(starBtn, editBtn, delBtn);                       // 4749
    card.append(chip, info, actions);                               // 4750
    return card;
  }

  /** 목록 전체를 다시 그린다(원본 renderRoutineList 4691-4770). */
  // @complexity time=O(n)? space=O(n)? cc=4
  function renderList() {
    closeColorPicker();     // 칩이 새로 그려지면 견본판이 옛 칩에 매달린 채 남지 않게(RM-34)
    root.innerHTML = '';                                            // 4692
    const routines = store.routines;
    if (!routines.length) {                                         // 4693
      root.innerHTML = `<div class="helper" style="padding:4px 2px;">${escapeHtml(str('routine.list.empty'))}</div>`;                                  // 4694
      return;
    }
    const favIds = store.favorites.routineIds;
    const favs = routines.filter(r => favIds.has(r.id));            // 4697
    const others = routines.filter(r => !favIds.has(r.id));         // 4698

    if (favs.length) {                                              // 4753
      const favHeader = document.createElement('div');
      favHeader.style.cssText = FAV_HEADER_STYLE;                   // 4755
      iconLabel(favHeader, 'star', str('routine.favorite.title'));                     // 4756 — 「★ 즐겨찾기」였다(RM-18)
      root.appendChild(favHeader);
      favs.forEach(r => root.appendChild(buildCard(r)));            // 4758
      if (others.length) {                                          // 4759
        const div = document.createElement('div');
        div.style.cssText = DIVIDER_STYLE;                          // 4761
        root.appendChild(div);
      }
    }
    others.forEach(r => root.appendChild(buildCard(r)));            // 4766
  }

  return { render: renderList, closeColorPicker };
}
