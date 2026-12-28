// Mises à jour : recherche et téléchargement en arrière-plan, installation quand l'utilisateur le demande.
const { app, BrowserWindow } = require('electron')

const TOUTES_LES = 4 * 3600 * 1000

exports.brancherMaj = (gerer) => {
  let etat = { version: app.getVersion(), phase: 'inconnue' }
  gerer('maj:etat', () => etat)
  // Hors de l'application installée sous Windows, il n'y a rien à mettre à jour.
  if (process.platform !== 'win32' || !app.isPackaged) {
    gerer('maj:chercher', () => etat)
    gerer('maj:installer', () => {})
    return
  }

  const { autoUpdater } = require('electron-updater')
  const passer = (e) => {
    etat = { version: app.getVersion(), ...e }
    for (const f of BrowserWindow.getAllWindows()) f.webContents.send('maj:etat', etat)
  }
  autoUpdater.logger = null
  // Pas d'installation à la fermeture : éteindre l'ordinateur à ce moment pourrait l'interrompre.
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.disableWebInstaller = true
  let suivante
  autoUpdater.on('update-available', (i) => { suivante = i.version; passer({ phase: 'telechargement', suivante, pourcent: 0 }) })
  autoUpdater.on('download-progress', (p) => {
    const pourcent = Math.floor(p.percent)
    if (pourcent !== etat.pourcent) passer({ phase: 'telechargement', suivante, pourcent })
  })
  autoUpdater.on('update-not-available', () => passer({ phase: 'a-jour' }))
  autoUpdater.on('update-downloaded', (i) => passer({ phase: 'prete', suivante: i.version }))
  autoUpdater.on('error', (e) => {
    console.error('Mise à jour impossible', e)
    passer({ phase: 'erreur' })
  })

  const chercher = async () => {
    if (['recherche', 'telechargement', 'prete'].includes(etat.phase)) return etat
    passer({ phase: 'recherche' })
    try { await autoUpdater.checkForUpdates() } catch { /* signalé par l'évènement « error » */ }
    return etat
  }
  gerer('maj:chercher', chercher)
  // Installation sans questions, puis réouverture de l'application.
  gerer('maj:installer', () => { if (etat.phase === 'prete') setImmediate(() => autoUpdater.quitAndInstall(true, true)) })
  void chercher()
  setInterval(() => void chercher(), TOUTES_LES)
}
