// 瀏覽器端測試：PW_DIR=<安裝 playwright-core 的資料夾> node tests/e2e.mjs [截圖資料夾]
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fs from 'node:fs';
const require = createRequire(path.join(process.env.PW_DIR, 'package.json'));
const { chromium } = require('playwright-core');
const here = path.dirname(fileURLToPath(import.meta.url));
const url = pathToFileURL(path.join(here, '..', 'index.html')).href;
const shots = process.argv[2] || path.join(here, '..', '.shots');
fs.mkdirSync(shots, { recursive: true });
const exe = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const browser = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
let fail = 0;
const ok = (c, msg) => { console.log((c ? '✓ ' : '✗ ') + msg); if (!c) fail++; };

await page.goto(url);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForFunction(() => window.__cubeReady === true, null, { timeout: 30000 });
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(shots, '00-learn0.png') });

const idle = () => page.waitForFunction(() => !window.__app.viewer.busy, null, { timeout: 120000 });
// 用「快」速度測試
await page.click('#speedSeg [data-v=fast]');

// ---- 第 0 關：點中心 ----
const box = await page.locator('#view canvas').boundingBox();
await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
await page.waitForTimeout(300);
ok((await page.textContent('#pickText')).includes('塊'), '第 0 關點選方塊會顯示塊的種類：' + (await page.textContent('#pickText')).slice(0, 20));
await page.click('[data-hl=edge]');
await page.click('#edgeDemoBtn'); await idle();
await page.screenshot({ path: path.join(shots, '01-learn0-demo.png') });
await page.click('#edgeDemoBtn'); await idle();
ok(await page.evaluate(() => window.__app.viewer.cube.isSolved()), '第 0 關示範轉回來後方塊是完成狀態');

// ---- 符號 ----
await page.click('#tabs [data-page=notation]');
await page.hover('#ntable [data-mv="R"]');
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(shots, '02-notation-hover.png') });
for (const mv of ['R', "U'", 'F2', 'y']) { await page.click(`#ntable [data-mv="${mv}"]`); await idle(); }
const sig = await page.evaluate(() => { const C = window.__app.C; return window.__app.viewer.cube.signature() === new C.Cube().apply("R U' F2 y").signature(); });
ok(sig, '符號按鈕播放結果與模型一致');
await page.click('#quizStart');
await page.waitForTimeout(2200);
await page.click('#quizBody [data-o] >> nth=0');
ok((await page.textContent('#quizFb')).length > 3, '測驗可以作答並顯示回饋');
await page.screenshot({ path: path.join(shots, '03-quiz.png') });

// ---- 七關教學：每一關每個示範都播到底 ----
await page.click('#tabs [data-page=lessons]');
for (let n = 1; n <= 7; n++) {
  await page.click(`#stageMap [data-s="${n}"]`);
  const demos = await page.$$eval('#lessonLearn [data-demo]', bs => bs.map(b => b.dataset.demo));
  for (const d of demos) {
    await page.click(`#lessonLearn [data-demo="${d}"]`);
    const len = await page.evaluate(() => window.__app.pages.lessons.player.flat.length);
    if (!len) { ok(false, `第 ${n} 關示範 ${d} 沒有內容`); continue; }
    for (let i = 0; i < len; i++) await page.keyboard.press('ArrowRight');
    await idle();
    const res = await page.evaluate(n => {
      const { viewer, pages, C } = window.__app, pl = pages.lessons.player;
      return { end: pl.atEnd, same: viewer.cube.signature() === pl.stateAt(pl.p).signature(), prog: C.currentStage(viewer.cube) };
    }, n);
    ok(res.end && res.same, `第 ${n} 關示範「${d}」播到底，畫面與模型一致（目前進到第 ${res.prog} 關）`);
    if (n === 4 && d === 'oll-L' || n === 2 && d === 'corner-top-3') {
      await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await idle();
      await page.screenshot({ path: path.join(shots, `04-lesson-${n}-${d}.png`) });
    }
  }
  // 練習：看解答並播完
  await page.click('#lessonTabs [data-t=practice]');
  await page.click('#pHint');
  await page.click('#pReveal');
  const len = await page.evaluate(() => window.__app.pages.lessons.player.flat.length);
  for (let i = 0; i < len; i++) await page.keyboard.press('ArrowRight');
  await idle();
  const done = await page.evaluate(n => window.__app.C.stageDone(window.__app.viewer.cube, n), n);
  ok(done, `第 ${n} 關練習題解答播完，第 1～${n} 關都完成`);
  if (n === 5) await page.screenshot({ path: path.join(shots, '05-practice.png') });
  await page.click('#lessonTabs [data-t=learn]');
}
await page.click(`#stageMap [data-s="3"]`);
await page.screenshot({ path: path.join(shots, '06-lesson3.png'), fullPage: false });
await page.evaluate(() => document.querySelector('#panel').scrollTop = 600);
await page.screenshot({ path: path.join(shots, '07-lesson3-scroll.png') });
const prog = await page.evaluate(() => JSON.parse(localStorage.getItem('cubelab.v1.progress')));
ok(Object.keys(prog.practice).length === 7, '7 關練習次數都有記錄：' + JSON.stringify(prog.practice));

// 循環慢播能開能關
await page.click('#lessonPlayer [data-a=loop]');
await page.waitForTimeout(2500);
await page.screenshot({ path: path.join(shots, '08-loop.png') });
await page.click('#lessonPlayer [data-a=loop]');
await idle();
ok(await page.evaluate(() => { const pl = window.__app.pages.lessons.player; return window.__app.viewer.cube.signature() === pl.stateAt(pl.p).signature(); }), '停止循環後畫面與模型一致');

// ---- 跟著解：完整解完 3 組 ----
await page.click('#tabs [data-page=follow]');
for (let r = 0; r < 3; r++) {
  await page.click('#btnNewScramble');
  let guard = 0;
  while (guard++ < 400) {
    const end = await page.evaluate(() => document.querySelector('#followPlayer [data-a=next]').disabled);
    if (end) break;
    await page.keyboard.press('ArrowRight');
    if (guard === 40 && r === 0) {
      await idle();
      await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('r');
      await idle();
      await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
    }
    if (guard === 60 && r === 0) { await idle(); await page.screenshot({ path: path.join(shots, '09-follow.png') }); }
  }
  await idle();
  ok(await page.evaluate(() => window.__app.viewer.cube.isSolved()), `跟著解第 ${r + 1} 組：照步驟按到最後，畫面方塊完成`);
}
await page.screenshot({ path: path.join(shots, '10-follow-done.png') });
// 自訂打亂 + 我轉亂了
await page.click('#btnCustomToggle');
await page.fill('#customInput', "R U2 F' L D2 B R' U F2 D' L2 B2 U R2 F2 D L2 U' B' R'");
await page.click('#btnUseCustom');
ok((await page.textContent('#scrTokens')).startsWith('R  U2'), '自訂打亂套用成功');
await page.click('#btnSkipScramble'); await idle();
for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowRight');
await idle();
await page.click('#btnMessed');
await page.screenshot({ path: path.join(shots, '11-messed.png') });
await page.click('#messedStage'); await idle();
ok(!(await page.isHidden('#followNotice')), '回到這一關開頭會顯示倒回公式');
await page.click('#btnCustomToggle');
await page.fill('#customInput', 'R Q U');
await page.click('#btnUseCustom');
ok((await page.textContent('#customErr')).length > 0, '錯誤的打亂會顯示錯誤訊息');

// ---- 計時器 ----
await page.click('#tabs [data-page=timer]');
await page.keyboard.down('Space'); await page.waitForTimeout(200); await page.keyboard.up('Space');
await page.waitForTimeout(1300);
await page.keyboard.down('Space'); await page.keyboard.up('Space');
await page.waitForTimeout(200);
const t = await page.textContent('#timerDisplay');
ok(parseFloat(t) >= 1.0 && parseFloat(t) < 3, '計時器可開始、停止：' + t);
ok((await page.textContent('#statCount')) === '1', '計時紀錄有存');
await page.screenshot({ path: path.join(shots, '12-timer.png') });

// ---- 小抄 ----
await page.click('#tabs [data-page=sheet]');
await page.screenshot({ path: path.join(shots, '13-sheet.png') });
await page.emulateMedia({ media: 'print' });
await page.screenshot({ path: path.join(shots, '14-sheet-print.png'), fullPage: true });
await page.emulateMedia({ media: 'screen' });

ok(errors.length === 0, '沒有 JavaScript 錯誤' + (errors.length ? '：\n' + errors.join('\n') : ''));
await browser.close();
console.log(`\n失敗 ${fail} 項`);
process.exit(fail ? 1 : 0);
