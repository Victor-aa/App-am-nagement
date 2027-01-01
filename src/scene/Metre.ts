// Mètre libre dans la vue 3D : suit la souris, et garde les mesures cliquées.
import * as THREE from 'three'
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'
import { coque, croix, directionDepuis, espaceLibre, longueurDe, nommer, type Silhouette, type Trait } from '../modele/metre'
import type { Axe, V3, Vehicule } from '../modele/types'
import { cote } from './cotes'
import { liberer, type Vue3D } from './Vue3D'

/** `libre` : tout droit depuis le point visé ; `points` : d'un point cliqué à un autre. */
export type ModeMetre = 'libre' | 'points'
export interface Lecture {
  traits: Trait[]
  /** La tôle cache l'intérieur à cet endroit. */
  cache?: boolean
  /** Premier point posé, en attente du second. */
  attente?: boolean
}
interface Cible { point: THREE.Vector3; normale: THREE.Vector3 | null; mesh: THREE.Mesh | null; duVan: boolean }
/** Ce que la scène montre au mètre. */
export interface Decors {
  /** Meubles et personnages visibles ; `dehors` pour ce qui est posé sur la carrosserie. */
  objets: () => { groupe: THREE.Object3D; dehors: boolean; personnage?: boolean }[]
  /** Distance de la tôle opaque sous le dernier rayon, ou Infinity. */
  tole: () => number
}

const PRES_COIN = 11, PRES_BORD = 7
const point = new THREE.PointsMaterial({ color: '#c0562a', size: 9, sizeAttenuation: false, depthTest: false, transparent: true })

export class Metre {
  /** Prévient quand la mesure sous la souris change. */
  surLecture: ((l: Lecture | null, gardees: number) => void) | null = null
  private vue: Vue3D
  private decors: Decors
  private mode: ModeMetre | null = null
  private coque: THREE.Group | null = null
  private vehicule: Vehicule | null = null
  private apercu = new THREE.Group()
  private posees = new THREE.Group()
  private gardees: { trait: Trait; plat: boolean; objet: THREE.Object3D }[] = []
  private depart: V3 | null = null
  private demande = 0
  private coins = new WeakMap<THREE.BufferGeometry, (THREE.Vector3 | null)[]>()

  constructor(vue: Vue3D, decors: Decors) {
    this.vue = vue
    this.decors = decors
    vue.scene.add(this.apercu, this.posees)
  }

  get actif() { return this.mode !== null }

  definir(mode: ModeMetre | null) {
    this.mode = mode
    if (!mode) this.effacer()
    this.annuler()
  }

  /** Le van ou un meuble a changé : les mesures gardées ne sont plus justes. */
  changer(v: Vehicule) {
    if (v !== this.vehicule) { if (this.coque) liberer(this.coque); this.coque = null; this.vehicule = v }
    this.effacer()
    this.annuler()
  }

  /** Une mesure prise de face n'a de sens que sous cet angle. */
  changerVue() {
    for (const g of this.gardees) if (g.plat) { liberer(g.objet); this.posees.remove(g.objet) }
    this.gardees = this.gardees.filter((g) => !g.plat)
    this.annuler()
  }

  effacer() {
    for (const g of this.gardees) liberer(g.objet)
    this.posees.clear()
    this.gardees = []
    this.annuler()
  }

  /** Oublie le point posé. Faux s'il n'y en avait pas. */
  annuler(): boolean {
    const avait = !!this.depart
    this.depart = null
    cancelAnimationFrame(this.demande)
    this.montrer(null)
    return avait
  }

  survoler(e: PointerEvent) {
    cancelAnimationFrame(this.demande)
    this.demande = requestAnimationFrame(() => { if (!this.vue.detruit && this.mode) this.montrer(this.mesurer(e)) })
  }

  cliquer(e: PointerEvent) {
    cancelAnimationFrame(this.demande)
    const m = this.mesurer(e)
    if (this.mode === 'points' && m && !this.depart) {
      if (m.point) this.depart = m.point
      this.montrer({ traits: [], attente: !!this.depart, point: m.point })
      return
    }
    const traits = (m?.traits ?? []).filter((t) => longueurDe(t) > 0.5 && !this.gardees.some((g) => pareil(g.trait, t)))
    for (const trait of traits) {
      const objet = this.tracer(trait)
      this.posees.add(objet)
      this.gardees.push({ trait, plat: this.axeDeFace() !== null, objet })
    }
    if (this.mode === 'points' && traits.length) this.depart = null
    this.montrer(m && { ...m, attente: false })
  }

  private mesurer(e: PointerEvent): (Lecture & { point?: V3 }) | null {
    const v = this.vehicule
    if (!v) return null
    this.coque ??= coque(v)
    const cible = this.viser(e), axe = this.axeDeFace()
    if (!cible) return this.depart ? { traits: [], attente: true } : null
    if (this.mode === 'points') {
      const p = (e.altKey ? cible.point : this.accrocher(e, cible)).toArray() as V3, a = this.depart
      if (!a) return { traits: [], point: p }
      // De face, on mesure ce qu'on voit, sans compter la profondeur.
      if (axe !== null) p[axe] = a[axe]
      if (e.shiftKey) { const d = p.map((x, k) => Math.abs(x - a[k])), k = d.indexOf(Math.max(...d)); for (const i of [0, 1, 2]) if (i !== k) p[i] = a[i] }
      return { traits: [{ a, b: p, nom: nommer(a, p) }], point: p, attente: true }
    }
    if (!cible.normale) return { traits: [], cache: true }
    const objets = this.decors.objets().filter((o) => !o.dehors), dedans = objets.map((o) => o.groupe)
    if (axe !== null) {
      const p = cible.point.clone(), profondeur = axe === 1 ? p.y : 0
      const l: (Silhouette & { loin: number })[] = objets.map(({ groupe, personnage }) => {
        const b = etendue(groupe)
        return { nom: personnage ? 'personnage' : 'meuble', min: b.min.toArray() as V3, max: b.max.toArray() as V3, loin: this.vue.camera.position.getComponent(axe) > 0 ? -b.max.getComponent(axe) : b.min.getComponent(axe) }
      })
      p.setComponent(axe, profondeur)
      return { traits: croix(v, axe, p.toArray() as V3, l.sort((a, b) => a.loin - b.loin)) }
    }
    const t = espaceLibre(cible.point, directionDepuis(cible.normale, cible.duVan), [this.coque, ...dedans], cible.mesh?.name)
    return { traits: t ? [t] : [] }
  }

  /** Direction du regard en vue de dessus, de côté ou de l'arrière ; null en perspective. */
  private axeDeFace(): Axe | null {
    if (this.vue.camera !== this.vue.ortho) return null
    const d = this.vue.camera.getWorldDirection(new THREE.Vector3()).toArray().map(Math.abs), k = d.findIndex((x) => x > 0.999)
    return k < 0 ? null : (k as Axe)
  }

  private viser(e: PointerEvent): Cible | null {
    const lanceur = this.vue.rayon(e), rayon = lanceur.ray
    const t = lanceur.intersectObjects([this.coque!, ...this.decors.objets().map((o) => o.groupe)], true).find((x) => (x.object as THREE.Mesh).isMesh)
    const tole = this.decors.tole()
    // Le garnissage dessiné suit la face intérieure à quelques centimètres près.
    if (tole < (t?.distance ?? Infinity) - 100) return { point: rayon.at(tole, new THREE.Vector3()), normale: null, mesh: null, duVan: true }
    if (!t) return null
    const normale = t.face!.normal.clone().transformDirection(t.object.matrixWorld)
    if (normale.dot(rayon.direction) > 0) normale.negate()
    return { point: t.point.clone(), normale, mesh: t.object as THREE.Mesh, duVan: t.object.parent === this.coque }
  }

  /** Ramène le point au coin ou au bord le plus proche à l'écran. */
  private accrocher(e: PointerEvent, { point: p, mesh }: Cible): THREE.Vector3 {
    if (!mesh) return p
    const bords = this.bordsDe(mesh), r = this.vue.rendu.domElement.getBoundingClientRect()
    const ecart = (q: THREE.Vector3) => { const s = q.clone().project(this.vue.camera); return Math.hypot(r.left + ((s.x + 1) / 2) * r.width - e.clientX, r.top + ((1 - s.y) / 2) * r.height - e.clientY) }
    const proche = (l: THREE.Vector3[], max: number) => l.map((q) => ({ q, d: ecart(q) })).filter((x) => x.d <= max).sort((a, b) => a.d - b.d)[0]?.q
    return proche(bords.flat(), PRES_COIN)
      ?? proche(bords.map(([a, b]) => { const q = new THREE.Vector3(); this.vue.lanceur.ray.distanceSqToSegment(a, b, undefined, q); return q }), PRES_BORD)
      ?? p
  }

  /** Arêtes d'une face du van ou d'une pièce droite ; une forme arrondie n'en a pas. */
  private bordsDe(mesh: THREE.Mesh): [THREE.Vector3, THREE.Vector3][] {
    const contour = mesh.userData.contour as THREE.Vector3[] | undefined
    if (contour) return contour.map((p, k) => [p, contour[(k + 1) % contour.length]])
    let coins = this.coins.get(mesh.geometry)
    if (!coins) {
      const b = new THREE.Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position') as THREE.BufferAttribute), pos = mesh.geometry.getAttribute('position'), q = new THREE.Vector3()
      const l = Array.from({ length: 8 }, (_, k) => new THREE.Vector3(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z)), vrais = new Set<number>()
      for (let i = 0; i < pos.count; i++) { q.fromBufferAttribute(pos, i); l.forEach((c, k) => { if (c.distanceTo(q) < 4) vrais.add(k) }) }
      coins = l.map((c, k) => (vrais.has(k) ? c : null))
      this.coins.set(mesh.geometry, coins)
    }
    const monde = coins.map((c) => c && c.clone().applyMatrix4(mesh.matrixWorld)), r: [THREE.Vector3, THREE.Vector3][] = []
    for (let k = 0; k < 8; k++) for (const pas of [1, 2, 4]) { const a = monde[k], b = monde[k | pas]; if (!(k & pas) && a && b) r.push([a, b]) }
    return r
  }

  private tracer(t: Trait): THREE.Object3D {
    const a = new THREE.Vector3(...t.a), b = new THREE.Vector3(...t.b), o = cote(a, b, new THREE.Vector3(), 'cote', Math.round(a.distanceTo(b)).toLocaleString('fr-FR'))
    // À l'intérieur, le milieu est souvent hors champ : l'étiquette glisse jusqu'à l'endroit visible le plus proche.
    const visible = (q: THREE.Vector3) => { const s = q.clone().project(this.vue.camera); return s.z < 1 && Math.abs(s.x) < 0.9 && Math.abs(s.y) < 0.85 }
    const k = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9].find((x) => visible(a.clone().lerp(b, x)))
    const etiquette = o.children.find((x) => x instanceof CSS2DObject)
    if (k !== undefined) etiquette?.position.copy(a).lerp(b, k)
    return o
  }

  private montrer(l: (Lecture & { point?: V3 }) | null) {
    liberer(this.apercu)
    this.apercu.clear()
    for (const t of l?.traits ?? []) if (longueurDe(t) > 0.5 && !this.gardees.some((g) => pareil(g.trait, t))) this.apercu.add(this.tracer(t))
    const points = [this.depart, l?.point].filter((p): p is V3 => !!p)
    if (points.length) {
      const o = new THREE.Points(new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(...p))), point)
      o.renderOrder = 13
      this.apercu.add(o)
    }
    this.surLecture?.(l && { traits: l.traits, cache: l.cache, attente: l.attente }, this.gardees.length)
    this.vue.demander()
  }

  detruire() { cancelAnimationFrame(this.demande); if (this.coque) liberer(this.coque) }
}

const pareil = (a: Trait, b: Trait) => [...a.a, ...a.b].every((x, k) => Math.abs(x - [...b.a, ...b.b][k]) < 1)

function etendue(groupe: THREE.Object3D) {
  const b = new THREE.Box3()
  groupe.updateWorldMatrix(true, true)
  for (const o of groupe.children) if (o.name !== 'ombre') b.expandByObject(o, true)
  return b
}
