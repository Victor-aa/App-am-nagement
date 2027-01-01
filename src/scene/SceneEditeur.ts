import * as THREE from 'three'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import { matricePiece } from '../modele/controles'
import { bornes } from '../modele/etirer'
import type { Axe, Materiau, Meuble, Piece, V3 } from '../modele/types'
import { mouvements, toutOuvert } from '../modele/ouvertures'
import { cotesBoite, mm } from './cotes'
import { contenance, suivreVolume } from '../modele/contenance'
import { meshPiece } from './pieces3d'
import { secondDoigt, tactile, tremblement } from './doigt'
import { Poignees, type Prise } from './Poignees'
import { liberer, Vue3D } from './Vue3D'

export type Outil = 'deplacer' | 'tourner' | 'taille'
const AIMANT = 12

export interface RappelsEditeur {
  selection: (id: string | null, ajouter: boolean) => void
  modifier: (pieces: Piece[]) => void
  /** Meuble entier à la nouvelle taille, et la limite atteinte s'il y en a une. */
  redimensionner: (taille: V3) => { meuble: Meuble; butee: string | null }
  appliquerTaille: (meuble: Meuble) => void
}

const droite = (p: Piece) => p.rot.every((r) => Math.abs(r % 90) < 1e-6)
const boite = (p: Piece) => bornes([p])

export class SceneEditeur {
  readonly vue: Vue3D
  private rappels: RappelsEditeur
  private meuble: Meuble | null = null
  private materiaux: Materiau[] = []
  private selection: string[] = []
  private pieces = new Map<string, { piece: Piece; mesh: THREE.Mesh }>()
  private lignes = new THREE.Group()
  private contours = new THREE.Group()
  private poignees: Poignees
  private manip: TransformControls
  private ancre = new THREE.Object3D()
  private depart: { ancre: THREE.Matrix4; pieces: Piece[] } | null = null
  private provisoire: Piece[] | null = null
  /** Pièces choisies tenues directement à la souris. */
  private glisse: { plan: THREE.Plane; point: THREE.Vector3; ancre: THREE.Vector3 } | null = null
  /** Alt : sans aimantation. */
  private libre = false
  private appuiEn: { x: number; y: number } | null = null
  outil: Outil = 'deplacer'
  /** Chaque appui ajoute ou retire une pièce du choix, comme avec Ctrl. */
  plusieurs = false
  pas = 1
  avecCotes = true
  eclate = 0
  ouverture = 0
  private premiere = true
  private cadre = new THREE.Box3()
  private nomVue: Parameters<Vue3D['regarder']>[0] = 'perspective'

  constructor(conteneur: HTMLElement, rappels: RappelsEditeur) {
    this.rappels = rappels
    this.vue = new Vue3D(conteneur)
    const grille = new THREE.GridHelper(4000, 40, '#8f897d', '#8f897d')
    grille.position.y = -1
    Object.assign(grille.material, { transparent: true, opacity: 0.28 })
    this.vue.scene.add(grille, this.lignes, this.contours, this.ancre)
    this.poignees = new Poignees(this.vue)
    this.poignees.surPrise = this.tirer
    this.manip = new TransformControls(this.vue.camera, this.vue.rendu.domElement)
    this.manip.setSize(tactile ? 1.1 : 0.8)
    this.vue.scene.add(this.manip.getHelper())
    this.vue.avantRendu.push(() => { this.manip.camera = this.vue.camera })
    this.manip.addEventListener('change', () => this.vue.demander())
    this.manip.addEventListener('dragging-changed', (e) => {
      this.vue.orbite.enabled = !e.value
      if (e.value) this.depart = { ancre: this.ancre.matrix.clone(), pieces: this.choisies() }
      else this.finir()
    })
    this.manip.addEventListener('objectChange', () => this.manipuler())
    const el = this.vue.rendu.domElement
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      this.manip.enabled = !secondDoigt(e)
      if (secondDoigt(e)) { this.renoncer(); this.appuiEn = null; return }
      // Un doigt ne survole rien avant d'appuyer : on cherche maintenant l'axe visé.
      if (e.pointerType === 'touch') {
        const r = el.getBoundingClientRect()
        this.manip.pointerHover({ x: ((e.clientX - r.left) / r.width) * 2 - 1, y: 1 - ((e.clientY - r.top) / r.height) * 2, button: 0 } as unknown as PointerEvent)
      }
      if (!this.manip.axis && this.poignees.saisir(e)) { el.setPointerCapture(e.pointerId); return }
      this.appuiEn = this.manip.axis ? null : { x: e.clientX, y: e.clientY }
      if (this.appuiEn) this.prendre(e)
    }, { capture: true })
    el.addEventListener('pointermove', (e) => { this.libre = e.altKey }, { capture: true })
    el.addEventListener('pointermove', (e) => { if (!this.poignees.bouger(e)) this.glisser(e) })
    el.addEventListener('pointercancel', this.renoncer)
    addEventListener('keydown', this.touche, true)
    el.addEventListener('pointerup', (e) => {
      if (this.poignees.lacher(e) || this.deposer()) return
      const a = this.appuiEn
      this.appuiEn = null
      if (!a || Math.hypot(e.clientX - a.x, e.clientY - a.y) > tremblement(e)) return
      const t = this.vue.rayon(e).intersectObjects([...this.pieces.values()].map((p) => p.mesh), false)[0]
      this.rappels.selection((t?.object.userData.piece as string) ?? null, e.shiftKey || e.ctrlKey || this.plusieurs)
    })
  }

  /** Une pièce déjà choisie se déplace en la tirant ; sur les autres, glisser tourne la vue. */
  private prendre(e: PointerEvent) {
    if (this.outil !== 'deplacer' || this.eclate || this.ouverture) return
    const t = this.vue.rayon(e).intersectObjects([...this.pieces.values()].map((p) => p.mesh), false)[0]
    if (!t || !this.selection.includes(t.object.userData.piece)) return
    // Le geste reste dans le plan qui fait le plus face à la caméra.
    const d = this.vue.camera.getWorldDirection(new THREE.Vector3()).toArray().map(Math.abs), n = new THREE.Vector3().setComponent(d.indexOf(Math.max(...d)), 1)
    this.glisse = { plan: new THREE.Plane().setFromNormalAndCoplanarPoint(n, t.point), point: t.point.clone(), ancre: this.ancre.position.clone() }
    this.vue.tenir(e)
    this.vue.rendu.domElement.setPointerCapture(e.pointerId)
  }

  private glisser(e: PointerEvent) {
    const g = this.glisse, a = this.appuiEn
    if (!g || (!this.depart && a && Math.hypot(e.clientX - a.x, e.clientY - a.y) < tremblement(e))) return
    this.depart ??= { ancre: this.ancre.matrix.clone(), pieces: this.choisies() }
    const p = this.vue.rayon(e).ray.intersectPlane(g.plan, new THREE.Vector3())
    if (!p) return
    p.sub(g.point)
    if (e.shiftKey) { const l = p.toArray().map(Math.abs), k = l.indexOf(Math.max(...l)); p.fromArray(p.toArray().map((x, i) => (i === k ? x : 0))) }
    this.ancre.position.copy(g.ancre).add(p)
    this.manipuler()
  }

  /** Fin du geste. Faux si rien n'a bougé : c'était un clic. */
  private deposer(): boolean {
    if (!this.glisse) return false
    this.glisse = null
    this.vue.lacher()
    if (!this.depart) return false
    this.finir()
    return true
  }
  private finir() {
    this.depart = this.appuiEn = null
    const p = this.provisoire
    this.provisoire = null
    if (p) this.rappels.modifier(p)
    else this.habiller()
  }

  private touche = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !(this.depart || this.poignees.active)) return
    e.preventDefault()
    e.stopPropagation()
    this.renoncer()
  }
  /** Abandonne le geste en cours : tout revient où c'était. */
  private renoncer = () => {
    if (!this.depart && !this.poignees.active && !this.glisse) return
    this.poignees.abandonner()
    this.glisse = this.depart = this.provisoire = this.appuiEn = null
    if (this.manip.dragging) this.manip.dragging = false
    this.vue.lacher()
    this.oublier(this.meuble?.pieces ?? [])
    for (const p of this.meuble?.pieces ?? []) this.poser(p)
    this.appliquerEclate()
    this.habiller()
  }

  private choisies() { return this.meuble?.pieces.filter((p) => this.selection.includes(p.id)) ?? [] }

  synchroniser(meuble: Meuble, materiaux: Materiau[], selection: string[]) {
    const change = this.meuble?.id !== meuble.id
    const ajout = !!this.meuble && meuble.pieces.length > this.meuble.pieces.length
    const memesMateriaux = this.materiaux === materiaux
    this.meuble = meuble
    this.materiaux = materiaux
    this.selection = selection
    this.oublier(meuble.pieces)
    for (const p of meuble.pieces) this.poser(p, !memesMateriaux)
    this.appliquerEclate()
    this.habiller()
    if (change || this.premiere) { this.premiere = false; this.recadrer() }
    else if (ajout) {
      // Une pièce ajoutée hors du cadre : on recule pour la montrer.
      const { min, max } = bornes(meuble.pieces)
      if (!this.cadre.containsBox(new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max)))) this.recadrer(this.nomVue)
    }
  }

  recadrer(vue: Parameters<Vue3D['regarder']>[0] = 'perspective') {
    const { min, max } = this.meuble?.pieces.length ? bornes(this.meuble.pieces) : { min: [0, 0, 0], max: [800, 700, 400] }
    this.nomVue = vue
    this.cadre.min.set(min[0] - 100, min[1] - 60, min[2] - 100)
    this.cadre.max.set(Math.max(min[0] + 300, max[0]) + 100, Math.max(min[1] + 300, max[1]) + 60, Math.max(min[2] + 300, max[2]) + 100)
    this.vue.viser(this.cadre)
    this.vue.regarder(vue, new THREE.Vector3(0.6, 0.5, 1.2))
  }

  /** Retire du dessin ce qui n'est pas dans la liste. */
  private oublier(gardees: Piece[]) {
    const vus = new Set(gardees.map((p) => p.id))
    for (const [id, x] of this.pieces) if (!vus.has(id)) { this.vue.scene.remove(x.mesh); liberer(x.mesh); this.pieces.delete(id) }
  }

  private poser(p: Piece, forcer = false) {
    const x = this.pieces.get(p.id)
    if (x && x.piece === p && !forcer) return
    if (x) { this.vue.scene.remove(x.mesh); liberer(x.mesh) }
    const mesh = meshPiece(p, this.materiaux)
    this.vue.scene.add(mesh)
    this.pieces.set(p.id, { piece: p, mesh })
  }

  definirOuverture(v: number) { this.ouverture = v; this.appliquerEclate(); this.habiller() }

  definirEclate(v: number) { this.eclate = v; this.appliquerEclate(); this.habiller() }

  private appliquerEclate() {
    const t = this.meuble?.taille ?? [0, 0, 0]
    const etat = this.meuble && toutOuvert(this.meuble)
    if (etat) for (const k in etat) etat[k] = this.ouverture
    const mv = this.meuble ? mouvements(this.meuble, etat!) : null
    for (const { piece: p, mesh } of this.pieces.values()) {
      mesh.matrix.copy(matricePiece(p))
      const m = mv?.get(p.id)
      if (m) mesh.matrix.premultiply(m)
      if (this.eclate) {
        const d = [0, 1, 2].map((a) => (p.pos[a] + p.taille[a] / 2 - t[a] / 2) * this.eclate)
        mesh.matrix.premultiply(new THREE.Matrix4().makeTranslation(d[0], d[1], d[2]))
      }
      mesh.matrixWorldNeedsUpdate = true
    }
    this.vue.demander()
  }

  definirOutil(o: Outil) { this.outil = o; this.habiller() }

  private habiller(provisoires?: Piece[]) {
    for (const g of [this.lignes, this.contours]) { liberer(g); g.clear() }
    const sel = provisoires ?? this.choisies()
    const entier = this.entier
    for (const p of entier ? [] : sel) {
      const g = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(...p.taille)), new THREE.LineBasicMaterial({ color: '#c2410c', depthTest: false, transparent: true }))
      g.matrixAutoUpdate = false
      g.matrix.copy(this.pieces.get(p.id)?.mesh.matrix ?? matricePiece(p))
      g.renderOrder = 9
      this.contours.add(g)
    }
    if (this.avecCotes && !this.eclate && !this.ouverture && this.meuble) {
      if (sel.length === 1 && !entier) {
        const p = sel[0]
        const coin = matricePiece(p).multiply(new THREE.Matrix4().makeTranslation(-p.taille[0] / 2, -p.taille[1] / 2, -p.taille[2] / 2))
        this.lignes.add(...cotesBoite(new THREE.Vector3(...p.taille), coin, 45))
      } else if (this.meuble.pieces.length) {
        const { min, max } = bornes((entier && provisoires) || this.meuble.pieces)
        const coin = new THREE.Vector3(...min)
        this.lignes.add(...cotesBoite(new THREE.Vector3(...max).sub(coin), new THREE.Matrix4().makeTranslation(coin), 80))
      }
    }
    const actif = sel.length > 0 && !this.eclate && !this.ouverture
    if (actif && this.outil === 'taille' && sel.length === 1) {
      const p = sel[0]
      const coin = matricePiece(p).multiply(new THREE.Matrix4().makeTranslation(-p.taille[0] / 2, -p.taille[1] / 2, -p.taille[2] / 2))
      const axes = ([0, 1, 2] as Axe[]).filter((a) => p.genre === 'equipement' || (p.genre === 'panneau' ? a !== p.axe : a === p.axe))
      this.poignees.montrer(new THREE.Vector3(...p.taille), coin, { faces: axes.flatMap((axe) => [{ axe, signe: 1 as const }, { axe, signe: -1 as const }]) })
    } else if (this.entier && !this.eclate && !this.ouverture) {
      // Le meuble grandit vers la droite, le haut et l'avant : son coin de départ ne bouge pas.
      const { min, max } = bornes(provisoires ?? this.meuble!.pieces), o = new THREE.Vector3(...min)
      this.poignees.montrer(new THREE.Vector3(...max).sub(o), new THREE.Matrix4().makeTranslation(o), { faces: ([0, 1, 2] as Axe[]).map((axe) => ({ axe, signe: 1 as const })), coins: [[1, 1]] })
    } else this.poignees.montrer(null)
    if (!this.depart) {
      if (actif && this.outil !== 'taille') {
        const { min, max } = bornes(sel)
        this.ancre.position.set((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2)
        this.ancre.quaternion.identity()
        this.ancre.updateMatrix()
        this.ancre.updateMatrixWorld()
        this.manip.setMode(this.outil === 'tourner' ? 'rotate' : 'translate')
        this.manip.setSpace('world')
        this.manip.setRotationSnap((5 * Math.PI) / 180)
        this.manip.attach(this.ancre)
      } else this.manip.detach()
    }
    this.vue.demander()
  }

  /** Rien n'est choisi, ou tout : les poignées changent la taille du meuble entier. */
  private get entier() {
    const n = this.meuble?.pieces.length ?? 0
    return this.outil === 'taille' && n > 1 && (!this.selection.length || this.selection.length === n)
  }

  private tirer = (p: Prise, valeur: number, fin: boolean, e: PointerEvent) => {
    if (!this.entier) { if (p.genre === 'face') this.etirer(p.axe, p.signe, valeur, fin, e.altKey); return }
    const { min, max } = bornes(this.meuble!.pieces), pas = e.altKey ? 1 : 5
    const avant = max.map((x, a) => Math.round((x - min[a]) * 10) / 10) as V3
    const taille = avant.map((t, a) => {
      if (p.genre === 'coin') return Math.max(20, Math.round((t * valeur) / pas) * pas)
      return p.genre === 'face' && p.axe === a ? Math.max(20, Math.round((t + valeur) / pas) * pas) : t
    }) as V3
    const { meuble, butee } = this.rappels.redimensionner(taille)
    this.poignees.dire(butee ?? `${(p.genre === 'face' ? [meuble.taille[p.axe]] : meuble.taille).map(mm).join(' × ')} mm`, !!butee)
    if (fin) { this.poignees.dire(null); this.rappels.appliquerTaille(meuble); return }
    for (const x of meuble.pieces) this.poser(x)
    // Un modèle peut gagner ou perdre des pièces en changeant de taille.
    this.oublier(meuble.pieces)
    this.habiller(meuble.pieces)
  }

  /** Faces des autres pièces sur un axe, pour l'aimantation. */
  private faces(axe: Axe, sauf: string[]) {
    return [0, ...this.meuble!.pieces.filter((p) => !sauf.includes(p.id)).flatMap((p) => { const b = boite(p); return [b.min[axe], b.max[axe]] })]
  }

  private manipuler() {
    if (!this.depart) return
    const { ancre, pieces } = this.depart
    if (this.outil === 'deplacer') {
      const origine = new THREE.Vector3().setFromMatrixPosition(ancre)
      const d = this.ancre.position.clone().sub(origine)
      const { min, max } = bornes(pieces)
      const ids = pieces.map((p) => p.id)
      for (const a of [0, 1, 2] as Axe[]) {
        let v = d.getComponent(a)
        if (Math.abs(v) < 1e-6) continue
        v = Math.round(v / this.pas) * this.pas
        let mieux = AIMANT
        if (this.libre) v = Math.round(d.getComponent(a))
        else for (const f of this.faces(a, ids)) for (const bord of [min[a], max[a]]) {
          const e = f - (bord + d.getComponent(a))
          if (Math.abs(e) < mieux) { mieux = Math.abs(e); v = f - bord }
        }
        d.setComponent(a, v)
      }
      this.provisoire = pieces.map((p) => ({ ...p, pos: p.pos.map((v, a) => Math.round((v + d.getComponent(a)) * 10) / 10) as V3 }))
    } else {
      const delta = this.ancre.matrix.clone().multiply(ancre.clone().invert())
      this.provisoire = pieces.map((p) => tournerPiece(p, delta))
    }
    for (const p of this.provisoire) {
      const x = this.pieces.get(p.id)!
      x.mesh.matrix.copy(matricePiece(p))
      x.mesh.matrixWorldNeedsUpdate = true
    }
    this.habiller(this.provisoire)
  }

  private etirer(axe: Axe, signe: 1 | -1, delta: number, fin: boolean, libre: boolean) {
    const p = this.choisies()[0]
    if (!p) return
    let bord = (signe > 0 ? p.pos[axe] + p.taille[axe] : p.pos[axe]) + signe * delta
    bord = Math.round(bord / this.pas) * this.pas
    if (!libre && p.rot.every((r) => r === 0)) {
      let mieux = AIMANT
      const brut = bord
      for (const f of this.faces(axe, [p.id])) if (Math.abs(f - brut) < mieux) { mieux = Math.abs(f - brut); bord = f }
    }
    const taille = Math.max(5, signe > 0 ? bord - p.pos[axe] : p.pos[axe] + p.taille[axe] - bord)
    const n = redimensionnerPiece(p, axe, Math.round(taille * 10) / 10, signe)
    const l = contenance(n)
    this.poignees.dire(`${mm(n.taille[axe])} mm${l === null ? '' : ` · ${mm(l)} L`}`)
    if (fin) { this.poignees.dire(null); this.rappels.modifier([n]); return }
    this.poser(n)
    this.habiller([n])
  }

  detruire() { removeEventListener('keydown', this.touche, true); this.manip.dispose(); this.vue.detruire() }
}

/** Change une dimension en laissant fixe la face opposée, même si la pièce est inclinée. */
export function redimensionnerPiece(p: Piece, axe: Axe, taille: number, signe: 1 | -1 = 1): Piece {
  const n: Piece = { ...p, taille: [...p.taille], pos: [...p.pos] }
  const e = taille - p.taille[axe]
  n.taille[axe] = taille
  const d = new THREE.Vector3().setComponent(axe, (signe * e) / 2).applyMatrix4(new THREE.Matrix4().extractRotation(matricePiece(p)))
  for (const a of [0, 1, 2]) n.pos[a] = Math.round((p.pos[a] + p.taille[a] / 2 + d.getComponent(a) - n.taille[a] / 2) * 10) / 10
  return suivreVolume(p, n)
}

export function tournerPiece(p: Piece, delta: THREE.Matrix4): Piece {
  const m = delta.clone().multiply(matricePiece(p))
  const e = new THREE.Euler().setFromRotationMatrix(m, 'XYZ')
  const c = new THREE.Vector3().setFromMatrixPosition(m)
  const net = (r: number) => { const d = Math.round(((r * 180) / Math.PI) * 100) / 100; return Math.abs(d) < 0.01 ? 0 : d }
  return redresser({ ...p, rot: [net(e.x), net(e.y), net(e.z)], pos: [c.x, c.y, c.z].map((v, a) => Math.round((v - p.taille[a] / 2) * 10) / 10) as V3 })
}

/** Une pièce tournée de quarts de tour redevient une pièce droite : ses axes sont permutés plutôt que tournés. */
export function redresser(p: Piece): Piece {
  if (!droite(p) || p.rot.every((r) => r === 0) || p.decoupes.length) return p
  const r = new THREE.Matrix4().extractRotation(matricePiece(p))
  const image = (a: Axe): Axe => {
    const v = new THREE.Vector3().setComponent(a, 1).applyMatrix4(r)
    return ([0, 1, 2] as Axe[]).find((k) => Math.abs(v.getComponent(k)) > 0.9)!
  }
  const taille: V3 = [0, 0, 0]
  for (const a of [0, 1, 2] as Axe[]) taille[image(a)] = p.taille[a]
  const axe = image(p.axe)
  let fil = p.fil
  if (fil !== 'libre') {
    const plan = (x: Axe): [Axe, Axe] => (x === 0 ? [2, 1] : x === 1 ? [0, 2] : [0, 1])
    const suivi = image(plan(p.axe)[fil === 'u' ? 0 : 1])
    fil = plan(axe)[0] === suivi ? 'u' : 'v'
  }
  return { ...p, taille, axe, fil, rot: [0, 0, 0], pos: p.pos.map((v, a) => Math.round((v + p.taille[a] / 2 - taille[a] / 2) * 10) / 10) as V3 }
}
