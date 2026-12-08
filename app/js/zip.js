// zip reader built on File.slice + DecompressionStream.
// Reads only the parts it needs, so large zips are not loaded into memory at once.

const SIG_EOCD = 0x06054b50;
const SIG_ZIP64_LOCATOR = 0x07064b50;
const SIG_ZIP64_EOCD = 0x06064b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;

async function readBytes(file, start, end) {
  return new DataView(await file.slice(start, end).arrayBuffer());
}

function u64(view, off) {
  const lo = view.getUint32(off, true);
  const hi = view.getUint32(off + 4, true);
  return hi * 0x100000000 + lo;
}

const utf8Strict = new TextDecoder('utf-8', { fatal: true });
let sjis = null;
try { sjis = new TextDecoder('shift_jis'); } catch { /* not supported */ }

function decodeName(bytes, utf8Flag) {
  if (utf8Flag) return new TextDecoder('utf-8').decode(bytes);
  try {
    return utf8Strict.decode(bytes);
  } catch {
    return sjis ? sjis.decode(bytes) : new TextDecoder('latin1').decode(bytes);
  }
}

/** Returns the list of entries: { name, method, compSize, size, localOffset, encrypted, isDir } */
export async function listEntries(file) {
  const tailLen = Math.min(file.size, 65557);
  const tailStart = file.size - tailLen;
  const tail = await readBytes(file, tailStart, file.size);

  let eocd = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === SIG_EOCD) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('zipファイルとして読み取れませんでした');

  let count = tail.getUint16(eocd + 10, true);
  let cdSize = tail.getUint32(eocd + 12, true);
  let cdOffset = tail.getUint32(eocd + 16, true);

  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    const loc = eocd - 20;
    if (loc >= 0 && tail.getUint32(loc, true) === SIG_ZIP64_LOCATOR) {
      const z64Off = u64(tail, loc + 8);
      const z = await readBytes(file, z64Off, z64Off + 56);
      if (z.getUint32(0, true) !== SIG_ZIP64_EOCD) throw new Error('ZIP64の情報が壊れています');
      count = u64(z, 32);
      cdSize = u64(z, 40);
      cdOffset = u64(z, 48);
    }
  }

  const cd = await readBytes(file, cdOffset, cdOffset + cdSize);
  const entries = [];
  let p = 0;
  for (let n = 0; n < count && p + 46 <= cd.byteLength; n++) {
    if (cd.getUint32(p, true) !== SIG_CENTRAL) break;
    const flags = cd.getUint16(p + 8, true);
    const method = cd.getUint16(p + 10, true);
    let compSize = cd.getUint32(p + 20, true);
    let size = cd.getUint32(p + 24, true);
    const nameLen = cd.getUint16(p + 28, true);
    const extraLen = cd.getUint16(p + 30, true);
    const commentLen = cd.getUint16(p + 32, true);
    let localOffset = cd.getUint32(p + 42, true);

    const nameBytes = new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen);
    const name = decodeName(nameBytes, (flags & 0x800) !== 0);

    // ZIP64 extra field: values appear only for fields that were 0xFFFFFFFF
    let e = p + 46 + nameLen;
    const eEnd = e + extraLen;
    while (e + 4 <= eEnd) {
      const id = cd.getUint16(e, true);
      const len = cd.getUint16(e + 2, true);
      if (id === 0x0001) {
        let q = e + 4;
        if (size === 0xffffffff) { size = u64(cd, q); q += 8; }
        if (compSize === 0xffffffff) { compSize = u64(cd, q); q += 8; }
        if (localOffset === 0xffffffff) { localOffset = u64(cd, q); q += 8; }
      }
      e += 4 + len;
    }

    entries.push({
      name, method, compSize, size, localOffset,
      encrypted: (flags & 1) !== 0,
      isDir: name.endsWith('/'),
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/** Extracts one entry as a Blob. */
export async function extractEntry(file, entry, type = '') {
  if (entry.encrypted) throw new Error('パスワード付きzipには対応していません');
  const lh = await readBytes(file, entry.localOffset, entry.localOffset + 30);
  if (lh.getUint32(0, true) !== SIG_LOCAL) throw new Error('zipの中身が壊れています');
  const start = entry.localOffset + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
  const raw = file.slice(start, start + entry.compSize);

  // copy bytes out of the picked file so the stored Blob does not depend on it
  if (entry.method === 0) return new Blob([await raw.arrayBuffer()], { type });
  if (entry.method === 8) {
    const stream = raw.stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const blob = await new Response(stream).blob();
    return type ? new Blob([blob], { type }) : blob;
  }
  throw new Error(`未対応の圧縮形式です(method ${entry.method})`);
}
