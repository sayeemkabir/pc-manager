const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pcm', {
  getState: () => ipcRenderer.invoke('get-state'),
  start: () => ipcRenderer.invoke('start'),
  pause: () => ipcRenderer.invoke('pause'),
  test: () => ipcRenderer.invoke('test'),
  setIdle: (m) => ipcRenderer.invoke('set-idle', m),
  setLogin: (on) => ipcRenderer.invoke('set-login', on),
  onState: (fn) => ipcRenderer.on('state', (_e, s) => fn(s)),
});
