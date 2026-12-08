// Lock settings sheet (opened from the 🔒 button on the shelf).
import {
  isLockOn, hasTouchId, touchIdAvailable, startSetPasscode,
  registerTouchId, removeTouchId, turnOffLock,
} from './lock.js';

const $ = (id) => document.getElementById(id);

export function initSettings() {
  $('lock-settings').addEventListener('click', openMenu);
  $('lock-menu-close').addEventListener('click', () => $('lock-menu').close());
}

function action(label, fn, cls = '') {
  const b = document.createElement('button');
  b.className = `btn block ${cls}`;
  b.textContent = label;
  b.addEventListener('click', fn);
  return b;
}

async function openMenu() {
  const box = $('lock-actions');
  box.textContent = '';
  const canTouch = await touchIdAvailable();

  if (!isLockOn()) {
    $('lock-state').textContent = 'ロックはオフです。\nオンにすると、アプリを開くたびにパスコード(または Touch ID)が必要になります。';
    box.append(action('パスコードを設定してロックをオン', () => {
      $('lock-menu').close();
      // Touch ID registration needs a direct tap, so offer it from the menu afterwards
      startSetPasscode(() => openMenu());
    }));
  } else {
    $('lock-state').textContent = hasTouchId()
      ? 'ロックはオンです(Touch ID+パスコード)'
      : 'ロックはオンです(パスコードのみ)';
    if (!hasTouchId()) {
      if (canTouch) box.append(action('Touch ID を使う', async () => { await tryRegister(); openMenu(); }));
      else $('lock-state').textContent += '\nこの端末・ブラウザでは Touch ID を使えません';
    } else {
      box.append(action('Touch ID を使わない', async () => { await removeTouchId(); openMenu(); }));
    }
    box.append(action('パスコードを変更', () => {
      $('lock-menu').close();
      startSetPasscode(() => openMenu());
    }));
    box.append(action('ロックをオフにする', async () => {
      if (!confirm('ロックをオフにします。よろしいですか?')) return;
      await turnOffLock();
      openMenu();
    }, 'danger'));
  }
  if (!$('lock-menu').open) $('lock-menu').showModal();
}

async function tryRegister() {
  try {
    await registerTouchId();
  } catch (err) {
    alert(`Touch ID を登録できませんでした(${err.name || err.message || err})`);
  }
}
