const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('enkidu', {
  getConfig: () => ipcRenderer.invoke('get-config'),
  onSettings: (fn) => ipcRenderer.on('settings', (_e, s) => fn(s)),
  onCommand: (fn) => ipcRenderer.on('command', (_e, c) => fn(c)),
  onCursor: (fn) => ipcRenderer.on('cursor', (_e, p) => fn(p)),
  onHold: (fn) => ipcRenderer.on('hold', (_e, on) => fn(on)),
  onBall: (fn) => ipcRenderer.on('ball', (_e, b) => fn(b)),
  onWhereBall: (fn) => ipcRenderer.on('where-ball', () => fn()),
  spawnBall: (x) => ipcRenderer.send('ball-spawn', x),
  reportHead: (head) => ipcRenderer.send('cat-head', head),
  reportPose: (pose) => ipcRenderer.send('cat-pose', pose),
});
