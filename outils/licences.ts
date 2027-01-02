// Réunit les licences des bibliothèques livrées avec l'application et le site : la plupart exigent que leur texte les accompagne.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'

/** Livré dans la page, et `electron-updater` dans l'application Windows. Leurs dépendances suivent toutes seules. */
const LIVREES = ['react', 'react-dom', 'three', 'zustand', 'lucide-react', 'polygon-clipping', '@fontsource-variable/hanken-grotesk', '@fontsource-variable/newsreader', 'electron-updater']
const MODULES = path.resolve('node_modules')

function texteDe(dossier: string): string {
  const f = readdirSync(dossier).find((n) => /^licen[cs]e/i.test(n))
  if (f) return readFileSync(path.join(dossier, f), 'utf8').trim()
  const lisezMoi = readdirSync(dossier).find((n) => /^readme/i.test(n))
  const fin = lisezMoi && /^#+\s*licen[cs]e\s*$([\s\S]+)/im.exec(readFileSync(path.join(dossier, lisezMoi), 'utf8'))?.[1].trim()
  return fin || ''
}

export function licencesTierces(): { noms: Set<string>; texte: string } {
  const noms = new Set<string>(), blocs: string[] = []
  const ajouter = (nom: string) => {
    if (noms.has(nom)) return
    noms.add(nom)
    const dossier = path.join(MODULES, nom)
    const p = JSON.parse(readFileSync(path.join(dossier, 'package.json'), 'utf8')) as { version: string; license?: string; dependencies?: Record<string, string>; author?: string | { name: string } }
    const auteur = typeof p.author === 'string' ? p.author : p.author?.name
    blocs.push(`${nom} ${p.version} (${p.license})\n\n${texteDe(dossier) || `Licence ${p.license}${auteur ? `, ${auteur}` : ''}. Texte non fourni par ses auteurs.`}`)
    for (const d of Object.keys(p.dependencies ?? {})) ajouter(d)
  }
  LIVREES.forEach(ajouter)
  const apache = path.join(MODULES, 'typescript', 'LICENSE')
  blocs.push(`Draco, fourni avec three.js (Apache-2.0)\nCopyright The Draco Authors, https://github.com/google/draco\n\n${readFileSync(existsSync(apache) ? apache : path.join(MODULES, 'playwright-core', 'LICENSE'), 'utf8').trim()}`)
  blocs.push('meshoptimizer, fourni avec three.js (MIT)\nCopyright (c) 2016-2026 Arseny Kapoulkine, https://github.com/zeux/meshoptimizer\nMême texte de licence MIT que three.js, ci-dessus.')
  blocs.push('Electron et Chromium (application Windows seulement)\nLeurs licences sont dans le dossier de l’application : LICENSE.electron.txt et LICENSES.chromium.html.')
  const filet = `\n\n${'='.repeat(72)}\n\n`
  return { noms, texte: `Atelier Van utilise ces bibliothèques, polices et outils. Merci à leurs auteurs.\n${filet.trimStart()}${blocs.join(filet)}\n` }
}

/** Ajoute `licences-tierces.txt` au site construit. La construction échoue si une bibliothèque livrée n'y figure pas. */
export const licences = (): Plugin => ({
  name: 'licences-tierces',
  apply: 'build',
  generateBundle(_o, paquet) {
    const { noms, texte } = licencesTierces()
    for (const f of Object.values(paquet)) if (f.type === 'chunk') for (const id of f.moduleIds) {
      const nom = /.*[\\/]node_modules[\\/]((?:@[^\\/]+[\\/])?[^\\/]+)/.exec(id)?.[1].replace('\\', '/')
      if (nom && !noms.has(nom)) this.error(`Ajouter « ${nom} » à LIVREES dans outils/licences.ts : sa licence doit accompagner l'application.`)
    }
    this.emitFile({ type: 'asset', fileName: 'licences-tierces.txt', source: texte })
  },
})
