// Where the relay lives. See relay/ and the README for how to run your own.
(function (root) {
  'use strict';
  var CG = root.CG = root.CG || {};
  var local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  CG.relay = local ? 'http://localhost:8787' : 'https://settee-yetis.julian-fea.workers.dev';
})(self);
