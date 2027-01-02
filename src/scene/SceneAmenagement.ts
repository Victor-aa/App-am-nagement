import * as THREE from 'three'
import { instanceReelle } from '../modele/adaptation'
import { espacesAir, zoneAir } from '../modele/aeration'
import { AIMANT, boiteInstance, coller, collerAngle, collerHauteur, collerTaille, croise, placeApres, proportions, voisinsDe, type Boite, type Repere } from '../modele/aimants'
import { boitesPassages, hauteurToit, largeurA, largeurPour, matriceInstance, niveaux, pencheA, reculA } from '../modele/controles'
import { portesDe } from '../modele/passages'
import { angleDe, cotesDe, decoupeDe, dehors, faceDe, rangerDehors, type CoteVan } from '../modele/exterieur'
import { decorDe, hauteurAssise, hauteurPose, reposer, verifier, type Decor } from '../modele/personnage'
import { cadrer, boites } from '../modele/photos'
import { zonesVues, type ZoneVue } from '../modele/bloc'
import { suivreMatelas } from '../modele/matelas'
import type { Axe, FaceBloc, Instance, Materiau, Meuble, Personnage, Projet, V3, Vehicule } from '../modele/types'
import { cote, cotesBoite, mm } from './cotes'
import { contenanceMeuble } from '../modele/contenance'
import { decalage, type Etat } from '../modele/ouvertures'
import { deposer, suivre, tiroirSous } from '../modele/tiroirs'
import { ombreContact } from './eclairage'
import { groupeMeuble, ouvrirGroupe, placerGroupe } from './pieces3d'
import { Exterieur } from './dehors3d'
import { Metre } from './Metre'
import { groupePersonnage } from './personnage3d'
import { secondDoigt, tremblement } from './doigt'
import { Poignees, type Prise } from './Poignees'
import { Portes, type Porte } from './portes3d'
import { Carrosserie, modeleVehicule, paroisGenantes, type ModeCarrosserie, type Paroi } from './vehicule3d'
import { liberer, Vue3D, type NomVue } from './Vue3D'

/** Déplacer montre les flèches et l'arc ; taille montre les poignées des faces et des coins. */
export type Geste = 'deplacer' | 'taille'

interface Cadre { x0: number; y0: number; x1: number; y1: number }

export interface Rappels {
  selection: (id: string | null) => void
  /** Clic sur une façade d'un bloc, ou à côté. */
  zone: (z: { instance: string; face: FaceBloc; id: string } | null) => void
  deplacer: (id: string, pos: V3) => void
  deplacerPersonnage: (id: string, pos: V3) => void
  /** Un personnage n'a pas pu être dessiné. */
  absent: () => void
  tourner: (id: string, rotY: number, pos: V3) => void
  /** Renvoie le meuble à la nouvelle taille, et la limite atteinte s'il y en a une (l'aperçu et le résultat passent par la même fonction). */
  redimensionner: (m: Meuble, taille: V3) => { meuble: Meuble; butee: string | null }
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
  selection() {}, zone() {}, deplacer() {}, deplacerPersonnage() {}, absent() {}, tourner() {}, redimensionner: (meuble) => ({ meuble, butee: null }), appliquerTaille() {}, ouvrir() {}, parois() {}, portes() {}, basculerPorte() {}, basculer() {},
}

/** Place laissée au montant arrière et aux feux sur un flanc, en mm. */
const MONTANT = 90

export class SceneAmenagement {
  readonly vue: Vue3D
  readonly metre: Metre
  private rappels: Rappels
  private projet: Projet | null = null
  private selection: string | null = null
  private groupes = new Map<string, { meuble: Meuble; materiaux: Materiau[]; groupe: THREE.Group; ouvert: Etat }>()
  private gens = new Map<string, { cle: string; groupe: THREE.Group }>()
  private decor: Decor | null = null
  /** Appelé quand un personnage vient d'être dessiné : son modèle se charge à part. */
  surPersonnage: (() => void) | null = null
  /** Portes du van, connues quand son modèle est chargé. Sert aux scènes en lecture seule. */
  surPortes: ((presentes: Porte[]) => void) | null = null
  private animation = 0
  private bascule: ReturnType<typeof setTimeout> | undefined
  private carrosserie: Carrosserie | null = null
  private volume = new THREE.Group()
  private lignes = new THREE.Group()
  private contour = new THREE.Box3Helper(new THREE.Box3(), new THREE.Color('#c0562a'))
  private poignees: Poignees
  /** Faces du meuble tenu qui viennent de se coller à quelque chose. */
  private colles = new THREE.Group()
  private geste: Geste = 'deplacer'
  private glisse: { id: string; plan: THREE.Plane; ecart: THREE.Vector3; depart: V3; pos: V3; bouge: boolean; face?: CoteVan } | null = null
  private clic: { x: number; y: number; id: string | null; piece?: string; zone?: ZoneVue | null } | null = null
  /** Façade de bloc choisie, et celle que la souris survole. */
  private zone: { instance: string; face: FaceBloc; id: string } | null = null
  private survol = new THREE.Group()
  private cleSurvol = ''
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
    this.metre = new Metre(this.vue, {
      objets: () => [...this.groupes.values(), ...this.gens.values()].filter((g) => g.groupe.visible).map((g) => ({ groupe: g.groupe, dehors: 'meuble' in g && dehors(g.meuble), personnage: !('meuble' in g) })),
      tole: () => (this.mode === 'pleine' && !this.interieur && this.carrosserie ? this.carrosserie.distance(this.vue.lanceur) : Infinity),
    })
    this.vue.scene.add(this.volume, this.lignes, this.contour, this.colles, this.survol)
    Object.assign(this.contour.material as THREE.LineBasicMaterial, { depthTest: false, transparent: true })
    this.contour.visible = false

    this.vue.avantRendu.push(() => {
      const c = this.projet?.vehicule.chargement
      if (c) this.majParois(new THREE.Vector3(0, c.hauteur / 2, 0))
    })
    this.poignees.surPrise = this.tirer
    const el = this.vue.rendu.domElement
    el.addEventListener('wheel', (e) => { if (this.interieur) { e.preventDefault(); this.marcher(-Math.sign(e.deltaY) * 90, 0) } }, { passive: false })
    if (!rappels) return
    el.addEventListener('pointerdown', this.appui, { capture: true })
    el.addEventListener('pointermove', this.mouvement)
    el.addEventListener('pointerup', this.relache)
    el.addEventListener('pointercancel', this.renoncer)
    addEventListener('keydown', this.touche, true)
    el.addEventListener('dblclick', (e) => {
      if (this.metre.actif) return
      clearTimeout(this.bascule)
      const id = this.instanceSous(e)
      const devant = this.vue.lanceur.intersectObjects(this.prises, true)[0]?.distance ?? Infinity
      const porte = this.mode === 'masquee' ? null : this.portes?.sous(this.vue.lanceur)
      if (porte && porte.distance < devant) this.rappels.basculerPorte(porte.porte)
      // Un bloc se modèle sur place.
      else if (id && this.groupes.has(id) && !this.estBloc(id)) this.rappels.ouvrir(id)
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
    const cle = (this.cleVehicule = v.id + JSON.stringify([v.chargement, v.ajustement, v.dimensions, v.passagesRoue, v.maquette, v.habille, v.banquette]))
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
    this.surPortes?.(this.portes.presentes)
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
    const profil = niveaux(v).map((y) => ({ hauteur: y, largeur: largeurA(v, y) })), bout = (y: number) => reculA(v, y) - lz
    const g: THREE.Vector3[] = []
    const tete = (y: number) => lz - pencheA(v, y)
    for (const z of [bout, tete]) {
      const tour = [...profil.map((p) => new THREE.Vector3(p.largeur / 2, p.hauteur, z(p.hauteur))), ...[...profil].reverse().map((p) => new THREE.Vector3(-p.largeur / 2, p.hauteur, z(p.hauteur)))]
      tour.forEach((p, i) => g.push(p, tour[(i + 1) % tour.length]))
    }
    const haut = profil[profil.length - 1]
    for (const s of [-1, 1]) g.push(new THREE.Vector3((s * haut.largeur) / 2, haut.hauteur, bout(haut.hauteur)), new THREE.Vector3((s * haut.largeur) / 2, haut.hauteur, tete(haut.hauteur)))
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
    if (choisi) (p as Set<Paroi>).delete(this.glisse?.face ?? faceDe(choisi))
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
    this.metre.changerVue()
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

  synchroniser(projet: Projet, selection: string | null, zone: SceneAmenagement['zone'] = null) {
    const avant = this.projet
    this.projet = projet
    if (avant?.instances !== projet.instances || avant.vehicule !== projet.vehicule || avant.personnages !== projet.personnages) this.metre.changer(projet.vehicule)
    this.zone = zone
    this.survoler(null)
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
    this.montrerColles({ min: [0, 0, 0], max: [0, 0, 0] }, [])
    this.habillerSelection()
    this.animer()
  }

  /** Place un personnage ; son corps n'est refait que si ses mesures ou sa posture change. */
  private dessinerPersonnage(p: Personnage) {
    const assise = p.posture === 'assis' ? hauteurAssise(p, this.decor!) : 0
    const cle = [p.corps, p.taille, p.buste, p.posture, assise].join()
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
      groupePersonnage(p, p.posture, assise).then((corps) => {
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
    const b = new THREE.Box3().setFromPoints(v.points)
    this.poignees.montrer(this.interieur ? null : b.getSize(new THREE.Vector3()), new THREE.Matrix4().makeTranslation(b.min), { fleches: [0, 2], angle: true })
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
  private dessiner(i: Instance, liste = this.projet!.instances) {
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
    const vue = this.vueDe(i, liste)
    placerGroupe(g.groupe, vue)
    this.poserOmbre(g.groupe, meuble, vue.pos[1])
  }

  /** Un objet là où on le voit : rangé dans un tiroir, il avance avec lui. */
  private vueDe(i: Instance, liste = this.projet!.instances): Instance {
    const p = i.dans && liste.find((x) => x.id === i.dans!.meuble)
    if (!p) return i
    const d = decalage(instanceReelle(p, this.projet!.vehicule), i.dans!.ouverture, this.groupes.get(p.id)?.ouvert ?? p.ouvert)
    return { ...i, pos: i.pos.map((x, a) => x + d[a]) as V3 }
  }

  /** Les équipements du projet, dont un en cours de déplacement. */
  private provisoires = (i: Instance) => this.projet!.instances.map((x) => (x.id === i.id ? i : x))
  /** Où un meuble est dessiné : ce qui est dehors suit la tôle. */
  private matriceVue(i: Instance) {
    const g = dehors(i.meuble) ? this.groupes.get(i.id) : undefined
    return g ? g.groupe.matrix.clone() : matriceInstance(this.vueDe(i))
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
          const max = this.epuree ? 1 : dt / (o.genre === 'lit' || o.genre === 'table' ? 2200 : 550)
          g.ouvert[o.id] = Math.abs(cible - v) <= max ? cible : v + Math.sign(cible - v) * max
          bouge = true
          if (g.ouvert[o.id] !== cible) encore = true
        }
        if (!bouge) continue
        ouvrirGroupe(g.groupe, g.meuble, g.ouvert)
        for (const x of this.projet!.instances) if (x.dans?.meuble === i.id) {
          this.dessiner(x)
          if (x.id === this.selection) this.habiller(x)
        }
        this.vue.demander()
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
    this.contour.visible = !!i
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
    this.poignees.montrer(this.interieur ? null : t, m, this.prisesDe(i))
    if (this.avecCotes && !this.interieur) this.lignes.add(...cotesBoite(t, m, 70), ...(surLeVan || i.dans ? [] : this.ecarts(i)))
    if (!this.interieur) this.montrerAir(i, m)
    const z = this.zoneChoisie(i)
    if (z) this.lignes.add(this.plaque(i, z, 0.28))
    this.vue.demander()
  }

  /** Place à garder libre pour l'air devant les grilles : bleue si elle l'est, rouge si quelque chose la prend. */
  private montrerAir(i: Instance, m: THREE.Matrix4) {
    const air = espacesAir(this.projet!, i)
    if (!air) return
    for (const { grille, libre } of air.espaces) {
      const { min, max } = zoneAir(grille, air.aeration.conseil), couleur = libre < air.aeration.mini ? '#c8372d' : libre < air.aeration.conseil ? '#d98a1f' : '#2f8fc4'
      const g = new THREE.BoxGeometry(...(max.map((x, k) => x - min[k]) as V3))
      g.translate(...(max.map((x, k) => (x + min[k]) / 2) as V3))
      g.applyMatrix4(m)
      const boite = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: couleur, transparent: true, opacity: 0.2, depthTest: false, depthWrite: false }))
      const bords = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: couleur, transparent: true, depthTest: false }))
      boite.renderOrder = 11
      bords.renderOrder = 12
      this.lignes.add(boite, bords)
    }
  }

  private estBloc = (id: string | null) => this.projet?.instances.find((x) => x.id === id)?.meuble.modele === 'bloc'
  private zoneChoisie(i: Instance | null | undefined) {
    return i && this.zone?.instance === i.id && i.meuble.modele === 'bloc' ? zonesVues(i.meuble, this.projet!.materiaux).find((z) => z.face === this.zone!.face && z.id === this.zone!.id) : undefined
  }
  /** Partie de façade éclairée, un peu devant le bois. */
  private plaque(i: Instance, z: ZoneVue, force: number) {
    const m = matriceInstance(i), p = z.coins.map((c) => new THREE.Vector3(...c).applyMatrix4(m)), [a, b, c, d] = p
    const n = b.clone().sub(a).cross(d.clone().sub(a)).normalize().multiplyScalar(2)
    for (const q of p) q.add(n)
    const plaque = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([a, b, c, a, c, d]), new THREE.MeshBasicMaterial({ color: '#c0562a', transparent: true, opacity: force, depthTest: false, depthWrite: false, side: THREE.DoubleSide }))
    const bord = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(p), new THREE.LineBasicMaterial({ color: '#c0562a', transparent: true, depthTest: false }))
    plaque.renderOrder = 11
    bord.renderOrder = 12
    return new THREE.Group().add(plaque, bord)
  }
  /** Éclaire doucement la façade de bloc sous la souris : elle se clique. */
  private survoler(x: { i: Instance; z: ZoneVue } | null) {
    const cle = x ? `${x.i.id}|${x.z.face}|${x.z.id}` : ''
    if (cle === this.cleSurvol) return
    this.cleSurvol = cle
    liberer(this.survol)
    this.survol.clear()
    if (x && !(this.zone?.instance === x.i.id && this.zone.face === x.z.face && this.zone.id === x.z.id)) this.survol.add(this.plaque(x.i, x.z, 0.13))
    this.vue.rendu.domElement.style.cursor = x ? 'pointer' : ''
    this.vue.demander()
  }
  /** Partie de façade visée : celle du tiroir ouvert ou de la porte ouverte touchée, sinon la première que traverse le regard, même entre deux lattes. */
  private zoneVisee(id: string, piece?: string): ZoneVue | null {
    const i = this.projet?.instances.find((x) => x.id === id)
    if (!i || i.meuble.modele !== 'bloc') return null
    const vues = zonesVues(i.meuble, this.projet!.materiaux), p = i.meuble.pieces.find((x) => x.id === piece)?.zone
    const touchee = vues.find((z) => `${z.face}/${z.id}` === p) ?? null
    if (touchee && i.meuble.ouvertures?.some((o) => (i.ouvert?.[o.id] ?? 0) > 0 && o.etapes.some((e) => e.pieces.includes(piece!)))) return touchee
    const rayon = this.vue.lanceur.ray.clone().applyMatrix4(matriceInstance(i).invert()), t = new THREE.Vector3()
    let mieux: ZoneVue | null = null, loin = Infinity
    for (const z of vues) {
      const [a, b, c, d] = z.coins.map((q) => new THREE.Vector3(...q))
      const h = rayon.intersectTriangle(a, b, c, true, t) ?? rayon.intersectTriangle(a, c, d, true, t), l = h ? h.distanceTo(rayon.origin) : Infinity
      if (l < loin) { loin = l; mieux = z }
    }
    return mieux ?? touchee
  }
  /** Place à l'écran de la façade choisie et de son bloc, en pixels ; null si elle est hors champ. */
  zoneEcran(): { zone: Cadre; bloc: Cadre } | null {
    const i = this.projet?.instances.find((x) => x.id === this.selection), z = this.zoneChoisie(i)
    if (!i || !z || this.interieur || this.glisse?.bouge || this.poignees.active) return null
    const m = matriceInstance(i), { clientWidth: L, clientHeight: H } = this.vue.rendu.domElement
    const cadre = (l: V3[]): Cadre | null => {
      const p = l.map((c) => new THREE.Vector3(...c).applyMatrix4(m).project(this.vue.camera))
      if (p.some((q) => q.z > 1)) return null
      const x = p.map((q) => ((q.x + 1) / 2) * L), y = p.map((q) => ((1 - q.y) / 2) * H)
      return { x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y) }
    }
    const [l, h, p] = i.meuble.taille, zone = cadre(z.coins), bloc = cadre([0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k & 1 ? l : 0, k & 2 ? h : 0, k & 4 ? p : 0]))
    return !zone || !bloc || zone.x1 < 0 || zone.y1 < 0 || zone.x0 > L || zone.y0 > H ? null : { zone, bloc }
  }

  definirGeste(g: Geste) { this.geste = g; this.habillerSelection() }

  /** Poignées utiles : ce qui est posé sur la carrosserie ne quitte pas sa paroi. */
  private prisesDe(i: Instance) {
    const surLeVan = dehors(i.meuble)
    if (this.geste === 'taille') {
      const faces = ([0, 1, 2] as Axe[]).flatMap((axe) => [{ axe, signe: 1 as const }, { axe, signe: -1 as const }])
      // Un meuble posé au plancher ne s'agrandit pas vers le bas.
      return { faces: faces.filter((f) => f.axe !== 1 || f.signe > 0 || i.pos[1] > 0), coins: surLeVan ? [] : ([[1, 1], [1, -1], [-1, 1], [-1, -1]] as [1 | -1, 1 | -1][]) }
    }
    const fleches: Axe[] = !surLeVan ? [0, 1, 2] : i.meuble.toit ? [0, 2] : faceDe(i) === 'arriere' ? [0, 1] : [1, 2]
    return { fleches, angle: !surLeVan }
  }

  /** Espace libre jusqu'au premier obstacle dans chaque direction. */
  private ecarts(i: Instance): THREE.Object3D[] {
    const v = this.projet!.vehicule, b = boiteInstance(i), voisins = voisinsDe(i, this.projet!)
    const res: THREE.Object3D[] = []
    const y = b.min[1] + 12
    for (const a of [0, 2] as Axe[]) for (const s of [-1, 1]) {
      const depart = s > 0 ? b.max[a] : b.min[a]
      let arrivee = (s * (a === 0 ? largeurPour(i, i.pos[1], v) : v.chargement.longueur)) / 2
      if (a === 2) arrivee += s < 0 ? reculA(v, b.max[1]) : -pencheA(v, b.max[1])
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

  private cibleSous(e: MouseEvent): { id: string | null; piece?: string; point?: THREE.Vector3 } {
    const t = this.vue.rayon(e).intersectObjects(this.prises.filter((g) => g.visible), true).find((x) => (x.object as THREE.Mesh).isMesh)
    // Un meuble caché derrière la carrosserie ne se laisse pas attraper.
    if (t && this.mode === 'pleine' && this.carrosserie && this.carrosserie.distance(this.vue.lanceur) < t.distance - 5) return { id: null }
    for (let o: THREE.Object3D | null = t?.object ?? null; o; o = o.parent) if (o.userData.instance) return { id: o.userData.instance, piece: t!.object.userData.piece, point: t!.point }
    return { id: null }
  }

  private appui = (e: PointerEvent) => {
    if (e.button !== 0 || !this.projet) return
    const el = this.vue.rendu.domElement
    this.survoler(null)
    if (secondDoigt(e)) { this.renoncer(); this.clic = null; return }
    if (this.metre.actif) { this.clic = { x: e.clientX, y: e.clientY, id: null }; return }
    if (this.poignees.saisir(e)) {
      el.setPointerCapture(e.pointerId)
      const { id, piece } = this.cibleSous(e)
      this.clic = id && id === this.selection && this.estBloc(id) ? { x: e.clientX, y: e.clientY, id, piece, zone: this.zoneVisee(id, piece) } : null
      return
    }
    const { id, piece } = this.cibleSous(e)
    this.clic = { x: e.clientX, y: e.clientY, id, piece, zone: id ? this.zoneVisee(id, piece) : null }
    // À l'intérieur, glisser sert à tourner la tête.
    if (!id || this.interieur) return
    // Au doigt, seul le meuble déjà choisi se déplace : sinon on le bousculerait en tournant autour du van.
    if (e.pointerType === 'touch' && id !== this.selection) return
    const i = this.projet.instances.find((x) => x.id === id) ?? this.projet.personnages!.find((x) => x.id === id)!
    this.vue.tenir(e)
    el.setPointerCapture(e.pointerId)
    let plan: THREE.Plane
    const depart = 'meuble' in i ? this.vueDe(i).pos : i.pos, pos = new THREE.Vector3(...depart)
    if ('meuble' in i && i.meuble.flanc) plan = new THREE.Plane().setFromNormalAndCoplanarPoint(faceDe(i) === 'arriere' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0), this.pointTouche(id) ?? pos)
    else if (Math.abs(this.vue.lanceur.ray.direction.y) < 0.12) {
      const n = this.vue.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize()
      plan = new THREE.Plane().setFromNormalAndCoplanarPoint(n, pos)
    } else {
      const t = this.vue.lanceur.intersectObject((this.groupes.get(id) ?? this.gens.get(id)!).groupe, true)[0]
      plan = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(t?.point.y ?? pos.y))
    }
    const p = this.vue.lanceur.ray.intersectPlane(plan, new THREE.Vector3())
    if (p) this.glisse = { id, plan, ecart: pos.sub(p), depart, pos: depart, bouge: false }
  }

  private mouvement = (e: PointerEvent) => {
    if (this.metre.actif) { if (!e.buttons) this.metre.survoler(e); return }
    if (this.poignees.bouger(e)) return
    const g = this.glisse
    if (!g && !e.buttons && this.projet?.instances.some((i) => i.meuble.modele === 'bloc')) {
      const { id, piece } = this.interieur ? { id: null, piece: undefined } : this.cibleSous(e), z = id ? this.zoneVisee(id, piece) : null
      this.survoler(z ? { i: this.projet.instances.find((i) => i.id === id)!, z } : null)
    }
    if (!g || !this.projet) return
    if (!g.bouge && this.clic && Math.hypot(e.clientX - this.clic.x, e.clientY - this.clic.y) < tremblement(e)) return
    if (!g.bouge) { g.bouge = true; if (this.selection !== g.id) this.rappels.selection(g.id) }
    const flanc = !e.shiftKey && this.projet.instances.find((x) => x.id === g.id && x.meuble.flanc)
    if (flanc) this.changerFace(flanc, g, e)
    const p = this.vue.rayon(e).ray.intersectPlane(g.plan, new THREE.Vector3())
    if (!p) return
    p.add(g.ecart)
    // Maj : le meuble reste sur l'axe où il est parti.
    // En vue de côté, il monte et descend aussi ; en 3D, seule sa flèche change sa hauteur.
    let axes = ([0, 1, 2] as Axe[]).filter((a) => Math.abs(g.plan.normal.getComponent(a)) < 0.9 && (a !== 1 || this.vue.camera === this.vue.ortho || this.enFlanc(g.id)))
    if (e.shiftKey) {
      const d = (a: Axe) => Math.abs(p.getComponent(a) - g.depart[a])
      axes = [axes.reduce((a, b) => (d(b) > d(a) ? b : a))]
      p.fromArray(g.depart.map((x, a) => (a === axes[0] ? p.getComponent(a) : x)))
    }
    const q = this.projet.personnages?.find((x) => x.id === g.id)
    if (q) { this.glisserPersonnage(q, g, p); return }
    const i = this.projet.instances.find((x) => x.id === g.id)
    if (i) g.pos = this.mener(g.face ? { ...i, rotY: angleDe(g.face), pos: g.depart } : i, p.toArray() as V3, axes, e.altKey)
  }

  /** Paroi du van sous le pointeur, et le point visé. `garder` : paroi qu'on ne quitte qu'en sortant de son contour. */
  private faceSous(e: MouseEvent, faces: CoteVan[], garder?: CoteVan): { face: CoteVan; point: THREE.Vector3 } | null {
    const v = this.projet!.vehicule, { dimensions: d, chargement: c } = v, haut = hauteurToit(v), { ray } = this.vue.rayon(e)
    const l = faces.filter((f) => f === garder || !this.choix?.has(f)).flatMap((face) => {
      const n = face === 'arriere' ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(face === 'gauche' ? 1 : -1, 0, 0)
      const loin = face === 'arriere' ? d.longueur / 2 + c.position.z : d.largeur / 2 + (face === 'gauche' ? -1 : 1) * c.position.x
      const point = ray.intersectPlane(new THREE.Plane(n, -loin), new THREE.Vector3())
      if (!point || point.y < 0 || point.y > haut || (face === 'arriere' ? Math.abs(point.x) > d.largeur / 2 : point.z < -d.longueur / 2 - c.position.z || point.z > c.longueur / 2)) return []
      // Le dos d'une paroi ne se voit que si une autre a été retirée.
      if (face !== garder && ray.direction.dot(n) > 0 && !this.retireesVues.size) return []
      return [{ face, point, retiree: this.retireesVues.has(face), distance: point.distanceTo(ray.origin) }]
    })
    l.sort((a, b) => a.distance - b.distance)
    // La première paroi en place arrête le regard ; à travers une paroi retirée, on vise celle qui se voit derrière.
    return l.find((x) => x.face === garder) ?? l.find((x) => !x.retiree) ?? l[0] ?? null
  }

  /** Une fenêtre tirée hors de sa paroi passe sur celle que vise la souris. */
  private changerFace(i: Instance, g: NonNullable<SceneAmenagement['glisse']>, e: PointerEvent) {
    const avant = g.face ?? (faceDe(i) as CoteVan), s = this.faceSous(e, cotesDe(i.meuble), avant)
    if (!s || s.face === avant) return
    g.face = s.face
    const x = this.ranger({ ...i, rotY: angleDe(s.face), pos: [s.point.x, s.point.y - i.meuble.taille[1] / 2, s.point.z] })
    g.depart = g.pos = x.pos
    g.plan = new THREE.Plane().setFromNormalAndCoplanarPoint(s.face === 'arriere' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0), s.point)
    g.ecart = new THREE.Vector3(0, -i.meuble.taille[1] / 2, 0)
    this.retirees = '?'
  }
  private enFlanc(id: string) { return !!this.projet?.instances.find((x) => x.id === id)?.meuble.flanc }

  /** Distance d'accrochage : dix pixels, pour rester précis de près et facile de loin. */
  private seuil(i: Instance) { return Math.max(4, Math.min(AIMANT, this.vue.mmParPixel(new THREE.Vector3(...i.pos)) * 10)) }

  /** Montre le meuble mené à `p` le long des axes donnés, collé à ce qui est proche. Renvoie sa place. */
  private mener(i: Instance, p: V3, axes: Axe[], libre: boolean): V3 {
    let pos: V3 = [...this.vueDe(i).pos], reperes: Repere[] = []
    if (i.meuble.flanc) {
      const r = this.glisserFlanc(i, new THREE.Vector3(...p), libre)
      for (const a of axes) pos[a] = r[a]
    } else if (i.meuble.toit) {
      // Le long du toit ; il se recentre tout seul près du milieu.
      const pas = (x: number) => (libre ? Math.round(x) : Math.round(x / 10) * 10)
      if (axes.includes(0)) pos[0] = !libre && Math.abs(p[0]) < AIMANT ? 0 : pas(p[0])
      if (axes.includes(2)) pos[2] = pas(p[2])
    } else {
      for (const a of axes) pos[a] = p[a]
      if (!axes.includes(1) && tiroirSous(this.projet!, i, pos)) pos = pos.map((x, a) => (axes.includes(a as Axe) && !libre ? Math.round(x / 10) * 10 : x)) as V3
      else if (libre) { pos = pos.map((x, a) => (axes.includes(a as Axe) ? Math.round(x) : x)) as V3; pos[1] = Math.max(0, pos[1]) }
      else {
        const seuil = this.seuil(i)
        // La hauteur d'abord : la largeur du van en dépend.
        if (axes.includes(1)) { const h = collerHauteur({ ...i, pos: [pos[0], i.pos[1], pos[2]] }, pos[1], this.projet!, { seuil, pas: 10 }); pos[1] = h.y; reperes = h.reperes }
        const c = coller(i, pos, this.projet!, { seuil, pas: 10, axes: axes.filter((a) => a !== 1) })
        pos = c.pos
        reperes = [...reperes, ...c.reperes]
      }
    }
    this.apercu({ ...i, ...(dehors(i.meuble) ? { pos } : deposer(this.projet!, i, pos).place) }, reperes)
    return pos
  }

  /** Dessine un meuble pendant un geste, avec les faces qui se collent. */
  private apercu(x: Instance, reperes: Repere[] = []) {
    const i = this.ranger(x)
    this.dessiner(i)
    // Ce que portent ses tiroirs vient avec lui.
    if (this.projet!.instances.some((y) => y.dans?.meuble === i.id)) {
      const l = suivre(this.projet!, { ...this.projet!, instances: this.provisoires(i) }, () => {})
      for (const y of l) if (this.projet!.instances.find((z) => z.id === y.id)?.dans?.meuble === i.id) this.dessiner(y, l)
    }
    // Le matelas suit son bloc pendant le geste.
    const autour = this.projet!.instances.map((y) => (y.id === i.id ? i : y))
    if (!i.sur) suivreMatelas(autour, this.projet!.vehicule, this.projet!.materiaux).forEach((y, k) => { if (y.id !== i.id && (y !== autour[k] || y.sur)) this.dessiner(y) })
    if (dehors(i.meuble)) this.exterieur?.percer(this.projet!.instances)
    this.habiller(i)
    this.montrerColles(boiteInstance(this.vueDe(i)), reperes)
  }

  private montrerColles(b: Boite, reperes: Repere[]) {
    liberer(this.colles)
    this.colles.clear()
    for (const { axe, place } of reperes) {
      const [u, v] = ([0, 1, 2] as Axe[]).filter((a) => a !== axe)
      const coin = (x: number, y: number) => { const p = new THREE.Vector3(); p.setComponent(axe, place); p.setComponent(u, x); p.setComponent(v, y); return p }
      const [a, c, d, f] = [coin(b.min[u], b.min[v]), coin(b.max[u], b.min[v]), coin(b.max[u], b.max[v]), coin(b.min[u], b.max[v])]
      const plaque = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([a, c, d, a, d, f]), new THREE.MeshBasicMaterial({ color: '#3f8a6c', transparent: true, opacity: 0.3, depthTest: false, depthWrite: false, side: THREE.DoubleSide }))
      const bord = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([a, c, d, f]), new THREE.LineBasicMaterial({ color: '#2c5f4c', transparent: true, depthTest: false }))
      plaque.renderOrder = 11
      bord.renderOrder = 12
      this.colles.add(plaque, bord)
    }
  }

  private ranger = (i: Instance) => (dehors(i.meuble) ? rangerDehors(this.provisoires(i), this.projet!.vehicule).find((x) => x.id === i.id)! : i)
  private pointTouche = (id: string) => this.vue.lanceur.intersectObject(this.groupes.get(id)!.groupe, true)[0]?.point
  /** Une fenêtre ou un store glisse dans le plan de sa paroi, et s'aligne sur les autres. */
  private glisserFlanc(i: Instance, p: THREE.Vector3, libre: boolean): V3 {
    const f = faceDe(i), k = f === 'arriere' ? 0 : 2, [L, H] = i.meuble.taille, r: V3 = [i.pos[0], p.y, i.pos[2]]
    // La découpe reste dans la zone de chargement, et le cadre devant le montant arrière et les feux (65 à 85 mm relevés sur les modèles).
    const trou = decoupeDe(i.meuble), v = this.projet!.vehicule, porteArriere = portesDe(v)?.arriere
    const bord = trou ? Math.max(0, ((f === 'arriere' ? porteArriere?.largeur ?? v.chargement.largeur : v.chargement.longueur) - trou.l) / 2) : Infinity
    const fond = trou && f !== 'arriere' ? Math.min(bord, L / 2 + MONTANT - v.chargement.longueur / 2) : -bord
    const borner = (x: number) => Math.max(fond, Math.min(bord, x))
    r[k] = borner(p.getComponent(k))
    if (libre) return r.map(Math.round) as V3
    const coller = (x: number, demi: number, cibles: { centre: number; demi: number }[]) => {
      let mieux = AIMANT / 2, val = Math.round(x / 10) * 10
      for (const c of cibles) for (const t of [c.centre, c.centre + c.demi - demi, c.centre - c.demi + demi]) if (Math.abs(t - x) < mieux) { mieux = Math.abs(t - x); val = t }
      return val
    }
    const autres = this.projet!.instances.filter((x) => x.id !== i.id && x.meuble.flanc && x.meuble.modele === i.meuble.modele)
    r[1] = coller(r[1] + H / 2, H / 2, autres.map((x) => ({ centre: x.pos[1] + x.meuble.taille[1] / 2, demi: x.meuble.taille[1] / 2 }))) - H / 2
    // À l'arrière, le milieu de chaque porte attire la fenêtre.
    const porte = f === 'arriere' && porteArriere
    const milieux = porte ? (porte.hayon ? [0] : [-porte.largeur / 4, porte.largeur / 4]).map((centre) => ({ centre, demi: L / 2 })) : []
    r[k] = coller(r[k], L / 2, [...milieux, ...autres.filter((x) => faceDe(x) === 'arriere' === (f === 'arriere')).map((x) => ({ centre: x.pos[k], demi: x.meuble.taille[0] / 2 }))])
    r[k] = borner(r[k])
    return r
  }

  /** Un personnage suit la souris et se pose sur ce qu'il trouve dessous : plancher, siège ou matelas. */
  private glisserPersonnage(q: Personnage, g: { plan: THREE.Plane; pos: V3 }, p: THREE.Vector3) {
    const c = this.projet!.vehicule.chargement, borne = (v: number, l: number) => Math.max(-l / 2, Math.min(l / 2, v))
    const x = Math.round(Math.abs(g.plan.normal.x) > 0.9 ? q.pos[0] : borne(p.x, c.largeur)), z = Math.round(Math.abs(g.plan.normal.z) > 0.9 ? q.pos[2] : borne(p.z, c.longueur))
    g.pos = [x, Math.round(hauteurPose(q, this.decor!, x, z)), z]
    this.montrerPersonnage({ ...q, pos: g.pos })
  }
  private montrerPersonnage(provisoire: Personnage) {
    this.dessinerPersonnage(provisoire)
    liberer(this.lignes)
    this.lignes.clear()
    this.habillerPersonnage(provisoire)
  }

  private touche = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !(this.glisse?.bouge || this.poignees.active)) return
    e.preventDefault()
    e.stopPropagation()
    this.renoncer()
  }
  /** Abandonne le geste en cours : tout revient où c'était. */
  private renoncer = () => {
    if (!this.glisse && !this.poignees.active) return
    this.poignees.abandonner()
    this.glisse = this.clic = null
    this.vue.lacher()
    if (this.projet) this.synchroniser(this.projet, this.selection, this.zone)
  }

  private relache = (e: PointerEvent) => {
    if (this.metre.actif) {
      if (this.clic && Math.hypot(e.clientX - this.clic.x, e.clientY - this.clic.y) < tremblement(e)) this.metre.cliquer(e)
      this.clic = null
      return
    }
    if (this.poignees.lacher(e)) return
    const g = this.glisse
    this.glisse = null
    this.vue.lacher()
    if (g?.bouge && g.face) { const rotY = angleDe(g.face); this.poser(() => this.rappels.tourner(g.id, rotY, g.pos)) }
    else if (g?.bouge) this.poser(() => (this.gens.has(g.id) ? this.rappels.deplacerPersonnage : this.rappels.deplacer)(g.id, g.pos))
    else if (this.clic && Math.hypot(e.clientX - this.clic.x, e.clientY - this.clic.y) < tremblement(e)) {
      const { id, piece, zone } = this.clic
      if (id && zone) {
        // Premier clic : on choisit la façade. Second clic au même endroit : elle s'ouvre ou se ferme.
        const deja = id === this.selection && this.zone?.instance === id && this.zone.face === zone.face && this.zone.id === zone.id
        const o = deja ? this.groupes.get(id)?.meuble.ouvertures?.find((x) => x.etapes.some((s) => s.pieces.includes(piece ?? ''))) ?? this.groupes.get(id)?.meuble.ouvertures?.find((x) => x.id === zone.id || x.id.startsWith(`${zone.id}-`)) : undefined
        if (o) this.rappels.basculer(id, o.id)
        else this.rappels.zone({ instance: id, face: zone.face, id: zone.id })
        this.clic = null
        return
      }
      const o = id === this.selection && piece ? this.groupes.get(id!)?.meuble.ouvertures?.find((x) => x.etapes.some((s) => s.pieces.includes(piece))) : undefined
      clearTimeout(this.bascule)
      // Un double-clic ouvre l'atelier : on attend de savoir si un second clic arrive.
      if (id && o) this.bascule = setTimeout(() => this.rappels.basculer(id, o.id), 250)
      else this.rappels.selection(id)
    }
    this.clic = null
  }

  /** Geste sur une poignée du meuble ou du personnage choisi. */
  private tirer = (p: Prise, valeur: number, fin: boolean, e: PointerEvent) => {
    const q = this.choisi
    if (q) { this.tirerPersonnage(q, p, valeur, fin, e.altKey); return }
    const i = this.projet?.instances.find((x) => x.id === this.selection)
    if (!i) return
    if (p.genre === 'fleche') {
      const depart = this.vueDe(i).pos, but: V3 = [...depart]
      but[p.axe] += valeur
      const pos = this.mener(i, but, [p.axe], e.altKey), d = pos[p.axe] - depart[p.axe]
      this.poignees.dire(`${d > 0 ? '+' : ''}${mm(d)} mm`)
      if (fin) this.poser(() => this.rappels.deplacer(i.id, pos))
    } else if (p.genre === 'angle') {
      const rotY = collerAngle(i.rotY + valeur, e.altKey), tourne = { ...i, rotY }
      const r = e.altKey || i.dans ? { pos: i.pos, reperes: [] } : coller(tourne, i.pos, this.projet!, { seuil: 1 })
      this.apercu({ ...tourne, pos: r.pos }, r.reperes)
      this.poignees.dire(`${rotY}°`)
      if (fin) this.poser(() => this.rappels.tourner(i.id, rotY, r.pos))
    } else {
      let taille: V3 = [...i.meuble.taille], reperes: Repere[] = []
      if (p.genre === 'coin') taille = proportions(i, p.sx, p.sz, valeur, this.projet!, e.altKey)
      else {
        const voulue = Math.max(20, taille[p.axe] + valeur), libre = e.altKey || dehors(i.meuble)
        const r = collerTaille(i, p.axe, p.signe, voulue, this.projet!, { seuil: this.seuil(i), pas: 5 })
        taille[p.axe] = libre ? Math.round(voulue / (e.altKey ? 1 : 5)) * (e.altKey ? 1 : 5) : r.taille
        if (!libre) reperes = r.reperes
      }
      const { meuble, butee } = this.rappels.redimensionner(i.meuble, taille)
      const pos = placeApres(i, meuble.taille, p.genre === 'coin' ? [p.sx, 1, p.sz] : ([0, 1, 2].map((a) => (a === p.axe ? p.signe : 0)) as V3))
      this.apercu({ ...i, meuble, pos }, butee ? [] : reperes)
      const l = contenanceMeuble(meuble), litres = l === null ? '' : ` · ${mm(l)} L`
      this.poignees.dire(butee ?? `${p.genre === 'coin' ? meuble.taille.map(mm).join(' × ') : mm(meuble.taille[p.axe])} mm${litres}`, !!butee)
      if (fin) this.poser(() => this.rappels.appliquerTaille(i.id, meuble, pos))
    }
  }

  private tirerPersonnage(q: Personnage, p: Prise, valeur: number, fin: boolean, libre: boolean) {
    if (p.genre === 'fleche') {
      const but = new THREE.Vector3(...q.pos), g = { plan: new THREE.Plane(new THREE.Vector3(0, 1, 0)), pos: q.pos }
      but.setComponent(p.axe, but.getComponent(p.axe) + valeur)
      this.glisserPersonnage(q, g, but)
      if (fin) this.poser(() => this.rappels.deplacerPersonnage(q.id, g.pos))
    } else if (p.genre === 'angle') {
      const rotY = collerAngle(q.rotY + valeur, libre)
      this.montrerPersonnage({ ...q, rotY })
      this.poignees.dire(`${rotY}°`)
      if (fin) this.poser(() => this.rappels.tourner(q.id, rotY, q.pos))
    }
  }

  /** Fin d'un geste : les repères s'effacent, puis le projet change. */
  private poser(appliquer: () => void) {
    this.poignees.dire(null)
    this.montrerColles({ min: [0, 0, 0], max: [0, 0, 0] }, [])
    appliquer()
    this.vue.demander()
  }

  /** Paroi visée en déposant une fenêtre ou un store depuis la bibliothèque. */
  paroiSous(e: DragEvent, m: Meuble): { ou: [number, number]; face: CoteVan; hauteur: number } | null {
    const s = this.projet && !this.interieur ? this.faceSous(e, cotesDe(m)) : null
    return s && { ou: [s.point.x, s.point.z], face: s.face, hauteur: s.point.y }
  }

  /** Point du plancher, ou du tiroir ouvert, sous le pointeur, pour déposer un meuble depuis la bibliothèque. */
  pointAuSol(e: DragEvent): [number, number] | null {
    const { id, piece, point } = this.cibleSous(e), i = this.projet?.instances.find((x) => x.id === id)
    if (point && (i?.dans || i?.meuble.ouvertures?.some((o) => o.genre === 'tiroir' && (i.ouvert?.[o.id] ?? 0) > 0.5 && o.etapes.some((x) => x.pieces.includes(piece!))))) return [point.x, point.z]
    const p = this.vue.rayon(e).ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3())
    return p ? [p.x, p.z] : null
  }

  detruire() { removeEventListener('keydown', this.touche, true); clearTimeout(this.bascule); cancelAnimationFrame(this.animation); this.portes?.arreter(); this.metre.detruire(); this.vue.detruire() }
}
