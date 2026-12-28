// Géométrie des pièces recoupées : contours dans le plan des panneaux et volumes interdits du véhicule.
import polygonClipping, { type Polygon } from 'polygon-clipping'
import { Matrix4, Vector3 } from 'three'
import type { Decoupe, Piece, Point, V3, Vehicule } from './types'
import { axesPlan } from './types'

/** Contact admis avant de parler de collision. */
const CONTACT = 0.5
const LOIN = 1e6

/** Demi-espace n · p ≥ d. */
interface Demi { n: V3; d: number }
/** Volume convexe interdit aux meubles, dans le repère de l'aménagement. */
export interface Solide { faces: Demi[]; /** Hauteurs où sa forme change. */ hauteurs: number[] }

export function aire(poly: Point[]): number {
  let s = 0
  poly.forEach(([x, y], i) => { const [a, b] = poly[(i + 1) % poly.length]; s += x * b - a * y })
  return Math.abs(s) / 2
}

export const profilDe = (v: Vehicule) => {
  const p = [...(v.chargement.profil ?? [])].sort((a, b) => a.hauteur - b.hauteur)
  return p.length > 1 ? p : [{ hauteur: 0, largeur: v.chargement.largeur }, { hauteur: v.chargement.hauteur, largeur: v.chargement.largeur }]
}

/** Parois latérales et plafond. `jeu` : espace laissé entre le bois et la paroi. */
export function solidesParois(v: Vehicule, jeu: number): Solide[] {
  const pts = profilDe(v)
  const bandes = [
    { y0: -LOIN, y1: pts[0].hauteur, a: pts[0], b: pts[0] },
    ...pts.slice(1).map((b, i) => ({ y0: pts[i].hauteur, y1: b.hauteur, a: pts[i], b })).filter((x) => x.y1 > x.y0),
    { y0: pts.at(-1)!.hauteur, y1: LOIN, a: pts.at(-1)!, b: pts.at(-1)! },
  ]
  const res: Solide[] = [{ faces: [{ n: [0, 1, 0], d: v.chargement.hauteur + CONTACT }], hauteurs: [] }]
  for (const { y0, y1, a, b } of bandes) {
    const pente = (b.largeur - a.largeur) / 2 / (b.hauteur - a.hauteur || 1)
    const d = a.largeur / 2 - pente * a.hauteur - jeu + CONTACT
    for (const s of [-1, 1]) res.push({
      // Les bandes se recouvrent d'un cheveu pour ne laisser aucune lamelle entre elles.
      faces: [{ n: [0, 1, 0], d: y0 - 0.01 }, { n: [0, -1, 0], d: -y1 - 0.01 }, { n: [s, -pente, 0], d }],
      hauteurs: [y0, y1],
    })
  }
  return res
}

export function solidesPassages(v: Vehicule, jeu: number): Solide[] {
  const r = v.passagesRoue
  if (!r) return []
  const k = jeu - CONTACT
  return [-1, 1].map((s) => ({
    faces: [
      { n: [s, 0, 0], d: v.chargement.largeur / 2 - r.largeur - k }, { n: [0, -1, 0], d: -r.hauteur - k },
      { n: [0, 0, 1], d: r.z - r.longueur / 2 - k }, { n: [0, 0, -1], d: -r.z - r.longueur / 2 - k },
    ],
    hauteurs: [],
  }))
}

function couper(poly: Point[], a: number, b: number, d: number): Point[] {
  const res: Point[] = []
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length]
    const fp = a * p[0] + b * p[1] - d, fq = a * q[0] + b * q[1] - d
    if (fp >= 0) res.push(p)
    if (fp >= 0 !== fq >= 0) { const t = fp / (fp - fq); res.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]) }
  })
  return res
}

/**
 * Parties d'une boîte que les solides occupent, projetées dans le plan (au, av) et mesurées depuis son coin minimal.
 * `m` place la boîte, centrée sur l'origine, dans l'aménagement.
 */
export function empreintes(m: Matrix4, taille: V3, axe: Piece['axe'], solides: Solide[], marge = 0): Point[][] {
  const [au, av] = axesPlan(axe)
  const base = [0, 1, 2].map((k) => new Vector3().setFromMatrixColumn(m, k))
  const centre = new Vector3().setFromMatrixPosition(m)
  const l = taille[au], h = taille[av], e = taille[axe]
  const res: Point[][] = []
  for (const s of solides) {
    const coupes = [-e / 2, e / 2]
    // Une pièce à plat peut rencontrer la paroi au milieu de son épaisseur, là où le profil change.
    if (Math.abs(base[axe].y) > 0.05) for (const y of s.hauteurs) { const t = (y - centre.y) / base[axe].y; if (Math.abs(t) < e / 2) coupes.push(t) }
    for (const t of coupes) {
      let poly: Point[] = [[-marge, -marge], [l + marge, -marge], [l + marge, h + marge], [-marge, h + marge]]
      for (const f of s.faces) {
        const n = new Vector3(...f.n)
        const a = n.dot(base[au]), b = n.dot(base[av])
        poly = couper(poly, a, b, f.d - n.dot(centre) - n.dot(base[axe]) * t + (a * l + b * h) / 2)
        if (poly.length < 3) break
      }
      if (poly.length > 2 && aire(poly) > 1) res.push(poly)
    }
  }
  return res
}

export const touche = (m: Matrix4, taille: V3, solides: Solide[]) => empreintes(m, taille, 1, solides).length > 0

const arrondi = (x: number) => Math.round(x * 10) / 10

/** Arrondit au dixième et retire les points doublés ou alignés. */
function simplifier(poly: Point[]): Point[] {
  let p = poly.map(([x, y]): Point => [arrondi(x), arrondi(y)])
  for (let encore = true; encore && p.length > 3;) {
    encore = false
    for (let i = 0; i < p.length; i++) {
      const a = p[(i + p.length - 1) % p.length], b = p[i], c = p[(i + 1) % p.length]
      const base = Math.hypot(c[0] - a[0], c[1] - a[1])
      const ecart = base < 0.2 ? 0 : Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (b[0] - a[0]) * (c[1] - a[1])) / base
      if (ecart < 0.2 || Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.3) { p = p.filter((_, k) => k !== i); encore = true; break }
    }
  }
  return p
}

/**
 * polygon-clipping échoue parfois sur des bords presque confondus. Les formes sont donc calées sur une grille au vingtième
 * de millimètre et, si cela ne suffit pas, grossies d'un cheveu : on retire alors un peu trop, jamais trop peu.
 */
function soustraire(base: Point[], retires: Point[][]): Polygon[] {
  const formes = (marge: number) => {
    const vues = new Map<string, Polygon>()
    for (const r of retires) {
      const cu = r.reduce((s, p) => s + p[0], 0) / r.length, cv = r.reduce((s, p) => s + p[1], 0) / r.length
      const q = r.map(([u, v]): Point => [Math.round((u + Math.sign(u - cu) * marge) * 20) / 20, Math.round((v + Math.sign(v - cv) * marge) * 20) / 20])
      if (aire(q) > 0.5) vues.set(q.join(' '), [q])
    }
    return [...vues.values()]
  }
  for (const marge of [0, 0.05, 0.1, 0.15, 0.2, 0.3]) try { return polygonClipping.difference([base], ...formes(marge)) } catch { /* essai suivant */ }
  // Dernier recours, une forme après l'autre. Ce qui resterait dans la paroi est signalé par les contrôles de placement.
  let reste: Polygon[] = [[base]]
  for (const f of formes(0.1)) try { reste = polygonClipping.difference(reste, f) } catch { console.error('Forme impossible à soustraire', f) }
  return reste
}

/** Plus grand morceau restant d'un rectangle, ou null s'il ne reste rien. */
export function reste(l: number, h: number, retires: Point[][]): Point[] | null {
  const r = soustraire([[0, 0], [l, 0], [l, h], [0, h]], retires)
  const morceaux = r.map((p) => simplifier(p[0].slice(0, -1) as Point[])).filter((p) => p.length > 2).sort((a, b) => aire(b) - aire(a))
  return morceaux[0] ?? null
}

/** Forme pleine d'un panneau, trous déduits. */
export function formePanneau(l: number, h: number, decoupes: Decoupe[], contour?: Point[]): Polygon[] {
  let forme: Polygon[] = [[contour ?? [[0, 0], [l, 0], [l, h], [0, h]]]]
  for (const d of decoupes) {
    const trou: Point[] = d.forme === 'rect'
      ? [[d.u, d.v], [d.u + d.l, d.v], [d.u + d.l, d.v + d.h], [d.u, d.v + d.h]]
      : Array.from({ length: 48 }, (_, i): Point => [d.u + (Math.cos((i * Math.PI) / 24) * d.l) / 2, d.v + (Math.sin((i * Math.PI) / 24) * d.l) / 2])
    try { forme = polygonClipping.difference(forme, [trou]) } catch { /* découpe dégénérée : ignorée */ }
  }
  return forme
}

export const aireForme = (f: Polygon[]) => f.reduce((s, [ext, ...trous]) => s + aire(ext as Point[]) - trous.reduce((t, x) => t + aire(x as Point[]), 0), 0)

/** Sommets d'une pièce, centrés sur elle ; un panneau recoupé suit son contour. */
export function sommets(p: Piece): Vector3[] {
  const [au, av] = axesPlan(p.axe)
  const plan: Point[] = p.contour ?? [[0, 0], [p.taille[au], 0], [p.taille[au], p.taille[av]], [0, p.taille[av]]]
  return plan.flatMap(([u, v]) => [-0.5, 0.5].map((t) =>
    new Vector3().setComponent(au, u - p.taille[au] / 2).setComponent(av, v - p.taille[av] / 2).setComponent(p.axe, t * p.taille[p.axe])))
}

/** Vrai si la forme réelle d'un panneau recoupé entre dans un des solides. */
export function contourTouche(m: Matrix4, p: Piece, solides: Solide[]): boolean {
  return empreintes(m, p.taille, p.axe, solides).some((e) => {
    try { return aireForme(polygonClipping.intersection([p.contour!], [e])) > 30 } catch { return false }
  })
}
