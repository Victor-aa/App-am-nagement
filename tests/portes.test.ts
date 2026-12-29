import { readFileSync } from 'node:fs'
import { Box3, PerspectiveCamera, Raycaster, Vector3, type Mesh, type Object3D } from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { describe, expect, it } from 'vitest'
import type { Vehicule } from '../src/modele/types'
import { Portes } from '../src/scene/portes3d'
import { paroisGenantes } from '../src/scene/vehicule3d'

const dossier = new URL('../public/vehicules/', import.meta.url)
const { vehicules } = JSON.parse(readFileSync(new URL('catalogue.json', dossier), 'utf8')) as { vehicules: (Vehicule & { portes: { laterale: { largeur: number; z: number } } })[] }

describe('portes des véhicules du catalogue', () => {
  for (const v of vehicules)
    it(v.id, async () => {
      const b = readFileSync(new URL(v.fichier!, dossier))
      const g = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, '')).scene
      const portes = new Portes(g, () => {})
      expect(portes.presentes).toEqual(['laterale', 'arriere'])
      g.traverse((o: Object3D) => { const m = (o as Mesh).material; if (m && !Array.isArray(m)) m.side = 2 })
      const lat = new Box3().setFromObject(g.getObjectByName('porte_laterale')!), arr = new Box3().setFromObject(g.getObjectByName('portes_arriere')!)
      // Du milieu de l'ouverture vers l'extérieur : la porte fermée arrête le regard, la porte ouverte le laisse passer.
      const bouche = (depart: Vector3, dir: Vector3) => { g.updateMatrixWorld(true); return new Raycaster(depart, dir).intersectObject(g, true).length > 0 }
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

it('les parois devant la caméra s’effacent', () => {
  const camera = new PerspectiveCamera()
  camera.position.set(-3000, 2500, -3000)
  expect([...paroisGenantes(camera, new Vector3())]).toEqual(['toit', 'droite', 'arriere'])
})
