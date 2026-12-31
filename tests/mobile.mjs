// 手機版測試（390×844、觸控）：PW_DIR=<playwright-core 資料夾> node tests/mobile.mjs [截圖資料夾]
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
const require = createRequire(path.join(process.env.PW_DIR, 'package.json'));
const { chromium } = require('playwright-core');
const here = path.dirname(fileURLToPath(import.meta.url));
const shots = process.argv[2] || path.join(here, '..', '.shots', 'mobile');
fs.mkdirSync(shots, { recursive: true });
const exe = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const { server, url } = await serve();
const browser = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
let fail = 0;
const ok = (c, msg) => { console.log((c ? '✓ ' : '✗ ') + msg); if (!c) fail++; };
const shot = name => page.screenshot({ path: path.join(shots, name + '.png') });
const idle = () => page.waitForFunction(() => !window.__app.viewer.busy, null, { timeout: 120000 });
/* 檢查畫面沒有左右超出、可點的按鈕夠大 */
async function layoutCheck(label) {
  const r = await page.evaluate(() => {
    const W = innerWidth, over = [];
    document.querySelectorAll('.page.on *, .topbar, .player .controls').forEach(el => {
      const b = el.getBoundingClientRect();
      if (b.width && b.right > W + 1 && !el.closest('nav.tabs, .formula, .scr-tokens, .times')) over.push((el.className || el.tagName) + ' ' + Math.round(b.right));
    });
    const small = [];
    document.querySelectorAll('.page.on .btn, .page.on .player .controls .btn').forEach(el => {
      const b = el.getBoundingClientRect();
      if (b.width && b.height && b.height < 36) small.push(el.textContent.trim().slice(0, 10) + ' ' + Math.round(b.height));
    });
    return { over: over.slice(0, 5), small: small.slice(0, 5), docW: document.documentElement.scrollWidth };
  });
  ok(r.over.length === 0 && r.docW <= 391, `${label}：沒有左右超出畫面` + (r.over.length ? ' ' + r.over.join(' | ') : ''));
  ok(r.small.length === 0, `${label}：按鈕高度都至少 36px` + (r.small.length ? ' ' + r.small.join(' | ') : ''));
}

await page.goto(url);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForFunction(() => window.__cubeReady === true, null, { timeout: 30000 });
await page.waitForTimeout(800);
await shot('m00-learn0');
await layoutCheck('認識方塊');
const view = await page.locator('#view').boundingBox();
ok(view.y < 80 && view.height > 280 && view.height < 400, `3D 方塊在上方（y=${Math.round(view.y)}，高 ${Math.round(view.height)}）`);
const panel = await page.locator('#panel').boundingBox();
ok(panel.y >= view.y + view.height - 2, '說明區在 3D 下方');

// 設定選單
await page.tap('#btnSettings');
ok(await page.isVisible('#speedSeg'), '點齒輪會打開設定');
await shot('m01-settings');
await page.tap('#speedSeg [data-v=fast]');
await page.tap('#panel', { position: { x: 20, y: 200 } });
ok(!(await page.isVisible('#speedSeg')), '點別的地方會關閉設定');

// 單指拖曳旋轉、雙指縮放（用 CDP 送觸控事件）
const cdp = await ctx.newCDPSession(page);
const camPos = () => page.evaluate(() => { const c = window.__app.viewer.camera.position; return [c.x, c.y, c.z, c.length()]; });
const cx = view.x + view.width / 2, cy = view.y + view.height / 2;
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
const before = await camPos();
await touch('touchStart', [[cx, cy]]);
for (let i = 1; i <= 10; i++) await touch('touchMove', [[cx + i * 12, cy]]);
await touch('touchEnd', []);
const afterRot = await camPos();
ok(Math.abs(afterRot[0] - before[0]) > 0.5 && Math.abs(afterRot[3] - before[3]) < 0.05, '單指拖曳會旋轉視角');
await touch('touchStart', [[cx - 30, cy], [cx + 30, cy]]);
for (let i = 1; i <= 10; i++) await touch('touchMove', [[cx - 30 - i * 8, cy], [cx + 30 + i * 8, cy]]);
await touch('touchEnd', []);
const afterZoom = await camPos();
ok(afterZoom[3] < afterRot[3] - 0.5, `雙指張開會放大（距離 ${afterRot[3].toFixed(1)} → ${afterZoom[3].toFixed(1)}）`);
ok((await page.textContent('#pickText')).includes('還沒有點選'), '縮放手勢不會被當成點選');
await page.tap('#btnResetView');
// 點一下選塊
await page.tap('#view canvas', { position: { x: view.width / 2, y: view.height / 2 } });
await page.waitForTimeout(200);
ok((await page.textContent('#pickText')).includes('塊'), '手指點方塊可以選到塊');

// 符號：點一下預覽、再點一下播放
await page.tap('#tabs [data-page=notation]');
await page.tap('#ntable [data-mv="R"]');
ok((await page.textContent('#calloutLabel')).includes('再點一次'), '符號按鈕第一次點是預覽');
await shot('m02-notation-preview');
await page.tap('#ntable [data-mv="R"]'); await idle();
ok(await page.evaluate(() => window.__app.viewer.cube.signature() === new window.__app.C.Cube().apply('R').signature()), '第二次點才播放');
await layoutCheck('符號教學');
await page.tap('#quizStart'); await page.waitForTimeout(1800);
await shot('m03-quiz');

// 七關教學 + 底部大按鈕
await page.tap('#tabs [data-page=lessons]');
await page.waitForTimeout(300);
await shot('m04-lessons');
await layoutCheck('七關教學');
const bar = await page.locator('#lessonPlayer .controls').boundingBox();
ok(bar.y + bar.height >= 840 && bar.y > 700, `上一步／重播／下一步固定在畫面最下面（y=${Math.round(bar.y)}）`);
const nb = await page.locator('#lessonPlayer [data-a=next]').boundingBox();
ok(nb.height >= 56 && nb.width >= 110, `「下一步」按鈕夠大（${Math.round(nb.width)}×${Math.round(nb.height)}）`);
const len = await page.evaluate(() => window.__app.pages.lessons.player.flat.length);
for (let i = 0; i < len; i++) await page.tap('#lessonPlayer [data-a=next]');
await idle();
ok(await page.evaluate(() => window.__app.pages.lessons.player.atEnd), '用底部按鈕可以播完示範');
await page.tap('#lessonPlayer [data-a=prev]'); await idle();
await page.tap('#lessonPlayer [data-a=replay]'); await idle();
ok(await page.evaluate(() => { const pl = window.__app.pages.lessons.player; return window.__app.viewer.cube.signature() === pl.stateAt(pl.p).signature(); }), '上一步、重播後畫面與模型一致');
await page.evaluate(() => document.querySelector('#panel').scrollTop = 99999);
await page.waitForTimeout(200);
await shot('m05-lessons-bottom');
const lastBtn = await page.locator('#toPractice').boundingBox();
ok(lastBtn.y + lastBtn.height < bar.y, '捲到最底時，最後的按鈕不會被底部按鈕列擋住');
await page.tap('#stageMap [data-s="5"]');
await page.tap('#lessonTabs [data-t=practice]');
await page.waitForTimeout(300);
await shot('m06-practice');
await layoutCheck('練習');

// 跟著解
await page.tap('#tabs [data-page=follow]');
await page.waitForTimeout(300);
await shot('m07-follow');
await layoutCheck('跟著解');
for (let i = 0; i < 25; i++) await page.tap('#followPlayer [data-a=next]');
await idle();
await shot('m08-follow-solving');
await page.tap('#btnMessed');
await shot('m09-messed');
await page.tap('#messedCancel');

// 計時器：按住數字
await page.tap('#tabs [data-page=timer]');
await page.waitForTimeout(200);
ok(!(await page.isVisible('#followPlayer .controls')), '計時器頁沒有底部按鈕列');
const td = await page.locator('#timerDisplay').boundingBox();
const tx = td.x + td.width / 2, ty = td.y + td.height / 2;
await touch('touchStart', [[tx, ty]]); await page.waitForTimeout(300);
ok((await page.getAttribute('#timerDisplay', 'class')).includes('ready'), '按住數字會變綠');
await touch('touchEnd', []); await page.waitForTimeout(1200);
await touch('touchStart', [[tx, ty]]); await touch('touchEnd', []);
await page.waitForTimeout(200);
const t = parseFloat(await page.textContent('#timerDisplay'));
ok(t >= 1 && t < 3, '觸控計時可以開始和停止：' + t);
await shot('m10-timer');
await layoutCheck('計時器');

await page.tap('#tabs [data-page=sheet]');
await page.waitForTimeout(200);
await shot('m11-sheet');
await layoutCheck('公式小抄');

// 離線快取：Service Worker 有啟用、斷網重開還能用
await page.evaluate(() => navigator.serviceWorker.ready);
await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => { });
ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'Service Worker 已接管頁面');
await page.waitForTimeout(1500);
await ctx.setOffline(true);
await page.reload();
await page.waitForFunction(() => window.__cubeReady === true, null, { timeout: 20000 }).catch(() => { });
ok(await page.evaluate(() => window.__cubeReady === true), '斷網重新整理後，3D 方塊還能正常載入');
await ctx.setOffline(false);

// 新版本提示：改 sw.js 內容模擬部署新版本
const swFile = path.join(here, '..', 'sw.js');
const swOrig = fs.readFileSync(swFile, 'utf8');
fs.writeFileSync(swFile, swOrig.replace(/const VERSION = '[^']*';/, "const VERSION = 'test-new';"));
try {
  await page.evaluate(() => window.__swUpdate());
  await page.waitForSelector('#updateBar:not([hidden])', { timeout: 15000 }).catch(() => { });
  ok(await page.isVisible('#updateBar'), '部署新版本後會出現「有新版本」提示');
  await shot('m12-update-bar');
  const nav = page.waitForEvent('framenavigated', { timeout: 15000 }).catch(() => null);
  await page.tap('#updateNow');
  ok(!!(await nav), '按「重新整理」會載入新版本');
  await page.waitForFunction(() => window.__cubeReady === true, null, { timeout: 20000 });
  ok(await page.evaluate(() => caches.keys().then(k => k.includes('cubelab-test-new') && k.length === 1)), '舊版快取已清掉，只留新版');
} finally { fs.writeFileSync(swFile, swOrig); }

ok(errors.length === 0, '沒有 JavaScript 錯誤' + (errors.length ? '：\n' + errors.join('\n') : ''));
await browser.close();
server.close();
console.log(`\n失敗 ${fail} 項`);
process.exit(fail ? 1 : 0);
