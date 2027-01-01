// 花合わせ（3人）の点数計算。画面に依存しない純粋な関数だけを置く。
(function (root) {
  'use strict';

  const POINTS = { hikari: 20, tane: 10, tanzaku: 5, kasu: 1 };
  const MONTHS = ['松', '梅', '桜', '藤', '杜若', '牡丹', '萩', '芒', '菊', '紅葉', '柳', '桐'];
  const TOP_NAMES = {
    '01-hikari': '松に鶴', '02-tane': '梅に鶯', '03-hikari': '桜に幕', '04-tane': '藤に不如帰',
    '05-tane': '杜若に八橋', '06-tane': '牡丹に蝶', '07-tane': '萩に猪', '08-hikari': '芒に月',
    '08-tane': '芒に雁', '09-tane': '菊に盃', '10-tane': '紅葉に鹿', '11-hikari': '柳に小野道風',
    '11-tane': '柳に燕', '12-hikari': '桐に鳳凰',
  };
  const DECK = [
    ['hikari', 'tanzaku', 'kasu1', 'kasu2'], ['tane', 'tanzaku', 'kasu1', 'kasu2'],
    ['hikari', 'tanzaku', 'kasu1', 'kasu2'], ['tane', 'tanzaku', 'kasu1', 'kasu2'],
    ['tane', 'tanzaku', 'kasu1', 'kasu2'], ['tane', 'tanzaku', 'kasu1', 'kasu2'],
    ['tane', 'tanzaku', 'kasu1', 'kasu2'], ['hikari', 'tane', 'kasu1', 'kasu2'],
    ['tane', 'tanzaku', 'kasu1', 'kasu2'], ['tane', 'tanzaku', 'kasu1', 'kasu2'],
    ['hikari', 'tane', 'tanzaku', 'kasu'], ['hikari', 'kasu1', 'kasu2', 'kasu3'],
  ];
  const CARDS = DECK.flatMap((kinds, m) => kinds.map((k) => {
    const id = String(m + 1).padStart(2, '0') + '-' + k;
    const type = k.replace(/\d$/, '');
    const name = TOP_NAMES[id] || MONTHS[m] + (type === 'tanzaku' ? 'の短冊' : 'のカス');
    return { id, month: m + 1, type, points: POINTS[type], name };
  }));
  const month = (n) => CARDS.filter((c) => c.month === n).map((c) => c.id);
  // 七短・六短は「柳を除く短冊」のみ数える
  const TAN = CARDS.filter((c) => c.type === 'tanzaku' && c.month !== 11).map((c) => c.id);

  // voidedBy: その役ができたら無効になる役。点数と無効条件は任天堂公式の役一覧に準拠。
  const YAKU = [
    { id: 'goko', name: '五光', points: 200, cards: ['01-hikari', '03-hikari', '08-hikari', '11-hikari', '12-hikari'], note: 'すべての20点札' },
    { id: 'shiko', name: '四光', points: 60, cards: ['01-hikari', '03-hikari', '08-hikari', '12-hikari'], voidedBy: ['goko'], note: '柳を除く20点札' },
    { id: 'akatan', name: '赤短', points: 40, cards: ['01-tanzaku', '02-tanzaku', '03-tanzaku'], note: '松・梅・桜の短冊' },
    { id: 'aotan', name: '青短', points: 40, cards: ['06-tanzaku', '09-tanzaku', '10-tanzaku'], note: '牡丹・菊・紅葉の短冊' },
    { id: 'nanatan', name: '七短', points: 40, cards: TAN, need: 7, note: '柳を除く短冊のうち7枚以上' },
    { id: 'rokutan', name: '六短', points: 30, cards: TAN, need: 6, voidedBy: ['nanatan'], note: '柳を除く短冊のうち6枚' },
    { id: 'omote', name: '表菅原', points: 30, cards: ['01-hikari', '02-tane', '03-hikari'], voidedBy: ['goko', 'shiko'], note: '松に鶴・梅に鶯・桜に幕' },
    { id: 'nomi', name: 'のみ', points: 30, cards: ['03-hikari', '08-hikari', '09-tane'], note: '桜に幕・芒に月・菊に盃' },
    { id: 'matsukiri', name: '松桐坊主', points: 20, cards: ['01-hikari', '08-hikari', '12-hikari'], note: '松に鶴・芒に月・桐に鳳凰' },
    { id: 'inoshika', name: '猪鹿蝶', points: 20, cards: ['07-tane', '10-tane', '06-tane'], note: '萩に猪・紅葉に鹿・牡丹に蝶' },
    { id: 'hanami', name: '花見で一杯', points: 20, cards: ['03-hikari', '09-tane'], voidedBy: ['nomi'], note: '桜に幕・菊に盃' },
    { id: 'tsukimi', name: '月見で一杯', points: 20, cards: ['08-hikari', '09-tane'], voidedBy: ['nomi'], note: '芒に月・菊に盃' },
    { id: 'kusa', name: 'くさ', points: 20, cards: ['04-tanzaku', '05-tanzaku', '07-tanzaku'], note: '藤・杜若・萩の短冊' },
    { id: 'fujishima', name: '藤島', points: 20, cards: month(4), note: '藤の札すべて' },
    { id: 'kirishima', name: '桐島', points: 20, cards: month(12), note: '桐の札すべて' },
    { id: 'ameshima', name: '雨島', points: 20, cards: month(11), note: '柳の札すべて' },
  ];

  const DEFAULT_RULES = {
    matsukiriExclusive: false, // 松桐坊主を四光・五光と重複させない
    ameNagashi: false, // 雨島役流し
    fuke: false, // 20点以下がいたら引き分け
    useBa: false, // 大場・絶場
    useHand: false, // 七カス・六カス
    minus: true, // false なら −88 と他の人の役を引かず、札の点＋自分の役だけにする
    points: {}, // 役の点数の上書き { goko: 100 }
  };
  const HAND = { none: 0, roku: 20, nana: 30 };

  const yakuPoints = (y, rules) => {
    const p = rules.points && rules.points[y.id];
    return Number.isFinite(p) ? p : y.points;
  };

  function findYaku(ids, rules) {
    rules = rules || DEFAULT_RULES;
    const have = new Set(ids);
    const made = YAKU.filter((y) => y.cards.filter((c) => have.has(c)).length >= (y.need || y.cards.length));
    const names = new Set(made.map((y) => y.id));
    return made.filter((y) => {
      const voids = y.id === 'matsukiri' && rules.matsukiriExclusive ? ['goko', 'shiko'] : y.voidedBy || [];
      return !voids.some((v) => names.has(v));
    }).map((y) => ({ id: y.id, name: y.name, points: yakuPoints(y, rules) }));
  }

  // round: { owner: {札id: 0|1|2}, hand: ['none'|'roku'|'nana' ×3], mult: 1|2|3 }
  function scoreRound(round, rules) {
    rules = Object.assign({}, DEFAULT_RULES, rules);
    const players = [0, 1, 2].map((p) => {
      const cards = CARDS.filter((c) => round.owner[c.id] === p);
      const cardPoints = cards.reduce((s, c) => s + c.points, 0);
      let yaku = findYaku(cards.map((c) => c.id), rules);
      const nagashi = rules.ameNagashi && yaku.some((y) => y.id === 'ameshima');
      if (nagashi) yaku = [];
      const hand = rules.useHand ? HAND[(round.hand || [])[p]] || 0 : 0;
      if (hand) yaku = yaku.concat({ id: 'hand', name: hand === 30 ? '七カス' : '六カス', points: hand });
      const kinds = { hikari: 0, tane: 0, tanzaku: 0, kasu: 0 };
      cards.forEach((c) => { kinds[c.type]++; });
      return { count: cards.length, kinds, cardPoints, yaku, nagashi, yakuPoints: yaku.reduce((s, y) => s + y.points, 0) };
    });
    const remaining = CARDS.length - players.reduce((s, p) => s + p.count, 0);
    const complete = remaining === 0;
    const fuke = complete && rules.fuke && players.some((p) => p.cardPoints <= 20);
    const mult = rules.useBa ? round.mult || 1 : 1;
    const allYaku = players.reduce((s, p) => s + p.yakuPoints, 0);
    players.forEach((p) => {
      p.othersYaku = allYaku - p.yakuPoints;
      p.score = !complete ? null : fuke ? 0
        : (rules.minus ? p.cardPoints - 88 + p.yakuPoints * 2 - p.othersYaku : p.cardPoints + p.yakuPoints) * mult;
    });
    return { players, remaining, complete, fuke, mult };
  }

  // 最高得点の人が次の親。同点なら今の親を優先し、次に親から近い順。
  function nextParent(parent, scores) {
    const best = Math.max(...scores);
    return [0, 1, 2].map((i) => (parent + i) % 3).find((p) => scores[p] === best);
  }

  const api = { CARDS, POINTS, MONTHS, YAKU, DEFAULT_RULES, yakuPoints, findYaku, scoreRound, nextParent };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Hanafuda = api;
})(typeof self !== 'undefined' ? self : this);
