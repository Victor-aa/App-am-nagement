import * as THREE from 'three'
import { instanceReelle } from '../modele/adaptation'
import { boitesPassages, largeurA, largeurPour, matriceInstance } from '../modele/controles'
import { dehors, faceDe, rangerDehors } from '../modele/exterieur'
import { decorDe, hauteurAssise, hauteurPose, reposer, verifier, type Decor } from '../modele/personnage'
import { cadrer, boites } from '../modele/photos'
import type { Axe, Instance, Materiau, Meuble, Personnage, Projet, V3, Vehicule } from '../modele/types'
import { cote, cotesBoite } from './cotes'
import type { Etat } from '../modele/ouvertures'
import { ombreContact } from './eclairage'
import { groupeMeuble, ouvrirGroupe, placerGroupe } from './pieces3d'
import { Exterieur } from './dehors3d'
import { groupePersonnage } from './personnage3d'
import { Poignees } from './Poignees'
import { Portes, type Porte } from './portes3d'
import { Carrosserie, modeleVehicule, paroisGenantes, type ModeCarrosserie, type Paroi } from './vehicule3d'
import { liberer, Vue3D, type NomVue } from './Vue3D'

const AIMANT = 35

export interface Boite { min: V3; max: V3 }

/** Encombrement d'un meuble posé, rotation comprise. */
export function boiteInstance(i: Pick<Instance, 'pos' | 'rotY' | 'meuble'>): Boite {
  const [L, H, P] = i.meuble.taille
  const a = (i.rotY * Math.PI) / 180
  const dx = (Math.abs(Math.cos(a)) * L + Math.abs(Math.sin(a)) * P) / 2
  const dz = (Math.abs(Math.sin(a)) * L + Math.abs(Math.cos(a)) * P) / 2
  return { min: [i.pos[0] - dx, i.pos[1], i.pos[2] - dz], max: [i.pos[0] + dx, i.pos[1] + H, i.pos[2] + dz] }
}

function boitesFixes(v: Vehicule): Boite[] {
  return boitesPassages(v).map(({ centre: c, taille: t }) => ({
    min: [c[0] - t[0] / 2, 0, c[2] - t[2] / 2], max: [c[0] + t[0] / 2, t[1], c[2] + t[2] / 2],
  }))
}

const croise = (a: Boite, b: Boite, axe: Axe) => [0, 1, 2].every((k) => k === axe || (a.min[k] < b.max[k] - 1 && a.max[k] > b.min[k] + 1))

/** Colle un meuble aux parois et aux meubles voisins, et le garde dans le véhicule. */
export function aimanter(i: Instance, pos: V3, projet: Projet, libre: boolean): V3 {
  const v = projet.vehicule, c = v.chargement
  const p: V3 = [...pos]
  const b = boiteInstance({ ...i, pos: p })
  const demi: V3 = [(b.max[0] - b.min[0]) / 2, 0, (b.max[2] - b.min[2]) / 2]
  const larg = largeurPour(i, p[1], v)
  if (libre) return p.map(Math.round) as V3
  const voisins = [...projet.instances.filter((x) => x.id !== i.id).map(boiteInstance), ...boitesFixes(v)]
  for (const a of [0, 2] as Axe[]) {
    const limite = (a === 0 ? larg : c.longueur) / 2
    const cibles = [-limite + demi[a], limite - demi[a]]
    for (const w of voisins) {
      const large: Boite = { min: b.min.map((x) => x - AIMANT) as V3, max: b.max.map((x) => x + AIMANT) as V3 }
      if (!croise(large, w, a)) continue
      cibles.push(w.max[a] + demi[a], w.min[a] - demi[a], w.min[a] + demi[a], w.max[a] - demi[a])
    }
    let mieux = AIMANT
    let val = p[a]
    for (const t of cibles) if (Math.abs(t - p[a]) < mieux) { mieux = Math.abs(t - p[a]); val = t }
    p[a] = val
    if (demi[a] <= limite) p[a] = Math.min(limite - demi[a], Math.max(-limite + demi[a], p[a]))
  }
  return p.map((x) => Math.round(x * 10) / 10) as V3
}

export interface Rappels {
  selection: (id: string | null) => void
  deplacer: (id: string, pos: V3) => void
  deplacerPersonnage: (id: string, pos: V3) => void
  /** Un personnage n'a pas pu être dessiné. */
  absent: () => void
  /** Renvoie le meuble à la nouvelle taille (l'aperçu et le résultat passent par la même fonction). */
  redimensionner: (m: Meuble, taille: V3) => Meuble
  appliquerTaille: (id: string, meuble: Meuble, pos: V3) => void
  ouvrir: (id: string) => void
  /** Parois retirées automatiquement, quand la caméra change de côté. */
  parois: (p: ReadonlySet<Paroi>) => void
  portes: (presentes: Porte[]) => void
  basculerPorte: (p: Porte) => void
  /** Clic sur une porte, un tiroir ou un lit du meuble déjà choisi. */
  basculer: (id: string, ouverture: string) => void
}

/** Sans rappels, la scène se regarde mais ne se modifie pas. */
const MUETS: Rappels = {
  selection() {}, deplacer() {}, deplacerPersonnage() {}, absent() {}, redimensionner: (m) => m, appliquerTaille() {}, ouvrir() {}, parois() {}, portes() {}, basculerPorte() {}, basculer() {},
}

export class SceneAmenagement {
  readonly vue: Vue3D
  private rappels: Rappels
  private projet: Projet | null = null
  private selection: string | null = null
  private groupes = new Map<string, { meuble: Meuble; materiaux: Materiau[]; groupe: THREE.Group; ouvert: Etat }>()
  private gens = new Map<string, { cle: string; groupe: THREE.Group }>()
  private decor: Decor | null = null
  /** Appelé quand un personnage vient d'être dessiné : son modèle se charge à part. */
  surPersonnage: (() => void) | null = null
  private animation = 0
  private bascule: ReturnType<typeof setTimeout> | undefined
  private carrosserie: Carrosserie | null = null
  private volume = new THREE.Group()
  private lignes = new THREE.Group()
  private contour = new THREE.Box3Helper(new THREE.Box3(), new THREE.Color('#c0562a'))
  private poignees: Poignees
  private poigneeHaut: THREE.Mesh
  private glisse: { id: string; plan: THREE.Plane; ecart: THREE.Vector3; pos: V3; vertical: boolean; bouge: boolean } | null = null
  private clic: { x: number; y: number; id: string | null; piece?: string } | null = null
  private cleVehicule = ''
  private mode: ModeCarrosserie = 'pleine'
  /** Parois choisies à la main, ou null quand elles s'effacent toutes seules devant la caméra. */
  private choix: ReadonlySet<Paroi> | null = null
  private retirees = ''
  private portes: Portes | null = null
  private exterieur: Exterieur | null = null
  private ouvertes: Record<Porte, boolean> = { laterale: false, arriere: false }
  private interieur = false
  avecCotes = true
  /** Pour les images : ni quadrillage ni gabarit, et rien ne bouge en douceur. */
  epuree = false

  constructor(conteneur: HTMLElement, rappels?: Rappels) {
    this.rappels = rappels ?? MUETS
    this.vue = new Vue3D(conteneur)
    // On peut reculer derrière les portes arrière et avancer jusqu'aux sièges.
    this.vue.limites = () => {
      const c = this.projet?.vehicule.chargement
      return c ? new THREE.Box3(new THREE.Vector3(-c.largeur / 2 + 120, 100, -c.longueur / 2 - 1800), new THREE.Vector3(c.largeur / 2 - 120, c.hauteur, c.longueur / 2 + 250)) : null
    }
    this.poignees = new Poignees(this.vue)
    this.vue.scene.add(this.volume, this.lignes, this.contour)
    Object.assign(this.contour.material as THREE.LineBasicMaterial, { depthTest: false, transparent: true })
    this.contour.visible = false

    this.poigneeHaut = new THREE.Mesh(new THREE.ConeGeometry(0.75, 2, 20), new THREE.MeshBasicMaterial({ color: '#2c5f4c', depthTest: false, transparent: true }))
    this.poigneeHaut.renderOrder = 21
    this.poigneeHaut.visible = false
    this.vue.scene.add(this.poigneeHaut)

    this.vue.avantRendu.push(() => {
      const c = this.projet?.vehicule.chargement
      if (c) this.majParois(new THREE.Vector3(0, c.hauteur / 2, 0))
      this.poigneeHaut.scale.setScalar(this.vue.mmParPixel(this.poigneeHaut.position) * 9)
    })
    this.poignees.surEtirement = (e, fin) => this.etirer(e.axe, e.signe, e.delta, fin)
    const el = this.vue.rendu.domElement
    el.addEventListener('wheel', (e) => { if (this.interieur) { e.preventDefault(); this.marcher(-Math.sign(e.deltaY) * 90, 0) } }, { passive: false })
    if (!rappels) return
    el.addEventListener('pointerdown', this.appui, { capture: true })
    el.addEventListener('pointermove', this.mouvement)
    el.addEventListener('pointerup', this.relache)
    el.addEventListener('dblclick', (e) => {
      clearTimeout(this.bascule)
      const id = this.instanceSous(e)
      const devant = this.vue.lanceur.intersectObjects(this.prises, true)[0]?.distance ?? Infinity
      const porte = this.mode === 'masquee' ? null : this.portes?.sous(this.vue.lanceur)
      if (porte && porte.distance < devant) this.rappels.basculerPorte(porte.porte)
      else if (id && this.groupes.has(id)) this.rappels.ouvrir(id)
    })
  }
  /** Ombre douce sous le véhicule. */
  private ombre: THREE.Mesh | null = null
  private modeleComplet = false
  /** Plancher et boîtes de repérage, inutiles quand le modèle les montre. */
  private reperes: THREE.Mesh[] = []
  private get repereVisible() { return this.mode === 'masquee' ? !this.epuree : !this.modeleComplet }
  /** Bords du plancher : l'ombre d'un meuble ne déborde pas hors du véhicule. */
  private bords = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]) => new THREE.Plane(new THREE.Vector3(x, 0, z), 1e6))

  /** Charge la carrosserie. `octets` vaut null pour un véhicule sans GLB. */
  async definirVehicule(v: Vehicule, octets: ArrayBuffer | null) {
    const cle = (this.cleVehicule = v.id + JSON.stringify([v.chargement, v.ajustement, v.dimensions, v.passagesRoue, v.maquette, v.habille]))
    const modele = await modeleVehicule(v, octets)
    if (this.cleVehicule !== cle || this.vue.detruit) return
    this.portes?.arreter()
    if (this.carrosserie) { this.vue.scene.remove(this.carrosserie.groupe); liberer(this.carrosserie.groupe) }
    const { x, y, z } = v.chargement.position
    const g = new THREE.Group()
    modele.position.set(-x, -y, -z)
    g.add(modele)
    this.portes = new Portes(modele, () => { this.suivrePortes(); this.vue.demander() })
    this.carrosserie = new Carrosserie(g, v, this.portes.ecarts)
    this.exterieur = new Exterieur(this.carrosserie, this.portes, v)
    if (this.projet) { for (const i of this.projet.instances) if (dehors(i.meuble)) this.dessiner(i); this.exterieur.percer(this.projet.instances) }
    this.carrosserie.appliquer(this.mode)
    this.vue.scene.add(g)
    this.retirees = '?'
    for (const p of this.portes.presentes) { this.portes.regler(p, this.ouvertes[p], true); this.carrosserie.definirPorte(p, this.ouvertes[p]) }
    this.rappels.portes(this.portes.presentes)
    if (this.ombre) { this.vue.scene.remove(this.ombre); liberer(this.ombre) }
    const d = v.dimensions
    this.ombre = ombreContact(d.largeur - 120, d.longueur - 160, 330, 0.62)
    this.ombre.position.set(-x, -y, -z)
    this.ombre.renderOrder = -1
    this.ombre.visible = this.mode !== 'masquee'
    this.vue.scene.add(this.ombre)
    // Le plancher et les passages de roue du modèle remplacent les formes de repérage.
    this.modeleComplet = !!modele.getObjectByName('passages_de_roue') && !!modele.getObjectByName('plancher')
    this.dessinerVolume(v)
    this.vue.demander()
  }

  private dessinerVolume(v: Vehicule) {
    liberer(this.volume)
    this.volume.clear()
    const c = v.chargement
    const plancher = new THREE.Mesh(new THREE.BoxGeometry(largeurA(v, 0), 4, c.longueur), new THREE.MeshStandardMaterial({ color: '#b7bfbd', roughness: 0.9 }))
    plancher.position.y = -2.5
    this.volume.add(plancher)
    const pts: THREE.Vector3[] = []
    const lz = c.longueur / 2, lx = largeurA(v, 0) / 2
    // Le quadrillage s'arrête aux passages de roue.
    const p = v.passagesRoue, bord = p ? c.largeur / 2 - p.largeur : lx
    for (let x = 0; x < lx; x += 100) for (const s of x ? [1, -1] : [1]) {
      const bouts = p && x > bord ? [-lz, p.z - p.longueur / 2, p.z + p.longueur / 2, lz] : [-lz, lz]
      for (const z of bouts) pts.push(new THREE.Vector3(s * x, 0.5, z))
    }
    for (let z = 0; z <= c.longueur; z += 100) {
      const l = p && Math.abs(z - lz - p.z) < p.longueur / 2 ? Math.min(lx, bord) : lx
      pts.push(new THREE.Vector3(-l, 0.5, z - lz), new THREE.Vector3(l, 0.5, z - lz))
    }
    this.volume.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#8b9a98', transparent: true, opacity: 0.45 })))
    this.bords.forEach((b, k) => { b.constant = k < 2 ? largeurA(v, 0) / 2 : c.longueur / 2 })
    plancher.visible = this.repereVisible
    this.reperes = [plancher]
    for (const b of boitesPassages(v)) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(...b.taille), new THREE.MeshStandardMaterial({ color: '#7d8d90', roughness: 0.8, transparent: true, opacity: 0.35 }))
      m.position.set(...b.centre)
      m.visible = this.repereVisible
      this.reperes.push(m)
      this.volume.add(m)
    }
    // Gabarit intérieur, utile quand la carrosserie est masquée.
    const profil = c.profil?.length ? [...c.profil].sort((a, b) => a.hauteur - b.hauteur) : [{ hauteur: 0, largeur: c.largeur }, { hauteur: c.hauteur, largeur: c.largeur }]
    const g: THREE.Vector3[] = []
    for (const z of [-lz, lz]) {
      const tour = [...profil.map((p) => new THREE.Vector3(p.largeur / 2, p.hauteur, z)), ...[...profil].reverse().map((p) => new THREE.Vector3(-p.largeur / 2, p.hauteur, z))]
      tour.forEach((p, i) => g.push(p, tour[(i + 1) % tour.length]))
    }
    const haut = profil[profil.length - 1]
    for (const s of [-1, 1]) g.push(new THREE.Vector3((s * haut.largeur) / 2, haut.hauteur, -lz), new THREE.Vector3((s * haut.largeur) / 2, haut.hauteur, lz))
    this.volume.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(g), new THREE.LineBasicMaterial({ color: '#2c5f4c', transparent: true, opacity: 0.5 })))
    if (this.epuree) for (const o of this.volume.children) if (o instanceof THREE.LineSegments) o.visible = false
    this.vue.viser(new THREE.Box3(new THREE.Vector3(-c.largeur / 2, -150, -lz), new THREE.Vector3(c.largeur / 2, c.hauteur, lz + 350)))
  }

  /** Choisit les parois à retirer ; null les laisse s'effacer devant la caméra. */
  definirParois(p: ReadonlySet<Paroi> | null) { this.choix = p; this.retirees = '?'; this.vue.demander() }

  private majParois(centre: THREE.Vector3) {
    const p = this.choix ?? (this.interieur ? new Set<Paroi>() : paroisGenantes(this.vue.camera, centre))
    // On ne travaille pas sur une fenêtre dont la paroi vient de disparaître.
    const choisi = !this.choix && this.projet?.instances.find((i) => i.id === this.selection && dehors(i.meuble))
    if (choisi) (p as Set<Paroi>).delete(faceDe(choisi))
    const cle = [...p].join()
    if (cle === this.retirees) return
    this.retirees = cle
    this.carrosserie?.retirer(p)
    this.retireesVues = p
    this.montrerDehors()
    this.rappels.parois(p)
  }

  private retireesVues: ReadonlySet<Paroi> = new Set()
  /** Ce qui est posé dehors part avec sa paroi, sauf ce qui est choisi. */
  private montrerDehors() {
    for (const i of this.projet?.instances ?? []) {
      const g = this.groupes.get(i.id)
      if (g && dehors(i.meuble)) g.groupe.visible = i.id === this.selection || (this.mode !== 'masquee' && !this.retireesVues.has(faceDe(i)))
    }
  }
  private suivrePortes() {
    for (const i of this.projet?.instances ?? []) if (i.meuble.flanc) { const g = this.groupes.get(i.id); if (g) this.exterieur?.placer(g.groupe, i.id) }
    if (this.selection && this.projet?.instances.some((i) => i.id === this.selection && i.meuble.flanc)) this.habillerSelection()
  }

  definirPorte(p: Porte, ouverte: boolean) {
    const change = this.ouvertes[p] !== ouverte, c = this.projet?.vehicule.chargement, oeil = this.vue.interieure.position
    // Tout près des portes arrière, elles passeraient à travers le regard : elles s'ouvrent d'un coup, et on avance avant de les fermer.
    const devant = change && p === 'arriere' && this.interieur && !!c && oeil.z < -c.longueur / 2 + 400
    this.ouvertes[p] = ouverte
    this.carrosserie?.definirPorte(p, ouverte)
    this.portes?.regler(p, ouverte, this.epuree || devant)
    if (devant && !ouverte) this.vue.entrer(new THREE.Vector3(oeil.x, oeil.y, -c.longueur / 2 + 400), this.vue.interieure.getWorldDirection(new THREE.Vector3()))
  }

  /** Place occupée par les meubles tels qu'ils sont ouverts, ou par ce qui est posé dehors ; null s'il n'y a rien. */
  etendue(surLeVan = false): THREE.Box3 | null {
    const b = new THREE.Box3()
    for (const { groupe, meuble } of this.groupes.values()) {
      if (dehors(meuble) !== surLeVan) continue
      groupe.updateWorldMatrix(true, true)
      for (const o of groupe.children) if (o.name !== 'ombre') b.expandByObject(o)
    }
    return b.isEmpty() ? null : b
  }

  /** Point de vue précis : de l'extérieur on tourne autour de `cible`, à l'intérieur on tourne la tête. */
  placer(oeil: THREE.Vector3, cible: THREE.Vector3, dedans: boolean) {
    this.interieur = dedans
    this.retirees = '?'
    if (dedans) this.vue.entrer(oeil, cible.clone().sub(oeil))
    else this.vue.placer(oeil, cible)
  }

  regarder(vue: NomVue) {
    this.interieur = vue === 'interieur'
    this.retirees = '?'
    const c = this.projet?.vehicule.chargement
    if (vue === 'exterieur' && this.projet) { this.regarderDehors(this.projet); return }
    if (!this.interieur || !c) { this.vue.regarder(vue); this.habillerSelection(); return }
    // Debout quand la hauteur le permet, sinon à hauteur d'une personne assise ou accroupie.
    this.vue.entrer(new THREE.Vector3(0, Math.min(1600, c.hauteur * 0.78), -c.longueur / 2 - 150), new THREE.Vector3(0, -0.16, 1))
    this.habillerSelection()
  }

  /** Le van entier, vu de trois quarts du côté de ce qui est choisi, sinon du côté du store ou de la porte latérale. */
  private regarderDehors(p: Projet) {
    const v = p.vehicule, l = p.instances.filter((i) => dehors(i.meuble)), i = l.find((x) => x.id === this.selection) ?? l.find((x) => x.meuble.modele === 'eqstore') ?? l.find((x) => x.meuble.flanc)
    const f = i ? faceDe(i) : 'droite', b = this.etendue(true), { van } = boites(v), cam = this.vue.perspective
    const boite = b ? { min: van.min.map((x, k) => Math.min(x, b.min.getComponent(k))) as V3, max: van.max.map((x, k) => Math.max(x, b.max.getComponent(k))) as V3 } : van
    const depuis: V3 = f === 'arriere' ? [-0.75, 0.3, -1] : f === 'toit' ? [-1, 0.75, 0.8] : [f === 'gauche' ? 1.05 : -1.05, 0.3, 0.85]
    const r = cadrer(boite, depuis, cam.fov, cam.aspect, 1.02)
    this.vue.placer(new THREE.Vector3(...r.oeil), new THREE.Vector3(...r.cible))
    this.habillerSelection()
  }

  /** Montre la même chose qu'une autre scène. À l'intérieur, la place est reportée à l'échelle du véhicule. */
  suivre(autre: SceneAmenagement) {
    if (this.interieur !== autre.interieur) { this.interieur = autre.interieur; this.retirees = '?'; this.habillerSelection() }
    const c = this.projet?.vehicule.chargement, d = autre.projet?.vehicule.chargement
    if (!this.interieur || !c || !d) { this.vue.copierRegard(autre.vue); return }
    const { x, y, z } = autre.vue.interieure.position
    this.vue.entrer(new THREE.Vector3((x * c.largeur) / d.largeur, (y * c.hauteur) / d.hauteur, (z * c.longueur) / d.longueur), autre.vue.interieure.getWorldDirection(new THREE.Vector3()))
  }

  marcher(avant: number, droite: number) {
    if (this.interieur && this.projet) this.vue.marcher(avant, droite)
  }

  private get choisi() { return this.projet?.personnages?.find((p) => p.id === this.selection) }
  private habillerSelection() { this.habiller(this.projet?.instances.find((i) => i.id === this.selection) ?? null) }

  definirMode(m: ModeCarrosserie) {
    this.mode = m
    this.carrosserie?.appliquer(m)
    if (this.ombre) this.ombre.visible = m !== 'masquee'
    this.montrerDehors()
    for (const b of this.reperes) b.visible = this.repereVisible
    this.vue.demander()
  }

  synchroniser(projet: Projet, selection: string | null) {
    this.projet = projet
    if (this.selection !== selection) { this.selection = selection; this.retirees = '?' }
    const vus = new Set<string>()
    for (const i of projet.instances) {
      vus.add(i.id)
      this.dessiner(i)
    }
    for (const [id, g] of this.groupes) if (!vus.has(id)) { this.vue.scene.remove(g.groupe); liberer(g.groupe); this.groupes.delete(id); this.exterieur?.oublier(id) }
    this.exterieur?.percer(projet.instances)
    this.montrerDehors()
    this.decor = projet.personnages?.length ? decorDe(projet) : null
    const presents = new Set((projet.personnages ?? []).map((p) => p.id))
    for (const [id, g] of this.gens) if (!presents.has(id)) { this.vue.scene.remove(g.groupe); liberer(g.groupe); this.gens.delete(id) }
    for (const p of projet.personnages ?? []) this.dessinerPersonnage(reposer(p, this.decor!))
    this.habillerSelection()
    this.animer()
  }

  /** Place un personnage ; son corps n'est refait que si sa taille ou sa posture change. */
  private dessinerPersonnage(p: Personnage) {
    const assise = p.posture === 'assis' ? hauteurAssise(p, this.decor!) : 0
    const cle = [p.corps, p.taille, p.posture, assise].join()
    let g = this.gens.get(p.id)
    if (!g) {
      g = { cle: '', groupe: new THREE.Group() }
      g.groupe.userData.instance = p.id
      this.gens.set(p.id, g)
      this.vue.scene.add(g.groupe)
    }
    g.groupe.position.set(...p.pos)
    g.groupe.rotation.y = (p.rotY * Math.PI) / 180
    if (g.cle !== cle) {
      g.cle = cle
      const place = g
      groupePersonnage(p.corps, p.taille, p.posture, assise).then((corps) => {
        if (place.cle !== cle || this.vue.detruit || this.gens.get(p.id) !== place) { liberer(corps); return }
        liberer(place.groupe)
        place.groupe.clear()
        const [l, z] = p.posture === 'debout' ? [260, 230] : p.posture === 'assis' ? [360, 420] : [420, p.taille * 0.92]
        const o = ombreContact(l, z, 110, p.posture === 'debout' ? 0.55 : 0.4, this.bords)
        o.position.set(0, 1.5, p.posture === 'assis' ? 120 : 0)
        o.renderOrder = 1
        place.groupe.add(...corps.children, o)
        this.surPersonnage?.()
        this.vue.demander()
      }).catch((e) => { console.error(e); if (this.gens.get(p.id) === place) { place.cle = ''; this.rappels.absent() } })
    }
    this.vue.demander()
  }

  /** Contour du personnage choisi, et la place qui lui reste au-dessus de la tête. */
  private habillerPersonnage(q: Personnage) {
    const p = reposer(q, this.decor!), v = verifier(p, this.decor!)
    this.poignees.montrer(null)
    this.poigneeHaut.visible = false
    const b = new THREE.Box3().setFromPoints(v.points)
    this.contour.visible = true
    ;(this.contour.material as THREE.LineBasicMaterial).opacity = 0.3
    this.contour.matrixAutoUpdate = false
    const c = b.getCenter(new THREE.Vector3()), d = b.getSize(new THREE.Vector3()).multiplyScalar(0.5)
    this.contour.matrix.makeTranslation(c).multiply(new THREE.Matrix4().makeScale(d.x, d.y, d.z))
    this.contour.updateMatrixWorld = () => { this.contour.matrixWorld.copy(this.contour.matrix) }
    if (!this.avecCotes || this.interieur) return
    if (p.posture === 'allonge') {
      const t = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), (p.rotY * Math.PI) / 180), l = v.points.map((x) => (x.x - p.pos[0]) * t.x + (x.z - p.pos[2]) * t.z)
      const bout = (s: number) => new THREE.Vector3(p.pos[0], b.max.y + 60, p.pos[2]).addScaledVector(t, s)
      this.lignes.add(cote(bout(Math.min(...l)), bout(Math.max(...l)), new THREE.Vector3(), v.ok ? 'espace' : 'cote', Math.round(Math.max(...l) - Math.min(...l)).toLocaleString('fr-FR')))
    } else {
      const haut = v.points.reduce((x, y) => (y.y > x.y ? y : x)), fin = haut.clone().setY(haut.y + v.marge)
      if (Math.abs(v.marge) > 8) this.lignes.add(cote(haut, fin, new THREE.Vector3(), v.marge > 0 ? 'espace' : 'cote', v.marge > 0 ? Math.max(5, Math.floor(v.marge / 5) * 5).toLocaleString('fr-FR') : `manque ${Math.abs(Math.round(v.marge)).toLocaleString('fr-FR')}`))
    }
  }

  /** Dessine un meuble à sa place, tel qu'il sera fabriqué : ses pièces suivent la paroi s'il y est adapté. */
  private dessiner(i: Instance) {
    const { materiaux, vehicule } = this.projet!
    const { meuble } = instanceReelle(i, vehicule)
    let g = this.groupes.get(i.id)
    if (!g || g.meuble !== meuble || g.materiaux !== materiaux) {
      if (g) { this.vue.scene.remove(g.groupe); liberer(g.groupe) }
      g = { meuble, materiaux, groupe: groupeMeuble(meuble, materiaux), ouvert: g?.ouvert ?? { ...i.ouvert } }
      ouvrirGroupe(g.groupe, meuble, g.ouvert)
      g.groupe.userData.instance = i.id
      this.groupes.set(i.id, g)
      this.vue.scene.add(g.groupe)
    }
    if (dehors(meuble)) {
      if (!this.exterieur) { placerGroupe(g.groupe, i); return }
      this.exterieur.habiller(g.groupe, i, this.provisoires(i))
      // Les pieds d'un store descendent jusqu'au sol, qui dépend de sa hauteur.
      ouvrirGroupe(g.groupe, meuble, g.ouvert)
      return
    }
    placerGroupe(g.groupe, i)
    this.poserOmbre(g.groupe, meuble, i.pos[1])
  }

  /** Les équipements du projet, dont un en cours de déplacement. */
  private provisoires = (i: Instance) => this.projet!.instances.map((x) => (x.id === i.id ? i : x))
  /** Où un meuble est dessiné : ce qui est dehors suit la tôle. */
  private matriceVue(i: Instance) {
    const g = dehors(i.meuble) ? this.groupes.get(i.id) : undefined
    return g ? g.groupe.matrix.clone() : matriceInstance(i)
  }

  /** Ombre de contact au pied du meuble ; elle s'efface dès qu'il est accroché en hauteur. */
  private poserOmbre(groupe: THREE.Group, meuble: Meuble, hauteur: number) {
    const [L, , P] = meuble.taille
    let o = groupe.getObjectByName('ombre') as THREE.Mesh | undefined
    if (!o) { o = ombreContact(L, P, 130, 0.75, this.bords); o.renderOrder = 1; groupe.add(o) }
    o.position.set(L / 2, 1.5 - hauteur, P / 2)
    o.visible = hauteur < 250
    ;(o.material as THREE.ShaderMaterial).uniforms.force.value = 0.75 * Math.exp(-hauteur / 80)
  }

  /** Amène en douceur les portes, tiroirs et lits à l'état demandé par le projet. */
  private animer() {
    if (this.animation) return
    let avant = performance.now()
    const pas = (maintenant: number) => {
      this.animation = 0
      if (this.vue.detruit) return
      const dt = Math.max(0, Math.min(100, maintenant - avant))
      avant = maintenant
      let encore = false
      for (const i of this.projet?.instances ?? []) {
        const g = this.groupes.get(i.id)
        if (!g) continue
        let bouge = false
        for (const o of i.meuble.ouvertures ?? []) {
          const cible = i.ouvert?.[o.id] ?? 0, v = g.ouvert[o.id] ?? 0
          if (v === cible) continue
          const max = this.epuree ? 1 : dt / (o.genre === 'lit' ? 2200 : 550)
          g.ouvert[o.id] = Math.abs(cible - v) <= max ? cible : v + Math.sign(cible - v) * max
          bouge = true
          if (g.ouvert[o.id] !== cible) encore = true
        }
        if (bouge) { ouvrirGroupe(g.groupe, g.meuble, g.ouvert); this.vue.demander() }
      }
      if (encore) this.animation = requestAnimationFrame(pas)
    }
    if (this.epuree) pas(avant)
    else this.animation = requestAnimationFrame(pas)
  }

  /** Contour, poignées et cotes du meuble sélectionné. */
  private habiller(i: Instance | null) {
    liberer(this.lignes)
    this.lignes.clear()
    this.contour.visible = this.poigneeHaut.visible = !!i
    if (!i || !this.projet) {
      this.poignees.montrer(null)
      if (this.choisi) this.habillerPersonnage(this.choisi)
      this.vue.demander()
      return
    }
    ;(this.contour.material as THREE.LineBasicMaterial).opacity = 1
    const m = this.matriceVue(i)
    const t = new THREE.Vector3(...i.meuble.taille), surLeVan = dehors(i.meuble)
    this.contour.box.set(new THREE.Vector3(), t)
    this.contour.matrixAutoUpdate = false
    const centre = t.clone().multiplyScalar(0.5)
    this.contour.matrix.copy(m).multiply(new THREE.Matrix4().makeTranslation(centre)).multiply(new THREE.Matrix4().makeScale(centre.x, centre.y, centre.z))
    // Box3Helper recalcule sa matrice depuis sa boîte : on la fige sur la nôtre.
    this.contour.updateMatrixWorld = () => { this.contour.matrixWorld.copy(this.contour.matrix) }
    this.poignees.montrer(this.interieur ? null : t, m)
    this.poigneeHaut.visible = !this.interieur && !surLeVan
    this.poigneeHaut.position.set(i.pos[0], i.pos[1] + t.y + 130, i.pos[2])
    if (this.avecCotes && !this.interieur) this.lignes.add(...cotesBoite(t, m, 70), ...(surLeVan ? [] : this.ecarts(i)))
    this.vue.demander()
  }

  /** Espace libre jusqu'au premier obstacle dans chaque direction. */
  private ecarts(i: Instance): THREE.Object3D[] {
    const v = this.projet!.vehicule, b = boiteInstance(i)
    const voisins = [...this.projet!.instances.filter((x) => x.id !== i.id).map(boiteInstance), ...boitesFixes(v)]
    const res: THREE.Object3D[] = []
    const y = b.min[1] + 12
    for (const a of [0, 2] as Axe[]) for (const s of [-1, 1]) {
      const depart = s > 0 ? b.max[a] : b.min[a]
      let arrivee = (s * (a === 0 ? largeurPour(i, i.pos[1], v) : v.chargement.longueur)) / 2
      for (const w of voisins) {
        if (!croise(b, w, a)) continue
        const f = s > 0 ? w.min[a] : w.max[a]
        if (s * (f - depart) >= -1 && s * (arrivee - f) > 0) arrivee = f
      }
      if (s * (arrivee - depart) < 8) continue
      const p = (x: number) => a === 0 ? new THREE.Vector3(x, y, i.pos[2]) : new THREE.Vector3(i.pos[0], y, x)
      res.push(cote(p(depart), p(arrivee), new THREE.Vector3(), 'espace'))
    }
    if (b.min[1] > 5) res.push(cote(new THREE.Vector3(i.pos[0], 0, i.pos[2]), new THREE.Vector3(i.pos[0], b.min[1], i.pos[2]), new THREE.Vector3(), 'espace'))
    return res
  }

  private instanceSous(e: MouseEvent): string | null { return this.cibleSous(e).id }

  /** Tout ce qui se choisit à la souris : meubles et personnages. */
  private get prises() { return [...this.groupes.values(), ...this.gens.values()].map((g) => g.groupe) }

  private cibleSous(e: MouseEvent): { id: string | null; piece?: string } {
    const t = this.vue.rayon(e).intersectObjects(this.prises.filter((g) => g.visible), true).find((x) => (x.object as THREE.Mesh).isMesh)
    // Un meuble caché derrière la carrosserie ne se laisse pas attraper.
    if (t && this.mode === 'pleine' && this.carrosserie && this.carrosserie.distance(this.vue.lanceur) < t.distance - 5) return { id: null }
    for (let o: THREE.Object3D | null = t?.object ?? null; o; o = o.parent) if (o.userData.instance) return { id: o.userData.instance, piece: t!.object.userData.piece }
    return { id: null }
  }

  private appui = (e: PointerEvent) => {
    if (e.button !== 0 || !this.projet) return
    const el = this.vue.rendu.domElement
    if (this.poignees.saisir(e)) { el.setPointerCapture(e.pointerId); return }
    const vertical = this.poigneeHaut.visible && this.vue.rayon(e).intersectObject(this.poigneeHaut).length > 0
    const { id, piece } = vertical ? { id: this.selection, piece: undefined } : this.cibleSous(e)
    this.clic = { x: e.clientX, y: e.clientY, id, piece }
    // À l'intérieur, glisser sert à tourner la tête.
    if (!id || this.interieur) return
    const i = this.projet.instances.find((x) => x.id === id) ?? this.projet.personnages!.find((x) => x.id === id)!
    this.vue.orbite.enabled = false
    el.setPointerCapture(e.pointerId)
    let plan: THREE.Plane
    const pos = new THREE.Vector3(...i.pos)
    if ('meuble' in i && i.meuble.flanc) plan = new THREE.Plane().setFromNormalAndCoplanarPoint(faceDe(i) === 'arriere' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0), this.pointTouche(id) ?? pos)
    else if (vertical || Math.abs(this.vue.lanceur.ray.direction.y) < 0.12) {
      const n = this.vue.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize()
      plan = new THREE.Plane().setFromNormalAndCoplanarPoint(n, pos)
    } else {
      const t = this.vue.lanceur.intersectObject((this.groupes.get(id) ?? this.gens.get(id)!).groupe, true)[0]
      plan = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(t?.point.y ?? pos.y))
    }
    const p = this.vue.lanceur.ray.intersectPlane(plan, new THREE.Vector3())
    if (p) this.glisse = { id, plan, ecart: pos.sub(p), pos: i.pos, vertical, bouge: false }
  }

  private mouvement = (e: PointerEvent) => {
    if (this.poignees.bouger(e)) return
    const g = this.glisse
    if (!g || !this.projet) return
    if (!g.bouge && this.clic && Math.hypot(e.clientX - this.clic.x, e.clientY - this.clic.y) < 4) return
    if (!g.bouge) { g.bouge = true; if (this.selection !== g.id) this.rappels.selection(g.id) }
    const p = this.vue.rayon(e).ray.intersectPlane(g.plan, new THREE.Vector3())
    if (!p) return
    p.add(g.ecart)
    const q = this.projet.personnages?.find((x) => x.id === g.id)
    if (q) { this.glisserPersonnage(q, g, p); return }
    const i = this.projet.instances.find((x) => x.id === g.id)
    if (!i) return
    if (i.meuble.flanc) g.pos = this.glisserFlanc(i, p, e.altKey)
    else if (i.meuble.toit) {
      // Le long du toit ; il se recentre tout seul près du milieu.
      const pas = (x: number) => (e.altKey ? Math.round(x) : Math.round(x / 10) * 10)
      g.pos = Math.abs(g.plan.normal.y) > 0.9 ? [!e.altKey && Math.abs(p.x) < AIMANT ? 0 : pas(p.x), i.pos[1], pas(p.z)] : i.pos
    }
    else if (g.vertical) {
      let y = Math.max(0, p.y)
      if (!e.altKey) {
        const b = boiteInstance(i), h = i.meuble.taille[1], plafond = this.projet.vehicule.chargement.hauteur
        const cibles = [0, plafond - h, ...this.projet.instances.filter((x) => x.id !== i.id).map(boiteInstance).filter((w) => croise(b, w, 1)).flatMap((w) => [w.max[1], w.min[1] - h])]
        for (const c of cibles) if (c >= 0 && Math.abs(c - y) < AIMANT) y = c
      }
      g.pos = [i.pos[0], Math.round(y), i.pos[2]]
    } else {
      // En vue de côté, le plan de glissement est vertical : le meuble garde sa hauteur.
      g.pos = aimanter(i, [Math.abs(g.plan.normal.x) > 0.9 ? i.pos[0] : p.x, i.pos[1], Math.abs(g.plan.normal.z) > 0.9 ? i.pos[2] : p.z], this.projet, e.altKey)
    }
    const provisoire = this.ranger({ ...i, pos: g.pos })
    this.dessiner(provisoire)
    if (dehors(i.meuble)) this.exterieur?.percer(this.projet.instances)
    this.habiller(provisoire)
  }

  private ranger = (i: Instance) => (dehors(i.meuble) ? rangerDehors(this.provisoires(i), this.projet!.vehicule).find((x) => x.id === i.id)! : i)
  private pointTouche = (id: string) => this.vue.lanceur.intersectObject(this.groupes.get(id)!.groupe, true)[0]?.point
  /** Une fenêtre ou un store glisse dans le plan de sa paroi, et s'aligne sur les autres. */
  private glisserFlanc(i: Instance, p: THREE.Vector3, libre: boolean): V3 {
    const f = faceDe(i), k = f === 'arriere' ? 0 : 2, [L, H] = i.meuble.taille, r: V3 = [i.pos[0], p.y, i.pos[2]]
    r[k] = p.getComponent(k)
    if (libre) return r.map(Math.round) as V3
    const coller = (x: number, demi: number, cibles: { centre: number; demi: number }[]) => {
      let mieux = AIMANT / 2, val = Math.round(x / 10) * 10
      for (const c of cibles) for (const t of [c.centre, c.centre + c.demi - demi, c.centre - c.demi + demi]) if (Math.abs(t - x) < mieux) { mieux = Math.abs(t - x); val = t }
      return val
    }
    const autres = this.projet!.instances.filter((x) => x.id !== i.id && x.meuble.flanc && x.meuble.modele === i.meuble.modele)
    r[1] = coller(r[1] + H / 2, H / 2, autres.map((x) => ({ centre: x.pos[1] + x.meuble.taille[1] / 2, demi: x.meuble.taille[1] / 2 }))) - H / 2
    r[k] = coller(r[k], L / 2, autres.filter((x) => faceDe(x) === 'arriere' === (f === 'arriere')).map((x) => ({ centre: x.pos[k], demi: x.meuble.taille[0] / 2 })))
    return r
  }

  /** Un personnage suit la souris et se pose sur ce qu'il trouve dessous : plancher, siège ou matelas. */
  private glisserPersonnage(q: Personnage, g: { plan: THREE.Plane; pos: V3 }, p: THREE.Vector3) {
    const c = this.projet!.vehicule.chargement, borne = (v: number, l: number) => Math.max(-l / 2, Math.min(l / 2, v))
    const x = Math.round(Math.abs(g.plan.normal.x) > 0.9 ? q.pos[0] : borne(p.x, c.largeur)), z = Math.round(Math.abs(g.plan.normal.z) > 0.9 ? q.pos[2] : borne(p.z, c.longueur))
    g.pos = [x, Math.round(hauteurPose(q, this.decor!, x, z)), z]
    const provisoire = { ...q, pos: g.pos }
    this.dessinerPersonnage(provisoire)
    liberer(this.lignes)
    this.lignes.clear()
    this.habillerPersonnage(provisoire)
  }

  private relache = (e: PointerEvent) => {
    if (this.poignees.lacher(e)) return
    const g = this.glisse
    this.glisse = null
    this.vue.orbite.enabled = true
    if (g?.bouge) (this.gens.has(g.id) ? this.rappels.deplacerPersonnage : this.rappels.deplacer)(g.id, g.pos)
    else if (this.clic && Math.hypot(e.clientX - this.clic.x, e.clientY - this.clic.y) < 4) {
      const { id, piece } = this.clic
      const o = id === this.selection && piece ? this.groupes.get(id!)?.meuble.ouvertures?.find((x) => x.etapes.some((s) => s.pieces.includes(piece))) : undefined
      clearTimeout(this.bascule)
      // Un double-clic ouvre l'atelier : on attend de savoir si un second clic arrive.
      if (id && o) this.bascule = setTimeout(() => this.rappels.basculer(id, o.id), 250)
      else this.rappels.selection(id)
    }
    this.clic = null
  }

  private etirer(axe: Axe, signe: 1 | -1, delta: number, fin: boolean) {
    const i = this.projet?.instances.find((x) => x.id === this.selection)
    if (!i) return
    const taille: V3 = [...i.meuble.taille]
    taille[axe] = Math.max(20, Math.round((taille[axe] + delta) / 5) * 5)
    const meuble = this.rappels.redimensionner(i.meuble, taille)
    const ecart = meuble.taille[axe] - i.meuble.taille[axe]
    // La face opposée reste en place.
    const pos: V3 = [...i.pos]
    const a = (i.rotY * Math.PI) / 180
    if (axe === 0) { pos[0] += (signe * ecart * Math.cos(a)) / 2; pos[2] -= (signe * ecart * Math.sin(a)) / 2 }
    if (axe === 2) { pos[0] += (signe * ecart * Math.sin(a)) / 2; pos[2] += (signe * ecart * Math.cos(a)) / 2 }
    if (axe === 1 && signe < 0) pos[1] = Math.max(0, pos[1] - ecart)
    const net = pos.map((x) => Math.round(x * 10) / 10) as V3
    if (fin) { this.rappels.appliquerTaille(i.id, meuble, net); return }
    const provisoire = this.ranger({ ...i, meuble, pos: net })
    this.dessiner(provisoire)
    if (dehors(meuble)) this.exterieur?.percer(this.projet!.instances)
    this.habiller(provisoire)
  }

  /** Point du plancher sous le pointeur, pour déposer un meuble depuis la bibliothèque. */
  pointAuSol(e: DragEvent): [number, number] | null {
    const p = this.vue.rayon(e).ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3())
    return p ? [p.x, p.z] : null
  }

  detruire() { clearTimeout(this.bascule); cancelAnimationFrame(this.animation); this.portes?.arreter(); this.vue.detruire() }
}
