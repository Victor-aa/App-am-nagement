// Essaie le compte en ligne dans un vrai navigateur, avec deux appareils et un faux service sur cet ordinateur.
// COMPTE_URL=http://localhost:4555 COMPTE_CLE=essai npx vite build --outDir dist-compte && node tests/essai-compte.mjs
import assert from 'node:assert/strict'
import { createReadStream, existsSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import { chromium } from 'playwright-core'

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.webp': 'image/webp' }
const dist = path.resolve('dist-compte')
const site = createServer((req, res) => {
  const f = path.join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'))
  if (!f.startsWith(dist) || !existsSync(f)) { res.writeHead(404).end(); return }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream' })
  createReadStream(f).pipe(res)
}).listen(0)

// Les mêmes réponses que Supabase, pour les seuls appels de l'application. Les droits sont essayés à part, dans comptes.sql.
const CODE = '123456'
let docs = new Map(), n = 0, jetons = 0, compte = true, panne = false
const valides = new Set(), renouvellements = new Set()
const ouvrirSession = () => {
  const a = `jeton-${++jetons}`, r = `suite-${jetons}`
  valides.add(a); renouvellements.add(r)
  return { access_token: a, refresh_token: r, expires_in: 3600, user: { id: 'u1', email: 'essai@exemple.fr' } }
}
const service = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), repondre = (s, c) => res.writeHead(s, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*' }).end(c === undefined ? undefined : JSON.stringify(c))
  if (req.method === 'OPTIONS') return repondre(204)
  if (panne) return repondre(503, {})
  let t = ''; for await (const m of req) t += m
  const corps = t ? JSON.parse(t) : null, q = (c) => u.searchParams.get(c)?.replace(/^(eq|is)\./, '')
  if (req.headers.apikey !== 'essai') return repondre(401, {})
  if (u.pathname === '/auth/v1/otp') return repondre(200, {})
  if (u.pathname === '/auth/v1/verify') return corps.token === CODE ? repondre(200, ouvrirSession()) : repondre(403, { error_code: 'otp_expired' })
  if (u.pathname === '/auth/v1/token') return renouvellements.delete(corps.refresh_token) ? repondre(200, ouvrirSession()) : repondre(400, {})
  if (!valides.has(req.headers.authorization?.slice(7))) return repondre(401, {})
  if (u.pathname === '/auth/v1/logout') return repondre(204)
  if (u.pathname === '/rest/v1/rpc/supprimer_compte') { docs = new Map(); compte = false; return repondre(204) }
  const id = q('id')
  if (req.method === 'POST') { if (docs.has(corps.id)) return repondre(409, {}); docs.set(corps.id, { ...corps, revision: ++n }); return repondre(201, [{ revision: n }]) }
  if (req.method === 'PATCH') { const d = docs.get(id); if (d?.revision !== +q('revision')) return repondre(200, []); docs.set(id, { ...d, ...corps, revision: ++n }); return repondre(200, [{ revision: n }]) }
  repondre(200, [...docs.values()].filter((d) => (!id || d.id === id) && (!u.searchParams.has('supprime') || !d.supprime)).slice(+(q('offset') ?? 0)))
}).listen(4555)

const adresse = `http://localhost:${site.address().port}/`
const nav = await chromium.launch({ ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chrome' }), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const erreurs = []
const appareil = async () => {
  const page = await (await nav.newContext({ viewport: { width: 1366, height: 768 } })).newPage()
  page.setDefaultTimeout(30000)
  page.on('pageerror', (e) => erreurs.push(e.message))
  page.on('dialog', (d) => d.accept())
  await page.goto(adresse)
  return page
}
const bouton = (p, name, exact = true) => p.getByRole('button', { name, exact })
const fermer = (p) => bouton(p.locator('dialog[open]'), 'Fermer').click()
const noms = async (p) => { await p.locator('.accueil').waitFor(); return p.locator('.projet b').allTextContents() }
const connecter = async (p, capture) => {
  await bouton(p, 'Se connecter').click()
  const d = p.locator('dialog[open]')
  if (capture) await p.screenshot({ path: 'essai-compte-connexion.png' })
  await d.getByLabel('Ton adresse e-mail').fill('essai@exemple.fr')
  await bouton(d, 'Recevoir un code').click()
  if (capture) {
    await d.getByLabel('Code reçu par e-mail').fill('000000')
    await bouton(d, 'Se connecter').click()
    await d.getByText('Ce code n’est pas le bon').waitFor()
    await p.screenshot({ path: 'essai-compte-code.png' })
  }
  await d.getByLabel('Code reçu par e-mail').fill('123 456')
  await bouton(d, 'Se connecter').click()
  await d.getByText('synchronisés').waitFor()
}
const synchroniser = async (p) => {
  await bouton(p, 'Mon compte').click()
  await bouton(p, 'Synchroniser maintenant').click()
  await p.waitForTimeout(300)
  await p.locator('dialog[open]').getByText('synchronisés').waitFor()
  await fermer(p)
}
const nommer = async (p, nom) => { await p.getByLabel('Nom du projet').fill(nom); await p.getByLabel('Nom du projet').press('Enter'); await p.waitForTimeout(150); await p.locator('.sauve', { hasText: 'Enregistré' }).waitFor() }
try {
  const pc = await appareil()
  await bouton(pc, 'Créer mon premier projet').click()
  await pc.locator('.vehicules li > button').first().click()
  await bouton(pc, 'Créer le projet').click()
  await pc.locator('.trois').waitFor()
  const aide = pc.locator('dialog[open]')
  if (await aide.count()) await bouton(aide, 'Fermer').first().click()
  await nommer(pc, 'Van A')
  await connecter(pc, true)
  await pc.screenshot({ path: 'essai-compte-connecte.png' })
  await fermer(pc)
  assert.equal(docs.size, 1)

  const tel = await appareil()
  await connecter(tel)
  await fermer(tel)
  assert.deepEqual(await noms(tel), ['Van A'])
  await tel.screenshot({ path: 'essai-compte-second.png' })

  // Jeton refusé : il est renouvelé sans rien demander. Le projet ouvert sur l'ordinateur suit celui du téléphone.
  valides.clear()
  await tel.locator('.projet').click()
  await nommer(tel, 'Van B')
  await synchroniser(tel)
  await synchroniser(pc)
  await pc.waitForFunction(() => document.querySelector('.barre-gauche input').value === 'Van B')

  // Modifié des deux côtés : les deux versions restent, et l'ordinateur continue dans la sienne.
  await pc.context().setOffline(true)
  await nommer(pc, 'Van pc'); await nommer(tel, 'Van tel')
  await synchroniser(tel)
  await pc.context().setOffline(false)
  await pc.waitForFunction(() => document.querySelector('.barre-gauche input').value === 'Van pc (autre version)')
  await bouton(pc, 'Projets').click()
  assert.deepEqual((await noms(pc)).sort(), ['Van pc (autre version)', 'Van tel'])

  // Un envoi part tout seul, et la connexion survit à un rechargement.
  await pc.reload()
  await bouton(pc, 'Mon compte').waitFor()
  await pc.locator('li', { hasText: 'autre version' }).getByRole('button', { name: 'Supprimer' }).click()
  await pc.waitForTimeout(5500)
  assert.equal([...docs.values()].filter((d) => d.supprime).length, 1)

  // Service en panne : dit clairement, rien n'est retiré.
  panne = true
  await bouton(pc, 'Mon compte').click()
  await pc.getByLabel('Retirer aussi').check()
  await bouton(pc, 'Se déconnecter').click()
  await pc.getByText('Rien n’a été retiré').waitFor()
  await pc.screenshot({ path: 'essai-compte-panne.png' })
  panne = false
  await bouton(pc, 'Se déconnecter').click()
  await pc.getByLabel('Ton adresse e-mail').waitFor()
  await fermer(pc)
  assert.deepEqual(await noms(pc), [])

  await connecter(pc)
  assert.deepEqual(await noms(pc), ['Van tel'])
  await bouton(pc, 'Supprimer mon compte').click()
  await bouton(pc, 'Oui, supprimer mon compte').click()
  await pc.getByLabel('Ton adresse e-mail').waitFor()
  assert.equal(compte, false)
  await fermer(pc)
  assert.deepEqual(await noms(pc), ['Van tel'])
  assert.deepEqual(erreurs, [])
  console.log('Compte essayé : connexion, deux appareils, conflit, panne, déconnexion et suppression.')
} catch (e) { console.error('Erreurs de la page :', erreurs); throw e } finally { await nav.close(); site.close(); service.close() }
