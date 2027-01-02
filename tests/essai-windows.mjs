// Essai de bout en bout sur l'application installée : pose d'un meuble, atelier, découpe, reprise après redémarrage.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { _electron } from 'playwright-core'

const profil = mkdtempSync(path.join(tmpdir(), 'atelier-'))
const erreurs = []
// Un dossier personnel à part : l'essai ne touche pas aux réglages de Claude de cet ordinateur.
const env = { ...process.env, ATELIER_TEST: '1', ATELIER_SANS_MAJ: '1', HOME: profil, USERPROFILE: profil, APPDATA: path.join(profil, 'appdata'), LOCALAPPDATA: path.join(profil, 'local') }
const bureau = path.join(profil, 'appdata', 'Claude')
mkdirSync(bureau, { recursive: true })
const reglage = path.join(profil, '.claude.json')
// Aménagement laissé par une version d'avant les projets : il doit devenir un projet.
const donnees = path.join(profil, 'donnees')
mkdirSync(donnees)
const { vehicules } = JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8'))
writeFileSync(path.join(donnees, 'reprise.json'), JSON.stringify({ version: 1, nom: 'Ancien Kangoo', vehicule: vehicules[0], instances: [], materiaux: [], reglages: { trait: 3, bord: 0 } }))
async function ouvrir() {
  const app = await _electron.launch({
    executablePath: process.argv[2], env,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--user-data-dir=${profil}`, ...process.argv.slice(3)],
  })
  const page = await app.firstWindow()
  // Sans carte graphique, une seule capture peut dépasser 30 secondes.
  page.setDefaultTimeout(90000)
  page.on('console', (m) => { if (m.type() === 'error') console.log('Console :', m.text()) })
  await app.evaluate(({ app: a }) => { a.on('child-process-gone', (_e, d) => console.log('Processus arrêté :', JSON.stringify(d))) })
  app.process().stdout.on('data', (d) => { if (String(d).includes('Processus arrêté')) console.log(String(d)) })
  page.on('pageerror', (e) => erreurs.push(e.message))
  await page.waitForSelector('.accueil', { timeout: 60000 })
  return { app, page }
}

/** Parle au serveur MCP comme le fait Claude, à partir de ce que l'application a inscrit dans ses réglages. */
async function claude(demandes, base = env, options = []) {
  const { command, args, env: propre } = JSON.parse(readFileSync(reglage, 'utf8')).mcpServers['atelier-van']
  const p = spawn(command, [...args, ...options], { env: { ...base, ...propre }, stdio: ['pipe', 'pipe', 'inherit'] })
  const lignes = createInterface({ input: p.stdout })[Symbol.asyncIterator]()
  const appel = async (id, method, params) => {
    p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
    const r = JSON.parse((await lignes.next()).value)
    assert.equal(r.id, id)
    return r.result
  }
  const init = await appel(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'essai', version: '1' } })
  assert.equal(init.protocolVersion, '2025-06-18')
  const { tools } = await appel(2, 'tools/list')
  assert.ok(options.length ? tools.every((o) => o.name.startsWith('van_')) : tools.length >= 10)
  const res = []
  for (const [k, [name, args]] of demandes.entries()) {
    const r = await appel(k + 3, 'tools/call', { name, arguments: args })
    assert.equal(r.isError, false, r.content[0].text)
    res.push(r.content)
  }
  p.stdin.end()
  await new Promise((ok) => p.on('exit', ok))
  return res
}

let { app, page } = await ouvrir()
await page.locator('.projet', { hasText: 'Ancien Kangoo' }).waitFor()
assert.ok(existsSync(path.join(donnees, 'reprise-ancienne.json')) && !existsSync(path.join(donnees, 'reprise.json')))
await page.locator('button', { hasText: 'Mentions légales et confidentialité' }).click()
await page.locator('dialog[open] button', { hasText: 'Licences' }).click()
await page.locator('dialog[open] button', { hasText: 'Lire le texte des licences' }).click()
await page.locator('.mentions-licences', { hasText: 'electron-updater' }).waitFor()
await page.screenshot({ path: 'essai-mentions.png' })
await page.locator('dialog[open] button[aria-label=Fermer]').click()
await page.locator('button', { hasText: 'Nouveau projet' }).click()
await page.locator('input[type=search]').fill('kangoo maxi')
await page.locator('.vehicules li > button', { hasText: 'Maxi' }).click()
await page.locator('.vehicules li img').first().waitFor()
await page.screenshot({ path: 'essai-nouveau.png' })
// Un van absent de la liste, créé avec ses cotes.
await page.locator('button', { hasText: 'Entrer mes cotes' }).click()
await page.locator('dialog .cote-champ', { hasText: 'Longueur' }).first().locator('input').fill('2300')
await page.locator('dialog input').first().fill('Van à moi')
await page.locator('dialog h4').first().click()
await page.waitForTimeout(1500)
await page.screenshot({ path: 'essai-cotes.png' })
await page.locator('dialog button', { hasText: 'Créer ce van' }).click()
await page.locator('.fiche b', { hasText: 'Van à moi' }).waitFor()
await page.locator('.fiche .champ input').fill('Essai')
await page.locator('button', { hasText: 'Créer le projet' }).click()
await page.waitForSelector('.carte')
assert.match(await page.locator('.plaque').innerText(), /2\s300/)

writeFileSync(reglage, JSON.stringify({ autre: 1, mcpServers: { voisin: { command: 'x' } } }))
await page.locator('header button', { hasText: 'Claude' }).click()
await page.locator('button', { hasText: 'Relier Claude' }).click({ timeout: 15000 }).catch(async (e) => { throw new Error(`${await page.locator('dialog').innerText()}\n${e.message}`) })
await page.locator('text=Claude est relié').waitFor()
await page.screenshot({ path: 'essai-claude.png' })
await page.locator('dialog button', { hasText: 'Fermer' }).click()
const inscrit = JSON.parse(readFileSync(reglage, 'utf8'))
assert.equal(inscrit.autre, 1)
assert.ok(JSON.parse(readFileSync(path.join(bureau, 'claude_desktop_config.json'), 'utf8')).mcpServers['atelier-van'])
assert.ok(inscrit.mcpServers.voisin && existsSync(`${reglage}.avant-atelier-van`))
const [, cree, ouvert] = await claude([['voir_amenagement', {}], ['creer_meuble', {
  nom: 'Niche de Claude', destination: 'les_deux', quincaillerie: [{ nom: 'Vis 4 × 40 mm', quantite: 8 }],
  pieces: [
    { nom: 'Côté gauche', genre: 'panneau', materiau: 'bouleau15', taille: [15, 400, 300], pos: [0, 0, 0] },
    { nom: 'Côté droit', genre: 'panneau', materiau: 'bouleau15', taille: [15, 400, 300], pos: [485, 0, 0] },
    { nom: 'Dessous', genre: 'panneau', materiau: 'bouleau15', taille: [470, 15, 300], pos: [15, 0, 0] },
    { nom: 'Dessus', genre: 'panneau', materiau: 'bouleau15', taille: [470, 15, 300], pos: [15, 385, 0] },
    { nom: 'Porte', genre: 'panneau', materiau: 'bouleau15', taille: [500, 400, 15], pos: [0, 0, 300] },
  ],
  ouvertures: [{ nom: 'Porte', sens: 'gauche', pieces: ['Porte'] }],
}], ['voir_image', { ouvert: true }]])
assert.deepEqual(JSON.parse(cree[0].text).anomalies, [])
writeFileSync('essai-claude-meuble.png', Buffer.from(cree[1].data, 'base64'))
writeFileSync('essai-claude-ouvert.png', Buffer.from(ouvert[1].data, 'base64'))
await page.locator('.carte', { hasText: 'Niche de Claude' }).waitFor()
await page.waitForTimeout(2000)
await page.screenshot({ path: 'essai-claude-vehicule.png' })
await page.keyboard.press('Control+z')
assert.equal(await page.locator('.liste button', { hasText: 'Niche de Claude' }).count(), 0, 'Ctrl+Z retire le meuble posé par Claude')

// L'assistant vocal passe par le même relais, avec ses outils réduits. La liste de courses se calcule dans un fil séparé.
const [resume, courses] = await claude([['van_resume', {}], ['van_question', { sujet: 'courses' }]], env, ['--assistant'])
assert.match(resume[0].text, /Projet ouvert : /)
assert.match(courses[0].text, /Total estimé|vide/)

await page.locator('.carte', { hasText: 'Bloc cuisine' }).click()
await page.waitForTimeout(3000)
await page.screenshot({ path: 'essai-vehicule.png' })
await page.locator('.ouverture button', { hasText: 'Ouvrir' }).first().click()
await page.waitForTimeout(1500)
await page.screenshot({ path: 'essai-tiroir.png' })
assert.equal(await page.locator('.ouverture button', { hasText: 'Fermer' }).count(), 1, 'le tiroir doit être ouvert')
for (const t of ['Ouvrir la porte latérale', 'Ouvrir les portes arrière', 'Fermer tous les meubles', 'Ouvrir tous les meubles']) await page.locator('.battants button', { hasText: t }).click()
await page.waitForTimeout(1500)
assert.equal(await page.locator('.battants button', { hasText: 'Fermer' }).count(), 3, 'portes du van et meubles doivent être ouverts')
await page.screenshot({ path: 'essai-portes.png' })
await page.locator('[aria-label="Point de vue"] button', { hasText: 'Intérieur' }).click()
await page.waitForTimeout(1000)
await page.screenshot({ path: 'essai-interieur.png' })
await page.locator('[aria-label="Point de vue"] button', { hasText: '3D' }).click()
// Espace maintenu et la souris qui bouge : les cotes du meuble choisi suivent, sans actionner le bouton « 3D » ni un meuble.
await page.waitForTimeout(1500)
const placeCote = () => page.locator('.toile .cote').first().evaluate((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y] })
const toile = await page.locator('.vue .toile').boundingBox()
const [mx, my] = [toile.x + toile.width / 2, toile.y + toile.height / 2]
await page.mouse.move(mx, my)
const avantDeplacement = await placeCote()
await page.keyboard.down('Space')
await page.mouse.move(mx + 80, my + 30, { steps: 4 })
await page.keyboard.up('Space')
await page.waitForTimeout(1500)
const apresDeplacement = await placeCote()
assert.ok(apresDeplacement[0] - avantDeplacement[0] > 40 && apresDeplacement[1] - avantDeplacement[1] > 10, `la vue doit suivre la souris : ${avantDeplacement} puis ${apresDeplacement}`)
await page.locator('[aria-label="Point de vue"] button', { hasText: '3D' }).click()
await page.locator('button', { hasText: 'Adapter à la paroi' }).click()
await page.locator('.panneau.droite', { hasText: 'Adapté à la paroi' }).waitFor()
await page.waitForTimeout(1000)
await page.screenshot({ path: 'essai-paroi.png' })
// Relevé de deux cotes, dont une lue en centimètres.
await page.locator('.mesurer').click()
await page.locator('button', { hasText: 'Entrer mes mesures' }).click()
await page.locator('.mesure-champ input').fill('228')
await page.keyboard.press('Enter')
await page.locator('.mesure-doute button').click()
await page.locator('dialog footer button[type=submit]').click()
await page.locator('.mesure-champ input').fill('1390')
await page.waitForTimeout(500)
await page.screenshot({ path: 'essai-mesure.png' })
await page.locator('.etapes button', { hasText: 'Résultat' }).click()
await page.locator('button', { hasText: 'Appliquer à mon van' }).click()
await page.locator('.mesurer.fait').waitFor()
assert.match(await page.locator('.plaque').innerText(), /2\s280 × .* × 1\s390/)
await page.waitForTimeout(1500)
await page.screenshot({ path: 'essai-mesure-appliquee.png' })
await page.locator('button', { hasText: 'Modifier les pièces' }).click()
await page.locator('.liste button', { hasText: 'Plan de travail' }).click()
await page.waitForTimeout(1000)
await page.screenshot({ path: 'essai-atelier.png' })
await page.locator('button', { hasText: 'Mettre à jour' }).click()
await page.locator('nav button', { hasText: 'Bois' }).click()
await page.waitForSelector('.feuille svg', { timeout: 30000 })
await page.screenshot({ path: 'essai-decoupe.png' })
await page.locator('.gabarit').first().waitFor()
await page.locator('.gabarits-feuille').screenshot({ path: 'essai-gabarits.png' })
await page.locator('nav button', { hasText: 'Montage' }).click()
await page.locator('.notice .principal:not([disabled])').waitFor({ timeout: 60000 })
assert.ok(await page.locator('.etape .dessin image').count() > 2, 'la notice doit être dessinée')
await page.screenshot({ path: 'essai-montage.png' })
await page.waitForTimeout(1500)
await app.close()

;({ app, page } = await ouvrir())
await page.locator('.projet img').first().waitFor()
await page.screenshot({ path: 'essai-accueil.png' })
assert.equal(await page.locator('.projet').count(), 2)
// Visite guidée : elle se passe dans un projet d'exemple, sans toucher aux deux autres.
const projets = () => Object.fromEntries(readdirSync(path.join(donnees, 'projets')).map((f) => [f, readFileSync(path.join(donnees, 'projets', f), 'utf8')]))
const avantVisite = projets()
// Comparaison : deux vues, des chiffres, et rien d'enregistré.
await page.locator('.accueil button', { hasText: 'Comparer' }).click()
await page.locator('.comparaison-attente').first().waitFor({ state: 'detached', timeout: 60000 })
await page.locator('.comparaison-chiffres .avantage').first().waitFor({ timeout: 30000 })
assert.equal(await page.locator('.comparaison .toile canvas').count(), 2)
await page.locator('.comparaison button', { hasText: 'Nuit' }).click()
await page.waitForTimeout(1500)
await page.screenshot({ path: 'essai-comparaison.png' })
await page.locator('button[aria-label="Retour aux projets"]').click()
await page.locator('.projet').first().waitFor()
assert.deepEqual(projets(), avantVisite, 'comparer ne change aucun projet')
await page.locator('button[aria-label="Guide"]').click()
await page.locator('dialog button', { hasText: 'Commencer la visite' }).click()
const suivant = () => page.locator('.guide-carte footer button').last().click()
await suivant()
await page.locator('[data-guide=ouvrir]').click()
await page.locator('.guide-fait').waitFor()
await suivant()
await page.locator('[data-guide=placardhaut]').click()
await page.locator('.guide-fait').waitFor()
await page.waitForTimeout(1500)
await page.screenshot({ path: 'essai-guide.png' })
await page.locator('button[aria-label="Quitter le guide"]').click()
await page.locator('button.marque').click()
await page.locator('.projet', { hasText: 'Exemple' }).waitFor()
const apresVisite = projets()
assert.equal(Object.keys(apresVisite).length, 3)
for (const [f, t] of Object.entries(avantVisite)) assert.equal(apresVisite[f], t, 'la visite ne change aucun autre projet')
await page.locator('.projet', { hasText: 'Essai' }).click()
await page.waitForSelector('.carte')
assert.equal(await page.locator('.liste button', { hasText: 'Bloc cuisine' }).count(), 1, 'le projet doit être repris au redémarrage')
// Images : une petite image par point de vue, puis une vraie image rangée dans un fichier.
await page.locator('[data-guide=images]').click()
await page.locator('.photos-prises img').nth(7).waitFor({ timeout: 120000 })
const photo = path.join(profil, 'van.jpg')
await app.evaluate(({ dialog }, filePath) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath }) }, photo)
await page.locator('button', { hasText: 'Enregistrer l’image' }).click()
// Sans carte graphique, l'image prend du temps ; un échec dit où elle en est.
await page.locator('.photos-message').waitFor({ timeout: 240000 }).catch(async (e) => { throw new Error(`${await page.locator('.photos progress').evaluateAll((l) => l.map((x) => x.value))} ${e.message}`) })
assert.match(await page.locator('.photos-message').innerText(), /van\.jpg/)
const jpeg = readFileSync(photo)
assert.ok(jpeg[0] === 0xff && jpeg[1] === 0xd8 && jpeg.length > 40000, 'l’image doit être un vrai JPEG')
await page.screenshot({ path: 'essai-images.png' })
await page.locator('dialog button[aria-label="Fermer"]').click()
await page.locator('[data-guide=verification] button', { hasText: 'Voir toute la vérification' }).click()
await page.locator('dialog .verif', { hasText: 'Ce qui est estimé' }).waitFor()
await page.screenshot({ path: 'essai-verification.png' })
await page.locator('dialog button', { hasText: 'Terminé' }).click()
await page.locator('button', { hasText: 'Saisir ma carte grise' }).click()
for (const [nom, kg] of [['ligne F.2', '2200'], ['ligne G.1', '2100']]) {
  await page.locator('dialog .cote-champ', { hasText: nom }).locator('input').fill(kg)
  await page.keyboard.press('Enter')
}
await page.locator('dialog .alertes', { hasText: 'Trop lourd' }).waitFor()
await page.screenshot({ path: 'essai-poids.png' })
await page.locator('dialog button', { hasText: 'Terminé' }).click()
await page.locator('[data-guide=electricite] button').first().click()
const appareils = page.locator('dialog select[aria-label="Ajouter un appareil"]')
await appareils.selectOption('induction')
await page.locator('dialog .alertes', { hasText: 'Plaque à induction' }).waitFor()
await page.locator('dialog button[aria-label="Retirer Plaque à induction"]').click()
await appareils.selectOption('autre')
await page.locator('dialog .conso .cote-champ', { hasText: 'Puissance, Autre appareil' }).locator('input').fill('400')
await page.keyboard.press('Enter')
await page.locator('dialog .total', { hasText: /40\d Wh/ }).waitFor()
await page.screenshot({ path: 'essai-electricite.png' })
await page.locator('dialog button', { hasText: 'Ajouter un panneau' }).click()
await page.locator('.message', { hasText: 'Panneau solaire et régulateur' }).waitFor()
await page.keyboard.press('Escape')
await page.locator('[data-guide=eaugaz] button').click()
await page.locator('dialog .cote-champ', { hasText: 'Jours à tenir' }).locator('input').fill('2')
await page.keyboard.press('Enter')
await page.screenshot({ path: 'essai-eau-gaz.png' })
await page.locator('dialog button', { hasText: 'Ajouter un réservoir d’eau propre' }).click()
await page.locator('.message', { hasText: 'eau propre' }).waitFor()
// Schéma électrique : ce qui manque s'ajoute, et le PDF en est un vrai.
await page.locator('[data-guide=onglet-notice]').click()
await page.locator('.liste button', { hasText: 'Schéma électrique' }).click()
await page.locator('svg.schema-elec').waitFor()
await page.locator('.a-ajouter li', { hasText: 'Batterie auxiliaire' }).locator('button').click()
await page.locator('svg.schema-elec .boite:not(.absent)', { hasText: 'Batterie lithium' }).waitFor()
await page.screenshot({ path: 'essai-schema.png' })
const schema = path.join(profil, 'schema.pdf')
await app.evaluate(({ dialog, shell }, filePath) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath }); shell.openPath = async () => '' }, schema)
await page.locator('button', { hasText: 'Exporter en PDF' }).click()
await page.locator('.message', { hasText: 'schema.pdf' }).waitFor()
assert.equal(readFileSync(schema).subarray(0, 5).toString(), '%PDF-')
await app.close()
if (process.platform === 'win32') {
  // Application fermée : le relais l'ouvre par l'Explorateur, avec le vrai dossier personnel.
  try { await claude([['voir_amenagement', {}]], process.env) } finally { try { execFileSync('taskkill', ['/F', '/IM', path.basename(process.argv[2])]) } catch { /* pas ouverte */ } }
}
assert.deepEqual(erreurs, [])
console.log('Essai réussi')
