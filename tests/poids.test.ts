import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MATERIAUX_DE_BASE } from '../src/modele/materiaux'
import { construireMeuble, MODELES, modele } from '../src/modele/meublesPrets'
import { bilanPoids, chassis, reservoir } from '../src/modele/poids'
import type { Instance, Piece, Projet, Vehicule } from '../src/modele/types'

const { vehicules } = JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8')) as { vehicules: Vehicule[] }
const kangoo = vehicules.find((v) => v.id === 'renault-kangoo-2-maxi')!
const rien = { passagers: 0, personne: 0, eauPropre: 0, eauUsee: 0, affaires: 0, habillage: 0 }
const projet = (o: Partial<Projet> = {}): Projet => ({ version: 1, nom: 'x', vehicule: kangoo, instances: [], materiaux: MATERIAUX_DE_BASE, reglages: { trait: 3, bord: 0 }, ...o })
/** Un bloc de poids connu, centré en x et z. */
const bloc = (kg: number, x: number, z: number, o: Partial<Instance['meuble']> = {}): Instance => ({
  id: `b${x}${z}`, pos: [x, 0, z], rotY: 0,
  meuble: { id: 'm', nom: 'Bloc', categorie: '', taille: [100, 100, 100], quincaillerie: [], pieces: [{ id: 'p', nom: 'Bloc', genre: 'equipement', materiau: '', taille: [100, 100, 100], pos: [0, 0, 0], rot: [0, 0, 0], axe: 1, fil: 'libre', decoupes: [], poids: kg }], ...o },
})
const masses = { [kangoo.id]: { ptac: 2000, vide: 1400, videAvant: 800 } }

describe('poids et équilibre', () => {
  it('répartit un poids entre les essieux selon sa place', () => {
    const c = chassis(kangoo)
    const b = (z: number) => bilanPoids(projet({ poids: rien, masses, instances: [bloc(100, 0, z)] })).essieux!
    expect(b(c.arriere)).toEqual({ avant: 800, arriere: 700 })
    expect(b((c.avant + c.arriere) / 2).avant).toBeCloseTo(850)
    // Derrière les roues arrière, l'avant s'allège.
    expect(b(c.arriere - 500).avant).toBeLessThan(800)
  })

  it('compte un poids sur la roue gauche entièrement à gauche', () => {
    const voie = chassis(kangoo).voie
    expect(bilanPoids(projet({ poids: rien, masses, instances: [bloc(100, voie / 2, 0)] })).ecart).toBeCloseTo(100)
    expect(bilanPoids(projet({ poids: rien, masses, instances: [bloc(100, -voie / 2, 0)] })).ecart).toBeCloseTo(-100)
    expect(bilanPoids(projet({ poids: rien, masses, instances: [bloc(100, 300, 0), bloc(100, -300, 0)] })).ecart).toBeCloseTo(0)
  })

  it('le meuble tourné garde son centre', () => {
    const i = { ...bloc(50, 200, -300), rotY: 90 }
    const { centre } = bilanPoids(projet({ poids: rien, instances: [i] }))
    expect(centre.x).toBeCloseTo(200)
    expect(centre.z).toBeCloseTo(-300)
  })

  it('prévient en cas de surcharge, de déséquilibre et d’arrière trop lourd', () => {
    const textes = (instances: Instance[], m = {}) => bilanPoids(projet({ poids: rien, masses: { [kangoo.id]: { ...masses[kangoo.id], ...m } }, instances })).alertes.map((a) => a.texte).join('\n')
    expect(textes([bloc(300, 0, 0)])).toBe('')
    expect(textes([bloc(650, 0, 0)])).toContain('Trop lourd de 50 kg')
    expect(textes([bloc(560, 0, 500)])).toContain('Il ne reste que 40 kg')
    expect(textes([bloc(200, 500, 0)])).toContain('Déséquilibre à gauche')
    expect(textes([bloc(200, -500, 0)])).toContain('Déséquilibre à droite')
    expect(textes([bloc(500, 0, -1000)])).toContain('Trop de poids à l’arrière')
    expect(textes([bloc(300, 0, chassis(kangoo).arriere)], { essieuArriere: 850 })).toContain('Les roues arrière portent 50 kg de trop')
    expect(textes([bloc(120, 0, 0, { toit: true })])).toContain('Le toit porte 120 kg')
    expect(textes([bloc(1, 0, 0)], { vide: 2100 })).toContain('vérifie les deux chiffres')
  })

  it('signale les estimations et n’invente rien pour un véhicule sans donnée', () => {
    expect(bilanPoids(projet()).masses).toMatchObject({ ptacEstime: true, videEstime: true, videAvantEstime: true })
    expect(bilanPoids(projet({ masses })).masses).toMatchObject({ ptacEstime: false, videEstime: false, videAvantEstime: false })
    const b = bilanPoids(projet({ vehicule: vehicules.find((v) => v.id === 'renault-master-3-l2h2')! }))
    expect(b).toMatchObject({ limite: null, reste: null, total: null, essieux: null })
    expect(b.ajoute).toBeGreaterThan(0)
    // La copie du projet d'exemple garde les chiffres publiés de l'original.
    expect(bilanPoids(projet({ vehicule: { ...kangoo, id: `exemple-${kangoo.id}` } })).limite).toBe(bilanPoids(projet()).limite)
  })

  it('reconnaît tous les réservoirs des meubles prêts', () => {
    const l = MODELES.flatMap((m) => construireMeuble(m, MATERIAUX_DE_BASE).pieces).filter((p) => /eau/i.test(p.nom) && p.genre === 'equipement')
    const vus = Object.fromEntries(l.flatMap((p) => { const r = reservoir(p); return r ? [[p.nom, [Math.round(r.litres), r.vide, r.usee]]] : [] }))
    expect(vus).toEqual({
      'Réservoir d’eau 45 L': [45, 4, false], 'Réservoir d’eaux usées 45 L': [45, 4, true], 'Jerrican à poignée 10 L eau propre': [10, 0.6, false], 'Chauffe-eau 12 V 10 litres': [10, 6, false],
      'Jerrican 10 L eau propre': [10, 1, false], 'Jerrican 10 L eau usée': [10, 1, true],
    })
    expect(reservoir({ ...l[0], nom: 'Pompe à eau 12 V' } as Piece)).toBeNull()
  })

  it('compte l’eau, le contenu, les personnes et les bagages', () => {
    const eau = construireMeuble(modele('eqeau')!, MATERIAUX_DE_BASE)
    const i: Instance = { id: 'e', meuble: eau, pos: [0, 0, 0], rotY: 0, contenu: 7 }
    const b = bilanPoids(projet({ instances: [i], poids: { ...rien, passagers: 2, personne: 80, eauPropre: 50, affaires: 30, habillage: 20 } }))
    expect(b.ajoute).toBeCloseTo(4 + 22.5 + 7 + 240 + 30 + 20)
    expect(b.parGenre.reduce((s, g) => s + g.kg, 0)).toBeCloseTo(b.ajoute)
  })

  it('l’avant et l’arrière, la gauche et la droite retrouvent le poids total sur tous les véhicules', () => {
    for (const vehicule of vehicules) {
      const b = bilanPoids(projet({ vehicule, masses: { [vehicule.id]: { ptac: 3500, vide: 2000 } }, instances: [bloc(80, 300, -200)] }))
      expect(b.essieux!.avant + b.essieux!.arriere).toBeCloseTo(b.total!)
      const c = chassis(vehicule), av = vehicule.dimensions.longueur / 2 - vehicule.chargement.position.z
      expect(c.avant, vehicule.id).toBeGreaterThan(vehicule.chargement.longueur / 2)
      expect(c.avant, vehicule.id).toBeLessThan(av)
    }
  })
})
