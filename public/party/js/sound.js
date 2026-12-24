// Music, effects and the announcer. Everything is synthesised: no audio files.
(function (root) {
  'use strict';
  var CG = root.CG = root.CG || {};
  var ac = null, out = null, musicGain = null, song = null, step = 0, nextAt = 0, voice = null;
  var on = { sound: true, voice: true };
  CG.sound = { on: on };

  CG.sound.start = function () {
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC || ac) { if (ac && ac.resume) ac.resume(); return; }
    ac = new AC();
    out = ac.createGain(); out.gain.value = 0.55; out.connect(ac.destination);
    musicGain = ac.createGain(); musicGain.gain.value = 0.3; musicGain.connect(out);
    if (ac.resume) ac.resume();
    setInterval(schedule, 60);
  };

  function note(f, at, len, type, vol, dest, slideTo) {
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, at);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, at + len);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g); g.connect(dest);
    o.start(at); o.stop(at + len + 0.03);
  }
  var hz = function (n) { return 440 * Math.pow(2, (n - 69) / 12); };

  // Two little original loops: a strolling one for the lobby, a ticking one for thinking.
  var SONGS = {
    lobby: { bpm: 104, bass: [36, 0, 43, 0, 41, 0, 43, 40, 33, 0, 40, 0, 38, 0, 43, 47], top: [64, 0, 67, 72, 0, 69, 0, 67, 60, 0, 64, 69, 0, 65, 67, 0, 64, 0, 72, 71, 0, 69, 0, 64, 60, 62, 64, 0, 65, 0, 62, 0], type: 'triangle' },
    think: { bpm: 92, bass: [45, 0, 0, 45, 0, 0, 52, 0, 41, 0, 0, 41, 0, 0, 48, 0], top: [0, 0, 69, 0, 0, 72, 0, 0, 0, 0, 68, 0, 0, 72, 76, 0, 0, 0, 69, 0, 0, 74, 0, 0, 0, 71, 0, 0, 68, 0, 0, 0], type: 'square' }
  };
  function schedule() {
    if (!song || !on.sound || ac.state !== 'running') { nextAt = 0; return; }
    var s = SONGS[song], len = 30 / s.bpm;
    if (nextAt < ac.currentTime) nextAt = ac.currentTime + 0.05;
    while (nextAt < ac.currentTime + 0.2) {
      var swing = step % 2 ? len * 0.16 : 0;
      var b = s.bass[step % s.bass.length], t = s.top[step % s.top.length];
      if (b) note(hz(b), nextAt + swing, len * 1.5, 'triangle', 0.5, musicGain);
      if (t) note(hz(t), nextAt + swing, len * 0.9, s.type, s.type === 'square' ? 0.07 : 0.24, musicGain);
      if (step % 2) note(6200, nextAt + swing, 0.03, 'square', 0.025, musicGain);
      step++; nextAt += len;
    }
  }
  CG.sound.music = function (name) { if (song !== name) { song = name; step = 0; } };

  var FX = {
    pop: function (t) { note(300, t, 0.12, 'sine', 0.5, out, 720); },
    done: function (t) { note(hz(72), t, 0.1, 'triangle', 0.35, out); note(hz(79), t + 0.07, 0.16, 'triangle', 0.35, out); },
    tick: function (t) { note(1100, t, 0.05, 'square', 0.12, out); },
    whoosh: function (t) { note(180, t, 0.35, 'sawtooth', 0.1, out, 900); },
    drum: function (t) { for (var i = 0; i < 14; i++) note(110, t + i * 0.095, 0.09, 'triangle', 0.15 + i * 0.025, out, 65); },
    truth: function (t) { [60, 64, 67, 72, 76].forEach(function (n, i) { note(hz(n), t + i * 0.07, 0.6, 'triangle', 0.3, out); }); },
    lie: function (t) { [62, 61, 60, 55].forEach(function (n, i) { note(hz(n), t + i * 0.16, 0.24, 'sawtooth', 0.12, out); }); },
    win: function (t) { [60, 60, 60, 64, 67, 64, 67, 72].forEach(function (n, i) { note(hz(n), t + [0, 0.13, 0.26, 0.39, 0.6, 0.78, 0.9, 1.1][i], i === 7 ? 1.2 : 0.2, 'square', 0.14, out); note(hz(n - 12), t + [0, 0.13, 0.26, 0.39, 0.6, 0.78, 0.9, 1.1][i], 0.3, 'triangle', 0.3, out); }); }
  };
  CG.sound.fx = function (name, delay) { if (ac && on.sound && ac.state === 'running') FX[name](ac.currentTime + (delay || 0) + 0.01); };

  CG.sound.canSpeak = !!(root.speechSynthesis && root.SpeechSynthesisUtterance);
  CG.sound.say = function (text) {
    if (!CG.sound.canSpeak || !on.voice || !text) return;
    try {
      var synth = root.speechSynthesis;
      synth.cancel();
      if (!voice) {
        var vs = synth.getVoices().filter(function (v) { return /^en/i.test(v.lang); });
        voice = vs.filter(function (v) { return /en.GB/i.test(v.lang); })[0] || vs[0] || null;
      }
      var u = new root.SpeechSynthesisUtterance(text.replace(/_+/g, 'blank'));
      if (voice) u.voice = voice;
      u.lang = voice ? voice.lang : 'en-GB'; u.rate = 1.02; u.pitch = 0.75;
      synth.speak(u);
    } catch (e) { /* no voice on this TV: the words are on screen anyway */ }
  };
  CG.sound.toggle = function (k) {
    on[k] = !on[k];
    if (k === 'voice' && !on.voice && CG.sound.canSpeak) root.speechSynthesis.cancel();
    return on[k];
  };
})(self);
