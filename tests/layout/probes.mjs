// tests/layout/probes.mjs — 화면 배치 회귀 시험(RM-79)이 **브라우저 안에서** 재는 함수들.
//
// ⚠ 이 함수들은 page.evaluate 로 브라우저에 글자째 건너간다. 그래서 모듈의 다른 이름을 부르지 못한다 —
//   함수 하나가 제 안에서 다 끝나야 하고, 바깥 값은 인자 하나(객체)로만 받는다.
//
// 모든 함수는 「찾은 것(finding)」 배열을 돌려준다: { check, where, value, detail }.
//   check  무엇을 쟀나(아래 다섯 갈래) · where  어디(요소를 가리키는 짧은 이름 — 시험의 알려진 실패 표가 이것으로 맞춘다)
//   value  잰 값(px) · detail  사람이 읽을 한 줄
// 갈래:
//   overflowX     문서 가로 넘침 — 폰에서 옆으로 밀리는 화면(document scrollWidth > 화면 폭)
//   clipped       단추 · 입력칸이 화면이나 잘라 내는 조상(overflow hidden/clip) 밖으로 나가 보이지도 눌리지도 않음
//                 (가로로 스크롤되는 조상 안이면 손가락으로 닿으니 세지 않는다)
//   overlap       한 칸 안의 형제 패널끼리 겹침 — 위에 그려진 것이 밑의 단추를 가린다
//   trackCollapse 격자 줄이 그 안의 칸보다 훨씬 낮게 접힘(높이 2px 같은 짜부라진 영상 칸) — 다음 줄이 그 위로 올라탄다
//   printVisible  인쇄에서 숨어야 할 손잡이 · 단추가 종이에 보임
//   noteClipped   비고 칸 글자가 칸 폭보다 길어 잘림

/** 브라우저 안에서: 요소를 사람이 읽을 짧은 이름으로. id 가 있으면 #id, 없으면 가까운 id 조상 + 태그.클래스.
 *  시험이 addInitScript 로 window.__layoutName 에 심는다 — 아래 함수들은 그 이름으로 부른다. */
export const NAME_INIT_SCRIPT = `window.__layoutName = function (el) {
  if (!el || el.nodeType !== 1) return '?';
  if (el.id) return '#' + el.id;
  const own = el.tagName.toLowerCase() + (el.classList.length ? '.' + [...el.classList].slice(0, 2).join('.') : '');
  let p = el.parentElement;
  while (p && !p.id) p = p.parentElement;
  return (p ? '#' + p.id + ' ' : '') + own;
};`;

/**
 * 문서 가로 넘침과 잘린 단추 · 입력칸.
 * @param {object} [_arg] 쓰지 않는다(같은 꼴로 부르려고 둔다)
 */
// @complexity time=O(n·d) space=O(n) cc=14
export function probeOverflowAndClipped() {
  const __name = window.__layoutName;
  const out = [];
  const iw = window.innerWidth;
  const sw = document.documentElement.scrollWidth;
  if (sw > iw + 1) out.push({ check: 'overflowX', where: 'document', value: sw - iw, detail: `scrollWidth ${sw} > 화면 폭 ${iw}` });
  const seen = new Set();
  for (const el of document.querySelectorAll('button, input:not([type=hidden]), select, textarea')) {
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    let left = 0; let right = iw; let scrollable = false;
    for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && a.scrollWidth > a.clientWidth + 1) { scrollable = true; break; }
      if (cs.overflowX === 'hidden' || cs.overflowX === 'clip') {
        const ar = a.getBoundingClientRect();
        left = Math.max(left, ar.left); right = Math.min(right, ar.right);
      }
      if (cs.position === 'fixed') break;
    }
    if (scrollable) continue;
    const past = Math.round(Math.max(r.right - right, left - r.left));
    if (past <= 1) continue;
    const where = __name(el);
    if (seen.has(where)) continue;
    seen.add(where);
    out.push({ check: 'clipped', where, value: past, detail: `${where} 가 보이는 자리 [${Math.round(left)}, ${Math.round(right)}] 밖으로 ${past}px (상자 ${Math.round(r.left)}~${Math.round(r.right)})` });
  }
  return out;
}

/**
 * 칸(container) 안의 형제끼리 겹침. absolute · fixed 인 형제는 일부러 띄운 것이라 세지 않는다.
 * @param {{ containers: string[] }} arg
 */
// @complexity time=O(c·k^2) space=O(k) cc=10
export function probeSiblingOverlap(arg) {
  const __name = window.__layoutName;
  const out = [];
  for (const sel of arg.containers) {
    for (const box of document.querySelectorAll(sel)) {
      if (!box.checkVisibility({ checkVisibilityCSS: true })) continue;
      const kids = [...box.children].filter((k) => {
        const cs = getComputedStyle(k);
        if (cs.position === 'absolute' || cs.position === 'fixed') return false;
        if (!k.checkVisibility({ checkVisibilityCSS: true })) return false;
        const r = k.getBoundingClientRect();
        return r.width >= 1 && r.height >= 1;
      }).map((k) => ({ k, r: k.getBoundingClientRect() }));
      for (let i = 0; i < kids.length; i++) {
        for (let j = i + 1; j < kids.length; j++) {
          const a = kids[i].r; const b = kids[j].r;
          const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          if (h > 2 && w > 2) {
            const where = `${__name(kids[i].k)} ↔ ${__name(kids[j].k)}`;
            out.push({ check: 'overlap', where, value: Math.round(h), detail: `${sel} 안에서 ${where} 가 세로 ${Math.round(h)}px · 가로 ${Math.round(w)}px 겹침` });
          }
        }
      }
    }
  }
  return out;
}

/**
 * 격자 줄 접힘: 칸(container)의 줄 높이가 그 줄에서 시작하는 형제의 실제 높이보다 10px 넘게 낮은 것.
 * @param {{ containers: string[] }} arg
 */
// @complexity time=O(c·k·t) space=O(t) cc=11
export function probeTrackCollapse(arg) {
  const __name = window.__layoutName;
  const out = [];
  for (const sel of arg.containers) {
    for (const box of document.querySelectorAll(sel)) {
      if (!box.checkVisibility({ checkVisibilityCSS: true })) continue;
      const cs = getComputedStyle(box);
      if (cs.display !== 'grid') continue;
      const tracks = cs.gridTemplateRows.split(' ').map(parseFloat).filter((x) => Number.isFinite(x));
      const gap = parseFloat(cs.rowGap) || 0;
      const br = box.getBoundingClientRect();
      let top = br.top + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.paddingTop) || 0) - box.scrollTop;
      const starts = tracks.map((t) => { const s = top; top += t + gap; return s; });
      for (const k of box.children) {
        const kcs = getComputedStyle(k);
        if (kcs.position === 'absolute' || kcs.position === 'fixed') continue;
        if (!k.checkVisibility({ checkVisibilityCSS: true })) continue;
        const r = k.getBoundingClientRect();
        const i = starts.findIndex((s) => Math.abs(s + (parseFloat(kcs.marginTop) || 0) - r.top) < 1.5);
        if (i < 0) continue;
        if (r.height > tracks[i] + 10) {
          out.push({ check: 'trackCollapse', where: __name(k), value: Math.round(r.height - tracks[i]),
            detail: `${sel} 의 ${i + 1}번째 줄이 ${tracks[i].toFixed(1)}px 인데 그 줄의 ${__name(k)} 는 ${Math.round(r.height)}px — 다음 줄이 그 위로 올라탄다` });
        }
      }
    }
  }
  return out;
}

/**
 * 인쇄(print 미디어)에서 보이면 안 되는 것: 단추 · 입력칸 · 손잡이(.resize-divider 와 이름에 handle · grip 이 든 것).
 * @param {object} [_arg] 쓰지 않는다(같은 꼴로 부르려고 둔다)
 */
// @complexity time=O(n) space=O(n) cc=6
export function probePrintVisible() {
  const __name = window.__layoutName;
  const out = [];
  const seen = new Set();
  const sel = 'button, input:not([type=hidden]), select, textarea, .resize-divider, [class*="handle"], [class*="grip"]';
  for (const el of document.querySelectorAll(sel)) {
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const where = __name(el);
    if (seen.has(where)) continue;
    seen.add(where);
    out.push({ check: 'printVisible', where, value: Math.round(r.height), detail: `인쇄에 ${where} (${Math.round(r.width)}×${Math.round(r.height)}px)가 보인다` });
  }
  return out;
}

/**
 * 비고 칸 글자 잘림: 보이는 .note-cell 의 내용 폭이 칸 폭보다 넓다.
 * @param {object} [_arg] 쓰지 않는다(같은 꼴로 부르려고 둔다)
 */
// @complexity time=O(n) space=O(1) cc=5
export function probeNoteClipped() {
  const __name = window.__layoutName;
  const out = [];
  const seen = new Set();
  for (const cell of document.querySelectorAll('.note-cell')) {
    if (!cell.checkVisibility({ checkVisibilityCSS: true }) || cell.clientWidth < 1) continue;
    if (cell.scrollWidth > cell.clientWidth + 1) {
      let wrap = cell.parentElement;
      while (wrap && !wrap.id) wrap = wrap.parentElement;
      const where = `${wrap ? '#' + wrap.id : '?'} .note-cell`;
      if (seen.has(where)) continue;
      seen.add(where);
      out.push({ check: 'noteClipped', where, value: cell.scrollWidth - cell.clientWidth,
        detail: `${where} 글자 폭 ${cell.scrollWidth}px 가 칸 ${cell.clientWidth}px 를 넘어 잘림(--noteW ${getComputedStyle(wrap || cell).getPropertyValue('--noteW').trim()})` });
    }
  }
  return out;
}
