(function () {
  'use strict';
  const { h, nameOf, active, owner, give } = window.HanafudaApp;
  const { CARDS } = window.Hanafuda;
  const $ = (id) => document.getElementById(id);
  const VERSION = new URL(document.currentScript.src).search; // 部品の版をそろえる（tools/stamp.js）
  const KEY = 'hanaawase-samples-v1', SIZE = 1100;
  const nameById = Object.fromEntries(CARDS.map((c) => [c.id, c.name]));

  let image = null, boxes = [], editing = null, turn = 0;

  // ---- 利用者が正した札の見本（この端末にだけ保存） ----
  const readLearned = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  const learnedList = () => Object.entries(readLearned()).filter(([id]) => nameById[id])
    .map(([id, b]) => ({ id, rgb: Uint8Array.from(atob(b), (c) => c.charCodeAt(0)) }));

  let worker = null, seq = 0;
  const waiting = new Map();
  function ask(message) {
    if (!worker) {
      worker = new Worker('photo-worker.js' + VERSION);
      worker.onmessage = ({ data }) => { const w = waiting.get(data.key); waiting.delete(data.key); if (data.error) w.reject(new Error(data.error)); else w.resolve(data.result); };
      worker.onerror = (e) => { e.preventDefault(); waiting.forEach((w) => w.reject(new Error('worker'))); waiting.clear(); worker = null; };
    }
    return new Promise((resolve, reject) => { const key = ++seq; waiting.set(key, { resolve, reject }); worker.postMessage({ key, ...message }); });
  }

  // 大きな写真は半分ずつ縮めて、絵柄がつぶれないようにする
  async function loadImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const el = new Image();
      el.src = url;
      await el.decode();
      let w = el.naturalWidth, ht = el.naturalHeight, src = el;
      const k = Math.min(1, SIZE / Math.max(w, ht)), W = Math.round(w * k), H = Math.round(ht * k);
      for (;;) {
        const last = w <= W * 2, c = document.createElement('canvas');
        c.width = last ? W : Math.ceil(w / 2); c.height = last ? H : Math.ceil(ht / 2);
        const g = c.getContext('2d', { willReadFrequently: last });
        g.imageSmoothingQuality = 'high';
        g.drawImage(src, 0, 0, c.width, c.height);
        if (last) return g.getImageData(0, 0, W, H);
        src = c; w = c.width; ht = c.height;
      }
    } finally { URL.revokeObjectURL(url); }
  }

  function showLearned() {
    const n = Object.keys(readLearned()).length;
    $('photoLearned').replaceChildren(...(n ? [`直した札を${n}種類覚えています。 `,
      h('button', { type: 'button', onclick: () => { localStorage.removeItem(KEY); showLearned(); } }, '覚えた札を消す')] : []));
  }

  function bounds(q) {
    const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]), x = Math.max(0, Math.min(...xs)), y = Math.max(0, Math.min(...ys));
    return [x, y, Math.min(image.width, Math.max(...xs)) - x, Math.min(image.height, Math.max(...ys)) - y];
  }
  function cropOf(b) {
    const [x, y, w, t] = bounds(b.quad), c = document.createElement('canvas');
    c.width = 122; c.height = 200;
    const g = c.getContext('2d'), k = Math.min(122 / w, 200 / t);
    g.drawImage($('photoCanvas'), x, y, w, t, (122 - w * k) / 2, (200 - t * k) / 2, w * k, t * k);
    return c;
  }

  function render() {
    const shown = boxes.filter((b) => b.id).sort((a, b) => a.sure - b.sure); // 要確認を先頭に
    const W = image.width, H = image.height;
    $('photoBoxes').replaceChildren(...shown.map((b, i) => {
      const el = h('span', { className: 'box' + (b.sure ? '' : ' unsure') }, String(i + 1)), [x, y, w, t] = bounds(b.quad);
      Object.assign(el.style, { left: x / W * 100 + '%', top: y / H * 100 + '%', width: w / W * 100 + '%', height: t / H * 100 + '%' });
      return el;
    }));
    $('photoPairs').replaceChildren(...shown.map((b, i) => h('button', { type: 'button', className: 'pair' + (b.sure ? '' : ' unsure'), 'aria-label': `${i + 1}番 ${nameById[b.id]}${b.sure ? '' : '（要確認）'}。押すと直せます`, onclick: () => openPicker(b) },
      cropOf(b), h('img', { src: `cards/${b.id}.svg`, alt: '', width: 61, height: 100 }), h('span', {}, `${i + 1} ${nameById[b.id]}${b.sure ? '' : '？'}`))));
    const ready = shown.filter((b) => b.sure), unsure = shown.length - ready.length, moved = ready.filter((b) => owner(b.id) !== undefined && owner(b.id) !== active()).length;
    $('photoStatus').textContent = shown.length ? `${shown.length}枚を読み取りました。${unsure ? `「？」の${unsure}枚は、押して確かめるまで入りません。` : '左が写真、右が読み取った札です。違っていれば押して直してください。'}`
      : '札を見つけられませんでした。無地の明るい場所に離して並べ、撮り直してください。';
    $('photoNote').textContent = shown.length ? `枠が付いていない札は、このあと取り札の画面で押して足せます。${moved ? `うち${moved}枚は、ほかの人の札から移ります。` : ''}` : '';
    $('photoApply').hidden = !ready.length;
    $('photoApply').textContent = `${ready.length}枚を${nameOf(active())}の札にする`;
  }

  function openPicker(b) {
    editing = b;
    $('photoChoices').replaceChildren(...CARDS.map((c) => h('button', { type: 'button', className: c.id === b.id ? 'now' : '', 'aria-label': c.name, title: c.name, onclick: () => choose(c.id) },
      h('img', { src: `cards/${c.id}.svg`, alt: '', width: 61, height: 100 }))));
    $('photoCompare').replaceChildren(cropOf(b), h('img', { src: `cards/${b.id}.svg`, alt: nameById[b.id], width: 61, height: 100 }));
    $('photoOk').textContent = `${nameById[b.id]}で合っている`;
    $('photoMain').hidden = true;
    $('photoPicker').hidden = false;
    $('photoDialog').scrollTop = 0;
  }
  function closePicker() { editing = null; $('photoPicker').hidden = true; $('photoMain').hidden = false; }
  function choose(id) {
    const b = editing, other = boxes.find((x) => x !== b && x.id === id);
    if (other) { other.id = b.id; other.sure = false; } // 同じ札は1枚しかないので入れ替える
    if (b.id !== id) b.fixed = true;
    b.id = id; b.sure = true;
    closePicker();
    render();
  }

  function reset() {
    turn++;
    image = null; boxes = [];
    closePicker();
    $('photoFile').value = '';
    $('photoFile').parentElement.classList.remove('again');
    $('photoPick').textContent = '写真を撮る・選ぶ';
    $('photoStatus').textContent = ''; $('photoNote').textContent = '';
    $('photoStage').hidden = true; $('photoApply').hidden = true; $('photoPairs').replaceChildren();
  }

  $('photoOpen').addEventListener('click', () => {
    reset();
    $('photoTitle').textContent = `写真で読み取る: ${nameOf(active())}`;
    showLearned();
    $('photoDialog').showModal();
  });
  $('photoDialog').addEventListener('close', () => { turn++; });
  $('photoBack').addEventListener('click', closePicker);
  $('photoOk').addEventListener('click', () => choose(editing.id));
  $('photoDrop').addEventListener('click', () => { editing.id = null; closePicker(); render(); });

  $('photoFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    reset();
    const mine = turn;
    $('photoStatus').textContent = '読み取っています…';
    try {
      const img = await loadImage(file);
      if (mine !== turn) return;
      image = img;
      const c = $('photoCanvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d').putImageData(img, 0, 0);
      $('photoBoxes').replaceChildren();
      $('photoStage').hidden = false;
      const found = await ask({ job: 'recognize', image: img, learned: learnedList() });
      if (mine !== turn) return;
      boxes = found;
      render();
    } catch (err) {
      if (mine !== turn) return;
      console.error(err);
      $('photoStatus').textContent = image ? '読み取れませんでした。ページを開き直してから、もう一度お試しください。' : 'この画像は開けませんでした。別の写真を選んでください。';
    }
    $('photoFile').parentElement.classList.add('again');
    $('photoPick').textContent = '撮り直す・別の写真を選ぶ';
  });

  $('photoApply').addEventListener('click', async () => {
    const use = boxes.filter((b) => b.id && b.sure), fixed = use.filter((b) => b.fixed), img = image;
    give(use.map((b) => b.id));
    $('photoDialog').close();
    if (!fixed.length) return;
    try { // 直した札の見た目を覚え、次から見分けやすくする
      const store = readLearned();
      for (const b of fixed) store[b.id] = btoa(String.fromCharCode(...await ask({ job: 'sample', image: img, quad: b.quad, id: b.id })));
      localStorage.setItem(KEY, JSON.stringify(store));
    } catch (err) { console.warn('見本を保存できませんでした', err); }
  });
})();
