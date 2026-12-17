const { contextBridge, ipcRenderer } = require('electron');

// The corner preview card that appears after ⌘⇧A (see showPeek in main.js).
contextBridge.exposeInMainWorld('peek', {
  onInit: (cb) => ipcRenderer.on('peek:init', (_e, p) => cb(p)),
  onDismiss: (cb) => ipcRenderer.on('peek:dismiss', () => cb()),
  size: (h) => ipcRenderer.send('peek:size', h),
  focus: () => ipcRenderer.send('peek:focus'),
  drag: () => ipcRenderer.send('peek:drag'),
  copy: () => ipcRenderer.invoke('peek:copy'),
  save: () => ipcRenderer.invoke('peek:save'),
  expand: () => ipcRenderer.send('peek:expand'),
  open: (where) => ipcRenderer.send('peek:open', where),
  closed: () => ipcRenderer.send('peek:closed'),
  // same handlers the big panel uses
  authStatus: () => ipcRenderer.invoke('auth:status'),
  listChannels: () => ipcRenderer.invoke('channels:list'),
  onChannels: (cb) => ipcRenderer.on('channels:updated', (_e, list) => cb(list)),
  searchChannels: (q) => ipcRenderer.invoke('channels:search', q),
  createChannel: (title, status) => ipcRenderer.invoke('channels:create', { title, status }),
  connect: (items, channels) => ipcRenderer.invoke('blocks:save', { items, channels }),
});
