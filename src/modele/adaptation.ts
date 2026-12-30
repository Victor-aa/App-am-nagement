// Adaptation d'un meuble à la paroi : le meuble d'origine reste entier dans le projet, ses pièces recoupées sont
// recalculées à partir de sa position et des cotes du véhicule.
import { Matrix4, Vector3 } from 'three'
import { matriceInstance, matricePiece } from './controles'
import { aire, empreintes, reste, solidesParois, solidesPassages, touche, type Solide } from './formes'
import { cleLargeur } from './mesures'
import { mouvements, nettoyerOuvertures } from './ouvertures'
import type { Axe, Instance, Meuble, Piece, Point, Projet, V3, Vehicule } from './types'
import { axesPlan } from './types'

export const JEU_PAROI = 5
/** En dessous, un morceau de panneau ou de tasseau n'est plus utilisable. */
const MORCEAU_MIN = 25
const TIROIR_MIN = 150

export interface Adaptation { meuble: Meuble; notes: string[]; /** Pièces dont la forme ou la longueur a changé. */ changees: string[] }

const arrondi = (x: number) => Math.round(x * 10) / 10
const mm = (x: number) => arrondi(x).toLocaleString('fr-FR')

/** Réduit une pièce à l'intervalle donné, dans son propre repère, sans déplacer ce qui reste. */
function reduire(p: Piece, debut: V3, fin: V3): Piece {
  const taille = p.taille.map((_, a) => arrondi(fin[a] - debut[a])) as V3
  const ecart = new Vector3(...debut).add(new Vector3(...fin)).sub(new Vector3(...p.taille)).multiplyScalar(0.5)
  const centre = ecart.applyMatrix4(matricePiece(p))
  return { ...p, taille, pos: centre.toArray().map((c, a) => c - taille[a] / 2) as V3 }
}

function recouperPanneau(p: Piece, etats: Matrix4[], solides: Solide[]): Piece | null {
  const [au, av] = axesPlan(p.axe)
  const l = p.taille[au], h = p.taille[av]
  const retires = etats.flatMap((m) => empreintes(m, p.taille, p.axe, solides, 1))
  if (!retires.length) return p
  const forme = reste(l, h, retires)
  if (!forme) return null
  const us = forme.map((q) => q[0]), vs = forme.map((q) => q[1])
  const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)]
  if (u1 - u0 < MORCEAU_MIN || v1 - v0 < MORCEAU_MIN || aire(forme) < 0.1 * l * h) return null
  if (l * h - aire(forme) < 1) return p
  const debut: V3 = [0, 0, 0], fin: V3 = [...p.taille]
  debut[au] = u0; fin[au] = u1; debut[av] = v0; fin[av] = v1
  const plein = aire(forme) > (u1 - u0) * (v1 - v0) - 1
  const decoupes = p.decoupes.flatMap((d) => {
    if (d.forme === 'rond') return d.u + d.l / 2 <= u0 || d.u - d.l / 2 >= u1 || d.v + d.l / 2 <= v0 || d.v - d.l / 2 >= v1 ? [] : [{ ...d, u: arrondi(d.u - u0), v: arrondi(d.v - v0) }]
    const [a, b, c, e] = [Math.max(d.u, u0), Math.min(d.u + d.l, u1), Math.max(d.v, v0), Math.min(d.v + d.h, v1)]
    return b - a < 1 || e - c < 1 ? [] : [{ ...d, u: arrondi(a - u0), v: arrondi(c - v0), l: arrondi(b - a), h: arrondi(e - c) }]
  })
  return { ...reduire(p, debut, fin), decoupes, contour: plein ? undefined : forme.map(([u, v]): Point => [arrondi(u - u0), arrondi(v - v0)]) }
}

/** Un tasseau est coupé d'équerre : on garde sa plus grande longueur entièrement dégagée. */
function recouperBarre(p: Piece, etats: Matrix4[], solides: Solide[]): Piece | null {
  const a = p.axe
  // Vu sur ses deux faces : un angle du passage de roue peut entrer entre deux côtés du tasseau.
  const pris = ([0, 1, 2] as Axe[]).filter((plan) => plan !== a).flatMap((plan) => {
    const k = axesPlan(plan)[0] === a ? 0 : 1
    return etats.flatMap((m) => empreintes(m, p.taille, plan, solides)).map((e) => {
      const x = e.map((q) => q[k])
      return [Math.min(...x), Math.max(...x)]
    })
  }).sort((x, y) => x[0] - y[0])
  if (!pris.length) return p
  let debut = 0, mieux: [number, number] = [0, 0]
  for (const [d, f] of [...pris, [p.taille[a], p.taille[a]]]) {
    if (d - debut > mieux[1] - mieux[0]) mieux = [debut, d]
    debut = Math.max(debut, f)
  }
  if (mieux[1] - mieux[0] < 2 * MORCEAU_MIN) return null
  const d: V3 = [0, 0, 0], f: V3 = [...p.taille]
  d[a] = Math.ceil(mieux[0]); f[a] = Math.floor(mieux[1])
  return reduire(p, d, f)
}

/** Rapproche de l'intérieur une pièce entièrement prise dans la paroi, si elle y trouve une place libre. */
function deplacer(p: Piece, mi: Matrix4, solides: Solide[], autres: Piece[]): Piece | null {
  if (p.rot.some((r) => Math.abs(r) > 1e-6)) return null
  const versMeuble = new Matrix4().extractRotation(mi).invert()
  const x = new Vector3().setFromMatrixPosition(mi.clone().multiply(matricePiece(p))).x
  const libre = (q: Piece) => !touche(mi.clone().multiply(matricePiece(q)), q.taille, solides) &&
    !autres.some((o) => [0, 1, 2].every((a) => Math.min(q.pos[a] + q.taille[a], o.pos[a] + o.taille[a]) - Math.max(q.pos[a], o.pos[a]) > 0.6))
  const sens = [new Vector3(-Math.sign(x), 0, 0), new Vector3(0, -1, 0)].map((d) => d.applyMatrix4(versMeuble))
  for (let d = 2; d <= 250; d += 2) for (const s of sens) {
    const q = { ...p, pos: p.pos.map((v, a) => arrondi(v + s.getComponent(a) * d)) as V3 }
    if (libre(q)) return q
  }
  return null
}

/** Raccourcit ou rétrécit la caisse d'un tiroir, qui doit rester rectangulaire. */
function adapterTiroirs(m: Meuble, mi: Matrix4, solides: Solide[], notes: string[], changees: Set<string>): Meuble {
  let pieces = m.pieces, quincaillerie = m.quincaillerie
  const ouvertures = (m.ouvertures ?? []).flatMap((o) => {
    if (o.genre !== 'tiroir') return [o]
    const ids = new Set(o.etapes.flatMap((e) => e.pieces))
    const siennes = pieces.filter((p) => ids.has(p.id))
    // La façade est au bout vers lequel le tiroir sort.
    const g = o.etapes.find((e) => e.type === 'glisser') ?? { axe: 2 as Axe, valeur: 1 }
    const bord = (p: Piece) => (g.valeur < 0 ? -p.pos[g.axe] : p.pos[g.axe] + p.taille[g.axe])
    const avant = Math.max(...siennes.map(bord))
    const corps = siennes.filter((p) => !(p.genre === 'panneau' && p.axe === g.axe && bord(p) > avant - 1))
    if (!corps.length || corps.some((p) => p.rot.some((r) => Math.abs(r) > 1e-6))) return [o]
    const min = [0, 1, 2].map((a) => Math.min(...corps.map((p) => p.pos[a]))) as V3
    const max = [0, 1, 2].map((a) => Math.max(...corps.map((p) => p.pos[a] + p.taille[a]))) as V3
    const libre = (a: V3, b: V3) => {
      const t = b.map((x, k) => x - a[k]) as V3
      return !touche(mi.clone().multiply(new Matrix4().makeTranslation(a[0] + t[0] / 2, a[1] + t[1] / 2, a[2] + t[2] / 2)), t, solides)
    }
    if (libre(min, max)) return [o]
    // Un tiroir équipé (réchaud, évier) ne se rétrécit pas : c'est au coffre de s'écarter de la paroi.
    const equipe = corps.some((p) => p.genre === 'equipement')
    const essais = equipe ? [] : ([[g.axe, g.valeur < 0 ? 1 : 0], [g.axe === 0 ? 2 : 0, 0], [g.axe === 0 ? 2 : 0, 1]] as [Axe, 0 | 1][]).flatMap(([axe, bout]) => {
      const total = max[axe] - min[axe], pas = axe === g.axe ? 50 : 1
      for (let t = Math.ceil(total / pas) * pas - pas; t >= TIROIR_MIN; t -= pas) {
        const a: V3 = [...min], b: V3 = [...max]
        if (bout) b[axe] = a[axe] + t
        else a[axe] = b[axe] - t
        if (libre(a, b)) return [{ axe, bout, retrait: total - t, part: t / total }]
      }
      return []
    }).sort((a, b) => b.part - a.part)
    const e = essais[0]
    if (!e) {
      const perdues = new Set(corps.map((p) => p.id))
      pieces = pieces.filter((p) => !perdues.has(p.id))
      notes.push(`« ${o.nom} » n’a plus la place de coulisser : sa façade devient fixe.${equipe ? ' Augmente le retrait du coffre pour le garder.' : ''}`)
      return []
    }
    const { axe, bout, retrait } = e
    const deCorps = new Set(corps.map((p) => p.id))
    pieces = pieces.map((p) => {
      if (!deCorps.has(p.id)) return p
      const pos: V3 = [...p.pos], taille: V3 = [...p.taille]
      const mince = p.axe === axe || taille[axe] - retrait < 5
      const auBord = bout ? pos[axe] + taille[axe] > max[axe] - 1 : pos[axe] < min[axe] + 1
      if (mince) { if (auBord) pos[axe] += bout ? -retrait : retrait; return { ...p, pos } }
      taille[axe] = arrondi(taille[axe] - retrait)
      if (!bout) pos[axe] += retrait
      changees.add(p.id)
      return { ...p, pos, taille }
    })
    if (axe === g.axe) {
      const ancienne = max[axe] - min[axe], nouvelle = ancienne - retrait
      const nom = quincaillerie.find((q) => q.quantite > 0 && q.nom.includes('glissières') && q.nom.endsWith(` ${ancienne} mm`))?.nom
      if (nom) {
        const court = nom.replace(` ${ancienne} mm`, ` ${nouvelle} mm`)
        quincaillerie = quincaillerie.map((q) => (q.nom === nom ? { ...q, quantite: q.quantite - 1 } : q)).filter((q) => q.quantite > 0)
        quincaillerie = quincaillerie.some((q) => q.nom === court) ? quincaillerie.map((q) => (q.nom === court ? { ...q, quantite: q.quantite + 1 } : q)) : [...quincaillerie, { nom: court, quantite: 1 }]
      }
      notes.push(`« ${o.nom} » raccourci de ${mm(retrait)} mm.`)
      return [{ ...o, etapes: o.etapes.map((x) => (x.type === 'glisser' && x.axe === axe ? { ...x, valeur: Math.sign(x.valeur) * Math.min(Math.abs(x.valeur), nouvelle) } : x)) }]
    }
    notes.push(`« ${o.nom} » rétréci de ${mm(retrait)} mm : ajoute une cale de cette épaisseur derrière sa glissière ${axe === 2 ? (bout ? 'avant' : 'arrière') : bout ? 'droite' : 'gauche'}.`)
    return [o]
  })
  return { ...m, pieces, quincaillerie, ouvertures }
}

function calculer(i: Instance, v: Vehicule): Adaptation {
  const jeu = i.adapte!.jeu
  const solides = [...solidesParois(v, jeu), ...solidesPassages(v, jeu)]
  const mi = matriceInstance(i)
  const notes: string[] = []
  const changees = new Set<string>()
  const depart = adapterTiroirs(i.meuble, mi, solides, notes, changees)
  // Un lit doit tenir contre la paroi plié et déplié.
  const deplies = (depart.ouvertures ?? []).filter((o) => o.genre === 'lit' || o.genre === 'table').map((o) => mouvements(depart, { [o.id]: 1 }))
  const mobiles = new Set((depart.ouvertures ?? []).flatMap((o) => o.etapes.flatMap((e) => e.pieces)))
  const portes = new Set((depart.ouvertures ?? []).filter((o) => o.genre === 'porte').flatMap((o) => o.etapes.flatMap((e) => e.pieces)))
  const gardees: Piece[] = [], perdues: Piece[] = [], figees: string[] = [], avancees: string[] = [], retirees: string[] = []
  for (const p of depart.pieces) {
    const mp = matricePiece(p)
    const etats = [mi.clone().multiply(mp), ...deplies.flatMap((d) => { const x = d.get(p.id); return x ? [mi.clone().multiply(x).multiply(mp)] : [] })]
    if (p.genre === 'equipement') {
      if (etats.some((m) => touche(m, p.taille, solides))) figees.push(p.nom)
      gardees.push(p)
      continue
    }
    const q = p.genre === 'barre' ? recouperBarre(p, etats, solides) : recouperPanneau(p, etats, solides)
    if (!q) { perdues.push(p); continue }
    if (q !== p) {
      changees.add(p.id)
      if (portes.has(p.id)) notes.push(`« ${p.nom} » est recoupée : vérifie la place de ses charnières.`)
    }
    gardees.push(q)
  }
  for (const p of perdues) {
    const q = mobiles.has(p.id) ? null : deplacer(p, mi, solides, gardees)
    if (q) { gardees.push(q); avancees.push(p.nom) } else retirees.push(p.nom)
  }
  if (avancees.length) notes.push(`Avancé devant la paroi, sans changer de taille : ${avancees.join(', ')}.`)
  if (retirees.length) notes.push(`Retiré, car la paroi occupe toute la place : ${retirees.join(', ')}.`)
  if (figees.length) notes.push(`Touche la paroi et ne se recoupe pas : ${figees.join(', ')}. Change la taille du meuble ou sa place.`)
  // L'ordre des pièces reste celui du meuble, pour que les repères de débit ne sautent pas.
  const rang = new Map(depart.pieces.map((p, k) => [p.id, k]))
  gardees.sort((a, b) => rang.get(a.id)! - rang.get(b.id)!)
  const presentes = new Set(gardees.map((p) => p.id))
  return { meuble: nettoyerOuvertures({ ...depart, pieces: gardees }), notes, changees: [...changees].filter((id) => presentes.has(id)) }
}

const memoire = new WeakMap<Meuble, { cle: string; resultat: Adaptation }>()

/** Pièces recoupées d'un meuble adapté, ou null s'il ne l'est pas. */
export function adaptation(i: Instance, v: Vehicule): Adaptation | null {
  if (!i.adapte) return null
  const cle = JSON.stringify([i.pos, i.rotY, i.adapte.jeu, v.chargement, v.passagesRoue])
  const m = memoire.get(i.meuble)
  if (m?.cle === cle) return m.resultat
  const resultat = calculer(i, v)
  memoire.set(i.meuble, { cle, resultat })
  return resultat
}

/** Le meuble tel qu'il sera fabriqué. Son encombrement reste celui d'origine, qui sert de repère à sa position. */
export const instanceReelle = (i: Instance, v: Vehicule): Instance => {
  const a = adaptation(i, v)
  return a ? { ...i, meuble: a.meuble, adapte: undefined } : i
}

export const instancesReelles = (p: Pick<Projet, 'instances' | 'vehicule'>) => p.instances.map((i) => instanceReelle(i, p.vehicule))

/** La forme des parois n'a pas été mesurée par l'utilisateur. */
export function paroiEstimee(v: Vehicule) {
  if (v.releve) return [...v.releve.hauteurs, null].some((h) => v.releve!.valeurs[cleLargeur(h)] === undefined)
  return !!v.maquette || (v.chargement.profil?.length ?? 0) < 2 || (!!v.approximatif && (!v.cotes_estimees || v.cotes_estimees.includes('profil_parois')))
}
