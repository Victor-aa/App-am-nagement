import { describe, expect, it, vi } from 'vitest'

vi.mock('../src/plateforme', () => ({ ecrireJson: async () => {}, lireJson: async (_n: string, d: unknown) => d, pont: {} }))

import { tailler, VEHICULE_DE_SECOURS } from '../src/etat/etat'
import { contenance, contenanceMaxi, contenanceMeuble, suivreVolume } from '../src/modele/contenance'
import { bilanEauGaz } from '../src/modele/eauGaz'
import { etirer } from '../src/modele/etirer'
import { construireMeuble, modele, MODELES, varianteDe } from '../src/modele/meublesPrets'
import { reservoir } from '../src/modele/poids'
import { MATERIAUX_DE_BASE } from '../src/modele/materiaux'
import type { Meuble, Piece, V3 } from '../src/modele/types'

const poser = (id: string, params?: Record<string, number>) => construireMeuble(modele(id)!, MATERIAUX_DE_BASE, { params })
const large = (p: Piece, l: number) => suivreVolume(p, { ...p, taille: [l, p.taille[1], p.taille[2]] })
const a = (m: Meuble, taille: V3) => tailler(m, taille, MATERIAUX_DE_BASE)

describe('contenance d’une cuve', () => {
  it('suit la taille, et l’eau comptée partout avec elle', () => {
    for (const id of ['eqeau', 'eqeausale']) {
      const m = a(poser(id), [960, 260, 400])
      expect(contenanceMeuble(m)).toBe(90)
      expect(reservoir(m.pieces[0])).toMatchObject({ litres: 90, vide: 4 })
    }
    const p = { vehicule: VEHICULE_DE_SECOURS, instances: [{ id: '1', pos: [0, 0, 0], rotY: 0, meuble: a(poser('eqeau'), [960, 260, 400]) }] } as never
    expect(bilanEauGaz(p).reserves.propre.quantite).toBe(90)
  })

  it('ne dérive pas quand la taille change par petits pas', () => {
    let m = poser('eqjerrican')
    const depart = m
    for (let k = 1; k <= 30; k++) m = a(m, [285, 305 + 5 * k, 170])
    expect(contenanceMeuble(m)).toBe(Math.round((10 * 455) / 305))
    for (let k = 29; k >= 0; k--) m = a(m, [285, 305 + 5 * k, 170])
    expect(m.params).toEqual(depart.params)
    expect(varianteDe(modele('eqjerrican')!, m)).toBeTruthy()
  })

  it('n’est pas bloquée par un maximum plus petit que la cuve', () => {
    const m = a(poser('eqeau'), [1500, 1000, 1000])
    expect(contenanceMeuble(m)).toBe(Math.round((45 * 1500) / (0.48 * 0.26 * 0.4 * 1000)))
    expect(contenanceMeuble(a(m, [480, 260, 400]))).toBe(45)
  })

  it('tient dans les dimensions de tous les modèles vendus', () => {
    for (const mod of MODELES.filter((x) => x.params.some((q) => q.volume))) for (const v of mod.modeles!) {
      const p = construireMeuble(mod, MATERIAUX_DE_BASE, { taille: v.taille, params: v.params }).pieces[0]
      expect(contenance(p), v.nom).toBe(v.params.litres)
      expect(contenance(p)!, v.nom).toBeLessThanOrEqual(contenanceMaxi(p) * 1.02)
    }
  })

  it('suit aussi une pièce étirée dans l’atelier', () => {
    const p = poser('eqeau').pieces[0], n = large(p, 490)
    expect(n.nom).toBe('Réservoir d’eau 45,9 L')
    expect(contenance(large(n, 960))).toBeCloseTo(90, 0)
    const libre = { ...poser('eqeau'), modele: undefined }
    expect(contenanceMeuble(etirer(libre, [960, 260, 400]))).toBe(90)
    const batterie = poser('eqbatterie').pieces[0]
    expect(large(batterie, 500).nom).toBe(batterie.nom)
  })
})
