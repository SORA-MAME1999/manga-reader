import { initShelf, renderShelf } from './shelf.js';
import { initReader, openReader } from './reader.js';
import { initLock } from './lock.js';
import { initSettings } from './settings.js';

const shelf = document.getElementById('shelf');

if ('serviceWorker' in navigator) {
  // when an updated version takes over, reload once so the new files are used
  if (navigator.serviceWorker.controller) {
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!reloaded) { reloaded = true; location.reload(); }
    });
  }
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
    // a home-screen app is often resumed rather than reopened: check for updates on resume too
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch(() => {});
}

initShelf(async (id) => {
  shelf.hidden = true;
  await openReader(id);
});

initReader(() => {
  shelf.hidden = false;
  renderShelf();
});

initSettings();

// the shelf is drawn only after unlocking, so covers never show behind the lock screen
await initLock();
renderShelf();
