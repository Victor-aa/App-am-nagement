import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { largeurA } from '../src/modele/controles'
import { COTES_DE_DEPART, exterieur, limites, SILHOUETTES, vehiculeDepuisCotes, type CotesMaquette } from '../src/modele/maquette'
import type { Silhouette } from '../src/modele/types'
import { dessinerMaquette } from '../src/scene/maquette3d'

const cas: [string, Partial<CotesMaquette>][] = [
  ...(Object.keys(SILHOUETTES) as Silhouette[]).map((silhouette): [string, Partial<CotesMaquette>] => [silhouette, { silhouette }]),
  ['minuscule', { silhouette: 'fourgonnette', longueur: 600, largeur: 700, largeurHaut: 500, hauteur: 600, passages: null, porteLaterale: null }],
  ['immense', { silhouette: 'fourgon', longueur: 6000, largeur: 2400, largeurHaut: 2400, hauteur: 2600, passages: { entre: 1500, longueur: 1200, hauteur: 400, arriere: 1500 } }],
  ['plus large en haut', { largeur: 1400, largeurHaut: 1700 }],
  ['extérieur au plus juste', { longueurHors: 1, largeurHors: 1, hauteurHors: 1 }],
  ['passages contre les portes', { passages: { entre: 1000, longueur: 500, hauteur: 200, arriere: 0 } }],
]
const boite = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o)

describe('van créé à partir de cotes', () => {
  it.each(cas)('%s : la zone de chargement a exactement les cotes demandées', (_nom, x) => {
    const c = { ...COTES_DE_DEPART, ...x }
    const v = vehiculeDepuisCotes(c)
    const g = dessinerMaquette(v)
    g.traverse((o) => { const a = (o as THREE.Mesh).geometry?.getAttribute('position').array; if (a) expect(a.every(Number.isFinite)).toBe(true) })
    const d = v.dimensions, ch = v.chargement
    const int = boite(g.getObjectByName('parois_interieures')!)
    expect(int.max.z - int.min.z).toBeCloseTo(c.longueur / 1000, 3)
    expect(int.max.y - int.min.y).toBeCloseTo(c.hauteur / 1000, 3)
    expect(((int.min.z + int.max.z) / 2) * 1000).toBeCloseTo(ch.position.z, -0.5)
    // Les parois dessinées suivent les cotes : elles ne sont pas rognées par la tôle.
    expect(int.max.x * 2000).toBeGreaterThan(Math.max(c.largeur, c.largeurHaut) - 15)
    const tout = boite(g)
    expect(tout.max.z - tout.min.z).toBeCloseTo(d.longueur / 1000, 2)
    expect(tout.max.y).toBeCloseTo(d.hauteur / 1000, 2)
    expect(tout.min.y).toBeCloseTo(0, 2)
    expect(!!g.getObjectByName('porte_laterale')).toBe(!!c.porteLaterale)
    expect(g.getObjectByName('portes_arriere')).toBeTruthy()
  })

  it('place les passages de roue et incline les parois comme demandé', () => {
    const v = vehiculeDepuisCotes(COTES_DE_DEPART), p = COTES_DE_DEPART.passages!
    expect(v.chargement.largeur - 2 * v.passagesRoue!.largeur).toBe(p.entre)
    expect(v.passagesRoue!.z - p.longueur / 2 + v.chargement.longueur / 2).toBe(p.arriere)
    expect(largeurA(v, 0)).toBe(COTES_DE_DEPART.largeur)
    expect(largeurA(v, COTES_DE_DEPART.hauteur)).toBe(COTES_DE_DEPART.largeurHaut)
  })

  it('ne laisse pas l’extérieur devenir plus petit que l’intérieur', () => {
    const c = { ...COTES_DE_DEPART, longueurHors: 1000, hauteurHors: 1000 }
    expect(exterieur(c).longueurHors).toBe(limites(c).longueurHors)
    expect(exterieur(c).hauteurHors).toBeGreaterThan(c.hauteur)
  })
})
