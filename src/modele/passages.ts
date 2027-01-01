// Où l'on passe dans le van : largeur du chemin jusqu'à chaque endroit du plancher, et place libre dans les portes.
import { dehors } from './exterieur'
import { pointsPieces, dedans, enveloppe } from './comparaison'
import { boitesPassages, largeurA, largeurEntre } from './controles'
import { vehiculeNu } from './habillage'
import type { Instance, Point, Portes, Vehicule } from './types'

const PAS = 10
/** Épaisseur donnée à la paroi : elle sépare l'intérieur de l'extérieur, sauf au droit d'une porte. */
const PAROI = 80
const DEHORS = 600
/** Entre ces hauteurs, un obstacle empêche de passer : plus bas on l'enjambe, plus haut on passe dessous ou à côté. */
const BAS = 100, HAUT = 800

export type NomPorte = 'laterale' | 'arriere'

/** Portes du véhicule ; null quand rien ne permet de les connaître. */
export function portesDe(v: Vehicule): Portes | null {
  if (v.habille) {
    // Isoler ne change pas l'ouverture, mais le plancher fini monte devant elle.
    const nu = vehiculeNu(v), p = portesDe(nu), monte = v.chargement.position.y - nu.chargement.position.y
    return p && { ...(p.laterale && { laterale: { ...p.laterale, hauteur: p.laterale.hauteur - monte } }), ...(p.arriere && { arriere: { ...p.arriere, hauteur: p.arriere.hauteur - monte } }) }
  }
  // Banquette relevée, les portes latérales ne donnent plus sur la place à aménager.
  if (v.portes) return v.banquette?.relevee ? { arriere: v.portes.arriere } : v.portes
  const c = v.chargement, m = v.maquette
  if (!m) return null
  // Comme dans la maquette dessinée : la porte latérale est à droite et commence contre la cabine.
  return {
    ...(m.porteLaterale && { laterale: { largeur: m.porteLaterale, hauteur: c.hauteur * 0.94, cote: 'droite' as const, z: c.longueur / 2 - m.porteLaterale / 2 } }),
    arriere: { largeur: Math.min(largeurA(v, 0), largeurA(v, c.hauteur * 0.9)) * 0.95, hauteur: c.hauteur * 0.94 },
  }
}

/** Nom des portes de ce véhicule : un van a une porte coulissante et deux battants, une voiture deux portes latérales et un hayon. */
export function nomsPortes(v: Vehicule): Record<NomPorte, { nom: string; ouverte: string; bouchee: string }> {
  const p = v.portes
  return {
    laterale: p?.laterale?.battante
      ? { nom: 'les portes latérales', ouverte: 'Portes latérales ouvertes', bouchee: 'Les portes latérales sont bouchées' }
      : { nom: 'la porte latérale', ouverte: 'Porte latérale ouverte', bouchee: 'La porte latérale est bouchée' },
    arriere: p?.arriere?.hayon
      ? { nom: 'le hayon', ouverte: 'Hayon ouvert', bouchee: 'Le hayon est bouché' }
      : { nom: 'les portes arrière', ouverte: 'Portes arrière ouvertes', bouchee: 'Les portes arrière sont bouchées' },
  }
}

/** Côté d'une porte latérale sur l'axe x : la droite du véhicule est vers les x négatifs. */
export const signePorte = (l: NonNullable<Portes['laterale']>) => (l.cote === 'droite' ? -1 : 1)

/** Distance de chaque case à l'obstacle le plus proche, en cases (transformée exacte, ligne puis colonne). */
function distances(pris: Uint8Array, nx: number, nz: number): Float64Array {
  const GRAND = 1e9, f = Float64Array.from(pris, (p) => (p ? 0 : GRAND))
  const n = Math.max(nx, nz), v = new Int32Array(n), z = new Float64Array(n + 1), g = new Float64Array(n)
  const passe = (debut: number, pas: number, long: number) => {
    let k = 0
    for (let q = 0; q < long; q++) g[q] = f[debut + q * pas]
    v[0] = 0; z[0] = -Infinity; z[1] = Infinity
    for (let q = 1; q < long; q++) {
      let s = 0
      for (;;) { s = (g[q] + q * q - g[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); if (s > z[k] || k === 0) break; k-- }
      if (s <= z[k]) { v[k] = q; z[k + 1] = Infinity; continue }
      v[++k] = q; z[k] = s; z[k + 1] = Infinity
    }
    for (let q = 0, j = 0; q < long; q++) { while (z[j + 1] < q) j++; f[debut + q * pas] = (q - v[j]) ** 2 + g[v[j]] }
  }
  for (let j = 0; j < nz; j++) passe(j * nx, 1, nx)
  for (let i = 0; i < nx; i++) passe(i, nx, nz)
  return f.map(Math.sqrt)
}

export interface Circulation {
  /** Largeur du passage le plus étroit entre l'extérieur et ce point, en mm ; 0 si le point est pris. */
  largeurJusqua(x: number, z: number): number
  /** Vrai si un meuble, une paroi ou un passage de roue occupe ce point. */
  pris(x: number, z: number): boolean
  /** Largeur dans laquelle on entre par cette porte. */
  entree(porte: NomPorte): number
}

/** `ouvertes` : portes par lesquelles on peut entrer. Sans portes connues, tout l'arrière est ouvert. */
export function circulation(instances: Instance[], v: Vehicule, ouvertes: NomPorte[] = ['laterale', 'arriere']): Circulation {
  const c = v.chargement, portes = portesDe(v)
  const haut = Math.min(HAUT, c.hauteur), l = largeurEntre(v, BAS, haut), L = c.longueur
  const x0 = -l / 2 - DEHORS, z0 = -L / 2 - DEHORS
  const nx = Math.round((l + 2 * DEHORS) / PAS), nz = Math.round((L + DEHORS + PAROI) / PAS)
  const X = (i: number) => x0 + (i + 0.5) * PAS, Z = (j: number) => z0 + (j + 0.5) * PAS
  const lat = ouvertes.includes('laterale') ? portes?.laterale : undefined
  const demiArriere = !ouvertes.includes('arriere') ? 0 : portes ? (portes.arriere?.largeur ?? 0) / 2 : l / 2
  const pris = new Uint8Array(nx * nz)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = X(i), z = Z(j), dx = Math.abs(x) - l / 2, dz = -L / 2 - z
    // La cabine ferme l'avant ; dehors, on ne longe pas le van plus loin que la zone de chargement.
    if (z > L / 2) { pris[j * nx + i] = 1; continue }
    if (dx > PAROI || dz > PAROI || (dx <= 0 && dz <= 0)) continue
    const parLateral = lat && dz <= 0 && Math.sign(x) === signePorte(lat) && Math.abs(z - lat.z) <= lat.largeur / 2
    const parArriere = dx <= 0 && Math.abs(x) <= demiArriere
    if (!parLateral && !parArriere) pris[j * nx + i] = 1
  }
  const caseDe = (x: number, z: number) => { const i = Math.floor((x - x0) / PAS), j = Math.floor((z - z0) / PAS); return i >= 0 && j >= 0 && i < nx && j < nz ? j * nx + i : -1 }
  const couvrir = (pts: Point[]) => {
    const h = enveloppe(pts)
    if (h.length < 3) return
    const xs = h.map((p) => p[0]), zs = h.map((p) => p[1])
    for (let j = Math.max(0, Math.floor((Math.min(...zs) - z0) / PAS)); j < nz && Z(j) <= Math.max(...zs); j++)
      for (let i = Math.max(0, Math.floor((Math.min(...xs) - x0) / PAS)); i < nx && X(i) <= Math.max(...xs); i++)
        if (dedans(h, X(i), Z(j))) pris[j * nx + i] = 1
    // Une planche plus fine qu'une case passerait entre deux centres : on suit alors son milieu.
    const [n, dx, dz] = h.reduce((m, q, k) => { const r = h[(k + 1) % h.length], n = Math.hypot(r[0] - q[0], r[1] - q[1]); return n > m[0] ? [n, (r[0] - q[0]) / n, (r[1] - q[1]) / n] : m }, [0, 1, 0])
    const le = h.map((q) => q[0] * dx + q[1] * dz), tr = h.map((q) => q[1] * dx - q[0] * dz), milieu = (Math.min(...tr) + Math.max(...tr)) / 2
    if (n && Math.max(...tr) - Math.min(...tr) < PAS * 1.5) for (let t = Math.min(...le); t <= Math.max(...le); t += PAS / 2) { const c = caseDe(t * dx - milieu * dz, t * dz + milieu * dx); if (c >= 0) pris[c] = 1 }
  }
  for (const { centre: [x, , z], taille: [a, , b] } of boitesPassages(v)) couvrir([[x - a / 2, z - b / 2], [x + a / 2, z - b / 2], [x + a / 2, z + b / 2], [x - a / 2, z + b / 2]])
  for (const i of instances) if (!dehors(i.meuble)) for (const { points } of pointsPieces(i)) {
    const ys = points.map((p) => p.y)
    if (Math.min(...ys) < haut && Math.max(...ys) > BAS) couvrir(points.map((p) => [p.x, p.z]))
  }

  // Le chemin le plus large vers chaque case : on avance des cases les plus dégagées aux plus serrées.
  const d = distances(pris, nx, nz), chemin = new Float64Array(nx * nz)
  const seaux: number[][] = []
  const ranger = (k: number, w: number) => { if (w > chemin[k]) { chemin[k] = w; (seaux[Math.floor(w)] ??= []).push(k) } }
  for (let i = 0; i < nx; i++) ranger(i, d[i])
  for (let s = seaux.length - 1; s >= 0; s--) while (seaux[s]?.length) {
    const k = seaux[s].pop()!, w = chemin[k], i = k % nx, j = (k - i) / nx
    if (Math.floor(w) !== s) continue
    if (i) ranger(k - 1, Math.min(w, d[k - 1]))
    if (i < nx - 1) ranger(k + 1, Math.min(w, d[k + 1]))
    if (j) ranger(k - nx, Math.min(w, d[k - nx]))
    if (j < nz - 1) ranger(k + nx, Math.min(w, d[k + nx]))
  }
  const mm = (w: number) => Math.max(0, 2 * w - 1) * PAS
  const largeurJusqua = (x: number, z: number) => { const k = caseDe(x, z); return k < 0 ? 0 : mm(chemin[k]) }
  return {
    largeurJusqua,
    pris: (x, z) => { const k = caseDe(x, z); return k < 0 || !!pris[k] },
    entree(porte) {
      let mieux = 0
      const voir = (x: number, z: number) => { mieux = Math.max(mieux, largeurJusqua(x, z)) }
      // À 250 mm derrière la porte, on est entré.
      if (porte === 'laterale') {
        if (lat) for (let z = lat.z - lat.largeur / 2; z <= lat.z + lat.largeur / 2; z += 20) voir(signePorte(lat) * (l / 2 - 250), z)
      } else for (let x = -demiArriere; x <= demiArriere; x += 20) voir(x, -L / 2 + 250)
      return mieux
    },
  }
}

const CASE = 20
export interface Fenetre { largeur: number; hauteur: number }

/**
 * Place libre dans une porte, sur 300 mm de profondeur derrière elle : le plus grand passage dont le bas est à moins de 900 mm
 * du plancher, et ce qui l'encombre.
 */
export function ouvertureLibre(instances: Instance[], v: Vehicule, porte: NomPorte): { libre: Fenetre | null; gene: string[] } {
  const p = portesDe(v)?.[porte], c = v.chargement
  if (!p) return { libre: null, gene: [] }
  const lat = porte === 'laterale' ? portesDe(v)!.laterale! : null
  const centre = lat ? lat.z : 0, demi = p.largeur / 2, H = Math.min(p.hauteur, c.hauteur)
  const nu = Math.floor(p.largeur / CASE), nv = Math.floor(H / CASE)
  const pris = new Uint8Array(nu * nv), gene = new Set<string>()
  for (const i of instances) if (!dehors(i.meuble)) for (const { points } of pointsPieces(i)) {
    const bord = (f: (q: (typeof points)[number]) => number): [number, number] => { const l = points.map(f); return [Math.min(...l), Math.max(...l)] }
    const [y0, y1] = bord((q) => q.y), [u0, u1] = bord((q) => (lat ? q.z : q.x) - centre + demi)
    // Profondeur derrière la porte, comptée depuis la paroi à la hauteur de la pièce.
    const paroi = lat ? largeurA(v, Math.min(c.hauteur, (y0 + y1) / 2)) / 2 : c.longueur / 2
    const [, pres] = bord((q) => (lat ? signePorte(lat) * q.x : -q.z))
    if (pres < paroi - 300) continue
    // Au moins une case, même pour une planche plus fine qu'elle ; aucune hors de la porte.
    const cases = (p0: number, p1: number, n: number) => { const a = Math.ceil(p0 / CASE - 0.5), b = Math.floor(p1 / CASE - 0.5), m = Math.floor((p0 + p1) / 2 / CASE); return a <= b ? [Math.max(0, a), Math.min(n - 1, b)] : m >= 0 && m < n ? [m, m] : [0, -1] }
    const [a, b] = cases(u0, u1, nu), [e, f] = cases(y0, y1, nv)
    if (a <= b && e <= f) gene.add(i.id)
    for (let y = e; y <= f; y++) for (let u = a; u <= b; u++) pris[y * nu + u] = 1
  }
  // Le meilleur passage est celui dont le plus petit côté est le plus grand.
  let libre: Fenetre | null = null
  const sous = new Int32Array(nu)
  for (let y = 0; y < nv; y++) {
    for (let u = 0; u < nu; u++) sous[u] = pris[y * nu + u] ? 0 : sous[u] + 1
    for (let u = 0; u < nu; u++) for (let k = u, h = Infinity; k < nu; k++) {
      h = Math.min(h, sous[k])
      if (!h) break
      if ((y + 1 - h) * CASE > 900) continue
      const f = { largeur: (k - u + 1) * CASE, hauteur: h * CASE }, note = (q: Fenetre) => Math.min(q.largeur, q.hauteur) * 1e4 + Math.max(q.largeur, q.hauteur)
      if (!libre || note(f) > note(libre)) libre = f
    }
  }
  return { libre, gene: [...gene] }
}
