// Matelas posé sur un bloc : il en prend la taille, le suit quand on le déplace, et se plie avec son lit peigne.
import { boiteInstance, type Boite } from './aimants'
import { ANGLES, peigneDe } from './bloc'
import { largeurEntre, matriceInstance } from './controles'
import { dehors } from './exterieur'
import { construireMeuble, modele } from './meublesPrets'
import type { Instance, Materiau, Meuble, V3, Vehicule } from './types'
import { Vector3 } from 'three'

export const estMatelas = (m: Pick<Meuble, 'modele'>) => m.modele === 'matelas'
/** Épaisseur de mousse d'un matelas : plié, il en a deux. */
export const epaisseurMatelas = (m: Meuble) => Math.round(m.params?.pli ? m.taille[1] / 2 : m.taille[1])

/** Meuble de bois qui peut recevoir un matelas : il n'en a pas déjà un. */
export const portable = (i: Instance) =>
  !dehors(i.meuble) && i.meuble.pieces.some((p) => p.genre !== 'equipement') && !i.meuble.pieces.some((p) => p.genre === 'equipement' && /matelas|coussin/i.test(p.nom))

const dedans = (b: Boite, x: number, z: number) => x > b.min[0] && x < b.max[0] && z > b.min[2] && z < b.max[2]
/** Meuble qui recevrait un matelas à cet endroit : le plus haut, un bloc de préférence. */
export function porteurA(instances: Instance[], x: number, z: number, sauf?: string): Instance | undefined {
  const pris = new Set(instances.flatMap((i) => (i.sur && i.id !== sauf ? [i.sur.id] : [])))
  const rang = (i: Instance) => (i.meuble.modele === 'bloc' ? 1e6 : 0) + i.pos[1] + i.meuble.taille[1]
  return instances.filter((i) => i.id !== sauf && !pris.has(i.id) && portable(i) && dedans(boiteInstance(i), x, z)).sort((a, b) => rang(b) - rang(a))[0]
}

const sommet = (b: Boite) => b.max[1]
/** Blocs collés à celui-ci, à la même hauteur, s'ils forment ensemble un rectangle ; sinon lui seul. */
export function blocsDessous(porteur: Instance, instances: Instance[]): Instance[] {
  if (porteur.meuble.modele !== 'bloc' || porteur.rotY % 90 || peigneDe(porteur.meuble)) return [porteur]
  const l = [porteur], b0 = boiteInstance(porteur)
  const candidats = instances.filter((i) => i !== porteur && i.meuble.modele === 'bloc' && i.rotY % 90 === 0 && !peigneDe(i.meuble) && Math.abs(sommet(boiteInstance(i)) - sommet(b0)) < 2)
  for (let k = 0; k < l.length; k++) {
    const a = boiteInstance(l[k])
    for (const i of candidats) if (!l.includes(i)) {
      const b = boiteInstance(i), ecart = [0, 2].map((q) => Math.max(a.min[q], b.min[q]) - Math.min(a.max[q], b.max[q]))
      if (Math.max(...ecart) <= 5 && Math.min(...ecart) < -50) l.push(i)
    }
  }
  const u = union(l), aire = (b: Boite) => (b.max[0] - b.min[0]) * (b.max[2] - b.min[2])
  const max = modele('matelas')!.max
  return Math.abs(l.reduce((s, i) => s + aire(boiteInstance(i)), 0) / aire(u) - 1) < 0.02 && Math.max(u.max[0] - u.min[0], u.max[2] - u.min[2]) <= max[0] ? l : [porteur]
}
const union = (l: Instance[]): Boite => {
  const b = l.map(boiteInstance)
  return { min: [0, 1, 2].map((k) => Math.min(...b.map((x) => x.min[k]))) as V3, max: [0, 1, 2].map((k) => Math.max(...b.map((x) => x.max[k]))) as V3 }
}

/** Le matelas à la taille et à la place que lui donne ce qui le porte. */
export function ajuster(i: Instance, porteur: Instance, instances: Instance[], v: Vehicule, materiaux: Materiau[]): Instance {
  const pg = peigneDe(porteur.meuble), e = epaisseurMatelas(i.meuble), y = porteur.pos[1] + porteur.meuble.taille[1]
  const rotY = (porteur.rotY + (pg ? ANGLES[pg.face] : 0)) % 360, enTravers = rotY % 180 !== 0
  let L: number, P: number, x: number, z: number
  if (rotY % 90 === 0) {
    const b = union(i.sur?.seul ? [porteur] : blocsDessous(porteur, instances))
    // Une paroi qui se referme vers le haut mange un peu de la place du matelas.
    const limite = [largeurEntre(v, y, Math.min(v.chargement.hauteur, y + e)) / 2, 0, v.chargement.longueur / 2]
    for (const k of [0, 2]) {
      const bas = Math.max(b.min[k], -limite[k]), haut = Math.min(b.max[k], limite[k])
      if (haut - bas > (b.max[k] - b.min[k]) * 0.6) { b.min[k] = bas; b.max[k] = haut }
    }
    const t = [b.max[0] - b.min[0], b.max[2] - b.min[2]].map(Math.floor)
    ;[L, P] = enTravers ? [t[1], t[0]] : t
    x = (b.min[0] + b.max[0]) / 2; z = (b.min[2] + b.max[2]) / 2
  } else {
    const t = porteur.meuble.taille, tourne = !!pg && ANGLES[pg.face] % 180 !== 0
    ;[L, P] = tourne ? [t[2], t[0]] : [t[0], t[2]]
    const c = new Vector3(t[0] / 2, 0, t[2] / 2).applyMatrix4(matriceInstance(porteur))
    x = c.x; z = c.z
  }
  const pli = pg?.sortie ?? 0, taille: V3 = [L, pli ? 2 * e : e, P], m = i.meuble
  const meuble = m.params?.pli === pli && m.taille.every((t, k) => t === taille[k]) ? m : construireMeuble(modele('matelas')!, materiaux, { id: m.id, nom: m.nom, taille, params: { pli }, materiaux: m.materiaux })
  const pos = [x, y, z].map((t) => Math.round(t * 10) / 10) as V3, lit = pli ? porteur.ouvert?.[litDe(porteur.meuble)!] ?? 0 : 0
  if (meuble === m && rotY === i.rotY && pos.every((t, k) => t === i.pos[k]) && (i.ouvert?.lit ?? 0) === lit) return i
  return { ...i, meuble, pos, rotY, ouvert: { lit } }
}

export const litDe = (m: Meuble) => m.ouvertures?.find((o) => o.genre === 'lit')?.id

/** Remet chaque matelas sur ce qui le porte. Sans porteur, il retombe au plancher et garde sa taille. */
export function suivreMatelas(instances: Instance[], v: Vehicule, materiaux: Materiau[]): Instance[] {
  if (!instances.some((i) => i.sur)) return instances
  let change = false
  const l = instances.map((i) => {
    if (!i.sur) return i
    const porteur = instances.find((x) => x.id === i.sur!.id)
    const n = porteur ? ajuster(i, porteur, instances, v, materiaux) : { ...i, sur: undefined, pos: [i.pos[0], 0, i.pos[2]] as V3 }
    if (n !== i) change = true
    return n
  })
  return change ? l : instances
}

/** Déplier le lit déplie son matelas, et inversement. */
export function plierEnsemble(instances: Instance[], etats: Record<string, Record<string, number>>): Record<string, Record<string, number>> {
  const r = { ...etats }
  for (const i of instances) {
    const porteur = i.sur && instances.find((x) => x.id === i.sur!.id), a = porteur && litDe(porteur.meuble), b = litDe(i.meuble)
    if (!porteur || !a || !b) continue
    const t = etats[porteur.id]?.[a] ?? etats[i.id]?.[b]
    if (t !== undefined) { r[porteur.id] = { ...r[porteur.id], [a]: t }; r[i.id] = { ...r[i.id], [b]: t } }
  }
  return r
}
