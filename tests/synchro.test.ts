import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/plateforme', () => ({ pont: {}, lireJson: async () => null, ecrireJson: async () => {} }))
import { ErreurCompte, type Depot } from '../src/compte/service'
import { carnetVide, synchroniser, type Appareil, type Carnet, type Codage } from '../src/compte/synchro'

const codage: Codage = { ecrire: async (t) => btoa(t), lire: async (t) => atob(t) }
/** Même règle que la base : la révision vient du serveur et une écriture en retard est refusée. */
function serveur() {
  const lignes = new Map<string, { revision: number; contenu: string; supprime: boolean }>()
  let n = 0
  const depot: Depot = {
    lister: async () => [...lignes].map(([id, l]) => ({ id, revision: l.revision, supprime: l.supprime })),
    lire: async (id) => { const l = lignes.get(id); return l && !l.supprime ? l : null },
    ecrire: async (id, contenu, revision) => {
      if (revision === null ? lignes.has(id) : lignes.get(id)?.revision !== revision) return null
      lignes.set(id, { revision: ++n, contenu: contenu ?? '', supprime: contenu === null })
      return n
    },
  }
  return { lignes, depot }
}
class Poste implements Appareil {
  docs = new Map<string, string>()
  carnet: Carnet = carnetVide('u')
  occupe = new Set<string>()
  pendant: (() => void) | null = null
  constructor(private depot: Depot) {}
  lire = async () => new Map(this.docs)
  relire = (id: string) => this.docs.get(id)
  libre = (id: string) => !this.occupe.has(id)
  verifier = (_: string, c: string) => { JSON.parse(c) }
  recevoir = async (id: string, c: string) => { this.docs.set(id, c) }
  retirer = async (id: string) => { this.docs.delete(id) }
  separer = async (id: string) => { this.docs.set(`${id}-autre`, this.docs.get(id)!) }
  garder = async (c: Carnet) => { this.carnet = structuredClone(c) }
  mettre(id: string, v: unknown) { this.docs.set(id, JSON.stringify({ v })) }
  supprimer(id: string) { this.docs.delete(id); this.carnet.supprimes.push(id) }
  synchro = (depot = this.depot) => synchroniser(this, depot, codage, this.carnet, () => true)
  v = (id: string) => (this.docs.has(id) ? JSON.parse(this.docs.get(id)!).v : undefined)
}
let s: ReturnType<typeof serveur>, pc: Poste, tel: Poste
beforeEach(() => { s = serveur(); pc = new Poste(s.depot); tel = new Poste(s.depot) })

describe('synchronisation', () => {
  it('copie d’un appareil à l’autre, puis suit les changements et les suppressions', async () => {
    pc.mettre('projet/a', 1); await pc.synchro(); await tel.synchro()
    expect(tel.v('projet/a')).toBe(1)
    tel.mettre('projet/a', 2); await tel.synchro(); await pc.synchro()
    expect(pc.v('projet/a')).toBe(2)
    expect(await pc.synchro()).toMatchObject({ envoyes: 0, recus: 0, separes: 0 })
    pc.supprimer('projet/a'); await pc.synchro(); await tel.synchro()
    expect(tel.docs.size).toBe(0)
    await tel.synchro(); await pc.synchro()
    expect(pc.docs.size + tel.docs.size).toBe(0)
  })
  it('garde les deux versions quand les deux appareils ont changé', async () => {
    pc.mettre('projet/a', 1); await pc.synchro(); await tel.synchro()
    pc.mettre('projet/a', 'pc'); tel.mettre('projet/a', 'tel')
    await pc.synchro()
    expect((await tel.synchro()).separes).toBe(1)
    await pc.synchro()
    for (const p of [pc, tel]) expect([p.v('projet/a'), p.v('projet/a-autre')]).toEqual(['pc', 'tel'])
  })
  it('ne fait pas de copie si les deux versions sont identiques', async () => {
    pc.docs.set('projet/a', JSON.stringify({ modifie: 1, v: 1 })); tel.docs.set('projet/a', JSON.stringify({ modifie: 2, v: 1 }))
    await pc.synchro(); await tel.synchro(); await tel.synchro()
    expect(tel.docs.size).toBe(1)
    expect(s.lignes.size).toBe(1)
  })
  it('préfère une modification à une suppression', async () => {
    pc.mettre('projet/a', 1); await pc.synchro(); await tel.synchro()
    pc.supprimer('projet/a'); tel.mettre('projet/a', 2)
    await tel.synchro(); await pc.synchro()
    expect(pc.v('projet/a')).toBe(2)
    tel.supprimer('projet/a'); pc.mettre('projet/a', 3)
    await tel.synchro(); await pc.synchro(); await tel.synchro()
    expect(tel.v('projet/a')).toBe(3)
  })
  it('reprend un fichier disparu sans demande de suppression', async () => {
    pc.mettre('projet/a', 1); await pc.synchro()
    pc.docs.clear(); await pc.synchro()
    expect(pc.v('projet/a')).toBe(1)
  })
  it('laisse en place le projet dont le meuble est en cours, et n’écrase pas une modification faite pendant l’échange', async () => {
    pc.mettre('projet/a', 1); await pc.synchro(); await tel.synchro()
    pc.mettre('projet/a', 2); await pc.synchro()
    tel.occupe.add('projet/a'); await tel.synchro()
    expect(tel.v('projet/a')).toBe(1)
    tel.occupe.clear()
    let une = true
    await tel.synchro({ ...s.depot, lire: async (id) => { const d = await s.depot.lire(id); if (une) { une = false; tel.mettre(id, 'en route') } return d } })
    expect([tel.v('projet/a'), tel.v('projet/a-autre')]).toEqual([2, 'en route'])
  })
  it('garde une suppression faite pendant l’envoi', async () => {
    pc.mettre('projet/a', 1)
    let une = true
    await pc.synchro({ ...s.depot, ecrire: async (...a) => { const r = await s.depot.ecrire(...a); if (une) { une = false; pc.supprimer('projet/a') } return r } })
    await pc.synchro()
    expect(pc.docs.size).toBe(0)
    expect(s.lignes.get('projet/a')!.supprime).toBe(true)
  })
  it('envoie les autres documents quand l’un est trop gros, puis le dit', async () => {
    pc.mettre('projet/gros', 1); pc.mettre('projet/b', 1)
    const depot: Depot = { ...s.depot, ecrire: async (id, ...r) => { if (id.endsWith('gros')) throw new ErreurCompte('plein'); return s.depot.ecrire(id, ...r) } }
    await expect(pc.synchro(depot)).rejects.toThrow('trop gros')
    expect([...s.lignes.keys()]).toEqual(['projet/b'])
  })
  it('saute un document illisible sans toucher à la version d’ici', async () => {
    pc.mettre('projet/a', 1)
    s.lignes.set('projet/a', { revision: 9, contenu: btoa('{'), supprime: false })
    const erreur = console.error; console.error = () => {}
    expect((await pc.synchro()).illisibles).toBe(1)
    console.error = erreur
    expect([...pc.docs.keys()]).toEqual(['projet/a'])
  })
})
