// For region.html (pick the area to record) and recbar.html (Stop while recording).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('region', {
  done: (rect) => ipcRenderer.send('region:done', rect),
  cancel: () => ipcRenderer.send('region:cancel'),
  stop: () => ipcRenderer.send('region:stop'),
});
