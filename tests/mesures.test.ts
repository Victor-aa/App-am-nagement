import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../src/scene/SceneAmenagement', () => ({ aimanter: (_i: unknown, pos: unknown) => pos }))
vi.mock('../src/plateforme', () => ({ pont: {}, lireJson: async (_n: string, d: unknown) => d, ecrireJson: async () => {} }))

import { tailler } from '../src/etat/etat'
import { adaptation, paroiEstimee } from '../src/modele/adaptation'
import { controler, largeurA, largeurPour } from '../src/modele/controles'
import { COTES_DE_DEPART, vehiculeDepuisCotes } from '../src/modele/maquette'
import { MATERIAUX_DE_BASE } from '../src/modele/materiaux'
import { cotesRelevees, douter, mesures, releveVide, toutMesure, vehiculeMesure } from '../src/modele/mesures'
import { construireMeuble, MODELES } from '../src/modele/meublesPrets'
import { recaler } from '../src/modele/recaler'
import type { Instance, Releve, V3, Vehicule } from '../src/modele/types'
import { ajusterInterieur, deformation } from '../src/scene/interieur3d'

const catalogue = (JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8')) as { vehicules: Vehicule[] }).vehicules
const kangoo = catalogue.find((v) => v.id === 'renault-kangoo-2-maxi')!
const releve = (valeurs: Record<string, number>, habillage = { parois: 0, plancher: 0, plafond: 0 }, v = kangoo): Releve => ({ ...releveVide(v), valeurs, habillage })
const REEL = { longueur: 2100, hauteur: 1205, entre: 1190, passage_arriere: 260, passage_longueur: 790, passage_hauteur: 285, largeur_0: 1430, largeur_300: 1460, largeur_600: 1455, largeur_900: 1350, largeur_plafond: 1160 }
const meuble = (id: string, taille?: V3) => construireMeuble(MODELES.find((m) => m.id === id)!, MATERIAUX_DE_BASE, { taille })
const retailler = (m: Parameters<typeof tailler>[0], t: V3) => tailler(m, t, MATERIAUX_DE_BASE)

describe('relevé des cotes', () => {
  it('sans mesure, garde les cotes de tous les véhicules du catalogue', () => {
    for (const v of catalogue) {
      const n = vehiculeMesure(v, releveVide(v))
      expect(n.chargement.position).toEqual(v.chargement.position)
      expect([n.chargement.longueur, n.chargement.hauteur]).toEqual([v.chargement.longueur, v.chargement.hauteur])
      for (let h = 0; h <= v.chargement.hauteur; h += 50) expect(Math.abs(largeurA(n, h) - largeurA(v, h)), v.id).toBeLessThanOrEqual(1)
      if (v.passagesRoue) for (const k of ['longueur', 'largeur', 'hauteur', 'z'] as const) expect(Math.abs(n.passagesRoue![k] - v.passagesRoue[k]), `${v.id} ${k}`).toBeLessThanOrEqual(1)
      expect(mesures(v, releveVide(v)).every((m) => douter(m, v, releveVide(v), cotesRelevees(v, releveVide(v))[m.cle]) === null), v.id).toBe(true)
    }
  })
  it('reporte chaque mesure du Kangoo, sans bouger les portes arrière', () => {
    expect(mesures(kangoo, releveVide(kangoo)).map((m) => m.cle).sort()).toEqual(Object.keys(REEL).sort())
    const n = vehiculeMesure(kangoo, releve(REEL)), c = n.chargement, r = n.passagesRoue!
    expect([c.longueur, c.hauteur, c.largeur]).toEqual([2100, 1205, 1460])
    for (const [h, l] of [[0, 1430], [300, 1460], [600, 1455], [900, 1350], [1205, 1160]]) expect(largeurA(n, h)).toBe(l)
    expect(c.largeur - 2 * r.largeur).toBe(1190)
    expect(r.z - r.longueur / 2 + c.longueur / 2).toBe(260)
    expect(c.position.z - c.longueur / 2).toBe(kangoo.chargement.position.z - kangoo.chargement.longueur / 2)
    expect(toutMesure(n) && !paroiEstimee(n) && !n.approximatif).toBe(true)
    expect(n.cotes_estimees).toEqual(['forme_carrosserie'])
    expect(vehiculeMesure(n, n.releve!).chargement).toEqual(c)
  })
  it('recale les largeurs non mesurées sur leurs voisines', () => {
    const c = cotesRelevees(kangoo, releve({ largeur_0: 1420, largeur_600: 1452 }))
    expect(c.largeur_300).toBeCloseTo(largeurA(kangoo, 300) - 15, 0)
    expect(paroiEstimee(vehiculeMesure(kangoo, releve({ largeur_0: 1420 })))).toBe(true)
  })
  it('déduit l’habillage à venir', () => {
    const n = vehiculeMesure(kangoo, releve(REEL, { parois: 25, plancher: 20, plafond: 15 }))
    expect(n.chargement.hauteur).toBe(1170)
    expect(largeurA(n, 280)).toBe(1410)
    expect(n.passagesRoue!.hauteur).toBe(265)
    expect(n.chargement.largeur - 2 * n.passagesRoue!.largeur).toBeCloseTo(1190)
  })
  it('garde l’intérieur sous le toit quand la hauteur réelle est plus grande', () => {
    const c = vehiculeMesure(kangoo, releve({ hauteur: 1252 })).chargement
    expect(c.position.y + c.hauteur).toBeLessThanOrEqual(kangoo.dimensions.hauteur - 35)
  })
  it('signale les centimètres, les valeurs impossibles et les surprises', () => {
    const l = mesures(kangoo, releveVide(kangoo)), m = (cle: string) => l.find((x) => x.cle === cle)!, r = releve({})
    expect(douter(m('largeur_300'), kangoo, r, 147.3)).toMatchObject({ enCm: true, bloque: true })
    expect(douter(m('longueur'), kangoo, r, 211.5)).toMatchObject({ enCm: true, bloque: true })
    expect(douter(m('passage_arriere'), kangoo, r, 24)).toMatchObject({ enCm: true })
    expect(douter(m('entre'), kangoo, r, 1500)?.bloque).toBe(true)
    expect(douter(m('hauteur'), kangoo, r, 1252)?.bloque ?? false).toBe(false)
    expect(douter(m('hauteur'), kangoo, r, 1400)?.bloque).toBe(false)
    expect(douter(m('entre'), kangoo, r, 1045)?.bloque).toBe(false)
    expect(douter(m('passage_longueur'), kangoo, r, 1990)?.bloque).toBe(true)
  })
  it('mesure aussi un van créé par ses cotes', () => {
    const v = vehiculeDepuisCotes(COTES_DE_DEPART, 'a')
    const r = releveVide(v)
    const n = vehiculeMesure(v, { ...r, valeurs: { longueur: 2450, largeur_300: 1640 } })
    expect(n.maquette).toMatchObject({ longueur: 2450, largeur: 1640 })
    expect(paroiEstimee(n)).toBe(true)
  })
})

describe('meubles après la mesure', () => {
  const mesure = vehiculeMesure(kangoo, releve(REEL))
  const poser = (id: string, m: Instance['meuble'], pos: V3, rotY = 270): Instance => ({ id, meuble: m, pos, rotY })
  const L = kangoo.chargement.longueur / 2
  it('recolle à la paroi, et les voisins suivent', () => {
    const a = meuble('basportes', [600, 700, 400]), b = meuble('basportes', [400, 700, 400])
    const x = largeurPour({ meuble: a }, 0, kangoo) / 2 - 200
    const i = [poser('a', a, [x, 0, L - 300]), poser('b', b, [x, 0, L - 800])]
    const { instances: [n, k], deplaces, soucis } = recaler(i, kangoo, mesure, retailler)
    expect(deplaces).toEqual(['a', 'b'])
    expect(n.pos[2] + 300).toBeCloseTo(1050, 0)
    expect(n.pos[0] + 200).toBeCloseTo(largeurPour({ meuble: a }, 0, mesure) / 2, 0)
    expect(n.pos[2] - k.pos[2]).toBeCloseTo(500, 0)
    expect(soucis.filter((s) => s.texte.includes('traverse') || s.texte.includes('chevauchent'))).toEqual([])
    expect(i[0].pos[0]).toBe(x)
  })
  it('met un meuble sur toute la largeur à la nouvelle taille', () => {
    const v0: Vehicule = { ...kangoo, passagesRoue: null, chargement: { ...kangoo.chargement, profil: undefined, largeur: 1400 } }
    const v1: Vehicule = { ...v0, chargement: { ...v0.chargement, largeur: 1370 } }
    const { instances: [n], tailles } = recaler([poser('a', meuble('basportes', [1400, 700, 400]), [0, 0, 0], 0)], v0, v1, retailler)
    expect(n.meuble.taille).toEqual([1370, 700, 400])
    expect(n.pos[0]).toBe(0)
    expect(tailles).toHaveLength(1)
    expect(controler([n], v1)).toEqual([])
  })
  it('dit ce qui ne tient plus et ne touche pas au reste', () => {
    const bas = vehiculeMesure(kangoo, releve({ hauteur: 1100 }))
    const i = [poser('haut', meuble('basportes', [500, 1150, 400]), [300, 0, 700]), poser('libre', meuble('basportes', [500, 600, 300]), [100, 0, 0])]
    const r = recaler(i, kangoo, bas, retailler)
    expect(r.soucis.some((s) => s.id === 'haut' && s.texte.includes('plafond'))).toBe(true)
    expect(r.instances[1]).toBe(i[1])
  })
  it('recoupe un meuble adapté selon la paroi mesurée', () => {
    const m = meuble('basportes', [600, 900, 400]), i: Instance = { ...poser('a', m, [0, 0, 700]), adapte: { jeu: 5 } }
    i.pos[0] = largeurPour(i, 0, kangoo) / 2 - 200
    const [n] = recaler([i], kangoo, mesure, retailler).instances
    const forme = (x: Instance, v: Vehicule) => adaptation(x, v)!.meuble.pieces.find((p) => p.nom === 'Côté gauche')!.contour
    expect(forme(n, mesure)).not.toEqual(forme(i, kangoo))
    expect(controler([{ ...n, meuble: adaptation(n, mesure)!.meuble, adapte: undefined }], mesure)).toEqual([])
  })
})

describe('intérieur du modèle 3D', () => {
  const n = vehiculeMesure(kangoo, releve(REEL)), f = deformation(kangoo, n)
  const c = kangoo.chargement, sol = c.position.y, ar = c.position.z - c.longueur / 2
  const vers = (x: number, y: number, z: number, passage = false) => { const p = new THREE.Vector3(x, y, z); return p.clone().add(f(p, passage)) }
  it('amène la paroi, le plafond, la cloison et le passage de roue aux cotes mesurées', () => {
    expect(vers(720, sol, ar).x).toBeCloseTo(715, 0)
    expect(vers(-590, sol + 1190, ar)).toMatchObject({ x: expect.closeTo(-580, 0), y: expect.closeTo(n.chargement.position.y + 1205, 0) })
    expect(vers(0, sol + 600, ar).z).toBeCloseTo(ar, 1)
    expect(vers(0, sol + 600, ar + c.longueur).z).toBeCloseTo(ar + 2100, 0)
    const p = vers(608.5, sol + 300, ar + 239.5, true)
    expect(p.x).toBeCloseTo(595, 0)
    expect(p.y).toBeCloseTo(n.chargement.position.y + 285, 0)
    expect(p.z).toBeCloseTo(ar + 260, 0)
  })
  it('ne touche ni la tôle ni le toit', () => {
    for (const [x, y, z] of [[905, sol + 300, ar + 900], [0, 1836, ar + 900], [0, 250, ar + 900], [0, sol + 500, 2000]]) expect(vers(x, y, z).distanceTo(new THREE.Vector3(x, y, z))).toBeCloseTo(0, 5)
  })
  it('ne modifie que les nœuds de l’intérieur', () => {
    const scene = new THREE.Group()
    for (const nom of ['parois_interieures', 'portes_arriere']) { const m = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 1).translate(0, 1.2, -1.2)); m.name = nom; scene.add(m) }
    const avant = scene.children.map((m) => [...(m as THREE.Mesh).geometry.getAttribute('position').array])
    ajusterInterieur(scene, kangoo, n)
    const apres = scene.children.map((m) => [...(m as THREE.Mesh).geometry.getAttribute('position').array])
    expect(apres[0]).not.toEqual(avant[0])
    expect(apres[1]).toEqual(avant[1])
  })
})
