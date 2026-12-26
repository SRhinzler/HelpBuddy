import { isValidId, isValidPassword, newDeviceId } from './codes';
import { hasAndroidBridge, hasElectron } from './platform';

const KEY_ID = 'hb.deviceId';
const KEY_NAME = 'hb.deviceName';
const KEY_RECENT = 'hb.recentDevices';
const KEY_UNATTENDED = 'hb.unattendedPassword';
const KEY_THEME = 'hb.theme';
const MAX_RECENT = 8;

function read(key) {
  try {
    return window.localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function write(key, value) {
  try {
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {
    // Private mode or a full store. The app still works for this session.
  }
}

/** Returns the stable device ID and a friendly device name. */
export async function loadDevice() {
  if (hasAndroidBridge()) {
    let id = '';
    let name = '';
    try {
      id = window.AndroidBridge.getDeviceId() || '';
      name = window.AndroidBridge.getDeviceName() || '';
    } catch {
      // The bridge may be missing after an app update.
    }
    if (!isValidId(id)) {
      id = newDeviceId();
      try {
        window.AndroidBridge.storeDeviceId(id);
      } catch {
        // The ID still works for this session.
      }
    }
    return { id, name: name || 'Android device' };
  }

  if (hasElectron()) {
    let id = '';
    let name = '';
    try {
      const info = await window.helpbuddy.getDeviceInfo();
      id = info?.id || '';
      name = info?.name || '';
    } catch {
      // Fall back to a new local ID below.
    }
    if (!isValidId(id)) {
      id = newDeviceId();
      try {
        await window.helpbuddy.setDeviceId(id);
      } catch {
        // The ID still works for this session.
      }
    }
    return { id, name: name || 'Windows PC' };
  }

  let id = read(KEY_ID);
  let name = read(KEY_NAME);
  if (!isValidId(id)) {
    id = newDeviceId();
    write(KEY_ID, id);
  }
  if (!name) {
    name = 'Web browser';
    write(KEY_NAME, name);
  }
  return { id, name };
}

/** Saves a new device ID after a rare remote ID conflict. */
export async function replaceDeviceId() {
  const id = newDeviceId();
  if (hasAndroidBridge()) {
    try {
      window.AndroidBridge.storeDeviceId(id);
    } catch {
      // The new ID is still used for this session.
    }
  } else if (hasElectron()) {
    try {
      await window.helpbuddy.setDeviceId(id);
    } catch {
      // The new ID is still used for this session.
    }
  } else {
    write(KEY_ID, id);
  }
  return id;
}

export function loadRecentDevices() {
  let list = [];
  try {
    const parsed = JSON.parse(read(KEY_RECENT) || '[]');
    if (Array.isArray(parsed)) list = parsed;
  } catch {
    list = [];
  }
  return list
    .filter((item) => item && isValidId(item.id))
    .map((item) => ({
      id: String(item.id),
      name: String(item.name || '').slice(0, 60) || `HelpBuddy ${item.id}`,
      platform: ['windows', 'android', 'web'].includes(item.platform) ? item.platform : 'windows',
      at: Number(item.at) || 0,
    }))
    .sort((a, b) => b.at - a.at)
    .slice(0, MAX_RECENT);
}

export function saveRecentDevice({ id, name, platform }) {
  if (!isValidId(id)) return loadRecentDevices();
  const label = String(name || '').trim().slice(0, 60) || `HelpBuddy device`;
  const next = [
    { id: String(id), name: label, platform: platform || 'windows', at: Date.now() },
    ...loadRecentDevices().filter((item) => item.id !== String(id)),
  ].slice(0, MAX_RECENT);
  write(KEY_RECENT, JSON.stringify(next));
  return next;
}

export function removeRecentDevice(id) {
  const next = loadRecentDevices().filter((item) => item.id !== String(id));
  write(KEY_RECENT, JSON.stringify(next));
  return next;
}

export function loadUnattendedPassword() {
  const value = read(KEY_UNATTENDED);
  return isValidPassword(value) ? value : '';
}

export function saveUnattendedPassword(value) {
  const next = isValidPassword(value) ? String(value) : '';
  write(KEY_UNATTENDED, next);
  return next;
}

export function loadTheme() {
  const value = read(KEY_THEME);
  return value === 'light' || value === 'dark' ? value : '';
}

export function saveTheme(value) {
  write(KEY_THEME, value === 'light' || value === 'dark' ? value : '');
}
