// 教學內容的查證：node tests/teach.test.mjs
// 用模擬確認「每一下的白話說明」和「小問答的答案」跟解題器實際做的事一致
import { loadCore } from './load-core.mjs';
const ctx = loadCore(['cube-core.js', 'cube-input.js', 'cube-teach.js']);
const C = ctx.CubeCore, T = ctx.CubeTeach;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('✗ ' + m); } };
const P = (x, y, z) => [x, y, z];
const rng = C.mulberry32(77);

// 收集各種步驟的實例
const samples = {};
for (let i = 0; i < 400; i++) {
  let c = new C.Cube().apply(C.randomScramble(rng, 20));
  for (const s of C.solve(c)) {
    const k = s.caseKey.replace(/-\d+$/, '');
    (samples[k] = samples[k] || []).push({ start: c.clone(), step: s });
    c.apply(s.moves);
  }
}
const groupStart = (smp, label) => {
  const c = smp.start.clone();
  for (const g of smp.step.groups) { if (g.label === label) return { c, g }; c.apply(g.moves); }
  return null;
};

// ---- R U R' U'：R 把右前下帶到上面；R U R' 之後十字右邊的邊、右後下的角回到原位 ----
{
  const c = new C.Cube();
  const dfr = c.at(P(1, -1, 1)).id, dr = c.at(P(1, -1, 0)).id, dbr = c.at(P(1, -1, -1)).id;
  c.apply('R');
  ok(C.veq(c.byId(dfr).pos, P(1, 1, 1)), 'R：右前下那一格被帶到右前上');
  c.apply("U R'");
  ok(c.pieceSolved(c.byId(dr)) && c.pieceSolved(c.byId(dbr)), "R U R'：十字右邊的邊塊、右後下的角回到原位");
}
// ---- 中層往右 / 往左 ----
for (const [key, side] of [['mid-right', 1], ['mid-left', -1]]) {
  for (const smp of (samples[key] || []).slice(0, 30)) {
    const t = smp.step.focus[0];
    const a = groupStart(smp, '拿出來'), c = a.c;
    ok(C.veq(c.byId(t).pos, P(0, 1, 1)), `${key}：拿出來之前目標邊塊在正前方頂層`);
    const corner = c.at(P(side, -1, 1)).id;
    c.move(a.g.moves[0]); c.move(a.g.moves[1]);
    ok(c.byId(corner).pos[1] === 1, `${key}：第 2 下把前下的角塊帶到頂層`);
    c.move(a.g.moves[2]);
    ok(C.veq(c.byId(t).pos, P(0, 1, 1)), `${key}：第 3 下之後目標邊塊回到正前方`);
    c.move(a.g.moves[3]);
    ok(C.stageDone(c, 1) && c.byId(corner).pos[1] === 1, `${key}：拿出來做完，十字回到原位、角塊留在頂層`);
    const b = groupStart(smp, '放回去'), d = b.c;
    const slot = P(side, 0, 1);
    d.move(b.g.moves[0]); d.move(b.g.moves[1]);
    d.move(b.g.moves[2]);
    const ep = d.byId(t).pos, cp = d.byId(corner).pos;
    const adj = [0, 1, 2].filter(i => ep[i] === cp[i]).length === 2;
    ok(adj, `${key}：放回去第 3 下之後，邊塊和角塊湊在一起（相鄰）`);
    d.move(b.g.moves[3]);
    ok(d.pieceSolved(d.byId(t)) && d.pieceSolved(d.byId(corner)) && C.stageDone(d, 2), `${key}：放回去做完，邊塊和角塊都放好、底層完整`);
  }
}
// F'：把中層右前的位置轉到頂層前面
{ const c = new C.Cube(); const id = c.at(P(1, 0, 1)).id; c.apply("F'"); ok(C.veq(c.byId(id).pos, P(0, 1, 1)), "F'：中層右前的位置被轉到頂層前面"); }
{ const c = new C.Cube(); const id = c.at(P(-1, 0, 1)).id; c.apply('F'); ok(C.veq(c.byId(id).pos, P(0, 1, 1)), 'F：中層左前的位置被轉到頂層前面'); }
// F2：花瓣從頂層翻到底層，白色從朝上變朝下
for (const smp of (samples['cross-flip'] || []).slice(0, 20)) {
  const a = groupStart(smp, '翻到底層'), c = a.c, t = smp.step.focus[0];
  const up = c.stickerFacing(c.byId(t), [0, 1, 0]) === 'W' && C.veq(c.byId(t).pos, P(0, 1, 1));
  c.apply('F2');
  ok(up && c.stickerFacing(c.byId(t), [0, -1, 0]) === 'W', 'F2：正前方的花瓣白色朝上 → 翻到底層白色朝下');
}
// R U2 R'（第 5 關後半）：前兩層、黃色十字保持
for (const smp of (samples['sune'] || []).slice(0, 20)) {
  const c = smp.start.clone().apply(smp.step.moves);
  ok(C.stageDone(c, 4), "第 5 關公式做完：前兩層和黃色十字都保持");
}
// ---- 小問答的答案要和解題器做法一致 ----
const yellowUp = (c, p) => c.colorAt(p, P(0, 1, 0)) === 'Y';
for (const smp of samples['oll-L'] || []) {
  const c = smp.start.clone(); const g = smp.step.groups.find(g => g.kind === 'align'); if (g) c.apply(g.moves);
  ok(yellowUp(c, P(0, 1, -1)) && yellowUp(c, P(-1, 1, 0)) && !yellowUp(c, P(0, 1, 1)), '第 4 關 L 形：腳指向後面和左邊');
}
for (const smp of samples['oll-line'] || []) {
  const c = smp.start.clone(); const g = smp.step.groups.find(g => g.kind === 'align'); if (g) c.apply(g.moves);
  ok(yellowUp(c, P(-1, 1, 0)) && yellowUp(c, P(1, 1, 0)), '第 4 關一字形：擺成橫的');
}
const ufl = P(-1, 1, 1);
for (const smp of samples['sune'] || []) {
  const c = smp.start.clone(); const g = smp.step.groups.find(g => g.kind === 'align'); if (g) c.apply(g.moves);
  const n = C.U_CORNERS.filter(p => yellowUp(c, p)).length;
  if (n === 1) ok(yellowUp(c, ufl), '第 5 關 1 個黃角：放在左前上');
  if (n === 0) ok(c.colorAt(ufl, P(-1, 0, 0)) === 'Y', '第 5 關 0 個黃角：左前上的黃色朝左');
  if (n === 2) ok(c.colorAt(ufl, P(0, 0, 1)) === 'Y', '第 5 關 2 個黃角：左前上的黃色朝前');
}
for (const smp of samples['cp-headlights'] || []) {
  const c = smp.start.clone(); const g = smp.step.groups.find(g => g.kind === 'align'); if (g) c.apply(g.moves);
  ok(c.colorAt(P(1, 1, -1), P(0, 0, -1)) === c.colorAt(P(-1, 1, -1), P(0, 0, -1)), '第 6 關：做公式時大燈在後面');
}
for (const smp of samples['ep-one'] || []) {
  const c = smp.start.clone(); const g = smp.step.groups.find(g => g.kind === 'rotate'); if (g) c.apply(g.moves);
  ok([P(-1, 1, -1), P(0, 1, -1), P(1, 1, -1)].every(p => c.pieceSolvedAt(p)), '第 7 關：整排對的那一面放在後面');
  ok(smp.step.groups.every(g => g.kind !== 'align'), '第 7 關：放到後面是轉整顆方塊，不是轉 U');
}
// ---- 白話位置、追蹤、比對 ----
{
  const c = new C.Cube().apply("R U R' U'");
  const d = T.diff(new C.Cube(), C.parseAlg("R U R' U'").moves);
  ok(d.changed.length > 0 && d.back.length > 0, '比對：R U R\' U\' 會有改變的塊和回到原位的塊');
  const tr = T.trackPiece(new C.Cube(), ['R', 'U'], new C.Cube().at(P(1, -1, 1)).id);
  ok(C.veq(tr[0].to, P(1, 1, 1)) && C.veq(tr[1].to, P(-1, 1, 1)), '追蹤：右前下的角 R → 右前上，U → 左前上');
  const tp = T.trailPoints(new C.Cube(), ['R', 'U'], new C.Cube().at(P(1, -1, 1)).id, 10);
  const last = tp.points[tp.points.length - 1];
  ok(tp.marks.length === 3 && last.every((v, i) => Math.abs(v - [-1, 1, 1][i]) < 1e-9), '軌跡最後一點在左前上');
  const tl = T.protectTimeline(new C.Cube(), ['R', 'U', "R'", "U'"], T.completedIds(new C.Cube(), 3));
  ok(tl.map(x => x.phase).join(',') === 'away,process,back,process', '移開 → 處理 → 放回：R 移開、U 處理、R\' 放回：' + tl.map(x => x.phase).join(','));
}
// 每個示範都能產生四步教學內容
for (const key of Object.keys(samples)) {
  const smp = samples[key][0];
  const notes = T.moveNotes(smp.start, smp.step);
  ok(notes.length === smp.step.moves.length && notes.every(n => n.plain), `${key}：每一下都有白話說明`);
  ok(T.purpose(smp.start, smp.step).length > 5, `${key}：有目的說明`);
}
for (let n = 1; n <= 7; n++) ok(T.QUIZ[n] && T.QUIZ[n].length >= 1 && T.QUIZ[n].length <= 2 && T.METAPHOR[n], `第 ${n} 關有 1～2 題小問答和比喻`);
console.log(`\n通過 ${pass}，失敗 ${fail}`);
process.exit(fail ? 1 : 0);
