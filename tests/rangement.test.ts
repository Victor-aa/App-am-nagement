import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { changerZone, COTES_BLOC, couperZone } from '../src/modele/bloc'
import { amenagerExemple } from '../src/modele/exemple'
import { MATERIAUX_DE_BASE as MAT } from '../src/modele/materiaux'
import { construireMeuble, modele, MODELES } from '../src/modele/meublesPrets'
import { bilanRangement } from '../src/modele/rangement'
import type { GenreZone, Instance, Meuble, Projet, ReglagesBloc, V3, Vehicule } from '../src/modele/types'

const { vehicules } = JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8')) as { vehicules: Vehicule[] }
const ducato = vehicules.find((v) => v.id === 'fiat-ducato-l3h2')!, kangoo = vehicules.find((v) => v.id === 'renault-kangoo-2-maxi')!
const faire = (id: string, o: { taille?: V3; params?: Record<string, number>; bloc?: ReglagesBloc } = {}) => construireMeuble(modele(id)!, MAT, o)
const pose = (meuble: Meuble, o: Partial<Instance> = {}): Instance => ({ id: 'a', meuble, pos: [0, 0, 0], rotY: 0, ...o })
const bilan = (l: Instance[], vehicule = ducato) => bilanRangement({ instances: l, vehicule })
const cases = (m: Meuble) => Object.fromEntries((bilan([pose(m)]).meubles[0]?.cases ?? []).map((c) => [c.nom, c.litres]))
const L = (...t: number[]) => Math.round(t.reduce((a, b) => a * b) / 1e6)

describe('volume de rangement', () => {
  it('mesure l’intérieur d’un placard, étagère retirée', () => {
    // 800 × 700 × 400 en 15 mm, fond de 5 mm : 770 × 670 × 380 derrière les portes, moins une étagère de 770 × 15 × 360.
    expect(cases(faire('basportes'))).toEqual({ 'Porte 1, Porte 2': expect.closeTo(L(770, 670, 380) - L(770, 15, 360), -1) })
    expect(cases(faire('basportes', { params: { etageres: 0 } }))['Porte 1, Porte 2']).toBe(L(770, 670, 380))
  })

  it('mesure la caisse de chaque tiroir, pas la place perdue autour', () => {
    const m = faire('tiroirs'), c = cases(m)
    const de = (nom: string) => m.pieces.find((p) => p.nom === nom)!.taille
    const [l, , p] = de('Tiroir 1, fond'), h = de('Tiroir 1, côté gauche')[1]
    expect(c).toEqual(Object.fromEntries([1, 2, 3, 4].map((k) => [`Tiroir ${k}`, L(l - 30, h, p - 30)])))
  })

  it('compte une soute, une étagère et un coffre à couvercle, mais pas la place sous une table', () => {
    expect(bilan([pose(faire('lit'))]).parGenre).toMatchObject({ tiroir: 0, ferme: 0, ouvert: expect.closeTo(795, -1) })
    expect(bilan([pose(faire('etagere'))]).parGenre.ouvert).toBeGreaterThan(95)
    expect(Object.keys(cases(faire('banquette')))).toEqual(['Assise'])
    for (const id of ['table', 'planchetable', 'cloison', 'coffreroue', 'toilettes']) expect(bilan([pose(faire(id))]).total, id).toBe(0)
  })

  it('ne compte pas une étagère tournée contre la paroi, ni un bloc sans ouverture', () => {
    const e = faire('etagere'), x = ducato.chargement.largeur / 2 - 150
    expect(bilan([pose(e, { pos: [x, 0, 0], rotY: 270 })]).total).toBeGreaterThan(80)
    expect(bilan([pose(e, { pos: [x, 0, 0], rotY: 90 })]).total).toBe(0)
    const ferme = bilan([pose(faire('bloc'))])
    expect(ferme.total).toBe(0)
    expect(ferme.meubles[0].perdu).toBeGreaterThan(250)
  })

  it('suit les façades d’un bloc à modeler', () => {
    const b = (genre: GenreZone) => bilan([pose(faire('bloc', { bloc: { faces: { avant: { id: 'avant', genre } } } }))])
    expect(b('porte').parGenre.ferme).toBeGreaterThan(200)
    expect(b('vide').parGenre.ouvert).toBeGreaterThan(200)
    expect(b('long').parGenre.tiroir).toBeGreaterThan(120)
    expect(b('tiroir').total).toBeLessThan(b('long').total)
    expect(bilan([pose(faire('bloc', { bloc: { dessus: 'couvercle' } }))]).parGenre.ferme).toBeGreaterThan(200)
  })

  it('mesure pareil un tiroir qui sort vers l’avant, l’arrière ou un côté', () => {
    const t = (face: 'avant' | 'arriere' | 'gauche' | 'droite', genre: GenreZone) => bilan([pose(faire('bloc', { taille: [900, 400, 900], bloc: { faces: { [face]: { id: face, genre } } } }))]).parGenre.tiroir
    for (const genre of ['tiroir', 'long'] as const) {
      expect(t('avant', genre)).toBeGreaterThan(90)
      for (const face of ['arriere', 'gauche', 'droite'] as const) expect(t(face, genre), `${face} ${genre}`).toBe(t('avant', genre))
    }
  })

  it('retire ce qui est posé dans un meuble, et le remet si on l’enlève', () => {
    const m = faire('bloc', { bloc: { faces: { avant: { id: 'avant', genre: 'vide' } } } }), boite = faire('eqeau')
    const vide = bilan([pose(m)]).total, avec = bilan([pose(m), pose(boite, { id: 'b', pos: [0, 15, 0] })]).total
    expect(vide - avec).toBeGreaterThanOrEqual(Math.min(20, L(...boite.taille) - 5))
    expect(bilan([pose(m), pose(boite, { id: 'b', pos: [0, 900, 0] })]).total).toBe(vide)
  })

  it('compte le grand tiroir vide jusqu’en haut, et ce qui reste quand la cuisine est dedans', () => {
    const t = (contenu: number) => cases(faire('peignecuisine', { params: { contenu } }))['Tiroir cuisine'] ?? 0
    expect(t(2)).toBeGreaterThan(t(0) + 50)
    expect(t(2)).toBeLessThan(L(1000, 385, 560))
  })

  it('met les frigos à part, et laisse l’utilisateur ne pas compter un meuble', () => {
    const b = bilan([pose(faire('eqfrigo')), pose(faire('tiroirs'), { id: 'b' }), pose(faire('lit'), { id: 'c', pos: [0, 0, 1500], horsRangement: true })])
    expect(b.frais).toEqual([expect.objectContaining({ litres: 50 })])
    expect(b.total).toBe(b.meubles.find((m) => m.id === 'b')!.litres)
    expect(b.meubles.find((m) => m.id === 'c')).toMatchObject({ exclu: true })
  })

  it('retire le passage de roue et ce que la paroi recoupe', () => {
    const m = faire('bloc', { taille: [900, 500, 500], bloc: { faces: { avant: { id: 'avant', genre: 'porte' } } } }), r = kangoo.passagesRoue!
    const i = pose(m, { pos: [kangoo.chargement.largeur / 2 - 255, 0, r.z], rotY: 270 })
    const libre = bilan([{ ...i, pos: [0, 0, 0] }], { ...kangoo, passagesRoue: null }).total
    for (const x of [i, { ...i, adapte: { jeu: 5 } }]) {
      const t = bilan([x], kangoo).total
      expect(t).toBeLessThan(libre - 10)
      expect(t).toBeGreaterThan(libre / 3)
    }
  })

  it('ne trouve jamais plus de place qu’il n’y en a, quels que soient le meuble et son sens', () => {
    const genres: GenreZone[] = ['tiroir', 'porte', 'vide', 'long', 'panneau']
    const blocs = Array.from({ length: 60 }, (_, k) => {
      let b: ReglagesBloc = { dessus: (['panneau', 'lattes', 'couvercle', 'vide'] as const)[k % 4] }
      COTES_BLOC.forEach((f, n) => { if ((k >> n) & 1) { b = couperZone(b, f, f, k % 3 ? 'colonnes' : 'rangs'); const x = b.faces![f]!; if ('zones' in x) for (const [q, z] of x.zones.entries()) if ('id' in z) b = changerZone(b, f, z.id, { genre: genres[(k + n + q) % 5], tablettes: k % 3 }) } })
      return faire('bloc', { taille: [600 + 20 * k, 300 + 10 * k, 500 + 15 * k], bloc: b })
    })
    for (const m of [...MODELES.map((x) => construireMeuble(x, MAT)), ...blocs]) {
      const dehors = L(...m.taille) - L(...[m.pieces.filter((p) => p.genre === 'panneau').reduce((s, p) => s + p.taille[0] * p.taille[1] * p.taille[2], 0)])
      const totaux = [0, 90].map((rotY) => bilan([pose(m, { rotY })], { ...ducato, chargement: { ...ducato.chargement, largeur: 6000, profil: undefined, longueur: 8000 }, passagesRoue: null }).total)
      expect(totaux[0], m.nom).toBeLessThanOrEqual(dehors + 3)
      expect(Math.abs(totaux[0] - totaux[1]), m.nom).toBeLessThanOrEqual(2)
    }
  })

  it('donne un total cohérent à l’aménagement d’exemple', () => {
    const p = amenagerExemple({ version: 1, nom: 'x', vehicule: kangoo, instances: [], materiaux: MAT, reglages: { trait: 3, bord: 0 } } as Projet), b = bilanRangement(p)
    expect(b.total).toBeGreaterThan(100)
    expect(b.total).toBeLessThan(1500)
    expect(b.total).toBe(b.meubles.reduce((s, m) => s + m.litres, 0))
  })
})
