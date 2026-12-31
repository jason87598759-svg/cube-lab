// 輸入方塊狀態的測試：node tests/input.test.mjs [組數]
// 模擬「照手上方塊塗顏色 → 檢查 → 用層先法復原」，以及各種輸入錯誤
import { loadCore } from './load-core.mjs';

const ctx = loadCore(['cube-core.js', 'cube-input.js']);
const C = ctx.CubeCore, I = ctx.CubeInput;
const N = Number(process.argv[2] || 500);
let pass = 0, fail = 0;
function ok(c, msg) { if (c) pass++; else { fail++; console.log('✗ ' + msg); } }
const rng = C.mulberry32(20261231);
const pick = a => a[Math.floor(rng() * a.length)];

function solveCheck(cube, label) {
  const fl = I.fromCube(cube);
  const v = I.validate(fl);
  if (!v.ok) { ok(false, label + ' 合法狀態被判成錯誤：' + v.errors.map(e => e.msg).join(' / ')); return; }
  ok(v.cube.signature() === cube.signature(), label + ' 從顏色反推回來的方塊要和原本一樣');
  ok(JSON.stringify(I.fromCube(v.cube)) === JSON.stringify(fl), label + ' 反推的方塊再轉成顏色要和輸入一樣');
  let steps;
  try { steps = C.solve(v.cube); } catch (e) { ok(false, label + ' 解題器出錯：' + e.message); return; }
  const c = v.cube.clone();
  let last = 0, orderOk = true;
  for (const s of steps) { if (s.stage < last) orderOk = false; last = Math.max(last, s.stage); c.apply(s.moves); }
  ok(orderOk, label + ' 關卡順序正確');
  ok(c.isSolved(), label + ' 照解法做完要復原');
}

// ---- 1. 隨機打亂 ----
for (let i = 0; i < N; i++) solveCheck(new C.Cube().apply(C.randomScramble(rng, 25)), `打亂 #${i}`);

// ---- 2. 直接隨機產生的合法狀態（每顆塊隨機放、隨機方向，再修正成真的方塊轉得出來的狀態）----
const ROTS = [];
(function () { // 24 種旋轉
  const seen = new Set();
  const gens = [C.rotMat(0, 1), C.rotMat(1, 1), C.rotMat(2, 1)];
  const q = [C.I3];
  while (q.length) { const m = q.shift(); const k = m.join(','); if (seen.has(k)) continue; seen.add(k); ROTS.push(m); gens.forEach(g => q.push(C.mmul(g, m))); }
})();
function randomState() {
  const cube = new C.Cube();
  for (const type of ['corner', 'edge']) {
    const pieces = cube.cubies.filter(k => cube.typeOf(k) === type);
    const slots = pieces.map(k => k.home.slice());
    for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
    pieces.forEach((k, i) => {
      const opts = ROTS.filter(R => C.veq(C.mvec(R, k.home), slots[i]));
      k.pos = slots[i]; k.rot = pick(opts);
    });
  }
  // 依照檢查結果修正：扭轉一顆角、翻一顆邊、交換兩顆邊
  for (let guard = 0; guard < 6; guard++) {
    const v = I.validate(I.fromCube(cube));
    if (v.ok) return cube;
    const kinds = v.errors.map(e => e.kind);
    if (kinds.includes('twist')) {
      const k = cube.cubies.find(k => cube.typeOf(k) === 'corner');
      const p = k.pos, axisRot = ROTS.filter(R => C.veq(C.mvec(R, p), p) && R.join() !== C.I3.join());
      k.rot = C.mmul(axisRot[0], k.rot);
    } else if (kinds.includes('flip')) {
      const k = cube.cubies.find(k => cube.typeOf(k) === 'edge');
      const p = k.pos, fl = ROTS.filter(R => C.veq(C.mvec(R, p), p) && R.join() !== C.I3.join())[0];
      k.rot = C.mmul(fl, k.rot);
    } else if (kinds.includes('parity')) {
      const es = cube.cubies.filter(k => cube.typeOf(k) === 'edge');
      const a = es[0], b = es[1];
      // 交換位置，方向跟著換過去
      const ra = ROTS.find(R => C.veq(C.mvec(R, a.home), b.pos) && C.veq(C.mvec(R, [0, 0, 0]), [0, 0, 0]) && sameOrient(R, a, b));
      const rb = ROTS.find(R => C.veq(C.mvec(R, b.home), a.pos) && sameOrient(R, b, a));
      [a.pos, b.pos] = [b.pos, a.pos]; a.rot = ra; b.rot = rb;
    } else throw new Error('無法修正：' + kinds.join(','));
  }
  throw new Error('修正失敗');
}
/* 交換兩顆邊塊時，讓「主要顏色朝向」保持一樣（只為了產生測試資料） */
function sameOrient(R, piece, other) {
  const n = C.mvec(R, piece.home.map((v, i) => i === piece.home.findIndex(x => x !== 0) ? v : 0));
  const m = C.mvec(other.rot, other.home.map((v, i) => i === other.home.findIndex(x => x !== 0) ? v : 0));
  return C.veq(n, m);
}
for (let i = 0; i < N; i++) solveCheck(randomState(), `隨機狀態 #${i}`);

// ---- 3. 故意輸入錯的狀態 ----
const base = new C.Cube().apply("R U2 F' L D2 B R' U F2 D' L2 B2 U R2 F2 D L2 U' B' R'");
const good = I.fromCube(base);
const slots = I.SLOTS;
const corner = slots.find(s => s.type === 'corner'), edge = slots.find(s => s.type === 'edge');
const cellsOf = s => s.cells.map(c => [c.face, c.idx]);
function expectErr(fl, kind, label, extra) {
  const v = I.validate(fl);
  const e = v.errors.find(x => x.kind === kind);
  ok(!v.ok && !!e, `${label}：應該回報 ${kind}，實際：${v.ok ? '通過' : v.errors.map(x => x.kind).join(',')}`);
  if (e && extra) ok(extra(e, v), `${label}：訊息內容不對：${e.msg}`);
  if (e) console.log(`  [${label}] ${e.msg.slice(0, 120)}${e.msg.length > 120 ? '…' : ''}`);
  return v;
}
// 3a. 塗錯一格：每色數量 + 指出哪顆塊
{
  const fl = I.clone(good); const [f, i] = cellsOf(edge)[0];
  const orig = fl[f][i]; const other = I.COLORS.find(c => c !== orig && c !== fl[cellsOf(edge)[1][0]][cellsOf(edge)[1][1]] && c !== { W: 'Y', Y: 'W', G: 'B', B: 'G', R: 'O', O: 'R' }[orig]);
  fl[f][i] = other;
  const v = expectErr(fl, 'count', '塗錯一格', e => e.msg.includes(C.COLOR_NAME[other] + '色 10 格') && e.msg.includes(C.COLOR_NAME[orig] + '色 8 格'));
  ok(v.errors.some(e => (e.kind === 'piece' || e.kind === 'dup') && e.cells.length), '塗錯一格：要指出可疑的塊和格子');
}
// 3b. 邊塊出現對面色
{
  const fl = I.clone(good); const [a, b] = cellsOf(edge);
  fl[a[0]][a[1]] = 'W'; fl[b[0]][b[1]] = 'Y';
  expectErr(fl, 'piece', '邊塊白黃', e => e.msg.includes('對面的顏色') && e.msg.includes(C.posName(edge.pos)) && e.cells.length === 2);
}
// 3c. 同一顆塊兩格同色
{
  const fl = I.clone(good); const [a, b] = cellsOf(edge);
  fl[b[0]][b[1]] = fl[a[0]][a[1]];
  expectErr(fl, 'piece', '邊塊兩格同色', e => e.msg.includes('兩格都是'));
}
// 3d. 角塊兩格塗反（鏡像）
{
  const fl = I.clone(good); const [a, b] = cellsOf(corner);
  [fl[a[0]][a[1]], fl[b[0]][b[1]]] = [fl[b[0]][b[1]], fl[a[0]][a[1]]];
  expectErr(fl, 'mirror', '角塊兩格對調', e => e.msg.includes('左右顛倒') && e.cells.length === 3);
}
// 3e. 同一顆塊出現兩次（把另一顆邊塊塗成一樣）
{
  const fl = I.clone(good);
  const e2 = slots.filter(s => s.type === 'edge')[3];
  cellsOf(e2).forEach(([f, i], k) => { const [f0, i0] = cellsOf(edge)[k]; fl[f][i] = fl[f0][i0]; });
  expectErr(fl, 'dup', '重複的邊塊', e => e.msg.includes('出現了 2 次') && e.msg.includes('沒有出現') && e.cells.length === 4);
}
// 3f. 角塊原地扭轉
{
  const fl = I.clone(good); const cs = cellsOf(corner); const v = cs.map(([f, i]) => fl[f][i]);
  cs.forEach(([f, i], k) => { fl[f][i] = v[(k + 1) % 3]; });
  const r = I.validate(fl);
  ok(!r.ok && r.errors.some(e => e.kind === 'twist' || e.kind === 'mirror'), '角塊三格轉一格：要被擋下');
  // 用模型做一次真正的扭轉（一定是 twist）
  const cube = base.clone(); const k = cube.at(corner.pos);
  const twistR = ROTS.filter(R => C.veq(C.mvec(R, corner.pos), corner.pos) && R.join() !== C.I3.join())[0];
  k.rot = C.mmul(twistR, k.rot);
  expectErr(I.fromCube(cube), 'twist', '角塊原地扭轉', e => e.msg.includes('扭轉'));
}
// 3g. 邊塊兩格塗反（翻轉）
{
  const fl = I.clone(good); const [a, b] = cellsOf(edge);
  [fl[a[0]][a[1]], fl[b[0]][b[1]]] = [fl[b[0]][b[1]], fl[a[0]][a[1]]];
  expectErr(fl, 'flip', '邊塊兩格塗反', e => e.msg.includes('翻過來'));
}
// 3h. 兩顆邊塊位置互換
{
  const es = slots.filter(s => s.type === 'edge');
  // 找兩顆在同一層、方向一致的邊塊直接整顆交換顏色
  const fl = I.clone(good);
  const A = es.find(s => C.veq(s.pos, [0, 1, 1])), B = es.find(s => C.veq(s.pos, [1, 1, 0]));
  const ca = A.cells.slice().sort((x, y) => (y.normal[1] - x.normal[1])), cb = B.cells.slice().sort((x, y) => (y.normal[1] - x.normal[1]));
  const va = ca.map(c => fl[c.face][c.idx]), vb = cb.map(c => fl[c.face][c.idx]);
  ca.forEach((c, k) => { fl[c.face][c.idx] = vb[k]; }); cb.forEach((c, k) => { fl[c.face][c.idx] = va[k]; });
  expectErr(fl, 'parity', '兩顆邊塊互換', e => e.msg.includes('對調'));
}
// 3i. 還沒塗完
{
  const fl = I.blank();
  expectErr(fl, 'empty', '空白輸入', e => e.msg.includes('48 格'));
  const fl2 = I.clone(good); fl2.R[0] = null; fl2.R[8] = null;
  expectErr(fl2, 'empty', '少塗兩格', e => e.msg.includes('2 格') && e.cells.length === 2);
}
// 3j. 中心錯
{
  const fl = I.clone(good); fl.U[4] = 'W';
  expectErr(fl, 'center', '中心錯', e => e.msg.includes('黃色'));
}
// 3k. 完成狀態本身合法
ok(I.validate(I.fromCube(new C.Cube())).ok, '完成狀態是合法的');

console.log(`\n通過 ${pass}，失敗 ${fail}`);
process.exit(fail ? 1 : 0);
