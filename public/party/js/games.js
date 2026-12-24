// The five Settee Yetis games. Each one is a small set of rules on top of engine.js:
//   begin(S)      after the instructions        next(S)       the current scene's clock ran out
//   input(S,p,m)  a phone did something         done(S)       has everyone answered?
//   view(S,p)     what this player's phone shows
(function (root) {
  'use strict';
  var CG = root.CG;
  var wait = function (msg, sub) { var v = { ui: 'wait', msg: msg }; if (sub !== undefined) v.sub = sub; return v; };
  function add(id, game) { CG.games[id] = game; CG.order.push(id); }

  /* ---------------- Snack Talk: funniest answer wins, head to head ---------------- */
  function snackWrite(S, round) {
    var g = S.g, ps = CG.shuffle(CG.online(S).map(function (p) { return p.id; }));
    g.round = round; g.cur = -1;
    if (round < 3) {
      var qs = CG.deal(S, 'snack', ps.length);
      g.bouts = qs.map(function (q, i) { return { q: q, by: [ps[i], ps[(i + 1) % ps.length]], a: {} }; });
    } else {
      g.bouts = [{ q: CG.deal(S, 'feast', 1)[0], by: ps, a: {} }];
    }
    CG.scene(S, 'write', round < 3 ? 90 : 60, { label: round < 3 ? 'Two prompts each. Be funny.' : 'Last round! Everyone gets the same prompt.', q: round < 3 ? '' : g.bouts[0].q });
  }
  function snackTodo(S, id) {
    return S.g.bouts.filter(function (b) { return b.by.indexOf(id) >= 0 && b.a[id] === undefined; });
  }
  function snackNext(S) {
    var g = S.g;
    while (++g.cur < g.bouts.length) {
      var b = g.bouts[g.cur];
      var ids = b.by.filter(function (id) { return b.a[id]; });
      if (!ids.length) continue;
      var opts = CG.shuffle(ids).map(function (id, i) { return { id: i, text: b.a[id], by: [id] }; });
      var solo = opts.length === 1;
      var jinx = opts.length === 2 && CG.norm(opts[0].text) === CG.norm(opts[1].text);
      if (solo || jinx) { snackResult(S, b.q, opts, {}, solo ? 'walkover' : 'jinx'); return; }
      CG.scene(S, 'vote', opts.length > 2 ? 40 : 20, { q: b.q, opts: opts, votes: {}, label: 'Vote for your favourite' });
      return;
    }
    if (g.round < 3) CG.scene(S, 'scores', 8, { label: g.round === 1 ? 'Round 2 is worth double' : 'Final round is worth triple' });
    else CG.finish(S);
  }
  function snackResult(S, q, opts, votes, note) {
    var t = CG.tally(S, votes), sum = 0, mult = S.g.round;
    Object.keys(t).forEach(function (k) { sum += t[k]; });
    S.delta = {};
    opts.forEach(function (o) {
      o.pct = note === 'walkover' ? 100 : sum ? Math.round(((t[o.id] || 0) / sum) * 100) : 0;
      o.pts = note === 'jinx' ? 0 : o.pct * 10 * mult;
      o.fans = Object.keys(votes).filter(function (id) { return votes[id] === o.id; });
      if (sum && o.pct === 100 && opts.length === 2 && CG.players(S).length > 3) { o.pts += 250 * mult; note = 'clean'; }
      CG.add(S, o.by[0], o.pts);
    });
    CG.scene(S, 'result', opts.length > 2 ? 10 : 7, { q: q, opts: opts, note: note || '' });
  }
  add('snack', {
    name: 'Snack Talk', tag: 'Funniest answer wins', min: 3, theme: 'snack',
    how: ['Your phone gives you a silly prompt. Write something funny.', 'Two answers go head to head on the TV.', 'Everyone else votes. More votes, more points.'],
    begin: function (S) { snackWrite(S, 1); },
    next: function (S) {
      var k = S.sc.k;
      if (k === 'write' || k === 'result') snackNext(S);
      else if (k === 'vote') snackResult(S, S.sc.q, S.sc.opts, S.sc.votes);
      else snackWrite(S, S.g.round + 1);
    },
    input: function (S, p, m) {
      if (S.sc.k === 'vote') { CG.pickVote(S, p, m); return undefined; }
      if (S.sc.k !== 'write' || m.k !== 'text') return undefined;
      var b = snackTodo(S, p.id)[0];
      var t = CG.clean(m.v, 60);
      if (!b || !t || m.q !== b.q) return undefined;
      b.a[p.id] = t;
      return undefined;
    },
    done: function (S) {
      var sc = S.sc;
      if (sc.k === 'write') return CG.online(S).every(function (p) { return !snackTodo(S, p.id).length; });
      return CG.allIn(S, sc.votes, function (p) { return sc.opts.length === 2 && sc.opts.some(function (o) { return o.by[0] === p.id; }); });
    },
    ready: function (S, p) { return S.sc.k === 'write' ? !snackTodo(S, p.id).length : S.sc.votes[p.id] !== undefined; },
    view: function (S, p) {
      var sc = S.sc;
      if (sc.k === 'write') {
        if (p.aud) return wait('You\u2019re in the audience', 'You get to vote in a moment.');
        var todo = snackTodo(S, p.id);
        if (!todo.length) return wait('Done!', 'Now stare at whoever is still typing.');
        return { ui: 'text', q: todo[0].q, max: 60, ph: 'Something funny', note: todo.length > 1 ? 'Prompt 1 of 2' : '' };
      }
      if (sc.k === 'vote') {
        if (sc.votes[p.id] !== undefined) return wait('Vote in', '');
        if (sc.opts.length === 2 && sc.opts.some(function (o) { return o.by[0] === p.id; })) return wait('This one\u2019s yours', 'Act natural.');
        return { ui: 'pick', q: sc.q, opts: sc.opts.map(function (o) { return { v: o.id, t: o.text, off: o.by[0] === p.id }; }) };
      }
      return null;
    }
  });

  /* ---------------- Bluffing, used by Sounds Legit and Doodle Dupe ---------------- */
  function bluffOptions(S, truth, lies, decoys, atLeast) {
    var opts = [], seen = {};
    seen[CG.norm(truth)] = 1;
    Object.keys(lies).forEach(function (id) {
      var n = CG.norm(lies[id]);
      if (seen[n] && seen[n] !== 1) { seen[n].by.push(id); return; }
      var o = { text: lies[id], by: [id] };
      seen[n] = o; opts.push(o);
    });
    CG.shuffle(decoys).forEach(function (d) {
      var n = CG.norm(d);
      if (opts.length < atLeast - 1 && !seen[n]) { var o = { text: d, by: [], decoy: true }; seen[n] = o; opts.push(o); }
    });
    opts.push({ text: truth, by: [], truth: true });
    opts = CG.shuffle(opts);
    opts.forEach(function (o, i) { o.id = i; });
    return opts;
  }
  // Show the lies people fell for, one by one, then the truth.
  function bluffReveal(S, extra) {
    var sc = S.sc;
    sc.opts.forEach(function (o) {
      o.fans = Object.keys(sc.votes).filter(function (id) { return sc.votes[id] === o.id; });
    });
    var order = sc.opts.filter(function (o) { return !o.truth && o.fans.length; })
      .sort(function (a, b) { return a.fans.length - b.fans.length; })
      .concat(sc.opts.filter(function (o) { return o.truth; })).map(function (o) { return o.id; });
    S.delta = {};
    revealStep(S, Object.assign({ q: sc.q, opts: sc.opts, order: order, step: -1 }, extra));
  }
  function revealStep(S, d) {
    d.step++;
    if (d.step >= d.order.length) return false;
    var o = d.opts.filter(function (x) { return x.id === d.order[d.step]; })[0];
    if (o.truth) {
      o.fans.forEach(function (id) { CG.add(S, id, 1000 * d.mult); });
      if (d.artist) CG.add(S, d.artist, o.fans.length * 500 * d.mult);
    } else {
      o.by.forEach(function (id) { CG.add(S, id, o.fans.length * 500 * d.mult); });
    }
    CG.scene(S, 'reveal', o.truth ? 7 : 5, d);
    return true;
  }
  function revealAgain(S) {
    var sc = S.sc;
    return revealStep(S, { q: sc.q, opts: sc.opts, order: sc.order, step: sc.step, mult: sc.mult, artist: sc.artist, art: sc.art, fact: sc.fact });
  }
  function voteView(S, p, q) {
    if (S.sc.votes[p.id] !== undefined) return wait('Locked in', '');
    return { ui: 'pick', q: q, opts: S.sc.opts.map(function (o) { return { v: o.id, t: o.text, off: o.by.indexOf(p.id) >= 0 }; }) };
  }

  /* ---------------- Sounds Legit: true facts, fake answers ---------------- */
  var LEGIT_ROUNDS = 6;
  function legitRound(S, r) {
    var g = S.g;
    g.round = r; g.lies = {};
    if (r === 1) g.facts = CG.deal(S, 'facts', LEGIT_ROUNDS);
    g.mult = r > 4 ? 2 : 1;
    CG.scene(S, 'write', 60, { q: g.facts[r - 1].q, label: 'Fact ' + r + ' of ' + LEGIT_ROUNDS + (g.mult > 1 ? ', double points' : '') });
  }
  add('legit', {
    name: 'Sounds Legit', tag: 'Fill true facts with lies', min: 2, theme: 'legit',
    how: ['The TV shows a true fact with a word missing.', 'Make up a believable lie to fill the gap.', 'Spot the truth, and score when someone falls for your lie.'],
    begin: function (S) { legitRound(S, 1); },
    next: function (S) {
      var g = S.g, k = S.sc.k;
      if (k === 'write') {
        var f = g.facts[g.round - 1];
        CG.scene(S, 'vote', 30, { q: f.q, opts: bluffOptions(S, f.a, g.lies, f.d, 4), votes: {}, label: 'Which one is true?' });
      } else if (k === 'vote') bluffReveal(S, { mult: g.mult, fact: true });
      else if (k === 'reveal') {
        if (revealAgain(S)) return;
        if (g.round >= LEGIT_ROUNDS) CG.finish(S);
        else if (g.round % 2 === 0) CG.scene(S, 'scores', 7, { label: g.round === 4 ? 'Double points from here' : 'Keep lying' });
        else legitRound(S, g.round + 1);
      } else legitRound(S, g.round + 1);
    },
    input: function (S, p, m) {
      var g = S.g;
      if (S.sc.k === 'vote') { CG.pickVote(S, p, m); return undefined; }
      if (S.sc.k !== 'write' || p.aud || g.lies[p.id] !== undefined) return undefined;
      var f = g.facts[g.round - 1];
      if (m.k === 'auto') {
        var taken = Object.keys(g.lies).map(function (id) { return CG.norm(g.lies[id]); });
        var free = f.d.filter(function (d) { return taken.indexOf(CG.norm(d)) < 0; });
        g.lies[p.id] = CG.shuffle(free.length ? free : f.d)[0];
        return undefined;
      }
      var t = m.k === 'text' ? CG.clean(m.v, 40) : '';
      if (!t) return undefined;
      if ([f.a].concat(f.also || []).some(function (a) { return CG.norm(a) === CG.norm(t); })) return 'That\u2019s the real answer! Keep it quiet and write a lie.';
      g.lies[p.id] = t;
      return undefined;
    },
    done: function (S) { return CG.allIn(S, S.sc.k === 'write' ? S.g.lies : S.sc.votes); },
    ready: function (S, p) { return (S.sc.k === 'write' ? S.g.lies : S.sc.votes)[p.id] !== undefined; },
    view: function (S, p) {
      if (S.sc.k === 'write') {
        if (p.aud) return wait('You\u2019re in the audience', 'You get to vote in a moment.');
        if (S.g.lies[p.id] !== undefined) return wait('Lovely lie', 'Keep a straight face.');
        return { ui: 'text', q: S.sc.q, max: 40, ph: 'A believable lie', auto: 'Lie for me' };
      }
      if (S.sc.k === 'vote') return voteView(S, p, S.sc.q);
      return null;
    }
  });

  /* ---------------- Doodle Dupe: bad drawings, fake titles ---------------- */
  function cleanArt(v) {
    if (!Array.isArray(v) || !v.length || v.length > 250) return null;
    var total = 0, out = [];
    for (var i = 0; i < v.length; i++) {
      var s = v[i];
      if (!s || !Array.isArray(s.p) || s.p.length < 2 || s.p.length % 2) return null;
      total += s.p.length;
      if (total > 14000) return null;
      out.push({
        c: Math.min(5, Math.max(0, Math.floor(Number(s.c)) || 0)), w: s.w === 2 ? 2 : 1,
        p: s.p.map(function (n) { return Math.min(300, Math.max(0, Math.round(Number(n)) || 0)); })
      });
    }
    return out;
  }
  function doodleNext(S) {
    var g = S.g;
    while (++g.cur < g.queue.length) {
      var id = g.queue[g.cur];
      if (!g.art[id] || !CG.get(S, id)) continue;
      g.lies = {};
      CG.scene(S, 'write', 45, { art: g.art[id], artist: id, label: 'What is this? Write a title' });
      return;
    }
    if (g.round < g.rounds) CG.scene(S, 'scores', 7, { label: 'One more drawing each' });
    else CG.finish(S);
  }
  function doodleRound(S, r) {
    var g = S.g, ps = CG.shuffle(CG.online(S).map(function (p) { return p.id; }));
    g.round = r; g.rounds = ps.length <= 4 ? 2 : 1;
    if (r > 1) g.rounds = r;
    g.art = {}; g.title = {}; g.queue = ps; g.cur = -1; g.mult = r;
    CG.deal(S, 'doodles', ps.length).forEach(function (t, i) { g.title[ps[i]] = t; });
    CG.scene(S, 'draw', 90, { label: 'Draw what your phone tells you' });
  }
  add('doodle', {
    name: 'Doodle Dupe', tag: 'Bad drawings, fake titles', min: 3, theme: 'doodle',
    how: ['Your phone gives you something odd to draw.', 'Everyone else makes up a title for your drawing.', 'Find the real title, and score when your fake fools someone.'],
    begin: function (S) { doodleRound(S, 1); },
    next: function (S) {
      var g = S.g, sc = S.sc;
      if (sc.k === 'draw') doodleNext(S);
      else if (sc.k === 'write') {
        var id = sc.artist, title = g.title[id];
        var others = CG.shuffle(CG.decks.doodles.filter(function (t) { return t !== title; })).slice(0, 5);
        CG.scene(S, 'vote', 30, { art: sc.art, artist: id, opts: bluffOptions(S, title, g.lies, others, 4), votes: {}, label: 'Which title is real?' });
      } else if (sc.k === 'vote') bluffReveal(S, { mult: g.mult, artist: sc.artist, art: sc.art });
      else if (sc.k === 'reveal') { if (!revealAgain(S)) doodleNext(S); }
      else doodleRound(S, g.round + 1);
    },
    input: function (S, p, m) {
      var g = S.g, sc = S.sc;
      if (sc.k === 'draw') {
        if (m.k !== 'draw' || !g.title[p.id] || g.art[p.id]) return undefined;
        var art = cleanArt(m.v);
        if (!art) return 'That drawing didn\u2019t come through. Try again.';
        g.art[p.id] = art;
        return undefined;
      }
      if (sc.artist === p.id) return undefined;
      if (sc.k === 'vote') { CG.pickVote(S, p, m); return undefined; }
      if (sc.k !== 'write' || p.aud || m.k !== 'text' || g.lies[p.id] !== undefined) return undefined;
      var t = CG.clean(m.v, 40);
      if (!t) return undefined;
      if (CG.norm(t) === CG.norm(g.title[sc.artist])) return 'Wow, that\u2019s the real title! Now write a fake one.';
      g.lies[p.id] = t;
      return undefined;
    },
    done: function (S) {
      var g = S.g, sc = S.sc;
      if (sc.k === 'draw') return CG.allIn(S, g.art, function (p) { return !g.title[p.id]; });
      return CG.allIn(S, sc.k === 'write' ? g.lies : sc.votes, function (p) { return p.id === sc.artist; });
    },
    ready: function (S, p) {
      var g = S.g, sc = S.sc;
      if (sc.k === 'draw') return !!g.art[p.id];
      return p.id === sc.artist || (sc.k === 'write' ? g.lies : sc.votes)[p.id] !== undefined;
    },
    view: function (S, p) {
      var g = S.g, sc = S.sc;
      if (sc.k === 'draw') {
        if (p.aud) return wait('You\u2019re in the audience', 'You get to vote in a moment.');
        if (g.art[p.id] || !g.title[p.id]) return wait('A masterpiece', 'Probably.');
        return { ui: 'draw', q: g.title[p.id] };
      }
      if (sc.k !== 'write' && sc.k !== 'vote') return null;
      if (sc.artist === p.id) return wait('That\u2019s your drawing', 'Say nothing. Look proud.');
      if (sc.k === 'vote') return voteView(S, p, 'Which title is real?');
      if (p.aud) return wait('You\u2019re in the audience', 'You get to vote in a moment.');
      if (g.lies[p.id] !== undefined) return wait('Nice title', '');
      return { ui: 'text', q: 'What is this a drawing of?', max: 40, ph: 'A believable title' };
    }
  });

  /* ---------------- Odd Yeti Out: one player got a different question ---------------- */
  function oddRound(S, r) {
    var g = S.g, ps = CG.online(S).map(function (p) { return p.id; });
    if (r === 1) { g.pairs = CG.deal(S, 'odd', 5); g.was = []; g.rounds = ps.length > 5 ? 5 : 4; }
    // Everyone takes a turn at being odd before anyone goes twice.
    var fresh = ps.filter(function (id) { return g.was.indexOf(id) < 0; });
    if (!fresh.length) { g.was = []; fresh = ps; }
    g.odd = CG.shuffle(fresh)[0];
    g.was.push(g.odd);
    g.round = r; g.a = {}; g.in = ps;
    g.qs = CG.shuffle(g.pairs[r - 1]);
    CG.scene(S, 'write', 50, { label: 'Round ' + r + ' of ' + g.rounds + '. Answer the question on your phone', secret: true });
  }
  add('odd', {
    name: 'Odd Yeti Out', tag: 'Someone got a different question', min: 3, theme: 'odd',
    how: ['Everyone answers a question. One of you gets a different one, and isn\u2019t told.', 'The TV shows the real question and all the answers.', 'Argue about it, then vote for the odd yeti out.'],
    begin: function (S) { oddRound(S, 1); },
    next: function (S) {
      var g = S.g, k = S.sc.k;
      if (k === 'write') {
        var opts = g.in.map(function (id) { return { id: id, text: g.a[id] || '(said nothing)', by: [id] }; });
        CG.scene(S, 'discuss', 90, { q: g.qs[0], opts: opts, votes: {}, label: 'Argue, then vote' });
      } else if (k === 'discuss') {
        var sc = S.sc, voters = 0, right = 0;
        S.delta = {};
        Object.keys(sc.votes).forEach(function (id) {
          var p = CG.get(S, id);
          if (!p || p.aud) return;
          voters++;
          if (sc.votes[id] === g.odd) { right++; if (id !== g.odd) CG.add(S, id, 1000); }
        });
        var caught = right > 0 && right * 2 >= Math.max(1, voters - (sc.votes[g.odd] !== undefined ? 1 : 0));
        if (!caught) CG.add(S, g.odd, 1500);
        CG.scene(S, 'unmask', 11, { opts: sc.opts, votes: sc.votes, odd: g.odd, caught: caught, q: g.qs[0], q2: g.qs[1] });
      } else if (k === 'unmask') {
        if (g.round >= g.rounds) CG.finish(S);
        else CG.scene(S, 'scores', 6, { label: 'Trust nobody' });
      } else oddRound(S, g.round + 1);
    },
    input: function (S, p, m) {
      if (S.sc.k === 'discuss') { CG.pickVote(S, p, m); return undefined; }
      if (S.sc.k !== 'write' || m.k !== 'text' || S.g.in.indexOf(p.id) < 0 || S.g.a[p.id] !== undefined) return undefined;
      var t = CG.clean(m.v, 40);
      if (t) S.g.a[p.id] = t;
      return undefined;
    },
    done: function (S) { return CG.allIn(S, S.sc.k === 'write' ? S.g.a : S.sc.votes); },
    ready: function (S, p) { return (S.sc.k === 'write' ? S.g.a : S.sc.votes)[p.id] !== undefined; },
    view: function (S, p) {
      var g = S.g, sc = S.sc;
      if (sc.k === 'write') {
        if (p.aud) return wait('You\u2019re in the audience', 'You get to vote in a moment.');
        if (g.a[p.id] !== undefined) return wait('Answer in', 'Hide your phone.');
        return { ui: 'text', q: g.qs[p.id === g.odd ? 1 : 0], max: 40, ph: 'Your honest answer', note: 'Don\u2019t read this out loud' };
      }
      if (sc.k === 'discuss') {
        if (sc.votes[p.id] !== undefined) return wait('Vote in', 'Keep arguing.');
        return {
          ui: 'pick', q: 'Who had a different question?',
          opts: sc.opts.map(function (o) { var q = CG.get(S, o.id); return { v: o.id, t: q ? q.name : '?', off: o.id === p.id, av: q ? q.av : 0 }; })
        };
      }
      return null;
    }
  });

  /* ---------------- Crumb Race: trivia where you bet your steps ---------------- */
  var RACE_LEN = 12, RACE_QS = 10;
  function raceBet(S, i) {
    var g = S.g;
    if (i === 0) { g.qs = CG.deal(S, 'trivia', RACE_QS); g.pos = {}; CG.players(S).forEach(function (p) { g.pos[p.id] = 0; }); }
    g.i = i; g.bets = {};
    CG.scene(S, 'bet', 12, { cat: g.qs[i].c, label: 'Question ' + (i + 1) + ' of ' + RACE_QS + '. How sure are you?' });
  }
  add('race', {
    name: 'Crumb Race', tag: 'Trivia, but you bet on yourself', min: 2, theme: 'race',
    how: ['You see the topic first. Bet a nibble (1), a bite (2) or a gobble (3).', 'Get it right and move forward that far. Quickest gets a bonus step.', 'Get it wrong and slide back. First to the biscuit tin wins.'],
    begin: function (S) { raceBet(S, 0); },
    next: function (S) {
      var g = S.g, k = S.sc.k;
      if (k === 'bet') {
        var c = g.qs[g.i], right = c.a[0];
        g.ans = {}; g.fast = null;
        var opts = CG.shuffle(c.a).map(function (t, i) { return { id: i, text: t, truth: t === right, by: [] }; });
        CG.scene(S, 'quiz', 16, { q: c.q, cat: c.c, opts: opts, votes: {} });
      } else if (k === 'quiz') {
        var sc = S.sc, from = Object.assign({}, g.pos);
        var ok = sc.opts.filter(function (o) { return o.truth; })[0].id;
        S.delta = {};
        CG.players(S).forEach(function (p) {
          var b = g.bets[p.id] || 1, v = sc.votes[p.id];
          var d = v === ok ? b + (g.fast === p.id ? 1 : 0) : -b;
          if (v === undefined && !p.on) d = 0;
          var to = Math.min(RACE_LEN, Math.max(0, (g.pos[p.id] || 0) + d));
          g.pos[p.id] = to;
          CG.add(S, p.id, to * 500 - p.score);
        });
        CG.scene(S, 'steps', 8, { q: sc.q, opts: sc.opts, votes: sc.votes, from: from, len: RACE_LEN, fast: g.fast });
      } else {
        var won = CG.players(S).some(function (p) { return g.pos[p.id] >= RACE_LEN; });
        if (won || g.i + 1 >= RACE_QS) CG.finish(S); else raceBet(S, g.i + 1);
      }
    },
    input: function (S, p, m) {
      var g = S.g;
      if (p.aud || m.k !== 'pick') return undefined;
      if (S.sc.k === 'bet') { if (!g.bets[p.id] && (m.v === 1 || m.v === 2 || m.v === 3)) g.bets[p.id] = m.v; }
      else if (S.sc.k === 'quiz') {
        CG.pickVote(S, p, m);
        var o = S.sc.opts.filter(function (x) { return x.id === S.sc.votes[p.id]; })[0];
        if (o && o.truth && !g.fast) g.fast = p.id;
      }
      return undefined;
    },
    done: function (S) { return CG.allIn(S, S.sc.k === 'bet' ? S.g.bets : S.sc.votes); },
    ready: function (S, p) { return (S.sc.k === 'bet' ? S.g.bets : S.sc.votes)[p.id] !== undefined; },
    view: function (S, p) {
      var sc = S.sc, g = S.g;
      if (p.aud) return wait('You\u2019re in the audience', 'Shout the wrong answers.');
      if (sc.k === 'bet') {
        if (g.bets[p.id]) return wait('Bet placed', '');
        return { ui: 'pick', q: 'Topic: ' + sc.cat, opts: [{ v: 1, t: 'Nibble: 1 step' }, { v: 2, t: 'Bite: 2 steps' }, { v: 3, t: 'Gobble: 3 steps' }] };
      }
      if (sc.k === 'quiz') {
        if (sc.votes[p.id] !== undefined) return wait('Locked in', '');
        return { ui: 'pick', q: sc.q, opts: sc.opts.map(function (o) { return { v: o.id, t: o.text }; }) };
      }
      if (sc.k === 'steps') {
        var d = g.pos[p.id] - (sc.from[p.id] || 0);
        return wait(d > 0 ? 'Forward ' + d + '!' : d < 0 ? 'Back ' + -d : 'Going nowhere', '');
      }
      return null;
    }
  });
})(typeof self !== 'undefined' ? self : this);
