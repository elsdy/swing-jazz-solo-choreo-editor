// src/domain/language.js — 화면 언어 고르기 (도메인, 브라우저 전역 0)
//
// 신설 파일이다(2026-12-05, RM-78). 화면 글자의 주인은 둘이다 — 명령은 domain/commands, 그 밖은 domain/strings.
// 둘 다 한국어가 원본이고, 다른 언어는 같은 키에 글자만 덮는다(domain/stringsEn). 이 파일은 어느 언어로 덮을지
// 고르고(applyLanguage), 덮지 못한 키가 몇 개인지 센다(missingTexts).
//
// ⚠ 기본은 한국어다. 처음 여는 사람의 화면을 브라우저 언어(navigator.language)로 바꾸지 않는다 — 지금 쓰는 사람의
//   화면이 말없이 바뀌지 않게. 영어는 ⚙ 설정 → 언어에서 사람이 고른다.
// ⚠ 고르는 것은 조립 층(app/main)이 **어떤 뷰도 그리기 전에** 한 번. 바꾸면 새로고침으로 적용한다 —
//   이미 그린 화면과 마크업에 남은 글자를 하나하나 다시 그리지 않으려고.
// ⚠ 저장(이 브라우저의 취향)은 어댑터(localStore.loadLanguage · saveLanguage)가 하고, 여기는 값을 다듬기만 한다.

import { LABELS, useLabels } from './strings.js';
import { COMMANDS, commandBaseText, useCommandTexts } from './commands.js';
import { LABELS_EN, COMMANDS_EN } from './stringsEn.js';

export const DEFAULT_LANGUAGE = 'ko';

/** 고를 수 있는 언어. 이름은 그 말 그대로 적는다 — 어느 언어 화면에서든 자기 말을 찾을 수 있게. */
export const LANGUAGES = Object.freeze([
  Object.freeze({ id: 'ko', name: '한국어', htmlLang: 'ko' }),
  Object.freeze({ id: 'en', name: 'English', htmlLang: 'en' }),
]);

/** 언어 id → 덮는 표. 한국어는 덮지 않는다(원본). */
const TABLES = Object.freeze({
  ko: Object.freeze({ labels: null, commands: null }),
  en: Object.freeze({ labels: LABELS_EN, commands: COMMANDS_EN }),
});

/**
 * 손상된 값 · 모르는 언어는 기본(한국어)으로.
 * @complexity time=O(1) space=O(1) cc=2
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeLanguage(value) {
  return typeof value === 'string' && Object.hasOwn(TABLES, value) ? value : DEFAULT_LANGUAGE;
}

/**
 * 고른 언어로 글자 표를 덮는다. 다듬은 언어 id 를 돌려준다.
 * @complexity time=O(1) space=O(1) cc=1
 * @param {unknown} value
 * @returns {string}
 */
export function applyLanguage(value) {
  const lang = normalizeLanguage(value);
  useLabels(TABLES[lang].labels);
  useCommandTexts(TABLES[lang].commands);
  return lang;
}

/**
 * @complexity time=O(1) space=O(1) cc=2
 * @param {unknown} value
 * @returns {{id:string, name:string, htmlLang:string}}
 */
export function languageInfo(value) {
  const lang = normalizeLanguage(value);
  return LANGUAGES.find(l => l.id === lang) || LANGUAGES[0];
}

/**
 * 그 언어의 표가 덮지 못한 자리 — 한국어로 떨어지는 키 · 명령 칸. 한국어는 늘 빈 목록이다.
 * @complexity time=O(n) space=O(n) cc=7
 * @param {string} value
 * @returns {{ labels: string[], commands: string[], total: number }} commands 는 `id.칸` 꼴, total 은 덮을 자리 전체 수
 */
export function missingTexts(value) {
  const lang = normalizeLanguage(value);
  const table = TABLES[lang];
  const labelKeys = Object.keys(LABELS);
  const cmdSlots = [];
  for (const c of COMMANDS) {
    for (const f of ['label', 'hint', 'button', 'title']) if (commandBaseText(c.id, f) !== undefined) cmdSlots.push([c.id, f]);
  }
  const total = labelKeys.length + cmdSlots.length;
  if (!table.labels) return { labels: [], commands: [], total };
  const has = (v) => typeof v === 'string' && v.length > 0;
  return {
    labels: labelKeys.filter(k => !has(table.labels[k])),
    commands: cmdSlots.filter(([id, f]) => !has(table.commands?.[id]?.[f])).map(([id, f]) => `${id}.${f}`),
    total,
  };
}
