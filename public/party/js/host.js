// The big screen: runs the game, draws it, and tells each phone what to show.
(function (root) {
  'use strict';
  var CG = root.CG, h = CG.h, snd = CG.sound;
  var $ = function (id) { return document.getElementById(id); };
  var stage = $('stage'), top = $('top'), scene = $('scene'), sofa = $('sofa'), cover = $('cover');
  var S = null, key = null, net = null, conns = {}, sent = {}, drawn = -1, live = false, lastTick = 0, readySeen = {};

  function size() {
    var w = Math.min(root.innerWidth, root.innerHeight * 16 / 9);
    document.documentElement.style.fontSize = (w / 100) + 'px';
  }
  root.addEventListener('resize', size);
  size();

  function now() { return Date.now(); }
  function person(id) { return CG.get(S, id); }
  function nameOf(id) { var p = person(id); return p ? p.name : 'Someone'; }
  function avatar(id) { var p = person(id); return CG.yeti(p ? p.av : 0); }
  function names(ids) {
    var n = ids.map(nameOf);
    return n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1];
  }
  // If a scene is taller than its space, shrink its text a little at a time.
  function overflowing() {
    var box = scene.getBoundingClientRect(), lo = Infinity, hi = -Infinity;
    Array.prototype.forEach.call(scene.querySelectorAll('.q, .label, .bigpick, .plate, .person, .stamp, .fell'), function (c) {
      // offset sizes ignore the entrance animations, which client rects don't
      var y = 0, e = c;
      while (e && e !== scene) { y += e.offsetTop; e = e.offsetParent; }
      lo = Math.min(lo, y); hi = Math.max(hi, y + c.offsetHeight);
    });
    return hi - lo > box.height * 0.93; // leave room for the margins
  }
  function shrink() {
    var els = scene.querySelectorAll('.q, .bigpick, .plate, .plate .who, .plate .pct, .person b, .stamp');
    var from = Array.prototype.map.call(els, function (e) { return parseFloat(getComputedStyle(e).fontSize); });
    for (var k = 1; k > 0.45 && overflowing(); k -= 0.06) {
      Array.prototype.forEach.call(els, function (e, i) { e.style.fontSize = from[i] * k + 'px'; });
      Array.prototype.forEach.call(scene.querySelectorAll('.plate, .person'), function (e) { e.style.minHeight = '0'; });
    }
  }

  /* ---- opening ---- */
  function button(text, cls, fn) {
    var b = h('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }
  function logo() { return h('div', 'logo', h('div', '', 'Settee'), h('span', '', 'Yetis')); }

  function opening(message) {
    var old = CG.store.get('room');
    CG.empty(cover); cover.className = 'start';
    cover.appendChild(logo());
    cover.appendChild(h('p', '', message || 'A party pack for one big screen and everyone\u2019s phones. 2 to 10 players.'));
    var row = h('div', 'row');
    if (old && old.S && now() - old.at < 20 * 60 * 1000) {
      row.appendChild(button('Carry on in ' + old.S.code, 'go', function () { begin(); resume(old); }));
      row.appendChild(button('New room', 'go alt', function () { begin(); create(); }));
    } else row.appendChild(button('Open a room', 'go', function () { begin(); create(); }));
    cover.appendChild(row);
    row.firstChild.focus();
  }
  function begin() {
    snd.start();
    try { var f = document.documentElement; if (f.requestFullscreen) { var r = f.requestFullscreen(); if (r && r.catch) r.catch(function () {}); } } catch (e) { /* not allowed here */ }
    keepAwake();
    CG.empty(cover); cover.className = '';
    cover.appendChild(h('p', '', 'Plumping the cushions\u2026'));
  }
  function keepAwake() {
    if (!navigator.wakeLock) return;
    navigator.wakeLock.request('screen').catch(function () {});
  }
  document.addEventListener('visibilitychange', function () { if (S && document.visibilityState === 'visible') keepAwake(); });

  function create() {
    fetch(CG.relay + '/rooms', { method: 'POST' }).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    }).then(function (d) {
      key = d.key;
      S = CG.newState(d.code, CG.store.get('used') || {});
      go();
    }).catch(function (e) {
      opening(e.message === '429' ? 'That\u2019s a lot of rooms. Wait a minute, then try again.' : 'Couldn\u2019t reach the game server. Check this screen\u2019s internet, then try again.');
    });
  }
  function resume(old) {
    S = old.S; key = old.key;
    if (S.sc.end && !S.paused) S.sc.end = now() + Math.max(5000, S.sc.end - old.at);
    go();
  }
  function go() {
    conns = {}; sent = {}; drawn = -1;
    if (net) net.stop();
    net = CG.connectRoom(S.code, 'role=host&key=' + key, fromRelay, function (st) {
      live = st === 'open';
      if (st === 'open') { sent = {}; CG.empty(cover); }
      else if (st === 'lost') message('Lost the connection', 'Trying to get it back. The game is safe.');
      else { CG.store.set('room', null); S = null; net = null; opening('That room has closed. Open a new one to keep playing.'); }
      changed();
    });
    changed();
  }
  function message(a, b) { CG.empty(cover); cover.className = ''; cover.appendChild(h('h1', 'title', a)); cover.appendChild(h('p', '', b)); }

  /* ---- messages ---- */
  function fromRelay(m) {
    if (!S) return;
    S.now = now();
    if (m.t === 'ready') {
      conns = {};
      m.on.forEach(function (id) { conns[id] = 1; });
      S.players.forEach(function (p) { if (p.on !== !!conns[p.id]) CG.connect(S, p.id, !!conns[p.id]); });
      sent = {};
    } else if (m.t === 'join') { conns[m.p] = 1; delete sent[m.p]; CG.connect(S, m.p, true); }
    else if (m.t === 'leave') { delete conns[m.p]; CG.connect(S, m.p, false); }
    else if (m.t === 'in') {
      var before = S.players.length;
      var err = CG.input(S, m.p, m.d);
      if (err) net.send({ out: [[m.p, { toast: err }]] });
      if (S.players.length > before) snd.fx('pop');
    }
    changed();
  }

  function changed() {
    if (!S) return;
    if (net && live) {
      var out = [];
      Object.keys(conns).forEach(function (id) {
        var v = CG.view(S, id), j = JSON.stringify(v);
        if (sent[id] === j) return;
        sent[id] = j;
        v.left = v.end ? Math.max(0, S.paused || v.end - now()) : 0;
        out.push([id, { v: v }]);
      });
      if (out.length) net.send({ out: out });
    }
    CG.store.set('room', { S: S, key: key, at: now() });
    CG.store.set('used', S.used);
    draw();
  }

  setInterval(function () {
    if (!S) return;
    // Don't let the game run on while the phones can't reach it.
    if (!live) { if (S.sc.end && !S.paused) S.sc.end += 200; return; }
    var vip = S.vip;
    if (CG.tick(S, now()) || vip !== S.vip) changed();
    clock();
  }, 200);

  function clock() {
    var c = $('clock');
    if (!c) return;
    var left = Math.ceil((S.paused || S.sc.end - now()) / 1000);
    c.textContent = Math.max(0, left);
    var hurry = left <= 5 && !S.paused;
    c.className = hurry ? 'hurry' : '';
    if (hurry && left !== lastTick && left > 0) { lastTick = left; snd.fx('tick'); }
  }

  /* ---- drawing ---- */
  function draw() {
    if (S.sc.n !== drawn || S.phase === 'lobby') {
      var fresh = S.sc.n !== drawn;
      drawn = S.sc.n;
      stage.className = S.game ? 't-' + CG.games[S.game].theme : '';
      if (fresh) readySeen = {};
      drawTop();
      CG.empty(scene); scene.className = '';
      var f = SCENES[S.sc.k];
      if (f) f(S.sc);
      if (fresh) cue();
    }
    drawSeats();
    if (live) {
      if (S.paused && !cover.firstChild) message('Paused', 'The leader can carry on from their phone.');
      else if (!S.paused && cover.firstChild) CG.empty(cover);
    }
  }

  function toggle(k, a, b) {
    var x = button(snd.on[k] ? a : b, 'tool', function () { x.textContent = snd.toggle(k) ? a : b; });
    return x;
  }
  function drawTop() {
    CG.empty(top);
    if (S.game) {
      top.appendChild(h('div', 'name', CG.games[S.game].name));
      top.appendChild(h('div', 'code', 'Join with code ', h('b', '', S.code)));
    }
    top.appendChild(h('div', 'fill'));
    if (S.phase === 'game' && S.sc.end && { write: 1, draw: 1, vote: 1, discuss: 1, bet: 1, quiz: 1 }[S.sc.k]) {
      var c = h('div'); c.id = 'clock'; top.appendChild(c); clock();
    } else {
      top.appendChild(toggle('sound', 'Sound on', 'Sound off'));
      if (snd.canSpeak) top.appendChild(toggle('voice', 'Voice on', 'Voice off'));
    }
  }

  var seatsFor = '';
  function drawSeats() {
    var hide = { scores: 1, final: 1, steps: 1 }[S.sc.k];
    sofa.style.display = hide ? 'none' : '';
    if (hide) return;
    var ps = CG.players(S);
    var ids = ps.map(function (p) { return p.id + p.av; }).join();
    var seats = $('seats');
    if (!seats || seatsFor !== ids) {
      var had = {};
      if (seats) Array.prototype.forEach.call(seats.children, function (c) { had[c.getAttribute('data-id')] = 1; });
      CG.empty(sofa);
      sofa.appendChild(h('div', 'back'));
      seats = h('div'); seats.id = 'seats';
      ps.forEach(function (p) {
        var s = h('div', 'seat', CG.yeti(p.av), h('div', 'tag', p.name));
        s.setAttribute('data-id', p.id);
        if (!had[p.id]) s.setAttribute('data-new', '1');
        seats.appendChild(s);
      });
      var front = h('div', 'front', h('i'), h('i'), h('i'), h('i'));
      sofa.insertBefore(front, null);
      sofa.appendChild(seats);
      seatsFor = ids;
    }
    var old = $('crowd');
    if (old) old.parentNode.removeChild(old);
    var crowd = S.players.length - ps.length;
    if (crowd) { var cr = h('div', '', crowd + ' in the audience'); cr.id = 'crowd'; sofa.appendChild(cr); }
    var game = CG.games[S.game], showPts = { result: 1, reveal: 1, unmask: 1 }[S.sc.k];
    ps.forEach(function (p, i) {
      var s = seats.children[i];
      var ready = !!(game && S.phase === 'game' && S.sc.end && { write: 1, draw: 1, vote: 1, discuss: 1, bet: 1, quiz: 1 }[S.sc.k] && game.ready(S, p));
      if (ready && !readySeen[p.id]) { readySeen[p.id] = 1; snd.fx('done'); }
      s.className = 'seat' + (ready ? ' ready' : '') + (p.on ? '' : ' off') + (S.phase === 'lobby' && S.vip === p.id ? ' lead' : '') + (s.getAttribute('data-new') ? ' new' : '');
      var tag = s.querySelector('.tag'); tag.textContent = p.name;
      tag.style.fontSize = p.name.length > 9 ? '1.1rem' : '';
      var pts = s.querySelector('.pts'), d = showPts && S.delta[p.id];
      if (pts && pts.getAttribute('data-n') !== S.sc.n + ':' + d) { s.removeChild(pts); pts = null; }
      if (d && !pts) { pts = h('div', 'pts', (d > 0 ? '+' : '') + d); pts.setAttribute('data-n', S.sc.n + ':' + d); s.appendChild(pts); }
    });
  }

  function add() { for (var i = 0; i < arguments.length; i++) if (arguments[i]) scene.appendChild(arguments[i]); }
  function label(t) { return t ? h('div', 'label', t) : null; }
  function question(q, cls, said) {
    var bits = q.split('____'), el = h('div', 'q ' + (cls || ''), bits[0]);
    if (bits.length > 1) { el.appendChild(h('span', 'gapword' + (said ? ' said' : ''), said || '')); el.appendChild(document.createTextNode(bits[1])); }
    return el;
  }
  function art(strokes, slowly) {
    var c = h('canvas', 'art');
    c.width = c.height = 600;
    CG.paint(c, strokes, slowly ? 0 : undefined);
    if (slowly) {
      var total = strokes.reduce(function (n, s) { return n + s.p.length / 2; }, 0), t0 = now(), n = S.sc.n;
      var id = setInterval(function () {
        var k = (now() - t0) / 3500;
        if (k >= 1 || S === null || S.sc.n !== n) { clearInterval(id); k = 1; }
        CG.paint(c, strokes, k >= 1 ? undefined : Math.ceil(total * k));
      }, 50);
    }
    return c;
  }
  function plates(opts, make, cls) {
    var n = opts.length;
    var box = h('div', 'plates ' + (cls || (n === 2 ? 'duo' : n > 6 ? 'many' : '')));
    opts.forEach(function (o, i) {
      var p = make(o);
      p.style.animationDelay = (i * 0.12) + 's';
      box.appendChild(p);
    });
    return box;
  }
  function plain(o) { return h('div', 'plate', o.text); }
  function withArt(sc, right, slowly) { return h('div', 'row', art(sc.art, slowly), h('div', 'side', right)); }

  var SCENES = {
    lobby: function () {
      var where = (location.host + location.pathname.replace(/host\.html$/, '')).replace(/\/$/, '');
      var link = location.protocol + '//' + location.host + location.pathname.replace(/host\.html$/, '') + '#' + S.code;
      var qr = root.qrcode(0, 'M'); qr.addData(link); qr.make();
      var n = qr.getModuleCount(), c = h('canvas'), k = 8;
      c.width = c.height = (n + 2) * k;
      var g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#1d1424';
      for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (qr.isDark(y, x)) g.fillRect((x + 1) * k, (y + 1) * k, k, k);
      var lead = S.vip && person(S.vip);
      var join = h('div', 'joinbox', h('div', 'say', 'Scan with your phone, or go to'), c, h('div', 'url', where), h('div', 'say', 'and type this code'), h('div', 'code', S.code));
      var list = h('ul');
      CG.order.forEach(function (id) { var gm = CG.games[id]; list.appendChild(h('li', '', h('b', '', gm.name), gm.tag, h('small', '', gm.min + ' to 10'))); });
      add(h('div', 'lobby', join, h('div', 'menu', logo(), list,
        h('div', 'hint', lead ? lead.name + ' picks the game when everyone\u2019s in.' : 'Get comfy. First one in is in charge.'))));
    },
    intro: function () {
      var g = CG.games[S.game];
      add(h('div', 'title', g.name), h('div', 'steps', g.how.map(function (t) { return h('p', '', t); })));
    },
    write: function (sc) {
      if (sc.art) { add(withArt(sc, [h('div', 'q', sc.label), h('p', 'label', ''), h('div', 'label', 'by ' + nameOf(sc.artist))], true)); return; }
      if (sc.q) add(label(sc.label), question(sc.q)); else add(h('div', 'q', sc.label), h('div', 'label', ''), h('div', 'label', 'Look at your phone'));
      shrink();
    },
    draw: function (sc) { add(h('div', 'q', sc.label), h('div', 'label', ''), h('div', 'label', 'Nobody\u2019s judging. Everybody\u2019s judging.')); },
    vote: function (sc) {
      if (sc.art) { add(withArt(sc, [label(sc.label), plates(sc.opts, plain, 'list')])); shrink(); return; }
      add(question(sc.q, sc.opts.length > 6 ? 'small' : 'mid'), plates(sc.opts, plain));
      shrink();
    },
    result: function (sc) {
      add(question(sc.q, sc.opts.length > 6 ? 'small' : 'mid'), plates(sc.opts, function (o) {
        var best = Math.max.apply(null, sc.opts.map(function (x) { return x.pct; }));
        var crowded = sc.opts.length > 6;
        return h('div', 'plate' + (o.pct === best && best ? ' now' : ''), o.text, h('div', 'who', nameOf(o.by[0]) + (crowded ? ', ' + o.pct + '%' : '')),
          crowded || sc.note === 'jinx' ? null : h('div', 'pct', o.pct + '%'), o.fans && !crowded ? h('div', 'fans', o.fans.map(avatar)) : null);
      }));
      var note = { clean: 'Clean plate! Bonus points', jinx: 'Same answer! Nobody scores', walkover: 'No competition. Literally.' }[sc.note];
      if (note) add(h('div', 'stamp soon' + (sc.note === 'jinx' ? '' : ' true'), note));
      shrink();
    },
    reveal: function (sc) {
      var o = sc.opts.filter(function (x) { return x.id === sc.order[sc.step]; })[0];
      var fell = h('div', 'fell', o.fans.length ? o.fans.map(avatar) : null, o.fans.length ? null : 'Nobody picked it');
      Array.prototype.forEach.call(fell.querySelectorAll('.yeti'), function (y, i) { y.style.animationDelay = (0.3 + i * 0.15) + 's'; });
      var stamp = o.truth ? h('div', 'stamp true', sc.art ? 'The real title!' : 'The truth!')
        : h('div', 'stamp', o.by.length ? 'A lie by ' + names(o.by) : 'Made up by the sofa');
      var pick = h('div', 'bigpick', o.text);
      if (sc.art) add(withArt(sc, [pick, fell, stamp]));
      else { add(question(sc.q, 'mid', o.truth ? o.text : ''), pick, fell, stamp); }
      if (o.truth && !sc.art) pick.parentNode.removeChild(pick);
      shrink();
    },
    discuss: function (sc) {
      add(label('Everyone was asked this. Well, almost everyone.'), question(sc.q, 'mid'),
        h('div', 'people', sc.opts.map(function (o) { return h('div', 'person', avatar(o.id), h('div', '', h('small', '', nameOf(o.id)), h('b', '', o.text))); })));
      if (sc.opts.length > 6) scene.querySelector('.people').className = 'people tight';
      shrink();
    },
    unmask: function (sc) {
      add(h('div', 'row odd', avatar(sc.odd), h('div', 'side', h('div', 'q', nameOf(sc.odd) + ' was the odd yeti out!'),
        h('div', 'stamp' + (sc.caught ? ' true' : ''), sc.caught ? 'Caught!' : 'Got away with it'),
        h('p', 'label', ''), h('div', 'label', 'Their question: ' + sc.q2))));
      shrink();
    },
    bet: function (sc) { add(label(sc.label), h('div', 'q', 'Topic: ' + sc.cat), course(S.g.pos, 12, 22)); },
    quiz: function (sc) { add(question(sc.q), plates(sc.opts, plain, 'list')); shrink(); },
    steps: function (sc) {
      var right = sc.opts.filter(function (o) { return o.truth; })[0];
      scene.className = 'tall';
      var c = course(sc.from, sc.len, 33);
      add(question(sc.q, 'small'), h('div', 'bigpick', right.text), c);
      scene.querySelector('.bigpick').style.fontSize = '2.6rem';
      scene.querySelector('.bigpick').style.marginTop = '.8rem';
      scene.querySelector('.bigpick').style.padding = '.7rem 2.4rem';
      setTimeout(function () { place(c, S ? S.g && S.g.pos : null, sc.len); }, 60);
    },
    scores: function (sc) {
      scene.className = 'tall';
      var rank = CG.ranked(S), max = Math.max(1, rank.length ? rank[0].score : 1);
      add(h('div', 'title', 'Scores'), h('p', 'label', ''), h('div', 'bars', rank.map(function (p) {
        var fill = h('i');
        setTimeout(function () { fill.style.width = Math.max(4, p.score / max * 100) + '%'; }, 80);
        return h('div', 'bar', CG.yeti(p.av), h('div', 'who', p.name), h('div', 'track', fill), h('div', 'n', p.score.toLocaleString()));
      })), h('p', 'label', ''), label(sc.label));
      scene.querySelector('.title').style.fontSize = '5rem';
    },
    final: function () {
      scene.className = 'tall';
      var rank = CG.ranked(S), pod = h('div', 'podium');
      [1, 0, 2].forEach(function (i) {
        var p = rank[i];
        if (p) pod.appendChild(h('div', 'p' + (i + 1), CG.yeti(p.av), h('div', 'step', p.name, h('small', '', p.score.toLocaleString()))));
      });
      var win = rank[0], tie = rank.filter(function (p) { return win && p.score === win.score; });
      add(h('div', 'title', !win ? 'The end' : tie.length > 1 ? 'It\u2019s a tie!' : win.name + ' wins!'), h('p', 'label', ''), pod);
      scene.querySelector('.title').style.fontSize = '6rem';
      if (rank.length > 3) add(h('div', 'rest', rank.slice(3).map(function (p, i) { return h('span', '', (i + 4) + '. ' + p.name + ' ' + p.score.toLocaleString()); })));
      add(h('div', 'hint', S.vip && person(S.vip) ? nameOf(S.vip) + ' can start the next game' : ''));
      for (var i = 0; i < 26; i++) {
        var c = h('i', 'confetti');
        c.style.left = Math.round(Math.random() * 90) + 'rem';
        c.style.background = CG.YETIS[i % 10].c;
        c.style.animationDelay = (-Math.random() * 4).toFixed(2) + 's';
        scene.insertBefore(c, scene.firstChild);
      }
    }
  };

  function course(pos, len, tall) {
    var ps = CG.players(S), c = h('div', 'course'), lane = Math.min(5.4, tall / ps.length);
    for (var i = 1; i <= len; i++) { var l = h('div', 'line' + (i === len ? ' end' : '')); l.style.left = spot(i, len) + 'rem'; c.appendChild(l); }
    ps.forEach(function (p) {
      var y = h('div', 'runner', CG.yeti(p.av), tall > 30 ? h('b', '', p.name) : null), row = h('div', 'lane', y);
      row.style.height = lane + 'rem';
      y.firstChild.style.width = lane * 0.92 + 'rem';
      row.setAttribute('data-id', p.id);
      c.appendChild(row);
    });
    place(c, pos, len);
    return c;
  }
  function spot(i, len) { return 1 + i / len * 84; }
  function place(c, pos, len) {
    if (!pos) return;
    Array.prototype.forEach.call(c.querySelectorAll('.lane'), function (l) {
      var at = pos[l.getAttribute('data-id')] || 0;
      l.firstChild.style.left = spot(at, len) + 'rem';
      l.firstChild.className = 'runner' + (at > len - 2 ? ' last' : '');
    });
  }

  // Music, effects and the announcer's line for each scene.
  function cue() {
    var sc = S.sc, k = sc.k, thinking = { write: 1, draw: 1, bet: 1, quiz: 1, discuss: 1 }[k];
    snd.music(S.phase === 'lobby' || k === 'intro' || k === 'scores' ? 'lobby' : thinking || k === 'vote' ? 'think' : null);
    if (k === 'intro') { snd.fx('whoosh'); snd.say(CG.games[S.game].name + '! ' + CG.games[S.game].how.join(' ')); }
    else if (k === 'write') { snd.fx('whoosh'); snd.say(sc.art ? 'What on earth is this?' : sc.q || sc.label); }
    else if (k === 'draw') snd.say('Time to draw. Check your phones.');
    else if (k === 'vote') { snd.fx('whoosh'); snd.say(sc.opts.length === 2 ? sc.q + '. ' + sc.opts[0].text + '. Or, ' + sc.opts[1].text : sc.label); }
    else if (k === 'result') snd.fx(sc.note === 'jinx' ? 'lie' : 'truth', 0.3);
    else if (k === 'reveal') {
      var o = sc.opts.filter(function (x) { return x.id === sc.order[sc.step]; })[0];
      snd.fx('drum'); snd.fx(o.truth ? 'truth' : 'lie', 1.5);
      if (!o.truth) snd.say(o.text);
    } else if (k === 'discuss') snd.say('The real question was: ' + sc.q + ' Who had a different one?');
    else if (k === 'unmask') { snd.fx('drum'); snd.fx(sc.caught ? 'truth' : 'lie', 1.5); }
    else if (k === 'bet') snd.say(sc.cat);
    else if (k === 'quiz') snd.say(sc.q);
    else if (k === 'steps') snd.fx('truth');
    else if (k === 'final') { snd.fx('win'); var w = CG.ranked(S)[0]; if (w) snd.say(w.name + ' wins!'); }
  }

  // TV remotes: arrows move between buttons, OK presses them.
  document.addEventListener('keydown', function (e) {
    var d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    var bs = Array.prototype.slice.call(document.querySelectorAll('#cover button'));
    if (!bs.length) bs = Array.prototype.slice.call(document.querySelectorAll('button'));
    if (!bs.length) return;
    var i = bs.indexOf(document.activeElement);
    bs[i < 0 ? 0 : (i + d + bs.length) % bs.length].focus();
    e.preventDefault();
  });

  CG.debug = function () { return S; };
  opening();
})(self);
