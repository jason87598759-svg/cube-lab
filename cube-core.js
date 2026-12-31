/* 魔術方塊模型與層先法解題器（瀏覽器與 node 測試共用） */
(function (root) {
'use strict';

/* ========== 基本定義 ==========
 * 座標：x 往右（R）、y 往上（U）、z 往前（F）
 * 標準拿法：黃色朝上、白色朝下、綠色朝前、藍色朝後、紅色朝右、橘色朝左
 */
var FACE_KEYS = ['U', 'D', 'R', 'L', 'F', 'B'];
var NORMAL = { U: [0, 1, 0], D: [0, -1, 0], R: [1, 0, 0], L: [-1, 0, 0], F: [0, 0, 1], B: [0, 0, -1] };
var HOME_COLOR = { U: 'Y', D: 'W', R: 'R', L: 'O', F: 'G', B: 'B' };
var COLOR_NAME = { Y: '黃', W: '白', R: '紅', O: '橘', G: '綠', B: '藍' };
var FACE_NAME = { U: '頂面', D: '底面', R: '右面', L: '左面', F: '前面', B: '後面' };

function faceOf(n) {
  for (var i = 0; i < 6; i++) {
    var f = FACE_KEYS[i], m = NORMAL[f];
    if (m[0] === n[0] && m[1] === n[1] && m[2] === n[2]) return f;
  }
  return null;
}
function veq(a, b) { return a[0] === b[0] && a[1] === b[1] && a[2] === b[2]; }

/* 3×3 整數矩陣（列優先） */
var I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
function mmul(a, b) {
  var r = new Array(9);
  for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++)
    r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return r;
}
function mvec(a, v) {
  return [a[0] * v[0] + a[1] * v[1] + a[2] * v[2], a[3] * v[0] + a[4] * v[1] + a[5] * v[2], a[6] * v[0] + a[7] * v[1] + a[8] * v[2]];
}
function mT(a) { return [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]]; }
/* 繞 +x、+y、+z 逆時針 90°（從軸的正方向往原點看） */
var ROT90 = [[1, 0, 0, 0, 0, -1, 0, 1, 0], [0, 0, 1, 0, 1, 0, -1, 0, 0], [0, -1, 0, 1, 0, 0, 0, 0, 1]];
var ROT_CACHE = {};
function rotMat(axis, q) {
  q = ((q % 4) + 4) % 4;
  var key = axis + ':' + q;
  if (ROT_CACHE[key]) return ROT_CACHE[key];
  var m = I3;
  for (var i = 0; i < q; i++) m = mmul(ROT90[axis], m);
  ROT_CACHE[key] = m;
  return m;
}

/* 每個符號：轉哪一軸、哪一層（null 代表整顆）、順時針對應的旋轉方向 */
var MOVE_DEF = {
  R: { axis: 0, layer: 1, dir: -1 }, L: { axis: 0, layer: -1, dir: 1 },
  U: { axis: 1, layer: 1, dir: -1 }, D: { axis: 1, layer: -1, dir: 1 },
  F: { axis: 2, layer: 1, dir: -1 }, B: { axis: 2, layer: -1, dir: 1 },
  x: { axis: 0, layer: null, dir: -1 }, y: { axis: 1, layer: null, dir: -1 }, z: { axis: 2, layer: null, dir: -1 }
};

/* ========== 符號解析 ========== */
function normalizeText(s) {
  return String(s).replace(/[’‘`´′]/g, "'").replace(/[（(\[\]）)]/g, ' ');
}
function parseMove(tok) {
  if (typeof tok !== 'string') return tok;
  var m = /^([RLUDFBxyz])(2'|'2|2|'|)$/.exec(normalizeText(tok).trim());
  if (!m) throw new Error('看不懂的符號：' + tok);
  var amt = m[2] === '' ? 1 : (m[2] === "'" ? -1 : 2);
  return { face: m[1], amt: amt };
}
function moveStr(m) {
  if (typeof m === 'string') m = parseMove(m);
  return m.face + (m.amt === -1 ? "'" : m.amt === 2 ? '2' : '');
}
/* 解析一串公式；回傳 { moves: ['R', "U'", ...], error } */
function parseAlg(str) {
  var s = normalizeText(str || '');
  var out = [], re = /([RLUDFBxyz])(2'|'2|2|'|)/g, last = 0, m, bad = '';
  while ((m = re.exec(s))) {
    var gap = s.slice(last, m.index);
    if (gap.trim()) bad += gap.trim() + ' ';
    out.push(moveStr({ face: m[1], amt: m[2] === '' ? 1 : (m[2] === "'" ? -1 : 2) }));
    last = re.lastIndex;
  }
  var tail = s.slice(last);
  if (tail.trim()) bad += tail.trim();
  return { moves: out, error: bad ? ('有看不懂的部分：「' + bad.trim() + '」') : null };
}
function invertMove(mv) {
  var m = parseMove(mv);
  return moveStr({ face: m.face, amt: m.amt === 2 ? 2 : -m.amt });
}
function invertAlg(moves) { return moves.slice().reverse().map(invertMove); }
function isRotation(mv) { return /^[xyz]/.test(mv); }

/* 把 k 個順時針四分之一圈轉成符號 */
function turns(face, k) {
  k = ((k % 4) + 4) % 4;
  return k === 0 ? [] : k === 1 ? [face] : k === 2 ? [face + '2'] : [face + "'"];
}

/* 合併相鄰同一面的轉動（例如 U U → U2） */
function simplify(moves) {
  var out = [];
  moves.forEach(function (mv) {
    var m = parseMove(mv);
    if (out.length) {
      var p = parseMove(out[out.length - 1]);
      if (p.face === m.face) {
        out.pop();
        var k = ((p.amt === 2 ? 2 : (p.amt + 4) % 4) + (m.amt === 2 ? 2 : (m.amt + 4) % 4)) % 4;
        out = out.concat(turns(m.face, k));
        return;
      }
    }
    out.push(moveStr(m));
  });
  return out;
}

/* ========== 方塊模型 ========== */
function Cube() {
  this.cubies = [];
  var id = 0;
  for (var x = -1; x <= 1; x++) for (var y = -1; y <= 1; y++) for (var z = -1; z <= 1; z++) {
    if (!x && !y && !z) continue;
    this.cubies.push({ id: id++, home: [x, y, z], pos: [x, y, z], rot: I3.slice() });
  }
}
Cube.prototype.clone = function () {
  var c = Object.create(Cube.prototype);
  c.cubies = this.cubies.map(function (k) { return { id: k.id, home: k.home, pos: k.pos.slice(), rot: k.rot.slice() }; });
  return c;
};
Cube.prototype.move = function (mv) {
  var m = parseMove(mv), d = MOVE_DEF[m.face];
  var R = rotMat(d.axis, d.dir * m.amt);
  for (var i = 0; i < this.cubies.length; i++) {
    var k = this.cubies[i];
    if (d.layer === null || k.pos[d.axis] === d.layer) {
      k.pos = mvec(R, k.pos);
      k.rot = mmul(R, k.rot);
    }
  }
  return this;
};
Cube.prototype.apply = function (alg) {
  var ms = typeof alg === 'string' ? parseAlg(alg).moves : alg;
  for (var i = 0; i < ms.length; i++) this.move(ms[i]);
  return this;
};
/* 這一動會轉到哪些塊（id） */
Cube.prototype.affected = function (mv) {
  var m = parseMove(mv), d = MOVE_DEF[m.face];
  return this.cubies.filter(function (k) { return d.layer === null || k.pos[d.axis] === d.layer; }).map(function (k) { return k.id; });
};
Cube.prototype.at = function (p) {
  for (var i = 0; i < this.cubies.length; i++) if (veq(this.cubies[i].pos, p)) return this.cubies[i];
  return null;
};
Cube.prototype.byId = function (id) { return this.cubies[id]; };
/* 某個位置、朝某個方向的貼紙顏色 */
Cube.prototype.colorAt = function (p, n) {
  var k = this.at(p);
  var hn = mvec(mT(k.rot), n);
  for (var a = 0; a < 3; a++) if (hn[a] !== 0) return k.home[a] === hn[a] ? HOME_COLOR[faceOf(hn)] : null;
  return null;
};
Cube.prototype.centerColor = function (f) { return this.colorAt(NORMAL[f], NORMAL[f]); };
Cube.prototype.faceWithCenter = function (color) {
  for (var i = 0; i < 6; i++) if (this.centerColor(FACE_KEYS[i]) === color) return FACE_KEYS[i];
  return null;
};
/* 一顆塊的所有貼紙：[{ color, normal }] */
Cube.prototype.stickers = function (k) {
  var out = [];
  for (var a = 0; a < 3; a++) {
    if (k.home[a] === 0) continue;
    var hn = [0, 0, 0]; hn[a] = k.home[a];
    out.push({ color: HOME_COLOR[faceOf(hn)], normal: mvec(k.rot, hn) });
  }
  return out;
};
Cube.prototype.colorsOf = function (k) { return this.stickers(k).map(function (s) { return s.color; }); };
Cube.prototype.typeOf = function (k) {
  var n = Math.abs(k.home[0]) + Math.abs(k.home[1]) + Math.abs(k.home[2]);
  return n === 1 ? 'center' : n === 2 ? 'edge' : 'corner';
};
/* 依顏色找塊 */
Cube.prototype.find = function (colors) {
  var self = this;
  for (var i = 0; i < this.cubies.length; i++) {
    var cs = this.colorsOf(this.cubies[i]);
    if (cs.length === colors.length && colors.every(function (c) { return cs.indexOf(c) >= 0; })) return this.cubies[i];
  }
  return null;
};
/* 某顆塊在它朝某方向的貼紙顏色 */
Cube.prototype.stickerFacing = function (k, n) {
  var ss = this.stickers(k);
  for (var i = 0; i < ss.length; i++) if (veq(ss[i].normal, n)) return ss[i].color;
  return null;
};
/* 塊是否在正確位置且方向正確（以目前中心為準） */
Cube.prototype.pieceSolved = function (k) {
  var self = this;
  return this.stickers(k).every(function (s) { return s.color === self.centerColor(faceOf(s.normal)); });
};
Cube.prototype.pieceSolvedAt = function (p) { return this.pieceSolved(this.at(p)); };
Cube.prototype.isSolved = function () {
  var self = this;
  return this.cubies.every(function (k) { return self.pieceSolved(k); });
};
/* 每一面 9 格（展開圖用的閱讀順序） */
var FACE_GRID = {
  U: function (r, c) { return [-1 + c, 1, -1 + r]; },
  D: function (r, c) { return [-1 + c, -1, 1 - r]; },
  F: function (r, c) { return [-1 + c, 1 - r, 1]; },
  B: function (r, c) { return [1 - c, 1 - r, -1]; },
  R: function (r, c) { return [1, 1 - r, 1 - c]; },
  L: function (r, c) { return [-1, 1 - r, -1 + c]; }
};
Cube.prototype.facelets = function () {
  var out = {}, self = this;
  FACE_KEYS.forEach(function (f) {
    out[f] = [];
    for (var r = 0; r < 3; r++) for (var c = 0; c < 3; c++) {
      var p = FACE_GRID[f](r, c);
      out[f].push({ color: self.colorAt(p, NORMAL[f]), id: self.at(p).id });
    }
  });
  return out;
};
Cube.prototype.signature = function () {
  /* 中心塊自轉看不到，不列入比較 */
  var self = this;
  return this.cubies.map(function (k) { return k.pos.join(',') + '|' + (self.typeOf(k) === 'center' ? '' : k.rot.join(',')); }).join(';');
};

/* ========== 打亂 ========== */
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function randomScramble(rng, len) {
  rng = rng || Math.random; len = len || 20;
  var faces = ['R', 'L', 'U', 'D', 'F', 'B'], axis = { R: 0, L: 0, U: 1, D: 1, F: 2, B: 2 }, sfx = ['', "'", '2'];
  var out = [], prev = null, prev2 = null;
  while (out.length < len) {
    var f = faces[Math.floor(rng() * 6)];
    if (f === prev) continue;
    if (prev && prev2 && axis[f] === axis[prev] && axis[prev] === axis[prev2]) continue;
    if (prev && axis[f] === axis[prev] && prev2 === f) continue;
    out.push(f + sfx[Math.floor(rng() * 3)]);
    prev2 = prev; prev = f;
  }
  return out;
}

/* 把含有整顆轉（x y z）的公式改寫成只有面轉的等價公式 */
function stripRotations(moves) {
  var M = I3, out = [];
  moves.forEach(function (mv) {
    var m = parseMove(mv), d = MOVE_DEF[m.face];
    if (d.layer === null) { M = mmul(rotMat(d.axis, d.dir * m.amt), M); return; }
    var f = faceOf(mvec(mT(M), NORMAL[m.face]));
    out.push(moveStr({ face: f, amt: m.amt }));
  });
  return simplify(out);
}

/* ========== 層先法解題器 ========== */
var STAGE_TITLES = ['認識方塊', '底層白色十字', '底層四個角', '中層四個邊', '頂層黃色十字', '頂層黃色全面', '頂層角塊歸位', '頂層邊塊歸位'];

var ALG = {
  sexy: ['R', 'U', "R'", "U'"],
  midRight: ['U', 'R', "U'", "R'", "U'", "F'", 'U', 'F'],
  midLeft: ["U'", "L'", 'U', 'L', 'U', 'F', "U'", "F'"],
  cross: ['F', 'R', 'U', "R'", "U'", "F'"],
  sune: ['R', 'U', "R'", 'U', 'R', 'U2', "R'"],
  aperm: ["R'", 'F', "R'", 'B2', 'R', "F'", "R'", 'B2', 'R2'],
  uperm: ['R', "U'", 'R', 'U', 'R', 'U', 'R', "U'", "R'", "U'", 'R2']
};
var ALG_GROUPS = {
  midRight: [{ label: '拿出來', moves: ['U', 'R', "U'", "R'"] }, { label: '放回去', moves: ["U'", "F'", 'U', 'F'] }],
  midLeft: [{ label: '拿出來', moves: ["U'", "L'", 'U', 'L'] }, { label: '放回去', moves: ['U', 'F', "U'", "F'"] }],
  cross: [{ label: '轉開前面', moves: ['F'] }, { label: '固定手法', moves: ['R', 'U', "R'", "U'"] }, { label: '轉回前面', moves: ["F'"] }],
  sune: [{ label: '前半', moves: ['R', 'U', "R'", 'U'] }, { label: '後半', moves: ['R', 'U2', "R'"] }],
  aperm: [{ label: '前半', moves: ["R'", 'F', "R'", 'B2'] }, { label: '後半', moves: ['R', "F'", "R'", 'B2'] }, { label: '收尾', moves: ['R2'] }],
  uperm: [{ label: '第一段', moves: ['R', "U'", 'R', 'U'] }, { label: '第二段', moves: ['R', 'U', 'R', "U'"] }, { label: '收尾', moves: ["R'", "U'", 'R2'] }]
};
function cloneGroups(gs) { return gs.map(function (g) { return { label: g.label, moves: g.moves.slice() }; }); }

var U_EDGES = [[0, 1, 1], [1, 1, 0], [0, 1, -1], [-1, 1, 0]];
var U_CORNERS = [[1, 1, 1], [1, 1, -1], [-1, 1, -1], [-1, 1, 1]];
var D_EDGES = [[0, -1, 1], [1, -1, 0], [0, -1, -1], [-1, -1, 0]];
var D_CORNERS = [[1, -1, 1], [1, -1, -1], [-1, -1, -1], [-1, -1, 1]];
var M_EDGES = [[1, 0, 1], [1, 0, -1], [-1, 0, -1], [-1, 0, 1]];
var UP = [0, 1, 0];

function stageCheck(cube, n) {
  var U = cube.centerColor('U');
  switch (n) {
    case 1: return D_EDGES.every(function (p) { return cube.pieceSolvedAt(p); });
    case 2: return D_CORNERS.every(function (p) { return cube.pieceSolvedAt(p); });
    case 3: return M_EDGES.every(function (p) { return cube.pieceSolvedAt(p); });
    case 4: return U_EDGES.every(function (p) { return cube.colorAt(p, UP) === U; });
    case 5: return U_CORNERS.every(function (p) { return cube.colorAt(p, UP) === U; });
    case 6: return U_CORNERS.every(function (p) { return cube.pieceSolvedAt(p); });
    case 7: return cube.isSolved();
  }
  return true;
}
/* 第 1 到 n 關是否都完成 */
function stageDone(cube, n) {
  for (var i = 1; i <= n; i++) if (!stageCheck(cube, i)) return false;
  return true;
}
/* 目前位於第幾關（第一個還沒完成的關卡；全部完成回傳 8） */
function currentStage(cube) {
  for (var i = 1; i <= 7; i++) if (!stageCheck(cube, i)) return i;
  return 8;
}

/* 整顆繞 y 轉 k 次（像 U 的方向）之後，位置 p 會到哪裡 */
function yTurnsToBring(p, target) {
  for (var k = 0; k < 4; k++) if (veq(mvec(rotMat(1, -k), p), target)) return k;
  return -1;
}
function cn(c) { return COLOR_NAME[c]; }

function makeSolver() {
  var HEADLIGHT_TARGET = [0, 0, -1]; /* 大燈放在後面 */

  function solve(start) {
    var cube = start.clone(), steps = [];
    function push(step) {
      step.groups = step.groups.filter(function (g) { return g.moves.length; });
      step.moves = [];
      step.groups.forEach(function (g) { step.moves = step.moves.concat(g.moves); });
      if (!step.moves.length) return;
      cube.apply(step.moves);
      steps.push(step);
    }
    function yGroup(k) { return { label: '轉整顆方塊', kind: 'rotate', moves: turns('y', k) }; }
    function uGroup(k) { return { label: '轉頂層對齊', kind: 'align', moves: turns('U', k) }; }
    function guard(n) { if (n > 40) throw new Error('解題器卡住了'); }

    /* ---- 準備：白色朝下 ---- */
    if (cube.centerColor('D') !== 'W') {
      var cands = [['x'], ["x'"], ['x2'], ['z'], ["z'"]];
      for (var i = 0; i < cands.length; i++) {
        if (cube.clone().apply(cands[i]).centerColor('D') === 'W') {
          push({ stage: 0, caseKey: 'reorient', title: '先把方塊拿正', groups: [{ label: '翻轉整顆', kind: 'rotate', moves: cands[i] }],
            explain: '打亂公式裡有整顆翻轉的符號，先把方塊翻回「白色朝下、黃色朝上」，後面的教學都用這個拿法。', hint: '讓白色中心朝下。', focus: [] });
          break;
        }
      }
    }

    /* ---- 第 1 關：白色十字（雛菊法） ---- */
    if (!stageDone(cube, 1)) {
      var whiteEdges = cube.cubies.filter(function (k) { return cube.typeOf(k) === 'edge' && cube.colorsOf(k).indexOf('W') >= 0; }).map(function (k) { return k.id; });
      var isPetal = function (c, id) { var k = c.byId(id); return k.pos[1] === 1 && c.stickerFacing(k, UP) === 'W'; };
      var guardN = 0;
      while (true) {
        guard(++guardN);
        var petals = whiteEdges.filter(function (id) { return isPetal(cube, id); });
        if (petals.length === 4) break;
        var best = null;
        whiteEdges.forEach(function (id) {
          if (petals.indexOf(id) >= 0) return;
          var seq = searchDaisy(cube, id, petals);
          if (seq && (!best || seq.length < best.seq.length)) best = { id: id, seq: seq };
        });
        var k = cube.byId(best.id), other = cube.colorsOf(k).filter(function (c) { return c !== 'W'; })[0];
        var wn = cube.stickers(k).filter(function (s) { return s.color === 'W'; })[0].normal;
        var where, ck;
        if (k.pos[1] === 1) { ck = 'daisy-top'; where = '在頂層，但白色朝向側面'; }
        else if (k.pos[1] === 0) { ck = 'daisy-mid'; where = '在中層'; }
        else if (wn[1] === -1) { ck = 'daisy-down'; where = '在底層，白色朝下'; }
        else { ck = 'daisy-bottom'; where = '在底層，白色朝向側面'; }
        var lead = [], rest = best.seq.slice();
        while (rest.length && /^U/.test(rest[0])) lead.push(rest.shift());
        var why = '目標是讓這顆白' + cn(other) + '邊塊移到頂層、白色朝上，圍在黃色中心旁邊當「花瓣」。';
        if (lead.length) why += '一開始先轉 U，是為了讓頂層對應的位置空出來，避免把已經放好的花瓣擠下去。';
        why += '這幾步做完，原本已經在頂層的花瓣都還在（程式已經檢查過）。';
        push({ stage: 1, caseKey: ck, title: '雛菊：送白' + cn(other) + '邊塊上頂層',
          groups: [{ label: '讓出空位', kind: 'align', moves: lead }, { label: '送上頂層', moves: rest }],
          explain: '這顆白' + cn(other) + '邊塊' + where + '。' + why,
          hint: '找到白' + cn(other) + '邊塊（' + where + '），想辦法讓它到頂層、白色朝上。',
          focus: [best.id] });
      }
      /* 花瓣一片一片翻下去 */
      guardN = 0;
      while (!stageCheck(cube, 1)) {
        guard(++guardN);
        var pid = whiteEdges.filter(function (id) { return isPetal(cube, id); })[0];
        var pk = cube.byId(pid), pc = cube.colorsOf(pk).filter(function (c) { return c !== 'W'; })[0];
        var f = cube.faceWithCenter(pc);
        var ky = yTurnsToBring(NORMAL[f], NORMAL.F);
        var c2 = cube.clone().apply(turns('y', ky));
        var ku = 0;
        for (; ku < 4; ku++) { if (veq(c2.clone().apply(turns('U', ku)).byId(pid).pos, [0, 1, 1])) break; }
        push({ stage: 1, caseKey: 'cross-flip', title: '把白' + cn(pc) + '花瓣翻到底層',
          groups: [yGroup(ky), uGroup(ku), { label: '翻到底層', moves: ['F2'] }],
          explain: '先轉整顆方塊讓' + cn(pc) + '色中心朝向你，再轉 U 讓白' + cn(pc) + '花瓣停在正前方上面，它的' + cn(pc) + '色會和' + cn(pc) + '色中心對齊。最後 F2 把前面轉半圈，花瓣就翻到底層、白色朝下。F2 只動前面這一面，其他花瓣在頂層的另外三邊，不受影響。',
          hint: '把白' + cn(pc) + '花瓣轉到' + cn(pc) + '色中心上方，再把那一面轉半圈。',
          focus: [pid] });
      }
    }

    /* ---- 第 2 關：底層四個角 ---- */
    var guard2 = 0;
    while (!stageDone(cube, 2)) {
      guard(++guard2);
      var corners = cube.cubies.filter(function (k) { return cube.typeOf(k) === 'corner' && cube.colorsOf(k).indexOf('W') >= 0; });
      var top = corners.filter(function (k) { return k.pos[1] === 1; })[0];
      if (top) {
        var cs = cube.colorsOf(top).filter(function (c) { return c !== 'W'; });
        var ky2 = -1, cyc;
        for (var t = 0; t < 4; t++) {
          cyc = cube.clone().apply(turns('y', t));
          var cF = cyc.centerColor('F'), cR = cyc.centerColor('R');
          if (cs.indexOf(cF) >= 0 && cs.indexOf(cR) >= 0) { ky2 = t; break; }
        }
        var ku2 = 0;
        for (; ku2 < 4; ku2++) if (veq(cyc.clone().apply(turns('U', ku2)).byId(top.id).pos, [1, 1, 1])) break;
        var sim = cyc.clone().apply(turns('U', ku2)), n = 0;
        while (!sim.pieceSolvedAt([1, -1, 1])) { sim.apply(ALG.sexy); n++; if (n > 6) throw new Error('角塊放不進去'); }
        var groups = [yGroup(ky2), uGroup(ku2)];
        for (var r = 1; r <= n; r++) groups.push({ label: '固定手法 第 ' + r + ' 次', moves: ALG.sexy.slice(), repeat: true });
        var fc = cyc.centerColor('F'), rc = cyc.centerColor('R');
        push({ stage: 2, caseKey: 'corner-top-' + n, title: '放入白' + cn(fc) + cn(rc) + '角塊',
          groups: groups,
          explain: '先轉整顆方塊，讓' + cn(fc) + '色中心朝前、' + cn(rc) + '色中心朝右，這樣角塊的目的地就在「右前下」。再轉 U 把角塊移到它正上方（右前上），然後重複 R U R\' U\'，直到角塊白色朝下、兩個側面顏色都對齊。這次要做 ' + n + ' 次。R U R\' U\' 只會動到右前下這一格和頂層，已經完成的十字和其他角塊做完都會回到原位。',
          hint: '找白' + cn(cs[0]) + cn(cs[1]) + '角塊，把它放到目的地正上方（右前上），然後一直做 R U R\' U\'。',
          focus: [top.id] });
      } else {
        var stuck = corners.filter(function (k) { return !cube.pieceSolved(k); })[0];
        var ky3 = yTurnsToBring(stuck.pos, [1, -1, 1]);
        var scs = cube.colorsOf(stuck).filter(function (c) { return c !== 'W'; });
        push({ stage: 2, caseKey: 'corner-stuck', title: '把卡住的白' + cn(scs[0]) + cn(scs[1]) + '角塊拿出來',
          groups: [yGroup(ky3), { label: '拿出來', moves: ALG.sexy.slice() }],
          explain: '這顆白色角塊已經在底層，但位置或方向不對。先轉整顆方塊讓它在右前下，做一次 R U R\' U\'，它就會被換到頂層，之後再照一般方法放回正確的位置。',
          hint: '底層有一顆位置錯的白色角塊，先把它轉到右前下，做一次 R U R\' U\' 拿出來。',
          focus: [stuck.id] });
      }
    }

    /* ---- 第 3 關：中層四個邊 ---- */
    var guard3 = 0;
    while (!stageDone(cube, 3)) {
      guard(++guard3);
      var Ucol = cube.centerColor('U');
      var cand = cube.cubies.filter(function (k) { return cube.typeOf(k) === 'edge' && k.pos[1] === 1 && cube.colorsOf(k).indexOf(Ucol) < 0; })[0];
      if (cand) {
        var ss = cube.stickers(cand);
        var side = ss.filter(function (s) { return s.normal[1] === 0; })[0].color;
        var topc = ss.filter(function (s) { return s.normal[1] === 1; })[0].color;
        var ky4 = yTurnsToBring(NORMAL[cube.faceWithCenter(side)], NORMAL.F);
        var c4 = cube.clone().apply(turns('y', ky4));
        var ku4 = 0;
        for (; ku4 < 4; ku4++) if (veq(c4.clone().apply(turns('U', ku4)).byId(cand.id).pos, [0, 1, 1])) break;
        var right = c4.centerColor('R') === topc;
        var g4 = [yGroup(ky4), uGroup(ku4)].concat(cloneGroups(right ? ALG_GROUPS.midRight : ALG_GROUPS.midLeft));
        push({ stage: 3, caseKey: right ? 'mid-right' : 'mid-left', title: '放入' + cn(side) + cn(topc) + '中層邊塊（往' + (right ? '右' : '左') + '）',
          groups: g4,
          explain: '先轉整顆方塊讓' + cn(side) + '色中心朝前，再轉 U 讓這顆邊塊停在正前方上面，它前面的' + cn(side) + '色會和中心連成一條直線（像倒 T 字）。它頂面的顏色是' + cn(topc) + '，' + cn(topc) + '色中心在' + (right ? '右' : '左') + '邊，所以要往' + (right ? '右' : '左') + '放。前半段把底層的角塊和目標位置一起「拿出來」，後半段再把角塊和邊塊配好一起「放回去」，做完底層會完全復原。',
          hint: '找頂層沒有黃色的邊塊，讓它前面的顏色和中心連成直線，看它頂面顏色決定往左還是往右放。',
          focus: [cand.id] });
      } else {
        var wrong = M_EDGES.filter(function (p) { return !cube.pieceSolvedAt(p); })[0];
        var wk = cube.at(wrong);
        var ky5 = yTurnsToBring(wrong, [1, 0, 1]);
        push({ stage: 3, caseKey: 'mid-stuck', title: '把卡在中層的邊塊拿出來',
          groups: [yGroup(ky5)].concat(cloneGroups(ALG_GROUPS.midRight)),
          explain: '頂層已經找不到沒有黃色的邊塊了，表示有邊塊卡在中層錯的位置（或方向相反）。先轉整顆方塊讓它在右前，做一次「往右」的公式，把它換到頂層，再照一般方法放回去。',
          hint: '頂層沒有可以放的邊塊時，代表有邊塊卡在中層，先把它換出來。',
          focus: [wk.id] });
      }
    }

    /* ---- 第 4 關：頂層黃色十字 ---- */
    var guard4 = 0;
    while (!stageDone(cube, 4)) {
      guard(++guard4);
      var Uc = cube.centerColor('U');
      var or = U_EDGES.map(function (p) { return cube.colorAt(p, UP) === Uc; });
      var cnt = or.filter(Boolean).length;
      var ku6 = 0, ck4, desc;
      if (cnt === 0) { ck4 = 'oll-dot'; desc = '頂面只有中間一個黃點（「點」的情況）。直接做公式，做完會變成 L 形或一字形，再繼續。'; }
      else {
        var adjacent = !(or[0] && or[2]) && !(or[1] && or[3]);
        for (; ku6 < 4; ku6++) {
          var c6 = cube.clone().apply(turns('U', ku6));
          var o6 = U_EDGES.map(function (p) { return c6.colorAt(p, UP) === Uc; });
          if (adjacent ? (o6[2] && o6[3]) : (o6[1] && o6[3])) break;
        }
        if (adjacent) { ck4 = 'oll-L'; desc = '頂面是 L 形（黃點加上兩個相鄰的黃色邊塊）。先轉 U，讓 L 形的兩隻腳指向後面和左邊（像時鐘的 9 點到 12 點），再做公式。'; }
        else { ck4 = 'oll-line'; desc = '頂面是一字形。先轉 U，讓一字形變成橫的（左右方向），再做公式。'; }
      }
      push({ stage: 4, caseKey: ck4, title: '做出黃色十字',
        groups: [uGroup(ku6)].concat(cloneGroups(ALG_GROUPS.cross)),
        explain: desc + 'F R U R\' U\' F\'：先把前面轉開（F），做一次固定手法改變頂層邊塊的方向，最後把前面轉回來（F\'）。前兩層的塊被帶開之後都會回到原位。',
        hint: '看頂面黃色邊塊的形狀：點、L 形、一字形，擺好方向再做 F R U R\' U\' F\'。',
        focus: U_EDGES.map(function (p) { return cube.at(p).id; }) });
    }

    /* ---- 第 5 關：頂層黃色全面 ---- */
    var guard5 = 0;
    while (!stageDone(cube, 5)) {
      guard(++guard5);
      var Uy = cube.centerColor('U');
      var ny = U_CORNERS.filter(function (p) { return cube.colorAt(p, UP) === Uy; }).length;
      var FL = [-1, 1, 1], ku7 = 0, desc5;
      for (; ku7 < 4; ku7++) {
        var c7 = cube.clone().apply(turns('U', ku7));
        if (ny === 0 && c7.colorAt(FL, NORMAL.L) === Uy) break;
        if (ny === 1 && c7.colorAt(FL, UP) === Uy) break;
        if (ny >= 2 && c7.colorAt(FL, NORMAL.F) === Uy) break;
      }
      if (ku7 === 4) throw new Error('第 5 關找不到擺法');
      if (ny === 0) desc5 = '頂面四個角都不是黃色朝上。轉 U，讓左前上那個角的黃色朝向左邊，再做公式。';
      else if (ny === 1) desc5 = '頂面只有一個角是黃色朝上（像一條小魚）。轉 U，把這個角放在左前上，再做公式。';
      else desc5 = '頂面有兩個角是黃色朝上。轉 U，讓左前上那個角的黃色朝向你（前面），再做公式。';
      push({ stage: 5, caseKey: 'sune-' + Math.min(ny, 2), title: '讓頂面全部變黃',
        groups: [uGroup(ku7)].concat(cloneGroups(ALG_GROUPS.sune)),
        explain: desc5 + '公式 R U R\' U R U2 R\'：每一次 R 都配一次 R\'，中間只轉頂層，所以被帶上去的前兩層塊最後都會回到原位，只有頂層角塊的方向被改變。如果做完還沒全黃，再看一次情況、重複。',
        hint: '數一數頂面有幾個角是黃色朝上（0、1、2 個），照規則擺好再做 R U R\' U R U2 R\'。',
        focus: U_CORNERS.map(function (p) { return cube.at(p).id; }) });
    }

    /* ---- 第 6 關：頂層角塊歸位 ---- */
    var guard6 = 0;
    while (!stageDone(cube, 6)) {
      guard(++guard6);
      var align = -1;
      for (var a = 0; a < 4; a++) {
        var ca = cube.clone().apply(turns('U', a));
        if (U_CORNERS.every(function (p) { return ca.pieceSolvedAt(p); })) { align = a; break; }
      }
      var cornerIds = U_CORNERS.map(function (p) { return cube.at(p).id; });
      if (align >= 0) {
        push({ stage: 6, caseKey: 'cp-align', title: '轉頂層讓四個角對齊',
          groups: [uGroup(align)],
          explain: '四個角的相對位置已經正確了，只要轉 U，讓每個角的側面顏色和中心對齊就完成這一關。',
          hint: '轉 U，讓四個角的側面顏色都對到中心。', focus: cornerIds });
        continue;
      }
      var hl = -1;
      for (var h = 0; h < 4; h++) {
        var ch = cube.clone().apply(turns('U', h));
        var b1 = ch.colorAt([1, 1, -1], NORMAL.B), b2 = ch.colorAt([-1, 1, -1], NORMAL.B);
        if (b1 === b2) { hl = h; break; }
      }
      if (hl >= 0) {
        push({ stage: 6, caseKey: 'cp-headlights', title: '把「大燈」放到後面，交換角塊',
          groups: [uGroup(hl)].concat(cloneGroups(ALG_GROUPS.aperm)),
          explain: '有一面的兩個頂角側面同色，叫做「大燈」，表示這兩個角的相對位置已經對了。轉 U 把大燈放到後面，再做公式，其他三個角會輪換位置。做完如果四個角還沒對好，會出現新的大燈，再做一次。這串公式只會讓頂層三個角換位置，方向不變，前兩層和黃色頂面都不受影響。',
          hint: '找側面兩個頂角同色的那一面（大燈），把它轉到後面再做公式。', focus: cornerIds });
      } else {
        push({ stage: 6, caseKey: 'cp-none', title: '沒有大燈：先做一次公式',
          groups: cloneGroups(ALG_GROUPS.aperm),
          explain: '四面都找不到大燈（兩個頂角側面同色），表示有兩個對角要交換。直接做一次公式，就會出現大燈，再照一般方法處理。',
          hint: '找不到大燈時，直接做一次公式。', focus: cornerIds });
      }
    }

    /* ---- 第 7 關：頂層邊塊歸位 ---- */
    var guard7 = 0;
    while (!stageDone(cube, 7)) {
      guard(++guard7);
      var solvedFaces = ['F', 'R', 'B', 'L'].filter(function (f) {
        var n = NORMAL[f];
        return cube.pieceSolvedAt([n[0], 1, n[2]]);
      });
      var edgeIds = U_EDGES.map(function (p) { return cube.at(p).id; });
      if (solvedFaces.length === 1) {
        var ky8 = yTurnsToBring(NORMAL[solvedFaces[0]], NORMAL.B);
        var bc = cube.centerColor(solvedFaces[0]);
        push({ stage: 7, caseKey: 'ep-one', title: '把完成的一面放到後面，輪換邊塊',
          groups: [yGroup(ky8)].concat(cloneGroups(ALG_GROUPS.uperm)),
          explain: cn(bc) + '色那一面已經整排都對了。轉整顆方塊把它放到後面（注意：這裡要轉整顆，不能轉 U，否則角塊會跑掉），再做公式，其他三個頂層邊塊會輪換。如果做完還沒好，不用轉方向，直接再做一次。',
          hint: '找整排都對的那一面，把整顆方塊轉到讓它在後面，再做公式。', focus: edgeIds });
      } else {
        push({ stage: 7, caseKey: 'ep-none', title: '沒有完成的面：先做一次公式',
          groups: cloneGroups(ALG_GROUPS.uperm),
          explain: '四面都還沒有整排對齊。直接做一次公式，就會出現一面整排都對，再照一般方法處理。',
          hint: '沒有任何一面整排對齊時，直接做一次公式。', focus: edgeIds });
      }
    }
    return steps;
  }

  /* 雛菊搜尋：只追蹤 4 顆白色邊塊，找最短的步驟讓目標邊塊變成花瓣、原本的花瓣不掉 */
  var SEARCH_MOVES = ['U', "U'", 'U2', 'F', "F'", 'F2', 'R', "R'", 'R2', 'L', "L'", 'L2', 'B', "B'", 'B2', 'D', "D'", 'D2'];
  var SEARCH_PARSED = SEARCH_MOVES.map(function (m) { var p = parseMove(m), d = MOVE_DEF[p.face]; return { str: m, face: p.face, axis: d.axis, layer: d.layer, R: rotMat(d.axis, d.dir * p.amt) }; });
  function searchDaisy(cube, targetId, petals) {
    var ids = cube.cubies.filter(function (k) { return cube.typeOf(k) === 'edge' && cube.colorsOf(k).indexOf('W') >= 0; }).map(function (k) { return k.id; });
    var state = ids.map(function (id) {
      var k = cube.byId(id);
      return { id: id, pos: k.pos.slice(), wn: cube.stickers(k).filter(function (s) { return s.color === 'W'; })[0].normal };
    });
    var need = petals.concat([targetId]);
    function goal(st) {
      for (var i = 0; i < st.length; i++) {
        if (need.indexOf(st[i].id) < 0) continue;
        if (st[i].pos[1] !== 1 || st[i].wn[1] !== 1) return false;
      }
      return true;
    }
    var path = [];
    function dfs(st, depth, lastFace) {
      if (depth === 0) return goal(st);
      for (var i = 0; i < SEARCH_PARSED.length; i++) {
        var mv = SEARCH_PARSED[i];
        if (mv.face === lastFace) continue;
        var nst = st.map(function (e) {
          if (e.pos[mv.axis] !== mv.layer) return e;
          return { id: e.id, pos: mvec(mv.R, e.pos), wn: mvec(mv.R, e.wn) };
        });
        path.push(mv.str);
        if (dfs(nst, depth - 1, mv.face)) return true;
        path.pop();
      }
      return false;
    }
    for (var d = 1; d <= 6; d++) { path = []; if (dfs(state, d, null)) return path.slice(); }
    return null;
  }

  return solve;
}
var solve = makeSolver();

/* 產生「只差第 n 關」的練習題 */
function genPractice(n, rng) {
  rng = rng || Math.random;
  for (var tries = 0; tries < 60; tries++) {
    var scr = randomScramble(rng, 20);
    var sol0 = solve(new Cube().apply(scr));
    if (!sol0.some(function (s) { return s.stage === n; })) continue;
    var pre = scr.slice();
    sol0.forEach(function (s) { if (s.stage < n) pre = pre.concat(s.moves); });
    var setupA = stripRotations(pre);
    var P = new Cube().apply(setupA);
    var sol = solve(P);
    var all = [];
    sol.forEach(function (s) { all = all.concat(s.moves); });
    var setupB = invertAlg(stripRotations(all));
    var setup = setupB.length < setupA.length ? setupB : setupA;
    var mine = sol.filter(function (s) { return s.stage === n; });
    if (!mine.length || !stageDone(P, n - 1)) continue;
    return { cube: P, setup: setup, steps: mine };
  }
  throw new Error('產生練習題失敗');
}

/* 找某個情況的示範（用固定種子，畫面每次都一樣） */
function findDemo(stage, caseKey) {
  var rng = mulberry32(20261218 + stage * 97);
  for (var i = 0; i < 400; i++) {
    var scr = randomScramble(rng, 20);
    var c = new Cube().apply(scr);
    var sol = solve(c);
    for (var j = 0; j < sol.length; j++) {
      if (sol[j].stage === stage && (sol[j].caseKey === caseKey || sol[j].caseKey.indexOf(caseKey) === 0)) {
        var pre = scr.slice();
        for (var t = 0; t < j; t++) pre = pre.concat(sol[t].moves);
        var setup = stripRotations(pre);
        var start = new Cube().apply(setup);
        var step = solve(start).filter(function (s) { return s.stage === stage; })[0];
        if (step && step.caseKey === sol[j].caseKey) return { cube: start, step: step };
      }
      c.apply(sol[j].moves);
    }
  }
  return null;
}

/* ========== 白話位置 ==========
 * 用「黃色朝上、綠色朝前」的拿法描述位置，例如「右前上的角」「頂層前面的邊」 */
var DIR_NAME = { U: '朝上', D: '朝下', R: '朝右', L: '朝左', F: '朝前（朝向你）', B: '朝後' };
var SIDE_WORD = { R: '右', L: '左', F: '前', B: '後', U: '上', D: '下' };
function dirName(n) { return DIR_NAME[faceOf(n)]; }
function posName(p) {
  var n = Math.abs(p[0]) + Math.abs(p[1]) + Math.abs(p[2]);
  var x = p[0] > 0 ? '右' : '左', y = p[1] > 0 ? '上' : '下', z = p[2] > 0 ? '前' : '後';
  if (n === 3) return x + z + y + '的角';
  if (n === 1) return FACE_NAME[faceOf(p)] + '中心';
  if (p[1] !== 0) {
    var layer = p[1] > 0 ? '頂層' : '底層';
    var side = p[2] > 0 ? '前面' : p[2] < 0 ? '後面' : p[0] > 0 ? '右邊' : '左邊';
    return layer + side + '的邊';
  }
  return '中層' + x + z + '的邊';
}
/* 一顆塊的名字，例如「白綠邊塊」「白綠紅角塊」（白、黃排前面） */
var COLOR_ORDER = ['W', 'Y', 'G', 'B', 'R', 'O'];
function pieceName(colors) {
  var cs = colors.slice().sort(function (a, b) { return COLOR_ORDER.indexOf(a) - COLOR_ORDER.indexOf(b); });
  var t = cs.length === 2 ? '邊塊' : cs.length === 3 ? '角塊' : '中心塊';
  return cs.map(function (c) { return COLOR_NAME[c]; }).join('') + t;
}

root.CubeCore = {
  FACE_KEYS: FACE_KEYS, NORMAL: NORMAL, HOME_COLOR: HOME_COLOR, COLOR_NAME: COLOR_NAME, FACE_NAME: FACE_NAME, MOVE_DEF: MOVE_DEF,
  STAGE_TITLES: STAGE_TITLES, ALG: ALG, ALG_GROUPS: ALG_GROUPS, U_EDGES: U_EDGES, U_CORNERS: U_CORNERS,
  Cube: Cube, parseMove: parseMove, parseAlg: parseAlg, moveStr: moveStr, invertMove: invertMove, invertAlg: invertAlg,
  isRotation: isRotation, simplify: simplify, turns: turns, rotMat: rotMat, mvec: mvec, faceOf: faceOf,
  randomScramble: randomScramble, mulberry32: mulberry32, stripRotations: stripRotations,
  solve: solve, stageCheck: stageCheck, stageDone: stageDone, currentStage: currentStage, genPractice: genPractice, findDemo: findDemo,
  FACE_GRID: FACE_GRID, I3: I3, mmul: mmul, mT: mT, veq: veq, posName: posName, dirName: dirName, pieceName: pieceName, SIDE_WORD: SIDE_WORD
};
})(typeof window !== 'undefined' ? window : globalThis);
