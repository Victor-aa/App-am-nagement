// Volume de rangement : place vide où l'on peut mettre quelque chose, meuble par meuble, meubles fermés.
// Un tiroir se mesure dans sa caisse. Ailleurs, l'intérieur du meuble est coupé en petites boîtes entre ses planches ; une boîte
// compte si elle est entourée de planches, et si une porte, un couvercle ou un côté ouvert y donne accès.
import { Box3, Matrix4, Vector3 } from 'three'
import { instancesReelles } from './adaptation'
import { contenanceMeuble } from './contenance'
import { boitesPassages, largeurA, matriceInstance, matricePiece } from './controles'
import { dehors } from './exterieur'
import { fondDe } from './tiroirs'
import type { Instance, Meuble, Ouverture, Piece, Projet, V3, Vehicule } from './types'

export type GenreCase = 'tiroir' | 'ferme' | 'ouvert'
export interface Case { nom: string; genre: GenreCase; litres: number }
export interface RangementMeuble {
  id: string
  nom: string
  cases: Case[]
  litres: number
  /** L'utilisateur ne veut pas le compter. */
  exclu: boolean
  /** Place fermée de tous les côtés, qu'aucune porte ne dessert. */
  perdu: number
}
export interface BilanRangement {
  meubles: RangementMeuble[]
  /** Litres des meubles comptés. */
  total: number
  parGenre: Record<GenreCase, number>
  perdu: number
  /** Réfrigérateurs et glacières, à part du total. */
  frais: { id: string; nom: string; litres: number }[]
}

/** Un tiroir se remplit jusqu'à ses bords, ou jusqu'en haut s'il reste au moins cette place au-dessus. */
export const AU_DESSUS = 100
/** Un recoin plus étroit ou plus bas ne sert à rien : fentes, jeux, derrière d'un tiroir. */
const RECOIN: V3 = [60, 40, 60]
/** Le meuble est contre la paroi : on n'y passe pas la main. */
const COLLE = 100
/** Côté d'ouverture par lequel on peut ranger : 100 × 100 mm. */
const PASSAGE = 10_000
/** Lattes voisines plus proches que cela : elles forment un plateau. */
const JOUR_LATTES = 120
/** Profondeur de l'évier dessiné sous un plan de travail. */
const EVIER = 150
const FIN = 25

/** Meubles faits pour recevoir un appareil : seule leur partie en tiroirs se range. */
const NICHES = new Set(['frigo', 'toilettes', 'coffreroue'])
const FROID = /^(r[ée]frig|frigo|glaci[èe]re)/i

type Role = 'planche' | 'barre' | 'objet' | 'mobile' | 'paroi'
interface Solide {
  min: V3; max: V3; role: Role
  /** Forme exacte, quand ce n'est pas une boîte droite. */
  dans?: (q: Vector3) => boolean
  /** Porte ou couvercle qui donne accès. */
  acces?: string
}

function dansContour(c: [number, number][], u: number, v: number) {
  let r = false
  for (let i = 0, j = c.length - 1; i < c.length; j = i++)
    if (c[i][1] > v !== c[j][1] > v && u < ((c[j][0] - c[i][0]) * (v - c[i][1])) / (c[j][1] - c[i][1]) + c[i][0]) r = !r
  return r
}

/** Pièce dans le repère du meuble étudié. */
function solideDe(p: Piece, role: Role, m?: Matrix4): Solide {
  const mp = m ? m.clone().multiply(matricePiece(p)) : matricePiece(p)
  const b = new Box3(new Vector3(...p.taille).multiplyScalar(-0.5), new Vector3(...p.taille).multiplyScalar(0.5)).applyMatrix4(mp)
  const s: Solide = { min: b.min.toArray(), max: b.max.toArray(), role }
  const droit = mp.elements.slice(0, 11).every((x) => Math.abs(x) < 1e-4 || Math.abs(Math.abs(x) - 1) < 1e-4)
  if (droit && !p.contour) return s
  const inv = mp.clone().invert(), q = new Vector3(), [u, v] = p.axe === 0 ? [2, 1] : p.axe === 1 ? [0, 2] : [0, 1]
  s.dans = (x) => {
    q.copy(x).applyMatrix4(inv)
    return [0, 1, 2].every((a) => Math.abs(q.getComponent(a)) <= p.taille[a] / 2)
      && (!p.contour || dansContour(p.contour, q.getComponent(u) + p.taille[u] / 2, q.getComponent(v) + p.taille[v] / 2))
  }
  return s
}

const boite = (l: Solide[]): { min: V3; max: V3 } => ({
  min: [0, 1, 2].map((a) => Math.min(...l.map((s) => s.min[a]))) as V3, max: [0, 1, 2].map((a) => Math.max(...l.map((s) => s.max[a]))) as V3,
})
const croise = (a: { min: V3; max: V3 }, b: { min: V3; max: V3 }) => [0, 1, 2].every((k) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) > 0.5)

/** Coupe une boîte selon les bords des solides qu'elle contient ; `sol[c]` donne le solide qui occupe la case c, ou -1. */
function grille(min: V3, max: V3, solides: Solide[], fin: boolean) {
  const lignes = [0, 1, 2].map((a) => {
    const l = [min[a], max[a], ...solides.flatMap((s) => [s.min[a], s.max[a]])]
    if (fin) for (let x = min[a] + FIN; x < max[a]; x += FIN) l.push(x)
    return l.filter((x) => x >= min[a] && x <= max[a]).sort((x, y) => x - y).filter((x, k, t) => !k || x - t[k - 1] > 0.05)
  })
  const [nx, ny, nz] = lignes.map((l) => Math.max(0, l.length - 1))
  const occupe = new Int16Array(nx * ny * nz).fill(-1)
  const milieu = (a: number, k: number) => (lignes[a][k] + lignes[a][k + 1]) / 2, pas = (a: number, k: number) => lignes[a][k + 1] - lignes[a][k]
  const q = new Vector3()
  // Les planches d'abord : une barre ou une pièce mobile posée contre elles ne doit pas les cacher.
  const rang = (k: number) => Number(solides[k].role === 'barre' || solides[k].role === 'mobile')
  const ordre = solides.map((_, k) => k).sort((a, b) => rang(a) - rang(b))
  for (const s of ordre) {
    const o = solides[s], de = (a: number) => { const r: number[] = []; for (let k = 0; k < lignes[a].length - 1; k++) { const c = milieu(a, k); if (c > o.min[a] && c < o.max[a]) r.push(k) } return r }
    const xs = de(0), ys = de(1), zs = de(2)
    for (const z of zs) for (const y of ys) for (const x of xs) {
      const c = x + nx * (y + ny * z)
      if (occupe[c] < 0 && (!o.dans || o.dans(q.set(milieu(0, x), milieu(1, y), milieu(2, z))))) occupe[c] = s
    }
  }
  return { n: [nx, ny, nz] as V3, occupe, milieu, pas, lignes }
}

/** Contenance d'un tiroir. `autour` : ce qui reste en place dans le meuble quand il sort ; `poses` : ce qui y est déjà rangé. */
function volumeTiroir(o: Ouverture, fond: Piece, siennes: Piece[], autour: Solide[], poses: Solide[], evier: boolean): number {
  const f = solideDe(fond, 'planche'), y0 = f.max[1], pieces = siennes.filter((p) => p !== fond).map((p) => solideDe(p, 'planche'))
  const debout = siennes.filter((p) => p !== fond && p.genre === 'panneau' && p.axe !== 1).map((p) => ({ p, s: solideDe(p, 'planche') })).filter(({ s }) => s.min[1] < y0 + 20 && s.max[1] > y0 + 10)
  const cx = (f.min[0] + f.max[0]) / 2, cz = (f.min[2] + f.max[2]) / 2
  // Bord le plus haut de chaque côté, puis le plus bas des quatre.
  const e = o.etapes[0], facade = (p: Piece, s: Solide) => p.axe === e.axe && (e.valeur > 0 ? s.max[e.axe] > f.max[e.axe] + 1 : s.min[e.axe] < f.min[e.axe] - 1)
  const cotes = ([[0, -1], [0, 1], [2, -1], [2, 1]] as const).map(([axe, s]) => {
    const l = debout.filter(({ p, s: b }) => p.axe === axe && Math.sign((b.min[axe] + b.max[axe]) / 2 - (axe ? cz : cx)) === s), corps = l.filter(({ p, s: b }) => !facade(p, b))
    return Math.max(...(corps.length ? corps : l).map((x) => x.s.max[1]))
  }).filter(Number.isFinite)
  // Ce qu'on range doit passer sous tout ce que le tiroir croise en sortant.
  const chemin = { min: [...f.min] as V3, max: [...f.max] as V3 }
  for (const x of o.etapes) if (x.valeur > 0) chemin.max[x.axe] += x.valeur; else chemin.min[x.axe] += x.valeur
  chemin.max[1] = Infinity
  chemin.min[1] = (cotes.length ? Math.min(...cotes) : y0) - 1
  const plafond = Math.min(...autour.filter((s) => s.min[1] >= chemin.min[1] && croise(s, chemin)).map((s) => s.min[1]))
  const bord = cotes.length ? Math.min(...cotes) : plafond
  const haut = Number.isFinite(plafond) && plafond - bord >= AU_DESSUS ? plafond : Math.min(bord, plafond)
  if (!Number.isFinite(haut) || haut - y0 < 20) return 0
  const cuves = evier ? cuvesDe(siennes) : []
  const solides = [...pieces, ...poses, ...cuves]
  const g = grille([f.min[0], y0, f.min[2]], [f.max[0], haut, f.max[2]], solides, solides.some((s) => s.dans))
  // Sous un plan de travail fixé au tiroir, on ne range que si un côté est ajouré.
  const ajoure = debout.some(({ p }) => p.decoupes.length > 0)
  const [nx, ny, nz] = g.n
  let v = 0
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    let h = 0, y = 0
    for (; y < ny && g.occupe[x + nx * (y + ny * z)] < 0; y++) h += g.pas(1, y)
    const couvert = y < ny && g.occupe[x + nx * (y + ny * z)] < pieces.length
    if (h >= 20 && (!couvert || ajoure)) v += h * g.pas(0, x) * g.pas(2, z)
  }
  return v / 1e6
}

/** Place prise par un évier sous les découpes d'un plan de travail. */
const cuvesDe = (pieces: Piece[]): Solide[] => pieces.filter((p) => p.genre === 'panneau' && p.axe === 1).flatMap((p) => p.decoupes.filter((d) => d.forme === 'rect').map((d): Solide => ({
  role: 'objet', min: [p.pos[0] + d.u, p.pos[1] - EVIER, p.pos[2] + d.v], max: [p.pos[0] + d.u + d.l, p.pos[1], p.pos[2] + d.v + d.h],
})))

/** Lattes serrées : vues du dessous, elles ferment comme un plateau. `prises` : les barres qui en font partie. */
function plateaux(barres: Piece[], role: Role): { lits: Solide[]; prises: Set<string> } {
  const lits: Solide[] = [], prises = new Set<string>()
  for (const long of [0, 2] as const) {
    const q = 2 - long, l = barres.filter((p) => p.axe === long && p.rot.every((r) => !r)), hauteurs = [...new Set(l.map((p) => Math.round(p.pos[1])))]
    for (const y of hauteurs) {
      const rang = l.filter((p) => Math.round(p.pos[1]) === y).sort((a, b) => a.pos[q] - b.pos[q])
      let suite: Piece[] = []
      const finir = () => { if (suite.length > 2) { lits.push({ ...boite(suite.map((p) => solideDe(p, role))), role }); for (const p of suite) prises.add(p.id) } suite = [] }
      for (const p of rang) {
        const d = suite.at(-1)
        if (d && p.pos[q] - d.pos[q] - d.taille[q] > JOUR_LATTES) finir()
        suite.push(p)
      }
      finir()
    }
  }
  return { lits, prises }
}

/** Ce point de la paroi est dans l'ouverture de la porte latérale. */
const parLaPorte = (v: Vehicule, x: number, z: number) => {
  const l = v.portes?.laterale
  return !!l && (l.cote === 'gauche' ? x > 0 : x < 0) && Math.abs(z - l.z) < l.largeur / 2
}

function analyser(i: Instance, voisins: Instance[], v: Vehicule): { cases: Case[]; perdu: number } {
  const m = i.meuble, mi = matriceInstance(i), versMeuble = mi.clone().invert()
  const coulisses = (m.ouvertures ?? []).filter((o) => o.genre === 'tiroir')
  const mobiles = new Set((m.ouvertures ?? []).filter((o) => o.genre === 'lit' || o.genre === 'table').flatMap((o) => o.etapes.flatMap((e) => e.pieces)))
  const acces = new Map((m.ouvertures ?? []).filter((o) => o.genre === 'porte' || o.genre === 'couvercle').flatMap((o) => o.etapes.flatMap((e) => e.pieces.map((id) => [id, o.nom] as const))))
  const enTiroir = new Set(coulisses.flatMap((o) => o.etapes.flatMap((e) => e.pieces)))
  const evier = m.quincaillerie.some((q) => q.quantite > 0 && /évier/i.test(q.nom))

  const barres = m.pieces.filter((p) => p.genre === 'barre' && !enTiroir.has(p.id))
  const sommiers = [plateaux(barres.filter((p) => !mobiles.has(p.id)), 'planche'), plateaux(barres.filter((p) => mobiles.has(p.id)), 'mobile')]
  const fixes = m.pieces.filter((p) => !enTiroir.has(p.id) && !sommiers.some((s) => s.prises.has(p.id))).map((p): Solide => ({
    ...solideDe(p, mobiles.has(p.id) ? 'mobile' : p.genre === 'panneau' ? 'planche' : p.genre === 'barre' ? 'barre' : 'objet'), ...(acces.has(p.id) && { acces: acces.get(p.id) }),
  }))
  if (!m.pieces.length) return { cases: [], perdu: 0 }
  const domaine = boite(m.pieces.map((p) => solideDe(p, 'planche')))
  const deVoisins = voisins.flatMap((j) => { const mj = versMeuble.clone().multiply(matriceInstance(j)); return j.meuble.pieces.map((p) => solideDe(p, 'objet', mj)) }).filter((s) => croise(s, domaine))

  const cases: Case[] = []
  const ajouter = (nom: string, genre: GenreCase, litres: number) => {
    const meme = cases.find((c) => c.nom === nom && c.genre === genre)
    if (meme) meme.litres += litres
    else if (litres >= 1) cases.push({ nom, genre, litres })
  }
  for (const o of coulisses) {
    const fond = fondDe(m, o)
    if (!fond) continue
    const ids = new Set(o.etapes.flatMap((e) => e.pieces)), siennes = m.pieces.filter((p) => ids.has(p.id))
    const autour = m.pieces.filter((p) => !ids.has(p.id)).map((p) => solideDe(p, 'planche'))
    ajouter(o.nom, 'tiroir', volumeTiroir(o, fond, siennes, autour, deVoisins, evier))
  }
  if (NICHES.has(m.modele ?? '')) return arrondir(cases, 0)

  // Tout l'espace où passe un tiroir est pris, jeux des glissières compris.
  const caisses = coulisses.map((o): Solide => { const ids = new Set(o.etapes.flatMap((e) => e.pieces)); return { ...boite(m.pieces.filter((p) => ids.has(p.id)).map((p) => solideDe(p, 'planche'))), role: 'planche' } })
  const roues = boitesPassages(v).map(({ centre, taille }): Solide => {
    const b = new Box3().setFromCenterAndSize(new Vector3(...centre), new Vector3(...taille)).applyMatrix4(versMeuble)
    const s: Solide = { min: b.min.toArray(), max: b.max.toArray(), role: 'paroi' }
    if (i.rotY % 90 === 0) return s
    const q = new Vector3()
    return { ...s, dans: (x) => { q.copy(x).applyMatrix4(mi); return [0, 1, 2].every((a) => Math.abs(q.getComponent(a) - centre[a]) < taille[a] / 2) } }
  }).filter((s) => croise(s, domaine))
  // Au-delà de la tôle, il n'y a plus de place.
  const horsVan = (q: Vector3) => Math.abs(q.x) > largeurA(v, q.y) / 2 || q.y > v.chargement.hauteur
  const deborde = [0, 1].some((a) => [0, 1].some((b) => [0, 1].some((c) => horsVan(new Vector3((a ? domaine.max : domaine.min)[0], (b ? domaine.max : domaine.min)[1], (c ? domaine.max : domaine.min)[2]).applyMatrix4(mi)))))
  const w = new Vector3()
  const parois: Solide[] = deborde ? [{ ...domaine, role: 'paroi', dans: (x) => horsVan(w.copy(x).applyMatrix4(mi)) }] : []
  // La paroi passe après les planches : elle ne prend que le vide.
  const solides = [...fixes, ...sommiers.flatMap((s) => s.lits), ...caisses, ...(evier ? cuvesDe(m.pieces) : []), ...deVoisins, ...roues, ...parois]
  const g = grille(domaine.min, domaine.max, solides, solides.some((s) => s.dans))
  const [nx, ny, nz] = g.n, N = nx * ny * nz, pas = [1, nx, nx * ny]

  // Premier solide rencontré dans chacune des six directions ; -1 si l'on sort du meuble.
  const vus = [0, 1, 2].flatMap((a) => [-1, 1].map((s) => {
    const r = new Int16Array(N).fill(-1), traverse = (k: number) => solides[k].role === 'mobile' ? a === 1 && s < 0 : a !== 1 && solides[k].role === 'barre'
    for (let t = 0; t < N; t++) {
      const c = s < 0 ? t : N - 1 - t, k = a === 0 ? c % nx : a === 1 ? Math.floor(c / nx) % ny : Math.floor(c / pas[2])
      if (s < 0 ? k === 0 : k === g.n[a] - 1) continue
      const d = c + s * pas[a], o = g.occupe[d]
      r[c] = o >= 0 && !traverse(o) ? o : r[d]
    }
    return r
  }))
  /** Le côté du meuble est contre une paroi du van. */
  const mure = (a: 0 | 2, s: -1 | 1, x: number, y: number, z: number) => {
    const q = new Vector3(x, y, z).setComponent(a, s < 0 ? domaine.min[a] : domaine.max[a]).applyMatrix4(mi)
    const d = new Vector3().setComponent(a, s).transformDirection(mi)
    if (Math.abs(d.x) > 0.7) return largeurA(v, q.y) / 2 - Math.abs(q.x) < COLLE && Math.sign(d.x) === Math.sign(q.x) && !parLaPorte(v, q.x, q.z)
    return d.z > 0.7 && v.chargement.longueur / 2 - q.z < COLLE
  }
  // Fentes et jeux : ils ne se remplissent pas, et ne doivent pas relier deux cases.
  const etroit = new Uint8Array(N), rangDe = (c: number, a: number) => (a === 0 ? c % nx : a === 1 ? Math.floor(c / nx) % ny : Math.floor(c / pas[2]))
  for (const a of [0, 1, 2]) for (let d = 0; d < N; d++) {
    if (g.occupe[d] >= 0 || (rangDe(d, a) > 0 && g.occupe[d - pas[a]] < 0)) continue
    let fin = d
    while (rangDe(fin, a) < g.n[a] - 1 && g.occupe[fin + pas[a]] < 0) fin += pas[a]
    if (g.lignes[a][rangDe(fin, a) + 1] - g.lignes[a][rangDe(d, a)] < RECOIN[a]) for (let c = d; c <= fin; c += pas[a]) etroit[c] = 1
  }
  const bon = new Uint8Array(N)
  /** Côtés par lesquels on y met la main sans rien ouvrir, un bit par direction. */
  const entrees = new Uint8Array(N)
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const c = x + nx * (y + ny * z)
    if (g.occupe[c] >= 0 || etroit[c]) continue
    const haut = vus[3][c], ferme = haut >= 0 && solides[haut].role !== 'mobile'
    let murs = 0, libres = 0
    for (const a of [0, 2] as const) for (const s of [-1, 1] as const) {
      const k = vus[a * 2 + (s < 0 ? 0 : 1)][c]
      if (k >= 0) { if (solides[k].role !== 'mobile') murs++ }
      else if (mure(a, s, g.milieu(0, x), g.milieu(1, y), g.milieu(2, z))) murs++
      else libres |= 1 << (a * 2 + (s < 0 ? 0 : 1))
    }
    // Sous un plateau, deux côtés suffisent (une soute) ; sans rien dessus, il faut un vrai bac.
    if (ferme ? murs < 2 : murs < 4 || haut >= 0) continue
    bon[c] = 1
    entrees[c] = libres | (ferme ? 0 : 1 << 3)
  }

  let perdu = 0
  const vu = new Uint8Array(N), pile: number[] = []
  for (let d = 0; d < N; d++) if (bon[d] && !vu[d]) {
    let volume = 0
    const parCote = [0, 0, 0, 0, 0, 0]
    const noms = new Map<string, number>(), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
    vu[d] = 1; pile.push(d)
    while (pile.length) {
      const c = pile.pop()!, k = [c % nx, Math.floor(c / nx) % ny, Math.floor(c / pas[2])], cote = k.map((x, a) => g.pas(a, x))
      volume += cote[0] * cote[1] * cote[2]
      for (const a of [0, 1, 2]) {
        min[a] = Math.min(min[a], g.lignes[a][k[a]]); max[a] = Math.max(max[a], g.lignes[a][k[a] + 1])
        for (const s of [-1, 1]) {
          const n = c + s * pas[a], bout = s < 0 ? k[a] === 0 : k[a] === g.n[a] - 1
          if (!bout && bon[n]) { if (!vu[n]) { vu[n] = 1; pile.push(n) } continue }
          const surface = (cote[0] * cote[1] * cote[2]) / cote[a], o = bout ? -1 : g.occupe[n]
          if (o >= 0) { const nom = solides[o].acces; if (nom) noms.set(nom, (noms.get(nom) ?? 0) + surface) }
          else { const b = a * 2 + (s < 0 ? 0 : 1); if (entrees[c] & (1 << b)) parCote[b] += surface }
        }
      }
    }
    if ([0, 1, 2].some((a) => max[a] - min[a] < RECOIN[a])) continue
    const portes = [...noms].filter(([, s]) => s >= PASSAGE).map(([n]) => n), litres = volume / 1e6
    if (portes.length) ajouter(portes.join(', '), 'ferme', litres)
    else if (Math.max(...parCote) >= PASSAGE) ajouter('Partie ouverte', 'ouvert', litres)
    else perdu += litres
  }
  return arrondir(cases, perdu)
}

/** Litres entiers : les sommes affichées tombent juste. */
const arrondir = (cases: Case[], perdu: number) => ({ cases: cases.map((c) => ({ ...c, litres: Math.round(c.litres) })), perdu: Math.round(perdu) })

/** Appareil acheté, sans rien de fabriqué. */
const estEquipement = (m: Meuble) => m.pieces.every((p) => p.genre === 'equipement')

/** Derniers calculs de chaque meuble : ouvrir une porte ou changer un poids ne les refait pas. */
const memoire = new WeakMap<Meuble, { cle: string; r: ReturnType<typeof analyser> }[]>()

export function bilanRangement(p: Pick<Projet, 'instances' | 'vehicule'>): BilanRangement {
  const reelles = instancesReelles(p).filter((i) => !dehors(i.meuble))
  const boites = new Map(reelles.map((i) => [i.id, i.meuble.pieces.length ? boite(i.meuble.pieces.map((q) => solideDe(q, 'planche', matriceInstance(i)))) : null]))
  const meubles: RangementMeuble[] = [], frais: BilanRangement['frais'] = []
  for (const i of reelles) {
    if (estEquipement(i.meuble)) {
      const litres = FROID.test(i.meuble.pieces[0]?.nom ?? '') ? contenanceMeuble(i.meuble) : null
      if (litres) frais.push({ id: i.id, nom: i.meuble.nom, litres })
      continue
    }
    const b = boites.get(i.id), voisins = b ? reelles.filter((j) => j.id !== i.id && boites.get(j.id) && croise(b, boites.get(j.id)!)) : []
    const origine = p.instances.find((x) => x.id === i.id)!
    const cle = JSON.stringify([i.pos, i.rotY, i.meuble.quincaillerie.length, origine.adapte, voisins.map((j) => [j.id, j.pos, j.rotY, j.meuble.taille, j.meuble.pieces.length]), p.vehicule.chargement, p.vehicule.passagesRoue, p.vehicule.portes])
    const gardes = memoire.get(origine.meuble) ?? [], r = gardes.find((x) => x.cle === cle)?.r ?? analyser(i, voisins, p.vehicule)
    memoire.set(origine.meuble, [{ cle, r }, ...gardes.filter((x) => x.cle !== cle)].slice(0, 4))
    if (r.cases.length || r.perdu >= 1) meubles.push({ id: i.id, nom: i.meuble.nom, cases: r.cases, litres: r.cases.reduce((s, c) => s + c.litres, 0), exclu: !!i.horsRangement, perdu: r.perdu })
  }
  const comptes = meubles.filter((m) => !m.exclu), somme = (g: GenreCase) => comptes.flatMap((m) => m.cases).filter((c) => c.genre === g).reduce((s, c) => s + c.litres, 0)
  const parGenre = { tiroir: somme('tiroir'), ferme: somme('ferme'), ouvert: somme('ouvert') }
  return { meubles, total: parGenre.tiroir + parGenre.ferme + parGenre.ouvert, parGenre, perdu: comptes.reduce((s, m) => s + m.perdu, 0), frais }
}
