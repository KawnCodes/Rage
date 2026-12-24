import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const dir = new URL('../public/party/', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, dir), 'utf8');

function load(seed = 1) {
  const ctx = vm.createContext({});
  for (const f of ['engine', 'content', 'games']) vm.runInContext(read(`js/${f}.js`), ctx, { filename: f });
  let s = seed;
  ctx.CG.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  return ctx.CG;
}
const msg = (o) => JSON.parse(JSON.stringify(o));

// Answers whatever a phone is showing, the way a player would.
function act(CG, S, id, rnd, i) {
  const v = CG.view(S, id);
  const send = (m) => CG.input(S, id, msg({ ...m, n: v.n }));
  if (v.ui === 'text') return send(v.auto && rnd() < 0.3 ? { k: 'auto' } : { k: 'text', v: `answer ${id} ${i}`, q: v.q });
  if (v.ui === 'draw') return send({ k: 'draw', v: [{ c: 1, w: 1, p: [1, 2, 30, 40] }] });
  if (v.ui === 'pick') {
    const ok = v.opts.filter((o) => !o.off);
    if (ok.length) return send({ k: 'pick', v: ok[Math.floor(rnd() * ok.length)].v });
  }
  return undefined;
}

function play(CG, game, n, { audience = 0, flaky = 0, lazy = 0 } = {}) {
  let S = CG.newState('TEST');
  let now = 1000;
  CG.tick(S, now);
  for (let i = 0; i < n; i++) CG.join(S, `p${i}`, `Bot${i}`, i);
  assert.ok(CG.startGame(S, game));
  for (let i = 0; i < audience; i++) CG.join(S, `a${i}`, `Aud${i}`, 0);
  const seen = new Set();
  for (let step = 0; step < 20000 && S.phase !== 'over'; step++) {
    now += 500;
    CG.tick(S, now);
    seen.add(S.sc.k);
    if (step % 40 === 0) S = msg(S); // the TV was refreshed
    for (const p of [...S.players]) {
      if (flaky && CG.random() < flaky) CG.connect(S, p.id, !p.on);
      if (p.on && CG.random() > lazy) act(CG, S, p.id, CG.random, step);
      const v = CG.view(S, p.id);
      assert.ok(v.ui, 'every phone always has a screen');
      assert.doesNotMatch(JSON.stringify(v), /"truth"|"decoy"/, 'phones are never sent the answer');
    }
  }
  assert.equal(S.phase, 'over', `${game} with ${n} finishes`);
  for (const p of S.players) assert.ok(Number.isFinite(p.score) && p.score >= 0, `score ${p.score}`);
  return { S, seen, secs: now / 1000 };
}

test('every party game finishes at every player count', () => {
  const CG = load(7);
  for (const g of CG.order) {
    for (let n = CG.games[g].min; n <= 10; n++) play(CG, g, n);
  }
});

test('party games survive audiences, dropped phones and players who never answer', () => {
  for (let seed = 1; seed < 12; seed++) {
    const CG = load(seed * 97);
    for (const g of CG.order) {
      play(CG, g, 4, { audience: 5 });
      play(CG, g, 5, { flaky: 0.05 });
      play(CG, g, 3, { lazy: 1 });
    }
  }
});

test('someone scores in every party game', () => {
  const CG = load(5);
  for (const g of CG.order) assert.ok(play(CG, g, 6).S.players.some((p) => p.score > 0), g);
});

test('players can\u2019t vote for themselves, vote twice, or answer a scene that has gone', () => {
  const CG = load(3);
  const S = CG.newState('TEST');
  CG.tick(S, 1000);
  for (const i of [0, 1, 2]) CG.join(S, `p${i}`, `B${i}`, i);
  CG.startGame(S, 'legit');
  CG.input(S, 'p0', { k: 'vip', a: 'skip' });
  const f = S.g.facts[0];
  assert.match(CG.input(S, 'p0', { k: 'text', v: ` The ${f.a}! `, n: S.sc.n }), /real answer/);
  for (const i of [0, 1, 2]) CG.input(S, `p${i}`, { k: 'text', v: `lie ${i}`, n: S.sc.n });
  CG.tick(S, 3000);
  assert.equal(S.sc.k, 'vote');
  const own = S.sc.opts.find((o) => o.by.includes('p0'));
  const [other, another] = S.sc.opts.filter((o) => o !== own);
  CG.input(S, 'p0', { k: 'pick', v: own.id, n: S.sc.n });
  assert.equal(S.sc.votes.p0, undefined);
  CG.input(S, 'p0', { k: 'pick', v: other.id, n: S.sc.n - 1 });
  assert.equal(S.sc.votes.p0, undefined);
  CG.input(S, 'p0', { k: 'pick', v: other.id, n: S.sc.n });
  CG.input(S, 'p0', { k: 'pick', v: another.id, n: S.sc.n });
  assert.equal(S.sc.votes.p0, other.id);
});

test('only the leader controls the game, and the lead passes on if they vanish', () => {
  const CG = load();
  const S = CG.newState('TEST');
  CG.tick(S, 1000);
  for (const i of [0, 1, 2]) CG.join(S, `p${i}`, 'Sam', 0);
  assert.equal(new Set(S.players.map((p) => p.name)).size, 3, 'names are unique');
  assert.equal(new Set(S.players.map((p) => p.av)).size, 3, 'yetis are unique');
  CG.input(S, 'p1', { k: 'vip', a: 'start', v: 'race' });
  assert.equal(S.phase, 'lobby');
  CG.input(S, 'p0', { k: 'vip', a: 'start', v: 'race' });
  assert.equal(S.phase, 'game');
  CG.connect(S, 'p0', false);
  CG.tick(S, 5000);
  assert.equal(S.vip, 'p0');
  CG.tick(S, 30000);
  assert.equal(S.vip, 'p1');
});

test('junk from a phone never breaks the game', () => {
  const CG = load();
  for (const g of CG.order) {
    const S = CG.newState('TEST');
    CG.tick(S, 1000);
    for (const i of [0, 1, 2]) CG.join(S, `p${i}`, null, 'x');
    CG.startGame(S, g);
    for (let t = 0; t < 40; t++) {
      for (const v of [null, 5, 'x', [], {}, [[]], [{ p: [1] }], { k: 'text', v: {} }, '__proto__', -1]) {
        for (const k of ['text', 'pick', 'draw', 'auto', 'vip', 'join', 'constructor']) CG.input(S, 'p1', { k, v, n: S.sc.n });
        CG.input(S, 'p1', v);
      }
      CG.tick(S, 1000 + t * 100000);
      CG.view(S, 'p1');
    }
  }
});

test('every card is usable', () => {
  const { decks } = load();
  for (const f of decks.facts) {
    assert.equal(f.q.split('____').length, 2, f.q);
    assert.ok(f.d.length >= 3 && !f.d.includes(f.a), f.q);
  }
  for (const q of decks.trivia) assert.equal(new Set(q.a).size, 4, q.q);
  for (const p of decks.odd) assert.equal(p.length, 2);
  for (const d of decks.doodles) assert.ok(d.length <= 40, d);
  for (const [name, deck] of Object.entries(decks)) {
    const keys = deck.map((c) => c.q || String(c));
    assert.equal(new Set(keys).size, keys.length, `${name} has no duplicates`);
  }
});

test('party scripts avoid syntax that 2018 smart TVs can\u2019t read', () => {
  for (const f of fs.readdirSync(new URL('js/', dir))) {
    if (f === 'qr.js' || f === 'main.js') continue; // checked by hand; never runs on a TV
    const src = read(`js/${f}`).replace(/\/\/.*$/gm, '').replace(/'(\\.|[^'\\\n])*'/g, "''");
    assert.doesNotMatch(src, /\?\.[a-z([]|\?\?|\.\.\.|\basync\b|\bawait\b|\*\*|Object\.(entries|values|fromEntries)|\.flat(Map)?\(|padStart|replaceAll/i, f);
  }
});
