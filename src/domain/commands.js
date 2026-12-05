// src/domain/commands.js — 명령 등록부 (순수 데이터, import 0개)
//
// 신설 파일이다(2026-10-01, RM-09). 그전에는 한 명령이 세 곳에 따로 적혀 있었다 — 단축키의 이름 · 설명 ·
// 기본 글쇠는 `domain/hotkeys.js` 의 표에, 글쇠를 어느 커맨드에 이을지는 `input/controls.js` 의
// `HOTKEY_COMMANDS` 에, 버튼의 글자는 `index.html` 에. 이름으로 잇는 배선이라 하나만 빠져도 그 글쇠는
// **말없이** 아무 일도 하지 않았다(2026-09-20~22 의 스페이스, 원칙 D-14).
//
// 이제 명령마다 **한 줄**이다 — id · 라벨 · 설명 · 기본 글쇠 · 버튼 글자 · 갈래. 단축키 표(`hotkeys.js` 의
// `HOTKEY_ACTIONS`)는 이 표에서 글쇠가 있는 줄만 골라 **파생**하고, 실행은 `app/main.js` 의 `COMMAND_RUNNERS`
// 가 같은 id 로 잇는다. 버튼은 마크업에 `data-command="<id>"` 를 달아 이 표를 가리킨다.
//
// ⚠ 실행 함수를 여기 넣지 않는다. 도메인은 유스케이스를 모른다 — 실행의 주인은 조립 층(app)이다.
// ⚠ `id` 는 **저장되는 이름**이다. 사용자가 바꾼 글쇠가 `{id: 글쇠[]}` 로 이 브라우저에 담긴다 —
//   id 를 바꾸면 옛 설정이 말없이 기본값으로 돌아간다. 바꿀 일이 생기면 옮김 규칙을 함께 둔다.
// ⚠ 줄의 **차례가 뜻을 갖는다.** 한 글쇠가 두 명령에 걸리면 앞의 줄이 이긴다(hotkeys.normalizeHotkeys).

/**
 * @typedef {Object} CommandDef
 * @property {string} id         저장 · 배선 · `data-command` 가 함께 쓰는 이름
 * @property {string} label      설정 · 일람 · 팔레트에 나가는 이름
 * @property {string} hint       무엇을 하는지 한 줄
 * @property {string[]} keys     기본 글쇠(여럿이면 전부 듣는다). 없으면 `[]` — 버튼 · 팔레트로만 부른다
 * @property {string[]} [alsoKeys] 화면에 적지 않고 함께 듣는 글쇠(관례가 둘인 조합). 고정 명령에만 쓴다
 * @property {boolean} fixed     글쇠를 바꿀 수 없는가
 * @property {boolean} whileTyping 글자를 치는 중(입력칸 · 글상자)에도 듣는가
 * @property {string} [button]   버튼에 쓰는 글자. 없으면 버튼이 없는 명령이다. **그림 글자(이모지 · 기호)로 시작하지 않는다** — 그림은 icon
 * @property {string} [icon]     버튼 글자 앞의 아이콘 — index.html 스프라이트의 이름(`#i-이름`, RM-18). 없으면 글자만
 * @property {string} [title]    버튼의 툴팁 몸말. 없으면 라벨. 지금 글쇠는 commandTitle 이 뒤에 붙인다
 */

// ── 언어 (2026-12-05, RM-78) ────────────────────────────────────────────────
// 명령의 글자 넷(label · hint · button · title)은 **게터**다 — 지금 고른 언어의 글자 표(`useCommandTexts`)에
// 그 id · 그 칸이 있으면 그것을, 없으면 이 파일의 한국어를 준다(빠진 칸은 한국어로 떨어진다).
// 게터로 둔 까닭: `HOTKEY_ACTIONS`(domain/hotkeys) 처럼 이 표에서 **모듈을 불러올 때** 걸러 둔 목록이 있어,
// 목록을 갈아 끼우면 그쪽이 옛 글자에 남는다. 같은 객체가 언어만 바꿔 답하면 걸러 둔 목록도 함께 바뀐다.
// ⚠ 한국어가 원본이다. 이 파일의 원문은 그대로 한국어로 두고(시험 · 원칙 검사기가 원문을 읽는다), 다른 언어는
//   domain/stringsEn 같은 표에서 덮는다. 언어를 고르는 것은 조립 층(app)이 부팅 때 한 번 — domain/language.
/** @type {Readonly<Record<string, Partial<Record<'label'|'hint'|'button'|'title', string>>>>|null} */
let commandTexts = null;
const TEXT_FIELDS = Object.freeze(['label', 'hint', 'button', 'title']);

/**
 * 명령 글자를 덮을 표를 고른다. `null` 이면 한국어(원본) 그대로.
 * @complexity time=O(1) space=O(1) cc=2
 * @param {Readonly<Record<string, object>>|null} table id → { label?, hint?, button?, title? }
 */
export function useCommandTexts(table) {
  commandTexts = table && typeof table === 'object' ? table : null;
}

/**
 * 덮지 않은 원본(한국어) 글자. 마크업에 남은 한국어 글자를 알아볼 때 쓴다(ui/markupLanguage).
 * @complexity time=O(1) space=O(1) cc=1
 * @param {string} id
 * @param {'label'|'hint'|'button'|'title'} field
 * @returns {string|undefined}
 */
export function commandBaseText(id, field) {
  return BASE_TEXTS.get(id)?.[field];
}

/** id → 원본 글자 넷. def 가 채운다. */
const BASE_TEXTS = new Map();

/**
 * @complexity time=O(1) space=O(1) cc=3
 * @param {CommandDef} c
 */
const def = (c) => {
  const base = {};
  for (const f of TEXT_FIELDS) if (c[f] !== undefined) base[f] = c[f];
  BASE_TEXTS.set(c.id, Object.freeze(base));
  const out = {
    ...c,
    keys: Object.freeze([...(c.keys || [])]),
    alsoKeys: Object.freeze([...(c.alsoKeys || [])]),
    whileTyping: !!c.whileTyping,
  };
  // 원본에 있는 칸만 게터로 — 원본에 없는 칸(버튼 없는 명령의 button)은 언어가 바뀌어도 생기지 않는다.
  for (const f of Object.keys(base)) {
    Object.defineProperty(out, f, {
      enumerable: true,
      get() { const t = commandTexts?.[c.id]?.[f]; return typeof t === 'string' && t ? t : base[f]; },
    });
  }
  return Object.freeze(out);
};

/**
 * 이 앱의 명령 전부.
 *
 * ⚠ `undo`·`redo` 는 고정이다. OS 관례(`Ctrl/Cmd+Z`)를 바꾸면 손이 먼저 틀리고, 되돌리기를
 *   잘못 눌러 잃는 것이 가장 비싸다.
 * ⚠ `stop` 도 고정이다. 이 앱에서 `Escape` 한 글쇠에 두 뜻이 걸려 있고(받는 중이면 받아 적기를 끝내고,
 *   아니면 고른 동작을 푼다) 브라우저·OS 가 먼저 가져가는 경우도 있다.
 * ⚠ 글자를 치는 중에도 듣는 것(`whileTyping`)은 `Escape` 와 화면을 여는 조합 글쇠뿐이다. 홑글쇠가 입력칸에서
 *   먹으면 동작 이름을 치는 동안 블록이 쌓인다. `undo` · `redo` 도 **입력칸에서는 듣지 않는다**(2026-10-01, RM-13) —
 *   그전에는 이름칸에서 Ctrl+Z 를 누르면 글자 대신 안무표가 되돌아갔다(docs/deviations.md 「입력창 안의
 *   Ctrl+Z 가 안무표를 되돌렸다」). 입력칸 안의 Ctrl+Z 는 브라우저의 글자 되돌리기다.
 * @type {readonly CommandDef[]}
 */
export const COMMANDS = Object.freeze([
  def({
    id: 'capture',
    label: '받아 적기 · 여기서 끊기',
    hint: '동작이 바뀌는 자리마다 한 번. 앞 구간이 놓이고 그 자리에서 다음이 열린다',
    keys: ['B', 'K'],
    fixed: false,
    button: '끊기',
    icon: 'mark',
    title: '처음 누른 자리가 안무표의 1카운트가 되고, 그 뒤로는 동작이 바뀌는 자리마다 한 번씩 누릅니다',
  }),
  def({
    id: 'skip',
    label: '건너뛰기',
    hint: '여기까지는 안무가 아니다(설명·쉬는 시간). 앞 구간을 놓지 않고 경계만 옮긴다',
    keys: ['N'],
    fixed: false,
    button: '건너뛰기',
    title: '여기까지는 안무가 아닙니다(설명·쉬는 시간). 앞 구간을 놓지 않고 경계만 옮깁니다',
  }),
  def({
    id: 'play',
    label: '재생 · 일시정지',
    hint: '영상 패널이 열려 있을 때 듣는다',
    keys: ['Space'],
    fixed: false,
    button: '재생',
    icon: 'play-pause',
  }),
  def({
    id: 'stop',
    label: '받아 적기 그만',
    hint: '열려 있던 마지막 구간은 버린다. 받는 중이 아니면 고른 동작을 푼다',
    keys: ['Escape'],
    fixed: true,
    whileTyping: true,
    button: '그만',
    icon: 'square',
    title: '받아 적기를 끝냅니다. 열려 있던 마지막 구간은 버립니다',
  }),
  def({
    id: 'undo',
    label: '되돌리기',
    hint: '방금 한 일을 하나 되돌린다. 글쇠는 OS 관례라 바꾸지 않는다',
    keys: ['Ctrl+Z', 'Cmd+Z'],
    fixed: true,
    button: '되돌리기',
  }),
  def({
    id: 'redo',
    label: '다시 하기',
    hint: '되돌린 것을 다시 한다. 글쇠는 OS 관례라 바꾸지 않는다',
    keys: ['Ctrl+Y', 'Cmd+Shift+Z'],
    // 예전 글쇠 처리는 Ctrl·Cmd 어느 쪽이든 `Y` 와 `Shift+Z` 를 모두 들었다 — 화면에는 관례 둘만 적는다.
    alsoKeys: ['Ctrl+Shift+Z', 'Cmd+Y'],
    fixed: true,
    button: '다시 하기',
  }),
  // ── 키보드 편집 (2026-10-01, RM-13) — 안무표에서 고른 블록에 먹는다 ──────────────
  // ⚠ 화살표 · Delete · Ctrl+C/V/A 는 고정이다. OS 와 다른 앱이 같은 뜻으로 쓰는 글쇠라 바꾸면 손이 먼저 틀리고,
  //   Delete · Backspace 는 사용자가 고를 수 없는 글쇠이기도 하다(hotkeys 의 RESERVED). 복제(Ctrl+D)만
  //   바꿀 수 있다 — 브라우저의 북마크 글쇠라 그쪽을 쓰는 사람이 있다.
  // ⚠ 글자를 치는 중에는 하나도 듣지 않는다(입력칸의 화살표 · Delete · Ctrl+C/V/A 는 글자 편집이다).
  // ⚠ 고른 블록이 없으면 실행기가 거짓을 돌려줘 기본 동작(스크롤 · 글자 복사)을 막지 않는다.
  def({
    id: 'nudgeLeft',
    label: '한 칸 앞으로',
    hint: '고른 블록을 한 카운트 앞으로 옮긴다. 행 처음이면 윗 행 끝으로 넘어간다',
    keys: ['ArrowLeft'],
    fixed: true,
  }),
  def({
    id: 'nudgeRight',
    label: '한 칸 뒤로',
    hint: '고른 블록을 한 카운트 뒤로 옮긴다. 표 끝에 닿으면 멈춘다 — 길이를 자르지 않는다',
    keys: ['ArrowRight'],
    fixed: true,
  }),
  def({
    id: 'nudgeUp',
    label: '윗 마디로',
    hint: '고른 블록을 같은 박자 자리의 윗 행으로 옮긴다',
    keys: ['ArrowUp'],
    fixed: true,
  }),
  def({
    id: 'nudgeDown',
    label: '아랫 마디로',
    hint: '고른 블록을 같은 박자 자리의 아랫 행으로 옮긴다',
    keys: ['ArrowDown'],
    fixed: true,
  }),
  def({
    id: 'nudgeBarLeft',
    label: '한 마디 앞으로',
    hint: '고른 블록을 8카운트 앞으로 옮긴다',
    keys: ['Shift+ArrowLeft'],
    fixed: true,
  }),
  def({
    id: 'nudgeBarRight',
    label: '한 마디 뒤로',
    hint: '고른 블록을 8카운트 뒤로 옮긴다',
    keys: ['Shift+ArrowRight'],
    fixed: true,
  }),
  def({
    id: 'deleteSelection',
    label: '고른 블록 지우기',
    hint: '지운 뒤 뜨는 알림의 되돌리기나 Ctrl+Z 로 살린다',
    // macOS 자판의 delete 글쇠는 브라우저에 `Backspace` 로 들어온다.
    keys: ['Delete', 'Backspace'],
    fixed: true,
    // 단추 글자는 이름 그대로 — 짧은 「지우기」는 동작 목록 메뉴(strings 의 move.menu.delete)가 이미 쓴다(RM-10 의 「글자는 한 곳」 시험)
    button: '고른 블록 지우기',
    title: '고른 블록을 모두 지웁니다. 지운 뒤 뜨는 알림의 되돌리기나 Ctrl+Z 로 살립니다',
  }),
  def({
    id: 'copySelection',
    label: '고른 블록 복사',
    hint: '이름 · 카테고리 · 길이와 서로의 간격을 담는다. 이 창 안에서만 붙는다',
    keys: ['Ctrl+C', 'Cmd+C'],
    fixed: true,
    button: '복사',
    title: '고른 블록을 담습니다 — 붙여넣기(Ctrl+V)로 다른 자리에 놓습니다',
  }),
  def({
    id: 'paste',
    label: '붙여넣기',
    hint: '고른 블록 바로 뒤에, 고른 것이 없으면 마지막으로 누른 빈 칸에 붙인다. 붙인 블록이 고른 것이 된다',
    keys: ['Ctrl+V', 'Cmd+V'],
    fixed: true,
  }),
  def({
    id: 'duplicate',
    label: '복제',
    hint: '고른 블록을 바로 뒤에 한 벌 더 놓는다. 담아 둔 복사본은 그대로다',
    keys: ['Ctrl+D', 'Cmd+D'],
    fixed: false,
    button: '복제',
    title: '고른 블록을 바로 뒤에 한 벌 더 놓습니다',
  }),
  // ── 선택 액션 바에만 단추가 있는 것(RM-14) — 글쇠는 없다. 팔레트(Ctrl+K)로도 부른다 ──────────
  def({
    id: 'practiceSelection',
    label: '고른 블록 반복',
    hint: '고른 블록이 덮는 구간을 반복 구간으로 잡고 그 처음부터 재생한다. 박자(BPM)와 영상 · 박자 시계가 있어야 한다',
    fixed: false,
    button: '고른 블록 반복',
    title: '안무표에서 고른 블록들이 덮는 구간을 반복합니다',
  }),
  def({
    id: 'routineFromSelection',
    label: '루틴으로 편성',
    hint: '고른 블록을 묶어 루틴 하나로 만들고 루틴 편집기에서 연다',
    fixed: false,
    button: '루틴으로 편성',
    title: '고른 블록을 묶어 루틴으로 만듭니다',
  }),
  def({
    id: 'selectAll',
    label: '모두 고르기',
    hint: '안무표의 블록을 모두 고른다',
    keys: ['Ctrl+A', 'Cmd+A'],
    fixed: true,
  }),
  // ── 블록 위 이름 입력(2026-11-02, RM-15) ──────────────────────────────────
  // ⚠ 고정이다 — Enter · F2 는 사용자가 고를 수 없는 글쇠(RESERVED)이고 파일 관리자 · 표의 「이름 바꾸기」 관례다.
  //   단축키에 걸리지 않은 **글자 한 자**를 쳐도 같은 명령이 열린다(input/controls 의 글자 갈래) — 그 글자가 첫 자로 들어간다.
  //   받아 적기 글쇠(B · K · N · Space)와 `?` 는 이 표에서 먼저 걸리므로 그대로 이긴다.
  // ⚠ 글자를 치는 중에는 듣지 않는다 — 이름칸의 Enter 는 그 칸의 확정이다. 고른 블록이 없으면 실행기가 거짓을 돌려줘
  //   Enter 의 기본 동작(단추 누름)을 막지 않는다.
  def({
    id: 'nameBlock',
    label: '이름 붙이기',
    hint: '고른 블록 위에 이름 입력을 연다. 글자를 바로 쳐도 열리고, Tab 으로 다음 ? 로 간다',
    keys: ['Enter', 'F2'],
    fixed: true,
  }),
  // ── 분할 (2026-11-02, RM-16) — 재생 헤드에 걸친 블록을 그 자리에서 나눈다 ───────────
  // ⚠ 홑글쇠라 글자를 치는 중에는 듣지 않는다. 박자가 없으면 아무것도 자르지 않고 알린다 — 블록 팝업의
  //   「여기서 자르기」가 「몇 번째 카운트에서」로 떨어지는 길이 그때의 길이다.
  def({
    id: 'splitAtPlayhead',
    label: '재생 헤드에서 자르기',
    hint: '재생 위치(초록 세로선)에 걸친 블록을 그 자리에서 앞뒤 둘로 나눈다. 층이 여럿이면 층마다',
    keys: ['S'],
    fixed: false,
  }),
  // ── 명령을 찾는 두 화면 — 둘 다 이 표를 읽기만 한다 ─────────────────────────
  // ⚠ 둘 다 바꿀 수 있다(설정 › 단축키). 일부 브라우저는 Ctrl+K 를 주소창 검색에 쓰고, `?` 는 자판에 따라
  //   손이 멀다 — 글쇠를 비우면 그 화면은 팔레트 · 버튼으로만 열린다(끄는 길이 곧 이것이다).
  def({
    id: 'palette',
    label: '명령 찾기',
    hint: '명령 이름을 몇 글자 쳐서 찾고 Enter 로 실행한다',
    keys: ['Ctrl+K', 'Cmd+K'],
    fixed: false,
    // 이름칸에 글을 치다가도 연다 — 조합 글쇠라 글자가 들어갈 일이 없다.
    whileTyping: true,
  }),
  def({
    id: 'shortcuts',
    label: '단축키 일람',
    hint: '지금 쓸 수 있는 단축키를 한 장으로 본다. 설정에서 바꾼 글쇠가 그대로 나온다',
    keys: ['?'],
    fixed: false,
  }),
  // ── 글쇠 없이 버튼 · 팔레트로 부르는 명령 ──────────────────────────────────
  // 같은 일의 입구가 여럿인 것들이다. 입구마다 글자 · 툴팁을 따로 적다가 서로 달라졌다
  // (`영상으로 채우기` 의 툴팁이 채우기 줄과 엄지 바에서 달랐다).
  def({
    id: 'videoPanel',
    label: '영상으로 채우기',
    hint: '영상 패널을 열고 닫는다',
    title: '영상을 보며 동작이 바뀌는 자리를 찍어 안무표를 채웁니다',
    button: '영상으로 채우기',
    icon: 'play',
    fixed: false,
  }),
  def({
    id: 'videoFile',
    label: '영상 파일 열기',
    hint: '내 컴퓨터의 영상 파일을 고른다',
    title: '내 컴퓨터의 영상 파일을 안무표 옆에 띄웁니다',
    button: '영상 파일 열기',
    icon: 'folder',
    fixed: false,
  }),
  def({
    id: 'quickPlace',
    label: '빠른 배치',
    hint: '격자를 눌러 고르며 놓는다. 다시 누르면 끈다',
    title: '격자를 눌러 고르며 놓습니다',
    button: '빠른 배치',
    icon: 'plus',
    fixed: false,
  }),
  def({
    id: 'saveProject',
    // 「프로젝트 저장」이었다(~2026-11-02, RM-10). 자동 담기(2026-09-22)가 들어온 뒤 이 단추의 실제 뜻은 파일로 받는 것이다 —
    // 안무표는 한 번 내보내거나 폴더에서 열면 그 파일에 저절로 담긴다. id 는 저장되는 글쇠 이름이라 그대로 둔다.
    label: '파일로 내보내기',
    hint: '지금 안무표를 이름칸의 이름으로 파일에 담아 내려받기 폴더(서버로 열었으면 보관 폴더에도)에 받는다',
    title: '지금 안무표를 이름칸의 이름으로 파일에 담아 내려받습니다. 서버로 열었다면 보관 폴더에도 쓰입니다',
    button: '파일로 내보내기',
    // 브라우저의 「페이지 저장」 대신 안무표를 저장한다(RM-13). 이름칸에서 이름을 고치다 바로 누르는 글쇠라
    // 글자를 치는 중에도 듣는다 — 조합 글쇠라 글자가 들어갈 일이 없다.
    keys: ['Ctrl+S', 'Cmd+S'],
    whileTyping: true,
    fixed: false,
  }),
  def({
    id: 'rename',
    label: '이름 바꾸기',
    hint: '파일 메뉴를 열고 이름칸에 커서를 둔다',
    title: '안무표 이름을 바꿉니다',
    fixed: false,
  }),
  // ── 내보내기 (2026-11-02, RM-21) — 파일 메뉴의 버튼 셋. 글쇠는 없다 ─────────────────
  def({
    id: 'copySheet',
    label: '텍스트 시트 복사',
    hint: '마디 하나를 한 줄로 적은 글(8x3 · 1 Swing Out · 5 Kick …)을 클립보드에 담는다. 메신저 · 메모장에 붙인다',
    title: '마디 하나를 한 줄로 적은 글을 클립보드에 담습니다 — 메신저 · 메모장에 바로 붙일 수 있습니다',
    button: '텍스트 시트 복사',
    icon: 'clipboard',
    fixed: false,
  }),
  def({
    id: 'downloadSheetHtml',
    label: '읽기 전용 HTML 내려받기',
    hint: '앱 없이 더블클릭으로 열리는 한 장짜리 HTML 파일로 받는다. 안무표 · 텍스트 시트 · 영상 마커가 들어 있다',
    title: '앱 없이 더블클릭으로 열리는 한 장짜리 HTML 파일로 받습니다',
    button: '읽기 전용 HTML',
    icon: 'download',
    fixed: false,
  }),
  def({
    id: 'printSheet',
    label: '인쇄 · PDF',
    hint: '편집 도구 · 동작 목록 · 영상을 빼고 안무표만 A4 에 맞춰 인쇄한다. 인쇄 창에서 PDF 로 저장할 수 있다',
    title: '안무표만 A4 에 맞춰 인쇄합니다. 인쇄 창에서 PDF 로 저장할 수 있습니다',
    button: '인쇄 · PDF',
    icon: 'printer',
    fixed: false,
  }),
  def({
    id: 'openSettings',
    label: '설정 열기',
    hint: '보관 위치 · 단축키 · 테마 · 모델 · 언어',
    fixed: false,
  }),
  def({
    id: 'openDocs',
    label: '문서 열기',
    hint: '튜토리얼 · 기능 설명서 · 이력을 앱 안에서 읽는다',
    fixed: false,
  }),
]);

/** id → 명령. 없는 id 는 `undefined`. */
const BY_ID = new Map(COMMANDS.map(c => [c.id, c]));

/**
 * @param {string} id
 * @returns {CommandDef|undefined}
 */
export function commandById(id) {
  return BY_ID.get(id);
}

/**
 * 버튼의 툴팁. 몸말(title, 없으면 라벨)에 지금 글쇠를 붙인다 — 글쇠가 없으면 몸말만.
 * ⚠ 글쇠를 마크업에 손으로 적지 않는다. `(단축키 K 또는 B)` 처럼 적어 두면 설정에서 글쇠를 바꾼 사람에게 거짓말이 된다.
 * @param {CommandDef} cmd
 * @param {string[]} [keys] 지금 글쇠(사용자가 바꾼 것). 없으면 기본 글쇠
 * @returns {string}
 */
export function commandTitle(cmd, keys) {
  if (!cmd) return '';
  const list = Array.isArray(keys) ? keys : cmd.keys;
  const body = cmd.title || cmd.label;
  return list.length ? `${body} (${list.join(' · ')})` : body;
}

/**
 * 실행 표가 등록부와 어긋난 자리. 조립 층이 부팅 때 한 번 부른다(원칙 D-14).
 * @param {Record<string, unknown>} runners id → 실행 함수
 * @returns {{ missing: string[], unknown: string[] }} 등록부에 있는데 실행이 없는 id · 실행만 있고 등록부에 없는 id
 */
export function runnerGaps(runners) {
  const src = runners && typeof runners === 'object' ? runners : {};
  return {
    missing: COMMANDS.filter(c => typeof src[c.id] !== 'function').map(c => c.id),
    unknown: Object.keys(src).filter(id => !BY_ID.has(id)),
  };
}
