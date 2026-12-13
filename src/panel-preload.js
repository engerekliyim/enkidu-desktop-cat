const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('panel', {
  getState: () => ipcRenderer.invoke('panel-get-state'),
  onState: (fn) => ipcRenderer.on('panel-state', (_e, s) => fn(s)),
  act: (action) => ipcRenderer.send('panel-action', action),
  addReminder: (r) => ipcRenderer.send('reminder-add', r),
  removeReminder: (id) => ipcRenderer.send('reminder-remove', id),
  onReset: (fn) => ipcRenderer.on('panel-reset', () => fn()),
});
