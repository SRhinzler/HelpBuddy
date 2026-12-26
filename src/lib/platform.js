export const hasElectron = () => typeof window !== 'undefined' && Boolean(window.helpbuddy?.isElectron);
export const hasAndroidBridge = () => typeof window !== 'undefined' && Boolean(window.AndroidBridge);

export function hostPlatform() {
  if (hasElectron()) return 'windows';
  if (hasAndroidBridge()) return 'android';
  return 'web';
}

export function platformLabel(platform) {
  if (platform === 'windows') return 'Windows PC';
  if (platform === 'android') return 'Android device';
  return 'Web browser';
}

export function isTouchDevice() {
  return typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || hasAndroidBridge());
}

/** Switches the whole window to full screen (native on Windows and Android). */
export async function setFullscreen(on) {
  const next = Boolean(on);
  if (hasElectron()) {
    try {
      return Boolean(await window.helpbuddy.setFullscreen(next));
    } catch {
      return false;
    }
  }
  if (hasAndroidBridge()) {
    try {
      window.AndroidBridge.setFullscreen(next);
      return true;
    } catch {
      return false;
    }
  }
  try {
    if (next) {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } else if (document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen();
    }
    return Boolean(document.fullscreenElement) === next;
  } catch {
    return false;
  }
}

/** Listens for system full-screen changes (for example, the F11 or Esc key). */
export function onFullscreenChange(callback) {
  if (hasElectron()) {
    try {
      return window.helpbuddy.onFullscreenChange(callback) || (() => {});
    } catch {
      return () => {};
    }
  }
  if (typeof document !== 'undefined') {
    const handler = () => callback(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }
  return () => {};
}
