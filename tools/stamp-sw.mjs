// 依照網站檔案內容計算版本號，寫進 sw.js：node tools/stamp-sw.mjs
// 檔案有改，版本號就會變，手機上就會跳出「有新版本」提示。
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const swPath = path.join(root, 'sw.js');
/* 文字檔忽略換行差異（Windows 的 CRLF 和網站上的 LF 算出同一個版本） */
const text = s => s.replace(/\r\n/g, '\n');
function content(f) {
  const d = readFileSync(path.join(root, f));
  return /\.(png|jpg|ico)$/.test(f) ? d : Buffer.from(text(d.toString('utf8')));
}
export function computeVersion() {
  const sw = text(readFileSync(swPath, 'utf8'));
  const files = JSON.parse(/const APP_FILES = (\[[\s\S]*?\]);/.exec(sw)[1].replace(/'/g, '"'));
  const h = createHash('sha256');
  for (const f of files) if (f !== './') h.update(f).update(content(f));
  h.update(sw.replace(/const VERSION = '[^']*';/, ''));
  return h.digest('hex').slice(0, 12);
}
export function currentVersion() { return /const VERSION = '([^']*)';/.exec(readFileSync(swPath, 'utf8'))[1]; }
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const v = computeVersion();
  writeFileSync(swPath, readFileSync(swPath, 'utf8').replace(/const VERSION = '[^']*';/, `const VERSION = '${v}';`));
  console.log('sw.js 版本：' + v);
}
