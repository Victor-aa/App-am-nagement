import { EventEmitter } from 'node:events'
import { createRequire } from 'node:module'
import { expect, test, vi } from 'vitest'

const { suivreMaj } = createRequire(import.meta.url)('../electron/suivi-maj.cjs')

/** Imite electron-updater : `publiee` est la version en ligne, le téléchargement se termine à la main. */
function essai() {
  const m = Object.assign(new EventEmitter(), {
    publiee: '1.0.0', panne: false, installe: vi.fn(),
    quitAndInstall: (...a: unknown[]) => m.installe(...a),
    checkForUpdates: async () => {
      if (m.panne) { m.emit('error', new Error('hors ligne')); throw new Error('hors ligne') }
      m.emit(m.publiee === '1.0.0' ? 'update-not-available' : 'update-available', { version: m.publiee })
    },
    finir: () => m.emit('update-downloaded', { version: m.publiee }),
  })
  const etats: { phase: string; suivante?: string }[] = []
  return { m, etats, suivi: suivreMaj(m, '1.0.0', (e: { phase: string }) => etats.push(e)) }
}

test('une version sortie pendant que l’application est ouverte est trouvée à la recherche suivante', async () => {
  const { m, suivi } = essai()
  expect((await suivi.chercher()).phase).toBe('a-jour')
  m.publiee = '1.1.0'
  expect(await suivi.chercher()).toMatchObject({ phase: 'telechargement', suivante: '1.1.0' })
  m.finir()
  expect(suivi.etat()).toMatchObject({ phase: 'prete', suivante: '1.1.0' })
})

test('une version prête le reste, sauf si une plus récente sort', async () => {
  const { m, etats, suivi } = essai()
  m.publiee = '1.1.0'
  await suivi.chercher()
  m.finir()
  etats.length = 0
  await suivi.chercher()
  m.panne = true
  vi.spyOn(console, 'error').mockImplementationOnce(() => {})
  await suivi.chercher()
  expect(etats).toEqual([])
  expect(suivi.etat().phase).toBe('prete')
  m.panne = false
  m.publiee = '1.2.0'
  expect(await suivi.chercher()).toMatchObject({ phase: 'telechargement', suivante: '1.2.0' })
  expect(suivi.installer()).toBe(false)
  m.finir()
  expect(suivi.installer()).toBe(true)
  await new Promise((ok) => setImmediate(ok))
  expect(m.installe).toHaveBeenCalledWith(true, true)
})
