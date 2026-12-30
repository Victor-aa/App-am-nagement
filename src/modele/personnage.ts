// Personnages à taille réelle : squelette, postures, et vérification qu'ils tiennent dans le van aménagé.
// Repère d'un personnage : x vers sa gauche, y vers le haut, z devant lui ; allongé, il a la tête vers -z.
import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three'
import { OBB } from 'three/addons/math/OBB.js'
import { instancesReelles } from './adaptation'
import { boitesPassages, largeurA, matriceInstance, matricePiece } from './controles'
import { dehors } from './exterieur'
import donnees from './corps.json'
import { montees, mouvements } from './ouvertures'
import type { Corps, Gabarit, Instance, Ouverture, Personnage, Posture, Projet, V3, Vehicule } from './types'

export const POSTURES: { v: Posture; t: string }[] = [{ v: 'debout', t: 'Debout' }, { v: 'assis', t: 'Assis' }, { v: 'allonge', t: 'Allongé' }]
export const TAILLE_MIN = 1400, TAILLE_MAX = 2150
export const tailleDeDepart = (c: Corps) => (c === 'homme' ? 1760 : 1640)

interface Os { nom: string; parent: number; pos: Vector3; bout: Vector3 }
interface Donnees { /** Du talon nu au sommet du crâne, en mm. */ stature: number; /** Épaisseur de la semelle. */ semelle: number; os: Os[]; n: Record<string, number>; points: { p: Vector3; os: number; /** Visible pieds nus (p) ou chaussé (c) seulement. */ quand?: string }[] }

const lire = (d: (typeof donnees)['homme']): Donnees => ({
  stature: d.stature, semelle: d.semelle,
  os: d.os.map((o) => ({ nom: o.nom, parent: o.parent, pos: new Vector3(...(o.pos as V3)), bout: new Vector3(...(o.bout as V3)) })),
  n: Object.fromEntries(d.os.map((o, i) => [o.nom, i])),
  points: (d.points as (number | string)[][]).map(([x, y, z, os, quand]) => ({ p: new Vector3(x as number, y as number, z as number), os: os as number, quand: quand as string | undefined })),
})
const CORPS: Record<Corps, Donnees> = { homme: lire(donnees.homme), femme: lire(donnees.femme as unknown as (typeof donnees)['homme']) }

/** Rotation et place de chaque os. Un point du corps au repos va en : tourne · (point - repos) × échelle (et étirement en hauteur) + place. */
export interface Pose { corps: Corps; echelle: number; /** Étirement de chaque os en hauteur, au repos. */ etire: number[]; pieds: 'p' | 'c'; tourne: Quaternion[]; place: Vector3[] }

export const reposDe = (c: Corps) => CORPS[c].os.map((o) => o.pos)
export const numeroOs = (c: Corps, nom: string): number | undefined => CORPS[c].n[nom]
export const poserPoint = (p: Pose, os: number, v: Vector3) => v.sub(CORPS[p.corps].os[os].pos).multiply(new Vector3(p.echelle, p.echelle * p.etire[os], p.echelle)).applyQuaternion(p.tourne[os]).add(p.place[os])

const X = new Vector3(1, 0, 0), RAD = Math.PI / 180
const bascule = (deg: number) => new Quaternion().setFromAxisAngle(X, deg * RAD)
const vers = (a: Vector3, b: Vector3) => new Quaternion().setFromUnitVectors(a.clone().normalize(), b.clone().normalize())
const SUIVANT: Record<string, string> = { thigh: 'calf', calf: 'foot', foot: 'ball', upperarm: 'lowerarm', lowerarm: 'hand' }
const DOIGT = /^(index|middle|ring|pinky|thumb)_0(\d)/

/** Coude ou genou : deux os articulés entre `a` et `b`, le pli du côté de `pole`. */
function articuler(a: Vector3, b: Vector3, l1: number, l2: number, pole: Vector3): Vector3 {
  const d = b.clone().sub(a), l = Math.min(d.length(), (l1 + l2) * 0.995)
  d.normalize()
  const k = (l1 * l1 - l2 * l2 + l * l) / (2 * l), h = Math.sqrt(Math.max(0, l1 * l1 - k * k))
  const travers = pole.clone().addScaledVector(d, -pole.dot(d)).normalize()
  return a.clone().addScaledVector(d, k).addScaledVector(travers, h)
}

/* Buste et jambes : la taille ne change pas, ce que gagne le dos, les jambes le perdent. */

interface Proportions { dos: number; jambes: number }
const MOYENNES: Proportions = { dos: 1, jambes: 1 }
const etirement = (nom: string, q: Proportions) => (/^(spine|neck)/.test(nom) ? q.dos : /^(thigh|calf)/.test(nom) ? q.jambes : 1)
/** Pour se mesurer : les pieds bien à plat. */
const siege = (taille: number) => 0.2 * taille
const sommet = (P: Pose) => Math.max(...pointsDe(P).map((v) => v.y))
const moyens = new Map<Corps, number>()

/** Hauteur assise d'une personne moyenne de cette taille, de l'assise au sommet du crâne, en mm. */
export function busteMoyen(corps: Corps, taille: number): number {
  let k = moyens.get(corps)
  if (!k) moyens.set(corps, (k = sommet(mettre(corps, TAILLE_MAX, 'assis', siege(TAILLE_MAX), MOYENNES)) / TAILLE_MAX))
  return k * taille
}
/** Au-delà, une des deux mesures est presque sûrement fausse. */
export const bornesBuste = (taille: number): [number, number] => [Math.ceil(taille * 0.047) * 10, Math.floor(taille * 0.057) * 10]

const calculees = new Map<string, Proportions>()
function proportions({ corps, taille, buste }: Gabarit): Proportions {
  if (!buste) return MOYENNES
  const cle = [corps, taille, buste].join()
  let q = calculees.get(cle)
  if (q) return q
  const { os, n, stature } = CORPS[corps], e = taille / stature
  const dos = os[n.head].pos.y - os[n.spine_01].pos.y, jambes = os[n.thigh_l].pos.y - os[n.foot_l].pos.y
  q = MOYENNES
  // La hauteur assise suit le dos presque en proportion : quelques corrections suffisent.
  for (let k = 0; k < 4; k++) {
    const d: number = q.dos + (buste - sommet(mettre(corps, taille, 'assis', siege(taille), q))) / (dos * e)
    q = { dos: d, jambes: 1 - ((d - 1) * dos) / jambes }
  }
  if (calculees.size > 200) calculees.clear()
  calculees.set(cle, q)
  return q
}

/** Met une personne en posture. `assise` est la hauteur du siège au-dessus de l'endroit où se posent les pieds. */
export const poser = (g: Gabarit, posture: Posture, assise = 450): Pose => mettre(g.corps, g.taille, posture, assise, proportions(g))

function mettre(corps: Corps, taille: number, posture: Posture, assise: number, prop: Proportions): Pose {
  const D = CORPS[corps], e = taille / D.stature, n = D.n
  const P: Pose = { corps, echelle: e, etire: D.os.map((o) => etirement(o.nom, prop)), pieds: posture === 'allonge' ? 'p' : 'c', tourne: [], place: [] }
  const ecart = (a: string, b: string) => { const v = D.os[n[b]].pos.clone().sub(D.os[n[a]].pos); v.y *= P.etire[n[a]]; return v }
  const longueur = (a: string, b: string) => ecart(a, b).length() * e
  const cuisse = longueur('thigh_l', 'calf_l'), jambe = longueur('calf_l', 'foot_l')
  const cheville = (D.os[n.foot_l].pos.y + D.semelle) * e
  const assis = posture === 'assis'
  let hanche = 95 * e

  const calculer = () => {
    const buts: Record<string, Vector3> = {}
    const droits: Record<string, number> = assis
      ? { pelvis: -12, spine_01: -7, spine_02: -3, spine_03: -1, neck_01: 2, head: 2 }
      : posture === 'debout' ? { neck_01: 2 } : { neck_01: 6, head: 4 }
    if (assis) {
      // Tibia vertical si le siège est à bonne hauteur ; plus bas, les pieds avancent ; trop haut, ils pendent.
      const monte = Math.sin(24 * RAD) * cuisse, descend = -Math.sin(14 * RAD) * cuisse
      let dy = cheville - assise + jambe - hanche, penche = 0
      if (dy > monte) { dy = monte; penche = Math.acos(Math.max(0.2, Math.min(1, (hanche + monte + assise - cheville) / jambe))) }
      dy = Math.max(dy, descend)
      const avant = Math.sqrt(cuisse * cuisse - dy * dy)
      for (const [c, s] of [['l', 1], ['r', -1]] as const) {
        buts[`thigh_${c}`] = new Vector3(s * 0.13 * cuisse, dy, avant)
        buts[`calf_${c}`] = new Vector3(s * 0.02, -Math.cos(penche), Math.sin(penche) + 0.03)
      }
    }
    for (const [c, s] of [['l', 1], ['r', -1]] as const) {
      if (posture === 'debout') {
        buts[`thigh_${c}`] = new Vector3(s * 0.055, -1, -0.05); buts[`calf_${c}`] = new Vector3(s * 0.05, -1, 0)
        buts[`upperarm_${c}`] = new Vector3(s * 0.13, -1, -0.03); buts[`lowerarm_${c}`] = new Vector3(s * 0.03, -1, 0.2) }
      if (posture === 'allonge') {
        buts[`upperarm_${c}`] = new Vector3(s * 0.2, -1, -0.02); buts[`lowerarm_${c}`] = new Vector3(s * 0.05, -1, 0.1)
        buts[`thigh_${c}`] = new Vector3(s * 0.07, -1, 0.02); buts[`calf_${c}`] = new Vector3(s * 0.06, -1, 0)
        buts[`foot_${c}`] = new Vector3(s * 0.22, -0.62, 0.75)
      }
    }
    D.os.forEach((o, i) => {
      const parent = o.parent < 0 ? new Quaternion() : P.tourne[o.parent]
      P.place[i] = o.parent < 0 ? new Vector3() : poserPoint(P, o.parent, o.pos.clone())
      const [base, c] = [o.nom.replace(/_[lr]$/, ''), o.nom.slice(-1)]
      let q = parent.clone()
      if (o.nom in droits) q = bascule(droits[o.nom])
      if (assis && base === 'upperarm') {
        // La main se pose sur la cuisse, près du genou.
        const s = c === 'l' ? 1 : -1, h = P.place[n.pelvis].clone().add(D.os[n[`thigh_${c}`]].pos.clone().sub(D.os[n.pelvis].pos).multiplyScalar(e))
        const main = h.addScaledVector(buts[`thigh_${c}`], 0.66).add(new Vector3(s * 5, 112 * e, 0))
        const coude = articuler(P.place[i], main, longueur(`upperarm_${c}`, `lowerarm_${c}`), longueur(`lowerarm_${c}`, `hand_${c}`), new Vector3(s * 0.45, -0.4, -1))
        buts[o.nom] = coude.clone().sub(P.place[i])
        buts[`lowerarm_${c}`] = main.sub(coude)
      }
      // Bras baissés, les épaules descendent un peu.
      if (base === 'clavicle') q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), (c === 'l' ? -7 : 7) * RAD))
      const but = buts[o.nom]
      if (but) {
        const repos = ecart(o.nom, `${SUIVANT[base]}_${c}`)
        // Les bras gardent la torsion de l'épaule ; les jambes repartent de la position debout.
        q = /arm/.test(base) ? vers(repos.applyQuaternion(parent), but).multiply(parent) : vers(repos, but)
      } else if (base === 'foot') q = new Quaternion()
      if (base === 'hand') {
        const axe = D.os[n[`middle_01_${c}`]].pos.clone().sub(o.pos).normalize()
        const torsion = assis ? 20 : -35
        q.multiply(new Quaternion().setFromAxisAngle(axe, (c === 'l' ? 1 : -1) * torsion * RAD))
      }
      const doigt = DOIGT.exec(base)
      if (doigt) {
        const a = D.os[n[`index_01_${c}`]].pos, b = D.os[n[`pinky_01_${c}`]].pos
        const angle = doigt[1] === 'thumb' ? 4 : assis ? 12 : 18
        q.multiply(new Quaternion().setFromAxisAngle(a.clone().sub(b).normalize(), (c === 'l' ? 1 : -1) * angle * RAD))
        // Doigts resserrés vers le majeur : la main n'est pas en éventail.
        if (doigt[2] === '1') {
          const sens = (nom: string) => D.os[n[`${nom}_02_${c}`]].pos.clone().sub(D.os[n[`${nom}_01_${c}`]].pos).normalize()
          q.multiply(new Quaternion().slerp(vers(sens(doigt[1]), sens('middle')), doigt[1] === 'thumb' ? 0.35 : 0.85))
        }
      }
      P.tourne[i] = q
    })
  }
  calculer()
  const decaler = (d: Vector3) => P.place.forEach((p) => p.add(d))
  if (assis) {
    // Le siège touche le bassin et le haut des cuisses ; leur hauteur dépend de l'angle des cuisses, donc deux passages.
    const fesses = () => Math.min(...D.points.filter((x) => x.os === n.pelvis || (/^thigh/.test(D.os[x.os].nom) && x.p.distanceTo(D.os[x.os].pos) < 190)).map((x) => poserPoint(P, x.os, x.p.clone()).y))
    for (let k = 0; k < 2; k++) { hanche = P.place[n.thigh_l].y - fesses(); calculer() }
    decaler(new Vector3(0, -fesses(), -P.place[n.thigh_l].z))
  } else {
    if (posture === 'allonge') {
      const q = bascule(-90)
      P.place.forEach((p) => p.applyQuaternion(q))
      P.tourne.forEach((r) => r.premultiply(q))
    }
    const l = pointsDe(P), zs = l.map((v) => v.z)
    decaler(new Vector3(0, -Math.min(...l.map((v) => v.y)), posture === 'allonge' ? -(Math.min(...zs) + Math.max(...zs)) / 2 : 0))
  }
  return P
}

/** Points extrêmes du corps, dans le repère du personnage. */
export const pointsDe = (P: Pose): Vector3[] => CORPS[P.corps].points.filter((x) => !x.quand || x.quand === P.pieds).map((x) => poserPoint(P, x.os, x.p.clone()))

/* Ce qui entoure le personnage */

interface Obstacle {
  nom: string
  instance?: string
  /** Coussin ou matelas : on s'y assoit et on s'y couche en premier. */
  mou: boolean
  obb: OBB
  inverse: Matrix4
  demi: Vector3
  min: Vector3
  max: Vector3
}
export interface Decor { v: Vehicule; obstacles: Obstacle[]; lits: string[] }

const MOU = /coussin|matelas/i

function obstacle(nom: string, m: Matrix4, taille: V3, instance?: string, mou = false): Obstacle {
  const demi = new Vector3(...taille).multiplyScalar(0.5), obb = new OBB(new Vector3().setFromMatrixPosition(m), demi, new Matrix3().setFromMatrix4(m))
  const e = m.elements, port = [0, 1, 2].map((k) => Math.abs(e[k]) * demi.x + Math.abs(e[k + 4]) * demi.y + Math.abs(e[k + 8]) * demi.z)
  const c = obb.center, d = new Vector3(...(port as V3))
  return { nom, instance, mou, obb, inverse: m.clone().invert(), demi, min: c.clone().sub(d), max: c.clone().add(d) }
}

/** État à donner à une ouverture quand les lits passent à `lits` ; null si elle ne change pas. Pour s'allonger, les planches reviennent dans le lit. */
export const etatPourLits = (o: Ouverture, lits: 0 | 1): 0 | 1 | null => (o.genre === 'lit' ? lits : o.genre === 'table' && lits ? 0 : null)

/** Meubles tels qu'ils sont ouverts, et passages de roue. `lits` force l'état des lits : 1 dépliés, 0 repliés. */
export function decorDe(p: Projet, lits?: 0 | 1): Decor {
  const obstacles: Obstacle[] = [], bouges: string[] = []
  for (const i of montees(instancesReelles(p)) as Instance[]) {
    if (dehors(i.meuble)) continue
    const mi = matriceInstance(i), etat: Record<string, number> = { ...i.ouvert }
    if (lits !== undefined) for (const o of i.meuble.ouvertures ?? []) {
      const voulu = etatPourLits(o, lits)
      if (voulu !== null && (etat[o.id] ?? 0) !== voulu) { etat[o.id] = voulu; bouges.push(i.id) }
    }
    const mv = mouvements(i.meuble, etat)
    for (const q of i.meuble.pieces) {
      const d = mv.get(q.id), m = d ? mi.clone().multiply(d) : mi.clone()
      obstacles.push(obstacle(i.meuble.nom, m.multiply(matricePiece(q)), q.taille, i.id, q.genre === 'equipement' && MOU.test(q.nom)))
    }
  }
  for (const b of boitesPassages(p.vehicule)) obstacles.push(obstacle('le passage de roue', new Matrix4().makeTranslation(...b.centre), b.taille))
  return { v: p.vehicule, obstacles, lits: [...new Set(bouges)] }
}

/** Bas et haut d'un obstacle à la verticale d'un point, ou null s'il n'y est pas. */
function tranche(o: Obstacle, x: number, z: number): [number, number] | null {
  if (x < o.min.x || x > o.max.x || z < o.min.z || z > o.max.z) return null
  const a = new Vector3(x, 0, z).applyMatrix4(o.inverse), d = new Vector3().setFromMatrixColumn(o.inverse, 1)
  let bas = -1e9, haut = 1e9
  for (const k of [0, 1, 2]) {
    const p = a.getComponent(k), v = d.getComponent(k), h = o.demi.getComponent(k)
    if (Math.abs(v) < 1e-6) { if (Math.abs(p) > h) return null; continue }
    const [t0, t1] = [(-h - p) / v, (h - p) / v]
    bas = Math.max(bas, Math.min(t0, t1)); haut = Math.min(haut, Math.max(t0, t1))
  }
  return haut > bas ? [bas, haut] : null
}

/** Dessus le plus haut sous `plafond`, à la verticale d'un point ; 0 pour le plancher. */
export function appui(d: Decor, x: number, z: number, plafond = Infinity): number {
  let y = 0
  for (const o of d.obstacles) { const t = tranche(o, x, z); if (t && t[1] <= plafond && t[1] > y) y = t[1] }
  return y
}

const tourner = (rotY: number) => { const a = rotY * RAD, c = Math.cos(a), s = Math.sin(a); return (v: Vector3) => new Vector3(v.x * c + v.z * s, v.y, v.z * c - v.x * s) }

/** Hauteur du siège au-dessus de l'endroit où se posent les pieds. */
export function hauteurAssise(p: Pick<Personnage, 'pos' | 'rotY'> & Gabarit, d: Decor): number {
  const pied = tourner(p.rotY)(new Vector3(0, 0, 0.29 * p.taille * proportions(p).jambes))
  return Math.round(p.pos[1] - appui(d, p.pos[0] + pied.x, p.pos[2] + pied.z, p.pos[1] + 5))
}

/* Vérification */

export interface Verdict {
  ok: boolean
  /** Place restante, en mm : au-dessus de la tête, ou en longueur pour un couchage. Négatif : ce qui manque. */
  marge: number
  /** Ce qui empêche de tenir, en clair. */
  genes: string[]
  /** Points extrêmes du corps, à leur place dans le van. */
  points: Vector3[]
}

interface Silhouette { points: Vector3[]; tete: Vector3[]; boites: { m: Matrix4; demi: Vector3; rayon: number }[] }
const memoire = new Map<string, Silhouette>()

/** Corps en posture, prêt à être comparé au décor : ses points extrêmes et une boîte par membre. */
function silhouette(g: Gabarit, posture: Posture, assise: number): Silhouette {
  const { corps } = g, cle = [corps, g.taille, g.buste, posture, posture === 'assis' ? assise : 0].join()
  let s = memoire.get(cle)
  if (s) return s
  const P = poser(g, posture, assise), D = CORPS[corps]
  const garde = D.points.filter((x) => !x.quand || x.quand === P.pieds)
  const points = garde.map((x) => poserPoint(P, x.os, x.p.clone()))
  const groupe = (nom: string) => nom.replace(DOIGT, 'hand').replace(/_?0\d(?=_|$)/, '').replace('ball', 'foot').replace(/^clavicle_[lr]/, 'spine')
  const par = new Map<string, { os: number; pts: Vector3[] }>()
  garde.forEach((x) => { const nom = groupe(D.os[x.os].nom), g = par.get(nom) ?? { os: x.os, pts: [] }; g.pts.push(x.p); par.set(nom, g) })
  // Les bras se rangent : assis, ils ne comptent pas face aux meubles.
  const boites = [...par].filter(([nom]) => !(posture === 'assis' ? /^hand|arm/ : /^hand|lowerarm/).test(nom)).map(([nom, { os, pts }]) => {
    // La boîte suit l'os ; elle est rentrée de 25 mm : un vêtement ou un coussin se tasse.
    const axe = SUIVANT[nom.slice(0, -2)], o = D.os[os]
    const q = axe && /thigh|calf|arm/.test(nom) ? vers(new Vector3(0, -1, 0), D.os[D.n[axe + nom.slice(-2)]].pos.clone().sub(o.pos)) : new Quaternion()
    const min = new Vector3(1e9, 1e9, 1e9), max = min.clone().negate(), inv = q.clone().invert()
    // Le haut de la cuisse se confond avec les fesses, qui s'enfoncent dans le siège.
    const loin = /thigh/.test(nom) ? 170 : 0
    for (const p of pts) { const l = p.clone().sub(o.pos).applyQuaternion(inv); if (-l.y >= loin || !loin) { min.min(l); max.max(l) } }
    const c = min.clone().add(max).multiplyScalar(0.5).applyQuaternion(q).add(o.pos)
    const demi = max.sub(min).multiply(new Vector3(1, P.etire[os], 1)).multiplyScalar(P.echelle / 2).subScalar(25).max(new Vector3(8, 8, 8))
    return { m: new Matrix4().makeRotationFromQuaternion(P.tourne[os].clone().multiply(q)).setPosition(poserPoint(P, os, c)), demi, rayon: demi.length() }
  })
  s = { points, tete: points.filter((_, i) => D.os[garde[i].os].nom === 'head'), boites }
  if (memoire.size > 60) memoire.clear()
  memoire.set(cle, s)
  return s
}

const mm = (x: number) => `${Math.ceil(x).toLocaleString('fr-FR')} mm`

/** Longueur de couchage libre, d'un bout à l'autre, dans l'axe du corps : [côté tête, côté pieds] depuis son milieu. */
function couchage(p: Personnage, d: Decor): [number, number] {
  const c = d.v.chargement, y = p.pos[1], dir = tourner(p.rotY)(new Vector3(0, 0, 1)), cote = tourner(p.rotY)(new Vector3(1, 0, 0))
  const libre = (t: number) => [-180, 0, 180].every((e) => {
    const x = p.pos[0] + dir.x * t + cote.x * e, z = p.pos[2] + dir.z * t + cote.z * e
    if (Math.abs(z) > c.longueur / 2 || Math.abs(x) > largeurA(d.v, y + 120) / 2) return false
    // Deux matelas voisins peuvent laisser une petite marche ; au-dessus, il faut la place de la tête et des pieds.
    return Math.abs(appui(d, x, z, y + 25) - y) <= 25 && !d.obstacles.some((o) => { const s = tranche(o, x, z); return s && s[0] < y + 200 && s[1] > y + 30 })
  })
  const jusqu = (sens: 1 | -1) => {
    let t = 0, trou = 0
    for (; t < 2600; t += 10) if (libre(sens * t)) trou = 0; else if ((trou += 10) > 40) break
    if (t >= 2600) return t
    // Le bord au millimètre près.
    let [a, b] = [Math.max(0, t - trou), t - trou + 10]
    while (b - a > 1) { const m = (a + b) / 2; if (libre(sens * m)) a = m; else b = m }
    return a
  }
  return [jusqu(-1), jusqu(1)]
}

export function verifier(p: Personnage, d: Decor): Verdict {
  const s = silhouette(p, p.posture, p.posture === 'assis' ? hauteurAssise(p, d) : 0), c = d.v.chargement
  const tour = tourner(p.rotY), pos = new Vector3(...p.pos), ici = (v: Vector3) => tour(v).add(pos)
  const points = s.points.map(ici), genes: string[] = []
  let haut = 0, large = 0, arriere = 0, avant = 0
  for (const q of points) {
    haut = Math.max(haut, q.y - c.hauteur)
    if (q.y < c.hauteur) large = Math.max(large, Math.abs(q.x) - largeurA(d.v, q.y) / 2)
    arriere = Math.max(arriere, -q.z - c.longueur / 2); avant = Math.max(avant, q.z - c.longueur / 2)
  }
  // Un vêtement ou un cheveu contre la paroi ne gêne pas.
  if (large > 10) genes.push(`dépasse de ${mm(large)} dans la paroi`)
  if (arriere > 10) genes.push(`dépasse de ${mm(arriere)} derrière la zone de chargement`)
  if (avant > 10) genes.push(`dépasse de ${mm(avant)} vers la cabine`)
  // Hauteur libre au-dessus de la tête : plafond, ou meuble accroché plus bas.
  let marge = c.hauteur - Math.max(...points.map((q) => q.y)), dessus = ''
  const crane = s.tete.map(ici), sommet = Math.max(...crane.map((q) => q.y))
  if (p.posture !== 'allonge') for (const o of d.obstacles) for (const q of crane) {
    const t = tranche(o, q.x, q.z)
    if (t && t[1] > q.y && t[0] > sommet - 180 && t[0] - q.y < marge) { marge = t[0] - q.y; dessus = o.nom }
  }
  const touches = new Set<string>(), rot = new Matrix4().makeRotationY(p.rotY * RAD).setPosition(pos)
  for (const b of s.boites) {
    const m = rot.clone().multiply(b.m), centre = new Vector3().setFromMatrixPosition(m)
    let obb: OBB | null = null
    for (const o of d.obstacles) {
      // Déjà trop grand pour le plafond : ce qui y est accroché n'apprend rien de plus.
      if (haut > 0 && o.min.y > c.hauteur * 0.6) continue
      if (touches.has(o.nom) || centre.x - b.rayon > o.max.x || centre.x + b.rayon < o.min.x || centre.y - b.rayon > o.max.y || centre.y + b.rayon < o.min.y || centre.z - b.rayon > o.max.z || centre.z + b.rayon < o.min.z) continue
      obb ??= new OBB(centre, b.demi, new Matrix3().setFromMatrix4(m))
      if (obb.intersectsOBB(o.obb)) touches.add(o.nom)
    }
  }
  if (haut > 0) genes.unshift(p.posture === 'allonge' ? `il manque ${mm(haut)} sous le plafond` : `il manque ${mm(haut)} au-dessus de la tête`)
  else if (dessus && marge < 0) { genes.unshift(`se cogne la tête à « ${dessus} »`); touches.delete(dessus) }
  for (const n of touches) genes.push(n.startsWith('le ') ? `touche ${n}` : `touche « ${n} »`)
  if (p.posture === 'allonge') {
    const longueurs = s.points.map((q) => q.z), [t, f] = couchage(p, d), tete = -Math.min(...longueurs), pieds = Math.max(...longueurs)
    marge = Math.round(t + f - tete - pieds)
    if (t < tete - 10 && !arriere && !avant) genes.push(`la tête dépasse du couchage de ${mm(tete - t)}`)
    // Les talons peuvent être tout au bord du matelas.
    if (f < pieds - 10 && !arriere && !avant) genes.push(`les pieds dépassent du couchage de ${mm(pieds - f)}`)
  }
  return { ok: !genes.length, marge: Math.floor(marge), genes, points }
}

/* Où se mettre */

export interface Place { pos: V3; rotY: number; verdict: Verdict; /** Meuble utilisé ; vide pour le plancher. */ sur: string; /** Lits à déplier (1) ou replier (0) avant. */ lits?: { ids: string[]; etat: 0 | 1 }; /** On n'y tient pas, mais au sol oui. */ sol?: Place }

const arrondi = (x: number) => Math.round(x * 10) / 10

/** Meilleure place d'une liste : celle où tout va bien avec le plus d'aise ; sinon celle qui en est le plus près. `premiere` s'arrête à la première qui convient. */
function choisir(p: Gabarit, posture: Posture, d: Decor, essais: { pos: V3; rotY: number; sur: string; malus: number }[], premiere = false): Place | null {
  let mieux: Place | null = null, note = -Infinity
  for (const e of essais.sort((a, b) => a.malus - b.malus)) {
    const verdict = verifier({ id: '', nom: '', corps: p.corps, taille: p.taille, buste: p.buste, posture, pos: e.pos, rotY: e.rotY }, d)
    const n = (verdict.ok ? 1e6 : -400 * verdict.genes.length) + Math.min(verdict.marge, 300) - e.malus
    if (n > note) { note = n; mieux = { pos: e.pos.map(arrondi) as V3, rotY: e.rotY, verdict, sur: e.sur } }
    if (premiere && verdict.ok) break
  }
  return mieux
}

const suite = (de: number, a: number, pas: number) => { const n = Math.max(0, Math.floor((a - de) / pas)), r = (a - de - n * pas) / 2; return a < de ? [(de + a) / 2] : Array.from({ length: n + 1 }, (_, i) => de + r + i * pas) }

function auSol(p: Gabarit, posture: Posture, d: Decor): Place | null {
  const c = d.v.chargement, demi = largeurA(d.v, 0) / 2, l = []
  const { points } = silhouette(p, posture, 0)
  // Trop grand pour le plafond ou la longueur : inutile de chercher partout.
  const vain = Math.max(...points.map((q) => q.y)) > c.hauteur, pas = vain ? 2.5 : 1
  const [ex, ez] = posture === 'allonge' ? [250, 250] : [260, 200]
  for (const z of suite(-c.longueur / 2 + ez, c.longueur / 2 - ez, 150 * pas)) for (const x of suite(-demi + ex, demi - ex, 100 * pas)) {
    if (appui(d, x, z, 900) > 40) continue
    for (const rotY of vain ? [180, 90] : [180, 0, 90, 270]) l.push({ pos: [x, 0, z] as V3, rotY, sur: '', malus: Math.abs(x) * 0.05 + Math.abs(z) * 0.02 + (rotY === 180 ? 0 : 5) })
  }
  return choisir(p, posture, d, l, true)
}

function surAssise(p: Gabarit, d: Decor): Place | null {
  const cuisse = 0.235 * p.taille * proportions(p).jambes, l = []
  const dos = 5 - Math.min(...silhouette(p, 'assis', 440).points.map((q) => q.z))
  for (const o of d.obstacles) {
    const y = o.max.y
    if (!o.mou || y < 200 || y > 900 || o.max.x - o.min.x < 250 || o.max.z - o.min.z < 250) continue
    // Un dossier est plus haut que profond : on ne s'assoit pas dessus.
    if (y - o.min.y > 250) continue
    for (const rotY of [0, 90, 180, 270]) {
      const enX = rotY % 180 === 90, sens = rotY === 0 || rotY === 90 ? 1 : -1
      const [a0, a1, b0, b1] = enX ? [o.min.x, o.max.x, o.min.z, o.max.z] : [o.min.z, o.max.z, o.min.x, o.max.x]
      const bord = sens > 0 ? a1 : a0, fond = sens > 0 ? a0 : a1
      // Le pli du genou au bord du siège, ou le dos au fond s'il est peu profond.
      const parBord = bord - sens * cuisse * 0.78, parFond = fond + sens * dos
      const a = sens > 0 ? Math.max(parBord, parFond) : Math.min(parBord, parFond)
      for (const plus of [0, 40]) for (const b of suite(b0 + 230, b1 - 230, 150)) {
        const k = a + sens * plus
        l.push({ pos: (enX ? [k, y, b] : [b, y, k]) as V3, rotY, sur: o.nom, malus: plus + Math.abs(b - (b0 + b1) / 2) * 0.05 })
      }
    }
  }
  return choisir(p, 'assis', d, l)
}

function surLit(p: Gabarit, d: Decor): Place | null {
  const l = [], groupes = new Map<string, Obstacle[]>()
  for (const o of d.obstacles) if (o.mou && o.max.y - o.min.y < 260) { const k = `${o.instance} ${Math.round(o.max.y / 20)}`; groupes.set(k, [...(groupes.get(k) ?? []), o]) }
  for (const g of groupes.values()) {
    const [x0, z0, x1, z1] = [Math.min(...g.map((o) => o.min.x)), Math.min(...g.map((o) => o.min.z)), Math.max(...g.map((o) => o.max.x)), Math.max(...g.map((o) => o.max.z))]
    const y = Math.max(...g.map((o) => o.max.y)), long = 0.5 * p.taille + 40
    if (Math.max(x1 - x0, z1 - z0) < 900 || Math.min(x1 - x0, z1 - z0) < 350) continue
    const droit = z1 - z0 >= x1 - x0 ? [180, 0] : [90, 270]
    const travers = Math.min(x1 - x0, z1 - z0) > 1200 ? (droit[0] === 180 ? [90, 270] : [180, 0]) : []
    for (const rotY of [...droit, ...travers]) {
      const enX = rotY % 180 === 90, [ex, ez] = enX ? [long, 300] : [300, long]
      for (const x of suite(x0 + ex, x1 - ex, 150)) for (const z of suite(z0 + ez, z1 - ez, 150)) l.push({ pos: [x, y, z] as V3, rotY, sur: g[0].nom, malus: rotY === droit[0] ? 0 : rotY === droit[1] ? 5 : 40 })
    }
    // En diagonale, quand le lit est trop court.
    const biais = (Math.atan2(Math.min(x1 - x0, z1 - z0) - 520, Math.max(x1 - x0, z1 - z0)) * 180) / Math.PI
    if (biais > 5) for (const s of [1, -1]) for (const k of [1, 0.7]) l.push({ pos: [(x0 + x1) / 2, y, (z0 + z1) / 2] as V3, rotY: Math.round((droit[0] + s * k * biais + 360) % 360), sur: g[0].nom, malus: 150 })
  }
  return choisir(p, 'allonge', d, l)
}

/** Où se mettre dans ce van pour être debout, assis ou allongé, et si l'on y tient. */
export function placer(p: Gabarit, posture: Posture, projet: Projet): Place {
  const c = projet.vehicule.chargement, tel = decorDe(projet), rate: Place[] = []
  const secours = (d: Decor) => { const r = auSol(p, posture, d); if (r) return r; const pos: V3 = [0, posture === 'debout' ? 0 : appui(d, 0, 0, c.hauteur - 400), 0]; return { pos, rotY: 180, sur: '', verdict: verifier({ id: '', nom: '', ...p, posture, pos, rotY: 180 }, d) } }
  // Pour dormir, les lits dépliés ; pour le reste, les meubles tels qu'ils sont, puis les lits repliés.
  const etat = posture === 'allonge' ? 1 : 0, autre = decorDe(projet, etat)
  const parTerre = () => {
    const r = secours(tel)
    if (r.verdict.ok || etat || !autre.lits.length) return r
    const s = secours(autre)
    return s.verdict.ok || s.verdict.genes.length < r.verdict.genes.length ? { ...s, lits: { ids: autre.lits, etat: 0 as const } } : r
  }
  if (posture === 'debout') return parTerre()
  for (const d of !autre.lits.length ? [tel] : etat ? [autre, tel] : [tel, autre]) {
    const r = posture === 'allonge' ? surLit(p, d) : surAssise(p, d)
    if (!r) continue
    if (d === autre) r.lits = { ids: d.lits, etat }
    if (r.verdict.ok) return r
    rate.push(r)
  }
  const sol = parTerre()
  if (!rate.length) return sol
  // Rien ne va : on montre le couchage ou le siège le plus proche de convenir.
  const [r] = rate.sort((a, b) => a.verdict.genes.length - b.verdict.genes.length || b.verdict.marge - a.verdict.marge)
  return sol.verdict.ok ? { ...r, sol } : r
}

/** Réponse courte à « est-ce que je tiens ? ». */
export function reponse(posture: Posture, v: Verdict, sur = ''): string {
  const ou = sur ? `sur « ${sur} »` : posture === 'debout' ? '' : 'au sol'
  const phrase = (x: string) => x && x[0].toUpperCase() + x.slice(1)
  if (!v.ok) return phrase([ou, ...v.genes].filter(Boolean).join(', '))
  const reste = Math.max(0, Math.floor(v.marge / 5) * 5).toLocaleString('fr-FR')
  return phrase([ou, posture === 'allonge' ? `${reste} mm de reste en longueur` : `${reste} mm au-dessus de la tête`].filter(Boolean).join(', '))
}

/** Le personnage là où il repose vraiment : si le lit se replie ou si le meuble s'en va, il descend. */
export function reposer(p: Personnage, d: Decor): Personnage {
  const y = hauteurPose(p, d, p.pos[0], p.pos[2], p.pos[1] + 25)
  return y === p.pos[1] ? p : { ...p, pos: [p.pos[0], arrondi(y), p.pos[2]] }
}

/** Hauteur à laquelle se pose un personnage déplacé à cet endroit. */
export function hauteurPose(p: Personnage, d: Decor, x: number, z: number, max = Infinity): number {
  if (p.posture === 'debout') return appui(d, x, z, Math.min(260, max))
  const t = tourner(p.rotY), l = p.posture === 'allonge' ? [-0.3, 0, 0.25].map((k) => t(new Vector3(0, 0, k * p.taille))) : [new Vector3()]
  const plafond = Math.min(max, d.v.chargement.hauteur - 300)
  return Math.max(...l.map((q) => appui(d, x + q.x, z + q.z, plafond)))
}
