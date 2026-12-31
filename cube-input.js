/* 輸入手上方塊的顏色：把 54 格顏色轉回方塊模型，並檢查是不是真的方塊轉得出來的狀態。
 * 拿法固定：黃色朝上、綠色朝前（中心塊固定）。
 * 顏色資料格式：{ U: [9 格], D, R, L, F, B }，每格是 'W' 'Y' 'G' 'B' 'R' 'O' 或 null（還沒塗）。
 * 每一面 9 格的順序和展開圖一樣（Cube.prototype.facelets 的順序）。 */
(function (root) {
'use strict';
var C = root.CubeCore;
var FACES = C.FACE_KEYS, NORMAL = C.NORMAL, GRID = C.FACE_GRID, CN = C.COLOR_NAME;
var COLORS = ['W', 'Y', 'G', 'B', 'R', 'O'];
var OPP = { W: 'Y', Y: 'W', G: 'B', B: 'G', R: 'O', O: 'R' };
var ROW = ['上排', '中排', '下排'], COL = ['左', '中', '右'];

function veq(a, b) { return a[0] === b[0] && a[1] === b[1] && a[2] === b[2]; }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function det3(a, b, c) { return dot(a, cross(b, c)); }

/* 每個位置（塊的座標）有哪幾格貼紙：[{ face, idx, normal }] */
var SLOTS = [];
(function () {
  var map = {};
  FACES.forEach(function (f) {
    for (var r = 0; r < 3; r++) for (var c = 0; c < 3; c++) {
      var p = GRID[f](r, c), key = p.join(',');
      if (!map[key]) { map[key] = { pos: p, cells: [] }; SLOTS.push(map[key]); }
      map[key].cells.push({ face: f, idx: r * 3 + c, normal: NORMAL[f] });
    }
  });
  SLOTS.forEach(function (s) {
    var n = s.cells.length;
    s.type = n === 1 ? 'center' : n === 2 ? 'edge' : 'corner';
  });
})();
var SOLVED = new C.Cube();

function cellName(face, idx) {
  return C.FACE_NAME[face] + '（' + CN[C.HOME_COLOR[face]] + '色中心那一面）' + ROW[Math.floor(idx / 3)] + COL[idx % 3];
}
function slotCells(s) { return s.cells.map(function (c) { return [c.face, c.idx]; }); }
function colorsText(cs) { return cs.map(function (c) { return CN[c]; }).join('＋'); }

/* 從方塊模型取出 54 格顏色 */
function fromCube(cube) {
  var fl = cube.facelets(), out = {};
  FACES.forEach(function (f) { out[f] = fl[f].map(function (x) { return x.color; }); });
  return out;
}
/* 空白（只有中心）的輸入 */
function blank() {
  var out = {};
  FACES.forEach(function (f) { out[f] = []; for (var i = 0; i < 9; i++) out[f].push(i === 4 ? C.HOME_COLOR[f] : null); });
  return out;
}
function clone(fl) { var o = {}; FACES.forEach(function (f) { o[f] = fl[f].slice(); }); return o; }

/* 角塊方向：從上下面（U/D）那格開始，順時針（從外面看）數第幾格是白或黃 */
function cornerOrder(pos) {
  var y = [0, pos[1], 0], a = [pos[0], 0, 0], b = [0, 0, pos[2]];
  return det3(y, a, b) === -1 ? [y, a, b] : [y, b, a];
}
/* 邊塊方向的「主要格」：上下層的邊看 U/D 那格，中層的邊看 F/B 那格 */
function edgePrimaryNormal(pos) { return pos[1] !== 0 ? [0, pos[1], 0] : [0, 0, pos[2]]; }
function edgePrimaryColor(colors) {
  if (colors.indexOf('W') >= 0) return 'W';
  if (colors.indexOf('Y') >= 0) return 'Y';
  return colors.indexOf('G') >= 0 ? 'G' : 'B';
}
function permParity(arr) {
  var seen = [], parity = 0;
  for (var i = 0; i < arr.length; i++) {
    if (seen[i]) continue;
    var len = 0, j = i;
    while (!seen[j]) { seen[j] = true; j = arr[j]; len++; }
    parity ^= (len - 1) & 1;
  }
  return parity;
}

/* 檢查輸入。回傳 { ok, errors: [{ kind, msg, cells: [[face, idx]], pieces: [位置] }], cube } */
function validate(fl) {
  var errors = [];
  function err(kind, msg, cells, pieces) { errors.push({ kind: kind, msg: msg, cells: cells || [], pieces: pieces || [] }); }
  var col = function (c) { return fl[c.face][c.idx]; };

  /* 1. 中心 */
  FACES.forEach(function (f) {
    if (fl[f][4] !== C.HOME_COLOR[f]) err('center', C.FACE_NAME[f] + '的中心應該是' + CN[C.HOME_COLOR[f]] + '色。請用「黃色朝上、綠色朝前」的拿法重新對照。', [[f, 4]]);
  });

  /* 2. 還沒塗的格子、每色 9 格 */
  var empty = [], count = {};
  COLORS.forEach(function (c) { count[c] = 0; });
  FACES.forEach(function (f) { fl[f].forEach(function (c, i) { if (!c) empty.push([f, i]); else if (count[c] != null) count[c]++; }); });
  if (empty.length) {
    var byFace = {};
    empty.forEach(function (e) { byFace[e[0]] = (byFace[e[0]] || 0) + 1; });
    err('empty', '還有 ' + empty.length + ' 格沒有塗顏色：' + Object.keys(byFace).map(function (f) { return C.FACE_NAME[f] + ' ' + byFace[f] + ' 格'; }).join('、') + '。', empty);
  }
  var countErr = null;
  var over = COLORS.filter(function (c) { return count[c] > 9; }), under = COLORS.filter(function (c) { return count[c] < 9; });
  if (over.length || (under.length && !empty.length)) {
    var parts = COLORS.filter(function (c) { return count[c] !== 9; }).map(function (c) {
      return CN[c] + '色 ' + count[c] + ' 格（' + (count[c] > 9 ? '多 ' + (count[c] - 9) : '少 ' + (9 - count[c])) + ' 格）';
    });
    var hint = over.length && under.length ? '可能有' + over.map(function (c) { return CN[c]; }).join('、') + '色的格子其實是' + under.map(function (c) { return CN[c]; }).join('、') + '色。' : '';
    countErr = { kind: 'count', msg: '每個顏色應該剛好 9 格，現在' + parts.join('、') + '。' + hint, cells: [], pieces: [] };
  }

  /* 3. 每顆邊塊、角塊的顏色組合 */
  var placed = {}, slotInfo = [];
  SLOTS.forEach(function (s) {
    if (s.type === 'center') return;
    var cs = s.cells.map(col);
    if (cs.some(function (c) { return !c; })) return;
    var where = C.posName(s.pos);
    var bad = null;
    for (var i = 0; i < cs.length && !bad; i++) for (var j = i + 1; j < cs.length && !bad; j++) {
      if (cs[i] === cs[j]) bad = '有兩格都是' + CN[cs[i]] + '色，同一顆塊不會有兩個一樣的顏色';
      else if (OPP[cs[i]] === cs[j]) bad = CN[cs[i]] + '和' + CN[cs[j]] + '是對面的顏色，不會出現在同一顆塊上';
    }
    if (bad) {
      err('piece', '「' + where + '」是' + colorsText(cs) + '：' + bad + '。這顆塊的其中一格塗錯了：' + s.cells.map(function (c) { return cellName(c.face, c.idx); }).join('、') + '。', slotCells(s), [s.pos]);
      return;
    }
    var piece = SOLVED.find(cs);
    /* 算出這顆塊的旋轉：每個顏色原本朝向的軸，現在朝向哪裡 */
    var R = [0, 0, 0, 0, 0, 0, 0, 0, 0], defined = [false, false, false];
    s.cells.forEach(function (c) {
      var color = col(c);
      for (var a = 0; a < 3; a++) {
        if (!piece.home[a]) continue;
        var hn = [0, 0, 0]; hn[a] = piece.home[a];
        if (C.HOME_COLOR[C.faceOf(hn)] === color) {
          for (var k = 0; k < 3; k++) R[k * 3 + a] = c.normal[k] * piece.home[a];
          defined[a] = true;
        }
      }
    });
    if (s.type === 'edge') {
      var miss = defined.indexOf(false);
      var a1 = (miss + 1) % 3, a2 = (miss + 2) % 3;
      var c1 = [R[a1], R[3 + a1], R[6 + a1]], c2 = [R[a2], R[3 + a2], R[6 + a2]], c3 = cross(c1, c2);
      for (var k2 = 0; k2 < 3; k2++) R[k2 * 3 + miss] = c3[k2];
    } else {
      var d = det3([R[0], R[3], R[6]], [R[1], R[4], R[7]], [R[2], R[5], R[8]]);
      if (d !== 1) {
        err('mirror', '「' + where + '」是' + C.pieceName(cs) + '，但三個顏色的排列順序左右顛倒了，真的方塊不會有這種角塊。通常是這顆角塊有兩格塗反了：' + s.cells.map(function (c) { return cellName(c.face, c.idx) + '（' + CN[col(c)] + '）'; }).join('、') + '。', slotCells(s), [s.pos]);
        return;
      }
    }
    (placed[piece.id] = placed[piece.id] || []).push(s);
    slotInfo.push({ slot: s, piece: piece, rot: R, colors: cs });
  });

  /* 4. 重複或缺少的塊 */
  SOLVED.cubies.forEach(function (k) {
    var t = SOLVED.typeOf(k);
    if (t === 'center') return;
    var name = C.pieceName(SOLVED.colorsOf(k));
    var list = placed[k.id] || [];
    if (list.length > 1) {
      var missing = SOLVED.cubies.filter(function (m) { return SOLVED.typeOf(m) === t && !placed[m.id]; }).map(function (m) { return C.pieceName(SOLVED.colorsOf(m)); });
      err('dup', name + '出現了 ' + list.length + ' 次（' + list.map(function (s) { return '「' + C.posName(s.pos) + '」'; }).join('和') + '），' +
        (missing.length ? '而' + missing.join('、') + '沒有出現。' : '') + '其中一顆塗錯了，請對照手上的方塊檢查這幾個位置。',
        [].concat.apply([], list.map(slotCells)), list.map(function (s) { return s.pos; }));
    }
  });

  if (countErr) {
    if (errors.some(function (e) { return e.kind === 'piece' || e.kind === 'dup' || e.kind === 'mirror'; })) countErr.msg += '下面列出的位置最可能就是塗錯的地方。';
    errors.splice(errors.filter(function (e) { return e.kind === 'center' || e.kind === 'empty'; }).length, 0, countErr);
  }
  if (errors.length) return { ok: false, errors: errors };

  /* 5. 組出方塊 */
  var cube = new C.Cube();
  slotInfo.forEach(function (si) { var k = cube.byId(si.piece.id); k.pos = si.slot.pos.slice(); k.rot = si.rot; });

  /* 6. 真的方塊轉得出來嗎：角塊方向、邊塊方向、位置交換的奇偶 */
  var twist = 0, flip = 0, cPerm = [], ePerm = [];
  var cornerSlots = slotInfo.filter(function (si) { return si.slot.type === 'corner'; });
  var edgeSlots = slotInfo.filter(function (si) { return si.slot.type === 'edge'; });
  cornerSlots.forEach(function (si) {
    var order = cornerOrder(si.slot.pos);
    for (var t = 0; t < 3; t++) {
      var c = si.slot.cells.filter(function (cc) { return veq(cc.normal, order[t]); })[0];
      if (col(c) === 'W' || col(c) === 'Y') { twist += t; break; }
    }
  });
  edgeSlots.forEach(function (si) {
    var pn = edgePrimaryNormal(si.slot.pos), pc = edgePrimaryColor(si.colors);
    var c = si.slot.cells.filter(function (cc) { return veq(cc.normal, pn); })[0];
    if (col(c) !== pc) flip++;
  });
  var cIdx = cornerSlots.map(function (si) { return si.piece.id; }).sort(function (a, b) { return a - b; });
  var eIdx = edgeSlots.map(function (si) { return si.piece.id; }).sort(function (a, b) { return a - b; });
  var slotKey = function (p) { return p.join(','); };
  var cHome = cIdx.map(function (id) { return slotKey(SOLVED.byId(id).pos); });
  var eHome = eIdx.map(function (id) { return slotKey(SOLVED.byId(id).pos); });
  cornerSlots.forEach(function (si) { cPerm[cHome.indexOf(slotKey(si.slot.pos))] = cIdx.indexOf(si.piece.id); });
  edgeSlots.forEach(function (si) { ePerm[eHome.indexOf(slotKey(si.slot.pos))] = eIdx.indexOf(si.piece.id); });
  if (twist % 3 !== 0) {
    err('twist', '每顆角塊的顏色組合都對，但整體的「角塊方向」不對：等於有一顆角塊被原地扭轉了' + (twist % 3 === 1 ? '三分之一圈' : '三分之二圈') +
      '。真的方塊轉不出這種狀態，最常見的原因是某一顆角塊的三個顏色，塗的時候整組轉了一格（例如白綠紅塗成了綠紅白）。沒辦法判斷是哪一顆，請逐一對照手上方塊的 8 個角，特別是每顆角上白色或黃色那一格在哪一面。（如果方塊曾經拆開重裝或角塊被扭過，也會這樣。）',
      [], cornerSlots.map(function (si) { return si.slot.pos; }));
  }
  if (flip % 2 !== 0) {
    err('flip', '每顆邊塊的顏色組合都對，但整體的「邊塊方向」不對：等於有一顆邊塊的兩個顏色被翻過來了。真的方塊轉不出這種狀態，最常見的原因是某一顆邊塊的兩格顏色塗反了（例如白綠塗成綠白）。沒辦法判斷是哪一顆，請逐一對照手上方塊的 12 顆邊塊。（如果方塊曾經拆開重裝也會這樣。）',
      [], edgeSlots.map(function (si) { return si.slot.pos; }));
  }
  if (permParity(cPerm) !== permParity(ePerm)) {
    err('parity', '每顆塊的顏色和方向都對，但有兩顆同類的塊位置好像對調了（兩顆邊塊或兩顆角塊互換）。真的方塊轉不出這種狀態，通常是有兩顆塊在輸入時順序弄反了。請逐一對照每顆邊塊和角塊的位置。（如果方塊曾經拆開重裝也會這樣。）', [], []);
  }
  if (errors.length) return { ok: false, errors: errors };
  return { ok: true, errors: [], cube: cube };
}

/* 某個位置、某一面那一格是第幾格 */
var CELL_INDEX = {};
FACES.forEach(function (f) { CELL_INDEX[f] = {}; for (var r = 0; r < 3; r++) for (var c = 0; c < 3; c++) CELL_INDEX[f][GRID[f](r, c).join(',')] = r * 3 + c; });
function cellIndex(face, pos) { return CELL_INDEX[face][pos.join(',')]; }
function cellPos(face, idx) { return GRID[face](Math.floor(idx / 3), idx % 3); }

root.CubeInput = { COLORS: COLORS, SLOTS: SLOTS, cellIndex: cellIndex, cellPos: cellPos, fromCube: fromCube, blank: blank, clone: clone, validate: validate, cellName: cellName };
})(typeof window !== 'undefined' ? window : globalThis);
