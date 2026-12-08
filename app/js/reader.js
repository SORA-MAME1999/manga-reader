// Reader: single / spread view, tap & swipe paging, menu, auto-save position.
import { getBook, getPage, updateBook, getSetting, setSetting } from './db.js';

const $ = (id) => document.getElementById(id);
const PRELOAD = 2; // views kept ready on each side

let book = null;
let spread = false;
let views = [];      // [[pageIndex, ...], ...]
let viewIndex = 0;
let urls = new Map(); // pageIndex -> objectURL
let menuOpen = false;
let onClose = () => {};
let renderToken = 0;

export function initReader(close) {
  onClose = close;
  const reader = $('reader');
  let sx = 0, sy = 0, active = false;

  reader.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.bar')) return;
    active = true; sx = e.clientX; sy = e.clientY;
  });
  reader.addEventListener('pointerup', (e) => {
    if (!active) return;
    active = false;
    const dx = e.clientX - sx;
    const dy = e.clientY - sy;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      // swipe: in rtl, dragging toward the right goes forward
      const forward = book.direction === 'rtl' ? dx > 0 : dx < 0;
      if (menuOpen) setMenu(false);
      go(forward ? 1 : -1);
      return;
    }
    if (Math.abs(dx) > 15 || Math.abs(dy) > 15) return;
    if (menuOpen) { setMenu(false); return; }
    const w = window.innerWidth;
    if (e.clientX < w * 0.3) go(book.direction === 'rtl' ? 1 : -1);
    else if (e.clientX > w * 0.7) go(book.direction === 'rtl' ? -1 : 1);
    else setMenu(true);
  });
  reader.addEventListener('pointercancel', () => { active = false; });

  $('back').addEventListener('click', close_);
  $('slider').addEventListener('input', (e) => { showView(Number(e.target.value)); });
  $('toggle-spread').addEventListener('click', async () => {
    spread = !spread;
    await setSetting('spread', spread);
    const page = views[viewIndex][0];
    buildViews();
    showView(findView(page));
  });
  $('toggle-dir').addEventListener('click', async () => {
    book.direction = book.direction === 'rtl' ? 'ltr' : 'rtl';
    await updateBook(book.id, { direction: book.direction });
    applyDirection();
    renderMenu();
  });

  document.addEventListener('keydown', (e) => {
    if ($('reader').hidden || !book) return;
    if (e.key === 'ArrowLeft') go(book.direction === 'rtl' ? 1 : -1);
    else if (e.key === 'ArrowRight') go(book.direction === 'rtl' ? -1 : 1);
    else if (e.key === 'Escape') close_();
  });
}

export async function openReader(bookId) {
  book = await getBook(bookId);
  if (!book) return;
  spread = await getSetting('spread', false);
  $('reader-title').textContent = book.title;
  buildViews();
  applyDirection();
  setMenu(false);
  $('reader').hidden = false;
  await showView(findView(book.lastPage || 0));
}

function close_() {
  $('reader').hidden = true;
  $('stage').textContent = '';
  for (const u of urls.values()) URL.revokeObjectURL(u);
  urls.clear();
  book = null;
  onClose();
}

// Spread: cover alone, then pairs [1,2], [3,4], ...
function buildViews() {
  views = [];
  const n = book.pageCount;
  if (!spread) {
    for (let i = 0; i < n; i++) views.push([i]);
  } else {
    views.push([0]);
    for (let i = 1; i < n; i += 2) views.push(i + 1 < n ? [i, i + 1] : [i]);
  }
  $('slider').max = String(views.length - 1);
}

function findView(page) {
  const i = views.findIndex((v) => v.includes(page));
  return i < 0 ? 0 : i;
}

function applyDirection() {
  const rtl = book.direction === 'rtl';
  $('stage').classList.toggle('rtl', rtl);
  $('slider').classList.toggle('rtl', rtl);
}

function go(delta) {
  const next = viewIndex + delta;
  if (next < 0 || next >= views.length) return;
  showView(next);
}

async function urlFor(page) {
  if (urls.has(page)) return urls.get(page);
  const blob = await getPage(book.id, page);
  if (!blob) return '';
  const u = URL.createObjectURL(blob);
  urls.set(page, u);
  return u;
}

async function showView(i) {
  const token = ++renderToken;
  viewIndex = Math.max(0, Math.min(i, views.length - 1));
  const pages = views[viewIndex];
  const srcs = await Promise.all(pages.map(urlFor));
  if (token !== renderToken || !book) return;

  const stage = $('stage');
  stage.classList.toggle('spread', pages.length > 1);
  stage.textContent = '';
  for (const src of srcs) {
    const img = document.createElement('img');
    img.src = src;
    img.alt = '';
    img.draggable = false;
    stage.appendChild(img);
  }
  renderMenu();

  const lastPage = pages[0];
  const progress = pages[pages.length - 1] + 1;
  book.lastPage = lastPage;
  book.progress = progress;
  updateBook(book.id, { lastPage, progress, lastReadAt: Date.now() });

  preload();
}

function preload() {
  const keep = new Set();
  for (let v = viewIndex - PRELOAD; v <= viewIndex + PRELOAD; v++) {
    if (views[v]) views[v].forEach((p) => keep.add(p));
  }
  for (const [p, u] of urls) {
    if (!keep.has(p)) { URL.revokeObjectURL(u); urls.delete(p); }
  }
  for (const p of keep) {
    urlFor(p).then((u) => { if (u) { const im = new Image(); im.src = u; } });
  }
}

function setMenu(open) {
  menuOpen = open;
  $('reader-top').hidden = !open;
  $('reader-bottom').hidden = !open;
  if (open) renderMenu();
}

function renderMenu() {
  if (!book) return;
  const pages = views[viewIndex];
  $('slider').value = String(viewIndex);
  const label = pages.length > 1 ? `${pages[0] + 1}-${pages[1] + 1}` : `${pages[0] + 1}`;
  $('page-label').textContent = `${label} / ${book.pageCount}`;
  $('toggle-spread').textContent = spread ? '表示:見開き' : '表示:1ページ';
  $('toggle-dir').textContent = book.direction === 'rtl' ? 'めくり:右→左' : 'めくり:左→右';
}
