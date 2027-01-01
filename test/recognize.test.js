const test = require('node:test');
const assert = require('node:assert');
const { CARDS } = require('../score.js');
const R = require('../recognize.js');
const templates = require('../templates.js');

const rgb = Object.fromEntries(Object.entries(templates).map(([id, b]) => [id, Buffer.from(b, 'base64')]));
const model = R.buildModel(Object.entries(rgb).map(([id, v]) => ({ id: id.split('~')[0], rgb: v })));

// 見本を3倍にして、無地の机に少し傾けて並べた写真を作る
function photo(ids, { angle = 0.06, upsideDown = [] } = {}) {
  const K = 3, cw = R.TW * K, ch = R.TH * K, cols = 4, width = 620, height = 40 + Math.ceil(ids.length / cols) * (ch + 30) + 40;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) { data[i] = 176; data[i + 1] = 150; data[i + 2] = 112; data[i + 3] = 255; }
  ids.forEach((id, n) => {
    const cx = 100 + (n % cols) * (cw + 42), cy = 40 + ch / 2 + Math.floor(n / cols) * (ch + 30);
    const a = angle * (n % 2 ? 1 : -1) + (upsideDown.includes(id) ? Math.PI : 0), c = Math.cos(a), s = Math.sin(a);
    for (let y = -ch; y < ch; y++) for (let x = -ch; x < ch; x++) {
      const u = Math.floor((x * c + y * s + cw / 2) / K), v = Math.floor((-x * s + y * c + ch / 2) / K);
      if (u < 0 || v < 0 || u >= R.TW || v >= R.TH) continue;
      const o = ((cy + y | 0) * width + (cx + x | 0)) * 4, t = (v * R.TW + u) * 3;
      for (let k = 0; k < 3; k++) data[o + k] = rgb[id][t + k] * [0.9, 0.82, 0.7][k]; // 電球色の照明
    }
  });
  return { width, height, data };
}

test('見本は48枚すべてそろっている', () => {
  assert.deepEqual(model.map((m) => m.id).sort(), CARDS.map((c) => c.id).sort());
});

test('並べた札を読み取る（上下逆さまの札を含む）', () => {
  const ids = ['01-hikari', '02-tane', '03-tanzaku', '04-tane', '06-tanzaku', '08-hikari', '09-tane', '10-tane', '11-hikari', '11-kasu', '12-hikari', '07-tane'];
  const got = R.recognize(photo(ids, { upsideDown: ['02-tane', '11-hikari'] }), model);
  assert.deepEqual(got.map((g) => g.id).sort(), ids.slice().sort());
  assert.ok(got.every((g) => g.sure));
});

test('札のない写真からは何も読み取らない', () => {
  assert.deepEqual(R.recognize(photo([]), model), []);
});

test('正した札を見本として切り出せる', () => {
  const img = photo(['02-tane', '05-tane'], { upsideDown: ['05-tane'] });
  for (const g of R.recognize(img, model)) {
    const sample = R.makeSample(img, g.quad, g.id, model);
    assert.equal(sample.length, R.TW * R.TH * 3);
    const again = R.recognize(img, R.buildModel([...Object.entries(rgb).map(([id, v]) => ({ id: id.split('~')[0], rgb: v })), { id: g.id, rgb: sample }]));
    assert.ok(again.find((x) => x.id === g.id).score >= g.score - 0.001);
  }
});
