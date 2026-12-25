// src/domain/strings.js — 라벨 문자열 표 (순수 데이터, import 0개)
//
// 신설 파일이다(2026-11-02, RM-10). **명령이 아닌** 화면 글자 — 팝업 줄 · 목록의 지우기 단추 · 툴팁 · 플레이스홀더 ·
// 그 글자를 인용하는 안내 문장 — 의 주인이 이 표 하나다. ui · input 이 모두 읽을 수 있게 안쪽(domain)에 둔다
// (ui 안에 두면 input 이 못 읽는다 — 둘은 서로 import 하지 않는다).
//
// ⚠ **명령의 글자는 여기 없다.** 단추 글자 · 라벨 · 툴팁 몸말의 주인은 `domain/commands.js` 의 COMMANDS 다(RM-09).
//   같은 글자를 두 표에 적지 않는다 — 안내 문장이 명령 이름을 인용해야 하면 `{save}` 같은 구멍을 두고 부르는 쪽이
//   `commandById('saveProject').button` 을 채운다.
// ⚠ 값에 든 `{이름}` 은 구멍이다 — `fill(key, { 이름: 값 })` 이 채운다. 구멍 밖의 글자는 그대로 화면에 뜬다.
// ⚠ 마크업에 글자를 남긴 정적 단추는 `data-label="<키>"`(글자) · `data-title="<키>"`(툴팁) 를 달아 이 표를 가리킨다.
//   부팅 때 채우지 않는다 — 스크립트가 늦거나 깨져도 빈 단추가 뜨지 않게. 둘이 같은지는 시험이 본다
//   (tests/unit/strings.test.mjs 「마크업의 data-label 버튼」). 글자를 바꾸면 **표와 마크업을 함께** 고친다.
// ⚠ 키는 갈래.대상(.title) 꼴이다. 키를 바꾸면 부르는 자리를 모두 고친다 — 없는 키는 `str` 이 던진다(조용히
//   `undefined` 를 그리지 않는다, 원칙 D-14). src 가 부르는 키가 모두 표에 있는지도 시험이 센다.
// ⚠ 낱말의 뜻은 docs/GLOSSARY.md 가 정한다 — 되돌릴 수 있으면 「지우기」, 없으면 「삭제」.

// 자주 인용되는 단추 글자 — 안내 문장이 같은 글자를 두 번 적지 않게 여기서 한 번만.
const VIDEO_IN = '[ 시작점 지금 여기';      // 「[ In 지금 여기」였다(~2026-11-02) — 용어집: 찍는 단추는 긴 말, 시각 표시는 In · Out
const VIDEO_OUT = '끝점 ] 지금 여기';
const FAVORITE_QUICK = '즐겨찾기 (빠른 배치에 표시)';

/**
 * 명령이 아닌 화면 글자 전부. 키 → 글자.
 * @type {Readonly<Record<string, string>>}
 */
export const LABELS = Object.freeze({
  // ── 안무표 블록 팝업 (ui/placementActionPopup) ───────────────────────────
  'block.untitled': '이름 없는 블록',
  // 아래 단추 글자는 그림 글자 없이 적는다 — 그림은 부르는 자리가 iconLabel 로 붙인다(RM-18, 개발 원칙 U-19)
  'block.pick': '동작 정하기',
  'block.select': '선택하기',
  'block.deselect': '선택 풀기',
  'block.remove': '지우기',
  // 블록 양쪽 가장자리 손잡이의 툴팁(ui/placementView, RM-12). 왼쪽은 「위치 이동」이었다(~2026-11-03) — 옮기기는 이제 몸통 끌기다.
  'block.trimStart.title': '시작점 조절',
  'block.resize.title': '길이 조절',

  // ── 루틴 블록 팝업 (ui/routineActionPopup) ────────────────────────────────
  'routineBlock.edit': '편집',
  'routineBlock.remove': '지우기',            // 「× 삭제」였다(~2026-11-02) — 되돌리기로 돌아오니 지우기다. 안무표 블록 팝업과 같은 말

  // ── 영상 구간 — ④ 구간 잡고 잘라내기 (index.html data-label · ui/videoPanel) ──
  'video.in': VIDEO_IN,
  'video.in.title': '지금 영상 시각을 구간의 시작점으로 찍습니다',
  'video.out': VIDEO_OUT,
  'video.out.title': '지금 영상 시각을 구간의 끝점으로 찍습니다',
  'video.inout.empty': `영상을 보다가 구간의 시작에서 \`${VIDEO_IN}\`, 끝에서 \`${VIDEO_OUT}\` 를 누르세요. 재생 중이든 멈춘 채든 지금 시각이 찍힙니다.`,
  'video.inout.range': 'In {in} · Out {out} · 길이 {len}초',
  'video.inout.looping': ' · 구간 반복 중',
  'video.inout.needOut': 'In {in} — 이제 구간의 끝점을 찍으세요.',
  'video.inout.needIn': 'Out {out} — 이제 구간의 시작점을 찍으세요.',

  // ── `?` 정리함 — ③ 받아 적기 안의 이름 없는 블록 목록 (ui/videoPanel 의 입구 · ui/pendingTray, RM-24) ──
  'tray.open': '이름 붙일 것 {n}개',
  'tray.open.title': '받아 적은 이름 없는 블록(?)만 모아 차례로 이름을 붙이는 목록을 엽니다. 줄을 고르면 영상이 그 대목을 되풀이합니다',
  'tray.title': '이름 붙일 것 {n}개',
  'tray.close': '닫기',
  'tray.close.title': '목록을 닫고 열기 전의 마디 반복으로 되돌립니다. 마이크도 끕니다',
  'tray.basis': '지금 영상 기준 — 다른 영상으로 받아 적은 ? 는 엉뚱한 대목이 나올 수 있습니다',
  'tray.noTempo': '박자가 없어 재생 못 함',
  'tray.count': '{n}카운트',
  'tray.same': '↑ 와 같음',
  'tray.same.title': '{place} 와 같은 모양(길이 · 마디 안 시작 칸)이라 하나에 붙이면 함께 붙습니다',
  'tray.name': '이름 적기',
  'tray.name.title': '이 블록의 이름',
  'tray.category': '새 이름이면 이 갈래로 동작 목록에 넣습니다',
  'tray.hint': 'Enter · Tab 으로 붙이면 다음 ? 로 넘어갑니다. 🎤 로 말해도 고른 줄에 붙습니다.',
  'tray.empty': '이름 없는 블록이 없습니다 — 받아 적기로 ? 를 쌓으면 여기에 모입니다.',
  'tray.done': '이름 없는 블록을 다 채웠습니다.',

  // ── 파일 메뉴 — 어디에 담기는가 한 줄 (ui/fileMenu). {save} 는 saveProject 명령의 단추 글자 ──
  'file.untitled': '제목 없는 안무',
  'file.note.conflict': '⚠ 담기를 멈췄습니다 — `{what}` 이 다른 탭이나 기기에서 바뀌었습니다. 덮어쓰지 않았습니다. '
    + '저쪽 것을 쓰려면 새로고침하고, 지금 화면의 것을 지키려면 이름을 바꿔 `{save}` 를 누르세요.',
  'file.note.newer': '⚠ 담기를 멈췄습니다 — `{what}` 가 더 새 판의 앱에서 담긴 것이라 열지 못했습니다. '
    + '페이지를 새로고침하면 최신 앱으로 열립니다. 그 파일은 건드리지 않았습니다.',
  'file.note.failed': '⚠ 이 브라우저에 담지 못하고 있습니다 — 저장 공간이 찼거나 저장소가 막혔습니다. '
    + '새로고침하면 지금 화면의 것이 사라질 수 있으니 `{save}` 로 파일을 받아 두세요.',
  'file.note.browser': '이 브라우저에만 담기고 있습니다 — 보관 폴더에 쌓으려면 로컬 서버로 열고, 파일로 받으려면 아래 `{save}`.',
  'file.note.bound': '보관 폴더의 `{bound}.json` 에 자동으로 담기고 있습니다. 덮어쓰기 전 판은 왼쪽 `파일` 서랍의 `지난 판` 에서 되살립니다.',
  'file.note.unbound': '아직 임시 칸(`_작업중`)에 담기고 있습니다 — `{save}` 를 한 번 누르면 그 이름의 파일로 옮겨 갑니다.',

  // ── 파일 서랍의 최근 목록 셋 (ui/savedListsView) — 휴지통 · 목록에서 없애는 것이라 「삭제」다 ──
  'saved.delete': '삭제',
  'saved.delete.projectHint': '목록에서 지웁니다. 서버로 열었다면 보관 폴더의 파일도 함께 지워집니다 — 되돌릴 수 없습니다.',

  // ── 동작 목록 (ui/paletteView) ───────────────────────────────────────────
  'move.menu.rename': '이름 변경',
  'move.menu.category': '카테고리: {label}',
  'move.menu.delete': '지우기',               // 「삭제」였다(~2026-11-02) — 토스트의 되돌리기로 돌아온다
  'move.rename.title': '동작 이름 변경',
  'move.categoryKey.title': '카테고리 키 변경',
  'move.card.drag': '{name} 드래그',
  'move.card.menuHint': '더블클릭, 우클릭 또는 길게 눌러 메뉴 열기',
  'move.card.delete.title': '지우기',

  // ── 카테고리 관리 (ui/categoryView) ──────────────────────────────────────
  'category.color.title': '색상 변경',
  'category.name.placeholder': '카테고리 이름',
  'category.delete.title': '카테고리 지우기',  // 「카테고리 삭제」였다(~2026-11-02)

  // ── 루틴 목록 (ui/routineListView) ───────────────────────────────────────
  'routine.swatch.title': '색 {n}',
  'routine.color.title': '루틴 색 바꾸기',
  'routine.name.title': '루틴 이름',
  'routine.favorite.title': '즐겨찾기',
  'routine.edit.title': '루틴 편집',
  'routine.delete.title': '루틴 지우기',       // 「루틴 삭제」였다(~2026-11-02)

  // ── 링크 줄의 커스텀 링크 (ui/linksBarView) ───────────────────────────────
  'link.open.title': '새 창에서 열기',
  'link.label.placeholder': '레이블',
  'link.url.placeholder': 'URL 입력...',
  'link.delete.title': '지우기',              // 「삭제」였다(~2026-11-02)

  // ── 말로 채우기의 결과 문장 꼬리 (ui/composeView) ─────────────────────────
  'compose.undoHint': '되돌리기(Ctrl/Cmd+Z)로 되돌릴 수 있습니다.',   // 「Undo 로 …」였다(~2026-11-02). undo 글쇠는 고정이라 적어도 거짓이 되지 않는다

  // ── 판본 (ui/projectPanel · usecases/versionCommands, RM-29) — 되돌리기를 타지 않으니 없애는 말은 「삭제」다 ──
  'version.head': '판본',
  'version.snapshot': '판본 뜨기',
  'version.snapshot.title': '지금 안무표를 이름 붙인 판본(A안 · 공연본)으로 한 장 떠 둡니다. 영상과 링크는 판본마다 갈리지 않고 함께 씁니다',
  'version.empty': '아직 판본이 없습니다. 지금 안무표를 판본으로 떠 두면 이것저것 바꿔 본 뒤에도 그 판으로 돌아갑니다.',
  'version.defaultName': '판본 {n}',
  'version.made': '「{label}」 판본을 떠 두었습니다.',
  'version.opened': '「{label}」 판본을 열었습니다.',
  'version.deleted': '「{label}」 판본을 삭제했습니다.',
  'version.open': '이 판 열기',
  'version.open.title': '이 판의 안무표를 지금 안무표로 엽니다. 되돌리기는 이 판에서 다시 시작합니다',
  'version.open.unkept.title': '지금 안무표는 어느 판본에도 떠 두지 않았습니다 — 열면 지금 것이 사라지고 되돌리기로도 돌아오지 않습니다. 남기려면 먼저 판본을 뜨세요. 한 번 더 누르면 엽니다',
  'version.base': '지금 이 판에서',
  'version.base.title': '지금 안무표가 이 판에서 갈라져 나왔습니다. 새로 뜨는 판본의 부모가 됩니다',
  'version.counts': '{bars}마디 · 블록 {blocks}',
  'version.parent': '← {label}',
  'version.parent.gone': '← 삭제한 판본',
  'version.edit.title': '판본의 이름 · 메모를 고칩니다',
  'version.field.name': '이름',
  'version.field.note': '메모',
  'version.name.placeholder': 'A안 · 공연본',
  'version.note.placeholder': '한 줄 — 끝 8마디를 바꿈',
  'version.delete': '판본 삭제',
  'version.delete.title': '이 판본을 삭제합니다 — 되돌릴 수 없습니다. 이 판에서 갈라진 판본과 이 판을 가리키는 기록은 그대로 남습니다',

  // ── 연습 기록 (ui/practiceLogView · ui/projectPanel, RM-29) ────────────────
  'log.head': '연습 기록',
  'log.add': '기록 더하기',
  'log.add.title': '오늘 한 연습을 한 줄 적습니다. 연습기에 마디 반복 구간이 걸려 있으면 그 구간과 배속이 채워집니다',
  'log.empty': '아직 연습 기록이 없습니다. 연습한 날마다 구간 · 속도 · 몇 번 깨끗했는지를 한 줄씩 적으면 나아진 것이 보입니다.',
  'log.take': '이 테이크 기록',
  'log.take.title': '이 영상과 찍은 날을 채운 연습 기록을 엽니다',
  'log.noDate': '날짜 없음',
  'log.edit.title': '이 기록을 고칩니다',
  'log.field.date': '날짜',
  'log.field.version': '판본',
  'log.field.clip': '영상',
  'log.field.scope': '구간',
  'log.field.speed': '속도',
  'log.field.runs': '깨끗/시도',
  'log.field.rating': '별점',
  'log.field.trouble': '걸린 자리',
  'log.field.note': '메모',
  'log.none': '—',
  'log.versionGone': '삭제한 판본',
  'log.scope.placeholder': '8x3 ~ 8x4',
  'log.scope.bad': '구간을 읽지 못했습니다 — 8x3 · 8x3 ~ 8x4 · 8x3의 3카운트 꼴로 적어 주세요.',
  'log.bpm.placeholder': 'BPM',
  'log.trouble.placeholder': '8x3에서 늦음',
  'log.note.placeholder': '한 줄 — 거울 앞 · 무릎이 아픔',
  'log.save': '기록 적기',
  'log.cancel': '닫기',
  'log.delete': '기록 삭제',
  'log.delete.title': '이 기록을 삭제합니다 — 되돌릴 수 없습니다',

  // ── 파트(섹션) — 마디 이름 칸의 띠 · 마디 메뉴 · 파트 팝업 (ui/partView · ui/rowActionPopup · app/render, RM-23) ──
  // ── 프레이즈 팝업의 1바 줄 (ui/phrasingView, 2026-12-22, RM-85) ──
  'phrasing.halfBars': '1바(4카운트)마다 줄 긋기',
  'phrasing.halfBars.title': '마디(8카운트)마다 가운데 — 4카운트와 5카운트 사이 — 에 가는 줄을 그어 한 바씩 끊어 외우게 합니다. 칸 수가 홀수인 안무표에는 긋지 않습니다',

  'part.menu.new': '파트로 묶기…',
  'part.menu.edit': '파트 고치기…',
  'part.new.title': '새 파트 — {from}마디부터',
  'part.pick.range': '{from}~{to}마디 — 다른 마디 이름을 누르면 끝이 바뀝니다',
  'part.edit.title': '{name} 파트 — {from}~{to}마디',
  'part.name.label': '이름',
  'part.name.placeholder': 'A파트 · 인트로 · 브레이크',
  'part.end.label': '끝 마디',
  'part.color.label': '색',
  'part.create': '파트로 묶기',
  'part.apply': '이름 · 끝 · 색 바꾸기',
  'part.fold': '접기',
  'part.unfold': '펴기',
  'part.repeat': '한 번 더',
  'part.moveUp': '파트를 위로',
  'part.moveDown': '파트를 아래로',
  'part.remove': '파트 지우기',
  'part.removed': '파트를 지웠습니다 — 마디와 블록은 그대로입니다.',
  'part.emptySummary': '빈 파트',
  'part.label.title': '{name} 파트 ({from}~{to}마디) — 누르면 접고, 우클릭 · 길게 누르면 고칩니다',
  'part.label.titleFolded': '{name} 파트가 접혀 있습니다({from}~{to}마디) — 누르면 폅니다',

  // ── 엄지 바 · 영상 띠 조작 줄 (ui/thumbBar) ──────────────────────────────
  // `.short` 는 칸이 좁아 글자가 넘칠 때 접는 짧은 꼴이다(RM-63) — 접히면 전체 글자가 aria-label 로 남는다.
  'thumb.rewind': '처음으로', // 좁으면 아이콘(skip-back)만 남는다(RM-63 · RM-18)
  'thumb.rewind.title': '영상을 맨 처음으로 되감고 바로 재생한다',

  // ── 자세 분석 — 가동 범위 표 · 짝 파일 · 테이크 견주기 (RM-30 · ui/poseView · ui/projectPanel) ─────────
  'pose.rom': '가동 범위',
  'pose.rom.scope.title': '어느 구간의 가동 범위를 볼지 고릅니다. 마디는 이 영상의 박자로 나눕니다',
  'pose.rom.all': '분석 구간 전체',
  'pose.rom.marker': '마커 {label}',
  'pose.rom.bar': '마디 {bar}',
  'pose.rom.col.joint': '관절',
  'pose.rom.col.range': '가동 범위',
  'pose.rom.col.minmax': '최소~최대',
  'pose.rom.col.coverage': '본 비율',
  'pose.rom.untrusted': '이 관절은 구간의 {pct}% 만 봤습니다 — 이 값은 믿지 마세요',
  'pose.rom.tempo': '마디는 박자 {bpm} BPM 으로 나눴습니다 — 박자를 고치면 다시 나눕니다',
  'pose.rom.noTempo': '박자를 정하면 마디별로도 볼 수 있습니다',
  'pose.stored.saving': '짝 파일에 남기는 중…',
  'pose.stored.saved': '이 영상 곁 짝 파일에 남겼습니다 — 다음에 열면 다시 분석하지 않습니다',
  'pose.stored.restored': '지난번 분석을 짝 파일에서 되살렸습니다 — 다시 분석하지 않았습니다',
  'pose.stored.failed': '짝 파일에 남기지 못했습니다 — 결과는 이 화면에만 있습니다',
  'pose.compare': '견줄 테이크',
  'pose.compare.title': '자세 분석을 남겨 둔 다른 테이크와 관절마다 가동 범위를 견줍니다',
  'pose.compare.none': '견주지 않음',
  'pose.compare.empty': '견줄 테이크가 없습니다 — 다른 테이크도 자세 분석을 해 두면 여기서 고를 수 있습니다',
  'pose.compare.loading': '그 테이크의 짝 파일을 읽는 중…',
  'pose.compare.missing': '그 테이크의 짝 파일을 읽지 못했습니다 — 그 테이크를 열어 다시 분석하세요',
  'pose.compare.needSelf': '지금 테이크를 먼저 자세 분석하세요 — 그래야 견줄 수 있습니다',
  'pose.compare.spaceMismatch': '두 테이크의 좌표계가 달라 견주지 않습니다 — 같은 모델로 다시 분석하세요',
  'pose.compare.modelMismatch': '두 테이크를 다른 모델로 재서 견주지 않습니다 — 모델이 다르면 같은 자세도 몇 도씩 다르게 나옵니다',
  'pose.compare.aspectMismatch': '두 영상의 화면 비율이 달라 견주지 않습니다(가로 영상과 세로 영상) — 같은 비율로 찍은 테이크끼리 견주세요',
  'pose.compare.head': '{before} → {after}',
  'pose.compare.noMarkers': '이름이 같은 마커가 없어 구간 전체만 견줬습니다 — 두 테이크에 같은 이름의 마커를 찍으면 동작마다 견줍니다',
  'pose.compare.col.before': '전',
  'pose.compare.col.after': '후',
  'pose.compare.col.delta': '차이',
  'pose.clip.chip': '자세 분석',
  'pose.clip.chip.title': '이 영상의 자세 분석을 짝 파일로 남겨 두었습니다 — 열면 다시 분석하지 않습니다',
  'pose.clip.compare': '견주기',
  'pose.clip.compare.title': '지금 보는 테이크와 이 테이크의 가동 범위를 관절마다 견줍니다',

  // ── 파일 열기 — 판 번호로 거른 것 (usecases/projectCommands.readProjectData, RM-77) ──
  // 「무엇이 왜 안 되고 무엇을 하면 되는지」를 한 문장에 — 더 새 판 문구(FUTURE_FILE_MESSAGE)와 같은 꼴이다.
  'file.notChoreo': '이 파일은 안무 파일이 아닙니다 — 판 번호(version)가 없어 열지 않았습니다. 이 앱에서 저장한 프로젝트 파일을 여세요.',
  'file.unknownVersion': '이 파일은 알 수 없는 판 번호(version)를 달고 있어 열지 않았습니다 — 어느 판의 규칙으로 읽을지 몰라 열면 내용이 틀어질 수 있습니다.',

  // ── ⚙ 설정 — 여는 단추 (ui/settingsView) ──
  'settings.open': '설정',
  'settings.open.title': '영상 보관 폴더 등 이 브라우저의 설정',
  'settings.search.placeholder': '설정 검색 — 폴더 · 모델 · API 키 …',
  'settings.close': '닫기',

  // ── ⚙ 설정 — 옆단의 갈래 (ui/settingsView). 갈래 목록의 주인은 settingsView 의 CATEGORIES, 글자는 여기 ──
  'settings.cat.all': '전체',
  'settings.cat.env': '이 환경',
  'settings.cat.env.hint': '이 브라우저 · 서버에서 무엇이 되나',
  'settings.cat.storage': '보관 자리',
  'settings.cat.storage.hint': '파일이 어디에 쌓이는가',
  'settings.cat.models': '모델',
  'settings.cat.models.hint': '자세 분석과 말로 채우기가 쓰는 모델',
  'settings.cat.keys': '단축키',
  'settings.cat.keys.hint': '손을 자판에 두고 쓰는 글쇠',
  'settings.cat.flow': '작업 차례',
  'settings.cat.flow.hint': '어떤 버튼 다음에 어떤 버튼을 눌렀나',
  'settings.cat.theme': '테마',
  'settings.cat.theme.hint': '화면 전체의 분위기(색)',
  'settings.cat.language': '언어',
  'settings.cat.language.hint': '화면 글자를 어느 말로 보이나',

  // ── ⚙ 설정 — 언어 절 (ui/settingsView, RM-78). 언어 이름(한국어 · English)은 domain/language 가 그 말 그대로 ──
  'language.head': '언어',
  'language.helper': '화면의 글자를 어느 말로 보일지 고릅니다. 안무표 · 동작 이름 같은 내 데이터는 옮기지 않습니다. 이 브라우저에만 남고 안무표 파일에는 들어가지 않습니다.',
  'language.partial': '영어 화면은 아직 일부입니다 — 옮기지 못한 글자는 한국어로 보입니다.',
  'language.pending': '새로고침하면 {lang} 화면으로 바뀝니다.',
  'language.reload': '새로고침해서 바꾸기',

  // ── 묶음 끌기 — 미리보기 첫 조각의 글자 (domain/selection.bundleDragPlan, RM-14 · RM-48 → RM-82 에서 표로) ──
  'selection.together': '{n}개 함께',

  // ── 영상 패널 — 상태 줄 · 박자 · 보정점 · 영상 목록 · 할 일 · 마커 · 잘라내기 (ui/videoPanel, RM-84 에서 표로). `.html` 으로 끝나는 키는 이 표가 쓴 꼬리표(<b>)를 그대로 innerHTML 에 넣는다 ──
  'video.error.not_found': '영상을 찾을 수 없습니다. `① 영상 고르기` 의 주소를 확인하세요.',
  'video.error.not_embeddable': '이 영상은 외부 재생이 막혀 있습니다. 주소 칸 옆 `새 창에서 열기` 단추로 유튜브에서 여세요.',
  'video.error.network': '유튜브 재생 스크립트를 불러오지 못했습니다. 광고 차단기·사내망·오프라인 상태를 확인하세요.',
  'video.error.unsupported': '지원하지 않는 영상 주소입니다.',
  'video.error.unknown': '영상을 재생할 수 없습니다.',
  'video.status.clock': '영상 없이 박자만으로 돕니다 — 아래 `재생` 으로 재생 헤드와 카운트 소리를 안무표 위에서 돌립니다. 영상을 고르면 그 영상으로 바뀝니다.',
  'video.status.noSource': '`① 영상 고르기` 의 `YouTube URL 입력...` 칸에 주소를 넣거나 `영상 파일 열기` 로 내 컴퓨터의 영상을 고르면 여기에 뜹니다.',
  'video.status.repick': '이 안무표는 영상 파일 `{name}` 을 쓰던 것입니다. 브라우저는 파일 위치를 기억하지 못하므로 `영상 파일 열기` 로 같은 파일을 다시 골라 주세요.',
  'video.status.lib': '보관 폴더의 `{path}` 을 쓰던 안무표입니다. `보관 폴더에서 불러오기` 를 누르면 다시 읽어 옵니다(브라우저가 폴더 사용 허가를 물으면 허용하세요).',
  'video.status.libMissing': '보관 폴더에 `{path}` 이 없습니다. 파일을 옮겼거나 다른 컴퓨터라면 `영상 파일 열기` 로 다시 고르세요(고르면 다시 보관됩니다).',
  'video.status.badUrl': '유튜브 주소로 알아보지 못했습니다. `① 영상 고르기` 의 주소를 확인하세요.',
  'video.status.loading': '영상을 불러오는 중…',
  'video.cell': '{row}의 {n}카운트',
  'video.cell.span': '{row}의 {from}~{to}카운트',
  'video.cell.across': '{row}의 {from}카운트 ~ {row2}의 {to}카운트',
  'video.file.other': '다른 파일 열기',
  'video.tap': '탭',
  'video.tap.count': '탭 ({n})',
  'video.tap.result': '탭 {n}번 → {bpm} BPM',
  'video.tap.spread': '흔들림 ±{pct}%',
  'video.tap.own': '이대로면 표 끝에서 ±{n}카운트',
  'video.tap.gapOk': '지금 값({bpm})과 표 끝에서 {n}카운트 차이 — 바꿀 것 없습니다',
  'video.tap.gap': '지금 값({bpm})과 표 끝에서 {n}카운트 차이',
  'video.tap.preferPoints': '두 점 맞추기(위)가 훨씬 정확합니다 — 멀리 떨어진 두 지점일수록 좋습니다',
  'video.tempo.summary': 'BPM {bpm} · 1카운트 = {beats}박 · 기준 {cell} = {clock}',
  'video.tempo.unset': 'BPM 미설정 — 아직 재생 위치를 안무표에 표시할 수 없습니다.',
  'video.points.listed': '보정점 {n}개: {list}',
  'video.nameSel': '고른 블록에 이름 붙이기',
  'video.nameSel.many': '고른 블록 {n}개에 이름 붙이기',
  'video.nameSel.prompt': '이 블록의 이름',
  'video.mic.on': '마이크 켜기',
  'video.mic.off': '마이크 끄기',
  'video.keep.device': '이 기기에만',
  'video.keep.server': '서버에 보관됨',
  'video.keep.folder': '보관 폴더에 있음',
  'video.clip.active': '지금 보고 있는 영상',
  'video.clip.switch': '이 영상으로 갈아타기',
  'video.clip.youtube': '유튜브',
  'video.clip.noSource': '소스 없음',
  'video.clip.coverage': '{range} · 마커 {n}개',
  'video.clip.noMarkers': '마커 없음',
  'video.clip.name': '이 영상의 이름',
  'video.clip.remove': '목록에서 빼기',
  'video.clip.remove.title': '이 영상을 목록에서 빼기(찍어 둔 박자·마커도 함께 사라집니다)',
  'video.todo.placeholder': '여기서 할 일을 적어 둡니다 — Enter',
  'video.todo.add': '추가',
  'video.todo.count': '할 일 {open}개 남음 · 모두 {all}개',
  'video.todo.head': '할 일 — 지금 멈추지 않고 적어 두었다가 나중에 처리합니다',
  'video.todo.done': '했다고 표시',
  'video.todo.undone': '아직 안 한 것으로',
  'video.todo.remove': '이 할 일 지우기',
  'video.todo.remove.title': '이 할 일을 지웁니다',
  'video.trim': '잘라서 새 클립으로',
  'video.trim.busy': '잘라내는 중…',
  'video.marker.target': '선택: {range} ({names}) ← In~Out 을 여기에 맵핑합니다.',
  'video.marker.targetRow': '블록을 선택하지 않았습니다 — `이 마디에 맵핑` 은 왼쪽 `마디` 칸의 {range} 전체에 맵핑합니다.',
  'video.marker.play': '이 구간 재생',
  'video.marker.play.title': '이 구간을 In/Out 으로 삼고 그 시작에서 재생합니다',
  'video.marker.tempo': '박자에 반영',
  'video.marker.tempo.title': '이 마커의 양 끝을 보정점으로 넣어 세로선이 이 구간에서 딱 맞게 합니다',
  'video.marker.tempo.titleNoBpm': 'BPM 이 아직 없으므로 이 마커의 양 끝을 두 지점으로 삼아 BPM 과 시작 지점을 정합니다',
  'video.marker.remove': '이 마커 지우기',
  'video.marker.remove.title': '이 마커를 지웁니다',
  'video.expand': '펼치기',
  'video.collapse': '접기',
  'video.float': '크게',
  'video.float.back': '제자리로',
  'video.slot.pip.html': '영상은 <b>PiP 창</b>으로 빼 두었습니다 — <b>PiP 끄기</b> 로 되돌립니다',
  'video.slot.stage.html': '영상은 <b>안무표 바로 위</b>에 크게 떠 있습니다 — 위 <b>채우기</b> 줄의 <b>영상으로 채우기</b> 로 접습니다',
  'video.slot.float.html': '영상은 큰 창으로 띄워 두었습니다 — 창의 <b>제자리로</b> 로 되돌립니다',
  'video.pip': 'PiP',
  'video.pip.off': 'PiP 끄기',
  'video.excerpt': '고른 대목 잘라 내보내기',
  'video.excerpt.lead': '앞 {n}카운트 여유 포함',
  'video.excerpt.clippedStart': '앞부분이 영상 0초보다 앞이라 잘렸습니다',
  'video.excerpt.clippedEnd': '뒷부분이 영상 끝을 넘어 잘렸습니다',
  'video.excerpt.ready': '「{label}」 → {from} ~ {to} ({sec}초{notes}). 새 클립은 영상 목록에 더해지고 지금 영상은 그대로입니다.',
  'video.capture.capped': '안무표를 {rows}마디까지 늘렸습니다 — 더 늘리지 않습니다. 박자가 실제와 맞는지 `② 박자 맞추기` 에서 확인하세요.',
  'video.capture.grown': '영상 길이에 맞춰 안무표를 {rows}마디로 늘렸습니다.',
  'video.shift.blockedEarlier': '더 당길 수 없습니다 — 인트로 마디 앞으로 나가는 블록이 있습니다.',
  'video.shift.blockedLater': '더 밀 수 없습니다 — 표 끝을 넘는 블록이 있습니다. 안무표 크기를 늘린 뒤 다시 누르세요.',
  'video.shift.earlier': '표 전체를 한 카운트 앞으로 당겼습니다.',
  'video.shift.later': '표 전체를 한 카운트 뒤로 밀었습니다.',

  // ── ⚙ 설정 창 — 절 제목 · 안내 · 단추 · 상태 줄 (ui/settingsView, RM-84 에서 표로). `.html` 으로 끝나는 키는 표가 쓴 <b> · <code> 를 그대로 innerHTML 에 넣는다. `.keywords` 는 설정 검색이 읽는 낱말(영어 표는 한국어 낱말을 뒤에 그대로 둬 두 말로 다 찾힌다) ──
  'settings.nav.aria': '설정 갈래',
  'settings.env.keywords': '이 환경 지원 브라우저 사파리 크롬 파이어폭스 폰 서버 ffmpeg gpu 음성 폴더 안 되는 것 알림 support',
  'settings.env.head': '이 환경',
  'settings.env.helper.html': '지금 이 브라우저 · 이 서버에서 <b>무엇이 되고 무엇이 안 되는지</b>입니다. 안 되는 것은 고장이 아니라 이 환경에 그 조건이 없는 것이고, 까닭을 함께 적습니다. 서버가 없어 숨은 설정 절(프로젝트 보관 폴더 · 자세 분석 모델 · 말로 채우기)도 여기서 까닭이 읽힙니다. 전체 표는 <code>문서</code> 의 <code>지원 범위</code> 에 있습니다.',
  'settings.env.notify.on': '안 되는 것 알림: 켬',
  'settings.env.notify.note': '켤 때 안 되는 것이 있으면 토스트로 한 번 알립니다 — 환경(브라우저 · 서버)이 바뀐 때만 다시 뜹니다.',
  'settings.storage.keywords': '영상 클립 video clip 경로 path 폴더 디렉터리 저장 업로드 보관',
  'settings.storage.head': '영상 보관 폴더',
  'settings.storage.helper.html': '영상 패널의 <code>영상 파일 열기</code> 로 고른 영상을 이 폴더 아래에 복사해 둡니다. 그러면 저장한 안무표를 다시 열 때 같은 파일을 다시 고르지 않아도 됩니다. 폴더는 이 브라우저에만 기억되고, 어디로도 올라가지 않습니다.',
  'settings.storage.folder': '폴더',
  'settings.storage.unset': '미지정',
  'settings.storage.pick': '폴더 지정',
  'settings.storage.forget': '해제',
  'settings.storage.root': '보관 위치',
  'settings.openAdmin': '서버 설정 열기',
  'settings.storage.subdir': '하위 폴더',
  'settings.storage.subdir.tail': '/ 프로젝트 이름 / 파일 이름',
  'settings.projects.keywords': '프로젝트 안무표 json 저장 최근 목록 폴더 경로 백업 보관',
  'settings.projects.head': '프로젝트 보관 폴더',
  'settings.projects.helper.html': '<code>{save}</code> 를 누르면 안무표가 이 폴더에도 쌓이고, <b>최근 프로젝트 목록이 이 폴더를 읽습니다</b>. 다운로드 폴더로도 그대로 떨어지므로 남에게 보내거나 백업하는 길은 바뀌지 않습니다. 영상과 같은 루트 아래 <b>다른 폴더</b>라 한 자리만 백업하면 둘 다 들어갑니다.',
  'settings.projects.subdir.tail': '/ 프로젝트 이름.json',
  'settings.models.keywords': '자세 관절 포즈 pose mediapipe 모델 다운로드 내려받기 GPU 분석 크기 lite full heavy',
  'settings.models.head': '자세 분석 모델',
  'settings.models.helper.html': '영상에서 관절 위치를 찾아 주는 파일입니다. 계산은 <b>이 브라우저가</b> 하고 서버는 파일을 받아 두고 내주기만 합니다 — 영상은 이 컴퓨터 밖으로 나가지 않습니다. 한 번 받아 두면 그 뒤로는 인터넷 없이 됩니다. 받지 않아도 나머지 기능은 전부 그대로입니다.',
  'settings.models.dir': '저장 위치',
  'settings.models.dir.placeholder': '/절대/경로',
  'settings.models.browse.title': '폴더 고르기 창을 띄웁니다',
  'settings.models.apply': '적용',
  'settings.models.size': '모델 크기',
  'settings.models.size.lite': '가벼움 (lite)',
  'settings.models.size.full': '보통 (full)',
  'settings.models.size.heavy': '정확함 (heavy)',
  'settings.models.checking': '확인 중…',
  'settings.models.download': '내려받기',
  'settings.llm.keywords': '말로 채우기 LLM AI 프롬프트 claude anthropic openai gpt codex ollama lm studio 모델 API 키 key token 주소 baseurl',
  'settings.llm.head': '말로 채우기 — LLM',
  'settings.llm.helper.html': '<code>말로 채우기</code> 가 쓰는 모델입니다. 호출은 로컬 서버가 대신 하고, API 키는 서버의 설정 파일에만 남습니다 — 저장소 밖, 안무·영상 폴더와도 다른 자리입니다. 브라우저로 오지 않습니다.',
  'settings.llm.provider': '제공자',
  'settings.llm.provider.local': '로컬 LLM (Ollama · LM Studio · llama.cpp)',
  'settings.llm.model': '모델',
  'settings.llm.models.title': '지금 주소·키로 모델 목록을 받아 옵니다',
  'settings.llm.models': '목록 받기',
  'settings.llm.pick': '서버의 모델',
  'settings.llm.base': '주소',
  'settings.llm.key': 'API 키',
  'settings.llm.key.placeholder': '입력한 것만 서버에 저장됩니다',
  'settings.llm.key.none': '키 없음',
  'settings.llm.save': '저장',
  'settings.llm.clearKey': '키 지우기',
  'settings.keys.keywords': '단축키 글쇠 키보드 hotkey shortcut key 스페이스 space 받아 적기 건너뛰기 재생 일시정지',
  'settings.keys.head': '단축키',
  'settings.keys.helper.html': '영상을 보면서 손을 자판에 두고 쓰는 글쇠입니다. 바꾸려면 <code>바꾸기</code> 를 누르고 원하는 글쇠를 누르세요. <b>글자를 치는 중에는 듣지 않습니다</b> — 동작 이름을 입력하는 동안 안무표가 바뀌는 일은 없습니다. 이 설정은 이 브라우저에만 남고 안무표 파일에는 들어가지 않습니다.',
  'settings.keys.reset': '기본값으로',
  'settings.theme.keywords': '테마 모양 색 디자인 네온 neon theme 다크 어둡게 빛',
  'settings.theme.head': '테마',
  'settings.theme.helper.html': '화면의 색과 빛을 고릅니다. <b>안무 블록의 색은 바뀌지 않습니다</b> — 그 색은 카테고리의 뜻이라 테마가 아닙니다. 이 브라우저에만 남고 안무표 파일에는 들어가지 않습니다.',
  'settings.language.keywords': '언어 language 영어 English 한국어 Korean 글자 번역',
  'settings.flow.keywords': '작업 차례 workflow 순서 기록 버릇 통계 다음 적응형',
  'settings.flow.head': '작업 차례',
  'settings.flow.helper.html': '어떤 버튼 다음에 어떤 버튼을 눌렀는지 세어 둔 것입니다. <b>이 기록으로 화면이 바뀌지는 않습니다</b> — 영상 아래 단계 줄에 <code>다음</code> 표식 하나를 어디에 붙일지만 정하고, 같은 길을 다섯 번 넘게 갔으며 그것이 절반을 넘을 때만 붙습니다. 이 브라우저에만 남고 안무표 파일에는 들어가지 않습니다.',
  'settings.flow.clear': '기록 지우기',
  'settings.coach.keywords': '안내 코치마크 처음 한 번 다시 보기 말풍선 튜토리얼 시작 도움말 hint 설명',
  'settings.coach.head': '처음 한 번 안내',
  'settings.coach.helper.html': '처음 켰을 때 <b>채우기 줄 → 동작 목록 → 영상</b> 차례로 뜨는 말풍선 세 장입니다. 한 번 끝까지 보거나 건너뛰면 다시 뜨지 않습니다 — 기본값은 「처음 한 번만」입니다. 이 브라우저에만 남고 안무표 파일에는 들어가지 않습니다.',
  'settings.coach.replay': '안내 다시 보기',
  'settings.coach.hints': '영상 패널의 단계 · 연습 줄 · 사이드바 서랍을 처음 열 때 한 번씩 뜨는 설명 말풍선도 있습니다. 이미 본 것은 다시 뜨지 않습니다.',
  'settings.coach.hints.reset': '처음 한 번 안내 다시 보기',
  'settings.models.browse': '폴더 고르기',
  'settings.storage.unsupported': '이 브라우저는 폴더 지정을 지원하지 않습니다(크롬·엣지에서만 됩니다). 영상 파일은 열 수 있지만 보관 폴더에 복사되지 않아, 다음에 열 때 같은 파일을 다시 골라야 합니다.',
  'settings.empty.search': '‘{q}’ 에 맞는 설정이 없습니다. 다른 말로 찾아보세요 — 폴더 · 모델 · 키 · 주소.',
  'settings.empty.cat': '이 갈래에 지금 쓸 수 있는 설정이 없습니다. 서버로 열면(python3 server.py) 더 나옵니다.',
  'settings.models.readFail': '서버에서 모델 설정을 읽지 못했습니다. 서버가 켜져 있는지 확인하세요.',
  'settings.models.ready': '준비됨',
  'settings.models.missing': '{n}개 필요 · 약 {size}',
  'settings.models.downloading': '내려받는 중…',
  'settings.models.have': '받아 둠',
  'settings.models.downloadSize': '내려받기 (약 {size})',
  'settings.models.file.present': '있음',
  'settings.models.file.absent': '없음',
  'settings.models.browsing': '창에서 고르는 중…',
  'settings.models.suggest': '추천',
  'settings.models.note.ready': '{dir} 에 받아 두었습니다. 이 컴퓨터에서는 인터넷 없이 분석할 수 있습니다. 모델 크기를 바꾸면 그 크기의 파일을 한 번 더 받아야 합니다.',
  'settings.models.note.todo': '내려받기를 누르면 {dir} 에 받습니다. 저장 위치를 바꾸려면 절대 경로를 넣고 적용을 누르세요(없는 폴더는 만듭니다). 크기는 가벼울수록 빠르고 정확할수록 느립니다.',
  'settings.models.progress': '{i}/{total} 받는 중 — {name} (약 {size})',
  'settings.models.downloadFail': '{name} 을 받지 못했습니다: {error} — 인터넷 연결을 확인하고 다시 누르면 남은 것부터 이어 받습니다.',
  'settings.models.dirFail': '서버가 그 경로를 만들지 못했습니다. 절대 경로인지, 쓸 수 있는 곳인지 확인하세요.',
  'settings.llm.readFail': '서버에서 LLM 설정을 읽지 못했습니다.',
  'settings.llm.key.env': '키 있음(서버 환경 변수)',
  'settings.llm.key.file': '키 있음(설정 파일)',
  'settings.llm.key.noneOllama': '키 없음(Ollama 는 필요 없음, LM Studio 는 필요)',
  'settings.llm.note.using': '지금 {provider} · {base} 의 {model} 을 씁니다.',
  'settings.llm.note.ollamaModel': ' 모델 이름이 그 서버에 없으면 로드된 모델을 씁니다 — 목록 받기로 확인하세요.',
  'settings.llm.note.local': '{base} 에 Ollama 나 LM Studio 가 떠 있어야 합니다.',
  'settings.llm.note.noKey': '키가 없어 말로 채우기가 동작하지 않습니다. 위에 키를 넣거나 서버를 {env} 환경 변수와 함께 띄우세요.',
  'settings.storage.pickOther': '다른 폴더 지정',
  'settings.storage.preview.folder': '<폴더>',
  'settings.storage.preview.file': '<파일 이름>',
  'settings.storage.note.reask': '브라우저가 세션마다 이 폴더의 사용 허가를 다시 물을 수 있습니다. 그때는 영상 패널의 `보관 폴더에서 불러오기` 를 누르면 됩니다.',
  'settings.storage.note.pick': '폴더를 지정하면 그 아래에 하위 폴더를 만들어 영상을 복사합니다. 이미 있는 파일은 건드리지 않고, 같은 이름이 있으면 `(2)` 를 붙입니다.',
  'settings.preview.serverRoot': '<서버 루트>',
  'settings.projects.preview.file': '<프로젝트 이름>',
  'settings.projects.note': '지금 보관 폴더는 {dir} 입니다. 같은 이름으로 저장하면 덮어씁니다 — 같은 안무를 여러 번 저장하는 것이 정상이기 때문입니다(영상 클립은 반대로 " (2)" 가 붙습니다).',
  'settings.server.readFail': '로컬 서버에서 설정을 읽지 못했습니다. 서버가 켜져 있는지 확인하세요.',
  'settings.server.rootFail': '읽지 못했습니다',
  'settings.admin.title': '서버 설정 화면을 새 탭에서 엽니다.',
  'settings.admin.remote': '보관 위치는 서버를 도는 기계에서만 바꿉니다 — 그 기계에서 /admin 을 여세요.',
  'settings.subdir.title': '보관 위치는 서버가 정합니다 — `서버 설정 열기` 에서 바꿉니다.',
  'settings.storage.note.server': '로컬 서버(server.py)가 영상을 보관합니다. 지금 보관 폴더는 {dir} 이고, 서버를 다시 켜도 유지됩니다. ',
  'settings.storage.note.local': '어느 디스크에 쌓을지는 서버가 정합니다 — 바꾸려면 `서버 설정 열기` 를 누르세요(같은 서버를 보는 모든 기기에 함께 적용됩니다).',
  'settings.storage.note.remote': '어느 디스크에 쌓을지는 서버가 정합니다 — 바꾸려면 서버를 도는 기계에서 `/admin` 을 여세요. 이 기기에서는 바꿀 수 없습니다.',
  'settings.llm.saveFail': '저장하지 못했습니다. 서버가 켜져 있는지 확인하세요.',
  'settings.llm.models.found': '서버에 모델 {n}개. 아래에서 고르면 모델 칸에 들어갑니다 — 그 뒤 저장하세요. 로드되지 않은 모델은 첫 호출 때 LM Studio 가 그 자리에서 로드합니다.',
  'settings.llm.models.empty': '모델 목록이 비어 있습니다.',
  'settings.models.browse.opened': '폴더 고르기 창을 띄웠습니다. 화면에서 폴더를 고르세요.',
  'settings.models.browse.none': '폴더를 고르지 않았습니다. 지금 위치를 그대로 씁니다.',
  'settings.models.browse.fail': '폴더 고르기 창을 띄우지 못했습니다: {error} — 경로를 직접 넣고 `적용` 을 누르세요.',
  'settings.keys.listening': '글쇠를 누르세요…',
  'settings.keys.cancel': '취소',
  'settings.keys.change': '바꾸기',
  'settings.keys.note.listening': '누른 글쇠가 그 자리에 들어갑니다. `Esc` 로 그만둡니다.',
  'settings.keys.note.moved': '`{key}` 를 옮겼습니다 — `{owner}` 에서는 빠졌습니다.',
  'settings.keys.note.changed': '`{key}` 로 바꿨습니다.',
  'settings.keys.note.reset': '기본값으로 되돌렸습니다.',
  'settings.flow.step1': '① 영상 고르기',
  'settings.flow.step2': '② 박자 맞추기',
  'settings.flow.step3': '③ 받아 적기',
  'settings.flow.step4': '구간 잡고 잘라내기(도구)',
  'settings.flow.step5': '마커(도구)',
  'settings.flow.step6': '자세 분석(도구)',
  'settings.flow.play': '재생·일시정지',
  'settings.flow.tap': '탭',
  'settings.flow.tapok': 'BPM 정하기',
  'settings.flow.capture': '받아 적기·끊기',
  'settings.flow.row': '{from} → {to}   {n}번',
  'settings.flow.empty': '아직 기록이 없습니다. 영상 아래 단계 줄과 조작 줄을 쓰면 여기에 쌓입니다.',
  'settings.flow.total': '모두 {n}번',
  'settings.flow.cleared': '기록을 지웠습니다.',
  'settings.env.undetected': '이 환경을 아직 탐지하지 못했습니다.',
  'settings.env.ok': '됩니다',
  'settings.env.unknown': '아직 모릅니다 — 자세 분석을 한 번 돌리면 GPU 로 섰는지 여기에 적힙니다',
  'settings.env.notify.off': '안 되는 것 알림: 끔',
  'settings.coach.hints.seen': '본 안내 {n}개',
  'settings.coach.hints.none': '아직 본 안내가 없습니다.',
  'settings.coach.hints.restored': '되살렸습니다 — 그 단계를 다시 열면 안내가 뜹니다.',

  // ── 여러 자리가 같이 쓰는 것 ──────────────────────────────────────────────
  'favorite.quickPlace.title': FAVORITE_QUICK,
});

// ── 언어 (2026-12-05, RM-78) ────────────────────────────────────────────────
// 위 LABELS(한국어)가 **원본**이고 키의 목록이다. 다른 언어의 표(domain/stringsEn 의 LABELS_EN)는 같은 키에
// 글자만 덮는다 — 그 표에 없는 키는 한국어로 떨어진다. 언어를 고르는 것은 조립 층이 부팅 때 한 번(domain/language).
// ⚠ 덮는 표에만 있고 LABELS 에 없는 키는 없는 키다 — `str` 이 여전히 던진다(키의 주인은 LABELS 하나).
/** @type {Readonly<Record<string, string>>|null} */
let overrideLabels = null;

/**
 * 글자를 덮을 표를 고른다. `null` 이면 한국어(원본) 그대로.
 * @complexity time=O(1) space=O(1) cc=2
 * @param {Readonly<Record<string, string>>|null} table
 */
export function useLabels(table) {
  overrideLabels = table && typeof table === 'object' ? table : null;
}

/**
 * 표의 글자. 없는 키는 던진다 — 오타가 빈 단추로 조용히 지나가지 않게.
 * 덮는 표(useLabels)에 그 키가 있으면 그 글자를, 없으면 한국어를 준다.
 * @complexity time=O(1) space=O(1) cc=4
 * @param {string} key
 * @returns {string}
 */
export function str(key) {
  const value = LABELS[key];
  if (value === undefined) throw new Error(`라벨 표에 없는 키: ${key}`);
  const local = overrideLabels ? overrideLabels[key] : undefined;
  return typeof local === 'string' && local ? local : value;
}

/**
 * 구멍(`{이름}`)을 채운 글자. 주지 않은 구멍은 그대로 남긴다(무엇이 빠졌는지 화면에서 보이게).
 * @complexity time=O(n) space=O(n) cc=3
 * @param {string} key
 * @param {Record<string, string|number>} vars
 * @returns {string}
 */
export function fill(key, vars) {
  const src = vars && typeof vars === 'object' ? vars : {};
  return str(key).replace(/\{(\w+)\}/g, (hole, name) => (name in src ? String(src[name]) : hole));
}
