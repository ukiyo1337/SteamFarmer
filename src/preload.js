'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('farmer', {
  action: (name, body) => ipcRenderer.invoke('action', name, body),
});
