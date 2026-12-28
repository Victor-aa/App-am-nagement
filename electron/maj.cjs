// Mises à jour : recherche et téléchargement en arrière-plan, installation quand l'utilisateur le demande.
const { app, BrowserWindow } = require('electron')
const { suivreMaj } = require('./suivi-maj.cjs')

const MINUTE = 60 * 1000

exports.brancherMaj = (gerer) => {
  // Hors de l'application installée sous Windows, il n'y a rien à mettre à jour.
  if (process.platform !== 'win32' || !app.isPackaged || process.env.ATELIER_SANS_MAJ) {
    const etat = () => ({ version: app.getVersion(), phase: 'inconnue' })
    gerer('maj:etat', etat)
    gerer('maj:chercher', etat)
    gerer('maj:installer', () => false)
    return
  }

  const { autoUpdater } = require('electron-updater')
  autoUpdater.logger = null
  // Pas d'installation à la fermeture : éteindre l'ordinateur à ce moment pourrait l'interrompre.
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.disableWebInstaller = true
  const suivi = suivreMaj(autoUpdater, app.getVersion(), (etat) => {
    for (const f of BrowserWindow.getAllWindows()) f.webContents.send('maj:etat', etat)
  })
  gerer('maj:etat', suivi.etat)
  gerer('maj:chercher', suivi.chercher)
  gerer('maj:installer', suivi.installer)
  // Au démarrage, puis toutes les demi-heures, et en revenant sur la fenêtre après une pause.
  void suivi.chercher()
  setInterval(() => void suivi.chercher(), 30 * MINUTE)
  app.on('browser-window-focus', () => { if (suivi.age() > 10 * MINUTE) void suivi.chercher() })
}
