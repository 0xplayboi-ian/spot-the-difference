// Spot the Difference: two near-identical pictures side by side, a set of changes in the
// second one to find, a lives count, a timer and three levels. Plain canvas 2D, no network,
// no image files: every picture is drawn from a seed, so the same seed gives the same game.
//
// Query parameters (optional, for screenshots and checks):
//   seed=<int>      the seed for all three levels (default: random on each load)
//   shot=start|play|end
//                   start: the title card; play: level 1 with some changes already found;
//                   end: level 1 timed out, the changes not found are circled in yellow.
//   found=<int>     with shot=play, how many changes start found (default 2)

(function () {
  'use strict';

  var W = 1280;
  var H = 720;
  var PW = 580;          // one picture's width
  var PH = 450;          // one picture's height
  var PY = 122;          // top edge of both pictures
  var PX = [40, 660];    // left edge of picture A and picture B
  var LIVES = 3;
  var HIT_PAD = 16;      // extra click radius around a change
  var LEVELS = [
    { name: 'Sunny Harbour', diffs: 5, time: 90 },
    { name: 'Night Market', diffs: 6, time: 85 },
    { name: 'Clockwork Garden', diffs: 7, time: 80 }
  ];
  var KINDS = ['circle', 'rect', 'tri', 'star', 'diamond'];
  var CHANGES = ['color', 'size', 'move', 'remove', 'add'];

  var canvas = document.getElementById('board');
  var ctx = canvas.getContext('2d');

  // ---------- seeded randomness ----------

  function rngFrom(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function range(rng, lo, hi) {
    return lo + (hi - lo) * rng();
  }

  function pick(rng, list) {
    return list[Math.floor(rng() * list.length)];
  }

  function shuffle(rng, list) {
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = list[i];
      list[i] = list[j];
      list[j] = t;
    }
    return list;
  }

  function hsl(h, s, l) {
    var hh = ((h % 360) + 360) % 360;
    return 'hsl(' + hh.toFixed(1) + ' ' + s.toFixed(1) + '% ' + l.toFixed(1) + '%)';
  }

  function dist(ax, ay, bx, by) {
    return Math.hypot(ax - bx, ay - by);
  }

  // ---------- picture generation ----------

  // A spot inside the picture, away from the other shapes, or null if none is free.
  function freeSpot(rng, shapes, size) {
    for (var t = 0; t < 200; t++) {
      var x = range(rng, 60, PW - 60);
      var y = range(rng, 60, 330);
      var clear = true;
      for (var i = 0; i < shapes.length; i++) {
        var o = shapes[i];
        if (o.hidden) continue;
        if (dist(x, y, o.x, o.y) < o.s + size + 14) {
          clear = false;
          break;
        }
      }
      if (clear) return { x: x, y: y };
    }
    return null;
  }

  function makeShape(rng, spot, size) {
    return {
      kind: pick(rng, KINDS),
      x: spot.x,
      y: spot.y,
      s: size,
      rot: range(rng, 0, Math.PI * 2),
      hue: range(rng, 0, 360),
      sat: range(rng, 60, 85),
      lig: range(rng, 48, 66),
      hidden: false
    };
  }

  // The background of a picture: sky, sun, two hill layers and some stars. Both pictures of a
  // level share it, so only the shapes can differ.
  function makeBackdrop(rng) {
    var hue = range(rng, 0, 360);
    var back = {
      top: hsl(hue, 55, 22),
      bottom: hsl(hue + 45, 60, 40),
      sun: {
        x: range(rng, 80, PW - 80),
        y: range(rng, 70, 140),
        r: range(rng, 26, 46),
        color: hsl(range(rng, 35, 60), 95, 68)
      },
      hills: [],
      dots: []
    };
    for (var h = 0; h < 2; h++) {
      back.hills.push({
        base: 360 + h * 35,
        amp: range(rng, 14, 26),
        freq: range(rng, 0.008, 0.014),
        phase: range(rng, 0, 6.28),
        color: hsl(hue + 100 + h * 40, 45 - h * 10, 30 + h * 12)
      });
    }
    for (var d = 0; d < 36; d++) {
      back.dots.push({
        x: range(rng, 10, PW - 10),
        y: range(rng, 10, 300),
        r: range(rng, 1.2, 2.8)
      });
    }
    return back;
  }

  function makeShapes(rng, count) {
    var shapes = [];
    var tries = 0;
    while (shapes.length < count && tries < 4000) {
      tries++;
      var size = range(rng, 14, 36);
      var spot = freeSpot(rng, shapes, size);
      if (spot) shapes.push(makeShape(rng, spot, size));
    }
    return shapes;
  }

  function clone(shape) {
    return {
      kind: shape.kind, x: shape.x, y: shape.y, s: shape.s, rot: shape.rot,
      hue: shape.hue, sat: shape.sat, lig: shape.lig, hidden: shape.hidden
    };
  }

  // Propose one change of the given type on the right picture. Returns null if this try does
  // not work (too close to another change, or out of bounds), else {diff, apply, index}.
  function proposeChange(type, rng, right, changes, used) {
    var diff;
    var apply;
    var index = null;

    if (type === 'add') {
      var size = range(rng, 12, 16);
      var spot = freeSpot(rng, right, size);
      if (!spot) return null;
      var added = makeShape(rng, spot, size);
      diff = { type: type, cx: spot.x, cy: spot.y, r: size + HIT_PAD, found: false };
      apply = function () { right.push(added); };
    } else {
      index = Math.floor(rng() * right.length);
      if (used[index] || right[index].hidden) return null;
      var o = right[index];
      if (type === 'color') {
        var newHue = (o.hue + range(rng, 150, 210)) % 360;
        diff = { type: type, cx: o.x, cy: o.y, r: o.s + HIT_PAD, found: false };
        apply = function () { o.hue = newHue; o.sat = 90; o.lig = 58; };
      } else if (type === 'size') {
        diff = { type: type, cx: o.x, cy: o.y, r: o.s * 1.45 + 12, found: false };
        apply = function () { o.s = o.s * 1.45; };
      } else if (type === 'move') {
        var angle = range(rng, 0, Math.PI * 2);
        var step = range(rng, 20, 28);
        var nx = Math.min(PW - 50, Math.max(50, o.x + Math.cos(angle) * step));
        var ny = Math.min(330, Math.max(50, o.y + Math.sin(angle) * step));
        diff = {
          type: type,
          cx: (o.x + nx) / 2,
          cy: (o.y + ny) / 2,
          r: dist(o.x, o.y, nx, ny) / 2 + o.s + HIT_PAD,
          found: false
        };
        apply = function () { o.x = nx; o.y = ny; };
      } else {
        diff = { type: 'remove', cx: o.x, cy: o.y, r: o.s + HIT_PAD, found: false };
        apply = function () { o.hidden = true; };
      }
    }

    // Two changes must not share a click target.
    for (var i = 0; i < changes.length; i++) {
      var c = changes[i];
      if (dist(diff.cx, diff.cy, c.cx, c.cy) < diff.r + c.r + 10) return null;
    }
    return { diff: diff, apply: apply, index: index };
  }

  // Build one level: a picture (left) and the same picture with its changes (right).
  function makeLevel(index, seed) {
    var cfg = LEVELS[index];
    var rng = rngFrom(seed);
    var backdrop = makeBackdrop(rng);
    var left = makeShapes(rng, 16 + index * 2);
    var right = left.map(clone);
    var types = [];
    for (var i = 0; i < cfg.diffs; i++) types.push(CHANGES[i % CHANGES.length]);
    shuffle(rng, types);

    var changes = [];
    var used = {};
    types.forEach(function (type) {
      var attempt = null;
      for (var g = 0; g < 80 && !attempt; g++) {
        attempt = proposeChange(type, rng, right, changes, used);
      }
      if (!attempt) return;
      attempt.apply();
      changes.push(attempt.diff);
      if (attempt.index !== null) used[attempt.index] = true;
    });

    return { backdrop: backdrop, left: left, right: right, changes: changes, cfg: cfg, index: index };
  }

  // ---------- drawing the pictures ----------

  function drawShape(c, o, ox, oy) {
    if (o.hidden) return;
    c.save();
    c.translate(ox + o.x, oy + o.y);
    c.rotate(o.rot);
    c.fillStyle = hsl(o.hue, o.sat, o.lig);
    c.strokeStyle = hsl(o.hue, o.sat, o.lig - 20);
    c.lineWidth = 2.5;
    c.beginPath();
    var s = o.s;
    if (o.kind === 'circle') {
      c.arc(0, 0, s, 0, Math.PI * 2);
    } else if (o.kind === 'rect') {
      c.rect(-s * 0.8, -s * 0.8, s * 1.6, s * 1.6);
    } else if (o.kind === 'tri') {
      c.moveTo(0, -s);
      c.lineTo(s * 0.9, s * 0.7);
      c.lineTo(-s * 0.9, s * 0.7);
      c.closePath();
    } else if (o.kind === 'star') {
      for (var k = 0; k < 10; k++) {
        var r = k % 2 === 0 ? s : s * 0.45;
        var a = -Math.PI / 2 + (k * Math.PI) / 5;
        if (k === 0) c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      c.closePath();
    } else {
      c.moveTo(0, -s);
      c.lineTo(s * 0.7, 0);
      c.lineTo(0, s);
      c.lineTo(-s * 0.7, 0);
      c.closePath();
    }
    c.fill();
    c.stroke();
    if (o.kind === 'circle') {
      c.fillStyle = 'rgba(255, 255, 255, 0.28)';
      c.beginPath();
      c.arc(-s * 0.32, -s * 0.32, s * 0.22, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  function drawPicture(c, level, shapes, ox, oy) {
    var b = level.backdrop;
    c.save();
    c.beginPath();
    c.roundRect(ox, oy, PW, PH, 18);
    c.clip();

    var sky = c.createLinearGradient(0, oy, 0, oy + PH);
    sky.addColorStop(0, b.top);
    sky.addColorStop(1, b.bottom);
    c.fillStyle = sky;
    c.fillRect(ox, oy, PW, PH);

    c.fillStyle = b.sun.color;
    c.beginPath();
    c.arc(ox + b.sun.x, oy + b.sun.y, b.sun.r, 0, Math.PI * 2);
    c.fill();

    b.hills.forEach(function (h) {
      c.fillStyle = h.color;
      c.beginPath();
      c.moveTo(ox, oy + PH);
      for (var x = 0; x <= PW; x += 6) {
        var y = h.base + h.amp * Math.sin(x * h.freq + h.phase) +
          h.amp * 0.4 * Math.sin(x * h.freq * 2.3 + h.phase * 1.7);
        c.lineTo(ox + x, oy + y);
      }
      c.lineTo(ox + PW, oy + PH);
      c.closePath();
      c.fill();
    });

    c.fillStyle = 'rgba(255, 255, 255, 0.55)';
    b.dots.forEach(function (d) {
      c.beginPath();
      c.arc(ox + d.x, oy + d.y, d.r, 0, Math.PI * 2);
      c.fill();
    });

    shapes.forEach(function (o) { drawShape(c, o, ox, oy); });
    c.restore();

    c.lineWidth = 4;
    c.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    c.beginPath();
    c.roundRect(ox, oy, PW, PH, 18);
    c.stroke();
  }

  // ---------- game state ----------

  var G = {
    state: 'start',      // start | playing | cleared | over | won
    seed: 1,
    li: 0,               // level index
    level: null,
    lives: LIVES,
    score: 0,
    timeLeft: 0,
    bonus: 0,
    reason: '',
    cursor: { x: PW / 2, y: PH / 2 },
    keyboard: false,
    hover: null,
    fx: [],
    shake: 0
  };

  function levelSeed(index) {
    return (G.seed * 31 + index * 7919 + 17) >>> 0;
  }

  function foundCount() {
    return G.level.changes.filter(function (d) { return d.found; }).length;
  }

  function preview() {
    G.state = 'start';
    G.li = 0;
    G.level = makeLevel(0, levelSeed(0));
    G.lives = LIVES;
    G.score = 0;
    G.timeLeft = LEVELS[0].time;
    G.fx = [];
  }

  function startLevel(index) {
    G.li = index;
    G.level = makeLevel(index, levelSeed(index));
    G.lives = LIVES;
    G.timeLeft = LEVELS[index].time;
    G.state = 'playing';
    G.fx = [];
    G.cursor = { x: PW / 2, y: PH / 2 };
  }

  function startGame() {
    G.score = 0;
    startLevel(0);
  }

  // Sound: short tones made with WebAudio. Silent if audio is unavailable.
  var audio = null;
  function tone(freq, seconds) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      var now = audio.currentTime;
      var osc = audio.createOscillator();
      var gain = audio.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.16, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
      osc.connect(gain).connect(audio.destination);
      osc.start(now);
      osc.stop(now + seconds + 0.02);
    } catch (err) {
      // no audio: the game is still playable
    }
  }

  // A pick at (lx, ly) in picture coordinates. panel is 0 or 1, or -1 for both (keyboard).
  function pickAt(lx, ly, panel) {
    if (G.state !== 'playing') return;
    var changes = G.level.changes;
    var hit = null;
    var best = Infinity;
    for (var i = 0; i < changes.length; i++) {
      var d = changes[i];
      var dd = dist(lx, ly, d.cx, d.cy);
      if (dd <= d.r && dd < best) {
        hit = d;
        best = dd;
      }
    }

    if (hit && hit.found) return;         // already found: no effect
    if (hit) {
      hit.found = true;
      G.score += 100 + Math.round(G.timeLeft);
      G.fx.push({ kind: 'ok', x: hit.cx, y: hit.cy, panel: -1, t: 0 });
      tone(660, 0.12);
      if (foundCount() === G.level.changes.length) {
        G.bonus = Math.round(G.timeLeft * 5);
        G.score += G.bonus;
        G.state = G.li === LEVELS.length - 1 ? 'won' : 'cleared';
        tone(880, 0.3);
      }
      return;
    }

    G.lives -= 1;
    G.score = Math.max(0, G.score - 25);
    G.shake = 0.35;
    G.fx.push({ kind: 'miss', x: lx, y: ly, panel: panel, t: 0 });
    tone(170, 0.2);
    if (G.lives <= 0) {
      G.reason = 'Out of lives';
      G.state = 'over';
    }
  }

  function advance() {
    if (G.state === 'start') startGame();
    else if (G.state === 'cleared') startLevel(G.li + 1);
    else if (G.state === 'over' || G.state === 'won') preview();
  }

  function update(dt) {
    G.shake = Math.max(0, G.shake - dt);
    G.fx.forEach(function (f) { f.t += dt; });
    G.fx = G.fx.filter(function (f) { return f.t < (f.kind === 'ok' ? 0.7 : 0.45); });
    if (G.state === 'playing') {
      G.timeLeft -= dt;
      if (G.timeLeft <= 0) {
        G.timeLeft = 0;
        G.reason = "Time's up";
        G.state = 'over';
      }
    }
  }

  // ---------- drawing the screen ----------

  function drawMark(c, x, y, r, color) {
    c.save();
    c.strokeStyle = color;
    c.lineWidth = 5;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }

  function drawCheck(c, x, y, r) {
    c.save();
    c.strokeStyle = '#7CFC8A';
    c.lineWidth = 5;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.stroke();
    c.beginPath();
    c.moveTo(x - r * 0.45, y + r * 0.02);
    c.lineTo(x - r * 0.1, y + r * 0.4);
    c.lineTo(x + r * 0.5, y - r * 0.35);
    c.stroke();
    c.restore();
  }

  function drawMarks(c, ox, oy) {
    G.level.changes.forEach(function (d) {
      if (d.found) {
        drawCheck(c, ox + d.cx, oy + d.cy, d.r + 4);
      } else if (G.state === 'over' || G.state === 'cleared' || G.state === 'won') {
        c.save();
        c.setLineDash([10, 8]);
        drawMark(c, ox + d.cx, oy + d.cy, d.r + 4, '#ffd65c');
        c.restore();
      }
    });
  }

  function drawFx(c, ox, oy, f) {
    var p = f.t / (f.kind === 'ok' ? 0.7 : 0.45);
    c.save();
    c.globalAlpha = 1 - p;
    if (f.kind === 'ok') {
      drawMark(c, ox + f.x, oy + f.y, 16 + p * 40, '#7CFC8A');
    } else {
      c.strokeStyle = '#ff5c5c';
      c.lineWidth = 6;
      c.lineCap = 'round';
      var s = 14;
      c.beginPath();
      c.moveTo(ox + f.x - s, oy + f.y - s);
      c.lineTo(ox + f.x + s, oy + f.y + s);
      c.moveTo(ox + f.x + s, oy + f.y - s);
      c.lineTo(ox + f.x - s, oy + f.y + s);
      c.stroke();
    }
    c.restore();
  }

  function drawCursor(c, ox, oy, x, y) {
    c.save();
    c.strokeStyle = 'rgba(0, 0, 0, 0.7)';
    c.lineWidth = 5;
    c.beginPath();
    c.arc(ox + x, oy + y, 15, 0, Math.PI * 2);
    c.moveTo(ox + x - 22, oy + y);
    c.lineTo(ox + x + 22, oy + y);
    c.moveTo(ox + x, oy + y - 22);
    c.lineTo(ox + x, oy + y + 22);
    c.stroke();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2.5;
    c.stroke();
    c.restore();
  }

  function drawHeart(c, x, y, size, filled) {
    c.save();
    c.fillStyle = filled ? '#ff5c7a' : 'rgba(255, 255, 255, 0.2)';
    c.beginPath();
    c.moveTo(x, y + size * 0.35);
    c.bezierCurveTo(x, y - size * 0.2, x - size * 0.6, y - size * 0.2, x - size * 0.5, y - size * 0.45);
    c.bezierCurveTo(x - size * 0.4, y - size * 0.7, x, y - size * 0.7, x, y - size * 0.3);
    c.bezierCurveTo(x, y - size * 0.7, x + size * 0.4, y - size * 0.7, x + size * 0.5, y - size * 0.45);
    c.bezierCurveTo(x + size * 0.6, y - size * 0.2, x, y - size * 0.2, x, y + size * 0.35);
    c.fill();
    c.restore();
  }

  function drawHud() {
    var total = G.level.changes.length;
    var left = total - foundCount();
    ctx.textBaseline = 'alphabetic';

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.font = 'bold 30px Helvetica, Arial, sans-serif';
    ctx.fillText('Spot the Difference', 40, 50);
    ctx.font = '18px Helvetica, Arial, sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.fillText('Level ' + (G.li + 1) + ' of ' + LEVELS.length + '  ·  ' + G.level.cfg.name, 40, 80);

    ctx.textAlign = 'center';
    ctx.font = 'bold 28px Helvetica, Arial, sans-serif';
    ctx.fillStyle = left > 0 ? '#ffd65c' : '#7CFC8A';
    ctx.fillText(left > 0 ? 'Differences left: ' + left + ' of ' + total : 'All found!', W / 2, 52);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px Helvetica, Arial, sans-serif';
    ctx.fillText('Score ' + G.score, 1240, 50);
    for (var i = 0; i < LIVES; i++) {
      drawHeart(ctx, 1222 - (LIVES - 1 - i) * 34, 78, 26, i < G.lives);
    }

    var frac = G.timeLeft / LEVELS[G.li].time;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.fillRect(40, 96, 1200, 8);
    ctx.fillStyle = hsl(frac * 120, 80, 55);
    ctx.fillRect(40, 96, 1200 * frac, 8);

    ctx.textAlign = 'center';
    ctx.font = '18px Helvetica, Arial, sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.fillText(
      'Click or tap what differs in either picture  ·  arrow keys move, Enter or Space picks  ·  R restarts',
      W / 2,
      PY + PH + 50
    );
    ctx.font = '18px Helvetica, Arial, sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.fillText('Picture A', PX[0] + PW / 2, PY + PH + 80);
    ctx.fillText('Picture B', PX[1] + PW / 2, PY + PH + 80);
  }

  function card(title, lines, prompt) {
    ctx.save();
    ctx.fillStyle = 'rgba(5, 8, 18, 0.5)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(14, 20, 40, 0.95)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(340, 214, 600, 292, 22);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px Helvetica, Arial, sans-serif';
    ctx.fillText(title, W / 2, 275);
    ctx.font = '22px Helvetica, Arial, sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    lines.forEach(function (line, i) {
      ctx.fillText(line, W / 2, 322 + i * 34);
    });
    ctx.font = 'bold 22px Helvetica, Arial, sans-serif';
    ctx.fillStyle = '#ffd65c';
    ctx.fillText(prompt, W / 2, 458);
    ctx.restore();
  }

  function drawOverlay() {
    if (G.state === 'start') {
      var cfg = LEVELS[0];
      card(
        'Find the ' + cfg.diffs + ' differences',
        [
          'Level 1 has ' + cfg.diffs + ' changes, ' + cfg.time + ' seconds and ' + LIVES + ' lives.',
          'Click a spot that differs. A wrong click costs a life.',
          'Arrow keys move the pointer, Enter or Space picks.'
        ],
        'Press Enter or click to start'
      );
    } else if (G.state === 'cleared') {
      card(
        'Level cleared!',
        [
          'Time bonus +' + G.bonus + '  ·  Score ' + G.score,
          'Next: ' + LEVELS[G.li + 1].name + ', ' + LEVELS[G.li + 1].diffs + ' differences.'
        ],
        'Press Enter or click for the next level'
      );
    } else if (G.state === 'over') {
      card(
        G.reason,
        [
          'Score ' + G.score + '. The changes you missed are circled in yellow.',
          'Found ' + foundCount() + ' of ' + G.level.changes.length + ' on ' + G.level.cfg.name + '.'
        ],
        'Press Enter or click to return to the title'
      );
    } else if (G.state === 'won') {
      card(
        'You found every difference!',
        [
          'Final score ' + G.score + ' across ' + LEVELS.length + ' levels.',
          'Every level has its own picture and its own changes.'
        ],
        'Press Enter or click to play again'
      );
    }
  }

  function render() {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0b1020';
    ctx.fillRect(0, 0, W, H);
    if (G.shake > 0) {
      ctx.translate((Math.random() - 0.5) * 14 * G.shake, (Math.random() - 0.5) * 14 * G.shake);
    }

    drawPicture(ctx, G.level, G.level.left, PX[0], PY);
    drawPicture(ctx, G.level, G.level.right, PX[1], PY);
    drawMarks(ctx, PX[0], PY);
    drawMarks(ctx, PX[1], PY);

    G.fx.forEach(function (f) {
      if (f.kind === 'ok') {
        drawFx(ctx, PX[0], PY, f);
        drawFx(ctx, PX[1], PY, f);
      } else if (f.panel === 0 || f.panel === -1) {
        drawFx(ctx, PX[0], PY, f);
        drawFx(ctx, PX[1], PY, f);
      } else {
        drawFx(ctx, PX[1], PY, f);
      }
    });

    if (G.state === 'playing') {
      if (G.keyboard) {
        drawCursor(ctx, PX[0], PY, G.cursor.x, G.cursor.y);
        drawCursor(ctx, PX[1], PY, G.cursor.x, G.cursor.y);
      }
      if (G.hover && G.hover.panel >= 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(PX[G.hover.panel] + G.hover.x, PY + G.hover.y, 14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();

    drawHud();
    if (G.state !== 'playing') {
      drawOverlay();
    }
  }

  // ---------- input ----------

  function toCanvas(event) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) * W) / rect.width,
      y: ((event.clientY - rect.top) * H) / rect.height
    };
  }

  function panelAt(x, y) {
    if (y < PY || y >= PY + PH) return -1;
    if (x >= PX[0] && x < PX[0] + PW) return 0;
    if (x >= PX[1] && x < PX[1] + PW) return 1;
    return -1;
  }

  canvas.addEventListener('mousemove', function (event) {
    var p = toCanvas(event);
    var panel = panelAt(p.x, p.y);
    G.hover = panel >= 0 ? { panel: panel, x: p.x - PX[panel], y: p.y - PY } : null;
  });

  canvas.addEventListener('mouseleave', function () {
    G.hover = null;
  });

  canvas.addEventListener('click', function (event) {
    if (G.state !== 'playing') {
      advance();
      return;
    }
    var p = toCanvas(event);
    var panel = panelAt(p.x, p.y);
    if (panel >= 0) {
      G.keyboard = false;
      pickAt(p.x - PX[panel], p.y - PY, panel);
    }
  });

  document.addEventListener('keydown', function (event) {
    var key = event.key;
    if (key === 'r' || key === 'R') {
      preview();
      return;
    }
    if (G.state !== 'playing') {
      if (key === 'Enter' || key === ' ') {
        event.preventDefault();
        advance();
      }
      return;
    }
    var step = event.shiftKey ? 24 : 8;
    if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown') {
      event.preventDefault();
      G.keyboard = true;
      if (key === 'ArrowLeft') G.cursor.x -= step;
      if (key === 'ArrowRight') G.cursor.x += step;
      if (key === 'ArrowUp') G.cursor.y -= step;
      if (key === 'ArrowDown') G.cursor.y += step;
      G.cursor.x = Math.min(PW, Math.max(0, G.cursor.x));
      G.cursor.y = Math.min(PH, Math.max(0, G.cursor.y));
    } else if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      G.keyboard = true;
      pickAt(G.cursor.x, G.cursor.y, -1);
    }
  });

  // ---------- start-up and loop ----------

  function applyShot(params) {
    var shot = params.get('shot');
    if (shot === 'play') {
      startLevel(0);
      var n = Math.min(G.level.changes.length, Math.max(0, parseInt(params.get('found'), 10) || 2));
      for (var i = 0; i < n; i++) G.level.changes[i].found = true;
      G.timeLeft = LEVELS[0].time - 19;
    } else if (shot === 'end') {
      startLevel(0);
      G.level.changes.slice(0, 2).forEach(function (d) { d.found = true; });
      G.timeLeft = 0;
      G.reason = "Time's up";
      G.state = 'over';
    }
  }

  function init() {
    var params = new URLSearchParams(window.location.search);
    var seed = parseInt(params.get('seed'), 10);
    G.seed = Number.isFinite(seed) ? seed >>> 0 : Math.floor(Math.random() * 1000000000);
    preview();
    applyShot(params);
  }

  var last = 0;
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  init();
  requestAnimationFrame(function (now) {
    last = now;
    requestAnimationFrame(frame);
  });
})();
