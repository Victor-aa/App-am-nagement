// Notice de montage : l'ordre des étapes est déduit de la géométrie, donc il vaut pour tout meuble, prêt ou créé.
// Principe : on démonte le meuble fini, en ne retirant que ce qui peut sortir sans rien traverser ; le montage est l'inverse.
import { reperer, type Ligne } from './debit'
import { bornes } from './etirer'
import { faceDe, type Etat } from './ouvertures'
import type { Axe, Meuble, Ouverture, Piece, Quincaillerie, V3 } from './types'
import { axesPlan } from './types'

export type CleEtape =
  | 'percage' | 'caisse' | 'fond' | 'avant' | 'dessus' | 'etagere' | 'lattes' | 'assise' | 'lit' | 'tiroir' | 'facade' | 'porte' | 'couvercle' | 'table'
  | 'equipement' | 'couchage' | 'fixation'

/** Vis : elle traverse `de` et prend dans `vers`. */
export interface Joint { de: string; vers: string; genre: 'chant' | 'face' | 'equerre'; /** Vis conseillées. */ nombre: number; longueur: number }

export interface EtapeNotice {
  cle: CleEtape
  titre: string
  consignes: string[]
  /** Ce qui touche à la solidité ou à la sécurité. */
  alertes: string[]
  /** Pièces posées à cette étape. */
  pieces: string[]
  /** Parties posées d'un bloc : un tiroir, une porte, ou une pièce seule. */
  blocs: { nom: string; pieces: string[] }[]
  /** Pièces déjà assemblées, dessinées en clair. */
  deja: string[]
  /** Direction vers laquelle chaque pièce s'écarte : elle arrive en sens inverse. */
  sorties: Record<string, V3>
  joints: Joint[]
  /** Vis qui prennent dans le meuble voisin, absent du dessin. */
  auVoisin?: Pick<Joint, 'nombre' | 'longueur'>
  /** Position de pose, par pièce. */
  cotes: { pieces: string[]; texte: string }[]
  quincaillerie: Quincaillerie[]
  /** Trous et ouvertures à faire à plat, vus depuis la face intérieure, coin bas gauche en 0. */
  percages: { piece: string; retourne: boolean; trous: { u: number; v: number; d: number }[]; texte: string }[]
  /** Nombre d'exemplaires identiques à assembler. */
  fois: number
  /** Ouvertures montrées ouvertes sur le dessin. */
  etat?: Etat
}

export interface Notice {
  lignes: Ligne[]
  reperes: Map<string, string>
  outils: string[]
  preparation: string[]
  etapes: EtapeNotice[]
  controles: string[]
  /** Nécessaire au montage, mais absent de la liste de courses. */
  aPrevoir: Quincaillerie[]
  /** Dans la liste de courses, sans emploi dans ce meuble. */
  enTrop: Quincaillerie[]
}

const mm = (x: number) => (Math.round(x * 10) / 10).toLocaleString('fr-FR')
const minuscule = (t: string) => t.charAt(0).toLowerCase() + t.slice(1)
const droite = (p: Piece) => p.rot.every((r) => Math.abs(r) < 1e-6)
const COUCHAGE = /^(matelas|coussin|dossier)/i
const JEU = 0.6
/** Tasseau vissé dans le flanc du meuble d'à côté. */
export const APPUI_VOISIN = /^tasseau d’appui/i

interface Boite { min: V3; max: V3 }
const recouvre = (a: Boite, b: Boite, k: number) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k])

/* Contacts entre pièces */

/** Part utile d'une pièce recoupée : longueur de bord ou surface de face réellement en place dans la zone de contact. */
function present(p: Piece, b: Boite, axe: Axe, zone: Boite): boolean {
  if (!p.contour) return true
  const [au, av] = axesPlan(p.axe)
  const c = p.contour
  const dedans = (u: number, v: number) => {
    let r = false
    for (let i = 0, j = c.length - 1; i < c.length; j = i++)
      if (c[i][1] > v !== c[j][1] > v && u < ((c[j][0] - c[i][0]) * (v - c[i][1])) / (c[j][1] - c[i][1]) + c[i][0]) r = !r
    return r
  }
  let n = 0
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
    const q = [0, 0, 0]
    // Un millimètre à l'intérieur, pour juger le bord lui-même.
    q[au] = zone.min[au] + ((zone.max[au] - zone.min[au]) * (i + 0.5)) / 9
    q[av] = zone.min[av] + ((zone.max[av] - zone.min[av]) * (j + 0.5)) / 9
    if (axe !== p.axe) q[axe] = Math.abs(zone.min[axe] - b.min[axe]) < 2 ? b.min[axe] + 1 : b.max[axe] - 1
    if (dedans(q[au] - b.min[au], q[av] - b.min[av])) n++
  }
  return n >= 20
}

interface Contact { axe: Axe | null; longueur: number }
function contact(p: Piece, a: Boite, q: Piece, b: Boite): Contact | null {
  const r = [0, 1, 2].map((k) => recouvre(a, b, k))
  if (!droite(p) || !droite(q)) return Math.min(...r) > -1 ? { axe: null, longueur: 100 } : null
  for (const k of [0, 1, 2] as Axe[]) {
    const [u, v] = axesPlan(k)
    if (Math.abs(r[k]) > JEU || r[u] < 4 || r[v] < 4) continue
    const zone = { min: a.min.map((x, i) => Math.max(x, b.min[i])) as V3, max: a.max.map((x, i) => Math.min(x, b.max[i])) as V3 }
    if (present(p, a, k, zone) && present(q, b, k, zone)) return { axe: k, longueur: Math.max(r[u], r[v]) }
  }
  return null
}

const epaisseur = (p: Piece) => Math.min(...p.taille)
/** Vrai si la pièce présente une face (et non un chant ou un bout) dans cette direction. */
const deFace = (p: Piece, axe: Axe) => (p.genre === 'panneau' ? p.axe === axe : p.axe !== axe)

/** Longueurs de vis courantes, en 4 mm. */
const LONGUEURS = [16, 25, 35, 40, 50]
export const nomVis = (longueur: number) => `Vis 4 × ${longueur} mm`

function joindre(p: Piece, q: Piece, c: Contact, parDedans: Piece | null): Joint | null {
  // Une vis tous les 200 mm environ, deux au moins ; une seule au croisement d'une latte.
  const nombre = c.longueur < 100 ? 1 : Math.max(2, Math.round(c.longueur / 200) + 1)
  /** Face contre face, la vis s'arrête 3 mm avant de ressortir ; dans un chant, elle y entre de 20 mm au moins. */
  const joint = (de: Piece, vers: Piece, genre: Joint['genre']): Joint => {
    // À travers un chevron, il faudrait de très longues vis : une équerre fait mieux.
    if (genre === 'chant' && epaisseur(de) > 30) return { de: de.id, vers: vers.id, genre: 'equerre', nombre: 0, longueur: 0 }
    const chant = LONGUEURS.find((x) => x >= Math.max(40, epaisseur(de) + 20)) ?? 50
    const face = LONGUEURS.filter((x) => x <= epaisseur(de) + epaisseur(vers) - 3).at(-1) ?? 16
    return { de: de.id, vers: vers.id, genre, nombre, longueur: genre === 'face' ? Math.min(chant, face) : chant }
  }
  if (c.axe === null) return epaisseur(p) <= epaisseur(q) ? joint(p, q, 'face') : joint(q, p, 'face')
  const fp = deFace(p, c.axe), fq = deFace(q, c.axe)
  if (fp && fq) {
    const [de, vers] = parDedans === p ? [q, p] : parDedans === q ? [p, q] : epaisseur(p) <= epaisseur(q) ? [p, q] : [q, p]
    return joint(de, vers, 'face')
  }
  if (!fp && !fq) return null
  const [de, vers] = fp ? [p, q] : [q, p]
  // On ne visse pas dans le chant d'un panneau mince.
  return epaisseur(vers) < 9 ? null : joint(de, vers, 'chant')
}

/* Corps : ce qui se pose d'un bloc */

interface Corps { cle: CleEtape; rang: number; pieces: Piece[]; ouverture?: Ouverture; sortie?: V3; boite: Boite; /** Moitié du meuble à laquelle il appartient, si la structure en a plusieurs. */ bloc?: number }
/** Du premier posé au dernier. */
const ORDRE: CleEtape[] = ['caisse', 'fond', 'avant', 'dessus', 'etagere', 'lattes', 'assise', 'lit', 'tiroir', 'facade', 'porte', 'couvercle', 'table']

class Montage {
  readonly boites: Map<string, Boite>
  readonly contacts = new Map<string, Map<string, Contact>>()
  readonly pieces: Map<string, Piece>
  constructor(readonly bois: Piece[], readonly taquets: boolean) {
    this.pieces = new Map(bois.map((p) => [p.id, p]))
    this.boites = new Map(bois.map((p) => [p.id, bornes([p])]))
    for (const p of bois) this.contacts.set(p.id, new Map())
    bois.forEach((p, i) => {
      for (const q of bois.slice(i + 1)) {
        const c = contact(p, this.boites.get(p.id)!, q, this.boites.get(q.id)!)
        if (c) { this.contacts.get(p.id)!.set(q.id, c); this.contacts.get(q.id)!.set(p.id, c) }
      }
    })
  }

  englobe(l: Piece[]): Boite {
    const b = l.map((p) => this.boites.get(p.id)!)
    return { min: [0, 1, 2].map((a) => Math.min(...b.map((x) => x.min[a]))) as V3, max: [0, 1, 2].map((a) => Math.max(...b.map((x) => x.max[a]))) as V3 }
  }

  /** Rôle d'une pièce fixe parmi celles avec qui elle est assemblée. */
  corps(p: Piece, voisines: Piece[]): Corps {
    const b = this.boites.get(p.id)!, tout = this.englobe(voisines)
    const autres = voisines.filter((q) => q !== p)
    const appuis = (axe: Axe, sens: 1 | -1) => autres.filter((q) => {
      const c = this.contacts.get(p.id)!.get(q.id), o = this.boites.get(q.id)!
      return c?.axe === axe && (sens > 0 ? o.min[axe] >= b.max[axe] - 1 : o.max[axe] <= b.min[axe] + 1)
    }).length
    const faire = (cle: CleEtape, rang = 0): Corps => ({ cle, rang, pieces: [p], boite: b })
    if (!droite(p)) return faire('caisse', 5)
    if (p.genre === 'barre') {
      const semblables = autres.filter((q) => q.genre === 'barre' && q.materiau === p.materiau && q.axe === p.axe && Math.abs(this.boites.get(q.id)!.min[1] - b.min[1]) < 1)
      if (p.axe !== 1 && semblables.length >= 2) return faire('lattes')
      return faire('caisse', p.axe === 1 ? 1 : 2)
    }
    if (p.axe === 1) {
      if (this.taquets && /^étagère/i.test(p.nom)) return faire('etagere')
      // Une planche posée sur des lattes attend qu'elles soient en place.
      if (/^assise/i.test(p.nom) && autres.filter((q) => q.genre === 'barre' && q.axe !== 1 && this.contacts.get(p.id)!.get(q.id)?.axe === 1).length > 2) return faire('assise')
      if (b.max[1] > tout.max[1] - 1 && appuis(1, -1) >= 2) return faire('dessus')
      return faire('caisse', b.min[1] < tout.min[1] + 1 ? 0 : b.max[1] > tout.max[1] - 1 ? 4 : 3)
    }
    if (p.axe === 2) {
      if (b.min[2] < tout.min[2] + 1 && p.taille[2] <= 10 && appuis(2, 1) >= 2) return faire('fond')
      if (b.max[2] > tout.max[2] - 1 && appuis(2, -1) >= 2) return faire('avant')
      return faire('caisse', 3)
    }
    return faire('caisse', b.min[0] < tout.min[0] + 1 || b.max[0] > tout.max[0] - 1 ? 1 : 2)
  }

  /** Direction par laquelle le corps sort sans rien traverser. */
  issue(c: Corps, reste: Corps[]): V3 | null {
    const b = c.boite
    const tout = this.englobe([...reste.flatMap((x) => x.pieces), ...c.pieces])
    const p = c.pieces[0], a: Axe = p.genre === 'panneau' ? p.axe : p.axe === 1 ? 0 : 1
    const dehors = b.min[a] + b.max[a] >= tout.min[a] + tout.max[a] - 1 ? 1 : -1
    const vers = (k: number, s: number) => [0, 1, 2].map((i) => (i === k ? s : 0)) as V3
    const glisse = c.ouverture?.etapes.find((e) => e.type === 'glisser' && e.pieces.includes(p.id))
    const choix = [
      ...(glisse && c.cle !== 'lit' ? [vers(glisse.axe, Math.sign(glisse.valeur))] : []),
      ...(c.cle === 'fond' ? [vers(2, -1)] : ['avant', 'porte', 'etagere'].includes(c.cle) ? [vers(2, 1)] : ['dessus', 'lattes', 'assise', 'couvercle', 'lit', 'table'].includes(c.cle) ? [vers(1, 1)] : []),
      vers(a, dehors), vers(1, 1), vers(2, 1), vers(0, 1), vers(0, -1), vers(2, -1), vers(1, -1),
    ]
    const obstacles = reste.flatMap((x) => x.pieces.map((q) => this.boites.get(q.id)!))
    const miennes = c.pieces.map((q) => this.boites.get(q.id)!)
    return choix.find((d) => {
      const k = d.findIndex((x) => x !== 0), [u, v] = [(k + 1) % 3, (k + 2) % 3]
      return miennes.every((m) => obstacles.every((o) => recouvre(m, o, u) <= JEU || recouvre(m, o, v) <= JEU ||
        (d[k] > 0 ? o.max[k] <= m.min[k] + JEU : o.min[k] >= m.max[k] - JEU) || (d[k] > 0 ? o.min[k] < m.max[k] - JEU : o.max[k] > m.min[k] + JEU) && recouvre(m, o, k) <= JEU))
    }) ?? null
  }

  /** Nombre de blocs séparés que forment ces corps. */
  blocs(l: Corps[]): number {
    const de = new Map(l.flatMap((c, i) => c.pieces.map((p) => [p.id, i] as const)))
    const vus = new Set<number>()
    let n = 0
    l.forEach((_, d) => {
      if (vus.has(d)) return
      n++
      const file = [d]
      vus.add(d)
      while (file.length) for (const p of l[file.pop()!].pieces) for (const id of this.contacts.get(p.id)!.keys()) {
        const j = de.get(id)
        if (j !== undefined && !vus.has(j)) { vus.add(j); file.push(j) }
      }
    })
    return n
  }

  /** Repère les parties de la structure qui ne se touchent pas, quand elles ont au moins trois pièces. */
  private numeroter(caisse: Corps[]) {
    const blocs = this.separer(caisse.flatMap((c) => c.pieces)).filter((b) => b.length > 2)
    if (blocs.length > 1) for (const c of caisse) { const i = blocs.findIndex((b) => b.includes(c.pieces[0])); if (i >= 0) c.bloc = i }
  }

  /** Corps dans l'ordre où ils se posent. */
  ordonner(corps: Corps[]): Corps[] {
    let reste = [...corps]
    const retires: Corps[] = []
    this.numeroter(corps.filter((c) => c.cle === 'caisse'))
    while (reste.length) {
      let choisi: Corps | null = null
      const rangs = new Map(reste.map((c, i) => [c, i]))
      // Deux moitiés séparées se montent l'une après l'autre, pas en alternance.
      const autreBloc = (c: Corps) => (c.bloc !== undefined && retires.at(-1)?.bloc !== undefined && c.bloc !== retires.at(-1)!.bloc ? 1 : 0)
      for (const cle of [...ORDRE].reverse()) {
        const libres = reste.filter((c) => c.cle === cle).sort((a, b) => autreBloc(a) - autreBloc(b) || b.rang - a.rang || rangs.get(b)! - rangs.get(a)!)
          .flatMap((c) => { const autres = reste.filter((x) => x !== c), d = autres.length ? this.issue(c, autres) : null; return d || !autres.length ? [{ c, d, autres }] : [] })
        if (!libres.length) continue
        const avant = this.blocs(reste)
        const x = libres.find((l) => this.blocs(l.autres) <= avant) ?? libres[0]
        choisi = { ...x.c, sortie: x.d ?? undefined }
        reste = x.autres
        break
      }
      if (!choisi) {
        // Pièces imbriquées : on suit l'ordre habituel, sans dire par où elles entrent.
        choisi = reste.sort((a, b) => ORDRE.indexOf(b.cle) - ORDRE.indexOf(a.cle) || b.rang - a.rang)[0]
        reste = reste.slice(1)
      }
      retires.push(choisi)
    }
    return retires.reverse()
  }

  /** Groupes de corps posés dans la même étape. */
  grouper(corps: Corps[], reperes: Map<string, string>): Corps[][] {
    const res: Corps[][] = []
    const axeDe = (c: Corps) => (c.cle === 'tiroir' || c.cle === 'facade' ? c.sortie?.findIndex((x) => x !== 0) : 0)
    for (const c of corps) {
      const d = res.at(-1)
      if (d && d[0].cle === c.cle && d[0].bloc === c.bloc && axeDe(d[0]) === axeDe(c)) d.push(c)
      else res.push([c])
    }
    // Une étape ne commence pas avec une seule pièce, faute de rien à assembler.
    if (res.length > 1 && res[0].length === 1 && res[0][0].pieces.length === 1 && !res[0][0].ouverture) res.splice(0, 2, [...res[0], ...res[1]])
    return res.flatMap((g) => {
      if (g[0].cle !== 'caisse' || g.length < 6 || new Set(g.map((c) => reperes.get(c.pieces[0].id))).size === 1) return [g]
      const n = Math.ceil(g.length / 4), t = Math.ceil(g.length / n)
      return Array.from({ length: n }, (_, i) => g.slice(i * t, (i + 1) * t)).filter((x) => x.length)
    })
  }

  /** Morceaux d'un groupe mobile qui ne se touchent pas. */
  separer(l: Piece[]): Piece[][] {
    const vus = new Set<Piece>()
    return l.flatMap((p) => {
      if (vus.has(p)) return []
      const bloc = [p]
      vus.add(p)
      for (let i = 0; i < bloc.length; i++) for (const q of l) if (!vus.has(q) && this.contacts.get(bloc[i].id)!.has(q.id)) { vus.add(q); bloc.push(q) }
      return [l.filter((q) => bloc.includes(q))]
    })
  }
}

/* Textes */

const SOLIDITE = 'Atelier Van estime si les planches et les lattes plient trop, mais ne vérifie ni les vis, ni les pieds, ni les ferrures : ce n’est pas une garantie.'
const BORDS = [['à gauche', 'à droite'], ['en bas', 'en haut'], ['à l’arrière', 'à l’avant']]
const DEPUIS = ['du bord gauche', 'du bas', 'de l’arrière']

const TITRES: Record<CleEtape, string> = {
  percage: 'Perce et découpe les pièces à plat', caisse: 'Assemble la structure', fond: 'Pose le fond', avant: 'Pose la face avant', dessus: 'Pose le dessus',
  etagere: 'Pose les étagères', lattes: 'Pose les lattes', assise: 'Pose l’assise', lit: 'Monte la partie mobile du lit', tiroir: 'Monte les tiroirs sur leurs glissières',
  facade: 'Règle et fixe les façades', porte: 'Pose les portes', couvercle: 'Pose la partie qui se relève', table: 'Pose la planche et son pied', equipement: 'Installe les équipements',
  couchage: 'Pose les coussins et le matelas', fixation: 'Fixe le meuble dans le van',
}

/** Bord d'une pièce le long duquel elle pivote. */
function charniere(c: Corps, ids: string[]): string | null {
  const e = c.ouverture?.etapes.find((x) => x.type === 'tourner' && ids.some((id) => x.pieces.includes(id)))
  if (!e) return null
  const [a] = ([0, 1, 2] as Axe[]).filter((k) => k !== e.axe).sort((x, y) => (c.boite.max[y] - c.boite.min[y]) - (c.boite.max[x] - c.boite.min[x]))
  return BORDS[a][e.pivot[a] - c.boite.min[a] > (c.boite.max[a] - c.boite.min[a]) / 2 ? 1 : 0]
}

/* Quincaillerie : ce que contient la liste de courses est réparti entre les étapes, sans rien perdre ni ajouter. */

const longueurVis = (nom: string) => Number(/^Vis [\d,]+ × (\d+)/.exec(nom)?.[1] ?? 0)

/** Répartit `total` selon les poids, en nombres entiers dont la somme est exacte. */
function partager(total: number, poids: number[]): number[] {
  const s = poids.reduce((a, b) => a + b, 0)
  if (!s) return poids.map(() => 0)
  const exact = poids.map((p) => (total * p) / s)
  const res = exact.map(Math.floor)
  const manque = Math.round(total - res.reduce((a, b) => a + b, 0))
  exact.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]).slice(0, manque).forEach(([, i]) => res[i]++)
  return res
}

interface Interne extends EtapeNotice {
  /** Assemblage d'une partie mobile, avant de la monter sur le meuble. */
  sous?: boolean
  /** Nombre d'objets mobiles posés : portes, tiroirs. */
  mobiles: number
  relevantes?: number
  profondeurs?: number[]
  pieds?: boolean
}

function distribuer(etapes: Interne[], achats: Quincaillerie[]): { aPrevoir: Quincaillerie[]; enTrop: Quincaillerie[] } {
  const reste = new Map<string, number>()
  for (const q of achats) reste.set(q.nom, (reste.get(q.nom) ?? 0) + q.quantite)
  const aPrevoir: Quincaillerie[] = []
  const de = (...cles: CleEtape[]) => etapes.filter((e) => cles.includes(e.cle) && !e.sous)
  const mettre = (e: EtapeNotice, nom: string, quantite: number) => {
    if (quantite <= 0) return
    const x = e.quincaillerie.find((q) => q.nom === nom)
    if (x) x.quantite += quantite
    else e.quincaillerie.push({ nom, quantite })
    reste.set(nom, reste.get(nom)! - quantite)
  }
  /** Donne à chaque étape ce dont elle a besoin, dans la limite de la liste ; renvoie ce qui manque. */
  const servir = (motif: RegExp, besoins: [EtapeNotice, number][]) => {
    let manque = 0
    for (const [e, n] of besoins) {
      let voulu = n
      for (const [nom, q] of reste) if (motif.test(nom) && voulu > 0 && q > 0) { const k = Math.min(q, voulu); mettre(e, nom, k); voulu -= k }
      manque += voulu
    }
    return manque
  }
  const toutDans = (motif: RegExp, ou: EtapeNotice[]) => { if (ou[0]) for (const [nom, q] of reste) if (motif.test(nom)) mettre(ou[0], nom, q) }
  const noter = (nom: string, quantite: number) => { if (quantite > 0) aPrevoir.push({ nom, quantite }) }

  // Glissières : chaque tiroir prend la paire de sa longueur.
  const longueurs = new Map<number, number>()
  for (const e of de('tiroir')) for (const p of e.profondeurs ?? []) {
    if (servir(new RegExp(`glissières.* ${p} mm$`), [[e, 1]]) && servir(/glissières/i, [[e, 1]])) longueurs.set(p, (longueurs.get(p) ?? 0) + 1)
  }
  for (const [p, n] of longueurs) noter(`Paires de glissières à billes ${p} mm`, n)

  const portes = de('porte'), facades = de('facade').length ? de('facade') : de('tiroir'), lits = de('lit'), couvercles = de('couvercle')
  toutDans(/charnières? de pied/i, lits)
  toutDans(/^(ferrures? de pivot|sangle)/i, lits)
  toutDans(/charnières? piano/i, [...couvercles, ...lits, ...portes])
  toutDans(/charnières? de couvercle/i, couvercles)
  noter('Charnières invisibles', servir(/charnière/i, portes.map((e) => [e, e.mobiles * 2])))
  if (!couvercles.some((e) => e.quincaillerie.some((q) => /charnière/i.test(q.nom)))) noter('Charnière piano 1000 mm', servir(/charnière/i, couvercles.map((e) => [e, 1])))
  servir(/vérin/i, portes.map((e) => [e, (e.relevantes ?? 0) * 2]))
  toutDans(/vérin|loquets? de maintien/i, [...lits, ...couvercles, ...portes])
  const fermetures = [...facades, ...portes]
  const sansFermeture = servir(/loquet|push-lock|aimant|verrou/i, fermetures.map((e) => [e, e.mobiles]))
  // Une paire de glissières verrouillables retient déjà son tiroir.
  const verrouillables = etapes.flatMap((e) => e.quincaillerie).reduce((s, q) => s + (/verrouillable/i.test(q.nom) ? q.quantite : 0), 0)
  noter('Loquets push-lock', sansFermeture - verrouillables)
  toutDans(/poignée/i, [...facades.filter((e) => !e.quincaillerie.some((q) => /loquet/i.test(q.nom))), ...facades, ...portes, ...couvercles])
  toutDans(/taquet/i, de('etagere'))
  toutDans(/équerre/i, [...etapes.filter((e) => e.pieds), ...de('fixation')])

  // Vis : chaque assemblage prend la longueur qui lui convient, ou la plus proche de la liste.
  const boites = [...reste.keys()].filter((n) => longueurVis(n)), voulues = new Map<string, { etape: Interne; nombre: number }[]>()
  for (const e of etapes) for (const j of [...e.joints, ...(e.auVoisin ? [e.auVoisin] : [])]) {
    if (!j.nombre) continue
    const nom = [...boites].sort((a, b) => Math.abs(longueurVis(a) - j.longueur) - Math.abs(longueurVis(b) - j.longueur))[0] ?? nomVis(j.longueur)
    voulues.set(nom, [...(voulues.get(nom) ?? []), { etape: e, nombre: j.nombre * e.fois }])
  }
  for (const [nom, l] of voulues) {
    const besoin = l.reduce((s, x) => s + x.nombre, 0), stock = reste.get(nom) ?? 0
    partager(stock, l.map((x) => x.nombre)).forEach((n, i) => mettre(l[i].etape, nom, n))
    // Un écart de quelques vis ne mérite pas d'alerte.
    if (stock < besoin * 0.7) noter(nom, besoin - stock)
  }
  // Tout le reste (évier, tringle, grilles, câbles) se pose avec les équipements.
  toutDans(/^(?!vis|charnière|vérin|loquet|taquet|paires? de glissières|poignée|équerre)/i, de('equipement'))
  return { aPrevoir, enTrop: [...reste].filter(([, q]) => q > 0).map(([nom, quantite]) => ({ nom, quantite })) }
}

/* Notice */

export const seMonte = (m: Meuble) => m.pieces.some((p) => p.genre !== 'equipement')

/** `rang` : place du meuble dans le projet, la même que pour les plans de découpe. */
export function notice(m: Meuble, rang: number, o: { recoupe?: string[] } = {}): Notice {
  const { lignes, reperes } = reperer(m, rang)
  const bois = m.pieces.filter((p) => p.genre !== 'equipement')
  const a = new Montage(bois, m.quincaillerie.some((q) => /taquet/i.test(q.nom)))
  const etapes: Interne[] = []
  const rep = (id: string) => reperes.get(id)!
  const uniques = (ids: string[]) => [...new Set(ids.map(rep))]
  const liste = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} et ${l.at(-1)}`)

  const creer = (cle: CleEtape, titre = TITRES[cle]): Interne => ({
    cle, titre, consignes: [], alertes: [], pieces: [], blocs: [], deja: [], percages: [], sorties: {}, joints: [], cotes: [], quincaillerie: [], fois: 1, mobiles: 0,
  })

  const poser = (e: Interne, corps: Corps[], deja: Piece[], fixes: boolean) => {
    e.pieces = corps.flatMap((c) => c.pieces.map((p) => p.id))
    e.blocs = corps.map((c) => ({ nom: c.ouverture?.nom ?? c.pieces[0].nom, pieces: c.pieces.map((p) => p.id) }))
    e.deja = deja.map((p) => p.id)
    e.mobiles = corps.length
    for (const c of corps) if (c.sortie) for (const p of c.pieces) e.sorties[p.id] = c.sortie
    if (!fixes) return
    // Assemblages entre les pièces nouvelles, et avec ce qui est déjà monté.
    const nouvelles = new Set(e.pieces), la = new Set([...e.pieces, ...e.deja])
    // Une façade se visse à son tiroir seulement, et une étagère sur taquets ne se visse pas.
    const lien = (id: string) => (e.cle === 'facade' ? corps.find((c) => c.pieces.some((p) => p.id === id))!.ouverture : undefined)
    const surTaquets = (id: string) => a.taquets && /^étagère/i.test(a.pieces.get(id)!.nom)
    const trouves: { j: Joint; longueur: number }[] = []
    for (const id of e.pieces) for (const [autre, c] of a.contacts.get(id)!) {
      if (!la.has(autre) || (nouvelles.has(autre) && e.pieces.indexOf(autre) < e.pieces.indexOf(id))) continue
      if (surTaquets(id) || surTaquets(autre) || (lien(id) && !lien(id)!.etapes.some((x) => x.pieces.includes(autre)))) continue
      const p = a.pieces.get(id)!
      const j = joindre(p, a.pieces.get(autre)!, c, e.cle === 'avant' || e.cle === 'facade' ? p : null)
      if (j) trouves.push({ j, longueur: c.longueur })
    }
    // Une façade se visse par l'intérieur du tiroir ; un simple coin en contact ne se visse que s'il est le seul appui de la pièce.
    const dedans = e.cle === 'facade' && trouves.some((x) => x.j.genre === 'face')
    const seul = (id: string) => !trouves.some((x) => (x.j.de === id || x.j.vers === id) && x.longueur >= 40)
    e.joints = trouves.filter((x) => (dedans ? x.j.genre === 'face' : x.longueur >= 40 || seul(x.j.de) || seul(x.j.vers))).map((x) => x.j)
    const presents = [...corps.flatMap((c) => c.pieces), ...deja], tout = a.englobe(presents)
    const nouveaux = corps.flatMap((c) => c.pieces)
    if (e.cle === 'lattes' && nouveaux.length > 2) {
      const sens = ([0, 2] as Axe[]).find((k) => k !== nouveaux[0].axe)!
      const l = nouveaux.filter((p) => droite(p)).map((p) => a.boites.get(p.id)!).sort((x, y) => x.min[sens] - y.min[sens])
      const vides = l.slice(1).map((b, i) => b.min[sens] - l[i].max[sens])
      const [v0, v1] = [Math.min(...vides), Math.max(...vides)]
      if (vides.length) e.cotes.push({ pieces: e.pieces, texte: `${v1 - v0 < 2 ? mm(v0) : `${mm(v0)} à ${mm(v1)}`} mm entre deux lattes, ${l[0].min[sens] - tout.min[sens] < 1 ? 'la première au bord' : `la première à ${mm(l[0].min[sens] - tout.min[sens])} mm ${DEPUIS[sens]}`}` })
      return
    }
    for (const p of nouveaux) {
      if (!droite(p)) { e.cotes.push({ pieces: [p.id], texte: `inclinée de ${p.rot.filter((r) => Math.abs(r) > 1e-6).map((r) => mm(Math.abs(r))).join('° et ')}°, voir le dessin` }); continue }
      const b = a.boites.get(p.id)!
      const axes = p.genre === 'panneau' ? [p.axe] : ([0, 1, 2] as Axe[]).filter((k) => k !== p.axe)
      const t = axes.filter((k) => b.min[k] > tout.min[k] + 0.5 && b.max[k] < tout.max[k] - 0.5).map((k) => `${mm(b.min[k] - tout.min[k])} mm ${DEPUIS[k]}`)
      if (t.length) e.cotes.push({ pieces: [p.id], texte: `à ${t.join(' et à ')}` })
    }
  }

  const consignerStructure = (e: Interne, corps: Corps[], deja: Piece[]) => {
    const l = corps.flatMap((c) => c.pieces)
    if (e.cle === 'caisse' && !e.joints.length) e.consignes.push('Ces pièces ne se touchent pas encore. Tiens-les debout à leur place avec des serre-joints ou des cales : les suivantes les relient.')
    else if (!deja.length) e.consignes.push('Travaille sur un sol plat. Encolle les chants, serre, vérifie l’équerre, puis visse.')
    const appuis = l.filter((p) => APPUI_VOISIN.test(p.nom))
    if (appuis.length) {
      // Une vis tous les 200 mm environ ; elle s'arrête avant de ressortir d'une paroi de 15 mm.
      e.auVoisin = { nombre: appuis.reduce((s, p) => s + Math.max(2, Math.round(p.taille[p.axe] / 200) + 1), 0), longueur: 35 }
      e.titre = 'Visse les tasseaux sur les meubles voisins'
      e.consignes = ['Visse un tasseau de chaque côté de l’allée, dans le flanc des caissons du lit, bien de niveau. Descends-le sous leur dessus de l’épaisseur de la planche : elle arrivera à fleur.', 'Colle et visse tous les 200 mm environ : ces tasseaux portent la planche et la personne couchée dessus.']
      e.alertes.push('Des vis de 35 mm conviennent à un flanc de 15 mm. S’il est plus mince, double-le à cet endroit.')
    }
    if (e.cle === 'fond') e.consignes.push('Mesure les deux diagonales de la caisse : si elles sont égales, elle est d’équerre. Visse le fond, qui la bloque dans cette position.')
    if (e.cle === 'avant') e.consignes.push('Ces vis se voient de face : noie-les et bouche-les à la pâte à bois, ou colle et garde les serre-joints une nuit.')
    if (e.cle === 'dessus') e.consignes.push('Aligne ses bords, puis visse dans les chants des panneaux du dessous.')
    if (e.cle === 'assise') e.consignes.push(e.sous ? 'Visse-la dans les lattes mobiles, bien d’équerre : c’est elle qui guide tout le mouvement.' : 'Visse-la seulement dans les lattes fixes : les lattes mobiles doivent encore pouvoir glisser dessous.')
    if (e.cle === 'lattes') {
      e.consignes.push('Visse chaque latte à ses appuis, une vis au moins à chaque bout. Perce avant de visser : une latte se fend facilement.')
      if (e.sous) return
      const portee = Math.max(...l.map((p) => p.taille[p.axe]))
      const appuis = deja.length ? Math.min(...l.map((p) => [...a.contacts.get(p.id)!.keys()].filter((id) => deja.some((q) => q.id === id)).length)) : 0
      e.alertes.push(`${SOLIDITE} Une latte de ${mm(portee)} mm porte sur ${appuis || 'un seul'} appui${appuis > 1 ? 's' : ''}. Charge le sommier peu à peu avant d’y dormir, et ajoute un appui s’il plie.`)
    }
    const recoupees = l.filter((p) => p.contour)
    if (recoupees.length) e.consignes.push(`${liste(uniques(recoupees.map((p) => p.id)))} ${uniques(recoupees.map((p) => p.id)).length > 1 ? 'suivent' : 'suit'} la forme de la paroi : le bord découpé va côté carrosserie, comme sur le dessin.`)
  }

  /** Étapes qui assemblent une partie mobile sur l'établi. */
  const assembler = (l: Piece[], titre: string, fois: number, pieds: boolean) => {
    const corps = a.ordonner(l.map((p) => a.corps(p, l)))
    let groupes = a.grouper(corps, reperes)
    if (l.length <= 6 && !corps.some((c) => c.cle === 'lattes')) groupes = [corps]
    const deja: Piece[] = []
    groupes.forEach((g, i) => {
      const e = creer(groupes.length === 1 ? 'caisse' : g.at(-1)!.cle, `Assemble ${titre}${groupes.length > 1 ? `, ${i + 1} sur ${groupes.length}` : ''}`)
      Object.assign(e, { fois, sous: true, pieds: pieds && !i })
      poser(e, g, deja, true)
      consignerStructure(e, g, deja)
      deja.push(...g.flatMap((c) => c.pieces))
      etapes.push(e)
    })
  }

  // Les pièces qui bougent ensemble forment un corps ; la façade d'un tiroir se pose à part, pour la régler.
  const ouvertures = m.ouvertures ?? []
  const signature = (id: string) => ouvertures.flatMap((o, i) => o.etapes.flatMap((e, j) => (e.pieces.includes(id) ? [`${i}.${j}`] : []))).join(' ')
  const groupesMobiles = new Map<string, Piece[]>()
  const fixes: Piece[] = []
  for (const p of bois) { const s = signature(p.id); if (s) groupesMobiles.set(s, [...(groupesMobiles.get(s) ?? []), p]); else fixes.push(p) }
  const mobiles: Corps[] = []
  for (const [s, l] of groupesMobiles) {
    const ouverture = ouvertures[Number(s.split('.')[0])]
    const cle: CleEtape = ouverture.genre
    const ajouter = (pieces: Piece[], c: CleEtape) => mobiles.push({ cle: c, rang: 0, pieces, ouverture, boite: a.englobe(pieces) })
    if (cle !== 'tiroir') { for (const bloc of a.separer(l)) ajouter(bloc, cle); continue }
    const g = ouverture.etapes.find((e) => e.type === 'glisser') ?? { axe: 2 as Axe, valeur: 1 }
    const bord = (p: Piece) => { const b = a.boites.get(p.id)!; return g.valeur < 0 ? -b.min[g.axe] : b.max[g.axe] }
    const avant = Math.max(...l.map(bord))
    const facade = l.filter((p) => p.genre === 'panneau' && p.axe === g.axe && bord(p) > avant - 1)
    const corps = l.filter((p) => !facade.includes(p))
    if (corps.length && facade.length) { ajouter(corps, 'tiroir'); ajouter(facade, 'facade') } else ajouter(l, 'tiroir')
  }

  const ordre = a.ordonner([...fixes.map((p) => a.corps(p, fixes)), ...mobiles])
  const poses: Piece[] = []
  const prets = new Set<Corps>()
  const empreinte = (c: Corps) => c.pieces.map((p) => rep(p.id)).sort().join(' ')
  // La structure fixe d'abord ; chaque partie mobile est assemblée juste avant d'être montée.
  const premierMobile = ordre.findIndex((c) => c.ouverture)
  const fixesDabord = premierMobile < 0 ? ordre : [...ordre.slice(0, premierMobile), ...ordre.slice(premierMobile).filter((c) => !c.ouverture)]
  const ensuite = premierMobile < 0 ? [] : ordre.slice(premierMobile).filter((c) => c.ouverture)
  const groupesFixes = fixesDabord.length ? a.grouper(fixesDabord, reperes) : []
  groupesFixes.forEach((g, i) => {
    const e = creer(g.at(-1)!.cle)
    const blocs = [...new Set(groupesFixes.flatMap((x) => x.flatMap((c) => (c.bloc === undefined ? [] : [c.bloc]))))]
    if (e.cle === 'caisse' && i) e.titre = 'Complète la structure'
    if (blocs.length > 1 && g[0].bloc !== undefined) {
      const debut = groupesFixes.findIndex((x) => x[0].bloc === g[0].bloc) === i
      e.titre = `${debut ? 'Assemble' : 'Complète'} la ${['première', 'deuxième', 'troisième', 'quatrième', 'cinquième'][blocs.indexOf(g[0].bloc)] ?? 'dernière'} partie de la structure`
    }
    if (e.cle === 'etagere' && g.length === 1) e.titre = 'Pose l’étagère'
    if (e.cle === 'dessus' && g.length === 1 && /^(plan de travail|plateau)/i.test(g[0].pieces[0].nom)) e.titre = `Pose le ${minuscule(g[0].pieces[0].nom)}`
    poser(e, g, poses, e.cle !== 'etagere')
    if (!i && e.cle === 'caisse' && !e.joints.length && g.length > 1) e.titre = 'Dresse les appuis'
    consignerStructure(e, g, poses)
    if (e.cle === 'etagere') e.consignes.push('Enfonce quatre taquets par étagère, à la même hauteur, puis pose l’étagère dessus. En roulant, elle peut se soulever : cale-la ou visse-la si tu n’as pas besoin de la régler.')
    poses.push(...g.flatMap((c) => c.pieces))
    etapes.push(e)
  })

  for (const g of a.grouper(ensuite, reperes)) {
    const cle = g[0].cle
    for (const c of g) {
      if (c.pieces.length < 2 || prets.has(c)) continue
      const memes = g.filter((x) => empreinte(x) === empreinte(c))
      for (const x of memes) prets.add(x)
      const nom = c.ouverture!.nom
      const titre = cle === 'tiroir' ? (memes.length > 1 ? `les ${memes.length} tiroirs identiques` : /^tiroir/i.test(nom) ? `le ${minuscule(nom)}` : `« ${nom} »`)
        : cle === 'table' ? 'la planche' : cle === 'lit' ? 'la partie mobile du lit' : `« ${nom} »`
      assembler(c.pieces, titre, memes.length, cle === 'lit' && c.pieces.some((p) => p.genre === 'barre' && p.axe === 1))
    }
    const e = creer(cle)
    const facade = cle === 'facade'
    poser(e, g, poses, facade)
    if (facade) {
      e.cotes = []
      if (g.length === 1) e.titre = 'Règle et fixe la façade du tiroir'
      e.consignes.push(`Referme ${g.length > 1 ? 'les tiroirs, présente les façades' : 'le tiroir, présente la façade'} avec des cales de 2 mm pour garder un jeu régulier, puis visse depuis l’intérieur du tiroir.`)
    }
    if (cle === 'tiroir') {
      if (g.length === 1) e.titre = 'Monte le tiroir sur ses glissières'
      e.profondeurs = g.map((c) => { const k = Math.max(0, c.sortie?.findIndex((x) => x !== 0) ?? 2); return Math.round(c.boite.max[k] - c.boite.min[k]) })
      e.consignes.push('Sépare chaque glissière en deux : la partie fixe sur le meuble, l’autre sur le côté du tiroir. Pose-les de niveau et parallèles, à la même hauteur des deux côtés, puis emboîte le tiroir.')
      for (const c of g) {
        const bas = c.boite.min[1] - a.englobe(poses.length ? poses : c.pieces).min[1]
        e.cotes.push({ pieces: c.pieces.map((p) => p.id), texte: `${c.ouverture!.nom} : dessous à ${mm(bas)} mm du bas du meuble` })
      }
    }
    if (cle === 'porte' || cle === 'couvercle') {
      if (cle === 'porte' && g.length === 1) e.titre = 'Pose la porte'
      for (const c of g) {
        const cote = charniere(c, c.pieces.map((p) => p.id))
        if (cote) e.cotes.push({ pieces: c.pieces.map((p) => p.id), texte: `charnières ${cote}` })
        if (cote === BORDS[1][1]) e.relevantes = (e.relevantes ?? 0) + 1
      }
      e.consignes.push(cle === 'porte' ? 'Visse les charnières dans la porte, puis leurs embases sur le meuble. Règle ensuite un jeu de 2 mm tout autour avec les vis de réglage.'
        : 'Visse la charnière sur toute sa longueur, d’abord sur la partie qui se relève, puis sur le meuble. Attention aux doigts : prévois de quoi la bloquer ouverte.')
      if (e.relevantes) e.consignes.push('Pose les vérins à gaz en dernier, porte ouverte, en suivant leur schéma de perçage. Leur force dépend du poids de la porte.')
    }
    if (cle === 'table') {
      const pied = m.pieces.some((p) => /^pied de table/i.test(p.nom))
      if (!pied) e.titre = 'Pose la planche'
      e.consignes.push('Pose la planche sur ses deux tasseaux, sans la visser : elle doit s’enlever à la main. Ponce ses arêtes et vérifie qu’elle ne frotte pas.')
      if (pied) e.consignes.push('Visse une embase au milieu, sous la planche, et l’autre au plancher, bien à l’aplomb. Prends des vis plus courtes que l’épaisseur du bois.', 'Fixe deux colliers sous la planche pour y ranger le tube quand la table est démontée.')
      e.alertes.push('En roulant, bloque la planche et le pied avec un loquet ou une sangle : posés seulement, ils partiraient au premier coup de frein.')
      if (pied) e.alertes.push('Une table sur un seul pied n’est pas faite pour s’asseoir dessus. L’application ne vérifie pas la tenue du pied.')
    }
    if (cle === 'lit') {
      const pivotent = g.filter((c) => c.ouverture!.etapes.some((x) => x.type === 'tourner' && c.pieces.some((p) => x.pieces.includes(p.id))))
      const glissent = g.filter((c) => !pivotent.includes(c))
      if (glissent.length) e.consignes.push(`${liste(uniques(glissent.flatMap((c) => c.pieces.map((p) => p.id))))} : ne visse et ne colle rien aux parties fixes du meuble. L’ensemble doit coulisser librement ; ponce et cire les appuis s’il force.`)
      const deportes = m.quincaillerie.some((q) => /pivot déporté/i.test(q.nom))
      if (deportes) e.consignes.push(
        'Relie les deux dossiers par la charnière piano, sous le bois, le long du bord qui monte. Pose ensuite les quatre ferrures de pivot aux bouts des assises : leur axe doit arriver au niveau du dessus des coussins, sinon les coussins se coincent.',
        'Fixe la sangle au milieu, sur cette charnière. À plat, le lit est bloqué : tire la sangle vers le haut pour lancer le mouvement, puis pousse.')
      else for (const c of pivotent) {
        const cote = charniere(c, c.pieces.map((p) => p.id))
        e.cotes.push({ pieces: c.pieces.map((p) => p.id), texte: `charnière ${cote ?? 'selon le dessin'}, meuble plié` })
      }
      if (pivotent.length) e.consignes.push('Fixe d’abord les charnières sans serrer, plie et déplie doucement, corrige, puis serre tout.')
      e.alertes.push(`${SOLIDITE} Pour un lit, essaie-le déplié en le chargeant peu à peu, et vérifie que chaque pied touche le sol et reste bloqué.`)
    }
    poses.push(...g.flatMap((c) => c.pieces))
    etapes.push(e)
  }

  // Équipements achetés, puis couchage.
  const appareils = m.pieces.filter((p) => p.genre === 'equipement')
  const matelas = appareils.filter((p) => COUCHAGE.test(p.nom)), autres = appareils.filter((p) => !COUCHAGE.test(p.nom))
  const divers = m.quincaillerie.filter((q) => q.quantite > 0 && /^(?!vis|charnière|vérin|loquet|taquet|paires? de glissières|poignée|équerre|push|aimant|verrou|ferrures? de pivot|sangle)/i.test(q.nom))
  if (autres.length || divers.length) {
    const e = creer('equipement')
    e.deja = bois.map((p) => p.id)
    e.pieces = autres.filter((p) => !p.compris).map((p) => p.id)
    e.blocs = autres.filter((p) => !p.compris).map((p) => ({ nom: p.nom, pieces: [p.id] }))
    if (divers.some((q) => /évier|robinet/i.test(q.nom))) e.consignes.push('Pose l’évier dans son ouverture avec un joint silicone, puis raccorde la bonde, la pompe et le robinet. Fais couler de l’eau avant de ranger quoi que ce soit dessous.')
    if (divers.some((q) => /tringle/i.test(q.nom))) e.consignes.push('Visse les supports de la tringle à la même hauteur des deux côtés.')
    if (divers.some((q) => /grille/i.test(q.nom))) e.consignes.push('Place une grille d’aération en bas et une en haut : l’appareil a besoin d’air pour refroidir.')
    if (autres.length) e.consignes.push('Suis la notice de chaque appareil et attache-le : il ne doit pas pouvoir bouger en roulant.')
    if ([...autres.map((p) => p.nom), ...divers.map((q) => q.nom)].some((n) => /gaz|réchaud/i.test(n))) e.alertes.push('Gaz : fais contrôler le raccordement par un professionnel, garde une aération basse et un détecteur de monoxyde de carbone.')
    // Ce qui voyage dans un tiroir se pose tiroir ouvert.
    const etat = Object.fromEntries(ouvertures.filter((x) => x.etapes.some((y) => autres.some((p) => y.pieces.includes(p.id)))).map((x) => [x.id, 1]))
    if (Object.keys(etat).length) e.etat = etat
    etapes.push(e)
  }
  if (matelas.length) {
    const e = creer('couchage')
    e.deja = [...bois, ...autres].map((p) => p.id)
    e.pieces = matelas.map((p) => p.id)
    e.blocs = matelas.map((p) => ({ nom: p.nom.replace(/ [\d,.]+ × .*$/, ''), pieces: [p.id] }))
    if (!matelas.some((p) => /^matelas/i.test(p.nom))) e.titre = 'Pose les coussins'
    if (matelas.length === 1) e.titre = /^matelas/i.test(matelas[0].nom) ? 'Pose le matelas' : 'Pose le coussin'
    e.consignes.push(ouvertures.some((x) => x.genre === 'lit') ? 'Mets chaque coussin à sa place meuble plié, puis déplie le lit une fois pour vérifier qu’ils se rejoignent.' : 'Garde un peu d’air dessous, sinon la condensation mouille la mousse.')
    etapes.push(e)
  }
  const f = creer('fixation')
  f.deja = m.pieces.map((p) => p.id)
  f.consignes.push('Présente le meuble à sa place, puis fixe-le à la structure métallique du van (montants, traverses, points d’arrimage), jamais seulement à la tôle ou à un habillage.', 'Avant chaque perçage, regarde ce qu’il y a derrière et dessous : câbles, réservoir, conduites de frein, airbags. Traite le métal percé contre la rouille.')
  f.alertes.push(`Atelier Van ne calcule pas les fixations. Au freinage ou dans un choc, un meuble mal tenu devient un projectile : fais valider le nombre, la taille et la place des fixations par un professionnel.`)
  etapes.push(f)

  /* Perçages et découpes à préparer à plat. */
  const p0 = creer('percage')
  const percer = (p: Piece, retourne: boolean, trous: { u: number; v: number; d: number }[], texte: string) => {
    // Deux pièces de même repère et percées pareil n'ont besoin que d'un dessin.
    if (p0.percages.some((x) => rep(x.piece) === rep(p.id) && x.retourne === retourne && JSON.stringify(x.trous) === JSON.stringify(trous))) return
    p0.percages.push({ piece: p.id, retourne, trous, texte })
    if (!p0.pieces.includes(p.id)) p0.pieces.push(p.id)
  }
  const etageres = etapes.find((e) => e.cle === 'etagere')
  if (etageres) for (const q of fixes.filter((x) => x.genre === 'panneau' && x.axe === 0 && droite(x))) {
    const c = a.boites.get(q.id)!
    // Une étagère au contact de ce côté, par sa gauche ou par sa droite.
    const contre = etageres.pieces.map((id) => ({ id, b: a.boites.get(id)! })).filter(({ b }) => b.min[1] > c.min[1] && b.max[1] < c.max[1])
    for (const [l, retourne] of [[contre.filter(({ b }) => Math.abs(b.min[0] - c.max[0]) < 2), true], [contre.filter(({ b }) => Math.abs(b.max[0] - c.min[0]) < 2), false]] as const) if (l.length)
      percer(q, retourne, l.flatMap(({ b }) => [b.min[2] + 40, b.max[2] - 40].map((z) => ({ u: Math.round(z - c.min[2]), v: Math.round((b.min[1] - c.min[1]) * 10) / 10, d: 5 }))),
        `trous de taquets à ${liste([...new Set(l.map(({ b }) => mm(b.min[1] - c.min[1])))])} mm du bas, pour ${liste(uniques(l.map((x) => x.id)))}`)
  }
  for (const c of mobiles.filter((x) => x.cle === 'porte')) {
    const cote = charniere(c, c.pieces.map((p) => p.id)), p = c.pieces.reduce((x, y) => (x.taille[0] * x.taille[1] >= y.taille[0] * y.taille[1] ? x : y))
    if (!cote || p.axe === 1 || (m.quincaillerie.some((q) => /charnière/i.test(q.nom)) && !m.quincaillerie.some((q) => /charnières? invisible/i.test(q.nom)))) continue
    const l = p.taille[p.axe === 2 ? 0 : 2], h = p.taille[1], face = faceDe(m, c.ouverture!), enLong = cote === BORDS[1][0] || cote === BORDS[1][1], long = enLong ? l : h
    const retrait = Math.round(Math.min(100, long / 4) / 5) * 5, bord = BORDS.some((b) => b[0] === cote) ? 22 : (enLong ? h : l) - 22
    percer(p, face === 'avant' || face === 'gauche', [retrait, long - retrait].map((x) => (enLong ? { u: x, v: bord, d: 35 } : { u: bord, v: x, d: 35 })),
      `charnières ${cote}${face === 'avant' ? ' vu de face' : face === 'arriere' ? ' vu de l’avant du meuble' : ''} : 2 cuvettes Ø 35 mm à ${mm(retrait)} mm environ de chaque bout`)
  }
  const ajourees = bois.filter((p) => p.decoupes.length)
  for (const p of ajourees) {
    const ou = (d: { u: number; v: number }) => `à ${mm(d.u)} mm de la gauche${p.axe === 0 ? ' du dessin (l’arrière du meuble)' : ''} et ${mm(d.v)} mm du bas${p.axe === 1 ? ' du dessin (l’arrière du meuble)' : ''}`
    percer(p, false, [], p.decoupes.map((d) => (d.forme === 'rond' ? `trou Ø ${mm(d.l)} mm, centre ${ou(d)}` : `ouverture de ${mm(d.l)} × ${mm(d.h)} mm, ${ou(d)}`)).join(' ; '))
  }
  if (p0.pieces.length) {
    p0.consignes.push('C’est plus facile avant l’assemblage.')
    if (etageres) p0.consignes.push('Taquets : deux trous de Ø 5 mm par côté, à 40 mm environ de l’avant et de l’arrière. Mets un repère sur le foret pour ne pas traverser.')
    if (mobiles.some((x) => x.cle === 'porte')) p0.consignes.push('Charnières : la profondeur et la distance au bord sont sur leur fiche. Essaie d’abord sur une chute de la même épaisseur.')
    if (ajourees.some((p) => /plan de travail/i.test(p.nom))) p0.consignes.push('Évier : trace l’ouverture avec le gabarit fourni avec le tien, qui l’emporte sur les cotes du plan.')
    etapes.unshift(p0)
  }

  // Les joints se disent par repères ; les vis trop longues sont signalées.
  const { aPrevoir, enTrop } = distribuer(etapes, m.quincaillerie)
  const tenues = new Set(etapes.flatMap((e) => e.joints.flatMap((j) => [j.de, j.vers])))
  for (const e of etapes) {
    const libres = e.cle === 'etagere' || e.cle === 'percage' || fixes.length < 2 ? [] : fixes.filter((p) => e.pieces.includes(p.id) && !tenues.has(p.id) && !APPUI_VOISIN.test(p.nom))
    if (libres.length) e.alertes.push(`${liste(uniques(libres.map((p) => p.id)))} ne s’appuie${uniques(libres.map((p) => p.id)).length > 1 ? 'nt' : ''} à plat sur aucune autre pièce : l’application ne peut pas dire où visser. Prévois un tasseau ou des équerres.`)
    const dosADos = e.joints.filter((j) => j.genre === 'face').map((j) => epaisseur(a.pieces.get(j.de)!) + epaisseur(a.pieces.get(j.vers)!))
    const max = Math.min(...dosADos) - 3, longue = Math.max(0, ...e.quincaillerie.map((q) => longueurVis(q.nom)))
    if (dosADos.length && longue > max && !e.quincaillerie.some((q) => longueurVis(q.nom) && longueurVis(q.nom) <= max)) e.alertes.push(`Là où deux panneaux sont vissés face contre face, des vis de ${longue} mm ressortiraient : prends-en de ${Math.floor(max / 5) * 5} mm au plus.`)
  }

  const a40 = m.quincaillerie.map((q) => q.nom).concat(aPrevoir.map((q) => q.nom))
  const a_ = (r: RegExp) => a40.some((n) => r.test(n))
  const outils = [
    'Visseuse et embouts', 'Forets bois de 3 mm et fraise à noyer', 'Mètre, équerre et crayon', 'Serre-joints, au moins 4', 'Colle à bois et chiffon humide', 'Papier de verre (grain 120)',
    ...(a_(/charnières? invisible/i) ? ['Foret à charnières Ø 35 mm'] : []), ...(a_(/taquet/i) ? ['Foret de 5 mm'] : []), ...(a_(/push-lock/i) ? ['Scie cloche au diamètre des loquets'] : []),
    ...(ajourees.length || o.recoupe?.length ? ['Scie sauteuse'] : []), ...(a_(/glissière|équerre/i) ? ['Niveau à bulle'] : []), ...(a_(/évier/i) ? ['Pistolet et silicone sanitaire'] : []),
  ]
  const preparation = [
    'Écris au crayon le repère de chaque pièce, le même que sur les plans de découpe, sur une face qui ne se verra pas.',
    'Compte les pièces et la quincaillerie, puis ponce les arêtes.',
    'Perce toujours un avant-trou de 3 mm et noie la tête des vis : le contreplaqué se fend près des bords.',
    ...(o.recoupe?.length ? ['Essaie les pièces recoupées dans le van avant de coller quoi que ce soit : une paroi n’est jamais exactement comme sur le plan.'] : []),
    'Gauche, droite, avant et arrière s’entendent face au meuble : sa façade est l’avant.',
  ]
  const controles = [
    'Secoue le meuble dans tous les sens : rien ne doit bouger ni grincer.',
    ...(ouvertures.length ? ['Ouvre et ferme tout. Fermé, rien ne doit pouvoir s’ouvrir seul en roulant.'] : []),
    ...(ouvertures.some((x) => x.genre === 'lit') ? ['Déplie et replie le lit plusieurs fois, d’abord sans charge.'] : []),
    'Roule quelques kilomètres sur une route bosselée, puis resserre toutes les vis. Recommence après un mois.',
  ]
  return { lignes, reperes, outils, preparation, etapes: etapes.map(({ sous: _s, mobiles: _m, relevantes: _r, profondeurs: _d, pieds: _q, ...e }) => e), controles, aPrevoir, enTrop }
}

/** Où passent les vis, en repères : « à travers A1, dans A2 et A5 ». */
export function vissage(e: EtapeNotice, reperes: Map<string, string>): string[] {
  const longueurs = new Set(e.joints.filter((j) => j.nombre).map((j) => j.longueur))
  const l = new Map<string, Set<string>>()
  for (const j of e.joints) {
    const cle = `${j.genre === 'equerre' ? 'équerre' : longueurs.size > 1 ? `vis de ${j.longueur} mm` : ''}|${reperes.get(j.de)}`
    l.set(cle, (l.get(cle) ?? new Set()).add(reperes.get(j.vers)!))
  }
  const tri = (x: Iterable<string>) => { const t = [...x].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })); return t.length < 2 ? t[0] : `${t.slice(0, -1).join(', ')} et ${t.at(-1)}` }
  return [...l].map(([cle, vers]) => {
    const [genre, de] = cle.split('|')
    return genre === 'équerre' ? `Colle ${de} à ${tri(vers)} et renforce avec une équerre.` : `Visse à travers ${de}, dans ${tri(vers)}${genre && ` (${genre})`}.`
  })
}

/** Vis que demandent les assemblages d'un meuble, pour sa liste de courses. */
export function visDe(m: Meuble): Quincaillerie[] {
  const n = new Map<number, number>()
  for (const e of notice({ ...m, quincaillerie: m.quincaillerie.filter((q) => !longueurVis(q.nom)) }, 0).etapes)
    for (const j of [...e.joints, ...(e.auVoisin ? [e.auVoisin] : [])]) if (j.nombre) n.set(j.longueur, (n.get(j.longueur) ?? 0) + j.nombre * e.fois)
  return [...n].sort(([a], [b]) => a - b).map(([l, quantite]) => ({ nom: nomVis(l), quantite }))
}
