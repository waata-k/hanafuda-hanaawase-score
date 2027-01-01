// 部品の中身から版番号を作り、index.html の読み込み先に付ける。
// ブラウザに残った古い部品と新しい画面が混ざって動かなくなるのを防ぐ。公開前に実行する。
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.join(__dirname, '..');
const FILES = ['style.css', 'score.js', 'app.js', 'photo.js', 'photo-worker.js', 'recognize.js', 'templates.js'];
function stamped() {
  const hash = crypto.createHash('sha256');
  FILES.forEach((f) => hash.update(fs.readFileSync(path.join(root, f))));
  const v = hash.digest('hex').slice(0, 10);
  return fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/((?:src|href)="[\w-]+\.(?:js|css))(?:\?v=\w+)?"/g, `$1?v=${v}"`);
}
if (require.main === module) fs.writeFileSync(path.join(root, 'index.html'), stamped());
module.exports = { stamped };
