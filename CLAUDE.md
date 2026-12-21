# 개발 지침

이 저장소에서 코드를 고치기 전에 읽는다. 무엇을 만드는지는 [프로젝트 소개](README.md), 어떻게 나뉘어 있는지는 [아키텍처](docs/ARCHITECTURE.md), 왜 그렇게 하는지는 [개발 원칙](docs/PRINCIPLES.md)에 있다.

## 이 프로젝트가 무엇인가

스윙/재즈 솔로 안무를 격자에 배치하는 편집기다. 행이 한 마디(8카운트), 칸이 1카운트이고, 동작 블록을 놓아 안무표를 만든다. 개인 도구다. 앱은 브라우저에서 도는 정적 파일이고, 그 옆에 **영상 클립을 보관하는 로컬 서버 `server.py` 하나**가 있다(2026-09-09). 서버 없이 정적 호스팅으로 열어도 앱은 그대로 동작한다 — 영상 보관만 브라우저 폴더 방식으로 떨어진다.

빌드 도구, 번들러, npm/pip 의존성, 프레임워크가 **없다**. 앱은 브라우저가 그대로 읽는 ES 모듈로만 쓰고, 서버는 파이썬 표준 라이브러리로만 쓴다. 이 제약을 깨는 변경은 하지 않는다. 예외는 **설치형 앱을 싸는 단계**(`packaging/`) 하나다(2026-11-03, RM-28) — 그 단계만 PyInstaller · Inno Setup 을 쓰고, 앱 코드와 `server.py` 는 그 폴더를 모른다([결정](docs/DECISIONS.md)).

## 실행

```
python3 server.py
```

그리고 `http://localhost:8000` 을 연다. **보관 자리는 저장소 밖이다**(2026-09-13) — 영상은 `<데이터 폴더>/video-clip/<프로젝트>/`, 안무표는 그 형제인 `projects/`, 모델은 캐시 폴더, 설정과 LLM 키는 또 다른 설정 폴더다. 서버가 켜질 때 네 자리를 첫 줄에 찍는다. 저장소는 코드의 자리이고 안무표·영상은 잃으면 복구 못 하는 사용자의 것이라 수명이 다르기 때문이다. **옛 자리(저장소 안 `video-clip/`·`projects/`·`models/`·`.clipserver.json`)에 이미 쌓인 것이 있으면 그 자리를 계속 쓴다** — 말없이 옮기지 않는다. `--root` · `--subdir` · `--projects` · `--models` · `--config` 또는 앱의 `⚙ 설정` 에서 바꾼다. `python3 -m http.server 8000` 으로 열어도 앱은 뜨지만 영상 보관이 서버가 아니라 브라우저 폴더 방식이 된다. `index.html` 을 더블클릭하면 안 된다 — `file://` 에서는 ES 모듈과 문서 뷰어의 `fetch` 가 모두 막힌다.

**설치형 앱**(2026-11-03, RM-28)은 같은 서버를 런처가 `--port 0 --open --static <앱 파일>` 로 부른 것이다 — 포트는 지난번 것을 먼저 써서(`<설정>.port.json`) 브라우저 출처가 켤 때마다 바뀌지 않고, 포장된 채로는 옛 자리를 보지 않는다(윈도우는 `%LOCALAPPDATA%\choreo` · `%APPDATA%\choreo`). 짓는 법과 두 OS 의 손 점검표는 `packaging/README.md`. 포장 없이 같은 길을 시험하려면 `python3 packaging/launcher.py`.

## 고치기 전에 돌리는 것

```
node --test 'tests/**/*.test.mjs' # 단위 테스트 833개 (도메인·어댑터·유스케이스·뷰 737 + 설치형 앱 안내 대조 5 + 원칙 검사기 자기 시험 23 + 문서 검사 자기 시험 25(라벨 대조 · 도움말 `?` 앵커 · 문서 갈래 · 시험 수 한 자리) + 계층 검사 자기 시험 3 + server.py 실물 29, ffmpeg 이 있으면 실제로 한 번 자른다 + 화면 배치 5(tests/layout — Playwright 가 없으면 2개가 건너뜀) + 폰 영상 패널 6(tests/browser — 바깥 시험 하나와 그 아래 다섯, Chrome 이 없으면 통째로 건너뛰어 센 수가 준다))
node tests/run.mjs                # 격자 알고리즘 골든 173개
node tools/check-arch.mjs         # 계층 방향과 순수성, src/ · server.py 가 packaging/ 를 모르는지
node tools/check-docs.mjs         # 문서 등록 누락과 깨진 앵커, 튜토리얼·기능 설명서가 인용한 라벨이 화면에 있는지, 도움말 `?` 가 가리키는 절이 있는지, 시험 수가 이 자리 밖(README · ARCHITECTURE)에 끼지 않았는지
node tools/check-principles.mjs   # 글자로 잡히는 개발 원칙 열둘(U-10 · U-11 · U-12 · D-5 · D-22 · R-6 · R-10 · R-12 · D-14 · U-15 · U-16 · U-19)
```

다섯 다 의존성이 0이고 몇 초 안에 끝난다(서버 테스트는 `python3` 을 띄운다). 고친 뒤에도 돌린다.

**화면 배치 시험**(2026-12-05, RM-79)은 이 기계에 Playwright 가 있을 때만 실제 chromium 으로 폰 · 태블릿 · 넓은 폭 × 네 테마와 인쇄의 배치를 잰다(한 번 9초쯤). 깔지 않고 빌려 쓴다 — 찾는 차례는 `PLAYWRIGHT_MODULE`(패키지 폴더 경로) → PATH 의 npm 옆 전역 `node_modules` → npx 칸이고, 없거나 chromium 을 못 띄우면 까닭을 적고 건너뛴다(붉지 않음). `CHOREO_LAYOUT=off` 로 끄고, `CHOREO_LAYOUT_STRICT=1` 이면 알려진 실패 표를 보지 않고 찾은 것 전부로 붉어진다. 알려진 실패 표(`tests/layout/layout.test.mjs` 의 `KNOWN_FAILURES`)는 지금 비어 있다 — 화면 버그를 남긴 채 시험을 더할 때만 그 자리를 적고, 그 버그를 고친 커밋에서 줄을 지운다(고쳐지면 그 줄이 「아무것도 맞추지 못한다」로 붉어진다). 「시험 수」의 건너뜀은 `node --test` 가 `ℹ skipped` 로 알린다 — 시험 수를 고칠 때는 `ℹ tests` 를 쓴다.

**시험 수는 이 블록 한 자리에만 적는다**(2026-11-03, RM-64). README · ARCHITECTURE 의 같은 명령 블록은 숫자 없이 이 자리를 가리킨다 — 수를 세 자리에 두었더니 시험을 늘린 PR 마다 한 자리만 고쳐 622 · 649 · 66 으로 갈렸다. 그 두 문서의 `node` 명령 주석에 「N개」가 다시 끼면 `node tools/check-docs.mjs` 가 파일:줄로 붉어진다(`tools/docCounts.mjs`). 이 자리의 수가 맞는지는 기계가 재지 않는다 — 시험을 더한 PR 은 `node --test` 가 낸 `ℹ tests` 수로 이 줄을 손으로 고친다.

원칙 검사가 걸린 자리는 **고친다**(2026-10-01 — 0 에서 시작했고 지금 저장소에 예외 표식은 없다). 검사기가 글자를 잘못 읽어 걸린 것이 분명할 때만 그 줄이나 윗줄에 `// 원칙-예외(D-5): 이유` 처럼 원칙 번호와 **이유**를 단 표식을 둔다 — 이유가 빈 표식은 통과하지 못한다. 잴 수 있는 원칙이 새로 생기면 `tools/check-principles.mjs` 의 `RULES` 에 한 줄을 더하고, 일부러 어긴 조각이 붉어지는 시험을 `tests/unit/checkPrinciples.test.mjs` 에 함께 둔다.

## 계층 규칙

한 줄로: **import 는 언제나 안쪽으로만 — `app(4) → adapters|ui|input(3) → usecases(2) → ports(1) → domain(0)`.**

이 한 줄은 외우기 위한 요약이다. `tools/check-arch.mjs` 의 `RANK` 표는 `adapters` 를 `ports` 와 같은 **rank 1** 에 두어, 어댑터가 `usecases`·`ui`·`input` 을 import 하지 못하게 막는다. 자세한 이유는 [아키텍처](docs/ARCHITECTURE.md)에 있다.

- `src/domain/` — 격자·배치·루틴·저장 포맷 규칙. 순수 함수만. `document` `window` `localStorage` `fetch` `Date` `Math.random` 을 한 글자도 쓰지 않는다. 필요하면 인자로 주입받는다.
- `src/ports/` — 계약(JSDoc typedef)과 상수. **import 가 0개다.**
- `src/usecases/` — 상태를 바꾸고 `Dirty`(무엇을 다시 그릴지)를 돌려준다. DOM 을 만지지 않고 렌더 함수를 부르지 않는다.
- `src/adapters/` — 브라우저 전역을 만지는 유일한 계층. `usecases` 는 어댑터를 import 하지 않고 주입받는다. `src/` 안에서 어댑터를 import 하는 파일은 `app/main.js` 하나뿐이다.
- `src/ui/`, `src/input/` — DOM 렌더와 제스처. **서로 import 하지 않는다.** 협력자는 `app/main.js` 가 주입한다. 유일한 예외가 `src/ui/domContract.js`.
- `src/app/` — 조립과 렌더 라우팅.
- `admin.html` — **서버가 내는 관리 화면**(`/admin`). 보관 위치·모델·LLM 을 정하는 자리다. `src/` 를 import 하지 않는다 — 앱의 모듈이 아니라 서버의 화면이고, 앱이 깨져도 떠야 한다. 앱(`ui/settingsView`)은 서버 설정을 **읽기만** 하고 이 화면으로 보낸다.
- `server.py` — 저장소 밖의 두 번째 런타임. 정적 파일 + 클립 API(`/api/*`, `/clips/*`, 자르기 `/api/clips/trim` 은 **선택 의존성 ffmpeg** 을 자식 프로세스로 띄운다 — 없으면 그 기능만 501) + 자세 분석 모델 보관(`/api/models/*`, `/models/*` — 파일을 받아 두고 내주기만 한다. 계산은 브라우저가 하므로 파이썬 패키지는 늘지 않는다) + 자세 분석 짝 파일(`/api/pose/*` — 클립 곁 `.pose/<파일>.json`, 클립 크기가 다르면 낡은 것으로 본다. 경로 규칙 `posePathOf` 도 `src/domain/clips.js` 와 두 번 적혀 있다) + LLM 중계(`/api/llm/*`, Claude·OpenAI·Ollama, 키는 서버에만). `src/` 를 import 하지 않고 `src/` 도 서버 코드를 모른다 — 둘 사이는 HTTP 뿐이다. 경로 규칙(`<subdir>/<프로젝트>/<파일>`)은 `src/domain/clips.js` 와, 안무표 스키마(`PLAN_SCHEMA`)는 `src/domain/choreoPlan.js` 와 **같은 모양으로 두 번** 적혀 있으니 한쪽을 고치면 다른 쪽도 고친다.

- `packaging/` — **설치형 앱의 껍데기**(2026-11-03, RM-28). 런처(`launcher.py` — `server.main` 을 부르고 「켜져 있음」 창을 띄운다) · 빌드(`build.py` — 맥 `.dmg`, 윈도우 설치 파일) · 아이콘을 코드로 그리는 `make_icon.py` · 앱 정보 `app.json`. 화살표는 `packaging → server.py` 한쪽이다 — `src/` 와 `server.py` 는 이 폴더의 이름을 쓰지 않고, 포장된 채 도는지는 `server.is_packaged()` 로만 안다. 빌드 중간물(`packaging/build/` · `dist/`)은 git 밖이다. 손 점검표는 `packaging/README.md`.

`node tools/check-arch.mjs` 가 이 규칙을 강제한다. 규칙을 우회하고 싶어지면 대개 파일 위치가 틀린 것이다.

## 저장되는 필드를 더할 때

안무표에 저장되는 필드는 **필드 등록표**(`src/domain/project/schema.js` 의 `FIELD_TABLE`) 한 곳에서 시작한다. 한 줄을 더하고, 필드마다의 규칙 표 셋(`snapshot.js` 의 `UNDO_OPS` · `serialize.js` 의 `FILE_OPS` · `src/usecases/docFields.js`)과 왕복 시험의 견본(`tests/unit/docFields.test.mjs` 의 `SAMPLES`)에 같은 이름으로 한 줄씩 더한다. 하나라도 빠지면 모듈을 불러오는 순간 던지거나 시험이 붉어진다 — 손으로 여덟 자리를 고치던 때 `phrasing` 이 저장에서 빠졌었다.

## 동작을 바꾸는 일과 구조를 바꾸는 일을 섞지 않는다

한 커밋은 둘 중 하나만 한다. 구조를 옮기는 커밋은 골든이 그대로 통과해야 하고, 동작을 바꾸는 커밋은 골든을 함께 고친다. 섞으면 어느 쪽이 회귀인지 알 수 없다.

`tests/golden/placement-algorithms.json` 은 **현재 동작의 기록이지 옳은 동작의 정의가 아니다.** 알려진 결함도 그대로 굳어 있다. 골든이 깨지면 먼저 "내가 동작을 바꿨나"를 묻고, 의도한 변경이면 골든을 다시 만든다.

다만 이제 **의도적으로 바꾼 기대값이 섞여 있다.** 결함을 고쳐 기대값을 다시 기록한 시나리오는 골든 `meta.intentionalChanges` 에 무엇을 왜 바꿨는지와 이전 기대값이 무엇이었는지가 적혀 있다 — 어떤 시나리오의 기대값이 원본 기록이 아닌지 알려면 거기부터 본다.

## 일부러 고치지 않은 것

`index.html` 에서 옮겨 온 코드에는 결함이 그대로 남아 있다. 목록과 이유는 [일부러 두고 온 것](docs/deviations.md)에 있다. 그중 하나를 고치려면 **동작 변경 커밋**으로 따로 내고 골든을 갱신한다. 리팩터링 커밋에 슬쩍 끼워 넣지 않는다.

## 화면에 적힌 글자

버튼·제목·플레이스홀더 문구를 바꾸면 [튜토리얼](docs/TUTORIAL.md)과 [기능 설명서](docs/FEATURES.md)가 통째로 틀린 문서가 된다. 라벨을 바꾼 변경은 두 문서를 함께 고친다. 실제로 `동작 팔레트` → `동작 목록` 개명이 문서 없이 병합된 적이 있다. 이제 `node tools/check-docs.mjs` 가 두 문서의 백틱 인용 전부를 화면 글자와 대조해 없으면 붉어진다(2026-10-01, [개발 원칙 R-9](docs/PRINCIPLES.md#r-9)) — 옛 라벨을 이력으로 말할 때는 백틱 대신 「」 로 적는다. 명령 · 경로 · 주소 · 키 이름 · 행 이름은 꼴로 걸러지고, 꼴로 못 거르는 「라벨 아님」(사용자가 적는 값의 예 같은 것)만 `tools/docLabels.mjs` 의 `NOT_LABELS` 에 이유와 함께 둔다. 「자리만 옮겨 간 것」은 검사가 못 잡으니 여전히 눈으로 본다.

**글자의 주인은 둘이다**(2026-11-02, RM-10). 명령(글쇠 · 버튼 · 명령 찾기로 부르는 일)의 라벨 · 단추 글자 · 툴팁은 `src/domain/commands.js` 가, 그 밖의 라벨 · 툴팁 · 플레이스홀더 · 안내 문장은 `src/domain/strings.js` 의 `LABELS` 가 주인이다. 화면 코드에 새 글자를 바로 적지 말고 표에 한 줄을 더해 `str` · `fill` 로 부른다. 마크업에 글자가 남은 정적 단추는 `data-label` · `data-title` 키를 달고 글자를 표와 같게 둔다 — 어긋나면 `tests/unit/strings.test.mjs` 가 붉어진다. 낱말은 [용어집](docs/GLOSSARY.md)을 따른다 — 되돌릴 수 있으면 「지우기」, 없으면 「삭제」.

사용자에게 보이는 새 한국어 문구를 만들 때는 기존 문구의 어투를 따른다. 확인은 `confirm()` 이 아니라 버튼 라벨이 `정말요?` 로 2초 바뀌는 `confirmOnce` 방식이다.

## 로드맵

무엇을 왜 만드는지는 [로드맵](docs/ROADMAP.md), **어디까지 왔는지**(끝낸 걸음·PR 번호·내 차례)는 `docs/roadmap/ROADMAP.json` 에 있다.
이 파일은 여러 저장소를 한 화면에 모아 보는 **로드맵 보드**(`~/Github/roadmap-board`, `python3 rb.py next`)가 읽고 쓴다.
항목을 더하면 문서의 칸 · 추적 표 · JSON 세 곳을 같은 `RM-nn` 으로 고친다. **판 파일(JSON)이 원본이다** — `tests/unit/roadmapFile.test.mjs` 는
문서 ⊆ 판으로 재서, 판이 계획서와 함께 더한 항목은 문서에 아직 없어도 통과하고, 문서에만 있는 번호 · 칸 · 규모 · 선행이 다른 항목은 붉어진다.
걸음은 끝낸 **뒤에** 적고, 보드가 쓴 JSON 변경은 그 항목의 PR 에 함께 커밋한다.
`index.html` 끝의 짧은 인라인 스크립트는 그 보드의 **떠 있는 위젯**(오른쪽 아래 `🧭 로드맵`, Alt+R)을 불러온다 — 앱의 코드가 아니고 `src/` 와 무관하며, 보드가 꺼져 있으면 아무것도 뜨지 않는다. 지우지 않는다.

## PR 을 내기 전에

**PR 생성과 병합 전에는 `/pre-pr-docs` 문서화 패스를 먼저 돌린다.** 코드와 문서를 같은 PR 로 낸다.

문서를 하나 더하면 `src/ui/docsRegistry.js` 에 한 줄을 더한다 — 그래야 안무표 위 도구 모음의 `문서` 버튼에서 읽힌다. 저장소에만 있는 문서는 없는 문서다. `node tools/check-docs.mjs` 가 등록 누락을 잡는다.

## 커밋

한국어로 쓴다. 제목은 `refactor(domain): …` `fix: …` `docs: …` 처럼 무엇을 했는지로 시작하고, 본문에는 **사용자 관점의 변화**와 검증 방법을 적는다. 커밋 메시지 나열이 아니라 무엇이 달라졌는지를 쓴다.
