import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/plateforme', () => ({ ecrireJson: async () => {}, lireJson: async (_n: string, d: unknown) => d, pont: {} }))

import { ajusterMatelas, annuler, changerInstance, dupliquerInstance, ouvrir, poserMatelas, poserMeuble, projetVide, reconstruire, supprimerInstance, tailler, useEtat } from '../src/etat/etat'
import { boiteInstance } from '../src/modele/aimants'
import { controler } from '../src/modele/controles'
import { couchages } from '../src/modele/comparaison'
import { MATERIAUX_DE_BASE as MAT } from '../src/modele/materiaux'
import { construireMeuble, modele } from '../src/modele/meublesPrets'
import { controlerOuvertures, encombrementOuvert } from '../src/modele/ouvertures'
import type { CoteBloc, Instance, V3, Vehicule } from '../src/modele/types'

const { vehicules } = JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8')) as { vehicules: Vehicule[] }
const kangoo = vehicules.find((v) => v.id === 'renault-kangoo-2-maxi')!
const l = () => useEtat.getState().projet.instances
const i = (id: string) => l().find((x) => x.id === id)!
const bloc = (taille: V3, pos: V3 = [0, 0, 0], rotY = 0) => { const id = poserMeuble(construireMeuble(modele('bloc')!, MAT, { taille })); changerInstance(id, { pos, rotY }); return id }
const matelas = () => l().find((x) => x.meuble.modele === 'matelas') as Instance

beforeEach(() => { useEtat.setState({ projet: projetVide(kangoo, MAT), passe: [], futur: [], selection: null }) })

describe('matelas posé sur un bloc', () => {
  it('prend la taille du bloc et la suit', () => {
    const b = bloc([900, 400, 1500])
    poserMatelas(b)
    expect([matelas().meuble.taille, matelas().pos, matelas().sur]).toEqual([[900, 120, 1500], [0, 400, 0], { id: b }])
    changerInstance(b, { meuble: tailler(i(b).meuble, [1000, 300, 1600]) })
    changerInstance(b, { pos: [50, 0, 100] })
    expect([matelas().meuble.taille, matelas().pos]).toEqual([[1000, 120, 1600], [50, 300, 100]])
    changerInstance(b, { rotY: 90, pos: [0, 0, 0] })
    expect(boiteInstance(matelas()).min[0]).toBeGreaterThanOrEqual(-800)
    expect(matelas().rotY).toBe(90)
    expect(controler(l(), kangoo).filter((a) => a.texte.startsWith('et'))).toEqual([])
    annuler()
    expect(matelas().rotY).toBe(0)
  })
  it('garde son épaisseur, et n’est plus à la bonne mesure si on le retaille', () => {
    const b = bloc([900, 400, 1500])
    poserMatelas(b)
    const id = matelas().id
    changerInstance(id, { meuble: tailler(matelas().meuble, [900, 80, 1500]) })
    changerInstance(b, { meuble: tailler(i(b).meuble, [800, 400, 1500]) })
    expect(matelas().meuble.taille).toEqual([800, 80, 1500])
    changerInstance(id, { meuble: tailler(matelas().meuble, [700, 80, 1500]) })
    expect([matelas().sur, matelas().meuble.taille[0]]).toEqual([null, 700])
    ajusterMatelas(id)
    expect([matelas().sur, matelas().meuble.taille[0]]).toEqual([{ id: b }, 800])
  })
  it('couvre deux blocs collés de même hauteur, ou un seul si on le demande', () => {
    const a = bloc([600, 400, 1500], [-300, 0, 0]), c = bloc([500, 400, 1500], [250, 0, 0])
    poserMatelas(a)
    expect([matelas().meuble.taille, matelas().pos]).toEqual([[1100, 120, 1500], [-50, 400, 0]])
    changerInstance(c, { meuble: tailler(i(c).meuble, [500, 350, 1500]) })
    expect(matelas().meuble.taille[0]).toBe(600)
    changerInstance(c, { meuble: tailler(i(c).meuble, [500, 400, 1500]) })
    ajusterMatelas(matelas().id, { seul: true })
    expect(matelas().meuble.taille[0]).toBe(600)
  })
  it('se pose en le faisant glisser sur un bloc, et redescend quand on l’enlève', () => {
    const a = bloc([800, 400, 800], [0, 0, 500])
    poserMeuble(construireMeuble(modele('matelas')!, MAT, { taille: [600, 100, 600] }), [0, -600])
    const id = matelas().id
    expect([matelas().sur, matelas().pos[1]]).toEqual([undefined, 0])
    changerInstance(id, { pos: [0, 0, 500] })
    expect([matelas().sur, matelas().pos, matelas().meuble.taille]).toEqual([{ id: a }, [0, 400, 500], [800, 100, 800]])
    changerInstance(id, { pos: [0, 400, -600] })
    expect([matelas().sur, matelas().pos[1]]).toEqual([undefined, 0])
  })
  it('retombe au plancher si le bloc est supprimé, et une copie est libre', () => {
    const a = bloc([800, 400, 800])
    poserMatelas(a)
    dupliquerInstance(matelas().id)
    expect(l().filter((x) => x.sur)).toHaveLength(1)
    supprimerInstance(a)
    expect(l().map((x) => [x.pos[1], x.sur])).toEqual([[0, undefined], [0, undefined]])
  })
  it.each([['avant', [900, 400, 1000]], ['arriere', [900, 400, 1000]], ['droite', [1000, 400, 900]], ['gauche', [1000, 400, 900]]] as [CoteBloc, V3][])('se plie et se déplie avec un lit peigne qui sort vers : %s', (face, taille) => {
    const b = bloc(taille)
    poserMatelas(b)
    changerInstance(b, { meuble: reconstruire(i(b).meuble, { bloc: { peigne: { face, sortie: 700 } } }) })
    expect(matelas().meuble.taille).toEqual([900, 240, 1000])
    const etendue = (x: Instance) => encombrementOuvert(x.meuble, { lit: 1 })
    expect(etendue(matelas())).toEqual([900, 120, 1700])
    ouvrir({ [b]: { lit: 1 } })
    expect(matelas().ouvert).toEqual({ lit: 1 })
    ouvrir({ [matelas().id]: { lit: 0 } })
    expect(i(b).ouvert!.lit).toBe(0)
    const lit = couchages(useEtat.getState().projet)
    expect(lit.map((x) => [x.longueur, x.largeur])).toEqual([[1700, 900]])
    // Le bloc et son matelas ne se gênent pas l'un l'autre.
    expect(controlerOuvertures(l(), { ...kangoo, chargement: { ...kangoo.chargement, longueur: 5000, largeur: 4000, profil: undefined } })).toEqual([])
    changerInstance(b, { meuble: reconstruire(i(b).meuble, { bloc: {} }) })
    expect(matelas().meuble.taille).toEqual([taille[0], 120, taille[2]])
  })
  it('se commande à la bonne taille', () => {
    poserMatelas(bloc([900, 400, 1500]))
    expect(matelas().meuble.pieces.map((p) => p.nom)).toEqual(['Matelas 1500 × 900 × 120 mm'])
  })
})
