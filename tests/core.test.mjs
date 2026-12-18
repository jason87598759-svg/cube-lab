// 解題器與方塊模型的自動測試：node tests/core.test.mjs [組數]
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const html = readFileSync(path.join(here, '..', 'index.html'), 'utf8');
const m = /<script id="cube-core">([\s\S]*?)<\/script>/.exec(html);
if (!m) throw new Error('找不到 cube-core 程式');
const ctx = { console };
vm.createContext(ctx);
vm.runInContext(m[1], ctx);
const C = ctx.CubeCore;
const N = Number(process.argv[2] || 2000);

let fail = 0, pass = 0;
function ok(cond, msg) { if (cond) pass++; else { fail++; console.log('✗', msg); } }

// ---- 基本轉動 ----
for (const f of ['R', 'L', 'U', 'D', 'F', 'B', 'x', 'y', 'z']) {
  ok(new C.Cube().apply([f, f, f, f]).isSolved(), f + ' 轉四次要回到原狀');
  ok(new C.Cube().apply([f, f + "'"]).isSolved(), f + " 和 " + f + "' 互相抵銷");
  ok(new C.Cube().apply([f + '2', f + '2']).isSolved(), f + '2 兩次回原狀');
}
ok(new C.Cube().apply("R U R' U' R U R' U' R U R' U' R U R' U' R U R' U' R U R' U'").isSolved(), '固定手法做 6 次回原狀');
// 方向檢查：R 會把前面的貼紙帶到頂面
{
  const c = new C.Cube().apply('R');
  ok(c.colorAt([1, 1, 1], [0, 1, 0]) === 'G', 'R 之後右前上頂面應該是綠色');
  const u = new C.Cube().apply('U');
  ok(u.colorAt([0, 1, 1], [0, 0, 1]) === 'R', 'U 之後前面頂排應該是紅色（右面轉到前面）');
  const f = new C.Cube().apply('F');
  ok(f.colorAt([1, 0, 1], [1, 0, 0]) === 'Y', 'F 之後右面左排應該是黃色（頂面轉到右面）');
  const d = new C.Cube().apply('D');
  ok(d.colorAt([0, -1, 1], [0, 0, 1]) === 'O', 'D 之後前面底排應該是橘色（左面轉到前面）');
  const l = new C.Cube().apply('L');
  ok(l.colorAt([-1, -1, 1], [0, 0, 1]) === 'Y', 'L 之後前面左下應該是黃色（頂面轉到前面）');
  const b = new C.Cube().apply('B');
  ok(b.colorAt([-1, 0, -1], [-1, 0, 0]) === 'Y', 'B 之後左面上中應該是黃色（頂面轉到左面）');
}
// 解析
{
  const p = C.parseAlg("R U R' U'  F2 D’ B2'");
  ok(p.moves.join(' ') === "R U R' U' F2 D' B2" && !p.error, '解析一般公式');
  ok(C.parseAlg('R Q U').error, '看不懂的字要回報錯誤');
  ok(C.parseAlg("RUR'U'").moves.length === 4, '沒有空格也能解析');
}

// ---- 公式性質 ----
function moved(alg) {
  const c = new C.Cube().apply(alg);
  return c.cubies.filter(k => C.Cube.prototype.typeOf(k) !== 'center' && !(k.pos.join() === k.home.join() && k.rot.join() === '1,0,0,0,1,0,0,0,1'));
}
{
  const a = moved(C.ALG.aperm);
  ok(a.length === 3 && a.every(k => k.home[1] === 1 && C.Cube.prototype.typeOf(k) === 'corner'), 'A 公式只動頂層 3 個角');
  const ac = new C.Cube().apply(C.ALG.aperm);
  ok(C.stageDone(ac, 5), 'A 公式不破壞前 5 關');
  const u = moved(C.ALG.uperm);
  ok(u.length === 3 && u.every(k => k.home[1] === 1 && C.Cube.prototype.typeOf(k) === 'edge'), 'U 公式只動頂層 3 個邊');
  ok(C.stageDone(new C.Cube().apply(C.ALG.uperm), 6), 'U 公式不破壞前 6 關');
  ok(C.stageDone(new C.Cube().apply(C.ALG.sune), 4), 'Sune 不破壞前 4 關');
  ok(C.stageDone(new C.Cube().apply(C.ALG.cross), 3), '黃十字公式不破壞前 3 關');
  ok(C.stageDone(new C.Cube().apply(C.ALG.midRight), 2), '中層往右公式不破壞前 2 關');
  ok(C.stageDone(new C.Cube().apply(C.ALG.midLeft), 2), '中層往左公式不破壞前 2 關');
  ok(C.stageDone(new C.Cube().apply(C.ALG.sexy), 1), '固定手法不破壞十字');
  // 往右公式：插入的是右前中層邊
  const r = new C.Cube().apply(C.invertAlg(C.ALG.midRight));
  ok(!r.pieceSolvedAt([1, 0, 1]) && r.pieceSolvedAt([-1, 0, 1]), '往右公式處理的是右前中層邊');
  const l = new C.Cube().apply(C.invertAlg(C.ALG.midLeft));
  ok(!l.pieceSolvedAt([-1, 0, 1]) && l.pieceSolvedAt([1, 0, 1]), '往左公式處理的是左前中層邊');
}

// ---- 去掉整顆轉 ----
{
  const rng = C.mulberry32(7);
  for (let i = 0; i < 200; i++) {
    const seq = C.randomScramble(rng, 15);
    const rots = ['y', "y'", 'y2', 'x', 'z'];
    const mixed = [];
    seq.forEach(mv => { mixed.push(mv); if (rng() < 0.3) mixed.push(rots[Math.floor(rng() * 5)]); });
    const a = new C.Cube().apply(mixed).signature();
    const b = new C.Cube().apply(C.stripRotations(mixed));
    let same = false;
    for (const pre of [[], ['x'], ['x2'], ["x'"], ['z'], ["z'"]]) for (const yy of [[], ['y'], ['y2'], ["y'"]]) {
      if (b.clone().apply(pre.concat(yy)).signature() === a) same = true;
    }
    ok(same, '去掉整顆轉後等價 #' + i);
  }
}

// ---- 大量隨機打亂 ----
const rng = C.mulberry32(12345);
const stageMoves = [0, 0, 0, 0, 0, 0, 0, 0];
let total = 0, maxLen = 0, yCount = 0;
const caseCount = {};
const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const scr = C.randomScramble(rng, 20 + (i % 6));
  const cube = new C.Cube().apply(scr);
  let steps;
  try { steps = C.solve(cube); } catch (e) { ok(false, '解題器錯誤：' + e.message + ' 打亂：' + scr.join(' ')); continue; }
  const c = cube.clone();
  let lastStage = 0, broke = false;
  for (const s of steps) {
    if (s.stage < lastStage) broke = true;
    if (s.stage > lastStage) {
      // 進入新關卡時，前面的關卡都必須完成
      if (!C.stageDone(c, s.stage - 1)) broke = true;
      lastStage = s.stage;
    }
    c.apply(s.moves);
    stageMoves[s.stage] += s.moves.filter(m => !C.isRotation(m)).length;
    yCount += s.moves.filter(m => C.isRotation(m)).length;
    caseCount[s.caseKey] = (caseCount[s.caseKey] || 0) + 1;
    if (!s.explain || !s.hint || !s.title) broke = true;
  }
  ok(!broke, '關卡順序或說明有問題：' + scr.join(' '));
  ok(c.isSolved(), '沒有解完：' + scr.join(' '));
  const len = steps.reduce((a, s) => a + s.moves.length, 0);
  total += len; maxLen = Math.max(maxLen, len);
}
const ms = Date.now() - t0;

// ---- 打亂含整顆轉（白色不在底面）----
for (const pre of [['x'], ['z2'], ["z'"], ['x2', 'y']]) {
  const c = new C.Cube().apply(pre.concat(C.randomScramble(C.mulberry32(3), 20)));
  const steps = C.solve(c);
  steps.forEach(s => c.apply(s.moves));
  ok(c.isSolved(), '含整顆轉的打亂要能解完：' + pre.join(' '));
}

// ---- 練習題 ----
for (let n = 1; n <= 7; n++) {
  const r = C.mulberry32(100 + n);
  for (let i = 0; i < 60; i++) {
    const p = C.genPractice(n, r);
    ok(C.stageDone(p.cube, n - 1) && !C.stageCheck(p.cube, n), '練習題 ' + n + ' 狀態不對');
    const fromSetup = new C.Cube().apply(p.setup);
    ok(fromSetup.signature() === p.cube.signature(), '練習題 ' + n + ' 設定公式不對');
    const c = p.cube.clone();
    p.steps.forEach(s => c.apply(s.moves));
    ok(C.stageDone(c, n), '練習題 ' + n + ' 解答做完要完成這一關');
  }
}

// ---- 示範 ----
const DEMOS = { 1: ['daisy-mid', 'daisy-top', 'cross-flip'], 2: ['corner-top-1', 'corner-top-3', 'corner-top-5', 'corner-stuck'], 3: ['mid-right', 'mid-left', 'mid-stuck'], 4: ['oll-dot', 'oll-L', 'oll-line'], 5: ['sune-0', 'sune-1', 'sune-2'], 6: ['cp-headlights', 'cp-none'], 7: ['ep-one', 'ep-none'] };
for (const [st, keys] of Object.entries(DEMOS)) for (const k of keys) {
  const d = C.findDemo(Number(st), k);
  ok(d && d.step.caseKey === k, '找不到示範：' + k);
}

console.log('\n各情況出現次數：', JSON.stringify(caseCount));
console.log('平均每關轉動數：', stageMoves.map(x => (x / N).toFixed(1)).join(' / '));
console.log(`平均總步數 ${(total / N).toFixed(1)}，最多 ${maxLen}，平均整顆轉 ${(yCount / N).toFixed(1)} 次，解 ${N} 組花 ${ms} ms`);
console.log(`\n通過 ${pass}，失敗 ${fail}`);
process.exit(fail ? 1 : 0);
