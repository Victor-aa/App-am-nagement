import type { Vue3D } from './Vue3D'

/** Champs où l'on écrit : Espace y reste un caractère. */
const ECRITURE = 'textarea, select, input:not([type=range], [type=checkbox], [type=radio], [type=color], [type=button])'

/**
 * Déplace la vue sans la tourner : Espace maintenu pendant que la souris bouge, avec ou sans clic,
 * ou un simple glisser quand la main est active.
 */
export class Deplacement {
  private vue: Vue3D
  private hote: HTMLElement
  private espace = false
  private glisse = false
  private active = false
  /** Dernière place connue du pointeur au-dessus de la vue. */
  private souris: { x: number; y: number; appuyee: boolean } | null = null

  constructor(vue: Vue3D) {
    this.vue = vue
    this.hote = vue.conteneur
    this.hote.addEventListener('pointerenter', this.suivre)
    this.hote.addEventListener('pointerleave', this.sortie)
    this.hote.addEventListener('pointerdown', this.appui, true)
    this.hote.addEventListener('dblclick', this.doubleClic, true)
    addEventListener('pointermove', this.mouvement, true)
    addEventListener('pointerup', this.relache, true)
    addEventListener('pointercancel', this.relache, true)
    addEventListener('keydown', this.touche, true)
    addEventListener('keyup', this.touche, true)
    addEventListener('blur', this.abandon)
  }

  /** La souris sert à déplacer la vue : elle n'attrape rien d'autre. */
  get occupe() { return this.espace || this.glisse || this.active }

  set main(v: boolean) { this.active = v; this.glisse = false; this.curseur() }

  private curseur() {
    // Le curseur d'une poignée survolée cède la place.
    this.vue.rendu.domElement.style.cursor = ''
    this.hote.style.cursor = this.espace || this.glisse ? 'grabbing' : this.active ? 'grab' : ''
  }

  private suivre = (e: PointerEvent) => { this.souris = { x: e.clientX, y: e.clientY, appuyee: e.buttons > 0 } }
  private sortie = () => { if (!this.espace && !this.glisse) this.souris = null }

  private appui = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return
    this.suivre(e)
    // Pendant le déplacement, un clic n'attrape ni ne choisit un meuble.
    if (this.espace) { e.stopPropagation(); return }
    if (!this.active || e.button !== 0) return
    e.stopPropagation()
    this.glisse = true
    this.curseur()
  }

  private doubleClic = (e: MouseEvent) => { if (this.espace || this.active) e.stopPropagation() }

  private mouvement = (e: PointerEvent) => {
    const s = this.souris
    if (!s || e.pointerType === 'touch') return
    this.suivre(e)
    if (!this.espace && !this.glisse) return
    e.stopPropagation()
    this.vue.glisser(e.clientX - s.x, e.clientY - s.y)
  }

  private relache = (e: PointerEvent) => {
    if (this.souris) this.souris.appuyee = e.buttons > 0
    if (!this.glisse || (e.type === 'pointerup' && e.button !== 0)) return
    this.glisse = false
    this.curseur()
    this.verifierSortie(e)
  }

  private touche = (e: KeyboardEvent) => {
    if (e.code !== 'Space') return
    if (e.type === 'keyup') {
      if (!this.espace) return
      this.espace = false
      this.curseur()
      if (!this.hote.matches(':hover')) this.souris = null
    } else {
      if (!this.espace) {
        // Un meuble ou une vue déjà tenus à la souris le restent.
        if (!this.souris || this.souris.appuyee || e.ctrlKey || e.altKey || e.metaKey) return
        if (e.target instanceof HTMLElement && (e.target.matches(ECRITURE) || e.target.isContentEditable)) return
        this.espace = true
        this.curseur()
      }
    }
    // Le dernier bouton cliqué garde le focus : Espace ne doit pas l'actionner.
    e.preventDefault()
    e.stopPropagation()
  }

  private verifierSortie(e: PointerEvent) { if (!this.espace && !this.hote.contains(document.elementFromPoint(e.clientX, e.clientY))) this.souris = null }

  private abandon = () => { this.espace = this.glisse = false; this.souris = null; this.curseur() }

  detruire() {
    removeEventListener('pointermove', this.mouvement, true)
    removeEventListener('pointerup', this.relache, true)
    removeEventListener('pointercancel', this.relache, true)
    removeEventListener('keydown', this.touche, true)
    removeEventListener('keyup', this.touche, true)
    removeEventListener('blur', this.abandon)
    this.hote.removeEventListener('pointerenter', this.suivre)
    this.hote.removeEventListener('pointerleave', this.sortie)
    this.hote.removeEventListener('pointerdown', this.appui, true)
    this.hote.removeEventListener('dblclick', this.doubleClic, true)
    this.hote.style.cursor = ''
  }
}
