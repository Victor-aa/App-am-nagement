// Calcul de flexion : une planche posée sur des appuis quelconques (éléments finis de plaque mince) et une barre sur plusieurs appuis.
// Unités : mm, N, MPa (N/mm²).

/** Zone d'appui ou de charge, dans le plan de la planche. */
export interface Zone { u0: number; u1: number; v0: number; v1: number }
/** Tasseau ou bandeau qui raidit la planche ; `appuis` : ce qui le porte lui-même. */
export interface Raidisseur { long: 'u' | 'v'; pos: number; de: number; a: number; EI: number; appuis: [number, number][] }
export interface Plaque {
  l: number
  h: number
  /** Rigidité de flexion et de torsion, par mm de largeur. */
  D: number
  DT: number
  nu: number
  appuis: Zone[]
  raidisseurs: Raidisseur[]
  /** Vrai là où il y a du bois. */
  plein: (u: number, v: number) => boolean
  /** Bords d'ouvertures : la grille y passe. */
  reperes: { u: number[]; v: number[] }
}
export interface Effet {
  fleche: number
  /** Distance entre les appuis de part et d'autre du point qui descend le plus. */
  portee: number
  /** Moment par mm de largeur. */
  moment: number
  /** Moment dans chaque raidisseur. */
  raidisseurs: number[]
}

/** Deux lignes de grille plus proches n'en font qu'une. */
const FUSION = 12

/** Matrice bande symétrique, factorisée une fois pour plusieurs chargements. */
class Bande {
  private m: Float64Array
  constructor(readonly n: number, readonly b: number) { this.m = new Float64Array(n * (b + 1)) }
  ajouter(i: number, j: number, x: number) { if (i >= j) this.m[i * (this.b + 1) + this.b - (i - j)] += x }
  bloquer(i: number, raideur: number) { this.m[i * (this.b + 1) + this.b] += raideur }
  /** Faux si la structure ne tient pas. */
  factoriser(): boolean {
    const { m, n, b } = this, w = b + 1
    for (let i = 0; i < n; i++) {
      const depart = m[i * w + b]
      for (let j = Math.max(0, i - b); j <= i; j++) {
        let s = m[i * w + b - (i - j)]
        for (let k = Math.max(0, i - b, j - b); k < j; k++) s -= m[i * w + b - (i - k)] * m[j * w + b - (j - k)]
        if (i === j) { if (!(s > depart * 1e-9)) return false; m[i * w + b] = Math.sqrt(s) } else m[i * w + b - (i - j)] = s / m[j * w + b]
      }
    }
    return true
  }
  resoudre(f: Float64Array): Float64Array {
    const { m, n, b } = this, w = b + 1, x = Float64Array.from(f)
    for (let i = 0; i < n; i++) { for (let k = Math.max(0, i - b); k < i; k++) x[i] -= m[i * w + b - (i - k)] * x[k]; x[i] /= m[i * w + b] }
    for (let i = n - 1; i >= 0; i--) { x[i] /= m[i * w + b]; for (let k = Math.max(0, i - b); k < i; k++) x[k] -= m[i * w + b - (i - k)] * x[i] }
    return x
  }
}

function lignes(fin: number, imposees: number[], n: number): number[] {
  const l = [0, fin]
  for (const x of [...imposees].sort((a, b) => a - b)) if (x > 0 && x < fin && l.every((y) => Math.abs(x - y) > FUSION)) l.push(x)
  l.sort((a, b) => a - b)
  return l.flatMap((x, i) => { if (!i) return [x]; const k = Math.max(1, Math.round(((x - l[i - 1]) * n) / fin)); return Array.from({ length: k }, (_, j) => l[i - 1] + ((x - l[i - 1]) * (j + 1)) / k) })
}
const proche = (l: number[], x: number) => l.reduce((m, y, i) => (Math.abs(y - x) < Math.abs(l[m] - x) ? i : m), 0)
/** Lignes où s'appliquer sur un appui : son milieu s'il est étroit, ses deux bords sinon. */
const lignesAppui = (a: number, b: number) => (b - a > 60 ? [a, b] : [(a + b) / 2])

const inverser = (a: number[][]): number[][] => {
  const n = a.length, m = a.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let i = c + 1; i < n; i++) if (Math.abs(m[i][c]) > Math.abs(m[p][c])) p = i
    ;[m[c], m[p]] = [m[p], m[c]]
    const d = m[c][c]
    m[c] = m[c].map((x) => x / d)
    for (let i = 0; i < n; i++) if (i !== c && m[i][c]) { const f = m[i][c]; m[i] = m[i].map((x, k) => x - f * m[c][k]) }
  }
  return m.map((r) => r.slice(n))
}

/* Élément rectangulaire à 12 inconnues : descente et deux pentes à chaque coin. Coordonnées réduites x, y de 0 à 1. */
const PUISSANCES = [[0, 0], [1, 0], [0, 1], [2, 0], [1, 1], [0, 2], [3, 0], [2, 1], [1, 2], [0, 3], [3, 1], [1, 3]]
const COINS = [[0, 0], [1, 0], [0, 1], [1, 1]]
const mono = (x: number, y: number, dx: number, dy: number) => PUISSANCES.map(([p, q]) => {
  const f = (a: number, d: number) => (d === 0 ? 1 : d === 1 ? a : a * (a - 1))
  return p < dx || q < dy ? 0 : f(p, dx) * f(q, dy) * x ** (p - dx) * y ** (q - dy)
})
const FORME = inverser(COINS.flatMap(([x, y]) => [mono(x, y, 0, 0), mono(x, y, 1, 0), mono(x, y, 0, 1)]))
/** Courbures (selon u, selon v, torsion) en un point, pour les 12 inconnues d'un élément a × b. */
function courbures(x: number, y: number, a: number, b: number): number[][] {
  const echelle = [1, a, b]
  return [[2, 0, 1 / (a * a)], [0, 2, 1 / (b * b)], [1, 1, 2 / (a * b)]].map(([dx, dy, k]) => {
    const m = mono(x, y, dx, dy)
    return Array.from({ length: 12 }, (_, j) => -k * echelle[j % 3] * m.reduce((s, v, i) => s + v * FORME[i][j], 0))
  })
}
const GAUSS = [[0.5 - Math.sqrt(0.15), 5 / 18], [0.5, 8 / 18], [0.5 + Math.sqrt(0.15), 5 / 18]]

export class PlaqueAppuyee {
  private us: number[]
  private vs: number[]
  private k: Bande
  private fixe: boolean[]
  private actif: boolean[]
  private elements: { i: number; j: number; a: number; b: number }[] = []
  readonly stable: boolean
  constructor(private p: Plaque) {
    const { l, h, appuis, raidisseurs, reperes } = p
    const ru = raidisseurs.filter((r) => r.long === 'v').map((r) => r.pos), rv = raidisseurs.filter((r) => r.long === 'u').map((r) => r.pos)
    const zu = appuis.filter((z) => z.u1 - z.u0 < l * 0.8), zv = appuis.filter((z) => z.v1 - z.v0 < h * 0.8)
    this.us = lignes(l, [...zu.flatMap((z) => lignesAppui(z.u0, z.u1)), ...ru, ...reperes.u], 16)
    this.vs = lignes(h, [...zv.flatMap((z) => lignesAppui(z.v0, z.v1)), ...rv, ...reperes.v], 10)
    // La bande suit le nombre de lignes en v : la numérotation avance d'abord selon v.
    const nu = this.us.length, nv = this.vs.length, n = nu * nv
    this.k = new Bande(3 * n, 3 * (nv + 1) + 2)
    this.fixe = new Array(n).fill(false)
    this.actif = new Array(n).fill(false)
    const cache = new Map<string, number[][]>()
    for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) {
      const a = this.us[i + 1] - this.us[i], b = this.vs[j + 1] - this.vs[j]
      if (!p.plein(this.us[i] + a / 2, this.vs[j] + b / 2)) continue
      const cle = `${a.toFixed(2)}|${b.toFixed(2)}`
      let ke = cache.get(cle)
      if (!ke) cache.set(cle, (ke = this.raideur(a, b)))
      const ddl = this.ddl(i, j)
      for (let r = 0; r < 12; r++) for (let c = 0; c < 12; c++) this.k.ajouter(ddl[r], ddl[c], ke[r][c])
      for (const d of ddl) this.actif[Math.floor(d / 3)] = true
      this.elements.push({ i, j, a, b })
    }
    const bloquer = (z: Zone) => {
      const dans = (l: number[], a: number, b: number) => { const s = lignesAppui(a, b), k = s.map((x) => proche(l, x)); return l.map((x, i) => i).filter((i) => k.includes(i) || (l[i] >= a - 1 && l[i] <= b + 1)) }
      for (const i of dans(this.us, z.u0, z.u1)) for (const j of dans(this.vs, z.v0, z.v1)) this.fixe[i * nv + j] = true
    }
    appuis.forEach(bloquer)
    for (const r of raidisseurs) {
      const s = r.long === 'u' ? this.us : this.vs, t = proche(r.long === 'u' ? this.vs : this.us, r.pos)
      const noeud = (k: number) => (r.long === 'u' ? k * nv + t : t * nv + k)
      for (let k = 0; k < s.length - 1; k++) {
        if (s[k] < r.de - FUSION || s[k + 1] > r.a + FUSION || !this.actif[noeud(k)] || !this.actif[noeud(k + 1)]) continue
        const d = r.long === 'u' ? 1 : 2, x = [3 * noeud(k), 3 * noeud(k) + d, 3 * noeud(k + 1), 3 * noeud(k + 1) + d], ke = barre(r.EI, s[k + 1] - s[k])
        for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) this.k.ajouter(x[a], x[b], ke[a][b])
      }
      for (const [a, b] of r.appuis) bloquer(r.long === 'u' ? { u0: a, u1: b, v0: r.pos, v1: r.pos } : { u0: r.pos, u1: r.pos, v0: a, v1: b })
    }
    for (let i = 0; i < n; i++) {
      if (!this.actif[i]) for (const d of [0, 1, 2]) this.k.bloquer(3 * i + d, 1)
      else if (this.fixe[i]) this.k.bloquer(3 * i, p.D * 1e3)
    }
    this.stable = this.k.factoriser()
  }

  private ddl(i: number, j: number) {
    const nv = this.vs.length
    return COINS.flatMap(([x, y]) => { const q = 3 * ((i + x) * nv + j + y); return [q, q + 1, q + 2] })
  }
  private moments(c: number[]) {
    const { D, DT, nu } = this.p
    return [D * (c[0] + nu * c[1]), D * (c[1] + nu * c[0]), DT * c[2]]
  }
  private raideur(a: number, b: number) {
    const k = Array.from({ length: 12 }, () => new Array<number>(12).fill(0))
    for (const [x, px] of GAUSS) for (const [y, py] of GAUSS) {
      const B = courbures(x, y, a, b), M = Array.from({ length: 12 }, (_, j) => this.moments(B.map((r) => r[j])))
      for (let r = 0; r < 12; r++) for (let c = 0; c < 12; c++) k[r][c] += px * py * a * b * (B[0][r] * M[c][0] + B[1][r] * M[c][1] + B[2][r] * M[c][2])
    }
    return k
  }

  /** `charges` : pression en N/mm² sur une zone ; hors du bois, elle se reporte sur ce qui reste. */
  charger(charges: { zone: Zone; force: number }[]): Effet {
    const nv = this.vs.length, f = new Float64Array(3 * this.us.length * nv)
    for (const { zone: z, force } of charges) {
      const parts = this.elements.map(({ i, j, a, b }) =>
        Math.max(0, Math.min(z.u1, this.us[i] + a) - Math.max(z.u0, this.us[i])) * Math.max(0, Math.min(z.v1, this.vs[j] + b) - Math.max(z.v0, this.vs[j])))
      const s = parts.reduce((x, y) => x + y, 0)
      if (s) this.elements.forEach(({ i, j, a, b }, e) => {
        if (!parts[e]) return
        // Centre de la part chargée, partagé entre les quatre coins.
        const x = ((Math.min(z.u1, this.us[i] + a) + Math.max(z.u0, this.us[i])) / 2 - this.us[i]) / a, y = ((Math.min(z.v1, this.vs[j] + b) + Math.max(z.v0, this.vs[j])) / 2 - this.vs[j]) / b
        for (const [cx, cy] of COINS) f[3 * ((i + cx) * nv + j + cy)] += ((force * parts[e]) / s) * (cx ? x : 1 - x) * (cy ? y : 1 - y)
      })
    }
    const w = this.k.resoudre(f)
    let pire = 0
    for (let i = 0; i < this.actif.length; i++) if (this.actif[i] && Math.abs(w[3 * i]) > Math.abs(w[3 * pire])) pire = i
    // Moments aux coins des éléments, moyennés entre voisins.
    const somme = new Map<number, [number, number, number]>()
    for (const { i, j, a, b } of this.elements) {
      const d = this.ddl(i, j).map((q) => w[q])
      COINS.forEach(([x, y], c) => {
        const m = this.moments(courburesCoin(c, a, b).map((r) => r.reduce((s, v, q) => s + v * d[q], 0))), q = (i + x) * nv + j + y, s = somme.get(q) ?? [0, 0, 0]
        somme.set(q, [s[0] + m[0], s[1] + m[1], s[2] + 1])
      })
    }
    const moment = Math.max(0, ...[...somme.values()].map(([a, b, n]) => Math.max(Math.abs(a), Math.abs(b)) / n))
    const raidisseurs = this.p.raidisseurs.map((r) => {
      const s = r.long === 'u' ? this.us : this.vs, t = proche(r.long === 'u' ? this.vs : this.us, r.pos), d = r.long === 'u' ? 1 : 2
      let max = 0
      for (let k = 0; k < s.length - 1; k++) {
        if (s[k] < r.de - FUSION || s[k + 1] > r.a + FUSION) continue
        const [a, b] = [k, k + 1].map((x) => 3 * (r.long === 'u' ? x * nv + t : t * nv + x))
        max = Math.max(max, ...momentsBarre(r.EI, s[k + 1] - s[k], [w[a], w[a + d], w[b], w[b + d]]))
      }
      return max
    })
    return { fleche: Math.abs(w[3 * pire]), portee: this.portee(Math.floor(pire / nv), pire % nv), moment, raidisseurs }
  }

  private portee(i: number, j: number): number {
    const nv = this.vs.length, u = this.us[i], v = this.vs[j]
    const autour = (l: number[], x: number, tenu: (k: number) => boolean) => {
      const f = l.filter((_, k) => tenu(k))
      return [Math.min(...f.filter((y) => y > x + 1).map((y) => y - x)), Math.min(...f.filter((y) => y < x - 1).map((y) => x - y))]
    }
    const [a, b] = autour(this.us, u, (k) => this.vs.some((y, q) => Math.abs(y - v) < 60 && this.fixe[k * nv + q]))
    const [c, d] = autour(this.vs, v, (k) => this.us.some((x, q) => Math.abs(x - u) < 60 && this.fixe[q * nv + k]))
    const l = Math.min(a + b, c + d)
    return Number.isFinite(l) ? l : Math.min(2 * Math.min(a, b, c, d), Math.max(this.p.l, this.p.h))
  }
}
const coins = new Map<string, number[][]>()
function courburesCoin(c: number, a: number, b: number) {
  const cle = `${c}|${a.toFixed(2)}|${b.toFixed(2)}`
  let r = coins.get(cle)
  if (!r) { if (coins.size > 4000) coins.clear(); coins.set(cle, (r = courbures(COINS[c][0], COINS[c][1], a, b))) }
  return r
}

const barre = (EI: number, l: number) => {
  const k = EI / l ** 3
  return [[12, 6 * l, -12, 6 * l], [6 * l, 4 * l * l, -6 * l, 2 * l * l], [-12, -6 * l, 12, -6 * l], [6 * l, 2 * l * l, -6 * l, 4 * l * l]].map((r) => r.map((x) => x * k))
}
/** Moments aux deux bouts d'un tronçon non chargé entre ses nœuds. */
const momentsBarre = (EI: number, l: number, [a, ta, b, tb]: number[]) =>
  [Math.abs((EI / (l * l)) * (6 * (b - a) - l * (4 * ta + 2 * tb))), Math.abs((EI / (l * l)) * (-6 * (b - a) + l * (2 * ta + 4 * tb)))]

/** Pire effet d'une charge étalée sur `etendue`, promenée le long d'une barre. `force` peut dépendre de l'endroit. Null si la barre ne tient pas. */
export function barreChargee(l: number, EI: number, appuis: [number, number][], etendue: number, force: (centre: number) => number): { fleche: number; portee: number; moment: number } | null {
  const points = appuis.flatMap(([a, b]) => lignesAppui(a, b)), xs = lignes(l, points, 40), n = xs.length
  const k = new Bande(2 * n, 3)
  for (let i = 0; i < n - 1; i++) { const ke = barre(EI, xs[i + 1] - xs[i]); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) k.ajouter(2 * i + r, 2 * i + c, ke[r][c]) }
  const fixes = new Set(points.map((x) => proche(xs, x)))
  for (const i of fixes) k.bloquer(2 * i, EI * 1e3)
  if (fixes.size < 2 || !k.factoriser()) return null
  const res = { fleche: 0, portee: 0, moment: 0 }
  const e = Math.min(etendue, l)
  for (let q = 0; q <= 24; q++) {
    const c = e / 2 + ((l - e) * q) / 24, f = new Float64Array(2 * n), p = force(c) / e
    if (!p) continue
    for (let i = 0; i < n - 1; i++) {
      const a = Math.max(xs[i], c - e / 2), b = Math.min(xs[i + 1], c + e / 2)
      if (b <= a) continue
      const t = ((a + b) / 2 - xs[i]) / (xs[i + 1] - xs[i])
      f[2 * i] += p * (b - a) * (1 - t); f[2 * i + 2] += p * (b - a) * t
    }
    const w = k.resoudre(f)
    let pire = 0
    for (let i = 0; i < n; i++) if (Math.abs(w[2 * i]) > Math.abs(w[2 * pire])) pire = i
    if (Math.abs(w[2 * pire]) > res.fleche) {
      const avant = Math.max(...[...fixes].filter((i) => i <= pire).map((i) => xs[i])), apres = Math.min(...[...fixes].filter((i) => i >= pire).map((i) => xs[i]))
      res.fleche = Math.abs(w[2 * pire])
      res.portee = Number.isFinite(avant + apres) ? apres - avant : 2 * Math.min(xs[pire] - avant, apres - xs[pire], l)
    }
    for (let i = 0; i < n - 1; i++) res.moment = Math.max(res.moment, ...momentsBarre(EI, xs[i + 1] - xs[i], [w[2 * i], w[2 * i + 1], w[2 * i + 2], w[2 * i + 3]]))
  }
  return res
}
