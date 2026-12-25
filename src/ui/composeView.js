// src/ui/composeView.js — 상단 `말로 채우기` 버튼과 그 팝업 (ui 계층)
//
// 신설 파일이다. 흐름은 세 단이고 각 단의 결과를 사용자가 고칠 수 있다:
//   ① 말하거나(`말하기`, 브라우저 음성 인식) 대충 적는다
//   ② `프롬프트 다듬기` — LLM 이 마디·카운트·동작 이름을 명시한 설명으로 고쳐 준다(편집 가능)
//   ③ `안무표 만들기` — LLM 이 스키마(JSON)로 만들고, 표로 미리 본 뒤 `안무표에 채우기`
// LLM 호출은 주입받은 어댑터(adapters/llmServer)가 서버를 거쳐 한다. 여기서는 fetch 를 모른다.
//
// docsHub·settingsView 와 같은 규약 — 자기 DOM·CSS 를 만들고 index.html 은 건드리지 않는다.
// ⚠ 음성 인식(webkitSpeechRecognition)은 크롬 계열에서만 있고, 없으면 `말하기` 버튼이 그 사실을 말한다.

import { cellLabel } from '../domain/choreoPlan.js';
import { fill, str } from '../domain/strings.js';
import { iconLabel, iconLabelHtml, iconHtml, setLabel } from './icon.js';

const STYLE_ID = 'compose-view-style';
const CSS = `
.compose-overlay { position: fixed; inset: 0; z-index: 6000; display: none;
  background: rgba(var(--bg-rgb), 0.72); backdrop-filter: blur(3px); }
.compose-overlay[data-open="1"] { display: block; }
.compose-shell { position: absolute; left: 50%; top: 5vh; transform: translateX(-50%);
  width: min(760px, 96vw); max-height: 90vh; overflow-y: auto; display: grid; gap: var(--sp-3);
  background: var(--bg-2); border: 1px solid rgba(var(--muted-rgb), 0.22); border-radius: var(--r-2);
  box-shadow: var(--shadow); padding: 0 0 14px; }
.compose-head { display: flex; align-items: center; gap: 10px; padding: 10px 14px;
  border-bottom: 1px solid rgba(var(--muted-rgb), 0.16); position: sticky; top: 0; background: var(--bg-2); z-index: 1; }
.compose-head h2 { margin: 0; font-size: var(--fs-4); font-weight: 800; color: var(--text); }
.compose-head .compose-spacer { flex: 1; }
.compose-step { padding: 0 14px; display: grid; gap: 6px; }
/* ⚠ display:grid 가 브라우저 기본 [hidden]{display:none} 을 이긴다(개발 원칙 U-12) — 계획 전부터 3단계 빈 표가 보였다. */
.compose-step[hidden] { display: none; }
.compose-step h3 { margin: 0; font-size: var(--fs-3); color: var(--text); display: flex; align-items: center; gap: var(--sp-2); }
.compose-step h3 .compose-badge { font-size: var(--fs-1); font-weight: 800; color: var(--bg); background: var(--accent);
  border-radius: var(--r-pill); padding: 1px 7px; }
.compose-step textarea { width: 100%; min-height: 84px; resize: vertical; font: inherit; font-size: var(--fs-3);
  line-height: 1.5; color: var(--text); background: var(--bg); border: 1px solid rgba(var(--muted-rgb), 0.22);
  border-radius: var(--r-1); padding: 8px 10px; box-sizing: border-box; }
.compose-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.compose-row .compose-grow { flex: 1; }
.compose-status { font-size: var(--fs-1); color: var(--muted); line-height: 1.45; min-height: 1.4em; }
.compose-status.is-error { color: var(--danger); }
.compose-status.is-busy { color: var(--text); }
.compose-mic.is-on:not(#_) { background: rgba(var(--danger-rgb), 0.25); border-color: rgba(var(--danger-rgb), 0.6); }
.compose-table-wrap { overflow-x: auto; }
.compose-table { border-collapse: collapse; width: 100%; font-size: var(--fs-2); }
.compose-table th, .compose-table td { border: 1px solid rgba(var(--muted-rgb), 0.18); padding: var(--sp-1) var(--sp-2); text-align: left; white-space: nowrap; }
.compose-table th { background: rgba(var(--muted-rgb), 0.10); color: var(--text); font-weight: 700; }
.compose-table tr.is-new td { background: rgba(var(--warn-rgb), 0.10); }
.compose-table td.compose-note { white-space: normal; color: var(--muted); }
.compose-new { display: inline-block; font-size: var(--fs-1); font-weight: 800; color: var(--now); margin-left: 4px; }
.compose-notes { margin: 0; padding-left: 18px; font-size: var(--fs-2); color: var(--text); }
.compose-notes li { margin: 2px 0; }
.compose-model { font-size: var(--fs-1); color: var(--muted); }
`;


/**
 * @typedef {object} ComposeViewDeps
 * @property {HTMLElement} container `말로 채우기` 버튼을 붙일 곳(.top-actions)
 * @property {{
 *   getConfig: () => Promise<{provider:string, model:string, available:boolean}|null>,
 *   refine: (text: string, context: object) => Promise<{ok:true, prompt:string}|{ok:false, error:string}>,
 *   compose: (prompt: string, context: object) => Promise<{ok:true, plan:object}|{ok:false, error:string}>
 * }} llm 서버 중계 어댑터
 * @property {() => {cols:number, rows:number, moves:string[], categories:Record<string,string>}} getContext
 *   모델에게 줄 안무표 맥락(칸 수·행 수·동작 이름·카테고리 키→라벨)
 * @property {(plan: object) => {title:string, items:object[], dropped:object[], notes:string[], rowsNeeded:number, newMoves:string[]}} previewPlan
 * @property {(plan: object, args: {mode:'append'|'replace'}) => any} applyPlan Dirty 를 돌려준다(placed·skipped 포함)
 * @property {(dirty: any) => void} render
 * @property {() => void} [commitHistory]
 * @property {() => number} [getCols]
 * @property {() => boolean} [hasPlacements] 지금 보드에 배치가 있는가(덮어쓰기 선택지를 보여 줄지)
 * @property {Window} [win]
 * @property {Document} [doc]
 */

/**
 * @param {ComposeViewDeps} deps
 * @returns {{ open(): void, close(): void }}
 */
// @complexity time=O(1) space=O(1) cc=5
export function createComposeView(deps) {
  const {
    container, llm, getContext, previewPlan, applyPlan, render,
    commitHistory = () => {}, getCols = () => 8, hasPlacements = () => false,
    win = window, doc = document
  } = deps;

  if (!doc.getElementById(STYLE_ID)) {
    const style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    doc.head.appendChild(style);
  }

  const openBtn = doc.createElement('button');
  openBtn.id = 'composeOpenBtn';
  openBtn.className = 'ghost accent';
  openBtn.type = 'button';
  iconLabel(openBtn, 'sparkles', str('compose.title'), doc);
  openBtn.title = str('compose.open.title');
  if (container) container.appendChild(openBtn);

  const overlay = doc.createElement('div');
  overlay.className = 'compose-overlay';
  overlay.innerHTML = `
    <div class="compose-shell" role="dialog" aria-modal="true" aria-label="${esc(str('compose.title'))}">
      <div class="compose-head">
        <h2>${esc(str('compose.title'))}</h2>
        <button class="help-q" type="button" data-help="compose" aria-label="${esc(str('compose.help.aria'))}" title="${esc(str('markup.helpQ.title'))}">?</button>
        <span class="compose-model" data-role="model"></span>
        <span class="compose-spacer"></span>
        <button class="ghost" data-act="close" type="button">${iconLabelHtml('x', str('compose.close'))}</button>
      </div>

      <section class="compose-step">
        <h3><span class="compose-badge">1</span>${esc(str('compose.step1'))}</h3>
        <textarea data-role="raw" placeholder="${esc(str('compose.raw.placeholder'))}"></textarea>
        <div class="compose-row">
          <button class="ghost compose-mic" data-act="mic" type="button" title="${esc(str('compose.mic.title'))}">${iconLabelHtml('mic', str('compose.mic'))}</button>
          <button class="ghost" data-act="clear-raw" type="button">${esc(str('compose.clearRaw'))}</button>
          <span class="compose-grow"></span>
          <button class="primary" data-act="refine" type="button"><span class="lbl">${esc(str('compose.refine'))}</span>${iconHtml('arrow-right')}</button>
        </div>
        <div class="compose-status" data-role="status1"></div>
      </section>

      <section class="compose-step">
        <h3><span class="compose-badge">2</span>${esc(str('compose.step2'))}</h3>
        <textarea data-role="prompt" placeholder="${esc(str('compose.prompt.placeholder'))}"></textarea>
        <div class="compose-row">
          <span class="compose-grow"></span>
          <button class="primary" data-act="compose" type="button"><span class="lbl">${esc(str('compose.compose'))}</span>${iconHtml('arrow-right')}</button>
        </div>
        <div class="compose-status" data-role="status2"></div>
      </section>

      <section class="compose-step" data-role="preview-section" hidden>
        <h3><span class="compose-badge">3</span>${esc(str('compose.step3'))}</h3>
        <div class="compose-table-wrap"><table class="compose-table"><thead>
          <tr><th>#</th><th>${esc(str('compose.col.start'))}</th><th>${esc(str('compose.col.length'))}</th><th>${esc(str('compose.col.move'))}</th><th>${esc(str('compose.col.category'))}</th><th>${esc(str('compose.col.note'))}</th></tr>
        </thead><tbody data-role="rows"></tbody></table></div>
        <ul class="compose-notes" data-role="notes"></ul>
        <div class="compose-row">
          <label class="compose-status"><input type="radio" name="composeMode" value="append" checked /> ${esc(str('compose.mode.append'))}</label>
          <label class="compose-status" data-role="replace-label"><input type="radio" name="composeMode" value="replace" /> ${esc(str('compose.mode.replace'))}</label>
          <span class="compose-grow"></span>
          <button class="primary special" data-act="apply" type="button">${esc(str('compose.apply'))}</button>
        </div>
        <div class="compose-status" data-role="status3"></div>
      </section>
    </div>`;
  doc.body.appendChild(overlay);

  const q = (sel) => overlay.querySelector(sel);
  const rawEl = q('[data-role="raw"]');
  const promptEl = q('[data-role="prompt"]');
  const status1 = q('[data-role="status1"]');
  const status2 = q('[data-role="status2"]');
  const status3 = q('[data-role="status3"]');
  const modelEl = q('[data-role="model"]');
  const previewSection = q('[data-role="preview-section"]');
  const rowsEl = q('[data-role="rows"]');
  const notesEl = q('[data-role="notes"]');
  const replaceLabel = q('[data-role="replace-label"]');
  const micBtn = q('[data-act="mic"]');
  const refineBtn = q('[data-act="refine"]');
  const composeBtn = q('[data-act="compose"]');
  const applyBtn = q('[data-act="apply"]');

  /** 마지막으로 서버가 준 플랜. 미리보기와 채우기가 같은 것을 본다. */
  let lastPlan = null;
  let busy = false;

  function setStatus(el, text, kind = '') {
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('is-error', kind === 'error');
    el.classList.toggle('is-busy', kind === 'busy');
  }

  function setBusy(on) {
    busy = on;
    for (const b of [refineBtn, composeBtn, applyBtn]) if (b) b.disabled = on;
  }

  function isOpen() { return overlay.dataset.open === '1'; }

  // ── 음성 인식 ────────────────────────────────────────────────────────────
  const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition || null;
  let recognizer = null;
  /** 인식이 켜지기 전의 텍스트. 중간 결과는 이 뒤에 덧붙여 보여 주고, 확정되면 그 자리에 굳는다. */
  let baseText = '';
  let finalText = '';

  // @complexity time=O(1) space=O(1) cc=4
  function stopMic() {
    if (recognizer) { try { recognizer.stop(); } catch { /* 이미 멈춤 */ } }
    recognizer = null;
    if (micBtn) { micBtn.classList.remove('is-on'); iconLabel(micBtn, 'mic', str('compose.mic'), doc); }
  }

  // @complexity time=O(1) space=O(1) cc=5
  function startMic() {
    if (!SpeechCtor) { setStatus(status1, str('compose.noSpeech'), 'error'); return; }
    const rec = new SpeechCtor();
    rec.lang = 'ko-KR';
    rec.continuous = true;
    rec.interimResults = true;
    baseText = rawEl.value ? rawEl.value.replace(/\s+$/, '') + ' ' : '';
    finalText = '';
    rec.onresult = (ev) => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        if (r.isFinal) finalText += r[0].transcript + ' ';
        else interim += r[0].transcript;
      }
      rawEl.value = baseText + finalText + interim;
    };
    rec.onerror = (ev) => {
      setStatus(status1, ev && ev.error === 'not-allowed'
        ? str('compose.mic.denied')
        : fill('compose.mic.error', { error: ev && ev.error }), 'error');
      stopMic();
    };
    rec.onend = () => { if (recognizer === rec) stopMic(); };
    recognizer = rec;
    try { rec.start(); } catch (e) { setStatus(status1, fill('compose.mic.startFail', { error: e && e.message }), 'error'); stopMic(); return; }
    micBtn.classList.add('is-on');
    iconLabel(micBtn, 'square', str('compose.mic.stop'), doc);
    setStatus(status1, str('compose.mic.listening'), 'busy');
  }

  // ── 단계 ────────────────────────────────────────────────────────────────

  // @complexity time=O(1) space=O(1) cc=4
  async function refreshModel() {
    const cfg = await llm.getConfig();
    if (!modelEl) return;
    if (!cfg) { modelEl.textContent = str('compose.model.noServer'); return; }
    modelEl.textContent = cfg.available
      ? `${cfg.provider} · ${cfg.model}`
      : fill('compose.model.noKey', { provider: cfg.provider, model: cfg.model });
  }

  async function refine() {
    if (busy) return;
    stopMic();
    const text = rawEl.value.trim();
    if (!text) { setStatus(status1, str('compose.raw.empty'), 'error'); return; }
    setBusy(true);
    setStatus(status1, str('compose.refining'), 'busy');
    const r = await llm.refine(text, getContext());
    setBusy(false);
    if (!r.ok) { setStatus(status1, r.error, 'error'); return; }
    promptEl.value = r.prompt;
    setStatus(status1, str('compose.refined'));
    promptEl.focus();
  }

  async function compose() {
    if (busy) return;
    const prompt = promptEl.value.trim();
    if (!prompt) { setStatus(status2, str('compose.prompt.empty'), 'error'); return; }
    setBusy(true);
    setStatus(status2, str('compose.composing'), 'busy');
    const r = await llm.compose(prompt, getContext());
    setBusy(false);
    if (!r.ok) { setStatus(status2, r.error, 'error'); return; }
    lastPlan = r.plan;
    renderPreview();
    setStatus(status2, fill('compose.composed', { n: (r.plan.moves || []).length }));
  }

  function renderPreview() {
    if (!lastPlan) { previewSection.hidden = true; return; }
    const p = previewPlan(lastPlan);
    const cols = getCols();
    rowsEl.innerHTML = '';
    p.items.forEach((it, i) => {
      const tr = doc.createElement('tr');
      if (it.created) tr.className = 'is-new';
      tr.innerHTML =
        `<td>${i + 1}</td><td>${esc(cellLabel(it.row, it.index, cols))}</td><td>${it.length}c</td>`
        + `<td>${esc(it.name)}${it.created ? '<span class="compose-new">' + esc(str('compose.newMove')) + '</span>' : ''}</td>`
        + `<td>${esc(it.category)}</td><td class="compose-note">${esc(it.note)}</td>`;
      rowsEl.appendChild(tr);
    });
    notesEl.innerHTML = '';
    const lines = [];
    if (p.title) lines.push(fill('compose.note.title', { title: p.title }));
    if (p.rowsNeeded > 0) lines.push(fill('compose.note.lastBar', { bar: `${cols}x${p.rowsNeeded}` }));
    if (p.newMoves.length) lines.push(fill('compose.note.newMoves', { n: p.newMoves.length, list: p.newMoves.join(', ') }));
    for (const d of p.dropped) lines.push(fill('compose.note.dropped', { name: d.name, reason: d.reason }));
    for (const n of p.notes) lines.push(fill('compose.note.model', { note: n }));
    for (const line of lines) {
      const li = doc.createElement('li');
      li.textContent = line;
      notesEl.appendChild(li);
    }
    if (replaceLabel) replaceLabel.hidden = !hasPlacements();
    previewSection.hidden = false;
    setStatus(status3, p.items.length ? '' : str('compose.nothing'), p.items.length ? '' : 'error');
    if (applyBtn) applyBtn.disabled = p.items.length === 0;
  }

  function apply() {
    if (busy || !lastPlan) return;
    const modeEl = overlay.querySelector('input[name="composeMode"]:checked');
    const mode = modeEl && modeEl.value === 'replace' && hasPlacements() ? 'replace' : 'append';
    const { placed = 0, skipped = 0, ...dirty } = applyPlan(lastPlan, { mode }) || {};
    render(dirty);
    commitHistory();
    setStatus(status3, `${fill('compose.placed', { n: placed })}${skipped ? fill('compose.skipped', { n: skipped }) : ''}. ${str('compose.undoHint')}`);
    if (placed) close();
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function open() {
    overlay.dataset.open = '1';
    refreshModel();
    rawEl.focus();
  }

  function close() {
    stopMic();
    delete overlay.dataset.open;
  }

  openBtn.onclick = open;
  overlay.addEventListener('click', (e) => {
    const act = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!act) { if (e.target === overlay) close(); return; }
    switch (act.dataset.act) {
      case 'close': close(); break;
      case 'mic': recognizer ? stopMic() : startMic(); break;
      case 'clear-raw': rawEl.value = ''; setStatus(status1, ''); break;
      case 'refine': refine(); break;
      case 'compose': compose(); break;
      case 'apply': apply(); break;
      default: break;
    }
  });
  doc.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) close(); });

  return { open, close };
}
