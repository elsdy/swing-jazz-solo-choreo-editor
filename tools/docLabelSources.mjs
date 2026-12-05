// tools/docLabelSources.mjs — 문서 라벨 대조(⑤)의 **입력 조립**을 한 자리에 둔다. 의존성 0.
//
// 대조 규칙(tools/docLabels.mjs)은 파일을 읽지 않는 순수 모듈이다. 그 규칙에 무엇을 넘기는지 —
// 화면 파일 묶음 · 두 라벨 문서 · 문자열 표와 명령 등록부의 글자 — 를 CLI(tools/check-docs.mjs)와
// 단위 시험(tests/unit/checkDocs.test.mjs)이 각자 적었더니 갈라졌다(RM-71): CLI 는 표를 넘기고 시험은 넘기지 않아,
// 라벨을 domain/strings 의 `{n}` 틀로 옮기면 CLI 는 초록인데 시험만 「화면 어디에도 없다」로 붉었다.
// 그래서 두 길은 이 모듈의 같은 함수에서 입력을 받는다. check-docs.mjs 는 불러오는 순간 도는 스크립트라
// 거기서 export 하면 시험이 불러올 때 검사가 한 번 더 돈다 — 그래서 따로 둔다.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { COMMANDS } from '../src/domain/commands.js';
import { LABELS } from '../src/domain/strings.js';
import { LABEL_DOCS, NOT_LABELS, checkDocLabels, labelTableTexts } from './docLabels.mjs';

/** src/ 밖에서 화면 글자를 내는 파일 — 앱 껍데기 · 서버의 관리 화면 · 서버. */
export const SCREEN_EXTRA_FILES = ['index.html', 'admin.html', 'server.py'];

/**
 * 화면 쪽 원문 묶음: src/ 아래 .js 전부 + SCREEN_EXTRA_FILES 중 있는 것. 키는 저장소 기준 상대경로(슬래시).
 * @param {string} root 저장소 뿌리
 * @returns {Record<string, string>}
 */
// @complexity time=O(f) space=O(f) cc=5
export function readScreenFiles(root) {
  const files = {};
  const walkJs = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walkJs(p);
      else if (p.endsWith('.js')) files[relative(root, p).replaceAll('\\', '/')] = readFileSync(p, 'utf8');
    }
  };
  walkJs(join(root, 'src'));
  for (const f of SCREEN_EXTRA_FILES) if (existsSync(join(root, f))) files[f] = readFileSync(join(root, f), 'utf8');
  return files;
}

/**
 * 라벨을 인용하는 두 문서(LABEL_DOCS) 중 있는 것의 원문.
 * @param {string} root
 * @returns {Record<string, string>}
 */
// @complexity time=O(d) space=O(d) cc=1
export function readLabelDocs(root) {
  return Object.fromEntries(LABEL_DOCS.filter(f => existsSync(join(root, f))).map(f => [f, readFileSync(join(root, f), 'utf8')]));
}

/**
 * 저장소 전체 라벨 대조 한 번 — CLI 와 시험이 같은 입력(문서 · 화면 파일 · 라벨 아님 목록 · 문자열 표와 명령 등록부)으로 부른다.
 * @param {string} root
 * @param {{ docs?: Record<string, string>, files?: Record<string, string> }} [over] 시험이 읽은 것을 다시 쓰거나 견본을 끼울 때
 * @returns {ReturnType<typeof checkDocLabels>}
 */
// @complexity time=O(q·t) space=O(q+t) cc=3
export function repoLabelCheck(root, over = {}) {
  return checkDocLabels(over.docs ?? readLabelDocs(root), over.files ?? readScreenFiles(root), NOT_LABELS, labelTableTexts(LABELS, COMMANDS));
}
