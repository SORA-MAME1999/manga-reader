// Import: zip -> sorted image pages -> IndexedDB -> cover thumbnail -> book record.
import { listEntries, extractEntry } from './zip.js';
import { putPage, putBook, deleteBook } from './db.js';

const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
const collator = new Intl.Collator('ja', { numeric: true, sensitivity: 'base' });

function imageType(name) {
  const ext = name.split('.').pop().toLowerCase();
  return TYPES[ext] || null;
}

function isJunk(name) {
  return name.split('/').some((part) => part === '__MACOSX' || part.startsWith('.'));
}

function newId() {
  return (crypto.randomUUID && crypto.randomUUID()) ||
    Date.now().toString(36) + Math.random().toString(36).slice(2);
}

/** Returns the cover thumbnail as a data URL string (kept as text so it never depends on a Blob URL). */
export async function makeThumbnail(blob, width = 360) {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, width / bmp.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close && bmp.close();
  return canvas.toDataURL('image/jpeg', 0.8);
}

/**
 * Imports one zip file. onProgress(done, total) is called per page.
 * Returns the saved book.
 */
export async function importZip(file, onProgress = () => {}) {
  const entries = (await listEntries(file))
    .filter((e) => !e.isDir && !isJunk(e.name) && imageType(e.name))
    .sort((a, b) => collator.compare(a.name, b.name));
  if (entries.length === 0) throw new Error('画像が見つかりませんでした');

  const id = newId();
  let cover = null;
  try {
    for (let i = 0; i < entries.length; i++) {
      const blob = await extractEntry(file, entries[i], imageType(entries[i].name));
      await putPage(id, i, blob);
      if (i === 0) cover = await makeThumbnail(blob).catch(() => null);
      onProgress(i + 1, entries.length);
    }
    const book = {
      id,
      title: file.name.replace(/\.zip$/i, ''),
      pageCount: entries.length,
      cover,
      direction: 'rtl',
      lastPage: 0,
      progress: 0,
      addedAt: Date.now(),
      lastReadAt: 0,
    };
    await putBook(book);
    return book;
  } catch (err) {
    await deleteBook(id).catch(() => {});
    throw err;
  }
}
