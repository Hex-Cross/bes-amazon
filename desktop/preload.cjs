'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bes', Object.freeze({
  review: (input) => ipcRenderer.invoke('bes:review', input),
  sample: () => ipcRenderer.invoke('bes:sample'),
  exportCsv: () => ipcRenderer.invoke('bes:export-csv'),
}));
