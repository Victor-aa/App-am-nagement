import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { axeMonde, boiteInstance, coller, collerAngle, collerHauteur, collerTaille, placeApres, proportions, voisinsDe } from '../src/modele/aimants'
import { matriceInstance } from '../src/modele/controles'
import { decaler } from '../src/modele/etirer'
import { MATERIAUX_DE_BASE } from '../src/modele/materiaux'
import type { Axe, Instance, Meuble, Projet, V3, Vehicule } from '../src/modele/types'
import { Vector3 } from 'three'

const { vehicules } = JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8')) as { vehicules: Vehicule[] }
// Un van droit et sans passage de roue : 3000 de long, 1800 de large, 1900 de haut.
const base = vehicules.find((v) => v.id === 'fiat-ducato-l2h2')!
const van: Vehicule = { ...base, passagesRoue: undefined as never, chargement: { ...base.chargement, longueur: 3000, largeur: 1800, hauteur: 1900, profil: undefined } }
const caisse = (id: string, taille: V3, pos: V3, rotY = 0): Instance => ({ id, pos, rotY, meuble: { id, nom: id, categorie: '', taille, pieces: [], quincaillerie: [] } as Meuble })
const projet = (...instances: Instance[]): Projet => ({ version: 1, nom: '', vehicule: van, instances, materiaux: MATERIAUX_DE_BASE, reglages: { trait: 3, bord: 0 } })

describe('déplacer', () => {
  const a = caisse('a', [600, 700, 400], [0, 0, 0])
  it('se colle à la paroi et dit laquelle', () => {
    expect(coller(a, [580, 0, 300], projet(a), { pas: 10 })).toEqual({ pos: [600, 0, 300], reperes: [{ axe: 0, place: 900 }] })
  })
  it('reste dans le van', () => {
    expect(coller(a, [2000, 0, -5000], projet(a), { pas: 10 }).pos).toEqual([600, 0, -1300])
  })
  it('avance par pas loin de tout, et seulement sur les axes demandés', () => {
    expect(coller(a, [123, 0, 217], projet(a), { pas: 10 })).toEqual({ pos: [120, 0, 220], reperes: [] })
    expect(coller(a, [123, 0, 217], projet(a), { pas: 10, axes: [2] }).pos).toEqual([123, 0, 220])
  })
  it('accroche de moins loin quand on est près', () => {
    expect(coller(a, [580, 0, 0], projet(a), { seuil: 10, pas: 10 }).pos[0]).toBe(580)
  })
  it('se pose sur un voisin et sous le plafond', () => {
    const b = caisse('b', [600, 300, 400], [0, 0, 0]), p = projet(b, a)
    expect(collerHauteur(a, 320, p)).toEqual({ y: 300, reperes: [{ axe: 1, place: 300 }] })
    expect(collerHauteur(a, 1190, p).y).toBe(1200)
    expect(collerHauteur(a, 5000, p).y).toBe(1200)
    expect(collerHauteur(a, -50, p).y).toBe(0)
  })
  it('ignore ce qui est posé dehors', () => {
    const f = caisse('f', [600, 400, 60], [900, 500, 0], 90)
    f.meuble.flanc = true
    expect(voisinsDe(a, projet(a, f))).toEqual([])
  })
})

describe('changer la taille', () => {
  it('suit la même rotation que le dessin', () => {
    for (const rotY of [0, 90, 180, 270]) for (const axe of [0, 1, 2] as Axe[]) for (const signe of [1, -1] as const) {
      const d = new Vector3().setComponent(axe, signe).transformDirection(matriceInstance(caisse('x', [100, 100, 100], [0, 0, 0], rotY)))
      const m = axeMonde(rotY, axe, signe)!
      expect(Math.round(d.getComponent(m.axe))).toBe(m.signe)
    }
    expect(axeMonde(45, 0, 1)).toBeNull()
  })
  it('colle la face tirée à la paroi, au voisin et au plafond', () => {
    const a = caisse('a', [600, 700, 400], [0, 0, 0]), b = caisse('b', [400, 900, 400], [0, 0, 700])
    expect(collerTaille(a, 0, 1, 1190, projet(a))).toEqual({ taille: 1200, reperes: [{ axe: 0, place: 900 }] })
    expect(collerTaille(a, 2, 1, 690, projet(a, b))).toEqual({ taille: 700, reperes: [{ axe: 2, place: 500 }] })
    expect(collerTaille(a, 1, 1, 1890, projet(a)).taille).toBe(1900)
    expect(collerTaille(a, 0, 1, 823, projet(a))).toEqual({ taille: 825, reperes: [] })
  })
  it('ne sort pas du van', () => {
    const a = caisse('a', [600, 700, 400], [0, 0, 0], 90)
    expect(collerTaille(a, 2, 1, 4000, projet(a)).taille).toBe(1100)
    expect(collerTaille(a, 1, 1, 4000, projet(a)).taille).toBe(1900)
  })
  it('laisse la face opposée en place, tourné ou non', () => {
    for (const rotY of [0, 90, 180, 270]) for (const axe of [0, 2] as Axe[]) for (const signe of [1, -1] as const) {
      const i = caisse('a', [600, 700, 400], [100, 0, 50], rotY), t: V3 = [600, 700, 400]
      t[axe] += 130
      const sens: V3 = [0, 0, 0]
      sens[axe] = signe
      const pos = placeApres(i, t, sens), m = axeMonde(rotY, axe, signe)!
      const avant = boiteInstance(i), apres = boiteInstance({ ...i, pos, meuble: { ...i.meuble, taille: t } })
      const [fixe, bouge] = m.signe > 0 ? (['min', 'max'] as const) : (['max', 'min'] as const)
      expect(apres[fixe][m.axe]).toBeCloseTo(avant[fixe][m.axe], 5)
      expect((apres[bouge][m.axe] - avant[bouge][m.axe]) * m.signe).toBeCloseTo(130, 5)
    }
  })
  it('garde les proportions par un coin, et s’arrête à la première paroi', () => {
    const a = caisse('a', [600, 700, 400], [0, 0, 0])
    expect(proportions(a, 1, 1, 0.5, projet(a), false)).toEqual([300, 350, 200])
    expect(proportions(a, 1, 1, 1, projet(a), false)).toEqual([600, 700, 400])
    // La largeur bute à 1200, soit deux fois plus grand.
    expect(proportions(a, 1, 1, 9, projet(a), false)).toEqual([1200, 1400, 800])
    expect(proportions(a, 1, 1, 3, projet(a), true)).toEqual([1800, 2100, 1200])
  })
})

it('tourne par 5°, avec un arrêt aux quarts de tour', () => {
  expect([87, 97, 101, -90, 359].map((x) => collerAngle(x, false))).toEqual([90, 90, 100, 270, 0])
  expect(collerAngle(87.4, true)).toBe(87)
})

it('décale les charnières avec les pièces', () => {
  const m = { ...caisse('a', [1, 1, 1], [0, 0, 0]).meuble, pieces: [{ pos: [1, 2, 3] }], ouvertures: [{ etapes: [{ pivot: [5, 5, 5] }] }] } as unknown as Meuble
  const d = decaler(m, [10, 0, -1])
  expect(d.pieces[0].pos).toEqual([11, 2, 2])
  expect(d.ouvertures![0].etapes[0].pivot).toEqual([15, 5, 4])
})
