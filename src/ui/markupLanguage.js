// src/ui/markupLanguage.js — 마크업에 한국어로 남은 표의 글자를 고른 언어로 바꿔 적는다 (ui 계층)
//
// 신설 파일이다(2026-12-05, RM-78). index.html 의 정적 단추는 처음 그릴 때 빈 단추가 뜨지 않게 한국어 글자를
// 마크업에 그대로 들고 있다(`data-label` · `data-title` · `data-command`, RM-09 · RM-10). 영어를 고른 사람에게는
// 부팅 때 한 번 그 글자를 표의 글자로 갈아 적는다. 한국어면 아무것도 하지 않는다 — 마크업이 이미 맞다.
//
// ⚠ **마크업의 글자가 한국어 원본과 같을 때만** 바꾼다. 상태에 따라 뷰가 글자를 바꿔 적는 단추(이름칸의 안무표 이름,
//   `다른 파일 열기`)는 원본과 다르므로 건드리지 않는다 — 그 글자의 주인은 그 뷰다.
// ⚠ 툴팁(`data-command` 의 title)은 여기서 쓰지 않는다 — ui/commandButtons 의 syncCommandTitles 가 이미 표에서 단다.

import { LABELS, str } from '../domain/strings.js';
import { commandBaseText, commandById } from '../domain/commands.js';

/**
 * 요소의 글자 칸 — 아이콘 뒤 `span.lbl` 이 있으면 그것, 자식 요소가 없으면 요소 자신, 아니면 없음.
 * @complexity time=O(1) space=O(1) cc=3
 * @param {Element} el
 * @returns {Element|null}
 */
function textSlot(el) {
  const lbl = el.querySelector(':scope > .lbl');
  if (lbl) return lbl;
  return el.children.length === 0 ? el : null;
}

/**
 * 마크업의 표 글자를 고른 언어로. `<html lang>` 도 맞춘다.
 * @complexity time=O(n) space=O(1) cc=12
 * @param {Document} doc
 * @param {{ id: string, htmlLang: string }} language domain/language 의 languageInfo
 * @returns {number} 바꿔 적은 자리 수
 */
export function applyMarkupLanguage(doc, language) {
  if (!doc || !language) return 0;
  if (doc.documentElement) doc.documentElement.lang = language.htmlLang || language.id;
  if (language.id === 'ko') return 0;
  let n = 0;
  for (const el of doc.querySelectorAll('[data-label]')) {
    const key = el.dataset.label;
    const slot = key in LABELS ? textSlot(el) : null;
    if (slot && slot.textContent.trim() === LABELS[key]) { slot.textContent = str(key); n += 1; }
  }
  for (const el of doc.querySelectorAll('[data-title]')) {
    const key = el.dataset.title;
    if (key in LABELS && el.title === LABELS[key]) { el.title = str(key); n += 1; }
  }
  for (const el of doc.querySelectorAll('[data-command]')) {
    const id = el.dataset.command;
    const base = commandBaseText(id, 'button');
    const slot = base ? textSlot(el) : null;
    if (slot && slot.textContent.trim() === base) { slot.textContent = commandById(id).button; n += 1; }
  }
  return n;
}
