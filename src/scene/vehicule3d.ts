import * as THREE from 'three'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { originaux } from '../modele/originaux'
import type { Vehicule } from '../modele/types'
import { ajusterInterieur } from './interieur3d'
import { dessinerMaquette } from './maquette3d'
import { grainer } from './grain'
import { distanceVisible } from './portes3d'

const draco = new DRACOLoader()
const chargeur = new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder)

export const lireGLB = async (octets: ArrayBuffer): Promise<THREE.Group> => (await chargeur.parseAsync(octets, '')).scene

/** Applique au GLB d'un véhicule l'échelle et l'orientation choisies à l'import. Résultat en mm. */
export function preparerModele(modele: THREE.Object3D, v: Vehicule): THREE.Group {
  const a = v.ajustement ?? { echelle: 1000, rotX: 0, rotY: 0, decalage: [0, 0, 0] }
  const g = new THREE.Group()
  modele.rotation.set(0, 0, 0)
  const tourne = new THREE.Group()
  tourne.rotation.set((a.rotX * Math.PI) / 180, 0, 0)
  tourne.add(modele)
  const lacet = new THREE.Group()
  lacet.rotation.y = (a.rotY * Math.PI) / 180
  lacet.scale.setScalar(a.echelle)
  lacet.position.set(...a.decalage)
  lacet.add(tourne)
  g.add(lacet)
  return g
}

/** Modèle 3D d'un véhicule, en mm. `octets` vaut null quand il n'a pas de GLB. */
export async function modeleVehicule(v: Vehicule, octets: ArrayBuffer | null): Promise<THREE.Group> {
  if (!octets) return v.maquette ? preparerModele(dessinerMaquette(v), v) : fourgonSimplifie(v)
  const g = await lireGLB(octets), origine = v.perso ? undefined : originaux.get(v.id)
  if (origine) ajusterInterieur(g, origine, v)
  return preparerModele(g, v)
}

/** Fourgon simplifié dessiné à partir des cotes, pour un véhicule sans GLB. */
export function fourgonSimplifie(v: Vehicule): THREE.Group {
  const { longueur: Lg, largeur: W, hauteur: H } = v.dimensions
  const c = v.chargement
  const g = new THREE.Group()
  const peinture = new THREE.MeshStandardMaterial({ color: '#cfd6d5', roughness: 0.45, side: THREE.DoubleSide })
  const verre = new THREE.MeshStandardMaterial({ color: '#3c4f55', roughness: 0.1, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
  const noir = new THREE.MeshStandardMaterial({ color: '#23292a', roughness: 0.8 })
  const ar = -Lg / 2, av = Lg / 2, bas = Math.max(180, c.position.y - 250)
  const finCaisse = Math.min(av - 1100, c.position.z + c.longueur / 2 + 700)
  const ceinture = bas + (H - bas) * 0.48
  const rayon = Math.min(360, H * 0.17)
  const zAr = c.position.z + (v.passagesRoue?.z ?? -c.longueur * 0.15), zAv = av - 850
  const haut: [number, number][] = [
    [ar, bas], [ar, H - 90], [ar + 90, H], [finCaisse, H], [Math.min(finCaisse + 350, av - 900), H - 130],
    [av - 620, ceinture + 60], [av - 80, ceinture - 120], [av, ceinture - 320], [av, bas],
  ]
  const profil = new THREE.Shape(haut.map(([z, y]) => new THREE.Vector2(z, y)))
  for (const z of [zAv, zAr]) profil.holes.push(new THREE.Path().absarc(z, bas + rayon + 25, rayon + 20, 0, Math.PI * 2, true))
  const zv = Math.min(finCaisse + 320, av - 930)
  const vitre: [number, number][] = [[finCaisse - 450, ceinture + 60], [finCaisse - 450, H - 220], [zv, H - 230], [av - 800, ceinture + 60]]
  profil.holes.push(new THREE.Path(vitre.map(([z, y]) => new THREE.Vector2(z, y))))
  for (const s of [-1, 1]) {
    const flanc = new THREE.Mesh(new THREE.ExtrudeGeometry(profil, { depth: 25, bevelEnabled: false }), peinture)
    flanc.rotation.y = -Math.PI / 2
    flanc.position.x = s > 0 ? W / 2 : -W / 2 + 25
    g.add(flanc)
    const carreau = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(vitre.map(([z, y]) => new THREE.Vector2(z, y)))), verre)
    carreau.rotation.y = -Math.PI / 2
    carreau.position.x = s * (W / 2 - 12)
    g.add(carreau)
    for (const z of [zAv, zAr]) {
      const roue = new THREE.Mesh(new THREE.CylinderGeometry(rayon, rayon, 215, 36), noir)
      roue.rotation.z = Math.PI / 2
      roue.position.set(s * (W / 2 - 130), rayon, z)
      roue.name = 'roues'
      g.add(roue)
    }
  }
  for (let i = 1; i < haut.length; i++) {
    const [z0, y0] = haut[i - 1], [z1, y1] = haut[i]
    const pan = new THREE.Mesh(new THREE.PlaneGeometry(W - 4, Math.hypot(z1 - z0, y1 - y0)), i === 5 ? verre : peinture)
    pan.position.set(0, (y0 + y1) / 2, (z0 + z1) / 2)
    pan.rotation.x = Math.atan2(z1 - z0, y1 - y0)
    g.add(pan)
  }
  return g
}

export type ModeCarrosserie = 'pleine' | 'transparente' | 'masquee'
export type Paroi = 'toit' | 'gauche' | 'droite' | 'arriere'
export const PAROIS: Paroi[] = ['toit', 'gauche', 'droite', 'arriere']

const JAMAIS_COUPE = /plancher|passages?_de_roue|roues|cabine/i
const HABILLAGE = /carrosserie|toit|vitrages|plafond|parois|porte/i
const LOIN = 1e6

/** Carrosserie dont on retire des parois, comme une maison de poupée. */
export class Carrosserie {
  readonly groupe: THREE.Group
  /** Plans de coupe, dans l'ordre de PAROIS et dans le repère de l'aménagement. */
  private plans = [new THREE.Vector3(0, -1, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)].map((n) => new THREE.Plane(n, LOIN))
  private meshes: { mesh: THREE.Mesh; libre: boolean; habillage: boolean; origine: THREE.Material[] }[] = []
  private v: Vehicule

  constructor(groupe: THREE.Group, v: Vehicule) {
    this.groupe = groupe
    this.v = v
    const nommes = (() => { let n = 0; groupe.traverse((o) => { if (HABILLAGE.test(o.name)) n++ }); return n > 1 })()
    groupe.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      let nom = ''
      for (let p: THREE.Object3D | null = mesh; p && p !== groupe; p = p.parent) nom += `|${p.name}`
      const origine = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => {
        const c = m.clone()
        c.side = THREE.DoubleSide
        // Les vitres sont presque transparentes : leurs reflets doivent rester visibles.
        if (c.transparent && 'envMapIntensity' in c) c.envMapIntensity = 2.4
        return c
      })
      mesh.raycast = () => {}
      this.meshes.push({ mesh, libre: JAMAIS_COUPE.test(nom), habillage: !nommes || HABILLAGE.test(nom), origine })
    })
    this.appliquer('pleine')
  }

  appliquer(mode: ModeCarrosserie) {
    for (const { mesh, libre, habillage, origine } of this.meshes) {
      // Masquée : l'aménagement reste seul, sans roues ni cabine.
      mesh.visible = mode !== 'masquee'
      const mats = origine.map((o) => {
        const m = o.clone() as THREE.MeshStandardMaterial
        if (!this.v.perso) grainer(m)
        if (!libre) m.clippingPlanes = this.plans
        if (mode === 'transparente' && habillage) {
          m.transparent = true
          m.opacity = Math.min(m.opacity, 0.22)
          m.depthWrite = false
        }
        return m
      })
      ;(Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => m.dispose())
      mesh.material = mats.length > 1 ? mats : mats[0]
    }
  }

  /** Distance de la carrosserie opaque sous le rayon : ce qui est derrière n'est pas visible. */
  distance(lanceur: THREE.Raycaster) {
    return distanceVisible(this.meshes.filter((m) => m.habillage && !m.origine.some((o) => o.transparent)).map((m) => m.mesh), lanceur)
  }

  retirer(parois: ReadonlySet<Paroi>) {
    const c = this.v.chargement
    const demi = Math.min(c.largeur, ...(c.profil ?? []).map((p) => p.largeur)) / 2 - 2
    // La zone d'un véhicule importé est réglée à l'œil : on coupe plus large pour toujours voir l'intérieur.
    const cote = this.v.perso && !this.v.maquette ? Math.min(demi, this.v.dimensions.largeur * 0.36) : demi
    const reculs: Record<Paroi, number> = { toit: c.hauteur - 25, gauche: cote, droite: cote, arriere: c.longueur / 2 - 5 }
    PAROIS.forEach((p, i) => { this.plans[i].constant = parois.has(p) ? reculs[p] : LOIN })
  }
}

/** Parois placées entre la caméra et l'aménagement. */
export function paroisGenantes(camera: THREE.Camera, centre: THREE.Vector3): Set<Paroi> {
  const d = new THREE.Vector3()
  if ((camera as THREE.OrthographicCamera).isOrthographicCamera) camera.getWorldDirection(d).negate()
  else d.copy(camera.position).sub(centre).normalize()
  const r = new Set<Paroi>()
  if (d.y > 0.2) r.add('toit')
  if (d.x > 0.12) r.add('gauche')
  if (d.x < -0.12) r.add('droite')
  if (d.z < -0.12) r.add('arriere')
  return r
}
