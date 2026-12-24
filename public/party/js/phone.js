// The phone: a controller that shows whatever the TV asks for. The TV has the rules.
(function (root) {
  'use strict';
  var CG = root.CG, h = CG.h, store = CG.store;
  var app = document.getElementById('app'), bar = document.getElementById('bar'), toastEl = document.getElementById('toast');
  var net = null, view = null, shown = '', tvOn = true, code = '', timeUp = 0, menu = false;

  var id = store.get('id');
  if (!/^[a-z0-9]{20,40}$/.test(id || '')) {
    id = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(16)), function (b) { return (b + 256).toString(16).slice(1); }).join('');
    store.set('id', id);
  }

  function btn(text, cls, fn) {
    var b = h('button', 'btn ' + (cls || ''), text);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }
  function show() {
    CG.empty(app);
    for (var i = 0; i < arguments.length; i++) if (arguments[i]) app.appendChild(arguments[i]);
    document.body.classList.remove('drawing');
    root.scrollTo(0, 0);
  }
  var toastTimer = null;
  function toast(t) {
    toastEl.textContent = t; toastEl.className = 'on';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.className = ''; }, 4000);
  }
  function send(o) {
    if (view) o.n = view.n;
    if (!net || !net.send(o)) { toast('Reconnecting. Try that again in a second.'); return false; }
    return true;
  }
  function middle(av, a, b) { return h('div', 'mid', CG.yeti(av), h('h2', '', a), b ? h('p', 'muted', b) : null); }

  /* ---- getting in ---- */
  function front(why) {
    if (net) net.stop();
    net = null; view = null; shown = ''; timeUp = 0;
    document.body.className = 'wide';
    CG.empty(bar);
    var box = h('input', 'code');
    box.maxLength = 4; box.autocomplete = 'off'; box.placeholder = 'CODE';
    box.setAttribute('autocapitalize', 'characters'); box.setAttribute('spellcheck', 'false'); box.setAttribute('enterkeyhint', 'go');
    box.addEventListener('input', function () { box.value = box.value.toUpperCase().replace(/[^A-Z]/g, ''); });
    var enter = function () { if (/^[A-Z]{4}$/.test(box.value)) join(box.value); else toast('The code is the four letters on the TV.'); };
    box.addEventListener('keydown', function (e) { if (e.key === 'Enter') enter(); });
    show(h('h1', '', 'Settee ', h('span', '', 'Yetis')),
      why ? h('p', '', h('b', '', why)) : h('p', 'muted', 'Silly party games. One big screen, and everyone plays on their phone.'),
      h('label', '', 'Room code from the TV', box), btn('Join the game', 'main', enter), tvBox());
  }
  function tvBox() {
    var a = h('a', 'btn', 'Use this as the big screen');
    a.href = 'host.html';
    return h('div', 'host', h('h3', '', 'On a TV or a computer?'), h('p', 'muted', 'Open this page in the TV\u2019s web browser, or on a computer plugged into the TV.'), a);
  }

  function join(c) {
    code = c; shown = ''; view = null;
    if (location.hash !== '#' + c) history.replaceState(null, '', '#' + c);
    show(middle(1, 'Finding ' + c, ''));
    if (net) net.stop();
    net = CG.connectRoom(c, 'role=phone&id=' + id, function (m) {
      if (m.t === 'tv') { tvOn = m.on; if (!view && !m.on) waitingForTv(); if (view) { shown = ''; render(); } return; }
      if (m.t !== 'view' || !m.d) return;
      if (m.d.toast) { toast(m.d.toast); shown = ''; render(); return; }
      if (m.d.v) { view = m.d.v; timeUp = view.left ? Date.now() + view.left : 0; render(); }
    }, function (st, why) {
      if (st === 'lost') { if (view) toast('Lost the connection. Trying again.'); return; }
      if (st !== 'dead') return;
      history.replaceState(null, '', location.pathname);
      front({ 4004: 'There\u2019s no room called ' + c + '. Check the code on the TV.', 4001: 'You opened the game in another tab.', 4005: 'That room is full.' }[why] || 'That game has finished. Thanks for playing!');
    });
  }
  function waitingForTv() { show(middle(6, 'Waiting for the TV', 'It dropped off for a moment. Hang on.')); }

  function whoAreYou() {
    var name = h('input'); name.maxLength = 12; name.autocomplete = 'off'; name.value = store.get('name') || ''; name.placeholder = 'Name';
    name.setAttribute('enterkeyhint', 'done');
    var av = store.get('av'), taken = view.taken || [];
    var free = CG.YETIS.map(function (y, i) { return i; }).filter(function (i) { return taken.indexOf(i) < 0; });
    if (free.length && free.indexOf(av) < 0) av = free[Math.floor(Math.random() * free.length)];
    var row = h('div', 'yetis'), pick = h('p', '');
    CG.YETIS.forEach(function (y, i) {
      var b = h('button', '', CG.yeti(i));
      b.type = 'button'; b.disabled = taken.indexOf(i) >= 0; b.setAttribute('aria-label', y.n);
      b.addEventListener('click', function () { av = i; mark(); });
      row.appendChild(b);
    });
    function mark() {
      Array.prototype.forEach.call(row.children, function (b, i) { b.className = i === av ? 'on' : ''; });
      pick.textContent = ''; pick.appendChild(h('b', '', 'Your yeti: ' + (CG.YETIS[av] || CG.YETIS[0]).n));
    }
    mark();
    var enter = function () {
      var n = name.value.trim();
      if (!n) { toast('Give yourself a name first.'); name.focus(); return; }
      store.set('name', n); store.set('av', av);
      send({ k: 'join', name: n, av: av });
    };
    name.addEventListener('keydown', function (e) { if (e.key === 'Enter') enter(); });
    show(h('h2', '', 'Who are you?'), h('label', '', 'Name', name), pick, row, btn('Get on the sofa', 'main', enter));
  }

  /* ---- screens the TV can ask for ---- */
  var UI = {
    join: whoAreYou,
    wait: function (v) {
      show(middle(v.me.av, v.msg, v.sub), v.skip ? btn('Skip the instructions', '', function () { send({ k: 'vip', a: 'skip' }); }) : null);
    },
    lobby: function (v) {
      var crew = h('div', 'crew', v.people.map(function (p) {
        var kick = v.me.vip && p.name !== v.me.name;
        var x = h(kick ? 'button' : 'div', '', CG.yeti(p.av), p.name + (p.aud ? ' (audience)' : ''));
        if (kick) { x.type = 'button'; x.setAttribute('aria-label', 'Remove ' + p.name); x.addEventListener('click', function () { ask('Remove ' + p.name + ' from the room?', 'Remove', function () { send({ k: 'vip', a: 'kick', v: p.id }); }); }); }
        return x;
      }));
      if (!v.me.vip) { show(middle(v.me.av, 'You\u2019re in!', v.leader ? v.leader + ' will pick a game.' : ''), crew); return; }
      show(h('h2', '', 'You\u2019re in charge'), h('p', 'muted', 'When everyone\u2019s in, pick a game.'),
        h('div', '', v.games.map(function (g) {
          var b = btn('', g.ok ? 'main' : '', function () { send({ k: 'vip', a: 'start', v: g.id }); });
          b.appendChild(document.createTextNode(g.name));
          b.appendChild(h('small', '', g.ok ? g.tag : 'Needs ' + g.min + ' players'));
          b.disabled = !g.ok; b.style.marginBottom = '10px';
          return b;
        })), crew, v.people.length > 1 ? h('p', 'muted', 'Tap someone to remove them.') : null,
        btn(v.slow ? 'Extra thinking time: on' : 'Extra thinking time: off', 'soft', function () { send({ k: 'vip', a: 'slow' }); }));
    },
    over: function (v) {
      var th = { 1: 'You won!', 2: 'Second place', 3: 'Third place' }[v.rank] || (v.me.aud ? 'What a show' : 'You came number ' + v.rank);
      show(middle(v.me.av, th, v.me.aud ? 'You\u2019ll be on the sofa next game, if there\u2019s room.' : v.me.score.toLocaleString() + ' points'),
        v.me.vip ? btn('Play it again', 'main', function () { send({ k: 'vip', a: 'start', v: v.same }); }) : null,
        v.me.vip ? btn('Pick another game', '', function () { send({ k: 'vip', a: 'lobby' }); }) : null);
    },
    text: function (v) {
      var box = h('textarea'); box.maxLength = v.max; box.placeholder = v.ph; box.setAttribute('enterkeyhint', 'send'); box.setAttribute('aria-label', v.ph);
      var kept = draft.key === v.n + v.q ? draft.text : '';
      box.value = kept;
      box.addEventListener('input', function () { box.value = box.value.replace(/\n/g, ' '); draft = { key: v.n + v.q, text: box.value }; });
      var go = function () { if (box.value.trim()) send({ k: 'text', v: box.value, q: v.q }); else toast('Write something first.'); };
      box.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(); } });
      show(v.note ? h('p', '', h('b', '', v.note)) : null, h('h2', '', v.q), box, btn('Send', 'main', go),
        v.auto ? btn(v.auto, 'soft', function () { send({ k: 'auto' }); }) : null);
    },
    pick: function (v) {
      show(h('h2', '', v.q), h('div', '', v.opts.map(function (o) {
        var b = btn('', o.av === undefined ? '' : 'pick', function () { if (send({ k: 'pick', v: o.v })) b.className += ' main'; });
        if (o.av !== undefined) b.appendChild(CG.yeti(o.av));
        b.appendChild(h('span', '', o.t));
        if (o.off) { b.disabled = true; b.appendChild(h('small', '', o.av === undefined ? 'Yours' : '')); }
        b.style.marginBottom = '10px';
        return b;
      })));
    },
    draw: drawing
  };
  var draft = { key: '', text: '' }, art = { key: '', strokes: [] };

  function drawing(v) {
    if (art.key !== v.n) art = { key: v.n, strokes: [] };
    var strokes = art.strokes, ink = 0, w = 1, cur = null, pointer = null;
    var pad = h('canvas', 'pad');
    var inks = h('div', 'inks', CG.INKS.map(function (c, i) {
      var b = h('button', i === 0 ? 'on' : ''); b.type = 'button'; b.style.background = c; b.setAttribute('aria-label', 'Colour ' + (i + 1));
      b.addEventListener('click', function () { ink = i; Array.prototype.forEach.call(inks.children, function (x, j) { x.className = j === i ? 'on' : ''; }); });
      return b;
    }));
    var thick = btn('Thick', 'soft', function () { w = w === 1 ? 2 : 1; thick.textContent = w === 1 ? 'Thick' : 'Thin'; });
    var redraw = function () { CG.paint(pad, strokes); };
    show(h('h2', '', v.q), pad, inks, h('div', 'tools', thick, btn('Undo', 'soft', function () { strokes.pop(); redraw(); }),
      btn('Done', 'main', function () { if (strokes.length) send({ k: 'draw', v: strokes }); else toast('Draw something first.'); })));
    document.body.classList.add('drawing');
    var room = root.innerHeight - bar.offsetHeight - 60 - 46 - 58 - 14 * 4 - Math.max(0, app.firstChild.offsetHeight - 32);
    var side = Math.max(200, Math.min(app.clientWidth - 32, room));
    pad.style.width = pad.style.height = side + 'px';
    pad.width = pad.height = Math.round(side * Math.min(2, root.devicePixelRatio || 1));
    redraw();
    var at = function (e) { var r = pad.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * 300), Math.round((e.clientY - r.top) / r.height * 300)]; };
    var points = function () { return strokes.reduce(function (n, s) { return n + s.p.length; }, 0); };
    pad.addEventListener('pointerdown', function (e) {
      if (pointer !== null) return;
      if (strokes.length >= 250 || points() > 9500) { toast('Out of ink! Undo a bit to draw more.'); return; }
      pointer = e.pointerId; cur = { c: ink, w: w, p: at(e) }; strokes.push(cur);
      if (pad.setPointerCapture) pad.setPointerCapture(e.pointerId);
      redraw(); e.preventDefault();
    });
    pad.addEventListener('pointermove', function (e) {
      if (e.pointerId !== pointer || !cur) return;
      var p = at(e), n = cur.p.length, dx = p[0] - cur.p[n - 2], dy = p[1] - cur.p[n - 1];
      if (dx * dx + dy * dy < 9 || n > 1500) return;
      cur.p.push(p[0], p[1]); redraw();
    });
    var up = function (e) { if (e.pointerId === pointer) { pointer = null; cur = null; } };
    pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);
  }

  function ask(q, yes, fn) {
    show(h('h2', '', q), btn(yes, 'main', function () { shown = ''; fn(); render(); }), btn('Cancel', '', function () { shown = ''; render(); }));
  }

  function render() {
    if (!view) return;
    if (!tvOn) { shown = ''; waitingForTv(); return; }
    var v = view;
    var game = { snack: 1, legit: 1, doodle: 1, odd: 1, race: 1 }[v.theme] ? 't-' + v.theme : '';
    var draws = document.body.classList.contains('drawing');
    document.body.className = game + (draws ? ' drawing' : '');
    CG.empty(bar);
    if (v.me) {
      bar.appendChild(CG.yeti(v.me.av)); bar.appendChild(h('div', 'nm', v.me.name));
      if (v.ctl) {
        var more = h('button', 'ctl', menu ? 'Close' : 'Leader menu');
        more.type = 'button';
        more.addEventListener('click', function () { menu = !menu; shown = ''; render(); });
        bar.appendChild(more);
      } else { menu = false; bar.appendChild(h('div', '', v.me.aud ? 'Audience' : v.me.score.toLocaleString())); }
      if (timeUp && !v.paused) { var t = h('i'); t.id = 'time'; bar.appendChild(t); time(); }
    }
    var paused = v.paused && !(v.me && v.me.vip);
    // Only rebuild when this screen really changed, so typing and drawing aren't lost.
    var keyed = JSON.stringify([v.ui, v.n, v.ui === 'text' ? v.q : v.ui === 'draw' ? 0 : v, paused, menu]);
    if (keyed === shown) return;
    shown = keyed;
    if (menu) {
      show(h('h2', '', 'Leader menu'),
        btn(v.paused ? 'Carry on' : 'Pause', 'main', function () { menu = false; send({ k: 'vip', a: 'pause' }); }),
        btn('Skip this bit', '', function () { menu = false; shown = ''; send({ k: 'vip', a: 'skip' }); render(); }),
        btn('End this game', 'soft', function () { ask('End this game and go back to the menu?', 'End it', function () { menu = false; send({ k: 'vip', a: 'lobby' }); }); }));
      return;
    }
    if (paused) { show(middle(v.me.av, 'Paused', 'Snack break?')); return; }
    if (v.paused) { show(middle(v.me.av, 'Paused', ''), btn('Carry on', 'main', function () { send({ k: 'vip', a: 'pause' }); })); return; }
    UI[v.ui](v);
  }
  function time() {
    var t = document.getElementById('time');
    if (t && view && view.dur) t.style.transform = 'scaleX(' + Math.max(0, Math.min(1, (timeUp - Date.now()) / view.dur)) + ')';
  }
  setInterval(time, 250);

  var fromLink = function () { return /^#([A-Za-z]{4})$/.exec(location.hash); };
  root.addEventListener('hashchange', function () { var m = fromLink(); if (m && m[1].toUpperCase() !== code) join(m[1].toUpperCase()); });
  var m = fromLink();
  if (m) join(m[1].toUpperCase()); else front();
})(self);
