// 檢查離線快取設定：node tests/sw.test.mjs
// 1. index.html 用到的本地檔案都有列進 sw.js  2. sw.js 的版本號和檔案內容一致（忘了更新會失敗）
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeVersion, currentVersion } from '../tools/stamp-sw.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(path.join(root, 'index.html'), 'utf8');
const sw = readFileSync(path.join(root, 'sw.js'), 'utf8');
let fail = 0;
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fail++; };
const refs = [...html.matchAll(/(?:src|href)="([^"#:]+)"/g)].map(m => m[1]);
for (const r of refs) ok(sw.includes(`'${r}'`), `sw.js 有快取 ${r}`);
const cdn = [...html.matchAll(/"three(?:\/addons\/)?": "([^"]+)"/g)].map(m => m[1]);
const swCdn = /const CDN = '([^']+)'/.exec(sw)[1];
ok(cdn.length === 2 && cdn.every(u => u.startsWith(swCdn)), 'three.js 版本和 sw.js 一致');
ok(currentVersion() === computeVersion(), `sw.js 版本號已更新（目前 ${currentVersion()}，應為 ${computeVersion()}；請執行 node tools/stamp-sw.mjs）`);
process.exit(fail ? 1 : 0);
