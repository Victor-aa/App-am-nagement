import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js'
import { Deplacement } from './Deplacement'
import { INTENSITE, studio } from './eclairage'
import { Occlusion } from './occlusion'

import { couleur, suivreTheme } from '../ui/theme'

export type NomVue = 'perspective' | 'interieur' | 'exterieur' | 'dessus' | 'gauche' | 'droite' | 'avant' | 'arriere'

const DIRECTIONS: Record<Exclude<NomVue, 'perspective' | 'interieur' | 'exterieur'>, THREE.Vector3> = {
  dessus: new THREE.Vector3(0, 1, 0),
  gauche: new THREE.Vector3(1, 0, 0),
  droite: new THREE.Vector3(-1, 0, 0),
  avant: new THREE.Vector3(0, 0, 1),
  arriere: new THREE.Vector3(0, 0, -1),
}

/** Fenêtre 3D commune à l'aménagement et à l'atelier. Une unité vaut un millimètre. */
export class Vue3D {
  readonly scene = new THREE.Scene()
  readonly rendu: THREE.WebGLRenderer
  readonly etiquettes = new CSS2DRenderer()
  readonly perspective = new THREE.PerspectiveCamera(38, 1, 50, 60000)
  readonly ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -40000, 60000)
  /** Regard d'une personne à l'intérieur du véhicule. */
  readonly interieure = new THREE.PerspectiveCamera(74, 1, 15, 60000)
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = this.perspective
  readonly orbite: OrbitControls
  readonly deplacement: Deplacement
  /** Où l'on peut se tenir à l'intérieur ; null sans limite. */
  limites: () => THREE.Box3 | null = () => null
  readonly lanceur = new THREE.Raycaster()
  /** Appelé juste avant chaque rendu. */
  avantRendu: (() => void)[] = []
  /** Remplace le dessin habituel, pour les images soignées. */
  dessin: (() => void) | null = null
  private demande = 0
  private observateur: ResizeObserver
  private cible = new THREE.Box3(new THREE.Vector3(-1000, 0, -1000), new THREE.Vector3(1000, 1000, 1000))
  readonly conteneur: HTMLElement
  detruit = false
  /** Garde tout le sujet à l'écran quand la fenêtre change de forme : volet ouvert, téléphone tourné. */
  suivreForme = false
  private arreterTheme: () => void

  constructor(conteneur: HTMLElement) {
    this.conteneur = conteneur
    this.rendu = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    this.rendu.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.rendu.localClippingEnabled = true
    this.rendu.toneMapping = THREE.NeutralToneMapping
    this.creux = new Occlusion(this.rendu)
    this.teinter()
    this.arreterTheme = suivreTheme(() => this.teinter())
    this.scene.fog = null
    this.scene.environment = studio(this.rendu)
    this.scene.environmentIntensity = INTENSITE

    this.etiquettes.domElement.className = 'etiquettes'
    conteneur.append(this.rendu.domElement, this.etiquettes.domElement)
    this.orbite = new OrbitControls(this.camera, this.rendu.domElement)
    this.orbite.zoomToCursor = true
    this.orbite.addEventListener('change', () => this.demander())
    this.deplacement = new Deplacement(this)
    // Les commandes de vue doivent connaître le premier doigt, même s'il tient un meuble : un second doigt zoome alors sans saut.
    const el = this.rendu.domElement
    el.addEventListener('pointerdown', () => { if (this.tenue) this.orbite.enabled = false })
    el.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch' && !this.orbite.enabled) (this.orbite as unknown as { _trackPointer?: (e: PointerEvent) => void })._trackPointer?.(e) })
    this.observateur = new ResizeObserver(() => this.redimensionner())
    this.observateur.observe(conteneur)
    this.redimensionner()
  }

  private tenue = false
  /** Un geste tient un objet : la vue ne bouge plus. */
  tenir(e: PointerEvent) { if (e.pointerType === 'touch') this.tenue = true; else this.orbite.enabled = false }
  lacher() { this.tenue = false; this.orbite.enabled = true }

  private teinter() {
    this.scene.background = new THREE.Color(couleur('--vue'))
    this.demander()
  }

  demander() {
    if (this.demande || this.detruit) return
    this.demande = requestAnimationFrame(() => {
      this.demande = 0
      for (const f of this.avantRendu) f()
      if (this.dessin) this.dessin()
      else this.dessiner()
      this.etiquettes.render(this.scene, this.camera)
    })
  }

  private creux: Occlusion
  private dernier = 0
  private lenteur = 0
  private econome = false
  /**
   * L'ombre des creux suit chaque image. Sur un ordinateur trop lent elle est calculée plus grossièrement, mais jamais retirée :
   * sans elle, la vue s'éclaircissait pendant un mouvement puis s'assombrissait à l'arrêt.
   */
  private dessiner() {
    const t = performance.now(), ecart = t - this.dernier
    this.dernier = t
    // Seules des images qui se suivent renseignent sur la vitesse.
    if (ecart < 250) this.lenteur += (Math.min(ecart, 60) - this.lenteur) * 0.12
    if (this.lenteur > 32) this.econome = true
    this.creux.rendre(this.scene, this.camera, this.econome)
  }

  private redimensionner() {
    const { clientWidth: l, clientHeight: h } = this.conteneur
    if (!l || !h) return
    const avant = this.perspective.aspect, forme = l / h
    this.rendu.setSize(l, h)
    this.etiquettes.setSize(l, h)
    for (const c of [this.perspective, this.interieure]) { c.aspect = l / h; c.updateProjectionMatrix() }
    let demi = (this.ortho.top - this.ortho.bottom) / 2
    if (this.suivreForme && avant !== forme) {
      const [L, H] = this.cadrage
      if (this.camera === this.ortho) demi *= Math.max(H, L / forme) / Math.max(H, L / avant)
      else if (this.camera === this.perspective) this.perspective.position.sub(this.orbite.target).multiplyScalar(this.demiAngle(avant) / this.demiAngle(forme)).add(this.orbite.target)
    }
    Object.assign(this.ortho, { top: demi, bottom: -demi, left: -demi * forme, right: demi * forme })
    this.ortho.updateProjectionMatrix()
    this.demander()
  }

  /** Largeur et hauteur à montrer, en vue de face. */
  private cadrage = [1, 1]
  /** Sinus du plus petit demi-angle de vue, en largeur ou en hauteur. */
  private demiAngle(aspect: number) { const a = (this.perspective.fov * Math.PI) / 360; return Math.sin(Math.min(a, Math.atan(Math.tan(a) * aspect))) }

  viser(boite: THREE.Box3) { this.cible.copy(boite) }

  regarder(vue: NomVue, depuis = new THREE.Vector3(-1, 0.75, -0.95)) {
    const centre = this.cible.getCenter(new THREE.Vector3())
    const taille = this.cible.getSize(new THREE.Vector3())
    const aspect = this.conteneur.clientWidth / Math.max(1, this.conteneur.clientHeight)
    this.libre()
    if (vue === 'interieur' || vue === 'exterieur') return
    if (vue === 'perspective') {
      this.camera = this.perspective
      const rayon = taille.length() / 2
      const d = (rayon / this.demiAngle(aspect)) * 0.98
      this.camera.position.copy(depuis).normalize().multiplyScalar(d).add(centre)
    } else {
      this.camera = this.ortho
      const dir = DIRECTIONS[vue]
      const [l, h] = vue === 'dessus' ? [taille.z, taille.x] : vue === 'gauche' || vue === 'droite' ? [taille.z, taille.y] : [taille.x, taille.y]
      this.cadrage = [l, h]
      const demi = Math.max(h, l / aspect) * 0.62
      Object.assign(this.ortho, { top: demi, bottom: -demi, left: -demi * aspect, right: demi * aspect, zoom: 1 })
      this.camera.position.copy(dir).multiplyScalar(8000).add(centre)
      // Vue de dessus : l'avant du véhicule à droite de l'écran.
      if (vue === 'dessus') this.camera.position.x -= 0.8
    }
    this.camera.up.set(0, 1, 0)
    this.camera.lookAt(centre)
    this.camera.updateProjectionMatrix()
    this.orbite.object = this.camera
    this.orbite.target.copy(centre)
    this.orbite.update()
    this.demander()
  }

  /** Reprend le point de vue d'une autre fenêtre, pour montrer deux scènes sous le même angle. */
  copierRegard(autre: Vue3D) {
    this.libre()
    this.camera = autre.camera === autre.ortho ? this.ortho : this.perspective
    this.camera.position.copy(autre.camera.position)
    this.camera.zoom = autre.camera.zoom
    const demi = (autre.ortho.top - autre.ortho.bottom) / 2, aspect = this.conteneur.clientWidth / Math.max(1, this.conteneur.clientHeight)
    Object.assign(this.ortho, { top: demi, bottom: -demi, left: -demi * aspect, right: demi * aspect })
    this.camera.updateProjectionMatrix()
    this.orbite.object = this.camera
    this.orbite.target.copy(autre.orbite.target)
    this.orbite.update()
    this.demander()
  }

  /** Place le regard à un endroit précis, en tournant autour de `cible`. */
  placer(oeil: THREE.Vector3, cible: THREE.Vector3) {
    this.libre()
    this.camera = this.orbite.object = this.perspective
    this.perspective.position.copy(oeil)
    this.orbite.target.copy(cible)
    this.orbite.update()
    this.demander()
  }

  /** Place le regard à l'intérieur ; l'orbite autour d'un point tout proche revient à tourner la tête. */
  entrer(oeil: THREE.Vector3, direction: THREE.Vector3) {
    this.camera = this.interieure
    this.interieure.position.copy(oeil)
    Object.assign(this.orbite, { enableZoom: false, enablePan: false, rotateSpeed: -0.4, object: this.interieure })
    this.orbite.target.copy(oeil).add(direction.clone().normalize())
    this.orbite.update()
    this.demander()
  }

  /** Avance et se décale à hauteur constante. */
  marcher(avant: number, droite: number) {
    const d = this.interieure.getWorldDirection(new THREE.Vector3()).setY(0).normalize()
    const lateral = new THREE.Vector3(-d.z, 0, d.x)
    this.decaler(d.multiplyScalar(avant).addScaledVector(lateral, droite))
  }

  /** Décale la vue sans la tourner, de `dx` et `dy` pixels : ce qu'on regarde suit la souris. */
  glisser(dx: number, dy: number) {
    if (!dx && !dy) return
    const c = this.camera, { target } = this.orbite
    this.orbite.dispatchEvent({ type: 'start' })
    let mm: number
    if (c === this.ortho) mm = this.mmParPixel(target)
    else {
      // De tout près, le point visé touche presque l'œil : on le repousse, sinon la vue n'avancerait plus.
      const loin = c === this.interieure ? 1200 : Math.max(c.position.distanceTo(target), this.cible.getSize(new THREE.Vector3()).length() * 0.25)
      const devant = c.getWorldDirection(new THREE.Vector3()).multiplyScalar(loin).add(c.position)
      if (c !== this.interieure) target.copy(devant)
      mm = this.mmParPixel(devant)
    }
    c.updateMatrixWorld()
    const droite = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 0), haut = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 1)
    this.decaler(droite.multiplyScalar(-dx * mm).addScaledVector(haut, dy * mm))
    this.orbite.dispatchEvent({ type: 'end' })
  }

  /** Décale l'œil et le point visé ensemble ; à l'intérieur, sans sortir des limites. */
  private decaler(pas: THREE.Vector3) {
    const p = this.camera.position
    if (this.camera === this.interieure) {
      const but = p.clone().add(pas)
      this.limites()?.clampPoint(but, but)
      pas = but.sub(p)
    }
    p.add(pas)
    this.orbite.target.add(pas)
    this.orbite.update()
    this.demander()
  }

  private libre() { Object.assign(this.orbite, { enableZoom: true, enablePan: true, rotateSpeed: 1 }) }

  /** Rayon partant du pointeur. */
  rayon(e: PointerEvent | MouseEvent | DragEvent) {
    const r = this.rendu.domElement.getBoundingClientRect()
    this.lanceur.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.camera)
    return this.lanceur
  }

  /** Taille d'un pixel, en mm, à la position donnée. */
  mmParPixel(p: THREE.Vector3) {
    const h = this.conteneur.clientHeight || 1
    if (this.camera === this.ortho) return (this.ortho.top - this.ortho.bottom) / this.ortho.zoom / h
    const c = this.camera as THREE.PerspectiveCamera
    return (2 * Math.tan((c.fov * Math.PI) / 360) * c.position.distanceTo(p)) / h
  }

  detruire() {
    this.detruit = true
    this.arreterTheme()
    cancelAnimationFrame(this.demande)
    this.creux.dispose()
    this.observateur.disconnect()
    this.orbite.dispose()
    this.deplacement.detruire()
    liberer(this.scene)
    this.scene.environment?.dispose()
    this.rendu.dispose()
    this.rendu.forceContextLoss()
    this.conteneur.replaceChildren()
  }
}

export function liberer(o: THREE.Object3D) {
  o.traverse((x) => {
    const m = x as THREE.Mesh
    m.geometry?.dispose?.()
    // Les étiquettes HTML ne partent pas toutes seules avec leur parent.
    const el = (x as unknown as { element?: HTMLElement }).element
    if (el) el.remove()
  })
}
