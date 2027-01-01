const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { CARDS, YAKU, findYaku, scoreRound, nextParent } = require('../score.js');

const ids = (cards, rules) => findYaku(cards, rules).map((y) => y.id).sort();
const HIKARI4 = ['01-hikari', '03-hikari', '08-hikari', '12-hikari'];
// 指定した札を各人に配り、残りを rest の人に渡す
function deal(a, b, rest = 2) {
  const owner = {};
  CARDS.forEach((c) => { owner[c.id] = a.includes(c.id) ? 0 : b.includes(c.id) ? 1 : rest; });
  return { owner, hand: ['none', 'none', 'none'], mult: 1 };
}

test('札は48枚・合計264点で、画像がすべてある', () => {
  assert.equal(CARDS.length, 48);
  assert.equal(new Set(CARDS.map((c) => c.id)).size, 48);
  assert.equal(CARDS.reduce((s, c) => s + c.points, 0), 264);
  const n = (t) => CARDS.filter((c) => c.type === t).length;
  assert.deepEqual([n('hikari'), n('tane'), n('tanzaku'), n('kasu')], [5, 9, 10, 24]);
  CARDS.forEach((c) => assert.ok(fs.existsSync(path.join(__dirname, '../cards', c.id + '.svg')), c.id));
});

test('役の構成札がすべて実在し、単独でその役が成立する', () => {
  const known = new Set(CARDS.map((c) => c.id));
  YAKU.forEach((y) => {
    y.cards.forEach((c) => assert.ok(known.has(c), c));
    assert.ok(ids(y.cards.slice(0, y.need)).includes(y.id), y.name);
    assert.ok(!ids(y.cards.slice(0, (y.need || y.cards.length) - 1)).includes(y.id), y.name + ' 1枚不足');
  });
});

test('無効になる役の組み合わせ', () => {
  assert.deepEqual(ids([...HIKARI4, '11-hikari']), ['goko', 'matsukiri']);
  assert.deepEqual(ids(HIKARI4), ['matsukiri', 'shiko']);
  assert.deepEqual(ids(HIKARI4, { matsukiriExclusive: true }), ['shiko']);
  assert.deepEqual(ids([...HIKARI4, '02-tane']), ['matsukiri', 'shiko']);
  assert.deepEqual(ids(['03-hikari', '08-hikari', '09-tane']), ['nomi']);
});

test('柳の短冊は六短・七短に数えない', () => {
  const t = ['01', '02', '04', '05', '06'].map((m) => m + '-tanzaku');
  assert.deepEqual(ids([...t, '11-tanzaku']), []);
  assert.deepEqual(ids([...t, '10-tanzaku']), ['rokutan']);
  assert.deepEqual(ids([...t, '10-tanzaku', '11-tanzaku']), ['rokutan']);
  assert.deepEqual(ids([...t, '10-tanzaku', '09-tanzaku']), ['aotan', 'nanatan']);
});

test('手計算した例と一致する', () => {
  // A: 猪鹿蝶(30点分の札, 役20)  B: 赤短(15点分の札, 役40)  C: 残り219点
  const a = ['07-tane', '10-tane', '06-tane'];
  const b = ['01-tanzaku', '02-tanzaku', '03-tanzaku'];
  const r = scoreRound(deal(a, b));
  const c = r.players[2].yakuPoints;
  // C: 五光200 青短40 六短30 のみ30 松桐坊主20 くさ20 藤島20 桐島20 雨島20 = 400
  assert.equal(c, 400);
  assert.deepEqual(r.players.map((p) => p.cardPoints), [30, 15, 219]);
  assert.deepEqual(r.players.map((p) => Object.values(p.kinds)), [[0, 3, 0, 0], [0, 0, 3, 0], [5, 6, 7, 24]]);
  assert.deepEqual(r.players.map((p) => p.score), [30 - 88 + 40 - 440, 15 - 88 + 80 - 420, 219 - 88 + 800 - 60]);
});

test('ランダムな配り方1万通りで合計が必ず0になる', () => {
  let seed = 1;
  const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let i = 0; i < 10000; i++) {
    const owner = {};
    CARDS.forEach((c) => { owner[c.id] = rnd(3); });
    const round = { owner, hand: [0, 0, 0].map(() => ['none', 'roku', 'nana'][rnd(3)]), mult: 1 + rnd(3) };
    const rules = { useBa: !!rnd(2), useHand: !!rnd(2), fuke: !!rnd(2), ameNagashi: !!rnd(2), matsukiriExclusive: !!rnd(2) };
    assert.equal(scoreRound(round, rules).players.reduce((s, p) => s + p.score, 0), 0);
  }
});

test('特殊ルール', () => {
  const a = ['11-hikari', '11-tane', '11-tanzaku', '11-kasu'];
  assert.equal(scoreRound(deal(a, [])).players[0].yakuPoints, 20);
  const rain = scoreRound(deal([...a, '07-tane', '10-tane', '06-tane'], []), { ameNagashi: true });
  assert.equal(rain.players[0].yakuPoints, 0);
  const fuke = scoreRound(deal(a, []), { fuke: true });
  assert.ok(fuke.fuke);
  assert.deepEqual(fuke.players.map((p) => p.score), [0, 0, 0]);
  const base = deal(a, []);
  const plain = scoreRound(base).players.map((p) => p.score);
  assert.deepEqual(scoreRound({ ...base, mult: 3 }, { useBa: true }).players.map((p) => p.score), plain.map((s) => s * 3));
  assert.deepEqual(scoreRound({ ...base, mult: 3 }).players.map((p) => p.score), plain);
  const hand = scoreRound({ ...base, hand: ['nana', 'none', 'none'] }, { useHand: true }).players.map((p) => p.score);
  assert.deepEqual(hand, [plain[0] + 60, plain[1] - 30, plain[2] - 30]);
  assert.equal(scoreRound(base, { points: { ameshima: 10 } }).players[0].yakuPoints, 10);
});

test('マイナスなしでは札の点と自分の役だけを足す', () => {
  const round = deal(['07-tane', '10-tane', '06-tane'], ['01-tanzaku', '02-tanzaku', '03-tanzaku']);
  const scores = (rules) => scoreRound(round, rules).players.map((p) => p.score);
  assert.deepEqual(scores({ minus: false }), [30 + 20, 15 + 40, 219 + 400]);
  assert.deepEqual(scores({ minus: true }), scores());
  assert.deepEqual(scoreRound({ ...round, mult: 2 }, { minus: false, useBa: true }).players.map((p) => p.score), [100, 110, 1238]);
  assert.deepEqual(scores({ minus: false, fuke: true }), [0, 0, 0]);
});

test('札が残っている間は得点を確定しない', () => {
  const r = scoreRound({ owner: { '01-hikari': 0 } });
  assert.equal(r.remaining, 47);
  assert.equal(r.players[0].score, null);
});

test('次の親', () => {
  assert.equal(nextParent(0, [-10, 30, -20]), 1);
  assert.equal(nextParent(2, [0, 0, 0]), 2);
  assert.equal(nextParent(2, [5, 5, -10]), 0);
});
