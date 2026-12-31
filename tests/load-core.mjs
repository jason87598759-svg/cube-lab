// 把瀏覽器用的核心程式（一般 script）載入 node 測試環境
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export function loadCore(files = ['cube-core.js']) {
  const ctx = { console };
  vm.createContext(ctx);
  for (const f of files) vm.runInContext(readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
  return ctx;
}
