const coord = (value) => Math.min(1, Math.max(0, Number(value) || 0)).toFixed(5);

function encodeBase64Utf8(text) {
  const bytes = new TextEncoder().encode(String(text).slice(0, 2000));
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

/**
 * Converts a viewer control message to one line for the Windows helper.
 * Returns null for unsupported messages.
 */
export function controlEventToWindowsLine(event) {
  if (!event || typeof event !== 'object') return null;
  switch (event.kind) {
    case 'mouse': {
      if (event.action === 'move') return `move ${coord(event.x)} ${coord(event.y)}`;
      if (event.action === 'down' || event.action === 'up') {
        const button = event.button === 'right' ? 'right' : 'left';
        return `button ${button} ${event.action} ${coord(event.x)} ${coord(event.y)}`;
      }
      if (event.action === 'wheel') {
        const delta = Math.max(-1200, Math.min(1200, Math.round(Number(event.delta) || 0)));
        return delta ? `wheel ${delta}` : null;
      }
      return null;
    }
    case 'key': {
      const vk = Math.round(Number(event.vk));
      if (!Number.isFinite(vk) || vk < 1 || vk > 255) return null;
      return `key ${vk} ${event.down ? 1 : 0} ${event.extended ? 1 : 0}`;
    }
    case 'text': {
      const text = String(event.text ?? '').slice(0, 2000);
      if (!text) return null;
      return `text ${encodeBase64Utf8(text)}`;
    }
    default:
      return null;
  }
}
