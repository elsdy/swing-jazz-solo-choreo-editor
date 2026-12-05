// tests/layout/browser.mjs — 화면 배치 회귀 시험(RM-79)의 준비물: 브라우저 도구 찾기 · server.py 띄우기.
//
// ⚠ 이 저장소는 npm 의존성이 0 이고 package.json 이 없다(CLAUDE.md). 그래서 Playwright 를 **깔지 않고, 이 기계에
//   이미 있으면 빌려 쓴다.** 없으면 시험은 붉지 않고 건너뛴다(skip) — ffmpeg 이 없으면 자르기 시험만 건너뛰는 것과 같은 꼴이다.
//
// 찾는 차례(먼저 찾은 것을 쓴다 — 같은 차례 안에서는 판 번호가 큰 것):
//   1. 환경 변수 PLAYWRIGHT_MODULE — playwright 패키지 폴더(또는 그 안의 파일) 경로. 사람이 콕 집을 때 쓴다.
//   2. PATH 에 있는 npm 옆의 전역 node_modules(`<npm 이 든 bin>/../lib/node_modules/playwright`).
//   3. npx 가 받아 둔 칸(`$npm_config_cache/_npx/*/node_modules/playwright`, 기본 ~/.npm) — npm 이 PATH 에 있을 때만 본다.
// 브라우저 실물(~/Library/Caches/ms-playwright 등)은 Playwright 가 스스로 찾는다. 모듈은 있는데 실물이 없으면 launch 가
// 던지고, 그때도 건너뛴다(까닭을 적어서).
//
// CHOREO_LAYOUT=off 를 주면 찾지 않고 건너뛴다(도구가 있어도 이 시험만 끄고 싶을 때).

import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, mkdtempSync, rmSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir, homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * "1.65.1" 꼴 둘을 견준다. 숫자가 아닌 조각은 0 으로 본다.
 * @param {string} a @param {string} b @returns {number}
 */
// @complexity time=O(1) space=O(1) cc=3
export function compareVersions(a, b) {
  const pa = String(a).split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b).split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
}

/**
 * 폴더가 playwright 패키지면 그 판 번호, 아니면 null.
 * @param {string} dir @returns {string|null}
 */
// @complexity time=O(1) space=O(1) cc=3
function packageVersion(dir) {
  try {
    const pkg = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'));
    return pkg.name === 'playwright' || pkg.name === 'playwright-core' ? String(pkg.version) : null;
  } catch { return null; }
}

/**
 * PATH 의 폴더 가운데 npm 실행 파일이 든 첫 폴더. 자식 프로세스를 띄우지 않고 파일만 본다(빠르게).
 * @param {string} pathEnv @returns {string|null}
 */
// @complexity time=O(p) space=O(p) cc=4
function npmBinDir(pathEnv) {
  for (const dir of String(pathEnv || '').split(path.delimiter)) {
    if (!dir) continue;
    for (const name of ['npm', 'npm.cmd']) if (existsSync(path.join(dir, name))) return dir;
  }
  return null;
}

/**
 * Playwright 패키지 폴더 후보를 찾는 차례대로 모은다. 파일만 보고 불러오지는 않는다.
 * @param {{ env?: NodeJS.ProcessEnv, home?: string }} [opts] 시험이 가짜 환경을 준다
 * @returns {{ dirs: string[], reason: string }} dirs 가 비면 reason 이 건너뛸 까닭이다
 */
// @complexity time=O(p + c) space=O(c) cc=9
export function findPlaywrightDirs(opts = {}) {
  const env = opts.env || process.env;
  const home = opts.home || homedir();
  if (env.CHOREO_LAYOUT === 'off') return { dirs: [], reason: 'CHOREO_LAYOUT=off' };
  const dirs = [];
  if (env.PLAYWRIGHT_MODULE) {
    let p = env.PLAYWRIGHT_MODULE;
    try { if (statSync(p).isFile()) p = path.dirname(p); } catch { /* 없는 경로 — 아래서 걸러진다 */ }
    if (packageVersion(p)) dirs.push(p);
  }
  const bin = npmBinDir(env.PATH);
  if (bin) {
    const globalPw = path.join(bin, '..', 'lib', 'node_modules', 'playwright');
    if (packageVersion(globalPw)) dirs.push(globalPw);
    const npxRoot = path.join(env.npm_config_cache || path.join(home, '.npm'), '_npx');
    let found = [];
    try {
      found = readdirSync(npxRoot).map((d) => path.join(npxRoot, d, 'node_modules', 'playwright')).filter((d) => packageVersion(d));
    } catch { found = []; }
    found.sort((a, b) => compareVersions(packageVersion(b), packageVersion(a)));
    dirs.push(...found);
  }
  if (dirs.length) return { dirs, reason: '' };
  return {
    dirs: [],
    reason: bin
      ? 'Playwright 가 없다(PLAYWRIGHT_MODULE · 전역 node_modules · npx 칸 모두 없음) — `npx playwright install chromium` 뒤 다시'
      : 'PATH 에 npm 이 없고 PLAYWRIGHT_MODULE 도 없어 Playwright 를 찾지 않았다'
  };
}

/**
 * Playwright 를 불러 chromium 을 띄운다. 못 하면 { browser: null, reason }.
 * @returns {Promise<{ browser: any, version?: string, from?: string, reason: string }>}
 */
// @complexity time=O(c) space=O(1) cc=5
export async function launchChromium() {
  const { dirs, reason } = findPlaywrightDirs();
  if (!dirs.length) return { browser: null, reason };
  const req = createRequire(import.meta.url);
  const tried = [];
  for (const dir of dirs) {
    try {
      const pw = req(dir);
      const browser = await pw.chromium.launch();
      return { browser, version: packageVersion(dir), from: dir, reason: '' };
    } catch (e) {
      tried.push(`${dir}: ${String(e && e.message || e).split('\n')[0]}`);
    }
  }
  return { browser: null, reason: `Playwright 는 있으나 chromium 을 띄우지 못했다 — ${tried.join(' / ')}` };
}

/**
 * server.py 를 임시 보관 루트 · 빈 포트(--port 0)로 띄운다. tests/server.test.mjs 의 startServer 와 같은 꼴.
 * @returns {Promise<{ base: string, stop: () => Promise<void> }>}
 */
// @complexity time=O(1) space=O(1) cc=2
export async function startAppServer() {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'choreo-layout-')));
  // ⚠ --models · --config 를 반드시 준다 — 안 주면 이 기계의 실제 설정 · 모델 자리를 읽는다(server.test.mjs 와 같은 까닭).
  const child = spawn('python3', ['server.py', '--port', '0', '--root', root, '--config', path.join(root, 'config.json'),
    '--models', path.join(root, 'models'), '--ffmpeg', path.join(root, 'no-ffmpeg'), '--quiet'], { cwd: REPO });
  const exited = new Promise((resolve) => child.on('exit', resolve));
  const base = await new Promise((resolve, reject) => {
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += String(d);
      const m = /http:\/\/[^/\s]+:(\d+)\//.exec(buf);
      if (m) resolve(`http://127.0.0.1:${m[1]}`);
    });
    child.stderr.on('data', (d) => { buf += String(d); });
    child.on('exit', (code) => reject(new Error(`server exited ${code}: ${buf}`)));
    setTimeout(() => reject(new Error(`server did not start: ${buf}`)), 8000);
  });
  return {
    base,
    async stop() {
      child.kill();
      await exited;
      rmSync(root, { recursive: true, force: true });
    }
  };
}
