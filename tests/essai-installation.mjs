// Réinstalle l'application pendant que le relais de Claude tourne : une fois avec un relais seul, une fois avec un relais relancé sans cesse.
// node tests/essai-installation.mjs <installateur.exe> <dossier où l'application est déjà installée>
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import path from 'node:path'
import { lancerRelais } from './relais-claude.mjs'

const [installateur, dossier] = process.argv.slice(2)
const exe = path.join(dossier, 'Atelier Van.exe')
const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms))
const rates = []
for (const insistant of [false, true]) {
  const nom = insistant ? 'relais relancé sans cesse' : 'relais seul'
  const relais = lancerRelais(exe, insistant)
  await attendre(3000)
  assert.ok(relais.tourne(), 'le relais doit tourner avant l’installation')
  const debut = Date.now()
  const code = await new Promise((ok, ko) => spawn(installateur, ['/S', `/D=${dossier}`], { windowsVerbatimArguments: true }).on('exit', ok).on('error', ko))
  const duree = Math.round((Date.now() - debut) / 1000)
  relais.arreter()
  await attendre(1000)
  const complet = existsSync(exe) && statSync(exe).size > 1e6 && !existsSync(`${exe}.ancien`)
  console.log(`${nom} : code ${code}, ${duree} s, ${relais.relances()} relances, programme ${complet ? 'en place' : 'absent ou incomplet'}`)
  if (code !== 0 || !complet) rates.push(nom)
}
assert.deepEqual(rates, [])
