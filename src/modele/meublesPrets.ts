import type { Aeration, Axe, ChoixMateriaux, Decoupe, Etape, GenreOuverture, Materiau, Meuble, Ouverture, Piece, Quincaillerie, ReglagesBloc, V3 } from './types'
import { nouvelId } from './types'
import { porteeDessus } from './resistance'
import { construireBloc, type Echec } from './bloc'
import { EQUIPEMENTS } from './equipements'
import { seMonte, visDe } from './notice'

export interface Parametre { cle: string; nom: string; min: number; max: number; pas: number; defaut: number; unite?: string; /** Noms des valeurs, à partir de `min`, quand l'option est un choix. */ choix?: string[]
  /** Contenance en litres : part du volume extérieur. Elle suit la taille quand l'appareil est redimensionné. */
  volume?: number
  /** Valeur des projets enregistrés avant l'arrivée de l'option. */
  ancien?: number }
/** Modèle vendu d'un équipement, avec ses vraies cotes. */
export interface Variante { nom: string; taille: V3; params: Record<string, number> }

type V3Texte = [string, string, string]
export interface Limite { axe: Axe; min?: number; max?: number; raison: string }
/** Option demandée que le meuble ne peut pas suivre à sa taille actuelle. */
export interface OptionLimitee { cle: string; valeur: number; raison: string }

export interface ModeleMeuble {
  id: string
  nom: string
  categorie: string
  description: string
  taille: V3
  min: V3
  max: V3
  /** Ce qui empêche de descendre sous le minimum, en largeur, hauteur et profondeur. */
  raisons?: V3Texte
  /** Ce qu'il faut faire pour dépasser le maximum. */
  raisonsMax?: V3Texte
  /** Limites qui dépendent des autres cotes du meuble. */
  limites?: (c: Contexte) => Limite[]
  params: Parametre[]
  /** Modèles vendus, et l'option qui les classe du plus petit au plus grand. */
  modeles?: Variante[]
  mesure?: string
  /** Hauteur de pose par défaut au-dessus du plancher. */
  poseHauteur?: number
  /** Pièce maîtresse posée au centre, dans l'axe du véhicule, plutôt que contre une paroi. */
  auCentre?: boolean
  /** Façade tournée vers les portes arrière du véhicule. */
  versArriere?: boolean
  /** Se pose sur le toit du véhicule. */
  toit?: boolean
  /** Se pose sur un flanc ou une porte arrière, à l'extérieur. */
  flanc?: boolean
  /** Un tiroir sort par un bout du meuble : posé contre une paroi, il est tourné vers les portes arrière. */
  sortieArriere?: boolean
  /** Grilles à garder dégagées, selon la taille (appareils à compresseur). */
  aeration?: (taille: V3) => Aeration
  materiaux?: Partial<ChoixMateriaux>
  construire: (c: Contexte) => void
}

const CHOIX_DEFAUT: ChoixMateriaux = { structure: 'peuplier15', facade: 'peuplier15', fond: 'peuplier5' }
const JEU = 2

export class Contexte {
  pieces: Piece[] = []
  quincaillerie = new Map<string, number>()
  ouvertures: Ouverture[] = []
  limitees: OptionLimitee[] = []
  /** Zones d'un bloc refermées parce que ce qu'on y a mis ne rentre pas. */
  echecs: Echec[] = []
  readonly L: number
  readonly H: number
  readonly P: number
  private p: Record<string, number>
  private choix: ChoixMateriaux
  private materiaux: Materiau[]
  constructor(taille: V3, p: Record<string, number>, choix: ChoixMateriaux, materiaux: Materiau[], readonly bloc: ReglagesBloc = {}) {
    ;[this.L, this.H, this.P] = taille
    this.p = p
    this.choix = choix
    this.materiaux = materiaux
  }

  param(cle: string) { return this.p[cle] ?? 0 }
  /** Option ramenée à ce que la taille du meuble permet ; la raison est montrée à l'utilisateur. */
  jusqua(cle: string, maxi: number, raison: string) {
    const v = this.param(cle)
    if (v <= maxi) return v
    this.limitees = [...this.limitees.filter((x) => x.cle !== cle), { cle, valeur: maxi, raison }]
    return maxi
  }
  mat(id: string) {
    const m = this.materiaux.find((x) => x.id === id)
    if (!m) throw new Error(`Matériau introuvable : ${id}`)
    return m
  }
  choisi(role: keyof ChoixMateriaux) { return this.mat(this.choix[role]) }
  ep(role: keyof ChoixMateriaux) { return this.mat(this.choix[role]).epaisseur }
  /** Plus grande cote d'une pièce dont l'autre mesure `a`, dans un panneau du commerce aux bords dressés ; 0 si aucune ne convient. */
  debite(a: number, role: keyof ChoixMateriaux = 'structure') {
    const m = this.mat(this.choix[role]), grand = Math.max(m.longueur, m.largeur) - 20, petit = Math.min(m.longueur, m.largeur) - 20
    return a <= petit ? grand : a <= grand ? petit : 0
  }
  tient(a: number, b: number) { return b <= this.debite(a) }

  /** Panneau posé par son coin minimal ; a et b sont ses dimensions sur les deux axes du plan, dans l'ordre x, y, z. */
  panneau(nom: string, role: keyof ChoixMateriaux, axe: Axe, pos: V3, a: number, b: number, decoupes: Omit<Decoupe, 'id'>[] = []) {
    if (a < 5 || b < 5) return
    const e = this.ep(role)
    const taille: V3 = axe === 0 ? [e, a, b] : axe === 1 ? [a, e, b] : [a, b, e]
    const m = this.mat(this.choix[role])
    // Veinage : vertical sur les pièces debout, dans la largeur sur les pièces à plat.
    const fil = !m.fil ? 'libre' : axe === 1 ? 'u' : 'v'
    this.pieces.push({
      id: nouvelId('p'), nom, genre: 'panneau', materiau: m.id, taille, pos, rot: [0, 0, 0], axe, fil,
      decoupes: decoupes.map((d) => ({ ...d, id: nouvelId('d') })),
    })
  }
  barre(nom: string, materiau: string, axe: Axe, pos: V3, longueur: number, aPlat: Axe = 1) {
    if (longueur < 5) return
    const m = this.mat(materiau)
    const taille: V3 = [m.largeur, m.largeur, m.largeur]
    taille[axe] = longueur
    taille[aPlat === axe ? ((axe + 1) % 3) as Axe : aPlat] = m.epaisseur
    this.pieces.push({ id: nouvelId('p'), nom, genre: 'barre', materiau, taille, pos, rot: [0, 0, 0], axe, fil: 'libre', decoupes: [] })
  }
  equipement(nom: string, taille: V3, pos: V3, couleur: string, poids = 0, compris = false) {
    this.pieces.push({ id: nouvelId('p'), nom, genre: 'equipement', materiau: '', taille, pos, rot: [0, 0, 0], axe: 1, fil: 'libre', decoupes: [], couleur, poids, ...(compris && { compris }) })
  }
  /** Identifiants des pièces ajoutées par `f`. */
  groupe(f: () => void): string[] {
    const n = this.pieces.length
    f()
    return this.pieces.slice(n).map((x) => x.id)
  }
  /** L'identifiant suit l'ordre de création : il reste le même quand le meuble est recalculé. */
  ouverture(nom: string, genre: GenreOuverture, etapes: Etape[], id = `${genre}${this.ouvertures.length + 1}`) {
    const utiles = etapes.filter((e) => e.pieces.length)
    if (utiles.length) this.ouvertures.push({ id, nom, genre, etapes: utiles })
  }
  /** Échange la gauche et la droite du meuble. */
  retourner() {
    for (const q of this.pieces) {
      q.pos[0] = this.L - q.pos[0] - q.taille[0]
      if (q.axe !== 0) for (const d of q.decoupes) d.u = q.taille[0] - d.u - (d.forme === 'rond' ? 0 : d.l)
    }
    for (const o of this.ouvertures) for (const e of o.etapes) {
      e.pivot = [this.L - e.pivot[0], e.pivot[1], e.pivot[2]]
      if ((e.type === 'glisser') === (e.axe === 0)) e.valeur = -e.valeur
    }
  }
  quinc(nom: string, quantite: number) {
    if (quantite > 0) this.quincaillerie.set(nom, (this.quincaillerie.get(nom) ?? 0) + quantite)
  }

  /** Côtés, dessus, dessous et fond ; renvoie le volume intérieur. */
  caisson(o: { y0?: number; H?: number; P?: number; x0?: number; L?: number; dessus?: boolean; fond?: boolean } = {}) {
    const { y0 = 0, x0 = 0, L = this.L, P = this.P, dessus = true, fond = true } = o
    const H = o.H ?? this.H - y0
    const e = this.ep('structure')
    const f = fond ? this.ep('fond') : 0
    this.panneau('Côté gauche', 'structure', 0, [x0, y0, f], H, P - f)
    this.panneau('Côté droit', 'structure', 0, [x0 + L - e, y0, f], H, P - f)
    this.panneau('Dessous', 'structure', 1, [x0 + e, y0, f], L - 2 * e, P - f)
    if (dessus) this.panneau('Dessus', 'structure', 1, [x0 + e, y0 + H - e, f], L - 2 * e, P - f)
    if (fond) this.panneau('Fond', 'fond', 2, [x0, y0, 0], L, H)
    return { x: x0 + e, y: y0 + e, z: f, l: L - 2 * e, h: H - (dessus ? 2 : 1) * e, p: P - f }
  }
  pasEtageres(h: number, n: number) { return (h - n * this.ep('structure')) / (n + 1) }
  /** Nombre d'étagères demandé, tant qu'il reste 40 mm entre elles. */
  nombreEtageres(h: number, cle = 'etageres') { return this.jusqua(cle, Math.max(0, Math.floor((h - 40) / (this.ep('structure') + 40))), 'il faut garder 40 mm entre deux étagères') }
  /** Nombre de portes demandé, tant que chacune garde 100 mm. */
  nombrePortes(cote: number) { return this.jusqua('portes', Math.max(1, Math.floor(cote / 100)), 'chaque porte doit garder 100 mm de large') }
  etageres(v: ReturnType<Contexte['caisson']>, n: number, retrait = 20) {
    const e = this.ep('structure')
    const pas = this.pasEtageres(v.h, n)
    for (let i = 0; i < n; i++) this.panneau(n > 1 ? `Étagère ${i + 1}` : 'Étagère', 'structure', 1, [v.x, Math.round(v.y + (i + 1) * pas + i * e), v.z], v.l, v.p - retrait)
    this.quinc('Taquets d’étagère', n * 4)
  }
  portes(n: number, x: number, y: number, l: number, h: number, relevante = false, nom = 'Porte', premiereADroite = false) {
    const lp = Math.floor((l - JEU * (n + 1)) / n)
    for (let i = 0; i < n; i++) {
      const titre = n > 1 ? `${nom} ${i + 1}` : nom
      const x0 = x + JEU + i * (lp + JEU)
      const pieces = this.groupe(() => this.panneau(titre, 'facade', 2, [x0, y + JEU, this.P - this.ep('facade')], lp, h - 2 * JEU))
      // Charnières à gauche puis à droite, pour que deux portes voisines s'ouvrent dos à dos.
      const droite = (i % 2 === 1) !== premiereADroite
      this.ouverture(titre, 'porte', [relevante
        ? tourner(pieces, 0, [0, y + h - JEU, this.P], -90)
        : tourner(pieces, 1, [droite ? x0 + lp : x0, 0, this.P], droite ? 90 : -90)])
    }
    this.quinc('Charnières invisibles', n * 2)
    if (relevante) this.quinc('Vérins à gaz', n * 2)
    this.quinc('Loquets push-lock', n)
  }
  tiroirs(nombre: number, x: number, y: number, l: number, h: number, interieur: { x: number; l: number; z: number; p: number }, base = 'Tiroir', zFacade = this.P, rienAuDessus = false) {
    // Sous 97 mm de façade, la caisse du tiroir ne rentre plus : on en met moins.
    const maxi = Math.max(1, Math.floor(h / 97))
    const n = base === 'Tiroir' && nombre > 1 ? this.jusqua('tiroirs', maxi, 'il faut 97 mm de haut par tiroir') : Math.min(nombre, maxi)
    const e = this.ep('structure')
    const ef = this.ep('fond')
    const hf = Math.floor((h - JEU * (n + 1)) / n)
    const GLISSIERE = 13
    const lt = interieur.l - 2 * GLISSIERE
    const pt = Math.floor((interieur.p - 10) / 50) * 50
    for (let i = 0; i < n; i++) {
      const yf = y + JEU + i * (hf + JEU)
      const nom = n > 1 ? `${base} ${i + 1}` : base
      // Sous la caisse, 17 mm laissent passer le dessous du meuble et le jeu. Au-dessus, 4 mm suffisent si la façade ne cache pas un panneau.
      const ht = Math.max(50, rienAuDessus ? hf - 21 - ef : hf - 40)
      const x0 = interieur.x + GLISSIERE
      const y0 = yf + 17
      const z0 = interieur.z + interieur.p - pt
      const pieces = this.groupe(() => {
      this.panneau(`${nom}, façade`, 'facade', 2, [x + JEU, yf, zFacade - this.ep('facade')], l - 2 * JEU, hf)
      this.panneau(`${nom}, côté gauche`, 'structure', 0, [x0, y0 + ef, z0], ht, pt)
      this.panneau(`${nom}, côté droit`, 'structure', 0, [x0 + lt - e, y0 + ef, z0], ht, pt)
      this.panneau(`${nom}, avant`, 'structure', 2, [x0 + e, y0 + ef, z0 + pt - e], lt - 2 * e, ht)
      this.panneau(`${nom}, arrière`, 'structure', 2, [x0 + e, y0 + ef, z0], lt - 2 * e, ht)
      this.panneau(`${nom}, fond`, 'fond', 1, [x0, y0, z0], lt, pt)
      })
      this.ouverture(nom, 'tiroir', [glisser(pieces, 2, pt)])
    }
    this.quinc(`Paires de glissières à billes ${pt} mm`, n)
    this.quinc('Loquets push-lock', n)
  }
}

const tourner = (pieces: string[], axe: Axe, pivot: V3, valeur: number, de = 0, a = 1): Etape => ({ pieces, type: 'tourner', axe, pivot, valeur, de, a })
const glisser = (pieces: string[], axe: Axe, valeur: number, de = 0, a = 1): Etape => ({ pieces, type: 'glisser', axe, pivot: [0, 0, 0], valeur, de, a })
const poidsMousse = (l: number, h: number, e: number) => Math.round(((l * h * e * 35) / 1e9) * 10) / 10

const p = (cle: string, nom: string, min: number, max: number, defaut: number, pas = 1, unite?: string): Parametre => ({ cle, nom, min, max, defaut, pas, unite })

const coussin = (c: Contexte, nom: string, taille: V3, pos: V3) => {
  const [e, ...autres] = [...taille].sort((a, b) => a - b)
  c.equipement(`${nom} ${autres.reverse().map(Math.round).join(' × ')} × ${Math.round(e)} mm`, taille, pos, '#8fa9a4', poidsMousse(...taille))
}

/** Caisson ouvert vers l'avant, fermé par des tiroirs ou par un panneau. */
function coffre(c: Contexte, x: number, L: number, P: number, H: number, tiroirs: number, suffixe = '', enLargeur = true, profondeur = 710, bandeau = 60, bandeauMini = 0) {
  const e = c.ep('structure'), ef = c.ep('facade'), pc = P - ef
  c.panneau(`Côté gauche${suffixe}`, 'structure', 0, [x, 0, 0], H, pc)
  c.panneau(`Côté droit${suffixe}`, 'structure', 0, [x + L - e, 0, 0], H, pc)
  c.panneau(`Dessous${suffixe}`, 'structure', 1, [x + e, 0, 0], L - 2 * e, pc)
  c.panneau(`Arrière${suffixe}`, 'structure', 2, [x + e, e, 0], L - 2 * e, H - e)
  const n = tiroirs && enLargeur ? c.jusqua('tiroirs', Math.max(1, Math.floor(L / 250)), 'chaque tiroir garde au moins 250 mm de large') : 1
  // Quand les séparations portent d'assez près le plateau posé dessus, une traverse ne ferait que voler de la hauteur aux tiroirs.
  if (tiroirs && bandeau === 60 && (L - e) / n - e <= porteeDessus(c.choisi('structure'))) bandeau = bandeauMini
  const ht = H - bandeau
  // Un sommier profond plierait en son milieu : une traverse le porte, au-dessus des tiroirs.
  const milieu = (i: number, x0: number, l: number) => { if (bandeau > 60 && pc > 800) c.panneau(`Traverse du milieu${i ? ` ${i}` : ''}${suffixe}`, 'structure', 2, [x0, ht, Math.round((pc - e) / 2)], l, bandeau) }
  if (!tiroirs) { milieu(0, x + e, L - 2 * e); c.panneau(`Face avant${suffixe}`, 'facade', 2, [x, 0, pc], L, H); return }
  // Une traverse ferme le haut et porte le sommier ; les tiroirs passent dessous.
  c.panneau(`Traverse avant${suffixe}`, 'facade', 2, [x, ht, pc], L, bandeau)
  const sep = (i: number) => x + Math.round((i * (L - e)) / n)
  const bord = (i: number) => (i === 0 ? x : i === n ? x + L : sep(i) + Math.round(e / 2))
  for (let i = 1; i < n; i++) c.panneau(`Séparation ${i}${suffixe}`, 'structure', 0, [sep(i), e, e], H - e, pc - e)
  for (let i = 0; i < n; i++) milieu(n > 1 ? i + 1 : 0, sep(i) + e, sep(i + 1) - sep(i) - e)
  // Au-delà de 700 mm, les glissières deviennent rares et chères.
  const p = Math.min(pc - e, profondeur)
  for (let i = 0; i < n; i++)
    c.tiroirs(enLargeur ? 1 : tiroirs, bord(i), 0, bord(i + 1) - bord(i), ht, { x: sep(i) + e, l: sep(i + 1) - sep(i) - e, z: pc - p, p }, (n > 1 ? `Tiroir ${i + 1}` : 'Tiroir') + suffixe, P, true)
}

/** La traverse mobile porte seule le bord du lit, d'un pied à l'autre : un chevron posé sur chant. Plié, elle cache le haut du coffre. */
const TRAVERSE = 'montant95'
const hauteurTraverse = (c: Contexte) => c.mat(TRAVERSE).largeur
/** Une latte sur deux s'arrête en route : celles d'un lit peigne portent deux fois plus que dans un lit ordinaire. */
const LATTE_PEIGNE = 'latte27'

/** Lattes vissées à plat sous un plateau qui se replie. */
const RENFORT = 'latte27'
/** Charnière d'un pied repliable : ouvert, il se dresse entre elle et le renfort voisin. */
const BORD_PIED = 100
/** Hauteur d'une embase de pied de table, vissée au plancher ou sous le plateau. */
const EMBASE = 20
/** Le tube se range à côté de son embase : largeur qu'il faut à la planche. */
const LARGEUR_PIED = 360
/** Profondeur qu'il faut à la planche en plus de la hauteur du lit, pour une table 100 mm plus haute que lui. */
const placePied = (c: Contexte) => 100 - c.ep('structure') - 2 * EMBASE + 20
/** Places des renforts sur une longueur : deux aux bords, d'autres entre eux si elle est grande. */
const rives = (l: number, n = 3): [number, number][] => { const k = l > 800 ? n : 2; return Array.from({ length: k }, (_, i) => [i + 1, Math.round(((l - 70) * i) / (k - 1))]) }

/** Coffre ordinaire d'un lit peigne : les pieds de la partie mobile passent de chaque côté. */
const coffreSimple = (c: Contexte) => (pb: number, yl: number) => {
  const x = c.mat('tasseau45').epaisseur + JEU
  coffre(c, x, c.L - 2 * x, pb, yl, c.param('tiroirs'), '', true, 710, hauteurTraverse(c) + JEU)
}

/** Banquette le jour, lit la nuit : le dossier complète l'assise. `hc` est la hauteur gardée sous le coussin. */
function banquettePeigne(c: Contexte, hc: number, faireCoffre: (pb: number, yl: number) => void) {
  const m = c.jusqua('matelas', c.H - hc - 260, 'il faut la place de l’assise et du dossier')
  // Le dossier a la largeur qui manque au lit déplié.
  const w = Math.max(100, c.jusqua('deplie', Math.min(2 * c.P - 150, c.P + c.H - m - hc), 'le dossier et les lattes ne peuvent pas aller plus loin') - c.P)
  const hs = c.H - m - w
  const mobiles = sommierPeigne(c, hs, faireCoffre)
  coussin(c, 'Coussin d’assise', [c.L, m, c.P], [0, hs, 0])
  const dossier = c.groupe(() => coussin(c, 'Coussin de dossier', [c.L, w, m], [0, hs + m, 0]))
  c.ouverture('Lit', 'lit', [
    glisser(mobiles, 2, w, 0, 0.45), tourner(dossier, 0, [0, hs + m, m], 90, 0.25, 0.6),
    glisser(dossier, 2, c.P - m, 0.55, 0.9), glisser(dossier, 1, -m, 0.88, 1),
  ])
}

/** Allongement d'un lit peigne : les lattes gardent toujours 150 mm d'appui. */
const course = (c: Contexte) => Math.max(100, c.jusqua('deplie', 2 * c.P - 150, 'les lattes doivent garder 150 mm d’appui') - c.P)

/**
 * Coffre dont le bout droit est un grand tiroir cuisine, qui sort dans la longueur du lit.
 * Le reste du coffre garde des tiroirs côté couloir. `pb` est la face du coffre, `yl` le dessous des lattes.
 */
function coffreCuisine(c: Contexte, pb: number, yl: number) {
  const e = c.ep('structure'), f = c.ep('facade'), m = Math.max(e, f), bandeau = hauteurTraverse(c) + JEU
  const GLISSIERE = 19, RECHAUD = 95, x0 = c.mat('tasseau45').epaisseur + JEU, xf = c.L - f
  const z0 = c.jusqua('recul', pb - 400, 'le coffre doit garder 400 mm de profondeur pour la cuisine')
  const lt = Math.floor(c.jusqua('cuisine', Math.floor((xf - x0 - e - 20) / 50) * 50, 'le tiroir doit tenir dans la longueur du lit') / 50) * 50
  // Trop court pour un rangement, le reste du coffre est laissé vide derrière la cuisine.
  let xk = xf - lt - 20 - e
  const n = xk - x0 < 280 ? c.jusqua('tiroirs', 0, 'il ne reste plus la place d’un rangement à côté de la cuisine') : c.param('tiroirs')
  if (xk - x0 < 280) xk = x0
  const zi = z0 + e, pi = pb - m - zi
  c.panneau('Long côté, paroi', 'structure', 2, [x0, 0, z0], xf - x0, yl)
  // La séparation reçoit à la fois le long côté et la traverse du rangement, chacun sur la moitié de son chant.
  const moitie = xk > x0 ? Math.round(e / 2) : 0
  c.panneau('Long côté, couloir', 'structure', 2, [xk + moitie, 0, pb - e], xf - xk - moitie, yl)
  c.panneau('Séparation', 'structure', 0, [xk, 0, zi], yl, pi)
  c.panneau('Dessous de la cuisine', 'structure', 1, [xk + e, 0, zi], xf - xk - e, pb - e - zi)
  if (xk > x0) {
    c.panneau('Bout avant', 'structure', 0, [x0, 0, zi], yl, pi)
    c.panneau('Dessous du rangement', 'structure', 1, [x0 + e, 0, zi], xk - x0 - e, pi)
    if (n) {
      c.panneau('Traverse du rangement', 'facade', 2, [x0, yl - bandeau, pb - f], xk - x0 + moitie, bandeau)
      c.tiroirs(n, x0, 0, xk - x0, yl - bandeau, { x: x0 + e, l: xk - x0 - e, z: zi, p: pi }, 'Tiroir', pb)
    } else c.panneau('Face du rangement', 'facade', 2, [x0, 0, pb - f], xk - x0 + moitie, yl)
  }

  // Le tiroir : réchaud au bout, évier ensuite, puis un bac ouvert pour les jerricans.
  const w = pb - z0 - 2 * e - 2 * GLISSIERE, zt = zi + GLISSIERE, xt = xf - lt, y0 = e + 8, yp = yl - 12 - RECHAUD - e
  // Vide, le tiroir est un grand bac où poser un frigo, une glacière ou des caisses.
  const contenu = c.param('contenu'), vide = contenu === 2, evier = contenu === 0
  const feux = vide ? 0 : c.jusqua('feux', lt >= (evier ? 860 : 700) ? 2 : 1, 'le tiroir est trop court pour deux feux')
  const lr = feux > 1 ? 520 : 360, le = evier ? 340 : 0
  const reste = lt - lr - le, bac = reste >= 180 ? reste : 0
  const h = vide ? Math.min(200, yp - y0 - e) : yp - y0 - e, creux = h - 140
  const fenetres = creux < 60 || vide ? [] : [[lt - lr + 40, lr - 80], [lt - lr - le + 40, le - 80]].filter(([, l]) => l > 0).map(([u, l]) => ({ forme: 'rect' as const, u, v: 90, l, h: creux }))
  const pieces = c.groupe(() => {
    c.panneau('Tiroir cuisine, façade', 'facade', 0, [xf, JEU, z0], yl - 2 * JEU, pb - z0)
    c.panneau('Tiroir cuisine, fond', 'structure', 1, [xt, y0, zt], lt, w)
    c.panneau('Tiroir cuisine, côté paroi', 'structure', 2, [xt, y0 + e, zt], lt, h)
    c.panneau('Tiroir cuisine, côté couloir', 'structure', 2, [xt, y0 + e, zt + w - e], lt, h, fenetres)
    c.panneau('Tiroir cuisine, bout avant', 'structure', 0, [xt, y0 + e, zt + e], h, w - 2 * e)
    c.panneau('Tiroir cuisine, bout arrière', 'structure', 0, [xf - e, y0 + e, zt + e], h, w - 2 * e)
    if (vide) return
    if (bac) c.panneau('Tiroir cuisine, séparation du bac', 'structure', 0, [xt + bac, y0 + e, zt + e], h, w - 2 * e)
    const ep = Math.min(260, w - 110), ue = lt - lr - le - bac + 20
    c.panneau('Plan de travail de la cuisine', 'structure', 1, [xt + bac, yp, zt], lt - bac, w, !evier ? [] : [{ forme: 'rect', u: ue, v: Math.round((w - ep) / 2), l: 300, h: ep }])
    const [rl, rp] = feux > 1 ? [500, 300] : [340, 280]
    c.equipement(feux > 1 ? 'Réchaud 2 feux gaz' : 'Réchaud 1 feu gaz', [rl, 90, rp], [xf - Math.round((lr + rl) / 2), yp + e, zt + Math.round((w - rp) / 2)], '#4a5557', feux > 1 ? 4 : 2)
    // Encombrement courant d'un jerrican de 10 litres.
    const place = Math.floor((w - 2 * e) / 180)
    if (evier && bac >= 260 + 2 * e && place && y0 + e + 310 < yl - 12)
      for (const [i, eau] of ['propre', 'usée'].slice(0, place).entries()) c.equipement(`Jerrican 10 L eau ${eau}`, [260, 310, 180], [xt + e, y0 + e, zt + e + i * 180], i ? '#8b9698' : '#7fb0c9', i ? 1 : 11)
  })
  c.ouverture('Tiroir cuisine', 'tiroir', [glisser(pieces, 0, lt)])
  c.quinc(`Paires de glissières forte charge verrouillables ${lt} mm`, 1)
  c.quinc('Poignée de tirage', 1)
  if (!evier) return
  c.quinc('Évier à encastrer avec bonde', 1)
  c.quinc('Robinet rabattable et pompe 12 V', 1)
}

/** Sommier dont une latte sur deux coulisse vers l'avant avec sa traverse et ses pieds. Renvoie les pièces mobiles. */
function sommierPeigne(c: Contexte, hs: number, faireCoffre: (pb: number, yl: number) => void): string[] {
  const latte = c.mat(LATTE_PEIGNE), s = c.mat('tasseau45').epaisseur, ht = hauteurTraverse(c)
  const yl = hs - latte.epaisseur, pb = c.P - s - JEU
  faireCoffre(pb, yl)
  let n = Math.floor((c.L - latte.largeur) / (latte.largeur + 5)) + 1
  if (n % 2 === 0) n--
  const x = (i: number) => Math.round((i * (c.L - latte.largeur)) / (n - 1))
  for (let i = 0; i < n; i += 2) c.barre(`Latte fixe ${i / 2 + 1}`, latte.id, 2, [x(i), yl, 0], pb)
  const mobiles = c.groupe(() => {
    for (let i = 1; i < n; i += 2) c.barre(`Latte mobile ${(i + 1) / 2}`, latte.id, 2, [x(i), yl, 0], c.P)
    c.barre('Traverse mobile', TRAVERSE, 0, [0, yl - ht, c.P - s], c.L, 2)
    c.barre('Pied mobile gauche', 'tasseau45', 1, [0, 0, c.P - s], yl - ht)
    c.barre('Pied mobile droit', 'tasseau45', 1, [c.L - s, 0, c.P - s], yl - ht)
  })
  c.quinc('Équerres 60 mm', 2)
  return mobiles
}

/**
 * Lit à deux assises : `a` est la profondeur d'une assise, `l` la hauteur d'un dossier, `angle` son inclinaison une fois relevé.
 * Les dossiers tournent en bas autour du dessus des coussins, et entre eux autour du dessous du bois : à plat, tout se rejoint.
 */
function geometrieDeuxAssises(c: Contexte, t: number) {
  const calculer = (d: number) => {
    const vise = (78 * Math.PI) / 180, l = Math.round((d - c.P + 2 * t * Math.sin(vise)) / (2 * (1 - Math.cos(vise)))), a = d / 2 - l
    // L'arrondi du dossier est rattrapé par l'angle.
    const angle = Math.atan2(t, l) + Math.acos((c.P / 2 - a) / Math.hypot(l, t))
    return { a, l, angle, haut: Math.ceil(l * Math.sin(angle)), sommet: l * Math.sin(angle) - t * Math.cos(angle) }
  }
  const mini = Math.ceil((c.P + 300) / 10) * 10
  const tient = (d: number) => { const g = calculer(d); return d <= 2 * c.P - 150 && g.a >= 300 && c.H - t - g.haut >= 150 }
  let maxi = 2200
  while (maxi > mini && !tient(maxi)) maxi -= 10
  const d = c.jusqua('deplie', maxi, 'il faut la place des dossiers relevés, 300 mm d’assise et 150 mm d’appui des lattes')
  if (d >= mini) return calculer(d)
  c.limitees = [...c.limitees, { cle: 'deplie', valeur: mini, raison: 'en dessous, les dossiers seraient trop bas' }]
  return calculer(mini)
}

/** Tiroirs qui sortent par les portes arrière, à l'opposé du lit, et casier ouvert vers l'intérieur. */
const coffreDeuxAssises = (c: Contexte) => (pb: number, yl: number) => {
  const e = c.ep('structure'), f = c.ep('facade'), x = c.mat('tasseau45').epaisseur + JEU, L = c.L - 2 * x, bandeau = hauteurTraverse(c) + JEU
  const casier = Math.max(200, pb - 710 - e - f), profondeur = pb - casier, debut = c.pieces.length, ouvertures = c.ouvertures.length
  // Dans un van bas, l'assise descend près du plancher pour garder la place de la tête : les tiroirs n'y rentrent plus.
  const tiroirs = yl < 190 ? c.jusqua('tiroirs', 0, 'à cette hauteur, il ne reste plus la place d’un tiroir sous l’assise') : c.param('tiroirs')
  coffre(c, x, L, profondeur, yl, tiroirs, '', true, 710, bandeau)
  // Le coffre se construit façade devant : on le retourne vers les portes arrière.
  const noms: Record<string, string> = { Arrière: 'Séparation du casier', 'Traverse avant': 'Traverse des tiroirs', 'Face avant': 'Face extérieure' }
  for (const q of c.pieces.slice(debut)) { q.pos[2] = profondeur - q.pos[2] - q.taille[2]; q.nom = noms[q.nom] ?? q.nom }
  for (const o of c.ouvertures.slice(ouvertures)) for (const q of o.etapes) q.valeur = -q.valeur
  c.panneau('Casier, côté gauche', 'structure', 0, [x, 0, profondeur], yl, casier)
  c.panneau('Casier, côté droit', 'structure', 0, [x + L - e, 0, profondeur], yl, casier)
  c.panneau('Casier, dessous', 'structure', 1, [x + e, 0, profondeur], L - 2 * e, casier)
  c.panneau('Casier, traverse avant', 'structure', 2, [x + e, yl - bandeau, pb - e], L - 2 * e, bandeau)
}

/** Profondeur des assises de la dînette : le creux restant doit être comblé par les deux dossiers. */
const largeurAssise = (c: Contexte) =>
  Math.max(Math.min(c.param('assise'), Math.floor((c.L - 400) / 2)), Math.ceil(c.L / 2 - (c.H - c.param('matelas') - 230)))

export const MODELES: ModeleMeuble[] = [
  {
    id: 'bloc', nom: 'Bloc à modeler', categorie: 'Rangement', description: 'Une caisse en bois : donne-lui ta taille, puis clique sur une façade pour y mettre un tiroir, un placard, ou l’enlever',
    taille: [1200, 400, 700], min: [150, 120, 150], max: [2400, 2100, 2000],
    raisons: ['en dessous, les panneaux n’ont plus la place de se visser entre eux', 'en dessous, les panneaux n’ont plus la place de se visser entre eux', 'en dessous, les panneaux n’ont plus la place de se visser entre eux'],
    raisonsMax: ['au-delà, les panneaux du commerce sont trop courts : colle un second bloc à côté', 'au-delà, le bloc dépasse la hauteur intérieure des fourgons', 'au-delà, colle un second bloc derrière'],
    params: [{ cle: 'dessous', nom: 'Dessous', min: 0, max: 1, pas: 1, defaut: 1, choix: ['Sans', 'Fermé'] }],
    // Une façade se débite d'un seul tenant : la hauteur ou la longueur doit rester dans la largeur d'un panneau.
    limites: (c) => {
      const long = Math.min(c.debite(c.H, 'facade'), c.debite(c.H)), haut = Math.min(c.debite(c.L, 'facade'), c.debite(c.P, 'facade'), c.debite(c.P))
      const raison = 'au-delà, une façade ne sortirait plus d’un seul panneau du commerce : colle un second bloc'
      return [{ axe: 0, max: long, raison }, { axe: 1, max: haut, raison }, { axe: 2, max: long, raison }]
    },
    construire: construireBloc,
  },
  {
    id: 'matelas', nom: 'Matelas', categorie: 'Couchage', description: 'Seul, à poser sur un bloc : il en prend la taille tout seul', auCentre: true,
    taille: [1900, 120, 1200], min: [150, 40, 150], max: [3500, 400, 3500],
    raisons: ['en dessous, ce n’est plus un matelas', 'plus fin, on sent les lattes', 'en dessous, ce n’est plus un matelas'],
    params: [{ ...p('pli', 'Partie qui se rabat', 0, 2000, 0, 10, 'mm') }],
    construire(c) {
      const w = c.jusqua('pli', c.P, 'pliée, elle ne peut pas dépasser le reste du matelas')
      if (w < 50) { coussin(c, 'Matelas', [c.L, c.H, c.P], [0, 0, 0]); return }
      // Plié en deux : la partie du dessus se rabat vers l'avant quand le lit se déplie.
      const e = c.H / 2
      coussin(c, 'Matelas fixe', [c.L, e, c.P], [0, 0, 0])
      const rabat = c.groupe(() => coussin(c, 'Matelas rabattu', [c.L, e, w], [0, e, c.P - w]))
      c.ouverture('Matelas', 'lit', [tourner(rabat, 0, [0, e, c.P], 180, 0.4, 1)], 'lit')
    },
  },
  {
    id: 'cuisine', nom: 'Bloc cuisine', categorie: 'Cuisine', description: 'Plan de travail avec évier, tiroirs et porte',
    taille: [1000, 880, 450], min: [400, 250, 230], max: [2400, 1100, 700],
    raisons: ['en dessous, le tiroir et la porte deviennent trop étroits pour servir', 'en dessous, un tiroir ne rentre plus sous le plan de travail', 'les plus courtes glissières de tiroir courantes font 200 mm'],
    params: [p('tiroirs', 'Tiroirs', 1, 5, 3), p('evierL', 'Largeur évier', 0, 600, 360, 10, 'mm'), p('evierP', 'Profondeur évier', 0, 450, 300, 10, 'mm')],
    construire(c) {
      const e = c.ep('structure'), ef = c.ep('facade')
      const hc = c.H - e
      const v = c.caisson({ H: hc, P: c.P - ef, dessus: false })
      const lg = Math.round(c.L / 2)
      c.panneau('Séparation', 'structure', 0, [lg - Math.round(e / 2), v.y, v.z], v.h, v.p)
      c.panneau('Traverse avant', 'structure', 1, [v.x, hc - e, v.z + v.p - 80], lg - Math.round(e / 2) - v.x, 80)
      const xd = lg - Math.round(e / 2) + e
      const ld = c.L - e - xd
      c.tiroirs(c.param('tiroirs'), 0, 0, lg, hc, { x: v.x, l: lg - Math.round(e / 2) - v.x, z: v.z, p: v.p })
      c.portes(1, lg, 0, c.L - lg, hc, false, 'Porte', true)
      const el = c.jusqua('evierL', ld - 40, 'il faut garder du bois autour de l’évier'), ep = c.jusqua('evierP', c.P - 100, 'il faut garder du bois autour de l’évier')
      const trou = el > 50 && ep > 50
      c.panneau('Plan de travail', 'structure', 1, [0, c.H - e, 0], c.L, c.P,
        trou ? [{ forme: 'rect', u: Math.round(xd + (ld - el) / 2), v: Math.round((c.P - ep) / 2), l: el, h: ep }] : [])
      if (trou) c.quinc('Évier à encastrer avec bonde', 1)
      if (trou) c.quinc('Robinet et pompe 12 V', 1)
    },
  },
  {
    id: 'basportes', nom: 'Meuble bas à portes', categorie: 'Rangement', description: 'Caisson fermé avec étagères réglables',
    taille: [800, 700, 400], min: [150, 150, 100], max: [2400, 2000, 800],
    raisons: ['en dessous, la porte n’a plus la place pour ses charnières', 'en dessous, la porte n’a plus la place pour ses charnières', 'en dessous, il ne reste presque plus de place derrière la porte'],
    params: [p('portes', 'Portes', 1, 4, 2), p('etageres', 'Étagères', 0, 6, 1)],
    construire(c) {
      const v = c.caisson({ P: c.P - c.ep('facade') })
      c.etageres(v, c.nombreEtageres(v.h))
      c.portes(c.nombrePortes(c.L), 0, 0, c.L, c.H)
    },
  },
  {
    id: 'tiroirs', nom: 'Meuble à tiroirs', categorie: 'Rangement', description: 'Tiroirs sur glissières à billes',
    taille: [500, 700, 450], min: [160, 120, 230], max: [1200, 1400, 900],
    raisons: ['en dessous, il ne reste plus de place entre les glissières', 'en dessous, un tiroir ne rentre plus', 'les plus courtes glissières de tiroir courantes font 200 mm'],
    params: [p('tiroirs', 'Tiroirs', 1, 8, 4)],
    construire(c) {
      const v = c.caisson({ P: c.P - c.ep('facade') })
      c.tiroirs(c.param('tiroirs'), 0, 0, c.L, c.H, { x: v.x, l: v.l, z: v.z, p: v.p })
    },
  },
  {
    id: 'placardhaut', nom: 'Placard haut', categorie: 'Rangement', description: 'Portes relevantes, à fixer sous le pavillon',
    taille: [1000, 300, 300], min: [200, 120, 100], max: [3000, 600, 500], poseHauteur: 850,
    raisons: ['en dessous, la porte n’a plus la place pour ses charnières', 'en dessous, la porte n’a plus la place pour ses charnières', 'en dessous, il ne reste presque plus de place derrière la porte'],
    params: [p('portes', 'Portes', 1, 5, 2)],
    construire(c) {
      const e = c.ep('structure'), n = c.nombrePortes(c.L)
      const v = c.caisson({ P: c.P - c.ep('facade') })
      for (let i = 1; i < n; i++) c.panneau(`Séparation ${i}`, 'structure', 0, [Math.round((c.L * i) / n - e / 2), v.y, v.z], v.h, v.p)
      c.portes(n, 0, 0, c.L, c.H, true)
    },
  },
  {
    id: 'colonne', nom: 'Colonne penderie', categorie: 'Rangement', description: 'Armoire haute avec tringle et étagère basse',
    taille: [400, 1150, 450], min: [150, 420, 100], max: [1000, 2000, 700],
    raisons: ['en dessous, la porte n’a plus la place pour ses charnières', 'il faut deux portes l’une sur l’autre', 'en dessous, il ne reste presque plus de place derrière la porte'],
    params: [p('bas', 'Hauteur du bas', 100, 800, 300, 10, 'mm')],
    construire(c) {
      const e = c.ep('structure')
      const v = c.caisson({ P: c.P - c.ep('facade') })
      const yb = c.jusqua('bas', c.H - 300, 'il faut garder 300 mm pour la porte du haut')
      c.panneau('Étagère basse', 'structure', 1, [v.x, yb, v.z], v.l, v.p)
      c.portes(1, 0, 0, c.L, yb + Math.round(e / 2), false, 'Porte basse')
      c.portes(1, 0, yb + Math.round(e / 2), c.L, c.H - yb - Math.round(e / 2), false, 'Porte haute')
      c.quinc(`Tringle de penderie ${v.l} mm`, 1)
    },
  },
  {
    id: 'etagere', nom: 'Étagère ouverte', categorie: 'Rangement', description: 'Tablettes avec rebord anti-chute',
    taille: [600, 800, 250], min: [100, 100, 60], max: [2400, 2000, 600],
    raisons: ['en dessous, les tablettes sont trop courtes pour être vissées', 'en dessous, plus rien ne tient entre le dessus et le dessous', 'en dessous, les tablettes sont trop étroites pour être vissées'],
    params: [p('etageres', 'Tablettes', 0, 8, 2), p('rebord', 'Rebord', 0, 120, 50, 5, 'mm')],
    construire(c) {
      const e = c.ep('structure')
      const v = c.caisson()
      const n = c.nombreEtageres(v.h)
      const r = n ? c.jusqua('rebord', Math.floor(c.pasEtageres(v.h, n)) - 20, 'il faut garder 20 mm au-dessus du rebord') : 0
      c.etageres(v, n, r ? e : 0)
      const pas = c.pasEtageres(v.h, n)
      if (r) for (let i = 0; i < n; i++) c.panneau(`Rebord ${i + 1}`, 'structure', 2, [v.x, Math.round(v.y + (i + 1) * pas + i * e), c.P - e], v.l, r)
    },
  },
  {
    id: 'lit', nom: 'Lit fixe avec soute', categorie: 'Couchage', description: 'Sommier à lattes sur caissons, soute dessous', auCentre: true,
    taille: [1200, 480, 1900], min: [300, 150, 500], max: [2000, 1200, 2200],
    raisons: ['en dessous, les appuis se touchent', 'il faut la place des appuis, des lattes et du matelas', 'en dessous, il ne reste plus assez de lattes'],
    params: [p('matelas', 'Matelas', 0, 200, 100, 10, 'mm'), p('appuis', 'Appuis', 2, 5, 3)],
    construire(c) {
      const e = c.ep('structure'), latte = c.mat('latte18'), n = c.jusqua('appuis', Math.max(2, Math.floor(c.L / 100)), 'il faut 100 mm entre deux appuis'), m = c.jusqua('matelas', c.H - 100, 'il faut la place des appuis dessous')
      const hs = c.H - m
      const ha = hs - latte.epaisseur
      for (let i = 0; i < n; i++) c.panneau(`Appui ${i + 1}`, 'structure', 0, [Math.round((i * (c.L - e)) / (n - 1)), 0, 0], ha, c.P)
      const nb = Math.max(2, Math.floor((c.P + 55) / (latte.largeur + 55)))
      for (let i = 0; i < nb; i++) c.barre(`Latte ${i + 1}`, latte.id, 0, [0, ha, Math.round((i * (c.P - latte.largeur)) / (nb - 1))], c.L)
      if (m) c.equipement(`Matelas ${c.L} × ${c.P} × ${m} mm`, [c.L, m, c.P], [0, hs, 0], '#9fb4b3', Math.round((c.L * c.P * m * 35) / 1e9 * 10) / 10)
      c.quinc('Équerres 60 mm', n * 2)
    },
  },
  {
    id: 'littiroirs', nom: 'Lit avec tiroirs', categorie: 'Couchage', description: 'Lit fixe, grands tiroirs qui sortent par l’arrière', auCentre: true, versArriere: true,
    taille: [1200, 480, 1900], min: [300, 270, 400], max: [2000, 1200, 2200],
    raisons: ['en dessous, un tiroir ne rentre plus', 'il faut la place d’un tiroir, des lattes et du matelas', 'en dessous, les tiroirs sont trop courts'],
    materiaux: { fond: 'peuplier10' },
    params: [p('matelas', 'Matelas', 0, 200, 100, 10, 'mm'), p('tiroirs', 'Tiroirs côte à côte', 1, 4, 2), p('profondeur', 'Longueur des tiroirs', 300, 1500, 900, 50, 'mm')],
    construire(c) {
      const e = c.ep('structure'), ef = c.ep('facade'), latte = c.mat('latte18'), m = c.jusqua('matelas', c.H - 230, 'il faut la place des tiroirs dessous')
      // Chaque tiroir garde au moins 250 mm de large.
      const n = c.jusqua('tiroirs', Math.max(1, Math.floor(c.L / 250)), 'chaque tiroir garde au moins 250 mm de large')
      const hs = c.H - m, ha = hs - latte.epaisseur, pa = c.P - ef
      const x = (i: number) => Math.round((i * (c.L - e)) / n)
      const bord = (i: number) => (i === 0 ? 0 : i === n ? c.L : x(i) + Math.round(e / 2))
      for (let i = 0; i <= n; i++) c.panneau(`Appui ${i + 1}`, 'structure', 0, [x(i), 0, 0], ha, pa)
      const pt = c.jusqua('profondeur', pa - 30, 'le lit n’est pas plus profond') + 10
      for (let i = 0; i < n; i++) c.tiroirs(1, bord(i), 0, bord(i + 1) - bord(i), ha, { x: x(i) + e, l: x(i + 1) - x(i) - e, z: pa - pt, p: pt }, n > 1 ? `Tiroir ${i + 1}` : 'Tiroir', c.P, true)
      const nb = Math.max(2, Math.floor((c.P + 55) / (latte.largeur + 55)))
      for (let i = 0; i < nb; i++) c.barre(`Latte ${i + 1}`, latte.id, 0, [0, ha, Math.round((i * (c.P - latte.largeur)) / (nb - 1))], c.L)
      if (m) c.equipement(`Matelas ${c.L} × ${c.P} × ${m} mm`, [c.L, m, c.P], [0, hs, 0], '#c9d4d2', poidsMousse(c.L, c.P, m))
      c.quinc('Équerres 60 mm', (n + 1) * 2)
    },
  },
  {
    id: 'peignelong', nom: 'Lit peigne en longueur', categorie: 'Couchage', description: 'Les lattes coulissent, le bout du matelas se rabat pour allonger le lit', auCentre: true,
    taille: [1200, 460, 1050], min: [400, 320, 400], max: [1800, 1000, 1400],
    raisons: ['en dessous, le coffre ne rentre plus entre les pieds', 'il faut la place du coffre et du matelas plié en deux', 'les lattes doivent garder 150 mm d’appui une fois tirées'],
    materiaux: { fond: 'peuplier10' },
    params: [p('deplie', 'Longueur déplié', 1000, 2200, 1900, 10, 'mm'), p('matelas', 'Matelas', 40, 150, 80, 10, 'mm'), p('tiroirs', 'Tiroirs', 0, 3, 2)],
    construire(c) {
      const m = c.jusqua('matelas', Math.floor((c.H - 240) / 2), 'plié en deux, il doit tenir au-dessus du coffre')
      const hs = c.H - 2 * m
      const w = course(c)
      const mobiles = sommierPeigne(c, hs, coffreSimple(c))
      coussin(c, 'Matelas fixe', [c.L, m, c.P], [0, hs, 0])
      const rabat = c.groupe(() => coussin(c, 'Matelas rabattu', [c.L, m, w], [0, hs + m, c.P - w]))
      c.ouverture('Lit', 'lit', [glisser(mobiles, 2, w, 0, 0.55), tourner(rabat, 0, [0, hs + m, c.P], 180, 0.4, 1)])
    },
  },
  {
    id: 'peignelarg', nom: 'Lit peigne en largeur, banquette', categorie: 'Couchage', description: 'Banquette le jour ; l’assise coulisse et le dossier complète le matelas',
    taille: [1900, 950, 650], min: [500, 540, 350], max: [2200, 1300, 1000],
    raisons: ['en dessous, le coffre ne rentre plus entre les pieds', 'il faut la place de l’assise, du coussin et du dossier', 'les lattes doivent garder 150 mm d’appui une fois tirées'],
    materiaux: { fond: 'peuplier10' },
    params: [p('deplie', 'Largeur déplié', 700, 1600, 1150, 10, 'mm'), p('matelas', 'Coussins', 40, 150, 80, 10, 'mm'), p('tiroirs', 'Tiroirs', 0, 4, 2)],
    construire(c) { banquettePeigne(c, 220, coffreSimple(c)) },
  },
  {
    id: 'peignecuisine', nom: 'Lit peigne avec cuisine coulissante', categorie: 'Couchage', sortieArriere: true,
    description: 'Banquette et couloir le jour, lit en largeur la nuit ; la cuisine sort par les portes arrière dans un grand tiroir',
    taille: [1900, 1030, 650], min: [1000, 680, 480], max: [2200, 1400, 1000],
    raisons: ['en dessous, la cuisine ne rentre plus dans la longueur du lit', 'il faut la place de la cuisine, du coussin et du dossier', 'en dessous, le réchaud ne rentre plus dans le tiroir'],
    materiaux: { fond: 'peuplier10' },
    params: [
      { ...p('sortie', 'Sortie de la cuisine', 0, 1, 1), choix: ['À gauche du meuble', 'À droite du meuble'] },
      p('deplie', 'Largeur déplié', 700, 1600, 1150, 10, 'mm'), p('matelas', 'Coussins', 40, 150, 80, 10, 'mm'),
      p('cuisine', 'Longueur du tiroir cuisine', 700, 1500, 1000, 50, 'mm'), p('feux', 'Feux du réchaud', 1, 2, 1),
      p('tiroirs', 'Tiroirs côté couloir', 0, 3, 2), { ...p('contenu', 'Contenu du tiroir cuisine', 0, 2, 0), choix: ['Réchaud, évier et jerricans', 'Réchaud et place pour un frigo', 'Rien : tiroir vide'] }, p('recul', 'Retrait du coffre pour le passage de roue', 0, 300, 50, 5, 'mm'),
    ],
    construire(c) {
      banquettePeigne(c, 380, (pb, yl) => coffreCuisine(c, pb, yl))
      if (!c.param('sortie')) c.retourner()
    },
  },
  {
    id: 'litportefeuille', nom: 'Lit pliant à volet', categorie: 'Couchage', description: 'Un volet replié sur le lit s’ouvre et se pose sur ses pieds', auCentre: true,
    taille: [1200, 470, 950], min: [500, 340, 350], max: [1800, 900, 1200],
    raisons: ['en dessous, les pieds repliés dépassent', 'il faut la place du coffre et du matelas plié en deux', 'en dessous, le volet et ses pieds ne rentrent plus'],
    materiaux: { fond: 'peuplier10' },
    params: [p('deplie', 'Longueur déplié', 800, 2200, 1900, 10, 'mm'), p('matelas', 'Matelas', 40, 150, 80, 10, 'mm'), p('tiroirs', 'Tiroirs', 0, 3, 2)],
    limites(c) {
      // Les pieds repliés ont la hauteur du coffre et se couchent dans la largeur du volet.
      const s = c.mat('tasseau27').epaisseur, reste = 2 * c.ep('structure') + 2 * c.param('matelas') + s
      return [
        { axe: 0, min: c.H - reste + 2 * BORD_PIED, raison: 'à cette hauteur, les pieds repliés dépasseraient' },
        { axe: 1, max: c.L + reste - 2 * BORD_PIED, raison: 'à cette largeur, les pieds repliés dépasseraient' },
      ]
    },
    construire(c) {
      const e = c.ep('structure'), s = c.mat('tasseau27').epaisseur
      const m = c.jusqua('matelas', Math.floor((c.H - 2 * e - s - 180) / 2), 'plié en deux, il doit tenir au-dessus du coffre')
      const hc = c.H - 2 * e - 2 * m - s
      const w = Math.max(200, c.jusqua('deplie', 2 * c.P, 'le volet replié ne peut pas dépasser le lit') - c.P)
      // Volet ouvert, les tiroirs s'arrêtent avant les pieds.
      // Et ils passent sous ses renforts.
      coffre(c, 0, c.L, c.P, hc, c.param('tiroirs'), '', true, Math.min(710, w - 70), 60, c.mat(RENFORT).epaisseur + JEU)
      c.panneau('Plateau fixe', 'structure', 1, [0, hc, 0], c.L, c.P)
      coussin(c, 'Matelas fixe', [c.L, m, c.P], [0, hc + e, 0])
      const yp = hc + e + m, yq = yp + m + e, z0 = c.P - w
      const volet = c.groupe(() => {
        coussin(c, 'Matelas du volet', [c.L, m, w], [0, yp, z0])
        c.panneau('Volet', 'structure', 1, [0, yp + m, z0], c.L, w)
        // Repliées à côté des pieds, ces lattes ne prennent pas de hauteur ; ouvert, elles empêchent le volet de plier.
        const debut = (x: number) => (x === 0 || x + 70 === c.L || (x === Math.round((c.L - 70) / 2) && BORD_PIED + hc <= x - 3) ? z0 : z0 + 10 + 3 * (s + 3))
        for (const [i, x] of rives(c.L, 5)) c.barre(`Renfort du volet ${i}`, RENFORT, 2, [x, yq, debut(x)], c.P - debut(x))
      })
      // Les pieds sont repliés contre le volet : ils se dressent une fois celui-ci ouvert.
      const pg = c.groupe(() => c.barre('Pied gauche', 'tasseau27', 0, [BORD_PIED, yq, z0 + 10], hc))
      const pd = c.groupe(() => c.barre('Pied droit', 'tasseau27', 0, [c.L - BORD_PIED - hc, yq, z0 + 10 + s + 3], hc))
      // Entre deux pieds trop écartés, le volet plierait.
      const xc = Math.round((c.L - 70) / 2) + BORD_PIED, centre = c.L > 800 && BORD_PIED + hc <= xc - BORD_PIED - 3
      const pc = c.groupe(() => { if (centre) c.barre('Pied central', 'tasseau27', 0, [xc, yq, z0 + 10 + 2 * (s + 3)], hc) })
      c.ouverture('Lit', 'lit', [
        tourner(pg, 2, [BORD_PIED, yq, 0], 90, 0.6, 1), tourner(pd, 2, [c.L - BORD_PIED, yq, 0], -90, 0.6, 1), tourner(pc, 2, [xc, yq, 0], 90, 0.6, 1),
        tourner([...volet, ...pg, ...pd, ...pc], 0, [0, yp, c.P], 180, 0, 0.75),
      ])
      c.quinc('Charnière piano 1000 mm', Math.ceil(c.L / 1000))
      c.quinc('Charnières de pied repliable', centre ? 3 : 2)
    },
  },
  {
    id: 'litrelevable', nom: 'Lit relevable contre la paroi', categorie: 'Couchage', description: 'Se relève à la verticale contre la paroi, pieds repliables',
    taille: [1900, 1150, 170], min: [700, 700, 115], max: [2200, 1900, 250],
    raisons: ['en dessous, les pieds repliés se touchent', 'il faut un lit d’au moins 500 mm de large au-dessus du sommier', 'il faut la place des tasseaux, du sommier et d’un matelas de 40 mm'],
    params: [p('couchage', 'Hauteur du sommier', 250, 900, 400, 10, 'mm')],
    construire(c) {
      const e = c.ep('structure'), s = c.mat('tasseau27').epaisseur
      const hp = c.jusqua('couchage', Math.min(c.H - 500, Math.floor(c.L / 2) - 140), 'il faut garder 500 mm de couchage et la place des pieds repliés')
      const largeur = c.H - hp, m = c.P - 2 * s - e, zp = s + m, zq = zp + e
      for (const [i, x] of [0, Math.round((c.L - s) / 2), c.L - s].entries()) c.barre(`Montant mural ${i + 1}`, 'tasseau27', 1, [x, 0, 0], c.H)
      c.panneau('Tablette arrière', 'structure', 1, [0, hp - e, s], c.L, m)
      for (const [i, x] of [0, Math.round((c.L - e) / 2), c.L - e].entries()) c.panneau(`Console ${i + 1}`, 'structure', 0, [x, 0, s], hp - e, m)
      // Le bord de la tablette porte les charnières, donc une moitié du lit.
      const consoles = [0, Math.round((c.L - e) / 2), c.L - e]
      if (m >= e + 25) for (const i of [0, 1]) c.panneau(`Bandeau ${i + 1}`, 'structure', 2, [consoles[i] + e, hp - e - 80, s + m - e], consoles[i + 1] - consoles[i] - e, 80)
      const lp = hp - e, yh = c.H - 70 - s - 3
      const xc = Math.round((c.L - 70) / 2) + BORD_PIED, centre = c.L > 800
      const lit = c.groupe(() => {
        c.panneau('Sommier', 'structure', 2, [0, hp, zp], c.L, largeur)
        coussin(c, 'Matelas', [c.L, largeur, m], [0, hp, s])
        c.barre('Renfort du bord', RENFORT, 0, [0, c.H - 70, zq], c.L, 2)
        // Les pieds repliés passent entre les renforts du bord et du milieu ; les autres s'arrêtent avant eux.
        const l = rives(c.L, 5), h = c.H - 70 - hp
        for (const [i, x] of l) c.barre(`Renfort du sommier ${i}`, RENFORT, 1, [x, hp, zq], i === 1 || i === l.length || i * 2 === l.length + 1 ? h : h - 2 * (s + 3) - 3, 2)
      })
      const pg = c.groupe(() => c.barre('Pied gauche', 'tasseau27', 0, [BORD_PIED, yh, zq], lp))
      const pd = c.groupe(() => c.barre('Pied droit', 'tasseau27', 0, [c.L - BORD_PIED - lp, yh, zq], lp))
      const pc = c.groupe(() => { if (centre) c.barre('Pied central', 'tasseau27', 0, [xc, yh - s - 3, zq], lp) })
      c.ouverture('Lit', 'lit', [
        tourner(pg, 1, [BORD_PIED, 0, zq], -90, 0.6, 1), tourner(pd, 1, [c.L - BORD_PIED, 0, zq], 90, 0.6, 1), tourner(pc, 1, [xc, 0, zq], -90, 0.6, 1),
        tourner([...lit, ...pg, ...pd, ...pc], 0, [0, hp, zp], 90, 0, 0.8),
      ])
      c.quinc('Charnière piano 1000 mm', Math.ceil(c.L / 1000))
      c.quinc('Charnières de pied repliable', centre ? 3 : 2)
      c.quinc('Loquets de maintien en position relevée', 2)
      c.quinc('Vérins à gaz', 2)
    },
  },
  {
    id: 'dinette', nom: 'Dînette convertible en lit', categorie: 'Couchage', description: 'Deux banquettes et une table qui descend pour former le lit',
    taille: [1900, 900, 1100], min: [1100, 640, 700], max: [2200, 1300, 1500],
    raisons: ['il faut deux assises et la table entre les deux', 'il faut la place des assises et des dossiers qui comblent le lit', 'en dessous, les pieds de la table repliés se touchent'],
    materiaux: { fond: 'peuplier10' },
    params: [p('assise', 'Profondeur des assises', 400, 800, 550, 10, 'mm'), p('matelas', 'Coussins', 40, 150, 80, 10, 'mm'), p('tiroirs', 'Tiroirs par banquette', 0, 2, 1)],
    limites(c) {
      // La table repliée tient entre les pieds : relevée, elle doit rester au-dessus de ses appuis.
      const creux = c.L / 2 - largeurAssise(c), m = c.param('matelas')
      return [
        { axe: 2, min: c.H - m - creux + 105, raison: 'à cette hauteur, les pieds de la table ne se replient plus dessous' },
        { axe: 1, max: c.P + m + creux - 105, raison: 'à cette profondeur, les pieds de la table ne se replient plus dessous' },
      ]
    },
    construire(c) {
      const e = c.ep('structure'), s = c.mat('tasseau27').epaisseur, s4 = c.mat('tasseau45').epaisseur
      const m = c.param('matelas')
      // Le creux entre les banquettes est comblé par les deux dossiers.
      const b = largeurAssise(c)
      c.jusqua('assise', Math.max(b, Math.floor((c.L - 400) / 2)), 'il faut garder 400 mm pour la table')
      const creux = c.L - 2 * b, w = creux / 2
      const hs = c.H - m - w, hc = hs - e
      for (const [cote, x] of [['gauche', 0], ['droite', c.L - b]] as [string, number][]) {
        coffre(c, x, b, c.P, hc, c.param('tiroirs'), ` ${cote}`, false)
        c.panneau(`Assise ${cote}`, 'structure', 1, [x, hc, 0], b, c.P)
        coussin(c, `Coussin d’assise ${cote}`, [b, m, c.P], [x, hs, 0])
        c.barre(`Appui de table ${cote}`, 'tasseau27', 2, [cote === 'gauche' ? b : c.L - b - s, hc - s, 0], c.P)
      }
      const dg = c.groupe(() => coussin(c, 'Dossier gauche', [m, w, c.P], [0, hs + m, 0]))
      const dd = c.groupe(() => coussin(c, 'Dossier droit', [m, w, c.P], [c.L - m, hs + m, 0]))
      const ht = Math.min(c.H, hs + m + 230, c.P - 100) - e
      const plateau = c.groupe(() => c.panneau('Table', 'structure', 1, [b + JEU, ht, 0], creux - 2 * JEU, c.P))
      const arriere: string[] = [], avant: string[] = []
      const x1 = b + s + 20, x2 = c.L - b - s - 20 - s4
      for (const [k, x] of [x1, x2].entries()) {
        const cote = k ? 'droit' : 'gauche', dedans = (k ? -1 : 1) * (s4 + 5)
        arriere.push(...c.groupe(() => c.barre(`Pied de table arrière ${cote}`, 'tasseau45', 1, [x, 0, 30], ht)))
        avant.push(...c.groupe(() => c.barre(`Pied de table avant ${cote}`, 'tasseau45', 1, [x + dedans, 0, c.P - 30 - s4], ht)))
      }
      c.ouverture('Lit', 'lit', [
        tourner(arriere, 0, [0, ht, 30 + s4], -90, 0, 0.25), tourner(avant, 0, [0, ht, c.P - 30 - s4], 90, 0, 0.25),
        glisser([...plateau, ...arriere, ...avant], 1, hc - ht, 0.2, 0.45),
        tourner(dg, 2, [m, hs + m, 0], -90, 0.45, 0.7), glisser(dg, 0, b - m, 0.65, 0.9), glisser(dg, 1, -m, 0.88, 1),
        tourner(dd, 2, [c.L - m, hs + m, 0], 90, 0.45, 0.7), glisser(dd, 0, m - b, 0.65, 0.9), glisser(dd, 1, -m, 0.88, 1),
      ])
      c.quinc('Charnières de pied repliable', 4)
    },
  },
  {
    id: 'litdeuxassises', nom: 'Lit coulissant à deux assises', categorie: 'Couchage', auCentre: true,
    description: 'On pousse, le milieu se relève : une assise vers l’intérieur, une vers les portes arrière',
    taille: [1200, 970, 1300], min: [600, 740, 1100], max: [1800, 1300, 1500],
    raisons: ['en dessous, les assises sont trop étroites', 'il faut la place du coffre, des assises et des dossiers', 'il faut deux assises et les dossiers entre elles'],
    materiaux: { fond: 'peuplier10' },
    params: [p('deplie', 'Longueur déplié', 1400, 2200, 1900, 10, 'mm'), p('matelas', 'Coussins', 40, 120, 80, 10, 'mm'), p('tiroirs', 'Tiroirs côté portes arrière', 0, 3, 2)],
    construire(c) {
      const e = c.ep('structure'), m = c.param('matelas'), t = m + e
      const g = geometrieDeuxAssises(c, t), { a, l, angle } = g, hs = c.H - t - g.haut
      const mobiles = sommierPeigne(c, hs, coffreDeuxAssises(c))
      const assise = (cote: string, z: number) => {
        c.panneau(`Assise ${cote}`, 'structure', 1, [0, hs, z], c.L, a)
        coussin(c, `Coussin d’assise ${cote}`, [c.L, m, a], [0, hs + e, z])
      }
      // Les deux dossiers sont appuyés l'un contre l'autre, chacun incliné vers l'assise opposée.
      const dossier = (cote: string, sens: 1 | -1, z: number) => {
        const poser = (ep: number, profondeur: number): V3 => {
          const u = l / 2, v = profondeur + ep / 2, co = Math.cos(angle), si = Math.sin(angle)
          return [0, hs + t + u * si - v * co - l / 2, z + sens * (u * co + v * si) - ep / 2]
        }
        const debut = c.pieces.length
        coussin(c, `Coussin de dossier ${cote}`, [c.L, l, m], poser(m, 0))
        c.panneau(`Dossier ${cote}`, 'structure', 2, poser(e, m), c.L, l)
        for (const q of c.pieces.slice(debut)) q.rot = [sens * (90 - (angle * 180) / Math.PI), 0, 0]
      }
      assise('extérieure', 0)
      mobiles.push(...c.groupe(() => assise('intérieure', c.P - a)))
      const da = c.groupe(() => dossier('extérieur', 1, a)), db = c.groupe(() => dossier('intérieur', -1, c.P - a))
      // Trois charnières pliées ensemble : l'assise mobile reste à plat et à la même hauteur pendant tout le mouvement.
      const deg = (angle * 180) / Math.PI, y = hs + t
      c.ouverture('Lit', 'lit', [
        tourner(mobiles, 0, [0, y, c.P - a], deg), tourner([...mobiles, ...db], 0, [0, y + g.sommet, c.P / 2], -2 * deg),
        tourner([...mobiles, ...db, ...da], 0, [0, y, a], deg),
      ])
      c.quinc('Charnière piano 1000 mm', Math.ceil(c.L / 1000))
      c.quinc('Ferrures de pivot déporté', 4)
      c.quinc('Loquets de maintien en position relevée', 2)
      c.quinc('Sangle de levage', 1)
    },
  },
  {
    id: 'banquette', nom: 'Banquette coffre', categorie: 'Couchage', description: 'Assise relevable avec rangement dessous',
    taille: [1100, 460, 500], min: [200, 200, 200], max: [2200, 700, 900],
    raisons: ['en dessous, le coffre est trop étroit pour servir', 'il faut la place du coffre et de l’assise', 'en dessous, le coffre est trop étroit pour servir'],
    params: [p('coussin', 'Coussin', 0, 150, 80, 10, 'mm')],
    construire(c) {
      const e = c.ep('structure'), ef = c.ep('facade'), m = c.jusqua('coussin', c.H - c.ep('structure') - 100, 'il faut garder 100 mm de coffre')
      const hc = c.H - m - e
      const f = c.ep('fond')
      c.panneau('Côté gauche', 'structure', 0, [0, 0, f], hc, c.P - f - ef)
      c.panneau('Côté droit', 'structure', 0, [c.L - e, 0, f], hc, c.P - f - ef)
      c.panneau('Dessous', 'structure', 1, [e, 0, f], c.L - 2 * e, c.P - f - ef)
      c.panneau('Fond', 'fond', 2, [0, 0, 0], c.L, hc)
      c.panneau('Face avant', 'facade', 2, [0, 0, c.P - ef], c.L, hc)
      const assise = c.groupe(() => {
        c.panneau('Assise', 'structure', 1, [0, hc, 0], c.L, c.P)
        if (m) c.equipement(`Coussin ${c.L} × ${c.P} × ${m} mm`, [c.L, m, c.P], [0, hc + e, 0], '#8fa9a4', poidsMousse(c.L, c.P, m))
      })
      c.ouverture('Assise', 'couvercle', [tourner(assise, 0, [0, c.H, 0], -80)])
      c.quinc('Charnière piano 1000 mm', Math.ceil(c.L / 1000))
    },
  },
  {
    id: 'table', nom: 'Table', categorie: 'Couchage', description: 'Plateau sur deux piètements',
    taille: [700, 700, 450], min: [200, 150, 200], max: [1600, 900, 900],
    raisons: ['en dessous, les pieds se touchent', 'il faut la place des pieds et du plateau', 'en dessous, les pieds se touchent'],
    params: [],
    construire(c) {
      const e = c.ep('structure'), s = c.mat('tasseau27').epaisseur
      const x1 = 60, x2 = c.L - 60 - s
      for (const [i, x] of [x1, x2].entries()) {
        const cote = i ? 'droit' : 'gauche'
        c.barre(`Pied arrière ${cote}`, 'tasseau27', 1, [x, s, 50], c.H - e - 2 * s)
        c.barre(`Pied avant ${cote}`, 'tasseau27', 1, [x, s, c.P - 50 - s], c.H - e - 2 * s)
        c.barre(`Semelle ${cote}`, 'tasseau27', 2, [x, 0, 20], c.P - 40)
        c.barre(`Traverse ${cote}`, 'tasseau27', 2, [x, c.H - e - s, 20], c.P - 40)
      }
      c.panneau('Plateau', 'structure', 1, [0, c.H - e, 0], c.L, c.P)
    },
  },
  {
    id: 'planchetable', nom: 'Planche et table', categorie: 'Couchage', auCentre: true,
    description: 'Planche posée entre deux caissons pour faire le lit ; elle se monte en table sur un pied, ou se range debout',
    taille: [600, 300, 600], min: [200, 150, 200], max: [1100, 700, 1200],
    raisons: ['en dessous, la planche ne tient plus sur ses tasseaux', 'il faut la place du tasseau et du pied sous la planche', 'en dessous, la planche est trop étroite pour servir'],
    params: [
      { ...p('jour', 'Quand elle n’est pas dans le lit', 0, 2, 2), choix: ['Rangée debout, sans pied', 'Rangée debout, avec son pied', 'Table sur son pied'] },
      p('dessus', 'Hauteur de la table au-dessus du lit', 100, 500, 280, 10, 'mm'),
    ],
    construire(c) {
      const e = c.ep('structure'), s = c.mat('tasseau27').epaisseur, y = c.H - e, D = 60, R = 165, tient = c.L >= LARGEUR_PIED && c.P >= c.H + placePied(c)
      const jour = tient ? c.param('jour') : c.jusqua('jour', 0, `pour ranger le pied dessous, la planche doit faire au moins ${LARGEUR_PIED} × ${c.H + placePied(c)} mm`), avecPied = jour > 0
      for (const [cote, x] of [['gauche', 0], ['droit', c.L - s]] as const) c.barre(`Tasseau d’appui ${cote}`, 'tasseau27', 2, [x, y - s, 0], c.P)
      const planche = c.groupe(() => c.panneau('Planche de lit', 'structure', 1, [JEU, y, 0], c.L - 2 * JEU, c.P))
      let embase: string[] = [], tube: string[] = [], monte = 0, l = 0
      if (avecPied) {
        monte = c.jusqua('dessus', c.P - 20 - (y - 2 * EMBASE), 'le pied doit se ranger sous la planche')
        l = y + monte - 2 * EMBASE
        const poser = (nom: string, taille: V3, pos: V3, dessin: string, poids: number, compris: boolean) => c.groupe(() => { c.equipement(nom, taille, pos, '#b9bfc2', poids, compris); c.pieces[c.pieces.length - 1].dessin = dessin })
        poser('Embase de pied au plancher', [R, EMBASE, R], [(c.L - R) / 2, 0, (c.P - R) / 2], 'embase-table', 0, true)
        embase = poser('Embase de pied sous la planche', [R, EMBASE, R], [(c.L - R) / 2, y - EMBASE, (c.P - R) / 2], 'embase-table-dessous', 0, true)
        tube = poser(`Pied de table amovible ${Math.round(l)} mm`, [D, D, l], [c.L / 2 + R / 2 + 5, y - D, (c.P - l) / 2], 'pied-table', 1.3, false)
      }
      if (jour === 2) {
        const xt = c.L / 2 + R / 2 + 5 + D / 2, yt = y - D / 2
        c.ouverture('Table', 'table', [
          glisser([...planche, ...embase], 1, monte, 0, 0.5),
          tourner(tube, 0, [0, yt, c.P / 2], 90, 0.35, 0.8), glisser(tube, 0, c.L / 2 - xt, 0.35, 0.8), glisser(tube, 1, EMBASE + l / 2 - yt, 0.35, 1),
        ])
      } else {
        // Debout contre le caisson de gauche, devant le tasseau, le pied tourné vers l'allée.
        const tout = [...planche, ...embase, ...tube]
        c.ouverture('Planche', 'table', [
          tourner(tout, 2, [JEU, y, 0], 90, 0.2, 0.6), glisser(tout, 0, s + e, 0.2, 0.6), glisser(tout, 1, 60, 0, 0.2), glisser(tout, 1, -y - 60, 0.6, 1),
        ])
      }
    },
  },
  {
    id: 'frigo', nom: 'Meuble pour réfrigérateur', categorie: 'Cuisine', description: 'Niche ventilée et tiroir au-dessus',
    taille: [530, 880, 520], min: [250, 350, 230], max: [900, 1300, 800],
    raisons: ['en dessous, il ne reste plus de place entre les glissières', 'il faut la place de la niche et du tiroir', 'les plus courtes glissières de tiroir courantes font 200 mm'],
    materiaux: { fond: 'peuplier10' },
    params: [p('nicheH', 'Hauteur de la niche', 300, 900, 560, 5, 'mm')],
    construire(c) {
      const e = c.ep('structure'), ef = c.ep('facade')
      const v = c.caisson({ P: c.P - ef, fond: false })
      const hn = c.jusqua('nicheH', v.h - e - 90, 'il faut garder la place du tiroir')
      const yt = v.y + hn
      c.panneau('Tablette sur niche', 'structure', 1, [v.x, yt, 0], v.l, v.p)
      c.panneau('Traverse arrière', 'structure', 2, [v.x, v.y, 0], v.l, 100)
      c.tiroirs(1, 0, yt, c.L, c.H - yt, { x: v.x, l: v.l, z: v.z, p: v.p })
      c.quinc('Grille d’aération', 2)
    },
  },
  {
    id: 'coffreroue', nom: 'Coffre de passage de roue', categorie: 'Structure', description: 'Habille le passage de roue, sans dessous',
    taille: [800, 330, 220], min: [100, 80, 60], max: [1600, 700, 600],
    raisons: ['en dessous, les côtés se touchent presque', 'en dessous, les panneaux sont trop étroits pour être vissés', 'en dessous, les panneaux sont trop étroits pour être vissés'],
    params: [],
    construire(c) {
      const e = c.ep('structure'), ef = c.ep('facade')
      c.panneau('Côté gauche', 'structure', 0, [0, 0, 0], c.H - e, c.P - ef)
      c.panneau('Côté droit', 'structure', 0, [c.L - e, 0, 0], c.H - e, c.P - ef)
      c.panneau('Face avant', 'facade', 2, [0, 0, c.P - ef], c.L, c.H - e)
      c.panneau('Dessus', 'structure', 1, [0, c.H - e, 0], c.L, c.P)
    },
  },
  {
    id: 'cloison', nom: 'Cloison', categorie: 'Structure', description: 'Panneau vertical raidi par des tasseaux',
    taille: [700, 1150, 42], min: [120, 200, 42], max: [2000, 2100, 42],
    raisons: ['en dessous, les montants se touchent presque', 'en dessous, le panneau n’a plus besoin de montants', 'c’est l’épaisseur du panneau et de ses tasseaux'],
    params: [p('passage', 'Largeur du passage', 0, 800, 0, 10, 'mm')],
    construire(c) {
      const s = c.mat('tasseau27').epaisseur, pas = c.jusqua('passage', Math.max(0, c.L - 200), 'il faut garder 100 mm de panneau de chaque côté')
      c.panneau('Panneau', 'structure', 2, [0, 0, s], c.L, c.H,
        pas > 50 ? [{ forme: 'rect', u: Math.round((c.L - pas) / 2), v: 0, l: pas, h: c.H - 150 }] : [])
      c.barre('Montant gauche', 'tasseau27', 1, [0, 0, 0], c.H)
      c.barre('Montant droit', 'tasseau27', 1, [c.L - s, 0, 0], c.H)
      c.barre('Traverse haute', 'tasseau27', 0, [s, c.H - s, 0], c.L - 2 * s)
    },
  },
  {
    id: 'toilettes', nom: 'Coffre toilettes sèches', categorie: 'Structure', description: 'Caisson avec assise percée et couvercle',
    taille: [420, 430, 450], min: [260, 200, 260], max: [700, 600, 700],
    raisons: ['il faut garder du bois autour du trou de l’assise', 'en dessous, le seau ne rentre plus', 'il faut garder du bois autour du trou de l’assise'],
    params: [p('trou', 'Diamètre du trou', 180, 300, 240, 10, 'mm')],
    construire(c) {
      const e = c.ep('structure'), ef = c.ep('facade')
      const hc = c.H - e - ef
      c.panneau('Côté gauche', 'structure', 0, [0, 0, e], hc, c.P - e - ef)
      c.panneau('Côté droit', 'structure', 0, [c.L - e, 0, e], hc, c.P - e - ef)
      c.panneau('Dessous', 'structure', 1, [e, 0, e], c.L - 2 * e, c.P - e - ef)
      c.panneau('Arrière', 'structure', 2, [0, 0, 0], c.L, hc)
      c.panneau('Face avant', 'facade', 2, [0, 0, c.P - ef], c.L, hc)
      const d = c.jusqua('trou', Math.min(c.L, c.P) - 80, 'il faut garder 40 mm de bois autour du trou')
      c.panneau('Assise', 'structure', 1, [0, hc, 0], c.L, c.P, [{ forme: 'rond', u: Math.round(c.L / 2), v: Math.round(c.P / 2), l: d, h: d }])
      const couvercle = c.groupe(() => c.panneau('Couvercle', 'facade', 1, [0, c.H - c.ep('facade'), 0], c.L, c.P))
      c.ouverture('Couvercle', 'couvercle', [tourner(couvercle, 0, [0, c.H, 0], -88)])
      c.quinc('Charnières de couvercle', 4)
      c.quinc('Seau inox', 1)
    },
  },
  ...EQUIPEMENTS,
]

export const modele = (id: string | undefined) => MODELES.find((m) => m.id === id)

const borner = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

// Les litres s'écrivent en nombre entier ; l'option garde ses décimales pour le prochain changement de taille.
const contexte = (m: ModeleMeuble, materiaux: Materiau[], taille: V3, params?: Record<string, number>, choix?: ChoixMateriaux, bloc?: ReglagesBloc) =>
  new Contexte(
    taille, Object.fromEntries(m.params.map((q) => { const v = borner(params?.[q.cle] ?? q.defaut, q.min, maxiOption(q, taille)); return [q.cle, q.volume ? Math.round(v) : v] })),
    { ...CHOIX_DEFAUT, ...m.materiaux, ...choix }, materiaux, bloc,
  )

export interface Bornes { min: V3; max: V3; raisonMin: V3Texte; raisonMax: V3Texte }

/** Tailles permises sur chaque axe, les autres cotes restant ce qu'elles sont. */
export function bornesTaille(m: ModeleMeuble, meuble: Pick<Meuble, 'taille' | 'params' | 'materiaux'>, materiaux: Materiau[]): Bornes {
  const b: Bornes = { min: [...m.min], max: [...m.max], raisonMin: [...(m.raisons ?? ['', '', ''])], raisonMax: [0, 1, 2].map((a) => (m.min[a] === m.max[a] ? m.raisons?.[a] ?? '' : m.raisonsMax?.[a] ?? '')) as V3Texte }
  for (const l of m.limites?.(contexte(m, materiaux, meuble.taille, meuble.params, meuble.materiaux)) ?? []) {
    if (l.min !== undefined && l.min > b.min[l.axe]) { b.min[l.axe] = Math.min(Math.ceil(l.min), m.max[l.axe]); b.raisonMin[l.axe] = l.raison }
    if (l.max !== undefined && l.max < b.max[l.axe]) { b.max[l.axe] = Math.max(Math.floor(l.max), m.min[l.axe]); b.raisonMax[l.axe] = l.raison }
  }
  return b
}

/** Options que le meuble ne suit pas entièrement à sa taille actuelle, avec la raison. */
export function optionsLimitees(meuble: Meuble, materiaux: Materiau[]): OptionLimitee[] {
  const m = modele(meuble.modele)
  if (!m) return []
  const c = contexte(m, materiaux, meuble.taille, meuble.params, meuble.materiaux, meuble.bloc)
  m.construire(c)
  return c.limitees
}

/** Le bloc avec d'autres façades. */
export const reconstruireBloc = (m: Meuble, materiaux: Materiau[], bloc: ReglagesBloc) =>
  construireMeuble(modele('bloc')!, materiaux, { id: m.id, nom: m.nom, taille: m.taille, params: m.params, materiaux: m.materiaux, bloc })

/** Zones d'un bloc que sa taille ou ses autres façades empêchent de faire, avec la raison. */
export function echecsBloc(meuble: Meuble, materiaux: Materiau[]): Echec[] {
  const m = modele(meuble.modele)
  if (!m || !meuble.bloc) return []
  const c = contexte(m, materiaux, meuble.taille, meuble.params, meuble.materiaux, meuble.bloc)
  m.construire(c)
  return c.echecs
}

/** Reconstruit un meuble prêt à partir de son modèle, de sa taille et de ses options. */
/** Modèle vendu qui a exactement cette taille et ces options. */
export const varianteDe = (m: ModeleMeuble, meuble: Pick<Meuble, 'taille' | 'params'>) =>
  m.modeles?.find((v) => v.taille.every((t, a) => t === meuble.taille[a]) && Object.entries(v.params).every(([k, x]) => meuble.params?.[k] === x))

/** Plus petit modèle vendu qui suffit, dans la forme demandée ; le plus grand si aucun ne suffit. */
export function varianteQuiSuffit(m: ModeleMeuble, params: Record<string, number>): Variante | undefined {
  const defaut = Object.fromEntries(m.params.map((p) => [p.cle, p.defaut])), voulu = { ...defaut, ...params }
  const l = (m.modeles ?? []).filter((v) => Object.entries(v.params).every(([k, x]) => k === 'poids' || k === m.mesure || voulu[k] === x))
  if (!m.mesure) return l[0]
  const n = m.mesure, tri = l.sort((a, b) => a.params[n] - b.params[n])
  return tri.find((v) => v.params[n] >= voulu[n]) ?? tri[tri.length - 1]
}

/** Options et taille après un changement d'option : un appareil resté à la taille d'un modèle vendu prend celle du modèle qui convient. */
export function suivreModele(m: ModeleMeuble, meuble: Pick<Meuble, 'taille' | 'params'>, change: Record<string, number>): { taille: V3; params: Record<string, number> } {
  const params = { ...meuble.params, ...change }, cles = Object.keys(change).filter((k) => change[k] !== meuble.params?.[k])
  const suit = cles.some((k) => k !== 'poids' && m.modeles?.[0] && k in m.modeles[0].params)
  const actuel = varianteDe(m, meuble) ?? m.modeles?.find((v) => v.taille.every((t, a) => t === meuble.taille[a]))
  const v = suit && actuel ? varianteQuiSuffit(m, params) : undefined
  // Une capacité saisie est gardée telle quelle ; une autre forme amène sa propre contenance.
  return v ? { taille: v.taille, params: { ...params, ...v.params, ...change } } : { taille: meuble.taille, params }
}

/** Maximum d'une option ; une contenance peut toujours aller jusqu'au volume de l'appareil. */
export const maxiOption = (q: Parametre, taille: V3) => (q.volume ? Math.max(q.max, Math.ceil((taille[0] * taille[1] * taille[2]) / 1e6)) : q.max)

export function construireMeuble(
  m: ModeleMeuble, materiaux: Materiau[],
  o: { id?: string; nom?: string; taille?: V3; params?: Record<string, number>; materiaux?: ChoixMateriaux; bloc?: ReglagesBloc } = {},
): Meuble {
  // Sans taille demandée, un équipement prend celle du modèle vendu qui convient à ses options.
  const v = !o.taille && o.params ? varianteQuiSuffit(m, o.params) : undefined
  const taille = (o.taille ?? v?.taille ?? m.taille).map((t, i) => Math.round(borner(t, m.min[i], m.max[i]))) as V3
  const absent = (q: Parametre) => (o.taille && o.params ? q.volume ? Math.round((q.volume * o.taille[0] * o.taille[1] * o.taille[2]) / 1e6) : q.ancien : undefined) ?? v?.params[q.cle] ?? q.defaut
  const params = Object.fromEntries(m.params.map((q) => [q.cle, borner(o.params?.[q.cle] ?? absent(q), q.min, maxiOption(q, taille))]))
  const choix = { ...CHOIX_DEFAUT, ...m.materiaux, ...o.materiaux }
  for (const l of m.limites?.(contexte(m, materiaux, taille, params, choix)) ?? [])
    if (l.min !== undefined) taille[l.axe] = Math.round(borner(Math.ceil(l.min), taille[l.axe], m.max[l.axe]))
  const c = contexte(m, materiaux, taille, params, choix, o.bloc)
  m.construire(c)
  const meuble: Meuble = {
    id: o.id ?? nouvelId('m'), nom: o.nom ?? m.nom, categorie: m.categorie, taille, pieces: c.pieces,
    ouvertures: c.ouvertures,
    quincaillerie: [...c.quincaillerie].map(([nom, quantite]): Quincaillerie => ({ nom, quantite })),
    modele: m.id, params, materiaux: choix, ...(o.bloc && { bloc: o.bloc }), ...(m.toit && { toit: true }), ...(m.flanc && { flanc: true }),
  }
  // Les vis se comptent sur les assemblages réels, comme dans la notice de montage.
  return seMonte(meuble) ? { ...meuble, quincaillerie: [...meuble.quincaillerie, ...visDe(meuble)] } : meuble
}
