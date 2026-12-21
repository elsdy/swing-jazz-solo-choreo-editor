#!/usr/bin/env python3
"""안무 편집기의 로컬 서버 — 정적 파일 + 영상 클립 보관 API. 표준 라이브러리만 쓴다.

    python3 server.py                      # http://127.0.0.1:8000
    python3 server.py --port 8080
    python3 server.py --root ~/Movies      # 보관 루트를 바꾼다(아래의 video-clip·projects 는 그대로)
    python3 server.py --subdir clips       # 영상 하위 폴더 이름을 바꾼다
    python3 server.py --port 0 --open      # 지난번 포트(없으면 빈 포트)로 켜고 브라우저를 연다 — 설치형 앱의 런처가 쓴다
    python3 server.py --static <폴더>      # 앱 파일(index.html · src/)을 그 폴더에서 낸다(기본: 이 저장소)

포트가 이미 쓰이면 까닭을 한 문장으로 말하고 코드 1 로 물러난다(2026-11-03, RM-28).

보관 자리는 **저장소 밖**이 기본이다(2026-09-13). 저장소는 코드의 자리이고, 안무표와 영상은
잃으면 복구할 수 없는 사용자의 것이라 수명이 다르다. 데이터·설정·캐시 셋으로 갈라 둔다 —
자세한 까닭은 아래 `data_home()` 위의 주석에 있다. 옛 자리(저장소 안)에 이미 쌓인 것이 있으면
그 자리를 계속 쓴다.

`python3 -m http.server 8000` 이 하던 일(저장소를 정적으로 내주기)을 그대로 하고, 그 위에 다음을 얹는다.

    GET  /api/health                      서버가 있는지. {ok, mode:'server', root, subdir, dir}
    GET  /api/config                      {root, subdir, dir}
    GET  /api/volumes                     이 서버가 쓸 수 있는 저장장치 [{path,label,freeBytes,writable,current}]
    GET  /api/storage                     지금 어디에 얼마나 쌓였나 {root, clipsDir, clips:{count,bytes}, …}
    GET  /admin                           **서버 관리 화면 — 보관 위치를 정한다.** 로컬호스트에서만 열린다
                                          (PUT /api/config 도 마찬가지다. 모델·LLM 은 앱의 `⚙ 설정` 이 갖는다)
    PUT  /api/config  {root?, subdir?}    보관 루트·하위 폴더 변경. 없는 폴더는 만든다. .clipserver.json 에 남는다
    PUT  /api/clips?project=P&name=N      본문 = 파일 바이트. <root>/<subdir>/<P>/<N> 으로 저장(겹치면 " (2)").
                                          → {path:'<subdir>/<P>/<N>', url:'/clips/<path>', size}
    GET  /api/clips?project=P             그 프로젝트의 클립 목록 [{path, name, size, mtime}]
    PUT  /api/projects?name=N[&auto=1][&ifMtimeNs=T]
                                          본문 = 안무표 JSON. <root>/<projectsSubdir>/<N>.json 으로 저장(**덮어쓴다**).
                                          임시 파일에 쓰고 os.replace 로 바꾸므로 반쪽 파일이 남지 않고, 덮어쓰기 전
                                          직전 판을 .history/<N>.<시각>.json 으로 남긴다 — 2026-09-22.
                                          auto=1 은 **앱이 스스로 담은 것**(1.2초마다)이라 이력을 10분에 한 번만
                                          12개까지 남긴다. 사람이 누른 저장은 매번 20개까지 남긴다.
                                          ifMtimeNs 는 **내가 아는 그 파일의 시각**이다(2026-09-22, 나노초 **문자열** —
                                          JS 의 안전 정수를 넘어 숫자로 주고받으면 끝자리가 깎인다). 지금 파일이 그와
                                          다르면 다른 곳에서 바뀐 것이므로 409 로 거절하고 {mtimeNs} 를 돌려준다 —
                                          두 탭·두 기기가 서로의 작업을 말없이 지우던 것을 막는다.
                                          파일이 아예 없으면 그냥 쓴다(누가 지웠다고 내 작업까지 버릴 까닭은 없다)
    GET  /api/projects/<이름>             응답 헤더 X-Choreo-Mtime-Ns 에 그 파일의 시각이 실린다(위 ifMtimeNs 의 재료)
    GET  /api/projects                    보관된 안무표 목록 [{name, size, mtime}] — 최근 목록의 주인
    GET  /api/projects/<이름>             그 파일을 그대로 내준다
    GET  /api/projects/.history?name=N    그 안무표의 직전 판 목록 [{file, name, stamp, kind, size, mtime}] (최근이 앞).
                                          kind 는 그 판을 남긴 저장의 종류 — 'manual'(사람이 누른 저장) | 'auto'(자동 담기) — RM-25
    GET  /api/projects/.trash             휴지통 목록 [{file, name, stamp, size, mtime}] (최근이 앞)
    DELETE /api/projects?name=N           그 파일을 **휴지통(.trash/)으로 옮긴다** — 되돌릴 수 있다(2026-09-22)
    POST /api/projects/restore {file, from}   from='trash'|'history' 의 file 을 <이름>.json 으로 되살린다.
                                          그 이름의 파일이 이미 있으면 그것을 먼저 .history 에 남긴다 — 복구가 무엇도 지우지 않는다
    HEAD /api/clips/<path>                있는지(200/404)
    GET  /clips/<path>                    파일. Range 를 지원한다(<video> 탐색에 필수)
    POST /api/clips/trim {path, inSec, outSec, label?}   보관된 클립을 [inSec, outSec) 로 잘라 **다시 인코딩**해 같은 폴더에
                                          '<이름> [0m12.3s-0m45.0s].mp4' 로 둔다(원본은 그대로). ffmpeg 이 있어야 한다
                                          (health 의 ffmpeg 필드). → {path, name, url, size, durationSec}

    GET  /api/models                      자세 분석 모델의 보관 위치와 파일별 있음/없음. {dir, poseModel, ready, files[]}
    PUT  /api/models/config {dir?, poseModel?}  보관 위치·모델 크기 변경. 없는 폴더는 만든다. .clipserver.json 에 남는다
    POST /api/models/fetch  {key}         그 파일 하나를 인터넷에서 받아 보관 위치에 둔다(이미 있으면 그대로). → {ok, key, bytes}
    POST /api/models/choose               **네이티브 폴더 고르기 대화상자**를 띄우고, 고른 폴더를 곧바로 보관 위치로 삼는다.
                                          취소하면 {ok:false, canceled:true}. 띄울 수 없는 환경이면 503
    GET  /models/<path>                   받아 둔 모델 파일. 브라우저의 자세 추정기가 여기서 읽는다

    GET  /api/llm/config                  {provider, model, baseUrl, hasKey, available}. 키 값은 절대 돌려주지 않는다
    GET  /api/llm/models                  지금 제공자가 가진 모델 이름 목록(openai 호환 /v1/models, ollama /api/tags)
    PUT  /api/llm/config  {provider?, model?, baseUrl?, apiKey?}   설정 변경. apiKey 는 .clipserver.json 에만 남는다
    POST /api/llm/refine  {text, context}  말하거나 대충 적은 텍스트 → 다듬은 안무 설명(평문)
    POST /api/llm/compose {prompt, context} 다듬은 설명 → 안무표 스키마(JSON). 서버가 스키마로 검증한다
    POST /api/llm/name    {texts, context}  마이크로 들은 거친 말 여럿 → 동작 목록의 정식 이름(JSON).
                                            한 번에 여러 개를 묻는다 — 받아 적는 중에는 한 마디씩 왕복할 겨를이 없다

    LLM 제공자: anthropic(Claude, 기본 claude-opus-5) · openai(OpenAI, 기본 gpt-5) · ollama(로컬 — Ollama 든 LM Studio·llama.cpp 같은
    OpenAI 호환이든, 주소만 맞으면 서버가 API 종류를 스스로 알아낸다. 설정의 모델 이름이 그 서버에 없으면 로드된 모델을 쓴다.
    토큰을 요구하는 서버(LM Studio)면 apiKey 를 Bearer 로 붙인다). openai 제공자에 로컬 주소를 줘도 같은 경로다.
    키는 설정 파일의 apiKey 또는 환경 변수 ANTHROPIC_API_KEY / OPENAI_API_KEY 에서 읽는다. 브라우저에는 키가 가지 않는다.

설계 메모
- 의존성이 0이다. FastAPI 를 쓰면 pip 환경이 생기고, 그것이 로드맵이 서버를 미룬 이유였다.
- 127.0.0.1 에만 묶는다. 개인 도구이고 인증이 없다. --host 0.0.0.0 은 스스로 정할 때만 쓴다.
- 경로 규칙은 src/domain/clips.js 와 같다: 못 쓰는 글자는 _, 앞의 점은 제거, 빈 조각은 대체 이름.
  프로젝트 파일에 저장되는 path(`<subdir>/<프로젝트>/<파일>`)가 브라우저 폴더 방식과 같은 모양이라
  두 방식 사이에서 파일을 열어도 경로가 그대로 통한다.
- 저장 루트 밖으로는 절대 나가지 않는다(resolve 뒤 prefix 검사). 업로드 크기 상한은 없다 — 로컬 도구다.
- 자세 분석 모델도 **선택**이다. 받아 두지 않으면 분석만 안 되고 나머지는 전부 된다. 파일은 인터넷에서
  한 번 받아 `--models` 폴더(기본: 저장소의 models/)에 두고, 그 뒤로는 오프라인이다. 브라우저가 계산하므로
  서버에는 파이썬 패키지가 하나도 늘지 않는다 — 서버는 파일을 받아 두고 내주기만 한다.
- ffmpeg 은 **선택**이다. 없으면 자르기만 501 로 거절하고 나머지는 전부 된다. 찾는 순서는 --ffmpeg 인자 →
  환경 변수 CHOREO_FFMPEG → PATH 의 ffmpeg. 자르기는 복사(-c copy)가 아니라 재인코딩이다 — 키프레임에 맞추지
  않고 In/Out 시각 그대로 잘리고, 어떤 소스든 브라우저가 여는 H.264/AAC MP4 가 나온다.
"""

import argparse
import json
import mimetypes
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import webbrowser
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

REPO_DIR = Path(__file__).resolve().parent
DEFAULT_SUBDIR = 'video-clip'

# ─────────────────────────────────────────────────────────────────────────────
# 어디에 두는가 — 저장소 밖 (2026-09-13)
#
# 저장소는 **코드의 자리**다. 다시 클론하면 그대로 돌아오고 지워도 잃는 것이 없다. 안무표와
# 영상은 반대다 — 잃으면 복구할 길이 없고 git 이 주인도 아니다. 그런데 둘이 한 폴더에 섞여
# 있었고 `.gitignore` 다섯 줄이 그 사실을 덮고 있었다. 덮개를 걷고 기본값을 밖으로 돌린다.
#
# 셋으로 가른다. 수명과 주인이 다르기 때문이다.
#   데이터  안무표·영상       잃으면 끝이다 — 백업 대상. 한 부모 아래 형제로 둔다
#   설정    루트·모델·LLM 키  이 기기의 것. **API 키가 평문으로 들어 있어** 데이터와 같이
#                            두면 안 된다(안무 폴더는 통째로 건네거나 클라우드에 올린다)
#   캐시    자세 분석 모델     다시 받을 수 있다. 클론 여럿이 하나를 나눠 쓰는 편이 낫다
#
# ⚠ **옛 자리에 이미 쌓인 것이 있으면 그 자리를 계속 쓴다.** 말없이 옮기지 않는다 — 사용자가
#   저장해 둔 안무표가 사라진 것처럼 보이는 것이 이 변경에서 가장 나쁜 실패다. 옮기고 싶으면
#   폴더를 손으로 옮기고 `--root` 나 `⚙ 설정` 으로 새 자리를 가리키면 된다.
APP_NAME = 'choreo'


# ⚠ 윈도우는 홈 아래 점폴더가 아니라 OS 관례 자리다(2026-11-03, RM-28). 설정(LLM 키)은 로밍 프로필의
#   %APPDATA% 에, 데이터·캐시는 이 기기에만 머무는 %LOCALAPPDATA% 에 둔다 — 영상 수 GB 가 로밍으로
#   다른 기기에 끌려 다니지 않게. 데이터와 캐시는 한 부모 아래 서로 다른 하위 폴더라 **설정 ≠ 데이터 ≠ 캐시**
#   가 윈도우에서도 그대로다.
WIN_HOMES = {'data': ('LOCALAPPDATA', 'data'), 'config': ('APPDATA', ''), 'cache': ('LOCALAPPDATA', 'cache')}
WIN_FALLBACK = {'APPDATA': 'AppData/Roaming', 'LOCALAPPDATA': 'AppData/Local'}


# @complexity time=O(1) space=O(1) cc=5
def _xdg(env, mac_tail, linux_tail, kind):
    """XDG 환경 변수 > OS 관례(macOS · 윈도우) > 리눅스 기본. 돌려주는 자리는 앱 이름까지 붙은 폴더다."""
    base = os.environ.get(env, '').strip()
    if base:
        return Path(base).expanduser() / APP_NAME
    home = Path.home()
    if sys.platform == 'win32':
        win_env, tail = WIN_HOMES[kind]
        win_base = os.environ.get(win_env, '').strip()
        root = Path(win_base) if win_base else home / WIN_FALLBACK[win_env]
        return root / APP_NAME / tail if tail else root / APP_NAME
    return (home / mac_tail if sys.platform == 'darwin' else home / linux_tail) / APP_NAME


# @complexity time=O(1) space=O(1) cc=1
def data_home():
    """잃으면 복구 못 하는 것. macOS 에서는 Time Machine 이 알아서 담는 자리다."""
    return _xdg('XDG_DATA_HOME', 'Library/Application Support', '.local/share', 'data')


# @complexity time=O(1) space=O(1) cc=1
def config_home():
    """이 기기의 설정. 데이터와 **다른 자리**여야 한다 — LLM 키가 여기 있다.

    ⚠ macOS 관례대로면 설정도 Application Support 라 데이터와 같은 폴더가 된다. 그러면 안무
      폴더를 통째로 건네거나 클라우드에 올릴 때 키가 따라간다 — 가르려던 까닭이 그 자리에서
      무너진다. 그래서 macOS 에서만 Preferences 쪽으로 뺀다.
    """
    return _xdg('XDG_CONFIG_HOME', 'Library/Preferences', '.config', 'config')


# @complexity time=O(1) space=O(1) cc=1
def cache_home():
    """지워도 되는 것. 지우면 모델을 다시 받을 뿐 데이터는 그대로다."""
    return _xdg('XDG_CACHE_HOME', 'Library/Caches', '.cache', 'cache')


def is_loopback(addr):
    """이 주소가 **서버를 도는 바로 그 기계**인가(2026-09-13).

    보관 위치를 바꾸는 것은 서버의 살림이라, 같은 망의 아무 기기가 아니라 서버 앞에 앉은
    사람만 한다. 영상 올리기·안무표 저장은 그대로 열려 있다 — 그건 클라이언트가 하는 일이다.

    ⚠ **헤더를 믿지 않는다.** `X-Forwarded-For` 같은 것은 누구나 지어낼 수 있으므로 보지 않고,
      TCP 연결의 상대 주소만 본다. 그래서 앞단에 프록시를 두면 전부 로컬로 보인다 —
      이 도구는 프록시 뒤에 두는 물건이 아니다.
    """
    raw = str(addr or '')
    if raw.startswith('::ffff:'):
        raw = raw[len('::ffff:'):]
    return raw == '::1' or raw == 'localhost' or raw.split('.')[0] == '127'


def _tree_usage(folder):
    """폴더 하나가 파일 몇 개에 몇 바이트인가. 읽을 수 없는 자리는 0 으로 친다(관리 화면은 멈추면 안 된다)."""
    count = total = 0
    try:
        for entry in Path(folder).rglob('*'):
            if entry.is_file() and not entry.name.startswith('.'):
                count += 1
                total += entry.stat().st_size
    except OSError:
        pass
    return {'count': count, 'bytes': total}


def storage_usage(config):
    """관리 화면이 「지금 어디에 얼마나 쌓였나」를 한 번에 읽는 자리(2026-09-13).

    쪼개진 API 를 관리 화면이 여러 번 부르게 하지 않는다 — 보관 위치를 **바꾸기 전에** 무엇이
    얼마나 있는지 한 화면에서 보여야 판단이 된다.
    """
    return {
        'root': str(config.root),
        'clipsDir': str(config.dir),
        'projectsDir': str(config.projects_dir),
        'modelsDir': str(config.models_dir),
        'clips': _tree_usage(config.dir),
        'projects': _tree_usage(config.projects_dir),
        'models': _tree_usage(config.models_dir),
    }


def storage_volumes(current_root):
    """이 서버가 쓸 수 있는 **저장장치** 목록(2026-09-13).

    폰에서 `⚙ 설정` 에 긴 경로를 손으로 치는 것은 사실상 불가능하다. 서버는 자기가 어떤 디스크에
    붙어 있는지 알고 있으니, 고를 수 있는 것을 목록으로 내려 준다.

    무엇을 담나 — 데이터 기본 자리 · 홈 · 지금 쓰는 루트, 그리고 **붙어 있는 외장·네트워크 볼륨**
    (macOS `/Volumes/*`, 리눅스 `/media/<사용자>/*` 와 `/mnt/*`). 남은 자리를 함께 내려 무엇을
    고를지 판단할 수 있게 한다.

    ⚠ 쓸 수 없는 자리는 `writable: false` 로 **내려 주되 감추지 않는다** — 목록에서 사라지면
      "왜 내 외장 디스크가 안 보이지" 가 되고, 이유(읽기 전용·권한)를 말할 자리가 없어진다.
    """
    seen, out = set(), []

    def add(path, label, kind):
        try:
            resolved = Path(path).expanduser().resolve()
        except OSError:
            return
        key = str(resolved)
        # ⚠ 아직 없는 자리도 담는다(부모가 있으면). 기본 자리는 처음 쓰는 순간에 만들어지는데,
        #   없다고 목록에서 빼면 "기본으로 되돌리기" 가 화면에서 사라진다 — 적용할 때 만든다.
        if key in seen or not (resolved.is_dir() or resolved.parent.is_dir()):
            return
        seen.add(key)
        free = total = None
        try:
            usage = shutil.disk_usage(resolved if resolved.is_dir() else resolved.parent)
            free, total = usage.free, usage.total
        except OSError:
            pass
        out.append({
            'path': key, 'label': label, 'kind': kind,
            'freeBytes': free, 'totalBytes': total,
            'writable': os.access(key if resolved.is_dir() else str(resolved.parent), os.W_OK),
            'current': key == str(Path(current_root).expanduser().resolve()),
        })

    add(data_home(), '기본 자리(앱 데이터)', 'app')
    add(Path.home(), '홈 폴더', 'home')
    add(current_root, '지금 쓰는 자리', 'current')
    if sys.platform == 'darwin':
        for entry in sorted(Path('/Volumes').glob('*')) if Path('/Volumes').is_dir() else []:
            add(entry, entry.name, 'volume')
    else:
        roots = [Path('/media') / os.environ.get('USER', ''), Path('/mnt'), Path('/media')]
        for root in roots:
            for entry in sorted(root.glob('*')) if root.is_dir() else []:
                add(entry, entry.name, 'volume')
    return out


LEGACY_CONFIG_FILE = REPO_DIR / '.clipserver.json'
LEGACY_MODELS_DIR = REPO_DIR / 'models'


def _has_anything(path, pattern='*'):
    """폴더가 있고 안에 무엇이든 있는가. 읽을 수 없으면 없는 것으로 친다."""
    try:
        return path.is_dir() and any(path.glob(pattern))
    except OSError:
        return False


# @complexity time=O(1) space=O(1) cc=2
def is_packaged():
    """설치형 앱으로 포장된 채 도는가(2026-11-03, RM-28). 얼린 실행 파일(sys.frozen)이거나 런처가
    CHOREO_PACKAGED=1 을 준 때다.

    ⚠ 포장된 앱에서는 REPO_DIR 이 **앱 묶음 안**(얼린 실행의 압축 해제 자리)이다. 거기를 옛 자리로
      읽으면 앱을 업데이트하거나 지울 때 안무표가 묶음과 함께 날아간다. 그래서 옛 자리 판정을 끈다.
    """
    return bool(getattr(sys, 'frozen', False)) or os.environ.get('CHOREO_PACKAGED') == '1'


# @complexity time=O(1) space=O(1) cc=3
def default_config_file():
    """옛 설정이 저장소에 남아 있으면 그것을 계속 쓴다(이 기기의 설정을 잃지 않는다). 포장된 앱은 보지 않는다."""
    if not is_packaged() and LEGACY_CONFIG_FILE.is_file():
        return LEGACY_CONFIG_FILE
    return config_home() / 'config.json'


# @complexity time=O(k) space=O(1) cc=4
def default_data_root():
    """저장소 안에 이미 영상이나 안무표가 쌓여 있으면 거기가 그대로 루트다. 포장된 앱은 보지 않는다."""
    if not is_packaged():
        for name in (DEFAULT_SUBDIR, 'projects'):
            if _has_anything(REPO_DIR / name):
                return REPO_DIR
    return data_home()


# @complexity time=O(k) space=O(1) cc=3
def default_models_dir():
    """받아 둔 모델이 저장소 안에 있으면 다시 받게 하지 않는다(17~42MB 다). 포장된 앱은 보지 않는다."""
    if not is_packaged() and _has_anything(LEGACY_MODELS_DIR, '*.task'):
        return LEGACY_MODELS_DIR
    return cache_home() / 'models'


# ⚠ 프로젝트 파일은 영상과 **다른 폴더**다(2026-09-13). 같은 root 아래 형제로 두어 한 자리만
#   백업하면 둘 다 들어가되, 안무표(수 KB)와 영상(수십 MB)이 한 폴더에 섞이지 않는다.
DEFAULT_PROJECTS_SUBDIR = 'projects'
UNFILED = '_미지정'
BAD_CHARS = re.compile(r'[\\/:*?"<>|\x00-\x1f]')

# ES 모듈은 text/javascript 여야 한다. 일부 파이썬 mimetypes 기본값이 .mjs 를 모른다.
mimetypes.add_type('text/javascript', '.js')
mimetypes.add_type('text/javascript', '.mjs')
mimetypes.add_type('application/json', '.json')
mimetypes.add_type('application/wasm', '.wasm')


# ─────────────────────────────────────────────────────────────────────────────
# 경로 규칙 — domain/clips.js 와 같다
# ─────────────────────────────────────────────────────────────────────────────

def safe_segment(raw, fallback=UNFILED):
    s = BAD_CHARS.sub('_', str(raw or '')).strip().lstrip('.')
    return s or fallback


def project_dir_name(name):
    base = re.sub(r'\.[^.]+$', '', str(name or ''))
    return safe_segment(base, UNFILED)


def numbered_name(file_name, n):
    m = re.match(r'^(.*?)(\.[^.]*)?$', file_name)
    stem, ext = (m.group(1) or file_name, m.group(2) or '') if m else (file_name, '')
    return f'{stem} ({n}){ext}'


def split_clip_path(path):
    """저장된 상대 경로 → 조각. 빈 조각·'.'·'..' 은 버린다(루트 밖으로 나가지 않는다)."""
    return [p.strip() for p in str(path or '').split('/') if p.strip() and p.strip() not in ('.', '..')]


# 자세 분석 짝 파일(RM-30, 2026-11-03) — 클립 폴더 안 숨은 폴더에 `<클립 파일>.json` 으로 둔다.
# ⚠ domain/clips.js 의 POSE_DIR · posePathOf 와 같은 모양이다. 한쪽만 고치면 짝을 못 찾는다.
POSE_DIR = '.pose'
# 짝 파일 하나의 상한. 30초 × 12fps × 사람 둘 × 점 33개 × 두 좌표계가 반올림해 2~4MB 다 — 수 분짜리를 넉넉히 받되
# 끝없이 받지는 않는다.
POSE_MAX_BYTES = 64 * 1024 * 1024
# 짝 파일 첫머리에서 클립 크기를 읽는다 — 목록이 짝마다 수 MB 를 통째로 읽지 않게, 서버가 이 키를 맨 앞에 쓴다.
POSE_HEAD = re.compile(rb'^\{"clipBytes":\s*(\d+)')


# @complexity time=O(n) space=O(n) cc=2
def pose_path_of(rel_path):
    """클립 보관 경로 → 짝 파일 경로. 'video-clip/p/take.mp4' → 'video-clip/p/.pose/take.mp4.json'. 잘못된 경로면 ''."""
    parts = split_clip_path(rel_path)
    if not parts:
        return ''
    file = parts.pop()
    return '/'.join([*parts, POSE_DIR, f'{file}.json'])


# @complexity time=O(1) space=O(1) cc=3
def pose_clip_bytes(sidecar):
    """짝 파일이 적어 둔 클립 크기. 첫머리만 읽는다. 읽을 수 없거나 꼴이 아니면 None."""
    try:
        with open(sidecar, 'rb') as f:
            head = f.read(64)
    except OSError:
        return None
    m = POSE_HEAD.match(head)
    return int(m.group(1)) if m else None


def clock_tag(sec):
    """초 → 파일 이름에 쓸 수 있는 시각 표기. 12.34 → '0m12.3s'. 콜론은 파일 이름에 못 쓰므로 m/s 로 적는다."""
    sec = max(0.0, float(sec))
    m = int(sec // 60)
    return f'{m}m{sec - m * 60:04.1f}s'


def trimmed_name(file_name, in_sec, out_sec):
    """잘라 낸 클립의 이름. 'take.mov' + [12.3, 45.0) → 'take [0m12.3s-0m45.0s].mp4'. 재인코딩이라 확장자는 늘 .mp4 다."""
    stem = re.sub(r'\.[^.]*$', '', file_name) or file_name
    return f'{stem} [{clock_tag(in_sec)}-{clock_tag(out_sec)}].mp4'


LABEL_MAX = 80


def labeled_name(file_name, label):
    """안무표에서 고른 대목을 잘라 낸 클립의 이름(RM-31). 'take.mov' + '8x5 ~ 8x8 Shim Sham' →
    'take [8x5 ~ 8x8 Shim Sham].mp4'. 라벨은 파일 이름에 못 쓰는 글자를 '_' 로 접고 길이를 자른다.
    라벨이 비면 None — 호출부가 초로 짓는 trimmed_name 으로 떨어진다."""
    tag = safe_segment(re.sub(r'[\[\]]', '', str(label or '')), '')[:LABEL_MAX].strip()
    if not tag:
        return None
    stem = re.sub(r'\.[^.]*$', '', file_name) or file_name
    return f'{stem} [{tag}].mp4'


# ─────────────────────────────────────────────────────────────────────────────
# ffmpeg — 선택 의존성. 없으면 자르기만 501 이다
# ─────────────────────────────────────────────────────────────────────────────

def find_ffmpeg(explicit=None):
    """쓸 ffmpeg 실행 파일 경로. --ffmpeg 가 있으면 **그것만** 본다(틀리면 None — PATH 로 슬쩍 떨어지지 않는다).
    없으면 CHOREO_FFMPEG → PATH 의 ffmpeg. 실행 파일이 아니면 None."""
    def resolve(cand):
        if os.path.sep in cand:
            return cand if os.access(cand, os.X_OK) and os.path.isfile(cand) else None
        return shutil.which(cand)
    if explicit:
        return resolve(explicit)
    for cand in (os.environ.get('CHOREO_FFMPEG'), 'ffmpeg'):
        if cand:
            found = resolve(cand)
            if found:
                return found
    return None


# ⚠ 설치형 앱에 싣는 ffmpeg 는 **LGPL 빌드**다(2026-10-13 결정, RM-28) — libx264(GPL)가 없다. 그래서 H.264
#   인코더를 차례로 고른다: libx264 가 있으면 지금 그대로(화질·속도가 시험된 조합), 없으면 OS 하드웨어 인코더
#   (macOS VideoToolbox · 윈도우 Media Foundation), 그것도 없으면 openh264. 하드웨어 인코더는 crf 를 모르니
#   비트레이트로 화질을 잡는다. 어느 것도 없으면 None — 자르기가 까닭을 말하고 실패한다.
H264_ENCODERS = (
    ('libx264', ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20']),
    ('h264_videotoolbox', ['-c:v', 'h264_videotoolbox', '-b:v', '8M']),
    ('h264_mf', ['-c:v', 'h264_mf', '-b:v', '8M']),
    ('libopenh264', ['-c:v', 'libopenh264', '-b:v', '8M']),
)
_encoder_cache = {}


# @complexity time=O(1) space=O(1) cc=3
def video_encoder_args(encoders):
    """쓸 수 있는 인코더 이름들에서 H.264 인코더 인자를 고른다. 없으면 None."""
    for name, args in H264_ENCODERS:
        if name in encoders:
            return args + ['-pix_fmt', 'yuv420p']
    return None


# @complexity time=O(n) space=O(n) cc=4
def ffmpeg_encoders(ffmpeg):
    """이 ffmpeg 가 아는 인코더 이름들(`ffmpeg -encoders`). 실행 파일마다 한 번만 묻는다. 묻지 못하면 libx264 를
    가정한다 — 지금까지의 동작이고, 틀렸으면 자르기가 ffmpeg 의 오류를 그대로 돌려준다."""
    if ffmpeg in _encoder_cache:
        return _encoder_cache[ffmpeg]
    try:
        res = subprocess.run([ffmpeg, '-hide_banner', '-encoders'], capture_output=True, text=True, timeout=30)
        names = {parts[1] for parts in (line.split() for line in res.stdout.splitlines()) if len(parts) > 1}
    except (OSError, subprocess.TimeoutExpired):
        names = {'libx264'}
    _encoder_cache[ffmpeg] = names
    return names


# @complexity time=O(1) space=O(1) cc=4
def run_trim(ffmpeg, src, dst, in_sec, out_sec, timeout=3600):
    """src 의 [in_sec, out_sec) 를 다시 인코딩해 dst 로. 성공이면 (True, ''), 실패면 (False, stderr 끝부분).

    -ss 를 -i 앞에 두면 입력을 그 시각으로 탐색한 뒤 디코드하므로 재인코딩에서는 프레임 단위로 정확하다.
    libx264 veryfast/crf 20 + aac 160k + faststart 는 "브라우저가 바로 여는 MP4" 의 무난한 조합이다.
    libx264 가 없는 ffmpeg(설치형 앱의 LGPL 빌드)는 video_encoder_args 가 고른 다른 H.264 인코더를 쓴다.
    소리가 없는 영상도 되게 -c:a 만 두고 오디오 스트림 존재를 전제하지 않는다."""
    video = video_encoder_args(ffmpeg_encoders(ffmpeg))
    if video is None:
        return False, '이 ffmpeg 에는 H.264 인코더(libx264 · VideoToolbox · Media Foundation · openh264)가 없습니다.'
    cmd = [
        ffmpeg, '-y', '-hide_banner', '-loglevel', 'error', '-nostdin',
        '-ss', f'{in_sec:.3f}', '-i', str(src), '-t', f'{out_sec - in_sec:.3f}',
        '-map', '0:v:0', '-map', '0:a?',
        *video,
        '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart',
        str(dst),
    ]
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    except (OSError, subprocess.TimeoutExpired) as e:
        return False, str(e)
    if res.returncode != 0:
        return False, (res.stderr or '').strip()[-600:] or f'ffmpeg exit {res.returncode}'
    return True, ''


# ─────────────────────────────────────────────────────────────────────────────
# 자세 분석 모델 — 받아 두고 내주기만 한다. 계산은 브라우저가 한다
#
# ⚠ 버전을 못 박는다. `@latest` 로 두면 어느 날 구글이 올린 새 모델 때문에 각도가 몇 도씩 달라지고,
#   어제 잰 가동 범위와 오늘 잰 값을 나란히 놓을 수 없게 된다. 올릴 때는 사람이 올린다.
# ⚠ nosimd 는 선택이다. 요즘 브라우저는 전부 SIMD 를 쓰므로 받지 않아도 되고, 10MB 를 아낀다.
#   FilesetResolver 가 SIMD 를 먼저 보고 고르므로 있으면 쓰고 없으면 안 찾는다.
# ─────────────────────────────────────────────────────────────────────────────

MEDIAPIPE_VERSION = '1.0.1'
_MP = f'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@{MEDIAPIPE_VERSION}'
_POSE = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker'

POSE_MODELS = ('lite', 'full', 'heavy')
DEFAULT_POSE_MODEL = 'full'

# 받기 전에도 "얼마나 받아야 하는지" 를 화면이 말할 수 있게, 2026-09-11 에 실제로 잰 크기를 적어 둔다.
# 표시용이라 조금 틀려도 되고, 받은 뒤에는 실제 크기(bytes)가 이 자리를 대신한다.
POSE_MODEL_BYTES = {'lite': 5777746, 'full': 9398198, 'heavy': 30664242}

MODEL_FILES = (
    {'key': 'bundle', 'name': 'vision_bundle.mjs', 'url': f'{_MP}/vision_bundle.mjs',
     'label': 'MediaPipe 실행 코드', 'group': 'runtime', 'optional': False, 'approx': 155439},
    {'key': 'wasm-js', 'name': 'wasm/vision_wasm_internal.js', 'url': f'{_MP}/wasm/vision_wasm_internal.js',
     'label': 'WASM 로더', 'group': 'runtime', 'optional': False, 'approx': 323377},
    {'key': 'wasm', 'name': 'wasm/vision_wasm_internal.wasm', 'url': f'{_MP}/wasm/vision_wasm_internal.wasm',
     'label': 'WASM 런타임', 'group': 'runtime', 'optional': False, 'approx': 11756954},
    {'key': 'wasm-nosimd-js', 'name': 'wasm/vision_wasm_nosimd_internal.js', 'url': f'{_MP}/wasm/vision_wasm_nosimd_internal.js',
     'label': 'WASM 로더(SIMD 없는 브라우저용)', 'group': 'runtime', 'optional': True, 'approx': 323180},
    {'key': 'wasm-nosimd', 'name': 'wasm/vision_wasm_nosimd_internal.wasm', 'url': f'{_MP}/wasm/vision_wasm_nosimd_internal.wasm',
     'label': 'WASM 런타임(SIMD 없는 브라우저용)', 'group': 'runtime', 'optional': True, 'approx': 10960242},
) + tuple(
    {'key': f'pose-{size}', 'name': f'pose_landmarker_{size}.task',
     'url': f'{_POSE}/pose_landmarker_{size}/float16/1/pose_landmarker_{size}.task',
     'label': f'자세 모델({size})', 'group': 'model', 'optional': True, 'size': size,
     'approx': POSE_MODEL_BYTES[size]}
    for size in POSE_MODELS
)

MODEL_BY_KEY = {m['key']: m for m in MODEL_FILES}

# ⚠ 대화상자는 **사용자 화면**에 뜬다. 서버가 127.0.0.1 에만 묶여 있으므로 이 컴퓨터의 사람만 부를 수 있고,
#   고르는 것도 그 사람이다. 다만 두 개를 겹쳐 띄우면 어느 것이 답인지 알 수 없으므로 하나만 돈다.
_chooser_lock = threading.Lock()

# 대화상자를 열어 둔 채 자리를 비울 수 있다. 그래도 영원히 매달리지는 않는다.
CHOOSER_TIMEOUT = 300


def folder_chooser():
    """이 운영체제에서 폴더 고르기 대화상자를 띄울 수 있는 명령. 없으면 None(그때는 경로를 직접 넣는다)."""
    if sys.platform == 'darwin' and shutil.which('osascript'):
        return 'osascript'
    for cmd in ('zenity', 'kdialog'):
        if shutil.which(cmd):
            return cmd
    if os.name == 'nt' and shutil.which('powershell'):
        return 'powershell'
    return None


def _as_quote(text):
    """AppleScript 문자열 안에 넣을 수 있게 감싼다. 따옴표가 든 경로에서 스크립트가 깨지지 않게."""
    return str(text).replace('\\', '\\\\').replace('"', '\\"')


def chooser_argv(kind, start):
    """대화상자를 띄우는 명령줄. start 는 처음 보여 줄 폴더다."""
    if kind == 'osascript':
        where = f' default location POSIX file "{_as_quote(start)}"' if start else ''
        return ['osascript', '-e', f'POSIX path of (choose folder with prompt "자세 분석 모델을 둘 폴더를 고르세요"{where})']
    if kind == 'zenity':
        args = ['zenity', '--file-selection', '--directory', '--title=자세 분석 모델을 둘 폴더']
        if start:
            args.append(f'--filename={start}/')
        return args
    if kind == 'kdialog':
        return ['kdialog', '--getexistingdirectory', start or str(Path.home())]
    if kind == 'powershell':
        script = ('Add-Type -AssemblyName System.Windows.Forms;'
                  '$d = New-Object System.Windows.Forms.FolderBrowserDialog;'
                  'if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { $d.SelectedPath }')
        return ['powershell', '-NoProfile', '-STA', '-Command', script]
    return None


def choose_folder(start=None):
    """폴더 고르기 대화상자. (경로, 오류). 취소는 오류가 아니라 (None, '') 다."""
    kind = folder_chooser()
    if not kind:
        return None, '이 운영체제에서는 폴더 고르기 창을 띄울 수 없습니다. 경로를 직접 넣어 주세요.'
    if not _chooser_lock.acquire(blocking=False):
        return None, '폴더 고르기 창이 이미 열려 있습니다.'
    try:
        res = subprocess.run(chooser_argv(kind, start), capture_output=True, text=True, timeout=CHOOSER_TIMEOUT)
    except subprocess.TimeoutExpired:
        # 상한을 분으로만 적으면 짧게 잡았을 때 "0분" 이 된다.
        span = f'{CHOOSER_TIMEOUT // 60}분' if CHOOSER_TIMEOUT >= 60 else f'{CHOOSER_TIMEOUT}초'
        return None, f'폴더 고르기 창이 {span} 넘게 열려 있어 닫았습니다. 다시 눌러 주세요.'
    except OSError as e:
        return None, f'폴더 고르기 창을 띄우지 못했습니다: {e}'
    finally:
        _chooser_lock.release()
    if res.returncode != 0:
        return None, ''                       # 취소. 오류가 아니다
    path = (res.stdout or '').strip()
    return (path or None), ''


def models_suggestions():
    """추천 위치. 대화상자를 못 띄우는 환경에서도 한 번 눌러 고를 수 있게 한다."""
    out = [
        {'label': '기본 캐시', 'dir': str(cache_home() / 'models'),
         'note': '저장소를 다시 받아도 남고, 클론 여럿이 하나를 나눠 씁니다'},
        {'label': '데이터 폴더 옆', 'dir': str(data_home() / 'models'),
         'note': '안무·영상과 한자리 — 백업에 함께 들어갑니다'},
        {'label': '저장소 안', 'dir': str(LEGACY_MODELS_DIR),
         'note': '옛 기본값입니다. 저장소를 지우면 다시 받아야 합니다'},
    ]
    return out


def model_is_needed(entry, pose_model):
    """지금 설정에서 이 파일이 있어야 하는가. 런타임 필수 + 고른 크기의 자세 모델 하나."""
    if entry['group'] == 'runtime':
        return not entry['optional']
    return entry.get('size') == pose_model


# ─────────────────────────────────────────────────────────────────────────────
# 설정 — .clipserver.json
# ─────────────────────────────────────────────────────────────────────────────

# ── 안무표 파일의 안전망 (2026-09-22) ──────────────────────────────────────────
#
# 상용화 로드맵(docs/ROADMAP.md 「기둥 D」)의 첫 항목이다. 그전까지는 같은 이름을 제자리에서
# 덮어쓰고(write_bytes) 삭제는 unlink 였다 — 쓰다 죽으면 반쪽 파일, 삭제 두 번 누름이 영구 삭제.
# 실측으로 이름 붙은 안무가 저장본 없이 작업 문서 한 칸에만 살아 있던 날 정했다.
#
#   · 쓰기는 임시 파일 → os.replace. 같은 폴더 안이라 원자적이다.
#   · 덮어쓰기 전 직전 판을 .history/<이름>.<시각>.json 으로 **복사**해 둔다(옮기지 않는다 —
#     새 쓰기가 실패해도 원본이 그 자리에 있어야 한다).
#   · **자동으로 담은 것(auto=1)** 은 1.2초마다 덮어쓰므로 저장마다 남기면 초당 한 장이다.
#     10분에 한 번만 남기고 두 시간치(12개)를 든다 — "10분 전으로" 가 목적이다. 사람이 누른
#     저장은 매번 남긴다(20개) — 그것이 사용자가 「여기」라고 표시한 자리다.
#     ⚠ 이름의 `_` 접두는 **옛 클라이언트용 폴백**이다(auto 를 안 보내는 판). 작업 문서 이름이
#       `_작업중` 이던 시절의 규칙이고, 지금은 이름 붙은 파일에도 자동 담기가 들어온다.
#   · 삭제는 .trash/ 로 **이동**. 복구는 그 반대이고, 복구가 기존 파일을 덮을 때는 그것도 .history 에 남긴다.
#   · 목록(_list_projects)은 점으로 시작하는 것을 건너뛰므로 두 폴더는 목록에 안 보인다.
#   · **이력 파일 이름에 종류를 싣는다**(RM-25, 2026-11-02). 자동 담기가 남긴 판은 `<이름>.<시각>.auto.json`,
#     사람이 누른 저장이 남긴 판은 전처럼 `<이름>.<시각>.json` 이다(표식 없는 옛 파일도 손 저장으로 읽는다).
#     솎기는 **종류별**이다 — 한 칸(12장)을 나눠 쓰면 자동 담기가 어제 손으로 저장한 판을 밀어낸다.
#     종류는 「그 판을 남긴 저장」의 것이다. 자동 담기가 1.2초마다 화면을 파일에 맞춰 두므로, 손 저장이
#     남긴 판은 곧 저장을 누르던 순간의 화면이다.
HISTORY_DIR = '.history'
TRASH_DIR = '.trash'
HISTORY_KEEP = 20
DRAFT_PREFIX = '_'
DRAFT_HISTORY_KEEP = 12
DRAFT_HISTORY_GAP_SEC = 600
TRASH_KEEP = 100


def stamp_of(ts):
    """파일 이름에 넣는 시각. 정렬이 곧 시간순이 되게 자리수를 고정한다."""
    return time.strftime('%Y%m%d-%H%M%S', time.localtime(ts))


HISTORY_KIND_AUTO = 'auto'
HISTORY_KIND_MANUAL = 'manual'


# @complexity time=O(L) space=O(L) cc=4
def split_stamped_kind(file_name):
    """'<이름>.<시각>[.auto].json' → (이름, 시각, 종류). 이름에 점이 있어도 되게 오른쪽에서 가른다.

    종류 표식 `.auto` 는 시각 **뒤**에 둔다 — 앞에 두면 `공연.auto` 라는 안무표의 손 저장 판과 겹친다.
    꼴이 아니면 (이름, '', 'manual') — 표식 없는 옛 파일은 손 저장으로 읽는다.
    """
    base = file_name[:-5] if file_name.endswith('.json') else file_name
    kind = HISTORY_KIND_MANUAL
    if base.endswith('.' + HISTORY_KIND_AUTO):
        kind = HISTORY_KIND_AUTO
        base = base[:-(len(HISTORY_KIND_AUTO) + 1)]
    if '.' in base:
        name, stamp = base.rsplit('.', 1)
        if re.fullmatch(r'\d{8}-\d{6}(-\d+)?', stamp):
            return name, stamp, kind
    return base, '', HISTORY_KIND_MANUAL


# @complexity time=O(L) space=O(L) cc=1
def split_stamped(file_name):
    """'<이름>.<시각>.json' → (이름, 시각). 종류까지 보려면 split_stamped_kind."""
    name, stamp, _kind = split_stamped_kind(file_name)
    return name, stamp


# @complexity time=O(n log n) space=O(n) cc=5
def list_stamped(folder):
    """보관함 폴더의 항목들, 최근이 앞. `kind` 는 이력 파일 이름의 종류 표식(휴지통 항목은 언제나 manual)."""
    items = []
    if folder.is_dir():
        for entry in folder.iterdir():
            if not entry.is_file() or entry.suffix != '.json':
                continue
            name, stamp, kind = split_stamped_kind(entry.name)
            st = entry.stat()
            items.append({'file': entry.name, 'name': name, 'stamp': stamp, 'kind': kind,
                          'size': st.st_size, 'mtime': int(st.st_mtime), '_ns': st.st_mtime_ns})
    # ⚠ 정렬은 나노초 mtime 이다. 이력은 copyfile 로 만들어 **남긴 시각**이 mtime 이므로 이 순서가
    #   곧 판의 순서다. 초 단위 stamp 로 정렬하면 같은 초에 두 번 남긴 것의 앞뒤를 못 가린다.
    items.sort(key=lambda it: (it['_ns'], it['file']), reverse=True)
    for it in items:
        del it['_ns']
    return items


# @complexity time=O(n log n) space=O(n) cc=6
def prune_stamped(folder, name, keep, kind=None):
    """같은 이름의 항목을 최근 keep 개만 남긴다. name 이 None 이면 폴더 전체를, kind 가 None 이면 종류를 가리지 않고 센다.

    ⚠ 이력은 종류별로 부른다(RM-25) — 자동 담기의 솎기가 손 저장 판을 세면 「어제 것」이 사라진다.
    """
    items = [it for it in list_stamped(folder)
             if (name is None or it['name'] == name) and (kind is None or it['kind'] == kind)]
    for it in items[keep:]:
        try:
            (folder / it['file']).unlink()
        except OSError:
            pass


# @complexity time=O(k) space=O(1) cc=3
def unique_stamped(folder, name, stamp, kind=None):
    """같은 초에 두 번 남겨도 겹치지 않게 '-2' 를 붙인다. kind='auto' 면 시각 뒤에 `.auto` 표식을 단다."""
    tail = f'.{kind}' if kind == HISTORY_KIND_AUTO else ''
    dest = folder / f'{name}.{stamp}{tail}.json'
    n = 2
    while dest.exists():
        dest = folder / f'{name}.{stamp}-{n}{tail}.json'
        n += 1
    return dest


# @complexity time=O(n log n) space=O(n) cc=7
def snapshot_before_overwrite(target, auto=False):
    """덮어쓰기 직전의 파일을 .history 에 복사해 둔다. 실패해도 저장을 막지 않는다(최선 노력).

    auto 면 10분에 한 장만(직전 판이 어느 종류든 10분 안이면 건너뛴다) `.auto` 표식으로 남기고 자동 담기 칸(12장)만 솎는다.
    아니면 매번 남기고 손 저장 칸(20장)만 솎는다 — 두 칸은 서로를 밀어내지 않는다(RM-25).
    """
    if not target.is_file():
        return None
    folder = target.parent / HISTORY_DIR
    name = target.stem
    is_draft = auto or name.startswith(DRAFT_PREFIX)
    kind = HISTORY_KIND_AUTO if is_draft else HISTORY_KIND_MANUAL
    try:
        folder.mkdir(parents=True, exist_ok=True)
        if is_draft:
            newest = next((it for it in list_stamped(folder) if it['name'] == name), None)
            if newest and time.time() - newest['mtime'] < DRAFT_HISTORY_GAP_SEC:
                return None
        dest = unique_stamped(folder, name, stamp_of(target.stat().st_mtime), kind)
        # copy2 가 아니라 copyfile — 이력 파일의 mtime 은 「남긴 시각」이어야 목록이 판의 순서가 된다.
        # 그 판을 마지막으로 고친 시각은 파일 이름의 stamp 가 든다.
        shutil.copyfile(target, dest)
        prune_stamped(folder, name, DRAFT_HISTORY_KEEP if is_draft else HISTORY_KEEP, kind)
        return dest
    except OSError:
        return None


def mtime_ns_of(path):
    """파일의 시각(나노초). 없으면 None. 이것이 「내가 아는 판」의 표식이다."""
    try:
        return path.stat().st_mtime_ns
    except OSError:
        return None


def write_atomic(target, raw):
    """임시 파일에 쓰고 제자리로 바꾼다. 쓰다 죽어도 반쪽 파일이 target 자리에 서지 않는다."""
    tmp = target.with_name(f'{target.name}.tmp-{os.getpid()}')
    try:
        tmp.write_bytes(raw)
        os.replace(tmp, target)
    finally:
        if tmp.exists():
            try:
                tmp.unlink()
            except OSError:
                pass


LLM_DEFAULTS = {
    'anthropic': {'model': 'claude-opus-5', 'baseUrl': 'https://api.anthropic.com'},
    'openai': {'model': 'gpt-5', 'baseUrl': 'https://api.openai.com'},
    'ollama': {'model': 'llama3.1', 'baseUrl': 'http://127.0.0.1:11434'},
}
LLM_KEY_ENV = {'anthropic': 'ANTHROPIC_API_KEY', 'openai': 'OPENAI_API_KEY'}


def normalize_llm(raw):
    """설정 파일의 llm 블록을 채운 dict 로. 모르는 제공자는 anthropic 으로 떨어진다."""
    src = raw if isinstance(raw, dict) else {}
    provider = src.get('provider') if src.get('provider') in LLM_DEFAULTS else 'anthropic'
    d = LLM_DEFAULTS[provider]
    return {
        'provider': provider,
        'model': str(src.get('model') or d['model']),
        'baseUrl': str(src.get('baseUrl') or d['baseUrl']).rstrip('/'),
        'apiKey': str(src.get('apiKey') or ''),
    }


class Config:
    def __init__(self, root, subdir, path=None, llm=None, models_dir=None, pose_model=None,
                 projects_subdir=None):
        self.root = Path(root).expanduser().resolve()
        self.subdir = safe_segment(subdir, DEFAULT_SUBDIR)
        # 프로젝트 파일 폴더. 영상과 같은 root 아래 형제다 — 이름만 따로 바꿀 수 있다.
        self.projects_subdir = safe_segment(projects_subdir, DEFAULT_PROJECTS_SUBDIR)
        # ⚠ 기본값을 인자 자리에 두지 않는다 — 파이썬은 import 때 한 번만 재고, 그러면 옛 설정이
        #   생기거나 사라져도 이 값이 따라오지 않는다.
        self.path = Path(path) if path else default_config_file()
        self.llm = normalize_llm(llm)
        # ⚠ 모델 보관 위치는 영상 보관 루트와 **따로**다. 영상은 외장 디스크에 두고 모델은 저장소 옆에
        #   두는 것이 흔하고, 무엇보다 사용자가 "어디에 저장할지" 를 이 항목 하나로 정하기를 원한다.
        self.models_dir = Path(models_dir or default_models_dir()).expanduser().resolve()
        self.pose_model = pose_model if pose_model in POSE_MODELS else DEFAULT_POSE_MODEL

    @property
    def dir(self):
        return self.root / self.subdir

    @property
    def projects_dir(self):
        return self.root / self.projects_subdir

    def to_json(self):
        return {
            'root': str(self.root), 'subdir': self.subdir, 'dir': str(self.dir),
            'projectsSubdir': self.projects_subdir, 'projectsDir': str(self.projects_dir),
        }

    def models_json(self):
        """모델 보관 위치와 파일별 있음/없음. 브라우저가 이걸 보고 '받아 두세요' 를 띄운다."""
        files = []
        ready = True
        missing = 0
        missing_bytes = 0
        for entry in MODEL_FILES:
            target = self.models_dir / entry['name']
            present = target.is_file()
            needed = model_is_needed(entry, self.pose_model)
            files.append({
                'key': entry['key'], 'name': entry['name'], 'label': entry['label'],
                'group': entry['group'], 'needed': needed, 'optional': entry['optional'],
                'present': present, 'bytes': target.stat().st_size if present else 0,
                'approx': entry.get('approx', 0), 'url': '/models/' + entry['name'],
            })
            if needed and not present:
                ready = False
                missing += 1
                missing_bytes += entry.get('approx', 0)
        return {'dir': str(self.models_dir), 'poseModel': self.pose_model, 'ready': ready,
                'missing': missing, 'missingBytes': missing_bytes,
                'version': MEDIAPIPE_VERSION, 'sizes': POSE_MODEL_BYTES,
                'canChoose': folder_chooser() is not None, 'suggestions': models_suggestions(),
                'files': files}

    def replace(self, **changes):
        """바꿀 것만 주고 나머지는 그대로 이어받은 새 Config(2026-09-13).

        ⚠ **필드를 나열해 다시 짓는 코드를 더 만들지 않는다.** 그렇게 하던 자리가 다섯 군데였고
          그중 셋이 실제로 값을 떨어뜨렸다 — 보관 루트를 바꾸면 모델 설정이, 모델 폴더를 바꾸면
          안무표 하위 폴더가 기본값으로 돌아갔다. 필드가 늘 때 여기만 고치면 된다.
          → 개발 원칙 D-4 / 버그 기록 「보관 루트를 바꾸면 …」
        """
        fields = {
            'root': self.root, 'subdir': self.subdir, 'path': self.path, 'llm': self.llm,
            'models_dir': self.models_dir, 'pose_model': self.pose_model,
            'projects_subdir': self.projects_subdir,
        }
        fields.update(changes)
        return Config(**fields)

    def llm_key(self):
        """설정 파일의 키가 있으면 그것, 없으면 환경 변수. 로컬(ollama)은 키가 필요 없다."""
        if self.llm['apiKey']:
            return self.llm['apiKey']
        env = LLM_KEY_ENV.get(self.llm['provider'])
        return os.environ.get(env, '') if env else ''

    def llm_is_local_openai(self):
        """openai 호환이지만 OpenAI 가 아닌 서버(LM Studio·llama.cpp·vLLM). 키가 없어도 시도한다."""
        return self.llm['provider'] == 'openai' and 'api.openai.com' not in self.llm['baseUrl']

    def llm_public(self):
        """브라우저에 보여도 되는 것만. 키 값은 절대 나가지 않는다."""
        has_key = bool(self.llm_key())
        return {
            'provider': self.llm['provider'], 'model': self.llm['model'], 'baseUrl': self.llm['baseUrl'],
            'hasKey': has_key, 'keyFromEnv': has_key and not self.llm['apiKey'],
            'available': self.llm['provider'] == 'ollama' or self.llm_is_local_openai() or has_key,
        }

    def save(self):
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)   # 설정 폴더는 첫 저장 때 생긴다
            self.path.write_text(json.dumps({
                'root': str(self.root), 'subdir': self.subdir, 'llm': self.llm,
                'modelsDir': str(self.models_dir), 'poseModel': self.pose_model,
                'projectsSubdir': self.projects_subdir,
            }, ensure_ascii=False, indent=2))
        except OSError:
            pass

    @staticmethod
    def load(default_root, default_subdir, path=None):
        root, subdir, llm = default_root, default_subdir, None
        models_dir, pose_model, projects_subdir = None, None, None
        try:
            data = json.loads(Path(path).read_text())
            root = data.get('root') or root
            subdir = data.get('subdir') or subdir
            llm = data.get('llm')
            models_dir = data.get('modelsDir')
            pose_model = data.get('poseModel')
            projects_subdir = data.get('projectsSubdir')
        except (OSError, ValueError):
            pass
        return Config(root, subdir, path, llm, models_dir, pose_model, projects_subdir)


# ─────────────────────────────────────────────────────────────────────────────
# LLM — 말로 적은 안무 → 다듬은 설명 → 안무표 스키마
# ─────────────────────────────────────────────────────────────────────────────

# 안무표 스키마. 브라우저(src/domain/choreoPlan.js)가 같은 모양을 정규화한다 — 한쪽을 고치면 다른 쪽도 고친다.
PLAN_SCHEMA = {
    'type': 'object',
    'properties': {
        'title': {'type': 'string', 'description': '안무를 한 줄로 요약한 제목'},
        'moves': {
            'type': 'array',
            'description': '안무표에 놓을 동작. 시간 순서대로.',
            'items': {
                'type': 'object',
                'properties': {
                    'bar': {'type': 'integer', 'description': '마디 번호. 1 이 첫 마디(8x1). 0 은 intro'},
                    'count': {'type': 'integer', 'description': '그 마디 안의 시작 카운트. 1 부터 마디의 카운트 수까지'},
                    'length': {'type': 'integer', 'description': '몇 카운트 동안인가. 1 이상. 마디를 넘어가도 된다'},
                    'name': {'type': 'string', 'description': '동작 이름. 동작 목록에 있는 이름이면 정확히 그 표기로'},
                    'category': {'type': 'string', 'description': '카테고리 키. 목록에 없는 새 동작일 때만 고른다'},
                    'note': {'type': 'string', 'description': '비고(선택). 방향·팔 동작 같은 부연'},
                },
                'required': ['bar', 'count', 'length', 'name', 'category', 'note'],
                'additionalProperties': False,
            },
        },
        'notes': {'type': 'array', 'items': {'type': 'string'}, 'description': '애매해서 임의로 정한 것, 사용자에게 물을 것'},
    },
    'required': ['title', 'moves', 'notes'],
    'additionalProperties': False,
}


def plan_system_prompt(context):
    cols = int(context.get('cols') or 8)
    rows = int(context.get('rows') or 8)
    moves = [str(m) for m in (context.get('moves') or [])][:400]
    cats = context.get('categories') or {}
    cat_lines = ', '.join(f'{k}({v})' for k, v in list(cats.items())[:40]) or 'step'
    return (
        '너는 스윙/재즈 솔로 안무 편집기의 도우미다. 안무표는 격자다: 한 행이 한 마디이고 한 마디는 '
        f'{cols}카운트다(카운트 1..{cols}). 지금 안무표는 마디 1..{rows} 가 있고 마디 0 은 intro 다. '
        '사용자는 안무를 말로 하거나 대충 적는다 — 음성 인식 오류, 줄임말, 순서 뒤섞임이 있을 수 있다.\n'
        f'동작 목록(있으면 이 표기를 그대로 쓴다): {", ".join(moves) if moves else "(비어 있음)"}\n'
        f'카테고리 키(라벨): {cat_lines}\n'
        '규칙: 마디·카운트가 명시되지 않으면 앞 동작이 끝난 다음 카운트에 이어 붙인다. 길이가 없으면 '
        '동작 이름으로 흔한 길이를 고른다(예: 찰스턴 8, 재즈 스퀘어 8, 킥볼체인지 2, 스텝 1). '
        '한 마디를 넘어가면 다음 마디로 이어진다. 확실하지 않은 것은 지어내지 말고 notes 에 적는다.'
    )


REFINE_INSTRUCTION = (
    '아래 텍스트를 안무 설명으로 다듬어라. 출력은 한국어 평문이고, 마디와 카운트를 명시한 한 줄이 동작 하나다 '
    '(예: "8x1 1카운트부터 8카운트: 찰스턴"). 동작 목록에 있는 이름은 그 표기로 바꾸고, 음성 인식 오류로 보이는 '
    '단어는 가장 그럴듯한 동작으로 고치되 고친 것은 줄 끝에 (원문: …) 로 남겨라. 설명 외의 말은 붙이지 마라.\n\n텍스트:\n'
)

COMPOSE_INSTRUCTION = '아래 안무 설명을 스키마에 맞는 JSON 으로 만들어라.\n\n설명:\n'

# ── 들은 말 → 동작 이름 (2026-09-22) ────────────────────────────────────────────
#
# `말로 채우기`(refine/compose)와 **일부러 갈라 둔** 작은 길이다. 저쪽은 안무 전체를 받아 격자
# 좌표까지 정하지만, 이쪽이 아는 것은 「이 한 마디가 어느 동작을 가리키나」 하나다. 자리는 이미
# 받아 적기가 정해 놓았다. 그래서 프롬프트도 출력도 훨씬 작고, 그만큼 빨리 돌아온다.
#
# 이 길이 실제로 푸는 문제는 하나다 — **한글로 옮겨 적은 영어를 원어로 되돌리는 것.**
# 「킥볼체인지」와 `Kick Ball Change` 는 글자가 한 자도 겹치지 않아 규칙으로는 못 맞춘다
# (그 규칙은 src/domain/moveMatch.js 에 있고, 거기서 확신이 선 것은 여기까지 오지 않는다).

NAME_SCHEMA = {
    'type': 'object',
    'properties': {
        'names': {
            'type': 'array',
            'description': '들은 말 하나당 하나. 들어온 순서를 그대로 지킨다.',
            'items': {
                'type': 'object',
                'properties': {
                    'heard': {'type': 'string', 'description': '들은 말 그대로(짝을 맞추는 데 쓴다)'},
                    'name': {'type': 'string', 'description': '붙일 동작 이름. 목록에 있으면 정확히 그 표기'},
                    'category': {'type': 'string', 'description': '카테고리 키. 목록에 없는 새 동작일 때만 고른다'},
                    'isNew': {'type': 'boolean', 'description': '동작 목록에 없는 이름인가'},
                    'sure': {'type': 'boolean', 'description': '확신하는가. 아니면 화면이 사람에게 확인을 받는다'},
                },
                'required': ['heard', 'name', 'category', 'isNew', 'sure'],
                'additionalProperties': False,
            },
        },
    },
    'required': ['names'],
    'additionalProperties': False,
}


def name_system_prompt(context):
    moves = [str(m) for m in (context.get('moves') or [])][:400]
    cats = context.get('categories') or {}
    cat_lines = ', '.join(f'{k}({v})' for k, v in list(cats.items())[:40]) or 'step'
    return (
        '너는 스윙/재즈 솔로 안무 편집기의 도우미다. 사용자가 영상을 보며 **마이크에 대고 말한** 동작 이름을 '
        '받아 적은 글자가 들어온다. 음성 인식 오류·말버릇·줄임말이 섞여 있다.\n'
        f'동작 목록: {", ".join(moves) if moves else "(비어 있음)"}\n'
        f'카테고리 키(라벨): {cat_lines}\n'
        '규칙:\n'
        '1. 목록에 있는 동작을 가리키는 말이면 **목록의 표기를 글자 그대로** 낸다. 한국어 발음으로 적힌 영어 이름이 '
        '가장 흔하다 — 「킥볼체인지」는 Kick Ball Change, 「수지큐」는 Suzie Q, 「쇼티조지」는 Shorty George 다.\n'
        '2. 목록에 없으면 들은 말을 깔끔한 이름으로 다듬고 isNew 를 참으로, category 를 고른다.\n'
        '3. **지어내지 마라.** 무슨 동작인지 모르겠으면 들은 말을 그대로 name 에 넣고 sure 를 거짓으로 둔다. '
        '엉뚱한 동작을 확신해서 붙이면 사용자는 영상을 다시 보기 전까지 그것을 모른다.\n'
        '4. 들어온 개수와 순서를 그대로 지킨다. heard 에는 들은 말을 손대지 말고 그대로 넣는다.'
    )


NAME_INSTRUCTION = '아래 말들을 동작 이름으로 바꿔라. 한 줄이 하나다.\n\n'


def validate_names(raw, texts):
    """NAME_SCHEMA 의 손 검증. 짝이 안 맞는 것은 버리지 않고 **들은 말 그대로**로 채운다 —
    한 줄이 비면 그 블록만 이름이 사라져, 사용자는 무엇이 빠졌는지 알 수 없다."""
    if not isinstance(raw, dict):
        return None, 'names 응답이 객체가 아닙니다'
    by_heard = {}
    for item in raw.get('names') or []:
        if not isinstance(item, dict):
            continue
        heard = str(item.get('heard') or '').strip()
        name = str(item.get('name') or '').strip()
        if not heard or not name:
            continue
        by_heard.setdefault(heard, {
            'heard': heard, 'name': name,
            'category': str(item.get('category') or ''),
            'isNew': bool(item.get('isNew')),
            'sure': bool(item.get('sure')),
        })
    out = []
    for t in texts:
        hit = by_heard.get(t)
        out.append(hit or {'heard': t, 'name': t, 'category': '', 'isNew': True, 'sure': False})
    return {'names': out}, None


def http_json(url, payload, headers, timeout=180):
    """POST JSON → (status, json). 네트워크·HTTP 오류는 (status, {'error': …}) 로 접는다."""
    body = json.dumps(payload, ensure_ascii=False).encode('utf-8')
    req = urllib.request.Request(url, data=body, method='POST', headers={'Content-Type': 'application/json', **headers})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            return res.status, json.loads(res.read().decode('utf-8') or '{}', strict=False)
    except urllib.error.HTTPError as e:
        try:
            detail = json.loads(e.read().decode('utf-8') or '{}', strict=False)
        except ValueError:
            detail = {}
        msg = (detail.get('error') or {}).get('message') if isinstance(detail.get('error'), dict) else detail.get('error')
        return e.code, {'error': msg or f'HTTP {e.code}'}
    except (urllib.error.URLError, OSError, ValueError) as e:
        return 0, {'error': str(e)}


def call_llm(config, system, user, schema=None):
    """제공자별 호출. schema 가 있으면 JSON(dict), 없으면 평문(str). 실패는 예외가 아니라 ('', error) 다."""
    llm = config.llm
    provider, model, base = llm['provider'], llm['model'], llm['baseUrl']
    key = config.llm_key()

    if provider == 'anthropic':
        if not key:
            return None, 'ANTHROPIC_API_KEY 가 없습니다. 설정에서 키를 넣거나 서버 환경 변수로 주세요.'
        payload = {
            'model': model, 'max_tokens': 16000,
            'system': system, 'messages': [{'role': 'user', 'content': user}],
            'fallbacks': 'default',                       # 거부 시 서버가 다른 모델로 이어서 답한다
        }
        if schema:
            payload['output_config'] = {'format': {'type': 'json_schema', 'schema': schema}}
        status, data = http_json(f'{base}/v1/messages', payload, {
            'x-api-key': key, 'anthropic-version': '2023-06-01',
            'anthropic-beta': 'server-side-fallback-2026-07-01',
        })
        if status != 200:
            return None, f'Claude 응답 실패: {data.get("error")}'
        if data.get('stop_reason') == 'refusal':
            return None, 'Claude 가 이 요청을 거절했습니다.'
        text = ''.join(b.get('text', '') for b in data.get('content', []) if b.get('type') == 'text')
        return _finish(text, schema)

    if provider == 'openai' and not config.llm_is_local_openai():
        local = False
        if not key and not local:
            return None, 'OPENAI_API_KEY 가 없습니다. 설정에서 키를 넣거나 서버 환경 변수로 주세요.'
        payload = {
            'model': model,
            'messages': [{'role': 'system', 'content': system}, {'role': 'user', 'content': user}],
        }
        if schema:
            payload['response_format'] = {'type': 'json_schema', 'json_schema': {'name': 'choreo_plan', 'schema': schema, 'strict': True}}
        headers = {'Authorization': f'Bearer {key}'} if key else {}
        status, data = http_json(f'{base}/v1/chat/completions', payload, headers, timeout=600 if local else 180)
        if status == 401 and local:
            return None, f'{base} 가 API 토큰을 요구합니다(LM Studio 는 Developer 탭의 API token). 설정의 API 키 칸에 넣으세요.'
        if status != 200:
            return None, f'{"로컬 OpenAI 호환 서버" if local else "OpenAI"} 응답 실패: {data.get("error")}'
        choices = data.get('choices') or []
        text = ((choices[0].get('message') or {}).get('content') or '') if choices else ''
        return _finish(text, schema)

    # 로컬 — Ollama 또는 OpenAI 호환(LM Studio·llama.cpp·vLLM). 어느 쪽인지는 서버에 물어서 정한다.
    # 사용자가 제공자 종류를 틀리게 골라도 되게 하려는 것이다: 주소만 맞으면 된다.
    kind, models = detect_local(base, key)
    if kind is None:
        return None, f'{base} 에서 LLM 서버를 찾지 못했습니다. Ollama 나 LM Studio 가 그 주소·포트에 떠 있는지, 토큰이 필요한 서버면 API 키 칸에 넣었는지 확인하세요.'
    if models and model not in models:
        model = models[0]                      # 로드된(또는 첫) 모델로. 설정의 이름은 그 서버에 없다
    headers = {'Authorization': f'Bearer {key}'} if key else {}
    if kind == 'ollama':
        payload = {
            'model': model, 'stream': False,
            'messages': [{'role': 'system', 'content': system}, {'role': 'user', 'content': user}],
        }
        if schema:
            payload['format'] = schema
        status, data = http_json(f'{base}/api/chat', payload, headers, timeout=600)
        if status != 200:
            return None, f'로컬 LLM(Ollama) 응답 실패: {data.get("error")} — 모델 {model} 이 받아져 있는지 확인하세요.'
        text = (data.get('message') or {}).get('content') or ''
        return _finish(text, schema)
    # ⚠ 로컬 OpenAI 호환에는 문법 제약(json_schema strict)을 걸지 않는다. LM Studio 에서 추론 모델에 문법을
    #   걸면 10분이 지나도 답이 없었다(추론 토큰까지 문법에 묶이는 것으로 보인다). 대신 스키마를 프롬프트에
    #   넣고 JSON 만 내라고 한 뒤 느슨하게 파싱한다(코드 펜스·앞뒤 말 제거). 검증은 어차피 validate_plan 이 한다.
    user_text = user
    if schema:
        user_text = (
            user + '\n\n출력은 아래 JSON 스키마를 만족하는 JSON 객체 **하나만**이다. 설명·코드 펜스·다른 말을 붙이지 마라.\n'
            + json.dumps(schema, ensure_ascii=False)
        )
    payload = {
        'model': model, 'stream': False, 'max_tokens': 8000,
        'messages': [{'role': 'system', 'content': system}, {'role': 'user', 'content': user_text}],
    }
    status, data = http_json(f'{base}/v1/chat/completions', payload, headers, timeout=900)
    if status == 401:
        return None, f'{base} 가 API 토큰을 요구합니다(LM Studio 는 Developer 탭의 API token). 설정의 API 키 칸에 넣으세요.'
    if status != 200:
        return None, f'로컬 LLM(OpenAI 호환) 응답 실패: {data.get("error")}'
    choices = data.get('choices') or []
    text = ((choices[0].get('message') or {}).get('content') or '') if choices else ''
    return _finish(text, schema)


LAST_MODEL_DETAILS = {}


def model_details(ids):
    """목록의 id 마다 {id, label, state}. LM Studio 상세가 있으면 아키텍처·양자화·로드 상태를 라벨에 넣는다."""
    out = []
    for i in ids:
        d = LAST_MODEL_DETAILS.get(i)
        if d:
            bits = [b for b in (d['arch'], d['quantization']) if b]
            if d['context']:
                bits.append(f'{int(d["context"]) // 1024}k')
            label = (' · '.join(bits) or i) + (' — 로드됨' if d['state'] == 'loaded' else '') + f'  [{i[:12]}…]' if len(i) > 16 else (' · '.join(bits) or i) + (' — 로드됨' if d['state'] == 'loaded' else '')
            out.append({'id': i, 'label': label, 'state': d['state']})
        else:
            out.append({'id': i, 'label': i, 'state': ''})
    return out


def detect_local(base, key):
    """로컬 주소가 Ollama 인지 OpenAI 호환인지, 그리고 모델 목록. (None, []) 이면 아무것도 안 떠 있다.
    Ollama 는 /api/tags, LM Studio 는 /api/v0/models(종류·로드 상태), 그 밖은 /v1/models 로 안다."""
    headers = {'Authorization': f'Bearer {key}'} if key else {}
    st, d = http_get_json(f'{base}/api/tags', headers, timeout=5)
    if st == 200 and isinstance(d.get('models'), list):
        return 'ollama', sorted(m.get('name', '') for m in d['models'] if m.get('name'))
    st, d = http_get_json(f'{base}/api/v0/models', headers, timeout=5)
    if st == 200 and isinstance(d.get('data'), list):
        llms = [m for m in d['data'] if m.get('id') and m.get('type', 'llm') == 'llm']
        loaded = [m['id'] for m in llms if m.get('state') == 'loaded']
        rest = sorted(m['id'] for m in llms if m.get('state') != 'loaded')
        # 상세는 모듈 전역 캐시에 둔다(list_models 가 details 로 돌려준다). id 가 해시라 사람이 못 읽는다.
        LAST_MODEL_DETAILS.clear()
        for m in llms:
            LAST_MODEL_DETAILS[m['id']] = {
                'arch': m.get('arch') or '', 'quantization': m.get('quantization') or '',
                'state': m.get('state') or '', 'context': m.get('max_context_length') or None,
            }
        return 'openai', loaded + rest
    st, d = http_get_json(f'{base}/v1/models', headers, timeout=5)
    if st == 200 and isinstance(d.get('data'), list):
        return 'openai', sorted(m.get('id', '') for m in d['data'] if m.get('id'))
    if st == 401:
        return 'openai', []                    # 서버는 있는데 토큰이 없다 — 호출부가 401 문구를 낸다
    return None, []


def http_get_json(url, headers, timeout=15):
    req = urllib.request.Request(url, method='GET', headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            return res.status, json.loads(res.read().decode('utf-8') or '{}')
    except urllib.error.HTTPError as e:
        return e.code, {}
    except (urllib.error.URLError, OSError, ValueError):
        return 0, {}


def list_models(config):
    """제공자가 가진 모델 이름들. 못 물어보면(anthropic 은 목록 API 가 있지만 키가 필요) 빈 목록과 이유."""
    llm = config.llm
    base, key = llm['baseUrl'], config.llm_key()
    if llm['provider'] == 'ollama' or config.llm_is_local_openai():
        kind, models = detect_local(base, key)
        if kind is None:
            return [], f'{base} 에서 LLM 서버를 찾지 못했습니다(Ollama · LM Studio 가 떠 있나요?)'
        if not models:
            return [], '토큰이 없거나 틀려 목록을 못 받았습니다' if key == '' else '모델 목록이 비어 있습니다'
        return models, ''
    headers = {'Authorization': f'Bearer {key}'} if key else {}
    if llm['provider'] == 'anthropic':
        if not key:
            return [], '키가 있어야 목록을 받습니다'
        headers['anthropic-version'] = '2023-06-01'
        status, data = http_get_json(f'{base}/v1/models', headers)
    else:
        status, data = http_get_json(f'{base}/v1/models', headers)
    if status == 401:
        return [], '토큰이 없거나 틀려 목록을 못 받았습니다'
    if status != 200:
        return [], f'{base} 에서 모델 목록을 못 받았습니다'
    return sorted(m.get('id', '') for m in data.get('data', []) if m.get('id')), ''


def _finish(text, schema):
    if not schema:
        return text.strip(), None
    try:
        return json.loads(_strip_fence(text), strict=False), None
    except ValueError:
        pass
    # 앞뒤에 말을 붙였으면 첫 '{' 부터 마지막 '}' 까지만 본다.
    a, b = text.find('{'), text.rfind('}')
    if a >= 0 and b > a:
        try:
            return json.loads(text[a:b + 1], strict=False), None
        except ValueError:
            pass
    return None, f'모델이 JSON 이 아닌 답을 냈습니다: {text[:200]}'


def _strip_fence(text):
    t = text.strip()
    m = re.match(r'^```(?:json)?\s*(.*?)\s*```$', t, re.S)
    return m.group(1) if m else t


def validate_plan(plan):
    """PLAN_SCHEMA 의 손 검증(jsonschema 라이브러리 없이). 틀린 항목은 버리고, 왜 버렸는지를 notes 로 남긴다."""
    if not isinstance(plan, dict):
        return None, 'plan 이 객체가 아닙니다'
    out = {'title': str(plan.get('title') or ''), 'moves': [], 'notes': []}
    for n in plan.get('notes') or []:
        if isinstance(n, str) and n.strip():
            out['notes'].append(n.strip())
    for i, m in enumerate(plan.get('moves') or []):
        if not isinstance(m, dict):
            out['notes'].append(f'{i + 1}번째 항목이 객체가 아니라 버렸습니다')
            continue
        try:
            bar = int(m.get('bar'))
            count = int(m.get('count'))
            length = int(m.get('length'))
        except (TypeError, ValueError):
            out['notes'].append(f'{i + 1}번째 항목의 마디·카운트·길이가 숫자가 아니라 버렸습니다')
            continue
        name = str(m.get('name') or '').strip()
        if not name:
            out['notes'].append(f'{i + 1}번째 항목에 동작 이름이 없어 버렸습니다')
            continue
        out['moves'].append({
            'bar': bar, 'count': count, 'length': max(1, length), 'name': name,
            'category': str(m.get('category') or ''), 'note': str(m.get('note') or ''),
        })
    return out, None


# ─────────────────────────────────────────────────────────────────────────────
# 핸들러
# ─────────────────────────────────────────────────────────────────────────────

class Handler(SimpleHTTPRequestHandler):
    config = None          # Config. main() 이 넣는다
    quiet = False
    ffmpeg = None          # ffmpeg 실행 파일 경로 또는 None. main() 이 넣는다
    # 정적 파일(index.html · src/ · admin.html · 문서)의 뿌리. 기본은 저장소 자리이고, 설치형 앱의 런처는
    # --static 으로 앱 묶음 안의 자리를 준다(2026-11-03, RM-28) — 얼린 실행에서 __file__ 의 자리는 임시
    # 압축 해제 폴더라 저장소 자리에 박아 두면 앱 파일을 못 찾는다.
    static_dir = REPO_DIR

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(self.static_dir), **kwargs)

    def log_message(self, fmt, *args):
        if not self.quiet:
            super().log_message(fmt, *args)

    # ── 캐시 ──
    # ⚠ 정적 파일은 **캐시하지 않는다.** 이 프로젝트에는 빌드 단계가 없어서 브라우저가 읽는 .js 가 곧
    #   저장소의 .js 다. 브라우저가 휴리스틱으로 모듈을 붙들고 있으면 고친 코드가 새로고침해도 안 나오고,
    #   그것이 "고쳤는데 안 바뀐다" 로 보인다(2026-09-11 에 실제로 겪었다). 개발용 로컬 서버이므로
    #   전송량은 문제가 아니다. 모델 파일처럼 스스로 Cache-Control 을 붙인 응답은 그대로 둔다.

    def send_header(self, keyword, value):
        if keyword.lower() == 'cache-control':
            self._own_cache = True
        super().send_header(keyword, value)

    def end_headers(self):
        if not getattr(self, '_own_cache', False):
            super().send_header('Cache-Control', 'no-store')
        self._own_cache = False
        super().end_headers()

    # ── 공통 ──

    def _json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def _error(self, status, message, extra=None):
        """오류 한 벌. `extra` 는 호출부가 판단에 쓸 값을 함께 싣는 자리다(예: 충돌한 파일의 시각)."""
        self._json(status, {'ok': False, 'error': message, **(extra or {})})

    def _read_json(self):
        length = int(self.headers.get('Content-Length') or 0)
        raw = self.rfile.read(length) if length else b''
        try:
            return json.loads(raw.decode('utf-8') or '{}')
        except ValueError:
            return None

    # @complexity time=O(n) space=O(n) cc=7
    def _clip_file(self, rel_path):
        """상대 경로 → 실제 파일 경로. 루트 밖이거나 숨은 조각(점으로 시작)이 하나라도 있으면 None.

        ⚠ 숨은 자리(클립 곁 `.pose/` 짝 파일, 데이터 루트 아래 `projects/.history` · `.trash` 의 안무표 판)는
          정해 둔 API(`/api/pose/*` · `/api/projects/*`)로만 닿는다(RM-72). 클립 경로를 푸는 길
          (`/clips/` · `/api/clips/` · 자르기 · 짝 파일)이 모두 이 한 자리를 지나므로 여기서 거른다 —
          `unquote` 뒤의 경로라 `%2E` 로 적은 점도 걸린다. 목록도 점으로 시작하는 이름을 빼고 주니
          화면이 숨은 경로를 클립으로 보내는 일은 없다.
        ⚠ 안무표 폴더(`projects/`)와 모델 폴더는 숨지 않은 이름이어도 클립이 아니다 — 데이터 루트 아래
          형제라 예전에는 `/clips/projects/<안무표>` 로 원본이 읽혔다(RM-80). 지금 `<subdir>` 아래로만
          묶지 않는 것은, 하위 폴더 이름을 바꿔도 옛 클립을 옮기지 않아 옛 안무표의 경로가 옛 이름을 쓰기 때문이다."""
        parts = split_clip_path(rel_path)
        if not parts or any(seg.startswith('.') for seg in parts):
            return None
        target = (self.config.root / Path(*parts)).resolve()
        try:
            target.relative_to(self.config.root)
        except ValueError:
            return None
        for walled in (self.config.projects_dir, self.config.models_dir):
            try:
                target.relative_to(walled.resolve())
                return None
            except ValueError:
                pass
        return target

    # ── 라우팅 ──

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path == '/api/health':
            return self._json(HTTPStatus.OK, {'ok': True, 'mode': 'server', 'ffmpeg': bool(self.ffmpeg),
                                              'pose': self.config.models_json()['ready'], **self.config.to_json()})
        if url.path == '/api/config':
            return self._json(HTTPStatus.OK, self.config.to_json())
        if url.path == '/api/llm/config':
            return self._json(HTTPStatus.OK, self.config.llm_public())
        if url.path == '/api/llm/models':
            models, err = list_models(self.config)
            return self._json(HTTPStatus.OK, {'ok': True, 'models': models, 'details': model_details(models), 'error': err})
        if url.path == '/api/models':
            return self._json(HTTPStatus.OK, self.config.models_json())
        if url.path.startswith('/models/'):
            return self._serve_model(unquote(url.path[len('/models/'):]))
        if url.path == '/api/clips':
            return self._list_clips(parse_qs(url.query))
        # 서버의 관리 화면(2026-09-13). 보관 위치를 정하는 것은 **서버의 일**이라 서버가 자기 화면을 낸다 —
        # 안무 편집기(클라이언트)는 그 값을 읽기만 한다.
        if url.path in ('/admin', '/admin/', '/admin.html'):
            if not is_loopback(self.client_address[0]):
                return self._deny_admin()
            self.path = '/admin.html'
            return super().do_GET()
        if url.path == '/api/storage':
            return self._json(HTTPStatus.OK, {'ok': True, **storage_usage(self.config)})
        if url.path == '/api/volumes':
            return self._json(HTTPStatus.OK, {'ok': True, 'volumes': storage_volumes(self.config.root)})
        if url.path == '/api/projects':
            return self._list_projects()
        # ⚠ 점으로 시작하는 두 이름은 <이름> 경로보다 먼저 잡는다. safe_segment 가 앞의 점을 떼므로
        #   어떤 안무표도 이 이름을 가질 수 없다 — 충돌이 없다.
        if url.path == '/api/projects/.trash':
            return self._list_trash()
        if url.path == '/api/projects/.history':
            return self._list_history(parse_qs(url.query))
        if url.path.startswith('/api/projects/'):
            return self._read_project(unquote(url.path[len('/api/projects/'):]))
        if url.path.startswith('/api/clips/'):
            return self._head_clip(unquote(url.path[len('/api/clips/'):]))
        if url.path.startswith('/api/pose/'):
            return self._read_pose(unquote(url.path[len('/api/pose/'):]))
        if url.path.startswith('/clips/'):
            return self._serve_clip(unquote(url.path[len('/clips/'):]))
        if self._hidden(url.path):
            return self.send_error(HTTPStatus.NOT_FOUND)
        return super().do_GET()

    @staticmethod
    def _hidden(path):
        """숨김 파일·폴더(.git, .clipserver.json …)는 정적으로 내주지 않는다."""
        return any(seg.startswith('.') for seg in unquote(path).split('/') if seg)

    def do_HEAD(self):
        url = urlsplit(self.path)
        if url.path.startswith('/models/'):
            return self._serve_model(unquote(url.path[len('/models/'):]), head_only=True)
        if url.path.startswith('/api/clips/'):
            return self._head_clip(unquote(url.path[len('/api/clips/'):]))
        if url.path.startswith('/clips/'):
            return self._serve_clip(unquote(url.path[len('/clips/'):]), head_only=True)
        if self._hidden(url.path):
            return self.send_error(HTTPStatus.NOT_FOUND)
        return super().do_HEAD()

    def do_DELETE(self):
        # ⚠ 지금 지우는 것은 **프로젝트 파일뿐**이다. 영상 클립은 지우지 않는다 — 수십 MB 를
        #   되돌릴 길 없이 날리는 버튼을 만들지 않기로 했다(2026-09-13 결정).
        url = urlsplit(self.path)
        if url.path == '/api/projects':
            return self._delete_project(parse_qs(url.query))
        return self._error(HTTPStatus.NOT_FOUND, 'no such endpoint')

    def do_PUT(self):
        url = urlsplit(self.path)
        if url.path == '/api/config':
            return self._put_config()
        if url.path == '/api/llm/config':
            return self._put_llm_config()
        if url.path == '/api/clips':
            return self._put_clip(parse_qs(url.query))
        if url.path == '/api/projects':
            return self._put_project(parse_qs(url.query))
        if url.path == '/api/models/config':
            return self._put_models_config()
        if url.path.startswith('/api/pose/'):
            return self._put_pose(unquote(url.path[len('/api/pose/'):]))
        return self._error(HTTPStatus.NOT_FOUND, 'no such endpoint')

    def do_POST(self):
        url = urlsplit(self.path)
        if url.path == '/api/llm/refine':
            return self._llm_refine()
        if url.path == '/api/llm/compose':
            return self._llm_compose()
        if url.path == '/api/llm/name':
            return self._llm_name()
        if url.path == '/api/projects/restore':
            return self._restore_project()
        if url.path == '/api/clips/trim':
            return self._trim_clip()
        if url.path == '/api/models/fetch':
            return self._fetch_model()
        if url.path == '/api/models/choose':
            return self._choose_models_dir()
        return self._error(HTTPStatus.NOT_FOUND, 'no such endpoint')

    # ── LLM ──

    def _put_llm_config(self):
        data = self._read_json()
        if data is None or not isinstance(data, dict):
            return self._error(HTTPStatus.BAD_REQUEST, 'invalid json')
        cur = dict(self.config.llm)
        if 'provider' in data:
            if data['provider'] not in LLM_DEFAULTS:
                return self._error(HTTPStatus.BAD_REQUEST, 'unknown provider')
            if data['provider'] != cur['provider']:
                # 제공자를 바꾸면 모델·주소는 그 제공자의 기본값으로 시작한다(요청에 값이 있으면 그것이 이긴다).
                cur = {'provider': data['provider'], 'model': '', 'baseUrl': '', 'apiKey': cur['apiKey']}
        for k in ('model', 'baseUrl'):
            if isinstance(data.get(k), str):
                cur[k] = data[k].strip()
        if isinstance(data.get('apiKey'), str):
            cur['apiKey'] = data['apiKey'].strip()          # 빈 문자열 = 키 지우기(환경 변수로 돌아간다)
        self.config.llm = normalize_llm(cur)
        self.config.save()
        return self._json(HTTPStatus.OK, self.config.llm_public())

    def _llm_refine(self):
        data = self._read_json()
        if not isinstance(data, dict) or not str(data.get('text') or '').strip():
            return self._error(HTTPStatus.BAD_REQUEST, 'text is required')
        context = data.get('context') if isinstance(data.get('context'), dict) else {}
        text, err = call_llm(self.config, plan_system_prompt(context), REFINE_INSTRUCTION + str(data['text']))
        if err:
            return self._error(HTTPStatus.BAD_GATEWAY, err)
        return self._json(HTTPStatus.OK, {'ok': True, 'prompt': text})

    def _llm_name(self):
        data = self._read_json()
        texts = data.get('texts') if isinstance(data, dict) else None
        if not isinstance(texts, list):
            return self._error(HTTPStatus.BAD_REQUEST, 'texts is required')
        texts = [str(t).strip() for t in texts if str(t or '').strip()][:30]
        if not texts:
            return self._error(HTTPStatus.BAD_REQUEST, 'texts is required')
        context = data.get('context') if isinstance(data.get('context'), dict) else {}
        raw, err = call_llm(
            self.config, name_system_prompt(context),
            NAME_INSTRUCTION + '\n'.join(texts), NAME_SCHEMA
        )
        if err:
            return self._error(HTTPStatus.BAD_GATEWAY, err)
        names, verr = validate_names(raw, texts)
        if verr:
            return self._error(HTTPStatus.BAD_GATEWAY, verr)
        return self._json(HTTPStatus.OK, {'ok': True, **names})

    def _llm_compose(self):
        data = self._read_json()
        if not isinstance(data, dict) or not str(data.get('prompt') or '').strip():
            return self._error(HTTPStatus.BAD_REQUEST, 'prompt is required')
        context = data.get('context') if isinstance(data.get('context'), dict) else {}
        raw, err = call_llm(self.config, plan_system_prompt(context), COMPOSE_INSTRUCTION + str(data['prompt']), PLAN_SCHEMA)
        if err:
            return self._error(HTTPStatus.BAD_GATEWAY, err)
        plan, verr = validate_plan(raw)
        if verr:
            return self._error(HTTPStatus.BAD_GATEWAY, verr)
        return self._json(HTTPStatus.OK, {'ok': True, 'plan': plan})

    # ── 설정 ──

    def _put_config(self):
        # ⚠ 보관 위치는 **서버 앞에 앉은 사람만** 바꾼다(2026-09-13 결정). 같은 망의 다른 기기는
        #   영상을 올리고 안무표를 저장할 수 있지만, 그것이 *어느 디스크에 쌓일지* 는 정하지 못한다.
        if not is_loopback(self.client_address[0]):
            return self._deny_admin(as_json=True)
        data = self._read_json()
        if data is None or not isinstance(data, dict):
            return self._error(HTTPStatus.BAD_REQUEST, 'invalid json')
        root = data.get('root', str(self.config.root))
        subdir = data.get('subdir', self.config.subdir)
        projects_subdir = data.get('projectsSubdir', self.config.projects_subdir)
        if not isinstance(root, str) or not root.strip():
            return self._error(HTTPStatus.BAD_REQUEST, 'root must be a non-empty path')
        # ⚠ **바꾸지 않는 값을 전부 이어 준다.** 그전에는 llm 만 넘겨서, 보관 루트를 바꾸는 순간
        #   modelsDir·poseModel 이 조용히 기본값으로 돌아갔다(2026-09-13 에 projectsSubdir 을 더하며 찾음).
        candidate = self.config.replace(root=root.strip(), subdir=subdir, projects_subdir=projects_subdir)
        try:
            candidate.dir.mkdir(parents=True, exist_ok=True)
            candidate.projects_dir.mkdir(parents=True, exist_ok=True)
        except OSError as e:
            return self._error(HTTPStatus.BAD_REQUEST, f'cannot create {candidate.dir}: {e}')
        type(self).config = candidate
        candidate.save()
        return self._json(HTTPStatus.OK, candidate.to_json())

    # ── 클립 ──

    def _put_clip(self, query):
        name = safe_segment((query.get('name') or [''])[0], 'clip')
        project = project_dir_name((query.get('project') or [''])[0])
        length = int(self.headers.get('Content-Length') or 0)
        if length <= 0:
            return self._error(HTTPStatus.BAD_REQUEST, 'empty body')
        target_dir = self.config.dir / project
        try:
            target_dir.mkdir(parents=True, exist_ok=True)
        except OSError as e:
            return self._error(HTTPStatus.INTERNAL_SERVER_ERROR, f'cannot create {target_dir}: {e}')
        final = name
        n = 2
        while (target_dir / final).exists():
            final = numbered_name(name, n)
            n += 1
        target = target_dir / final
        remaining = length
        try:
            with open(target, 'wb') as out:
                while remaining > 0:
                    chunk = self.rfile.read(min(1 << 20, remaining))
                    if not chunk:
                        break
                    out.write(chunk)
                    remaining -= len(chunk)
        except OSError as e:
            return self._error(HTTPStatus.INTERNAL_SERVER_ERROR, f'write failed: {e}')
        rel = f'{self.config.subdir}/{project}/{final}'
        return self._json(HTTPStatus.CREATED, {'ok': True, 'path': rel, 'url': '/clips/' + rel, 'size': target.stat().st_size})

    # ── 자세 분석 모델 ──

    def _models_file(self, rel_path):
        """모델 폴더 기준 상대 경로 → 실제 파일 경로. 폴더 밖이면 None."""
        parts = split_clip_path(rel_path)
        if not parts:
            return None
        target = (self.config.models_dir / Path(*parts)).resolve()
        try:
            target.relative_to(self.config.models_dir)
        except ValueError:
            return None
        return target

    def _serve_model(self, rel_path, head_only=False):
        target = self._models_file(rel_path)
        if not target or not target.is_file():
            self.send_error(HTTPStatus.NOT_FOUND, 'no such model file')
            return
        size = target.stat().st_size
        ctype = mimetypes.guess_type(str(target))[0] or 'application/octet-stream'
        self.send_response(HTTPStatus.OK)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(size))
        # 한 번 받으면 바뀌지 않는 파일이다(버전이 경로가 아니라 내용에 박혀 있으므로 서버가 바꿀 때만 바뀐다).
        self.send_header('Cache-Control', 'public, max-age=86400')
        self.end_headers()
        if head_only or self.command == 'HEAD':
            return
        try:
            with open(target, 'rb') as f:
                while True:
                    chunk = f.read(1 << 20)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _put_models_config(self):
        data = self._read_json()
        if data is None or not isinstance(data, dict):
            return self._error(HTTPStatus.BAD_REQUEST, 'invalid json')
        models_dir = data.get('dir', str(self.config.models_dir))
        pose_model = data.get('poseModel', self.config.pose_model)
        if not isinstance(models_dir, str) or not models_dir.strip():
            return self._error(HTTPStatus.BAD_REQUEST, 'dir must be a non-empty path')
        if pose_model not in POSE_MODELS:
            return self._error(HTTPStatus.BAD_REQUEST, f'poseModel must be one of {", ".join(POSE_MODELS)}')
        # ⚠ 2026-09-13 까지 여기가 projects_subdir 를 떨어뜨렸다 — 모델 폴더를 바꾸면 안무표 하위
        #   폴더가 조용히 기본값으로 돌아갔다. replace 가 그 부류를 끝낸다.
        candidate = self.config.replace(models_dir=models_dir.strip(), pose_model=pose_model)
        try:
            candidate.models_dir.mkdir(parents=True, exist_ok=True)
        except OSError as e:
            return self._error(HTTPStatus.BAD_REQUEST, f'cannot create {candidate.models_dir}: {e}')
        type(self).config = candidate
        candidate.save()
        return self._json(HTTPStatus.OK, candidate.models_json())

    def _choose_models_dir(self):
        """폴더 고르기 창을 띄우고, 고른 폴더를 **그 자리에서** 보관 위치로 삼는다.
        고르고 또 `적용` 을 누르게 하면 한 번 더 실수할 자리가 생긴다."""
        start = str(self.config.models_dir)
        if not Path(start).is_dir():
            start = str(Path.home())
        path, err = choose_folder(start)
        if err:
            return self._error(HTTPStatus.SERVICE_UNAVAILABLE, err)
        if not path:
            return self._json(HTTPStatus.OK, {'ok': False, 'canceled': True})
        candidate = self.config.replace(models_dir=path)
        try:
            candidate.models_dir.mkdir(parents=True, exist_ok=True)
        except OSError as e:
            return self._error(HTTPStatus.BAD_REQUEST, f'cannot create {candidate.models_dir}: {e}')
        type(self).config = candidate
        candidate.save()
        return self._json(HTTPStatus.OK, {'ok': True, **candidate.models_json()})

    def _fetch_model(self):
        """모델 파일 하나를 받아 둔다. 한 번에 하나씩인 이유는 브라우저가 진행률을 보여 줄 수 있게 하려는 것이다."""
        data = self._read_json()
        if not isinstance(data, dict):
            return self._error(HTTPStatus.BAD_REQUEST, 'invalid json')
        entry = MODEL_BY_KEY.get(str(data.get('key') or ''))
        if not entry:
            return self._error(HTTPStatus.BAD_REQUEST, 'unknown model key')
        target = self.config.models_dir / entry['name']
        if target.is_file() and not data.get('force'):
            return self._json(HTTPStatus.OK, {'ok': True, 'key': entry['key'], 'bytes': target.stat().st_size, 'cached': True})
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
        except OSError as e:
            return self._error(HTTPStatus.INTERNAL_SERVER_ERROR, f'cannot create {target.parent}: {e}')
        # ⚠ 받다 만 파일을 제자리에 남기지 않는다 — .part 로 받아 끝난 뒤에 이름을 바꾼다.
        #   중간에 끊긴 11MB 짜리 wasm 이 "있음" 으로 보이면 그 뒤로 영영 고쳐지지 않는다.
        part = target.with_name(target.name + '.part')
        try:
            req = urllib.request.Request(entry['url'], method='GET', headers={'User-Agent': 'choreo-editor'})
            with urllib.request.urlopen(req, timeout=600) as res, open(part, 'wb') as out:
                while True:
                    chunk = res.read(1 << 20)
                    if not chunk:
                        break
                    out.write(chunk)
            part.replace(target)
        except (urllib.error.URLError, OSError, ValueError) as e:
            try:
                part.unlink()
            except OSError:
                pass
            return self._error(HTTPStatus.BAD_GATEWAY, f'{entry["name"]} 을 받지 못했습니다: {e}')
        return self._json(HTTPStatus.CREATED, {'ok': True, 'key': entry['key'], 'bytes': target.stat().st_size, 'cached': False})

    def _trim_clip(self):
        """보관된 클립을 [inSec, outSec) 로 잘라 다시 인코딩한다. 원본은 그대로 두고 같은 폴더에 새 파일이 생긴다."""
        data = self._read_json()
        if not isinstance(data, dict):
            return self._error(HTTPStatus.BAD_REQUEST, 'invalid json')
        try:
            in_sec = float(data.get('inSec'))
            out_sec = float(data.get('outSec'))
        except (TypeError, ValueError):
            return self._error(HTTPStatus.BAD_REQUEST, 'inSec/outSec must be numbers')
        if not (in_sec >= 0 and out_sec > in_sec and out_sec - in_sec >= 0.1):
            return self._error(HTTPStatus.BAD_REQUEST, 'need 0 <= inSec < outSec (at least 0.1s)')
        src = self._clip_file(data.get('path'))
        if not src or not src.is_file():
            return self._error(HTTPStatus.NOT_FOUND, 'no such clip')
        if not self.ffmpeg:
            return self._error(HTTPStatus.NOT_IMPLEMENTED, 'ffmpeg 이 없습니다. 설치하고(brew install ffmpeg) 서버를 다시 켜거나 --ffmpeg 로 경로를 주세요.')
        name = labeled_name(src.name, data.get('label')) or trimmed_name(src.name, in_sec, out_sec)
        final, n = name, 2
        while (src.parent / final).exists():
            final = numbered_name(name, n)
            n += 1
        dst = src.parent / final
        ok, err = run_trim(self.ffmpeg, src, dst, in_sec, out_sec)
        if not ok:
            try:
                dst.unlink()                  # 반쯤 쓰인 파일을 남기지 않는다
            except OSError:
                pass
            return self._error(HTTPStatus.BAD_GATEWAY, f'ffmpeg 실패: {err}')
        rel = str(dst.relative_to(self.config.root)).replace(os.path.sep, '/')
        return self._json(HTTPStatus.CREATED, {
            'ok': True, 'path': rel, 'name': final, 'url': '/clips/' + rel,
            'size': dst.stat().st_size, 'durationSec': round(out_sec - in_sec, 3),
        })

    # ── 프로젝트 파일 보관 (2026-09-13) ──
    #
    # 영상 클립과 **같은 틀**이되 폴더가 다르다(<root>/projects/). 안무표는 수 KB 이고 영상은 수십 MB 라
    # 한 폴더에 섞으면 목록도 백업도 지저분해진다.
    #
    # ⚠ 프로젝트 파일은 클립과 달리 **덮어쓴다.** 같은 안무를 여러 번 저장하는 것이 정상이고,
    #   저장할 때마다 " (2)" 가 붙으면 목록이 같은 이름으로 가득 찬다. 클립은 반대다(영상은 지우면 끝).
    # ⚠ 이름은 safe_segment 로 한 조각으로 접는다 — `../` 이 들어와도 폴더 밖으로 못 나간다.

    def _project_file(self, name):
        """프로젝트 이름 → 실제 파일 경로. 이름이 비었거나 폴더 밖이면 None."""
        safe = safe_segment(name, '')
        if not safe:
            return None
        if not safe.endswith('.json'):
            safe += '.json'
        target = (self.config.projects_dir / safe).resolve()
        try:
            target.relative_to(self.config.projects_dir.resolve())
        except ValueError:
            return None
        return target

    def _deny_admin(self, as_json=False):
        """서버 밖 기기의 관리 요청을 돌려보낸다. **왜 막혔는지와 어디로 가야 하는지**를 말한다 —
        그냥 403 만 주면 고장으로 읽힌다."""
        msg = ('보관 위치는 서버를 도는 기계에서만 바꿉니다. '
               f'그 기계에서 http://localhost:{self.server.server_address[1]}/admin 을 여세요.')
        if as_json:
            return self._error(HTTPStatus.FORBIDDEN, msg)
        body = (
            '<!doctype html><meta charset="utf-8"><title>서버 설정 — 이 기기에서는 열 수 없습니다</title>'
            '<body style="margin:0;padding:40px 20px;background:#0b1220;color:#e2e8f0;'
            'font:15px/1.7 -apple-system,BlinkMacSystemFont,\'Apple SD Gothic Neo\',sans-serif;text-align:center">'
            '<h1 style="font-size:17px">서버 설정은 서버 앞에서만 엽니다</h1>'
            f'<p style="color:#94a3b8">{msg}</p>'
            '<p><a href="/" style="color:#22c55e">← 안무 편집기로</a></p>'
        ).encode('utf-8')
        self.send_response(HTTPStatus.FORBIDDEN)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _put_project(self, query):
        """본문(JSON 바이트)을 <root>/<projectsSubdir>/<이름>.json 으로 쓴다. 같은 이름은 덮어쓴다."""
        name = (query.get('name') or [''])[0]
        target = self._project_file(name)
        if not target:
            return self._error(HTTPStatus.BAD_REQUEST, 'name required')
        length = int(self.headers.get('Content-Length') or 0)
        if length <= 0:
            return self._error(HTTPStatus.BAD_REQUEST, 'empty body')
        raw = self.rfile.read(length)
        # 앱이 스스로 담은 것인가(1.2초마다). 이력을 얼마나 자주 남길지가 여기서 갈린다.
        auto = (query.get('auto') or [''])[0] in ('1', 'true', 'yes')
        # 「내가 아는 판」과 지금 파일이 같은가(2026-09-22). 다르면 다른 곳에서 바뀐 것이다.
        # ⚠ **같지 않으면** 거절이지 «더 새 것이면» 이 아니다. 기기 시계가 뒤로 간 경우에도
        #   덮어쓰기를 막아야 한다 — 비교의 뜻은 「내가 읽은 그 판인가」이지 시간의 앞뒤가 아니다.
        # ⚠ 파일이 **없으면 그냥 쓴다.** 누가 지웠다고 지금 내 작업까지 버릴 까닭은 없다.
        want = (query.get('ifMtimeNs') or [''])[0]
        if want.isdigit():
            now_ns = mtime_ns_of(target)
            if now_ns is not None and now_ns != int(want):
                # ⚠ **문자열로 보낸다.** 나노초는 1.79e18 이라 JS 의 안전 정수(9.0e15)를 넘는다 —
                #   숫자로 보내면 브라우저가 JSON.parse 에서 끝자리를 잃고, 그 값을 되돌려받은
                #   서버가 「다르다」고 답해 **혼자서도 충돌한다**(실측으로 그랬다).
                return self._error(HTTPStatus.CONFLICT, 'changed elsewhere',
                                   extra={'mtimeNs': str(now_ns), 'name': target.name})
        # ⚠ 내용이 JSON 인지 여기서 확인한다. 깨진 바이트를 받아 두면 다음에 여는 쪽에서 터진다.
        try:
            json.loads(raw.decode('utf-8'))
        except (ValueError, UnicodeDecodeError):
            return self._error(HTTPStatus.BAD_REQUEST, 'body must be json')
        try:
            self.config.projects_dir.mkdir(parents=True, exist_ok=True)
            kept = snapshot_before_overwrite(target, auto)   # 직전 판을 먼저 남긴다(최선 노력)
            write_atomic(target, raw)
        except OSError as exc:
            return self._error(HTTPStatus.INTERNAL_SERVER_ERROR, f'write failed: {exc}')
        st = target.stat()
        return self._json(HTTPStatus.CREATED, {
            'ok': True, 'name': target.name, 'size': st.st_size, 'mtime': int(st.st_mtime),
            'mtimeNs': str(st.st_mtime_ns),      # 다음 쓰기의 ifMtimeNs 가 된다. ⚠ 문자열이다(위 주석)
            'dir': str(self.config.projects_dir),
            'history': kept.name if kept else None,
        })

    def _delete_project(self, query):
        """보관 폴더의 안무표 하나를 **휴지통(.trash/)으로 옮긴다**(2026-09-22, 그전에는 unlink 였다).

        목록의 주인이 이 폴더이므로, 목록에서만 지우면 새로고침에 도로 나타난다. 「지웠다」가
        참이 되려면 파일이 이 폴더에서 없어져야 한다 — 휴지통은 점 폴더라 목록에 안 보인다.
        없는 파일을 지우라고 해도 성공으로 답한다(멱등) — 두 번 눌렀을 때 두 번째만 빨개지는
        것을 막는다. 되살리는 길은 POST /api/projects/restore 다.
        """
        name = (query.get('name') or [''])[0]
        target = self._project_file(name)
        if not target:
            return self._error(HTTPStatus.BAD_REQUEST, 'name required')
        trashed = None
        try:
            if target.is_file():
                folder = self.config.projects_dir / TRASH_DIR
                folder.mkdir(parents=True, exist_ok=True)
                dest = unique_stamped(folder, target.stem, stamp_of(time.time()))
                os.replace(target, dest)
                prune_stamped(folder, None, TRASH_KEEP)
                trashed = dest.name
        except OSError as exc:
            return self._error(HTTPStatus.INTERNAL_SERVER_ERROR, f'delete failed: {exc}')
        return self._json(HTTPStatus.OK, {'ok': True, 'name': target.name,
                                          'dir': str(self.config.projects_dir), 'trashed': trashed})

    def _list_trash(self):
        """휴지통 목록. 최근에 버린 것이 앞."""
        folder = self.config.projects_dir / TRASH_DIR
        return self._json(HTTPStatus.OK, {'ok': True, 'dir': str(folder), 'items': list_stamped(folder)})

    def _list_history(self, query):
        """한 안무표의 직전 판 목록. 최근이 앞."""
        name = (query.get('name') or [''])[0]
        target = self._project_file(name)
        if not target:
            return self._error(HTTPStatus.BAD_REQUEST, 'name required')
        folder = self.config.projects_dir / HISTORY_DIR
        items = [it for it in list_stamped(folder) if it['name'] == target.stem]
        return self._json(HTTPStatus.OK, {'ok': True, 'dir': str(folder), 'name': target.name, 'items': items})

    def _restore_project(self):
        """휴지통·이력의 파일 하나를 <이름>.json 으로 되살린다.

        ⚠ **복구는 무엇도 지우지 않는다.** 그 이름의 파일이 이미 있으면 먼저 .history 에 남긴다.
        ⚠ 이력에서 되살릴 때는 이력 파일을 **복사**한다(이력은 그대로 남는다). 휴지통에서는 **옮긴다**.
        """
        data = self._read_json()
        if not isinstance(data, dict):
            return self._error(HTTPStatus.BAD_REQUEST, 'invalid json')
        source = str(data.get('from') or '')
        if source not in ('trash', 'history'):
            return self._error(HTTPStatus.BAD_REQUEST, 'from must be trash or history')
        file_name = safe_segment(str(data.get('file') or ''), '')
        if not file_name or not file_name.endswith('.json'):
            return self._error(HTTPStatus.BAD_REQUEST, 'file required')
        folder = self.config.projects_dir / (TRASH_DIR if source == 'trash' else HISTORY_DIR)
        src = folder / file_name
        if not src.is_file():
            return self._error(HTTPStatus.NOT_FOUND, 'no such file')
        name, _stamp = split_stamped(file_name)
        target = self._project_file(str(data.get('name') or name))
        if not target:
            return self._error(HTTPStatus.BAD_REQUEST, 'name required')
        try:
            self.config.projects_dir.mkdir(parents=True, exist_ok=True)
            snapshot_before_overwrite(target)
            if source == 'trash':
                os.replace(src, target)
            else:
                write_atomic(target, src.read_bytes())
        except OSError as exc:
            return self._error(HTTPStatus.INTERNAL_SERVER_ERROR, f'restore failed: {exc}')
        st = target.stat()
        return self._json(HTTPStatus.OK, {'ok': True, 'name': target.name, 'size': st.st_size,
                                          'mtime': int(st.st_mtime), 'mtimeNs': str(st.st_mtime_ns),
                                          'dir': str(self.config.projects_dir)})

    def _list_projects(self):
        """보관 폴더의 .json 목록. **이것이 최근 프로젝트 목록의 주인**이다(브라우저는 순서만 기억한다)."""
        items = []
        folder = self.config.projects_dir
        if folder.is_dir():
            for entry in sorted(folder.iterdir()):
                if not entry.is_file() or entry.name.startswith('.') or entry.suffix != '.json':
                    continue
                st = entry.stat()
                items.append({'name': entry.name, 'size': st.st_size, 'mtime': int(st.st_mtime)})
        items.sort(key=lambda it: it['mtime'], reverse=True)
        return self._json(HTTPStatus.OK, {'ok': True, 'dir': str(folder), 'projects': items})

    def _read_project(self, name):
        """파일 하나를 그대로 내준다. 목록에서 고른 것을 여는 길이다."""
        target = self._project_file(unquote(name))
        if not target or not target.is_file():
            return self._error(HTTPStatus.NOT_FOUND, 'no such project')
        try:
            raw = target.read_bytes()
        except OSError as exc:
            return self._error(HTTPStatus.INTERNAL_SERVER_ERROR, f'read failed: {exc}')
        self.send_response(HTTPStatus.OK)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(raw)))
        self.send_header('Cache-Control', 'no-store')
        # 읽은 판의 표식. 앱이 이것을 들고 있다가 쓸 때 ifMtimeNs 로 되돌려준다(2026-09-22).
        ns = mtime_ns_of(target)
        if ns is not None:
            self.send_header('X-Choreo-Mtime-Ns', str(ns))
        self.end_headers()
        self.wfile.write(raw)

    def _list_clips(self, query):
        project = project_dir_name((query.get('project') or [''])[0])
        folder = self.config.dir / project
        items = []
        if folder.is_dir():
            for entry in sorted(folder.iterdir()):
                if entry.is_file() and not entry.name.startswith('.'):
                    st = entry.stat()
                    # 자세 분석 짝 파일이 있고 그 짝이 지금 이 파일의 것인가(RM-30). 짝은 숨은 폴더라 목록에 끼지 않는다.
                    sidecar = folder / POSE_DIR / f'{entry.name}.json'
                    items.append({
                        'path': f'{self.config.subdir}/{project}/{entry.name}',
                        'name': entry.name, 'size': st.st_size, 'mtime': int(st.st_mtime),
                        'pose': sidecar.is_file() and pose_clip_bytes(sidecar) == st.st_size
                    })
        return self._json(HTTPStatus.OK, {'project': project, 'clips': items})

    # ── 자세 분석 짝 파일 (RM-30, 2026-11-03) ──
    #
    # 분석이 끝나면 원본 관절점을 클립 곁 숨은 폴더에 남긴다 — 다시 열면 분석하지 않고 되살린다.
    # ⚠ 열쇠는 클립의 **보관 경로**다(클립 id 가 아니다). 짝 파일은 반드시 이 API 로만 읽고 쓴다 — 숨은 경로라
    #   정적 서빙은 막혀 있다.
    # ⚠ 짝 파일에는 쓸 때의 클립 크기를 적고, 읽을 때 지금 크기와 다르면 없는 것으로 친다. 같은 이름의 다른 영상
    #   (지운 뒤 다시 올린 것 · 자르기가 같은 이름을 다시 지은 것)에 남의 관절이 붙지 않게 하는 것이다.
    # ⚠ 지우는 길은 없다 — 「분석 지우기」는 화면에서만 지운다(2026-10-01 결정 Q37). 다시 분석하면 덮어쓴다.

    # @complexity time=O(n) space=O(n) cc=3
    def _pose_files(self, rel_path):
        """클립 경로 → (클립 파일, 짝 파일). 루트 밖이거나 숨은 자리(짝 파일 자신)이거나 클립이 없으면 None."""
        # ⚠ 숨은 조각은 _clip_file 이 거른다(RM-72) — 짝 파일 경로를 클립으로 주면 짝의 짝(`.pose/.pose/…`)이
        #   생기던 것도 그 거름이 막는다. 기존 짝 파일 시험이 그것을 잰다.
        clip = self._clip_file(rel_path)
        if not clip or not clip.is_file():
            return None
        return clip, clip.parent / POSE_DIR / f'{clip.name}.json'

    # @complexity time=O(n) space=O(n) cc=4
    def _read_pose(self, rel_path):
        found = self._pose_files(rel_path)
        if not found:
            return self._error(HTTPStatus.NOT_FOUND, 'no such clip')
        clip, sidecar = found
        if not sidecar.is_file():
            return self._error(HTTPStatus.NOT_FOUND, 'no pose record')
        if pose_clip_bytes(sidecar) != clip.stat().st_size:
            return self._error(HTTPStatus.NOT_FOUND, 'pose record is for another file', {'stale': True})
        raw = sidecar.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    # @complexity time=O(n) space=O(n) cc=7
    def _put_pose(self, rel_path):
        found = self._pose_files(rel_path)
        if not found:
            return self._error(HTTPStatus.NOT_FOUND, 'no such clip')
        clip, sidecar = found
        length = int(self.headers.get('Content-Length') or 0)
        if length > POSE_MAX_BYTES:
            return self._error(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, f'pose record over {POSE_MAX_BYTES} bytes')
        data = self._read_json()
        if not isinstance(data, dict) or not isinstance(data.get('frames'), list):
            return self._error(HTTPStatus.BAD_REQUEST, 'need a json object with frames')
        # 클립 크기를 **맨 앞 키로** 적는다 — 목록이 첫머리만 읽고 짝이 맞는지 안다(pose_clip_bytes).
        data.pop('clipBytes', None)
        record = {'clipBytes': clip.stat().st_size, **data}
        raw = json.dumps(record, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
        try:
            sidecar.parent.mkdir(parents=True, exist_ok=True)
            write_atomic(sidecar, raw)
        except OSError as e:
            return self._error(HTTPStatus.INTERNAL_SERVER_ERROR, f'write failed: {e}')
        rel = str(sidecar.relative_to(self.config.root)).replace(os.path.sep, '/')
        return self._json(HTTPStatus.OK, {'ok': True, 'path': rel, 'size': len(raw)})

    def _head_clip(self, rel_path):
        target = self._clip_file(rel_path)
        if not target or not target.is_file():
            return self._error(HTTPStatus.NOT_FOUND, 'no such clip')
        return self._json(HTTPStatus.OK, {'ok': True, 'path': rel_path, 'size': target.stat().st_size})

    def _serve_clip(self, rel_path, head_only=False):
        target = self._clip_file(rel_path)
        if not target or not target.is_file():
            self.send_error(HTTPStatus.NOT_FOUND, 'no such clip')
            return
        size = target.stat().st_size
        ctype = mimetypes.guess_type(str(target))[0] or 'application/octet-stream'
        start, end = 0, size - 1
        rng = self.headers.get('Range')
        partial = False
        if rng and rng.startswith('bytes='):
            m = re.match(r'bytes=(\d*)-(\d*)$', rng.strip())
            if m:
                a, b = m.group(1), m.group(2)
                if a:
                    start = int(a)
                    end = int(b) if b else size - 1
                elif b:                      # bytes=-N : 마지막 N 바이트
                    start = max(0, size - int(b))
                    end = size - 1
                partial = True
        if start >= size or start > end:
            self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
            self.send_header('Content-Range', f'bytes */{size}')
            self.end_headers()
            return
        end = min(end, size - 1)
        length = end - start + 1
        self.send_response(HTTPStatus.PARTIAL_CONTENT if partial else HTTPStatus.OK)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(length))
        self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Cache-Control', 'no-cache')
        if partial:
            self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.end_headers()
        if head_only or self.command == 'HEAD':
            return
        try:
            with open(target, 'rb') as f:
                f.seek(start)
                remaining = length
                while remaining > 0:
                    chunk = f.read(min(1 << 20, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass                              # 브라우저가 탐색하며 연결을 끊는 것은 정상이다


# ─────────────────────────────────────────────────────────────────────────────
# 진입점
# ─────────────────────────────────────────────────────────────────────────────

# ⚠ 포트를 기억한다(2026-11-03, RM-28). 브라우저는 주소의 포트까지 출처로 보아 localStorage · IndexedDB 를
#   가른다 — 켤 때마다 빈 포트를 새로 잡으면 최근 목록 · 초안이 켤 때마다 사라진 것처럼 보인다. 그래서
#   `--port 0` 이면 지난번에 잡은 포트를 먼저 시도하고, 쓰이고 있을 때만 새로 잡으며 그 사실을 알린다.
#   기억은 설정 파일 곁의 작은 파일에 둔다 — 설정 스키마(Config)를 넓히지 않는다.
ADDR_IN_USE = {48, 98, 10048}      # macOS · 리눅스 · 윈도우의 EADDRINUSE


class AppServer(ThreadingHTTPServer):
    """⚠ 윈도우의 SO_REUSEADDR 는 「이미 쓰이는 포트에도 묶기」다 — 파이썬 기본값(allow_reuse_address)대로 두면
    두 번째 서버가 첫째의 포트를 조용히 가로채 충돌을 알릴 길이 없다. 윈도우에서는 끄고 독점 묶기를 청한다."""
    allow_reuse_address = os.name != 'nt'
    # ⚠ 연결 대기열(2026-11-03, RM-52). 파이썬 기본값 5 로는 캐시 없는 첫 열기에서 ES 모듈 수십 개가 한꺼번에
    #   몰릴 때 절반쯤이 커널에서 끊겨(ECONNRESET) 앱이 판 없이 반쯤 뜬다. 128 은 macOS kern.ipc.somaxconn 의
    #   기본값이라 그 위로 줘도 커널이 잘라 낸다. 이 값은 listen() 에 한 번만 쓰이니 생성 뒤에 덮어쓰지 말고 여기 둔다.
    request_queue_size = 128

    # @complexity time=O(1) space=O(1) cc=3
    def server_bind(self):
        if os.name == 'nt' and hasattr(socket, 'SO_EXCLUSIVEADDRUSE'):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


# @complexity time=O(1) space=O(1) cc=1
def port_memory_file(config_path):
    """기억한 포트를 두는 파일 — 설정 파일 곁의 `<이름>.port.json`."""
    return Path(config_path).with_name(Path(config_path).stem + '.port.json')


# @complexity time=O(1) space=O(1) cc=3
def remembered_port(config_path):
    """지난번에 잡은 포트. 없거나 읽지 못하면 None."""
    try:
        port = json.loads(port_memory_file(config_path).read_text()).get('port')
    except (OSError, ValueError, AttributeError):
        return None
    return port if isinstance(port, int) and 0 < port < 65536 else None


# @complexity time=O(1) space=O(1) cc=2
def remember_port(config_path, port):
    """잡은 포트를 기억한다. 쓰지 못해도 서버는 그대로 돈다(다음에 다른 포트가 될 뿐이다)."""
    try:
        target = port_memory_file(config_path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps({'port': port}))
    except OSError:
        pass


# @complexity time=O(1) space=O(1) cc=7
def bind_server(host, port, config_path):
    """서버를 세운다. (서버, 알림 또는 '') — 포트가 쓰이고 있으면 OSError 를 그대로 올린다.

    port 가 0 이면 기억한 포트를 먼저 시도하고, 그것이 쓰이고 있으면 빈 포트를 새로 잡아 알린다."""
    note = ''
    if port == 0:
        wanted = remembered_port(config_path)
        if wanted:
            try:
                return AppServer((host, wanted), Handler), ''
            except OSError as e:
                if e.errno not in ADDR_IN_USE:
                    raise
                note = (f'  ⚠ 지난번 포트 {wanted} 를 다른 프로그램이 쓰고 있어 새 포트를 잡았습니다 — 주소가 바뀌어 '
                        '브라우저에 둔 최근 목록 · 초안이 보이지 않을 수 있습니다. 그 프로그램을 끄고 다시 켜면 돌아옵니다.')
    httpd = AppServer((host, port), Handler)
    if port == 0:
        remember_port(config_path, httpd.server_address[1])
    return httpd, note


# @complexity time=O(1) space=O(1) cc=13
def main(argv=None, on_ready=None):
    """서버를 켜고 끌 때까지 돈다. 돌려주는 값은 종료 코드다(0 정상 · 1 포트를 못 잡음 · 2 앱 파일 없음).

    on_ready(주소, 서버) 는 묶은 뒤 한 번 불린다 — 설치형 앱의 런처가 주소를 알고, 「끄기」에서 서버를
    shutdown() 하려고 받는다. 런처가 어디 있는지는 모른다(포장은 바깥 껍데기다, RM-28)."""
    ap = argparse.ArgumentParser(description='안무 편집기 로컬 서버 (정적 파일 + 영상 클립 보관)')
    ap.add_argument('--host', default='127.0.0.1')
    ap.add_argument('--port', type=int, default=8000,
                    help='포트(기본: 8000). 0 이면 지난번에 잡은 포트를 먼저 쓰고, 쓰이고 있으면 빈 포트를 잡는다')
    ap.add_argument('--root', default=None, help='보관 루트 — 영상과 안무표가 이 아래 형제로 선다(기본: 저장소 밖의 데이터 폴더). 설정 파일보다 우선한다')
    ap.add_argument('--subdir', default=None, help='루트 아래 하위 폴더(기본: video-clip)')
    ap.add_argument('--projects', default=None, help='프로젝트 파일 하위 폴더(기본: projects). 영상과 같은 루트 아래 형제다')
    ap.add_argument('--config', default=None, help='설정 파일 경로(기본: 저장소 밖의 설정 폴더. 옛 .clipserver.json 이 저장소에 남아 있으면 그것)')
    ap.add_argument('--models', default=None, help='자세 분석 모델 보관 폴더(기본: 저장소 밖의 캐시 폴더). 설정에서도 바꾼다')
    ap.add_argument('--ffmpeg', default=None, help='ffmpeg 실행 파일(기본: 환경 변수 CHOREO_FFMPEG 또는 PATH 의 ffmpeg). 없으면 자르기만 꺼진다')
    ap.add_argument('--static', default=None, help='앱 파일(index.html · src/)을 낼 폴더(기본: 이 server.py 가 있는 저장소)')
    ap.add_argument('--open', action='store_true', help='켜지면 기본 브라우저로 안무표 화면을 연다')
    ap.add_argument('--quiet', action='store_true')
    args = ap.parse_args(argv)

    static_dir = Path(args.static).expanduser().resolve() if args.static else REPO_DIR
    if not (static_dir / 'index.html').is_file():
        print(f'안무 편집기를 켜지 못했습니다 — 앱 파일 폴더 {static_dir} 에 index.html 이 없습니다.', file=sys.stderr)
        return 2

    config = Config.load(str(default_data_root()), DEFAULT_SUBDIR,
                         Path(args.config) if args.config else default_config_file())

    # ⚠ 덮어쓰기는 **한 칸만 바꾸고 나머지를 그대로 이어 준다.** 인자를 하나 더할 때마다 이 네 줄을
    #   같이 고쳐야 해서, 빠뜨리면 그 값이 조용히 기본값으로 떨어진다(projectsSubdir 을 더하며 실제로
    #   그럴 뻔했다). 그래서 바꿀 것만 이름으로 주는 한 함수로 모은다.
    def override(**changes):
        return config.replace(**changes)

    if args.root:
        config = override(root=args.root)
    if args.subdir:
        config = override(subdir=args.subdir)
    if args.models:
        config = override(models_dir=args.models)
    if args.projects:
        config = override(projects_subdir=args.projects)
    config.dir.mkdir(parents=True, exist_ok=True)
    config.projects_dir.mkdir(parents=True, exist_ok=True)   # 안무표 폴더도 첫 실행에 만든다

    Handler.config = config
    Handler.quiet = args.quiet
    Handler.ffmpeg = find_ffmpeg(args.ffmpeg)
    Handler.static_dir = static_dir
    # ⚠ 포트가 이미 쓰이면 파이썬 오류 더미를 내며 죽던 자리다(2026-11-03, RM-28). 두 번 눌러 켜는 앱에서는
    #   그 더미를 볼 사람이 없다 — 무엇이 막혔고 무엇을 하면 되는지를 한 문장으로 말하고 0 이 아닌 코드로 물러난다.
    try:
        httpd, note = bind_server(args.host, args.port, config.path)
    except OSError as e:
        if e.errno in ADDR_IN_USE:
            print(f'안무 편집기를 켜지 못했습니다 — 포트 {args.port} 를 다른 프로그램이 쓰고 있습니다. '
                  f'이미 켜 둔 안무 편집기가 있으면 그 창을 쓰거나, --port 로 다른 포트를 주세요.', file=sys.stderr)
        else:
            print(f'안무 편집기를 켜지 못했습니다 — {args.host}:{args.port} 에 묶지 못했습니다: {e}', file=sys.stderr)
        return 1
    port = httpd.server_address[1]
    url = f'http://{args.host}:{port}/'
    cut = f'자르기: {Handler.ffmpeg}' if Handler.ffmpeg else '자르기: 꺼짐(ffmpeg 없음)'
    m = config.models_json()
    pose = f'자세 분석: 준비됨({config.pose_model})' if m['ready'] else f'자세 분석: 모델 {m["missing"]}개 필요 — 설정에서 내려받기'
    # 어디에 쌓이는지를 첫 줄에 밝힌다 — 기본값이 저장소 밖으로 나갔으니(2026-09-13) 말해 주지
    # 않으면 사용자가 자기 안무표를 찾지 못한다.
    print(f'안무 편집기: {url}   {cut}   {pose}', flush=True)
    print(f'  보관: 영상 {config.dir}\n        안무표 {config.projects_dir}\n'
          f'        모델 {config.models_dir}\n        설정 {config.path}', flush=True)
    if note:
        print(note, flush=True)
    if config.root == REPO_DIR:
        print('  ⚠ 보관 루트가 저장소 안입니다(옛 자리). 옮기려면 폴더를 옮기고 --root 로 가리키세요.',
              flush=True)
    if args.open:
        threading.Timer(0.3, webbrowser.open, args=(url,)).start()
    if on_ready:
        on_ready(url, httpd)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
    return 0


if __name__ == '__main__':
    sys.exit(main())
