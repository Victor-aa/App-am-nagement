import * as THREE from 'three'
import { reste } from './coupe'

export type Porte = 'laterale' | 'arriere'
const DUREE = 420

interface Battant { objet: THREE.Object3D; poser: (t: number) => void }

/** Sépare une géométrie selon une condition sur chaque triangle. */
function extraire(g: THREE.BufferGeometry, garder: (min: number, max: number) => boolean): THREE.BufferGeometry | null {
  const n = g.index ? g.toNonIndexed() : g.clone()
  const pos = n.getAttribute('position')
  const choisis: number[] = []
  for (let i = 0; i < pos.count; i += 3) {
    const xs = [pos.getX(i), pos.getX(i + 1), pos.getX(i + 2)]
    if (garder(Math.min(...xs), Math.max(...xs))) choisis.push(i, i + 1, i + 2)
  }
  if (!choisis.length) return null
  const r = new THREE.BufferGeometry()
  for (const [nom, a] of Object.entries(n.attributes)) {
    const t = new Float32Array(choisis.length * a.itemSize)
    choisis.forEach((i, k) => { for (let c = 0; c < a.itemSize; c++) t[k * a.itemSize + c] = a.getComponent(i, c) })
    r.setAttribute(nom, new THREE.BufferAttribute(t, a.itemSize))
  }
  return r
}

const meshes = (o: THREE.Object3D) => { const l: THREE.Mesh[] = []; o.traverse((x) => { if ((x as THREE.Mesh).isMesh) l.push(x as THREE.Mesh) }); return l }

/** Boîte des sommets dans le repère du nœud (les nœuds du catalogue n'ont pas de transformation propre). */
function boite(l: THREE.Mesh[]) {
  const b = new THREE.Box3()
  for (const m of l) { m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox!) }
  return b
}

/** Distance du premier point visible touché : les parties retirées par la coupe ne comptent pas. */
export function distanceVisible(l: THREE.Mesh[], lanceur: THREE.Raycaster): number {
  const t: THREE.Intersection[] = []
  let d = Infinity
  for (const m of l) {
    if (!m.visible) continue
    t.length = 0
    // Ces objets ignorent d'ordinaire le pointeur : on appelle le test d'origine.
    THREE.Mesh.prototype.raycast.call(m, lanceur, t)
    const matiere = Array.isArray(m.material) ? m.material[0] : m.material
    for (const x of t) if (x.distance < d && reste(matiere, x.point)) d = x.distance
  }
  return d
}

/** Portes d'un véhicule du catalogue : la latérale coulisse vers l'arrière, les battants arrière pivotent. */
export class Portes {
  readonly presentes: Porte[] = []
  private battants: Record<Porte, Battant[]> = { laterale: [], arriere: [] }
  /** Pour chaque battant, ce qui le ramène à sa place fermée. */
  readonly ecarts = new Map<THREE.Object3D, { value: THREE.Matrix4 }>()
  private repos = new Map<THREE.Object3D, { matrice: THREE.Matrix4; boite: THREE.Box3 }>()
  private etat: Record<Porte, number> = { laterale: 0, arriere: 0 }
  private but: Record<Porte, number> = { laterale: 0, arriere: 0 }
  private dernier = 0
  private image = 0
  private redessiner: () => void

  constructor(modele: THREE.Object3D, redessiner: () => void) {
    this.redessiner = redessiner
    const lat = modele.getObjectByName('porte_laterale'), arr = modele.getObjectByName('portes_arriere')
    if (lat) {
      const b = boite(meshes(lat))
      const signe = Math.sign(b.min.x + b.max.x) || -1
      const course = (b.max.z - b.min.z) * 0.97
      const depart = lat.position.clone()
      this.battants.laterale.push({
        objet: lat,
        // La porte se décolle d'abord de la caisse, puis recule le long de son rail.
        poser: (t) => lat.position.set(depart.x + signe * 0.09 * Math.min(1, t * 4), depart.y, depart.z - course * Math.max(0, (t - 0.12) / 0.88)),
      })
      this.presentes.push('laterale')
    }
    if (arr) {
      const l = meshes(arr), b = boite(l)
      const demi = Math.max(-b.min.x, b.max.x), z = b.max.z
      // Le joint du tour reste sur la caisse ; seul celui du milieu suit les battants.
      const surCaisse = (m: THREE.Mesh, min: number, max: number) =>
        (min < -0.03 && max > 0.03) || ((m.material as THREE.Material).name === 'joint' && Math.max(-min, max) > 0.05)
      for (const s of [-1, 1]) {
        const pivot = new THREE.Group()
        pivot.name = 'portes_arriere'
        pivot.position.set(s * demi, 0, z)
        for (const m of l) {
          const g = extraire(m.geometry, (min, max) => (s > 0 ? min + max >= 0 : min + max < 0) && !surCaisse(m, min, max))
          if (g) pivot.add(new THREE.Mesh(g.translate(-s * demi, 0, -z), m.material))
        }
        arr.add(pivot)
        this.battants.arriere.push({ objet: pivot, 
          poser: (t) => {
            pivot.rotation.y = -s * t * 1.85
            // Les charnières déportent le battant, qui sinon traverserait l'angle de la caisse.
            pivot.position.set(s * (demi + 0.05 * t), 0, z - 0.05 * t)
          },
        })
      }
      for (const m of l) {
        const fixe = extraire(m.geometry, (min, max) => surCaisse(m, min, max))
        if (fixe) arr.add(new THREE.Mesh(fixe, m.material))
        m.removeFromParent()
        m.geometry.dispose()
      }
      this.presentes.push('arriere')
    }
    modele.updateWorldMatrix(true, true)
    for (const { objet } of [...this.battants.laterale, ...this.battants.arriere]) {
      this.repos.set(objet, { matrice: objet.matrixWorld.clone(), boite: new THREE.Box3().setFromObject(objet) })
      this.ecarts.set(objet, { value: new THREE.Matrix4() })
    }
  }

  /** Battant qui porte ce point d'un flanc (z, y) ou de l'arrière (x, y), ou null. */
  portant(face: 'gauche' | 'droite' | 'arriere', u: number, y: number) {
    for (const { objet } of this.battants[face === 'arriere' ? 'arriere' : 'laterale']) {
      const { min, max } = this.repos.get(objet)!.boite
      const dans = face === 'arriere' ? u > min.x && u < max.x : (min.x + max.x > 0) === (face === 'gauche') && u > min.z && u < max.z
      if (dans && y > min.y && y < max.y) return this.ecarts.get(objet)!
    }
    return null
  }

  /** Porte visible la plus proche sous le rayon. */
  sous(lanceur: THREE.Raycaster): { porte: Porte; distance: number } | null {
    let r: { porte: Porte; distance: number } | null = null
    for (const porte of this.presentes) {
      const distance = distanceVisible(this.battants[porte].flatMap((b) => meshes(b.objet)), lanceur)
      if (distance < (r?.distance ?? Infinity)) r = { porte, distance }
    }
    return r
  }

  regler(porte: Porte, ouverte: boolean, immediat = false) {
    this.but[porte] = ouverte ? 1 : 0
    if (immediat || matchMedia('(prefers-reduced-motion: reduce)').matches) this.etat[porte] = this.but[porte]
    this.poser()
    if (this.image || !this.enMouvement()) return
    this.dernier = performance.now()
    const suite = () => {
      const t = performance.now(), d = (t - this.dernier) / DUREE
      this.dernier = t
      for (const p of this.presentes) this.etat[p] += Math.sign(this.but[p] - this.etat[p]) * Math.min(d, Math.abs(this.but[p] - this.etat[p]))
      this.poser()
      this.image = this.enMouvement() ? requestAnimationFrame(suite) : 0
    }
    this.image = requestAnimationFrame(suite)
  }

  private enMouvement() { return this.presentes.some((p) => this.etat[p] !== this.but[p]) }

  private poser() {
    for (const p of this.presentes) {
      const t = this.etat[p], doux = t * t * (3 - 2 * t)
      for (const { objet, poser } of this.battants[p]) {
        poser(doux)
        objet.updateWorldMatrix(true, false)
        this.ecarts.get(objet)!.value.copy(objet.matrixWorld).invert().premultiply(this.repos.get(objet)!.matrice)
      }
    }
    this.redessiner()
  }

  arreter() { cancelAnimationFrame(this.image); this.image = 0 }
}
