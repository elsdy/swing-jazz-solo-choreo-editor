// src/domain/project/schema.js — 프로젝트 파일 스키마의 상수와 타입 정의 (로직 없음, 런타임 import 0개)
//
// 오늘 index.html 은 "상태"를 네 군데에서 서로 다르게 정의한다:
// snapshotState(2833) 6필드 · projectPayloadWithRoutines(5273) 12필드 · restoreSnapshot(2845)의 기본값 ·
// mergeProjectData(4068)의 암묵 shape. 이 파일은 그 넷을 ChoreoDoc 한 타입 위로 모은다.
// 파일은 여전히 version 1 로 쓴다(LEGACY_FILE_VERSION) — 판본 · 연습 기록이 든 파일만 3 이다(RM-29, VERSIONED_FILE_VERSION).
//
// ⚠ 2026-09 변경: UNDO_FIELDS 에 links 를 더해 **undo 스냅샷과 파일 포맷의 필드 집합이 같아졌다**.
//   그 전에는 undo 6필드 / 파일 12필드로 "상태의 정의"가 갈려 있었고, 그 틈에서
//   `전체 초기화` 가 지운 링크가 Undo 로 돌아오지 않는 결함이 나왔다(docs/PRINCIPLES.md D-4).
//
// ⚠ 2026-09-13 변경(프레이즈·코러스): 9번째 필드 `phrasing` 을 두 목록의 꼬리에 더했다. 프레이즈 길이와
//   코러스당 프레이즈 수는 **곡의 구조**라 안무의 일부다 — 바꾼 것을 Undo 로 되돌릴 수 있어야 하고
//   파일을 다시 열었을 때 그대로여야 한다. 기본값 그대로면 파일에 키를 쓰지 않는다(domain/phrasing.js).
//
// ⚠ 2026-09 변경(영상 패널): UNDO_FIELDS·DOC_FIELDS 에 `media` 를 더했다. 템포(bpm·앵커)는
//   사용자가 공들여 찍는 **안무의 일부**라 Undo 로 돌아와야 하고 파일에도 실려야 한다.
//   반대로 재생 위치·재생 상태는 여기에 **절대 들어오지 않는다** — 휘발성이고 초당 60번 바뀐다
//   (docs/PORTS.md '재생 헤드가 렌더 파이프라인을 타면 안 되는 이유'의 채널 B).

// ─────────────────────────────────────────────────────────────────────────────
// 버전
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 앱이 읽을 수 있는 최신 스키마 버전. migrations.js 와 serialize.js 가 이 값을 소비한다.
 * ⚠ 2026-11-03(RM-29) 에 2 → 3. 판본(versions)·연습 기록(practiceLogs)이 실제로 쓰이기 시작했다.
 *   파일은 **판본이나 기록이 있을 때만** 이 값(VERSIONED_FILE_VERSION)으로 쓰고, 없으면 오늘처럼 1 로 쓴다 —
 *   판본을 안 쓴 사람의 저장 바이트가 한 글자도 늘지 않는다.
 * ⚠ 왜 2 가 아니라 3 인가: 이 판 전의 앱은 SCHEMA_VERSION 이 이미 2 라 version 2 파일을 **열어 버린다**.
 *   열고 다시 저장하면(자동 담기 1.2초) 판본을 모르는 앱이 version 1 로 덮어 판본이 조용히 사라진다.
 *   3 으로 써야 폰에 캐시된 옛 앱이 「더 새 판의 파일」로 보고 거절한다(migrations.js 원칙 3).
 */
export const SCHEMA_VERSION = 3;

/**
 * 판본·연습 기록이 든 파일이 박는 `version`. 읽는 판(SCHEMA_VERSION)과 같다.
 * ⚠ 모양은 v1 과 **같이 평평하다**(안무 본문 키가 최상위) — 그 뒤에 versions · practiceLogs · baseVersionId 가 붙을 뿐이다.
 *   그래서 판본을 안 쓰던 파일에 판본을 하나 뜨면 바이트 차이는 version 한 글자와 꼬리의 새 키뿐이다.
 */
export const VERSIONED_FILE_VERSION = SCHEMA_VERSION;

/**
 * 오늘 projectPayloadWithRoutines(5275) · saveMoveListFile(4051) · saveCategoriesFile(4061) 이
 * 파일에 박는 `version` 값. 읽는 코드는 원본 어디에도 없었다(grep ".version" 0 hits).
 * @see index.html:5275
 */
export const LEGACY_FILE_VERSION = 1;

// ─────────────────────────────────────────────────────────────────────────────
// 필드 목록 — 키 순서가 곧 JSON 바이트 순서다. 순서를 바꾸면 undo 중복 판정과 파일이 달라진다.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 루틴 편집기 undo 스냅샷 필드. snapshotStateRe(2900-2902)의 리터럴 키 순서 그대로다.
 * 루틴 이름·색은 스냅샷에 없다(그래서 루틴 편집기 undo 로는 이름이 되돌아오지 않는다).
 * ⚠ 여기에는 links 를 더하지 않는다 — 루틴 보드에는 링크바가 아예 없다.
 * @see index.html:2900
 */
export const ROUTINE_UNDO_FIELDS = Object.freeze(['rows', 'cols', 'placements']);

/**
 * v1 프로젝트 파일이 최상위에 평평하게 들고 있는 링크 4필드.
 * migrations.js 가 doc.links 로 중첩하면서도 이 4필드를 미러로 남길 때 쓴다.
 * @see index.html:5283
 */
export const LINK_FIELDS = Object.freeze(['youtubeUrl', 'youtubeTitle', 'clickupUrl', 'customLinks']);

/**
 * **필드 등록표**(RM-01, 2026-09-28) — ChoreoDoc 의 필드 하나가 **한 줄**이다. 아래 목록들은 전부 이 표에서 나온다.
 *
 * 겪은 일: 필드 하나를 늘리려면 네 파일 여덟 자리(UNDO_FIELDS · DOC_FIELDS · serialize 의 PROJECT_KEYS ·
 * 저장용 뷰 · 불러오기 · 스냅샷 뷰 · 복원 · 정규화)를 사람이 기억해야 했고, 빠뜨리면 오류 없이 **값만 사라졌다**.
 * 2026-09 에만 다섯 필드가 늘었고 그중 둘이 빠졌다 — stepTodos 는 되돌리기를 안 탔고(2026-09-22 고침),
 * phrasing 은 저장·불러오기에서 빠져 있었다(2026-09-28 에 이 표를 만들다 찾았다).
 *
 * 칸:
 *   key       ChoreoDoc 의 이름
 *   undo      undo 스냅샷 안의 자리(= UNDO_FIELDS 의 순서). 원본 snapshotState 의 리터럴 순서를 지킨다
 *   file      프로젝트 파일 최상위에 실리는 키들 — links 만 평평한 4키다
 *   optional  비었으면 파일에서 **키째로 빠진다**(그 기능을 안 쓴 사람의 저장 바이트가 그대로다)
 * 표의 순서가 곧 DOC_FIELDS 이고 파일의 키 순서다(원본 projectPayloadWithRoutines 의 리터럴 순서).
 *
 * ⚠ 함수는 여기 두지 않는다 — 이 파일은 런타임 import 가 0개다. 필드마다의 정규화·직렬화·복제는
 *   ./fields.js 가, store 의 어느 자리에 사는지는 usecases/docFields.js 가 **같은 key 로** 갖고,
 *   둘 다 이 표와 key 가 하나라도 어긋나면 불러올 때 던진다.
 * ⚠ 필드를 더하는 법: 여기 한 줄 → fields.js 한 줄 → docFields.js 한 줄 → 왕복 시험의 견본 한 줄
 *   (tests/unit/docFields.test.mjs). 넷 중 하나를 빠뜨리면 시험이나 불러오기가 붉어진다.
 */
export const FIELD_TABLE = Object.freeze([
  Object.freeze({ key: 'rows',        undo: 0, file: Object.freeze(['rows']) }),
  Object.freeze({ key: 'cols',        undo: 1, file: Object.freeze(['cols']) }),
  Object.freeze({ key: 'categories',  undo: 4, file: Object.freeze(['categories']) }),
  Object.freeze({ key: 'moveLibrary', undo: 3, file: Object.freeze(['moveLibrary']) }),
  Object.freeze({ key: 'placements',  undo: 2, file: Object.freeze(['placements']) }),
  Object.freeze({ key: 'routines',    undo: 5, file: Object.freeze(['routines']) }),
  Object.freeze({ key: 'links',       undo: 6, file: LINK_FIELDS }),
  Object.freeze({ key: 'media',       undo: 7, file: Object.freeze(['media']), optional: true }),
  Object.freeze({ key: 'phrasing',    undo: 8, file: Object.freeze(['phrasing']), optional: true }),
  Object.freeze({ key: 'stepTodos',   undo: 9, file: Object.freeze(['stepTodos']), optional: true }),
  // 2026-11-03(RM-23) 파트(섹션) — 마디 구간에 붙인 곡 구조. 맨 뒤(undo 10)다 — 앞에 끼우면 스냅샷 문자열과
  // 파일 키 차례가 통째로 달라진다. 비면 파일에서 키째로 빠진다(파트를 안 쓴 사람의 저장 바이트가 그대로다).
  Object.freeze({ key: 'parts',       undo: 10, file: Object.freeze(['parts']), optional: true })
]);

/**
 * undo/redo 스냅샷에 들어가는 필드. 앞 6개는 snapshotState(2833-2841)의 리터럴 키 순서 그대로고,
 * `links` 는 **맨 뒤에** 더했다(DOC_FIELDS 도 links 가 맨 뒤다 — 두 목록의 꼬리를 맞춘다).
 *
 * ⚠ links 를 더한 이유: `전체 초기화`(clearBoard 4481-4492)가 링크 4필드를 비우고 즉시
 *   localStorage 에 쓰는데 링크가 스냅샷 밖이라 Undo 로 돌아오지 않았다. 지우는 동작(PR #17)은
 *   그대로 두고 "되돌릴 수 없다"만 없앤 것이다. 링크가 프로젝트 파일에는 원래 들어 있으므로
 *   이 변경은 undo 스냅샷을 파일 포맷 쪽으로 맞추는 방향이기도 하다.
 * ⚠ 키 순서를 바꾸면 스냅샷 문자열이 달라져 중복 판정(saveHistory 2864)이 흔들린다.
 * ⚠ 스냅샷에 실리는 links 는 **값 복제**여야 한다(중첩 customLinks 배열 공유 금지) —
 *   snapshot.js 의 pickUndoFields 가 그 책임을 진다. `media` 도 같다.
 * ⚠ `media` 는 links 뒤 **맨 끝**이다(2026-09). 앞에 끼워 넣으면 스냅샷 문자열이 통째로 달라진다.
 *   media 가 비어 있어도 스냅샷에는 들어간다(문자열 비교용이라 바이트가 아깝지 않다) —
 *   **파일**에만 빈 블록을 쓰지 않는다(serialize.js).
 * @see index.html:2833
 */
export const UNDO_FIELDS = Object.freeze(FIELD_TABLE.slice().sort((a, b) => a.undo - b.undo).map(f => f.key));

/**
 * ChoreoDoc 의 필드. 파일 본문 = 버전 스냅샷 = undo 스냅샷이 공유하는 단일 타입.
 * ⚠ 이제 DOC_FIELDS 와 UNDO_FIELDS 는 **같은 집합**이다(순서만 다르다 — 각자 원본 리터럴 순서를
 *   지킨다). 한쪽에 필드를 더할 때 다른 쪽을 함께 보라: 파일에만 있으면 Undo 로 안 돌아오고,
 *   스냅샷에만 있으면 저장·불러오기에서 새어 나간다.
 */
export const DOC_FIELDS = Object.freeze(FIELD_TABLE.map(f => f.key));

/**
 * 판본(ChoreoVersion)이 **뜨지 않는** 필드(RM-29, 2026-11-03 · 판의 결정 Q42 「영상은 안무 공통, 판본은 안무표만」).
 *   media  영상 목록과 영상마다의 박자 · 마커 — 같은 안무를 찍은 테이크라 판본마다 갈리지 않는다
 *   links  링크바 — youtubeUrl 이 영상 소스와 같은 문자열이라(MediaSourceRef 주석) 영상과 함께 공통이다
 * 판본을 열면 이 둘은 지금 값 그대로 남는다.
 */
export const VERSION_SKIP_FIELDS = Object.freeze(['media', 'links']);

/**
 * 판본이 뜨는 필드 — 등록표에서 VERSION_SKIP_FIELDS 를 뺀 전부다. 등록표에 필드가 늘면 판본에도 저절로 든다.
 * 판본의 본문(`doc`)은 **파일과 같은 평평한 모양**이고 이 필드들의 파일 키만 담는다(비면 키째 빠지는 규칙도 같다).
 */
export const VERSION_FIELDS = Object.freeze(FIELD_TABLE.filter(f => !VERSION_SKIP_FIELDS.includes(f.key)).map(f => f.key));

/** 판본 본문에 실리는 파일 키(등록표의 file 칸). */
export const VERSION_FILE_KEYS = Object.freeze(FIELD_TABLE.filter(f => !VERSION_SKIP_FIELDS.includes(f.key)).flatMap(f => f.file));

/**
 * 영상 블록(`media`)의 필드. 키 순서가 곧 저장 바이트다.
 * 정규화·직렬화 로직은 domain/project/media.js 가 갖는다(이 파일은 목록만 소유한다).
 * ⚠ `markers` 는 2026-09-10 에 **맨 뒤**에 더했다(영상 구간 ↔ 안무표 구간 마커, domain/markers.js).
 *   비어 있으면 파일에 쓰지 않으므로(serializeMedia) 마커를 안 쓴 파일은 바이트가 같다.
 *
 * ⚠ 지금 영상은 **프로젝트 공통**이다 — 버전마다 다른 영상을 쓰게 되면 이 블록이 통째로
 *   ChoreoVersion.reference 자리로 내려가고 최상위에는 "기본 영상"만 남는다. 그래서 tempo 와
 *   source 를 state 최상위에 평평하게 풀지 않고 블록 하나로 묶어 둔다(옮길 때 한 줄이 되도록).
 */
export const MEDIA_FIELDS = Object.freeze(['activeId', 'clips']);

/**
 * 영상 하나(`MediaClip`)의 필드. 키 순서가 곧 저장 바이트다.
 *
 * ⚠ 2026-09-12 에 `media` 가 **영상 하나**에서 **영상 목록**으로 바뀌었다. 그전에는 tempo·source·
 *   markers 가 media 바로 아래에 평평하게 있었다. 같은 안무를 여러 번 찍으면 영상이 여러 개
 *   달리는데, 마커는 "영상의 12.3초"라는 뜻이라 영상이 바뀌면 **그대로 남아 엉뚱한 곳을 가리켰다**
 *   (지우지도 않았다 — 그게 더 나빴다). 그래서 tempo·markers 를 영상 하나에 묶었다.
 * ⚠ 옛 모양(`{tempo, source, markers}`)은 normalizeMedia 가 클립 하나로 감싸서 받는다.
 *   마이그레이션 단계를 새로 만들지 않는 이유는, media 자체가 그렇게 들어왔기 때문이다
 *   (migrations.js 설계 원칙 1 — 모양 복구는 normalize 의 몫).
 * ⚠ 2026-09-20 에 `takenAt`·`note` 가 붙었다. 한 프로젝트는 **한 안무**이고 그 안에 영상이
 *   날짜를 달고 쌓인다 — 첫 연습, 2주차, 공연본. 날짜가 그 줄의 축이라 목록이 저절로 진행 순서가
 *   된다. 둘 다 **비어 있으면 파일에 쓰지 않는다**(serializeClip) — 안 쓰는 사람의 저장 바이트는
 *   이 기능이 들어오기 전과 같다.
 * ⚠ 자리가 `name` 바로 뒤다. 키 순서가 곧 저장 바이트라, 뒤에 붙이면 옛 파일과 키 순서가 달라져
 *   같은 내용인데 diff 가 생긴다.
 */
export const CLIP_FIELDS = Object.freeze(['id', 'name', 'takenAt', 'note', 'source', 'tempo', 'markers']);

// ─────────────────────────────────────────────────────────────────────────────
// 타입 — 전부 JSDoc typedef. 런타임 코드 없음.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 배치 한 조각. 키 순서가 makeSegmentPlacements(domain/placements.js)에 의해 고정된다.
 * ⚠ 저장 파일에서 되읽을 때는 normalize.js 의 순서(type/routineId 가 맨 뒤)를 쓴다 — 두 순서가 다르다.
 * @typedef {Object} Placement
 * @property {string} id
 * @property {string} groupId
 * @property {string} name
 * @property {string} category   ⚠ 루틴 배치는 'routine' 인데 이 키는 categories 에 절대 등록되지 않는다
 * @property {number} row
 * @property {number} startIndex
 * @property {number} length
 * @property {number} [subRow]   ⚠ syncCurrentRoutine(4665)이 만드는 배치에는 이 키가 아예 없다
 * @property {'routine'} [type]
 * @property {string} [routineId]
 * @property {string} [moveId]   가리키는 동작의 id(RM-76, 2026-12-05). 동작에서 나온 배치에만 있고 언제나 맨 뒤 키다.
 *                               없거나 목록에 없는 id 면 이름이 같은 첫 동작의 것으로 읽는다(placements.moveOwnerOf)
 */

/**
 * @typedef {Object} Routine
 * @property {string} id
 * @property {string} name
 * @property {number} rows
 * @property {number} cols
 * @property {Placement[]} placements
 * @property {string} color
 * @property {boolean} isFavorite
 */

/**
 * @typedef {Object} LinkBundle
 * @property {string} youtubeUrl
 * @property {string} youtubeTitle
 * @property {string} clickupUrl
 * @property {{id:string,label:string,url:string}[]} customLinks
 */

/**
 * 편집 대상 상태 전부. 파일 본문 · 버전 스냅샷 · undo 스냅샷 · (장차) 오토세이브가 공유한다.
 * ⚠ rows 는 "마지막 행 인덱스"이지 행 개수가 아니다 — domain/grid.js 상단 경고 참조.
 * @typedef {Object} ChoreoDoc
 * @property {number} rows
 * @property {number} cols
 * @property {Object<string,{label:string,color:string}>} categories
 * @property {{id:string,name:string,category:string}[]} moveLibrary
 * @property {Placement[]} placements
 * @property {Routine[]} routines
 * @property {LinkBundle} links
 * @property {MediaBlock} media  2026-09 신설. 없는 옛 파일은 DEFAULT_MEDIA 로 떨어진다
 */

/**
 * 영상 소스 참조. 두 가지다 —
 *   `{kind:'youtube', url}` : url 은 링크바의 `youtubeUrl` 과 **같은 문자열**이다
 *                              (상태를 두 곳에 두지 않는다 — 링크바 칸이 곧 소스다).
 *   `{kind:'file', name, path?}` : 로컬 영상 파일. 파일명과, 보관 폴더에 복사해 둔 경우 그 폴더 기준
 *                              상대 경로(`video-clip/<프로젝트>/<파일>`)가 남는다. 브라우저는 절대 경로를
 *                              기억할 수 없고 blob URL 은 다음 실행에서 죽으므로, path 가 없으면 다시 열 때
 *                              같은 파일을 다시 골라야 한다.
 * @typedef {Object} MediaSourceRef
 * @property {'youtube'|'file'} kind
 * @property {string} [url]  youtube 만
 * @property {string} [name] file 만
 * @property {string} [path] file 만, 보관 폴더에 있을 때만
 */

/**
 * 프로젝트의 영상 블록. `tempo` 는 안무의 일부(Undo·파일 대상)이고 `source` 는 어떤 곡인가다.
 * ⚠ 재생 위치·재생 상태·패널 열림 여부는 여기 없다. 전부 휘발성이라 store.session 소유다.
 * @typedef {Object} MediaBlock
 * @property {string} activeId 지금 보고 있는 영상의 id. 클립이 없으면 빈 문자열
 * @property {MediaClip[]} clips 이 안무에 달린 영상들. 비면 파일에서 media 키째로 빠진다
 */

/**
 * 영상 하나. 같은 안무를 여러 번 찍은 테이크가 각각 이것이다.
 * @typedef {Object} MediaClip
 * @property {string} id      소스에서 결정론적으로 만든다(clipIdOf). 같은 영상을 두 번 더해도 하나다
 * @property {string} name    사람이 붙인 이름. **파일 이름과 따로 관리한다**(기본값 `테이크 N`)
 * @property {MediaSourceRef|null} source
 * @property {import('../tempo.js').Tempo} tempo   이 영상의 시간축. 영상마다 다르다
 * @property {import('../markers.js').Marker[]} markers 이 영상의 구간 ↔ 안무표 구간 마커
 */

/**
 * 프로젝트 파일 최상위. 쓰는 모양은 둘이다(RM-29) —
 *   version 1  판본도 기록도 없는 파일. 안무 본문 키가 최상위에 평평하다(오늘까지의 모든 파일)
 *   version 3  같은 평평한 본문 + 꼬리에 versions · practiceLogs · baseVersionId(있는 것만)
 * 읽을 때만 쓰이는 중간 모양이 하나 더 있다 — migrations 의 v2(`doc` 묶음). 파일로 쓰인 적은 없고
 * 최근 목록(IndexedDB)에 마이그레이션된 값이 담긴 적은 있다(loadProjectFromFile 이 read.data 를 넣는다).
 * @typedef {Object} ProjectFile
 * @property {number} version
 * @property {string} [projectId]        v2 중간 모양에만. v1 파일은 `v1:${fileName}` 로 결정론적 부여
 * @property {string} fileName
 * @property {string} savedAt            ISO. ⚠ 오늘 state 로 복원되지 않고 최근목록 메타로만 쓰인다
 * @property {ChoreoDoc} [doc]           v2 중간 모양에만. v1 · v3 은 rows/cols/... 가 최상위에 평평하다
 * @property {ChoreoVersion[]} [versions]      v3. 비면 키째 빠진다
 * @property {PracticeLog[]} [practiceLogs]    v3. 비면 키째 빠진다
 * @property {string} [baseVersionId]          v3. 지금 본문이 갈라져 나온 판본 id(새 판본의 부모가 된다). 판본이 없으면 빠진다
 * @property {MediaRef[]} [mediaRefs]          v3 중간 모양의 자리. 아직 아무도 만들지 않는다
 *   ⚠ 2026-11-03(RM-29) 에 **이름을 `media` 에서 `mediaRefs` 로** 옮겼다(migrations 의 2→3). v2 중간 모양에서는
 *     최상위 `media`(MediaRef 빈 목록)와 `doc.media`(영상 목록 블록)의 이름이 겹쳐, readProjectData 가 펼칠 때
 *     doc 쪽이 이기는 것에 기대고 있었다. 평평한 v1 · v3 파일에서 최상위 `media` 는 언제나 영상 목록 블록이다.
 */

/**
 * 안무 판본(RM-29). 사람이 일부러 떠 두는 것이라 지우기 전에는 밀려나지 않는다(서버 안전망 판 RM-25 와 다르다).
 * ⚠ 되돌리기 스냅샷에 들지 않는다 — 판본마다 안무 본문을 통째로 품어, 넣으면 동작 하나 옮길 때마다 전부 문자열화된다.
 * ⚠ 같은 파일 안에 있으므로 projectId 를 두지 않는다. 영상은 안무 공통이라(Q42) 기준 영상 자리(reference)도 두지 않는다.
 * @typedef {Object} ChoreoVersion
 * @property {string} id
 * @property {string|null} parentId   갈라져 나온 판본. 그 판본을 지워도 그대로 남는다(dangling 허용)
 * @property {string} createdAt       ISO
 * @property {string} label           사람이 붙인 이름(A안 · 공연본)
 * @property {string} note
 * @property {Object} doc             파일과 같은 평평한 모양의 안무 본문 — VERSION_FILE_KEYS 만 담는다
 */

/**
 * 연습 기록 한 줄(RM-29). ChoreoVersion · 영상과는 다른 축이며 의존은 id 로 가리키는 한 방향뿐이다 —
 * 가리키는 판본 · 영상을 지워도 기록은 깨지지 않고 id 를 그대로 든다.
 * ⚠ 비어 있는 칸(null · '')은 파일에 쓰지 않는다 — 한 줄이 약 300바이트에 머문다.
 * @typedef {Object} PracticeLog
 * @property {string} id
 * @property {string} at          연습한 날 `YYYY-MM-DD`(영상의 takenAt 과 같은 꼴). 모르면 ''
 * @property {string} versionId   연습한 판본. 없으면 ''
 * @property {string} clipId      그날 찍은 테이크 — 영상 목록(doc.media.clips)의 id. 없으면 ''
 * @property {{from:CountRef,to:CountRef}|null} scope  연습한 구간(양 끝 칸 포함)
 * @property {number|null} bpm
 * @property {number|null} rate   배속(0.75 같은)
 * @property {number|null} attempts
 * @property {number|null} cleanRuns  attempts 를 넘지 않는다
 * @property {number|null} rating     1~5
 * @property {string} trouble     걸린 자리 한 줄(「8x3에서 늦음」)
 * @property {string} note
 */

/**
 * 카운트 좌표. cols 에 의존하지 않는 구조적 좌표라 보드 크기가 바뀌어도 읽을 수 있다.
 * row 0 = intro 행.
 * @typedef {Object} CountRef
 * @property {number} row
 * @property {number} index
 */

/**
 * 영상 참조. 버전(기준 영상)에도 로그(오늘 찍은 영상)에도 붙으므로 둘 중 누구의 소유도 아니다.
 * ⚠ 아직 아무도 만들지 않는다 — 연습 기록은 영상 목록의 id(clipId)로 가리키고(RM-29), 판본은 영상을 갖지 않는다(Q42).
 * @typedef {Object} MediaRef
 * @property {'youtube'|'file'|'url'} kind
 * @property {string} src
 * @property {number} [startSec]
 * @property {number} [endSec]
 * @property {{anchors:{atSec:number,row:number,index:number}[],bpm?:number,countsPerBar?:number}} [countMap]
 */
