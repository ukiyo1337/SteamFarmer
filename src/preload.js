'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('farmer', {
  action: (name, body, seq) => ipcRenderer.invoke('action', name, body, seq),
  onChange: callback => ipcRenderer.on('changed', () => callback()),
});
