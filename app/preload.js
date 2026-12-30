const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  state: () => ipcRenderer.invoke('state'),
  add: (name, tomorrow) => ipcRenderer.invoke('add', name, tomorrow),
  toggle: id => ipcRenderer.invoke('toggle', id),
  del: id => ipcRenderer.invoke('del', id),
  set: o => ipcRenderer.invoke('set', o),
  connect: (u, k) => ipcRenderer.invoke('connect', u, k),
  hide: () => ipcRenderer.send('hide'),
  full: () => ipcRenderer.send('full'),
  test: () => ipcRenderer.send('test'),
  resize: h => ipcRenderer.send('resize', h),
  onState: f => ipcRenderer.on('state', (e, s) => f(s))
});
