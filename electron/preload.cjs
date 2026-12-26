const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('helpbuddy', {
  isElectron: true,
  platform: process.platform,
  getScreenSources: () => ipcRenderer.invoke('hb:screen-sources'),
  controlStart: () => ipcRenderer.invoke('hb:control-start'),
  controlStop: () => ipcRenderer.invoke('hb:control-stop'),
  controlInput: (line) => ipcRenderer.send('hb:control-input', line),
});
