// Place à garder libre autour des grilles d'un appareil à compresseur : ce qui la gêne, et où le décaler.
// Tout se mesure meubles fermés et tiroirs rentrés : c'est ainsi que l'appareil tourne presque tout le temps.
import { Matrix4, Vector3 } from 'three'
import { instancesReelles } from './adaptation'
import { auMoment } from './comparaison'
import { boitesPassages, controler, largeurA, matriceInstance, matricePiece } from './controles'
import { dehors } from './exterieur'
import { modele } from './meublesPrets'
import { mouvements } from './ouvertures'
import { ranger, tiroirDe } from './tiroirs'
import { axesPlan, type Aeration, type Grille, type Instance, type Meuble, type Piece, type Projet, type V3 } from './types'

type Lieu = Projet
interface Boite { min: V3; max: V3 }
interface Solide { inverse: Matrix4; demi: V3; nom: string; instance?: string; piece?: Piece }

export const aerationDe = (m: Meuble): Aeration | null => modele(m.modele)?.aeration?.(m.taille) ?? null

/** Volume à garder libre devant une grille, dans le repère du meuble. */
export function zoneAir(g: Grille, profondeur: number): Boite {
  const min: V3 = [...g.min], max: V3 = [...g.max]
  if (g.signe > 0) max[g.axe] = min[g.axe] + profondeur
  else min[g.axe] = max[g.axe] - profondeur
  return { min, max }
}

/** Recul conseillé au-delà du bord du meuble, pour chaque face qui a une grille en retrait ou non. */
export function reculs(m: Meuble): { axe: 0 | 2; signe: 1 | -1; recul: number }[] {
  const a = aerationDe(m)
  return a ? a.grilles.map((g) => {
    const z = zoneAir(g, a.conseil)
    return { axe: g.axe, signe: g.signe, recul: Math.max(0, g.signe > 0 ? z.max[g.axe] - m.taille[g.axe] : -z.min[g.axe]) }
  }) : []
}

function solides(p: Lieu): Solide[] {
  const l = instancesReelles(auMoment(p, 'jour')).filter((i) => !dehors(i.meuble)).flatMap((i) => {
    const mi = matriceInstance(i), mv = mouvements(i.meuble, i.ouvert)
    return i.meuble.pieces.map((piece): Solide => {
      const m = mi.clone(), d = mv.get(piece.id)
      if (d) m.multiply(d)
      return { inverse: m.multiply(matricePiece(piece)).invert(), demi: piece.taille.map((t) => t / 2) as V3, nom: `« ${i.meuble.nom} »`, instance: i.id, piece }
    })
  })
  return [...l, ...boitesPassages(p.vehicule).map((b): Solide => ({ inverse: new Matrix4().makeTranslation(...b.centre).invert(), demi: b.taille.map((t) => t / 2) as V3, nom: 'le passage de roue' }))]
}

/** Vrai si l'air passe à cet endroit d'un panneau : dans une découpe, ou hors de son contour. */
function ajoure(p: Piece, au: Vector3): boolean {
  if (!p.contour && !p.decoupes.length) return false
  const [a, b] = axesPlan(p.axe), u = au.getComponent(a) + p.taille[a] / 2, v = au.getComponent(b) + p.taille[b] / 2
  if (p.decoupes.some((d) => d.forme === 'rond' ? Math.hypot(u - d.u, v - d.v) < d.l / 2 : u > d.u && u < d.u + d.l && v > d.v && v < d.v + d.h)) return true
  const c = p.contour
  if (!c) return false
  let dedans = false
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) if (c[i][1] > v !== c[j][1] > v && u < ((c[j][0] - c[i][0]) * (v - c[i][1])) / (c[j][1] - c[i][1]) + c[i][0]) dedans = !dedans
  return !dedans
}

/** Distance à laquelle un rayon touche un solide ; Infinity s'il le manque ou s'il en part. */
function touche(s: Solide, o: Vector3, d: Vector3): number {
  const q = o.clone().applyMatrix4(s.inverse), w = d.clone().transformDirection(s.inverse)
  let entre = -Infinity, sort = Infinity
  for (let k = 0; k < 3; k++) {
    const x = q.getComponent(k), v = w.getComponent(k), h = s.demi[k]
    if (Math.abs(v) < 1e-9) { if (Math.abs(x) >= h) return Infinity; continue }
    const t0 = (-h - x) / v, t1 = (h - x) / v
    entre = Math.max(entre, Math.min(t0, t1))
    sort = Math.min(sort, Math.max(t0, t1))
  }
  if (entre >= sort || sort <= 0.5) return Infinity
  // Un dixième de chevauchement est un contact, pas un départ de l'intérieur.
  if (entre < -1) return Infinity
  const t = Math.max(0, entre)
  return s.piece && ajoure(s.piece, q.addScaledVector(w, t)) ? Infinity : t
}

/** Distance jusqu'à la paroi, au plancher ou au plafond du van. */
function paroi(p: Lieu, o: Vector3, d: Vector3, max: number, pas: number): number {
  const c = p.vehicule.chargement
  const dehorsA = (t: number) => { const y = o.y + d.y * t; return y < -0.5 || y > c.hauteur || Math.abs(o.z + d.z * t) > c.longueur / 2 || Math.abs(o.x + d.x * t) > largeurA(p.vehicule, y) / 2 }
  for (let t = 0; t <= max; t += pas) if (dehorsA(t)) {
    let a = Math.max(0, t - pas), b = t
    while (b - a > 0.5) { const m = (a + b) / 2; if (dehorsA(m)) b = m; else a = m }
    return a
  }
  return Infinity
}

export interface EspaceAir { grille: Grille; /** mm libres devant la grille, jusqu'à la distance conseillée. */ libre: number; /** Ce qui gêne le plus. */ gene?: string }
export interface BilanAir { aeration: Aeration; espaces: EspaceAir[]; /** L'air chaud n'a pas d'issue : tiroir, coffre ou placard fermé de tous les côtés. */ ferme: boolean }

const NU = 6, NV = 4
function espaces(i: Instance, a: Aeration, l: Solide[], p: Lieu): EspaceAir[] {
  const m = matriceInstance(i), autres = l.filter((s) => s.instance !== i.id)
  return a.grilles.map((grille) => {
    const u = grille.axe === 0 ? 2 : 0, d = new Vector3().setComponent(grille.axe, grille.signe).transformDirection(m)
    const rayons = Array.from({ length: NU * NV }, (_, k) => {
      const o = new Vector3().setComponent(grille.axe, grille.min[grille.axe])
      o.setComponent(u, grille.min[u] + ((k % NU) + 0.5) / NU * (grille.max[u] - grille.min[u]))
      o.y = grille.min[1] + (Math.floor(k / NU) + 0.5) / NV * (grille.max[1] - grille.min[1])
      o.applyMatrix4(m)
      let t = paroi(p, o, d, a.conseil + 10, 10), nom = 'la paroi du van'
      for (const s of autres) { const x = touche(s, o, d); if (x < t) { t = x; nom = s.nom } }
      return { t, nom }
    }).sort((x, y) => x.t - y.t)
    // Un pied ou un tasseau devant un coin de la grille ne la bouche pas : on garde ce que voient les trois quarts de sa surface.
    const r = rayons[Math.floor(rayons.length / 4)], libre = Math.min(a.conseil, Math.max(0, Math.round(r.t)))
    return { grille, libre, ...(libre < a.conseil && { gene: r.nom }) }
  })
}

const RAYONS = 160, LOIN = 1500, OUVERT = 300
/** Directions réparties sur une sphère. */
const DIRECTIONS = Array.from({ length: RAYONS }, (_, k) => {
  const y = 1 - (2 * (k + 0.5)) / RAYONS, r = Math.sqrt(1 - y * y), a = k * Math.PI * (3 - Math.sqrt(5))
  return new Vector3(Math.cos(a) * r, y, Math.sin(a) * r)
})
/** Vrai si, depuis les grilles dégagées, presque aucune direction ne mène à l'air libre du van. */
function enferme(i: Instance, a: Aeration, e: EspaceAir[], l: Solide[], p: Lieu): boolean {
  const m = matriceInstance(i)
  let total = 0, libres = 0
  for (const { grille, libre } of e) {
    if (libre < 20) continue
    const z = zoneAir(grille, 2 * Math.min(70, libre * 0.75)), o = new Vector3(...z.min).add(new Vector3(...z.max)).multiplyScalar(0.5).applyMatrix4(m)
    for (const d of DIRECTIONS) {
      total++
      if (l.some((s) => touche(s, o, d) < LOIN)) continue
      if (paroi(p, o, d, LOIN, 50) >= OUVERT) libres++
    }
  }
  return total > 0 && libres / total < 0.02
}

export function bilanAir(p: Lieu, id: string): BilanAir | null {
  const i = p.instances.find((x) => x.id === id), aeration = i && aerationDe(i.meuble)
  if (!i || !aeration) return null
  const l = solides(p), e = espaces(i, aeration, l, p)
  return { aeration, espaces: e, ferme: enferme(i, aeration, e, l, p) }
}
/** Sans chercher si l'appareil est enfermé : assez rapide pour suivre la souris. */
export function espacesAir(p: Lieu, i: Instance): { aeration: Aeration; espaces: EspaceAir[] } | null {
  const aeration = aerationDe(i.meuble)
  return aeration && { aeration, espaces: espaces(i, aeration, solides(p), p) }
}

/** Place la plus proche où l'appareil respire, sans le tourner ni le faire toucher autre chose ; null s'il n'y en a pas. */
export function degager(p: Lieu, i: Instance): V3 | null {
  const autour = { ...p, instances: [...p.instances.filter((x) => x.id !== i.id), i] }, avant = espacesAir(autour, i)
  if (!avant) return null
  const { aeration: a, espaces: e } = avant
  if (e.every((x) => x.libre >= a.conseil)) return null
  const reels = instancesReelles({ ...p, instances: autour.instances.filter((x) => x.id !== i.id) })
  const genes = (x: Instance) => controler([x], p.vehicule).length + reels.reduce((s, r) => s + controler([r, x], p.vehicule).filter((c) => c.texte.startsWith('et')).length, 0)
  const deja = genes(i), tour = new Matrix4().makeRotationY((i.rotY * Math.PI) / 180), tiroir = tiroirDe(p, i.dans, i.id)
  for (const but of [a.conseil, 80, 65, a.mini]) {
    if (but > a.conseil || but < a.mini) continue
    const d = new Vector3()
    for (const x of e) if (x.libre < but) d.setComponent(x.grille.axe, d.getComponent(x.grille.axe) - x.grille.signe * (but - x.libre))
    if (d.lengthSq() < 0.25) return null
    d.applyMatrix4(tour)
    let n: Instance = { ...i, pos: i.pos.map((x, k) => Math.round((x + d.getComponent(k)) * 10) / 10) as V3 }
    if (tiroir) { const r = ranger(p, n, tiroir, n.pos, false); if (typeof r === 'string') continue; n = { ...n, pos: r.pos } }
    if (genes(n) > deja) continue
    if (espacesAir({ ...p, instances: autour.instances.map((x) => (x.id === i.id ? n : x)) }, n)!.espaces.every((x) => x.libre >= but - 1)) return n.pos
  }
  return null
}
