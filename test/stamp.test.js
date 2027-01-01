const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { stamped } = require('../tools/stamp.js');

test('部品の版番号が最新になっている（node tools/stamp.js で更新）', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  assert.equal(html, stamped());
  assert.equal((html.match(/\?v=\w{10}"/g) || []).length, 4);
});
