(function () {
  'use strict';
  const H = window.Hanafuda;
  const KEY = 'hanaawase-v1';
  const $ = (id) => document.getElementById(id);
  const P = [0, 1, 2];
  const KIND = { hikari: '光札', tane: '種札', tanzaku: '短冊札', kasu: 'カス札' };

  const emptyDraft = () => ({ owner: {}, hand: ['none', 'none', 'none'], mult: 1 });
  const initial = () => ({
    names: ['甲', '乙', '丙'], totalRounds: 12, firstParent: 0,
    rules: { ...H.DEFAULT_RULES, points: {} },
    draft: emptyDraft(), history: [], editing: null, stash: null, active: 0,
  });

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (!s || !Array.isArray(s.history) || !s.draft) return initial();
      const base = initial();
      return { ...base, ...s, rules: { ...base.rules, ...s.rules } };
    } catch (e) { return initial(); }
  }
  let state = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 保存できない環境でも計算は続ける */ } };

  // 小さなDOM生成ヘルパー。文字列は必ずテキストとして入る。
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k in el && k !== 'list') el[k] = v;
      else el.setAttribute(k, v);
    }
    el.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
    return el;
  }
  const signed = (n) => (n > 0 ? '+' + n : n < 0 ? '−' + -n : '0');
  // マイナスなしの設定では符号を付けない
  const fmt = (n) => (state.rules.minus ? signed(n) : String(n));
  const cls = (n) => (n > 0 ? 'plus' : n < 0 ? 'minus' : '');
  const nameOf = (p) => state.names[p].trim() || ['甲', '乙', '丙'][p];
  const markOf = (p) => Array.from(nameOf(p))[0];

  // 設定を変えても食い違わないよう、得点は毎回入力から計算し直す
  function timeline() {
    let parent = state.firstParent;
    const totals = [0, 0, 0];
    const rows = state.history.map((round) => {
      const r = H.scoreRound(round, state.rules);
      const scores = r.players.map((p) => p.score);
      scores.forEach((s, i) => { totals[i] += s; });
      const row = { parent, scores, fuke: r.fuke, mult: r.mult };
      parent = H.nextParent(parent, scores);
      return row;
    });
    return { rows, totals, parent };
  }
  const finished = () => state.editing === null && state.history.length >= state.totalRounds;

  // ---- 札の盤面（一度だけ作り、以後は状態だけ更新） ----
  const cardEls = {};
  H.MONTHS.forEach((plant, i) => {
    const cards = H.CARDS.filter((c) => c.month === i + 1).map((c) => {
      const mark = h('span', { className: 'mark' });
      const b = h('button', { type: 'button', className: 'card', onclick: () => tapCard(c.id) },
        h('img', { src: `cards/${c.id}.svg`, alt: '', width: 61, height: 100, draggable: false }), mark);
      cardEls[c.id] = { b, mark, c };
      return b;
    });
    $('board').append(h('div', { className: 'month' }, h('h3', {}, `${i + 1}月 ${plant}`), h('div', { className: 'cards' }, cards)));
  });

  function tapCard(id) {
    if (finished()) return;
    const o = state.draft.owner;
    if (o[id] === state.active) delete o[id]; else o[id] = state.active;
    update();
  }

  // ---- 描画 ----
  function renderPlayers(t, live) {
    const parent = state.editing === null ? t.parent : t.rows[state.editing].parent;
    const roles = ['親', '胴二', 'ビキ'];
    const focused = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.player;
    $('players').replaceChildren(...P.map((p) => h('button', {
      type: 'button', className: `player p${p}`, role: 'radio', 'aria-checked': String(state.active === p), 'data-player': p,
      onclick: () => { state.active = p; update(); },
    },
    h('span', { className: 'who' }, h('b', {}, nameOf(p)), finished() ? null : h('small', {}, roles[(p - parent + 3) % 3])),
    h('span', { className: `total ${cls(t.totals[p])}` }, fmt(t.totals[p])),
    h('small', { className: 'live' }, `${live.players[p].count}枚 ${live.players[p].cardPoints}点`),
    h('span', { className: 'kinds' }, Object.entries(live.players[p].kinds).map(([k, n]) => h('span', { className: n ? '' : 'zero', title: KIND[k] },
      h('small', {}, `${H.POINTS[k]}点`), h('b', {}, `${n}枚`)))))));
    if (focused !== undefined && focused !== null) $('players').children[focused].focus();
  }

  function renderBoard() {
    const o = state.draft.owner;
    for (const { b, mark, c } of Object.values(cardEls)) {
      const p = o[c.id];
      const owned = p !== undefined;
      b.className = 'card' + (owned ? ` owned p${p}${p === state.active ? '' : ' other'}` : '');
      mark.textContent = owned ? markOf(p) : '';
      b.disabled = finished();
      b.setAttribute('aria-pressed', String(p === state.active));
      b.setAttribute('aria-label', `${c.name} ${c.points}点${owned ? '、' + nameOf(p) : ''}`);
      b.title = `${c.name}（${c.points}点）`;
    }
  }

  function renderExtras() {
    const { rules, draft } = state;
    const out = [];
    const sel = (value, options, onchange) => h('select', { onchange, disabled: finished() },
      options.map(([v, label]) => h('option', { value: v, selected: String(v) === String(value) }, label)));
    if (rules.useBa) {
      out.push(h('label', {}, '最初の場札 ', sel(draft.mult, [[1, '通常（×1）'], [2, '大場（×2）松・桜・芒の光札'], [3, '絶場（×3）柳・桐の光札']],
        (e) => { draft.mult = Number(e.target.value); update(); })));
    }
    if (rules.useHand) {
      P.forEach((p) => out.push(h('label', {}, `${nameOf(p)}の手役 `, sel(draft.hand[p], [['none', 'なし'], ['roku', '六カス（20点）'], ['nana', '七カス（30点）']],
        (e) => { draft.hand[p] = e.target.value; update(); }))));
    }
    $('extras').replaceChildren(...out);
  }

  function renderResult(r) {
    const row = (label, f, c) => h('tr', { className: c || '' }, h('th', { scope: 'row' }, label), P.map((p) => {
      const v = f(r.players[p], p);
      return v instanceof Node ? v : h('td', {}, v);
    }));
    $('result').replaceChildren(h('table', { className: 'calc' },
      h('thead', {}, h('tr', {}, h('td', {}), P.map((p) => h('th', { scope: 'col', className: `p${p}` }, nameOf(p))))),
      h('tbody', {},
        row('できた役', (x) => h('td', { className: 'yaku' }, x.yaku.length
          ? h('ul', {}, x.yaku.map((y) => h('li', {}, `${y.name} ${y.points}`)))
          : x.nagashi ? '雨島役流し' : 'なし')),
        row('札の点', (x) => String(x.cardPoints)),
        state.rules.minus ? [
          row('基準', () => '−88'),
          row('自分の役×2', (x) => signed(x.yakuPoints * 2)),
          row('他の2人の役', (x) => signed(-x.othersYaku)),
        ] : row('自分の役', (x) => signed(x.yakuPoints)),
        r.mult > 1 ? row('場', () => `×${r.mult}`) : null,
        row('得点', (x) => h('td', { className: x.score === null ? '' : cls(x.score) }, x.score === null ? '…' : fmt(x.score)), 'sum'))));
  }

  function renderHistory(t) {
    if (!t.rows.length) {
      $('history').replaceChildren(h('p', { className: 'empty' }, '1回戦を記録すると、ここに各回の得点が並びます。'));
      return;
    }
    $('history').replaceChildren(h('table', { className: 'log' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, '回'), P.map((p) => h('th', { scope: 'col', className: `p${p}` }, nameOf(p))), h('td', {}))),
      h('tbody', {}, t.rows.map((r, i) => h('tr', { className: state.editing === i ? 'editing' : '' },
        h('th', { scope: 'row' }, String(i + 1)),
        P.map((p) => h('td', { className: cls(r.scores[p]) }, fmt(r.scores[p]), r.parent === p ? h('small', {}, ' 親') : null)),
        h('td', { className: 'act' }, r.fuke ? h('small', {}, 'フケ ') : null, r.mult > 1 ? h('small', {}, `×${r.mult} `) : null,
          h('button', { type: 'button', disabled: state.editing !== null, 'aria-label': `${i + 1}回戦を修正`, onclick: () => startEdit(i) }, '修正'))))),
      h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, '計'), P.map((p) => h('td', { className: cls(t.totals[p]) }, fmt(t.totals[p]))), h('td', {})))));
  }

  function renderStatus(t, r) {
    const done = finished();
    const n = state.history.length;
    const best = Math.max(...t.totals);
    const winners = P.filter((p) => t.totals[p] === best).map(nameOf).join('・');
    $('round').textContent = done ? `全${n}回戦 終了` : state.editing !== null ? `${state.editing + 1}回戦を修正中` : `${n + 1}回戦 / 全${state.totalRounds}回`;
    $('hint').textContent = done ? '' : `${nameOf(state.active)}が取った札をタップ`;
    $('fillRest').textContent = `残りを全部${nameOf(state.active)}へ`;
    $('fillRest').disabled = done || r.complete;
    $('clear').disabled = done || r.remaining === 48;
    $('photoOpen').disabled = done;
    $('remaining').textContent = done ? `${winners}の勝ち（${fmt(best)}点）`
      : !r.complete ? `あと${r.remaining}枚を割り当てると得点が出ます。`
      : r.fuke ? 'フケ（20点以下の人がいるため全員引き分け）です。' : '48枚そろいました。';
    $('remaining').className = 'remaining' + (done ? ' winner' : '');
    $('commit').textContent = done ? '新しい対局を始める' : state.editing !== null ? '修正を保存' : `${n + 1}回戦を記録`;
    $('commit').disabled = !done && !r.complete;
    $('cancelEdit').hidden = state.editing === null;
    document.body.classList.toggle('finished', done);
  }

  function update() {
    save();
    const t = timeline();
    const r = H.scoreRound(state.draft, state.rules);
    renderPlayers(t, r);
    renderBoard();
    renderExtras();
    renderResult(r);
    renderHistory(t);
    renderStatus(t, r);
  }

  // ---- 操作 ----
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const toTop = () => window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

  function startEdit(i) {
    state.stash = state.draft;
    state.draft = clone(state.history[i]);
    state.editing = i;
    update();
    toTop();
  }
  function endEdit() {
    state.draft = state.stash || emptyDraft();
    state.stash = null;
    state.editing = null;
  }
  function newGame() {
    const { names, totalRounds, rules } = state;
    state = { ...initial(), names, totalRounds, rules };
  }

  $('commit').addEventListener('click', () => {
    if (finished()) newGame();
    else if (!H.scoreRound(state.draft, state.rules).complete) return;
    else if (state.editing !== null) { state.history[state.editing] = state.draft; endEdit(); }
    else { state.history.push(state.draft); state.draft = emptyDraft(); state.active = 0; }
    update();
    if (!finished()) toTop();
  });
  $('cancelEdit').addEventListener('click', () => { endEdit(); update(); });
  $('fillRest').addEventListener('click', () => {
    H.CARDS.forEach((c) => { if (state.draft.owner[c.id] === undefined) state.draft.owner[c.id] = state.active; });
    update();
  });
  $('clear').addEventListener('click', () => {
    if (confirm('この回に割り当てた札をすべて戻しますか？')) { state.draft.owner = {}; update(); }
  });
  $('players').addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: 2, ArrowUp: 2 }[e.key];
    if (!d) return;
    e.preventDefault();
    state.active = (state.active + d) % 3;
    update();
    $('players').children[state.active].focus();
  });

  // ---- 役一覧と設定 ----
  function renderYaku() {
    $('formula').textContent = state.rules.minus ? '得点 ＝ 札の点 − 88 ＋ 自分の役 × 2 − 他の2人の役' : '得点 ＝ 札の点 ＋ 自分の役';
    $('yakuList').replaceChildren(...H.YAKU.map((y) => {
      const voids = y.id === 'matsukiri' ? (state.rules.matsukiriExclusive ? ['goko', 'shiko'] : []) : y.voidedBy || [];
      const names = voids.map((v) => H.YAKU.find((z) => z.id === v).name).join('か');
      return h('article', { className: 'yaku-item' },
        h('h3', {}, y.name, h('b', {}, `${H.yakuPoints(y, state.rules)}点`)),
        h('p', {}, y.note + (names ? `。${names}ができたら無効` : '')),
        h('div', { className: 'thumbs' }, y.cards.map((c) => h('img', { src: `cards/${c}.svg`, alt: cardEls[c].c.name, width: 37, height: 60 }))));
    }));
  }

  function renderSettings() {
    const s = state;
    const check = (key, label, note) => h('label', { className: 'check' },
      h('input', { type: 'checkbox', checked: s.rules[key], onchange: (e) => { s.rules[key] = e.target.checked; update(); } }),
      h('span', {}, label, h('small', {}, note)));
    const roundOptions = [3, 6, 9, 12].filter((n) => n >= s.history.length);
    $('settings').replaceChildren(
      h('fieldset', {}, h('legend', {}, '対局'),
        P.map((p) => h('label', { className: 'field' }, `${p + 1}人目の名前`,
          h('input', { type: 'text', value: s.names[p], maxLength: 8, oninput: (e) => { s.names[p] = e.target.value; $('firstParent').options[p].text = nameOf(p); update(); } }))),
        h('label', { className: 'field' }, '最初の親', h('select', { id: 'firstParent', onchange: (e) => { s.firstParent = Number(e.target.value); update(); } },
          P.map((p) => h('option', { value: p, selected: s.firstParent === p }, nameOf(p))))),
        h('label', { className: 'field' }, '回数', h('select', { onchange: (e) => { s.totalRounds = Number(e.target.value); update(); } },
          roundOptions.map((n) => h('option', { value: n, selected: s.totalRounds === n }, `${n}回戦`)))),
        h('small', {}, '名前は座っている順（親→胴二→ビキの回り順）に入れてください。')),
      h('fieldset', {}, h('legend', {}, '得点の数え方'),
        check('minus', '得点のマイナスあり', 'オフにすると、88点と他の2人の役を引かず、「札の点＋自分の役」を得点にする')),
      h('fieldset', {}, h('legend', {}, '特殊ルール'),
        check('useBa', '大場・絶場', '最初の場札に光札があれば、得点を2倍か3倍にする'),
        check('useHand', '七カス・六カス', '配られた手札がカスばかりなら、他の2人から30点か20点ずつもらう'),
        check('fuke', 'フケ', '札の点が20点以下の人がいたら全員引き分け'),
        check('ameNagashi', '雨島役流し', '柳の札を4枚とも取った人は、取り札の役を数えない'),
        check('matsukiriExclusive', '松桐坊主を重複させない', '四光か五光ができたら松桐坊主を無効にする')),
      h('fieldset', {}, h('legend', {}, '役の点数'),
        h('div', { className: 'points' }, H.YAKU.map((y) => h('label', { className: 'field' }, y.name,
          h('input', { type: 'number', min: 0, max: 999, step: 1, inputMode: 'numeric', value: H.yakuPoints(y, s.rules), onchange: (e) => {
            const v = e.target.value === '' ? NaN : Math.round(Number(e.target.value));
            if (v >= 0 && v <= 999 && v !== y.points) s.rules.points[y.id] = v; else delete s.rules.points[y.id];
            e.target.value = H.yakuPoints(y, s.rules);
            update();
          } })))),
        h('button', { type: 'button', onclick: () => { s.rules.points = {}; update(); renderSettings(); } }, '点数を初期値に戻す'),
        h('small', {}, 'ルールや点数を変えると、記録済みの回も計算し直します。')),
      h('button', { type: 'button', className: 'danger', onclick: () => {
        if (confirm('成績表を消して、1回戦から始めますか？名前とルールは残ります。')) { newGame(); update(); $('settingsDialog').close(); }
      } }, '最初からやり直す'));
  }

  document.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.open === 'yakuDialog') renderYaku(); else renderSettings();
    $(b.dataset.open).showModal();
  }));
  document.querySelectorAll('dialog').forEach((d) => d.addEventListener('click', (e) => {
    if (e.target === d || e.target.hasAttribute('data-close')) d.close();
  }));

  // 写真の読み取り画面（photo.js）から使う窓口
  window.HanafudaApp = {
    h, nameOf,
    active: () => state.active,
    owner: (id) => state.draft.owner[id],
    give: (ids) => { ids.forEach((id) => { state.draft.owner[id] = state.active; }); update(); },
  };

  update();
})();
