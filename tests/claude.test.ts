import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/scene/pieces3d', () => ({ photo: () => 'png' }))
vi.mock('../src/scene/SceneAmenagement', () => ({ aimanter: (_i: unknown, pos: unknown) => pos }))
const ecrits: Record<string, unknown> = {}
vi.mock('../src/plateforme', () => ({ ecrireJson: async (n: string, v: unknown) => { ecrits[n] = v }, lireJson: async (_n: string, d: unknown) => d, pont: {} }))

import { executer } from '../src/claude/outils'
import { anomalies, lirePieces } from '../src/claude/pieces'
import { annuler, ouvrirAtelier, modifierAtelier, projetVide, useEtat, VEHICULE_DE_SECOURS } from '../src/etat/etat'
// @ts-expect-error fichier CommonJS de la partie Electron, sans types
import outils from '../electron/outils.cjs'
import { MATERIAUX_DE_BASE as mats } from '../src/modele/materiaux'

const { OUTILS } = outils as { OUTILS: { name: string }[] }
const cote = (nom: string, x: number) => ({ nom, genre: 'panneau', materiau: 'peuplier15', taille: [15, 400, 300], pos: [x, 0, 0] })
const fond = { nom: 'Dessous', genre: 'panneau', materiau: 'peuplier15', taille: [470, 15, 300], pos: [15, 0, 0] }
const boite = [cote('Gauche', 0), cote('Droit', 485), fond]
const lire = async (outil: string, args = {}) => {
  const r = await executer(outil, args)
  if (r.erreur) throw new Error(r.erreur)
  return JSON.parse(r.texte!)
}

beforeEach(() => useEtat.setState({ projetId: 'p1', projets: [], projet: projetVide(VEHICULE_DE_SECOURS), passe: [], futur: [], meublesPerso: [], atelier: null, onglet: 'amenagement', selection: null }))

describe('pièces décrites par Claude', () => {
  it('déduit l’axe et refuse une mauvaise épaisseur en nommant chaque pièce', () => {
    expect(lirePieces(boite, mats).map((p) => p.axe)).toEqual([0, 0, 1])
    expect(() => lirePieces([{ ...fond, taille: [470, 18, 300] }, { ...cote('A', 0), materiau: 'chene' }], mats)).toThrow(/Pièce 1 \(Dessous\)[^]*15 mm[^]*Pièce 2 \(A\)[^]*chene/)
  })
  it('lit les barres et leur section', () => {
    const b = { nom: 'Latte', genre: 'barre', materiau: 'latte18', taille: [900, 18, 70], pos: [0, 0, 0] }
    expect(lirePieces([b], mats)[0].axe).toBe(0)
    expect(() => lirePieces([{ ...b, taille: [900, 20, 70] }], mats)).toThrow('section')
  })
  it('refuse une découpe hors du panneau', () => {
    expect(() => lirePieces([{ ...fond, decoupes: [{ forme: 'rond', u: 900, v: 100, l: 50 }] }], mats)).toThrow('hors du panneau')
  })
  it('signale les chevauchements et les pièces isolées', () => {
    expect(anomalies(lirePieces(boite, mats))).toEqual([])
    expect(anomalies(lirePieces([...boite, cote('Loin', 900)], mats))).toEqual([expect.stringContaining('Loin')])
    expect(anomalies(lirePieces([...boite, cote('Dedans', 480)], mats))[0]).toContain('chevauchent')
  })
})

describe('outils de Claude', () => {
  it('sont tous exécutables', async () => {
    for (const o of OUTILS) expect((await executer(o.name, {})).erreur ?? '').not.toContain('Outil inconnu')
    expect((await executer('toString', {})).erreur).toContain('Outil inconnu')
  })
  it('crée un meuble dans la bibliothèque et le véhicule, annulable en une fois', async () => {
    const r = await lire('creer_meuble', { nom: 'Boîte', pieces: boite, destination: 'les_deux', position: [0, 0, 500], rotation: -90 })
    expect(r).toMatchObject({ taille: [500, 400, 300], position: [0, 0, 500], rotation: 270, anomalies: [], problemes_de_placement: [] })
    expect(ecrits['meubles.json']).toMatchObject([{ id: r.id_bibliotheque, materiauxInclus: [{ id: 'peuplier15' }] }])
    annuler()
    expect(useEtat.getState().projet.instances).toEqual([])
    expect(useEtat.getState().meublesPerso).toHaveLength(1)
  })
  it('n’enregistre rien si une pièce est refusée', async () => {
    expect((await executer('creer_meuble', { nom: 'X', pieces: [{ ...fond, taille: [1, 2, 3] }] })).erreur).toContain('Rien n’a été enregistré')
    expect(useEtat.getState().meublesPerso).toEqual([])
  })
  it('part d’un modèle prêt et garde ses options', async () => {
    const r = await lire('creer_depuis_modele', { modele: 'tiroirs', nom: 'Tiroirs', taille: [600, 5000, 450], options: { tiroirs: 3 }, materiaux: { facade: 'bouleau15' }, destination: 'vehicule' })
    expect(r.anomalies[0]).toContain('5000')
    const m = useEtat.getState().projet.instances[0].meuble
    expect(m).toMatchObject({ modele: 'tiroirs', params: { tiroirs: 3 }, materiaux: { facade: 'bouleau15', structure: 'peuplier15' } })
    expect((await lire('modifier_meuble', { id: r.id_vehicule, options: { tiroirs: 5 } })).taille[0]).toBe(600)
    expect(useEtat.getState().projet.instances[0].meuble.params!.tiroirs).toBe(5)
  })
  it('relit ce qu’il écrit : pièces lues puis renvoyées sans changement', async () => {
    const { id_bibliotheque: id } = await lire('creer_depuis_modele', { modele: 'cuisine' })
    const lu = await lire('lire_meuble', { id })
    await lire('modifier_meuble', { id, pieces: lu.pieces })
    const relu = await lire('lire_meuble', { id })
    expect(relu.pieces).toEqual(lu.pieces)
    expect(relu.modele).toBeUndefined()
  })
  it('ne touche pas un meuble en cours de modification dans l’atelier', async () => {
    const { id_vehicule: id } = await lire('creer_meuble', { nom: 'Boîte', pieces: boite, destination: 'vehicule' })
    ouvrirAtelier(useEtat.getState().projet.instances[0].meuble, id)
    modifierAtelier((m) => ({ ...m, nom: 'En cours' }))
    expect((await executer('modifier_meuble', { id, nom: 'Autre' })).erreur).toContain('atelier')
  })
  it('crée des portes et des tiroirs qui s’ouvrent, avec le pivot dans le repère final', async () => {
    const porte = { nom: 'Porte', genre: 'panneau', materiau: 'peuplier15', taille: [500, 400, 15], pos: [0, 0, 300] }
    const decale = [...boite, porte].map((p) => ({ ...p, pos: [p.pos[0] + 100, p.pos[1], p.pos[2]] }))
    const { id_bibliotheque: id } = await lire('creer_meuble', { nom: 'Placard', pieces: decale, ouvertures: [{ nom: 'Porte', sens: 'droite', pieces: ['Porte'] }] })
    const meuble = () => useEtat.getState().meublesPerso.find((m) => m.id === id)!
    expect(meuble().ouvertures).toMatchObject([{ genre: 'porte', etapes: [{ pivot: [500, 0, 315], pieces: [meuble().pieces[3].id] }] }])
    // Les pièces sont recréées : la porte doit rester ouvrante, à sa nouvelle place.
    await lire('modifier_meuble', { id, pieces: [...boite, { ...porte, taille: [450, 400, 15] }] })
    expect(meuble().ouvertures).toMatchObject([{ etapes: [{ pivot: [450, 0, 315], pieces: [meuble().pieces[3].id] }] }])
    expect((await lire('lire_meuble', { id })).ouvertures).toEqual([{ nom: 'Porte', sens: 'droite', pieces: ['Porte'] }])
    expect((await executer('modifier_meuble', { id, ouvertures: [{ nom: 'X', sens: 'bas', pieces: ['Rien'] }] })).erreur).toContain('Rien')
    await lire('modifier_meuble', { id, ouvertures: [] })
    expect(meuble().ouvertures).toEqual([])
  })
  it('garde les ouvertures d’un modèle prêt dont les pièces sont réécrites', async () => {
    for (const modele of ['tiroirs', 'placardhaut', 'banquette']) {
      const { id_bibliotheque: id } = await lire('creer_depuis_modele', { modele })
      const avant = await lire('lire_meuble', { id })
      const pivots = () => useEtat.getState().meublesPerso.find((m) => m.id === id)!.ouvertures!.map((o) => o.etapes[0].pivot)
      const p = pivots()
      expect((await lire('modifier_meuble', { id, pieces: avant.pieces })).anomalies).toEqual([])
      expect((await lire('lire_meuble', { id })).ouvertures).toEqual(avant.ouvertures)
      expect(avant.ouvertures.length).toBeGreaterThan(0)
      if (modele === 'placardhaut') pivots().forEach((v, i) => v.slice(1).forEach((x, a) => expect(Math.abs(x - p[i][a + 1])).toBeLessThan(3)))
    }
  })
})

describe('projet dans lequel Claude travaille', () => {
  const autre = { id: 'p2', modifie: 1, projet: { ...projetVide(VEHICULE_DE_SECOURS), nom: 'Fourgon' } }

  it('sans projet ouvert, ne crée que dans la bibliothèque', async () => {
    useEtat.setState({ projetId: null, projets: [autre] })
    const vu = await lire('voir_amenagement')
    expect(vu.projet_ouvert).toBeNull()
    expect(vu.projets.map((p: { id: string }) => p.id)).toEqual(['p2'])
    expect((await executer('creer_meuble', { nom: 'Boîte', pieces: boite, destination: 'les_deux' })).erreur).toMatch(/Aucun projet/)
    expect(useEtat.getState().meublesPerso).toHaveLength(0)
    await lire('creer_meuble', { nom: 'Boîte', pieces: boite })
    expect(useEtat.getState().meublesPerso).toHaveLength(1)
  })

  it('enregistre le projet en cours avant d’en ouvrir un autre', async () => {
    useEtat.setState({ projets: [autre], modifie: true })
    await lire('creer_meuble', { nom: 'Boîte', pieces: boite, destination: 'vehicule' })
    expect((await lire('ouvrir_projet', { id: 'p2' })).projet_ouvert.nom).toBe('Fourgon')
    expect(useEtat.getState().projet.instances).toHaveLength(0)
    expect((ecrits['projets/p1.json'] as typeof autre).projet.instances).toHaveLength(1)
  })
})
