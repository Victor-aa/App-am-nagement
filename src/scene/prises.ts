// Prises du van en vraie grandeur : USB, allume-cigare et 230 V. La face visible regarde vers +Z.
import * as THREE from 'three'
import type { Piece, V3 } from '../modele/types'
import { bloc, objet, rond } from './garnitures'
import { metal, unie } from './matieres'

/** Rectangle à coins ronds, tracé dans `s`. */
function arrondi<T extends THREE.Path>(s: T, l: number, h: number, r: number, cx = 0, cy = 0): T {
  const x = l / 2, y = h / 2, k = Math.min(r, x - 0.001, y - 0.001)
  s.moveTo(cx - x + k, cy - y).lineTo(cx + x - k, cy - y)
  s.absarc(cx + x - k, cy - y + k, k, -Math.PI / 2, 0, false).absarc(cx + x - k, cy + y - k, k, 0, Math.PI / 2, false)
  s.absarc(cx - x + k, cy + y - k, k, Math.PI / 2, Math.PI, false).absarc(cx - x + k, cy - y + k, k, Math.PI, Math.PI * 1.5, false)
  return s
}
const cercle = <T extends THREE.Path>(s: T, r: number) => { s.absarc(0, 0, r, 0, Math.PI * 2, false); return s }

/** Plaque percée, d'épaisseur `e`, dont la face avant est à la profondeur `z`. */
function percee(contour: THREE.Shape, trous: THREE.Path[], e: number, z: number, m: THREE.Material, casse = 0.6) {
  contour.holes.push(...trous)
  const g = new THREE.ExtrudeGeometry(contour, { depth: e - casse, bevelEnabled: casse > 0, bevelThickness: casse, bevelSize: casse, bevelOffset: -casse, bevelSegments: 3, curveSegments: 28 })
  // Pas de biseau au dos, qui est caché : seule la face avant compte.
  g.translate(0, 0, z - e)
  return objet(g, m)
}

/** Boîtier : le fond plein, puis un cadre percé jusqu'à la profondeur `creux`. `retrait` laisse la place d'un enjoliveur. */
function boitier([L, H, P]: V3, r: number, creux: number, trou: THREE.Path, m: THREE.Material, retrait = 0) {
  const corps = objet(new THREE.ExtrudeGeometry(arrondi(new THREE.Shape(), L, H, r), { depth: P - creux, bevelEnabled: false, curveSegments: 10 }), m)
  corps.geometry.translate(0, 0, -P / 2)
  corps.add(percee(arrondi(new THREE.Shape(), L, H, r), [trou], creux - retrait, P / 2 - retrait, m, 1.4))
  return corps
}
/** Paroi intérieure d'un trou rond, et son fond. */
function puits(r: number, creux: number, z: number, paroi: THREE.Material, fond: THREE.Material) {
  const m = paroi.clone()
  m.side = THREE.BackSide
  return [objet(new THREE.CylinderGeometry(r, r, creux, 40, 1, true), m, [0, 0, z - creux / 2], [Math.PI / 2, 0, 0]), objet(new THREE.CircleGeometry(r, 40), fond, [0, 0, z - creux + 0.1])]
}

const NOIR = () => unie('#1b1e20', 0.42), MAT = () => unie('#111314', 0.75)

function usb(t: V3) {
  const k = Math.min(t[0], t[1]) / 60, z = t[2] / 2, R = 23 * k, creux = 9
  const corps = boitier(t, 8 * k, creux, cercle(new THREE.Path(), R), NOIR())
  corps.add(percee(cercle(new THREE.Shape(), R), [cercle(new THREE.Path(), R - 1.6)], creux, z, metal('alu'), 0.4))
  // Façade ronde en léger retrait, percée des deux vrais ports.
  const zf = z - 1.2, A: [number, number, number, number] = [13.2, 5.8, 0.6, 7.5], C: [number, number, number, number] = [9, 3.3, 1.65, -7.5]
  corps.add(percee(cercle(new THREE.Shape(), R - 1.6), [A, C].map(([l, h, r, y]) => arrondi(new THREE.Path(), l, h, r, 0, y)), 7, zf, unie('#24282b', 0.55), 0.25))
  corps.add(objet(new THREE.CircleGeometry(R - 1.6, 32), MAT(), [0, 0, zf - 6.9]))
  for (const [l, h, r, y] of [A, C]) corps.add(percee(arrondi(new THREE.Shape(), l + 0.5, h + 0.5, r + 0.25, 0, y), [arrondi(new THREE.Path(), l - 0.4, h - 0.4, r, 0, y)], 6.5, zf + 0.12, metal('inox'), 0))
  // Languettes : large et décalée vers le haut pour l'USB-A, fine et centrée pour l'USB-C.
  corps.add(bloc([11.2, 1.9, 5.6], unie('#e8eaea', 0.5), [0, A[3] + 1.2, zf - 4]))
  for (const x of [-3.6, -1.2, 1.2, 3.6]) corps.add(bloc([1.1, 0.2, 4.6], metal('laiton'), [x, A[3] + 0.2, zf - 3.6]))
  corps.add(bloc([6.6, 0.75, 5.4], unie('#2b2f31', 0.5), [0, C[3], zf - 3.9]))
  corps.add(rond(0.9, 0.5, unie('#4aa3ff', 0.2), [R - 7, 0, zf], [Math.PI / 2, 0, 0]))
  return corps
}

function allumeCigare(t: V3) {
  const k = Math.min(t[0], t[1]) / 60, z = t[2] / 2, creux = Math.min(32, t[2] - 5), r = 10.6
  const corps = boitier(t, 8 * k, creux, cercle(new THREE.Path(), r + 2.4), NOIR(), 1.2)
  // Bague qui dépasse à peine, douille métallique et contact central au fond.
  corps.add(percee(cercle(new THREE.Shape(), r + 7), [cercle(new THREE.Path(), r + 0.6)], 3, z, unie('#2a2e31', 0.3), 0.8))
  corps.add(...puits(r + 0.6, creux, z, metal('inox'), MAT()))
  corps.add(rond(4, 3, metal('laiton'), [0, 0, z - creux + 1.6], [Math.PI / 2, 0, 0]))
  for (const s of [-1, 1]) corps.add(bloc([1, 6, 12], metal('chrome'), [s * (r - 0.4), 0, z - 13], 0.4))
  return corps
}

function secteur(t: V3) {
  const k = Math.min(t[0], t[1]) / 80, z = t[2] / 2, creux = 15, R = 19.5
  const blanc = unie('#f1f0eb', 0.32)
  const corps = boitier(t, 6 * k, creux, cercle(new THREE.Path(), R), blanc, 1.4)
  // Enjoliveur, puits rond, deux alvéoles à 19 mm et la broche de terre au-dessus.
  corps.add(percee(arrondi(new THREE.Shape(), t[0] - 12 * k, t[1] - 12 * k, 4 * k), [cercle(new THREE.Path(), R)], 1.6, z, unie('#f7f6f2', 0.25), 0.4))
  corps.add(...puits(R, creux, z, blanc, blanc))
  const fond = z - creux + 0.2
  for (const s of [-1, 1]) corps.add(rond(3.6, 0.6, unie('#d9d7d0', 0.4), [s * 9.5, 0, fond], [Math.PI / 2, 0, 0]), rond(2.6, 0.8, unie('#0c0d0d', 0.9), [s * 9.5, 0, fond], [Math.PI / 2, 0, 0]))
  corps.add(rond(2.4, 11, metal('chrome'), [0, 10, fond + 5.5], [Math.PI / 2, 0, 0], 2.1))
  return corps
}

/** Dessin d'une prise dans son encombrement, ou null si la pièce n'en est pas une. */
export function dessinerPrise(p: Piece): THREE.Mesh | null {
  if (!/^prise/i.test(p.nom) || Math.min(...p.taille) < 30) return null
  if (/usb/i.test(p.nom)) return usb(p.taille)
  if (/allume-cigare/i.test(p.nom)) return allumeCigare(p.taille)
  if (/230 ?V/i.test(p.nom)) return secteur(p.taille)
  return null
}
