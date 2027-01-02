import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/plateforme', () => ({ ecrireJson: async () => {}, lireJson: async (_n: string, d: unknown) => d, pont: {} }))

import { changerCote, changerInstance, poserMeuble, projetVide, tournerInstance, useEtat } from '../src/etat/etat'
import { controler } from '../src/modele/controles'
import { cachee, decoupeDe, dehors, faceDe, malPose, placeDehors, porteurDe, rangerDehors, verifierDehors } from '../src/modele/exterieur'
import { habiller } from '../src/modele/habillage'
import { MATERIAUX_DE_BASE } from '../src/modele/materiaux'
import { construireMeuble, modele } from '../src/modele/meublesPrets'
import type { Habillage, Instance, V3, Vehicule } from '../src/modele/types'
import { couper, enleve, LOIN, perce, reste, sansTrou, type Coupe } from '../src/scene/coupe'

const { vehicules } = JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8')) as { vehicules: Vehicule[] }
const van = (id: string) => vehicules.find((v) => v.id === id)!
const kangoo = van('renault-kangoo-2-maxi'), ducato = van('fiat-ducato-l2h2')
const faire = (id: string, params?: Record<string, number>, taille?: V3) => construireMeuble(modele(id)!, MATERIAUX_DE_BASE, { params, taille })
const get = () => useEtat.getState().projet!
const inst = (id: string) => get().instances.find((i) => i.id === id)!
const ouvrir = (v: Vehicule) => useEtat.setState({ projetId: 'p', projet: projetVide(v), passe: [], futur: [], atelier: null, onglet: 'amenagement', meublesPerso: [], selection: null })
const poser = (id: string, params?: Record<string, number>, taille?: V3) => inst(poserMeuble(faire(id, params, taille))!)

const COMPLET: Habillage = {
  parois: { isolant: 'mousse19', panneau: 'cp5' }, plafond: { isolant: 'mousse19', panneau: 'lambris10' }, plancher: { isolant: 'xps20', panneau: 'okoume15', revetement: 'vinyle' },
}

beforeEach(() => ouvrir(kangoo))

describe('place des équipements extérieurs', () => {
  it('pose une fenêtre, un store et une galerie sans rien à corriger sur chaque véhicule', () => {
    for (const v of vehicules) {
      ouvrir(v)
      for (const id of ['eqfenetre', 'eqstore', 'eqbarres']) {
        const i = poser(id)
        expect(malPose(i, v), `${v.id} ${id}`).toEqual([])
      }
    }
  })
  it('garde les équipements collés à la carrosserie', () => {
    const f = poser('eqfenetre'), x = f.pos[0]
    expect(faceDe(f)).toBe('gauche')
    changerInstance(f.id, { pos: [0, 500, -300] })
    expect(inst(f.id).pos).toEqual([x, 500, -300])
    changerInstance(f.id, { rotY: 270 })
    expect(inst(f.id).pos[0]).toBeLessThan(-kangoo.chargement.largeur / 2)
    expect(rangerDehors(get().instances, kangoo)).toBe(get().instances)
  })
  it('fait passer un store d’un côté à l’autre, jamais à l’arrière', () => {
    const s = poser('eqstore'), faces = new Set<string>()
    for (let k = 0; k < 4; k++) { tournerInstance(s.id); faces.add(faceDe(inst(s.id))) }
    expect([...faces].sort()).toEqual(['droite', 'gauche'])
  })
  it('passe une fenêtre sur chaque paroi, sans rien à corriger', () => {
    for (const v of [kangoo, ducato, van('ford-transit-custom-2-l1h1')]) {
      ouvrir(v)
      const f = poser('eqfenetre')
      for (const c of ['arriere', 'droite', 'gauche', 'arriere', 'gauche', 'droite'] as const) {
        changerCote(f.id, c)
        expect(faceDe(inst(f.id)), v.id).toBe(c)
        expect(malPose(inst(f.id), v), `${v.id} ${c}`).toEqual([])
      }
    }
  })
  it('met deux fenêtres côte à côte à l’arrière, une par porte', () => {
    ouvrir(ducato)
    const l = [poser('eqfenetre'), poser('eqfenetre')]
    for (const f of l) changerCote(f.id, 'arriere')
    const [a, b] = l.map((f) => inst(f.id).pos)
    expect(a[0] * b[0]).toBeLessThan(0)
    expect(b[1]).toBe(a[1])
  })
  it('se pose sur la paroi où on la dépose, à la hauteur visée', () => {
    const m = faire('eqfenetre'), p = placeDehors(m, get(), () => true, [-900, -300], 600, 'droite')
    expect(faceDe({ meuble: m, rotY: p.rotY })).toBe('droite')
    expect(p.pos.slice(1)).toEqual([600, -300])
    expect(faceDe({ meuble: m, rotY: placeDehors(m, get(), () => true, [300, -1200], 480).rotY })).toBe('arriere')
  })
  it('choisit un store plus court sur une fourgonnette', () => {
    const court = poser('eqstore').meuble.taille[0]
    ouvrir(ducato)
    expect(court).toBeLessThan(poser('eqstore').meuble.taille[0])
  })
  it('monte un panneau solaire sur la galerie, et le repose sur le toit sans elle', () => {
    ouvrir(ducato)
    const g = poser('eqgalerie'), p = poser('eqsolaire')
    expect(porteurDe(p, get().instances)?.id).toBe(g.id)
    expect(p.pos[1]).toBe(g.pos[1] + g.meuble.taille[1])
    useEtat.setState({ projet: { ...get(), instances: get().instances.filter((i) => i.id !== g.id) } })
    expect(rangerDehors(get().instances, ducato)[0].pos[1]).toBe(g.pos[1])
  })
  it('ne prend aucune place à l’intérieur', () => {
    const f = poser('eqfenetre')
    expect(dehors(f.meuble)).toBe(true)
    expect(controler(get().instances, kangoo)).toEqual([])
  })
  it('garde la fenêtre sur la tôle quand le van est isolé', () => {
    const f = poser('eqfenetre'), v = habiller(kangoo, COMPLET)
    expect(v.chargement.largeur).toBeLessThan(kangoo.chargement.largeur)
    const apres = rangerDehors([f], v)[0]
    expect(apres.pos[0] + v.chargement.position.x).toBeCloseTo(f.pos[0] + kangoo.chargement.position.x, 0)
  })
})

describe('contrôles', () => {
  const fenetre = (pos: V3, rotY: number, taille: V3 = [545, 345, 24]): Instance => rangerDehors([{ id: 'f', meuble: faire('eqfenetre', { genre: 1 }, taille), pos, rotY }], kangoo)[0]
  it('refuse une fenêtre à cheval sur un bord de porte, et le dit', () => {
    const milieu = fenetre([0, 480, 0], 180)
    expect(malPose(milieu, kangoo)).toEqual(['est à cheval sur les deux portes arrière'])
    expect(malPose(fenetre([0, 560, 420], 270), kangoo)).toEqual(['est à cheval sur le bord de la porte latérale'])
    expect(malPose(fenetre([0, 560, 740], 270), kangoo)).toEqual([])
  })
  it('refuse une découpe devant un passage de roue ou au-dessus du plafond', () => {
    expect(malPose(fenetre([0, 100, -438], 90), kangoo)).toContain('touche un passage de roue')
    expect(malPose(fenetre([0, 1000, -300], 90), kangoo).join()).toContain('plafond')
  })
  it('refuse un store qui descend devant la porte', () => {
    const s = poser('eqstore')
    changerInstance(s.id, { pos: [s.pos[0], 900, s.pos[2]] })
    expect(malPose(inst(s.id), kangoo).join()).toContain('porte latérale')
    expect(controler(get().instances, kangoo).some((a) => a.texte.includes('porte latérale'))).toBe(true)
  })
  it('signale une fenêtre cachée par un meuble', () => {
    const f = fenetre([0, 500, -200], 90), m: Instance = { id: 'm', meuble: faire('cuisine', undefined, [1000, 1100, 450]), pos: [480, 0, -200], rotY: 270 }
    expect(cachee(f, [f], kangoo).part).toBe(0)
    expect(cachee(f, [f, m], kangoo).part).toBeGreaterThan(0.3)
    expect(verifierDehors({ ...get(), instances: [f, m] }).some((c) => c.cle === 'fenetre|cachee|f')).toBe(true)
  })
  it('donne la découpe à faire, sauf pour ce qui ne perce pas la tôle', () => {
    expect(decoupeDe(faire('eqfenetre', { genre: 0 }, [588, 493, 24]))).toMatchObject({ l: 560, h: 465 })
    expect(decoupeDe(faire('eqlanterneau'))).toMatchObject({ l: 400, h: 400 })
    expect(decoupeDe(faire('eqstore'))).toBeNull()
  })
})

describe('découpe de la carrosserie', () => {
  const trous = sansTrou()
  trous.nombre.value = 1
  trous.tailles.value[0].set(250, 150, 40, 200)
  trous.matrices.value[0].copy(new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(900, 600, 0)).invert()
  const p = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  it('ouvre la tôle dans la fenêtre, angles arrondis compris', () => {
    expect(perce(trous, p(890, 600, 0))).toBe(true)
    expect(perce(trous, p(890, 740, 240))).toBe(false)
    expect(perce(trous, p(890, 600, 260))).toBe(false)
  })
  it('laisse l’autre côté du van entier', () => expect(perce(trous, p(-890, 600, 0))).toBe(false))
  it('laisse passer le clic par l’ouverture', () => {
    const c: Coupe = { murs: new THREE.Vector4(LOIN, LOIN, LOIN, LOIN), avant: 1000, roue: new THREE.Vector3(-400, -250, 400), trous }, m = new THREE.MeshBasicMaterial()
    couper(m, c, { value: true } as never)
    expect(enleve(c, p(890, 600, 0))).toBe(false)
    expect(reste(m, p(890, 600, 0))).toBe(false)
    expect(reste(m, p(890, 300, 0))).toBe(true)
  })
})
