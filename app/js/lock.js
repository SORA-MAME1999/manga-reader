// App lock: 4-digit passcode + optional Touch ID (WebAuthn platform authenticator).
// This is a privacy screen against people looking at the iPad; stored pages are not encrypted.
import { getSetting, setSetting, closeDb } from './db.js';

const $ = (id) => document.getElementById(id);
const LEN = 4;
const MAX_TRIES = 5;
const WAIT_MS = 30_000;

let lock = null;      // { salt, hash, credId? } or null
let mode = 'unlock';  // 'unlock' | 'set1' | 'set2' | 'verify'
let entry = '';
let firstEntry = '';
let fails = 0;
let waitUntil = 0;
let authBusy = false; // ignore visibility changes caused by the Touch ID sheet
let onVerified = null;

// ---------- crypto helpers ----------
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function hashCode(code, saltB64) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: unb64(saltB64), iterations: 150_000 }, key, 256);
  return b64(bits);
}

export async function touchIdAvailable() {
  try {
    return !!(window.PublicKeyCredential &&
      await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch { return false; }
}

// ---------- public API ----------
export async function initLock() {
  lock = await getSetting('lock', null);
  buildKeypad();
  $('lock-cancel').addEventListener('click', () => hideLock());
  $('lock-forgot').addEventListener('click', forgot);
  $('lock-touchid').addEventListener('click', () => tryTouchId());

  document.addEventListener('visibilitychange', () => {
    const unlockShowing = !$('lock').hidden && mode === 'unlock';
    if (document.visibilityState === 'hidden' && lock && !authBusy && !unlockShowing) {
      showUnlock(false); // cover the screen before the app-switcher snapshot
    } else if (document.visibilityState === 'visible' && lock && !$('lock').hidden && mode === 'unlock') {
      tryTouchId();
    }
  });

  if (lock) {
    showUnlock(true);
    await waitUnlocked();
  }
}

export function isLockOn() { return !!lock; }
export function hasTouchId() { return !!(lock && lock.credId); }

/** Starts setting a new passcode (also used for "change"). */
export function startSetPasscode(done) {
  mode = 'set1';
  entry = ''; firstEntry = '';
  onVerified = done;
  render('新しいパスコード(4桁)を入力してください');
  $('lock-cancel').hidden = false;
  $('lock-forgot').hidden = true;
  $('lock-touchid').hidden = true;
  $('lock').hidden = false;
}

export async function registerTouchId() {
  const userId = crypto.getRandomValues(new Uint8Array(16));
  authBusy = true;
  try {
    const cred = await navigator.credentials.create({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rp: { name: '漫画リーダー', id: location.hostname },
        user: { id: userId, name: '漫画リーダー', displayName: '漫画リーダー' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        timeout: 60_000,
      },
    });
    lock = { ...lock, credId: b64(cred.rawId) };
    await setSetting('lock', lock);
  } finally {
    authBusy = false;
  }
}

export async function removeTouchId() {
  const { credId, ...rest } = lock;
  lock = rest;
  await setSetting('lock', lock);
}

export async function turnOffLock() {
  lock = null;
  await setSetting('lock', null);
}

// ---------- unlock flow ----------
let unlockResolve = null;
function waitUnlocked() { return new Promise((r) => { unlockResolve = r; }); }

function showUnlock(autoTouchId) {
  mode = 'unlock';
  entry = '';
  onVerified = null;
  render('パスコードを入力してください');
  $('lock-cancel').hidden = true;
  $('lock-forgot').hidden = false;
  $('lock-touchid').hidden = !lock.credId;
  $('lock').hidden = false;
  if (autoTouchId) tryTouchId();
}

function hideLock() {
  $('lock').hidden = true;
  entry = '';
  if (unlockResolve) { unlockResolve(); unlockResolve = null; }
}

async function tryTouchId() {
  if (!lock || !lock.credId || authBusy || mode !== 'unlock') return;
  authBusy = true;
  try {
    await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rpId: location.hostname,
        allowCredentials: [{ type: 'public-key', id: unb64(lock.credId) }],
        userVerification: 'required',
        timeout: 60_000,
      },
    });
    fails = 0;
    hideLock();
  } catch {
    // cancelled or failed: passcode is still available
  } finally {
    authBusy = false;
  }
}

async function forgot() {
  const ok = confirm('パスコードを忘れた場合は、取り込んだ本をすべて削除してロックを解除するしかありません。\n本をすべて削除しますか?(元に戻せません)');
  if (!ok) return;
  await closeDb();
  await new Promise((resolve) => {
    const req = indexedDB.deleteDatabase('manga-reader');
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
  location.reload();
}

// ---------- keypad ----------
function buildKeypad() {
  const pad = $('lock-keys');
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'];
  for (const k of keys) {
    const b = document.createElement('button');
    b.className = 'key';
    b.textContent = k;
    if (!k) { b.disabled = true; b.classList.add('blank'); }
    b.addEventListener('click', () => press(k));
    pad.appendChild(b);
  }
  document.addEventListener('keydown', (e) => {
    if ($('lock').hidden) return;
    if (/^[0-9]$/.test(e.key)) press(e.key);
    else if (e.key === 'Backspace') press('⌫');
  });
}

function render(message) {
  if (message !== undefined) $('lock-msg').textContent = message;
  const dots = $('lock-dots');
  dots.textContent = '';
  for (let i = 0; i < LEN; i++) {
    const d = document.createElement('span');
    d.className = 'dot' + (i < entry.length ? ' on' : '');
    dots.appendChild(d);
  }
}

function shake() {
  const d = $('lock-dots');
  d.classList.remove('shake');
  void d.offsetWidth;
  d.classList.add('shake');
}

async function press(k) {
  if (k === '⌫') { entry = entry.slice(0, -1); render(); return; }
  if (entry.length >= LEN) return;
  if (mode === 'unlock' && Date.now() < waitUntil) {
    render(`しばらく待ってください(あと${Math.ceil((waitUntil - Date.now()) / 1000)}秒)`);
    return;
  }
  entry += k;
  render();
  if (entry.length < LEN) return;

  const code = entry;
  if (mode === 'unlock') {
    if (await hashCode(code, lock.salt) === lock.hash) {
      fails = 0;
      hideLock();
    } else {
      fails++;
      entry = '';
      shake();
      if (fails >= MAX_TRIES) {
        fails = 0;
        waitUntil = Date.now() + WAIT_MS;
        render('5回まちがえました。30秒待ってください');
      } else {
        render(`パスコードがちがいます(あと${MAX_TRIES - fails}回)`);
      }
    }
  } else if (mode === 'set1') {
    firstEntry = code;
    entry = '';
    mode = 'set2';
    render('確認のため、もう一度入力してください');
  } else if (mode === 'set2') {
    if (code !== firstEntry) {
      entry = ''; firstEntry = '';
      mode = 'set1';
      shake();
      render('一致しませんでした。最初から入力してください');
      return;
    }
    const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
    lock = { ...(lock || {}), salt, hash: await hashCode(code, salt) };
    await setSetting('lock', lock);
    mode = 'unlock';
    $('lock').hidden = true;
    entry = '';
    const cb = onVerified; onVerified = null;
    if (cb) cb();
  }
}
