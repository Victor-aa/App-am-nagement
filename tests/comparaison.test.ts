import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { auMoment, couchages, meublesPropres, placeAuSol, reserves } from '../src/modele/comparaison'
import { listeCourses } from '../src/modele/courses'
import { MATERIAUX_DE_BASE } from '../src/modele/materiaux'
import { construireMeuble, modele } from '../src/modele/meublesPrets'
import type { Instance, Projet, V3, Vehicule } from '../src/modele/types'

const { vehicules } = JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8')) as { vehicules: Vehicule[] }
const kangoo = vehicules.find((v) => v.id === 'renault-kangoo-2-maxi')!
/** Plancher rectangulaire de 1200 × 2000 mm, sans passage de roue. */
const simple: Vehicule = { ...kangoo, passagesRoue: null, chargement: { ...kangoo.chargement, longueur: 2000, largeur: 1200, hauteur: 1800, profil: undefined } }
const projet = (o: Partial<Projet> = {}): Projet => ({ version: 1, nom: 'x', vehicule: simple, instances: [], materiaux: MATERIAUX_DE_BASE, reglages: { trait: 3, bord: 0 }, ...o })
const bloc = (taille: V3, pos: V3, rotY = 0): Instance => ({
  id: `b${pos}`, pos, rotY,
  meuble: { id: 'm', nom: 'Bloc', categorie: '', taille, quincaillerie: [], pieces: [{ id: 'p', nom: 'Bloc', genre: 'equipement', materiau: '', taille, pos: [0, 0, 0], rot: [0, 0, 0], axe: 1, fil: 'libre', decoupes: [] }] },
})
const poser = (id: string, rotY: number, v = kangoo): Projet => projet({ vehicule: v, instances: [{ id, meuble: construireMeuble(modele(id)!, MATERIAUX_DE_BASE), pos: [0, 0, 0], rotY }] })

describe('comparaison', () => {
  it('mesure le plancher libre et le plus grand espace', () => {
    expect(placeAuSol(projet())).toEqual({ libre: 2.4, total: 2.4, espace: { longueur: 2000, largeur: 1200 } })
    // Un meuble de 400 mm de profondeur sur toute la longueur, tourné contre une paroi.
    const p = placeAuSol(projet({ instances: [bloc([2000, 800, 400], [400, 0, 0], 270)] }))
    expect(p.libre).toBeCloseTo(1.6)
    expect(p.espace).toEqual({ longueur: 2000, largeur: 800 })
  })

  it('ignore ce qui est accroché en hauteur et refuse un passage trop étroit', () => {
    expect(placeAuSol(projet({ instances: [bloc([1200, 300, 2000], [0, 1200, 0])] })).libre).toBeCloseTo(2.4)
    expect(placeAuSol(projet({ instances: [bloc([900, 800, 2000], [-150, 0, 0])] }))).toMatchObject({ espace: null })
  })

  it('retire les passages de roue', () => {
    const r = { longueur: 800, largeur: 200, hauteur: 300, z: 0 }
    expect(placeAuSol(projet({ vehicule: { ...simple, passagesRoue: r } })).libre).toBeCloseTo(2.4 - 0.32)
  })

  it('un lit déplié prend plus de place la nuit, sans changer le projet', () => {
    const p = poser('peignelarg', 90), avant = JSON.stringify(p)
    expect(placeAuSol(auMoment(p, 'nuit')).libre).toBeLessThan(placeAuSol(auMoment(p, 'jour')).libre - 0.2)
    expect(JSON.stringify(p)).toBe(avant)
  })

  it('donne la taille du couchage déplié et son sens', () => {
    const long = poser('peignelong', 0), m = long.instances[0].meuble
    expect(couchages(long)).toEqual([{ nom: m.nom, longueur: 1900, largeur: Math.round(m.taille[0]), enLongueur: true }])
    expect(couchages({ ...long, instances: [{ ...long.instances[0], rotY: 90 }] })[0].enLongueur).toBe(false)
    expect(couchages(poser('peignelarg', 90))[0].largeur).toBe(1150)
    expect(couchages(poser('cuisine', 90))).toEqual([])
  })

  it('liste les meubles propres à chaque projet, en comptant les doubles', () => {
    const x = bloc([100, 100, 100], [0, 0, 0]), y = bloc([200, 100, 100], [0, 0, 0])
    expect(meublesPropres(projet({ instances: [x, x, y] }), projet({ instances: [x] }))).toEqual(['Bloc, 100 × 100 × 100 mm', 'Bloc, 200 × 100 × 100 mm'])
    expect(meublesPropres(projet({ instances: [x] }), projet({ instances: [x, x, y] }))).toEqual([])
  })

  it('prévient quand les réglages faussent la comparaison', () => {
    const a = projet()
    expect(reserves(a, projet())).toEqual([])
    expect(reserves(a, projet({ vehicule: { ...simple, id: 'autre' } }))[0]).toContain('pas le même van')
    expect(reserves(a, projet({ vehicule: { ...simple, chargement: { ...simple.chargement, longueur: 1990 } } }))[0]).toContain('cotes du van')
    expect(reserves(a, projet({ poids: { passagers: 3 } }))[0]).toContain('passagers')
    const achats = [{ nom: 'Vis 4 × 40 mm', quantite: 8, equipement: false }], c = (prix: number) => listeCourses([], achats, MATERIAUX_DE_BASE, { 'Vis 4 × 40 mm': prix })
    expect(reserves(a, a, [c(5), c(5)])).toEqual([])
    expect(reserves(a, a, [c(5), c(7)])[0]).toContain('même prix')
  })
})
