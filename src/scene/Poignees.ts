import * as THREE from 'three'
import type { Axe } from '../modele/types'
import type { Vue3D } from './Vue3D'

const COULEURS = ['#d1493f', '#3f8f4f', '#3a6fb5']

export interface Etirement { axe: Axe; signe: 1 | -1; delta: number }

/** Poignées de redimensionnement au centre des faces d'une boîte. */
export class Poignees {
  readonly groupe = new THREE.Group()
  private vue: Vue3D
  private matrice = new THREE.Matrix4()
  private prise: { axe: Axe; signe: 1 | -1; origine: THREE.Vector3; dir: THREE.Vector3; depart: number } | null = null
  surEtirement: (e: Etirement, fin: boolean) => void = () => {}

  constructor(vue: Vue3D) {
    this.vue = vue
    const g = new THREE.SphereGeometry(1, 20, 14)
    for (const axe of [0, 1, 2] as Axe[]) for (const signe of [1, -1] as const) {
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: COULEURS[axe], depthTest: false, transparent: true }))
      m.renderOrder = 20
      m.userData = { axe, signe }
      this.groupe.add(m)
    }
    this.groupe.visible = false
    vue.scene.add(this.groupe)
    vue.avantRendu.push(() => { for (const c of this.groupe.children) c.scale.setScalar(this.vue.mmParPixel(c.position) * 7) })
  }

  /** `axes` : axes que l'on peut étirer. */
  montrer(taille: THREE.Vector3 | null, m = new THREE.Matrix4(), axes: Axe[] = [0, 1, 2]) {
    this.groupe.visible = !!taille
    if (!taille) return
    this.matrice.copy(m)
    for (const c of this.groupe.children) {
      const { axe, signe } = c.userData as { axe: Axe; signe: number }
      c.visible = axes.includes(axe)
      const p = taille.clone().multiplyScalar(0.5)
      p.setComponent(axe, signe > 0 ? taille.getComponent(axe) : 0)
      c.position.copy(p.applyMatrix4(m))
    }
  }

  private surAxe(r: THREE.Ray, origine: THREE.Vector3, dir: THREE.Vector3) {
    // Point de l'axe le plus proche du rayon du pointeur.
    const w = origine.clone().sub(r.origin)
    const b = dir.dot(r.direction), d = dir.dot(w), e = r.direction.dot(w)
    const n = 1 - b * b
    return n < 1e-4 ? 0 : (b * e - d) / n
  }

  saisir(e: PointerEvent): boolean {
    if (!this.groupe.visible) return false
    const lanceur = this.vue.rayon(e)
    const t = lanceur.intersectObjects(this.groupe.children.filter((c) => c.visible))[0]
    if (!t) return false
    const { axe, signe } = t.object.userData as { axe: Axe; signe: 1 | -1 }
    const dir = new THREE.Vector3().setComponent(axe, signe).transformDirection(this.matrice)
    const origine = t.object.position.clone()
    this.prise = { axe, signe, origine, dir, depart: this.surAxe(lanceur.ray, origine, dir) }
    this.vue.orbite.enabled = false
    return true
  }
  bouger(e: PointerEvent): boolean {
    if (!this.prise) return false
    const { axe, signe, origine, dir, depart } = this.prise
    this.surEtirement({ axe, signe, delta: this.surAxe(this.vue.rayon(e).ray, origine, dir) - depart }, false)
    return true
  }
  lacher(e: PointerEvent): boolean {
    if (!this.prise) return false
    const { axe, signe, origine, dir, depart } = this.prise
    this.prise = null
    this.vue.orbite.enabled = true
    this.surEtirement({ axe, signe, delta: this.surAxe(this.vue.rayon(e).ray, origine, dir) - depart }, true)
    return true
  }
}
