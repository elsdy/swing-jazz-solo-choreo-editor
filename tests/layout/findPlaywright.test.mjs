// tests/layout/findPlaywright.test.mjs — 화면 배치 시험(RM-79)이 Playwright 를 찾는 차례와 건너뛰는 까닭을 잰다.
// 브라우저를 띄우지 않는다 — 가짜 폴더(패키지 · npm · npx 칸)만 만들어 findPlaywrightDirs 에 가짜 환경으로 준다.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { compareVersions, findPlaywrightDirs } from './browser.mjs';

/** 가짜 playwright 패키지 폴더를 만든다. */
// @complexity time=O(1) space=O(1) cc=1
function fakePackage(dir, version) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'playwright', version }));
  return dir;
}

test('Playwright 찾기: npm 도 PLAYWRIGHT_MODULE 도 없으면 찾지 않고 까닭을 준다(건너뜀)', () => {
  const home = realpathSync(mkdtempSync(path.join(tmpdir(), 'pw-find-')));
  try {
    const got = findPlaywrightDirs({ env: { PATH: '' }, home });
    assert.deepEqual(got.dirs, []);
    assert.match(got.reason, /PATH 에 npm 이 없고/);
    assert.match(findPlaywrightDirs({ env: { CHOREO_LAYOUT: 'off', PATH: '' }, home }).reason, /CHOREO_LAYOUT=off/);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test('Playwright 찾기: PLAYWRIGHT_MODULE → 전역 node_modules → npx 칸(판이 큰 것 먼저) 차례', () => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'pw-find-')));
  try {
    const own = fakePackage(path.join(root, 'own', 'playwright'), '1.40.0');
    const bin = path.join(root, 'prefix', 'bin');
    mkdirSync(bin, { recursive: true });
    writeFileSync(path.join(bin, 'npm'), '');
    const globalPw = fakePackage(path.join(root, 'prefix', 'lib', 'node_modules', 'playwright'), '1.50.0');
    const home = path.join(root, 'home');
    const old = fakePackage(path.join(home, '.npm', '_npx', 'aaa', 'node_modules', 'playwright'), '1.9.0');
    const neu = fakePackage(path.join(home, '.npm', '_npx', 'bbb', 'node_modules', 'playwright'), '1.10.2');
    mkdirSync(path.join(home, '.npm', '_npx', 'ccc', 'node_modules'), { recursive: true }); // playwright 없는 칸은 거른다
    const got = findPlaywrightDirs({ env: { PATH: bin, PLAYWRIGHT_MODULE: path.join(own, 'package.json') }, home });
    assert.deepEqual(got.dirs.map((d) => path.normalize(d)), [own, globalPw, neu, old].map((d) => path.normalize(d)));
    // npm 은 있는데 아무 데도 없으면 설치 안내를 까닭으로 준다
    const bare = path.join(root, 'bare', 'bin');
    mkdirSync(bare, { recursive: true });
    writeFileSync(path.join(bare, 'npm'), '');
    const none = findPlaywrightDirs({ env: { PATH: bare }, home: path.join(root, 'empty-home') });
    assert.deepEqual(none.dirs, []);
    assert.match(none.reason, /npx playwright install chromium/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('Playwright 찾기: 판 번호는 숫자로 견준다(1.10 > 1.9)', () => {
  assert.ok(compareVersions('1.10.0', '1.9.9') > 0);
  assert.equal(compareVersions('1.65.1', '1.65.1'), 0);
  assert.ok(compareVersions('1.56.1', '1.65.1') < 0);
});
