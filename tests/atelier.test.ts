import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/scene/SceneAmenagement', () => ({ aimanter: (_i: unknown, pos: unknown) => pos }))
vi.mock('../src/plateforme', () => ({ ecrireJson: async () => {}, lireJson: async (_n: string, d: unknown) => d, pont: {} }))

import { annuler, atelierEnCours, atelierOrphelin, enregistrerDansBibliotheque, modifierAtelier, modifierPieces, ouvrirAtelier, poserMeuble, projetVide, retirerMeubleVide, supprimerInstance, useEtat, validerAtelier, VEHICULE_DE_SECOURS } from '../src/etat/etat'
import { construireMeuble, MODELES } from '../src/modele/meublesPrets'
import { MATERIAUX_DE_BASE } from '../src/modele/materiaux'

const get = useEtat.getState
const glaciere = () => construireMeuble(MODELES[0], MATERIAUX_DE_BASE)
const renommer = () => modifierAtelier((m) => ({ ...m, nom: 'Glacière' }))
let id = ''
beforeEach(() => {
  useEtat.setState({ projetId: 'p', projet: projetVide(VEHICULE_DE_SECOURS), passe: [], futur: [], atelier: null, onglet: 'amenagement', meublesPerso: [] })
  id = poserMeuble(glaciere())
})

describe('meuble en cours dans l’atelier', () => {
  it('ne compte plus une fois supprimé du véhicule, et revient avec Ctrl+Z', () => {
    ouvrirAtelier(get().projet.instances[0].meuble, id)
    expect(atelierEnCours(get())).toBe(false)
    renommer()
    expect(atelierEnCours(get())).toBe(true)
    useEtat.setState({ onglet: 'amenagement' })
    supprimerInstance(id)
    expect(atelierEnCours(get())).toBe(false)
    expect(atelierOrphelin(get())).toBe(true)
    annuler()
    expect(atelierEnCours(get())).toBe(true)
    expect(atelierOrphelin(get())).toBe(false)
  })

  it('retire du véhicule un meuble dont toutes les pièces sont supprimées', () => {
    ouvrirAtelier(get().projet.instances[0].meuble, id)
    modifierPieces(() => [], [])
    expect(atelierEnCours(get())).toBe(true)
    validerAtelier()
    expect(get().projet.instances).toEqual([])
    expect(get().atelier).toBeNull()
    annuler()
    expect(get().projet.instances.map((i) => i.id)).toEqual([id])
  })

  it('ne compte ni un meuble vidé, ni un meuble déjà rangé dans la bibliothèque', async () => {
    ouvrirAtelier(glaciere())
    renommer()
    expect(atelierEnCours(get())).toBe(true)
    await enregistrerDansBibliotheque()
    expect(atelierEnCours(get())).toBe(false)
    renommer()
    expect(atelierEnCours(get())).toBe(true)
    modifierPieces(() => [], [])
    expect(atelierEnCours(get())).toBe(false)
  })

  it('retire du véhicule un meuble vidé dès qu’on quitte l’atelier ou qu’on en ouvre un autre', () => {
    const vider = () => { ouvrirAtelier(get().projet.instances[0].meuble, id); modifierPieces(() => [], []) }
    vider()
    retirerMeubleVide()
    expect(get().projet.instances).toEqual([])
    expect(atelierEnCours(get())).toBe(false)
    useEtat.setState({ onglet: 'amenagement' })
    annuler()
    vider()
    ouvrirAtelier(glaciere())
    expect(get().projet.instances).toEqual([])
    expect(get().atelier?.instance).toBeNull()
  })

  it('garde dans le véhicule un meuble dont les pièces sont revenues', () => {
    ouvrirAtelier(get().projet.instances[0].meuble, id)
    modifierPieces(() => [], [])
    annuler()
    retirerMeubleVide()
    expect(get().projet.instances.map((i) => i.id)).toEqual([id])
    expect(atelierEnCours(get())).toBe(false)
  })
})
