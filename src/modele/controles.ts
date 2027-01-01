import { Matrix3, Matrix4, Vector3 } from 'three'
import { OBB } from 'three/addons/math/OBB.js'
import { malPose } from './exterieur'
import { contourTouche, profilDe, solidesPassages, sommets } from './formes'
import type { Instance, Piece, Vehicule } from './types'

const RAD = Math.PI / 180
const TOLERANCE = 1

export function matriceInstance(i: Instance): Matrix4 {
  const [L, , P] = i.meuble.taille
  return new Matrix4().makeTranslation(...i.pos)
    .multiply(new Matrix4().makeRotationY(i.rotY * RAD))
    .multiply(new Matrix4().makeTranslation(-L / 2, 0, -P / 2))
}

export function matricePiece(p: Piece): Matrix4 {
  const m = new Matrix4().makeTranslation(p.pos[0] + p.taille[0] / 2, p.pos[1] + p.taille[1] / 2, p.pos[2] + p.taille[2] / 2)
  return m.multiply(new Matrix4().makeRotationX(p.rot[0] * RAD)).multiply(new Matrix4().makeRotationY(p.rot[1] * RAD)).multiply(new Matrix4().makeRotationZ(p.rot[2] * RAD))
}

function boite(m: Matrix4, taille: [number, number, number]) {
  const demi = new Vector3(...taille).multiplyScalar(0.5).subScalar(TOLERANCE).max(new Vector3(0.1, 0.1, 0.1))
  return new OBB(new Vector3().setFromMatrixPosition(m), demi, new Matrix3().setFromMatrix4(m))
}

const boites = (i: Instance) => {
  const mi = matriceInstance(i)
  return i.meuble.pieces.map((p) => boite(mi.clone().multiply(matricePiece(p)), p.taille))
}

/** Largeur utile à une hauteur donnée (parois inclinées). */
export function largeurA(v: Vehicule, y: number): number {
  const pts = [...(v.chargement.profil ?? [])].sort((a, b) => a.hauteur - b.hauteur)
  if (pts.length < 2) return v.chargement.largeur
  if (y <= pts[0].hauteur) return pts[0].largeur
  for (let i = 1; i < pts.length; i++)
    if (y <= pts[i].hauteur) {
      const a = pts[i - 1], b = pts[i]
      return a.largeur + ((b.largeur - a.largeur) * (y - a.hauteur)) / (b.hauteur - a.hauteur || 1)
    }
  return pts[pts.length - 1].largeur
}

/** Largeur utile la plus étroite entre deux hauteurs. */
export function largeurEntre(v: Vehicule, y0: number, y1: number) {
  const hs = [y0, y1, ...(v.chargement.profil ?? []).map((p) => p.hauteur).filter((h) => h > y0 && h < y1)]
  return Math.min(...hs.map((h) => largeurA(v, h)))
}

/**
 * Largeur où adosser un meuble qui sera recoupé : au plus large, ou jusqu'à 20 mm en retrait de chaque côté si la paroi
 * est un peu bombée et que ce retrait suffit à garder un fond plat sur une bonne partie de la hauteur.
 */
export function largeurAppui(v: Vehicule, y0: number, y1: number) {
  const hs = [y0, y1, ...profilDe(v).map((p) => p.hauteur).filter((h) => h > y0 && h < y1)]
  const max = Math.max(...hs.map((h) => largeurA(v, h)))
  const largeurs = Array.from({ length: 41 }, (_, k) => largeurA(v, y0 + ((y1 - y0) * k) / 40))
  let mieux = { note: 0, retrait: 0 }
  for (let retrait = 0; retrait <= 20; retrait++) {
    const note = largeurs.filter((l) => l >= max - 2 * retrait).length / 41 - retrait / 100
    if (note > mieux.note + 1e-6) mieux = { note, retrait }
  }
  return max - 2 * mieux.retrait
}

/** Largeur dans laquelle un meuble posé doit tenir. */
export const largeurPour = (i: Pick<Instance, 'meuble' | 'adapte'>, y: number, v: Vehicule) =>
  i.adapte ? largeurAppui(v, y, y + i.meuble.taille[1]) - 2 * i.adapte.jeu : largeurEntre(v, y, y + i.meuble.taille[1])

export function boitesPassages(v: Vehicule): { centre: [number, number, number]; taille: [number, number, number] }[] {
  const r = v.passagesRoue
  if (!r) return []
  return [-1, 1].map((s) => ({
    centre: [s * (v.chargement.largeur / 2 - r.largeur / 2), r.hauteur / 2, r.z],
    taille: [r.largeur, r.hauteur, r.longueur],
  }))
}

export interface Alerte { instance: string; texte: string }

/** Hauteur du toit au-dessus du plancher de chargement. */
export const hauteurToit = (v: Vehicule) => Math.max(v.chargement.hauteur, v.dimensions.hauteur - v.chargement.position.y)

/** Longueur de toit plat devant la zone de chargement, et largeur du toit de chaque côté au-delà du plafond : ordres de grandeur. */
const AU_DESSUS_CABINE = 400, ARRONDI_TOIT = 60
const emprise = (i: Instance) => {
  const a = (i.rotY * Math.PI) / 180, demi = (Math.abs(Math.sin(a)) * i.meuble.taille[0] + Math.abs(Math.cos(a)) * i.meuble.taille[2]) / 2
  return { min: i.pos[2] - demi, max: i.pos[2] + demi }
}

/** Hauteurs où la forme de la zone de chargement change, du plancher au plafond. */
export function niveaux(v: Vehicule): number[] {
  const c = v.chargement, l = [...(c.profil ?? []), ...(c.recul ?? []), ...(c.penche ?? [])].map((p) => p.hauteur).filter((h) => h > 0 && h < c.hauteur)
  return [...new Set([0, ...l, c.hauteur])].sort((a, b) => a - b)
}

/** De combien la limite arrière avance à cette hauteur, sous une lunette inclinée. */
export const reculA = (v: Vehicule, y: number) => interpoler(v.chargement.recul, y)
/** De combien la limite avant recule à cette hauteur, contre un dossier penché. */
export const pencheA = (v: Vehicule, y: number) => interpoler(v.chargement.penche, y)

function interpoler(l: { hauteur: number; recul: number }[] = [], y: number): number {
  const pts = [...l].sort((a, b) => a.hauteur - b.hauteur)
  if (!pts.length || y <= pts[0].hauteur) return pts[0]?.recul ?? 0
  const k = pts.findIndex((p) => p.hauteur >= y)
  if (k < 0) return pts.at(-1)!.recul
  const a = pts[k - 1], b = pts[k]
  return a.recul + ((b.recul - a.recul) * (y - a.hauteur)) / (b.hauteur - a.hauteur || 1)
}

export function controler(instances: Instance[], v: Vehicule): Alerte[] {
  const alertes: Alerte[] = []
  const obbs = new Map(instances.map((i) => [i.id, boites(i)]))
  const passages = boitesPassages(v).map((b) => boite(new Matrix4().makeTranslation(...b.centre), b.taille))
  const roues = solidesPassages(v, 0)
  const toucheRoue = (i: Instance) => obbs.get(i.id)!.some((b, k) => {
    const p = i.meuble.pieces[k]
    return passages.some((w) => b.intersectsOBB(w)) && (!p.contour || contourTouche(matriceInstance(i).multiply(matricePiece(p)), p, roues))
  })
  const c = v.chargement
  for (const i of instances) {
    if (i.meuble.flanc) { for (const texte of malPose(i, v)) alertes.push({ instance: i.id, texte }); continue }
    const mi = matriceInstance(i)
    let haut = 0, long = 0, larg = 0, lunette = 0, dossier = 0
    for (const p of i.meuble.pieces) {
      const mp = mi.clone().multiply(matricePiece(p))
      for (const s of sommets(p)) {
        const q = s.applyMatrix4(mp)
        haut = Math.max(haut, q.y - c.hauteur)
        long = Math.max(long, Math.abs(q.z) - c.longueur / 2)
        larg = Math.max(larg, Math.abs(q.x) - largeurA(v, q.y) / 2)
        dossier = Math.max(dossier, q.z + pencheA(v, q.y) - c.longueur / 2)
        lunette = Math.max(lunette, reculA(v, q.y) - c.longueur / 2 - q.z)
      }
    }
    if (i.meuble.toit) {
      // Le toit est plus étroit que les parois : sa largeur utile est celle du haut du véhicule, tôle et arrondi en plus.
      // Il se prolonge au-dessus de la cabine.
      const e = emprise(i), b = Math.max(-c.longueur / 2 - e.min, e.max - c.longueur / 2 - AU_DESSUS_CABINE - (v.banquette?.relevee ? v.banquette.place : 0), larg - ARRONDI_TOIT)
      if (b > TOLERANCE) alertes.push({ instance: i.id, texte: `dépasse du bord du toit de ${Math.round(b)} mm` })
      continue
    }
    if (haut > TOLERANCE) alertes.push({ instance: i.id, texte: `dépasse du plafond de ${Math.round(haut)} mm` })
    if (v.banquette?.relevee && dossier > TOLERANCE) alertes.push({ instance: i.id, texte: `bute contre la banquette relevée, de ${Math.round(dossier)} mm` })
    else if (long > TOLERANCE) alertes.push({ instance: i.id, texte: `dépasse de la zone de chargement de ${Math.round(long)} mm en longueur` })
    // Plus bas que la vitre, l'arrière est droit : le dépassement est déjà annoncé au-dessus.
    else if (lunette > TOLERANCE) alertes.push({ instance: i.id, texte: `touche la vitre arrière, inclinée, de ${Math.round(lunette)} mm` })
    if (larg > TOLERANCE) alertes.push({ instance: i.id, texte: `traverse la paroi de ${Math.round(larg)} mm` })
    if (toucheRoue(i)) alertes.push({ instance: i.id, texte: 'touche un passage de roue' })
  }
  for (let a = 0; a < instances.length; a++)
    for (let b = a + 1; b < instances.length; b++)
      if (obbs.get(instances[a].id)!.some((x) => obbs.get(instances[b].id)!.some((y) => x.intersectsOBB(y))))
        alertes.push({ instance: instances[a].id, texte: `et « ${instances[b].meuble.nom} » se chevauchent` })
  return alertes
}
