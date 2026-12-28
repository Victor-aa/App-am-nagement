const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('pont', {
  lire: (nom) => ipcRenderer.invoke('lire', nom),
  ecrire: (nom, octets) => ipcRenderer.invoke('ecrire', nom, octets),
  supprimer: (nom) => ipcRenderer.invoke('supprimer', nom),
  enregistrerSous: (nom, extension, octets) => ipcRenderer.invoke('enregistrerSous', nom, extension, octets),
  pdf: (nom) => ipcRenderer.invoke('pdf', nom),
  claude: {
    etat: () => ipcRenderer.invoke('claude:etat'),
    relier: () => ipcRenderer.invoke('claude:relier'),
    delier: () => ipcRenderer.invoke('claude:delier'),
    ecouter: (f) => {
      ipcRenderer.on('claude:demande', async (_e, id, outil, args) => ipcRenderer.invoke('claude:reponse', id, await f(outil, args)))
      return ipcRenderer.invoke('claude:pret')
    },
  },
})
