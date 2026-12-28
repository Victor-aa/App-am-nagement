const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('pont', {
  lire: (nom) => ipcRenderer.invoke('lire', nom),
  ecrire: (nom, octets) => ipcRenderer.invoke('ecrire', nom, octets),
  supprimer: (nom) => ipcRenderer.invoke('supprimer', nom),
  listerProjets: () => ipcRenderer.invoke('listerProjets'),
  enregistrerSous: (nom, extension, octets) => ipcRenderer.invoke('enregistrerSous', nom, extension, octets),
  enregistrerPlusieurs: (fichiers) => ipcRenderer.invoke('enregistrerPlusieurs', fichiers),
  pdf: (nom) => ipcRenderer.invoke('pdf', nom),
  maj: {
    etat: () => ipcRenderer.invoke('maj:etat'),
    chercher: () => ipcRenderer.invoke('maj:chercher'),
    installer: () => ipcRenderer.invoke('maj:installer'),
    ecouter: (f) => {
      const g = (_e, etat) => f(etat)
      ipcRenderer.on('maj:etat', g)
      return () => { ipcRenderer.removeListener('maj:etat', g) }
    },
  },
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
