import { readFileSync } from 'node:fs'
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

import { allerAccueil, changerInstance, corrigerVehicule, creerProjet, demarrer, poserMeuble, renommerProjet, supprimerInstance, toutOuvrir, useEtat } from '../src/etat/etat'
import { allerEtape, chargerGuide, commencerVisite, quitterVisite, reprendreVisite, useGuide } from '../src/etat/guide'
import { instancesReelles } from '../src/modele/adaptation'
import { controler } from '../src/modele/controles'
import { construireMeuble, modele } from '../src/modele/meublesPrets'
import { controlerOuvertures } from '../src/modele/ouvertures'
import type { Vehicule } from '../src/modele/types'
import { A_AJOUTER, PARCOURS, VISITE } from '../src/ui/etapesGuide'
import { placer } from '../src/ui/placement'

const { vehicules } = JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8')) as { vehicules: Vehicule[] }
const get = useEtat.getState
const alertes = () => { const p = get().projet, l = instancesReelles(p); return [...controler(l, p.vehicule), ...controlerOuvertures(l, p.vehicule)].map((a) => a.texte) }
const vu = () => ({ projet: get().projet, onglet: get().onglet, selection: get().selection })

beforeEach(async () => {
  disque.clear()
  vi.stubGlobal('fetch', async () => ({ json: async () => ({ vehicules }) }))
  useEtat.setState({ projetId: null, projets: [], modifie: false })
  useGuide.setState({ visite: null, fenetre: false, montre: null, creer: false })
  await demarrer()
})

describe('projet d’exemple', () => {
  it('ne contient aucun défaut, et garde la place du placard que la visite fait ajouter', async () => {
    await commencerVisite()
    expect(get().projet.instances.length).toBeGreaterThan(1)
    expect(alertes()).toEqual([])
    poserMeuble(construireMeuble(modele(A_AJOUTER)!, get().projet.materiaux))
    expect(alertes()).toEqual([])
  })

  it('laisse les autres projets et leurs véhicules intacts, même si on mesure le van de l’exemple', async () => {
    await creerProjet('Mon Kangoo', vehicules[0])
    const id = get().projetId!
    await allerAccueil()
    const avant = disque.get(`projets/${id}.json`)
    await commencerVisite()
    const v = get().projet.vehicule
    await corrigerVehicule({ ...v, chargement: { ...v.chargement, longueur: 1900 } }, true)
    await allerAccueil()
    expect(disque.get(`projets/${id}.json`)).toBe(avant)
    expect(get().catalogue.find((x) => x.id === vehicules[0].id)!.chargement.longueur).toBe(vehicules[0].chargement.longueur)
  })

  it('est repris d’une visite à l’autre, mais jamais s’il a été renommé ou vidé', async () => {
    await commencerVisite()
    const a = get().projetId!
    quitterVisite()
    await commencerVisite()
    expect(get().projetId).toBe(a)
    await allerAccueil()
    await renommerProjet(a, 'Mon van')
    await commencerVisite()
    const b = get().projetId!
    expect(b).not.toBe(a)
    for (const i of get().projet.instances) supprimerInstance(i.id)
    await allerAccueil()
    await commencerVisite()
    expect([a, b]).not.toContain(get().projetId)
  })
})

describe('visite', () => {
  it('reprend à la même étape après un redémarrage, et reste fermée une fois quittée', async () => {
    await commencerVisite()
    const id = get().projetId
    allerEtape(4)
    await allerAccueil()
    useGuide.setState({ visite: null })
    await chargerGuide()
    expect(useGuide.getState().visite).toEqual({ projetId: id, etape: 4 })
    await reprendreVisite()
    expect(get().projetId).toBe(id)
    quitterVisite()
    await chargerGuide()
    expect(useGuide.getState().visite).toBeNull()
  })

  it('reconnaît ce que la personne a fait', async () => {
    await commencerVisite()
    const fait = (titre: string, action: () => void) => {
      const e = VISITE.find((x) => x.titre === titre)!, avant = get().projet
      expect(e.fait!(avant, vu()), titre).toBe(false)
      action()
      expect(e.fait!(avant, vu()), titre).toBe(true)
    }
    fait('Ouvre les meubles', () => toutOuvrir(1))
    let id = ''
    const placard = construireMeuble(modele(A_AJOUTER)!, get().projet.materiaux)
    fait('Ajoute un placard', () => { id = poserMeuble(placard) })
    fait('Change sa taille', () => changerInstance(id, { meuble: construireMeuble(modele(A_AJOUTER)!, get().projet.materiaux, { taille: [800, 300, 300] }) }))
    fait('Déplace-le', () => changerInstance(id, { pos: [0, 850, 0] }))
    fait('Passe au bois', () => useEtat.setState({ onglet: 'decoupe' }))
    fait('Passe au montage', () => useEtat.setState({ onglet: 'notice' }))
  })
})

it('le parcours suit l’état du projet', async () => {
  await creerProjet('Vide', vehicules[0])
  const etat = () => PARCOURS.map((e) => e.faite(get().projet, alertes().length))
  expect(etat()).toEqual([true, false, false, false, false, false, false, null, null])
  await commencerVisite()
  expect(etat()).toEqual([true, true, true, false, false, false, false, null, null])
})

describe('place de la carte', () => {
  const carte = { l: 268, h: 200 }, ecran = { l: 1024, h: 640 }
  it('se met à côté de la cible, du côté où il y a la place', () => {
    expect(placer({ x: 10, y: 200, l: 230, h: 100 }, carte, ecran)).toEqual({ x: 252, y: 150 })
    expect(placer({ x: 750, y: 200, l: 260, h: 100 }, carte, ecran).x).toBe(470)
    expect(placer({ x: 300, y: 10, l: 500, h: 40 }, carte, ecran).y).toBe(62)
    expect(placer({ x: 200, y: 590, l: 700, h: 40 }, carte, ecran).y).toBe(378)
  })
  it('reste toujours entière à l’écran', () => {
    for (const c of [null, { x: 0, y: 0, l: 1024, h: 640 }, { x: -50, y: 620, l: 100, h: 300 }]) {
      const p = placer(c, carte, ecran)
      expect(p.x >= 0 && p.y >= 0 && p.x + carte.l <= 1024 && p.y + carte.h <= 640).toBe(true)
    }
  })
})
