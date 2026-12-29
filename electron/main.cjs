const { app, BrowserWindow, dialog, ipcMain, net, protocol, session, shell } = require('electron')
const path = require('node:path')
const fs = require('node:fs/promises')
const { pathToFileURL } = require('node:url')
const { brancherClaude } = require('./claude.cjs')
const { brancherMaj } = require('./maj.cjs')

const DIST = path.join(__dirname, '..', 'dist')
const FOND = '#f7f4ee'
const ORIGINE = 'app://atelier'
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }])

const donnees = () => path.join(app.getPath('userData'), 'donnees')
/** N'accepte que des noms simples, à l'intérieur du dossier de données. */
function chemin(nom) {
  if (typeof nom !== 'string' || !/^(?:[\w-]+\/)?[\w-]+\.(?:json|glb)$/.test(nom)) throw new Error('Nom de fichier refusé')
  return path.join(donnees(), nom)
}

function gerer(canal, f) {
  ipcMain.handle(canal, (e, ...a) => {
    if (!e.senderFrame || !e.senderFrame.url.startsWith(`${ORIGINE}/`)) throw new Error('Origine refusée')
    return f(e, ...a)
  })
}

gerer('lire', async (_e, nom) => {
  try {
    const b = await fs.readFile(chemin(nom))
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
  } catch (err) {
    if (err.code === 'ENOENT') return null
    throw err
  }
})
gerer('ecrire', async (_e, nom, octets) => {
  const c = chemin(nom)
  await fs.mkdir(path.dirname(c), { recursive: true })
  // Écriture à côté puis renommage : une coupure ne laisse pas un fichier à moitié écrit.
  const tmp = `${c}.${process.pid}.${Date.now()}.tmp`
  await fs.writeFile(tmp, Buffer.from(octets))
  await fs.rename(tmp, c)
})
gerer('supprimer', (_e, nom) => fs.rm(chemin(nom), { force: true }))
gerer('listerProjets', async () => {
  try {
    return (await fs.readdir(path.join(donnees(), 'projets'))).flatMap((f) => /^([\w-]+)\.json$/.exec(f)?.[1] ?? [])
  } catch (err) {
    if (err.code === 'ENOENT') return []
    throw err
  }
})

const FILTRES = { van: 'Projet Atelier Van', csv: 'Tableau CSV', pdf: 'Document PDF', jpg: 'Image JPEG' }
/** Dossier personnel de Windows ; certains ordinateurs n'ont pas de dossier Images ou Documents. */
const dossier = (nom) => { try { return app.getPath(nom) } catch { return app.getPath('home') } }
async function demander(e, nom, extension) {
  if (!FILTRES[extension]) throw new Error('Extension refusée')
  const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
    defaultPath: path.join(dossier(extension === 'jpg' ? 'pictures' : 'documents'), `${path.basename(String(nom))}.${extension}`),
    filters: [{ name: FILTRES[extension], extensions: [extension] }],
  })
  return r.canceled ? null : r.filePath
}
gerer('enregistrerSous', async (e, nom, extension, octets) => {
  const f = await demander(e, nom, extension)
  if (!f) return null
  await fs.writeFile(f, Buffer.from(octets))
  return path.basename(f)
})
gerer('enregistrerPlusieurs', async (e, fichiers) => {
  if (!Array.isArray(fichiers) || fichiers.some((f) => typeof f?.nom !== 'string' || path.basename(f.nom) !== f.nom || !/^[^\\/:*?"<>|]+\.jpg$/.test(f.nom))) throw new Error('Nom de fichier refusé')
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
    title: 'Choisir où ranger les images', buttonLabel: 'Ranger ici', defaultPath: dossier('pictures'), properties: ['openDirectory', 'createDirectory'],
  })
  if (r.canceled) return null
  for (const f of fichiers) {
    // Une image déjà présente n'est jamais remplacée : la nouvelle prend un numéro.
    for (let k = 1; ; k++) {
      const nom = k > 1 ? f.nom.replace(/\.jpg$/, ` (${k}).jpg`) : f.nom
      try { await fs.writeFile(path.join(r.filePaths[0], nom), Buffer.from(f.octets), { flag: 'wx' }); break } catch (err) { if (err.code !== 'EEXIST') throw err }
    }
  }
  return path.basename(r.filePaths[0])
})
gerer('pdf', async (e, nom) => {
  const f = await demander(e, nom, 'pdf')
  if (!f) return null
  const w = BrowserWindow.fromWebContents(e.sender)
  // La couleur de fond de la fenêtre déborde sinon dans les marges du PDF.
  w.setBackgroundColor('#ffffff')
  try {
    await fs.writeFile(f, await e.sender.printToPDF({ printBackground: true, preferCSSPageSize: true }))
  } finally { w.setBackgroundColor(FOND) }
  void shell.openPath(f)
  return path.basename(f)
})

function ouvrir() {
  const f = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1024, minHeight: 640, show: false, backgroundColor: FOND, title: 'Atelier Van',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  })
  f.removeMenu()
  f.once('ready-to-show', () => { if (!process.env.ATELIER_TEST) f.maximize(); f.show() })
  // Aucune page ne s'ouvre dans l'application. Seuls les sites officiels français partent dans le navigateur.
  f.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/([\w-]+\.)+gouv\.fr\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  f.webContents.on('will-navigate', (e) => e.preventDefault())
  void f.loadURL(`${ORIGINE}/index.html`)
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    const [f] = BrowserWindow.getAllWindows()
    if (f) { if (f.isMinimized()) f.restore(); f.focus() }
  })
  app.whenReady().then(() => {
    protocol.handle('app', (req) => {
      const u = new URL(req.url)
      const c = path.normalize(path.join(DIST, decodeURIComponent(u.pathname)))
      if (u.host !== 'atelier' || !c.startsWith(DIST + path.sep)) return new Response('Refusé', { status: 403 })
      return net.fetch(pathToFileURL(c).toString())
    })
    session.defaultSession.setPermissionRequestHandler((_w, p, ok) => ok(p === 'clipboard-sanitized-write'))
    brancherClaude(gerer)
    brancherMaj(gerer)
    ouvrir()
  })
  app.on('window-all-closed', () => app.quit())
}
