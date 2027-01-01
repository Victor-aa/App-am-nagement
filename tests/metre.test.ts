import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { largeurA } from '../src/modele/controles'
import { coque, croix, detail, directionDepuis, espaceLibre, longueurDe, nommer } from '../src/modele/metre'
import type { V3, Vehicule } from '../src/modele/types'

const { vehicules } = JSON.parse(readFileSync(new URL('../public/vehicules/catalogue.json', import.meta.url), 'utf8')) as { vehicules: Vehicule[] }
const v = vehicules.find((x) => x.id === 'renault-kangoo-2-maxi')!, c = v.chargement
const V = (...p: V3) => new THREE.Vector3(...p)
const meuble = (min: V3, max: V3) => {
  const b = new THREE.Box3(V(...min), V(...max)), m = new THREE.Mesh(new THREE.BoxGeometry(...b.getSize(V(0, 0, 0)).toArray()))
  b.getCenter(m.position)
  m.updateMatrixWorld(true)
  return m
}

describe('espace libre depuis le point visé', () => {
  it('donne la hauteur sous plafond, la largeur et la longueur de chaque van', () => {
    for (const x of vehicules) {
      const g = coque(x), { hauteur, longueur } = x.chargement, y = hauteur * 0.6
      const h = espaceLibre(V(3, 0, 7), V(0, 1, 0), [g], 'plancher')!
      expect([h.nom, Math.round(longueurDe(h))], x.id).toEqual(['Hauteur sous plafond', Math.round(hauteur)])
      const l = espaceLibre(V(largeurA(x, y) / 2, y, 7), V(-1, 0, 0), [g], 'paroi')!
      expect(l.nom).toBe('Largeur libre')
      expect(longueurDe(l)).toBeCloseTo(largeurA(x, y), 0)
      expect(longueurDe(espaceLibre(V(3, y, -longueur / 2), V(0, 0, 1), [g])!)).toBeCloseTo(longueur, 0)
    }
  })
  it('s’arrête au premier meuble, et mesure au-dessus de lui', () => {
    const g = coque(v), m = meuble([-300, 0, -200], [300, 700, 200])
    expect(longueurDe(espaceLibre(V(0, 700, 0), V(0, 1, 0), [g, m])!)).toBeCloseTo(c.hauteur - 700, 0)
    const t = espaceLibre(V(0, 300, -c.longueur / 2), V(0, 0, 1), [g, m])!
    expect([t.nom, Math.round(longueurDe(t))]).toEqual(['Longueur libre', Math.round(c.longueur / 2 - 200)])
  })
  it('dit quand la paroi qui penche arrête la mesure avant le plafond', () => {
    const x = largeurA(v, 0) / 2 - 20, t = espaceLibre(V(x, 0, 700), V(0, 1, 0), [coque(v)], 'plancher')!
    expect(t.nom).toBe('Hauteur jusqu’à la paroi')
    expect(longueurDe(t)).toBeLessThan(c.hauteur)
    expect(croix(v, 2, [x, v.passagesRoue!.hauteur + 60, 0], [])[1].nom).toBe('Hauteur jusqu’à la paroi')
  })
  it('ne voit pas les parois de dehors', () => {
    const t = new THREE.Raycaster(V(3, 5000, 7), V(0, -1, 0)).intersectObject(coque(v), true)
    expect(t.map((x) => x.object.name)).toEqual(['plancher'])
  })
  it('mesure droit depuis une paroi qui penche, de biais depuis un meuble tourné', () => {
    expect(directionDepuis(V(-0.9, -0.3, 0.1).normalize(), true).toArray()).toEqual([-1, 0, 0])
    expect(directionDepuis(V(1, 0, 1).normalize(), false).x).toBeCloseTo(Math.SQRT1_2)
  })
})

describe('mesures en vue de face', () => {
  const cotes = (l: ReturnType<typeof croix>) => l.map((t) => [t.nom, Math.round(longueurDe(t))])
  it('de côté : hauteur sous plafond et longueur, raccourcies par un meuble', () => {
    expect(cotes(croix(v, 0, [0, 900, 0], []))).toEqual([['Hauteur sous plafond', Math.round(c.hauteur)], ['Longueur libre', Math.round(c.longueur)]])
    const m = { min: [-300, 0, 100] as V3, max: [300, 700, 500] as V3 }
    expect(cotes(croix(v, 0, [0, 300, 0], [m]))).toEqual([['Hauteur sous plafond', Math.round(c.hauteur)], ['Longueur libre', Math.round(c.longueur / 2 + 100)]])
    expect(cotes(croix(v, 0, [0, 900, 300], [m]))[0]).toEqual(['Hauteur libre', Math.round(c.hauteur - 700)])
    expect(cotes(croix(v, 0, [0, 300, 300], [m]))).toEqual([['Hauteur du meuble', 700], ['Longueur du meuble', 400]])
  })
  it('de dessus et de l’arrière, tient compte des passages de roue', () => {
    const r = v.passagesRoue!, entre = Math.round(c.largeur - 2 * r.largeur)
    expect(cotes(croix(v, 1, [0, 0, r.z], []))[0]).toEqual(['Largeur libre', entre])
    expect(cotes(croix(v, 2, [0, 10, 0], []))[0]).toEqual(['Largeur libre', entre])
    expect(cotes(croix(v, 2, [0, r.hauteur + 50, 0], []))[0][1]).toBeGreaterThan(entre)
  })
  it('ne mesure rien hors du van', () => expect(croix(v, 0, [0, c.hauteur + 200, 0], [])).toEqual([]))
})

it('détaille une distance en biais', () => {
  const t = { a: [0, 0, 0] as V3, b: [300, 400, 0] as V3, nom: 'Distance' }
  expect([longueurDe(t), detail(t).map((d) => d.valeur)]).toEqual([500, [300, 400]])
  expect(nommer([0, 0, 0], [0, 400, 0])).toBe('Hauteur')
  expect(detail({ ...t, b: [0, 400, 0] })).toEqual([])
})
