const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('pont', {
  lire: (nom) => ipcRenderer.invoke('lire', nom),
  ecrire: (nom, octets) => ipcRenderer.invoke('ecrire', nom, octets),
  supprimer: (nom) => ipcRenderer.invoke('supprimer', nom),
  enregistrerSous: (nom, extension, octets) => ipcRenderer.invoke('enregistrerSous', nom, extension, octets),
  pdf: (nom) => ipcRenderer.invoke('pdf', nom),
})
