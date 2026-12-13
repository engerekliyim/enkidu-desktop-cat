const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ball', {
  onSize: (fn) => ipcRenderer.on('ball-size', (_e, px) => fn(px)),
  grab: () => ipcRenderer.send('ball-grab'),
  drop: () => ipcRenderer.send('ball-drop'),
});
