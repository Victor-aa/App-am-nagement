// Pose les équipements extérieurs sur la vraie carrosserie : ils suivent la tôle, la percent, et partent avec la porte qui les porte.
import * as THREE from 'three'
import { largeurA, matriceInstance } from '../modele/controles'
import { decoupeDe, dehors, estPorteur, estStore, faceDe, porteurDe, type Face } from '../modele/exterieur'
import type { Instance, Vehicule } from '../modele/types'
import { bande, TROUS_MAX, type Points } from './coupe'
import { contour, HAUT_BARRE, pieds } from './dessins-dehors'
import { bloc, objet } from './garnitures'
import { unie } from './matieres'
import type { Portes } from './portes3d'
import type { Carrosserie } from './vehicule3d'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const SUR_MESURE = 'sur-mesure'

/** Plan le plus proche d'une suite de points (u, v, hauteur), sans tenir compte de ceux qui s'en écartent (poignée, baguette). */
function plan(pts: [number, number, number][]): [number, number, number] {
  let r: [number, number, number] = [0, 0, 0], l = pts
  for (let tour = 0; tour < 3 && l.length > 3; tour++) {
    const n = l.length, m = [0, 1, 2].map((k) => l.reduce((s, p) => s + p[k], 0) / n)
    let uu = 0, vv = 0, uv = 0, uh = 0, vh = 0
    for (const p of l) { const u = p[0] - m[0], v = p[1] - m[1], h = p[2] - m[2]; uu += u * u; vv += v * v; uv += u * v; uh += u * h; vh += v * h }
    const d = uu * vv - uv * uv
    const b = d > 1e-3 ? (uh * vv - vh * uv) / d : 0, c = d > 1e-3 ? (vh * uu - uh * uv) / d : 0
    r = [m[2] - b * m[0] - c * m[1], b, c]
    const ecarts = pts.map((p) => Math.abs(p[2] - r[0] - r[1] * p[0] - r[2] * p[1])), tri = [...ecarts].sort((x, y) => x - y)
    const seuil = Math.max(4, tri[Math.floor(tri.length * 0.6)] * 2.5)
    l = pts.filter((_, k) => ecarts[k] <= seuil)
  }
  return r
}
const centile = (l: number[], c: number) => (l.length ? [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * c))] : 0)

interface Pose { matrice: THREE.Matrix4; trou: { repere: THREE.Matrix4; l: number; h: number; r: number; fond: number } | null; porte: { value: THREE.Matrix4 } | null; face: Face }

export class Exterieur {
  private c: Carrosserie
  private portes: Portes | null
  private v: Vehicule
  private poses = new Map<string, Pose>()

  constructor(c: Carrosserie, portes: Portes | null, v: Vehicule) { this.c = c; this.portes = portes; this.v = v }

  /** Sortie de la tôle sur la face donnée ; u et v sont les deux axes de la face. */
  private peau = (f: Face, u: number, v: number) => this.c.relief(f, u, v)

  /** Point du monde d'après la face, ses deux axes et la sortie. */
  private point(f: Face, u: number, v: number, s: number) {
    return f === 'gauche' ? V(s, v, u) : f === 'droite' ? V(-s, v, u) : f === 'arriere' ? V(u, v, -s) : V(u, s, v)
  }
  /** Repère posé sur la tôle : z vers dehors, y vers le haut (vers l'arrière sur le toit). */
  private repere(f: Face, [a, b, c]: [number, number, number], u: number, v: number, saillie: number) {
    const o = this.point(f, u, v, a + b * u + c * v + saillie)
    const du = this.point(f, 1, 0, b).normalize(), dv = this.point(f, 0, 1, c).normalize()
    const z = V().crossVectors(du, dv).normalize(), dehorsVers = this.point(f, 0, 0, 1)
    if (z.dot(dehorsVers) < 0) z.negate()
    const y = (f === 'toit' ? dv.negate() : dv).addScaledVector(z, 0)
    y.addScaledVector(z, -y.dot(z)).normalize()
    return new THREE.Matrix4().makeBasis(V().crossVectors(y, z), y, z).setPosition(o)
  }

  /** Points de la tôle dans un rectangle de la face. */
  private relever(f: Face, u: number, v: number, l: number, h: number, dedans = 0, n = 10) {
    const r: [number, number, number][] = []
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      const a = (i / n - 0.5) * 2, b = (j / n - 0.5) * 2
      if (Math.max(Math.abs(a), Math.abs(b)) < dedans) continue
      const pu = u + (a * l) / 2, pv = v + (b * h) / 2, s = this.peau(f, pu, pv)
      if (Number.isFinite(s)) r.push([pu, pv, s])
    }
    return r
  }

  /** Profondeur de la paroi finie sous un point du repère posé sur la tôle. */
  private epaisseur(f: Face, m: THREE.Matrix4, x: number, y: number) {
    const c = this.v.chargement, n = V().setFromMatrixColumn(m, 2), p = V(x, y, 0).applyMatrix4(m), k = f === 'toit' ? Math.abs(n.y) : f === 'arriere' ? Math.abs(n.z) : Math.abs(n.x)
    let t = 0
    for (let i = 0; i < 4; i++) {
      const q = p.clone().addScaledVector(n, -t)
      const reste = f === 'toit' ? q.y - c.hauteur : f === 'arriere' ? -q.z - c.longueur / 2 : (f === 'gauche' ? q.x : -q.x) - largeurA(this.v, Math.max(0, Math.min(c.hauteur, q.y))) / 2
      t += reste / Math.max(0.3, k)
    }
    return Math.max(18, Math.min(450, t))
  }

  /** Contre-cadre vu de l'intérieur, et joint qui rattrape la courbe de la tôle dehors ; tout est dans le repère de la découpe. */
  private finitions(f: Face, m: THREE.Matrix4, trou: { l: number; h: number; r: number }, tour: { l: number; h: number; r: number } | null) {
    const g = new THREE.Group()
    const points = (l: number, h: number, r: number) => { const p = contour(l, h, r).getPoints(8); return [...p, p[0]] }
    const clair = matiereClaire(), noir = unie('#15191b', 0.6)
    noir.side = THREE.DoubleSide
    const interieur = points(trou.l, trou.h, trou.r), marge = 26, large = points(trou.l + 2 * marge, trou.h + 2 * marge, trou.r + marge)
    let fond = 0
    const creux = interieur.map((p) => { const t = this.epaisseur(f, m, p.x, p.y); fond = Math.max(fond, t); return t }), creuxLarge = large.map((p) => this.epaisseur(f, m, p.x, p.y))
    g.add(objet(bande(interieur.map((p, k): [Points, Points] => [[p.x, p.y, 2], [p.x, p.y, -creux[k] - 5]])), clair))
    g.add(objet(bande(interieur.map((p, k): [Points, Points] => [[p.x, p.y, -creux[k] - 5], [large[k].x, large[k].y, -creuxLarge[k] - 5]])), clair))
    g.add(objet(bande(large.map((p, k): [Points, Points] => [[p.x, p.y, -creuxLarge[k] - 5], [p.x, p.y, -creuxLarge[k] + 4]])), clair))
    if (tour) {
      const inverse = m.clone().invert(), bord = points(tour.l, tour.h, tour.r)
      g.add(objet(bande(bord.map((p): [Points, Points] => {
        const w = V(p.x, p.y, 0).applyMatrix4(m), [u, v] = f === 'toit' ? [w.x, w.z] : f === 'arriere' ? [w.x, w.y] : [w.z, w.y], s = this.peau(f, u, v)
        const bas = Number.isFinite(s) ? this.point(f, u, v, s).applyMatrix4(inverse).z : 0
        return [[p.x, p.y, 2], [p.x, p.y, Math.max(-90, Math.min(-3, bas - 5))]]
      })), noir))
    }
    g.traverse((o) => { o.castShadow = false })
    return { g, fond }
  }

  /** Point le plus haut du toit sous un pied : il s'y pose, sans percer la tôle bombée. Au-delà du bord, la gouttière. */
  private sousPied(x: number, z: number) {
    const sous = (d: number) => Math.max(...[-42, -21, 0, 21, 42].flatMap((e) => [-45, 0, 45].map((k) => this.peau('toit', x - Math.sign(x) * d + e, z + k))).map((h) => (Number.isFinite(h) ? h : -Infinity)))
    let t = sous(0)
    for (let d = 10; !Number.isFinite(t) && d < 200; d += 10) t = sous(d)
    return t
  }

  /** Hauteur d'une galerie ou de barres : pieds sur la tôle, et traverses au-dessus du point le plus haut du toit. */
  private portage(i: Instance) {
    const [L, H, P] = i.meuble.taille, a = (i.rotY * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a))
    const barres = i.meuble.pieces[0].dessin === 'barres', zs = barres ? [-P / 2 + 30, P / 2 - 30] : pieds(P), x0 = barres ? L / 2 - 75 : L / 2 - 15
    const pts = this.relever('toit', i.pos[0], i.pos[2], c * L + s * P, s * L + c * P, 0, 14).map((p) => p[2]), m = matriceInstance(i)
    const appuis = [-1, 1].flatMap((k) => zs.map((z) => { const w = V(L / 2 + k * x0, 0, P / 2 + z).applyMatrix4(m); return this.sousPied(w.x, w.z) })).filter(Number.isFinite)
    return { y: pts.length ? Math.max(Math.max(...pts) + 25 - (H - HAUT_BARRE), ...appuis) : i.pos[1], zs, x0 }
  }

  /** Place et habille le groupe d'un équipement ; `instances` sert à trouver la galerie qui le porte. */
  habiller(groupe: THREE.Group, i: Instance, instances: Instance[]) {
    for (const o of [...groupe.children]) if (o.name === SUR_MESURE) { o.traverse((x) => (x as THREE.Mesh).geometry?.dispose()); groupe.remove(o) }
    const m = i.meuble, [L, H, P] = m.taille, f = faceDe(i), a = (i.rotY * Math.PI) / 180
    const ajouts = new THREE.Group()
    ajouts.name = SUR_MESURE
    let matrice = matriceInstance(i), trou: Pose['trou'] = null
    const u = f === 'toit' || f === 'arriere' ? i.pos[0] : i.pos[2], v = f === 'toit' ? i.pos[2] : i.pos[1] + H / 2
    const coupe = decoupeDe(m), plat = f === 'toit'
    const du = plat ? Math.abs(Math.cos(a)) * L + Math.abs(Math.sin(a)) * P : L, dv = plat ? Math.abs(Math.sin(a)) * L + Math.abs(Math.cos(a)) * P : H
    if (coupe && this.c.connue) {
      // Seul le tour de la découpe touche la tôle : son milieu, plus bombé, est retiré.
      const pts = this.relever(f, u, v, du, dv, Math.min(0.9, coupe.l / L)), p = plan(pts)
      const saillie = Math.max(0, Math.min(14, centile(pts.map(([x, y, s]) => s - p[0] - p[1] * x - p[2] * y), 0.85)))
      const repere = this.repere(f, p, u, v, saillie)
      if (plat) {
        // Le repère de la découpe est debout ; celui de l'équipement est à plat, tourné de rotY.
        const versToit = new THREE.Matrix4().makeRotationX(Math.PI / 2)
        matrice = repere.clone().multiply(versToit).multiply(new THREE.Matrix4().makeRotationY(a)).multiply(new THREE.Matrix4().makeTranslation(-L / 2, 0, -P / 2))
        repere.copy(matrice).multiply(new THREE.Matrix4().makeTranslation(L / 2, 0, P / 2)).multiply(versToit.clone().invert())
      } else matrice = repere.clone().multiply(new THREE.Matrix4().makeTranslation(-L / 2, -H / 2, 0))
      const rond = m.pieces[0].dessin === 'aerateur', tour = plat ? { l: L - 4, h: P - 4, r: rond ? Math.min(L, P) / 2 - 2 : 26 } : { l: L - 4, h: H - 4, r: Math.min(80, L * 0.22, H * 0.22) }
      const { g, fond } = this.finitions(f, repere, coupe, tour)
      g.applyMatrix4(matrice.clone().invert().multiply(repere))
      ajouts.add(g)
      trou = { repere, ...coupe, fond: fond + 45 }
    } else if (estStore(m)) {
      const pts = this.relever(f, u, v, L * 0.96, H, 0, 14).map((p) => p[2]), avant = pts.length ? centile(pts, 0.97) : this.v.dimensions.largeur / 2
      const pos = V(i.pos[0], i.pos[1], i.pos[2])
      pos.x = (f === 'gauche' ? 1 : -1) * (avant + P / 2 + 2)
      matrice = matriceInstance({ ...i, pos: pos.toArray() })
      const n = Math.max(2, Math.round(L / 1100) + 1), dir = f === 'gauche' ? -1 : 1
      for (let k = 0; k < n; k++) {
        // Équerres : elles vont chercher la tôle, qui rentre vers le toit.
        const x = 120 + ((L - 240) * k) / (n - 1)
        const z = i.pos[2] + dir * (x - L / 2), gris = unie('#c3c8c8', 0.45)
        const creux = (y: number) => avant - this.peau(f, z, i.pos[1] + y)
        const loin = (y: number) => !(creux(y) < 90)
        for (const y of [H * 0.24, H * 0.76]) if (!loin(y)) ajouts.add(bloc([70, 34, Math.max(6, creux(y) + 10)], gris, [x, y, 1 - Math.max(6, creux(y) + 10) / 2], 2))
        if (loin(H * 0.76)) {
          // La tôle s'arrondit déjà vers le toit : l'équerre passe par-dessus et s'y pose.
          const bas = H * 0.1, bras = 190, t = this.peau('toit', (f === 'gauche' ? 1 : -1) * (avant - bras + 30), z), y = Number.isFinite(t) ? t - i.pos[1] : H * 0.4
          const haut = Math.max(H * 0.76 + 17, y + 8)
          ajouts.add(bloc([70, haut - bas, 8], gris, [x, (haut + bas) / 2, -3], 2))
          ajouts.add(bloc([70, 8, bras], gris, [x, haut - 4, 1 - bras / 2], 2))
          if (haut - 8 > y) ajouts.add(bloc([70, haut - y, 60], gris, [x, (haut + y) / 2 - 2, 1 - bras + 30], 2))
        }
      }
    } else if (plat && estPorteur(m)) {
      const { y, zs, x0 } = this.portage(i), barres = m.pieces[0].dessin === 'barres'
      matrice = matriceInstance({ ...i, pos: [i.pos[0], y, i.pos[2]] })
      for (const s of [-1, 1]) for (const z of zs) {
        const q = V(L / 2 + s * x0, 0, P / 2 + z), w = q.clone().applyMatrix4(matrice)
        const t = this.sousPied(w.x, w.z)
        const bas = (Number.isFinite(t) ? t : y) - y
        if (bas < 0) ajouts.add(bloc([barres ? 60 : 26, -bas + 6, barres ? 44 : 56], unie('#1b2023', 0.5), [q.x, bas / 2, q.z], 4))
        ajouts.add(bloc([barres ? 84 : 62, 9, barres ? 60 : 100], unie('#111415', 0.75), [q.x, Math.max(-150, bas) + 3, q.z], 3))
      }
    } else if (plat) {
      const porteur = porteurDe(i, instances), souple = m.pieces[0].dessin === 'panneau-souple'
      if (porteur && this.c.connue) {
        matrice = matriceInstance({ ...i, pos: [i.pos[0], this.portage(porteur).y + porteur.meuble.taille[1], i.pos[2]] })
      } else {
        const pts = this.relever('toit', u, v, du, dv, 0, 14)
        if (pts.length > 20) {
          if (souple) {
            const s = courbe(pts, u, v)
            matrice = matriceInstance({ ...i, pos: [i.pos[0], 0, i.pos[2]] })
            this.plier(groupe, matrice, s)
          } else {
            const p = plan(pts), ecart = ([x, z, y]: [number, number, number]) => y - p[0] - p[1] * x - p[2] * z
            const coins = pts.filter(([x, z]) => Math.abs(x - u) > du * 0.4 && Math.abs(z - v) > dv * 0.4)
            const saillie = Math.max(centile(coins.map(ecart), 0.95), centile(pts.map(ecart), 0.98) - Math.max(0, H - 42))
            matrice = this.repere('toit', p, u, v, saillie).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)).multiply(new THREE.Matrix4().makeRotationY(a)).multiply(new THREE.Matrix4().makeTranslation(-L / 2, 0, -P / 2))
            const inverse = matrice.clone().invert(), b = Math.min(110, L * 0.18)
            for (const sx of [0, 1]) for (const sz of [0, 1]) {
              const q = V(sx ? L - b / 2 : b / 2, 0, sz ? P - 7 : 7), w = q.clone().applyMatrix4(matrice), t = this.peau('toit', w.x, w.z)
              const e = Number.isFinite(t) ? -V(w.x, t, w.z).applyMatrix4(inverse).y : 0
              if (e > 1) ajouts.add(bloc([b, e + 5, 12], unie('#e9ecec', 0.45), [q.x, -e / 2, q.z], 2))
            }
          }
        }
      }
    }
    if (ajouts.children.length) groupe.add(ajouts)
    // Le sol, pour les pieds du store.
    groupe.userData.sol = -(i.pos[1] + this.v.chargement.position.y)
    const porte = plat ? null : this.portes?.portant(f as Exclude<Face, 'toit'>, u, v) ?? null
    this.poses.set(i.id, { matrice, trou, porte, face: f })
    this.placer(groupe, i.id)
  }

  /** Remet le groupe sur sa face, ou sur la porte qui l'emporte. */
  placer(groupe: THREE.Group, id: string) {
    const p = this.poses.get(id)
    if (!p) return
    groupe.matrixAutoUpdate = false
    groupe.matrix.copy(p.matrice)
    if (p.porte) groupe.matrix.premultiply(p.porte.value.clone().invert())
    groupe.matrixWorldNeedsUpdate = true
  }

  oublier(id: string) { this.poses.delete(id) }
  faceDe(id: string) { return this.poses.get(id)?.face }
  matriceDe(id: string) { return this.poses.get(id)?.matrice }

  /** Perce la carrosserie sous chaque fenêtre. */
  percer(instances: Instance[]) {
    const l = instances.filter((i) => dehors(i.meuble)).map((i) => this.poses.get(i.id)?.trou).filter((t) => !!t).slice(0, TROUS_MAX)
    this.c.percer(l.map((t) => ({ matrice: t.repere.clone().invert(), taille: new THREE.Vector4(t.l / 2, t.h / 2, Math.min(t.r, t.l / 2, t.h / 2), t.fond) })))
  }

  /** Un film collé prend la courbe du toit. */
  private plier(groupe: THREE.Group, matrice: THREE.Matrix4, hauteur: (x: number, z: number) => number) {
    const q = V(), inverse = matrice.clone().invert()
    groupe.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh || mesh.parent?.name === SUR_MESURE) return
      const droite = (mesh.userData.droite ??= mesh.geometry) as THREE.BufferGeometry, g = droite.clone(), pos = g.getAttribute('position') as THREE.BufferAttribute
      // Position dans le meuble : les parents, jusqu'au groupe exclu.
      const vers = new THREE.Matrix4()
      for (let x: THREE.Object3D | null = mesh; x && x !== groupe; x = x.parent) { if (x.matrixAutoUpdate) x.updateMatrix(); vers.premultiply(x.matrix) }
      const total = matrice.clone().multiply(vers), retour = vers.clone().invert().multiply(inverse)
      for (let k = 0; k < pos.count; k++) { q.fromBufferAttribute(pos, k).applyMatrix4(total); q.y += hauteur(q.x, q.z); q.applyMatrix4(retour); pos.setXYZ(k, q.x, q.y, q.z) }
      g.computeVertexNormals()
      if (mesh.geometry !== droite) mesh.geometry.dispose()
      mesh.geometry = g
    })
  }
}

/** Surface bombée qui passe juste au-dessus des nervures du toit. */
function courbe(pts: [number, number, number][], u0: number, v0: number) {
  const base = ([u, v]: [number, number, number] | [number, number]) => { const x = (u - u0) / 1000, z = (v - v0) / 1000; return [1, x, z, x * x, z * z] }
  // Moindres carrés, résolus par élimination.
  const n = 5, m = Array.from({ length: n }, () => new Array<number>(n + 1).fill(0))
  for (const p of pts) { const b = base(p); for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) m[i][j] += b[i] * b[j]; m[i][n] += b[i] * p[2] } }
  for (let i = 0; i < n; i++) {
    let k = i
    for (let r = i + 1; r < n; r++) if (Math.abs(m[r][i]) > Math.abs(m[k][i])) k = r
    ;[m[i], m[k]] = [m[k], m[i]]
    if (Math.abs(m[i][i]) < 1e-9) continue
    for (let r = 0; r < n; r++) if (r !== i) { const f = m[r][i] / m[i][i]; for (let c = i; c <= n; c++) m[r][c] -= f * m[i][c] }
  }
  const k = m.map((l, i) => (Math.abs(l[i]) < 1e-9 ? 0 : l[n] / l[i])), en = (x: number, z: number) => base([x, z]).reduce((s, b, i) => s + b * k[i], 0)
  const saillie = centile(pts.map((p) => p[2] - en(p[0], p[1])), 0.97) + 1
  return (x: number, z: number) => en(x, z) + saillie
}

let claire: THREE.MeshStandardMaterial | null = null
const matiereClaire = () => (claire ??= new THREE.MeshStandardMaterial({ color: '#d7dad8', roughness: 0.5, side: THREE.DoubleSide }))
