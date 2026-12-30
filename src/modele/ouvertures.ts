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

/** Chemin fait par un tiroir, dans le van, selon son ouverture. */
export function decalage(porteur: Instance, ouverture: string, etat: Etat | undefined = porteur.ouvert): V3 {
  const o = porteur.meuble.ouvertures?.find((x) => x.id === ouverture), t = etat?.[ouverture] ?? 0
  if (!o || t <= 0) return [0, 0, 0]
  const d = o.etapes.reduce((m, e) => matriceEtape(e, t).multiply(m), new Matrix4())
  return new Vector3().setFromMatrixPosition(d).applyAxisAngle(new Vector3(0, 1, 0), porteur.rotY * RAD).toArray() as V3
}

/** Les meubles là où on les voit : ce qui est rangé dans un tiroir ouvert est sorti avec lui. */
export function montees<T extends Instance>(instances: T[]): T[] {
  if (!instances.some((i) => i.dans)) return instances
  return instances.map((i) => {
    const p = i.dans && instances.find((x) => x.id === i.dans!.meuble)
    if (!p) return i
    const d = decalage(p, i.dans!.ouverture)
    return { ...i, pos: i.pos.map((x, a) => x + d[a]) as V3 }
  })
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

export type SensOuverture = 'gauche' | 'droite' | 'haut' | 'bas' | 'tiroir' | 'tiroirgauche' | 'tiroirdroite' | 'tiroirarriere'

const SENS_TIROIR: Partial<Record<SensOuverture, CoteBloc>> = { tiroir: 'avant', tiroirgauche: 'gauche', tiroirdroite: 'droite', tiroirarriere: 'arriere' }
/** Axe et signe d'un glissement vers un côté du meuble. */
const VERS: Record<CoteBloc, [Axe, 1 | -1]> = { avant: [2, 1], arriere: [2, -1], droite: [0, 1], gauche: [0, -1] }

/** Le même glissement vers un autre côté. */
export function glisserVers(o: Ouverture, cote: CoteBloc): Ouverture {
  const [axe, s] = VERS[cote]
  return { ...o, etapes: o.etapes.map((e, k) => (k ? e : { ...e, axe, valeur: s * Math.abs(e.valeur) })) }
}

/** Distance ou angle d'un mouvement simple, sans changer son sens. */
export const reglerCourse = (o: Ouverture, v: number): Ouverture => ({ ...o, etapes: o.etapes.map((e, k) => (k ? e : { ...e, valeur: Math.sign(e.valeur || 1) * v })) })

/** Ce que chaque latte d'un lit peigne garde sur ses appuis quand il est déplié. */
export const APPUI_PEIGNE = 150

/**
 * Lit peigne fait avec ses propres lattes : une sur deux coulisse dans sa longueur,
 * avec les autres pièces choisies (traverse et pieds). Renvoie la raison si c'est impossible.
 */
export function peigneSimple(pieces: Piece[]): Ouverture | string {
  if (pieces.some((p) => p.rot.some((r) => r))) return 'Le lit peigne se fait avec des pièces droites, sans rotation.'
  let groupe: Piece[] = [], L: 0 | 2 = 0
  for (const a of [0, 2] as const) {
    const q = 2 - a, long = pieces.filter((p) => p.genre !== 'equipement' && p.taille[a] > 1.5 * p.taille[q] && p.taille[a] > p.taille[1])
    for (const r of long) {
      const memes = long.filter((p) => Math.abs(p.pos[1] - r.pos[1]) < 1 && Math.abs(p.taille[1] - r.taille[1]) < 1 && Math.abs(p.pos[a] - r.pos[a]) < r.taille[a] / 3 && Math.abs(p.taille[a] - r.taille[a]) < r.taille[a] / 3)
      if (memes.length > groupe.length) { groupe = memes; L = a }
    }
  }
  const q = (2 - L) as 0 | 2
  if (groupe.length < 4) return 'Choisis au moins quatre lattes parallèles, posées à la même hauteur.'
  const lattes = [...groupe].sort((p, r) => p.pos[q] - r.pos[q]), jeux = lattes.slice(1).map((p, k) => p.pos[q] - lattes[k].pos[q] - lattes[k].taille[q])
  if (jeux.some((j) => j < 1)) return 'Laisse au moins 1 mm entre les lattes, sinon elles ne glissent pas l’une contre l’autre.'
  const autres = pieces.filter((p) => !groupe.includes(p))
  const touche = (p: Piece, r: Piece) => [0, 1, 2].every((a) => Math.min(p.pos[a] + p.taille[a], r.pos[a] + r.taille[a]) - Math.max(p.pos[a], r.pos[a]) > -0.6)
  const liees = (reste: number) => lattes.filter((p, k) => k % 2 === reste && autres.some((r) => touche(p, r))).length
  const reste = liees(0) > liees(1) ? 0 : 1, mobiles = lattes.filter((_, k) => k % 2 === reste)
  // Les lattes sortent du côté de la traverse et des pieds choisis avec elles.
  const milieu = (l: Piece[]) => l.reduce((s, p) => s + p.pos[L] + p.taille[L] / 2, 0) / l.length
  const signe = autres.length && milieu(autres) < milieu(lattes) ? -1 : 1
  const course = Math.floor(Math.min(...lattes.map((p) => p.taille[L])) - APPUI_PEIGNE)
  if (course < 100) return `Les lattes sont trop courtes : dépliées, elles doivent garder ${APPUI_PEIGNE} mm d’appui.`
  return { id: nouvelId('u'), nom: 'Lit', genre: 'lit', etapes: [{ pieces: [...mobiles, ...autres].map((p) => p.id), de: 0, a: 1, type: 'glisser', axe: L, pivot: [0, 0, 0], valeur: signe * course }] }
}

/** Ouverture d'un groupe de pièces : charnière sur un bord de la façade, ou tiroir qui sort vers l'avant. */
export function ouvertureSimple(pieces: Piece[], sens: SensOuverture, nom?: string): Ouverture {
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity]
  for (const p of pieces) for (const c of coins(p)) for (const a of [0, 1, 2]) { min[a] = Math.min(min[a], c[a]); max[a] = Math.max(max[a], c[a]) }
  const ids = pieces.map((p) => p.id)
  const base = { pieces: ids, de: 0, a: 1 }
  const id = nouvelId('u')
  const vers = SENS_TIROIR[sens]
  if (vers) {
    const [axe, s] = VERS[vers]
    return { id, nom: nom ?? 'Tiroir', genre: 'tiroir', etapes: [{ ...base, type: 'glisser', axe, pivot: [0, 0, 0], valeur: s * Math.round(max[axe] - min[axe]) }] }
  }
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

const ACTION: Record<GenreOuverture, string> = { porte: 'ne s’ouvre pas entièrement', tiroir: 'ne s’ouvre pas entièrement', couvercle: 'ne s’ouvre pas entièrement', lit: 'ne se déplie pas entièrement', table: 'ne se met pas en place' }

/** État d'une ouverture quand on dort : lits dépliés, planches remises dans le lit. */
export const etatNuit = (o: Ouverture): 0 | 1 => (o.genre === 'lit' ? 1 : 0)
/** Et le jour : lits repliés, planches sorties du lit. */
export const etatJour = (o: Ouverture): 0 | 1 => (o.genre === 'table' ? 1 : 0)

/** Portes, tiroirs et lits gênés par un autre meuble ou par le véhicule. */
export function controlerOuvertures(instances: Instance[], v: Vehicule): Alerte[] {
  const alertes: Alerte[] = []
  const fixes = new Map(instances.map((i) => {
    const mi = matriceInstance(i)
    return [i.id, i.meuble.pieces.map((p) => boite(mi.clone().multiply(matricePiece(p)), p.taille))]
  }))
  const c = v.chargement
  for (const j of instances) {
    if (dehors(j.meuble)) continue
    // Ce qui est rangé dans un tiroir s'ouvre une fois ce tiroir sorti.
    const porteur = j.dans && instances.find((x) => x.id === j.dans!.meuble)
    const sorti = porteur && instances.map((x) => (x.id === porteur.id ? { ...x, ouvert: { [j.dans!.ouverture]: 1 } } : x))
    const i = sorti ? montees(sorti).find((x) => x.id === j.id)! : j
    const autour = !sorti ? fixes : new Map(montees(sorti).filter((x) => x.id === porteur!.id || x.dans?.meuble === porteur!.id).map((x) => {
      const m = matriceInstance(x), mv = mouvements(x.meuble, x.id === porteur!.id ? x.ouvert : undefined)
      return [x.id, x.meuble.pieces.map((p) => boite(m.clone().multiply(mv.get(p.id) ?? new Matrix4()).multiply(matricePiece(p)), p.taille))]
    }))
    const mi = matriceInstance(i)
    for (const o of i.meuble.ouvertures ?? []) {
      const reste = o.genre === 'lit' || o.genre === 'table'
      const dedans = instances.filter((x) => x.dans?.meuble === i.id && x.dans.ouverture === o.id)
      const corps = dedans.length ? i.meuble.pieces.filter((p) => !o.etapes.some((e) => e.pieces.includes(p.id))).map((p) => boite(mi.clone().multiply(matricePiece(p)), p.taille)) : []
      const gene = (b: OBB) => instances.find((x) => x.id !== i.id && !x.sur && !dedans.includes(x) && (autour.get(x.id) ?? fixes.get(x.id)!).some((w) => w.intersectsOBB(b)))
      let obstacle = ''
      for (const t of [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1]) {
        const mv = mouvements(i.meuble, { [o.id]: t })
        for (const p of i.meuble.pieces) {
          const d = mv.get(p.id)
          // Un coussin plie et se soulève à la main : seule sa place finale compte.
          if (!d || obstacle || (t < 1 && reste && p.genre === 'equipement')) continue
          const mp = mi.clone().multiply(d).multiply(matricePiece(p))
          const b = boite(mp, p.taille)
          const voisin = gene(b)
          if (voisin) { obstacle = `« ${voisin.meuble.nom} »`; continue }
          for (const s of sommets(p)) {
            const q = s.applyMatrix4(mp)
            if (q.y > c.hauteur + 2) obstacle ||= 'le plafond'
            // Une porte ou un tiroir peut sortir par les portes du véhicule ; un lit doit tenir dedans.
            else if (reste && Math.abs(q.x) > largeurA(v, q.y) / 2 + 2) obstacle ||= 'la paroi'
            else if (reste && Math.abs(q.z) > c.longueur / 2 + 2) obstacle ||= 'le bout de la zone de chargement'
          }
        }
        const e = dedans.length && !obstacle ? new Vector3(...decalage(i, o.id, { [o.id]: t })) : null
        if (e) for (const x of dedans) for (const f of fixes.get(x.id)!) {
          const b = f.clone()
          b.center.add(e)
          const voisin = gene(b)
          if (voisin) obstacle ||= `« ${voisin.meuble.nom} », que touche « ${x.meuble.nom} »`
          else if (corps.some((w) => w.intersectsOBB(b))) obstacle ||= `« ${x.meuble.nom} », qui bute contre le meuble`
        }
        if (obstacle) break
      }
      if (obstacle) alertes.push({ instance: i.id, texte: `: « ${o.nom} » ${ACTION[o.genre]}, gêné par ${obstacle}` })
    }
  }
  return alertes
}
