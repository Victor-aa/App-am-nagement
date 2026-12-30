// Bloc à modeler : une caisse dont chaque façade se découpe en zones, et chaque zone reçoit un tiroir, un placard, ou rien.
// Tout est recalculé à partir des réglages ; ce qui ne rentre pas est refermé par un panneau, et la raison est donnée.
import type { Contexte } from './meublesPrets'
import type { Axe, CoteBloc, CoupeBloc, Etape, FaceBloc, Materiau, Meuble, NoeudBloc, ReglagesBloc, V3, ZoneBloc } from './types'
import { porteeDessus } from './resistance'
import { nouvelId } from './types'

const JEU = 2
/** Côté de la traverse mobile d'un lit peigne, et place qu'elle prend devant la caisse. */
const TRAVERSE = 45, RETRAIT = TRAVERSE + JEU
const H_TRAVERSE = 95
/** Glissières ordinaires et glissières forte charge : jeu de chaque côté du tiroir. */
const GLISSIERE = 13, LOURDE = 19
const PROFONDEUR_TIROIR = 500
export const COTES_BLOC: CoteBloc[] = ['avant', 'arriere', 'droite', 'gauche']
export const NOMS_FACES: Record<FaceBloc, string> = { avant: 'Façade avant', arriere: 'Façade arrière', gauche: 'Côté gauche', droite: 'Côté droit', dessus: 'Dessus' }
/** Angle dont on tourne l'avant pour regarder du côté de cette face. */
export const ANGLES: Record<CoteBloc, number> = { avant: 0, droite: 90, arriere: 180, gauche: 270 }

export const estCoupe = (n: NoeudBloc): n is CoupeBloc => 'zones' in n
export const noeudDe = (b: ReglagesBloc | undefined, f: CoteBloc): NoeudBloc => b?.faces?.[f] ?? { id: f, genre: 'panneau' }
export const feuilles = (n: NoeudBloc): ZoneBloc[] => (estCoupe(n) ? n.zones.flatMap(feuilles) : [n])
export const zoneDe = (b: ReglagesBloc | undefined, f: CoteBloc, id: string) => feuilles(noeudDe(b, f)).find((z) => z.id === id)

/* Géométrie d'une face : u vers la droite et v vers le haut quand on la regarde, w vers l'intérieur. */

interface Rect { u0: number; u1: number; v0: number; v1: number }
interface Boite { min: V3; max: V3 }
interface Base { x0: number; x1: number; z0: number; z1: number }

const deFace = (f: CoteBloc) => f === 'avant' || f === 'arriere'
const large = (b: Base, f: CoteBloc) => (deFace(f) ? b.x1 - b.x0 : b.z1 - b.z0)
const profond = (b: Base, f: CoteBloc) => (deFace(f) ? b.z1 - b.z0 : b.x1 - b.x0)
function point(b: Base, f: CoteBloc, u: number, v: number, w: number): V3 {
  return f === 'avant' ? [b.x0 + u, v, b.z1 - w] : f === 'arriere' ? [b.x1 - u, v, b.z0 + w] : f === 'droite' ? [b.x1 - w, v, b.z1 - u] : [b.x0 + w, v, b.z0 + u]
}
function boite(b: Base, f: CoteBloc, r: Rect, w0: number, w1: number): Boite {
  const p = point(b, f, r.u0, r.v0, w0), q = point(b, f, r.u1, r.v1, w1)
  return { min: p.map((x, a) => Math.min(x, q[a])) as V3, max: p.map((x, a) => Math.max(x, q[a])) as V3 }
}
/** Axe du meuble qui suit u, v ou w. */
const axeDe = (f: CoteBloc, k: 0 | 1 | 2): Axe => (k === 1 ? 1 : (k === 0) === deFace(f) ? 0 : 2)
const VERS: Record<CoteBloc, [Axe, 1 | -1]> = { avant: [2, 1], arriere: [2, -1], droite: [0, 1], gauche: [0, -1] }
/** Face voisine à gauche et à droite de celle qu'on regarde. */
const VOISINES: Record<CoteBloc, [CoteBloc, CoteBloc]> = { avant: ['gauche', 'droite'], droite: ['avant', 'arriere'], arriere: ['droite', 'gauche'], gauche: ['arriere', 'avant'] }

/* Plan des zones */

interface Separation { face: CoteBloc; debout: boolean; r: Rect; zones: Feuille[]; d: number; bord?: boolean }
interface Feuille { zone: ZoneBloc; face: CoteBloc; fac: Rect; dedans: Rect; seps: Separation[]; d: number; tablettes: Boite[] }

export interface Echec { face: FaceBloc; zone: string; raison: string; /** La zone est faite ; c'est seulement une amélioration possible. */ conseil?: boolean }
/** Mesures communes au dessin des pièces et au clic sur une façade. */
interface Cadre { base: Base; e: number; f: number; H: number; /** Dessous du plateau ou des lattes. */ haut: number; peigne: ReglagesBloc['peigne']; echecPeigne?: string }

function cadre(taille: V3, b: ReglagesBloc, e: number, f: number, latte: number): Cadre {
  const [L, H, P] = taille
  let peigne = b.peigne, echecPeigne: string | undefined
  if (peigne) {
    const tout = { x0: 0, x1: L, z0: 0, z1: P }
    if (profond(tout, peigne.face) < 400 || large(tout, peigne.face) < 400) echecPeigne = 'un lit peigne demande un bloc de 400 mm de côté au moins'
    else if (H < 250) echecPeigne = 'un lit peigne demande un bloc de 250 mm de haut au moins'
    if (echecPeigne) peigne = undefined
  }
  const base = { x0: 0, x1: L, z0: 0, z1: P }
  if (peigne) {
    // La traverse et les pieds mobiles passent devant et de chaque côté de la caisse.
    if (deFace(peigne.face)) { base.x0 += RETRAIT; base.x1 -= RETRAIT } else { base.z0 += RETRAIT; base.z1 -= RETRAIT }
    if (peigne.face === 'avant') base.z1 -= RETRAIT
    if (peigne.face === 'arriere') base.z0 += RETRAIT
    if (peigne.face === 'droite') base.x1 -= RETRAIT
    if (peigne.face === 'gauche') base.x0 += RETRAIT
  }
  const dessus = b.dessus ?? 'panneau'
  return { base, e, f, H, haut: peigne || dessus === 'lattes' ? H - latte : dessus === 'vide' ? H : H - e, peigne, echecPeigne }
}

const facadeEntiere = (c: Cadre, face: CoteBloc, plein: boolean): Rect => {
  const W = large(c.base, face), b = deFace(face) ? 0 : c.f
  return { u0: b, u1: W - b, v0: 0, v1: !plein && c.peigne?.face === face ? c.haut - H_TRAVERSE - JEU : c.haut }
}

/** Coupe un rectangle selon les parts d'un nœud. */
function lignes(n: CoupeBloc, r: Rect): number[] {
  const [a, b] = n.sens === 'colonnes' ? [r.u0, r.u1] : [r.v0, r.v1], s = n.parts.reduce((x, y) => x + y, 0)
  let t = 0
  return [a, ...n.parts.slice(0, -1).map((p) => { t += p; return Math.round(a + ((b - a) * t) / s) }), b]
}

const reglages = (m: Pick<Meuble, 'bloc'>): ReglagesBloc => m.bloc ?? {}

export interface ZoneVue { face: FaceBloc; id: string; /** Coins, dans le repère du meuble. */ coins: [V3, V3, V3, V3]; l: number; h: number; genre: ZoneBloc['genre'] | 'dessus' }
/** Zones d'un bloc, telles qu'on les voit et qu'on les clique. */
export function zonesVues(m: Meuble, materiaux: Materiau[]): ZoneVue[] {
  const ep = (id: string | undefined, defaut: number) => materiaux.find((x) => x.id === id)?.epaisseur ?? defaut
  const b = reglages(m), c = cadre(m.taille, b, ep(m.materiaux?.structure, 15), ep(m.materiaux?.facade, 15), ep('latte27', 27)), res: ZoneVue[] = []
  // Au-dessus d'un tiroir, le dessus peut être plus épais que les autres panneaux.
  const plateau = m.pieces.find((p) => p.zone === 'dessus/dessus' && p.genre === 'panneau')
  if (plateau) c.haut = c.H - plateau.taille[1]
  for (const face of COTES_BLOC) {
    const n = noeudDe(b, face), plein = !estCoupe(n) && n.genre === 'panneau'
    const voir = (x: NoeudBloc, r: Rect) => {
      if (estCoupe(x)) { const l = lignes(x, r); x.zones.forEach((z, k) => voir(z, x.sens === 'colonnes' ? { ...r, u0: l[k], u1: l[k + 1] } : { ...r, v0: l[k], v1: l[k + 1] })); return }
      const p = (u: number, v: number) => point(c.base, face, u, v, 0)
      res.push({ face, id: x.id, genre: x.genre, l: r.u1 - r.u0, h: r.v1 - r.v0, coins: [p(r.u0, r.v0), p(r.u1, r.v0), p(r.u1, r.v1), p(r.u0, r.v1)] })
    }
    voir(n, facadeEntiere(c, face, plein))
  }
  const [L, H, P] = m.taille
  res.push({ face: 'dessus', id: 'dessus', genre: 'dessus', l: L, h: P, coins: [[0, H, P], [L, H, P], [L, H, 0], [0, H, 0]] })
  return res
}

/* Construction */

/** Longueur sur laquelle deux boîtes se touchent par un bout, assez pour y visser. */
const contre = (a: Boite, b: Boite, axe: Axe) => [0, 1, 2].every((k) => k === axe || k === 1 || Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) >= 30)
const croise = (a: Boite, b: Boite) => [0, 1, 2].every((k) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) > 0.5)

export function construireBloc(c: Contexte) {
  const b = c.bloc, e = c.ep('structure'), f = c.ep('facade'), { L, H, P } = c
  const latte = c.mat('latte27'), k = cadre([L, H, P], b, e, f, latte.epaisseur), { base, peigne } = k
  if (k.echecPeigne) c.echecs.push({ face: b.peigne!.face, zone: 'peigne', raison: k.echecPeigne })
  const dessus = peigne ? 'lattes' : b.dessus ?? 'panneau'
  const refus = new Map<string, Echec>()
  const genre = (z: ZoneBloc) => (refus.has(z.id) ? 'panneau' : z.genre)
  const plein = (face: CoteBloc) => { const n = noeudDe(b, face); return !estCoupe(n) && genre(n) === 'panneau' }
  const coulisse = (z: ZoneBloc) => genre(z) === 'tiroir' || genre(z) === 'long'

  let sansTraverse = true, plan = planifier()
  for (let i = 0; i < 40 && (plan.nouveaux.length || plan.malPorte); i++) { if (plan.malPorte) sansTraverse = false; for (const x of plan.nouveaux) refus.set(x.zone, x); plan = planifier() }
  c.echecs.push(...refus.values(), ...plan.avis.filter((x, i, l) => l.findIndex((y) => y.zone === x.zone) === i))
  const { zones, seps, poteaux, renfort, plateau, sol, fin } = plan, haut = k.haut

  /** Place chaque séparation et mesure la profondeur dont dispose chaque zone. */
  function planifier() {
    const rangee = (n: NoeudBloc, haute: boolean): ZoneBloc[] => (!estCoupe(n) ? [n] : n.sens === 'colonnes' ? n.zones.flatMap((z) => rangee(z, haute)) : rangee(n.zones[haute ? n.zones.length - 1 : 0], haute))
    const ouvertes = COTES_BLOC.filter((x) => !plein(x)), sousTiroirs = ouvertes.filter((x) => rangee(noeudDe(b, x), true).some(coulisse))
    // Sous des tiroirs, le plancher du bloc ne porte rien : un panneau mince garde la caisse d'équerre et leur laisse la hauteur.
    const fin = ouvertes.length > 0 && ouvertes.every((x) => rangee(noeudDe(b, x), false).every(coulisse)) && c.ep('fond') < e
    const sol = c.param('dessous') ? (fin ? c.ep('fond') : e) : 0

    // Au-dessus d'un tiroir, une traverse mangerait sa hauteur : les côtés portent seuls un dessus assez raide.
    const latteEnZ = peigne ? deFace(peigne.face) : L > P
    const appuis: { face: CoteBloc; u: number }[] = []
    let plateau: Materiau | null = null
    let porteSeul = false
    if (sansTraverse && sousTiroirs.length && dessus !== 'vide') {
      const sens = ([['gauche', 'droite', 'avant', 'arriere'], ['avant', 'arriere', 'gauche', 'droite']] as const).filter(([p, q]) => plein(p) && plein(q))
      // Les lattes, elles, n'ont qu'un sens.
      const essais = sens.filter(([p]) => dessus !== 'lattes' || deFace(p) === latteEnZ).map(([p, , ...travers]) => {
        const l = profond(base, p) - f, entre: { face: CoteBloc; u: number; t: number }[] = []
        for (const face of travers) {
          const n = noeudDe(b, face)
          if (plein(face) || !estCoupe(n) || n.sens !== 'colonnes') continue
          for (const u of lignes(n, facadeEntiere(k, face, false)).slice(1, -1)) entre.push({ face, u, t: face === 'arriere' || face === 'droite' ? large(base, face) - u : u })
        }
        const t = [f, ...entre.map((x) => x.t).sort((x, y) => x - y), l]
        return { entre, portee: Math.max(...t.slice(1).map((x, i) => x - t[i])) }
      }).sort((x, y) => x.portee - y.portee)
      const tient = (m: Materiau) => Math.max(L, P) <= Math.max(m.longueur, m.largeur) - 20 && Math.min(L, P) <= Math.min(m.longueur, m.largeur) - 20
      if (dessus === 'lattes') porteSeul = essais.length > 0 && essais[0].portee <= 700
      else if (essais.length) plateau = [c.choisi('structure'), c.mat('bouleau15'), c.mat('bouleau21')].find((m) => porteeDessus(m) >= essais[0].portee && tient(m)) ?? null
      if (plateau || porteSeul) appuis.push(...essais[0].entre)
    }
    const haut = (k.haut = dessus === 'panneau' || dessus === 'couvercle' ? H - (plateau?.epaisseur ?? e) : k.haut)
    // Traverses sous le dessus : dans le petit sens sous un plateau, en travers des lattes sous un sommier.
    const enX = dessus === 'lattes' ? latteEnZ : L < P
    const portee = enX ? base.x1 - base.x0 : base.z1 - base.z0, etendue = enX ? base.z1 - base.z0 : base.x1 - base.x0
    let traverses = plateau || porteSeul ? 0 : dessus === 'panneau' ? (portee > 420 || !c.tient(L, P) ? Math.ceil(etendue / 420) - 1 : 0) : dessus === 'lattes' ? Math.ceil(etendue / 700) - 1 : 0
    // Un plateau en deux morceaux se rejoint sur la traverse du milieu.
    if (dessus === 'panneau' && !plateau && !c.tient(L, P) && traverses % 2 === 0) traverses++
    // Les lattes ne reposent que sur les deux faces où elles finissent.
    const inutile = (face: CoteBloc) => dessus === 'lattes' && !traverses && sousTiroirs.includes(face) && deFace(face) !== enX
    const railDe = (face: CoteBloc) => !plateau && !inutile(face) && !plein(face) && (peigne?.face !== face || large(base, face) > 900) && dessus !== 'vide' && (dessus === 'lattes' || traverses > 0 || large(base, face) > 500)
    const rails = COTES_BLOC.filter(railDe)
    const longueurs = [...(traverses ? [portee] : []), ...rails.map((x) => large(base, x))]
    const bande = !longueurs.length ? null : c.mat(Math.max(...longueurs) > 700 && H >= 250 ? 'montant95' : 'tasseau45')
    const v1 = haut - (bande?.largeur ?? 0)
    const renfort = { enX, traverses, rails, bande }

    const zones: Feuille[] = [], seps: Separation[] = [], nouveaux: Echec[] = []
    const obstacles: { b: Boite; face: CoteBloc | null; tiroir?: boolean }[] = [], avis: Echec[] = []
    const auBord = (n: NoeudBloc, droite: boolean): ZoneBloc[] => (!estCoupe(n) ? [n] : n.sens === 'rangs' ? n.zones.flatMap((z) => auBord(z, droite)) : auBord(n.zones[droite ? n.zones.length - 1 : 0], droite))
    // Un tiroir demande un montant de chaque côté ; ailleurs, un poteau tient l'angle entre deux façades ouvertes.
    const montant = (face: CoteBloc, droite: boolean) => !plein(VOISINES[face][droite ? 1 : 0]) && auBord(noeudDe(b, face), droite).some(coulisse)
    const angle = (face: CoteBloc, droite: boolean): 'panneau' | 'montant' | 'poteau' | 'libre' => {
      const voisine = VOISINES[face][droite ? 1 : 0]
      if (plein(voisine)) return 'panneau'
      if (montant(face, droite)) return 'montant'
      return montant(voisine, !droite) ? 'libre' : 'poteau'
    }
    const poteaux: Boite[] = []
    const cote = c.mat('tasseau45').epaisseur
    for (const face of ['avant', 'arriere'] as const) for (const droite of [false, true]) if (!plein(face) && angle(face, droite) === 'poteau') {
      const W = large(base, face), u0 = droite ? W - f - cote : f
      const p = boite(base, face, { u0, u1: u0 + cote, v0: sol, v1 }, f, f + cote)
      poteaux.push(p); obstacles.push({ b: p, face: null })
    }

    for (const face of COTES_BLOC) {
      const n = noeudDe(b, face), fac = facadeEntiere(k, face, plein(face)), W = large(base, face)
      const dedans: Rect = { u0: f, u1: W - f, v0: sol, v1: Math.min(v1, fac.v1) }
      const bords: Separation[] = []
      if (!plein(face)) for (const droite of [false, true]) {
        const a = angle(face, droite), pris = a === 'montant' ? e : a === 'poteau' ? cote : 0
        const r = droite ? { ...dedans, u0: W - f - pris, u1: W - f, v1 } : { ...dedans, u0: f, u1: f + pris, v1 }
        if (a === 'montant') { const s: Separation = { face, debout: true, r, zones: [], d: 0, bord: true }; bords.push(s); seps.push(s) }
        if (droite) dedans.u1 -= pris; else dedans.u0 += pris
      }
      const placer = (x: NoeudBloc, fr: Rect, ir: Rect, autour: { s: Separation; cote: 'g' | 'd' | 'b' | 'h' }[]) => {
        if (!estCoupe(x)) {
          const z: Feuille = { zone: x, face, fac: fr, dedans: ir, seps: autour.map((y) => y.s), d: 0, tablettes: [] }
          for (const y of autour) y.s.zones.push(z)
          zones.push(z)
          return
        }
        const col = x.sens === 'colonnes', l = lignes(x, fr), [avant, apres] = col ? ['g', 'd'] as const : ['b', 'h'] as const
        const cloisons = l.slice(1, -1).map((t): Separation => {
          const t0 = t - Math.round(e / 2)
          return { face, debout: col, r: col ? { ...ir, u0: t0, u1: t0 + e } : { ...ir, v0: t0, v1: t0 + e }, zones: [], d: 0 }
        })
        seps.push(...cloisons)
        x.zones.forEach((z, i) => {
          const s0 = cloisons[i - 1], s1 = cloisons[i]
          placer(z, col ? { ...fr, u0: l[i], u1: l[i + 1] } : { ...fr, v0: l[i], v1: l[i + 1] },
            col ? { ...ir, u0: s0 ? s0.r.u1 : ir.u0, u1: s1 ? s1.r.u0 : ir.u1 } : { ...ir, v0: s0 ? s0.r.v1 : ir.v0, v1: s1 ? Math.min(ir.v1, s1.r.v0) : ir.v1 },
            [...autour.filter((y) => (y.cote !== avant || !s0) && (y.cote !== apres || !s1)), ...(s0 ? [{ s: s0, cote: avant }] : []), ...(s1 ? [{ s: s1, cote: apres }] : [])])
        })
      }
      placer(n, fac, dedans, bords.map((s) => ({ s, cote: s.r.u0 < W / 2 ? 'g' as const : 'd' as const })))
    }

    /** Profondeur libre derrière une façade, jusqu'au premier obstacle ou à la façade d'en face. */
    const libre = (face: CoteBloc, r: Rect): number => {
      const D = profond(base, face), moi = boite(base, face, r, f, D - f)
      let d = Math.max(0, D - 2 * f)
      for (const o of obstacles) if (o.face !== face && croise(moi, o.b)) {
        const [a, s] = VERS[face], bord = s > 0 ? (a === 0 ? base.x1 : base.z1) - o.b.max[a] : o.b.min[a] - (a === 0 ? base.x0 : base.z0)
        d = Math.min(d, Math.max(0, bord - f))
      }
      return d
    }
    const refuser = (z: Feuille, raison: string) => nouveaux.push({ face: z.face, zone: z.zone.id, raison })

    // Les tiroirs se servent d'abord, les plus longs en premier.
    for (const voulu of ['long', 'tiroir'] as const) for (const z of zones) if (genre(z.zone) === voulu) {
      const g = voulu === 'long' ? LOURDE : GLISSIERE, r = z.dedans, ht = hauteurTiroir(z)
      if (r.u1 - r.u0 - 2 * g < 100) { refuser(z, `il faut ${100 + 2 * g} mm de large entre ses côtés`); continue }
      if (ht.h < 50) { refuser(z, `il manque ${Math.ceil(50 - ht.h)} mm de haut pour sa caisse`); continue }
      const D = profond(base, z.face) - 2 * f, d = Math.min(libre(z.face, r), ...z.seps.map((s) => libre(z.face, s.r)))
      if (d < 210) { refuser(z, D < 210 ? 'les plus courtes glissières font 200 mm, et le bloc n’est pas assez profond' : 'la place derrière est déjà prise par ce qui s’ouvre d’un autre côté'); continue }
      const p = Math.floor((Math.min(d, voulu === 'long' ? Infinity : Math.max(210, (z.zone.profondeur ?? PROFONDEUR_TIROIR) + 10)) - 10) / 50) * 50
      if (!c.tient(r.u1 - r.u0 - 2 * g, p)) { refuser(z, 'son fond ne sortirait pas d’un panneau du commerce : coupe-le en deux colonnes'); continue }
      z.d = p
      obstacles.push({ face: z.face, tiroir: true, b: boite(base, z.face, r, f, f + p + 10) })
      for (const s of z.seps) { s.d = Math.max(s.d, p + 10); obstacles.push({ face: z.face, b: boite(base, z.face, s.r, f, f + p + 10) }) }
    }
    // Les autres séparations vont aussi loin qu'elles le peuvent.
    for (const s of seps) {
      const ouvert = s.zones.some((z) => genre(z.zone) === 'porte' || genre(z.zone) === 'vide')
      s.d = Math.max(s.d, Math.min(libre(s.face, s.r), ouvert ? Infinity : 60))
      if (!s.debout) s.d = Math.min(s.d, c.debite(s.r.u1 - s.r.u0))
      if (s.d < 40 || s.r.v1 > v1 || s.r.v1 - s.r.v0 < e || s.r.u1 - s.r.u0 < e) s.d = 0
      else obstacles.push({ face: s.face, b: boite(base, s.face, s.r, f, f + s.d) })
    }
    for (const z of zones) {
      const g = genre(z.zone)
      if (g !== 'porte' && g !== 'vide') continue
      if (g === 'porte' && z.dedans.v1 - z.dedans.v0 < 30) { refuser(z, 'la traverse qui porte le dessus prend toute la place derrière'); continue }
      if (g === 'porte' && (z.fac.u1 - z.fac.u0 < 100 || z.fac.v1 - z.fac.v0 < 100)) { refuser(z, 'une porte garde au moins 100 mm de côté pour ses charnières'); continue }
      const r = z.dedans, retrait = g === 'porte' ? 20 : 0
      const n = Math.min(z.zone.tablettes ?? 0, Math.max(0, Math.floor((r.v1 - r.v0 - 40) / (e + 40))))
      for (let i = 1; i <= n; i++) {
        const v0 = Math.round(r.v0 + ((r.v1 - r.v0 - n * e) * i) / (n + 1) + (i - 1) * e), t = { ...r, v0, v1: v0 + e }
        const d = Math.min(libre(z.face, t) - retrait, c.debite(r.u1 - r.u0))
        // Sans rien pour la visser à ses deux bouts, une tablette tomberait.
        const b = boite(base, z.face, t, f + retrait, f + retrait + d), [gauche, droite] = VOISINES[z.face]
        const tenue = ([[t.u0, -1, gauche], [t.u1, 1, droite]] as const).every(([u, s, voisine]) => (s < 0 ? u <= f : u >= large(base, z.face) - f) ? plein(voisine)
          : obstacles.some((o) => !o.tiroir && contre(b, o.b, axeDe(z.face, 0)) && croise(boite(base, z.face, s < 0 ? { ...t, u0: u - 5, u1: u } : { ...t, u0: u, u1: u + 5 }, f + retrait, f + retrait + d), o.b)))
        if (d >= 60 && tenue) z.tablettes.push(b)
        else avis.push({ face: z.face, zone: z.zone.id, raison: d < 60 ? 'une tablette n’a pas la place : un tiroir ou un placard d’une autre façade occupe le fond' : 'une tablette n’a rien pour se visser à l’un de ses bouts : garde un côté plein, ou coupe la façade en colonnes' })
      }
      for (const b of z.tablettes) obstacles.push({ face: z.face, b })
    }
    if (bande && c.tient(L, P)) for (const face of sousTiroirs) if ((dessus !== 'lattes' || (traverses > 0 && deFace(face) !== enX)) && VOISINES[face].every(plein) && !estCoupe(noeudDe(b, face)))
      avis.push({ face, zone: feuilles(noeudDe(b, face))[0].id, conseil: true, raison: `une traverse porte le dessus et prend ${bande.largeur} mm au tiroir. Coupe la façade en colonnes pour les récupérer` })
    // Une séparation trop courte laisserait le dessus sans appui au fond.
    const malPorte = appuis.some((a) => !seps.some((s) => s.face === a.face && s.debout && s.r.u0 <= a.u && s.r.u1 >= a.u && s.d >= profond(base, a.face) - 2 * f - 260))
    return { zones, seps, poteaux, renfort, nouveaux, avis, plateau, sol, fin, malPorte }
  }

  /** Bas et hauteur de la caisse d'un tiroir. */
  function hauteurTiroir(z: Feuille) {
    const fond = c.ep(fondTiroir(z)), y = Math.max(z.fac.v0 + JEU, z.dedans.v0) + 4
    return { y, fond, h: z.dedans.v1 - 4 - y - fond }
  }
  /** Un fond mince plierait sous un grand tiroir chargé. */
  function fondTiroir(z: Feuille): 'structure' | 'fond' { return z.zone.genre === 'long' || z.dedans.u1 - z.dedans.u0 > 450 ? 'structure' : 'fond' }

  /* Pièces */

  const poser = (nom: string, role: 'structure' | 'facade' | 'fond', q: Boite, axe: Axe) => {
    const [i, j] = ([0, 1, 2] as Axe[]).filter((a) => a !== axe)
    c.panneau(nom, role, axe, [...q.min], q.max[i] - q.min[i], q.max[j] - q.min[j])
  }
  const marquer = (face: FaceBloc, zone: string, fait: () => void) => {
    const n = c.pieces.length
    fait()
    for (const p of c.pieces.slice(n)) p.zone = `${face}/${zone}`
    return c.pieces.slice(n).map((p) => p.id)
  }
  const glisser = (pieces: string[], face: CoteBloc, valeur: number): Etape => ({ pieces, type: 'glisser', axe: VERS[face][0], pivot: [0, 0, 0], valeur: VERS[face][1] * valeur, de: 0, a: 1 })

  const fondCoupe = !c.tient(base.x1 - base.x0, base.z1 - base.z0)
  if (sol) enDeux('Dessous', fin ? 'fond' : 'structure', 0, { x0: base.x0 + f, x1: base.x1 - f, z0: base.z0 + f, z1: base.z1 - f }, fondCoupe)

  /** Plateau en un morceau, ou en deux s'il dépasse le format du panneau. */
  function enDeux(nom: string, role: 'structure' | 'facade' | 'fond', y: number, r: Base, coupe: boolean) {
    const l = r.x1 - r.x0, p = r.z1 - r.z0, ep = c.ep(role)
    const morceaux = !coupe ? [r] : l >= p ? [{ ...r, x1: Math.round((r.x0 + r.x1) / 2) }, { ...r, x0: Math.round((r.x0 + r.x1) / 2) }] : [{ ...r, z1: Math.round((r.z0 + r.z1) / 2) }, { ...r, z0: Math.round((r.z0 + r.z1) / 2) }]
    morceaux.forEach((q, i) => poser(coupe ? `${nom} ${i + 1}` : nom, role, { min: [q.x0, y, q.z0], max: [q.x1, y + ep, q.z1] }, 1))
  }

  // Façades fixes.
  const compte = { tiroir: 0, long: 0, porte: 0, tablette: 0 }
  const total = (g: ZoneBloc['genre']) => zones.reduce((s, z) => s + (genre(z.zone) === g ? (g === 'porte' ? z.zone.battants ?? 1 : 1) : 0), 0)
  for (const face of COTES_BLOC) {
    const l = zones.filter((z) => z.face === face && genre(z.zone) === 'panneau')
    l.forEach((z, i) => marquer(face, z.zone.id, () => poser(l.length > 1 ? `${NOMS_FACES[face]} ${i + 1}` : NOMS_FACES[face], 'facade', boite(base, face, z.fac, 0, f), axeDe(face, 2))))
    if (peigne?.face === face && !plein(face)) {
      const r = facadeEntiere(k, face, true)
      poser('Bandeau sous les lattes', 'facade', boite(base, face, { ...r, v0: haut - H_TRAVERSE - JEU }, 0, f), axeDe(face, 2))
    }
  }
  poteaux.forEach((p, i) => c.barre(`Poteau ${i + 1}`, 'tasseau45', 1, [...p.min], p.max[1] - p.min[1]))
  let debout = 0, aPlat = 0
  for (const s of seps) if (s.d) {
    const q = boite(base, s.face, s.r, f, f + s.d)
    poser(s.debout ? `Séparation ${++debout}` : `Tablette fixe ${++aPlat}`, 'structure', q, s.debout ? axeDe(s.face, 0) : 1)
  }

  // Renforts sous le dessus.
  const { bande, rails, traverses, enX } = renfort
  if (bande) {
    const eb = bande.epaisseur, y = haut - bande.largeur, rail = (x: CoteBloc) => (rails.includes(x) ? eb : 0)
    const barre = (nom: string, axe: 0 | 2, x: number, z: number, l: number) => c.barre(nom, bande.id, axe, [x, y, z], l, axe === 0 ? 2 : 0)
    const x0 = base.x0 + f, x1 = base.x1 - f, z0 = base.z0 + f, z1 = base.z1 - f
    if (rail('avant')) barre('Traverse haute avant', 0, x0, z1 - eb, x1 - x0)
    if (rail('arriere')) barre('Traverse haute arrière', 0, x0, z0, x1 - x0)
    const za = z0 + rail('arriere'), zb = z1 - rail('avant')
    if (rail('gauche')) barre('Traverse haute gauche', 2, x0, za, zb - za)
    if (rail('droite')) barre('Traverse haute droite', 2, x1 - eb, za, zb - za)
    const xa = x0 + rail('gauche'), xb = x1 - rail('droite')
    for (let i = 1; i <= traverses; i++) {
      const nom = traverses > 1 ? `Traverse du dessus ${i}` : 'Traverse du dessus'
      if (enX) barre(nom, 0, xa, Math.round(base.z0 + ((base.z1 - base.z0) * i) / (traverses + 1) - eb / 2), xb - xa)
      else barre(nom, 2, Math.round(base.x0 + ((base.x1 - base.x0) * i) / (traverses + 1) - eb / 2), za, zb - za)
    }
  }

  // Tiroirs, portes et tablettes.
  for (const z of zones) {
    const g = genre(z.zone), { face, fac, dedans: r } = z, id = z.zone.id
    if (g === 'tiroir' || g === 'long') {
      const jeu = g === 'long' ? LOURDE : GLISSIERE, { y, h, fond } = hauteurTiroir(z), n = ++compte[g]
      const base_ = g === 'long' ? 'Grand tiroir' : 'Tiroir', nom = total(g) > 1 ? `${base_} ${n}` : base_
      const u0 = r.u0 + jeu, u1 = r.u1 - jeu, w1 = f + z.d, bas = y + fond, sommet = bas + h
      const p = (suite: string, role: 'structure' | 'facade' | 'fond', q: Rect, a: number, d: number, axe: Axe) => poser(`${nom}, ${suite}`, role, boite(base, face, q, a, d), axe)
      const pieces = marquer(face, id, () => {
        p('façade', 'facade', { u0: fac.u0 + JEU, u1: fac.u1 - JEU, v0: fac.v0 + JEU, v1: fac.v1 - JEU }, 0, f, axeDe(face, 2))
        p('côté gauche', 'structure', { u0, u1: u0 + e, v0: bas, v1: sommet }, f, w1, axeDe(face, 0))
        p('côté droit', 'structure', { u0: u1 - e, u1, v0: bas, v1: sommet }, f, w1, axeDe(face, 0))
        p('avant', 'structure', { u0: u0 + e, u1: u1 - e, v0: bas, v1: sommet }, f, f + e, axeDe(face, 2))
        p('arrière', 'structure', { u0: u0 + e, u1: u1 - e, v0: bas, v1: sommet }, w1 - e, w1, axeDe(face, 2))
        p('fond', fondTiroir(z), { u0, u1, v0: y, v1: bas }, f, w1, 1)
      })
      c.ouverture(nom, 'tiroir', [glisser(pieces, face, z.d)], id)
      if (g === 'long') { c.quinc(`Paires de glissières forte charge verrouillables ${z.d} mm`, 1); c.quinc('Poignée de tirage', 1) }
      else { c.quinc(`Paires de glissières à billes ${z.d} mm`, 1); c.quinc('Loquets push-lock', 1) }
      continue
    }
    if (g !== 'porte' && g !== 'vide') continue
    for (const t of z.tablettes) poser(`Tablette ${++compte.tablette}`, 'structure', t, 1)
    if (g === 'vide') continue
    const battants = z.zone.battants === 2 && fac.u1 - fac.u0 >= 200 ? 2 : 1, l = (fac.u1 - fac.u0 - JEU * (battants + 1)) / battants
    for (let i = 0; i < battants; i++) {
      const nom = total('porte') > 1 ? `Porte ${++compte.porte}` : 'Porte', u0 = Math.round(fac.u0 + JEU + i * (l + JEU)), u1 = u0 + Math.floor(l), v0 = fac.v0 + JEU, v1 = fac.v1 - JEU
      const sens = battants === 2 ? (i ? 'droite' : 'gauche') : z.zone.charniere ?? 'gauche'
      const pieces = marquer(face, id, () => poser(nom, 'facade', boite(base, face, { u0, u1, v0, v1 }, 0, f), axeDe(face, 2)))
      const debout = sens === 'gauche' || sens === 'droite'
      // Une charnière horizontale tourne autour de l'axe u de la façade, qui va à l'envers à l'arrière et à droite.
      const envers = face === 'arriere' || face === 'droite' ? -1 : 1
      c.ouverture(nom, 'porte', [{
        pieces, type: 'tourner', axe: debout ? 1 : axeDe(face, 0), pivot: point(base, face, sens === 'droite' ? u1 : u0, sens === 'haut' ? v1 : v0, 0),
        valeur: debout ? (sens === 'gauche' ? -90 : 90) : (sens === 'haut' ? -90 : 90) * envers, de: 0, a: 1,
      }], battants > 1 ? `${id}-${i + 1}` : id)
      c.quinc('Charnières invisibles', 2)
      c.quinc('Loquets push-lock', 1)
      if (sens === 'haut') c.quinc('Vérins à gaz', 2)
    }
  }

  // Dessus.
  /** Dessus dans le contreplaqué choisi pour tenir sans traverse. */
  function enPlateau(nom: string, x0: number, x1: number) {
    c.pieces.push({ id: nouvelId('p'), nom, genre: 'panneau', materiau: plateau!.id, taille: [x1 - x0, plateau!.epaisseur, P], pos: [x0, haut, 0], rot: [0, 0, 0], axe: 1, fil: plateau!.fil ? 'u' : 'libre', decoupes: [] })
  }
  if (dessus === 'panneau') marquer('dessus', 'dessus', () => {
    if (plateau) enPlateau('Dessus', 0, L); else enDeux('Dessus', 'structure', H - e, { x0: 0, x1: L, z0: 0, z1: P }, !c.tient(L, P))
  })
  if (dessus === 'couvercle') {
    const n = plateau || c.tient(L, P) ? 1 : 2
    for (let i = 0; i < n; i++) {
      const x0 = i ? Math.round(L / 2) + 1 : 0, x1 = n > 1 && !i ? Math.round(L / 2) - 1 : L, nom = n > 1 ? `Couvercle ${i + 1}` : 'Couvercle'
      const pieces = marquer('dessus', 'dessus', () => (plateau ? enPlateau(nom, x0, x1) : poser(nom, 'structure', { min: [x0, H - e, 0], max: [x1, H, P] }, 1)))
      c.ouverture(nom, 'couvercle', [{ pieces, type: 'tourner', axe: 0, pivot: [0, H, 0], valeur: -85, de: 0, a: 1 }], n > 1 ? `dessus-${i + 1}` : 'dessus')
      c.quinc('Charnières de couvercle', x1 - x0 > 900 ? 3 : 2)
    }
  }
  if (dessus === 'lattes' && !peigne) {
    // Les lattes vont dans le petit sens.
    const enZ = L >= P, long = enZ ? L : P, n = Math.max(2, Math.ceil((long - latte.largeur) / (latte.largeur + 55)) + 1)
    marquer('dessus', 'dessus', () => {
      for (let i = 0; i < n; i++) { const t = Math.round((i * (long - latte.largeur)) / (n - 1)); c.barre(`Latte ${i + 1}`, latte.id, enZ ? 2 : 0, enZ ? [t, haut, 0] : [0, haut, t], enZ ? P : L) }
    })
  }
  if (peigne) {
    const tout = { x0: 0, x1: L, z0: 0, z1: P }, { face } = peigne, W = large(tout, face), D = profond(tout, face), axe = axeDe(face, 2) as 0 | 2, travers = axeDe(face, 0) as 0 | 2
    const max = D - 150, sortie = Math.max(100, Math.min(peigne.sortie, max))
    if (peigne.sortie > max) c.limitees.push({ cle: 'peigne', valeur: max, raison: 'les lattes doivent garder 150 mm d’appui' })
    let n = Math.floor((W - latte.largeur) / (latte.largeur + 5)) + 1
    if (n % 2 === 0) n--
    const barre = (nom: string, mat: string, a: Axe, r: Rect, w0: number, w1: number, aPlat?: Axe) => { const q = boite(tout, face, r, w0, w1); c.barre(nom, mat, a, q.min, q.max[a] - q.min[a], aPlat) }
    const u = (i: number) => Math.round((i * (W - latte.largeur)) / (n - 1)), h = { v0: haut, v1: H }
    let mobiles: string[] = []
    marquer('dessus', 'dessus', () => {
      for (let i = 0; i < n; i += 2) barre(`Latte fixe ${i / 2 + 1}`, latte.id, axe, { u0: u(i), u1: u(i) + latte.largeur, ...h }, RETRAIT, D)
      mobiles = c.groupe(() => {
        for (let i = 1; i < n; i += 2) barre(`Latte mobile ${(i + 1) / 2}`, latte.id, axe, { u0: u(i), u1: u(i) + latte.largeur, ...h }, 0, D)
        barre('Traverse mobile', 'montant95', travers, { u0: 0, u1: W, v0: haut - H_TRAVERSE, v1: haut }, 0, TRAVERSE, axe)
        barre('Pied mobile gauche', 'tasseau45', 1, { u0: 0, u1: TRAVERSE, v0: 0, v1: haut - H_TRAVERSE }, 0, TRAVERSE)
        barre('Pied mobile droit', 'tasseau45', 1, { u0: W - TRAVERSE, u1: W, v0: 0, v1: haut - H_TRAVERSE }, 0, TRAVERSE)
      })
    })
    c.ouverture('Lit', 'lit', [glisser(mobiles, face, sortie)], 'lit')
    c.quinc('Équerres 60 mm', 2)
  }
}

/** De quel côté et de combien s'allonge le lit peigne d'un bloc, ou d'un meuble fait dans l'atelier. */
export function peigneDe(m: Meuble): { face: CoteBloc; sortie: number } | null {
  const o = m.ouvertures?.find((x) => x.genre === 'lit'), e = o?.etapes[0]
  if (!e || o.etapes.length !== 1 || e.type !== 'glisser' || e.axe === 1) return null
  return { face: e.axe === 2 ? (e.valeur > 0 ? 'avant' : 'arriere') : e.valeur > 0 ? 'droite' : 'gauche', sortie: Math.abs(e.valeur) }
}

/* Changer les façades */

const remplacer = (n: NoeudBloc, id: string, f: (z: ZoneBloc) => NoeudBloc): NoeudBloc =>
  estCoupe(n) ? { ...n, zones: n.zones.map((z) => remplacer(z, id, f)) } : n.id === id ? f(n) : n
const avecFace = (b: ReglagesBloc | undefined, face: CoteBloc, n: NoeudBloc): ReglagesBloc => ({ ...b, faces: { ...b?.faces, [face]: n } })

export const changerZone = (b: ReglagesBloc | undefined, face: CoteBloc, id: string, c: Partial<ZoneBloc>) => avecFace(b, face, remplacer(noeudDe(b, face), id, (z) => ({ ...z, ...c })))

const egales = (l: number[]) => Math.max(...l) - Math.min(...l) < 1e-6 * Math.max(...l)
/** Coupe une zone en deux parties pareilles. Des parties égales déjà coupées dans le même sens le restent. */
export function couperZone(b: ReglagesBloc | undefined, face: CoteBloc, id: string, sens: CoupeBloc['sens']): ReglagesBloc {
  const copie = (z: ZoneBloc): ZoneBloc => ({ ...z, id: nouvelId('z') })
  const couper = (n: NoeudBloc): NoeudBloc => {
    if (!estCoupe(n)) return n.id === id ? { sens, parts: [1, 1], zones: [n, copie(n)] } : n
    const i = n.sens === sens ? n.zones.findIndex((z) => !estCoupe(z) && z.id === id) : -1
    if (i < 0) return { ...n, zones: n.zones.map(couper) }
    const parts = egales(n.parts) ? [...n.parts, n.parts[0]] : n.parts.flatMap((p, k) => (k === i ? [p / 2, p / 2] : [p]))
    return { ...n, parts, zones: n.zones.flatMap((z, k) => (k === i ? [z, copie(z as ZoneBloc)] : [z])) }
  }
  return avecFace(b, face, couper(noeudDe(b, face)))
}

/** Retire une zone : ses voisines de la même coupe prennent sa place. */
export function retirerZone(b: ReglagesBloc | undefined, face: CoteBloc, id: string): ReglagesBloc {
  const retirer = (n: NoeudBloc): NoeudBloc => {
    if (!estCoupe(n)) return n
    const i = n.zones.findIndex((z) => !estCoupe(z) && z.id === id)
    if (i < 0) return { ...n, zones: n.zones.map(retirer) }
    const zones = n.zones.filter((_, k) => k !== i)
    return zones.length === 1 ? zones[0] : { ...n, zones, parts: n.parts.filter((_, k) => k !== i) }
  }
  return avecFace(b, face, retirer(noeudDe(b, face)))
}

/** Coupe la plus proche qui règle la largeur (colonnes) ou la hauteur (rangs) d'une zone ; null si rien ne la règle. */
function coupeDe(n: NoeudBloc, id: string, sens: CoupeBloc['sens']): { coupe: CoupeBloc; i: number } | null {
  if (!estCoupe(n)) return null
  const i = n.zones.findIndex((z) => feuilles(z).some((x) => x.id === id))
  if (i < 0) return null
  return coupeDe(n.zones[i], id, sens) ?? (n.sens === sens ? { coupe: n, i } : null)
}
export const reglable = (b: ReglagesBloc | undefined, face: CoteBloc, id: string, sens: CoupeBloc['sens']) => !!coupeDe(noeudDe(b, face), id, sens)

/** Donne à une zone la largeur ou la hauteur voulue ; les autres parties de la coupe se partagent le reste. `actuelle` est sa cote d'aujourd'hui. */
export function taillerZone(b: ReglagesBloc | undefined, face: CoteBloc, id: string, sens: CoupeBloc['sens'], actuelle: number, voulue: number): ReglagesBloc | null {
  const n = noeudDe(b, face), t = coupeDe(n, id, sens)
  if (!t) return null
  const s = t.coupe.parts.reduce((x, y) => x + y, 0), total = (actuelle * s) / t.coupe.parts[t.i], autres = t.coupe.parts.length - 1
  if (voulue < 30 || total - voulue < 30 * autres) return null
  const reste = s - t.coupe.parts[t.i]
  const parts = t.coupe.parts.map((p, k) => (k === t.i ? voulue : ((total - voulue) * p) / reste))
  const refaire = (x: NoeudBloc): NoeudBloc => (x === t.coupe ? { ...t.coupe, parts } : estCoupe(x) ? { ...x, zones: x.zones.map(refaire) } : x)
  return avecFace(b, face, refaire(n))
}
