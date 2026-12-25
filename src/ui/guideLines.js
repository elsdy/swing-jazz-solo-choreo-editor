// src/ui/guideLines.js — 영상 패널 · 연습 줄의 안내 줄 문구를 고르는 순수 함수 (ui 계층, RM-19)
//
// 늘 떠 있던 안내 문장 열넷(사이드바 셋 · 영상 패널 열하나)은 한 번 읽으면 그다음부터 소음이었다 —
// 받아 적기 안내는 네 문장짜리 문단이었다. 이제 **평소에는 빈 글**이고, 막혔을 때의 경고(BPM 먼저 ·
// 박자 밀림 · 보정점 순서 · 자르기 실패)와 살아 있는 값(보정점 목록 · 탭으로 잰 BPM · 고른 대목의 초)만 뜬다.
// 걷은 설명은 버튼 툴팁(index.html 의 title)과 「처음 한 번」 안내(ui/onceHint.js)로 옮겼다.
//
// ⚠ 여기는 **문구만** 고른다. DOM 을 모르고 store 도 모른다 — 뷰(videoPanel · poseView · practiceBar)가
//   잰 값을 넘기고 돌려받은 글을 적는다. 그래서 시험이 DOM 없이 「평소에 비는가 · 막혔을 때만 경고인가」를 잰다.
// ⚠ 돌려주는 모양은 `{ text, tone }` 하나다. tone 은 'warn'(막힘 · 실패) · 'info'(살아 있는 값) · ''(빈 글).

import { fill, str } from '../domain/strings.js';

/** @typedef {{ text: string, tone: 'warn'|'info'|'' }} Guide */

/** 빈 안내 — 평소의 모양. */
export const QUIET = Object.freeze({ text: '', tone: '' });

const warn = (text) => ({ text, tone: 'warn' });
const info = (text) => ({ text, tone: 'info' });

/** `③ 받아 적기` — 박자가 없으면 받을 수 없다. 이 한 줄이 「왜 버튼이 죽었나」의 답이다. */
// 글자는 표(guide.needBpm)에 있고 읽을 때마다 고른 언어로 — 모듈을 불러올 때 굳히지 않는다(RM-84).
// @complexity time=O(1) space=O(1) cc=1
export const needBpmText = () => str('guide.needBpm');

/**
 * 받아 적기 안내. 평소(박자 있음 · 안 받는 중)에는 빈 글이다. 「몇 초부터 받는 중」은 상태줄이 말한다.
 * @param {{
 *   ready: boolean,
 *   running: boolean,
 *   drift?: { state?: string, bpmEstimate?: number, mean?: number } | null,
 *   bpm?: number,
 *   formatBpm?: (bpm: number) => string
 * }} s
 * @returns {Guide}
 */
// @complexity time=O(1) space=O(1) cc=8
export function captureGuide(s) {
  if (!s.ready) return warn(needBpmText());
  if (!s.running) return QUIET;
  const report = s.drift || {};
  const fmt = s.formatBpm || ((b) => String(b));
  if (report.state === 'fast' || report.state === 'slow') {
    const est = report.bpmEstimate ? fill('guide.capture.estimate', { bpm: fmt(report.bpmEstimate) }) : '';
    return warn((report.state === 'fast' ? fill('guide.capture.fast', { bpm: fmt(s.bpm), est }) : fill('guide.capture.slow', { bpm: fmt(s.bpm), est })));
  }
  if (report.state === 'lag') {
    return warn((report.mean > 0 ? fill('guide.capture.late', { n: Math.abs(report.mean).toFixed(2) }) : fill('guide.capture.early', { n: Math.abs(report.mean).toFixed(2) })));
  }
  return QUIET;
}

/**
 * 마이크 줄. 오류 · 다시 켜는 중 · 지금 붙을 이름만 말한다. 「듣는 중」은 상태줄 · 엄지 바가 말한다.
 * @param {{ error?: string, ready: boolean, wanted: boolean, listening: boolean,
 *   heard?: { name: string, heard: string, needsLlm?: boolean } | null }} s
 * @returns {Guide}
 */
// @complexity time=O(1) space=O(1) cc=7
export function voiceGuide(s) {
  if (s.error) return warn(s.error);
  if (!s.ready || !s.wanted) return QUIET;
  if (!s.listening) return warn(str('guide.voice.paused'));
  if (s.heard) {
    return info(s.heard.needsLlm
      ? fill('guide.voice.llm', { heard: s.heard.heard })
      : fill('guide.voice.known', { name: s.heard.name }));
  }
  return QUIET;
}

/**
 * 두 점 앵커 줄. 첫 점을 찍은 뒤에만 「다음 점」을 안내한다 — 그것은 설명이 아니라 진행 중인 상태다.
 * @param {{ points: number, needed: number, firstLabel?: string }} s
 *   firstLabel: 첫 지점의 `8x1의 1카운트 = 0:12.3` 꼴(뷰가 만든다)
 * @returns {Guide}
 */
// @complexity time=O(1) space=O(1) cc=2
export function markGuide(s) {
  if (!s.points) return QUIET;
  return info(fill('guide.mark.next', { points: s.points, needed: s.needed, first: s.firstLabel || '' }));
}

/**
 * 탭 줄. 두드린 것이 둘 미만이면 빈 글이고, 그 뒤로는 잰 값(뷰가 만든 문장)이다. 간격을 못 읽으면 경고.
 * @param {{ taps: number, measured?: string|null }} s measured: `탭 4번 → 120 BPM · …`, 못 읽었으면 null
 * @returns {Guide}
 */
// @complexity time=O(1) space=O(1) cc=3
export function tapGuide(s) {
  if (s.taps < 2) return QUIET;
  if (s.measured === null || s.measured === undefined) return warn(str('guide.tap.unread'));
  return info(s.measured);
}

/**
 * 보정점 줄. 순서가 어긋나 거부됐을 때만 경고, 찍힌 점이 있으면 그 목록, 그 밖에는 빈 글.
 * @param {{ rejected: boolean, listed?: string }} s listed: `8x3의 1카운트 = 0:20.0 · …`(뷰가 만든다)
 * @returns {Guide}
 */
// @complexity time=O(1) space=O(1) cc=3
export function pointGuide(s) {
  if (s.rejected) return warn(str('guide.point.rejected'));
  if (s.listed) return info(s.listed);
  return QUIET;
}

/** 잘라내기가 **환경 때문에** 안 되는 이유 — 사용자가 짐작할 수 없는 것만 말한다. */
// 값은 읽을 때마다 표에서 — 게터라 모듈을 불러올 때 글자가 굳지 않는다(RM-84).
export const TRIM_BLOCKED_TEXT = Object.freeze({
  get 'not-file'() { return str('guide.trim.notFile'); },
  get 'no-server'() { return str('guide.trim.noServer'); },
  get 'no-ffmpeg'() { return str('guide.trim.noFfmpeg'); },
  get 'not-stored'() { return str('guide.trim.notStored'); },
});

/**
 * 잘라내기 줄. 실패 → 경고, 도는 중 → 진행, 환경 막힘 → 경고. 준비됐거나 In/Out 을 아직 안 찍었으면 빈 글
 * (그 설명은 버튼 툴팁에 있다).
 * @param {{ state: string, error?: string }} s
 * @returns {Guide}
 */
// @complexity time=O(1) space=O(1) cc=4
export function trimGuide(s) {
  if (s.error && s.state !== 'busy') return warn(fill('guide.trim.failed', { error: s.error }));
  if (s.state === 'busy') return info(str('guide.trim.busy'));
  if (TRIM_BLOCKED_TEXT[s.state]) return warn(TRIM_BLOCKED_TEXT[s.state]);
  return QUIET;
}

/**
 * 고른 대목 내보내기 줄(RM-31). 고른 것이 없으면 빈 글. 고른 뒤에는 — 박자 없음 · 영상 밖 · 환경 막힘은 경고,
 * 준비됐으면 뷰가 계산한 초 구간(info), 도는 중이면 진행.
 * @param {{ state: string, error?: string, selected: boolean, selectionLabel?: string, readyText?: string }} s
 * @returns {Guide}
 */
// @complexity time=O(1) space=O(1) cc=9
export function exportGuide(s) {
  if (s.error && s.state !== 'busy') return warn(fill('guide.export.failed', { error: s.error }));
  if (s.state === 'busy') return info(str('guide.export.busy'));
  if (!s.selected || s.state === 'no-selection') return QUIET;
  if (s.state === 'ready') return info(s.readyText || '');
  const head = s.selectionLabel ? fill('guide.export.head', { sel: s.selectionLabel }) : '';
  if (s.state === 'no-tempo') return warn(head + str('guide.export.noTempo'));
  if (s.state === 'outside') return warn(head + str('guide.export.outside'));
  if (TRIM_BLOCKED_TEXT[s.state]) return warn(head + TRIM_BLOCKED_TEXT[s.state]);
  return QUIET;
}

/**
 * 마커 줄. 순서가 어긋나 거부됐으면 경고, In~Out 이 있으면 「어디에 맵핑되나」(살아 있는 값), 없으면 빈 글.
 * @param {{ rejected: boolean, hasRange: boolean, target?: string }} s target: 뷰가 만든 `선택: … ← In~Out 을 여기에 맵핑합니다.`
 * @returns {Guide}
 */
// @complexity time=O(1) space=O(1) cc=3
export function markerGuide(s) {
  if (s.rejected) return warn(str('guide.marker.rejected'));
  if (s.hasRange && s.target) return info(s.target);
  return QUIET;
}

/** 자세 분석이 **환경 때문에** 안 되는 이유. 준비됐을 때의 설명은 버튼 툴팁 · 처음 한 번 안내로 갔다. */
export const POSE_BLOCKED_TEXT = Object.freeze({
  get 'no-server'() { return str('guide.pose.noServer'); },
  get 'no-model'() { return str('guide.pose.noModel'); },
  get 'not-file'() { return str('guide.pose.notFile'); },
  get 'not-loaded'() { return str('guide.pose.notLoaded'); },
});

/**
 * 자세 분석 줄. 실패 → 경고, 도는 중 · 끝난 요약 · 따라 그리는 중 → 뷰가 만든 글(info), 막힘 → 경고, 준비됨 → 빈 글.
 * @param {{ state: string, error?: string, live?: boolean, why: string, text?: string }} s
 *   text: 도는 중 · 끝난 뒤 · 따라 그리기의 글(뷰가 잰 값으로 만든다)
 * @returns {Guide}
 */
// @complexity time=O(1) space=O(1) cc=6
export function poseGuide(s) {
  if (s.state === 'error') return warn(fill('guide.pose.failed', { error: s.error || '' }));
  if (s.state === 'running' || s.state === 'done' || s.live) return info(s.text || '');
  if (POSE_BLOCKED_TEXT[s.why]) return warn(POSE_BLOCKED_TEXT[s.why]);
  return QUIET;
}

/**
 * 연습 조작 줄. 박자가 없으면 경고(마디 반복이 죽는 까닭), 반복 중이면 그 구간(info), 평소에는 빈 글.
 * @param {{ ready: boolean, text?: string }} s text: 반복 중인 구간의 글(뷰가 만든다), 없으면 빈 글
 * @returns {Guide}
 */
// @complexity time=O(1) space=O(1) cc=3
export function practiceGuide(s) {
  if (!s.ready) return warn(str('guide.practice.needBpm'));
  if (s.text) return info(s.text);
  return QUIET;
}

/**
 * 안내 줄 엘리먼트에 적는다 — 열한 줄이 같은 꼴로 색을 바꾼다.
 * @param {HTMLElement|null} el
 * @param {Guide} guide
 * @param {string} errorClass 경고일 때 붙일 클래스(domContract 의 CLS.isError)
 */
// @complexity time=O(1) space=O(1) cc=3
export function applyGuide(el, guide, errorClass) {
  if (!el) return;
  el.textContent = guide.text;
  el.hidden = !guide.text;
  if (errorClass) el.classList.toggle(errorClass, guide.tone === 'warn');
}
