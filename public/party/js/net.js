// A WebSocket that reconnects by itself. Used by the TV and the phones.
(function (root) {
  'use strict';
  var CG = root.CG = root.CG || {};
  // query: what to add after /ws/CODE. on(msg) gets messages; state(s, code) gets
  // 'open', 'lost' (trying again) or 'dead' (don't bother: the room has gone).
  CG.connectRoom = function (code, query, on, state) {
    var url = CG.relay.replace(/^http/, 'ws') + '/ws/' + code + '?' + query;
    var ws = null, tries = 0, over = false, heard = 0, timer = null, beat = null;

    function open() {
      clearTimeout(timer);
      if (over) return;
      var me = ws = new WebSocket(url);
      heard = Date.now();
      me.onopen = function () { if (me === ws) state('open'); };
      me.onmessage = function (e) {
        if (me !== ws) return;
        heard = Date.now(); tries = 0;
        if (e.data === 'pong') return;
        var m;
        try { m = JSON.parse(e.data); } catch (err) { return; }
        on(m);
      };
      me.onclose = function (e) {
        if (me !== ws || over) return;
        if (e.code >= 4000 && e.code <= 4005) { stop(); state('dead', e.code); return; }
        again();
      };
    }
    function again() {
      state('lost');
      tries++;
      clearTimeout(timer);
      timer = setTimeout(open, Math.min(8000, 400 * Math.pow(1.7, tries)));
    }
    function drop() { var old = ws; ws = null; if (old) { try { old.close(); } catch (e) { /* already gone */ } } }
    function stop() { over = true; clearTimeout(timer); clearInterval(beat); document.removeEventListener('visibilitychange', wake); drop(); }
    function wake() {
      if (document.visibilityState !== 'visible' || over) return;
      if (!ws || ws.readyState > 1) { tries = 0; open(); } else if (ws.readyState === 1) ws.send('ping');
    }
    beat = setInterval(function () {
      if (!ws) return;
      if (Date.now() - heard > 26000) { drop(); again(); return; }
      if (ws.readyState === 1) ws.send('ping');
    }, 10000);
    document.addEventListener('visibilitychange', wake);
    open();
    return {
      send: function (o) { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(o)); return true; } return false; },
      stop: stop
    };
  };
})(self);
