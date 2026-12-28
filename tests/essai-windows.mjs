// Essai de bout en bout sur l'application installée : pose d'un meuble, atelier, découpe, reprise après redémarrage.
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { _electron } from 'playwright-core'

const profil = mkdtempSync(path.join(tmpdir(), 'atelier-'))
const erreurs = []
async function ouvrir() {
  const app = await _electron.launch({
    executablePath: process.argv[2], env: { ...process.env, ATELIER_TEST: '1' },
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--user-data-dir=${profil}`, ...process.argv.slice(3)],
  })
  const page = await app.firstWindow()
  page.on('pageerror', (e) => erreurs.push(e.message))
  await page.waitForSelector('.carte', { timeout: 60000 })
  return { app, page }
}

let { app, page } = await ouvrir()
await page.locator('.carte', { hasText: 'Bloc cuisine' }).click()
await page.waitForTimeout(3000)
await page.screenshot({ path: 'essai-vehicule.png' })
await page.locator('.ouverture button', { hasText: 'Ouvrir' }).first().click()
await page.waitForTimeout(1500)
await page.screenshot({ path: 'essai-tiroir.png' })
assert.equal(await page.locator('.ouverture button', { hasText: 'Fermer' }).count(), 1, 'le tiroir doit être ouvert')
await page.locator('button', { hasText: 'Modifier les pièces' }).click()
await page.locator('.liste button', { hasText: 'Plan de travail' }).click()
await page.waitForTimeout(1000)
await page.screenshot({ path: 'essai-atelier.png' })
await page.locator('button', { hasText: 'Mettre à jour' }).click()
await page.locator('nav button', { hasText: 'Bois' }).click()
await page.waitForSelector('.feuille svg', { timeout: 30000 })
await page.screenshot({ path: 'essai-decoupe.png' })
await page.waitForTimeout(1500)
await app.close()

;({ app, page } = await ouvrir())
assert.equal(await page.locator('.liste button', { hasText: 'Bloc cuisine' }).count(), 1, 'le projet doit être repris au redémarrage')
await app.close()
assert.deepEqual(erreurs, [])
console.log('Essai réussi')
