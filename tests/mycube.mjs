// 「我的方塊」瀏覽器測試：PW_DIR=<playwright-core 資料夾> node tests/mycube.mjs [截圖資料夾]
// 用點的方式把顏色一格一格塗上去 → 檢查 → 跟著解完；也測輸入錯誤、重新整理後接著做、手機版
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
import { loadCore } from './load-core.mjs';
const require = createRequire(path.join(process.env.PW_DIR, 'package.json'));
const { chromium } = require('playwright-core');
const here = path.dirname(fileURLToPath(import.meta.url));
const shots = process.argv[2] || path.join(here, '..', '.shots', 'mycube');
fs.mkdirSync(shots, { recursive: true });
const exe = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const core = loadCore(['cube-core.js', 'cube-input.js']);
const C = core.CubeCore, I = core.CubeInput;

const { server, url } = await serve();
const browser = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fail = 0;
const ok = (c, msg) => { console.log((c ? '✓ ' : '✗ ') + msg); if (!c) fail++; };

async function open(opts, label) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(label + ' pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') page.errors.push(label + ' console: ' + m.text()); });
  await page.goto(url);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => window.__cubeReady === true, null, { timeout: 30000 });
  await page.evaluate(() => { localStorage.setItem('cubelab.v1.settings', JSON.stringify({ speed: 'fast', focus: true, arrows: true })); });
  return { ctx, page };
}
const idle = page => page.waitForFunction(() => !window.__app.viewer.busy, null, { timeout: 120000 });
/* 照著顏色資料，用點的方式塗（桌機：點展開圖；手機：切到那一面再點大格子） */
async function paintAll(page, fl, mobile) {
  const cur = await page.evaluate(() => window.__app.pages.mycube.inner.fl);
  for (const f of ['F', 'R', 'B', 'L', 'U', 'D']) {
    if (mobile) await page.tap(`#faceTabs [data-f=${f}]`);
    for (let i = 0; i < 9; i++) {
      if (i === 4 || cur[f][i] === fl[f][i]) continue;
      const c = fl[f][i] || '';
      if (!(await page.$(`#palette .pc.on[data-c="${c}"]`))) await (mobile ? page.tap(`#palette [data-c="${c}"]`) : page.click(`#palette [data-c="${c}"]`));
      if (mobile) await page.tap(`#faceEdit .fc[data-i="${i}"]`);
      else await page.click(`#netEdit .nc[data-f=${f}][data-i="${i}"]`);
    }
  }
}
async function solveToEnd(page, sel) {
  let guard = 0;
  while (guard++ < 400) {
    if (await page.evaluate(s => document.querySelector(s).disabled, sel)) break;
    await page.click(sel);
  }
  await idle(page);
}

// ================= 桌機 =================
{
  const { ctx, page } = await open({ viewport: { width: 1600, height: 1000 } }, '桌機');
  await page.reload();
  await page.waitForFunction(() => window.__cubeReady === true);
  await page.click('#tabs [data-page=mycube]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(shots, 'd01-input-empty.png') });
  // 空白就檢查 → 要說還有幾格沒塗
  await page.click('#myCheck');
  ok((await page.textContent('#myErrors')).includes('48 格沒有塗'), '空白時按檢查：告訴我還有 48 格沒塗');
  // 點中心 → 提示固定
  await page.click('#netEdit .nc[data-f=F][data-i="4"]');
  ok(!(await page.isHidden('#toast')) && (await page.textContent('#toast')).includes('固定'), '點中心塊會提示不能改');
  // 照一組打亂塗上去，但故意塗錯一格
  const cube = new C.Cube().apply("R U2 F' L D2 B R' U F2 D' L2 B2 U R2 F2 D L2 U' B' R'");
  const fl = I.fromCube(cube);
  const wrong = I.clone(fl);
  wrong.R[1] = wrong.R[1] === 'W' ? 'G' : 'W';
  if (I.validate(wrong).ok) throw new Error('測試資料錯誤');
  await paintAll(page, wrong, false);
  const painted = await page.evaluate(() => { const v = window.__app.viewer; return window.CubeInput.fromCube ? JSON.stringify(window.__app.pages.mycube.inner.fl) : ''; });
  ok(painted === JSON.stringify(wrong), '點展開圖塗的顏色和資料一致');
  // 3D 同步：每一格貼紙顏色
  const same3d = await page.evaluate(fl => {
    const v = window.__app.viewer, out = [];
    v.meshes.forEach(g => g.userData.stickers.forEach(st => {
      const k = v.cube.byId(g.userData.id), idx = window.CubeInput.cellIndex(st.userData.face, k.home);
      const want = fl[st.userData.face][idx];
      const hex = '#' + st.userData.base.getHexString();
      out.push(hex === ({ W: '#f3f5f8', Y: '#ffd21a', G: '#10b357', B: '#1d5fe6', R: '#d8233b', O: '#ff7418' })[want]);
    }));
    return out.every(Boolean) && out.length === 54;
  }, wrong);
  ok(same3d, '3D 方塊同步顯示輸入的 54 格顏色');
  await page.click('#myCheck');
  const errText = await page.textContent('#myErrors');
  ok(errText.includes('9 格') && /「[^」]+」/.test(errText), '塗錯一格：說明顏色數量並指出可疑位置');
  ok((await page.$$('#netEdit .nc.bad')).length >= 1, '可疑的格子有紅框');
  ok(await page.evaluate(() => !!window.__app.viewer.alertIds), '3D 上標出可疑的塊');
  await page.screenshot({ path: path.join(shots, 'd02-input-error.png') });
  // 改回正確
  await paintAll(page, fl, false);
  ok((await page.$$('#netEdit .nc.bad')).length === 0, '改掉之後紅框消失');
  // 用 3D 點一格塗色：先把右面中間上排改成錯的顏色再用 3D 點回來
  await page.click('#tabs [data-page=mycube]');
  await page.click('#myCheck');
  ok(!(await page.isHidden('#mySolve')), '輸入正確後進入復原流程');
  await page.waitForTimeout(300);
  ok((await page.textContent('#myIntro')).includes('第 1 關開始') && (await page.$$('#myIntro .targets li')).length === 4, '第 1 關開始前：顯示目標和要找的 4 顆白色邊塊');
  const focus = await page.evaluate(() => window.__app.viewer.focusIds);
  ok(Array.isArray(focus) && focus.length === 4, '3D 上高亮要找的 4 顆塊');
  await page.screenshot({ path: path.join(shots, 'd03-solve-intro.png') });
  await page.click('#myIntro .targets li >> nth=0');
  ok((await page.evaluate(() => window.__app.viewer.focusIds.length)) === 1, '點清單上的塊只亮那一顆');
  // 做到一半，重新整理 → 接著做
  for (let i = 0; i < 30; i++) await page.click('#myPlayer [data-a=next]');
  await idle(page);
  const p1 = await page.evaluate(() => window.__app.pages.mycube.inner.player.p);
  await page.reload();
  await page.waitForFunction(() => window.__cubeReady === true);
  await page.waitForTimeout(500);
  ok(await page.evaluate(() => document.querySelector('#tabs .on').dataset.page === 'mycube'), '重新整理後回到「我的方塊」');
  const p2 = await page.evaluate(() => window.__app.pages.mycube.inner.player.p);
  ok(p1 === p2 && p1 === 30, `重新整理後接著上次的進度（第 ${p2} 動）`);
  ok((await page.textContent('#myNotice')).includes('接著上次'), '顯示「已經接著上次的進度」');
  const sameState = await page.evaluate(() => { const pl = window.__app.pages.mycube.inner.player; return window.__app.viewer.cube.signature() === pl.stateAt(pl.p).signature(); });
  ok(sameState, '畫面方塊和進度一致');
  // 每一關開頭都有開場說明（從頭開始算）
  await page.evaluate(() => window.__app.pages.mycube.inner.player.jump(0));
  const wantStages = await page.evaluate(() => [...new Set(window.__app.pages.mycube.inner.player.steps.map(s => s.stage))].join(','));
  const intros = new Set();
  let guard = 0;
  while (guard++ < 400) {
    const t = await page.evaluate(() => { const h = document.querySelector('#myIntro .label'); return h ? h.textContent : ''; });
    if (t) intros.add(t.slice(0, 5));
    if (await page.evaluate(() => document.querySelector('#myPlayer [data-a=next]').disabled)) break;
    await page.click('#myPlayer [data-a=next]');
  }
  await idle(page);
  ok(await page.evaluate(() => window.__app.viewer.cube.isSolved()), '從輸入的狀態一路按到最後，方塊復原');
  ok([...intros].map(t => t.replace(/[^0-9]/g, '')).join(',') === wantStages, `各關開頭都有開場說明：${[...intros].join(' ')}（解法包含第 ${wantStages} 關）`);
  await page.screenshot({ path: path.join(shots, 'd04-solved.png') });
  // 手上的方塊跟畫面不一樣 → 帶入目前狀態重新輸入
  await page.click('#myDiff');
  ok(!(await page.isHidden('#myInput')) && (await page.textContent('#myErrors')).includes('目前'), '「跟畫面不一樣」會把畫面目前的狀態帶進輸入');
  ok(page.errors.length === 0, '桌機沒有 JavaScript 錯誤' + (page.errors.length ? '：' + page.errors.join(' | ') : ''));
  await ctx.close();
}

// ================= 手機 =================
{
  const { ctx, page } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, '手機');
  await page.reload();
  await page.waitForFunction(() => window.__cubeReady === true);
  await page.tap('#tabs [data-page=mycube]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(shots, 'm01-input.png') });
  const fc = await page.locator('#faceEdit .fc >> nth=0').boundingBox();
  ok(fc.width >= 80, `手機上一次放大一面，格子夠大（${Math.round(fc.width)}px）`);
  // 用另一組狀態塗完
  const cube = new C.Cube().apply("F2 U' R2 D B2 L' U2 F R' D2 B U L2 F' D R2 U2 B' L D'");
  const fl = I.fromCube(cube);
  await page.tap('#tabs [data-page=mycube]');
  await paintAll(page, fl, true);
  await page.tap('#faceTabs [data-f=R]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(shots, 'm02-input-filled.png') });
  // 3D 上點一格：塗成擦掉再檢查
  await page.tap('#palette [data-c=""]');
  const view = await page.locator('#view canvas').boundingBox();
  const hit = await page.evaluate(([x, y]) => window.__app.viewer.pickSticker(x, y), [view.x + view.width / 2 + 20, view.y + view.height / 2]);
  if (hit && hit.face && hit.idx !== 4) {
    await page.tap('#view canvas', { position: { x: view.width / 2 + 20, y: view.height / 2 } });
    const after = await page.evaluate(h => window.__app.pages.mycube.inner.fl[h.face][h.idx], hit);
    ok(after === null, `在 3D 上點貼紙可以直接塗色（${hit.face} 面第 ${hit.idx} 格）`);
    await page.tap(`#palette [data-c="${fl[hit.face][hit.idx]}"]`);
    await page.tap('#view canvas', { position: { x: view.width / 2 + 20, y: view.height / 2 } });
  } else ok(false, '3D 正中間右邊應該點得到貼紙：' + JSON.stringify(hit));
  ok(await page.evaluate(fl => JSON.stringify(window.__app.pages.mycube.inner.fl) === JSON.stringify(fl), fl), '手機上塗完的顏色正確');
  await page.tap('#myCheck');
  await page.waitForTimeout(300);
  ok(!(await page.isHidden('#mySolve')), '手機：輸入正確後進入復原');
  await page.screenshot({ path: path.join(shots, 'm03-solve-intro.png') });
  const bar = await page.locator('#myPlayer .controls').boundingBox();
  ok(bar && bar.y > 700, '手機：復原時有底部大按鈕');
  let guard = 0;
  while (guard++ < 400) {
    if (await page.evaluate(() => document.querySelector('#myPlayer [data-a=next]').disabled)) break;
    await page.tap('#myPlayer [data-a=next]');
    if (guard === 60) { await idle(page); await page.screenshot({ path: path.join(shots, 'm04-solving.png') }); }
  }
  await idle(page);
  ok(await page.evaluate(() => window.__app.viewer.cube.isSolved()), '手機：一路按到最後方塊復原');
  ok(page.errors.length === 0, '手機沒有 JavaScript 錯誤' + (page.errors.length ? '：' + page.errors.join(' | ') : ''));
  await ctx.close();
}

await browser.close();
server.close();
console.log(`\n失敗 ${fail} 項`);
process.exit(fail ? 1 : 0);
