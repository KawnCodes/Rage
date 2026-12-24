// Settee Yetis engine: the rules, with no screen and no network.
// The TV runs it. State is plain JSON so a refreshed TV can carry on.
// Runs in smart TV browsers back to 2018 (Chromium 53): keep the syntax ES2015.
(function (root) {
  'use strict';
  var CG = root.CG = root.CG || {};
  CG.games = {};
  CG.order = [];
  CG.random = Math.random;
  CG.MAX_PLAYERS = 10;

  var TIMED = { write: 1, draw: 1, vote: 1, discuss: 1, bet: 1, quiz: 1 };

  CG.shuffle = function (a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(CG.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  };

  CG.clean = function (s, max) {
    if (typeof s !== 'string') return '';
    return s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, ' ')
      .replace(/\s+/g, ' ').trim().slice(0, max).trim();
  };

  // For "is that the same answer?": case, punctuation and a leading a/an/the don't count.
  CG.norm = function (s) {
    return String(s).toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/^(a|an|the|some|its|their) +/, '').replace(/ +/g, ' ').trim();
  };

  CG.newState = function (code, used) {
    return {
      v: 1, code: code, now: 0, seq: 0, phase: 'lobby', players: [], vip: null, game: null, g: null,
      sc: { k: 'lobby', n: 0, end: 0, dur: 0 }, paused: 0, delta: {}, opts: { slow: false }, used: used || {}
    };
  };

  CG.get = function (S, id) {
    for (var i = 0; i < S.players.length; i++) if (S.players[i].id === id) return S.players[i];
    return null;
  };
  CG.players = function (S) { return S.players.filter(function (p) { return !p.aud; }); };
  CG.online = function (S) { return S.players.filter(function (p) { return !p.aud && p.on; }); };
  CG.ranked = function (S) {
    return CG.players(S).sort(function (a, b) { return b.score - a.score; });
  };

  // Deal n unused cards from a deck, starting the deck over once it runs out.
  CG.deal = function (S, name, n) {
    var deck = CG.decks[name];
    var used = S.used[name] || [];
    var out = [];
    while (out.length < n) {
      var free = [];
      for (var i = 0; i < deck.length; i++) if (used.indexOf(i) < 0) free.push(i);
      if (!free.length) { used = []; continue; }
      var pick = free[Math.floor(CG.random() * free.length)];
      used.push(pick);
      out.push(deck[pick]);
    }
    S.used[name] = used;
    return out;
  };

  CG.scene = function (S, k, secs, data) {
    if (S.opts.slow && TIMED[k]) secs = secs * 1.75;
    if (TIMED[k] || k === 'intro') S.delta = {};
    S.sc = Object.assign({ k: k, n: ++S.seq, end: secs ? S.now + secs * 1000 : 0, dur: secs * 1000 }, data || {});
  };

  CG.add = function (S, id, pts) {
    var p = CG.get(S, id);
    if (!p || p.aud) return;
    p.score = Math.max(0, p.score + pts);
    S.delta[id] = (S.delta[id] || 0) + pts;
  };

  CG.isVip = function (S, p) { return S.vip === p.id; };

  function fixVip(S) {
    var v = S.vip && CG.get(S, S.vip);
    // A locked phone drops off for a moment, so give the leader 20 seconds to come back.
    if (v && !v.aud && (v.on || S.now - v.off < 20000)) return;
    var next = CG.online(S)[0];
    if (next) S.vip = next.id;
  }

  CG.join = function (S, id, name, av) {
    var p = CG.get(S, id);
    name = CG.clean(name, 12) || 'Yeti';
    if (!p) {
      if (S.players.length >= 60) return null;
      p = { id: id, name: '', av: 0, score: 0, on: true, off: 0, aud: S.phase !== 'lobby' || CG.players(S).length >= CG.MAX_PLAYERS };
      S.players.push(p);
    } else if (S.phase !== 'lobby') { p.on = true; return p; }
    p.on = true;
    var base = name, n = 2;
    var clash = function (q) { return q !== p && q.name.toLowerCase() === name.toLowerCase(); };
    while (S.players.some(clash)) { name = base.slice(0, 10) + ' ' + n; n++; }
    p.name = name;
    av = Math.floor(Number(av)) || 0;
    av = ((av % CG.MAX_PLAYERS) + CG.MAX_PLAYERS) % CG.MAX_PLAYERS;
    if (!p.aud) {
      for (var i = 0; i < CG.MAX_PLAYERS; i++) {
        var taken = CG.players(S).some(function (q) { return q !== p && q.av === av; });
        if (!taken) break;
        av = (av + 1) % CG.MAX_PLAYERS;
      }
    }
    p.av = av;
    fixVip(S);
    return p;
  };

  CG.connect = function (S, id, on) {
    var p = CG.get(S, id);
    if (!p) return;
    p.on = on;
    if (!on) p.off = S.now;
    fixVip(S);
    if (!on) check(S);
  };

  CG.toLobby = function (S) {
    S.phase = 'lobby'; S.game = null; S.g = null; S.paused = 0;
    S.players = S.players.filter(function (p) { return p.on; });
    S.players.forEach(function (p) {
      p.score = 0;
      if (p.aud && CG.players(S).length < CG.MAX_PLAYERS) {
        p.aud = false;
        CG.join(S, p.id, p.name, p.av);
      }
    });
    CG.scene(S, 'lobby', 0);
    fixVip(S);
  };

  CG.startGame = function (S, id) {
    var game = CG.games[id];
    if (!game || CG.online(S).length < game.min) return false;
    if (S.phase !== 'lobby') CG.toLobby(S);
    S.players = S.players.filter(function (p) { return p.on; });
    S.players.forEach(function (p) { p.score = 0; });
    S.phase = 'game'; S.game = id; S.g = {};
    CG.scene(S, 'intro', 16);
    return true;
  };

  CG.finish = function (S) { S.phase = 'over'; CG.scene(S, 'final', 0); };

  function advance(S) {
    if (S.phase !== 'game') return;
    var game = CG.games[S.game];
    if (S.sc.k === 'intro') game.begin(S); else game.next(S);
  }

  // Everybody who is still here has answered: don't make them sit through the clock.
  function check(S) {
    if (S.phase !== 'game' || S.paused || !TIMED[S.sc.k]) return;
    if (!CG.online(S).length) return;
    if (CG.games[S.game].done(S)) S.sc.end = Math.min(S.sc.end, S.now + 700);
  }

  CG.tick = function (S, now) {
    S.now = now;
    fixVip(S);
    if (S.paused || !S.sc.end || now < S.sc.end) return false;
    advance(S);
    return true;
  };

  // A message from a phone. Returns a string to show that player, or nothing.
  CG.input = function (S, id, m) {
    if (!m || typeof m !== 'object') return undefined;
    if (m.k === 'join') { CG.join(S, id, m.name, m.av); return undefined; }
    var p = CG.get(S, id);
    if (!p) return undefined;
    if (m.k === 'vip') {
      if (!CG.isVip(S, p)) return undefined;
      if (m.a === 'start' && S.phase !== 'game') CG.startGame(S, m.v);
      else if (m.a === 'skip' && S.phase === 'game' && !S.paused) advance(S);
      else if (m.a === 'lobby') CG.toLobby(S);
      else if (m.a === 'slow') S.opts.slow = !S.opts.slow;
      else if (m.a === 'pause' && S.phase === 'game') {
        if (S.paused) { S.sc.end = S.now + S.paused; S.paused = 0; }
        else if (S.sc.end) S.paused = Math.max(1000, S.sc.end - S.now);
      } else if (m.a === 'kick' && S.phase === 'lobby' && m.v !== p.id) {
        S.players = S.players.filter(function (q) { return q.id !== m.v; });
      }
      return undefined;
    }
    // n names the scene the phone was looking at, so a late tap can't land in the next one.
    if (S.phase !== 'game' || S.paused || m.n !== S.sc.n) return undefined;
    var err = CG.games[S.game].input(S, p, m);
    check(S);
    return err;
  };

  // What one phone should show. Just a few kinds of screen, so the phone stays simple.
  CG.view = function (S, id) {
    var p = CG.get(S, id);
    if (!p) return { ui: 'join', taken: CG.players(S).map(function (q) { return q.av; }) };
    var vip = CG.isVip(S, p);
    var v;
    if (S.phase === 'lobby') {
      v = {
        ui: 'lobby', slow: S.opts.slow, leader: S.vip && CG.get(S, S.vip) ? CG.get(S, S.vip).name : '',
        people: S.players.map(function (q) { return { id: q.id, name: q.name, av: q.av, aud: q.aud }; }),
        games: vip ? CG.order.map(function (g) {
          var game = CG.games[g];
          return { id: g, name: game.name, tag: game.tag, min: game.min, ok: CG.online(S).length >= game.min };
        }) : []
      };
    } else if (S.phase === 'over') {
      var rank = CG.players(S).filter(function (q) { return q.score > p.score; }).length;
      v = { ui: 'over', rank: rank + 1, of: CG.players(S).length, same: S.game };
    } else if (S.sc.k === 'intro') {
      v = { ui: 'wait', msg: CG.games[S.game].name, sub: vip ? 'Everyone knows how to play? Skip ahead.' : 'Look at the TV for the rules.', skip: vip };
    } else {
      v = CG.games[S.game].view(S, p) || { ui: 'wait', msg: 'Look at the TV' };
      if (v.ui === 'wait' && v.sub === undefined) {
        var d = S.delta[p.id];
        v.sub = d ? (d > 0 ? '+' : '') + d + ' points' : '';
      }
    }
    v.n = S.sc.n;
    v.theme = S.game || '';
    v.me = { name: p.name, av: p.av, score: p.score, vip: vip, aud: p.aud };
    v.ctl = vip && S.phase === 'game';
    v.paused = !!S.paused;
    v.dur = TIMED[S.sc.k] ? S.sc.dur : 0;
    v.end = v.dur ? S.sc.end : 0;
    return v;
  };

  /* ---- shared by the games ---- */

  // The audience votes together as one extra player, however many of them there are.
  CG.tally = function (S, votes) {
    var out = {}, crowd = 0;
    Object.keys(votes).forEach(function (id) { var p = CG.get(S, id); if (p && p.aud) crowd++; });
    Object.keys(votes).forEach(function (id) {
      var p = CG.get(S, id);
      if (!p) return;
      out[votes[id]] = (out[votes[id]] || 0) + (p.aud ? 1 / crowd : 1);
    });
    return out;
  };

  CG.allIn = function (S, map, skip) {
    return CG.online(S).every(function (p) { return map[p.id] !== undefined || (skip && skip(p)); });
  };

  CG.pickVote = function (S, p, m) {
    var sc = S.sc;
    if (m.k !== 'pick' || sc.votes[p.id] !== undefined) return;
    var o = sc.opts.filter(function (x) { return x.id === m.v; })[0];
    if (!o || o.by.indexOf(p.id) >= 0) return;
    sc.votes[p.id] = o.id;
  };
})(typeof self !== 'undefined' ? self : this);
