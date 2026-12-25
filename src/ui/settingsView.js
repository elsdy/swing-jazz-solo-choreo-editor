// src/ui/settingsView.js — 상단 `설정` 버튼과 설정 팝업 (ui 계층)
//
// 신설 파일이다. 이 앱에는 지금까지 설정 화면이 없었다 — 기본 카운트·정렬처럼 화면에 붙은 조작이 전부였다.
// 첫 항목은 **영상 보관 폴더**다: 업로드한 영상을 어느 폴더 아래 `video-clip/<프로젝트>/` 로 복사할지.
// 2026-09-11 에 **자세 분석 모델**이 붙었다: 관절점을 찾는 파일을 어디에 받아 둘지와 어느 크기를 쓸지.
//
// docsHub 와 같은 규약이다 — 자기 DOM 과 자기 <style> 을 만들어 붙이고 index.html 은 건드리지 않는다.
// 어댑터(clipLibrary)는 import 하지 않고 함수로 주입받는다(ui 는 브라우저 저장소를 모른다).
//
// 단축키 절(2026-09-20)은 domain/hotkeys 의 표를 그대로 읽어 그린다 — 무엇을 바꿀 수 있는지의
// 주인은 거기 하나이고, 이 화면은 그것을 보여 주고 누른 글쇠를 받아 넘기기만 한다.

import {
  EDITABLE_ACTIONS, HOTKEY_ACTIONS, MAX_KEYS_PER_ACTION,
  checkKey, eventKey, keysLabel, normalizeHotkeys, ownerOf, setKeys
} from '../domain/hotkeys.js';
import { DEFAULT_THEME, THEMES, normalizeTheme } from '../domain/themes.js';
import { SYMBOLS, environmentLines } from '../domain/supportMatrix.js';
import { commandById } from '../domain/commands.js';
import { LANGUAGES, languageInfo, normalizeLanguage } from '../domain/language.js';
import { fill, str } from '../domain/strings.js';
import { escapeHtml } from './widgets.js';
import { iconLabel, iconLabelHtml, iconHtml } from './icon.js';

const STYLE_ID = 'settings-view-style';
const CSS = `
/* 테마 고르기(2026-09-21). 한 줄이 테마 하나다 — 색 미리보기·이름·한 줄 설명. */
.settings-themes { display: grid; gap: 6px; }
.settings-theme {
  display: flex; align-items: center; gap: 10px; text-align: left; width: 100%;
  padding: 8px 10px; border-radius: var(--r-2); cursor: pointer;
  background: rgba(var(--muted-rgb), 0.06); border: 1px solid rgba(var(--muted-rgb), 0.22); color: inherit;
}
.settings-theme:hover { border-color: rgba(var(--accent-rgb), 0.5); }
.settings-theme.is-on { border-color: rgba(var(--accent-rgb), 0.75); background: rgba(var(--accent-rgb), 0.12); }
.settings-theme b { display: block; font-size: var(--fs-3); }
.settings-theme small { display: block; font-size: var(--fs-1); color: var(--muted); margin-top: 1px; }
.settings-theme-swatch {
  flex: 0 0 auto; width: 34px; height: 34px; border-radius: var(--r-2);
  border: 1px solid rgba(var(--muted-rgb), 0.3);
}
/* 원칙-예외(U-16): 테마 견본은 그 테마의 색 자체라 지금 테마의 토큰을 따르면 안 된다 */
.settings-theme-swatch[data-id="basic"] { background: linear-gradient(140deg, #0b1220 0%, #111827 60%, #22c55e 160%); }
/* 원칙-예외(U-16): 테마 견본은 그 테마의 색 자체라 지금 테마의 토큰을 따르면 안 된다 */
.settings-theme-swatch[data-id="neon"] {
  background: radial-gradient(circle at 30% 25%, rgba(56,189,248,0.85), transparent 55%),
              radial-gradient(circle at 75% 80%, rgba(251,191,36,0.9), transparent 55%),
              linear-gradient(160deg, #050b18, #0b1e38);
  border-color: rgba(56,189,248,0.5);
}
/* 원칙-예외(U-16): 테마 견본은 그 테마의 색 자체라 지금 테마의 토큰을 따르면 안 된다 */
.settings-theme-swatch[data-id="rose"] {
  background: radial-gradient(circle at 30% 25%, rgba(244,114,182,0.9), transparent 55%),
              radial-gradient(circle at 78% 82%, rgba(192,132,252,0.9), transparent 55%),
              linear-gradient(160deg, #140a1c, #2a1236);
  border-color: rgba(244,114,182,0.5);
}
/* 원칙-예외(U-16): 테마 견본은 그 테마의 색 자체라 지금 테마의 토큰을 따르면 안 된다 */
.settings-theme-swatch[data-id="candy"] {
  background: radial-gradient(circle at 28% 24%, rgba(244,114,182,0.95), transparent 58%),
              radial-gradient(circle at 78% 80%, rgba(45,212,191,0.9), transparent 58%),
              linear-gradient(160deg, #fff9fd, #f6f0ff);
  border-color: rgba(236,72,153,0.45);
}

/* 단축키 목록(2026-09-20). 한 줄이 동작 하나다 — 이름·하는 일·지금 글쇠·바꾸기. */
.settings-keys { display: grid; gap: 6px; margin-top: 6px; }
.settings-key-row { display: flex; align-items: center; flex-wrap: wrap; gap: var(--sp-2);
  padding: 7px 9px; border-radius: var(--r-2);
  background: rgba(var(--white-rgb), 0.03); border: 1px solid rgba(var(--muted-rgb), 0.14); }
.settings-key-row[hidden] { display: none; }
.settings-key-main { flex: 1 1 14em; min-width: 0; }
.settings-key-main b { display: block; font-size: var(--fs-2); }
.settings-key-main small { display: block; margin-top: 1px; font-size: var(--fs-1); color: var(--muted, var(--muted)); line-height: 1.35; }
.settings-key-caps { display: flex; gap: var(--sp-1); flex-wrap: wrap; }
.settings-key-cap { font-size: var(--fs-1); font-weight: 800; padding: 2px 9px; border-radius: var(--r-1);
  background: rgba(var(--bg-2-rgb), 0.85); border: 1px solid rgba(var(--muted-rgb), 0.35); color: var(--text); white-space: nowrap; }
.settings-key-row.is-listening .settings-key-cap { border-color: rgba(var(--accent-rgb), 0.6); color: var(--text); }
.settings-key-fixed .settings-key-cap { opacity: 0.55; }

.settings-overlay { position: fixed; inset: 0; z-index: 6000; display: none;
  background: rgba(var(--bg-rgb), 0.72); backdrop-filter: blur(3px); }
.settings-overlay[data-open="1"] { display: block; }
.settings-shell { position: absolute; left: 50%; top: 8vh; transform: translateX(-50%);
  width: min(780px, 96vw); max-height: 84vh;
  display: flex; flex-direction: column; overflow: hidden;
  background: var(--bg-2); border: 1px solid rgba(var(--muted-rgb), 0.22); border-radius: var(--r-2);
  box-shadow: var(--shadow); }
.settings-head { display: flex; align-items: center; gap: 10px; padding: 10px 14px;
  border-bottom: 1px solid rgba(var(--muted-rgb), 0.16); flex: 0 0 auto; }
.settings-head h2 { margin: 0; font-size: var(--fs-4); font-weight: 800; color: var(--text); white-space: nowrap; }
.settings-search { flex: 1; min-width: 0; }
/* 갈래 옆단 + 본문. ⚠ 스크롤은 shell 이 아니라 **본문이** 한다 — 옆단이 같이 흘러가면
   긴 설정에서 갈래를 누르러 위로 되돌아가야 한다. */
.settings-main { display: grid; grid-template-columns: 176px 1fr; min-height: 0; flex: 1 1 auto; }
.settings-side { border-right: 1px solid rgba(var(--muted-rgb), 0.16); padding: 10px 8px;
  overflow-y: auto; display: grid; gap: var(--sp-1); align-content: start; }
.settings-nav-item { display: flex; align-items: center; gap: 6px; width: 100%; text-align: left;
  min-height: 38px; padding: 6px 9px; cursor: pointer; border: 1px solid transparent; border-radius: var(--r-1);
  background: transparent; color: var(--text); font-size: var(--fs-2); font-weight: 700; }
.settings-nav-item:hover { background: rgba(var(--muted-rgb), 0.10); transform: none; }
.settings-nav-item[aria-current="true"] { background: rgba(var(--accent-rgb), 0.14); border-color: rgba(var(--accent-rgb), 0.30); color: var(--text); }
.settings-nav-item .settings-nav-count { margin-left: auto; font-size: var(--fs-1); font-weight: 800; color: var(--muted); }
.settings-nav-item[aria-current="true"] .settings-nav-count { color: var(--muted); }
.settings-nav-item:disabled { opacity: 0.4; cursor: default; }
.settings-nav-hint { font-size: var(--fs-1); color: var(--muted); padding: 2px 9px 8px; line-height: 1.4; }
.settings-body { padding: 14px; display: grid; gap: var(--sp-4); align-content: start; overflow-y: auto; min-height: 0; }
/* 검색어에 걸린 줄. ⚠ 배경이 아니라 왼쪽 테두리다 — 배경은 갈래 선택이 이미 쓰고 있다. */
.settings-row.is-hit { border-left: 2px solid var(--accent); padding-left: 7px; margin-left: -9px; }
.settings-empty { font-size: var(--fs-2); color: var(--muted); line-height: 1.6; }
@media (max-width: 640px) {
  /* 폰: 옆단을 위로 눕힌다. 손가락 과녁이 되도록 줄 높이는 그대로 둔다. */
  .settings-main { grid-template-columns: 1fr; }
  .settings-side { border-right: 0; border-bottom: 1px solid rgba(var(--muted-rgb), 0.16);
    grid-auto-flow: column; grid-auto-columns: max-content; overflow-x: auto; align-content: center; }
  .settings-nav-hint { display: none; }
}
.settings-section h3 { margin: 0 0 6px; font-size: var(--fs-3); color: var(--text); }
.settings-section .helper { margin: 6px 0 0; }
.settings-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 6px; }
/* ⚠ 반드시 있어야 한다. 위의 display:flex 가 브라우저 기본 [hidden]{display:none} 을 이겨서,
   이 줄이 없으면 row.hidden = true 가 아무 일도 하지 않는다 — 서버 모드에서 브라우저 전용 줄
   (폴더 지정·해제)이 그대로 보이고, 눌러도 되는 일이 없어 "버튼이 안 눌린다" 로 보인다.
   같은 함정을 이 저장소가 다섯 번 막았다(.video-panel · .video-field · .docs-toc-children …).
   ⚠ 이 CSS 는 템플릿 문자열 안이다 — 주석에 백틱을 쓰면 문자열이 거기서 끊겨 모듈 전체가 죽는다. */
.settings-row[hidden] { display: none; }
.settings-label { font-size: var(--fs-1); color: var(--muted); white-space: nowrap; }
.settings-chip { font-size: var(--fs-1); color: var(--text); background: rgba(var(--accent-rgb), 0.14);
  border: 1px solid rgba(var(--accent-rgb), 0.25); border-radius: var(--r-pill); padding: 2px 8px;
  max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.settings-chip.is-off { color: var(--muted); background: rgba(var(--muted-rgb), 0.10); border-color: rgba(var(--muted-rgb), 0.22); }
.settings-text { width: 10em; }
.settings-path { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: var(--fs-1); color: var(--text);
  background: rgba(var(--muted-rgb), 0.10); border-radius: var(--r-1); padding: var(--sp-1) var(--sp-2); margin-top: 6px; word-break: break-all; }
/* 저장장치 고르기(2026-09-13). 폰에서 누르는 것이라 줄마다 최소 44px 을 준다(손가락 과녁). */
.settings-volumes { display: flex; flex-direction: column; gap: var(--sp-1); margin: 6px 0; }
.settings-volume { display: flex; flex-direction: column; align-items: flex-start; gap: 1px;
  min-height: 44px; width: 100%; text-align: left; padding: 6px 10px; cursor: pointer;
  color: var(--text); background: rgba(var(--muted-rgb), 0.08); border: 1px solid rgba(var(--muted-rgb), 0.18);
  border-radius: var(--r-1); font-size: var(--fs-2); }
.settings-volume:hover:not(:disabled) { background: rgba(var(--muted-rgb), 0.16); }
.settings-volume.is-current { border-color: rgba(var(--accent-rgb), 0.45); background: rgba(var(--accent-rgb), 0.10); }
.settings-volume span { font-size: var(--fs-1); color: var(--muted); word-break: break-all; }
.settings-volume:disabled { opacity: 0.45; cursor: not-allowed; }
/* 이 환경(RM-27). 한 줄이 기능 하나 — 기호 · 이름 · 까닭. 기호는 domain/supportMatrix 의 ○ · △ · ✕ 와 같다. */
.settings-env { display: grid; gap: 4px; margin-top: 6px; }
.settings-env-row { display: flex; align-items: flex-start; gap: 8px; padding: 5px 8px; border-radius: var(--r-1);
  background: rgba(var(--white-rgb), 0.03); border: 1px solid rgba(var(--muted-rgb), 0.14); font-size: var(--fs-2); }
.settings-env-sym { flex: 0 0 1.4em; text-align: center; font-weight: 800; }
.settings-env-row[data-status="ok"] .settings-env-sym { color: var(--accent); }
.settings-env-row[data-status="no"] .settings-env-sym { color: var(--danger); }
.settings-env-row[data-status="unknown"] .settings-env-sym { color: var(--now); }
.settings-env-row[data-status="no"] { border-color: rgba(var(--danger-rgb), 0.28); }
.settings-env-main { flex: 1 1 auto; min-width: 0; }
.settings-env-main b { display: block; font-size: var(--fs-2); }
.settings-env-main small { display: block; margin-top: 1px; font-size: var(--fs-1); color: var(--muted); line-height: 1.35; }
`;

/** 이 브라우저가 폴더 지정을 못 할 때의 안내. 기능이 없는 것이지 고장이 아니다. */

/**
 * @typedef {object} SettingsViewDeps
 * @property {HTMLElement} container `설정` 버튼을 붙일 곳(.top-actions)
 * @property {() => {folderName:string, subdir:string}} getClipSetting localStorage 의 설정을 읽는다
 * @property {(next: {folderName:string, subdir:string}) => void} saveClipSetting
 * @property {{
 *   isSupported: () => boolean,
 *   getFolder: () => Promise<{name:string}|null>,
 *   pickFolder: () => Promise<{name:string}|null>,
 *   forgetFolder: () => Promise<void>
 * }} clips 어댑터의 폴더 부분. ★ pickFolder 는 클릭 핸들러 안에서 불러야 한다(브라우저 제약)
 * @property {{
 *   isActive: () => boolean,
 *   getConfig: () => Promise<{root:string, subdir:string, dir:string}|null>,
 *   setConfig: (next: {root?: string, subdir?: string}) => Promise<{root:string, subdir:string, dir:string}|null>
 * }} [server] 로컬 서버(server.py)의 보관 설정. isActive 가 참이면 폴더 선택 대신 경로 입력을 보여 준다
 * @property {{
 *   getConfig: () => Promise<{provider:string, model:string, baseUrl:string, hasKey:boolean, keyFromEnv:boolean, available:boolean}|null>,
 *   setConfig: (next: object) => Promise<object|null>
 * }} [llm] 서버의 LLM 설정(server.py). 서버 모드에서만 보인다. 키 값은 서버가 돌려주지 않는다
 * @property {{
 *   getStatus: () => Promise<object|null>,
 *   setConfig: (next: {dir?: string, poseModel?: string}) => Promise<object|null>,
 *   fetchOne: (key: string) => Promise<{ok:boolean, error?:string, bytes?:number}>
 * }} [models] 자세 분석 모델의 보관 위치(server.py). 서버 모드에서만 보인다
 * @property {() => string} [getProjectName] 경로 미리보기에 쓸 지금 프로젝트 이름
 * @property {(subdir: string, projectName: string) => string[]} [previewDirParts] 미리보기 경로 조각(domain/clips.clipDirParts)
 * @property {() => void} [onChange] 설정이 바뀌었다 — 호출부가 패널 문구 등을 다시 그린다
 * @property {() => import('../domain/supportMatrix.js').Capabilities} [getCapabilities] 이 환경의 탐지 결과(RM-27). 없으면 「이 환경」 절은 「탐지하지 못했다」로 그린다
 * @property {() => boolean} [getSupportNotify] 켤 때 「안 되는 것」 토스트를 띄우는가
 * @property {(on: boolean) => void} [setSupportNotify]
 * @property {{ replay: () => void }} [coach] 처음 한 번 안내 — 「안내 다시 보기」가 부른다(ui/coachmarks)
 * @property {Window} [win] `location.hostname` 으로 관리 화면을 열 수 있는 기기인지 본다
 * @property {Document} [doc]
 */

/**
 * 설정 화면을 만들고 진입 버튼을 붙인다.
 * @param {SettingsViewDeps} deps
 * @returns {{ open(): void, close(): void, render(): Promise<void> }}
 */
/**
 * 단축키 줄을 그리고 글쇠를 받는다. createSettingsView 안에서만 쓴다.
 * 바깥으로 빼지 않은 이유: 이 절의 DOM 과 상태(지금 무엇을 받는 중인가)가 여기 갇혀 있어야
 * 다른 절이 실수로 건드릴 수 없다.
 */
// @complexity time=O(n)? space=O(n)? cc=23
export function createSettingsView(deps) {
  const {
    container,
    getClipSetting,
    saveClipSetting,
    clips,
    server = null,
    llm = null,
    models = null,
    getProjectName = () => '',
    previewDirParts = (subdir, name) => [subdir || 'video-clip', name || '_미지정'],
    onChange = () => {},
    // 단축키(2026-09-20). ui 는 저장소를 모르므로 읽고 쓰는 것은 주입받는다.
    // ⚠ getHotkeys 는 **게터다** — 설정 화면이 열려 있는 동안에도 바깥이 바꿀 수 있다.
    getHotkeys = null,
    saveHotkeys = () => {},
    // 작업 차례 기록(2026-09-21). 이 화면은 **읽고 지우기만** 한다 — 세는 것도 담는 것도 바깥이다.
    flow = { top: () => [], total: () => 0, clear: () => {} },
    // 「처음 한 번」 안내(RM-19). 이 화면은 본 기록을 **비우기만** 한다 — 띄우는 것은 ui/onceHint 와 조립부다.
    hints = { reset: () => {}, count: () => 0 },
    // 테마(2026-09-21). 목록의 주인은 domain/themes 이고, 고르면 바깥이 담고 `<html>` 에 바른다.
    getTheme = () => DEFAULT_THEME,
    setTheme = () => {},
    // 화면 언어(RM-78). 고르면 바깥이 담기만 하고, 적용은 새로고침이다 — activeLanguage 는 지금 화면이 도는 언어.
    getLanguage = () => 'ko',
    activeLanguage = 'ko',
    setLanguage = () => {},
    reload = () => {},
    // 이 환경(2026-11-02, RM-27). 탐지는 어댑터가 하고 여기는 결과를 표에 맞춰 그리기만 한다.
    getCapabilities = null,
    getSupportNotify = () => true,
    setSupportNotify = () => {},
    // 처음 한 번 안내(2026-11-02, RM-26). 본 기록을 지우고 첫 장부터 띄우는 것은 ui/coachmarks 의 것을 주입받는다.
    coach = null,
    doc = document,
    // 관리 화면을 열 수 있는 기기인지 판정하고 새 탭을 여는 데 쓴다. 테스트가 가짜를 준다.
    win = typeof window === 'undefined' ? { location: { hostname: '' }, open() {} } : window
  } = deps;

  if (!doc.getElementById(STYLE_ID)) {
    const style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    doc.head.appendChild(style);
  }

  const openBtn = doc.createElement('button');
  openBtn.id = 'settingsOpenBtn';
  openBtn.className = 'ghost';
  openBtn.type = 'button';
  iconLabel(openBtn, 'settings', str('settings.open'), doc);
  openBtn.title = str('settings.open.title');
  if (container) container.appendChild(openBtn);

  const overlay = doc.createElement('div');
  overlay.className = 'settings-overlay';
  overlay.innerHTML = `
    <div class="settings-shell" role="dialog" aria-modal="true" aria-label="${escapeHtml(str('settings.open'))}">
      <div class="settings-head">
        <h2>${escapeHtml(str('settings.open'))}</h2>
        <input class="settings-search" data-role="search" type="search" placeholder="${escapeHtml(str('settings.search.placeholder'))}" autocomplete="off" />
        <button class="ghost" data-act="close" type="button">${iconLabelHtml('x', str('settings.close'))}</button>
      </div>
      <div class="settings-main">
        <nav class="settings-side" data-role="nav" aria-label="${escapeHtml(str('settings.nav.aria'))}"></nav>
      <div class="settings-body">
        <section class="settings-section" data-role="env-section" data-cat="env" data-available="1"
          data-keywords="${escapeHtml(str('settings.env.keywords'))}">
          <h3>${escapeHtml(str('settings.env.head'))}</h3>
          <div class="helper">${str('settings.env.helper.html')}</div>
          <div class="settings-env" data-role="env-list"></div>
          <div class="settings-row">
            <button class="ghost" data-act="env-notify" type="button" aria-pressed="true">${escapeHtml(str('settings.env.notify.on'))}</button>
            <span class="settings-label" data-role="env-note">${escapeHtml(str('settings.env.notify.note'))}</span>
          </div>
        </section>
        <section class="settings-section" data-cat="storage" data-available="1"
          data-keywords="${escapeHtml(str('settings.storage.keywords'))}">
          <h3>${escapeHtml(str('settings.storage.head'))}</h3>
          <div class="helper">${str('settings.storage.helper.html')}</div>
          <div class="settings-row" data-role="browser-row">
            <span class="settings-label">${escapeHtml(str('settings.storage.folder'))}</span>
            <span class="settings-chip is-off" data-role="folder">${escapeHtml(str('settings.storage.unset'))}</span>
            <button class="ghost accent" data-act="pick" type="button">${escapeHtml(str('settings.storage.pick'))}</button>
            <button class="ghost" data-act="forget" type="button">${escapeHtml(str('settings.storage.forget'))}</button>
          </div>
          <!-- ⚠ 서버 모드에서는 **읽기만** 한다(2026-09-13). 보관 위치를 정하는 것은 서버의 일이다 —
               클라이언트가 정하면 브라우저마다 다른 답을 들고 같은 서버를 서로 다르게 설정하게 된다.
               바꾸는 자리는 서버의 관리 화면(/admin) 하나다. -->
          <div class="settings-row" data-role="server-row" hidden>
            <span class="settings-label">${escapeHtml(str('settings.storage.root'))}</span>
            <span class="settings-chip" data-role="server-root">—</span>
            <button class="ghost accent" data-act="open-admin" type="button"><span class="lbl">${escapeHtml(str('settings.openAdmin'))}</span>${iconHtml('external')}</button>
          </div>
          <div class="settings-row">
            <span class="settings-label">${escapeHtml(str('settings.storage.subdir'))}</span>
            <input class="settings-text" data-role="subdir" type="text" placeholder="video-clip" />
            <span class="settings-label">${escapeHtml(str('settings.storage.subdir.tail'))}</span>
          </div>
          <div class="settings-path" data-role="preview"></div>
          <div class="helper" data-role="note"></div>
        </section>

        <section class="settings-section" data-role="projects-section" data-cat="storage"
          data-keywords="${escapeHtml(str('settings.projects.keywords'))}">
          <h3>${escapeHtml(str('settings.projects.head'))}</h3>
          <div class="helper">${fill('settings.projects.helper.html', { save: escapeHtml(commandById('saveProject').button) })}</div>
          <div class="settings-row">
            <span class="settings-label">${escapeHtml(str('settings.storage.subdir'))}</span>
            <input class="settings-text" data-role="projects-subdir" type="text" placeholder="projects" disabled />
            <button class="ghost accent" data-act="open-admin" type="button"><span class="lbl">${escapeHtml(str('settings.openAdmin'))}</span>${iconHtml('external')}</button>
            <span class="settings-label">${escapeHtml(str('settings.projects.subdir.tail'))}</span>
          </div>
          <div class="settings-path" data-role="projects-preview"></div>
          <div class="helper" data-role="projects-note"></div>
        </section>

        <section class="settings-section" data-role="models-section" data-cat="models"
          data-keywords="${escapeHtml(str('settings.models.keywords'))}">
          <h3>${escapeHtml(str('settings.models.head'))}</h3>
          <div class="helper">${str('settings.models.helper.html')}</div>
          <div class="settings-row">
            <span class="settings-label">${escapeHtml(str('settings.models.dir'))}</span>
            <input class="settings-text" data-role="models-dir" type="text" style="width: 22em; max-width: 100%;" placeholder="${escapeHtml(str('settings.models.dir.placeholder'))}" />
            <button class="ghost accent" data-act="models-browse" type="button" title="${escapeHtml(str('settings.models.browse.title'))}">${iconLabelHtml('folder-open', str('settings.models.browse'))}</button>
            <button class="ghost" data-act="models-apply" type="button">${escapeHtml(str('settings.models.apply'))}</button>
          </div>
          <div class="settings-row" data-role="models-suggest"></div>
          <div class="settings-row">
            <span class="settings-label">${escapeHtml(str('settings.models.size'))}</span>
            <select data-role="models-size" class="video-pick">
              <option value="lite">${escapeHtml(str('settings.models.size.lite'))}</option>
              <option value="full">${escapeHtml(str('settings.models.size.full'))}</option>
              <option value="heavy">${escapeHtml(str('settings.models.size.heavy'))}</option>
            </select>
            <span class="settings-chip is-off" data-role="models-state">${escapeHtml(str('settings.models.checking'))}</span>
            <button class="ghost accent" data-act="models-fetch" type="button">${escapeHtml(str('settings.models.download'))}</button>
          </div>
          <div class="settings-path" data-role="models-files"></div>
          <div class="helper" data-role="models-note"></div>
        </section>

        <section class="settings-section" data-role="llm-section" data-cat="models"
          data-keywords="${escapeHtml(str('settings.llm.keywords'))}">
          <h3>${escapeHtml(str('settings.llm.head'))}</h3>
          <div class="helper">${str('settings.llm.helper.html')}</div>
          <div class="settings-row">
            <span class="settings-label">${escapeHtml(str('settings.llm.provider'))}</span>
            <select data-role="llm-provider" class="video-pick">
              <option value="anthropic">Claude (Anthropic)</option>
              <option value="openai">OpenAI (GPT·Codex)</option>
              <option value="ollama">${escapeHtml(str('settings.llm.provider.local'))}</option>
            </select>
            <span class="settings-label">${escapeHtml(str('settings.llm.model'))}</span>
            <input class="settings-text" data-role="llm-model" type="text" placeholder="claude-opus-5" style="width: 16em;" />
            <button class="ghost" data-act="llm-models" type="button" title="${escapeHtml(str('settings.llm.models.title'))}">${escapeHtml(str('settings.llm.models'))}</button>
          </div>
          <div class="settings-row" data-role="llm-pick-row" hidden>
            <span class="settings-label">${escapeHtml(str('settings.llm.pick'))}</span>
            <select data-role="llm-pick" class="video-pick" style="max-width: 100%;"></select>
          </div>
          <div class="settings-row">
            <span class="settings-label">${escapeHtml(str('settings.llm.base'))}</span>
            <input class="settings-text" data-role="llm-base" type="text" style="width: 22em; max-width: 100%;" placeholder="https://api.anthropic.com" />
          </div>
          <div class="settings-row" data-role="llm-key-row">
            <span class="settings-label">${escapeHtml(str('settings.llm.key'))}</span>
            <input class="settings-text" data-role="llm-key" type="password" style="width: 22em; max-width: 100%;" placeholder="${escapeHtml(str('settings.llm.key.placeholder'))}" autocomplete="off" />
            <span class="settings-chip is-off" data-role="llm-key-state">${escapeHtml(str('settings.llm.key.none'))}</span>
          </div>
          <div class="settings-row">
            <button class="ghost accent" data-act="llm-save" type="button">${escapeHtml(str('settings.llm.save'))}</button>
            <button class="ghost" data-act="llm-clear-key" type="button">${escapeHtml(str('settings.llm.clearKey'))}</button>
          </div>
          <div class="helper" data-role="llm-note"></div>
        </section>
        <section class="settings-section" data-role="keys-section" data-cat="keys" data-available="1"
          data-keywords="${escapeHtml(str('settings.keys.keywords'))}">
          <h3>${escapeHtml(str('settings.keys.head'))}</h3>
          <div class="helper">${str('settings.keys.helper.html')}</div>
          <div class="settings-keys" data-role="keys-list"></div>
          <div class="settings-row">
            <button class="ghost" data-act="keys-reset" type="button">${escapeHtml(str('settings.keys.reset'))}</button>
            <span class="settings-label" data-role="keys-note"></span>
          </div>
        </section>
        <section class="settings-section" data-role="theme-section" data-cat="theme" data-available="1"
          data-keywords="${escapeHtml(str('settings.theme.keywords'))}">
          <h3>${escapeHtml(str('settings.theme.head'))}</h3>
          <div class="helper">${str('settings.theme.helper.html')}</div>
          <div class="settings-themes" data-role="theme-list"></div>
        </section>
        <section class="settings-section" data-role="language-section" data-cat="language" data-available="1"
          data-keywords="${escapeHtml(str('settings.language.keywords'))}">
          <h3>${escapeHtml(str('language.head'))}</h3>
          <div class="helper">${escapeHtml(str('language.helper'))}</div>
          <div class="settings-themes" data-role="language-list"></div>
          <div class="settings-row">
            <button class="ghost" data-act="language-reload" type="button" hidden>${escapeHtml(str('language.reload'))}</button>
            <span class="settings-label" data-role="language-note"></span>
          </div>
        </section>
        <section class="settings-section" data-role="flow-section" data-cat="flow" data-available="1"
          data-keywords="${escapeHtml(str('settings.flow.keywords'))}">
          <h3>${escapeHtml(str('settings.flow.head'))}</h3>
          <div class="helper">${str('settings.flow.helper.html')}</div>
          <div class="settings-path" data-role="flow-list"></div>
          <div class="settings-row">
            <button class="ghost" data-act="flow-clear" type="button">${escapeHtml(str('settings.flow.clear'))}</button>
            <span class="settings-label" data-role="flow-note"></span>
          </div>
        </section>
        <section class="settings-section" data-role="coach-section" data-cat="flow" data-available="1"
          data-keywords="${escapeHtml(str('settings.coach.keywords'))}">
          <h3>${escapeHtml(str('settings.coach.head'))}</h3>
          <div class="helper">${str('settings.coach.helper.html')}</div>
          <div class="settings-row">
            <button class="ghost" data-act="coach-replay" type="button">${escapeHtml(str('settings.coach.replay'))}</button>
            <span class="settings-label" data-role="coach-note"></span>
          </div>
          <div class="helper" data-role="hints-section">${escapeHtml(str('settings.coach.hints'))}</div>
          <div class="settings-row">
            <button class="ghost" data-act="hints-reset" type="button">${escapeHtml(str('settings.coach.hints.reset'))}</button>
            <span class="settings-label" data-role="hints-note"></span>
          </div>
        </section>
        <div class="settings-empty" data-role="empty" hidden></div>
      </div>
      </div>
    </div>`;
  doc.body.appendChild(overlay);

  // ── 갈래와 검색 ──────────────────────────────────────────────────────────
  //
  // 설정이 넷을 넘어가면서 한 줄로 이어 놓은 화면이 읽히지 않게 됐다. 갈래로 묶고, 갈래를 몰라도
  // 닿을 수 있게 검색을 둔다. **목록의 주인은 아래 CATEGORIES 하나이고** 절은 `data-cat` 으로
  // 자기 갈래를 밝힌다 — 설정 하나를 더하는 일이 `<section data-cat="…">` 한 줄로 끝나야 한다.
  //
  // ⚠ 절의 보임/숨김은 이제 **두 가지가 곱해져** 정해진다: 지금 쓸 수 있는가(`data-available`,
  //   서버 모드에서만 나오는 절이 있다)와 지금 고른 갈래·검색어에 걸리는가. 그래서 `section.hidden`
  //   을 직접 대입하는 자리를 남기지 않고 전부 applyFilter 를 거친다.
  // 갈래의 글자는 domain/strings 의 `settings.cat.*` 가 주인이다(RM-78 — 영어 화면에서 함께 옮겨진다).
  const CATEGORIES = Object.freeze([
    Object.freeze({ id: 'env', label: str('settings.cat.env'), hint: str('settings.cat.env.hint') }),
    Object.freeze({ id: 'storage', label: str('settings.cat.storage'), hint: str('settings.cat.storage.hint') }),
    Object.freeze({ id: 'models', label: str('settings.cat.models'), hint: str('settings.cat.models.hint') }),
    Object.freeze({ id: 'keys', label: str('settings.cat.keys'), hint: str('settings.cat.keys.hint') }),
    Object.freeze({ id: 'flow', label: str('settings.cat.flow'), hint: str('settings.cat.flow.hint') }),
    Object.freeze({ id: 'theme', label: str('settings.cat.theme'), hint: str('settings.cat.theme.hint') }),
    Object.freeze({ id: 'language', label: str('settings.cat.language'), hint: str('settings.cat.language.hint') })
  ]);
  const ALL_CAT = 'all';

  const sections = [...overlay.querySelectorAll('.settings-section')];
  const navEl = overlay.querySelector('[data-role="nav"]');
  const searchEl = overlay.querySelector('[data-role="search"]');
  const emptyEl = overlay.querySelector('[data-role="empty"]');

  /** 지금 고른 갈래. 검색 중에는 무시한다(검색은 언제나 전부에서 찾는다). */
  let activeCat = ALL_CAT;
  /** 지금 검색어(소문자·앞뒤 공백 제거). 빈 문자열이면 검색하지 않는 상태다. */
  let query = '';

  /** 지금 화면에 낼 수 있는 절인가. 서버가 없으면 서버 전용 절이 여기서 걸린다. */
  const isAvailable = (sec) => sec.dataset.available === '1';

  /**
   * 절을 쓸 수 있게/없게 표시한다. 호출부는 `section.hidden` 을 직접 만지지 않는다 —
   * 최종 보임 여부는 갈래·검색과 함께 applyFilter 가 정한다.
   */
  function setAvailable(sec, on) {
    if (!sec) return;
    if (on) sec.dataset.available = '1'; else delete sec.dataset.available;
    applyFilter();
  }

  /** 검색 대상 문자열. 화면에 보이는 글자 + 절이 밝힌 키워드(`data-keywords`)다. */
  function haystack(sec) {
    return `${sec.textContent} ${sec.dataset.keywords || ''}`.toLowerCase();
  }

  /** 갈래·검색어를 한 번에 적용한다. 이 함수가 절의 `hidden` 을 정하는 **유일한 자리**다. */
  function applyFilter() {
    const searching = query !== '';
    let shown = 0;
    const hitsByCat = new Map(CATEGORIES.map(c => [c.id, 0]));

    for (const sec of sections) {
      const usable = isAvailable(sec);
      const inCat = searching || activeCat === ALL_CAT || sec.dataset.cat === activeCat;
      const hit = !searching || haystack(sec).includes(query);
      const visible = usable && inCat && hit;
      sec.hidden = !visible;
      if (usable && hit) hitsByCat.set(sec.dataset.cat, (hitsByCat.get(sec.dataset.cat) || 0) + 1);
      if (visible) shown += 1;

      // 걸린 줄에 표시를 남긴다. 절 제목·설명만 걸린 경우에는 어느 줄에도 붙지 않는다.
      for (const row of sec.querySelectorAll('.settings-row')) {
        const rowHit = searching && !row.hidden && row.textContent.toLowerCase().includes(query);
        row.classList.toggle('is-hit', rowHit);
      }
    }

    for (const btn of navEl.querySelectorAll('.settings-nav-item')) {
      const id = btn.dataset.cat;
      const count = id === ALL_CAT
        ? [...hitsByCat.values()].reduce((a, b) => a + b, 0)
        : (hitsByCat.get(id) || 0);
      btn.querySelector('.settings-nav-count').textContent = count === 0 ? '' : String(count);
      btn.disabled = count === 0 && !searching;
      // 검색 중에는 갈래가 아니라 `전체` 가 켜진 것으로 보인다 — 실제로 전부에서 찾기 때문이다.
      btn.setAttribute('aria-current', String((searching ? ALL_CAT : activeCat) === id));
    }

    if (emptyEl) {
      emptyEl.hidden = shown > 0;
      emptyEl.textContent = shown > 0 ? ''
        : (searching ? fill('settings.empty.search', { q: searchEl.value.trim() })
          : str('settings.empty.cat'));
    }
  }

  // 옆단은 CATEGORIES 에서 만든다(화면 코드에 갈래를 손으로 적지 않는다).
  for (const cat of [{ id: ALL_CAT, label: str('settings.cat.all'), hint: '' }, ...CATEGORIES]) {
    const btn = doc.createElement('button');
    btn.className = 'settings-nav-item';
    btn.type = 'button';
    btn.dataset.cat = cat.id;
    btn.innerHTML = `<span>${escapeHtml(cat.label)}</span><span class="settings-nav-count"></span>`;
    if (cat.hint) btn.title = cat.hint;
    navEl.appendChild(btn);
    if (cat.hint) {
      const hint = doc.createElement('div');
      hint.className = 'settings-nav-hint';
      hint.textContent = cat.hint;
      navEl.appendChild(hint);
    }
  }
  navEl.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('.settings-nav-item') : null;
    if (!btn) return;
    activeCat = btn.dataset.cat;
    // 갈래를 고르는 것은 "검색을 그만두고 이 묶음을 본다"는 뜻이다.
    if (query) { query = ''; searchEl.value = ''; }
    applyFilter();
  });
  if (searchEl) {
    // ⚠ input 에 건다(change 가 아니다). 설정 검색은 값을 확정하는 것이 아니라 좁혀 가는 것이라
    //   글자마다 결과가 따라와야 한다 — 여기서는 되돌리기도 저장도 일어나지 않는다.
    searchEl.oninput = () => { query = searchEl.value.trim().toLowerCase(); applyFilter(); };
  }
  // 첫 상태를 한 번 맞춘다. 서버 전용 절은 아직 `data-available` 이 없어 여기서 접힌다 —
  // 마크업의 `hidden` 을 뺀 자리를 이 한 줄이 대신한다.
  applyFilter();

  const folderChip = overlay.querySelector('[data-role="folder"]');
  const browserRow = overlay.querySelector('[data-role="browser-row"]');
  const serverRow = overlay.querySelector('[data-role="server-row"]');
  const serverRootChip = overlay.querySelector('[data-role="server-root"]');
  const adminBtns = [...overlay.querySelectorAll('[data-act="open-admin"]')];
  /** 지금 이 브라우저가 서버를 도는 바로 그 기계인가. 서버의 판정과 같은 규칙이다(server.py is_loopback). */
  const isLocalHost = () => {
    const h = (win.location && win.location.hostname) || '';
    return h === 'localhost' || h === '::1' || h.split('.')[0] === '127';
  };
  const subdirInput = overlay.querySelector('[data-role="subdir"]');
  const previewEl = overlay.querySelector('[data-role="preview"]');
  const projectsSection = overlay.querySelector('[data-role="projects-section"]');
  const projectsSubdirInput = overlay.querySelector('[data-role="projects-subdir"]');
  const projectsPreview = overlay.querySelector('[data-role="projects-preview"]');
  const projectsNote = overlay.querySelector('[data-role="projects-note"]');
  const noteEl = overlay.querySelector('[data-role="note"]');
  const pickBtn = overlay.querySelector('[data-act="pick"]');
  const modelsSection = overlay.querySelector('[data-role="models-section"]');
  const modelsDir = overlay.querySelector('[data-role="models-dir"]');
  const modelsSize = overlay.querySelector('[data-role="models-size"]');
  const modelsState = overlay.querySelector('[data-role="models-state"]');
  const modelsFiles = overlay.querySelector('[data-role="models-files"]');
  const modelsNote = overlay.querySelector('[data-role="models-note"]');
  const modelsFetchBtn = overlay.querySelector('[data-act="models-fetch"]');
  const modelsBrowseBtn = overlay.querySelector('[data-act="models-browse"]');
  const modelsSuggest = overlay.querySelector('[data-role="models-suggest"]');
  const llmSection = overlay.querySelector('[data-role="llm-section"]');
  const llmProvider = overlay.querySelector('[data-role="llm-provider"]');
  const llmModel = overlay.querySelector('[data-role="llm-model"]');
  const llmBase = overlay.querySelector('[data-role="llm-base"]');
  const llmKey = overlay.querySelector('[data-role="llm-key"]');
  const llmKeyRow = overlay.querySelector('[data-role="llm-key-row"]');
  const llmKeyState = overlay.querySelector('[data-role="llm-key-state"]');
  const llmNote = overlay.querySelector('[data-role="llm-note"]');
  const llmPickRow = overlay.querySelector('[data-role="llm-pick-row"]');
  const llmPick = overlay.querySelector('[data-role="llm-pick"]');

  /** 제공자별 기본 모델·주소. server.py 의 LLM_DEFAULTS 와 같다(빈 칸의 placeholder 로만 쓴다). */
  const LLM_DEFAULTS = {
    anthropic: { model: 'claude-opus-5', baseUrl: 'https://api.anthropic.com' },
    openai: { model: 'gpt-5', baseUrl: 'https://api.openai.com' },
    ollama: { model: 'llama3.1', baseUrl: 'http://127.0.0.1:11434' }
  };

  /** 바이트 → 사람이 읽는 크기. 용량이 곧 이 항목의 결정 근거라 화면에 늘 함께 선다. */
  function mb(bytes) {
    const n = Number(bytes) || 0;
    return n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`;
  }

  /** 내려받는 중인가. 그동안 버튼을 잠그고 진행률을 note 에 쓴다. */
  let fetching = false;
  /** 폴더 고르기 창이 떠 있는가. 그 약속은 사용자가 고를 때까지 안 끝나므로 그동안 버튼을 잠근다. */
  let browsing = false;

  /**
   * 자세 분석 모델 항목. 서버 모드에서만 보인다 — 파일을 받아 둘 수 있는 것은 서버뿐이다.
   * ⚠ 여기서 모델을 로드하지 않는다. 설정은 "어디에 둘지" 까지이고 쓰는 것은 분석 쪽의 몫이다.
   */
  // @complexity time=O(n)? space=O(n)? cc=34
  async function renderModels() {
    if (!modelsSection) return;
    const active = !!(models && server && server.isActive());
    setAvailable(modelsSection, active);
    if (!active) return;
    const st = await models.getStatus();
    if (!st) {
      if (modelsNote) modelsNote.textContent = str('settings.models.readFail');
      return;
    }
    if (modelsDir && doc.activeElement !== modelsDir) modelsDir.value = st.dir;
    if (modelsSize && doc.activeElement !== modelsSize) modelsSize.value = st.poseModel;
    if (modelsState) {
      modelsState.textContent = st.ready ? str('settings.models.ready') : fill('settings.models.missing', { n: st.missing, size: mb(st.missingBytes) });
      modelsState.classList.toggle('is-off', !st.ready);
    }
    if (modelsFetchBtn) {
      modelsFetchBtn.disabled = fetching || st.ready;
      modelsFetchBtn.textContent = fetching ? str('settings.models.downloading') : (st.ready ? str('settings.models.have') : fill('settings.models.downloadSize', { size: mb(st.missingBytes) }));
    }
    if (modelsFiles) {
      modelsFiles.textContent = st.files
        .filter(f => f.needed || f.present)
        .map(f => `${f.present ? str('settings.models.file.present') : str('settings.models.file.absent')}  ${f.name}  ${mb(f.present ? f.bytes : f.approx)}`)
        .join('\n');
    }
    // 창을 못 띄우는 환경(리눅스에 zenity 도 없는 경우 등)에서는 버튼을 감춘다 — 눌러도 안 되는 버튼은 없느니만 못하다.
    if (modelsBrowseBtn) {
      modelsBrowseBtn.hidden = !st.canChoose;
      modelsBrowseBtn.disabled = fetching || browsing;
      iconLabel(modelsBrowseBtn, 'folder-open', browsing ? str('settings.models.browsing') : str('settings.models.browse'), doc);
    }
    // 추천 위치. 창을 못 띄워도 한 번 눌러 고를 수 있는 길이다.
    if (modelsSuggest) {
      const list = Array.isArray(st.suggestions) ? st.suggestions : [];
      modelsSuggest.hidden = list.length === 0;
      modelsSuggest.innerHTML = '';
      if (list.length) {
        const label = doc.createElement('span');
        label.className = 'settings-label';
        label.textContent = str('settings.models.suggest');
        modelsSuggest.appendChild(label);
      }
      for (const item of list) {
        const b = doc.createElement('button');
        b.type = 'button';
        b.className = item.dir === st.dir ? 'ghost accent' : 'ghost';
        b.textContent = item.label;
        b.title = `${item.dir}\n${item.note}`;
        b.disabled = fetching || browsing;
        b.onclick = () => useDir(item.dir);
        modelsSuggest.appendChild(b);
      }
    }
    if (modelsNote && !fetching && !browsing) {
      modelsNote.textContent = st.ready
        ? fill('settings.models.note.ready', { dir: st.dir })
        : fill('settings.models.note.todo', { dir: st.dir });
    }
  }

  /**
   * 모자란 모델 파일을 **하나씩** 받는다. 20MB 를 통째로 기다리게 하면 멈춘 것처럼 보이기 때문이다.
   * 서버가 이미 있는 파일은 그대로 두므로(cached) 중간에 실패해도 다시 부르면 이어서 받는다.
   */
  async function downloadModels() {
    if (!models || fetching) return;
    fetching = true;
    renderModels();
    try {
      const st = await models.getStatus();
      const todo = st ? st.files.filter(f => f.needed && !f.present) : [];
      for (let i = 0; i < todo.length; i++) {
        const f = todo[i];
        if (modelsNote) modelsNote.textContent = fill('settings.models.progress', { i: i + 1, total: todo.length, name: f.label, size: mb(f.approx) });
        const res = await models.fetchOne(f.key);
        if (!res.ok) {
          fetching = false;
          if (modelsNote) modelsNote.textContent = fill('settings.models.downloadFail', { name: f.label, error: res.error });
          renderModels();
          return;
        }
      }
    } finally {
      fetching = false;
    }
    await renderModels();
    onChange();
  }

  /**
   * 이 폴더를 보관 위치로 삼고, 모자란 것이 있으면 **그대로 이어서 받는다**.
   * 고르기와 받기를 두 번 누르게 하지 않는 것이 이 함수의 목적이다.
   * @param {string} dir
   */
  async function useDir(dir) {
    if (!models) return;
    const st = await models.setConfig({ dir });
    if (!st) {
      if (modelsNote) modelsNote.textContent = str('settings.models.dirFail');
      return;
    }
    await renderModels();
    onChange();
    if (!st.ready) await downloadModels();
  }

  /** LLM 항목. 서버 모드에서만 보인다(키를 브라우저에 둘 수 없으므로 브라우저 모드에서는 이 기능 자체가 없다). */
  async function renderLlm() {
    if (!llmSection) return;
    const active = !!(llm && server && server.isActive());
    setAvailable(llmSection, active);
    if (!active) return;
    const cfg = await llm.getConfig();
    if (!cfg) { if (llmNote) llmNote.textContent = str('settings.llm.readFail'); return; }
    const typing = (el) => el && doc.activeElement === el;
    if (llmProvider && !typing(llmProvider)) llmProvider.value = cfg.provider;
    if (llmModel && !typing(llmModel)) llmModel.value = cfg.model;
    if (llmBase && !typing(llmBase)) llmBase.value = cfg.baseUrl;
    if (llmKeyRow) llmKeyRow.hidden = false;      // 로컬도 LM Studio 처럼 토큰을 요구할 수 있다
    if (llmKeyState) {
      llmKeyState.textContent = cfg.hasKey ? (cfg.keyFromEnv ? str('settings.llm.key.env') : str('settings.llm.key.file')) : (cfg.provider === 'ollama' ? str('settings.llm.key.noneOllama') : str('settings.llm.key.none'));
      llmKeyState.classList.toggle('is-off', !cfg.hasKey);
    }
    if (llmNote) {
      llmNote.textContent = cfg.available
        ? fill('settings.llm.note.using', { provider: cfg.provider, base: cfg.baseUrl, model: cfg.model }) + (cfg.provider === 'ollama' ? str('settings.llm.note.ollamaModel') : '')
        : (cfg.provider === 'ollama'
          ? fill('settings.llm.note.local', { base: cfg.baseUrl })
          : fill('settings.llm.note.noKey', { env: cfg.provider === 'openai' ? 'OPENAI_API_KEY' : 'ANTHROPIC_API_KEY' }));
    }
  }
  const forgetBtn = overlay.querySelector('[data-act="forget"]');

  function isOpen() { return overlay.dataset.open === '1'; }

  /** store 가 아니라 설정·어댑터에서 재도출한다(팝업이 열릴 때와 바뀔 때만). */
  // @complexity time=O(n)? space=O(n)? cc=20
  async function render() {
    // ⚠ 단축키는 **먼저** 그린다. 아래 셋은 서버를 기다리므로(await), 뒤에 두면 서버가 없는
    //   환경에서 목록이 몇 초 뒤에야 나타난다 — 이 절은 서버와 무관하다.
    renderKeys();
    renderThemes();
    renderLanguages();
    renderFlow();
    renderEnv();
    renderHints();
    await renderModels();
    await renderLlm();
    await renderProjects();
    if (server && server.isActive()) { await renderServer(); return; }
    if (browserRow) browserRow.hidden = false;
    if (serverRow) serverRow.hidden = true;
    const setting = getClipSetting();
    const supported = clips.isSupported();
    const folder = supported ? await clips.getFolder() : null;

    if (folderChip) {
      folderChip.textContent = folder ? folder.name : str('settings.storage.unset');
      folderChip.classList.toggle('is-off', !folder);
      folderChip.title = folder ? folder.name : '';
    }
    if (pickBtn) {
      pickBtn.disabled = !supported;
      pickBtn.textContent = folder ? str('settings.storage.pickOther') : str('settings.storage.pick');
    }
    if (forgetBtn) forgetBtn.disabled = !folder;
    if (subdirInput && doc.activeElement !== subdirInput) subdirInput.value = setting.subdir || '';
    if (previewEl) {
      const parts = previewDirParts(setting.subdir, getProjectName());
      previewEl.textContent = `${folder ? folder.name : str('settings.storage.preview.folder')}/${parts.join('/')}/${str('settings.storage.preview.file')}`;
    }
    if (noteEl) {
      noteEl.textContent = !supported
        ? str('settings.storage.unsupported')
        : (folder
          ? str('settings.storage.note.reask')
          : str('settings.storage.note.pick'));
    }
  }

  /** 서버 모드. 폴더는 서버의 루트이고, 변경은 서버의 설정 파일에 남는다(브라우저 저장소는 쓰지 않는다). */
  /**
   * 프로젝트 보관 폴더 절(2026-09-13).
   * ⚠ **서버가 있을 때만 보인다.** 정적 호스팅에서는 파일을 쓸 자리가 없어 지금까지처럼 다운로드로만
   *   돌아가므로, 고칠 수 없는 설정을 보여 주면 거짓말이 된다(모델 절과 같은 규칙).
   */
  async function renderProjects() {
    const active = !!(server && server.isActive());
    setAvailable(projectsSection, active);
    if (!active) return;
    const cfg = await server.getConfig();
    const sub = (cfg && cfg.projectsSubdir) || 'projects';
    if (projectsSubdirInput && doc.activeElement !== projectsSubdirInput) projectsSubdirInput.value = sub;
    if (projectsPreview) {
      projectsPreview.textContent = `${cfg ? cfg.root : str('settings.preview.serverRoot')}/${sub}/${str('settings.projects.preview.file')}.json`;
    }
    if (projectsNote) {
      projectsNote.textContent = cfg
        ? fill('settings.projects.note', { dir: cfg.projectsDir })
        : str('settings.server.readFail');
    }
  }

  async function renderServer() {
    if (browserRow) browserRow.hidden = true;
    if (serverRow) serverRow.hidden = false;
    const cfg = await server.getConfig();
    if (serverRootChip) serverRootChip.textContent = cfg ? cfg.root : str('settings.server.rootFail');
    // ⚠ 관리 화면은 **서버를 도는 기계에서만** 열린다(2026-09-13). 폰에서 눌러 403 을 보게 두지 않는다 —
    //   눌러도 안 되는 버튼은 없느니만 못하다(U-13 과 같은 규칙).
    const local = isLocalHost();
    for (const btn of adminBtns) {
      btn.disabled = !local;
      btn.title = local
        ? str('settings.admin.title')
        : str('settings.admin.remote');
    }
    // ⚠ 서버 모드에서는 칸을 **잠근다.** 바꾸는 자리는 서버의 관리 화면 하나다.
    if (subdirInput) {
      subdirInput.value = cfg ? cfg.subdir : '';
      subdirInput.disabled = true;
      subdirInput.title = str('settings.subdir.title');
    }
    if (previewEl) {
      const parts = previewDirParts(cfg ? cfg.subdir : '', getProjectName());
      previewEl.textContent = `${cfg ? cfg.root : str('settings.preview.serverRoot')}/${parts.join('/')}/${str('settings.storage.preview.file')}`;
    }
    if (noteEl) {
      noteEl.textContent = cfg
        ? fill('settings.storage.note.server', { dir: cfg.dir })
          + (isLocalHost()
            ? str('settings.storage.note.local')
            : str('settings.storage.note.remote'))
        : str('settings.server.readFail');
    }
  }

  function open() {
    overlay.dataset.open = '1';
    // 열 때마다 검색어를 비운다 — 지난번에 찾다 만 말이 남아 있으면 "설정이 사라졌다"로 보인다.
    if (searchEl && searchEl.value) { searchEl.value = ''; query = ''; }
    applyFilter();
    render();
  }

  function close() {
    delete overlay.dataset.open;
  }

  openBtn.onclick = open;
  overlay.addEventListener('click', (e) => {
    const act = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!act) {
      if (e.target === overlay) close();          // 바깥 클릭
      return;
    }
    const kind = act.dataset.act;
    if (kind === 'close') { close(); return; }
    if (kind === 'coach-replay') {
      // 설정 창을 먼저 닫는다 — 말풍선이 가리키는 자리가 창 뒤에 있다.
      close();
      if (coach && typeof coach.replay === 'function') coach.replay();
      return;
    }
    if (kind === 'pick') {
      // ★ await 뒤로 미루지 않는다 — showDirectoryPicker 는 클릭 콜스택 안에서만 열린다.
      clips.pickFolder().then((picked) => {
        if (!picked) return;
        saveClipSetting({ ...getClipSetting(), folderName: picked.name });
        render();
        onChange();
      });
      return;
    }
    if (kind === 'forget') {
      clips.forgetFolder().then(() => {
        saveClipSetting({ ...getClipSetting(), folderName: '' });
        render();
        onChange();
      });
      return;
    }
    if (kind === 'llm-save' && llm) {
      const next = {};
      if (llmProvider) next.provider = llmProvider.value;
      if (llmModel) next.model = llmModel.value.trim();
      if (llmBase) next.baseUrl = llmBase.value.trim();
      if (llmKey && llmKey.value) next.apiKey = llmKey.value;      // 비어 있으면 보내지 않는다(기존 키 유지)
      llm.setConfig(next).then((cfg) => {
        if (llmKey) llmKey.value = '';
        if (!cfg && llmNote) llmNote.textContent = str('settings.llm.saveFail');
        renderLlm();
        onChange();
      });
      return;
    }
    if (kind === 'llm-models' && llm) {
      // 목록은 지금 저장된 설정 기준이다 — 주소·키를 바꿨으면 먼저 저장한다.
      const pending = {};
      if (llmProvider) pending.provider = llmProvider.value;
      if (llmBase) pending.baseUrl = llmBase.value.trim();
      if (llmKey && llmKey.value) pending.apiKey = llmKey.value;
      llm.setConfig(pending).then(() => llm.listModels()).then(({ models, details, error }) => {
        if (llmKey) llmKey.value = '';
        if (llmPick) {
          llmPick.innerHTML = '';
          for (const d of details) {
            const o = doc.createElement('option');
            o.value = d.id;
            o.textContent = d.label;
            llmPick.appendChild(o);
          }
          if (llmModel && models.includes(llmModel.value)) llmPick.value = llmModel.value;
        }
        if (llmPickRow) llmPickRow.hidden = models.length === 0;
        if (llmNote) llmNote.textContent = models.length ? fill('settings.llm.models.found', { n: models.length }) : (error || str('settings.llm.models.empty'));
        if (llmModel && models.length && !models.includes(llmModel.value)) { llmModel.value = models[0]; if (llmPick) llmPick.value = models[0]; }
      });
      return;
    }
    if (kind === 'llm-clear-key' && llm) {
      llm.setConfig({ apiKey: '' }).then(() => { renderLlm(); onChange(); });
      return;
    }
    if (kind === 'models-apply' && models && modelsDir) {
      useDir(modelsDir.value.trim());
      return;
    }
    if (kind === 'models-browse' && models) {
      // ★ 서버가 **사용자 화면**에 네이티브 폴더 고르기 창을 띄운다. 고를 때까지 안 끝나므로 그동안 잠근다.
      browsing = true;
      if (modelsNote) modelsNote.textContent = str('settings.models.browse.opened');
      renderModels();
      models.chooseDir().then(async (res) => {
        browsing = false;
        if (res.ok) {
          await renderModels();
          onChange();
          if (res.status && !res.status.ready) await downloadModels();
          return;
        }
        await renderModels();
        if (modelsNote) {
          modelsNote.textContent = res.canceled
            ? str('settings.models.browse.none')
            : fill('settings.models.browse.fail', { error: res.error });
        }
      });
      return;
    }
    if (kind === 'models-fetch' && models) {
      downloadModels();
      return;
    }
    // 보관 위치(영상·안무표 둘 다)를 정하는 것은 **서버의 일**이다 — 앱은 그 화면으로 보내기만 한다.
    // 여기서 PUT /api/config 를 부르던 두 갈래를 2026-09-13 에 닫았다.
    if (kind === 'open-admin') {
      if (!isLocalHost()) return;
      win.open('/admin', '_blank', 'noopener');
    }
  });
  if (modelsSize && models) {
    modelsSize.onchange = () => {
      models.setConfig({ poseModel: modelsSize.value }).then(() => { renderModels(); onChange(); });
    };
  }
  if (llmPick) llmPick.onchange = () => { if (llmModel) llmModel.value = llmPick.value; };
  if (llmProvider) {
    llmProvider.onchange = () => {
      if (llmPickRow) llmPickRow.hidden = true;
      const d = LLM_DEFAULTS[llmProvider.value] || LLM_DEFAULTS.anthropic;
      if (llmModel) { llmModel.value = d.model; llmModel.placeholder = d.model; }
      if (llmBase) { llmBase.value = d.baseUrl; llmBase.placeholder = d.baseUrl; }
    };
  }
  if (subdirInput) {
    subdirInput.onchange = () => {
      const subdir = subdirInput.value.trim();
      if (server && server.isActive()) {
        server.setConfig({ subdir }).then(() => { render(); onChange(); });
        return;
      }
      saveClipSetting({ ...getClipSetting(), subdir });
      render();
      onChange();
    };
  }
  // ── 단축키 (2026-09-20) ─────────────────────────────────────────────────
  //
  // 그전에는 글쇠가 input/controls.js 에 문자열로 박혀 있어서, 무엇을 듣는지 알려면 코드를 읽어야
  // 했고 바꾸려면 코드를 고쳐야 했다. 여기서는 domain/hotkeys 의 표를 그대로 그리고, 누른 글쇠를
  // 받아 넘기기만 한다 — **무엇을 바꿀 수 있는지의 주인은 도메인 하나다.**
  const keysSection = overlay.querySelector('[data-role="keys-section"]');
  const keysListEl = overlay.querySelector('[data-role="keys-list"]');
  const keysNoteEl = overlay.querySelector('[data-role="keys-note"]');

  /** 지금 글쇠를 받는 중인 동작 id. 빈 문자열이면 받는 중이 아니다. */
  let listeningFor = '';

  /** 지금 표. 게터가 없으면 기본값이다(설정이 없는 테스트도 화면은 그려진다). */
  const hotkeyMap = () => normalizeHotkeys(typeof getHotkeys === 'function' ? getHotkeys() : null);

  function renderKeys() {
    if (!keysListEl) return;
    const map = hotkeyMap();
    keysListEl.textContent = '';
    for (const action of HOTKEY_ACTIONS) {
      const row = doc.createElement('div');
      row.className = 'settings-key-row' + (action.fixed ? ' settings-key-fixed' : '');
      if (listeningFor === action.id) row.classList.add('is-listening');
      row.dataset.id = action.id;

      const main = doc.createElement('div');
      main.className = 'settings-key-main';
      const name = doc.createElement('b');
      name.textContent = action.label;
      const hint = doc.createElement('small');
      hint.textContent = action.hint;
      main.append(name, hint);

      const caps = doc.createElement('div');
      caps.className = 'settings-key-caps';
      const cap = doc.createElement('span');
      cap.className = 'settings-key-cap';
      cap.textContent = listeningFor === action.id ? str('settings.keys.listening') : keysLabel(map[action.id]);
      caps.appendChild(cap);

      row.append(main, caps);

      if (!action.fixed) {
        const btn = doc.createElement('button');
        btn.className = 'ghost';
        btn.type = 'button';
        btn.dataset.act = 'keys-listen';
        btn.textContent = listeningFor === action.id ? str('settings.keys.cancel') : str('settings.keys.change');
        row.appendChild(btn);
      }
      keysListEl.appendChild(row);
    }
    if (keysNoteEl && !listeningFor) keysNoteEl.textContent = '';
  }

  if (keysListEl) {
    keysListEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act="keys-listen"]');
      if (!btn) return;
      const id = btn.closest('.settings-key-row').dataset.id;
      listeningFor = listeningFor === id ? '' : id;
      if (keysNoteEl) {
        keysNoteEl.textContent = listeningFor
          ? str('settings.keys.note.listening')
          : '';
      }
      renderKeys();
    });
  }

  if (keysSection) {
    // ⚠ **캡처 단계**에서 듣는다(세 번째 인자 true). 아래의 `Escape → close` 와 설정 화면 안의
    //   입력칸들이 같은 이벤트를 먼저 가져가면 글쇠를 못 받는다.
    doc.addEventListener('keydown', (e) => {
      if (!listeningFor || !isOpen()) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        listeningFor = '';
        renderKeys();
        return;
      }
      // 조합만 누른 상태(Shift 를 잡고 있는 중 등)는 아직 글쇠가 아니다 — 계속 기다린다.
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;

      const id = listeningFor;
      const key = eventKey(e);
      const ok = checkKey(key);
      if (!ok.ok) {
        if (keysNoteEl) keysNoteEl.textContent = ok.reason;
        return;
      }
      const map = hotkeyMap();
      const taken = ownerOf(map, key, id);
      // ⚠ 한 동작의 글쇠를 **갈아 끼운다**(더하지 않는다). 여럿을 붙이고 싶으면 그 화면을 따로
      //   만들어야 하는데, 그보다 "지금 무엇을 누르면 되나"가 한 줄로 읽히는 편이 낫다.
      const next = setKeys(map, id, [key]);
      saveHotkeys(next);
      listeningFor = '';
      renderKeys();
      if (keysNoteEl) {
        const owner = taken ? (HOTKEY_ACTIONS.find(a => a.id === taken) || {}).label : '';
        keysNoteEl.textContent = owner
          ? fill('settings.keys.note.moved', { key, owner })
          : fill('settings.keys.note.changed', { key });
      }
    }, true);
  }

  // ── 작업 차례 (2026-09-21) ───────────────────────────────────────────────
  //
  // 세어 둔 것을 **사람이 읽을 수 있게** 내놓는 자리다. 기계가 배운 것을 사람이 못 보면 그것을
  // 믿을지 말지 정할 수 없고, 못 믿는 추천은 없느니만 못하다.
  // ⚠ 이 절은 아무것도 바꾸지 않는다(지우기 하나뿐이다). 화면을 움직이는 적응은 만들지 않았다.
  const flowListEl = overlay.querySelector('[data-role="flow-list"]');
  const flowNoteEl = overlay.querySelector('[data-role="flow-note"]');

  /**
   * 기록의 id 를 사람 말로. 모르는 id 는 그대로 보인다(단계가 늘어도 화면이 깨지지 않는다).
   * ⚠ step4~6 은 RM-20 부터 번호 없는 **도구**다 — 열쇠는 그대로라 2026-10-05 의 판정 기록이 끊기지 않는다.
   */
  const FLOW_LABELS = Object.freeze({
    step1: str('settings.flow.step1'), step2: str('settings.flow.step2'), step3: str('settings.flow.step3'),
    step4: str('settings.flow.step4'), step5: str('settings.flow.step5'), step6: str('settings.flow.step6'),
    play: str('settings.flow.play'), tap: str('settings.flow.tap'), tapok: str('settings.flow.tapok'),
    capture: str('settings.flow.capture'), skip: commandById('skip').label, stop: commandById('stop').button
  });
  const flowLabel = (id) => FLOW_LABELS[id] || id;

  function renderFlow() {
    if (!flowListEl) return;
    const rows = typeof flow.top === 'function' ? flow.top(12) : [];
    const total = typeof flow.total === 'function' ? flow.total() : 0;
    flowListEl.textContent = rows.length
      ? rows.map(t => fill('settings.flow.row', { from: flowLabel(t.from), to: flowLabel(t.to), n: t.n })).join('\n')
      : str('settings.flow.empty');
    if (flowNoteEl) flowNoteEl.textContent = total ? fill('settings.flow.total', { n: total }) : '';
  }

  // ── 이 환경 (2026-11-02, RM-27) ──────────────────────────────────────────
  //
  // 표의 주인은 domain/supportMatrix 하나다. 여기서는 탐지 결과를 그 표에 맞춰 줄로 그린다 —
  // 「고장인가, 이 환경에서 원래 안 되는가」를 설정을 열어 바로 가르게 하려는 자리라 **늘 보인다**
  // (서버 전용 절처럼 숨지 않는다. 안 되는 것이 있을수록 더 보여야 한다).
  const envListEl = overlay.querySelector('[data-role="env-list"]');
  const envNotifyBtn = overlay.querySelector('[data-act="env-notify"]');
  const ENV_SYMBOL = Object.freeze({ ok: SYMBOLS.ok, no: SYMBOLS.no, unknown: '?' });

  // @complexity time=O(f·k) space=O(f) cc=8
  function renderEnv() {
    if (!envListEl) return;
    envListEl.textContent = '';
    const caps = typeof getCapabilities === 'function' ? getCapabilities() : null;
    if (!caps) {
      const row = doc.createElement('div');
      row.className = 'settings-env-row';
      row.textContent = str('settings.env.undetected');
      envListEl.appendChild(row);
    } else {
      for (const line of environmentLines(caps)) {
        const row = doc.createElement('div');
        row.className = 'settings-env-row';
        row.dataset.status = line.status;
        row.dataset.id = line.id;
        const sym = doc.createElement('span');
        sym.className = 'settings-env-sym';
        sym.textContent = ENV_SYMBOL[line.status];
        const main = doc.createElement('div');
        main.className = 'settings-env-main';
        const name = doc.createElement('b');
        name.textContent = line.label;
        const why = doc.createElement('small');
        why.textContent = line.status === 'ok' ? str('settings.env.ok')
          : line.status === 'unknown' ? str('settings.env.unknown')
            : line.reasons.join(' / ');
        main.append(name, why);
        row.append(sym, main);
        envListEl.appendChild(row);
      }
    }
    if (envNotifyBtn) {
      const on = !!getSupportNotify();
      envNotifyBtn.textContent = on ? str('settings.env.notify.on') : str('settings.env.notify.off');
      envNotifyBtn.setAttribute('aria-pressed', String(on));
    }
  }

  if (envNotifyBtn) {
    envNotifyBtn.onclick = () => { setSupportNotify(!getSupportNotify()); renderEnv(); };
  }

  // ── 테마 (2026-09-21) ────────────────────────────────────────────────────
  // ⚠ 목록을 여기에 적지 않는다 — domain/themes 의 THEMES 를 그대로 그린다.
  const themeListEl = overlay.querySelector('[data-role="theme-list"]');

  function renderThemes() {
    if (!themeListEl) return;
    const cur = normalizeTheme(getTheme());
    themeListEl.textContent = '';
    for (const theme of THEMES) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'settings-theme' + (theme.id === cur ? ' is-on' : '');
      btn.dataset.id = theme.id;
      // 색 미리보기 — 고르기 전에 무엇이 되는지 보여 준다(이름만으로는 아무도 모른다).
      const swatch = doc.createElement('span');
      swatch.className = 'settings-theme-swatch';
      swatch.dataset.id = theme.id;
      const main = doc.createElement('span');
      const name = doc.createElement('b');
      name.textContent = theme.label;
      const hint = doc.createElement('small');
      hint.textContent = theme.hint;
      main.append(name, hint);
      btn.append(swatch, main);
      btn.onclick = () => { setTheme(theme.id); renderThemes(); };
      themeListEl.appendChild(btn);
    }
  }

  // ── 화면 언어 (2026-12-05, RM-78) ─────────────────────────────────────────
  // ⚠ 목록을 여기에 적지 않는다 — domain/language 의 LANGUAGES 를 그대로 그린다. 고르면 담기만 하고, 지금 화면의
  //   언어(activeLanguage)와 다르면 「새로고침하면 바뀐다」와 새로고침 단추를 보인다. 이미 그린 화면을 다시 그리지 않는다.
  const languageListEl = overlay.querySelector('[data-role="language-list"]');
  const languageNoteEl = overlay.querySelector('[data-role="language-note"]');
  const languageReloadBtn = overlay.querySelector('[data-act="language-reload"]');
  if (languageReloadBtn) languageReloadBtn.onclick = () => reload();

  // @complexity time=O(n) space=O(n) cc=7
  function renderLanguages() {
    if (!languageListEl) return;
    const cur = normalizeLanguage(getLanguage());
    const active = normalizeLanguage(activeLanguage);
    languageListEl.textContent = '';
    for (const lang of LANGUAGES) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'settings-theme' + (lang.id === cur ? ' is-on' : '');
      btn.dataset.id = lang.id;
      btn.lang = lang.htmlLang;
      const name = doc.createElement('b');
      name.textContent = lang.name;
      btn.append(name);
      btn.onclick = () => { setLanguage(lang.id); renderLanguages(); };
      languageListEl.appendChild(btn);
    }
    const pending = cur !== active;
    if (languageReloadBtn) languageReloadBtn.hidden = !pending;
    if (languageNoteEl) {
      languageNoteEl.textContent = pending ? fill('language.pending', { lang: languageInfo(cur).name })
        : (active === 'ko' ? '' : str('language.partial'));
    }
  }

  const flowClearBtn = overlay.querySelector('[data-act="flow-clear"]');
  if (flowClearBtn) {
    flowClearBtn.onclick = () => {
      if (typeof flow.clear === 'function') flow.clear();
      renderFlow();
      if (flowNoteEl) flowNoteEl.textContent = str('settings.flow.cleared');
    };
  }

  // ── 처음 한 번 안내 (RM-19) ──────────────────────────────────────────────
  const hintsResetBtn = overlay.querySelector('[data-act="hints-reset"]');
  const hintsNoteEl = overlay.querySelector('[data-role="hints-note"]');

  // @complexity time=O(1) space=O(1) cc=3
  function renderHints() {
    if (!hintsNoteEl) return;
    const n = typeof hints.count === 'function' ? hints.count() : 0;
    hintsNoteEl.textContent = n > 0 ? fill('settings.coach.hints.seen', { n }) : str('settings.coach.hints.none');
  }
  if (hintsResetBtn) {
    hintsResetBtn.onclick = () => {
      if (typeof hints.reset === 'function') hints.reset();
      renderHints();
      if (hintsNoteEl) hintsNoteEl.textContent = str('settings.coach.hints.restored');
    };
  }

  const keysResetBtn = overlay.querySelector('[data-act="keys-reset"]');
  if (keysResetBtn) {
    keysResetBtn.onclick = () => {
      saveHotkeys(normalizeHotkeys(null));
      listeningFor = '';
      renderKeys();
      if (keysNoteEl) keysNoteEl.textContent = str('settings.keys.note.reset');
    };
  }

  doc.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen() && !listeningFor) close();
  });

  return { open, close, render };
}
