// src/ui/onceHint.js — 「처음 한 번」 안내 (ui 계층, RM-19)
//
// 늘 떠 있던 안내 문장을 걷으면서(ui/guideLines.js) 그 설명이 사라지지 않게 두는 자리다 — 그 단계를 **처음
// 쓸 때 한 번만** 말풍선으로 뜨고, 본 기록은 이 브라우저에만 남는다(안무표 파일에는 넣지 않는다 — 안무가
// 아니라 이 브라우저의 취향이다. 단축키 · 테마와 같은 규약). `설정` 의 `처음 한 번 안내 다시 보기` 가
// 기록을 비워 되살린다. RM-26(첫 실행 코치마크)이 이 틀 위에 얹는다.
//
// ⚠ 두 조각으로 나뉜다 — 「본 적 있는가」를 가르는 createOnceHints 는 DOM 을 모르고(시험이 가짜 kv 로 잰다),
//   말풍선을 그리는 createHintBubble 만 문서를 만진다. 조립부가 둘을 잇는다.
// ⚠ 문장의 주인은 아래 ONCE_HINTS 표 하나다. 기능 설명서 · 튜토리얼이 이 문장을 인용하면
//   tools/check-docs 가 여기서 찾는다(src/ 의 문자열 리터럴을 긁는다).

import { str } from '../domain/strings.js';

/**
 * 단계(열쇠)마다 처음 한 번 뜨는 안내 문장. 걷어 낸 `.helper` 열넷의 설명이 여기로 왔다.
 * 열쇠는 화면의 자리다 — step1~step3 은 영상 패널의 차례 ①②③, step4~step6 은 도구 탭(구간 잡고 잘라내기 · 마커 · 자세 분석 — RM-20 이 열쇠를 그대로 두었다), practice 는 연습 조작 줄,
 * routine · category · file 은 사이드바 서랍.
 * @type {Readonly<Record<string, string>>}
 */
export const ONCE_HINTS = Object.freeze({
  // 글자는 읽을 때 표에서 꺼낸다 — 모듈을 불러올 때 읽으면 부팅의 언어 고르기보다 앞서 한국어로 굳는다(RM-84).
  get step1() { return str('hint.once.step1'); },
  get step2() { return str('hint.once.step2'); },
  get step3() { return str('hint.once.step3'); },
  // 찍는 법 첫 문장은 문자열 표(RM-10)의 것 — 단추 글자를 표가 인용하므로 개명을 따라간다.
  get step4() { return str('video.inout.empty') + str('hint.once.step4.rest'); },
  get step5() { return str('hint.once.step5'); },
  get step6() { return str('hint.once.step6'); },
  get practice() { return str('hint.once.practice'); },
  get routine() { return str('hint.once.routine'); },
  get category() { return str('hint.once.category'); },
  get file() { return str('hint.once.file'); }
});

/**
 * 「본 적 있는가」의 주인. 본 열쇠의 목록을 kv(load/save)에 두고, present 로 말풍선을 띄운다.
 * @param {{
 *   load: () => string[],
 *   save: (seen: string[]) => void,
 *   present?: (key: string, text: string) => void,
 *   hints?: Readonly<Record<string, string>>
 * }} deps
 *   load/save: 어댑터(localStore 의 loadOnceHints · saveOnceHints). 시험은 가짜 kv 를 준다.
 *   present: 말풍선을 그리는 쪽(createHintBubble().show). 없으면 기록만 한다.
 * @returns {{ show(key: string): boolean, seen(key: string): boolean, reset(): void, seenKeys(): string[] }}
 */
// @complexity time=O(k) space=O(k) cc=6
export function createOnceHints(deps) {
  const { load, save, present = () => {}, hints = ONCE_HINTS } = deps;
  const seenSet = new Set(Array.isArray(load()) ? load() : []);

  /** 이 열쇠의 안내를 본 적 있는가. 모르는 열쇠는 「본 것」으로 친다 — 뜰 문장이 없다. */
  function seen(key) {
    return !(key in hints) || seenSet.has(key);
  }

  /**
   * 처음이면 띄우고 기록한다. 두 번째부터는 아무 일도 없다.
   * @returns {boolean} 띄웠는가
   */
  function show(key) {
    if (seen(key)) return false;
    seenSet.add(key);
    save([...seenSet]);
    present(key, hints[key]);
    return true;
  }

  /** 본 기록을 비운다 — `처음 한 번 안내 다시 보기`. 다음에 그 단계를 열면 다시 뜬다. */
  function reset() {
    seenSet.clear();
    save([]);
  }

  return { show, seen, reset, seenKeys: () => [...seenSet] };
}

/**
 * 말풍선 하나. 앵커(단계의 머리) 바로 아래에 끼워 넣고, `알겠어요` 나 바깥 누름으로 닫는다. 한 번에 하나만 떠 있다.
 * ⚠ 앵커가 `<details>` 면 `<summary>` 다음 자리에 끼운다 — 접힌 단계의 몸통 안에 두면 보이지 않는다.
 * @param {{ doc?: Document, resolveAnchor: (key: string) => Element|null }} deps
 * @returns {{ show(key: string, text: string): void, close(): void }}
 */
// @complexity time=O(1) space=O(1) cc=9
export function createHintBubble(deps) {
  const doc = deps.doc || document;
  const { resolveAnchor } = deps;
  /** @type {HTMLElement|null} */
  let bubble = null;

  function close() {
    if (bubble) bubble.remove();
    bubble = null;
  }

  function show(key, text) {
    close();
    const anchor = resolveAnchor(key);
    if (!anchor || !text) return;
    bubble = doc.createElement('div');
    bubble.className = 'once-hint';
    bubble.dataset.hint = key;
    bubble.setAttribute('role', 'note');
    const body = doc.createElement('span');
    body.className = 'once-hint-text';
    body.textContent = text;
    const ok = doc.createElement('button');
    ok.type = 'button';
    ok.className = 'once-hint-ok';
    ok.textContent = str('hint.once.ok');
    ok.onclick = close;
    bubble.append(body, ok);
    const summary = anchor.tagName === 'DETAILS' ? anchor.querySelector(':scope > summary') : null;
    if (summary) summary.insertAdjacentElement('afterend', bubble);
    else anchor.insertAdjacentElement('afterbegin', bubble);
  }

  return { show, close };
}
