// tests/unit/youtubeInstantSave.test.mjs — YouTube 주소는 입력하는 그 자리에서 저장된다 (RM-77 (b))
//
// 링크바의 YouTube 주소는 값이 있으면 700ms 뒤 제목 조회가 끝나야 저장됐다(resolveYoutubeTitle 안의 저장 한 번).
// 그 사이에 새로고침하거나 탭을 닫으면 방금 붙여 넣은 주소가 통째로 사라졌다 — 브라우저에 남는 링크(choreo_links)는
// 그 저장 하나뿐이고, 링크 입력은 안무표 자동 담기도 부르지 않는다. ClickUp · 직접 넣은 링크는 입력마다 바로 저장이라
// 링크바 안에서 규칙이 두 벌이었다(docs/deviations.md 「저장과 복원의 비대칭」).
// 이 파일이 지키는 것:
//   ① 주소를 넣는 그 호출 안에서 저장소에 주소가 써진다(제목은 아직 빈 채로)
//   ② 제목이 도착하면 제목까지 한 번 더 써진다 — 늦은 응답(다른 주소의 것)은 여전히 쓰지 않는다
//   ③ ClickUp 과 같은 규칙이다 — 입력 한 번에 저장 한 번

import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../../src/usecases/store.js';
import * as Link from '../../src/usecases/linkCommands.js';

function ctxWithSpy() {
  const saved = [];
  const store = createStore();
  return { saved, ctx: { store, storage: { saveLinks(payload) { saved.push(JSON.parse(JSON.stringify(payload))); } } } };
}

test('주소를 넣는 그 자리에서 저장된다 — 700ms 안에 새로고침해도 남는다', () => {
  const { saved, ctx } = ctxWithSpy();
  Link.setYoutubeUrl(ctx, '  https://youtu.be/abc  ');
  assert.equal(saved.length, 1, '입력 한 번에 저장 한 번 — 저장이 제목 조회 뒤로 밀렸다');
  assert.equal(saved[0].youtubeUrl, 'https://youtu.be/abc', '다듬은 주소가 써져야 한다');
  assert.equal(saved[0].youtubeTitle, '', '제목은 아직 조회 전이다');
  assert.equal(ctx.store.get().session.youtubeTitleFetch.status, 'loading', '제목 조회는 그대로 뒤에서 돈다');
});

test('제목이 도착하면 제목까지 한 번 더 써지고, 다른 주소의 늦은 응답은 쓰지 않는다', () => {
  const { saved, ctx } = ctxWithSpy();
  Link.setYoutubeUrl(ctx, 'https://youtu.be/one');
  Link.setYoutubeUrl(ctx, 'https://youtu.be/two');
  assert.equal(saved.at(-1).youtubeUrl, 'https://youtu.be/two');
  const before = saved.length;

  Link.resolveYoutubeTitle(ctx, 'https://youtu.be/one', '옛 영상');      // 늦게 온 앞 주소의 응답
  assert.equal(saved.length, before, '다른 주소의 응답이 저장을 불렀다');

  Link.resolveYoutubeTitle(ctx, 'https://youtu.be/two', '스윙 솔로');
  assert.equal(saved.length, before + 1);
  assert.deepEqual([saved.at(-1).youtubeUrl, saved.at(-1).youtubeTitle], ['https://youtu.be/two', '스윙 솔로']);
});

test('ClickUp 과 같은 규칙이다 — 입력 한 번에 저장 한 번', () => {
  const { saved, ctx } = ctxWithSpy();
  Link.setClickupUrl(ctx, 'https://app.clickup.com/t/x');
  Link.setYoutubeUrl(ctx, 'https://youtu.be/abc');
  Link.setYoutubeUrl(ctx, '');
  assert.equal(saved.length, 3);
  assert.equal(saved.at(-1).youtubeUrl, '', '비우는 것도 전처럼 바로 저장된다');
});
