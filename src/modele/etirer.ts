import type { Axe, Meuble, Piece, V3 } from './types'
import { axesPlan } from './types'
import { suivreVolume } from './contenance'

const sansRotation = (p: Piece) => p.rot.every((r) => Math.abs(r) < 1e-6)

/** Une épaisseur de panneau ou une section de barre ne s'étire pas ; tout le reste s'étire. */
function intervallesRigides(pieces: Piece[], a: Axe, avecEquipements: boolean): [number, number][] {
  const bruts: [number, number][] = []
  for (const p of pieces) {
    if (!sansRotation(p)) continue
    const rigide = p.genre === 'panneau' ? p.axe === a : p.genre === 'barre' ? p.axe !== a : avecEquipements
    if (rigide) bruts.push([p.pos[a], p.pos[a] + p.taille[a]])
  }
  bruts.sort((x, y) => x[0] - y[0])
  const union: [number, number][] = []
  for (const [d, f] of bruts) {
    const dernier = union[union.length - 1]
    // Un écart de quelques millimètres est un jeu de montage : il reste constant lui aussi.
    if (dernier && d - dernier[1] <= 5) dernier[1] = Math.max(dernier[1], f)
    else union.push([d, f])
  }
  return union
}

/** Correspondance ancienne cote → nouvelle cote sur un axe, ou null si rien ne peut s'étirer. */
function correspondance(pieces: Piece[], a: Axe, avant: number, apres: number): ((x: number) => number) | null {
  for (const avecEquipements of [true, false]) {
    const rigides = intervallesRigides(pieces, a, avecEquipements)
      .map(([d, f]): [number, number] => [Math.max(0, d), Math.min(avant, f)]).filter(([d, f]) => f > d)
    const total = rigides.reduce((s, [d, f]) => s + f - d, 0)
    const souple = avant - total
    const k = (apres - total) / souple
    if (souple < 1 || k <= 0) continue
    const points: [number, number][] = [[0, 0]]
    let pos = 0, cible = 0
    for (const [d, f] of rigides) {
      cible = Math.round(cible + (d - pos) * k)
      points.push([d, cible])
      cible += f - d
      pos = f
      points.push([f, cible])
    }
    if (pos < avant) points.push([avant, apres])
    return (x) => {
      if (x <= 0) return x
      if (x >= avant) return apres + (x - avant)
      let i = 1
      while (i < points.length - 1 && points[i][0] < x) i++
      const [x0, y0] = points[i - 1], [x1, y1] = points[i]
      return x1 === x0 ? y1 : Math.round((y0 + ((x - x0) * (y1 - y0)) / (x1 - x0)) * 10) / 10
    }
  }
  return null
}

/** Redimensionne un meuble libre en gardant les épaisseurs et les assemblages. */
export function etirer(meuble: Meuble, taille: V3): Meuble {
  const pieces: Piece[] = structuredClone(meuble.pieces)
  const ouvertures = structuredClone(meuble.ouvertures)
  const nouvelle: V3 = [...meuble.taille]
  for (const a of [0, 1, 2] as Axe[]) {
    if (Math.abs(taille[a] - meuble.taille[a]) < 0.5) continue
    const f = correspondance(meuble.pieces, a, meuble.taille[a], taille[a])
    if (!f) continue
    nouvelle[a] = taille[a]
    for (const e of ouvertures?.flatMap((o) => o.etapes) ?? []) {
      e.pivot[a] = f(e.pivot[a])
      if (e.type === 'glisser' && e.axe === a) e.valeur = Math.round((e.valeur * taille[a]) / meuble.taille[a])
    }
    for (const p of pieces) {
      if (!sansRotation(p)) {
        const c = p.pos[a] + p.taille[a] / 2
        p.pos[a] = Math.round(f(c) - p.taille[a] / 2)
        continue
      }
      const avant = p.taille[a]
      const d = f(p.pos[a]), fin = f(p.pos[a] + avant)
      p.pos[a] = d
      if (p.genre === 'panneau' && p.axe === a) continue
      if (p.genre === 'barre' && p.axe !== a) continue
      p.taille[a] = Math.max(1, Math.round((fin - d) * 10) / 10)
      if (p.genre !== 'panneau') continue
      const [u] = axesPlan(p.axe)
      const apres = p.taille[a]
      for (const o of p.decoupes) {
        const cle = u === a ? 'u' : 'v'
        const t = u === a || o.forme === 'rond' ? o.l : o.h
        const centre = o.forme === 'rond' ? o[cle] : o[cle] + t / 2
        const debut = centre - t / 2
        const nc = debut <= 0.5 ? centre : debut + t >= avant - 0.5 ? apres - (avant - centre) : (centre * apres) / avant
        o[cle] = Math.round(o.forme === 'rond' ? nc : nc - t / 2)
      }
    }
  }
  return { ...meuble, taille: nouvelle, pieces: pieces.map((p, k) => suivreVolume(meuble.pieces[k], p)), ouvertures }
}

/** Boîte englobante des pièces, rotations comprises. */
export function bornes(pieces: Piece[]): { min: V3; max: V3 } {
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity]
  for (const p of pieces)
    for (const c of coins(p)) for (const a of [0, 1, 2]) { min[a] = Math.min(min[a], c[a]); max[a] = Math.max(max[a], c[a]) }
  return pieces.length ? { min, max } : { min: [0, 0, 0], max: [0, 0, 0] }
}

export function coins(p: Piece): V3[] {
  const [rx, ry, rz] = p.rot.map((d) => (d * Math.PI) / 180)
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)]
  const res: V3[] = []
  for (const i of [-0.5, 0.5]) for (const j of [-0.5, 0.5]) for (const k of [-0.5, 0.5]) {
    // Même ordre que THREE.Euler « XYZ » : R = Rx · Ry · Rz.
    let x = i * p.taille[0], y = j * p.taille[1], z = k * p.taille[2]
    ;[x, y] = [x * cz - y * sz, x * sz + y * cz]
    ;[x, z] = [x * cy + z * sy, -x * sy + z * cy]
    ;[y, z] = [y * cx - z * sx, y * sx + z * cx]
    res.push([x + p.pos[0] + p.taille[0] / 2, y + p.pos[1] + p.taille[1] / 2, z + p.pos[2] + p.taille[2] / 2])
  }
  return res
}

/** Ramène les pièces à l'origine et recalcule l'encombrement. Renvoie aussi le décalage appliqué. */
export function recadrer(meuble: Meuble): { meuble: Meuble; decalage: V3 } {
  if (!meuble.pieces.length) return { meuble, decalage: [0, 0, 0] }
  const { min, max } = bornes(meuble.pieces)
  const arr = (x: number) => Math.round(x * 10) / 10
  return {
    meuble: {
      ...meuble,
      taille: [arr(max[0] - min[0]), arr(max[1] - min[1]), arr(max[2] - min[2])],
      pieces: meuble.pieces.map((p) => ({ ...p, pos: p.pos.map((v, a) => arr(v - min[a])) as V3 })),
      ouvertures: meuble.ouvertures?.map((o) => ({ ...o, etapes: o.etapes.map((e) => ({ ...e, pivot: e.pivot.map((v, a) => arr(v - min[a])) as V3 })) })),
    },
    decalage: min,
  }
}

/** Déplace toutes les pièces d'un meuble, et les charnières avec elles. */
export function decaler(m: Meuble, d: V3): Meuble {
  if (d.every((x) => !x)) return m
  const vers = (p: V3) => p.map((v, a) => Math.round((v + d[a]) * 10) / 10) as V3
  return { ...m, pieces: m.pieces.map((p) => ({ ...p, pos: vers(p.pos) })), ouvertures: m.ouvertures?.map((o) => ({ ...o, etapes: o.etapes.map((e) => ({ ...e, pivot: vers(e.pivot) })) })) }
}
