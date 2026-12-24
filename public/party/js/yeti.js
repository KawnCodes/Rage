// The yetis, drawn in code. No image files.
(function (root) {
  'use strict';
  var CG = root.CG = root.CG || {};
  var NS = 'http://www.w3.org/2000/svg';
  var INK = '#1d1424';
  // fur, belly, eyes, mouth, topper
  CG.YETIS = [
    { n: 'Bramble', c: '#ff7a4d', b: '#ffd9c2', e: 2, m: 'grin', t: 'horns' },
    { n: 'Frostbite', c: '#8fd8ff', b: '#eefaff', e: 1, m: 'fangs', t: 'tuft' },
    { n: 'Moss', c: '#8bd450', b: '#e8f9d2', e: 3, m: 'smile', t: 'none' },
    { n: 'Trifle', c: '#ff8fc0', b: '#ffe6f1', e: 2, m: 'tongue', t: 'bow' },
    { n: 'Custard', c: '#ffd23f', b: '#fff6cf', e: 2, m: 'gap', t: 'beanie' },
    { n: 'Dusk', c: '#a98bff', b: '#e9e0ff', e: 2, m: 'fangs', t: 'antlers' },
    { n: 'Pudding', c: '#c98d5e', b: '#f4dfcb', e: 2, m: 'smile', t: 'cherry' },
    { n: 'Snowdrop', c: '#f6f3ea', b: '#d5e4ea', e: 2, m: 'oh', t: 'horns' },
    { n: 'Puddle', c: '#3fc9b0', b: '#d3f7ef', e: 1, m: 'tongue', t: 'antlers' },
    { n: 'Rhubarb', c: '#e8506a', b: '#ffd8df', e: 3, m: 'grin', t: 'beanie' }
  ];

  function el(parent, tag, at) {
    var x = document.createElementNS(NS, tag);
    Object.keys(at).forEach(function (k) { x.setAttribute(k, at[k]); });
    parent.appendChild(x);
    return x;
  }

  // A shaggy outline: a rounded body whose edge zigzags into tufts of fur.
  function fur(seed) {
    var n = 30, d = '';
    for (var i = 0; i <= n; i++) {
      var a = (i / n) * Math.PI * 2 - Math.PI / 2;
      var wob = Math.sin(i * 2.7 + seed * 1.9) * 1.6;
      var dy = Math.sin(a) > 0 ? 46 : 38;
      var x = 60 + Math.cos(a) * (40 + wob), y = 70 + Math.sin(a) * (dy + wob);
      if (i === 0) { d = 'M' + x.toFixed(1) + ' ' + y.toFixed(1); continue; }
      var m = a - Math.PI / n + 0.05;
      var tx = 60 + Math.cos(m) * 49, ty = 70 + Math.sin(m) * (dy + 9);
      d += 'L' + tx.toFixed(1) + ' ' + (ty + 2).toFixed(1) + 'L' + x.toFixed(1) + ' ' + y.toFixed(1);
    }
    return d + 'Z';
  }

  var TOPS = {
    none: function () {},
    horns: function (s) {
      el(s, 'path', { d: 'M34 42Q20 34 24 14Q38 20 46 36Z', fill: '#f3e3c3', stroke: INK, 'stroke-width': 3, 'stroke-linejoin': 'round' });
      el(s, 'path', { d: 'M86 42Q100 34 96 14Q82 20 74 36Z', fill: '#f3e3c3', stroke: INK, 'stroke-width': 3, 'stroke-linejoin': 'round' });
    },
    antlers: function (s) {
      el(s, 'path', { d: 'M42 36Q34 26 32 8M34 20L22 14M78 36Q86 26 88 8M86 20L98 14', fill: 'none', stroke: INK, 'stroke-width': 9, 'stroke-linecap': 'round' });
      el(s, 'path', { d: 'M42 36Q34 26 32 8M34 20L22 14M78 36Q86 26 88 8M86 20L98 14', fill: 'none', stroke: '#d9a066', 'stroke-width': 4, 'stroke-linecap': 'round' });
    },
    tuft: function (s, y) { el(s, 'path', { d: 'M44 38L46 14L55 27L62 7L68 26L78 15L77 38Z', fill: y.c, stroke: INK, 'stroke-width': 3, 'stroke-linejoin': 'round' }); },
    bow: function (s) {
      el(s, 'path', { d: 'M60 27L38 14L38 40ZM60 27L82 14L82 40Z', fill: '#e4432f', stroke: INK, 'stroke-width': 3, 'stroke-linejoin': 'round' });
      el(s, 'circle', { cx: 60, cy: 27, r: 6, fill: '#ffd23f', stroke: INK, 'stroke-width': 3 });
    },
    beanie: function (s) {
      el(s, 'path', { d: 'M30 44Q30 14 60 14Q90 14 90 44Z', fill: '#2f6fde', stroke: INK, 'stroke-width': 3 });
      el(s, 'rect', { x: 26, y: 38, width: 68, height: 11, rx: 5, fill: '#f6f3ea', stroke: INK, 'stroke-width': 3 });
      el(s, 'circle', { cx: 60, cy: 12, r: 8, fill: '#f6f3ea', stroke: INK, 'stroke-width': 3 });
    },
    cherry: function (s) {
      el(s, 'path', { d: 'M60 24Q62 10 74 5', fill: 'none', stroke: INK, 'stroke-width': 3, 'stroke-linecap': 'round' });
      el(s, 'circle', { cx: 59, cy: 27, r: 9, fill: '#e4432f', stroke: INK, 'stroke-width': 3 });
    }
  };
  var MOUTHS = {
    grin: function (s) {
      el(s, 'path', { d: 'M42 78Q60 84 78 78Q75 96 60 96Q45 96 42 78Z', fill: '#5b1730', stroke: INK, 'stroke-width': 3, 'stroke-linejoin': 'round' });
      el(s, 'path', { d: 'M47 80.5L51 87L55 82ZM65 82L69 87L73 80.5Z', fill: '#fff' });
    },
    fangs: function (s) {
      el(s, 'path', { d: 'M44 82Q60 90 76 82', fill: 'none', stroke: INK, 'stroke-width': 3.5, 'stroke-linecap': 'round' });
      el(s, 'path', { d: 'M49 84.5L52 74L56 86ZM64 86L68 74L71 84.5Z', fill: '#fff', stroke: INK, 'stroke-width': 2, 'stroke-linejoin': 'round' });
    },
    smile: function (s) { el(s, 'path', { d: 'M46 80Q60 94 74 80', fill: 'none', stroke: INK, 'stroke-width': 4, 'stroke-linecap': 'round' }); },
    tongue: function (s) {
      el(s, 'path', { d: 'M56 84L56 94Q62 101 68 94L68 82Z', fill: '#ff5c7a', stroke: INK, 'stroke-width': 3 });
      el(s, 'path', { d: 'M44 80Q60 90 76 80', fill: 'none', stroke: INK, 'stroke-width': 4, 'stroke-linecap': 'round' });
    },
    gap: function (s) {
      el(s, 'path', { d: 'M44 79L76 79Q74 95 60 95Q46 95 44 79Z', fill: '#5b1730', stroke: INK, 'stroke-width': 3, 'stroke-linejoin': 'round' });
      el(s, 'path', { d: 'M49 80.5H58V87H49ZM62 80.5H71V87H62Z', fill: '#fff' });
    },
    oh: function (s) { el(s, 'ellipse', { cx: 60, cy: 86, rx: 8, ry: 9, fill: '#5b1730', stroke: INK, 'stroke-width': 3 }); }
  };

  CG.yeti = function (av) {
    var y = CG.YETIS[av] || CG.YETIS[0];
    var s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 120 128');
    s.setAttribute('class', 'yeti');
    s.setAttribute('aria-hidden', 'true');
    if (y.t === 'horns' || y.t === 'antlers') TOPS[y.t](s, y);
    el(s, 'path', { d: fur(av), fill: y.c, stroke: INK, 'stroke-width': 3.5, 'stroke-linejoin': 'round' });
    el(s, 'ellipse', { cx: 60, cy: 73, rx: 30, ry: 28, fill: y.b });
    if (y.t !== 'horns' && y.t !== 'antlers') TOPS[y.t](s, y);
    var eyes = y.e === 1 ? [[60, 61, 12]] : y.e === 3 ? [[43, 63, 7], [60, 57, 8], [77, 63, 7]] : [[48, 62, 8.5], [72, 62, 8.5]];
    var g = el(s, 'g', { 'class': 'eyes' });
    eyes.forEach(function (e) {
      el(g, 'circle', { cx: e[0], cy: e[1], r: e[2], fill: '#fff', stroke: INK, 'stroke-width': 3 });
      el(g, 'circle', { cx: e[0] + 1, cy: e[1] + 1, r: e[2] * 0.48, fill: INK });
    });
    MOUTHS[y.m](s);
    return s;
  };

  CG.INKS = ['#1d1424', '#e4432f', '#2f6fde', '#2f9e54', '#f5b90f', '#f38fb8'];
  CG.paint = function (canvas, strokes, upTo) {
    var c = canvas.getContext('2d'), k = canvas.width / 300, left = upTo === undefined ? Infinity : upTo;
    c.fillStyle = '#fff';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.lineCap = c.lineJoin = 'round';
    for (var i = 0; i < strokes.length && left > 0; i++) {
      var s = strokes[i];
      c.strokeStyle = CG.INKS[s.c];
      c.lineWidth = (s.w === 2 ? 14 : 5) * k;
      c.beginPath();
      c.moveTo(s.p[0] * k, s.p[1] * k);
      if (s.p.length === 2) c.lineTo(s.p[0] * k + 0.1, s.p[1] * k);
      for (var j = 2; j < s.p.length && left > 0; j += 2, left--) c.lineTo(s.p[j] * k, s.p[j + 1] * k);
      c.stroke();
    }
  };

  // Small DOM helper: h('div', 'class names', child, child...). Text is always set as text.
  CG.h = function (tag, cls) {
    var x = document.createElement(tag);
    if (cls) x.className = cls;
    for (var i = 2; i < arguments.length; i++) {
      var kids = Array.isArray(arguments[i]) ? arguments[i] : [arguments[i]];
      kids.forEach(function (k) {
        if (k === null || k === undefined || k === false) return;
        x.appendChild(typeof k === 'object' ? k : document.createTextNode(String(k)));
      });
    }
    return x;
  };
  CG.empty = function (x) { while (x.firstChild) x.removeChild(x.firstChild); return x; };
  CG.store = {
    get: function (k) { try { return JSON.parse(localStorage.getItem('sy-' + k)); } catch (e) { return null; } },
    set: function (k, v) { try { if (v === null) localStorage.removeItem('sy-' + k); else localStorage.setItem('sy-' + k, JSON.stringify(v)); } catch (e) { /* private mode: play on without saving */ } }
  };
})(self);
