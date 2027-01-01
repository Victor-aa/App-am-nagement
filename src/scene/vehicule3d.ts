import * as THREE from 'three'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { originaux } from '../modele/originaux'
import type { Vehicule } from '../modele/types'
import { reglerBanquette } from '../modele/banquette'
import { vehiculeTole } from '../modele/habillage'
import { dessinerHabillage } from './habillage3d'
import { ajusterInterieur } from './interieur3d'
import { dessinerMaquette } from './maquette3d'
import { grainer } from './grain'
import { distanceVisible, type Porte } from './portes3d'
import { bande, borner, couper, hauteurGardee, LOIN, peau, sansTrou, TROUS_MAX, type Coupe, type Points } from './coupe'
import { largeurA } from '../modele/controles'

const draco = new DRACOLoader()
const chargeur = new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder)

export const lireGLB = async (octets: ArrayBuffer): Promise<THREE.Group> => (await chargeur.parseAsync(octets, '')).scene

/** Applique au GLB d'un véhicule l'échelle et l'orientation choisies à l'import. Résultat en mm. */
export function preparerModele(modele: THREE.Object3D, v: Vehicule): THREE.Group {
  const a = v.ajustement ?? { echelle: 1000, rotX: 0, rotY: 0, decalage: [0, 0, 0] }
  const g = new THREE.Group()
  modele.rotation.set(0, 0, 0)
  const tourne = new THREE.Group()
  tourne.rotation.set((a.rotX * Math.PI) / 180, 0, 0)
  tourne.add(modele)
  const lacet = new THREE.Group()
  lacet.rotation.y = (a.rotY * Math.PI) / 180
  lacet.scale.setScalar(a.echelle)
  lacet.position.set(...a.decalage)
  lacet.add(tourne)
  g.add(lacet)
  return g
}

/** Modèle 3D d'un véhicule, en mm, avec son isolation. `octets` vaut null quand il n'a pas de GLB. */
export async function modeleVehicule(v: Vehicule, octets: ArrayBuffer | null): Promise<THREE.Group> {
  const g = await caisse(vehiculeTole(v), octets), habillage = dessinerHabillage(v)
  if (habillage) { const { x, y, z } = v.chargement.position; habillage.position.set(x, y, z); g.add(habillage) }
  return g
}

async function caisse(v: Vehicule, octets: ArrayBuffer | null): Promise<THREE.Group> {
  if (!octets) return v.maquette ? preparerModele(dessinerMaquette(v), v) : fourgonSimplifie(v)
  const g = await lireGLB(octets), origine = v.perso ? undefined : originaux.get(v.id)
  // Les cotes corrigées se comparent à celles du catalogue banquette rabattue.
  if (origine) ajusterInterieur(g, origine, reglerBanquette(v, false))
  montrerBanquette(g, v)
  return preparerModele(g, v)
}

/** Fourgon simplifié dessiné à partir des cotes, pour un véhicule sans GLB. */
export function fourgonSimplifie(v: Vehicule): THREE.Group {
  const { longueur: Lg, largeur: W, hauteur: H } = v.dimensions
  const c = v.chargement
  const g = new THREE.Group()
  const peinture = new THREE.MeshStandardMaterial({ color: '#cfd6d5', roughness: 0.45, side: THREE.DoubleSide })
  const verre = new THREE.MeshStandardMaterial({ color: '#3c4f55', roughness: 0.1, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
  const noir = new THREE.MeshStandardMaterial({ color: '#23292a', roughness: 0.8 })
  const ar = -Lg / 2, av = Lg / 2, bas = Math.max(180, c.position.y - 250)
  const finCaisse = Math.min(av - 1100, c.position.z + c.longueur / 2 + 700)
  const ceinture = bas + (H - bas) * 0.48
  const rayon = Math.min(360, H * 0.17)
  const zAr = c.position.z + (v.passagesRoue?.z ?? -c.longueur * 0.15), zAv = av - 850
  const haut: [number, number][] = [
    [ar, bas], [ar, H - 90], [ar + 90, H], [finCaisse, H], [Math.min(finCaisse + 350, av - 900), H - 130],
    [av - 620, ceinture + 60], [av - 80, ceinture - 120], [av, ceinture - 320], [av, bas],
  ]
  const profil = new THREE.Shape(haut.map(([z, y]) => new THREE.Vector2(z, y)))
  for (const z of [zAv, zAr]) profil.holes.push(new THREE.Path().absarc(z, bas + rayon + 25, rayon + 20, 0, Math.PI * 2, true))
  const zv = Math.min(finCaisse + 320, av - 930)
  const vitre: [number, number][] = [[finCaisse - 450, ceinture + 60], [finCaisse - 450, H - 220], [zv, H - 230], [av - 800, ceinture + 60]]
  profil.holes.push(new THREE.Path(vitre.map(([z, y]) => new THREE.Vector2(z, y))))
  for (const s of [-1, 1]) {
    const flanc = new THREE.Mesh(new THREE.ExtrudeGeometry(profil, { depth: 25, bevelEnabled: false }), peinture)
    flanc.rotation.y = -Math.PI / 2
    flanc.position.x = s > 0 ? W / 2 : -W / 2 + 25
    g.add(flanc)
    const carreau = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(vitre.map(([z, y]) => new THREE.Vector2(z, y)))), verre)
    carreau.rotation.y = -Math.PI / 2
    carreau.position.x = s * (W / 2 - 12)
    g.add(carreau)
    for (const z of [zAv, zAr]) {
      const roue = new THREE.Mesh(new THREE.CylinderGeometry(rayon, rayon, 215, 36), noir)
      roue.rotation.z = Math.PI / 2
      roue.position.set(s * (W / 2 - 130), rayon, z)
      roue.name = 'roues'
      g.add(roue)
    }
  }
  for (let i = 1; i < haut.length; i++) {
    const [z0, y0] = haut[i - 1], [z1, y1] = haut[i]
    const pan = new THREE.Mesh(new THREE.PlaneGeometry(W - 4, Math.hypot(z1 - z0, y1 - y0)), i === 5 ? verre : peinture)
    pan.position.set(0, (y0 + y1) / 2, (z0 + z1) / 2)
    pan.rotation.x = Math.atan2(z1 - z0, y1 - y0)
    g.add(pan)
  }
  return g
}

export type ModeCarrosserie = 'pleine' | 'transparente' | 'masquee'
export type Paroi = 'toit' | 'gauche' | 'droite' | 'arriere'
export const PAROIS: Paroi[] = ['toit', 'gauche', 'droite', 'arriere']

const JAMAIS_COUPE = /plancher|passages?_de_roue|roues|cabine|banquette/i
const HABILLAGE = /carrosserie|toit|vitrages|plafond|parois|porte/i
/** Dessous et creux du véhicule : cachés quand la carrosserie est transparente, ils ne servent qu'à la rendre pleine. */
const DESSOUS = (nom: string, matiere: string) => matiere === 'passage' || (matiere === 'joint' && /carrosserie|plancher/i.test(nom))

/** Hauteur de la tôle sur une face, relevée une fois pour toutes sur une grille. */
class Relief {
  private static PAS = 12
  private nu: number
  private nv: number
  private grille: Float32Array
  private cadre: [number, number, number, number]
  constructor(cadre: [number, number, number, number]) {
    this.cadre = cadre
    this.nu = Math.ceil((cadre[1] - cadre[0]) / Relief.PAS) + 1
    this.nv = Math.ceil((cadre[3] - cadre[2]) / Relief.PAS) + 1
    this.grille = new Float32Array(this.nu * this.nv).fill(-Infinity)
  }
  ajouter(g: THREE.BufferGeometry, m: THREE.Matrix4, [ia, ib, ic, sens]: [number, number, number, number]) {
    const pos = g.getAttribute('position'), index = g.index, p = new THREE.Vector3(), pts = new Float32Array(pos.count * 3), { PAS } = Relief, [u0, , v0] = this.cadre
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(m)
      pts[i * 3] = (p.getComponent(ia) - u0) / PAS; pts[i * 3 + 1] = (p.getComponent(ib) - v0) / PAS; pts[i * 3 + 2] = sens * p.getComponent(ic)
    }
    const n = index ? index.count : pos.count
    for (let t = 0; t < n; t += 3) {
      const i = (index ? index.getX(t) : t) * 3, j = (index ? index.getX(t + 1) : t + 1) * 3, k = (index ? index.getX(t + 2) : t + 2) * 3
      if (pts[i + 2] < 0 && pts[j + 2] < 0 && pts[k + 2] < 0) continue
      const xa = pts[i], xb = pts[j], xc = pts[k], ya = pts[i + 1], yb = pts[j + 1], yc = pts[k + 1], aire = (xb - xa) * (yc - ya) - (xc - xa) * (yb - ya)
      if (Math.abs(aire) < 1e-9) continue
      const a1 = Math.min(this.nu - 1, Math.floor(Math.max(xa, xb, xc))), b1 = Math.min(this.nv - 1, Math.floor(Math.max(ya, yb, yc)))
      for (let y = Math.max(0, Math.ceil(Math.min(ya, yb, yc))); y <= b1; y++) for (let x = Math.max(0, Math.ceil(Math.min(xa, xb, xc))); x <= a1; x++) {
        const u = ((x - xa) * (yc - ya) - (xc - xa) * (y - ya)) / aire, v = ((xb - xa) * (y - ya) - (x - xa) * (yb - ya)) / aire
        if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue
        const h = pts[i + 2] + u * (pts[j + 2] - pts[i + 2]) + v * (pts[k + 2] - pts[i + 2]), c = y * this.nu + x
        if (h > this.grille[c]) this.grille[c] = h
      }
    }
  }
  lire(u: number, v: number) {
    const x = Math.round((u - this.cadre[0]) / Relief.PAS), y = Math.round((v - this.cadre[2]) / Relief.PAS)
    const h = x < 0 || y < 0 || x >= this.nu || y >= this.nv ? -Infinity : this.grille[y * this.nu + x]
    return h > 0 ? h : NaN
  }
}

/** Carrosserie dont on retire des parois, comme une maison de poupée. La cabine, l'avant et les bas de caisse restent entiers. */
export class Carrosserie {
  readonly groupe: THREE.Group
  private coupe: Coupe
  private meshes: { mesh: THREE.Mesh; nom: string; libre: boolean; habillage: boolean; origine: THREE.Material[]; ecart?: { value: THREE.Matrix4 } }[] = []
  private reliefs = new Map<Paroi, Relief>()
  private v: Vehicule
  private mode: ModeCarrosserie = 'pleine'
  private parois: ReadonlySet<Paroi> = new Set()
  private ouvertes: Record<Porte, boolean> = { laterale: false, arriere: false }
  /** 1 quand le bas de la pièce reste en place sous le plancher, 0 quand elle part entière. */
  private bas = { caisse: { value: 1 }, laterale: { value: 1 }, arriere: { value: 1 } }
  /** En transparence, l'essieu s'arrête aux roues et la cabine au tablier, sans quoi on voit la baie moteur. */
  private creux = { axe: 0, fin: LOIN }
  /** Surfaces qui ferment l'épaisseur de la tôle là où elle est coupée. */
  private fermee = false
  private tranches: { mesh: THREE.Mesh; visible: () => boolean }[] = []

  /** `ecarts` : battants des portes, avec ce qui les ramène à leur place fermée. */
  constructor(groupe: THREE.Group, v: Vehicule, ecarts?: ReadonlyMap<THREE.Object3D, { value: THREE.Matrix4 }>) {
    this.groupe = groupe
    this.v = v
    groupe.updateWorldMatrix(true, true)
    const nommes = (() => { let n = 0; groupe.traverse((o) => { if (HABILLAGE.test(o.name) && !o.name.endsWith('_habillage')) n++ }); return n > 1 })()
    groupe.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      let nom = '', ecart: { value: THREE.Matrix4 } | undefined
      for (let p: THREE.Object3D | null = mesh; p && p !== groupe; p = p.parent) { nom += `|${p.name}`; ecart ??= ecarts?.get(p) }
      const origine = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => {
        const c = m.clone()
        c.side = THREE.DoubleSide
        // Les vitres sont presque transparentes : leurs reflets doivent rester visibles.
        if (c.transparent && 'envMapIntensity' in c) c.envMapIntensity = 2.4
        return c
      })
      mesh.raycast = () => {}
      this.meshes.push({ mesh, nom, libre: JAMAIS_COUPE.test(nom), habillage: !nommes || HABILLAGE.test(nom), origine, ecart })
    })
    this.coupe = this.preparerCoupe()
    if (!v.perso) {
      const tablier = this.boite((m) => /cabine/i.test(m.nom) && m.origine[0].name === 'moquette')
      if (!tablier.isEmpty()) this.creux.fin = tablier.max.z - 23
      const pneu = this.meshes.find((m) => m.origine[0].name === 'pneu')?.mesh, p = new THREE.Vector3()
      if (pneu) {
        const pos = pneu.geometry.getAttribute('position')
        this.creux.axe = LOIN
        for (let i = 0; i < pos.count; i++) this.creux.axe = Math.min(this.creux.axe, Math.abs(p.fromBufferAttribute(pos, i).applyMatrix4(pneu.matrixWorld).x))
      }
    }
    this.appliquer('pleine')
  }

  private boite(garder: (m: { nom: string; origine: THREE.Material[] }) => boolean) {
    const b = new THREE.Box3()
    for (const m of this.meshes) if (garder(m)) b.expandByObject(m.mesh, true)
    return b
  }

  private preparerCoupe(): Coupe {
    const c = this.v.chargement
    // La coupe suit le bord avant de la porte latérale, qui dépasse un peu de la zone de chargement.
    const porte = this.boite((m) => /porte_laterale/i.test(m.nom))
    const avant = Math.max(c.longueur / 2 + 15, porte.isEmpty() ? 0 : Math.min(porte.max.z + 5, c.longueur / 2 + 150))
    const roue = new THREE.Vector3(0, 0, 0)
    const pneu = this.boite((m) => m.origine[0].name === 'pneu'), passage = this.boite((m) => m.origine[0].name === 'passage')
    if (!pneu.isEmpty()) {
      const r = (pneu.max.y - pneu.min.y) / 2, y = pneu.min.y + r
      roue.set(pneu.min.z + r, y, passage.isEmpty() ? r * 1.2 + 45 : passage.max.y - y + 45)
    }
    return { murs: new THREE.Vector4(LOIN, LOIN, LOIN, LOIN), avant, roue, trous: sansTrou() }
  }

  private fermer() {
    const c = this.v.chargement, k = this.coupe
    // Sur une voiture, les montants des vitres sont noirs : ils font partie de la tôle.
    const matieres = this.v.portes?.laterale?.battante ? /^(peinture|plastique|jour|noir_brillant)/ : /^(peinture|plastique|jour|carrosserie)/
    const tole = this.meshes.filter((m) => m.habillage && matieres.test(m.origine[0].name)).map((m) => m.mesh)
    if (!tole.length) return
    const matiere = new THREE.MeshStandardMaterial({ name: 'tranche', color: '#aeb3b3', roughness: 0.75, side: THREE.DoubleSide })
    const poser = (bords: [Points, Points][], visible: () => boolean) => {
      if (bords.length < 2) return
      const mesh = new THREE.Mesh(bande(bords), matiere)
      mesh.name = 'tranche'
      mesh.raycast = () => {}
      this.groupe.add(mesh)
      this.tranches.push({ mesh, visible })
    }
    const suite = (de: number, a: number, pas: number) => { const n = Math.max(2, Math.ceil((a - de) / pas)); return Array.from({ length: n + 1 }, (_, i) => de + ((a - de) * i) / n) }
    const dedans = largeurA(this.v, 0) / 2 - 4, demi = this.v.dimensions.largeur / 2, fond = -c.longueur / 2
    const laterales = [...new Set(this.meshes.map((m) => m.nom).filter((n) => /porte_laterale/i.test(n)))].map((n) => this.boite((m) => m.nom === n)), arche = this.boite((m) => /passages?_de_roue/i.test(m.nom))
    const COTES: [number, Paroi][] = [[1, 'gauche'], [-1, 'droite']]
    /** Tranche d'un flanc le long du véhicule, à la hauteur donnée ; la partie portée par la porte latérale part avec elle. */
    const longer = (hauteur: (z: number) => number, bord: number, visible: (p: Paroi) => boolean) => {
      const zs = suite(fond - 150, k.avant, 6), flancs = peau(tole, [2, 1, 0], zs.map((z) => [z, hauteur(z)]))
      for (const [s, paroi] of COTES) {
        const devantPorte = (z: number) => laterales.some((b) => Math.sign(b.min.x + b.max.x) === s && z > b.min.z && z < b.max.z)
        let bords: [Points, Points][] = [], ouvrant = false
        const finir = () => { const o = ouvrant; poser(bords, () => visible(paroi) && !(o && this.ouvertes.laterale)); bords = [] }
        zs.forEach((z, i) => {
          const x = s > 0 ? flancs[i].max : -flancs[i].min
          if (!(x > bord && x < LOIN)) return
          if (devantPorte(z) !== ouvrant) { finir(); ouvrant = !ouvrant }
          bords.push([[s * bord, hauteur(z), z], [s * (x - 1), hauteur(z), z]])
        })
        finir()
      }
    }
    /** Tranche de l'arrière, d'un flanc à l'autre, à la hauteur donnée. */
    const traverser = (y: number, visible: () => boolean) => {
      const xs = suite(-demi, demi, 8)
      poser(peau(tole, [0, 1, 2], xs.map((x) => [x, y])).flatMap(({ min }, i): [Points, Points][] => (min < fond ? [[[xs[i], y, fond + 6], [xs[i], y, min + 1]]] : [])), () => visible() && !this.ouvertes.arriere)
    }
    /** Tranche des flancs et du toit dans un plan en travers du véhicule. */
    const cadrer = (z: number, bas: number, visible: (p: Paroi) => boolean) => {
      const ys = suite(bas, this.v.dimensions.hauteur - c.position.y, 6), tour = peau(tole, [1, 2, 0], ys.map((y) => [y, z]))
      for (const [s, paroi] of COTES) poser(ys.flatMap((y, i): [Points, Points][] => {
        const x = s > 0 ? tour[i].max : -tour[i].min, dans = y < c.hauteur ? largeurA(this.v, y) / 2 : 0
        return x > dans && x < LOIN ? [[[s * dans, y, z], [s * (x - 1), y, z]]] : []
      }), () => visible(paroi))
    }
    const ote = (p: Paroi) => this.parois.has(p)
    // Dessus des bas de caisse, des ailes et du pare-chocs, puis montant de la cabine.
    longer((z) => hauteurGardee(k, z) + 0.5, dedans, ote)
    traverser(0.5, () => ote('arriere'))
    cadrer(k.avant - 0.5, 0, () => this.parois.size > 0)
    // Bords des parois qui restent, sous le toit retiré et contre l'arrière retiré.
    const haut = c.hauteur - 25.5
    longer(() => haut, largeurA(this.v, haut) / 2, (p) => ote('toit') && !ote(p))
    traverser(haut, () => ote('toit') && !ote('arriere'))
    cadrer(fond + 5.5, 0, (p) => ote('arriere') && !ote(p) && !ote('toit'))
    // Côté roue, l'arche intérieure est ouverte : on la ferme jusqu'à l'aile.
    if (!arche.isEmpty()) {
      const zs = suite(arche.min.z + 1, arche.max.z - 1, 5), x = arche.max.x - 1
      const formes = this.meshes.filter((m) => /passages?_de_roue/i.test(m.nom)).map((m) => m.mesh)
      // Son bord est arrondi : on retient sa silhouette, pas une seule coupe.
      const coupes = [1, 8, 20, 45, 75].map((d) => peau(formes, [2, 0, 1], zs.map((z) => [z, x - d])))
      const dessus = zs.map((_, i) => Math.max(...coupes.map((l) => l[i].max)) - 1)
      for (const [s, paroi] of COTES) poser(zs.flatMap((z, i): [Points, Points][] => (dessus[i] > hauteurGardee(k, z) ? [[[s * x, hauteurGardee(k, z), z], [s * x, dessus[i], z]]] : [])), () => ote(paroi))
    }
  }

  appliquer(mode: ModeCarrosserie) {
    this.mode = mode
    for (const { mesh, nom, libre, habillage, origine, ecart } of this.meshes) {
      // Masquée : l'aménagement reste seul, sans roues ni cabine.
      mesh.visible = mode !== 'masquee' && !(mode === 'transparente' && !this.v.perso && DESSOUS(nom, origine[0].name))
      const mats = origine.map((o) => {
        const m = o.clone() as THREE.MeshStandardMaterial
        if (!this.v.perso) grainer(m)
        if (!libre) {
          const arriere = /portes_arriere/i.test(nom)
          couper(m, this.coupe, arriere ? this.bas.arriere : /porte_laterale/i.test(nom) ? this.bas.laterale : this.bas.caisse, arriere ? 700 : 0, ecart)
        }
        if (mode === 'transparente' && !this.v.perso) {
          if (/roues/i.test(nom)) borner(m, this.creux.axe, LOIN)
          else if (/cabine/i.test(nom)) borner(m, 0, this.creux.fin)
        }
        if (mode === 'transparente' && habillage) {
          m.transparent = true
          m.opacity = Math.min(m.opacity, 0.22)
          m.depthWrite = false
        }
        return m
      })
      ;(Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => m.dispose())
      mesh.material = mats.length > 1 ? mats : mats[0]
    }
    this.montrerTranches()
  }

  private montrerTranches() { for (const t of this.tranches) t.mesh.visible = this.mode === 'pleine' && t.visible() }

  /** Découpes des fenêtres et des lanterneaux. */
  percer(l: { matrice: THREE.Matrix4; taille: THREE.Vector4 }[]) {
    const t = this.coupe.trous!
    t.nombre.value = Math.min(TROUS_MAX, l.length)
    l.slice(0, TROUS_MAX).forEach((x, k) => { t.matrices.value[k].copy(x.matrice); t.tailles.value[k].copy(x.taille) })
  }

  /** Faux pour un modèle sans tôle reconnue. */
  get connue() { return this.meshes.some((m) => m.habillage) }

  /** Sortie de la tôle, portes fermées, au point (u, v) de la face : (z, y) sur un flanc, (x, z) sur le toit, (x, y) à l'arrière. NaN s'il n'y en a pas. */
  relief(face: Paroi, u: number, v: number): number {
    let r = this.reliefs.get(face)
    if (!r) {
      const ecartes = /chrome|feu|plaque|lettres|optique|phare|reflecteur|interieur|garniture/
      const tole = this.meshes.filter((m) => m.habillage && !/_habillage|parois|plafond|roues/i.test(m.nom) && !ecartes.test(m.origine[0].name))
      const { largeur: l, longueur: g, hauteur: h } = this.v.dimensions, p = this.v.chargement.position
      const cadres: Record<Paroi, [number, number, number, number]> = {
        gauche: [-g / 2 - p.z, g / 2 - p.z, -p.y, h - p.y], droite: [-g / 2 - p.z, g / 2 - p.z, -p.y, h - p.y],
        toit: [-l / 2 - p.x, l / 2 - p.x, -g / 2 - p.z, g / 2 - p.z], arriere: [-l / 2 - p.x, l / 2 - p.x, -p.y, h - p.y],
      }
      const AXES: Record<Paroi, [number, number, number, number]> = { gauche: [2, 1, 0, 1], droite: [2, 1, 0, -1], toit: [0, 2, 1, 1], arriere: [0, 1, 2, -1] }
      r = new Relief(cadres[face])
      for (const m of tole) { m.mesh.updateWorldMatrix(true, false); r.ajouter(m.mesh.geometry, m.ecart ? m.ecart.value.clone().multiply(m.mesh.matrixWorld) : m.mesh.matrixWorld, AXES[face]) }
      this.reliefs.set(face, r)
    }
    return r.lire(u, v)
  }

  /** Distance de la carrosserie opaque sous le rayon : ce qui est derrière n'est pas visible. */
  distance(lanceur: THREE.Raycaster) {
    return distanceVisible(this.meshes.filter((m) => m.habillage && !m.origine.some((o) => o.transparent)).map((m) => m.mesh), lanceur)
  }

  retirer(parois: ReadonlySet<Paroi>) {
    const c = this.v.chargement
    // L'encadrement d'un hayon déborde un peu dans la zone : sans cette marge, un éclat resterait en l'air dans l'angle ouvert.
    const demi = Math.min(c.largeur, ...(c.profil ?? []).map((p) => p.largeur)) / 2 - (this.v.portes?.arriere?.hayon ? 24 : 2)
    // La zone d'un véhicule importé est réglée à l'œil : on coupe plus large pour toujours voir l'intérieur.
    const cote = this.v.perso && !this.v.maquette ? Math.min(demi, this.v.dimensions.largeur * 0.36) : demi
    const reculs: Record<Paroi, number> = { toit: c.hauteur - 25, gauche: cote, droite: cote, arriere: c.longueur / 2 - 5 }
    this.coupe.murs.fromArray(PAROIS.map((p) => (parois.has(p) ? reculs[p] : LOIN)))
    this.parois = parois
    // Les tranches ne se calculent que si on ouvre le véhicule : la liste des modèles les montre entiers.
    if (parois.size && !this.fermee && (!this.v.perso || this.v.maquette)) { this.fermee = true; this.fermer() }
    this.montrerTranches()
  }

  /** Une porte ouverte ne laisse pas son bas flotter à côté du véhicule. */
  definirPorte(p: Porte, ouverte: boolean) {
    this.ouvertes[p] = ouverte
    this.bas[p].value = ouverte ? 0 : 1
    this.montrerTranches()
  }
}

/** Le modèle d'une voiture contient les deux positions de sa banquette : une seule se montre. */
export function montrerBanquette(modele: THREE.Object3D, v: Vehicule) {
  const a = modele.getObjectByName('banquette_relevee'), b = modele.getObjectByName('banquette_rabattue')
  if (a) a.visible = !!v.banquette?.relevee
  if (b) b.visible = !v.banquette?.relevee
}

/** Parois placées entre la caméra et l'aménagement. */
export function paroisGenantes(camera: THREE.Camera, centre: THREE.Vector3): Set<Paroi> {
  const d = new THREE.Vector3()
  if ((camera as THREE.OrthographicCamera).isOrthographicCamera) camera.getWorldDirection(d).negate()
  else d.copy(camera.position).sub(centre).normalize()
  const r = new Set<Paroi>()
  if (d.y > 0.2) r.add('toit')
  if (d.x > 0.12) r.add('gauche')
  if (d.x < -0.12) r.add('droite')
  if (d.z < -0.12) r.add('arriere')
  return r
}
