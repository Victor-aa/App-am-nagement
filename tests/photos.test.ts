import { readFileSync } from 'node:fs'
import { PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { boites, FORMATS, pixels, portesTraversees, PRISES, regardDe, type Boite } from '../src/modele/photos'
import type { Vehicule } from '../src/modele/types'

const { vehicules } = JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8')) as { vehicules: Vehicule[] }

/** Vrai si toute la boîte est dans l'image. */
function dansLImage(id: string, v: Vehicule, aspect: number, b: Boite, meubles: Boite | null = null) {
  const r = regardDe(id, v, aspect, meubles), c = new PerspectiveCamera(r.angle, aspect, 50, 60000)
  c.position.set(...r.oeil)
  c.lookAt(...r.cible)
  c.updateMatrixWorld()
  return [0, 1, 2, 3, 4, 5, 6, 7].every((k) => {
    const p = new Vector3(...[0, 1, 2].map((a) => (k & (1 << a) ? b.max[a] : b.min[a])) as [number, number, number]).project(c)
    return Math.abs(p.x) <= 1.001 && Math.abs(p.y) <= 1.001 && p.z < 1
  })
}

describe('images du van', () => {
  it('montre le van entier et la zone aménagée, pour chaque véhicule et chaque format', () => {
    for (const v of vehicules) for (const f of FORMATS) {
      const { van, zone } = boites(v)
      for (const id of ['exterieur', 'laterale']) expect(dansLImage(id, v, f.l / f.h, van), `${v.id} ${f.id} ${id}`).toBe(true)
      for (const id of ['ouvert', 'dessus', 'meubles']) expect(dansLImage(id, v, f.l / f.h, zone), `${v.id} ${f.id} ${id}`).toBe(true)
    }
  })

  it('garde un tiroir sorti dans l’image et ouvre la porte qu’il traverse', () => {
    const v = vehicules[0], { zone } = boites(v)
    const m: Boite = { min: [-300, 0, zone.min[2] - 1000], max: [300, 600, 0] }
    for (const id of ['ouvert', 'arriere', 'laterale', 'dessus', 'exterieur', 'meubles']) expect(dansLImage(id, v, 16 / 9, m, m), id).toBe(true)
    expect(portesTraversees(v, m)).toEqual(['arriere'])
    expect(portesTraversees(v, zone)).toEqual([])
    expect(portesTraversees(v, null)).toEqual([])
  })

  it('place l’œil dans la hauteur du van à l’intérieur', () => {
    for (const v of vehicules) for (const id of ['dedans', 'cabine']) {
      const r = regardDe(id, v, 1)
      expect(r.dedans && r.oeil[1] > 500 && r.oeil[1] < v.chargement.hauteur, v.id).toBe(true)
    }
  })

  it('calcule la taille en pixels et des prises sans doublon', () => {
    expect(FORMATS.map((f) => pixels(f, 1920))).toEqual([[1920, 1080], [1920, 1280], [1920, 1920], [1536, 1920]])
    expect(new Set(PRISES.map((p) => p.nom)).size).toBe(PRISES.length)
  })
})
