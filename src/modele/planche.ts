// Où poser une planche de lit : dans l'allée entre deux meubles de même hauteur, à fleur de leur dessus.
import { instancesReelles } from './adaptation'
import { boiteInstance } from './aimants'
import { controler } from './controles'
import { dehors } from './exterieur'
import type { Instance, Projet, V3 } from './types'

const VIDE = [200, 1100], HAUT = [150, 700], PROFONDEURS = [600, 500, 400, 300]
/** Écart de hauteur en dessous duquel deux dessus font un même lit. */
const NIVEAU = 10

export interface PlacePlanche { taille: V3; pos: V3; rotY: number }

/** Vide à combler, le plus long d'abord et en partant de l'avant ; `ou` : seulement celui qui contient ce point du plancher. */
export function videEntreMeubles(p: Projet, ou?: [number, number]): PlacePlanche | null {
  const l = instancesReelles(p).filter((i) => !dehors(i.meuble)), planche = (i: Instance) => i.meuble.ouvertures?.some((o) => o.genre === 'table')
  const boites = l.filter((i) => !planche(i)).map((i) => boiteInstance(i)).filter((b) => b.min[1] < 5 && b.max[1] >= HAUT[0] && b.max[1] <= HAUT[1])
  const vides: { a: 0 | 2; de: number; a1: number; u0: number; u1: number; h: number }[] = []
  for (const a of [0, 2] as const) for (const g of boites) for (const d of boites) {
    const large = d.min[a] - g.max[a], t = a === 0 ? 2 : 0
    const u0 = Math.max(g.min[t], d.min[t]), u1 = Math.min(g.max[t], d.max[t])
    if (large < VIDE[0] || large > VIDE[1] || Math.abs(g.max[1] - d.max[1]) > NIVEAU || u1 - u0 < 200) continue
    vides.push({ a, de: g.max[a], a1: d.min[a], u0, u1, h: Math.min(g.max[1], d.max[1]) })
  }
  vides.sort((x, y) => y.u1 - y.u0 - (x.u1 - x.u0) || x.a1 - x.de - (y.a1 - y.de))
  for (const v of vides) {
    const point = ou && (v.a === 0 ? ou : [ou[1], ou[0]])
    if (point && (point[0] < v.de || point[0] > v.a1 || point[1] < v.u0 || point[1] > v.u1)) continue
    const long = v.u1 - v.u0
    for (const P of long < PROFONDEURS[3] ? [Math.floor(long)] : PROFONDEURS.filter((x) => x <= long)) {
      const essais: number[] = []
      if (point) essais.push(Math.min(v.u1 - P / 2, Math.max(v.u0 + P / 2, point[1])))
      else for (let u = v.u1 - P / 2; u >= v.u0 + P / 2 - 0.5; u -= 10) essais.push(u)
      for (const u of essais) {
        const c = Math.round((v.de + v.a1) * 5) / 10, taille: V3 = [Math.floor(v.a1 - v.de + 0.01), Math.floor(v.h + 0.01), P]
        const pos: V3 = v.a === 0 ? [c, 0, u] : [u, 0, c], rotY = v.a === 0 ? 0 : 90
        // Une boîte pleine : rien ne doit se trouver sous la planche non plus.
        const plein: Instance = { id: '?', pos, rotY, meuble: { id: '?', nom: '\0', categorie: '', taille, quincaillerie: [], pieces: [{ id: '?', nom: '', genre: 'equipement', materiau: '', taille, pos: [0, 0, 0], rot: [0, 0, 0], axe: 1, fil: 'libre', decoupes: [] }] } }
        if (!controler([...l, plein], p.vehicule).some((x) => x.instance === '?' || x.texte.includes('\0'))) return { taille, pos, rotY }
      }
    }
  }
  return null
}
