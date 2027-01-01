// Ce qui permet de comparer deux projets : place au sol, couchage, meubles propres à chacun, réglages qui faussent la comparaison.
import { dehors } from './exterieur'
import { instancesReelles } from './adaptation'
import { bilanEauGaz } from './eauGaz'
import { reglagesElectricite } from './electricite'
import { boitesPassages, largeurA, matriceInstance, matricePiece } from './controles'
import type { Courses } from './courses'
import { sommets } from './formes'
import { etatJour, etatNuit, montees, mouvements } from './ouvertures'
import { vehiculeNu } from './habillage'
import { bilanPoids, reglagesPoids } from './poids'
import type { Instance, Point, Projet } from './types'

export type Moment = 'jour' | 'nuit' | 'ouvert'

/** Même projet, lits repliés ou dépliés, ou tout ouvert. L'original n'est pas modifié. */
export const auMoment = (p: Projet, moment: Moment): Projet => ({
  ...p,
  instances: p.instances.map((i) => ({
    ...i, ouvert: Object.fromEntries((i.meuble.ouvertures ?? []).map((o) => [o.id, moment === 'ouvert' ? 1 : moment === 'nuit' ? etatNuit(o) : etatJour(o)])),
  })),
})

const PAS = 20
/** Un placard accroché plus haut ne prend pas de place au sol : 1 m, moins dans un van bas. */
const hauteurLibre = (p: Projet) => Math.min(1000, p.vehicule.chargement.hauteur * 0.6)
/** En dessous, on ne s'y tient pas : ce n'est pas un espace utile. */
export const PASSAGE_MIN = 400

export interface PlaceAuSol {
  /** m² de plancher sans rien au-dessus, jusqu'à hauteurLibre. */
  libre: number
  total: number
  /** Plus grand rectangle dégagé, en mm ; null si aucun n'atteint PASSAGE_MIN de côté. */
  espace: { longueur: number; largeur: number } | null
}

/** Points du meuble dans le véhicule, pièce par pièce, selon ce qui est ouvert. */
export function pointsPieces(i: Instance) {
  const mi = matriceInstance(i), mv = mouvements(i.meuble, i.ouvert)
  return i.meuble.pieces.map((piece) => {
    const m = mi.clone()
    const d = mv.get(piece.id)
    if (d) m.multiply(d)
    m.multiply(matricePiece(piece))
    return { piece, points: sommets(piece).map((s) => s.applyMatrix4(m)) }
  })
}

export function enveloppe(pts: Point[]): Point[] {
  const l = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const demi = (s: Point[]) => {
    const r: Point[] = []
    for (const p of s) {
      while (r.length > 1) {
        const [a, b] = [r[r.length - 2], r[r.length - 1]]
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 1e-6) break
        r.pop()
      }
      r.push(p)
    }
    return r.slice(0, -1)
  }
  return [...demi(l), ...demi(l.reverse())]
}

export const dedans = (h: Point[], x: number, z: number) => h.every((a, k) => {
  const b = h[(k + 1) % h.length]
  return (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]) >= 0
})

/** Plancher dégagé, vu de dessus, sur une grille de 20 mm. */
export function placeAuSol(projet: Projet): PlaceAuSol {
  const v = projet.vehicule, l = largeurA(v, 0), L = v.chargement.longueur
  const nx = Math.max(1, Math.round(l / PAS)), nz = Math.max(1, Math.round(L / PAS))
  const px = l / nx, pz = L / nz
  const haut = hauteurLibre(projet)
  const pris = new Uint8Array(nx * nz)
  const couvrir = (pts: Point[]) => {
    const h = enveloppe(pts)
    if (h.length < 3) return
    const xs = h.map((p) => p[0]), zs = h.map((p) => p[1])
    const borne = (a: number, n: number) => Math.min(n - 1, Math.max(0, a))
    for (let j = borne(Math.floor((Math.min(...zs) + L / 2) / pz), nz); j <= borne(Math.floor((Math.max(...zs) + L / 2) / pz), nz); j++)
      for (let i = borne(Math.floor((Math.min(...xs) + l / 2) / px), nx); i <= borne(Math.floor((Math.max(...xs) + l / 2) / px), nx); i++)
        if (dedans(h, (i + 0.5) * px - l / 2, (j + 0.5) * pz - L / 2)) pris[j * nx + i] = 1
  }
  for (const { centre: [x, , z], taille: [a, , b] } of boitesPassages(v)) couvrir([[x - a / 2, z - b / 2], [x + a / 2, z - b / 2], [x + a / 2, z + b / 2], [x - a / 2, z + b / 2]])
  for (const i of montees(instancesReelles(projet))) if (!dehors(i.meuble))
    for (const { points } of pointsPieces(i)) if (points.some((p) => p.y < haut)) couvrir(points.map((p) => [p.x, p.z]))

  // Plus grand rectangle libre : pour chaque rangée, hauteur libre au-dessus de chaque colonne.
  const libreSur = new Array<number>(nx).fill(0)
  let mieux: PlaceAuSol['espace'] = null, aire = 0, libres = 0
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) { const vide = !pris[j * nx + i]; libreSur[i] = vide ? libreSur[i] + 1 : 0; if (vide) libres++ }
    for (let i = 0; i < nx; i++) {
      let h = Infinity
      for (let k = i; k < nx && (h = Math.min(h, libreSur[k])) > 0; k++) {
        const a = (k - i + 1) * px, b = h * pz
        if (a * b > aire && Math.min(a, b) >= PASSAGE_MIN) { aire = a * b; mieux = { longueur: Math.max(a, b), largeur: Math.min(a, b) } }
      }
    }
  }
  const arrondi = (x: number) => Math.round(x / 10) * 10
  return {
    libre: (libres * px * pz) / 1e6, total: (l * L) / 1e6,
    espace: mieux && { longueur: arrondi(mieux.longueur), largeur: arrondi(mieux.largeur) },
  }
}

export interface Couchage { nom: string; longueur: number; largeur: number; /** Le grand côté suit la longueur du van. */ enLongueur: boolean }

/** Lits du projet, à leur taille une fois dépliés. */
export function couchages(projet: Projet): Couchage[] {
  return instancesReelles(auMoment(projet, 'nuit')).flatMap((i) => {
    const m = i.meuble
    // Une planche complète un lit, elle n'en est pas un.
    if (m.ouvertures?.some((o) => o.genre === 'table')) return []
    // Un matelas posé dessus compte déjà pour ce lit.
    if (projet.instances.some((x) => x.sur?.id === i.id)) return []
    if (!m.ouvertures?.some((o) => o.genre === 'lit') && !/\blit\b/i.test(m.nom) && !m.pieces.some((p) => /matelas/i.test(p.nom))) return []
    const toutes = pointsPieces(i)
    const mousse = toutes.filter(({ piece: p }) => p.genre === 'equipement' && /matelas|coussin|dossier/i.test(p.nom))
    const pts = (mousse.length ? mousse : toutes).flatMap((x) => x.points)
    if (!pts.length) return []
    const etendue = (f: (p: (typeof pts)[number]) => number) => { const l = pts.map(f); return Math.round(Math.max(...l) - Math.min(...l)) }
    const x = etendue((p) => p.x), z = etendue((p) => p.z)
    return [{ nom: m.nom, longueur: Math.max(x, z), largeur: Math.min(x, z), enLongueur: z >= x }]
  })
}

/** Meubles présents dans un projet et pas dans l'autre, à la même taille. */
export function meublesPropres(a: Projet, b: Projet): string[] {
  const cle = (i: Instance) => `${i.meuble.nom}, ${i.meuble.taille.map((t) => Math.round(t).toLocaleString('fr-FR')).join(' × ')} mm`
  const reste = b.instances.map(cle)
  return a.instances.map(cle).filter((c) => { const k = reste.indexOf(c); if (k >= 0) reste.splice(k, 1); return k < 0 })
}

/** Poids de ce qui est construit et installé, sans l'eau, les personnes ni les bagages. */
export const poidsAmenagement = (b: ReturnType<typeof bilanPoids>) =>
  b.parGenre.reduce((s, g) => s + (g.genre === 'meubles' || g.genre === 'equipements' || g.genre === 'ferrures' ? g.kg : 0), 0)

/** Réglages différents d'un projet à l'autre, qui changent les chiffres sans que l'aménagement y soit pour rien. */
export function reserves(a: Projet, b: Projet, courses?: [Courses, Courses]): string[] {
  const l: string[] = []
  const va = a.vehicule, vb = b.vehicule
  const interieur = (p: Projet) => { const v = vehiculeNu(p.vehicule); return JSON.stringify([v.chargement, v.passagesRoue]) }
  if (va.id !== vb.id) l.push('Les deux projets n’ont pas le même van.')
  else if (!!va.banquette?.relevee !== !!vb.banquette?.relevee) l.push('La banquette arrière est relevée dans un projet et rabattue dans l’autre : la place disponible n’est pas la même.')
  else if (interieur(a) !== interieur(b)) l.push('Les cotes du van ne sont pas les mêmes dans les deux projets : reporte tes mesures dans l’autre pour comparer à égalité.')
  if (JSON.stringify(va.habille?.choix) !== JSON.stringify(vb.habille?.choix)) l.push('L’isolation et l’habillage ne sont pas les mêmes : la place, le poids et le prix en dépendent.')
  const ra = reglagesPoids(a), rb = reglagesPoids(b)
  // L'habillage estimé suit la taille du van : il ne compte que pour un même van.
  if ((Object.keys(ra) as (keyof typeof ra)[]).some((k) => (k !== 'habillage' || va.id === vb.id) && ra[k] !== rb[k]))
    l.push('Les passagers, l’eau, les bagages ou l’habillage sont réglés différemment : la charge restante en dépend.')
  const jour = (p: Projet) => { const { mois, region, route } = reglagesElectricite(p); return JSON.stringify([mois, region, route]) }
  if (jour(a) !== jour(b)) l.push('Le mois, la région ou la route par jour sont réglés différemment : l’autonomie électrique en dépend.')
  const usage = (p: Projet) => { const g = bilanEauGaz(p); return JSON.stringify([g.eau, g.gaz].map((x) => x.map((y) => [y.nom, y.parJour]))) }
  if ((a.eauGaz || b.eauGaz) && usage(a) !== usage(b)) l.push('L’eau ou le gaz utilisés par jour ne sont pas les mêmes : leur autonomie en dépend.')
  if (courses) {
    const [pa, pb] = courses.map((c) => new Map(c.rayons.flatMap((r) => r.lignes).map((x) => [x.cle, x])))
    const autres = [...pa.values()].filter((x) => pb.has(x.cle) && pb.get(x.cle)!.prix !== x.prix).map((x) => x.nom)
    if (autres.length) l.push(`Certains articles n’ont pas le même prix dans les deux projets : ${autres.slice(0, 3).join(', ')}${autres.length > 3 ? ` et ${autres.length - 3} autre${autres.length > 4 ? 's' : ''}` : ''}.`)
  }
  return l
}
