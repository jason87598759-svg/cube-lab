/* 教學輔助：追蹤一顆塊、每一下的白話說明、公式前後比對、「移開 → 處理 → 放回」分析、比喻、小問答。
 * 只有計算和文字，沒有畫面（瀏覽器與 node 測試共用）。 */
(function (root) {
'use strict';
var C = root.CubeCore;

/* 每個符號的白話（短句，用在「動手」一次一下） */
var MOVE_PLAIN = {
  "R": '把右邊這排往上推', "R'": '把右邊這排往下拉', "R2": '右邊這排轉半圈',
  "L": '把左邊這排往下拉', "L'": '把左邊這排往上推', "L2": '左邊這排轉半圈',
  "U": '頂層往左轉一格', "U'": '頂層往右轉一格', "U2": '頂層轉半圈',
  "D": '底層往右轉一格', "D'": '底層往左轉一格', "D2": '底層轉半圈',
  "F": '前面像方向盤往右轉', "F'": '前面像方向盤往左轉', "F2": '前面轉半圈',
  "B": '後面轉一格（從前面看，後面頂排往左）', "B'": '後面轉一格（從前面看，後面頂排往右）', "B2": '後面轉半圈',
  "y": '整顆方塊往左轉（右面轉到前面）', "y'": '整顆方塊往右轉（左面轉到前面）', "y2": '整顆方塊轉半圈（後面轉到前面）',
  "x": '整顆方塊往上翻', "x'": '整顆方塊往下翻', "x2": '整顆方塊翻半圈',
  "z": '整顆方塊往右倒', "z'": '整顆方塊往左倒', "z2": '整顆方塊轉半圈（上下顛倒）'
};

/* 幾組常用公式，每一下在做什麼（經過模擬確認，跟自動追蹤的結果一起顯示） */
var GROUP_NOTES = {
  "R U R' U'": ['右前下那一格被帶到上面', '頂層錯開一格，換一個東西過來', '右邊拉回來：十字右邊的邊塊、右後下的角都回到原位', '頂層轉回來'],
  "U R U' R'": ['頂層先轉開，讓目標邊塊讓出右邊的空間', '右前下的白色角塊被帶到頂層', '頂層轉回來，目標邊塊回到正前方', '右邊拉回來，底層十字回到原位（角塊暫時留在頂層）'],
  "U' F' U F": ['頂層轉一格，準備把邊塊和角塊湊在一起', '前面往左轉，把中層要放的空位轉上來', '頂層轉回來，邊塊和角塊湊成一組', '前面轉回去，整組放進中層，底層也回到原位'],
  "U' L' U L": ['頂層先轉開，讓目標邊塊讓出左邊的空間', '左前下的白色角塊被帶到頂層', '頂層轉回來，目標邊塊回到正前方', '左邊拉回來，底層十字回到原位（角塊暫時留在頂層）'],
  "U F U' F'": ['頂層轉一格，準備把邊塊和角塊湊在一起', '前面往右轉，把中層要放的空位轉上來', '頂層轉回來，邊塊和角塊湊成一組', '前面轉回去，整組放進中層，底層也回到原位'],
  "F": ['前面轉開，讓頂層的邊塊可以被下一段改變方向'],
  "F'": ['前面轉回來，前兩層回到原位'],
  "R U R' U": ['右邊推上去', '頂層轉一格', '右邊拉回來', '頂層再轉一格'],
  "R U2 R'": ['右邊推上去', '頂層轉半圈', '右邊拉回來：前兩層回到原位，只有頂層角的方向變了'],
  "F2": ['前面轉半圈：正前方的花瓣從頂層翻到底層，白色從朝上變成朝下']
};

/* 沒有逐下說明的分組，用分組的用途說明 */
var LABEL_NOTES = { '讓出空位': '頂層先轉開，讓要放花瓣的位置空出來，免得把已經放好的花瓣擠下去', '轉整顆方塊': '' };

/* 用「白色朝下」的拿法描述某顆塊的某個顏色朝哪裡 */
function facingText(cube, k, color) {
  var s = cube.stickers(k).filter(function (x) { return x.color === color; })[0];
  return s ? C.COLOR_NAME[color] + '色' + C.dirName(s.normal) : '';
}
function nameOf(cube, id) { return C.pieceName(cube.colorsOf(cube.byId(id))); }

/* 追蹤一顆塊：每做一下，它從哪裡到哪裡 */
function trackPiece(start, moves, id) {
  var c = start.clone(), out = [];
  moves.forEach(function (mv) {
    var before = c.byId(id).pos.slice(), rb = c.byId(id).rot.join(',');
    c.move(mv);
    var after = c.byId(id).pos.slice();
    out.push({ move: mv, from: before, to: after, moved: !C.veq(before, after), turned: C.veq(before, after) && rb !== c.byId(id).rot.join(',') });
  });
  return out;
}
/* 軌跡的點：塊的中心沿著轉動的弧線移動（seg 是每一下切幾段） */
function trailPoints(start, moves, id, seg) {
  seg = seg || 10;
  var c = start.clone(), pts = [c.byId(id).pos.slice()], marks = [0];
  moves.forEach(function (mv) {
    var p = C.parseMove(mv), d = C.MOVE_DEF[p.face], k = c.byId(id);
    var inLayer = d.layer === null || k.pos[d.axis] === d.layer;
    if (inLayer) {
      var ang = d.dir * p.amt * Math.PI / 2, s0 = k.pos;
      for (var i = 1; i <= seg; i++) {
        var a = ang * i / seg, cs = Math.cos(a), sn = Math.sin(a), q = s0.slice();
        var u = (d.axis + 1) % 3, v = (d.axis + 2) % 3;
        q[u] = s0[u] * cs - s0[v] * sn; q[v] = s0[u] * sn + s0[v] * cs;
        pts.push(q);
      }
    }
    c.move(mv);
    marks.push(pts.length - 1);
  });
  return { points: pts, marks: marks };
}

/* 一個步驟裡每一下的白話：[{ move, plain, note, effect }] */
function moveNotes(start, step) {
  var c = start.clone(), out = [], targets = step.focus || [];
  step.groups.forEach(function (g) {
    var key = g.moves.join(' '), notes = GROUP_NOTES[key];
    g.moves.forEach(function (mv, i) {
      var before = targets.map(function (id) { return c.byId(id).pos.slice(); });
      c.move(mv);
      var effect = '';
      if (C.isRotation(mv)) effect = '方塊本身沒有被轉亂，只是換一面朝向你';
      else if (targets.length === 1) {
        var k = c.byId(targets[0]), nm = nameOf(c, targets[0]);
        effect = C.veq(before[0], k.pos) ? nm + '這一下不動' : nm + '被帶到「' + C.posName(k.pos) + '」';
      } else if (targets.length > 1) {
        var moved = targets.filter(function (id, j) { return !C.veq(before[j], c.byId(id).pos); }).length;
        effect = moved ? '頂層有 ' + moved + ' 顆目標塊跟著移動' : '目標塊這一下都不動';
      }
      var note = notes && notes[i] ? notes[i] : (LABEL_NOTES[g.label] || (g.kind === 'align' ? '轉頂層，把目標塊對到要的位置' : ''));
      out.push({ move: mv, plain: MOVE_PLAIN[mv] || '', note: note, effect: effect, group: g.label });
    });
  });
  return out;
}

/* 目的：這串公式要把哪顆塊送到哪裡 */
var STAGE_PURPOSE = {
  4: '讓頂層 4 顆邊塊都變成黃色朝上（做出黃色十字）。',
  5: '讓頂層 4 個角都變成黃色朝上（頂面全黃）。',
  6: '讓頂層 4 個角換到正確的位置（側面顏色對到中心）。',
  7: '讓頂層的邊塊輪流換位置，全部歸位。'
};
function purpose(start, step) {
  var end = start.clone().apply(step.moves), t = step.focus || [];
  if (t.length === 1) {
    var id = t[0], k0 = start.byId(id), k1 = end.byId(id), nm = nameOf(start, id);
    var main = k0.home[1] === -1 ? 'W' : k0.home[1] === 1 ? 'Y' : null;
    var from = '「' + C.posName(k0.pos) + '」' + (main ? '（' + facingText(start, k0, main) + '）' : '');
    var to = '「' + C.posName(k1.pos) + '」' + (main ? '（' + facingText(end, k1, main) + '）' : '');
    if (C.veq(k0.pos, k1.pos)) return '這串公式不移動' + nm + '的位置，而是把它' + (main ? '的方向轉對：從' + facingText(start, k0, main) + '變成' + facingText(end, k1, main) : '轉到正確的方向') + '。';
    return '把' + nm + '從' + from + '送到' + to + '。' + (end.pieceSolved(k1) ? '做完它就回到自己的家了。' : '');
  }
  return STAGE_PURPOSE[step.stage] || step.title;
}
/* 觀察：目標塊現在在哪裡 */
function observe(start, step) {
  return (step.focus || []).map(function (id) {
    var k = start.byId(id), main = k.home[1] === -1 ? 'W' : k.home[1] === 1 ? 'Y' : null;
    return { id: id, name: nameOf(start, id), where: C.posName(k.pos), facing: main ? facingText(start, k, main) : '', pos: k.pos.slice() };
  });
}

/* 已經完成、這一關不能破壞的塊 */
function completedIds(cube, stage) {
  return cube.cubies.filter(function (k) {
    if (cube.typeOf(k) === 'center') return false;
    var y = k.home[1], t = cube.typeOf(k);
    var belongs = stage >= 4 ? y <= 0 : stage === 3 ? y === -1 : stage === 2 ? (y === -1 && t === 'edge') : false;
    return belongs && cube.pieceSolved(k);
  }).map(function (k) { return k.id; });
}
/* 檢查：公式前後哪些塊被改變、哪些途中被帶走又回到原位 */
function diff(start, moves) {
  var c = start.clone(), ever = {};
  var key = function (k) { return k.pos.join(',') + '|' + k.rot.join(','); };
  var startKey = start.cubies.map(key);
  moves.forEach(function (mv) {
    c.move(mv);
    c.cubies.forEach(function (k, i) { if (start.typeOf(k) !== 'center' && key(k) !== startKey[i]) ever[i] = true; });
  });
  var changed = [], back = [];
  c.cubies.forEach(function (k, i) {
    if (start.typeOf(k) === 'center') return;
    if (key(k) !== startKey[i]) changed.push(i);
    else if (ever[i]) back.push(i);
  });
  return { changed: changed, back: back, end: c };
}
/* 「移開 → 處理 → 放回」：每一下之後，已完成的塊有幾顆不在原位 */
function protectTimeline(start, moves, completed) {
  var c = start.clone(), prevAway = 0, out = [];
  moves.forEach(function (mv) {
    c.move(mv);
    var away = completed.filter(function (id) { return !c.pieceSolved(c.byId(id)); });
    var phase = away.length > prevAway ? 'away' : away.length < prevAway ? 'back' : 'process';
    out.push({ move: mv, phase: phase, away: away.slice(), count: away.length });
    prevAway = away.length;
  });
  return out;
}

/* 生活比喻 */
var METAPHOR = {
  1: '雛菊就像洗碗前先把碗盤集中到水槽旁邊：頂層是「暫存區」，轉 U 不會弄亂底下，所以先把 4 顆白色邊塊都集合到頂層（圍著黃色中心），再一個一個翻到白色那一面放好。',
  2: 'R U R\' U\' 像把車開出停車格：R 把車（右前下那一格）開出來，U 換一台車過來，R\' 再開回停車格，U\' 把馬路恢復原樣。開進開出好幾次，車子最後會停對位置，其他停好的車都沒被動到。',
  3: '中層的公式像換輪胎：前半段「拿出來」先把車子頂起來（把底層的角暫時帶到頂層），後半段「放回去」把輪胎和車子一起放下來（角塊和邊塊配成一組放回去）。',
  4: 'F R U R\' U\' F\' 像修冰箱裡的東西：F 先把門打開，R U R\' U\' 在裡面整理（改變頂層邊塊的方向），F\' 再把門關上，冰箱外面看起來跟原本一樣。',
  5: '這個公式像旋轉門：每次 R 推開右邊的門、轉 U 讓人走過、R\' 再把門關回來。門一直開開關關，但房子（前兩層）始終在原位，只有頂層角塊的方向在變。',
  6: '像三個人換座位：只有頂層三個角互換位置，其他人都坐著不動。大燈那一面的兩個角已經是一對，放在後面就不會被拆散。',
  7: '像旋轉木馬：三顆頂層邊塊輪流換位置，角塊和下面兩層都不動。木馬轉錯方向的話，再坐一圈就會到對的位置。'
};

/* 每關的小問答：{ q, opts: [正確答案, ...錯誤], why } —— 顯示時會打亂選項順序 */
var QUIZ = {
  1: [
    { q: '做雛菊的時候，4 顆白色邊塊要先圍在哪一個中心旁邊？', opts: ['黃色中心（頂面）', '白色中心（底面）', '綠色中心（前面）'], why: '先在頂層圍著黃色中心集合，因為頂層可以自由轉 U、不會弄亂底下。之後再用 F2 一片一片翻到底下的白色那一面。' },
    { q: '花瓣要用 F2 翻下去之前，要先對好什麼？', opts: ['花瓣側面的顏色，要跟它下面那一面的中心同色', '花瓣的白色要朝向自己', '不用對，直接翻下去'], why: '例如白綠花瓣，要先轉到綠色中心那一面的正上方再翻，翻下去之後綠色才會貼著綠色中心。' }
  ],
  2: [
    { q: '白綠紅角塊的「家」在哪裡？', opts: ['綠色中心和紅色中心之間的底角', '綠色中心和紅色中心之間的頂角', '白色中心旁邊任何一個角都可以'], why: '白色朝下，另外兩個顏色要對到它們的中心，所以家在綠、紅兩個中心中間的底角。' },
    { q: '角塊放在家的正上方之後，R U R\' U\' 最多做幾次一定會放好？', opts: ['5 次', '3 次', '要一直做到運氣好為止'], why: '連做 6 次會回到原狀，所以只會需要 1、3 或 5 次。' }
  ],
  3: [
    { q: '哪一種邊塊屬於中層？', opts: ['沒有黃色（也沒有白色）的邊塊', '有黃色的邊塊', '有白色的邊塊'], why: '白色邊塊在底層、黃色邊塊在頂層，剩下 4 顆沒有白也沒有黃的才屬於中層。' },
    { q: '邊塊前面的顏色已經對齊前面中心，頂面的顏色跟右邊中心同色，要往哪邊放？', opts: ['往右放：U R U\' R\' U\' F\' U F', '往左放：U\' L\' U L U F U\' F\'', '兩個都可以'], why: '頂面的顏色跟哪一邊的中心同色，就往哪一邊放。' }
  ],
  4: [
    { q: '頂面的黃色是「L 形」時，做公式前要怎麼擺？', opts: ['L 的兩隻腳指向後面和左邊', 'L 的兩隻腳指向前面和右邊', '怎麼擺都可以'], why: '腳指向後面和左邊（時鐘 9 點到 12 點），做一次 F R U R\' U\' F\' 就會變成十字。' },
    { q: '頂面的黃色是「一字形」時，要怎麼擺？', opts: ['擺成橫的（左右方向）', '擺成直的（前後方向）', '轉成斜的'], why: '橫的一字形做一次公式就會變成十字；直的會變回 L 形。' }
  ],
  5: [
    { q: '頂面只有 1 個角是黃色朝上（小魚）時，要把它放在哪裡再做公式？', opts: ['左前上', '右前上', '右後上'], why: '小魚的黃角放在左前上，做一次 R U R\' U R U2 R\' 就會全黃。' },
    { q: '頂面 0 個黃角時，左前上那個角的黃色要朝哪裡？', opts: ['朝左', '朝前', '朝上'], why: '0 個黃角時，轉 U 讓左前上的黃色朝向左邊再做公式。' }
  ],
  6: [
    { q: '第 6 關說的「大燈」是什麼？', opts: ['某一面頂層的兩個角，側面顏色一樣', '頂面四個角都是黃色', '兩顆邊塊顏色一樣'], why: '從側面看，頂排左右兩個角同色，就像車子的兩個大燈。' },
    { q: '有大燈的時候，要把大燈放在哪一面再做公式？', opts: ['後面', '前面', '右面'], why: '大燈放後面，做一次公式後 4 個角的相對位置就會對，再轉 U 對齊。' }
  ],
  7: [
    { q: '找到整排都對的那一面之後，要放在哪裡再做公式？', opts: ['後面', '前面', '左面'], why: '整排對的那一面放後面，它就不會被公式動到，其他三顆邊塊會輪換。' },
    { q: '把那一面放到後面時，要轉什麼？', opts: ['轉整顆方塊', '轉頂層 U', '轉右面 R'], why: '角塊已經對好了，轉 U 會讓角跑掉，所以要轉整顆方塊。' }
  ]
};

root.CubeTeach = {
  MOVE_PLAIN: MOVE_PLAIN, GROUP_NOTES: GROUP_NOTES, METAPHOR: METAPHOR, QUIZ: QUIZ,
  trackPiece: trackPiece, trailPoints: trailPoints, moveNotes: moveNotes, purpose: purpose, observe: observe,
  completedIds: completedIds, diff: diff, protectTimeline: protectTimeline, facingText: facingText
};
})(typeof window !== 'undefined' ? window : globalThis);
