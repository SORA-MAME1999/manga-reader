import { initShelf, renderShelf } from './shelf.js';
import { initReader, openReader } from './reader.js';

const shelf = document.getElementById('shelf');

initShelf(async (id) => {
  shelf.hidden = true;
  await openReader(id);
});

initReader(() => {
  shelf.hidden = false;
  renderShelf();
});

renderShelf();

if ('serviceWorker' in navigator) {
  // when an updated version takes over, reload once so the new files are used
  if (navigator.serviceWorker.controller) {
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!reloaded) { reloaded = true; location.reload(); }
    });
  }
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
