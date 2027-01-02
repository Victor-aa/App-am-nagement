// Essaie le site construit dans un vrai navigateur, servi dans un sous-dossier comme sur GitHub Pages.
// node tests/essai-site.mjs (CHROMIUM : chemin du navigateur, sinon Chrome installé)
import assert from 'node:assert/strict'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import { chromium, devices } from 'playwright-core'

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' }
const dist = path.resolve('dist')
let octets = 0
const serveur = createServer((req, res) => {
  const f = path.join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/van\//, '/').replace(/\/$/, '/index.html'))
  if (!f.startsWith(dist) || !existsSync(f)) { res.writeHead(404).end(); return }
  octets += statSync(f).size
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream' })
  createReadStream(f).pipe(res)
}).listen(0)
const adresse = `http://localhost:${serveur.address().port}/van/`
const nav = await chromium.launch({ ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chrome' }), env: { ...process.env, LC_ALL: 'C.UTF-8' }, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const erreurs = []
const surveiller = (page) => {
  page.setDefaultTimeout(30000)
  page.on('pageerror', (e) => erreurs.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') erreurs.push(m.text()) })
  page.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(adresse)) erreurs.push(`Appel extérieur : ${r.url()}`) })
  return page
}
try {
  const ctx = await nav.newContext({ viewport: { width: 1366, height: 768 }, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true })
  const page = surveiller(await ctx.newPage())
  const bouton = (t, p = page) => p.getByRole('button', { name: t })
  await page.goto(adresse)
  await bouton('Créer mon premier projet').waitFor()
  await page.screenshot({ path: 'essai-site-accueil.png' })
  await bouton('Mentions légales et confidentialité').click()
  const legal = page.locator('dialog[open]')
  await legal.getByText('GitHub, Inc.').waitFor()
  await page.screenshot({ path: 'essai-site-mentions.png' })
  for (const [onglet, texte] of [['Conditions d’utilisation', 'Vérifie avant de construire'], ['Confidentialité', 'Pas de compte']]) {
    await legal.getByRole('button', { name: onglet }).click()
    await legal.getByText(texte).waitFor()
  }
  await legal.getByRole('button', { name: 'Licences' }).click()
  await legal.getByRole('button', { name: 'Lire le texte des licences' }).click()
  await legal.getByText('Permission is hereby granted').waitFor()
  await legal.getByRole('button', { name: 'Fermer' }).click()
  await bouton('Créer mon premier projet').click()
  await page.locator('.vehicules .apercu img').nth(10).waitFor()
  await page.locator('.vehicules').evaluate((e) => e.scrollTo(0, 1e5))
  await page.waitForTimeout(800)
  assert.ok(octets < 15e6, `Le choix du véhicule charge ${Math.round(octets / 1e6)} Mo`)
  await page.locator('input[type=search]').fill('kangoo maxi')
  await page.locator('.vehicules li > button', { hasText: 'Maxi' }).click()
  await bouton('Créer le projet').click()
  await page.locator('.trois').waitFor()
  await page.keyboard.press('Escape')
  const fermer = page.locator('dialog[open]').getByRole('button', { name: 'Fermer' })
  if (await fermer.count()) await fermer.first().click()
  for (const m of ['cuisine', 'peignelong']) await page.locator(`.carte[data-guide="${m}"]`).click()
  await page.locator('.sauve', { hasText: 'Enregistré' }).waitFor()
  await page.screenshot({ path: 'essai-site-projet.png' })

  // « Tout me montrer » passe par toutes les étapes, chacune avec ce qu'elle désigne, même si un meuble est choisi.
  await page.locator('.panneau.droite').getByText('Déplier et ouvrir').or(page.locator('[data-guide=dimensions]')).first().waitFor()
  await bouton('Guide').click()
  await bouton('Tout me montrer').click()
  const carte = page.locator('.guide-carte'), total = Number((await carte.locator('header span').innerText()).split(' ').at(-1))
  assert.ok(total > 10)
  for (let n = 1; n <= total; n++) {
    await carte.locator('header span', { hasText: `${n} sur ${total}` }).waitFor()
    await page.locator('.guide-cadre:not([hidden])').waitFor()
    await carte.locator('.principal').click()
  }
  await carte.waitFor({ state: 'detached' })

  // Recharger la page retrouve le projet ouvert ; Précédent revient aux projets, Suivant y retourne.
  await page.reload()
  const liste = page.locator('.panneau.droite .liste li')
  await liste.nth(1).waitFor()
  await page.goBack()
  await page.locator('.projet').waitFor()
  await page.goForward()
  await liste.nth(1).waitFor()

  // Le PDF passe par l'impression du navigateur.
  await page.evaluate(() => { window.print = () => { window.imprime = document.title; dispatchEvent(new Event('afterprint')) } })
  await bouton('Bois et découpe').click()
  await bouton('Imprimer ou enregistrer en PDF').click()
  assert.match(await page.evaluate(() => window.imprime), /découpe$/)
  assert.equal(await page.title(), 'Atelier Van')

  await bouton('Partager').click()
  await bouton('Copier le lien').click()
  await bouton('Copié').waitFor()
  await page.screenshot({ path: 'essai-site-partage.png' })
  const telecharge = page.waitForEvent('download')
  await bouton('Enregistrer le fichier .van').click()
  assert.match((await telecharge).suggestedFilename(), /\.van$/)
  const lien = await page.evaluate(() => navigator.clipboard.readText())
  assert.ok(lien.startsWith(`${adresse}#visite=`) && lien.length < 2000, `Lien de ${lien.length} caractères`)

  // Un second onglet prend la main ; le premier le dit.
  const second = surveiller(await ctx.newPage())
  await second.goto(adresse)
  await second.locator('.projet').waitFor()
  await page.getByText('ouvert dans un autre onglet').waitFor()

  // La visite, sur le téléphone de quelqu'un d'autre.
  const tel = await nav.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 })
  const visite = surveiller(await tel.newPage())
  await visite.goto(lien)
  const attente = visite.locator('.visite-attente')
  await attente.waitFor({ state: 'detached' })
  await visite.screenshot({ path: 'essai-site-visite.png' })
  await bouton('Mentions légales et confidentialité', visite).tap()
  await visite.locator('dialog[open]').getByText('GitHub, Inc.').waitFor()
  await visite.screenshot({ path: 'essai-site-mentions-telephone.png' })
  await visite.locator('dialog[open]').getByRole('button', { name: 'Fermer' }).tap()
  await bouton('Intérieur', visite).tap()
  await bouton('Nuit', visite).tap()
  await visite.waitForTimeout(1500)
  await visite.screenshot({ path: 'essai-site-visite-interieur.png' })
  await bouton('2 éléments', visite).tap()
  assert.equal(await visite.locator('.visite-liste li').count(), 2)
  await visite.screenshot({ path: 'essai-site-visite-liste.png' })
  await bouton('Faire ma version', visite).tap()

  // La copie s'aménage au doigt : volets, meuble posé puis déplacé, zoom à deux doigts qui ne le bouscule pas.
  const volet = (t) => visite.locator('.barre-volets').getByRole('button', { name: t, exact: true })
  await volet('Mon van').tap()
  assert.equal(await visite.locator('.panneau.droite .liste li').filter({ hasText: 'kg' }).count(), 2)
  await volet('Meubles').tap()
  await visite.locator('.carte[data-guide="placardhaut"]').tap()
  await volet('Réglages').waitFor()
  assert.equal(await visite.locator('.panneau:visible').count(), 0, 'Le volet se ferme quand un meuble est posé')
  const place = () => visite.locator('.panneau.droite .section', { hasText: 'Hauteur de pose' }).locator('input').evaluateAll((l) => l.map((i) => i.value).join(' | '))
  const cdp = await tel.newCDPSession(visite)
  const doigts = (type, ...p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y], id) => ({ x, y, id })) })
  await visite.getByRole('button', { name: 'Dessus' }).tap()
  await visite.waitForTimeout(800)
  await visite.screenshot({ path: 'essai-site-mobile.png' })
  const toile = await visite.locator('.toile').boundingBox()
  const depart = await place()
  // Le meuble choisi est cerné de ses cotes : on cherche où il se laisse prendre.
  let prise = null
  for (let y = toile.y + 130; !prise && y < toile.y + toile.height - 150; y += 24) for (let x = 70; !prise && x < 330; x += 24) {
    await doigts('touchStart', [x, y])
    for (let k = 1; k <= 4; k++) await doigts('touchMove', [x + 8 * k, y])
    await doigts('touchEnd')
    await visite.waitForTimeout(60)
    if (await place() !== depart) prise = [x + 32, y]
  }
  assert.ok(prise, 'Le meuble choisi se déplace au doigt')
  const avantZoom = await place()
  await doigts('touchStart', prise)
  await doigts('touchStart', prise, [prise[0], prise[1] + 60])
  for (let k = 1; k <= 5; k++) await doigts('touchMove', [prise[0], prise[1] - 8 * k], [prise[0], prise[1] + 60 + 8 * k])
  await doigts('touchEnd')
  await visite.waitForTimeout(300)
  assert.equal(await place(), avantZoom, 'Zoomer ne déplace pas le meuble')
  for (const o of ['Bois et découpe', 'Montage', 'Véhicule']) {
    await bouton(o, visite).tap()
    await visite.waitForTimeout(300)
    assert.ok(await visite.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `« ${o} » tient dans la largeur`)
  }
  await tel.close()

  const coupe = surveiller(await ctx.newPage())
  const avant = erreurs.length
  await coupe.goto(lien.slice(0, -40))
  await coupe.getByText('Cette visite ne s’ouvre pas').waitFor()
  erreurs.length = avant
  assert.deepEqual(erreurs, [])
  console.log(`Site essayé : ${Math.round(octets / 1e5) / 10} Mo chargés, lien de ${lien.length} caractères.`)
} catch (e) { console.error('Erreurs de la page :', erreurs); throw e } finally { await nav.close(); serveur.close() }
