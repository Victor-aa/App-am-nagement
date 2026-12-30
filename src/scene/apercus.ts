// Petites images des véhicules et des projets, pour l'accueil et le choix du véhicule.
import * as THREE from 'three'
import { dehors, faceDe } from '../modele/exterieur'
import { Exterieur } from './dehors3d'
import { instancesReelles } from '../modele/adaptation'
import { montees } from '../modele/ouvertures'
import type { Projet, Vehicule } from '../modele/types'
import { INTENSITE, studio } from './eclairage'
import { groupeMeuble, ouvrirGroupe, placerGroupe } from './pieces3d'
import { Carrosserie, modeleVehicule, type Paroi } from './vehicule3d'
import { liberer } from './Vue3D'

const L = 480, H = 300
let atelier: { rendu: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera } | null = null
function preparer() {
  if (atelier) return atelier
  const rendu = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  rendu.setSize(L, H)
  rendu.localClippingEnabled = true
  rendu.toneMapping = THREE.NeutralToneMapping
  const scene = new THREE.Scene()
  scene.environment = studio(rendu)
  scene.environmentIntensity = INTENSITE
  return (atelier = { rendu, scene, camera: new THREE.PerspectiveCamera(24, L / H, 50, 90000) })
}

async function dessiner(v: Vehicule, octets: ArrayBuffer | null, projet: Projet | null): Promise<string> {
  const modele = await modeleVehicule(v, octets)
  const { rendu, scene, camera } = preparer()
  const tout = new THREE.Group()
  const { x, y, z } = v.chargement.position
  modele.position.set(-x, -y, -z)
  const caisse = new THREE.Group().add(modele)
  const peau = new Carrosserie(caisse, v), exterieur = new Exterieur(peau, null, v), retirees = new Set<Paroi>(['toit', 'droite', 'arriere'])
  const instances = projet ? montees(instancesReelles(projet)) : []
  tout.add(caisse)
  for (const i of instances) {
    if (dehors(i.meuble) && retirees.has(faceDe(i))) continue
    const g = groupeMeuble(i.meuble, projet!.materiaux)
    ouvrirGroupe(g, i.meuble, i.ouvert)
    if (dehors(i.meuble)) { exterieur.habiller(g, i, instances); ouvrirGroupe(g, i.meuble, i.ouvert) } else placerGroupe(g, i)
    tout.add(g)
  }
  exterieur.percer(instances)
  // Un projet se montre ouvert, vu de l'arrière droit ; un véhicule à choisir se montre entier, vu de l'avant.
  if (projet) peau.retirer(retirees)
  scene.add(tout)
  try {
    const d = v.dimensions, c = v.chargement
    const cible = projet
      ? new THREE.Box3(new THREE.Vector3(-c.largeur / 2, -y * 0.6, -c.longueur / 2), new THREE.Vector3(c.largeur / 2, c.hauteur, c.longueur / 2 + 500))
      : new THREE.Box3(new THREE.Vector3(-d.largeur / 2, -y, -z - d.longueur / 2), new THREE.Vector3(d.largeur / 2, d.hauteur - y, -z + d.longueur / 2))
    const centre = cible.getCenter(new THREE.Vector3())
    camera.position.set(...(projet ? [-1, 0.75, -0.95] : [-1.15, 0.42, 1]) as [number, number, number]).normalize().multiplyScalar(cible.getSize(new THREE.Vector3()).length() * (projet ? 2.1 : 1.75)).add(centre)
    camera.lookAt(centre)
    rendu.render(scene, camera)
    return rendu.domElement.toDataURL('image/webp', 0.86)
  } finally {
    scene.remove(tout)
    liberer(tout)
    tout.traverse((o) => { const m = (o as THREE.Mesh).material; if (m) for (const x of [m].flat()) x.dispose() })
  }
}

const cache = new WeakMap<object, Promise<string>>()
let file: Promise<unknown> = Promise.resolve()

/** Image d'un véhicule, ou d'un projet. Les images se dessinent une par une, pour ne pas figer l'écran. */
export function apercu(sujet: Vehicule | Projet, lire: (v: Vehicule) => Promise<ArrayBuffer | null>): Promise<string> {
  let r = cache.get(sujet)
  if (!r) {
    const projet = 'instances' in sujet ? sujet : null, v = projet?.vehicule ?? (sujet as Vehicule)
    r = file.then(async () => {
      await new Promise((ok) => setTimeout(ok))
      return dessiner(v, await lire(v).catch(() => null), projet)
    })
    file = r.catch(() => {})
    cache.set(sujet, r)
  }
  return r
}
