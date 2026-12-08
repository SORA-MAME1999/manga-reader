// Shelf: cover grid, progress, import, long-press menu.
import { getAllBooks, updateBook, deleteBook, getPage } from './db.js';
import { importZip, makeThumbnail } from './import.js';

const $ = (id) => document.getElementById(id);
// shown on the shelf so we can tell which version the iPad is actually running; keep equal to sw.js VERSION
const APP_VERSION = 'v7';
let onOpen = () => {};
let menuBook = null;
let editing = false;
let selected = new Set();
let shownIds = [];

export function initShelf(openBook) {
  onOpen = openBook;
  $('edit-toggle').addEventListener('click', () => setEditing(!editing));
  $('select-all').addEventListener('click', () => {
    selected = selected.size === shownIds.length ? new Set() : new Set(shownIds);
    syncSelection();
  });
  $('delete-selected').addEventListener('click', async () => {
    const n = selected.size;
    if (n === 0) return;
    if (!confirm(`選択した ${n} 冊を削除します。元に戻せません。`)) return;
    for (const id of selected) await deleteBook(id);
    setEditing(false);
  });
  $('file-input').addEventListener('change', onFiles);
  $('menu-cancel').addEventListener('click', () => $('book-menu').close());
  $('menu-dir').addEventListener('click', async () => {
    const next = menuBook.direction === 'rtl' ? 'ltr' : 'rtl';
    await updateBook(menuBook.id, { direction: next });
    $('book-menu').close();
    renderShelf();
  });
  $('menu-delete').addEventListener('click', async () => {
    if (!confirm(`「${menuBook.title}」を削除します。元に戻せません。`)) return;
    await deleteBook(menuBook.id);
    $('book-menu').close();
    renderShelf();
  });
}

function setEditing(on) {
  editing = on;
  selected = new Set();
  $('shelf').classList.toggle('editing', on);
  $('edit-toggle').textContent = on ? '完了' : '編集';
  $('edit-toggle').classList.toggle('primary', on);
  $('import-btn').hidden = on;
  $('edit-bar').hidden = !on;
  renderShelf();
}

function syncSelection() {
  for (const li of $('books').children) {
    li.classList.toggle('selected', selected.has(li.dataset.id));
  }
  const n = selected.size;
  $('edit-count').textContent = n ? `${n} 冊を選択中` : '削除する本をタップして選んでください';
  $('delete-selected').disabled = n === 0;
  $('delete-selected').textContent = n ? `削除(${n})` : '削除';
  $('select-all').textContent = n && n === shownIds.length ? '選択を解除' : 'すべて選択';
}

async function onFiles(ev) {
  const files = [...ev.target.files];
  ev.target.value = '';
  if (files.length === 0) return;
  requestPersist();

  const status = $('import-status');
  status.hidden = false;
  status.classList.remove('error');
  const errors = [];
  for (let f = 0; f < files.length; f++) {
    const file = files[f];
    const head = files.length > 1 ? `(${f + 1}/${files.length}) ` : '';
    status.textContent = `${head}${file.name} を読み込み中…`;
    try {
      await importZip(file, (done, total) => {
        status.textContent = `${head}${file.name}\n${done} / ${total} ページ`;
      });
    } catch (err) {
      errors.push(`${file.name}:${err.message || err}`);
    }
    await renderShelf();
  }
  if (errors.length) {
    status.classList.add('error');
    status.textContent = `取り込めなかったファイルがあります\n${errors.join('\n')}`;
  } else {
    status.hidden = true;
  }
}

async function requestPersist() {
  try {
    if (navigator.storage && navigator.storage.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch { /* ignore */ }
}

function formatBytes(n) {
  if (n >= 1e9) return (n / 1e9).toFixed(1) + ' GB';
  if (n >= 1e6) return Math.round(n / 1e6) + ' MB';
  return Math.round(n / 1e3) + ' KB';
}

async function renderStorage() {
  try {
    const { usage } = await navigator.storage.estimate();
    $('storage').textContent = `使用中 ${formatBytes(usage || 0)} · ${APP_VERSION}`;
  } catch {
    $('storage').textContent = APP_VERSION;
  }
}

// Covers are data URL strings. Older versions stored a Blob; convert (or rebuild from page 1) once.
async function ensureCover(book) {
  if (typeof book.cover === 'string') return book.cover;
  let url = null;
  try { if (book.cover) url = await makeThumbnail(new Blob([await book.cover.arrayBuffer()], { type: book.cover.type })); } catch { /* broken */ }
  if (!url) {
    try { const p = await getPage(book.id, 0); if (p) url = await makeThumbnail(p); } catch { /* broken */ }
  }
  if (url) { book.cover = url; updateBook(book.id, { cover: url }); }
  return url;
}

let renderToken = 0;

export async function renderShelf() {
  const token = ++renderToken;
  const books = (await getAllBooks()).sort(
    (a, b) => (b.lastReadAt || b.addedAt) - (a.lastReadAt || a.addedAt),
  );
  const covers = await Promise.all(books.map(ensureCover));
  if (token !== renderToken) return; // a newer render started meanwhile
  const list = $('books');
  list.textContent = '';
  $('empty').hidden = books.length > 0;
  shownIds = books.map((b) => b.id);
  $('edit-toggle').hidden = books.length === 0 && !editing;

  for (const [n, book] of books.entries()) {
    const li = document.createElement('li');
    li.className = 'book';
    li.dataset.id = book.id;

    const cover = document.createElement('div');
    cover.className = 'cover';
    if (covers[n]) {
      const img = document.createElement('img');
      img.src = covers[n];
      img.alt = '';
      cover.appendChild(img);
    }
    if (book.direction === 'ltr') {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = '左→右';
      cover.appendChild(badge);
    }
    const check = document.createElement('span');
    check.className = 'check';
    cover.appendChild(check);

    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = book.title;

    const prog = document.createElement('div');
    prog.className = 'progress';
    const pct = book.pageCount ? (book.progress / book.pageCount) * 100 : 0;
    prog.innerHTML = `<div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>`;
    const count = document.createElement('span');
    count.className = 'count';
    count.textContent = `${book.progress} / ${book.pageCount}`;
    prog.appendChild(count);

    li.append(cover, name, prog);
    attachPress(li, book);
    list.appendChild(li);
  }
  if (editing) syncSelection();
  renderStorage();
}

// tap = open, long-press (500ms) = menu
function attachPress(el, book) {
  let timer = null;
  let longPressed = false;
  let sx = 0;
  let sy = 0;
  const cancel = () => { clearTimeout(timer); timer = null; el.classList.remove('pressing'); };

  el.addEventListener('click', () => {
    if (!editing) return;
    if (selected.has(book.id)) selected.delete(book.id); else selected.add(book.id);
    syncSelection();
  });
  el.addEventListener('pointerdown', (e) => {
    if (editing) return;
    longPressed = false;
    sx = e.clientX; sy = e.clientY;
    el.classList.add('pressing');
    timer = setTimeout(() => {
      longPressed = true;
      cancel();
      openMenu(book);
    }, 500);
  });
  el.addEventListener('pointermove', (e) => {
    if (timer && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) cancel();
  });
  el.addEventListener('pointerup', () => {
    const wasPending = timer !== null;
    cancel();
    if (wasPending && !longPressed) onOpen(book.id);
  });
  el.addEventListener('pointercancel', cancel);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

function openMenu(book) {
  menuBook = book;
  $('book-menu-title').textContent = book.title;
  $('menu-dir').textContent = book.direction === 'rtl'
    ? 'めくり方向:右→左(タップで左→右に)'
    : 'めくり方向:左→右(タップで右→左に)';
  $('book-menu').showModal();
}
