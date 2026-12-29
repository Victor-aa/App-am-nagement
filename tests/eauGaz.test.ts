import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { bilanEauGaz, grammesGaz, texteJours } from '../src/modele/eauGaz'
import { MATERIAUX_DE_BASE } from '../src/modele/materiaux'
import { construireMeuble, modele, MODELES } from '../src/modele/meublesPrets'
import type { Projet, Vehicule } from '../src/modele/types'
import { verifier } from '../src/modele/verification'

const { vehicules } = JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8')) as { vehicules: Vehicule[] }
type Pose = string | [string, Record<string, number>]
const projet = (poses: Pose[], o: Partial<Projet> = {}): Projet => ({
  version: 1, nom: 'x', vehicule: vehicules.find((v) => v.id === 'renault-kangoo-2-maxi')!, materiaux: MATERIAUX_DE_BASE, reglages: { trait: 3, bord: 0 },
  instances: poses.map((x, k) => { const [id, params] = typeof x === 'string' ? [x, undefined] : x; return { id: String(k), pos: [0, 0, 0], rotY: 0, meuble: construireMeuble(modele(id)!, MATERIAUX_DE_BASE, { params }) } }), ...o,
})
const bilan = (poses: Pose[], o?: Partial<Projet>) => bilanEauGaz(projet(poses, o))
const cles = (poses: Pose[], o?: Partial<Projet>) => bilan(poses, o).alertes.map((a) => a.cle)

describe('autonomie en eau et gaz', () => {
  it('compte l’eau propre et les eaux usées, sans douche', () => {
    const { reserves: { propre, usee }, premiere } = bilan([['eqeau', { litres: 64 }], ['eqeausale', { litres: 15 }]])
    // Deux personnes, 10 litres chacune, dont 7 partent à l'évier.
    expect(propre).toMatchObject({ nombre: 1, quantite: 64, parJour: 20, jours: 3.2, conseil: 60 })
    expect(usee).toMatchObject({ quantite: 15, parJour: 14, conseil: 42 })
    expect(premiere).toBe('usee')
  })

  it('ajoute les douches dès qu’une douchette est placée, et suit le nombre de personnes', () => {
    expect(bilan(['eqdouchette']).reserves.propre.parJour).toBeCloseTo(20 + (2 * 10 * 3) / 7)
    expect(bilan(['eqdouchette'], { eauGaz: { douches: 0 } }).reserves.propre.parJour).toBe(20)
    expect(bilan([], { poids: { passagers: 0 } }).reserves.propre.parJour).toBe(10)
    const dehors = bilan(['eqdouchette'], { eauGaz: { douches: 7, usages: { douche: { usee: false } } } }).reserves
    expect([dehors.propre.parJour, dehors.usee.parJour]).toEqual([40, 14])
  })

  it('explique le calcul avec les nombres saisis', () => {
    const douche = (douches: number, passagers: number, l = 5) => { const x = bilan([], { poids: { passagers }, eauGaz: { douches, usages: { douche: { litres: l } } } }).eau.find((y) => y.cle === 'douche')!; return [x.parJour, x.calcul] }
    expect(douche(7, 1)).toEqual([10, '2 personnes × 1 douche par jour × 5 L'])
    expect(douche(7, 0)).toEqual([5, '1 personne × 1 douche par jour × 5 L'])
    expect(douche(14, 0)[1]).toBe('1 personne × 2 douches par jour × 5 L')
    expect(douche(3, 1, 7)).toEqual([6, '2 personnes × 3 douches par semaine × 7 L, divisé par 7 jours'])
    expect(douche(0, 1)[1]).toBe('2 personnes × 0 douche par semaine × 5 L')
  })

  it('lit la contenance de chaque modèle de la bibliothèque', () => {
    for (const [id, cle, reserve, fois] of [['eqjerrican', 'litres', 'propre', 1], ['eqeau', 'litres', 'propre', 1], ['eqeausale', 'litres', 'usee', 1], ['eqcartouche', 'gaz', 'gaz', 1], ['eqgaz', 'gaz', 'gaz', 1000]] as const)
      for (const v of modele(id)!.modeles!) expect(bilan([[id, v.params]]).reserves[reserve].quantite, v.nom).toBe(v.params[cle] * fois)
    expect(bilan([['eqjerrican', { litres: 10, usee: 1 }]]).reserves).toMatchObject({ propre: { nombre: 0 }, usee: { quantite: 10 } })
    expect(bilan(['eqchauffeeau']).reserves.propre.nombre).toBe(0)
    expect(grammesGaz('Bouteille de gaz butane 2,75 kg, recharge')).toBe(2750)
    expect(grammesGaz('Tuyau de gaz 1,5 m')).toBe(0)
  })

  it('compte le gaz selon l’appareil et les réglages', () => {
    // 40 minutes de feu pour deux.
    expect(bilan(['eqrechaud', ['eqgaz', { gaz: 2.75 }]]).reserves.gaz).toMatchObject({ parJour: 100, jours: 27.5, conseil: 300 })
    expect(bilan(['eqplaque']).reserves.gaz.parJour).toBeCloseTo((107 * 40) / 60)
    expect(bilan(['eqrechaud', 'eqrechaud']).reserves.gaz.parJour).toBe(100)
    const e = { cuisson: { grammes: 120, minutes: 30 }, gazAutres: [{ id: 'a', nom: 'Chauffage', grammes: 160, heures: 4 }] }
    expect(bilan(['eqplaque'], { eauGaz: e }).reserves.gaz.parJour).toBe(700)
    expect(bilan(['eqgaz']).reserves.gaz.jours).toBe(Infinity)
    expect(bilan(['eqgaz']).premiere).toBeNull()
  })

  it('prévient de ce qui manque ou ne va pas ensemble', () => {
    expect(bilan([])).toMatchObject({ vide: true, alertes: [] })
    expect(cles(['eqdouchette'])).toEqual(['propre|absente', 'usee|absente'])
    expect(cles(['eqplaque'])).toEqual(['gaz|absent'])
    expect(cles(['eqplaque', 'eqcartouche'])).toEqual(['gaz|plaque'])
    expect(cles(['eqplaque', 'eqgaz'])).toEqual([])
    expect(cles([['eqrechaud', { forme: 1 }], 'eqgaz'])).toEqual(['gaz|cartouche'])
    expect(cles([['eqrechaud', { forme: 1 }], ['eqcartouche', { forme: 1, gaz: 220 }]])).toEqual([])
    expect(cles(['eqjerrican'])).toEqual(['propre|courte'])
    expect(cles([['eqeau', { litres: 96 }], ['eqeausale', { litres: 24 }]])).toEqual(['usee|avant'])
  })

  it('la vérification les reprend sans répéter ce qu’elle signale déjà', () => {
    const v = verifier(projet(['eqplaque', 'eqcartouche', 'eqjerrican'])).map((c) => c.cle)
    expect(v).toContain('reserve|gaz|plaque')
    expect(v).toContain('reserve|propre|courte')
    expect(verifier(projet(['eqplaque'])).filter((c) => /bouteille ni cartouche/.test(c.texte))).toHaveLength(1)
  })

  it('reconnaît l’eau et le feu des meubles prêts', () => {
    for (const m of MODELES) {
      const noms = construireMeuble(m, MATERIAUX_DE_BASE).pieces.map((x) => x.nom).join('|'), b = bilan([m.id])
      if (/jerrican|réservoir d/i.test(noms)) expect(b.reserves.propre.nombre + b.reserves.usee.nombre, m.id).toBeGreaterThan(0)
      if (/réchaud|plaque de cuisson/i.test(noms)) expect(b.gaz.map((g) => g.cle), m.id).toEqual(['cuisson'])
    }
  })

  it('écrit les jours sans jamais arrondir vers le haut', () => {
    expect([0.01, 0.5, 1, 1.99, 3.2, 27.5, 200, Infinity].map(texteJours)).toEqual(['moins d’une heure', '12 h', '1 jour', '1,9 jour', '3,2 jours', '27 jours', 'plus de 3 mois', 'ne se vide pas'])
  })
})
