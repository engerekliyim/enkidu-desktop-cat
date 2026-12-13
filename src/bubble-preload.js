const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bubble', {
  onShow: (fn) => ipcRenderer.on('bubble-show', (_e, r) => fn(r)),
  onTail: (fn) => ipcRenderer.on('bubble-tail', (_e, x) => fn(x)),
  reportSize: (size) => ipcRenderer.send('bubble-size', size),
  ok: (id) => ipcRenderer.send('bubble-ok', id),
});
