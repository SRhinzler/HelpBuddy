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
