import { readFileSync } from 'node:fs'
import { Box3, PerspectiveCamera, Raycaster, Vector3, type Mesh, type Object3D } from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { describe, expect, it } from 'vitest'
import type { Vehicule } from '../src/modele/types'
import { Portes } from '../src/scene/portes3d'
import { paroisGenantes } from '../src/scene/vehicule3d'

const dossier = new URL('../public/vehicules/', import.meta.url)
const { vehicules } = JSON.parse(readFileSync(new URL('catalogue.json', dossier), 'utf8')) as { vehicules: (Vehicule & { portes: { laterale: { largeur: number; z: number; battante?: boolean } } })[] }

describe('portes des véhicules du catalogue', () => {
  for (const v of vehicules)
    it(v.id, async () => {
      const b = readFileSync(new URL(v.fichier!, dossier))
      const g = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, '')).scene
      // Banquette rabattue : l'application cache l'autre position.
      g.getObjectByName('banquette_relevee')?.removeFromParent()
      const portes = new Portes(g, () => {})
      expect(portes.presentes).toEqual(['laterale', 'arriere'])
      g.traverse((o: Object3D) => { const m = (o as Mesh).material; if (m && !Array.isArray(m)) m.side = 2 })
      const lat = new Box3().setFromObject((g.getObjectByName('porte_laterale') ?? g.getObjectByName('porte_laterale_droite_battante'))!), arr = new Box3().setFromObject((g.getObjectByName('portes_arriere') ?? g.getObjectByName('portes_arriere_hayon'))!)
      // Une porte de voiture ouverte reste devant l'ouverture, mais à distance de la caisse.
      const portee = v.portes.laterale.battante ? 1 : Infinity
      // Du milieu de l'ouverture vers l'extérieur : la porte fermée arrête le regard, la porte ouverte le laisse passer.
      const bouche = (depart: Vector3, dir: Vector3) => { g.updateMatrixWorld(true); return new Raycaster(depart, dir, 0, portee).intersectObject(g, true).length > 0 }
      const c = lat.getCenter(new Vector3()), a = arr.getCenter(new Vector3())
      const essais = () => [
        bouche(new Vector3(0, c.y + 0.13, c.z + 0.07), new Vector3(-1, 0, 0)),
        ...[-0.3, 0.3].map((x) => bouche(new Vector3(x, a.y + 0.13, arr.max.z + 0.3), new Vector3(0, 0, -1))),
      ]
      expect(essais()).toEqual([true, true, true])
      portes.regler('laterale', true, true)
      portes.regler('arriere', true, true)
      expect(essais()).toEqual([false, false, false])
      portes.regler('laterale', false, true)
      portes.regler('arriere', false, true)
      expect(essais()).toEqual([true, true, true])
    })
})

it('les portes latérales d’une voiture tournent vers l’avant des deux côtés, et le hayon se lève', async () => {
  const b = readFileSync(new URL('glb/volkswagen-golf-plus.glb', dossier))
  const g = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, '')).scene
  const portes = new Portes(g, () => {}), boite = (n: string) => { g.updateMatrixWorld(true); return new Box3().setFromObject(g.getObjectByName(n)!) }
  const noms = ['porte_laterale_gauche_battante', 'porte_laterale_droite_battante', 'portes_arriere_hayon'], avant = noms.map(boite)
  portes.regler('laterale', true, true)
  portes.regler('arriere', true, true)
  const [gauche, droite, hayon] = noms.map(boite)
  // Un seul objet tourne par porte : ses morceaux le suivent sans tourner une deuxième fois.
  for (const n of noms.slice(0, 2)) g.getObjectByName(n)!.children.forEach((o) => expect(o.rotation.y).toBe(0))
  expect(gauche.max.x).toBeGreaterThan(avant[0].max.x + 0.5)
  expect(droite.min.x).toBeLessThan(avant[1].min.x - 0.5)
  // Les charnières sont devant : le bord avant ne bouge presque pas.
  for (const [o, f] of [[gauche, avant[0]], [droite, avant[1]]]) expect(Math.abs(o.max.z - f.max.z)).toBeLessThan(0.3)
  expect(hayon.min.y).toBeGreaterThan(1.3)
  portes.regler('laterale', false, true)
  expect(boite(noms[0]).max.x).toBeCloseTo(avant[0].max.x, 4)
})

it('les parois devant la caméra s’effacent', () => {
  const camera = new PerspectiveCamera()
  camera.position.set(-3000, 2500, -3000)
  expect([...paroisGenantes(camera, new Vector3())]).toEqual(['toit', 'droite', 'arriere'])
})
