import { Matrix3, Matrix4, Vector3 } from 'three'
import { OBB } from 'three/addons/math/OBB.js'
import { dehors } from './exterieur'
import { coins } from './etirer'
import { sommets } from './formes'
import { largeurA, matriceInstance, matricePiece, type Alerte } from './controles'
import type { Axe, CoteBloc, Etape, GenreOuverture, Instance, Meuble, Ouverture, Piece, V3, Vehicule } from './types'
import { nouvelId } from './types'

const RAD = Math.PI / 180

/** Avancement de chaque ouverture : 0 fermé, 1 ouvert. */
export type Etat = Record<string, number>

const doux = (t: number) => t * t * (3 - 2 * t)

function matriceEtape(e: Etape, t: number): Matrix4 {
  const k = doux(Math.min(1, Math.max(0, (t - e.de) / (e.a - e.de || 1))))
  if (e.type === 'glisser') {
    const d = new Vector3().setComponent(e.axe, e.valeur * k)
    return new Matrix4().makeTranslation(d)
  }
  const angle = e.valeur * k * RAD
  const r = new Matrix4()
  if (e.axe === 0) r.makeRotationX(angle)
  else if (e.axe === 1) r.makeRotationY(angle)
  else r.makeRotationZ(angle)
  const [x, y, z] = e.pivot
  return new Matrix4().makeTranslation(x, y, z).multiply(r).multiply(new Matrix4().makeTranslation(-x, -y, -z))
}

/** Déplacement des pièces mobiles, dans le repère du meuble. Les pièces immobiles sont absentes. */
export function mouvements(m: Meuble, etat: Etat | undefined): Map<string, Matrix4> {
  const res = new Map<string, Matrix4>()
  for (const o of m.ouvertures ?? []) {
    const t = etat?.[o.id] ?? 0
    if (t <= 0) continue
    for (const e of o.etapes) {
      const me = matriceEtape(e, t)
      for (const id of e.pieces) res.set(id, me.clone().multiply(res.get(id) ?? new Matrix4()))
    }
  }
  return res
}

export const toutOuvert = (m: Meuble): Etat => Object.fromEntries((m.ouvertures ?? []).map((o) => [o.id, 1]))

/** Côté du meuble par lequel s'ouvre une porte ou un tiroir, lu dans son mouvement et la place de sa façade. */
export function faceDe(m: Meuble, o: Ouverture): CoteBloc {
  const e = o.etapes[0]
  if (e.type === 'glisser') return e.axe === 0 ? (e.valeur < 0 ? 'gauche' : 'droite') : e.axe === 2 && e.valeur < 0 ? 'arriere' : 'avant'
  const ids = new Set(e.pieces), f = m.pieces.filter((p) => ids.has(p.id) && p.genre === 'panneau').sort((p, q) => Math.max(...q.taille) - Math.max(...p.taille))[0]
  if (!f || f.axe === 1 || o.genre !== 'porte') return 'avant'
  // La charnière est du côté visible du panneau.
  const dehors = e.pivot[f.axe] >= f.pos[f.axe] + f.taille[f.axe] / 2
  return f.axe === 0 ? (dehors ? 'droite' : 'gauche') : dehors ? 'avant' : 'arriere'
}

/** Dimensions hors tout dans un état donné. */
export function encombrementOuvert(m: Meuble, etat: Etat): V3 {
  const mv = mouvements(m, etat)
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  for (const p of m.pieces) for (const c of coins(p)) {
    const v = new Vector3(...c)
    const d = mv.get(p.id)
    if (d) v.applyMatrix4(d)
    v.toArray().forEach((x, a) => { min[a] = Math.min(min[a], x); max[a] = Math.max(max[a], x) })
  }
  return [0, 1, 2].map((a) => Math.round(max[a] - min[a])) as V3
}

export type SensOuverture = 'gauche' | 'droite' | 'haut' | 'bas' | 'tiroir'

/** Ouverture d'un groupe de pièces : charnière sur un bord de la façade, ou tiroir qui sort vers l'avant. */
export function ouvertureSimple(pieces: Piece[], sens: SensOuverture, nom?: string): Ouverture {
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity]
  for (const p of pieces) for (const c of coins(p)) for (const a of [0, 1, 2]) { min[a] = Math.min(min[a], c[a]); max[a] = Math.max(max[a], c[a]) }
  const ids = pieces.map((p) => p.id)
  const base = { pieces: ids, de: 0, a: 1 }
  const id = nouvelId('u')
  if (sens === 'tiroir')
    return { id, nom: nom ?? 'Tiroir', genre: 'tiroir', etapes: [{ ...base, type: 'glisser', axe: 2, pivot: [0, 0, 0], valeur: Math.round(max[2] - min[2]) }] }
  // Un panneau à plat est un couvercle : il se relève autour de son bord arrière.
  const aPlat = max[1] - min[1] < max[2] - min[2]
  if (aPlat && (sens === 'haut' || sens === 'bas'))
    return { id, nom: nom ?? 'Couvercle', genre: 'couvercle', etapes: [{ ...base, type: 'tourner', axe: 0, pivot: [min[0], max[1], min[2]], valeur: -85 }] }
  const pivot: V3 = [sens === 'droite' ? max[0] : min[0], sens === 'haut' ? max[1] : min[1], max[2]]
  const axe: Axe = sens === 'gauche' || sens === 'droite' ? 1 : 0
  return { id, nom: nom ?? 'Porte', genre: 'porte', etapes: [{ ...base, type: 'tourner', axe, pivot, valeur: sens === 'gauche' || sens === 'haut' ? -90 : 90 }] }
}

/** Retire des ouvertures les pièces qui n'existent plus. */
export function nettoyerOuvertures(m: Meuble): Meuble {
  if (!m.ouvertures?.length) return m
  const ids = new Set(m.pieces.map((p) => p.id))
  if (m.ouvertures.every((o) => o.etapes.every((e) => e.pieces.every((id) => ids.has(id))))) return m
  const ouvertures = m.ouvertures
    .map((o) => ({ ...o, etapes: o.etapes.map((e) => ({ ...e, pieces: e.pieces.filter((id) => ids.has(id)) })).filter((e) => e.pieces.length) }))
    .filter((o) => o.etapes.length)
  return { ...m, ouvertures }
}

const boite = (m: Matrix4, taille: V3) =>
  new OBB(new Vector3().setFromMatrixPosition(m), new Vector3(...taille).multiplyScalar(0.5).subScalar(2).max(new Vector3(0.1, 0.1, 0.1)), new Matrix3().setFromMatrix4(m))

const ACTION: Record<GenreOuverture, string> = { porte: 'ne s’ouvre pas entièrement', tiroir: 'ne s’ouvre pas entièrement', couvercle: 'ne s’ouvre pas entièrement', lit: 'ne se déplie pas entièrement' }

/** Portes, tiroirs et lits gênés par un autre meuble ou par le véhicule. */
export function controlerOuvertures(instances: Instance[], v: Vehicule): Alerte[] {
  const alertes: Alerte[] = []
  const fixes = new Map(instances.map((i) => {
    const mi = matriceInstance(i)
    return [i.id, i.meuble.pieces.map((p) => boite(mi.clone().multiply(matricePiece(p)), p.taille))]
  }))
  const c = v.chargement
  for (const i of instances) {
    if (dehors(i.meuble)) continue
    const mi = matriceInstance(i)
    for (const o of i.meuble.ouvertures ?? []) {
      let obstacle = ''
      for (const t of [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1]) {
        const mv = mouvements(i.meuble, { [o.id]: t })
        for (const p of i.meuble.pieces) {
          const d = mv.get(p.id)
          // Un coussin plie et se soulève à la main : seule sa place finale compte.
          if (!d || obstacle || (t < 1 && o.genre === 'lit' && p.genre === 'equipement')) continue
          const mp = mi.clone().multiply(d).multiply(matricePiece(p))
          const b = boite(mp, p.taille)
          // Un matelas se soulève à la main, ou suit le lit qui le porte.
          const voisin = instances.find((x) => x.id !== i.id && !x.sur && fixes.get(x.id)!.some((w) => w.intersectsOBB(b)))
          if (voisin) { obstacle = `« ${voisin.meuble.nom} »`; continue }
          for (const s of sommets(p)) {
            const q = s.applyMatrix4(mp)
            if (q.y > c.hauteur + 2) obstacle ||= 'le plafond'
            // Une porte ou un tiroir peut sortir par les portes du véhicule ; un lit doit tenir dedans.
            else if (o.genre === 'lit' && Math.abs(q.x) > largeurA(v, q.y) / 2 + 2) obstacle ||= 'la paroi'
            else if (o.genre === 'lit' && Math.abs(q.z) > c.longueur / 2 + 2) obstacle ||= 'le bout de la zone de chargement'
          }
        }
        if (obstacle) break
      }
      if (obstacle) alertes.push({ instance: i.id, texte: `: « ${o.nom} » ${ACTION[o.genre]}, gêné par ${obstacle}` })
    }
  }
  return alertes
}
