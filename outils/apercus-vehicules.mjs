// Dessine les images du choix de véhicule : node outils/apercus-vehicules.mjs [identifiant…]
// À refaire quand un GLB du catalogue change ou s'ajoute ; sans image, l'application la dessine elle-même.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const serveur = await (await createServer({ server: { port: 0 }, logLevel: 'error' })).listen()
const nav = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  const page = await nav.newPage(), voulus = process.argv.slice(2)
  await page.goto(`${serveur.resolvedUrls.local[0]}icone.svg`)
  mkdirSync('public/vehicules/apercus', { recursive: true })
  for (const v of JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8')).vehicules) {
    if (!v.fichier || (voulus.length && !voulus.includes(v.id))) continue
    const u = await page.evaluate(async (v) => {
      const { apercu } = await import('/src/scene/apercus.ts')
      return apercu(v, async () => (await fetch(`/vehicules/${v.fichier}`)).arrayBuffer())
    }, v)
    writeFileSync(`public/vehicules/apercus/${v.id}.webp`, Buffer.from(u.split(',')[1], 'base64'))
  }
} finally { await nav.close(); await serveur.close() }
