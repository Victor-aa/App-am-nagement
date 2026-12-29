// Prépare et prend les images du van aménagé. Le projet n'est jamais modifié.
import * as THREE from 'three'
import { AMBIANCES, portesTraversees, regardDe, type Ambiance, type Boite, type Porte, type Prise } from '../modele/photos'
import type { Projet, Vehicule } from '../modele/types'
import { INTENSITE } from './eclairage'
import { RenduPhoto } from './rendu-photo'
import { SceneAmenagement } from './SceneAmenagement'

const MODES = { entier: 'pleine', ouvert: 'pleine', meubles: 'masquee' } as const
/** Passages de l'aperçu, puis d'une image enregistrée. */
const LISSES = 20, PASSAGES = 28
/** Sur un ordinateur lent, l'image s'arrête à MINIMUM passages dès que PATIENCE est dépassée (ms). */
const MINIMUM = 10, PATIENCE = 15000

export type Reglage = Pick<Prise, 'van' | 'portes'>

export class StudioPhoto {
  private scene: SceneAmenagement
  private vehicule: Vehicule | null = null
  private apercu: RenduPhoto | null = null
  private suite = 0
  private ambiance: Ambiance = AMBIANCES[0]
  private lampes = [0, 1].map(() => new THREE.PointLight('#ffc98a', 0))
  private reglage: Reglage = { van: 'ouvert', portes: [] }
  private traversees: Porte[] = []
  /** Change avec les meubles, la lumière, les portes et les parois. */
  private version = 0
  private cle = ''
  /** Une image est en cours : l'aperçu attend. */
  private occupe = false

  constructor(hote: HTMLElement, surBouge: () => void) {
    const s = (this.scene = new SceneAmenagement(hote))
    s.epuree = true
    s.avecCotes = false
    s.surPersonnage = () => { this.version++ }
    s.vue.scene.add(...this.lampes)
    s.vue.dessin = () => {
      if (this.occupe || !this.vehicule) { cancelAnimationFrame(this.suite); return }
      const { width: l, height: h } = s.vue.rendu.domElement
      // Les petites images remettent la vue exactement comme avant : l'aperçu n'a pas à recommencer.
      const cle = [l, h, this.version, ...this.camera.matrixWorld.elements.map((x) => x.toFixed(2)), this.camera.fov].join()
      if (cle === this.cle && this.apercu?.faits) { cancelAnimationFrame(this.suite); if (this.apercu.faits < LISSES) this.affiner(); return }
      this.cle = cle
      cancelAnimationFrame(this.suite)
      this.apercu ??= new RenduPhoto(s.vue.rendu, s.vue.scene, l, h, 4)
      this.apercu.taille(l, h)
      this.apercu.faits = 0
      this.affiner()
    }
    s.vue.orbite.addEventListener('start', surBouge)
    s.vue.rendu.domElement.addEventListener('wheel', surBouge, { passive: true })
  }

  /** L'aperçu se précise tout seul dès que la vue ne bouge plus. */
  private affiner = () => {
    const a = this.apercu
    if (!a || this.occupe || this.scene.vue.detruit) return
    this.passer(a)
    a.montrer()
    if (a.faits < LISSES) this.suite = requestAnimationFrame(this.affiner)
  }

  private get sol() { return -(this.vehicule?.chargement.position.y ?? 0) }
  private passer(r: RenduPhoto) { r.passer(this.camera, this.ambiance, this.sol) }

  async charger(v: Vehicule, octets: ArrayBuffer | null) {
    await this.scene.definirVehicule(v, octets)
    if (this.scene.vue.detruit) return
    this.vehicule = v
    const c = v.chargement
    this.lampes.forEach((l, k) => l.position.set(0, c.hauteur - 90, (k ? 1 : -1) * c.longueur * 0.27))
    this.eclairer(this.ambiance)
  }

  private boite(surLeVan: boolean): Boite | null {
    const b = this.scene.etendue(surLeVan)
    return b && { min: b.min.toArray(), max: b.max.toArray() }
  }
  private get etendue() { return this.boite(false) }

  /** Montre les meubles du projet. Renvoie les portes du van qu'un meuble ouvert traverse : elles restent ouvertes. */
  meubler(p: Projet): Porte[] {
    this.scene.synchroniser(p, null)
    this.traversees = portesTraversees(p.vehicule, this.etendue)
    this.regler(this.reglage)
    return this.traversees
  }

  eclairer(a: Ambiance) {
    this.ambiance = a
    this.version++
    this.scene.vue.scene.environmentIntensity = INTENSITE * (a.soir ? 0.3 : 1)
    // Intensité en mm² : la lampe éclaire surtout ce qui l'entoure.
    for (const l of this.lampes) l.intensity = a.soir ? 1.5e6 : 0
    this.scene.vue.demander()
  }

  regler(r: Reglage) { this.version++; this.poser(r) }

  private poser(r: Reglage) {
    this.reglage = r
    this.scene.definirMode(MODES[r.van])
    this.scene.definirParois(r.van === 'ouvert' ? null : new Set())
    for (const p of ['laterale', 'arriere'] as const) this.scene.definirPorte(p, r.portes.includes(p) || this.traversees.includes(p))
  }

  private get camera() { return this.scene.vue.camera as THREE.PerspectiveCamera }

  /** Se place au point de vue d'une prise. */
  viser(id: string, aspect = this.scene.vue.conteneur.clientWidth / Math.max(1, this.scene.vue.conteneur.clientHeight)) {
    if (!this.vehicule) return
    const r = regardDe(id, this.vehicule, aspect, this.etendue, this.boite(true)), { vue } = this.scene
    this.scene.placer(new THREE.Vector3(...r.oeil), new THREE.Vector3(...r.cible), r.dedans)
    this.camera.fov = r.angle
    this.camera.aspect = aspect
    this.camera.updateProjectionMatrix()
    vue.demander()
  }

  marcher(avant: number, droite: number) { if (!this.occupe) this.scene.marcher(avant, droite) }

  /** Image de la vue actuelle, à la taille voulue. */
  private async tirer(l: number, h: number, passages: number, suivi?: (part: number) => void, arret?: AbortSignal): Promise<HTMLCanvasElement> {
    const { vue } = this.scene, r = new RenduPhoto(vue.rendu, vue.scene, l, h)
    try {
      for (const f of vue.avantRendu) f()
      const debut = performance.now()
      while (r.faits < passages && (r.faits < MINIMUM || performance.now() - debut < PATIENCE)) {
        if (vue.rendu.getContext().isContextLost()) throw new Error('La carte graphique s’est interrompue')
        // Rend la main à chaque morceau : l'écran ne se fige pas.
        await r.passerDoucement(this.camera, this.ambiance, this.sol)
        suivi?.(r.faits / passages)
        if (arret?.aborted || vue.detruit) throw new DOMException('Arrêté', 'AbortError')
      }
      return await r.copier()
    } finally { r.liberer() }
  }

  /** Prend l'image affichée. */
  async photographier(l: number, h: number, suivi?: (part: number) => void, arret?: AbortSignal) {
    this.occupe = true
    try { return await this.tirer(l, h, PASSAGES, suivi, arret) } finally { this.occupe = false; if (!this.scene.vue.detruit) this.scene.vue.demander() }
  }

  /** Retient la vue affichée ; la fonction renvoyée la remet en place. */
  private retenir() {
    const { vue } = this.scene, { reglage } = this, dedans = vue.camera === vue.interieure
    const oeil = this.camera.position.clone(), cible = vue.orbite.target.clone(), { fov, aspect } = this.camera
    return () => {
      if (vue.detruit) return
      this.poser(reglage)
      this.scene.placer(oeil, cible, dedans)
      for (const c of [vue.perspective, vue.interieure]) { c.aspect = aspect; c.updateProjectionMatrix() }
      this.camera.fov = fov
      this.camera.updateProjectionMatrix()
      vue.demander()
    }
  }

  /** Prend une image par prise de vue, puis revient à la vue affichée. */
  async serie(prises: Prise[], l: number, h: number, chaque: (p: Prise, image: HTMLCanvasElement) => Promise<void>, suivi?: (part: number) => void, arret?: AbortSignal) {
    const remettre = this.retenir()
    this.occupe = true
    try {
      for (const [k, p] of prises.entries()) {
        this.poser(p)
        this.viser(p.id, l / h)
        await chaque(p, await this.tirer(l, h, PASSAGES, (x) => suivi?.((k + x) / prises.length), arret))
      }
    } finally {
      this.occupe = false
      remettre()
    }
  }

  /** Petite image d'une prise. Tout se fait d'un trait : la vue affichée n'en voit rien. */
  async vignette(p: Prise, l: number, h: number): Promise<HTMLCanvasElement> {
    const { vue } = this.scene, r = new RenduPhoto(vue.rendu, vue.scene, l, h), remettre = this.retenir()
    try {
      try {
        this.poser(p)
        this.viser(p.id, l / h)
        for (const f of vue.avantRendu) f()
        while (r.faits < 6) this.passer(r)
      } finally { remettre() }
      return await r.copier()
    } finally { r.liberer() }
  }

  detruire() {
    cancelAnimationFrame(this.suite)
    this.apercu?.liberer()
    this.scene.detruire()
  }
}
