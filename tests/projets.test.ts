import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/scene/SceneAmenagement', () => ({ aimanter: (_i: unknown, pos: unknown) => pos }))
const disque = new Map<string, string>()
vi.mock('../src/plateforme', () => ({
  ecrireJson: async (n: string, v: unknown) => { disque.set(n, JSON.stringify(v)) },
  lireJson: async (n: string, d: unknown) => (disque.has(n) ? JSON.parse(disque.get(n)!) : d),
  pont: {
    supprimer: async (n: string) => { disque.delete(n) },
    listerProjets: async () => [...disque.keys()].flatMap((k) => /^projets\/(.+)\.json$/.exec(k)?.[1] ?? []),
  },
}))

import { ajouterVehicule, allerAccueil, creerProjet, demarrer, dupliquerProjet, renommerProjet, modifierProjet, octetsVehicule, ouvrirProjet, projetVide, supprimerProjet, useEtat, VEHICULE_DE_SECOURS } from '../src/etat/etat'
import { COTES_DE_DEPART, vehiculeDepuisCotes } from '../src/modele/maquette'

const get = useEtat.getState
const noms = () => get().projets.map((p) => p.projet.nom)
beforeEach(() => {
  disque.clear()
  vi.stubGlobal('fetch', async () => ({ json: async () => ({ vehicules: [] }) }))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  // Les projets sont triés par date : deux actions du test ne doivent pas tomber dans la même milliseconde.
  let heure = 1e12
  vi.spyOn(Date, 'now').mockImplementation(() => heure++)
  useEtat.setState({ projetId: null, projets: [], modifie: false })
})

describe('projets', () => {
  it('démarre sur l’accueil et reprend l’ancien aménagement une seule fois', async () => {
    disque.set('reprise.json', JSON.stringify({ ...projetVide(VEHICULE_DE_SECOURS), nom: 'Mon Kangoo' }))
    await demarrer()
    expect(get().projetId).toBeNull()
    expect(noms()).toEqual(['Mon Kangoo'])
    expect(disque.has('reprise-ancienne.json')).toBe(true)
    await demarrer()
    expect(noms()).toEqual(['Mon Kangoo'])
  })

  it('enregistre le projet en le quittant et le retrouve au démarrage suivant', async () => {
    await creerProjet('A', VEHICULE_DE_SECOURS)
    const a = get().projetId!
    await creerProjet('B', VEHICULE_DE_SECOURS)
    await ouvrirProjet(a)
    modifierProjet((p) => ({ ...p, nom: 'A2' }))
    await allerAccueil()
    expect(get().projetId).toBeNull()
    await demarrer()
    expect(noms()).toEqual(['A2', 'B'])
    const copie = await dupliquerProjet(a)
    expect(noms()).toContain('A2 (copie)')
    await renommerProjet(copie, 'Lit en largeur')
    await demarrer()
    expect(noms()).toEqual(['Lit en largeur', 'A2', 'B'])
    await supprimerProjet(a)
    expect(disque.has(`projets/${a}.json`)).toBe(false)
  })

  it('garde une maquette sans chercher de fichier 3D', async () => {
    const v = vehiculeDepuisCotes(COTES_DE_DEPART)
    await ajouterVehicule(v, null)
    expect(get().vehiculesPerso).toContainEqual(v)
    expect(await octetsVehicule(v)).toBeNull()
  })
})
