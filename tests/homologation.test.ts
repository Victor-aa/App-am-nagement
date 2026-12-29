import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { amenagerExemple } from '../src/modele/exemple'
import { controles, elementsPlan, enRoulant, equipementsRequis, piecesDossier, poidsHomologation, portesPlan } from '../src/modele/homologation'
import { MATERIAUX_DE_BASE } from '../src/modele/materiaux'
import { construireMeuble, modele } from '../src/modele/meublesPrets'
import { bilanPoids } from '../src/modele/poids'
import type { Projet, V3, Vehicule } from '../src/modele/types'

const { vehicules } = JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8')) as { vehicules: Vehicule[] }
const kangoo = vehicules.find((v) => v.id === 'renault-kangoo-2-maxi')!
const projet = (l: [string, V3?][] = [], o: Partial<Projet> = {}): Projet => ({
  version: 1, nom: 'x', vehicule: kangoo, materiaux: MATERIAUX_DE_BASE, reglages: { trait: 3, bord: 0 },
  instances: l.map(([id, pos = [0, 0, 0]], k) => ({ id: `${id}${k}`, meuble: construireMeuble(modele(id)!, MATERIAUX_DE_BASE), pos, rotY: 0 })), ...o,
})
const etats = (p: Projet) => Object.fromEntries(equipementsRequis(p).map((x) => [x.cle, x.etat]))
const requises = (p: Projet) => piecesDossier(p).filter((x) => x.requise).map((x) => x.numero)
const controle = (p: Projet, cle: string) => controles(p).find((x) => x.cle === cle)

describe('les quatre équipements', () => {
  it('un van vide n’en a aucun', () => expect(etats(projet())).toEqual({ sieges: 'non', couchage: 'non', cuisine: 'non', rangement: 'non' }))
  it('une dînette, un bloc cuisine et sa plaque les réunissent', () =>
    expect(etats(projet([['dinette'], ['cuisine'], ['eqplaque']]))).toEqual({ sieges: 'oui', couchage: 'oui', cuisine: 'oui', rangement: 'oui' }))
  it('l’exemple du Kangoo n’a pas de table', () => expect(etats(amenagerExemple(projet()))).toEqual({ sieges: 'non', couchage: 'oui', cuisine: 'oui', rangement: 'oui' }))
  it('un évier sans rien pour cuire ne suffit pas, un réchaud posé seul est à fixer', () => {
    expect(etats(projet([['cuisine']])).cuisine).toBe('non')
    expect(etats(projet([['cuisine'], ['eqrechaud']])).cuisine).toBe('voir')
  })
  it('une table sans siège reste à vérifier, et un coffre à toilettes n’est pas un siège', () => expect(etats(projet([['table'], ['toilettes']])).sieges).toBe('voir'))
  it('un meuble en tablettes n’est pas une table', () => expect(etats(projet([['etagere'], ['banquette']])).sieges).toBe('non'))
})

describe('charge restante', () => {
  const masses = { [kangoo.id]: { ptac: 2200, vide: 1435 } }
  it('suit la formule du tableur officiel', () => {
    const p = projet([], { masses, homologation: { places: 2 }, poids: { habillage: 0 } }), m = poidsHomologation(p)
    expect(m).toEqual({ ordre: 1435, utile: 2200 - 1435 - 150, minimum: 10 * (2 + 4.666), estime: false })
    expect(controle(p, 'poids')!.etat).toBe('oui')
  })
  it('compte l’eau propre pleine et les eaux usées vides, quel que soit le réglage du voyage', () => {
    const base = { masses, poids: { habillage: 0, eauPropre: 0, eauUsee: 100 } }
    const p = projet([['eqeau'], ['eqeausale']], base), b = bilanPoids(p)
    const vides = b.parGenre.find((g) => g.genre === 'equipements')!.kg
    expect(poidsHomologation(p).ordre).toBeCloseTo(1435 + vides + 45, 5)
  })
  it('refuse un van trop chargé, et ne conclut pas sur des poids estimés ou inconnus', () => {
    expect(controle(projet([], { masses: { [kangoo.id]: { ptac: 1600, vide: 1435 } } }), 'poids')!.etat).toBe('non')
    expect(controle(projet(), 'poids')!.etat).toBe('voir')
    const sans = projet([], { vehicule: vehicules.find((v) => v.id === 'ford-transit-l3h2')! })
    expect(poidsHomologation(sans).ordre).toBeNull()
    expect(controle(sans, 'poids')!.etat).toBe('voir')
  })
})

describe('pièces du dossier', () => {
  it('garde les seize numéros de la fiche nationale', () => expect(piecesDossier(projet()).map((x) => x.numero)).toEqual([...Array(16)].map((_, k) => k + 1)))
  it('ne demande que ce qui concerne le projet', () => {
    expect(requises(projet())).toEqual([1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 13])
    expect(requises(projet([['eqchauffage'], ['eqfrigo']]))).toEqual([1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 13, 15, 16])
    expect(requises(projet([], { homologation: { sieges: true, structure: true } }))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14])
  })
  it('le certificat gaz ne concerne que les projets au gaz', () => {
    const nom = (p: Projet) => piecesDossier(p)[12].nom
    expect(nom(projet())).not.toContain('1949')
    expect(nom(projet([['eqgaz']]))).toContain('1949')
  })
  it('liste les appareils qui marchent en roulant', () => expect(enRoulant(projet([['eqfrigo'], ['eqmppt'], ['eqspot']]))).toHaveLength(2))
})

describe('plan coté', () => {
  it('numérote de l’avant vers l’arrière et mesure depuis l’essieu avant', () => {
    const l = elementsPlan(projet([['banquette', [0, 0, -500]], ['eqspot'], ['eqeau', [0, 0, 400]]]))
    expect(l.map((e) => [e.numero, e.id])).toEqual([[1, 'eqeau2'], [2, 'banquette0']])
    // Essieu arrière du Kangoo à z = -438, empattement 3081.
    expect(l.map((e) => e.essieu)).toEqual([-438 + 3081 - 400, -438 + 3081 + 500])
    expect(l.map((e) => e.litres)).toEqual([45, null])
  })
  it('donne les portes de tous les véhicules', () => { for (const v of vehicules) expect(portesPlan(projet([], { vehicule: v })).every((d) => d.essieu > 0 && d.largeur > 0), v.id).toBe(true) })
})
