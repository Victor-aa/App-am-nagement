import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { retirer } from '../src/modele/habillage'
import { amenagerExemple } from '../src/modele/exemple'
import { MATERIAUX_DE_BASE } from '../src/modele/materiaux'
import { construireMeuble, modele } from '../src/modele/meublesPrets'
import { bornesBuste, busteMoyen, decorDe, hauteurAssise, placer, pointsDe, poser, reponse, reposer, verifier } from '../src/modele/personnage'
import type { Corps, Instance, Projet, V3, Vehicule } from '../src/modele/types'

const projetVide = (vehicule: Vehicule): Projet => ({ version: 1, nom: 'x', vehicule, instances: [], materiaux: MATERIAUX_DE_BASE, reglages: { trait: 3, bord: 0 } })
const lu = JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8'))
const catalogue: Vehicule[] = lu.vehicules
const van = (id: string) => catalogue.find((v) => v.id === id)!
const meuble = (p: Projet, id: string, pos: V3, rotY: number, taille?: V3): Instance => ({ id, meuble: construireMeuble(modele(id)!, p.materiaux, { taille }), pos, rotY })

describe('corps', () => {
  for (const corps of ['homme', 'femme'] as Corps[]) for (const taille of [1500, 1800, 2100]) it(`${corps} de ${taille} mm a la bonne taille`, () => {
    const mesure = (pts: { x: number; y: number; z: number }[], a: 'x' | 'y' | 'z') => Math.max(...pts.map((p) => p[a])) - Math.min(...pts.map((p) => p[a]))
    const debout = mesure(pointsDe(poser({ corps, taille }, 'debout')), 'y')
    expect(debout).toBeGreaterThan(taille)
    expect(debout).toBeLessThan(taille + 30) // les semelles
    const couche = pointsDe(poser({ corps, taille }, 'allonge'))
    expect(mesure(couche, 'z')).toBeGreaterThan(taille - 15)
    expect(mesure(couche, 'z')).toBeLessThan(taille + 110) // pointe des pieds
    const assis = pointsDe(poser({ corps, taille }, 'assis', 440))
    const buste = Math.max(...assis.map((p) => p.y)) / taille
    expect(buste).toBeGreaterThan(0.49)
    expect(buste).toBeLessThan(0.55)
    const epaules = mesure(couche, 'x') / taille
    expect(epaules).toBeLessThan(0.42)
  })
  it('pose les pieds par terre selon la hauteur du siège', () => {
    for (const h of [0, 250, 350, 440]) expect(Math.min(...pointsDe(poser({ corps: 'homme', taille: 1800 }, 'assis', h)).map((p) => p.y))).toBeCloseTo(-h, -1.5)
    // Trop haut, ils pendent.
    expect(Math.min(...pointsDe(poser({ corps: 'homme', taille: 1800 }, 'assis', 800)).map((p) => p.y))).toBeGreaterThan(-650)
  })
})

describe('tenir dans le van', () => {
  it('debout, compare la taille à la hauteur sous plafond', () => {
    const kangoo = projetVide(van('renault-kangoo-2-maxi')), ducato = projetVide(van('fiat-ducato-l2h2'))
    const h = kangoo.vehicule.chargement.hauteur, a = placer({ corps: 'homme', taille: 1800 }, 'debout', kangoo).verdict
    expect(a.ok).toBe(false)
    expect(a.marge).toBeGreaterThan(h - 1800 - 30)
    expect(a.marge).toBeLessThanOrEqual(h - 1800)
    expect(reponse('debout', a)).toMatch(/^Il manque .* au-dessus de la tête/)
    expect(placer({ corps: 'homme', taille: 1800 }, 'debout', ducato).verdict.ok).toBe(true)
    expect(placer({ corps: 'homme', taille: 2100 }, 'debout', ducato).verdict.ok).toBe(false)
  })
  it('couche le personnage sur le lit, et dit de combien les pieds dépassent', () => {
    const p = projetVide(van('fiat-ducato-l3h2'))
    p.instances = [meuble(p, 'lit', [0, 0, -500], 0, [1300, 500, 1900])]
    const bon = placer({ corps: 'homme', taille: 1750 }, 'allonge', p)
    expect(bon.verdict.genes).toEqual([])
    expect(bon.pos[1]).toBe(500)
    expect(bon.verdict.marge).toBeGreaterThan(20)
    expect(bon.verdict.marge).toBeLessThan(150)
    const droit = { id: 'a', nom: '', corps: 'homme' as const, taille: 2050, posture: 'allonge' as const, pos: [0, 500, -500] as V3, rotY: 180 }
    expect(verifier(droit, decorDe(p)).genes.join()).toMatch(/dépasse/)
  })
  it('déplie le lit pour dormir et trouve l’assise le jour', () => {
    const p = amenagerExemple(projetVide(van('renault-kangoo-2-maxi')))
    const nuit = placer({ corps: 'femme', taille: 1600 }, 'allonge', p)
    expect(nuit.lits?.etat).toBe(1)
    expect(nuit.sur).toMatch(/lit/i)
    const jour = placer({ corps: 'femme', taille: 1600 }, 'assis', p)
    expect(jour.pos[1]).toBeGreaterThan(200)
  })
  it('dit que le siège est trop haut, mais qu’on tient au sol', () => {
    const p = projetVide(van('renault-kangoo-2-maxi'))
    p.instances = [{ ...meuble(p, 'banquette', [-450, 0, 0], 90), id: 'b' }]
    const r = placer({ corps: 'homme', taille: 1780 }, 'assis', p)
    expect(reponse('assis', r.verdict, r.sur)).toMatch(/^Sur « Banquette coffre », il manque .* au-dessus de la tête/)
    expect(r.sol?.verdict.ok).toBe(true)
  })
  it('s’assoit à table dans une dînette', () => {
    const p = projetVide(van('fiat-ducato-l2h2'))
    p.instances = [meuble(p, 'dinette', [0, 0, -400], 0)]
    const r = placer({ corps: 'homme', taille: 1780 }, 'assis', p)
    expect(r.verdict.genes).toEqual([])
    expect(r.pos[1]).toBe(500)
  })
  it('fait descendre celui dont le meuble a disparu', () => {
    const p = projetVide(van('fiat-ducato-l2h2')), q = { id: 'a', nom: '', corps: 'homme' as const, taille: 1800, posture: 'assis' as const, pos: [0, 460, 0] as V3, rotY: 0 }
    expect(reposer(q, decorDe(p)).pos[1]).toBe(0)
  })
  it('signale un meuble au-dessus de la tête', () => {
    const p = projetVide(van('fiat-ducato-l2h2'))
    p.instances = [{ ...meuble(p, 'placardhaut', [0, 1500, 0], 0), id: 'h' }]
    const v = verifier({ id: 'a', nom: '', corps: 'homme', taille: 1800, posture: 'debout', pos: [0, 0, 0], rotY: 0 }, decorDe(p))
    expect(v.genes.join()).toMatch(/cogne la tête à « Placard haut »/)
  })
  it('replie les jambes de quelqu’un assis par terre', () => {
    const p = projetVide(van('fiat-ducato-l2h2'))
    expect(hauteurAssise({ corps: 'homme', taille: 1800, pos: [0, 0, 0], rotY: 0 }, decorDe(p))).toBe(0)
  })
})

describe('dans un van isolé', () => {
  it('retire de la hauteur ce que prennent le plafond et le plancher', () => {
    const nu = van('fiat-ducato-l2h2'), fini = retirer(nu, { parois: 40, plafond: 50, plancher: 30 })
    const marge = (v: Vehicule) => placer({ corps: 'homme', taille: 1760 }, 'debout', projetVide(v)).verdict.marge
    expect(marge(nu) - marge(fini)).toBeGreaterThanOrEqual(79)
    expect(marge(nu) - marge(fini)).toBeLessThanOrEqual(81)
  })
})

describe('les deux réponses affichées', () => {
  it('disent la même chose une fois le personnage installé', () => {
    for (const id of ['renault-kangoo-2-maxi', 'fiat-ducato-l2h2']) for (const posture of ['debout', 'assis', 'allonge'] as const) {
      const p = amenagerExemple(projetVide(van(id))), q = placer({ corps: 'homme', taille: 1760 }, posture, p)
      const ici = verifier({ id: 'x', nom: 'x', corps: 'homme', taille: 1760, posture, pos: q.pos, rotY: q.rotY }, decorDe(p, q.lits?.etat))
      expect([id, posture, ici.ok, ici.marge]).toEqual([id, posture, q.verdict.ok, q.verdict.marge])
    }
  })
})

describe('buste', () => {
  const haut = (g: Parameters<typeof poser>[0], posture: 'debout' | 'assis', assise?: number) => Math.max(...pointsDe(poser(g, posture, assise)).map((p) => p.y))
  for (const corps of ['homme', 'femme'] as Corps[]) for (const taille of [1400, 1720, 2150]) it(`${corps} de ${taille} mm : le buste saisi est celui du corps, sans changer la taille`, () => {
    expect(haut({ corps, taille }, 'assis', taille * 0.2)).toBeCloseTo(busteMoyen(corps, taille), 0)
    const [min, max] = bornesBuste(taille)
    expect(busteMoyen(corps, taille)).toBeGreaterThan(min)
    expect(busteMoyen(corps, taille)).toBeLessThan(max)
    for (const buste of [min, max]) {
      expect(Math.abs(haut({ corps, taille, buste }, 'assis', taille * 0.2) - buste)).toBeLessThan(1)
      for (const assise of [0, 250, 500]) expect(Math.abs(haut({ corps, taille, buste }, 'assis', assise) - buste)).toBeLessThan(12)
      expect(Math.abs(haut({ corps, taille, buste }, 'debout') - haut({ corps, taille }, 'debout'))).toBeLessThan(5)
    }
  })
  it('décide si on tient assis', () => {
    const p = projetVide(van('renault-kangoo-2-maxi')), marge = (buste?: number) => placer({ corps: 'homme', taille: 1720, buste }, 'assis', p).verdict.marge
    expect(Math.abs(marge(870) - marge(930) - 60)).toBeLessThanOrEqual(2)
    expect(marge()).toBeLessThan(marge(870))
  })
})
