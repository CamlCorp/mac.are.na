const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('notch', {
  onShow: (cb) => ipcRenderer.on('notch:show', (_e, p) => cb(p)),
  open: () => ipcRenderer.send('notch:open'),
  closed: () => ipcRenderer.send('notch:closed'),
  hot: (on) => ipcRenderer.send('hot:hover', on),
  openPanel: () => ipcRenderer.send('hot:open'),
});
