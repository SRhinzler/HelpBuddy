const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('helpbuddy', {
  isElectron: true,
  platform: process.platform,
  getDeviceInfo: () => ipcRenderer.invoke('hb:device-info'),
  setDeviceId: (id) => ipcRenderer.invoke('hb:set-device-id', id),
  setFullscreen: (on) => ipcRenderer.invoke('hb:set-fullscreen', on),
  onFullscreenChange: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, value) => callback(Boolean(value));
    ipcRenderer.on('hb:fullscreen-changed', handler);
    return () => ipcRenderer.removeListener('hb:fullscreen-changed', handler);
  },
  getScreenSources: () => ipcRenderer.invoke('hb:screen-sources'),
  controlStart: () => ipcRenderer.invoke('hb:control-start'),
  controlStop: () => ipcRenderer.invoke('hb:control-stop'),
  controlInput: (line) => ipcRenderer.send('hb:control-input', line),
});
