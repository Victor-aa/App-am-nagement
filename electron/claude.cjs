// Liaison avec Claude : écoute du canal local, et inscription dans les réglages de Claude.
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs/promises')
const net = require('node:net')
const os = require('node:os')
const path = require('node:path')
const { TUYAU, lignes } = require('./tuyau.cjs')

const NOM = 'atelier-van'
const attentes = new Map()
let numero = 0
let pret
const fenetrePrete = new Promise((ok) => { pret = ok })

async function transmettre({ outil, args }) {
  await fenetrePrete
  const [f] = BrowserWindow.getAllWindows()
  if (!f) throw new Error('La fenêtre de l’application est fermée.')
  const id = ++numero
  return new Promise((ok) => {
    attentes.set(id, ok)
    f.webContents.send('claude:demande', id, outil, args)
  })
}

function ecouter() {
  const serveur = net.createServer((s) => {
    s.on('error', () => {})
    lignes(s, async (l) => {
      let r
      try { r = await transmettre(JSON.parse(l)) } catch (e) { r = { erreur: e.message } }
      if (!s.destroyed) s.write(`${JSON.stringify(r)}\n`)
    })
  })
  serveur.on('error', (e) => console.error('Liaison avec Claude indisponible', e))
  // Une seule instance de l'application tourne : un fichier déjà là vient d'un arrêt brutal.
  const debut = process.platform === 'win32' ? Promise.resolve() : fs.rm(TUYAU, { force: true })
  void debut.then(() => serveur.listen(TUYAU))
  app.on('will-quit', () => serveur.close())
}

const existe = (c) => fs.access(c).then(() => true, () => false)

/** Réglages à compléter : Claude Code, puis Claude pour ordinateur, dont l'emplacement dépend de l'installation. */
async function reglages() {
  const l = [{ fichier: path.join(os.homedir(), '.claude.json'), type: 'stdio' }]
  const dossiers = [path.join(process.env.APPDATA ?? app.getPath('appData'), 'Claude')]
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local')
    for (const paquet of ['Claude_pzs8sxrjxfjjc', 'AnthropicPBC.Claude_fnn82j28hfe8t'])
      dossiers.push(path.join(local, 'Packages', paquet, 'LocalCache', 'Roaming', 'Claude'), path.join(local, 'Claude-Data', paquet))
  }
  for (const d of dossiers) if (await existe(d)) l.push({ fichier: path.join(d, 'claude_desktop_config.json') })
  return l
}

const entree = () => ({
  command: process.execPath,
  args: [path.join(__dirname, 'relais.cjs')],
  env: { ELECTRON_RUN_AS_NODE: '1' },
})

async function lireReglage(fichier) {
  let t
  try { t = await fs.readFile(fichier, 'utf8') } catch (e) { if (e.code === 'ENOENT') return { texte: null, json: {} }; throw e }
  let json
  try { json = JSON.parse(t.replace(/^\uFEFF/, '') || '{}') } catch { json = null }
  const objet = (x) => x && typeof x === 'object' && !Array.isArray(x)
  // Un fichier que l'on ne sait pas lire n'est jamais réécrit.
  if (!objet(json) || (json.mcpServers !== undefined && !objet(json.mcpServers))) throw new Error(`Réglages de Claude illisibles, laissés tels quels : ${fichier}`)
  return { texte: t, json }
}

async function changer(f) {
  // Tout est lu avant la première écriture, pour ne pas s'arrêter au milieu.
  const lus = await Promise.all((await reglages()).map(async (r) => ({ ...r, ...(await lireReglage(r.fichier)) })))
  for (const { fichier, type, texte, json } of lus) {
    const serveurs = { ...json.mcpServers }
    f(serveurs, type)
    const n = JSON.stringify({ ...json, mcpServers: serveurs }, null, 2)
    if (JSON.stringify(json.mcpServers ?? {}) === JSON.stringify(serveurs)) continue
    if (texte !== null) await fs.writeFile(`${fichier}.avant-atelier-van`, texte, { mode: 0o600 })
    const tmp = `${fichier}.${process.pid}.tmp`
    await fs.writeFile(tmp, n, { mode: 0o600 })
    await fs.rename(tmp, fichier)
  }
}

async function etat() {
  const attendu = entree()
  const lus = await Promise.all((await reglages()).map((r) => lireReglage(r.fichier)))
  const relies = lus.filter(({ json }) => {
    const e = json.mcpServers?.[NOM]
    return e?.command === attendu.command && e.args?.[0] === attendu.args[0]
  }).length
  return { relie: relies === lus.length, ordinateur: lus.length > 1 }
}

exports.brancherClaude = (gerer) => {
  ecouter()
  gerer('claude:pret', () => pret())
  gerer('claude:reponse', (_e, id, r) => { attentes.get(id)?.(r); attentes.delete(id) })
  gerer('claude:etat', etat)
  gerer('claude:relier', async () => { await changer((s, type) => { s[NOM] = type ? { type, ...entree() } : entree() }); return etat() })
  gerer('claude:delier', async () => { await changer((s) => { delete s[NOM] }); return etat() })
}
