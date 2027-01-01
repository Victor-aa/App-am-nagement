// Où un meuble se colle quand on le déplace ou qu'on change sa taille : parois, plafond, passages de roue et meubles voisins.
import { reculs } from './aeration'
import { boitesPassages, largeurPour } from './controles'
import { dehors } from './exterieur'
import type { Axe, Instance, Projet, V3, Vehicule } from './types'

export const AIMANT = 35

export interface Boite { min: V3; max: V3 }
/** Face contre laquelle le meuble vient de se coller, à montrer à l'écran. */
export interface Repere { axe: Axe; place: number }

/** Encombrement d'un meuble posé, rotation comprise. */
export function boiteInstance(i: Pick<Instance, 'pos' | 'rotY' | 'meuble'>): Boite {
  const [L, H, P] = i.meuble.taille
  const a = (i.rotY * Math.PI) / 180
  const dx = (Math.abs(Math.cos(a)) * L + Math.abs(Math.sin(a)) * P) / 2
  const dz = (Math.abs(Math.sin(a)) * L + Math.abs(Math.cos(a)) * P) / 2
  return { min: [i.pos[0] - dx, i.pos[1], i.pos[2] - dz], max: [i.pos[0] + dx, i.pos[1] + H, i.pos[2] + dz] }
}

const boitesFixes = (v: Vehicule): Boite[] => boitesPassages(v).map(({ centre: c, taille: t }) => ({
  min: [c[0] - t[0] / 2, 0, c[2] - t[2] / 2], max: [c[0] + t[0] / 2, t[1], c[2] + t[2] / 2],
}))

/** Ce qui entoure un meuble, sauf le matelas qu'il porte : les autres meubles posés dedans et les passages de roue. */
export const voisinsDe = (i: Pick<Instance, 'id'>, p: Projet): Boite[] =>
  [...p.instances.filter((x) => x.id !== i.id && x.sur?.id !== i.id && !dehors(x.meuble)).map(boiteInstance), ...boitesFixes(p.vehicule)]

/** Vrai si les deux boîtes se font face sur `axe`. */
export const croise = (a: Boite, b: Boite, axe: Axe) => [0, 1, 2].every((k) => k === axe || (a.min[k] < b.max[k] - 1 && a.max[k] > b.min[k] + 1))
const elargir = (b: Boite, m: number): Boite => ({ min: b.min.map((x) => x - m) as V3, max: b.max.map((x) => x + m) as V3 })
const arrondi = (x: number) => Math.round(x * 10) / 10

export interface Reglage {
  /** Distance d'accrochage, en mm. */
  seuil?: number
  /** Sans rien de proche, la place tombe sur un multiple de ce pas. */
  pas?: number
  axes?: Axe[]
}

/** Colle un meuble aux parois et aux meubles voisins, et le garde dans le véhicule. Dit aussi à quoi il s'est collé. */
export function coller(i: Instance, pos: V3, projet: Projet, { seuil = AIMANT, pas = 0, axes = [0, 2] }: Reglage = {}): { pos: V3; reperes: Repere[] } {
  const c = projet.vehicule.chargement, p: V3 = [...pos], reperes: Repere[] = []
  const b = boiteInstance({ ...i, pos: p }), voisins = voisinsDe(i, projet), grilles = reculs(i.meuble)
  for (const a of [0, 2] as Axe[]) {
    if (!axes.includes(a)) continue
    const demi = (b.max[a] - b.min[a]) / 2
    const limite = (a === 0 ? largeurPour(i, p[1], projet.vehicule) : c.longueur) / 2
    // Chaque cible : place du centre du meuble, et face touchée.
    const cibles: [number, number][] = [[-limite + demi, -limite], [limite - demi, limite]]
    const large = elargir(b, seuil)
    // Une face à grilles s'arrête aussi à la bonne distance, pour laisser passer l'air.
    for (const { axe, signe, recul } of grilles) {
      const m = axeMonde(i.rotY, axe, signe)
      if (m?.axe !== a || recul < 1) continue
      const s = m.signe
      for (const f of [s * limite, ...voisins.filter((w) => croise(b, w, a)).map((w) => (s > 0 ? w.min[a] : w.max[a]))]) cibles.push([f - s * (demi + recul), f])
    }
    for (const w of voisins) if (croise(large, w, a)) cibles.push([w.max[a] + demi, w.max[a]], [w.min[a] - demi, w.min[a]], [w.min[a] + demi, w.min[a]], [w.max[a] - demi, w.max[a]])
    let mieux = seuil, val = pas ? Math.round(p[a] / pas) * pas : p[a], face: number | null = null
    for (const [centre, f] of cibles) if (Math.abs(centre - p[a]) < mieux) { mieux = Math.abs(centre - p[a]); val = centre; face = f }
    if (demi <= limite) {
      const dans = Math.min(limite - demi, Math.max(-limite + demi, val))
      if (dans !== val) { val = dans; face = Math.sign(dans) * limite }
    }
    p[a] = val
    if (face !== null) reperes.push({ axe: a, place: face })
  }
  return { pos: p.map(arrondi) as V3, reperes }
}

export const aimanter = (i: Instance, pos: V3, projet: Projet, libre: boolean): V3 => (libre ? (pos.map(Math.round) as V3) : coller(i, pos, projet).pos)

/** Hauteur de pose : au plancher, sous le plafond, sur ou sous un meuble voisin. */
export function collerHauteur(i: Instance, y: number, projet: Projet, { seuil = AIMANT, pas = 1 }: Reglage = {}): { y: number; reperes: Repere[] } {
  const h = i.meuble.taille[1], b = boiteInstance(i), plafond = projet.vehicule.chargement.hauteur
  const cibles: [number, number][] = [[0, 0], [plafond - h, plafond]]
  for (const w of voisinsDe(i, projet)) if (croise(b, w, 1)) cibles.push([w.max[1], w.max[1]], [w.min[1] - h, w.min[1]])
  let mieux = seuil, val = Math.round(y / pas) * pas, face: number | null = null
  for (const [c, f] of cibles) if (c >= 0 && Math.abs(c - y) < mieux) { mieux = Math.abs(c - y); val = c; face = f }
  if (val < 0) { val = 0; face = 0 }
  if (h <= plafond && val > plafond - h) { val = plafond - h; face = plafond }
  return { y: arrondi(val), reperes: face === null ? [] : [{ axe: 1, place: face }] }
}

/** Direction, dans le van, d'un axe du meuble ; null s'il est de biais. */
export function axeMonde(rotY: number, axe: Axe, signe: 1 | -1): { axe: Axe; signe: 1 | -1 } | null {
  if (axe === 1) return { axe: 1, signe }
  const q = ((rotY % 360) + 360) % 360
  if (q % 90) return null
  // Un quart de tour envoie la largeur vers l'arrière et la profondeur vers la gauche.
  const quart = q / 90, tourne = quart % 2 === 1
  const s = axe === 0 ? [1, -1, -1, 1][quart] : [1, 1, -1, -1][quart]
  return { axe: tourne ? ((2 - axe) as Axe) : axe, signe: (s * signe) as 1 | -1 }
}

/** Limite du van dans une direction. */
function borne(i: Instance, axe: Axe, signe: 1 | -1, p: Projet) {
  const c = p.vehicule.chargement
  return axe === 1 ? (signe > 0 ? c.hauteur : 0) : (signe * (axe === 0 ? largeurPour(i, i.pos[1], p.vehicule) : c.longueur)) / 2
}

/** Dimension d'un meuble dont on tire une face : elle se colle aux parois et aux voisins, sinon elle avance par pas. */
export function collerTaille(i: Instance, axe: Axe, signe: 1 | -1, voulue: number, projet: Projet, { seuil = AIMANT, pas = 5 }: Reglage = {}): { taille: number; reperes: Repere[] } {
  const ronde = Math.round(voulue / pas) * pas, m = axeMonde(i.rotY, axe, signe)
  if (!m) return { taille: ronde, reperes: [] }
  const b = boiteInstance(i), a = m.axe, s = m.signe
  const fixe = s > 0 ? b.min[a] : b.max[a], bord = fixe + s * voulue, avant = s > 0 ? b.max[a] : b.min[a]
  const limite = borne(i, a, s, projet)
  // La face tirée regarde ce qui est devant elle, et s'aligne sur les meubles d'à côté.
  const portee: Boite = elargir({ min: [...b.min], max: [...b.max] }, a === 1 ? 5 : seuil)
  const cibles = [limite, ...voisinsDe(i, projet).filter((w) => croise(portee, w, a)).flatMap((w) => [w.min[a], w.max[a]])]
  let mieux = seuil, val = fixe + s * ronde, face: number | null = null
  for (const f of cibles) if (s * (f - fixe) > 0 && Math.abs(f - bord) < mieux) { mieux = Math.abs(f - bord); val = f; face = f }
  // Un meuble qui tient dans le van n'en sort pas en s'agrandissant ; Alt permet de passer outre.
  if (s * (avant - limite) <= 1 && s * (val - limite) > 0) { val = limite; face = limite }
  return { taille: arrondi(s * (val - fixe)), reperes: face === null ? [] : [{ axe: a, place: face }] }
}

/** Agrandit ou rétrécit les trois dimensions ensemble, depuis le coin du haut tiré par (sx, sz), sans sortir du van. */
export function proportions(i: Instance, sx: 1 | -1, sz: 1 | -1, facteur: number, projet: Projet, libre: boolean): V3 {
  const t = i.meuble.taille, pas = libre ? 1 : 5
  let k = Math.max(0.05, facteur)
  if (!libre && k > 1) {
    const b = boiteInstance(i)
    for (const [axe, signe] of [[0, sx], [1, 1], [2, sz]] as [Axe, 1 | -1][]) {
      const m = axeMonde(i.rotY, axe, signe)
      if (!m) continue
      const place = m.signe * (borne(i, m.axe, m.signe, projet) - (m.signe > 0 ? b.min[m.axe] : b.max[m.axe]))
      if (place >= t[axe] - 1) k = Math.min(k, Math.max(1, place / t[axe]))
    }
  }
  return t.map((x) => (k === 1 ? x : libre ? Math.round(x * k) : k > 1 ? Math.max(x, Math.floor((x * k + 0.01) / pas) * pas) : Math.round((x * k) / pas) * pas)) as V3
}

/** Place d'un meuble dont la taille change, face opposée immobile. `sens` vaut 0 sur un axe qui ne bouge pas. */
export function placeApres(i: Instance, taille: V3, sens: [number, number, number]): V3 {
  const a = (i.rotY * Math.PI) / 180, [ex, ey, ez] = taille.map((t, k) => t - i.meuble.taille[k])
  const dx = (sens[0] * ex) / 2, dz = (sens[2] * ez) / 2
  return [i.pos[0] + dx * Math.cos(a) + dz * Math.sin(a), sens[1] < 0 ? Math.max(0, i.pos[1] - ey) : i.pos[1], i.pos[2] - dx * Math.sin(a) + dz * Math.cos(a)].map(arrondi) as V3
}

/** Angle d'un meuble que l'on tourne à la souris : par 5°, avec un arrêt franc aux quarts de tour. */
export function collerAngle(deg: number, libre: boolean): number {
  const quart = Math.round(deg / 90) * 90
  const r = libre ? Math.round(deg) : Math.abs(deg - quart) <= 8 ? quart : Math.round(deg / 5) * 5
  return ((r % 360) + 360) % 360
}
