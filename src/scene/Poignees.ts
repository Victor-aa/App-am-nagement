import * as THREE from 'three'
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'
import type { Axe } from '../modele/types'
import { tactile, tremblement } from './doigt'
import type { Vue3D } from './Vue3D'

const COULEURS = ['#cf5a48', '#4c8f5c', '#4a76b8']
const SAPIN = '#2c5f4c'
/** Tailles à l'écran, en pixels. */
const DOIGT = tactile ? 1.3 : 1
const ECART = 17 * DOIGT, RAYON = 10 * DOIGT, PRISE = 15, PRISE_DOIGT = 24, FLECHE = 50, ECART_ARC = 34 * DOIGT, OUVERTURE_ARC = 0.42

export type Prise =
  /** Tire une face : une seule dimension change. */
  | { genre: 'face'; axe: Axe; signe: 1 | -1 }
  /** Tire un coin du haut : les trois dimensions changent ensemble. */
  | { genre: 'coin'; sx: 1 | -1; sz: 1 | -1 }
  /** Pousse le long d'un axe du van. */
  | { genre: 'fleche'; axe: Axe }
  /** Tourne autour de la verticale. */
  | { genre: 'angle' }

export interface Choix {
  faces?: { axe: Axe; signe: 1 | -1 }[]
  /** Coins du haut, côté droit (1) ou gauche (-1), avant (1) ou arrière (-1) du meuble. */
  coins?: [1 | -1, 1 | -1][]
  fleches?: Axe[]
  angle?: boolean
}

interface Poignee { prise: Prise; objet: THREE.Object3D; pastille?: THREE.Sprite; visible: boolean; centre: THREE.Vector3; dir: THREE.Vector3; points: THREE.Vector3[] }

const textures = new Map<string, THREE.CanvasTexture>()
/** Pastille blanche cernée de couleur, avec une double flèche ou une flèche qui tourne. */
function pastille(couleur: string, dessin: 'etirer' | 'coin' | 'tourner') {
  const cle = couleur + dessin
  let t = textures.get(cle)
  if (!t) {
    const c = document.createElement('canvas'), n = (c.width = c.height = 96), x = c.getContext('2d')!
    x.translate(n / 2, n / 2)
    x.beginPath(); x.arc(0, 0, 38, 0, 7)
    x.shadowColor = '#3a2f1c66'; x.shadowBlur = 8; x.fillStyle = '#fffefb'; x.fill(); x.shadowBlur = 0
    x.lineWidth = 8; x.strokeStyle = couleur; x.stroke()
    x.lineWidth = 7; x.lineCap = x.lineJoin = 'round'
    x.beginPath()
    if (dessin === 'tourner') {
      x.arc(0, 0, 17, -0.6, 4.1); x.stroke()
      x.beginPath(); x.moveTo(3, -17); x.lineTo(16, -23); x.lineTo(17, -7); x.closePath(); x.fillStyle = couleur; x.fill()
    } else {
      const l = 21, p = 9
      x.moveTo(-l, 0); x.lineTo(l, 0)
      for (const s of [-1, 1]) { x.moveTo(s * (l - p), -p); x.lineTo(s * l, 0); x.lineTo(s * (l - p), p) }
    }
    x.stroke()
    t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    textures.set(cle, t)
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, transparent: true, toneMapped: false }))
  s.renderOrder = 24
  return s
}

function fleche(couleur: string) {
  const g = new THREE.Group()
  const m = new THREE.MeshBasicMaterial({ color: couleur, depthTest: false, transparent: true, toneMapped: false })
  const tige = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, FLECHE - 14, 10), m), pointe = new THREE.Mesh(new THREE.ConeGeometry(7, 18, 20), m)
  tige.position.y = (FLECHE - 14) / 2
  pointe.position.y = FLECHE - 8
  for (const o of [tige, pointe]) { o.renderOrder = 22; g.add(o) }
  return g
}

/**
 * Poignées d'un objet choisi : pastilles sur les faces et les coins pour changer sa taille, flèches pour le pousser, arc pour le tourner.
 * Elles gardent la même taille à l'écran, se tiennent à côté de l'objet et s'attrapent sans viser juste.
 */
export class Poignees {
  readonly groupe = new THREE.Group()
  private vue: Vue3D
  private matrice = new THREE.Matrix4()
  private taille: THREE.Vector3 | null = null
  private choix: Choix = {}
  private poignees: Poignee[] = []
  private survolee: Poignee | null = null
  private coinArc = 0
  private tenue: { p: Poignee; origine: THREE.Vector3; dir: THREE.Vector3; depart: number; longueur: number; x: number; y: number; bouge: boolean } | null = null
  private bulle: CSS2DObject
  /**
   * `valeur` : millimètres pour une face ou une flèche, facteur d'agrandissement pour un coin, degrés pour l'arc,
   * toujours comptés depuis le début du geste.
   */
  surPrise: (p: Prise, valeur: number, fin: boolean, e: PointerEvent) => void = () => {}

  constructor(vue: Vue3D) {
    this.vue = vue
    const ajouter = (prise: Prise, objet: THREE.Object3D, p?: THREE.Sprite) => {
      this.poignees.push({ prise, objet, pastille: p, visible: false, centre: new THREE.Vector3(), dir: new THREE.Vector3(), points: [] })
      this.groupe.add(objet)
    }
    for (const axe of [0, 1, 2] as Axe[]) for (const signe of [1, -1] as const) { const s = pastille(COULEURS[axe], 'etirer'); ajouter({ genre: 'face', axe, signe }, s, s) }
    for (const sx of [1, -1] as const) for (const sz of [1, -1] as const) { const s = pastille(SAPIN, 'coin'); ajouter({ genre: 'coin', sx, sz }, s, s) }
    for (const axe of [0, 1, 2] as Axe[]) ajouter({ genre: 'fleche', axe }, fleche(COULEURS[axe]))
    const arc = new THREE.Group(), rond = pastille(SAPIN, 'tourner')
    const pts = Array.from({ length: 25 }, (_, k) => { const a = (k / 24 - 0.5) * 2 * OUVERTURE_ARC; return new THREE.Vector3(Math.cos(a), 0, Math.sin(a)) })
    const trait = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: SAPIN, depthTest: false, transparent: true }))
    trait.renderOrder = 22
    arc.add(trait, rond)
    ajouter({ genre: 'angle' }, arc, rond)
    const el = document.createElement('div')
    el.className = 'cote bulle'
    this.bulle = new CSS2DObject(el)
    this.bulle.center.set(0.5, 1.6)
    this.bulle.visible = false
    this.groupe.add(this.bulle)
    this.groupe.visible = false
    vue.scene.add(this.groupe)
    vue.avantRendu.push(() => this.disposer())
    const c = vue.rendu.domElement
    c.addEventListener('pointermove', this.survol)
    c.addEventListener('pointerleave', () => this.survoler(null))
  }

  /** Vrai pendant qu'une poignée est tenue. */
  get active() { return !!this.tenue }

  /** Entoure une boîte de dimensions `taille`, posée par `m`. Null retire les poignées. */
  montrer(taille: THREE.Vector3 | null, m = new THREE.Matrix4(), choix: Choix = {}) {
    this.groupe.visible = !!taille
    this.taille = taille?.clone() ?? null
    if (!taille) { this.survoler(null); this.dire(null); return }
    this.matrice.copy(m)
    this.choix = choix
  }

  /** Petit texte près de la poignée tenue. */
  dire(texte: string | null, refus = false) {
    this.bulle.visible = !!texte
    if (!texte) return
    this.bulle.element.textContent = texte
    this.bulle.element.classList.toggle('refus', refus)
  }

  private regard(p: THREE.Vector3) {
    const c = this.vue.camera
    return c === this.vue.ortho ? c.getWorldDirection(new THREE.Vector3()) : p.clone().sub(c.position).normalize()
  }

  /** Replace tout avant chaque image : l'écart et la taille suivent le zoom. */
  private disposer() {
    const t = this.taille
    if (!t || !this.groupe.visible) return
    const m = this.matrice, tenue = this.tenue?.p
    const local = (x: number, y: number, z: number) => new THREE.Vector3(x * t.x, y * t.y, z * t.z).applyMatrix4(m)
    const milieu = local(0.5, 0.5, 0.5)
    // Encombrement dans les axes du van, pour les flèches.
    const boite = new THREE.Box3().setFromPoints([0, 1].flatMap((x) => [0, 1].flatMap((y) => [0, 1].map((z) => local(x, y, z)))))
    const demi = boite.getSize(new THREE.Vector3()).multiplyScalar(0.5)
    for (const p of this.poignees) {
      const { prise: q } = p
      // Le sens d'une poignée tenue ne change pas en cours de geste.
      const gros = p === tenue || p === this.survolee ? 1.22 : 1
      let voir = false
      if (q.genre === 'face') {
        voir = !!this.choix.faces?.some((f) => f.axe === q.axe && f.signe === q.signe)
        const c: [number, number, number] = [0.5, 0.5, 0.5]
        c[q.axe] = q.signe > 0 ? 1 : 0
        p.dir.set(0, 0, 0).setComponent(q.axe, q.signe).transformDirection(m)
        p.centre.copy(local(...c))
      } else if (q.genre === 'coin') {
        voir = !!this.choix.coins?.some(([x, z]) => x === q.sx && z === q.sz)
        const coin = local(q.sx > 0 ? 1 : 0, 1, q.sz > 0 ? 1 : 0)
        p.dir.copy(coin).sub(local(q.sx > 0 ? 0 : 1, 0, q.sz > 0 ? 0 : 1)).normalize()
        p.centre.copy(coin)
      } else if (q.genre === 'fleche') {
        voir = !!this.choix.fleches?.includes(q.axe)
        if (p !== tenue) {
          // Du côté de la caméra : contre une paroi, la flèche se cacherait de l'autre côté du van.
          const s = q.axe !== 1 && this.regard(milieu).getComponent(q.axe) > 0.05 ? -1 : 1
          p.dir.set(0, 0, 0).setComponent(q.axe, s)
        }
        p.centre.copy(milieu).addScaledVector(p.dir, demi.getComponent(q.axe))
      } else {
        voir = !!this.choix.angle && Math.abs(this.regard(milieu).y) > 0.12
        const r = Math.hypot(t.x, t.z) / 2 + ECART_ARC * this.vue.mmParPixel(milieu), haut = local(0.5, 1, 0.5)
        const angleDuCoin = (k: number) => { const c = local(k & 1 ? 1 : 0, 1, k & 2 ? 1 : 0).sub(haut); return Math.atan2(c.z, c.x) }
        if (p !== tenue) {
          const vers = this.regard(milieu), note = (k: number) => { const a = angleDuCoin(k); return Math.cos(a) * vers.x + Math.sin(a) * vers.z }
          this.coinArc = [0, 1, 2, 3].reduce((a, b) => (note(b) < note(a) - 0.02 ? b : a))
        }
        const a = angleDuCoin(this.coinArc)
        p.objet.position.copy(haut)
        p.objet.rotation.y = -a
        p.objet.children[0].scale.setScalar(r)
        p.pastille!.position.set(r, 0, 0)
        p.centre.set(Math.cos(a) * r, 0, Math.sin(a) * r).add(haut)
        p.pastille!.scale.setScalar(this.vue.mmParPixel(p.centre) * RAYON * 2.5 * gros)
        p.points = [p.centre.clone()]
        for (const s of [-1, -0.5, 0.5, 1]) { const b = a + s * OUVERTURE_ARC; p.points.push(new THREE.Vector3(Math.cos(b) * r, 0, Math.sin(b) * r).add(haut)) }
      }
      if (q.genre !== 'angle') {
        const px = this.vue.mmParPixel(p.centre)
        // Une poignée qui pointe vers l'œil ne se tire pas.
        voir &&= Math.abs(this.regard(p.centre).dot(p.dir)) < 0.95
        if (q.genre === 'fleche') {
          p.objet.position.copy(p.centre).addScaledVector(p.dir, 10 * px)
          p.objet.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p.dir)
          p.objet.scale.setScalar(px * gros)
          p.points = [0.35, 0.55, 0.75, 0.95].map((k) => p.objet.position.clone().addScaledVector(p.dir, k * FLECHE * px))
        } else {
          p.objet.position.copy(p.centre).addScaledVector(p.dir, ECART * px)
          // Une face tournée de l'autre côté reste à portée, en plus discret.
          const derriere = q.genre === 'face' && gros === 1 && this.regard(p.centre).dot(p.dir) > 0.05
          p.pastille!.material.opacity = derriere ? 0.55 : 1
          p.objet.scale.setScalar(px * RAYON * (derriere ? 1.9 : 2.4) * gros)
          const a = this.ecran(p.centre), b = this.ecran(p.objet.position)
          p.pastille!.material.rotation = Math.atan2(a.y - b.y, b.x - a.x)
          p.points = [p.objet.position.clone()]
        }
      }
      // Pendant un geste, seule la poignée tenue reste : les cotes se lisent mieux.
      p.visible = p.objet.visible = p === tenue || (voir && !tenue)
    }
    if (tenue) this.bulle.position.copy(tenue.points[tenue.prise.genre === 'fleche' ? 3 : 0])
    this.groupe.updateMatrixWorld()
  }

  /** Place à l'écran, en pixels. */
  private ecran(p: THREE.Vector3) {
    const q = p.clone().project(this.vue.camera), { clientWidth: l, clientHeight: h } = this.vue.conteneur
    return { x: ((q.x + 1) / 2) * l, y: ((1 - q.y) / 2) * h, devant: q.z < 1 }
  }

  /** Poignée la plus proche du pointeur, s'il en est assez près. */
  private sous(e: PointerEvent): Poignee | null {
    if (!this.groupe.visible) return null
    const r = this.vue.rendu.domElement.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top
    let mieux = e.pointerType === 'touch' ? PRISE_DOIGT : PRISE, trouvee: Poignee | null = null
    for (const p of this.poignees) if (p.visible) for (const pt of p.points) {
      const q = this.ecran(pt), d = Math.hypot(q.x - x, q.y - y)
      if (q.devant && d < mieux) { mieux = d; trouvee = p }
    }
    return trouvee
  }

  private survol = (e: PointerEvent) => { if (!this.tenue && !e.buttons) this.survoler(this.vue.deplacement.occupe ? null : this.sous(e)) }
  private survoler(p: Poignee | null) {
    if (p === this.survolee) return
    this.survolee = p
    this.vue.rendu.domElement.style.cursor = !p ? '' : p.prise.genre === 'fleche' || p.prise.genre === 'angle' ? 'grab' : this.curseur(p)
    this.vue.demander()
  }
  /** Curseur de redimensionnement le plus proche de la direction vue à l'écran. */
  private curseur(p: Poignee) {
    const a = this.ecran(p.centre), b = this.ecran(p.objet.position)
    return ['ew-resize', 'nesw-resize', 'ns-resize', 'nwse-resize'][((Math.round(Math.atan2(a.y - b.y, b.x - a.x) / (Math.PI / 4)) % 4) + 4) % 4]
  }

  private surAxe(r: THREE.Ray, origine: THREE.Vector3, dir: THREE.Vector3) {
    // Point de l'axe le plus proche du rayon du pointeur.
    const w = origine.clone().sub(r.origin)
    const b = dir.dot(r.direction), d = dir.dot(w), e = r.direction.dot(w)
    const n = 1 - b * b
    return n < 1e-4 ? 0 : (b * e - d) / n
  }
  /** Angle du pointeur autour de l'objet, en degrés, dans le sens de `rotY`. */
  private surArc(r: THREE.Ray, centre: THREE.Vector3): number | null {
    const p = r.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -centre.y), new THREE.Vector3())
    return p && (-Math.atan2(p.z - centre.z, p.x - centre.x) * 180) / Math.PI
  }

  saisir(e: PointerEvent): boolean {
    const p = this.sous(e)
    if (!p || !this.taille) return false
    const r = this.vue.rayon(e).ray, dir = p.dir.clone()
    const origine = p.prise.genre === 'angle' ? new THREE.Vector3(this.taille.x / 2, this.taille.y, this.taille.z / 2).applyMatrix4(this.matrice) : p.centre.clone()
    this.tenue = { p, origine, dir, depart: (p.prise.genre === 'angle' ? this.surArc(r, origine) : this.surAxe(r, origine, dir)) ?? 0, longueur: this.taille.length(), x: e.clientX, y: e.clientY, bouge: false }
    this.vue.tenir(e)
    this.vue.demander()
    return true
  }

  private valeur(e: PointerEvent): number {
    const { p, origine, dir, depart, longueur } = this.tenue!, r = this.vue.rayon(e).ray
    if (p.prise.genre === 'angle') { const a = this.surArc(r, origine); return a === null ? 0 : ((a - depart + 540) % 360) - 180 }
    const d = this.surAxe(r, origine, dir) - depart
    if (p.prise.genre === 'coin') return Math.max(0.05, 1 + d / longueur)
    return p.prise.genre === 'fleche' ? d * Math.sign(dir.getComponent(p.prise.axe)) : d
  }

  bouger(e: PointerEvent): boolean {
    const t = this.tenue
    if (!t) return false
    // Un simple clic sur une poignée ne change rien.
    t.bouge ||= Math.hypot(e.clientX - t.x, e.clientY - t.y) > tremblement(e) - 1
    if (t.bouge) this.surPrise(t.p.prise, this.valeur(e), false, e)
    return true
  }
  lacher(e: PointerEvent): boolean {
    const t = this.tenue
    if (!t) return false
    const v = t.bouge ? this.valeur(e) : null
    this.abandonner()
    if (v !== null) this.surPrise(t.p.prise, v, true, e)
    // Sans mouvement, le clic vaut pour ce qu'il y a dessous.
    return v !== null
  }
  /** Lâche la poignée sans rien appliquer. */
  abandonner() {
    this.tenue = null
    this.dire(null)
    this.vue.lacher()
    this.vue.demander()
  }
}
