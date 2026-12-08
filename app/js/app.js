import { initShelf, renderShelf } from './shelf.js';
import { initReader, openReader } from './reader.js';
import { initLock } from './lock.js';
import { initSettings } from './settings.js';

const shelf = document.getElementById('shelf');

// Black cover for the app switcher: shown as soon as the app starts to leave the screen.
// 'blur' fires earliest; visibilitychange / pagehide are fallbacks.
const privacy = document.getElementById('privacy');
const cover = () => { privacy.hidden = false; };
const uncover = () => { privacy.hidden = true; };
window.addEventListener('blur', cover);
window.addEventListener('pagehide', cover);
window.addEventListener('focus', uncover);
window.addEventListener('pageshow', uncover);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') cover();
  else if (document.hasFocus()) uncover();
});
// tapping the cover removes it (in case focus came back without a focus event)
privacy.addEventListener('pointerdown', uncover);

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
