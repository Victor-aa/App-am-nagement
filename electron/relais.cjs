// Serveur MCP (stdio) lancé par Claude ou par un assistant vocal, avec le programme de l'application en mode Node.
// Il transmet chaque appel à l'application, et l'ouvre si elle est fermée.
const net = require('node:net')
const path = require('node:path')
const { spawn } = require('node:child_process')
// « --assistant » : outils réduits, pour un assistant vocal qui tourne avec un petit modèle local.
const { OUTILS, CONSIGNES } = require(process.argv.includes('--assistant') ? './outils-assistant.cjs' : './outils.cjs')
const { TUYAU, lignes } = require('./tuyau.cjs')

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
const envoyer = (m) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`)
const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms))

function demander(outil, args) {
  return new Promise((ok, ko) => {
    const s = net.connect(TUYAU)
    s.setTimeout(90000, () => s.destroy(new Error('L’application ne répond pas : une boîte de dialogue y est peut-être ouverte.')))
    s.on('connect', () => s.write(`${JSON.stringify({ outil, args })}\n`))
    s.on('error', ko)
    s.on('close', () => ko(new Error('L’application s’est fermée avant de répondre.')))
    lignes(s, (l) => { try { ok(JSON.parse(l)) } catch (e) { ko(e) } s.end() }, 64e6)
  })
}

const absente = (e) => ['ENOENT', 'ECONNREFUSED'].includes(e.code)

function lancerApplication() {
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  // Sous Windows, l'Explorateur ouvre l'application hors de l'environnement isolé de Claude :
  // sinon elle travaillerait sur une autre copie des données et se fermerait avec lui.
  const [programme, args] = process.platform === 'win32'
    ? [path.join(process.env.SystemRoot || 'C:\\Windows', 'explorer.exe'), [process.execPath]]
    : [process.execPath, process.env.ATELIER_ARGS ? JSON.parse(process.env.ATELIER_ARGS) : []]
  spawn(programme, args, { detached: true, stdio: 'ignore', env }).on('error', () => {}).unref()
}

let ouverture = null
async function appeler(outil, args) {
  try { return await demander(outil, args) } catch (e) { if (!absente(e)) throw e }
  ouverture ??= (async () => {
    lancerApplication()
    for (let i = 0; i < 90; i++) {
      await attendre(500)
      const ouvert = await new Promise((ok) => { const s = net.connect(TUYAU, () => { s.end(); ok(true) }); s.on('error', () => ok(false)) })
      if (ouvert) return
    }
    throw new Error('Atelier Van n’a pas pu être ouvert. Demande à l’utilisateur de l’ouvrir, puis réessaie.')
  })().finally(() => { ouverture = null })
  await ouverture
  return demander(outil, args)
}

async function traiter({ id, method, params }) {
  if (id === undefined || id === null) return
  if (method === 'initialize') {
    envoyer({ id, result: {
      protocolVersion: VERSIONS.includes(params?.protocolVersion) ? params.protocolVersion : VERSIONS[0],
      capabilities: { tools: {} }, serverInfo: { name: 'atelier-van', title: 'Atelier Van', version: '1.0.0' }, instructions: CONSIGNES,
    } })
  } else if (method === 'ping') envoyer({ id, result: {} })
  else if (method === 'tools/list') envoyer({ id, result: { tools: OUTILS } })
  else if (method === 'tools/call') {
    if (!OUTILS.some((o) => o.name === params?.name)) { envoyer({ id, error: { code: -32602, message: `Outil inconnu : ${params?.name}` } }); return }
    let r
    try { r = await appeler(params.name, params.arguments ?? {}) } catch (e) { r = { erreur: e.message } }
    const content = [{ type: 'text', text: r.erreur ?? r.texte }]
    if (r.image) content.push({ type: 'image', data: r.image, mimeType: 'image/png' })
    envoyer({ id, result: { content, isError: !!r.erreur } })
  } else envoyer({ id, error: { code: -32601, message: `Méthode inconnue : ${method}` } })
}

lignes(process.stdin, (l) => {
  let m
  try { m = JSON.parse(l) } catch { envoyer({ id: null, error: { code: -32700, message: 'JSON illisible' } }); return }
  void traiter(m)
}, 64e6)
process.stdin.on('end', () => process.exit(0))
