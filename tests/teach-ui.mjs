// 第三階段教學功能的瀏覽器測試：PW_DIR=<playwright-core 資料夾> node tests/teach-ui.mjs [截圖資料夾]
// 四步教學、每一下白話、追蹤軌跡、移開→處理→放回動畫、雛菊動畫、自己動手試（對、錯、倒回）、小問答
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
const require = createRequire(path.join(process.env.PW_DIR, 'package.json'));
const { chromium } = require('playwright-core');
const here = path.dirname(fileURLToPath(import.meta.url));
const shots = process.argv[2] || path.join(here, '..', '.shots', 'teach');
fs.mkdirSync(shots, { recursive: true });
const exe = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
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
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('cubelab.v1.settings', JSON.stringify({ speed: 'fast', focus: true, arrows: true })); localStorage.setItem('cubelab.v1.page', JSON.stringify('lessons')); });
  await page.reload();
  await page.waitForFunction(() => window.__cubeReady === true, null, { timeout: 30000 });
  await page.waitForTimeout(500);
  return { ctx, page };
}
const idle = page => page.waitForFunction(() => !window.__app.viewer.busy, null, { timeout: 120000 });
const L = page => page.evaluate(() => window.__app.pages.lessons);

// ================= 桌機 =================
{
  const { ctx, page } = await open({ viewport: { width: 1600, height: 1000 } }, '桌機');
  const tapOrClick = (sel) => page.click(sel);
  for (let n = 1; n <= 7; n++) {
    await page.click(`#stageMap [data-s="${n}"]`);
    await page.waitForTimeout(150);
    const demos = await page.$$eval('#lessonLearn [data-demo]', bs => bs.map(b => b.dataset.demo));
    for (const d of demos) {
      await page.click(`#lessonLearn [data-demo="${d}"]`);
      // 1. 目的
      const purpose = await page.textContent('#coach .coach-body');
      ok(purpose.length > 10 && (await page.$('#coach .coach-steps button.on[data-ph=purpose]')), `第 ${n} 關「${d}」目的：${purpose.trim().slice(0, 40)}`);
      // 2. 觀察
      await page.click('#coach [data-go=observe]');
      const pins = await page.$$eval('#pins .pin', ps => ps.map(p => p.textContent));
      ok((await page.$$('#coach .targets li')).length >= 1 && pins.length >= 1, `第 ${n} 關「${d}」觀察：列出目標塊並在 3D 標出位置（${pins.slice(0, 2).join('、')}）`);
      if (n === 2 && d === demos[0]) await page.screenshot({ path: path.join(shots, 'd01-observe.png') });
      // 3. 動手：每一下都有白話
      await page.click('#coach [data-go=do]');
      const len = await page.evaluate(() => window.__app.pages.lessons.player.flat.length);
      let notesOk = true;
      for (let i = 0; i < len; i++) {
        const note = await page.$eval('#lessonPlayer .mnote', e => e.textContent).catch(() => '');
        if (!note.includes('這一下')) notesOk = false;
        await page.click('#lessonPlayer [data-a=next]');
        if (n === 3 && d === demos[0] && i === 2) { await idle(page); await page.screenshot({ path: path.join(shots, 'd02-do-note.png') }); }
      }
      await idle(page);
      ok(notesOk, `第 ${n} 關「${d}」動手：${len} 下每一下都有白話說明`);
      // 4. 檢查
      const chk = await page.textContent('#coach .coach-body');
      const tints = await page.evaluate(() => window.__app.viewer.tints ? Object.values(window.__app.viewer.tints) : []);
      ok(chk.includes('被這串公式改變的塊') && tints.includes('changed'), `第 ${n} 關「${d}」檢查：標出被改變的塊${tints.includes('back') ? '和回到原位的塊' : ''}`);
      if (n >= 2) ok(!chk.includes('✗'), `第 ${n} 關「${d}」檢查：已完成的部分全部回到原位`);
      if (n === 3 && d === demos[0]) await page.screenshot({ path: path.join(shots, 'd03-check.png') });
    }
    // 小問答：先答錯一次，再全部答對
    const qn = await page.$$eval('#lessonQuiz .lq', x => x.length);
    ok(qn >= 1 && qn <= 2, `第 ${n} 關有 ${qn} 題小問答`);
    ok(!(await page.evaluate(n => (JSON.parse(localStorage.getItem('cubelab.v1.progress') || '{}').passed || {})[n], n)), `第 ${n} 關答題前還沒過關`);
    for (let qi = 0; qi < qn; qi++) {
      if (qi === 0) { await page.click(`#lessonQuiz [data-q="0"]:not([data-o="0"]) >> nth=0`); ok((await page.textContent('#lessonQuiz')).includes('不對喔'), `第 ${n} 關答錯會提示再想想`); }
      await page.click(`#lessonQuiz [data-q="${qi}"][data-o="0"]`);
    }
    ok((await page.textContent('#lessonQuiz')).includes(`第 ${n} 關完成`), `第 ${n} 關全部答對才顯示完成`);
    ok(await page.evaluate(n => JSON.parse(localStorage.getItem('cubelab.v1.progress')).passed[n] === true, n), `第 ${n} 關過關有記錄`);
    if (n === 1) { await page.evaluate(() => document.querySelector('#lessonQuiz').scrollIntoView()); await page.screenshot({ path: path.join(shots, 'd04-quiz.png') }); }
  }
  ok((await page.$$('#stageMap .snode.passed')).length === 7, '關卡地圖 7 關都顯示過關');

  // 追蹤一顆塊
  await page.click('#stageMap [data-s="2"]');
  await page.click('#lessonLearn [data-demo="corner-top-3"]');
  await page.click('#coachTrack');
  const tid = await page.evaluate(() => window.__app.pages.lessons.getDemo().step.focus[0]);
  await page.evaluate(id => window.__app.viewer.onPick(id), tid);
  await page.waitForTimeout(200);
  const route = await page.textContent('#trackBox');
  ok(route.includes('起點') && /→「/.test(route) && (await page.evaluate(() => !!window.__app.viewer.trail)), '追蹤一顆塊：畫出軌跡並列出路線');
  ok((await page.$$eval('#pins .pin', ps => ps.map(p => p.textContent))).includes('終點'), '軌跡標出起點和終點');
  await page.screenshot({ path: path.join(shots, 'd05-trail.png') });
  // 點 3D 上真的塊
  const box = await page.locator('#view canvas').boundingBox();
  await page.mouse.click(box.x + box.width / 2 + 60, box.y + box.height / 2 + 40);
  await page.waitForTimeout(200);
  ok(await page.evaluate(() => !!window.__app.viewer.trail), '用滑鼠點 3D 上的塊也能追蹤');
  await page.click('#coachTrack');
  ok(await page.evaluate(() => !window.__app.viewer.trail), '停止追蹤會清掉軌跡');

  // 移開 → 處理 → 放回 動畫
  await page.click('#stageMap [data-s="3"]');
  await page.evaluate(() => { window.__app.pages.lessons.runProtect(); });
  await page.waitForTimeout(500);
  ok(await page.isVisible('#phaseBanner'), '保護動畫：顯示說明橫幅');
  const phases = new Set();
  for (let i = 0; i < 60 && await page.evaluate(() => window.__app.pages.lessons.isAnimating()); i++) {
    const t = await page.textContent('#phaseBanner').catch(() => '');
    phases.add(t.slice(0, 2));
    if (t.startsWith('先移開') && !fs.existsSync(path.join(shots, 'd06-protect-away.png'))) await page.screenshot({ path: path.join(shots, 'd06-protect-away.png') });
    if (t.startsWith('✓')) await page.screenshot({ path: path.join(shots, 'd07-protect-done.png') });
    await page.waitForTimeout(500);
  }
  ok(phases.has('先移') && phases.has('放回') && phases.has('處理') && phases.has('✓ '), '保護動畫有「先移開 → 處理 → 放回 → 全部回到原位」：' + [...phases].join(' '));
  ok(await page.evaluate(() => { const pl = window.__app.pages.lessons.player; return pl.active && window.__app.viewer.cube.signature() === pl.stateAt(pl.p).signature(); }), '動畫結束後回到教學，畫面一致');

  // 雛菊動畫
  await page.click('#stageMap [data-s="1"]');
  ok((await page.textContent('#lessonLearn')).includes('花心是黃色是對的'), '第 1 關說明花瓣圍著黃色中心是對的');
  await page.click('#daisyAnim');
  const seen = new Set();
  for (let i = 0; i < 140 && await page.evaluate(() => window.__app.pages.lessons.isAnimating()); i++) {
    const t = await page.textContent('#phaseBanner').catch(() => '');
    if (t.startsWith('①') && !seen.has('①')) await page.screenshot({ path: path.join(shots, 'd08-daisy-gather.png') });
    if (t.startsWith('②') && !seen.has('②')) await page.screenshot({ path: path.join(shots, 'd09-daisy-flip.png') });
    if (t.startsWith('✓') && !seen.has('✓')) { await page.waitForTimeout(400); await page.screenshot({ path: path.join(shots, 'd10-daisy-done.png') }); }
    seen.add(t[0]);
    await page.waitForTimeout(500);
  }
  ok(seen.has('①') && seen.has('②') && seen.has('✓'), '雛菊動畫：集合 → 翻下去 → 白色十字完成');

  // 自己動手試：做錯 → 倒回 → 做對
  await page.click('#stageMap [data-s="2"]');
  await page.click('#lessonLearn [data-demo="corner-top-1"]');
  await page.click('#coach [data-go=observe]'); await page.click('#coach [data-go=do]');
  await page.click('#coachTry');
  ok(await page.isVisible('#tryPad') && await page.isVisible('#tryPanel'), '動手試：出現點面操作區');
  const moves = await page.evaluate(() => window.__app.pages.lessons.tryMode.moves);
  const faceOf = mv => mv[0];
  const doMove = async mv => {
    if (/^[xyz]/.test(mv)) {
      const b = mv.replace('2', '');
      await page.click(`#tryPad [data-mv="${b}"]`); await idle(page);
      if (mv.endsWith('2')) { await page.click(`#tryPad [data-mv="${b}"]`); await idle(page); }
      return;
    }
    await page.evaluate(f => window.__app.pages.lessons.tryMode.tap({ face: f }), faceOf(mv));
    await page.click(`#tryPad [data-mv="${mv.replace('2', '')}"]`); await idle(page);
    if (mv.endsWith('2')) { await page.click(`#tryPad [data-mv="${mv.replace('2', '')}"]`); await idle(page); }
  };
  // 先故意做錯第 1 下
  const first = moves[0], wrongMv = /^[xyz]/.test(first) ? (first.startsWith('y') ? 'R' : 'U') : (first.includes("'") ? first[0] : first[0] + "'");
  if (/^[xyz]/.test(wrongMv)) await page.click(`#tryPad [data-mv="${wrongMv}"]`);
  else { await page.evaluate(f => window.__app.pages.lessons.tryMode.tap({ face: f }), wrongMv[0]); await page.click(`#tryPad [data-mv="${wrongMv}"]`); }
  await idle(page);
  const msg = await page.textContent('#tryPad .tmsg');
  ok(msg.includes('第 1 下錯了') && msg.includes('應該是'), '做錯時告訴我錯在第幾下：' + msg.slice(0, 50));
  await page.screenshot({ path: path.join(shots, 'd11-try-wrong.png') });
  await page.click('#tryPad [data-t=undo]'); await idle(page);
  ok(await page.evaluate(() => window.__app.viewer.cube.signature() === window.__app.pages.lessons.tryMode.cube0.signature()), '「倒回這一步」會回到做錯之前');
  for (const mv of moves) await doMove(mv);
  ok((await page.textContent('#tryPad .tmsg')).includes('全部做對了'), `照正確順序點完 ${moves.length} 下：顯示全部做對`);
  ok(await page.evaluate(() => window.__app.pages.lessons.getDemo() && window.__app.C.stageDone(window.__app.viewer.cube, 1)), '動手試做完的方塊狀態正確');
  await page.screenshot({ path: path.join(shots, 'd12-try-done.png') });
  await page.click('#tryPanel [data-t=stop]');
  ok(!(await page.isVisible('#tryPad')) && await page.evaluate(() => window.__app.pages.lessons.player.active), '結束動手試回到教學');
  // 用滑鼠真的點 3D 的面
  await page.click('#coachTry');
  const fb = await page.evaluate(([x, y]) => window.__app.viewer.pickFace(x, y), [box.x + box.width / 2 + 60, box.y + box.height / 2 + 40]);
  await page.mouse.click(box.x + box.width / 2 + 60, box.y + box.height / 2 + 40);
  await page.waitForTimeout(150);
  ok(fb && (await page.evaluate(() => window.__app.pages.lessons.tryMode.sel)) === fb.face, `用滑鼠點 3D 的面可以選到那一面（${fb && fb.face}）`);
  await page.click('#tryPanel [data-t=stop]');

  // 練習模式動手試
  await page.click('#lessonTabs [data-t=practice]');
  await page.click('#pTry');
  const pm = await page.evaluate(() => window.__app.pages.lessons.tryMode.moves);
  for (const mv of pm) await doMove(mv);
  ok((await page.textContent('#tryPad .tmsg')).includes('全部做對了') && await page.evaluate(() => window.__app.C.stageDone(window.__app.viewer.cube, 2)), `練習模式動手試：點完 ${pm.length} 下，第 2 關完成`);
  await page.click('#tryPanel [data-t=stop]');
  await page.click('#lessonTabs [data-t=learn]');

  // 跟著解也有每一下的白話
  await page.click('#tabs [data-page=follow]');
  await page.click('#btnSkipScramble'); await idle(page);
  ok((await page.textContent('#followPlayer .mnote')).includes('這一下'), '跟著解：每一下也有白話說明');
  ok(page.errors.length === 0, '桌機沒有 JavaScript 錯誤' + (page.errors.length ? '：' + page.errors.join(' | ') : ''));
  await ctx.close();
}

// ================= 手機 =================
{
  const { ctx, page } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, '手機');
  await page.tap('#stageMap [data-s="2"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(shots, 'm01-coach.png') });
  await page.tap('#coach [data-go=observe]');
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(shots, 'm02-observe.png') });
  await page.tap('#coach [data-go=do]');
  await page.tap('#lessonPlayer [data-a=next]'); await idle(page);
  await page.screenshot({ path: path.join(shots, 'm03-do.png') });
  await page.tap('#coachTry');
  await page.waitForTimeout(200);
  const view = await page.locator('#view canvas').boundingBox();
  // 點 3D 正中間偏右（右面或前面）
  await page.tap('#view canvas', { position: { x: view.width / 2 + 50, y: view.height / 2 } });
  await page.waitForTimeout(200);
  const sel = await page.evaluate(() => window.__app.pages.lessons.tryMode.sel);
  ok(!!sel, '手機：手指點 3D 的面可以選面（' + sel + '）');
  await page.screenshot({ path: path.join(shots, 'm04-try.png') });
  const btn = await page.locator('#tryPad .trow .btn >> nth=0').boundingBox();
  ok(btn && btn.height >= 44, '手機：轉動方向按鈕夠大（' + (btn && Math.round(btn.height)) + 'px）');
  await page.tap('#tryPanel [data-t=stop]').catch(async () => { await page.evaluate(() => window.__app.pages.lessons.tryMode.stop()); });
  await page.evaluate(() => { window.__app.pages.lessons.runProtect(); });
  await page.waitForTimeout(4200);
  await page.screenshot({ path: path.join(shots, 'm05-protect.png') });
  await page.tap('#animStop');
  await page.tap('#stageMap [data-s="1"]');
  await page.evaluate(() => document.querySelector('.daisy-card').scrollIntoView());
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(shots, 'm06-daisy-text.png') });
  await page.evaluate(() => document.querySelector('#lessonQuiz').scrollIntoView());
  await page.screenshot({ path: path.join(shots, 'm07-quiz.png') });
  const over = await page.evaluate(() => document.documentElement.scrollWidth);
  ok(over <= 391, '手機：教學頁沒有左右超出');
  ok(page.errors.length === 0, '手機沒有 JavaScript 錯誤' + (page.errors.length ? '：' + page.errors.join(' | ') : ''));
  await ctx.close();
}
await browser.close();
server.close();
console.log(`\n失敗 ${fail} 項`);
process.exit(fail ? 1 : 0);
