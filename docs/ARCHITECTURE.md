# 아키텍처

이 문서는 `src/` 가 어떤 계층으로 나뉘어 있고 왜 그렇게 나뉘었는지를 적는다. 코드를 고치러 왔을 때 "어디를 건드려야 하는가"와 "이 코드를 여기에 두어도 되는가"에 답하는 것이 목적이다. 무엇을 만드는 도구인지는 [프로젝트 소개](../README.md)에, 작업 규칙은 [개발 지침](../CLAUDE.md)에 있다.

## 먼저 실행부터

빌드 도구도 번들러도 npm 의존성도 없다. 브라우저가 그대로 읽는 ES 모듈이 전부다. 대신 `index.html` 을 더블클릭해서는 열리지 않는다 — `file://` 에서는 브라우저가 ES 모듈 로딩과 문서 뷰어의 `fetch` 를 모두 막는다.

```
python3 server.py
```

그리고 `http://localhost:8000` 을 연다. `server.py` 는 저장소를 정적으로 내주면서 영상 클립 API 를 얹은 것이고, 앱 자체는 정적 파일을 내주는 무엇으로 열어도 된다(그때는 영상 보관이 브라우저 폴더 방식으로 떨어진다).

**서버의 살림은 서버가 정한다(2026-09-13).** 보관 루트·하위 폴더·모델 폴더·LLM 설정은 서버의 것이고, 바꾸는 자리는 서버가 스스로 내는 관리 화면 `/admin`(저장소 루트의 `admin.html`) 하나다. 안무 편집기는 그 값을 `GET /api/config` 로 **읽기만** 한다 — 클라이언트가 서버의 디스크를 정하면 브라우저마다 다른 답을 들고 같은 서버를 서로 다르게 설정하게 되기 때문이다(폰과 PC 가 실제로 갈렸다). ⚠ `admin.html` 은 `src/` 를 import 하지 않는다. 앱의 모듈이 아니라 서버의 화면이라, 앱이 깨져도 떠야 한다.

고치기 전과 후에 이 다섯을 돌린다. 다섯 다 의존성이 0이고 몇 초 안에 끝난다.

```
node tests/run.mjs                     # 격자 알고리즘 골든
node --test 'tests/**/*.test.mjs'      # 도메인·어댑터·유스케이스·뷰 단위 시험, 검사기 자기 시험, server.py 실물
node tools/check-arch.mjs              # 계층 방향과 순수성
node tools/check-docs.mjs              # 문서 등록 누락과 깨진 앵커, 문서가 인용한 라벨이 화면에 있는지, 시험 수가 개발 지침 밖에 끼지 않았는지
node tools/check-principles.mjs        # 글자로 잡히는 개발 원칙 열둘(U-10 · U-11 · U-12 · D-5 · D-22 · R-6 · R-10 · R-12 · D-14 · U-15 · U-16 · U-19)
```

몇 개씩인지는 [개발 지침](../CLAUDE.md#고치기-전에-돌리는-것) 한 자리에만 적는다 — 이 블록에 다시 적으면 `node tools/check-docs.mjs` 가 붉어진다(RM-64).

둘의 역할이 다르다. 골든은 **격자 알고리즘의 현재 동작**을 기록한 것이라 undo·링크·영상처럼 격자 밖의 일은 지켜 주지 못한다. 그쪽 안전망이 단위 테스트다.

세 번째가 하나 더 있다. `tests/pose-check.html` 은 **관절 위치를 미리 정해서 그린 합성 영상**으로 자세 분석이 맞는지 본다(`python3 tools/make-pose-clip.py video-clip/_posecheck` 로 만든다). 실제 춤 영상에는 "이 순간 팔꿈치가 몇 도" 라는 정답이 없으므로 각도를 넣어 그림을 그리고 그 각도를 다시 재는 방식이다. 2026-09-11 에 이 검사가 실제 결함을 잡았다 — 아래 '정규 좌표는 각도를 일그러뜨린다' 참조. 브라우저에서만 도는 검사라 `node --test` 에는 들어가지 않는다.

## 의존 규칙 한 줄

**import 는 언제나 안쪽으로만 — `app(4) → adapters|ui|input(3) → usecases(2) → ports(1) → domain(0)`.**

같은 rank 3 끼리는 서로 import 하지 않는다. `ui` 와 `input` 은 서로를 모르고, 협력자는 `app/main.js` 가 생성자 인자로 주입한다. 예외는 `src/ui/domContract.js` 하나 — 셀렉터·클래스명·dataset 키 상수만 든 공유 리프라서 `input/**` 여섯 파일이 직접 import 한다.

주입이 규칙의 핵심이다. 예를 들어 팔레트 카드의 dragstart 는 원래 `state.drag` 와 `reState.drag` 에 같은 객체를 대입해 뷰와 입력이 한 덩어리였다. 지금은 `createPaletteView({ store, commands, attachCardInput, render })` 처럼 뷰가 협력자를 **받는다**. `attachCardInput` 은 `src/input/paletteInput.js` 가 만들고 `app/main.js` 가 넘긴다. 그래서 계층 교차 import 가 사라졌고 체커가 실제로 통과한다.

한 가지 정확히 해 둘 것이 있다. 위 한 줄은 외우기 위한 요약이고, `tools/check-arch.mjs` 의 `RANK` 표는 `adapters` 를 `ports` 와 같은 **rank 1** 에 둔다. 그래야 어댑터가 `usecases`·`ui`·`input` 을 절대 import 하지 못한다. 어댑터는 포트를 구현하는 가장 안쪽 껍데기이지, ui 와 나란한 바깥층이 아니다. 실제로 오늘 `src/adapters/**` 를 import 하는 파일은 `src/app/main.js` 하나뿐이다 — 어댑터는 조립 지점에서만 소비된다.

## 계층

| 계층 | 무엇을 담는가 | 무엇이 금지인가 | 대표 파일 |
|---|---|---|---|
| `src/domain/` (0) | 격자·레인·배치 전이·카테고리·루틴·저장 포맷·템포. 전부 순수 함수이고 값을 돌려준다(예외 하나 — 아래 「domain 의 모듈 변수 둘」) | 브라우저 전역 전부, `Date`, `Math.random`, 타이머, `structuredClone`. 도메인 밖 import | `grid.js` `lanes.js` `boardOps.js` |
| `src/ports/` (1) | 바깥 세계와의 계약(JSDoc typedef)과 상수, 결정적 널 구현 | import 가 0개다. 구현을 참조하지 않는다 | `env.js` `storage.js` `media.js` |
| `src/adapters/` (1) | 브라우저 전역을 만지는 유일한 계층. `localStorage`·파일·`fetch` | `usecases`·`ui`·`input`·`app` import | `browser.js` `localStore.js` |
| `src/usecases/` (2) | 저장소를 갱신하고 `Dirty`(무엇을 다시 그릴지)를 돌려준다. 포트는 주입받는다 | DOM 접근, 렌더 함수 호출, 어댑터 import | `store.js` `boardCommands.js` |
| `src/ui/` (3) | DOM 렌더. 상태를 읽어 엘리먼트를 만든다 | `input/**` import(`domContract.js` 제외), 커맨드 직접 import | `boardView.js` `paletteView.js` |
| `src/input/` (3) | 포인터·터치·키보드 제스처와 이벤트 위임 | `ui/**` import(`domContract.js` 제외), 커맨드 직접 import | `boardController.js` `hitTest.js` |
| `src/app/` (4) | 조립과 렌더 라우팅. 뷰를 아는 유일한 곳 | — | `render.js` · `thumbState.js` |
| `src/testing/` (4) | 골든 러너가 도메인·유스케이스 위에 올려 쓰는 어댑터. 앱은 이 계층을 import 하지 않는다 | — | `golden-adapter.mjs` |

**domain 의 모듈 변수 둘(2026-12-05, RM-78).** `domain/strings.js` 의 `overrideLabels` 와 `domain/commands.js` 의 `commandTexts` 는 지금 고른 언어의 덮는 표를 드는 모듈 변수다. 앱에서 이 둘을 바꾸는 길은 부팅 때 `app/main.js` 가 어떤 뷰보다 먼저 부르는 `domain/language.applyLanguage` 한 곳뿐이고, 그 뒤로는 실행이 끝날 때까지 그대로다(언어를 바꾸면 새로고침한다). 그래서 부팅 뒤의 `str` · `fill` · 명령 글자는 같은 입력에 같은 글자를 내는 함수로 남는다. 사람이 이 예외를 받아들였다([결정 기록](DECISIONS.md#영어-화면의-덮는-표는-domain-의-모듈-변수-둘로-부팅-때-한-번만-바꾼다-2026-12-05-rm-78)). 브라우저 전역은 여전히 domain 이 쓰지 않는다 — 고른 언어는 어댑터가 읽고 쓴다. 이 둘 밖에 domain 의 모듈 상태를 늘리지 않는다.

## 자동 검사 — `node tools/check-arch.mjs`

이 스크립트가 잡는 것은 여섯 가지다.

- **방향이 거꾸로인 import** — 안쪽 rank 가 바깥 rank 를 부르면 실패한다.
- **금지된 같은 rank 쌍** — `ports → adapters`, `ports → ports`, `usecases → adapters`, `domain → ports`.
- **rank 3 교차** — `ui ↔ input`. 예외 목록은 `src/ui/domContract.js` 한 줄뿐이다.
- **순수성** — `domain`·`ports`·`usecases` 안에서 `document` `window` `localStorage` `fetch` `alert` `prompt` `confirm` `navigator` `setTimeout` `Date` `Math.random` `crypto` `performance` 등을 쓰면 실패한다. 주석·문자열·정규식 리터럴은 먼저 지우고 검사하므로 오탐이 없다.
- **외부 패키지 import** — 상대 경로가 아니면 실패한다. 이 프로젝트는 npm 의존성이 0이다.
- **포장 폴더를 아는 것** — `src/` 와 `server.py` 에 `packaging/` 라는 글자가 있으면(주석 포함) 실패한다(2026-11-03, RM-28). 설치형 앱의 런처 · 빌드 스크립트는 바깥 껍데기라 화살표가 `packaging → 앱` 한쪽이다. 규칙 함수는 `tests/unit/checkArch.test.mjs` 가 일부러 어긴 조각으로 잰다.

리뷰가 아니라 스크립트가 지켜야 하는 이유는 위반이 **눈에 안 띄기 때문**이다. `domain` 에 `Date.now()` 한 줄이 들어가면 코드는 잘 돌고 리뷰도 통과한다. 대신 골든 테스트가 실행 시각에 따라 조용히 흔들리기 시작하고, 그때는 원인이 어느 줄인지 알 수 없다. 방향 위반도 마찬가지다 — `ui` 가 `input` 을 한 번 import 하는 순간 그 다음 사람은 두 번 하고, 두 계층은 다시 한 덩어리가 된다. `--list` 를 붙이면 각 파일의 계층과 import 를 그대로 나열한다.

## 상태가 화면에 닿는 길 — Dirty 규약

옮겨 오기 전 `index.html` 에는 `render*()` 호출이 143곳 흩어져 있었다. `renderPalette` 31곳, `renderRows` 19곳, `renderBoard` 17곳 같은 식으로, 배치를 계산하는 함수가 계산이 끝나면 자기가 직접 화면을 그렸다. 그래서 격자 규칙 하나를 고치려면 DOM 을 함께 읽어야 했다.

이 사슬을 끊은 방법은 프레임워크도 옵저버도 시그널도 아니다. **"무엇을 다시 그릴지"를 값으로 만들어** 호출부로 끌어올렸다. 도메인 함수는 `{ placements, renderRows, changedRows }` 를 돌려주고, 유스케이스는 그것을 `Dirty` 로 바꿔 돌려주며, `src/app/render.js` 의 presenter 하나가 그 값을 뷰 호출로 번역한다. 구독 API 는 일부러 만들지 않았다.

### Dirty 타입 전문

`src/usecases/store.js` 의 typedef 다(JSDoc 주석 기호만 걷어냈다).

```
BoardDirty = { rows?: number[] or 'all', skeleton?: true }

Dirty = {
  layout?: true,
  boards?: { main?: BoardDirty, routine?: BoardDirty },
  selection?: true,
  palette?: true, legend?: true, categorySelect?: true, categoryManager?: true,
  routineList?: true, routineEditor?: true,
  savedLists?: ('projects' or 'moves' or 'categories')[],
  links?: true, toolbar?: true, history?: true,
  notify?: { kind: 'block' | 'toast' | 'status', message: string,
            action?: { label: string, command: 'undo', boardId: 'main' | 'routine' } }
}
```

같은 파일의 `NONE` 이 "다시 그릴 것 없음"이고, `mergeDirty(a, b)` 가 둘을 합친다(rows 합집합, `'all'` 이 흡수, 불리언 OR, `savedLists` 합집합, `notify` 는 나중 것이 이긴다). `assertDirty` 는 알 수 없는 키를 보면 던진다 — 오타 하나로 화면이 조용히 안 그려지는 것을 막는 장치이고, DEV 경로에서만 켠다.

### 렌더 순서와 그 근거

`src/app/render.js` 의 `apply` 는 언제나 같은 순서로 돈다: **layout → boards → selection → 나머지 패널 → notify**.

- **`layout` 이 가장 먼저다.** 원본 `applyBoardSizeFromInput` 은 CSS 변수를 쓰는 `updateMobileCellSize()` 를 부른 **다음에** `renderBoard(true)` 를 부른다. 순서를 뒤집으면 낡은 `--cellW` 로 보드 골격이 서고, `--noteW` 를 비고 감싸개(`.note-content`)의 `offsetWidth` 로 재는 계산(RM-42)이 한 프레임 어긋난다.
- **`boards` 는 `BOARD_IDS` 고정 순서로 순회한다.** `skeleton` 이 있으면 골격을 다시 세운 뒤 행을 그린다.
- **루틴 편집 패널을 여는 렌더는 패널 단계에서 루틴 보드의 비고 폭을 한 번 더 잰다**(RM-74). `boards` 가 루틴 보드를 그릴 때 편집 패널은 아직 `display:none` 이라 비고 칸 폭이 0 으로 재어지고 `--noteW` 가 하한 60px 에 머문다. 차례를 바꾸지 않고 `routineEditor.sync()` 바로 뒤에서, 편집 중(`session.editingRoutineId`)일 때만 루틴 보드의 `adjustNoteColumnWidth()` 를 부른다 — 닫는 렌더에서 재면 숨은 칸을 재어 60px 를 써 두고, 메인 보드는 건드리지 않는다.
- **`notify` 는 언제나 마지막이다.** `부분 불러오기` 가 끝나고 뜨는 `병합 완료:` 로 시작하는 알림은 렌더가 끝난 뒤에 떠야 원본과 같은 순서가 된다. 2026-10-01(RM-04)부터는 **모든 알림이 `Dirty.notify` 로 온다** — 유스케이스는 급(`block` 막는 오류 · `toast` 알아야 할 실패 · `status` 참고)과 문구만 돌려주고, 어디에 띄울지는 `app/noticeRouter` 가 정한다 — 막음은 `ui/toastView` 의 앱 안 모달, 토스트는 토스트, 참고는 창 맨 아래 상태줄(`ui/statusBar`, RM-19). 상태줄은 받는 중 · 듣는 중 · 루틴 편집 중 · 담기 자리 · 되돌릴 수 있음을 **새로 판정하지 않고** 기존 판정에서 읽으며, `apply` 는 `video` · `history` · `routineEditor` 에서만 그것을 다시 그린다(보드 Dirty 와 묶지 않는다). 실패하면 다른 것을 그리지 않으므로 즉시 alert 하던 `잘못된 프로젝트 파일 형식입니다.` 도 같은 순서로 뜬다. `action` 은 지우기 뒤의 `되돌리기` 버튼 하나다 — 값만 싣고, 누를 때 그 보드의 히스토리 깊이가 띄울 때와 같을 때만 Undo 를 부른다. 이름 입력은 `Dialogs` 포트가 아니라 `ui/inlinePrompt` 가 그 칸 위에서 묻고, 유스케이스는 적은 값을 인자로 받는다.

#### `selection` 이 왜 보드 rows 가 아닌가

선택 표시는 오늘 두 경로로 유지된다. 클릭 핸들러가 `.placement` 노드의 클래스를 직접 토글하고, 재렌더가 일어나면 `createPlacementEl` 이 `store.selection` 을 읽어 복원한다. 그래서 presenter 도 `views.board.main.setSelected(store.selection)` 로 **클래스만** 토글한다(`src/ui/boardView.js` 의 `setSelected`).

행 렌더로 대체하면 클릭 한 번마다 그 행의 `.placement` 가 전부 파괴·재생성되고, 그 순간 드래그·툴팁·포커스 동작이 달라진다. 터치 드래그 중 DOM 재생성이 시퀀스를 끊는 부류의 회귀는 이미 겪은 적이 있다([개발 원칙 U-7](PRINCIPLES.md#u-7)). presenter 는 바뀐 것만이 아니라 **선택 집합 전체**를 넘긴다.

#### `categoryManager` 가 왜 `categorySelect` 와 별개인가

원본 `renderCategoryOptions` 는 **무조건** `renderCategoryManager()` 를 부른다. 그런데 카테고리 색상 슬라이더의 `input` 핸들러는 범례·팔레트·두 보드만 갱신하고 관리 행은 **일부러 다시 그리지 않는다**. 매 `input` 마다 다시 그리면 `<input type="color">` 가 파괴되어 네이티브 색상 피커가 첫 드래그에서 닫히기 때문이다.

그래서 플래그를 둘로 나눴다. presenter 는 `categorySelect` 를 볼 때 `renderOptions()` 와 `renderManager()` 를 **둘 다** 불러 원본의 사슬을 재현하고, `categoryManager` 만 있으면 관리 행만 그린다. 반대 방향은 없다. `usecases/categoryCommands.js` 의 `previewColor` 가 돌려주는 Dirty 에는 `legend`·`palette`·`boards` 만 있고 `categoryManager` 가 없다. `src/ui/categoryView.js` 는 이 규칙을 파일 상단 ①②에 못박아 두었다 — 뷰 안에서 `renderOptions` 가 `renderManager` 를 부르지 않는다.

#### `boards` 가 왜 맵인가

두 보드가 **동시에** 더러워지는 경로가 실제로 있다.

- `usecases/categoryCommands.js` 의 `previewColor` — 루틴 편집기가 열려 있으면(`session.editingRoutineId`) `boards.routine` 을 함께 켠다. 색을 바꾸면 두 보드의 블록 색이 같이 바뀌어야 한다.
- `usecases/routineCommands.js` 의 `syncFromEditor` — 루틴 편집을 커밋하면 메인 보드에 놓인 그 루틴 블록이 다시 분배된다. 편집기는 그대로인데 메인 보드의 특정 행들이 바뀐다.

보드마다 `rows` 와 `skeleton` 이 따로 필요하므로 불리언 하나로는 표현할 수 없다.

### 이 흐름을 타지 않는 것

드래그 프리뷰, 고스트, 툴팁, 그리고 재생 헤드는 Dirty 를 거치지 않는다. 60fps 로 움직이는 것을 상태 전이로 만들면 undo 히스토리와 렌더가 오염된다. `src/ui/overlays.js` 가 제스처 상태를 직접 받아 **자기가 만든 엘리먼트의 인라인 스타일만** 바꾸고, 커밋은 제스처가 끝날 때 딱 한 번 유스케이스로 들어간다.

링크바도 예외다. `src/ui/linksBarView.js` 의 입력 핸들러는 원본이 전부 부분 렌더였기 때문에 presenter 를 거치지 않는다. presenter 가 부르는 `render(links)` 는 프로젝트 불러오기·`전체 초기화` 처럼 바깥에서 값이 통째로 바뀔 때만 쓴다.

### 휘발성 렌더 채널 — 재생 헤드는 Dirty 를 타지 않는다

재생 헤드(2026-09-09)는 위 예외들과 **종류가 다르다.** 드래그 프리뷰는 사람의 손가락이 움직이는 동안에만 살아 있고 끝나면 커밋된다. 재생 헤드는 **아무도 아무것도 하지 않는 동안 계속 움직이고, 끝나도 커밋할 것이 없다.** 그래서 이 앱에 처음으로 "상태가 아닌 것을 그리는 상설 루프" 가 생겼고, 그 경계를 여기 적어 둔다.

채널이 둘이다.

| | 채널 A — 도메인 | 채널 B — 휘발성 |
|---|---|---|
| 무엇이 흐르나 | bpm·앵커 확정, 소스 변경, 패널 열림/접힘 | 재생 위치, 지금 지나가는 블록 |
| 경로 | 커맨드 → store → Dirty → `app/render.js` → 뷰 | `ui/playhead.js` 의 rAF 루프 → 자기 엘리먼트와 블록의 클래스 하나 |
| 얼마나 자주 | 사람이 확정할 때 | 초당 60번 |
| store 를 만지나 | 쓴다 | **읽지도 않는다** (주입된 게터로만 본다) |
| undo 에 남나 | 남는다(`media` 는 `UNDO_FIELDS` 안) | 남지 않는다 |
| DOM 쓰기 | 뷰 전체 재구성 가능 | `el.style.transform` · `el.hidden` · 블록의 `is-playing` 클래스 **셋뿐** |

채널 B 를 A 로 합치면 초당 60회 전체 재렌더가 된다. 그것만이 이유가 아니다 — 재생 위치가 store 에 들어가는 순간 undo 스택이 재생 위치로 가득 차고, 저장 파일에 "그때 어디까지 봤는지" 가 섞여 들어간다. **재생 위치는 상태가 아니라 관측값이다.**

그 경계를 코드가 어떻게 지키는지가 중요하다.

- `usecases/videoCommands.js` 에는 `currentSec` 도 `playing` 도 **없다.** 단위 테스트가 store 를 JSON 으로 훑어 그런 키가 없음을 직접 단언한다.
- 어댑터는 시각을 이벤트로 밀지 않고 **표본**(`{sec, atMs, rate, playing}`)으로 들고만 있는다. `ports/media.js` 의 `projectTime(sample, nowMs, duration)` 이 그것을 매 프레임 보간한다 — 순수 함수라 계층을 넘지 않는다.
- 움직임은 `left` 가 아니라 `transform: translateX()` 다. 칸 폭은 `--cellW` 를 읽지 않고 `track.getBoundingClientRect().width / cols` 로 재되 **행이 바뀔 때·리사이즈·패널 개폐에만** 재고 캐시한다(매 프레임 재면 강제 리플로가 초당 60번이다).
- 헤드는 현재 행의 `.track` 안에 살고 8카운트에 한 번만 자리를 옮긴다. `boardView.renderRow` 는 `.placement` 만 걷어내므로 행 재렌더에서 살아남고, 골격 재생성(`innerHTML=''`)으로 끊기면 다음 프레임이 `el.parentElement !== track` 을 보고 다시 붙인다.
- 재생 위치가 지나가는 블록의 `is-playing` 도 이 채널이 붙였다 뗀다. "지금 어느 블록인가"는 재생 위치의 함수이지 상태가 아니므로 store 에 들어가지 않는다. 토글은 **칸이 바뀔 때만** 하고(초당 60번이 아니라 카운트마다 한 번), 헤드가 같은 칸에 멈춰 있는 동안 블록이 다시 그려지면 `app/render.js` 가 `views.playhead.invalidate()` 로 캐시를 버려 다음 프레임이 다시 계산한다 — 렌더러는 헤드를 그리지 않고 "네 캐시가 낡았다"고만 알린다.

실제로 그런지는 브라우저에서 잰다. 재생 중 `#board` 에 `MutationObserver` 를 걸면 **`.playhead` 의 `style`·`hidden` 과 `.placement` 의 `class`(카운트마다 한 번) 말고는 아무 변화도 찍히지 않는다** — 배치의 위치도, 트랙도, 패널도 그대로다. 이 관찰이 이 절의 유일한 증거다.

## `board.rows` 는 행 개수가 아니다

**`board.rows` 는 마지막 행 인덱스다.** 메인 보드는 intro 행(row 0)이 있어 실제 행이 `rows + 1` 개, 루틴 편집 보드는 `rows` 개다. 이 함정 때문에 `src/domain/grid.js` 상단에 경고 블록이 박혀 있다.

이름이 정직하지 않은데도 `lastRow` 로 고치지 않은 이유는 두 가지다.

- **저장 포맷의 키가 `rows` 다.** 프로젝트 JSON, 동작 목록 파일, 루틴 객체가 모두 이 키를 쓴다. 필드명을 바꾸면 마이그레이션이 필요해지고, 이미 사람들이 주고받은 파일이 전부 구버전이 된다.
- **`boardSignature` 의 캐시 키가 `${cols}x${rows}` 다.** 이 문자열이 보드 골격을 다시 세울지 판정하는 값이라, 형식이 바뀌면 재빌드 조건이 달라진다.

대신 필드를 직접 읽지 말고 파생 함수 셋으로만 다룬다. 셋 다 `src/domain/grid.js` 에 있다.

| 함수 | 무엇을 돌려주나 | 무엇을 대체했나 |
|---|---|---|
| `firstRowIndex(board)` | 첫 행 인덱스. 메인 `0`, 루틴 `1` | intro 유무 분기 |
| `rowIndices(board)` | 전체 행 인덱스 배열. 메인 `[0, 1..rows]`, 루틴 `[1..rows]` | `ctx === mainCtx ? [0, ...] : [...]` 4곳 |
| `rowCount(board)` | 실제 행 개수. 메인 `rows + 1`, 루틴 `rows` | `renderBoard` 의 `expectedSize` |

이 함정 덕에 얻은 것도 있다. `totalCellsFrom(row, startIndex, board) = (rows - row) * cols + (cols - startIndex)` 라는 **한 식이 두 보드에서 다 맞는다.** intro 행을 행 개수에 세지 않기 때문이다.

## 카운트 축

격자의 1급 좌표는 (행, 칸) 쌍이 아니라 **선형 카운트** 하나다. `src/domain/grid.js` 의 두 줄이 그 축이다.

```
export const linearOf = (row, index, cols) => (row - 1) * cols + index;
export const cellOf   = (n, cols) => ({ row: Math.floor(n / cols) + 1, index: ((n % cols) + cols) % cols });
```

원점을 row 1 의 0카운트로 잡은 것이 핵심이다. 그러면 **intro 행(row 0)이 `[-cols, -1]` 구간으로 분기 없이 떨어진다.** intro 를 위한 `if` 가 필요 없고, intro 가 없는 루틴 편집 보드(1..rows)에도 같은 식이 그대로 맞는다. `cellOf` 의 나머지 연산이 `((n % cols) + cols) % cols` 인 것도 음수 구간을 위해서다.

⚠ `totalCellsFrom` 과 `calcCrossRowCount` 는 이 축으로 다시 유도하지 않고 원본 식을 글자 그대로 옮겼다. 이 앱에서 산술 오류가 가장 치명적인 두 줄이라, 골든이 초록이 된 뒤에 갈아탈 일이다.

이 축의 반대편이 `src/domain/tempo.js` 다. 동영상은 **없던 축을 추가하는 일이 아니라 이미 있는 축에 곱셈 한 겹을 얹는 일**이다.

```
secondsPerCount(tempo) = (60 / tempo.bpm) * tempo.beatsPerCount
countToTime(count, tempo) = tempo.anchorSec + (count - tempo.anchorCount) * secondsPerCount(tempo)
```

`cellToTime(row, index, cols, tempo)` 는 `countToTime(linearOf(row, index, cols), tempo)` 한 줄이다. intro 행이 음수 카운트이므로 시각도 앵커 이전으로 그대로 나간다. 그 처리를 어떻게 할지는 아직 안 정했다 — [로드맵](ROADMAP.md)의 미결정 사항에 있다.

## 메인 보드와 루틴 편집기

두 보드는 원래 코드가 두 벌이었다. `state` 와 `reState`, `mainCtx` 와 `reCtx`, 빠른 배치 팝업이 네 함수 646줄로 복제돼 있었고, 한쪽만 고쳐 다른 쪽에 버그가 남는 일이 반복됐다([개발 원칙 R-2](PRINCIPLES.md#r-2)).

지금은 한 벌이다. 두 보드는 `store.boards.main` / `store.boards.routine` 두 값 객체이고, 도메인 함수에 넘기는 통로가 `boardOf(state, boardId)` 하나다. 원본에 14곳 있던 `ctx === mainCtx` 분기 중 "격자 형태"에 해당하는 것은 `grid.rowIndices` 가 흡수했고, "보드의 역할"에 해당하는 것은 `usecases/store.js` 의 `BOARD_POLICY` 표가 데이터로 대신한다.

| 정책 키 | 메인 `main` | 루틴 편집기 `routine` | 어디가 읽나 |
|---|---|---|---|
| `hasIntroRow` | `true` — row 0 이 있다 | `false` | `grid.rowIndices` / `grid.rowCount` |
| `allowsRoutineBlocks` | `true` — 루틴 블록을 놓을 수 있다 | `false` | `input/boardController.js` 의 drop·dblclick·터치 4곳 |
| `allowsSelection` | `true` | `false` — `.is-selected` 가 아예 안 붙는다 | `ui/placementView.js`, `usecases/boardCommands.js` |
| `overflowRows` | `drop` — 행 밖 배치를 **삭제**한다 | `keep` — 숨길 뿐 남긴다 | `grid.clampToGrid` |
| `snapshotKind` | `main` | `routine` | `domain/project/snapshot.js` 의 `applySnapshot` |

`overflowRows` 의 비대칭이 특히 눈에 안 띈다. 메인 보드의 행 수를 줄이면 격자 밖 배치가 사라지고 되돌릴 수 없다. 루틴 편집 보드에서 같은 일을 하면 배치는 남아 있다가 행을 다시 늘리면 되살아난다. 두 규칙 다 원본 동작이고, 어느 쪽이 옳은지는 아직 정해진 바가 없다.

빠른 배치 팝업은 `src/ui/quickPicker.js` 한 벌로 합치되 **노브 다섯 개**로 차이를 남겼다. 제목이 `동작 선택` 과 `동작 선택 (루틴)` 으로 다르고, 키보드 내비게이션·엔터 힌트·`+` 버튼 강조·카테고리 화면 자동 강조가 루틴 쪽에는 없다. `MAIN_OPTIONS` 가 기본값이고 `ROUTINE_OPTIONS` 가 뒤집는 값이다.

## 파일 지도

`node tools/check-arch.mjs --list` 가 이 표와 같은 것을 계층·import 와 함께 출력한다.

### `src/domain/` — 순수 규칙

| 파일 | 책임 |
|---|---|
| `grid.js` | 격자 기하와 카운트 축. `rowIndices` `totalCellsFrom` `buildSegments` `clampToGrid` |
| `lanes.js` | `subRow`(레인) 규칙 전담. `overlaps` `findFreeLane` `clearSegmentsArea` `repackLanes`. `clearSegmentsArea` 는 2026-09-07 이후 운영 경로에서 호출되지 않는다 — 정책 플래그로만 살아나는 가지이고 골든 `clear-*` 가 직접 검사한다 |
| `placements.js` | placement 질의와 생성. `makeSegmentPlacements` 가 키 순서를 고정하는 유일한 팩토리 |
| `boardOps.js` | 배치 전이 7개(놓기·루틴 블록·이동·복사·리사이즈·삭제, 그리고 값으로 붙이는 `pasteBlock` — 2026-10-01 RM-13, `copyGroup` 과 같은 규칙)와 그 정책 상수 |
| `categories.js` | 카테고리 사전 트랜잭션과 색 판정. `deriveKey` `resolvePlacementColor` `textColorOn` `contrastRatio` `darken` |
| `moves.js` | 동작 라이브러리 트랜잭션과 팔레트 검색·정렬 파이프라인 |
| `routines.js` | 루틴 값 객체와 변환. `buildFromSelection` `redistributeBlocks` |
| `gestureMath.js` | 제스처 판정의 순수 부분. `resolveDragCount` 의 `lowerBound` 가 곳마다 다른 하한을 담는다. 히트 판정의 행·칸 산술(`resolveHitCell`), 드래그 프리뷰 카운트(`dragPreviewCount` — 두 입력 파일에 두 벌이던 것), 늘이기 세 갈래의 우선순위(`resizeHitKind`)도 여기 있다(RM-08) |
| `boardGesture.js` | 보드 위 그리기·빠른 배치·두 번 탭·블록 몸통 끌기와 양 끝 트리밍 시작의 **전이 함수**(2026-10-01, RM-08 · 2026-11-03, RM-12). 누른 자리가 몸통인지 양 끝인지는 `gestureMath.resolveGrabZone` 이 블록 사각형으로 가른다. `(상태, 이벤트, env) → (다음 상태, 할 일 목록)` 꼴이고 `input/boardController` 는 이벤트를 값으로 바꿔 넘긴 뒤 할 일을 차례대로 실행할 뿐이다. 측정(사각형 재기·포인터 밑 찾기)은 env 의 함수로 받아 원본이 부르던 그 자리에서만 부른다. 마우스와 터치의 다른 규칙이 그대로 들어 있다 — 시험은 `tests/unit/boardGesture.test.mjs` |
| `popupPlacement.js` | 떠 있는 창 넷(빠른 배치 팝업 · 블록 동작 팝업 · 루틴 블록 팝업 · 동작 메뉴)의 자리 산술(2026-10-01, RM-08). 넷은 일부러 다르다 — **합치지 않고** 따로 떼어 지금 값을 시험에 굳혔다. 크기를 재는 일과 한 프레임 기다리는 순서는 화면 쪽에 남는다 |
| `commands.js` | **명령 등록부**(2026-10-01, RM-09). 명령마다 한 줄 — id · 라벨 · 설명 · 기본 글쇠 · 버튼 글자 · 툴팁 몸말 · 글자를 치는 중에도 듣는가(`whileTyping`). 실행 함수는 없다 — 실행은 `app/main` 의 `COMMAND_RUNNERS` 가 같은 id 로 잇는다. id 는 바꾼 글쇠가 저장되는 이름이라 바꾸지 않는다 |
| `strings.js` | **라벨 문자열 표**(2026-11-02, RM-10). 명령이 **아닌** 화면 글자 — 팝업 줄 · 목록의 지우기 단추 · 툴팁 · 플레이스홀더 · 그 글자를 인용하는 안내 문장 — 의 주인 하나. `str(키)` 는 없는 키에 던지고 `fill(키, {이름})` 은 `{이름}` 구멍을 채운다. 명령의 글자는 여기 없다(`commands.js` 가 주인) — 안내 문장이 명령 이름을 인용하면 구멍을 두고 부르는 쪽이 등록부의 `button` 을 채운다. ui · input 이 함께 읽게 domain 에 둔다. 낱말의 뜻은 [용어집](GLOSSARY.md) |
| `stringsEn.js` | **영어 글자 표**(2026-12-05, RM-78). `LABELS_EN` · `COMMANDS_EN` — 한국어 표와 같은 키에 글자만 덮는다. 키 · `{이름}` 구멍을 바꾸지 않고, 빠진 키는 한국어로 떨어진다(`tests/unit/language.test.mjs` 가 센다) |
| `language.js` | **화면 언어 고르기**(2026-12-05, RM-78). `normalizeLanguage` · `applyLanguage`(덮는 표를 `strings.useLabels` · `commands.useCommandTexts` 에 건다) · `languageInfo` · `missingTexts`. 앱에서는 `app/main.js` 가 부팅 때 어떤 뷰보다 먼저 한 번 부른다. 고른 언어를 읽고 쓰는 것은 어댑터(`localStore` 의 `loadLanguage` · `saveLanguage`)다 |
| `keyboardEdit.js` | 키보드 편집의 **자리 계산**(2026-10-01, RM-13). 화살표 한 칸 · 한 행 · 한 마디의 목표 자리(`shiftedStart` — 표 끝에서 잘리기 전에 null), 고른 묶음의 이동 계획(`planNudge` — 하나라도 못 가면 null), 붙일 자리(`cellAfter`), 담기(`clipOf` — 이름 · 길이 · 서로의 간격)와 붙이기 계획(`pastePlan`). 옮기기 · 붙이기 자체는 `boardOps` 의 `moveGroup` · `pasteBlock`(= `copyGroup` 과 같은 규칙)이 한다 — 끌기와 층 규칙이 갈라지지 않게 |
| `hotkeys.js` | 단축키 규칙. 단축키 표(`HOTKEY_ACTIONS`)는 등록부에서 글쇠가 있는 줄을 고른 것이다. 글쇠 이름 정규화 · 사용자가 바꾼 표의 정규화 · 충돌(한 글쇠는 한 명령) · 눌린 글쇠 → 명령(`commandForKey`) |
| `links.js` | YouTube URL 정규화와 커스텀 링크 목록 규칙 |
| `defaults.js` | 초기값만. `makeDefaultMoves(ids)` 가 uid 소비 순서를 결정적으로 만든다 |
| `tempo.js` | 카운트 ↔ 초 변환. 카운트 축에 얹는 곱셈 한 겹. 2026-09-09 부터 영상 패널이 실제로 쓴다. `shiftTempo` 는 잘라내기 뒤 시간축을 통째로 민다 |
| `bodyMesh.js` | 관절점 → 몸 표면 메시(2026-09-12). 뼈마다 통을 씌우고 몸통을 잇고 머리를 얹는다. 돌리기·평행 투영도 여기 있다(그리는 일은 `ui/meshView.js`). **몸매 복원이 아니라** 평균 몸을 관절 길이에 맞춰 늘리는 것이다 — 굵기 표(`RADII`)가 그 평균값이고, 관절이 없는 부위는 만들지 않는다 |
| `markers.js` | 영상 구간 ↔ 안무표 카운트 구간 마커(2026-09-10). 정규화·추가·삭제·잘라내기 뒤 이동(`shiftMarkersForTrim`). id 는 값에서 결정론적으로 만들어 난수가 없다. 마커는 변환(tempo)을 건드리지 않는다 — 박자에 반영하는 것은 유스케이스의 명시적 조작이다 |
| `choreoPlan.js` | LLM 플랜(`server.py` PLAN_SCHEMA) → 격자 항목. 이름을 동작 목록과 느슨하게 맞추고(공백·대소문자 무시, 3글자 이상 포함), 마디를 넘는 카운트를 다음 마디로 넘기며, 못 쓰는 항목은 버린 이유와 함께 남긴다. 행 라벨(`rowLabel` — intro / 8xN)도 여기 있어 카운트 시트가 같은 글자를 쓴다 |
| `countSheet.js` | 카운트 시트 — 안무표 ↔ 마디 하나가 한 줄인 글(2026-11-02, RM-21). 쓰기는 행 · 층 · 칸 차례로 「카운트 이름」을 늘어놓고 길이가 다음 항목까지와 다를 때만 `[n]`, 겹친 층은 ` / `. 읽기(`parseCountSheet`)는 `normalizePlan` 이 받는 `{bar,count,length,name}` 로 돌려준다 — 왕복이 시험으로 굳어 있다 |
| `sheetHtml.js` | 읽기 전용 HTML 한 장(RM-21). 격자 표 · 영상 마커 · 텍스트 시트를 스크립트 · 바깥 참조 없는 문자열 하나로 만든다. 모든 값을 `escapeHtml` 로 거르고, 색은 `#hex` 만 통과시킨다 |
| `phrasing.js` | 프레이즈·코러스 구조. 마디 번호 → 몇 번째 프레이즈·코러스인가와 그 색. 색을 **전역 순번**으로 고르는 한 줄 규칙이 32마디 곡과 블루스를 함께 맞춘다(팔레트 길이를 4·6 으로 어긋나게 둔 것도 같은 이유) |
| `moveMatch.js` | 마이크로 들은 거친 말 → 동작 목록의 동작(2026-09-22). 말버릇 제거·초성·편집 거리로 **점수**를 매기고, 확신이 안 서면 `null` 을 돌려준다. ⚠ `choreoPlan.matchMove` 와 다른 일이다 — 그쪽은 LLM 이 이미 깔끔히 내놓은 이름을 잇는 일이라 너그러워도 되지만, 이쪽은 틀리면 **엉뚱한 이름이 조용히 붙는다**. 「킥볼체인지」→`Kick Ball Change` 처럼 글자가 안 겹치는 것은 일부러 포기하고 LLM 에 넘긴다 |
| `hangul.js` | 흩어진 한글 자모를 2벌식 규칙으로 다시 묶는 `joinJamo`(2026-11-03, RM-50). 고른 블록 위에서 한글을 바로 치면 실제 입력기가 첫 글쇠들을 조합 없이 맺어 「ㅅㅡ윙」이 되므로, 이름 입력(`ui/inlinePrompt.askName` 의 `jamoRejoin`)이 맺힌 뒤 이것으로 되돌린다. 맺힌 음절만 있는 글은 한 글자도 바꾸지 않고, 낱자끼리는 초성 + 중성 짝일 때만 묶는다(「ㅋㅋ」는 그대로) |
| `captureDrift.js` | 받아 적으며 격자에서 벗어난 거리를 모아 판정(2026-09-22). 치우침이 **고르면** 손(반응 지연), **커지면** 영상 속도가 BPM 과 다르다 — 기울기가 곧 상대 템포 오차라 추정 BPM 까지 낸다. 표본이 모자라거나 흩어지면 아무 말도 하지 않는다 |
| `stepTodos.js` | 작업 차례 단계마다의 할 일 목록(2026-09-21). 아무 일도 안 한 경로는 **들어온 객체를 그대로** 돌려준다 — 호출부가 참조 비교 한 번으로 "바뀐 것 없음"을 안다 |
| `flowStats.js` | 「어떤 버튼 다음에 어떤 버튼」 세기(2026-09-21). 같은 id 연속은 세지 않는다. **이 표로 화면을 움직이지 않는다** — 판정은 2026-10-05 로 미뤘다([로드맵](ROADMAP.md)) |
| `practice.js` | 마디 반복 연습기의 규칙(2026-10-01, RM-22). 마디 · 고른 블록 → 카운트 구간(`rowsToCountRange` · `placementsToCountRange`), 그것을 지금 박자로 초 구간에(`countRangeToSpan` — 박자가 없으면 null), 배속 목록(`PRACTICE_RATES` — 유튜브와 파일이 둘 다 받는 값만), 카운트 소리의 예약 계획(`planClicks` — 표본 하나로 다음 0.35초 안의 카운트를 정하고, 되감기 · 탐색 · 배속 바꿈이면 버리라고 하고, 반복 구간의 끝에서 자른다) |
| `pendingQueue.js` | `?` 정리함의 줄(2026-11-03, RM-24). 이름 없는 그룹을 **첫 조각의 표 위 차례**(행 → 칸)로 세워 자리(`8x3·1`) · 길이 · 카운트 구간을 주고, 길이와 마디 안 시작 칸이 같은 것을 「아까 그것」 무리로 묶는다(`pendingRepeatGroups` · `repeatsOf`). 반복 구간의 앞뒤 한 카운트 여유(`paddedRange`)도 여기다 — 앞 여유는 0 아래로 내려가지 않는다 |
| `flowTrack.js` | 작업 차례 줄의 스플라인·리본 기하(2026-09-21). 그리는 일은 `ui/videoPanel` 이 한다 |
| `themes.js` | 테마 목록과 정규화(2026-09-21). 기본 테마는 속성을 아예 안 붙인다 |
| `supportMatrix.js` | 지원 매트릭스(2026-11-02, RM-27). 기능 × 필요한 조건 × 알려진 OS · 브라우저 결과(`○` · `△` · `✕`)의 **주인 표**(`FEATURES` · `CONDITIONS` · `ENVIRONMENTS`)와, 탐지 결과를 표에 맞춰 「안 되는 것」 목록 · 까닭 · 토스트 문구 · 환경 지문 · 알릴지 판정을 내는 순수 함수. 설정의 `이 환경` 절과 `docs/SUPPORT.md` 가 이 표를 읽고, 문서 표는 시험이 칸마다 대조한다 |
| `project/schema.js` | 저장 포맷 상수와 **필드 등록표**(`FIELD_TABLE`, 2026-09-28 · RM-01) — 안무표에 저장되는 필드 하나가 한 줄이다(10필드: `rows` `cols` `categories` `moveLibrary` `placements` `routines` `links` `media` `phrasing` `stepTodos`). `UNDO_FIELDS` · `DOC_FIELDS` 는 이 표에서 나온다. 함수가 없고 import 도 0개 — 필드마다의 규칙은 쓰는 파일이 필드 이름을 키로 한 표로 갖는다 |
| `project/fields.js` | 필드별 규칙 표(`snapshot.UNDO_OPS` · `serialize.FILE_OPS` · `usecases/docFields`)가 등록표와 **같은 키 집합**인지 재는 `byField` 하나. 어긋나면 모듈을 불러오는 순간 던진다 — 필드를 늘리다 한 자리를 빠뜨려 값이 조용히 사라지던 부류를 막는다 |
| `project/media.js` | 영상 블록(`{tempo, source}`)의 정규화·직렬화. **비어 있으면 `serializeMedia` 가 `null` 을 돌려주고 파일에서 키가 통째로 빠진다** — 영상을 안 쓴 사용자의 저장 파일은 이 기능 전과 바이트가 같다. 로직이 있어야 해서 `schema.js`(import 0개 리프)가 아니라 여기다 |
| `project/serialize.js` | 파일로 내보낼 페이로드 조립. 필드마다 싣는 법(`FILE_OPS`)을 등록표 차례로 돌고, passthrough 를 막는 `PROJECT_KEYS` 도 등록표에서 파생한다 |
| `project/normalize.js` | 불러온 데이터의 정규화·클리핑 |
| `project/merge.js` | `부분 불러오기` 의 전 알고리즘 |
| `project/migrations.js` | 저장 포맷 마이그레이션 |
| `project/versions.js` | 판본과 연습 기록의 값 규칙(2026-11-03, RM-29). 판본은 안무 본문을 **값으로 복제**한 전체 스냅샷(`versionDocOf` — 영상 · 링크는 빼고, `schema.VERSION_SKIP_FIELDS`)이고, 목록의 요약(`마디 · 블록` 수)은 저장하지 않고 본문에서 다시 만든다(`versionSummaries`). 연습 기록은 구간(`CountRef` 쌍) · 속도 · 깨끗/시도 · 별점을 접어 고르고 날짜 차례로 둔다. 「지금 안무표가 판본에 남았나」를 재는 서명(`stableJson`)도 여기 있다. 시계를 모른다 — 날짜는 인자로 온다 |
| `project/snapshot.js` | undo 스냅샷과 문서 복제. `snapshotMain` `snapshotRoutine` `applySnapshot` `toLinkBundle`. 링크만 값 복제다 — 스냅샷이 store 와 `customLinks` 배열을 공유하면 안 된다 |

### `src/ports/` — 계약

| 파일 | 책임 |
|---|---|
| `env.js` | 난수·시계·대화상자의 계약과 결정적 구현(`counterEnv` `silentDialogs`) |
| `storage.js` | 영속 저장소 계약. `STORAGE_KEYS` 와 `StorageError` |
| `media.js` | 재생기와 외부 시퀀스 엔진의 계약. `normalizeEngineSession` 이 불량 엔진을 흡수한다 |

### `src/adapters/` — 브라우저 접점

| 파일 | 책임 |
|---|---|
| `browser.js` | uid·대화상자·파일 읽기/내려받기·`debounce`·`longPress` |
| `localStore.js` | `localStorage` 키의 유일한 창구. 동작 · 카테고리 최근 목록·즐겨찾기·링크. **프로젝트 최근 목록은 여기서 읽지 않는다**(2026-11-02, RM-33 — `idbSnapshots.js` 로 갔다) |
| `idbSnapshots.js` | 서버 없이 열었을 때 프로젝트를 이 브라우저에 담는 자리(2026-11-02, RM-33). IndexedDB `choreo_snapshots` 의 세 칸 — 목록(이름 · 저장 시각), 내용(이름 → 안무표), 작업 문서(`draft` 한 줄). 목록을 그릴 때 내용을 읽지 않고, 열 때 이름으로 한 개만 읽는다. 처음 켜질 때 옛 localStorage 키(`choreo_saved_files` · `choreo_draft`)를 옮기고 **되읽어 같은 것을 확인한 뒤에만** 옛 키를 비운다. 쓰기 실패는 `StorageError`(쿼터면 `QUOTA_EXCEEDED`)로 던지고, IndexedDB 가 없거나 열리지 않으면 같은 계약을 옛 localStorage 키 위에서 돈다 |
| `youtubeOembed.js` | YouTube oEmbed 제목 조회 |
| `nullMediaPlayer.js` | 소스 없음을 정상 상태로 표현하는 재생기 |
| `media/youtubePlayer.js` | YouTube IFrame API 를 `MediaPlayer` 계약으로 감싼다. **이 앱의 첫 외부 스크립트 의존**이라 실패를 예외가 아니라 상태로 다룬다 — 스크립트가 막히면 `getState().load === 'error'` 이고 한국어 문구는 뷰가 만든다. 생성만으로는 DOM 도 네트워크도 안 건드린다 |
| `llmServer.js` | `server.py` 의 LLM 중계 클라이언트(`/api/llm/*`). 브라우저는 모델을 직접 부르지 않는다 — 키가 브라우저에 가면 안 되고 로컬 LLM 은 CORS 에 막힌다. 어떤 함수도 던지지 않는다 |
| `clipServer.js` | `server.py` 의 클립 API 클라이언트. 서버가 있는지 `probe` 하고, 업로드(`PUT /api/clips`, 본문이 파일 바이트라 multipart 가 없다)·존재 확인·재생 URL(`/clips/<path>`)과 자세 분석 짝 파일 읽고 쓰기(`savePose` · `loadPose`, RM-30)를 준다. 어떤 함수도 던지지 않는다 — 서버가 없으면 null 이고 `app/main` 이 브라우저 폴더 방식으로 떨어진다 |
| `speechInput.js` | 마이크로 받아 적기(2026-09-22). 크롬의 Web Speech API 를 감싼다. **중간 결과가 처음 온 순간**을 「말이 시작된 시각」으로 함께 준다 — 말이 *끝난* 시각으로 붙이면 한 구간씩 밀린다. 조용하면 브라우저가 스스로 멈추므로 다시 켜고, 듣는 중인지를 늘 밖에 알린다. ⚠ 크롬은 음성을 **구글 서버로 보내** 인식한다(끌 수 없다) |
| `pose/mediapipePose.js` | 받아 둔 MediaPipe 파일로 `PoseEstimator` 계약을 채운다. **번호를 이름으로 옮기는 표(`LANDMARK_NAMES`)가 여기 하나뿐**이라, 다른 모델로 갈아 끼울 때 고치는 것이 그 표다. `<video>` 를 탐색하거나 이미 뽑아 둔 프레임(`{images}`)을 받는다 — 뒤쪽은 탭이 안 보여 `<video>` 가 디코드되지 않는 자동화에서 쓴다 |
| `modelServer.js` | 자세 분석 모델의 보관 위치(`server.py`). **받아 두고 위치를 아는 것까지**가 전부다 — 모델을 로드하지 않는다(그건 추정기 어댑터의 몫이고, 한 파일에 두면 설정 화면이 20MB 를 로드하게 된다) |
| `capabilities.js` | 이 환경 탐지(2026-11-02, RM-27). 폴더 고르기 · 음성 인식 · 서버 · ffmpeg · 모델 · GPU 를 **기능이 있는지로만** 재어 `domain/supportMatrix` 의 조건 id 로 돌려준다. 서버는 `clipServer.probe()` 가 받아 둔 응답을 다시 쓰고, GPU 는 추정기가 선 뒤에야 안다(그 전은 「모름」). 사용자 에이전트 문자열은 읽지 않는다 — 시험이 그 글자가 없는 것까지 잰다 |
| `clipLibrary.js` | 영상 보관 폴더(브라우저 방식). File System Access API 의 폴더 핸들을 IndexedDB 에 남기고 `<subdir>/<프로젝트>/<파일>` 로 복사·재읽기한다. 경로 규칙은 `domain/clips.js` 가 정하고 여기서는 이름을 만들지 않는다. 지원하지 않는 브라우저에서는 "없음"으로 답한다 |
| `media/filePlayer.js` | 로컬 영상 파일을 `<video>` 로 재생하는 `MediaPlayer`. blob URL 을 만들지 않는다 — 만든 쪽(`app/main`)이 revoke 까지 책임지므로 여기 들어오는 것은 이미 만들어진 `{kind:'file', url}` 뿐이다. 덕분에 node 에서 가짜 document 하나로 전 경로를 검사한다 |
| `media/clockPlayer.js` | 영상 없이 박자로 도는 가상 재생기(2026-10-01, RM-22). 벽시계 × 배속으로 초를 내는 완전한 `MediaPlayer`(`kind:'clock'`)라 재생 헤드 · 구간 반복 · 카운트 소리가 가짜인지 모른다. 끝은 `app/main` 이 안무표 끝으로 알려 준다. 고르는 것은 `pickPlayer` 가 아니라 `app/main` 이다 — 소스가 아니라 「소스 없음 + 박자 있음」 으로 정해지기 때문이다 |
| `audio/countClicks.js` | 카운트 소리(2026-10-01, RM-22). Web Audio 로 짧은 틱을 정해진 벽시계 시각에 **소리 장치의 시계로** 예약하고, 「버려라」 하면 아직 안 난 것을 끈다. 언제 칠지는 `domain/practice.planClicks` 가 정한다. ⚠ 누름 안에서 `unlock()` 해야 소리가 난다 |
| `media/pickPlayer.js` | URL 또는 `MediaSource` → 재생기 종류(`youtube`/`file`/`null`). `domain/links.parseYoutubeUrl` 을 재사용하고 언제나 완전한 `MediaPlayer` 를 돌려준다(호출부에 `player?.` 가 생기지 않는다) |

### `src/usecases/` — 상태 전이

| 파일 | 책임 |
|---|---|
| `store.js` | 단일 저장소, `BOARD_POLICY`, `Dirty` 타입, `mergeDirty`, `boardOf`, `expandRows` |
| `boardCommands.js` | 보드 전이·보드 크기·선택·빠른 배치 토글. 선택 집합의 소유자 |
| `paletteCommands.js` | 동작 CRUD·즐겨찾기·검색/정렬·활성 동작 |
| `categoryCommands.js` | 카테고리 추가·색 미리보기/확정·이름 변경·삭제 |
| `routineCommands.js` | 루틴 CRUD 와 편집기 세션(`openEditor` `syncFromEditor` `setRoutineSize`) |
| `projectCommands.js` | 저장·불러오기·`부분 불러오기`·최근 목록 |
| `versionCommands.js` | 판본 뜨기 · 열기 · 이름과 메모 · 삭제, 연습 기록 초안 · 적기 · 삭제(RM-29). 판본 열기는 `projectCommands.openDocBody` 로 전체 불러오기와 같은 길을 타고, 선택을 비우고, 주입받은 `resetHistory` 로 되돌리기의 바닥을 그 판으로 둔다. 「남았나」는 두 쪽을 **같은 정규화에 통과시킨 뒤** 견준다(`keptSignature` — 개발 원칙 D-17). 판본 · 기록은 되돌리기 스냅샷 밖이다 |
| `sheetCommands.js` | 내보내기 셋 — 텍스트 시트 복사 · 읽기 전용 HTML 내려받기 · 인쇄(RM-21). 상태를 바꾸지 않고 알림만 돌려준다. 클립보드 · 내려받기 · 인쇄 창은 주입받은 `FileGateway` 가 한다 |
| `docFields.js` | 필드 등록표의 store 쪽 한 줄씩 — 그 필드가 store 의 어디에 사는지(`library` · 보드 칸)와 바뀌면 무엇을 다시 그리나. `docView` · `writeDoc` · `docDirty` 를 되돌리기와 저장·열기가 같이 쓴다(2026-09-28) |
| `linkCommands.js` | 링크바 상태 전이와 제목 조회 상태머신 |
| `poseCommands.js` | 자세 분석의 화면 상태(2026-09-12). **관절점은 여기 들어오지 않는다** — 30초를 12fps 로 보면 숫자 수만 개라 undo 스냅샷이 통째로 불어난다. store 에는 요약(몇 장·몇 명·어느 궤적·앵커)만 있고 결과는 `app/main.js` 가 모듈 변수로 든다. undo 도 타지 않는다 — 분석은 안무가 아니라 영상을 들여다보는 일이다. 2026-11-03(RM-30)에 짝 파일에서 되살리기(`restoreAnalysis` — 끝난 분석과 같은 상태) · 남긴 상태(`setStored`) · 견줄 테이크(`setCompare`)가 붙었다. 원본 관절점은 여전히 store 밖이고, 가동 범위 표 · 견주기 표는 남기지 않고 `domain/rom.js` 로 열 때마다 다시 센다 |
| `videoCommands.js` | 영상 패널 상태·두 점 앵커·탭 템포·소스 확정·`clearMedia`. **DOM 도 플레이어도 시계도 모른다** — 시각(초)은 전부 인자로 들어온다(`check-arch` 가 `performance` 를 막는다). 재생 위치·재생 상태는 여기에도 store 에도 없다 |
| `planCommands.js` | 플랜 미리보기와 채우기. 새 배치 경로를 만들지 않고 `paletteCommands.createAndPlace`(빠른 동작 생성과 같은 길)로 하나씩 놓는다 — 겹침·스택·클램프가 손으로 놓을 때와 같아진다. 행이 모자라면 `setBoardRows` |
| `phrasingCommands.js` | 곡 구조 바꾸기(프리셋·토글·직접 입력). Dirty 는 `{phrasing:true}` 하나 — 배치가 안 바뀌므로 행을 다시 그리지 않는다 |
| `captureCommands.js` | 받아 적기(영상 → 안무표). 경계를 **두 카운트 격자**에 붙이고(`domain/tempo`), 자리가 모자라면 마디를 늘리고, 격자에서 벗어난 거리를 표본으로 모은다. 붙일 이름은 `session.video.voiceHeard` 를 읽어 온다 — `voiceNameCommands` 와 서로 import 하지 않고 **그 키 하나가 둘 사이의 계약**이다 |
| `voiceNameCommands.js` | 마이크로 말한 이름을 **그때 열려 있던 구간**에 붙인다(2026-09-22). 확신이 서면 그 자리에서 정식 표기로(공짜), 아니면 들은 대로 붙여 놓고 LLM 줄에 세운다. LLM 이 고쳐 끼울 때 **사람이 이미 손댄 블록은 건드리지 않는다** |
| `pendingTrayCommands.js` | `?` 정리함(2026-11-03, RM-24). 열 때 지금의 마디 반복을 `session.video.tray` 에 기억하고, 줄을 고르면 선택을 그 블록 하나로 옮기며 박자가 있으면 그 대목을 `videoCommands.setPracticeRange` 로 되풀이한다(In/Out 은 건드리지 않는다). 이름 붙이기는 무리 전체에 — 목록에 있으면 `captureCommands.nameGroupTo`, 없으면 `paletteCommands.createAndSetGroupMove` 로 갈래와 함께 목록에 넣는다. 히스토리 커밋은 호출부가 한 번. 닫으면 기억한 반복으로 되돌린다. 들은 말을 고른 `?` 에 붙이는 것은 `voiceNameCommands.hearForTray` 다 — 받아 적는 중이면 물러선다 |
| `stepTodoCommands.js` | 작업 차례 단계별 할 일. `domain/stepTodos` 의 참조 비교로 "바뀐 것 없음"을 가린다 |
| `historyCommands.js` | undo/redo 스택 1벌 × 보드 2개. 메인 스냅샷은 등록표의 10필드, 루틴은 3필드. 뽑기 · 되돌리기 · 다시 그리기는 `docFields` 를 돈다. **유스케이스 중 유일하게 어댑터를 주입받는다** — `createHistory(store, { storage })` 의 `saveLinks` 로 복원한 링크를 localStorage 에 되쓴다 |

### `src/ui/` — DOM 렌더

| 파일 | 책임 |
|---|---|
| `domContract.js` | 셀렉터·클래스명·dataset 키 상수. rank 3 교차의 유일한 예외 |
| `boardView.js` | 보드 1개당 인스턴스. `rowRefs` 를 여기 가두고 `setSelected` 를 제공한다 |
| `placementView.js` | placement 1개 → DOM, 그리고 비고 칸 문자열 |
| `bpmBadge.js` | 오른쪽 위 기준 박자 배지(2026-09-22). 받아 적는 중에는 `domain/captureDrift` 의 판정을 꼬리말로 단다. **BPM 을 스스로 바꾸지 않는다** — 저절로 바꾸면 이미 놓인 블록이 통째로 어긋난다 |
| `modeBar.js` | 앱바 아래 `채우기` 줄(2026-09-21). 줄 위의 버튼은 전부 이미 있던 진입점이다 |
| `placementActionPopup.js` | 안무표 · 루틴 편집 패널의 블록을 눌렀을 때(마우스는 우클릭) 뜨는 팝업(`✎ 동작 정하기` · `☐ 선택하기` · `✂ 여기서 자르기` · `⊕ 옆과 합치기` · `× 지우기`). 폰에서 더블클릭이 안 맞아 만든 길이고, 2026-11-03(RM-12) 부터는 블록 하나를 지우는 길이 이 팝업으로 모였다. 고르기가 없는 루틴 편집 패널에는 `☐ 선택하기` 줄이 빠진다. 자르기는 재생 헤드로 못 자르면 팝업 안에서 `몇 번째 카운트에서` 를 고르게 한다 |
| `paletteView.js` | `동작 목록` 렌더와 카드 팩토리, 동작 컨텍스트 메뉴 |
| `categoryView.js` | 범례·카테고리 관리 행·`<select>` 세 렌더 |
| `toolbarView.js` | 메인 보드 툴바. `루틴으로 편성` 버튼의 선택 개수 표시를 갱신한다 |
| `routineEditorView.js` | 루틴 편집 패널의 표시/숨김과 툴바 컨트롤 |
| `routineListView.js` | 사이드바의 루틴 카드 목록 |
| `savedListsView.js` | 최근 프로젝트·동작목록·카테고리 세 목록 |
| `linksBarView.js` | 보드 위 링크바. 입력 경로는 presenter 를 거치지 않는다 |
| `quickPicker.js` | 빠른 배치 팝업 1벌. 노브 5개로 메인/루틴 차이를 표현 |
| `rowActionPopup.js` | 메인 보드 행 라벨을 우클릭(터치는 길게 누르기)하면 뜨는 마디 메뉴 — 끼우기 · 지우기(`정말요?`) · 복제 · 위아래로 옮기기(RM-16). 제스처 판정은 `domain/boardGesture.rowLabelPress`, 행 연산은 `domain/boardOps` 의 `insertRow` · `deleteRow` · `duplicateRow` · `moveRow` |
| `routineActionPopup.js` | 메인 보드 루틴 블록의 편집/삭제 팝업 |
| `overlays.js` | 보드 위 비영속 DOM 전부(프리뷰·고스트·툴팁) |
| `practiceBar.js` | 영상 패널의 연습 조작 줄(2026-10-01, RM-22) — `▶ 재생` · 배속 · `🔁 반복` · `⇋ 미러` · `🔔 카운트 소리` · 마디 반복. 재생기 · 소리 장치는 `app/main` 이 감싸 넘긴 함수로만 닿는다. 미러는 `#videoFrame` 의 `data-mirror` 속성 하나다 |
| `pendingTray.js` | `?` 정리함의 목록 화면(2026-11-03, RM-24) — 영상 패널 ③ 안. 줄을 고르면 그 줄 위에 `inlinePrompt.askName` 을 연다. 명령은 `app/main` 이 묶어 넘긴다. 줄은 **서명이 바뀔 때만** 다시 만든다 — askName 은 가리키던 단추가 떨어지면 닫히므로, 줄과 무관한 렌더(LLM 이 늦게 고쳐 끼우기)가 적던 이름을 날리면 안 된다 |
| `videoPanel.js` | 영상 패널 뷰(채널 A). store 를 **읽기만** 하고 커맨드는 주입받는다. 재생기 오류 코드 5종을 한국어 문구로 바꾸는 것이 이 파일의 몫이다 — 어댑터는 문구를 만들지 않는다 |
| `versionListView.js` | 사이드바 프로젝트 칸의 `판본` 목록(RM-29). 요약만 받아 그리고, `이 판 열기` 는 지금 것이 남지 않았으면 `confirmOnce` 로 묻는다. 날짜는 주입받은 `formatDate` 가 지역 날로 바꾼다 — 시계를 아는 것은 app 이다(개발 원칙 D-22) |
| `practiceLogView.js` | 프로젝트 칸의 `연습 기록` 목록과 적는 칸(RM-29). 초안은 이 뷰가 들고 있다가 `기록 적기` 에서만 커맨드를 부른다. 구간 글자는 `domain/project/versions.parseScope` 로 읽고, 못 읽으면 칸 아래에 한 줄을 띄운다 |
| `composeView.js` | 상단 `✨ 말로 채우기` 팝업. 음성 인식(webkitSpeechRecognition) → 다듬기 → 스키마 → 미리보기 → 채우기의 세 단. LLM 은 주입받은 어댑터로, 배치는 주입받은 유스케이스로 |
| `settingsView.js` | 상단 `설정` 과 설정 팝업. 절을 갈래(`data-cat`)로 묶어 옆단에서 고르고, 제목 옆 검색칸이 절의 글자와 `data-keywords` 를 함께 훑는다. **절의 `hidden` 을 정하는 자리는 `applyFilter` 하나다** — 쓸 수 있는가(`data-available`)와 갈래·검색에 걸리는가가 곱해진다 |
| `phrasingView.js` | 도구 모음의 `🎵 프레이즈` 버튼과 팝업. 숫자를 받는 창이고, 칠하는 것은 `boardView.syncPhrasing` 이다 |
| `meshView.js` | 몸 메시를 캔버스에 그린다(2026-09-12). 가림은 화가 알고리즘 한 줄로 푼다 — 면을 먼 것부터 칠하면 가까운 면이 덮는다. 이 한 줄이 three.js 를 안 들이는 이유다. 영상 위에 겹칠 때는 `xScale` 로 가로 눌림을 다시 적용한다 |
| `poseOverlay.js` | 영상 위에 관절·몸을 겹쳐 그린다(2026-09-12, 채널 B). `playhead.js` 와 같은 규약이다 — rAF 루프가 자기 캔버스에만 그리고 store 는 게터로만 읽는다. **프레임이 아니라 영상이 그려진 칸**에 맞춘다(레터박스), 측정은 `invalidate()` 뒤 한 번뿐이다 |
| `poseView.js` | 영상 패널의 `자세 분석` 구획. 마크업은 `index.html` 이고 이 파일이 묶는다 — `videoPanel.js` 가 이미 커서 구획 하나를 뗐다. 히스토리를 건드리지 않는다 |
| `playhead.js` | 안무표 위의 재생 헤드(채널 B). rAF 루프가 자기 엘리먼트의 `transform` 과, 지금 지나가는 블록의 `is-playing` 클래스만 쓴다. 렌더 파이프라인을 타지 않는 유일한 상설 루프다 |
| `layout.js` | 셸의 부작용 전부. 브레이크포인트·스크롤 락·셀 크기 동기화 |
| `cssVars.js` | `--cellW` `--cellH` `--rowLabelW` `--noteW` 의 유일한 소유자 |
| `popup.js` | 팝업 공통 부품(위치 계산, 바깥 클릭 닫기) |
| `commandButtons.js` | `data-command` 버튼의 툴팁을 등록부에서 단다 — 지금 글쇠가 괄호로 붙는다. 엄지 바처럼 JS 로 버튼을 그리는 뷰는 `commandFace` 로 글자 · 툴팁을 받는다(RM-09) |
| `commandPalette.js` | `Ctrl+K` 명령 찾기와 `?` 단축키 일람(RM-09). 등록부를 읽기만 하고 실행은 주입받는다. 열 때 요소를 만들고 닫을 때 없앤다 |
| `widgets.js` | `escapeHtml` `confirmOnce` `makeInlineStarBtn` |
| `icon.js` | 아이콘 한 벌(`index.html` 의 SVG 스프라이트)을 단추에 붙인다 — `iconLabel`(아이콘 + 글자 칸, 몇 번 불러도 같다) · `setLabel`(글자 칸만) · `iconOnly`(이름 없으면 던진다) · `installIconMasks`(스타일시트 `::before` 용 `--icon-이름` 마스크). 쓰는 법은 [아이콘 한 벌](ICONS.md)(RM-18) |
| `docsRegistry.js` | 앱에서 읽을 문서 목록의 유일한 주인 |
| `docsHub.js` | 앱 안에서 문서를 읽는 화면과 마크다운 렌더러 |

### `src/input/` — 제스처

| 파일 | 책임 |
|---|---|
| `boardController.js` | 보드 1개당 위임 이벤트 컨트롤러. 마우스와 터치는 서로 다른 규칙을 쓴다 |
| `controls.js` | 사이드바·툴바의 버튼/입력/파일 인풋 바인딩과 단축키. 단축키(`bindHotkeys`)와 `data-command` 버튼(`bindCommandButtons`)은 명령 id 를 `runCommand` 에 넘길 뿐 무엇을 할지 모른다(RM-09) |
| `hitTest.js` | 화면 좌표 → 보드·행·칸. 보드 밖으로 나가면 앵커 트랙으로 되돌아간다 |
| `dragSession.js` | 두 보드가 공유하는 **하나의** 드래그 세션 |
| `pointerSession.js` | 동시에 하나만 존재하는 리사이즈 세션 |
| `touchDrag.js` | 보드 위 배치의 터치 이동 제스처 |
| `paletteInput.js` | 팔레트 카드의 입력 일체(드래그 시작·길게 누르기) |

### `src/app/` — 조립

| 파일 | 책임 |
|---|---|
| `render.js` | `Dirty` → 뷰 호출. 앱에서 뷰를 아는 유일한 파일이고 렌더 순서를 정한다 |

`app/main.js` 가 이 계층의 나머지 절반이다. 명령 등록부의 **실행 표**(`COMMAND_RUNNERS` — 명령 id → 무엇을 하나)도 여기 하나뿐이다. 단축키 · `data-command` 버튼 · 명령 찾기가 모두 `runCommand(id, {board})` 로 이 표를 거치고, 부팅 때 `runnerGaps` 가 등록부와 어긋난 자리를 콘솔에 적는다. 저장소를 만들고, 어댑터를 포트 자리에 꽂고, 뷰와 컨트롤러에 협력자를 주입하고, presenter 를 그 모두에 넘긴다. 모든 뷰와 컨트롤러의 JSDoc 이 "`app/main` 이 넘긴다"고 적어 둔 대상이 이것이다. `index.html` 은 마크업과 CSS만 갖고 이 파일 하나를 `<script type="module">` 로 부른다.

영상 재생기도 여기서만 산다. **재생기를 만드는 것은 패널이 실제로 화면에 보이는 순간**이고, 그 전에는 `pickPlayer('')` 가 준 널 재생기가 자리를 지킨다 — 패널을 한 번도 안 연 사용자에게 유튜브 요청이 나가면 안 되기 때문이다. 소스가 바뀌어도 종류(`youtube`/`file`/`clock`/`null`)가 같으면 재생기를 다시 만들지 않고 `load()` 만 부른다. iframe 을 다시 만들면 로딩이 눈에 보이게 끊긴다. 로컬 파일의 blob URL 도 여기서만 산다 — `URL.createObjectURL` 을 부르는 자리는 `app/main` 하나이고, store 에는 파일명만 들어간다(파일 객체는 직렬화할 수 없고 blob URL 은 이 실행에서만 산다).

## 안전망 — 골든 150개

`tests/golden/placement-algorithms.json` 은 시나리오 150개와 그 기대값이다. 각 시나리오는 초기 보드·동작·루틴을 세운 뒤 `placeMove` `move` `copy` `rebuild` `remove` `repack` `clearArea` `merge` `boardSize` `syncRoutine` `probe` 같은 op 를 순서대로 재생하고, 끝난 뒤의 배치 배열·렌더 로그·alert 문구를 대조한다. 갈래는 `grid` 20 · `merge` 16 · `place` 15 · `resize` 15 · `move` 13 · `flow` 10 순으로 많다.

**이 파일은 옳은 동작의 정의가 아니라 현재 동작의 기록이다.** 기대값은 리팩터링 전 `index.html` 원문에서 생성했고, 알려진 결함도 그대로 굳어 있다. `routine-02-place-no-clamp` 는 루틴 블록이 보드 밖으로 나가면 조용히 사라지는 것을 고정한 것이다. 의도적으로 바꾼 시나리오(복사도 층을 정리하는 `copy-06-repack-target-row` 같은)는 `meta.intentionalChanges` 에 이전 기대값과 함께 적혀 있다. 무엇이 왜 그대로인지는 [일부러 두고 온 것](deviations.md)에 있다.

**예외는 `meta.intentionalChanges` 에 적힌 시나리오들이다.** 결함을 고쳐 동작이 달라지면 그 시나리오의 기대값은 더 이상 원본 기록이 아니므로, 무엇을 왜 바꿨는지와 **이전 기대값이 무엇이었는지**를 그 배열에 남긴다(이름을 바꾼 시나리오는 `previousId`, 설명만 고친 것은 `previousDesc` 도 함께 — 옛 이름으로 찾아도 걸리게 하려는 것이다). 지금 세 항목이 있고 전부 2026-09-07 의 리사이즈 충돌 규칙 변경이다. 새 기대값은 손으로 적지 않고 `tests/replay.mjs` 로 재생한 실제 결과를 기록한다.

그래서 골든이 깨졌을 때 **먼저 물을 것은 "내가 동작을 바꿨나"** 다. 의도한 개선이면 골든을 손으로 고치지 말고, 무엇을 왜 바꿨는지 커밋 메시지에 남긴 뒤 새 코드 기준으로 다시 생성한다. 러너에 "다시 만들기" 기능을 일부러 넣지 않은 이유가 이것이다 — 러너가 골든을 갱신할 수 있으면 안전망이 아니다.

```
node tests/run.mjs                모두 실행
node tests/run.mjs --only=move    id 나 설명에 'move' 가 든 것만
node tests/run.mjs --list         시나리오 목록만
node tests/run.mjs --verbose      통과한 것도 한 줄씩
node tests/run.mjs --json         결과를 JSON 으로
node tests/run.mjs --strict       어댑터가 없으면 실패로 간주
```

러너는 도메인 코드를 직접 부르지 않는다. `src/testing/golden-adapter.mjs` 의 `createAdapter()` 하나만 부르고, 그 파일이 `tests/replay.mjs` 상단에 적힌 계약을 실제 모듈 위에 구현한다. 어댑터가 없으면 `PENDING` 을 알리고 0으로 끝난다 — 재구성 중에도 CI 가 붉지 않게 하기 위해서다. 브라우저에서 보고 싶으면 `tests/index.html` 을 서버로 연다.

골든이 다루지 않는 영역은 `tests/unit/domain.test.mjs` 가 받는다. undo/redo 와 링크 복원, 저장 포맷의 왕복, 색 대비의 전수 대입, 그리고 2026-09-09 부터는 영상 어댑터의 계약 충족과 "재생 위치가 store 어디에도 없다" 는 성질이 여기 있다. **시나리오 결과가 아니라 그 결과를 낳는 성질을 단언하는 것**이 이 파일의 성격이다.

DEV 쪽에도 두 겹이 더 있다. `createRenderer(store, views, { dev: true })` 를 켜면 `assertDirty` 가 알 수 없는 Dirty 키를 던지고, `assertDirtyCovers` 가 **실제로 바뀐 행이 Dirty 에 덮이지 않으면** 즉시 던진다. "덜 그리는" 회귀는 이 앱의 실제 버그 이력이라 눈으로 잡을 수 없다. 배치가 안 바뀌었는데 다시 그려야 하는 경우(선택 표시·카테고리 색)는 이 검사가 못 잡으므로 `paranoid` 옵션이 받는다.

## 여기서 무엇을 고칠 때 어디를 보나

| 하려는 일 | 손대는 곳 | 함께 할 것 |
|---|---|---|
| 격자 규칙(카운트 분할·클램프)을 바꾼다 | `src/domain/grid.js` | 골든 재생성. `grid-*` 20개가 먼저 깨진다 |
| 겹침·쌓기 규칙을 바꾼다 | `src/domain/lanes.js` | `repack-*` `clear-*` 갱신. 네 조작(놓기·이동·복사·리사이즈)이 같은 규칙을 쓰므로 `boardOps` 의 네 정책 상수를 나란히 고친다 |
| 놓기·이동·복사·리사이즈 동작을 바꾼다 | `src/domain/boardOps.js` 의 `*_POLICY` 상수 | 해당 골든 갱신. 반환값의 `renderRows` 와 `changedRows` 를 혼동하지 말 것 |
| 버튼 하나를 추가한다 | `index.html` 마크업 + `src/ui/*View.js` + `src/input/controls.js` | 셀렉터는 `src/ui/domContract.js` 에. 그림은 [아이콘 한 벌](ICONS.md)에서(라벨 앞에 이모지를 붙이지 않는다 — U-19). 라벨을 바꿨으면 [기능 설명서](FEATURES.md)와 [튜토리얼](TUTORIAL.md) |
| 명령(글쇠 · 버튼 · 명령 찾기로 부르는 일)을 더한다 | `src/domain/commands.js` 한 줄 + `src/app/main.js` 의 `COMMAND_RUNNERS` 한 줄 + 버튼이면 마크업에 `data-command="<id>"` | 마크업 글자는 등록부의 `button` 과 같게, `title` 은 적지 않는다(시험이 본다). 셋이 어긋나면 원칙 검사 D-14 가 붉어진다 |
| 명령이 아닌 화면 글자(팝업 줄 · 툴팁 · 플레이스홀더 · 안내 문장)를 바꾸거나 더한다 | `src/domain/strings.js` 의 `LABELS` 한 줄 + 부르는 자리의 `str` · `fill` | 마크업에 글자가 남은 정적 단추는 `data-label` · `data-title` 키를 달고 글자를 표와 같게 둔다(시험이 본다). 낱말은 [용어집](GLOSSARY.md)을 따르고, 바꿨으면 [기능 설명서](FEATURES.md) · [튜토리얼](TUTORIAL.md)을 같은 커밋에서 |
| 화면이 안 다시 그려진다 | 그 조작의 커맨드가 돌려주는 `Dirty` | `dev: true` 로 `assertDirtyCovers` 를 켜 본다 |
| 저장 파일 포맷을 바꾼다 | `src/domain/project/schema.js` | `serialize` `normalize` `merge` `migrations` 넷을 함께([개발 원칙 D-4](PRINCIPLES.md#d-4)) |
| 저장 위치·최근 목록을 바꾼다 | `src/ports/storage.js` + `src/adapters/localStore.js` · 서버 없는 프로젝트 목록과 작업 문서는 `src/adapters/idbSnapshots.js` | 용량 상한을 먼저 확인한다. 비동기 쓰기의 거부는 커맨드가 아니라 `app/main` 의 storage 다리가 받아 알린다 |
| 드래그·터치 판정을 바꾼다 | `src/domain/boardGesture.js` · `src/domain/gestureMath.js` + `src/input/*` | 마우스와 터치는 하한도 알고리즘도 다르다. 통일하려면 동작 변경 커밋으로 |
| 두 보드의 차이를 바꾼다 | `src/usecases/store.js` 의 `BOARD_POLICY` | 새 `if (boardId === 'main')` 를 쓰지 말고 정책 키를 추가한다 |
| 영상 패널의 화면·문구를 바꾼다 | `src/ui/videoPanel.js` + `index.html` 의 `.video-*` 블록 | 오류 코드 5종의 한국어 문구는 뷰가 소유한다. 라벨을 바꿨으면 [기능 설명서](FEATURES.md) |
| 재생 헤드의 움직임을 바꾼다 | `src/ui/playhead.js` | Dirty 를 쓰지 마라 — 초당 60회 재렌더가 된다([휘발성 렌더 채널](#휘발성-렌더-채널-재생-헤드는-dirty-를-타지-않는다)) |
| 템포·앵커의 규칙을 바꾼다 | `src/domain/tempo.js` + `src/usecases/videoCommands.js` | `media` 는 `UNDO_FIELDS` 안이므로 저장 포맷과 undo 를 함께 본다 |
| 다른 재생기(로컬 파일 등)를 붙인다 | `src/adapters/media/` + `src/ports/media.js` | `assertMediaPlayer` 를 마지막 줄에 둔다. [포트 계약](PORTS.md)과 [로드맵](ROADMAP.md)의 미결정 사항 |

규칙을 우회하고 싶어지면 대개 파일 위치가 틀린 것이다. 그리고 구조를 옮기는 커밋과 동작을 바꾸는 커밋은 섞지 않는다 — 섞으면 골든이 깨졌을 때 어느 쪽이 회귀인지 알 수 없다.

## 두 번째 런타임: `server.py`

2026-09-09 에 저장소 밖의 두 번째 런타임이 생겼다. 파이썬 표준 라이브러리만 쓰는 로컬 서버로, `python3 -m http.server` 가 하던 정적 서빙 위에 영상 클립 보관 API 를 얹는다.

| 엔드포인트 | 하는 일 |
|---|---|
| `GET /api/health` | 서버가 있는지. `{ok, mode:'server', root, subdir, dir}` |
| `GET` · `PUT /api/config` | 보관 루트·하위 폴더. 변경은 **저장소 밖** 설정 폴더의 `config.json` 에 남는다(LLM 키가 여기 있어 데이터와 다른 자리다) |
| `PUT /api/clips?project=&name=` | 본문 = 파일 바이트. `<root>/<subdir>/<프로젝트>/<파일>` 로 저장(겹치면 ` (2)`) |
| `GET /api/clips?project=` · `GET /api/clips/<path>` | 목록 · 존재 확인 |
| `GET /clips/<path>` | 파일 스트리밍. `Range` 를 지원한다 — `<video>` 탐색에 필수다 |
| `GET` · `PUT /api/pose/<클립 path>` | 자세 분석 짝 파일(2026-11-03, RM-30). `<subdir>/<프로젝트>/.pose/<파일>.json` 에 원본 관절점 · 앵커 · 잣대(모델 · 좌표계 · 화면비)를 쓰고 읽는다. 서버가 쓸 때 클립 크기(`clipBytes`)를 맨 앞에 찍고, 읽을 때 지금 크기와 다르면 `404 {stale:true}` — 같은 이름의 다른 영상에 옛 관절을 얹지 않는다. 클립이 없거나 경로에 숨은 조각(점으로 시작)이 있으면 404 다. 클립 목록(`GET /api/clips`)은 짝 파일을 빼고 영상마다 `pose` 표시만 단다. 자르기로 만든 새 클립에는 짝이 따라가지 않는다 |
| `GET` · `PUT /api/llm/config` | LLM 제공자·모델·주소·키. 키 값은 절대 돌려주지 않는다(`hasKey` 만) |
| `POST /api/llm/refine` · `POST /api/llm/compose` | 말로 적은 안무 → 다듬은 설명(평문) → 안무표 스키마(JSON). 제공자는 anthropic(Messages API, `output_config.format` 구조화 출력, 서버 측 폴백) · openai(chat completions, `response_format: json_schema`) · ollama(`/api/chat` 의 `format`). 서버가 스키마로 손 검증한다 |

경계는 HTTP 뿐이다. `server.py` 는 `src/` 를 모르고 `src/` 는 서버 코드를 모른다(`adapters/clipServer.js` 가 URL 만 안다). 서버는 `ffmpeg` 을 **선택 의존성**으로 자식 프로세스로 띄워 클립을 잘라 다시 인코딩한다(`POST /api/clips/trim`) — 없으면 `/api/health` 의 `ffmpeg:false` 로 알리고 그 기능만 501 이다. 자세 분석 모델도 같은 모양이다(2026-09-11): 서버가 파일을 한 번 받아 두고(`/api/models/*`) `/models/<이름>` 으로 내주기만 하며, 없으면 `/api/health` 의 `pose:false` 다. 어디에 받아 둘지는 **서버가 띄우는 네이티브 폴더 고르기 창**으로 고른다(`POST /api/models/choose`, 맥은 `osascript`) — 브라우저의 `showDirectoryPicker` 는 절대 경로를 주지 않아 서버가 쓸 수 없기 때문이다. 창을 하나만 띄우도록 잠그고 5분 상한을 둔다. **계산은 브라우저가 하므로 서버에 파이썬 패키지가 하나도 늘지 않는다.** 잘라 낸 결과를 소스로 삼고 시간축을 당기는 것은 `usecases/videoCommands.applyTrim` 이라, 유스케이스는 여전히 fetch 도 ffmpeg 도 모른다. 두 가지가 겹친다. **경로 규칙** — `<subdir>/<프로젝트>/<파일>`, 못 쓰는 글자는 `_`, 앞의 점 제거, 빈 조각은 대체 이름 — 은 `src/domain/clips.js` 와 `server.py` 상단에 같은 규칙이 두 번 적혀 있고, **안무표 스키마** — `{title, moves:[{bar,count,length,name,category,note}], notes}` — 는 `server.py` 의 `PLAN_SCHEMA` 와 `src/domain/choreoPlan.js` 가 같은 모양을 두 번 안다. 그래서 프로젝트 파일의 `media.source.path` 가 서버 방식과 브라우저 폴더 방식 사이에서 그대로 통한다. 한쪽을 고치면 다른 쪽도 고친다.

`tools/check-arch.mjs` 의 계층 규칙은 `src/` 만 본다(서버는 「포장 폴더를 모른다」 한 줄만 잰다). 서버는 `tests/server.test.mjs` 가 실제로 띄워 검사한다(업로드 → 번호 붙이기 → Range → 루트 탈출 거부 → 숨김 파일 거부).

### 설치형 앱 — 서버를 두르는 껍데기 (2026-11-03, RM-28)

맥 `.app`/`.dmg` 와 윈도우 설치 파일은 `server.py` · 파이썬 실행 환경 · 앱 파일 · (있으면) ffmpeg 를 한 묶음으로 싼 것이다. 앱 코드는 한 글자도 바뀌지 않는다 — 포장은 `packaging/` 에만 있고, 서버와 앱은 그 폴더를 모른다(위 검사의 여섯째).

| 자리 | 하는 일 |
|---|---|
| `packaging/launcher.py` | 두 번 눌러 켜면 도는 것. 묶음 안의 앱 파일(`--static`) · ffmpeg(`--ffmpeg`)를 찾아 `server.main` 을 `--port 0 --open` 으로 부르고, 「켜져 있음」 창(맥 `osascript` · 윈도우 PowerShell)에 「끄기」를 둔다. 이미 켜 둔 것이 있으면 그 창만 다시 연다 |
| `packaging/build.py` | PyInstaller 로 얼리고 맥은 `.dmg`, 윈도우는 Inno Setup 설치 파일(없으면 zip)로 싼다. 실을 ffmpeg 가 LGPL · 정적 빌드인지 잰다 |
| `packaging/make_icon.py` | 아이콘을 코드로 그린다(그림 파일을 저장소에 넣지 않는다) |

서버 쪽에 더한 것은 포장된 채 돌 때 필요한 것뿐이다 — 정적 뿌리 인자(`--static`, 얼린 실행에서 `__file__` 자리는 임시 압축 해제 폴더다), 포트 기억(`--port 0` 이면 지난번 포트를 먼저 — 포트가 브라우저 출처라 바뀌면 localStorage 가 비어 보인다), 포트 충돌을 한 문장으로 알리고 코드 1 로 물러나기, 윈도우의 보관 자리(`%APPDATA%` · `%LOCALAPPDATA%`), 포장 표시(`sys.frozen` · `CHOREO_PACKAGED`)가 있으면 옛 자리(저장소 안) 판정 끄기, libx264 가 없는 ffmpeg(LGPL)에서 OS 하드웨어 인코더로 자르기.
