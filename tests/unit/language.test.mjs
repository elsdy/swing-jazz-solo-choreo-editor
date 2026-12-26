// tests/unit/language.test.mjs — 영어 화면 (RM-78)
//
// 한국어 표(domain/strings · commands)가 원본이고 영어 표(domain/stringsEn)는 같은 키에 글자만 덮는다.
// 여기서는 ① 기본이 한국어인지 ② 영어를 고르면 표 · 명령 · 걸러 둔 단축키 목록이 함께 바뀌는지 ③ 빠진 키는 한국어로
// 떨어지는지 ④ 영어 표가 키를 새로 만들거나 구멍을 바꾸지 않는지 ⑤ 빠진 키가 몇 개인지 ⑥ 마크업 갈아 적기를 본다.
// ⚠ 이 파일은 언어 상태(모듈 안의 덮는 표)를 바꾼다 — 시험마다 끝에서 한국어로 되돌린다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { LABELS, fill, str, useLabels } from '../../src/domain/strings.js';
import { COMMANDS, commandBaseText, commandById, commandTitle } from '../../src/domain/commands.js';
import { HOTKEY_ACTIONS } from '../../src/domain/hotkeys.js';
import { LABELS_EN, COMMANDS_EN } from '../../src/domain/stringsEn.js';
import {
  DEFAULT_LANGUAGE, LANGUAGES, applyLanguage, languageInfo, missingTexts, normalizeLanguage,
} from '../../src/domain/language.js';
import { applyMarkupLanguage } from '../../src/ui/markupLanguage.js';

const FIELDS = ['label', 'hint', 'button', 'title'];
const holes = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();

test('기본은 한국어 — 값이 없거나 모르는 언어면 한국어로 떨어진다', () => {
  assert.equal(DEFAULT_LANGUAGE, 'ko');
  for (const v of ['', null, undefined, 'fr', 42, 'EN']) assert.equal(normalizeLanguage(v), 'ko', String(v));
  assert.equal(normalizeLanguage('en'), 'en');
  assert.deepEqual(LANGUAGES.map(l => l.id), ['ko', 'en']);
  assert.equal(applyLanguage(''), 'ko');
  assert.equal(str('block.remove'), LABELS['block.remove']);
  assert.equal(commandById('undo').label, '되돌리기');
});

test('영어를 고르면 표 · 명령 · 걸러 둔 단축키 목록이 함께 영어가 되고, 한국어로 되돌리면 원래대로다', () => {
  try {
    assert.equal(applyLanguage('en'), 'en');
    assert.equal(str('block.remove'), 'Remove');
    assert.equal(fill('version.counts', { bars: 3, blocks: 7 }), '3 bars · 7 blocks');
    assert.equal(commandById('undo').label, 'Undo');
    assert.equal(commandById('saveProject').button, 'Export to file');
    assert.equal(commandTitle(commandById('capture'), ['B']), `${COMMANDS_EN.capture.title} (B)`);
    // HOTKEY_ACTIONS 는 domain/hotkeys 가 불러올 때 걸러 둔 목록이다 — 같은 객체라 함께 바뀌어야 한다
    const cap = HOTKEY_ACTIONS.find(a => a.id === 'capture');
    assert.equal(cap.label, 'Capture · cut here');
    // 버튼이 없는 명령에 button 칸이 생기지 않는다
    assert.equal(commandById('paste').button, undefined);
    assert.equal(commandBaseText('undo', 'label'), '되돌리기', '원본 글자는 언어와 무관하다');
  } finally {
    applyLanguage('ko');
  }
  assert.equal(str('block.remove'), LABELS['block.remove']);
  assert.equal(commandById('undo').label, '되돌리기');
  assert.equal(HOTKEY_ACTIONS.find(a => a.id === 'capture').label, '받아 적기 · 여기서 끊기');
});

test('덮는 표에 없는 키는 한국어로 떨어지고, LABELS 에 없는 키는 덮는 표에 있어도 던진다', () => {
  try {
    useLabels({ 'block.remove': 'Remove', 'no.such': 'x' });
    assert.equal(str('block.remove'), 'Remove');
    assert.equal(str('block.select'), LABELS['block.select'], '빠진 키는 한국어');
    assert.throws(() => str('no.such'), /라벨 표에 없는 키/);
  } finally {
    useLabels(null);
  }
});

test('영어 표는 키를 새로 만들지 않고 구멍의 이름 · 수가 한국어와 같다', () => {
  for (const [k, v] of Object.entries(LABELS_EN)) {
    assert.ok(k in LABELS, `영어 표의 '${k}' 가 한국어 표(LABELS)에 없다 — 키의 주인은 LABELS 다`);
    assert.equal(typeof v, 'string');
    assert.ok(v.trim(), `${k} 의 영어가 빈칸이다`);
    assert.deepEqual(holes(v), holes(LABELS[k]), `${k} — 구멍이 한국어와 다르다`);
  }
  const ids = new Set(COMMANDS.map(c => c.id));
  for (const [id, texts] of Object.entries(COMMANDS_EN)) {
    assert.ok(ids.has(id), `영어 명령 '${id}' 가 등록부에 없다`);
    for (const [f, v] of Object.entries(texts)) {
      assert.ok(FIELDS.includes(f), `${id}.${f} — 덮을 수 있는 칸은 ${FIELDS.join(' · ')}`);
      assert.ok(commandBaseText(id, f) !== undefined, `${id}.${f} — 한국어 원본에 없는 칸을 영어로 만들었다`);
      assert.ok(typeof v === 'string' && v.trim(), `${id}.${f} 의 영어가 빈칸이다`);
    }
  }
  // 그림 글자로 시작하지 않는다(원칙 U-19 — 그림은 icon 열)
  for (const [id, t] of Object.entries(COMMANDS_EN)) if (t.button) assert.match(t.button, /^[\p{L}\p{N}[(]/u, `${id}.button`);
});

test('영어가 빠진 자리 수 — 지금은 0 이고, 늘면 여기서 붉어진다', () => {
  const ko = missingTexts('ko');
  assert.deepEqual([ko.labels, ko.commands], [[], []], '한국어는 원본이라 빠진 것이 없다');
  const en = missingTexts('en');
  assert.ok(en.total > 250, `덮을 자리가 ${en.total}개뿐이다 — 세는 법이 낡았나`);
  // 새 키를 한국어로만 더하면 여기서 붉어진다 — 영어 글자를 stringsEn 에 함께 더한다.
  assert.deepEqual(en.labels, [], `영어가 빠진 라벨 ${en.labels.length}개`);
  assert.deepEqual(en.commands, [], `영어가 빠진 명령 칸 ${en.commands.length}개`);
});

test('languageInfo — html lang 과 그 말 그대로의 이름', () => {
  assert.deepEqual(languageInfo('en'), { id: 'en', name: 'English', htmlLang: 'en' });
  assert.equal(languageInfo('xx').id, 'ko');
});

// ── 마크업 갈아 적기 (ui/markupLanguage) ────────────────────────────────────

/** querySelectorAll('[data-x]') · querySelector(':scope > .lbl') 만 아는 작은 가짜 문서. */
function fakeDoc(specs) {
  const els = specs.map(({ dataset = {}, text = '', title = '', lbl = null, attrs = {} }) => {
    const span = lbl === null ? null : { textContent: lbl };
    const bag = { title, ...attrs };
    return {
      dataset, textContent: text,
      get title() { return bag.title; },
      set title(v) { bag.title = v; },
      getAttribute: (a) => (a in bag ? bag[a] : null),
      setAttribute: (a, v) => { bag[a] = String(v); },
      children: span ? [span] : [],
      querySelector: (sel) => (sel === ':scope > .lbl' ? span : null),
      span,
    };
  });
  // `[data-aria-label]` → dataset 이름 `ariaLabel`(브라우저의 dataset 과 같은 꼴)
  const attr = (sel) => sel.match(/^\[data-([\w-]+)\]$/)[1].replace(/-(\w)/g, (_, c) => c.toUpperCase());
  return {
    documentElement: { lang: 'ko' },
    els,
    querySelectorAll: (sel) => els.filter(e => attr(sel) in e.dataset),
  };
}

test('마크업 — 한국어면 손대지 않고, 영어면 원본과 같은 글자만 갈아 적는다', () => {
  const specs = () => [
    { dataset: { label: 'tray.close', title: 'tray.close.title' }, text: '닫기', title: LABELS['tray.close.title'] },
    { dataset: { command: 'undo' }, text: '되돌리기' },
    { dataset: { command: 'videoFile' }, lbl: '영상 파일 열기' },
    { dataset: { command: 'rename' }, text: '내 안무' },                 // 뷰가 적은 이름 — 원본 아님
    { dataset: { command: 'videoFile' }, lbl: '다른 파일 열기' },        // 상태 글자 — 원본 아님
  ];
  const ko = fakeDoc(specs());
  assert.equal(applyMarkupLanguage(ko, languageInfo('ko')), 0);
  assert.equal(ko.els[0].textContent, '닫기');
  try {
    applyLanguage('en');
    const en = fakeDoc(specs());
    const n = applyMarkupLanguage(en, languageInfo('en'));
    assert.equal(en.documentElement.lang, 'en');
    assert.equal(en.els[0].textContent, 'Close');
    assert.equal(en.els[0].title, LABELS_EN['tray.close.title']);
    assert.equal(en.els[1].textContent, 'Undo');
    assert.equal(en.els[2].span.textContent, 'Open video file');
    assert.equal(en.els[3].textContent, '내 안무', '사용자의 데이터는 옮기지 않는다');
    assert.equal(en.els[4].span.textContent, '다른 파일 열기', '뷰가 바꿔 적은 글자는 그 뷰의 것');
    assert.equal(n, 4);
  } finally {
    applyLanguage('ko');
  }
});

test('마크업 — data-placeholder · data-aria-label 도 원본과 같을 때만 영어로 갈아 적는다 (RM-84)', () => {
  const specs = () => [
    { dataset: { placeholder: 'tray.name' }, attrs: { placeholder: LABELS['tray.name'] } },
    { dataset: { ariaLabel: 'tray.close' }, attrs: { 'aria-label': LABELS['tray.close'] } },
    { dataset: { placeholder: 'tray.name' }, attrs: { placeholder: '내가 적은 것' } },   // 원본과 다르다 — 그대로
  ];
  const ko = fakeDoc(specs());
  assert.equal(applyMarkupLanguage(ko, languageInfo('ko')), 0);
  assert.equal(ko.els[0].getAttribute('placeholder'), LABELS['tray.name']);
  try {
    applyLanguage('en');
    const en = fakeDoc(specs());
    assert.equal(applyMarkupLanguage(en, languageInfo('en')), 2);
    assert.equal(en.els[0].getAttribute('placeholder'), LABELS_EN['tray.name']);
    assert.equal(en.els[1].getAttribute('aria-label'), LABELS_EN['tray.close']);
    assert.equal(en.els[2].getAttribute('placeholder'), '내가 적은 것');
  } finally {
    applyLanguage('ko');
  }
});

test('마크업 — data-command-text 는 글자 · 툴팁만 명령 등록부에서, 원본과 같을 때만 갈아 적는다 (RM-84)', () => {
  const specs = () => [
    { dataset: { commandText: 'play' }, lbl: '재생' },
    { dataset: { commandText: 'practiceSelection' }, text: '고른 블록 반복', title: '안무표에서 고른 블록들이 덮는 구간을 반복합니다' },
    { dataset: { commandText: 'play' }, lbl: '멈춤' },                    // 뷰가 바꿔 적은 상태 글자 — 그대로
  ];
  const ko = fakeDoc(specs());
  assert.equal(applyMarkupLanguage(ko, languageInfo('ko')), 0);
  try {
    applyLanguage('en');
    const en = fakeDoc(specs());
    assert.equal(applyMarkupLanguage(en, languageInfo('en')), 3);
    assert.equal(en.els[0].span.textContent, COMMANDS_EN.play.button);
    assert.equal(en.els[1].textContent, COMMANDS_EN.practiceSelection.button);
    assert.equal(en.els[1].title, COMMANDS_EN.practiceSelection.title);
    assert.equal(en.els[2].span.textContent, '멈춤');
  } finally {
    applyLanguage('ko');
  }
});
