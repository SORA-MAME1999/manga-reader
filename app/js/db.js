// IndexedDB wrapper.
// books:    { id, title, pageCount, cover(Blob), direction:'rtl'|'ltr', lastPage, progress, addedAt, lastReadAt }
// pages:    { bookId, index, blob }   key [bookId, index]
// settings: { key, value }

const DB_NAME = 'manga-reader';
const DB_VERSION = 1;
let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('books', { keyPath: 'id' });
      db.createObjectStore('pages', { keyPath: ['bookId', 'index'] });
      db.createObjectStore('settings', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('保存が中断されました'));
  });
}

function result(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function closeDb() {
  if (!dbPromise) return;
  (await dbPromise).close();
  dbPromise = null;
}

export async function getAllBooks() {
  const db = await open();
  return result(db.transaction('books').objectStore('books').getAll());
}

export async function getBook(id) {
  const db = await open();
  return result(db.transaction('books').objectStore('books').get(id));
}

export async function putBook(book) {
  const db = await open();
  const tx = db.transaction('books', 'readwrite');
  tx.objectStore('books').put(book);
  return done(tx);
}

export async function updateBook(id, patch) {
  const db = await open();
  const tx = db.transaction('books', 'readwrite');
  const store = tx.objectStore('books');
  const book = await result(store.get(id));
  if (book) store.put({ ...book, ...patch });
  return done(tx);
}

// Pages are stored as raw bytes (ArrayBuffer), not Blob: on iPad, Blobs read back from
// IndexedDB sometimes fail to display, so every read builds a fresh in-memory Blob.
export async function putPage(bookId, index, blob) {
  const buf = await blob.arrayBuffer();
  const db = await open();
  const tx = db.transaction('pages', 'readwrite');
  tx.objectStore('pages').put({ bookId, index, buf, type: blob.type });
  return done(tx);
}

export async function getPage(bookId, index) {
  const db = await open();
  const rec = await result(db.transaction('pages').objectStore('pages').get([bookId, index]));
  if (!rec) return null;
  if (rec.buf) return new Blob([rec.buf], { type: rec.type || '' });
  // pages saved by older versions hold a Blob
  if (rec.blob) return new Blob([await rec.blob.arrayBuffer()], { type: rec.blob.type });
  return null;
}

export async function deleteBook(id) {
  const db = await open();
  const tx = db.transaction(['books', 'pages'], 'readwrite');
  tx.objectStore('books').delete(id);
  tx.objectStore('pages').delete(IDBKeyRange.bound([id, 0], [id, Infinity]));
  return done(tx);
}

export async function getSetting(key, fallback) {
  const db = await open();
  const rec = await result(db.transaction('settings').objectStore('settings').get(key));
  return rec ? rec.value : fallback;
}

export async function setSetting(key, value) {
  const db = await open();
  const tx = db.transaction('settings', 'readwrite');
  tx.objectStore('settings').put({ key, value });
  return done(tx);
}
