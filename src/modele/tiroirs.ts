// Objets rangés dans un tiroir : où ils tiennent, et comment ils suivent le meuble qui les porte.
// La place enregistrée est toujours celle du tiroir fermé ; `montees` donne celle qu'on voit, tiroir ouvert compris.
import { Vector3 } from 'three'
import { instancesReelles } from './adaptation'
import { matriceInstance } from './controles'
import { coins } from './etirer'
import { dehors } from './exterieur'
import { decalage, montees } from './ouvertures'
import type { Dans, Instance, Meuble, Ouverture, Piece, Projet, V3 } from './types'

type Lieu = Pick<Projet, 'instances' | 'vehicule'>
interface Boite { min: V3; max: V3 }

const arrondi = (x: number) => Math.round(x * 10) / 10
const mm = (x: number) => Math.floor(x).toLocaleString('fr-FR')
const droite = (p: Piece) => p.rot.every((r) => Math.abs(r) < 1e-6)

/** Fond sur lequel on pose, dans un tiroir ; null si cette ouverture ne porte rien. */
export function fondDe(m: Meuble, o: Ouverture): Piece | null {
  if (o.genre !== 'tiroir' || !o.etapes.length || o.etapes.some((e) => e.type !== 'glisser')) return null
  const ids = new Set(o.etapes.flatMap((e) => e.pieces)), aire = (p: Piece) => p.taille[0] * p.taille[2]
  const plats = m.pieces.filter((p) => ids.has(p.id) && p.genre === 'panneau' && p.axe === 1 && droite(p))
  const max = Math.max(...plats.map(aire))
  // Un plan de travail peut couvrir tout le tiroir : le fond est en dessous.
  return plats.filter((p) => aire(p) > max * 0.6).sort((a, b) => a.pos[1] - b.pos[1])[0] ?? null
}

export interface Tiroir { dans: Dans; porteur: Instance; ouverture: Ouverture; fond: Piece }
/** Tiroirs du van où ranger un objet, tels qu'ils seront fabriqués. */
export function tiroirsDe(p: Lieu, sauf?: string): Tiroir[] {
  // Un meuble déjà plein, ou lui-même dans un tiroir, n'en porte pas d'autre.
  if (p.instances.some((i) => i.dans?.meuble === sauf && sauf)) return []
  return instancesReelles(p).filter((i) => i.id !== sauf && !i.dans && !dehors(i.meuble)).flatMap((porteur) => (porteur.meuble.ouvertures ?? []).flatMap((ouverture) => {
    const fond = fondDe(porteur.meuble, ouverture)
    return fond ? [{ dans: { meuble: porteur.id, ouverture: ouverture.id }, porteur, ouverture, fond }] : []
  }))
}

const boitePiece = (p: Piece): Boite => {
  const c = coins(p)
  return { min: [0, 1, 2].map((a) => Math.min(...c.map((q) => q[a]))) as V3, max: [0, 1, 2].map((a) => Math.max(...c.map((q) => q[a]))) as V3 }
}
const horizontale = (i: Pick<Instance, 'meuble'>, tour: number): [number, number] => {
  const a = (tour * Math.PI) / 180, [L, , P] = i.meuble.taille, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a))
  return [L * c + P * s, L * s + P * c]
}
const versLocal = (t: Instance, pos: V3) => new Vector3(...pos).applyMatrix4(matriceInstance(t).invert())
const versVan = (t: Instance, x: number, y: number, z: number): V3 => new Vector3(x, y, z).applyMatrix4(matriceInstance(t)).toArray().map(arrondi) as V3

/** Ce qui prend de la place autour du fond : parois du tiroir, corps du meuble, autres objets rangés. */
function encombres(p: Lieu, t: Tiroir, id: string): Boite[] {
  const autres = p.instances.filter((i) => i.id !== id && i.dans?.meuble === t.dans.meuble).map((i): Boite => {
    const c = versLocal(t.porteur, i.pos), [l, q] = horizontale(i, i.rotY - t.porteur.rotY)
    return { min: [c.x - l / 2, c.y, c.z - q / 2], max: [c.x + l / 2, c.y + i.meuble.taille[1], c.z + q / 2] }
  })
  return [...t.porteur.meuble.pieces.filter((x) => x.id !== t.fond.id).map(boitePiece), ...autres]
}

const JEU = 0.5
/** Place libre la plus proche de (x, z) pour une boîte l × q × h posée sur le fond ; null s'il n'y en a pas. */
function chercher(t: Tiroir, tout: Boite[], l: number, q: number, h: number, x: number, z: number): [number, number] | null {
  const f = boitePiece(t.fond), y = f.max[1]
  const gene = tout.filter((b) => b.max[1] > y + JEU && b.min[1] < y + h - JEU && b.max[0] > f.min[0] && b.min[0] < f.max[0] && b.max[2] > f.min[2] && b.min[2] < f.max[2])
  const places = (a: 0 | 2, t0: number, voulu: number) => {
    const min = f.min[a] + t0 / 2, max = f.max[a] - t0 / 2
    if (max < min - JEU) return []
    return [...new Set([Math.min(max, Math.max(min, voulu)), min, max, ...gene.flatMap((b) => [b.max[a] + t0 / 2, b.min[a] - t0 / 2])])].filter((c) => c >= min - JEU && c <= max + JEU)
  }
  let mieux = Infinity, res: [number, number] | null = null
  const zs = places(2, q, z)
  for (const cx of places(0, l, x)) for (const cz of zs) {
    const d = Math.hypot(cx - x, cz - z)
    if (d >= mieux || gene.some((b) => b.max[0] > cx - l / 2 + JEU && b.min[0] < cx + l / 2 - JEU && b.max[2] > cz - q / 2 + JEU && b.min[2] < cz + q / 2 - JEU)) continue
    mieux = d
    res = [cx, cz]
  }
  return res
}

export interface Rangement { pos: V3; rotY: number; dans: Dans }
/**
 * Range un objet dans un tiroir, au plus près de `voulu` (place dans le van, tiroir fermé), ou au milieu.
 * Il garde son orientation s'il le peut, sinon il est tourné d'un quart de tour. Renvoie une explication s'il ne tient pas.
 */
export function ranger(p: Lieu, i: Instance, t: Tiroir, voulu?: V3, tourner = true): Rangement | string {
  const f = boitePiece(t.fond), tout = encombres(p, t, i.id), h = i.meuble.taille[1]
  const but = voulu ? versLocal(t.porteur, voulu) : new Vector3((f.min[0] + f.max[0]) / 2, 0, (f.min[2] + f.max[2]) / 2)
  const tours = tourner ? [0, 90] : [0]
  for (const q of tours) {
    const c = chercher(t, tout, ...horizontale(i, i.rotY + q - t.porteur.rotY), h, but.x, but.z)
    if (c) return { pos: versVan(t.porteur, c[0], f.max[1], c[1]), rotY: (i.rotY + q) % 360, dans: t.dans }
  }
  // Pourquoi : trop haut, ou pas assez de place au sol.
  const tient = (haut: number) => tours.some((q) => chercher(t, tout, ...horizontale(i, i.rotY + q - t.porteur.rotY), haut, but.x, but.z))
  const nom = `« ${i.meuble.nom} » ne tient pas dans « ${t.ouverture.nom} »`
  if (tient(10)) {
    let bas = 10, haut = h
    while (haut - bas > 1) { const m = (bas + haut) / 2; if (tient(m)) bas = m; else haut = m }
    return `${nom} : il fait ${mm(h)} mm de haut, et il n’y a que ${mm(bas)} mm.`
  }
  const conseil = t.porteur.meuble.params?.contenu === undefined ? '' : ' Change la longueur ou le contenu du tiroir dans les options de ce meuble.'
  const [a, b] = plusGrandePlace(t, tout), [l, q] = [i.meuble.taille[0], i.meuble.taille[2]].sort((x, y) => y - x)
  return a < 30 || b < 30 ? `${nom} : il est déjà plein.${conseil}` : `${nom} : il lui faut ${mm(l)} × ${mm(q)} mm, et la plus grande place libre fait ${mm(Math.max(a, b))} × ${mm(Math.min(a, b))} mm.${conseil}`
}

/** Plus grand rectangle libre du fond. */
function plusGrandePlace(t: Tiroir, tout: Boite[]): [number, number] {
  const f = boitePiece(t.fond), y = f.max[1]
  const g = tout.filter((b) => b.max[1] > y + JEU && b.min[1] < y + 10 && b.max[0] > f.min[0] && b.min[0] < f.max[0] && b.max[2] > f.min[2] && b.min[2] < f.max[2])
  const lignes = (a: 0 | 2) => [...new Set([f.min[a], f.max[a], ...g.flatMap((b) => [b.min[a], b.max[a]])])].filter((x) => x >= f.min[a] && x <= f.max[a]).sort((x, w) => x - w)
  const xs = lignes(0), zs = lignes(2)
  let res: [number, number] = [0, 0]
  for (const x0 of xs) for (const x1 of xs) if (x1 > x0) for (const z0 of zs) for (const z1 of zs) {
    if (z1 <= z0 || (x1 - x0) * (z1 - z0) <= res[0] * res[1]) continue
    if (!g.some((b) => b.max[0] > x0 + JEU && b.min[0] < x1 - JEU && b.max[2] > z0 + JEU && b.min[2] < z1 - JEU)) res = [x1 - x0, z1 - z0]
  }
  return res
}

export const tiroirDe = (p: Lieu, d: Dans | undefined, sauf?: string) => (d ? tiroirsDe(p, sauf).find((t) => t.dans.meuble === d.meuble && t.dans.ouverture === d.ouverture) : undefined)

/** Tiroir où tombe un objet lâché à cette place du van : le sien, ou le plus haut de ceux qui sont ouverts. */
export function tiroirSous(p: Lieu, i: Instance, pos: V3): { tiroir: Tiroir; ecart: V3 } | null {
  if (dehors(i.meuble)) return null
  const l = tiroirsDe(p, i.id).flatMap((tiroir) => {
    const { porteur, ouverture, dans, fond } = tiroir
    const sien = i.dans?.meuble === dans.meuble && i.dans.ouverture === dans.ouverture
    if (!sien && ((porteur.ouvert?.[ouverture.id] ?? 0) <= 0.5 || pos[1] >= porteur.pos[1] + porteur.meuble.taille[1])) return []
    const ecart = decalage(porteur, ouverture.id)
    return surLeFond(tiroir, [pos[0] - ecart[0], 0, pos[2] - ecart[2]]) ? [{ tiroir, ecart, rang: sien ? Infinity : fond.pos[1] }] : []
  })
  return l.sort((a, b) => b.rang - a.rang)[0] ?? null
}
const surLeFond = (t: Tiroir, pos: V3) => {
  const q = versLocal(t.porteur, pos), f = boitePiece(t.fond)
  return q.x > f.min[0] && q.x < f.max[0] && q.z > f.min[2] && q.z < f.max[2]
}

/** Objet mené à la souris à cette place, telle qu'on la voit : il entre dans le tiroir ouvert qu'il survole, ou sort du sien. */
export function deposer(p: Lieu, i: Instance, vu: V3): { place: Pick<Instance, 'pos' | 'rotY' | 'dans'>; refus?: string } {
  const avant = montees(p.instances).find((x) => x.id === i.id)?.pos[1] ?? vu[1]
  if (Math.abs(vu[1] - avant) > 0.5) return { place: { pos: vu, rotY: i.rotY, dans: undefined } }
  const s = tiroirSous(p, i, vu), sien = !!s && s.tiroir.dans.meuble === i.dans?.meuble && s.tiroir.dans.ouverture === i.dans.ouverture
  const r = s && ranger(p, i, s.tiroir, vu.map((x, a) => x - s.ecart[a]) as V3, !sien)
  if (r && typeof r !== 'string') return { place: r }
  return { place: { pos: i.dans ? [vu[0], 0, vu[2]] : vu, rotY: i.rotY, dans: undefined }, refus: r || undefined }
}

/** Objets posés dans un tiroir encore fermé : ils en font partie dès qu'on l'ouvre. */
export function rattacher(p: Lieu, ouvre: Dans[], dit: (texte: string) => void): Instance[] {
  let instances = p.instances
  for (const o of ouvre) {
    const t = tiroirDe({ ...p, instances }, o)
    if (!t) continue
    const f = boitePiece(t.fond)
    for (const i of instances) {
      if (i.dans || i.id === o.meuble || dehors(i.meuble)) continue
      if (Math.abs(versLocal(t.porteur, i.pos).y - f.max[1]) > 60 || !surLeFond(t, i.pos)) continue
      if (!tiroirDe({ ...p, instances }, o, i.id)) continue
      const r = ranger({ ...p, instances }, i, t, i.pos, false)
      if (typeof r === 'string') { dit(r); continue }
      if (Math.hypot(r.pos[0] - i.pos[0], r.pos[2] - i.pos[2]) > 40) continue
      instances = instances.map((x) => (x.id === i.id ? { ...x, ...r } : x))
    }
  }
  return instances
}

/** Après un changement, les objets suivent le meuble qui les porte et restent dans leur tiroir. `dit` reçoit ce qu'il faut expliquer. */
export function suivre(avant: Lieu, apres: Lieu, dit: (texte: string) => void): Instance[] {
  if (!apres.instances.some((i) => i.dans)) return apres.instances
  const lieuAvant = new Map(avant.instances.map((i) => [i.id, i])), l = { ...apres }
  const change = (a: Instance | undefined, b: Instance) => !a || a.meuble !== b.meuble || a.rotY !== b.rotY || a.pos.some((x, k) => x !== b.pos[k]) || a.adapte !== b.adapte
  const poser = (n: Instance) => { l.instances = l.instances.map((x) => (x.id === n.id ? n : x)) }
  for (const { id } of apres.instances) {
    const i = l.instances.find((x) => x.id === id)!, vieux = lieuAvant.get(id)
    if (!i.dans) continue
    const porteur = l.instances.find((x) => x.id === i.dans!.meuble), ancien = lieuAvant.get(i.dans.meuble)
    const seul = { ...i, dans: undefined }
    if (!porteur) { poser({ ...seul, pos: [i.pos[0], 0, i.pos[2]] }); continue }
    const vientDEntrer = !vieux?.dans || vieux.dans.meuble !== i.dans.meuble || vieux.dans.ouverture !== i.dans.ouverture
    if (ancien && !vientDEntrer && change(ancien, porteur)) {
      const t0 = tiroirDe(avant, vieux!.dans)
      // Un tiroir ajouté ou retiré change les numéros : le nom départage.
      const possibles = tiroirsDe(l).filter((t) => t.dans.meuble === porteur.id)
      const t1 = t0 && (possibles.find((t) => t.dans.ouverture === t0.dans.ouverture && t.ouverture.nom === t0.ouverture.nom) ?? possibles.find((t) => t.ouverture.nom === t0.ouverture.nom))
      if (!t0 || !t1) { poser({ ...seul, pos: [i.pos[0], 0, i.pos[2]] }); dit(`« ${i.meuble.nom} » n’a plus de tiroir : il est posé au plancher.`); continue }
      const c = versLocal(t0.porteur, vieux!.pos), f0 = boitePiece(t0.fond), f1 = boitePiece(t1.fond)
      const suit: Instance = { ...i, dans: t1.dans, rotY: (((i.rotY === vieux!.rotY ? i.rotY + porteur.rotY - ancien.rotY : i.rotY) % 360) + 360) % 360,
        pos: versVan(t1.porteur, c.x + (f1.min[0] + f1.max[0] - f0.min[0] - f0.max[0]) / 2, f1.max[1], c.z + (f1.min[2] + f1.max[2] - f0.min[2] - f0.max[2]) / 2) }
      const r = ranger(l, suit, t1, suit.pos, false)
      // Trop serré désormais : il reste en place, et l'alerte de chevauchement le montre.
      if (typeof r === 'string') { poser(suit); dit(r) } else poser({ ...suit, ...r })
      continue
    }
    if (!change(vieux, i) && !vientDEntrer) continue
    const t = tiroirDe(l, i.dans, i.id)
    if (!t) { poser(seul); continue }
    // Remonté ou descendu à la main, il quitte le tiroir.
    if (vieux && !vientDEntrer && Math.abs(vieux.pos[1] - i.pos[1]) > 0.5) { const e = decalage(t.porteur, t.ouverture.id); poser({ ...seul, pos: i.pos.map((x, a) => arrondi(x + e[a])) as V3 }); continue }
    if (!surLeFond(t, i.pos)) { poser({ ...seul, pos: [i.pos[0], 0, i.pos[2]] }); continue }
    const r = ranger(l, i, t, i.pos, false)
    if (typeof r !== 'string') poser({ ...i, ...r })
    else { dit(r); poser(vieux ?? seul) }
  }
  return l.instances
}
