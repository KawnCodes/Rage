// Not part of the game. Devices that saved RAGE for offline play before Settee
// Yetis existed have an old service worker that answers /party/ with RAGE's own
// page. That page loads "js/main.js", which from here is this file: it fetches
// the current service worker (which leaves /party/ alone) and reloads.
const tries = Number(sessionStorage.getItem('sy-rescue')) || 0;
if ('serviceWorker' in navigator && tries < 2) {
  sessionStorage.setItem('sy-rescue', String(tries + 1));
  const again = () => location.reload();
  navigator.serviceWorker.getRegistration().then(async (reg) => {
    if (!reg) return again();
    navigator.serviceWorker.addEventListener('controllerchange', again);
    await reg.update().catch(() => {});
    // Nothing new after a while: drop the old worker. RAGE sets it up again when next opened.
    return setTimeout(() => reg.unregister().then(again), 6000);
  });
}
