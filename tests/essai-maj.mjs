// Essai d'une vraie mise à jour sous Windows : une version ancienne, installée, trouve la nouvelle, l'installe et garde les données.
// node tests/essai-maj.mjs <Atelier Van.exe ancien, installé> <dossier de livraison de la nouvelle version>
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import { _electron } from 'playwright-core'

const [exe, livraison] = process.argv.slice(2)
const nouvelle = JSON.parse(readFileSync('package.json', 'utf8')).version
const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms))
const powershell = (c) => execFileSync('powershell', ['-NoProfile', '-Command', c], { encoding: 'utf8' }).trim()
const nomExe = path.basename(exe)
const ouverte = () => execFileSync('tasklist', ['/FI', `IMAGENAME eq ${nomExe}`, '/NH'], { encoding: 'utf8' }).includes(nomExe)
const fermerTout = () => { try { execFileSync('taskkill', ['/F', '/IM', nomExe], { stdio: 'ignore' }) } catch { /* déjà fermée */ } }

const servis = []
const serveur = createServer((q, r) => {
  const f = path.join(livraison, path.basename(decodeURIComponent(new URL(q.url, 'http://x').pathname)))
  if (!existsSync(f)) { r.writeHead(404).end(); return }
  servis.push(path.basename(f))
  r.writeHead(200, { 'content-length': statSync(f).size })
  createReadStream(f).pipe(r)
})
await new Promise((ok) => serveur.listen(0, '127.0.0.1', ok))
// L'ancienne version cherche ici au lieu de GitHub. Le reste est identique à l'application livrée.
const reglage = path.join(path.dirname(exe), 'resources', 'app-update.yml')
assert.match(readFileSync(reglage, 'utf8'), /provider: github/)
writeFileSync(reglage, `provider: generic\nurl: http://127.0.0.1:${serveur.address().port}\nupdaterCacheDirName: essai-maj\n`)

fermerTout()
// Même dossier de données qu'une utilisation normale : c'est lui que la mise à jour doit conserver.
const ouvrir = async () => {
  const app = await _electron.launch({ executablePath: exe, env: { ...process.env, ATELIER_TEST: '1' }, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await app.firstWindow()
  await page.waitForSelector('.carte', { timeout: 60000 })
  return { app, page }
}

let { app, page } = await ouvrir()
assert.equal(await app.evaluate(({ app: a }) => a.getVersion()), '0.0.1')
await page.locator('.carte', { hasText: 'Bloc cuisine' }).click()
await page.locator('button', { hasText: 'Modifier les pièces' }).click()
await page.locator('button', { hasText: 'Enregistrer dans ma bibliothèque' }).click()
await page.locator('.message', { hasText: 'dans ta bibliothèque' }).waitFor()
await page.locator('nav button', { hasText: 'Véhicule' }).click()

// Le relais de Claude tourne avec le même programme : il ne doit pas bloquer l'installation.
const relais = spawn(exe, [path.join(path.dirname(exe), 'resources', 'app.asar', 'electron', 'relais.cjs')], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['pipe', 'ignore', 'inherit'] })
await attendre(1000)
assert.equal(relais.exitCode, null, 'le relais doit tourner pendant la mise à jour')

const bouton = page.locator('.maj-prete')
await bouton.waitFor({ timeout: 180000 }).catch(async (e) => { await page.locator('.maj-version').click(); throw new Error(`${await page.locator('dialog').innerText()}\n${e.message}`) })
await bouton.click()
await page.screenshot({ path: 'essai-maj.png' })
// Modification de dernière seconde : elle doit être gardée elle aussi.
await page.keyboard.press('Escape')
await page.locator('.carte', { hasText: 'Bloc cuisine' }).first().click()
await bouton.click()
await page.locator('button', { hasText: 'Redémarrer et mettre à jour' }).click()

const versionInstallee = () => { try { return powershell(`(Get-Item '${exe}').VersionInfo.ProductVersion`) } catch { return '' } }
let version = ''
for (let i = 0; i < 90 && !version.startsWith(nouvelle); i++) { await attendre(2000); version = versionInstallee() }
assert.ok(version.startsWith(nouvelle), `version installée : ${version || 'aucune'}, attendue : ${nouvelle}`)
let rouverte = false
for (let i = 0; i < 60 && !rouverte; i++) { await attendre(1000); rouverte = ouverte() }
assert.ok(rouverte, 'l’application doit se rouvrir toute seule')
await attendre(5000)
fermerTout()
await attendre(1000)

;({ app, page } = await ouvrir())
assert.equal(await app.evaluate(({ app: a }) => a.getVersion()), nouvelle)
assert.equal(await page.locator('.maj-version').innerText(), nouvelle)
assert.equal(await page.locator('.liste button', { hasText: 'Bloc cuisine' }).count(), 2, 'l’aménagement doit être conservé')
const biblio = JSON.parse(readFileSync(path.join(await app.evaluate(({ app: a }) => a.getPath('userData')), 'donnees', 'meubles.json'), 'utf8'))
assert.equal(biblio.length, 1, 'la bibliothèque de meubles doit être conservée')
await page.screenshot({ path: 'essai-maj-apres.png' })
await app.close()
serveur.close()
serveur.closeAllConnections()
console.log(`Mise à jour réussie : 0.0.1 vers ${nouvelle}. Fichiers servis : ${servis.join(', ')}`)
