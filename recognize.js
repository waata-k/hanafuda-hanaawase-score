// 写真から花札を見つけて見分ける。通信も外部ライブラリも使わず、画素データだけを扱う。
// image: { width, height, data }（RGBA の並び。canvas の ImageData と同じ形）
(function (root) {
  'use strict';

  // ---- 1. 背景と札の分離 ----
  function planes(img) {
    const n = img.width * img.height, d = img.data;
    const L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      L[i] = (d[j] + 2 * d[j + 1] + d[j + 2]) / 4;
      A[i] = d[j] - d[j + 1];
      B[i] = (d[j] + d[j + 1]) / 2 - d[j + 2];
    }
    return { L, A, B };
  }
  function blur(src, w, h) {
    const t = new Float32Array(src.length), o = new Float32Array(src.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      t[i] = (src[x ? i - 1 : i] + 2 * src[i] + src[x < w - 1 ? i + 1 : i]) / 4;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      o[i] = (t[y ? i - w : i] + 2 * t[i] + t[y < h - 1 ? i + w : i]) / 4;
    }
    return o;
  }

  // 画像の外周に多い色を「背景の色」とみなす
  function colorMasks(p, w, h) {
    const N = 24, n = w * h, bin = new Int32Array(n), hist = new Float32Array(N * N * N);
    const q = (v, lo, span) => Math.max(0, Math.min(N - 1, ((v - lo) / span * N) | 0));
    for (let i = 0; i < n; i++) bin[i] = (q(p.L[i], 0, 256) * N + q(p.A[i], -128, 320)) * N + q(p.B[i], -128, 320);
    const m = Math.round(Math.min(w, h) * 0.05);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (y < m || y >= h - m || x < m || x >= w - m) hist[bin[y * w + x]]++;
    }
    const sm = new Float32Array(hist.length);
    for (let a = 1; a < N - 1; a++) for (let b = 1; b < N - 1; b++) for (let c = 1; c < N - 1; c++) {
      let s = 0;
      for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) s += hist[((a + i) * N + b + j) * N + c + k];
      sm[(a * N + b) * N + c] = s;
    }
    const order = Array.from(hist.keys()).filter((i) => hist[i] > 0).sort((i, j) => sm[j] - sm[i]);
    const total = order.reduce((s, i) => s + hist[i], 0);
    return [0.8, 0.9, 0.96, 0.99].map((cover) => {
      const bg = new Uint8Array(hist.length);
      let acc = 0;
      for (const i of order) { if (acc > cover * total) break; acc += hist[i]; bg[i] = 1; }
      const open = new Uint8Array(n);
      for (let i = 0; i < n; i++) open[i] = bg[bin[i]];
      return open;
    });
  }
  // 明るさがなだらかに変わる背景向け: 輪郭の弱い所をたどって外側から塗る
  function edgeMasks(p, w, h) {
    const n = w * h, g = new Float32Array(n);
    for (const c of [p.L, p.A, p.B]) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      g[i] = Math.max(g[i], Math.hypot(c[i + 1] - c[i - 1], c[i + w] - c[i - w]));
    }
    return [10, 18, 30, 48].map((t) => {
      const open = new Uint8Array(n);
      for (let i = 0; i < n; i++) open[i] = g[i] < t ? 1 : 0;
      return open;
    });
  }
  // open（背景らしい画素）を外周からたどり、届かない所を物体とする。erode で細いつながりを切る。
  function components(open, w, h, erode) {
    const n = w * h, out = new Uint8Array(n), stack = new Int32Array(n);
    let sp = 0;
    const push = (i) => { if (open[i] && !out[i]) { out[i] = 1; stack[sp++] = i; } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (sp) {
      const i = stack[--sp], x = i % w;
      if (x) push(i - 1);
      if (x < w - 1) push(i + 1);
      if (i >= w) push(i - w);
      if (i < n - w) push(i + w);
    }
    let obj = out.map((v) => 1 - v);
    for (let e = 0; e < erode; e++) {
      const t = new Uint8Array(n);
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        t[i] = obj[i] & obj[i - 1] & obj[i + 1] & obj[i - w] & obj[i + w];
      }
      obj = t;
    }
    const list = [];
    for (let s = 0; s < n; s++) {
      if (!obj[s]) continue;
      obj[s] = 0; stack[sp++] = s;
      let area = 0;
      const lo = new Map(), hi = new Map(); // 行ごとの左端・右端だけ残せば凸包には十分
      while (sp) {
        const i = stack[--sp], x = i % w, y = (i - x) / w;
        area++;
        if (!lo.has(y) || x < lo.get(y)) lo.set(y, x);
        if (!hi.has(y) || x > hi.get(y)) hi.set(y, x);
        for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < n && obj[j]) { obj[j] = 0; stack[sp++] = j; }
      }
      if (area > n * 0.0012 && area < n * 0.7) {
        const pts = [];
        lo.forEach((x, y) => pts.push([x, y]));
        hi.forEach((x, y) => pts.push([x + 1, y], [x + 1, y + 1]));
        lo.forEach((x, y) => pts.push([x, y + 1]));
        list.push({ area, pts });
      }
    }
    return list;
  }

  // ---- 2. 四角形の当てはめ ----
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const polyArea = (p) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - a[1] * b[0]; }, 0)) / 2;
  function hull(pts) {
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = (list) => {
      const r = [];
      for (const p of list) { while (r.length > 1 && cross(r[r.length - 2], r[r.length - 1], p) <= 0) r.pop(); r.push(p); }
      r.pop();
      return r;
    };
    return half(pts).concat(half(pts.slice().reverse()));
  }
  // 凸包の辺を、増える面積が最小のものから消して四角形にする
  function toQuad(poly) {
    poly = poly.slice();
    while (poly.length > 4) {
      let best = null;
      const n = poly.length;
      for (let i = 0; i < n; i++) {
        const a = poly[(i + n - 1) % n], b = poly[i], c = poly[(i + 1) % n], d = poly[(i + 2) % n];
        const r = [b[0] - a[0], b[1] - a[1]], s = [c[0] - d[0], c[1] - d[1]];
        const den = r[0] * s[1] - r[1] * s[0];
        if (Math.abs(den) < 1e-9) continue;
        const t = ((d[0] - a[0]) * s[1] - (d[1] - a[1]) * s[0]) / den, u = ((d[0] - a[0]) * r[1] - (d[1] - a[1]) * r[0]) / den;
        if (t < 1 || u < 1) continue;
        const x = [a[0] + t * r[0], a[1] + t * r[1]];
        const add = Math.abs(cross(b, c, x)) / 2;
        if (!best || add < best.add) best = { add, i, x };
      }
      if (!best) return null;
      poly[best.i] = best.x;
      poly.splice((best.i + 1) % n, 1);
    }
    return poly.length === 4 ? poly : null;
  }
  function expand(q, by) {
    const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
    return q.map(([x, y]) => { const d = Math.hypot(x - cx, y - cy) || 1; return [x + (x - cx) / d * by * 1.4, y + (y - cy) / d * by * 1.4]; });
  }
  // 単位正方形 → 四角形の射影変換
  function homography(q) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
    const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
    const den = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / den, hh = (dx1 * sy - sx * dy1) / den;
    const a = x1 - x0 + g * x1, b = x3 - x0 + hh * x3, d = y1 - y0 + g * y1, e = y3 - y0 + hh * y3;
    return (u, v) => { const z = g * u + hh * v + 1; return [(a * u + b * v + x0) / z, (d * u + e * v + y0) / z]; };
  }
  // くっついて並んだ札は、縦横の比から枚数を推定して等分する
  function splits(q) {
    const w = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2, h = (dist(q[1], q[2]) + dist(q[0], q[3])) / 2;
    const map = homography(q), out = [];
    for (let nx = 1; nx <= 10; nx++) for (let ny = 1; ny <= 6; ny++) {
      const r = (w / nx) / (h / ny);
      const portrait = r > 0.45 && r < 0.84, landscape = 1 / r > 0.45 && 1 / r < 0.84;
      if (!portrait && !landscape) continue;
      if (nx * ny > 1 && (r < 1 ? r < 0.54 || r > 0.7 : 1 / r < 0.54 || 1 / r > 0.7)) continue;
      const cells = [];
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const c = [map(i / nx, j / ny), map((i + 1) / nx, j / ny), map((i + 1) / nx, (j + 1) / ny), map(i / nx, (j + 1) / ny)];
        cells.push(portrait ? c : [c[1], c[2], c[3], c[0]]); // 短い辺が上になる向きにそろえる
      }
      out.push(cells);
    }
    return out;
  }

  // ---- 3. 見分けるための特徴量 ----
  const TW = 32, TH = 52, CELL = 4, CX = TW / CELL, CY = TH / CELL, ORI = 8;
  const DIM = CX * CY * (ORI + 3);
  // view: なめらかにした縮小画像 { w, h, rgb, scale }
  function makeView(img) {
    const s = shrink(img, 2), p = [0, 1, 2].map((k) => {
      const c = new Float32Array(s.width * s.height);
      for (let i = 0; i < c.length; i++) c[i] = s.data[i * 4 + k];
      return blur(c, s.width, s.height);
    });
    return { w: s.width, h: s.height, p, scale: 0.5 };
  }
  const buf = new Float32Array(TW * TH * 3);
  function sample(view, q, flip) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q, { w, h, p, scale } = view;
    const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
    const den = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / den, hh = (dx1 * sy - sx * dy1) / den;
    const a = x1 - x0 + g * x1, b = x3 - x0 + hh * x3, d = y1 - y0 + g * y1, e = y3 - y0 + hh * y3;
    for (let y = 0, o = 0; y < TH; y++) for (let x = 0; x < TW; x++, o += 3) {
      let u = (x + 0.5) / TW, v = (y + 0.5) / TH;
      if (flip) { u = 1 - u; v = 1 - v; }
      const z = scale / (g * u + hh * v + 1);
      const px = Math.max(0, Math.min(w - 1, ((a * u + b * v + x0) * z) | 0)), py = Math.max(0, Math.min(h - 1, ((d * u + e * v + y0) * z) | 0));
      const j = py * w + px;
      buf[o] = p[0][j]; buf[o + 1] = p[1][j]; buf[o + 2] = p[2][j];
    }
    return buf;
  }
  const norm = new Float32Array(TW * TH * 3), count = new Int32Array(256);
  function describe(rgb) {
    // 照明の色と強さをそろえる（明るい側を白、暗い側を黒とみなす）
    const n = TW * TH, c = norm;
    for (let k = 0; k < 3; k++) {
      count.fill(0);
      for (let i = k; i < n * 3; i += 3) count[rgb[i] | 0]++;
      let acc = 0, lo = -1, hi = 255;
      for (let v = 0; v < 256; v++) { acc += count[v]; if (lo < 0 && acc > n * 0.04) lo = v; if (acc > n * 0.92) { hi = v; break; } }
      hi = Math.max(hi, lo + 40);
      for (let i = k; i < n * 3; i += 3) c[i] = Math.max(0, Math.min(1.1, (rgb[i] - lo) / (hi - lo)));
    }
    const f = new Float32Array(DIM), hogN = CX * CY * ORI;
    const lum = (x, y) => { const i = (y * TW + x) * 3; return (c[i] + 2 * c[i + 1] + c[i + 2]) / 4; };
    for (let y = 1; y < TH - 1; y++) for (let x = 1; x < TW - 1; x++) {
      const gx = lum(x + 1, y) - lum(x - 1, y), gy = lum(x, y + 1) - lum(x, y - 1), m = Math.hypot(gx, gy);
      if (m < 0.06) continue;
      const o = Math.floor(((Math.atan2(gy, gx) + Math.PI) % Math.PI) / Math.PI * ORI) % ORI;
      const fx = (x + 0.5) / CELL - 0.5, fy = (y + 0.5) / CELL - 0.5, ix = Math.floor(fx), iy = Math.floor(fy);
      for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
        const X = ix + a, Y = iy + b;
        if (X < 0 || Y < 0 || X >= CX || Y >= CY) continue;
        f[(Y * CX + X) * ORI + o] += m * (a ? fx - ix : 1 - fx + ix) * (b ? fy - iy : 1 - fy + iy);
      }
    }
    let s = 0;
    for (let i = 0; i < hogN; i++) { f[i] = Math.sqrt(f[i]); s += f[i] * f[i]; }
    s = Math.sqrt(s) || 1;
    for (let i = 0; i < hogN; i++) f[i] = f[i] / s * W_HOG;
    // 色: 明るさ・赤み・黄みをマスごとに平均
    for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
      const i = (y * TW + x) * 3, o = hogN + (((y / CELL) | 0) * CX + ((x / CELL) | 0)) * 3;
      f[o] += (c[i] + 2 * c[i + 1] + c[i + 2]) / 4; f[o + 1] += 1.3 * (c[i] - c[i + 1]); f[o + 2] += 0.6 * ((c[i] + c[i + 1]) / 2 - c[i + 2]);
    }
    for (let k = 0; k < 3; k++) {
      let mean = 0;
      for (let i = hogN + k; i < DIM; i += 3) { f[i] /= CELL * CELL; mean += f[i]; }
      mean /= CX * CY;
      for (let i = hogN + k; i < DIM; i += 3) f[i] -= mean;
    }
    s = 0;
    for (let i = hogN; i < DIM; i++) s += f[i] * f[i];
    s = Math.sqrt(s) || 1;
    for (let i = hogN; i < DIM; i++) f[i] = f[i] / s * W_COL;
    return f;
  }
  const W_HOG = Math.sqrt(0.5), W_COL = Math.sqrt(0.5);
  // templates: [{ id, rgb: 32×52×3 の配列 }]
  function buildModel(templates) {
    // 同じ札の見本が複数あってもよい（利用者の札から覚えた見本を足せる）
    const byId = new Map();
    for (const t of templates) {
      if (!byId.has(t.id)) byId.set(t.id, { id: t.id, fs: [] });
      byId.get(t.id).fs.push(describe(Float32Array.from(t.rgb)));
    }
    const model = Array.from(byId.values()), all = model.flatMap((m) => m.fs);
    model.coarse = new Float32Array(all.length * PD);
    all.forEach((f, i) => model.coarse.set(pool(f), i * PD));
    return model;
  }

  // 絵を6つの部分に分け、部分ごとに1マスまでのずれを許して比べる。メーカーごとの絵の違いを吸収する。
  const HN = CX * CY * ORI;
  const PARTS = [];
  for (const [y0, y1] of [[0, 5], [4, 9], [8, 13]]) for (const [x0, x1] of [[0, 4], [4, 8]]) PARTS.push([x0, x1, y0, y1]);
  function partScore(f, g) {
    let total = 0;
    for (const [x0, x1, y0, y1] of PARTS) {
      let best = -1;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        let h = 0, hf = 0, hg = 0, c = 0, cf = 0, cg = 0;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
          const X = x + dx, Y = y + dy;
          if (X < 0 || Y < 0 || X >= CX || Y >= CY) continue;
          const a = (y * CX + x), b = (Y * CX + X);
          for (let k = 0; k < ORI; k++) { const p = f[a * ORI + k], q = g[b * ORI + k]; h += p * q; hf += p * p; hg += q * q; }
          for (let k = 0; k < 3; k++) { const p = f[HN + a * 3 + k], q = g[HN + b * 3 + k]; c += p * q; cf += p * p; cg += q * q; }
        }
        const s = 0.5 * h / (Math.sqrt(hf * hg) + 0.02) + 0.5 * c / (Math.sqrt(cf * cg) + 0.02) - (dx || dy ? 0.01 : 0);
        if (s > best) best = s;
      }
      total += best;
    }
    return total / PARTS.length;
  }
  function rescore(view, quad, model, scores) {
    const out = new Float32Array(model.length).fill(-1);
    for (const flip of [false, true]) {
      const f = describe(sample(view, quad, flip)).slice();
      model.forEach((m, t) => { for (const g of m.fs) out[t] = Math.max(out[t], partScore(f, g)); });
    }
    return out.map((v, i) => (v + scores[i]) / 2);
  }
  function similar(view, quad, flip, model) {
    const f = describe(sample(view, quad, flip));
    return Float32Array.from(model, (m) => {
      let top = -1;
      for (const g of m.fs) {
        let s = 0;
        for (let i = 0; i < DIM; i++) s += f[i] * g[i];
        if (s > top) top = s;
      }
      return top;
    });
  }
  // 勾配の向きは180度回しても同じなので、逆さの特徴量はマスの並べ替えだけで作れる
  function turned(f) {
    const r = new Float32Array(DIM), n = CX * CY;
    for (let c = 0; c < n; c++) {
      const d = n - 1 - c;
      for (let k = 0; k < ORI; k++) r[d * ORI + k] = f[c * ORI + k];
      for (let k = 0; k < 3; k++) r[HN + d * 3 + k] = f[HN + c * 3 + k];
    }
    return r;
  }
  // 粗い探索用: 2×2マスをまとめた小さな特徴量
  const PX = CX / 2, PY = Math.ceil(CY / 2), PD = PX * PY * (ORI + 3);
  function pool(f) {
    const r = new Float32Array(PD);
    for (let y = 0; y < CY; y++) for (let x = 0; x < CX; x++) {
      const c = y * CX + x, o = ((y >> 1) * PX + (x >> 1)) * (ORI + 3);
      for (let k = 0; k < ORI; k++) r[o + k] += f[c * ORI + k];
      for (let k = 0; k < 3; k++) r[o + ORI + k] += f[HN + c * 3 + k];
    }
    for (const [a, b] of [[0, ORI], [ORI, ORI + 3]]) {
      let s = 0;
      for (let o = 0; o < PD; o += ORI + 3) for (let k = a; k < b; k++) s += r[o + k] * r[o + k];
      s = Math.sqrt(s * 2) || 1;
      for (let o = 0; o < PD; o += ORI + 3) for (let k = a; k < b; k++) r[o + k] /= s;
    }
    return r;
  }
  function glance(view, quad, model) {
    const f = describe(sample(view, quad, false)), c = model.coarse;
    let top = -1;
    for (const p of [pool(f), pool(turned(f))]) for (let o = 0; o < c.length; o += PD) {
      let s = 0;
      for (let i = 0; i < PD; i++) s += p[i] * c[o + i];
      if (s > top) top = s;
    }
    return top;
  }
  function match(view, quad, model) {
    const a = similar(view, quad, false, model), b = similar(view, quad, true, model);
    const scores = a.map((v, i) => Math.max(v, b[i]));
    return { scores, top: Math.max(...scores) };
  }
  // 枠を少しずつ動かし、見本と一番よく合う位置に寄せる
  const MOVES = (() => {
    const m = [];
    for (const s of [-1, 1]) {
      m.push(() => [s, 0], () => [0, s], (u, v) => [u * s, v * s], (u, v) => [u * s, 0], (u, v) => [0, v * s], (u, v) => [-v * s, u * s]);
      for (let k = 0; k < 4; k++) m.push((u, v, i) => (i === k ? [s * 1.5 * u, s * 1.5 * v] : [0, 0]));
    }
    return m;
  })();
  const UV = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  function refine(view, quad, model, steps) {
    const start = [false, true].map((flip) => similar(view, quad, flip, model));
    const flip = Math.max(...start[1]) > Math.max(...start[0]), base = start[flip ? 1 : 0];
    const few = Array.from(base.keys()).sort((i, j) => base[j] - base[i]).slice(0, 6).map((i) => model[i]);
    let q = quad, best = Math.max(...base);
    for (const step of steps) for (let round = 0; round < 3; round++) {
      let better = null;
      const ex = [(q[1][0] - q[0][0]) * step, (q[1][1] - q[0][1]) * step], ey = [(q[3][0] - q[0][0]) * step * 0.62, (q[3][1] - q[0][1]) * step * 0.62];
      for (const mv of MOVES) {
        const t = q.map((p, i) => { const [a, b] = mv(UV[i][0], UV[i][1], i); return [p[0] + a * ex[0] + b * ey[0], p[1] + a * ex[1] + b * ey[1]]; });
        const r = Math.max(...similar(view, t, flip, few));
        if (r > (better ? better.r : best) + 0.001) better = { t, r };
      }
      if (!better) break;
      q = better.t; best = better.r;
    }
    return { quad: q, scores: match(view, q, model).scores, top: best };
  }

  // ---- 4. 48枚は1枚ずつしかない、という条件で割り当てる（ハンガリー法） ----
  function assign(cost) {
    const n = cost.length, m = n ? cost[0].length : 0;
    const u = new Float64Array(n + 1), v = new Float64Array(m + 1), p = new Int32Array(m + 1), way = new Int32Array(m + 1);
    for (let i = 1; i <= n; i++) {
      p[0] = i;
      let j0 = 0;
      const minv = new Float64Array(m + 1).fill(Infinity), used = new Uint8Array(m + 1);
      do {
        used[j0] = 1;
        const i0 = p[j0];
        let delta = Infinity, j1 = 0;
        for (let j = 1; j <= m; j++) if (!used[j]) {
          const c = cost[i0 - 1][j - 1] - u[i0] - v[j];
          if (c < minv[j]) { minv[j] = c; way[j] = j0; }
          if (minv[j] < delta) { delta = minv[j]; j1 = j; }
        }
        for (let j = 0; j <= m; j++) if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
        j0 = j1;
      } while (p[j0]);
      do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
    }
    const res = new Array(n).fill(-1);
    for (let j = 1; j <= m; j++) if (p[j]) res[p[j] - 1] = j - 1;
    return res;
  }

  const sameValue = (a, b) => a.replace(/\d$/, '') === b.replace(/\d$/, ''); // 同じ月のカスは得点上区別不要
  const MIN_SCORE = 0.6, SURE_SCORE = 0.68, SURE_MARGIN = 0.05;

  function inside(q, p) {
    let sign = 0;
    for (let i = 0; i < 4; i++) { const c = cross(q[i], q[(i + 1) % 4], p); if (c) { if (sign && Math.sign(c) !== sign) return false; sign = Math.sign(c); } }
    return true;
  }
  const center = (q) => [(q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4];

  function shrink(img, f) {
    const w = (img.width / f) | 0, h = (img.height / f) | 0, data = new Uint8ClampedArray(w * h * 4), d = img.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) {
      let s = 0;
      for (let b = 0; b < f; b++) for (let a = 0; a < f; a++) s += d[((y * f + b) * img.width + x * f + a) * 4 + k];
      data[(y * w + x) * 4 + k] = s / (f * f);
    }
    return { width: w, height: h, data };
  }

  function findQuads(full) {
    const groups = [], seen = new Set();
    // f: 縮小率、soft: 追加のぼかし回数（木目や布目をならす）、erodes: 切り離しの強さ
    for (const { f, soft, erodes } of [{ f: 2, soft: 0, erodes: [1, 3] }, { f: 2, soft: 3, erodes: [1, 3, 5] }, { f: 3, soft: 3, erodes: [1, 3] }]) {
      const img = shrink(full, f), { width: w, height: h } = img, p = planes(img);
      for (const k of ['L', 'A', 'B']) for (let i = 0; i <= soft; i++) p[k] = blur(p[k], w, h);
      for (const open of colorMasks(p, w, h).concat(edgeMasks(p, w, h))) for (const e of erodes) for (const c of components(open, w, h, e)) {
        const q = toQuad(hull(c.pts));
        if (!q) continue;
        const fill = c.area / polyArea(q);
        if (fill < 0.8) continue;
        const big = expand(q, e).map(([x, y]) => [x * f, y * f]), key = big.flat().map((v) => Math.round(v / 5)).join();
        if (seen.has(key)) continue;
        seen.add(key);
        for (const cells of splits(big)) groups.push({ cells, fill });
      }
    }
    return groups;
  }

  // 札の中の明暗・赤みの差。木目や布の模様は札より差が小さい
  function contrast(view, q) {
    const b = sample(view, q, false), v = [], c = [];
    for (let i = 0; i < b.length; i += 9) { v.push((b[i] + 2 * b[i + 1] + b[i + 2]) / 4); c.push(b[i] - b[i + 1]); }
    const range = (l) => { l.sort((x, y) => x - y); return l[(l.length * 0.92) | 0] - l[(l.length * 0.06) | 0]; };
    return Math.max(range(v), 0.9 * range(c));
  }
  // a の面積のうち b に重なる割合（5×5 点で概算）
  function covered(a, b) {
    const map = homography(a);
    let n = 0;
    for (let i = 0; i < 25; i++) if (inside(b, map(((i % 5) + 0.5) / 5, (((i / 5) | 0) + 0.5) / 5))) n++;
    return n / 25;
  }
  const overlaps = (a, b) => dist(center(a), center(b)) < dist(a[0], a[2]) + dist(b[0], b[2]) && Math.max(covered(a, b), covered(b, a)) > 0.22;
  const okShape = (q) => {
    const r = (dist(q[0], q[1]) + dist(q[3], q[2])) / (dist(q[1], q[2]) + dist(q[0], q[3]));
    return r > 0.42 && r < 0.9;
  };
  function marginOf(scores, model) {
    let t = 0, rival = -1;
    scores.forEach((s, i) => { if (s > scores[t]) t = i; });
    scores.forEach((s, i) => { if (!sameValue(model[i].id, model[t].id) && s > rival) rival = s; });
    return scores[t] - rival;
  }
  // 重なる候補の中から良いものだけを残す
  function suppress(list) {
    const kept = [];
    for (const c of list.sort((a, b) => b.rank - a.rank)) if (!kept.some((k) => overlaps(k.quad, c.quad))) kept.push(c);
    return kept;
  }

  // 粗い点数で上位に絞り、精密に採点し直す
  function shortlist(view, list, model, floor, max) {
    return list.sort((a, b) => b.rank - a.rank).slice(0, max)
      .map((c) => Object.assign(c, { rank: match(view, c.quad, model).top - (c.cost || 0) })).filter((c) => c.rank > floor);
  }

  function recognize(img, model) {
    const view = makeView(img), total = img.width * img.height;
    // (1) 輪郭から見つけた四角を粗く採点する
    const cands = [];
    for (const g of findQuads(img)) {
      if (polyArea(g.cells[0]) < total * 0.0012) continue;
      const sc = g.cells.map((q) => glance(view, q, model)), mean = sc.reduce((a, b) => a + b, 0) / sc.length;
      if (g.cells.length > 1 && mean < 0.62) continue;
      g.cells.forEach((q, i) => { if (okShape(q)) cands.push({ quad: q, rank: sc[i], cost: g.cells.length > 1 ? 0.04 : 0, area: polyArea(q) }); });
    }
    const polish = (c, steps) => { const r = refine(view, c.quad, model, steps); return { quad: r.quad, scores: r.scores, rank: r.top, area: polyArea(r.quad), margin: marginOf(r.scores, model) }; };
    const first = suppress(shortlist(view, cands, model, 0.5, 900)).slice(0, 70).map((c) => polish(c, [0.06, 0.025])).filter((c) => okShape(c.quad));
    // (2) 確かな札の大きさと向きを手がかりに、残りの場所を絵柄で探す
    const seeds = first.filter((c) => c.rank > 0.68 && c.margin > 0.06);
    if (!seeds.length) return finish(view, first, model);
    const near = (pt) => seeds.reduce((a, b) => (dist(center(a.quad), pt) <= dist(center(b.quad), pt) ? a : b));
    const areas = seeds.map((c) => c.area).sort((x, y) => x - y), med = areas[areas.length >> 1];
    const solid = seeds.filter((c) => c.area > med * 0.55 && c.area < med * 1.8);
    const cs = seeds.map((c) => contrast(view, c.quad)).sort((a, b) => a - b), need = cs[cs.length >> 1] * 0.55;
    const found = [];
    const side = Math.sqrt(med * 0.61), step = side * 0.16;
    for (let y = side * 0.6; y < img.height - side * 0.6; y += step) for (let x = side * 0.4; x < img.width - side * 0.4; x += step) {
      const pt = [x, y];
      if (solid.some((c) => inside(c.quad, pt))) continue;
      const s = near(pt), o = center(s.quad), q = s.quad.map((p) => [p[0] - o[0] + x, p[1] - o[1] + y]);
      if (solid.some((c) => overlaps(q, c.quad)) || contrast(view, q) < need) continue;
      const r = glance(view, q, model);
      if (r > 0.52) found.push({ quad: q, rank: r, area: s.area });
    }
    const second = suppress(shortlist(view, found, model, 0.48, 900)).slice(0, 60).map((c) => polish(c, [0.08, 0.04, 0.02]));
    return finish(view, first.concat(second).filter((c) => contrast(view, c.quad) > need), model, med);
  }
  function finish(view, list, model, med) {
    if (med) list = list.filter((c) => c.area > med * 0.5 && c.area < med * 2);
    const kept = suppress(list.filter((c) => c.rank > MIN_SCORE && okShape(c.quad))).slice(0, model.length);
    kept.forEach((c) => { c.scores = rescore(view, c.quad, model, c.scores); });
    const pick = assign(kept.map((c) => Array.from(c.scores, (s) => 1 - s)));
    return kept.map((c, i) => {
      const t = pick[i], id = model[t].id, score = c.scores[t];
      let rival = -1;
      model.forEach((m, j) => { if (!sameValue(m.id, id) && c.scores[j] > rival) rival = c.scores[j]; });
      return { id, quad: c.quad, score, margin: score - rival, sure: score >= SURE_SCORE && score - rival >= SURE_MARGIN };
    }).filter((r) => r.score > 0.55);
  }

  // 利用者が正した札を、次から使える見本（32×52×3）として切り出す
  function makeSample(img, quad, id, model) {
    const view = makeView(img), m = [model.find((x) => x.id === id)];
    const flip = similar(view, quad, true, m)[0] > similar(view, quad, false, m)[0];
    return Uint8Array.from(sample(view, quad, flip));
  }

  const api = { TW, TH, buildModel, recognize, makeSample };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HanafudaPhoto = api;
})(typeof self !== 'undefined' ? self : this);
