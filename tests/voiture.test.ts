import { readFileSync } from 'node:fs'
import { Box3, Raycaster, Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../src/plateforme', () => ({ ecrireJson: async () => {}, lireJson: async (_n: string, d: unknown) => d, pont: {} }))

import { changerBanquette, projetVide, useEtat } from '../src/etat/etat'
import { glissement, reglerBanquette } from '../src/modele/banquette'
import { controler, niveaux, pencheA, reculA } from '../src/modele/controles'
import { releveVide, vehiculeMesure } from '../src/modele/mesures'
import { retirer } from '../src/modele/habillage'
import { coque, croix } from '../src/modele/metre'
import { nomsPortes, portesDe } from '../src/modele/passages'
import { nommerPrise, PRISES } from '../src/modele/photos'
import type { Instance, Meuble, Vehicule } from '../src/modele/types'

const { vehicules } = JSON.parse(readFileSync(new URL('../public/vehicules/catalogue.json', import.meta.url), 'utf8')) as { vehicules: Vehicule[] }
const golf = vehicules.find((v) => v.id === 'volkswagen-golf-plus')!, kangoo = vehicules.find((v) => v.id === 'renault-kangoo-2-maxi')!

/** Caisse de la taille donnée, posée au plancher contre le fond de la zone. */
const caisse = (v: Vehicule, haut: number, avance = 0): Instance => {
  const meuble = { id: 'm', nom: 'Caisse', taille: [400, haut, 300], pieces: [{ id: 'p', nom: 'Bloc', materiau: 'x', taille: [400, haut, 300], pos: [0, 0, 0], rot: [0, 0, 0], axe: 1 }] } as unknown as Meuble
  return { id: 'i', meuble, pos: [0, 0, -v.chargement.longueur / 2 + 150 + avance], rotY: 0 } as unknown as Instance
}

describe('zone de chargement d’une voiture à lunette inclinée', () => {
  it('avance avec la hauteur, et reste droite dans un van', () => {
    expect([0, 420, 550, 720, 900].map((y) => reculA(golf, y))).toEqual([0, 0, 107.5, 300, 300])
    expect(reculA(kangoo, 1000)).toBe(0)
    expect(niveaux(golf)).toEqual([0, 360, 420, 500, 580, 600, 680, 720])
  })

  it('suit le plancher fini quand on isole', () => {
    const fini = retirer(golf, { parois: 0, plafond: 0, plancher: 20 })
    expect(reculA(fini, 530)).toBeCloseTo(reculA(golf, 550), 5)
  })

  it('prévient quand un meuble haut touche la vitre', () => {
    expect(controler([caisse(golf, 400)], golf)).toEqual([])
    expect(controler([caisse(golf, 680)], golf).map((a) => a.texte)).toEqual(['touche la vitre arrière, inclinée, de 225 mm'])
    expect(controler([caisse(golf, 680, 230)], golf)).toEqual([])
    expect(controler([caisse(kangoo, 680)], kangoo)).toEqual([])
  })

  it('le mètre s’arrête sur la vitre', () => {
    const r = new Raycaster(new Vector3(0, 600, 0), new Vector3(0, 0, -1)), vu = r.intersectObject(coque(golf), true)
    expect(vu[0].point.z).toBeCloseTo(-725 + 150, 0)
    expect(croix(golf, 0, [0, 600, 0], []).find((t) => t.nom.startsWith('Longueur'))!.a[2]).toBeCloseTo(-725 + 150, 0)
    expect(new Box3().setFromObject(coque(kangoo)).min.z).toBeCloseTo(-kangoo.chargement.longueur / 2, 0)
  })
})

it('nomme le hayon et les portes de la voiture, sans changer les vans', () => {
  expect([nomsPortes(golf).laterale.nom, nomsPortes(golf).arriere.nom]).toEqual(['les portes latérales', 'le hayon'])
  expect([nomsPortes(kangoo).laterale.nom, nomsPortes(kangoo).arriere.nom]).toEqual(['la porte latérale', 'les portes arrière'])
  expect(PRISES.map((p) => nommerPrise(p, golf).nom).filter((n, k) => n !== PRISES[k].nom)).toEqual(['Hayon ouvert', 'Portes latérales'])
  expect(PRISES.map((p) => nommerPrise(p, kangoo))).toEqual(PRISES)
})

describe('banquette arrière', () => {
  const haute = reglerBanquette(golf, true)
  /** Même point de la voiture, dans le repère du modèle 3D. */
  const dansLaVoiture = (v: Vehicule, z: number) => z + v.chargement.position.z

  it('relevée, ne laisse que le coffre, sans rien déplacer dans la voiture', () => {
    expect(haute.chargement.longueur).toBe(780)
    expect(dansLaVoiture(haute, -390)).toBe(dansLaVoiture(golf, -725))
    expect(dansLaVoiture(haute, haute.passagesRoue!.z)).toBe(dansLaVoiture(golf, golf.passagesRoue!.z))
    expect(dansLaVoiture(haute, 100 + glissement(golf, haute))).toBe(dansLaVoiture(golf, 100))
    expect(reglerBanquette(haute, false)).toEqual({ ...golf, banquette: { ...golf.banquette, relevee: false } })
    expect(reglerBanquette(kangoo, true)).toBe(kangoo)
  })

  it('garde les cotes mesurées', () => {
    const r = { ...releveVide(golf), valeurs: { longueur: 1400 } }, mesure = vehiculeMesure(golf, r)
    const relevee = reglerBanquette(mesure, true)
    expect(relevee.chargement.longueur).toBe(730)
    expect(vehiculeMesure(relevee, relevee.releve!).chargement).toEqual(relevee.chargement)
    expect(reglerBanquette(relevee, false).chargement).toEqual(mesure.chargement)
  })

  it('prévient quand un meuble bute contre le dossier, penché', () => {
    const au = (haut: number, recule: number) => controler([{ ...caisse(haute, haut), pos: [0, 0, 390 - 150 - recule] } as Instance], haute).map((a) => a.texte)
    expect(au(300, 130)).toEqual([])
    expect(au(300, 0)).toEqual(['bute contre la banquette relevée, de 121 mm'])
    expect(pencheA(golf, 700)).toBe(0)
  })

  it('le coffre relevé ne s’ouvre que par le hayon', () => {
    expect(Object.keys(portesDe(haute)!)).toEqual(['arriere'])
    expect(Object.keys(portesDe(golf)!)).toEqual(['laterale', 'arriere'])
  })
})

it('changer la banquette garde la place des meubles et s’annule', () => {
  const i = caisse(golf, 300)
  useEtat.setState({ projet: { ...projetVide(golf), instances: [i] } })
  changerBanquette(true)
  const p = useEtat.getState().projet
  expect(p.vehicule.banquette!.relevee).toBe(true)
  expect(p.instances[0].pos[2] + p.vehicule.chargement.position.z).toBe(i.pos[2] + golf.chargement.position.z)
  changerBanquette(false)
  expect(useEtat.getState().projet.instances[0].pos).toEqual(i.pos)
})
