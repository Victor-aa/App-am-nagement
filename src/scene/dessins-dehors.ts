// Équipements extérieurs, dessinés en vraie grandeur dans leur encombrement. Le dehors est vers +Z pour un flanc, vers le haut pour le toit.
// Ce qui dépend du véhicule (découpe, contre-cadre, pieds) est ajouté par dehors3d.ts.
import * as THREE from 'three'
import type { V3 } from '../modele/types'
import { cellules, coque, doux, matiere, rect } from './appareils'
import { bloc, objet, rond } from './garnitures'
import { metal, unie } from './matieres'

const NOIR = '#1b2023'
const plastique = () => unie(NOIR, 0.5)
/** Verre ou acrylique teinté : on devine l'intérieur derrière les reflets. */
export const teinte = () => matiere('vitre teintée', () => new THREE.MeshPhysicalMaterial({ name: 'vitre', color: '#141d1f', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.55, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.7, side: THREE.DoubleSide, depthWrite: false }))
const vitrer = <T extends THREE.Mesh>(m: T) => { m.castShadow = false; m.renderOrder = 3; return m }

/** Contour arrondi, centré. */
export const contour = (l: number, h: number, r: number) => doux(new THREE.Shape(), rect(-l / 2, -h / 2, l / 2, h / 2), r)
/** Cadre de `b` de large, percé en son milieu. */
export function anneau(l: number, h: number, r: number, b: number) {
  const s = contour(l, h, r)
  s.holes.push(doux(new THREE.Path(), rect(-l / 2 + b, -h / 2 + b, l / 2 - b, h / 2 - b).reverse(), Math.max(4, r - b)))
  return s
}
const rayon = (l: number, h: number) => Math.min(82, l * 0.22, h * 0.22)

export function fenetreProjetable([L, H, P]: V3) {
  const r = rayon(L, H), cadre = coque(anneau(L, H, r, 24), P, 3, plastique())
  cadre.add(coque(anneau(L - 30, H - 30, r - 12, 9), Math.max(2, P - 3), 0.8, unie('#0c0e0f', 0.95), [0, 0, 0]))
  return cadre
}
export function vitre([L, H, P]: V3) {
  const r = rayon(L, H)
  const v = vitrer(coque(contour(L, H, r), P, Math.min(3, P * 0.35), teinte()))
  // Bord noir du vitrage, qui cache le joint, et ses deux poignées vues à travers.
  v.add(coque(anneau(L - 3, H - 3, r - 1.5, 30), P * 0.5, 0.4, unie('#0d1011', 0.22), [0, 0, -P * 0.12]))
  for (const s of [-1, 1]) v.add(bloc([54, 13, P * 0.5], unie('#15191b', 0.45), [s * L * 0.24, -H / 2 + 42, -P * 0.2], 3))
  return v
}
export function fenetreCoulissante([L, H, P]: V3) {
  const r = Math.min(60, rayon(L, H)), b = 24, cadre = coque(anneau(L, H, r, b), P, 3, plastique())
  const l = (L - 2 * b) / 2
  cadre.add(vitrer(coque(contour(l + 8, H - 2 * b + 4, Math.max(6, r - b)), 4, 0.6, teinte(), [l / 2, 0, 0])), bloc([14, H - 2 * b + 2, P * 0.7], plastique(), [0, 0, 0], 2))
  return cadre
}
export function vitreCoulissante([L, H, P]: V3) {
  const cadre = coque(anneau(L, H, 26, 13), P, 0.8, plastique())
  cadre.add(vitrer(coque(contour(L - 20, H - 20, 20), Math.min(4, P * 0.6), 0.5, teinte())))
  cadre.add(bloc([12, 52, P * 0.9], unie('#3a4347', 0.4), [L / 2 - 8, 0, 0], 3))
  return cadre
}
export function fenetreCollee([L, H, P]: V3) {
  const r = Math.min(70, rayon(L, H)), v = vitrer(coque(contour(L, H, r), P, Math.min(2.5, P * 0.35), teinte()))
  v.add(coque(anneau(L - 2, H - 2, r, 44), P * 0.7, 0.4, unie('#0b0d0e', 0.12), [0, 0, 0]))
  return v
}

/** Un cadre à plat : le contour se dessine dans le plan du toit. */
const aPlat = (s: THREE.Shape, h: number, r: number, m: THREE.Material, y = 0) => { const o = coque(s, h, r, m); o.geometry.rotateX(-Math.PI / 2); o.position.y = y; return o }
function percer(l: number, p: number, r: number, tl: number, tp: number) {
  const s = contour(l, p, r)
  s.holes.push(doux(new THREE.Path(), rect(-tl / 2, -tp / 2, tl / 2, tp / 2).reverse(), 16))
  return s
}
/** Même découpe que decoupeDe() dans exterieur.ts. */
export function lanterneauCadre([L, H, P]: V3) {
  const l = Math.min(400, L - 60), p = Math.min(400, P - 50), cadre = aPlat(percer(L, P, 28, l, p), H, Math.min(8, H * 0.3), unie('#eceeec', 0.42))
  cadre.add(aPlat(percer(l + 40, p + 40, 24, l + 8, p + 8), H * 0.5, 1, unie('#15191b', 0.8), H * 0.24))
  return cadre
}
export function dome([L, H, P]: V3) {
  const fume = matiere('dôme fumé', () => new THREE.MeshPhysicalMaterial({ name: 'vitre', color: '#2a3437', roughness: 0.07, transparent: true, opacity: 0.68, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.5, side: THREE.DoubleSide, depthWrite: false }))
  const pas = 26, g = new THREE.PlaneGeometry(L, P, pas, pas).rotateX(-Math.PI / 2), pos = g.getAttribute('position') as THREE.BufferAttribute
  const plein = (t: number) => (1 - Math.abs(t) ** 7) ** 0.45
  for (let i = 0; i < pos.count; i++) pos.setY(i, -H / 2 + 2 + (H - 2) * plein(Math.min(1, Math.abs(pos.getX(i)) / (L / 2))) * plein(Math.min(1, Math.abs(pos.getZ(i)) / (P / 2))))
  g.computeVertexNormals()
  const v = vitrer(objet(g, fume))
  v.add(aPlat(anneau(L - 1, P - 1, 26, 12), Math.min(8, H * 0.2), 1.5, unie('#1b2225', 0.45), -H / 2 + Math.min(4, H * 0.1)))
  return v
}

/** Coffre du store : un profil d'aluminium laqué, fermé par deux embouts. */
export function store([L, H, P]: V3) {
  const e = 26, s = new THREE.Shape(), r = Math.min(H, P) * 0.3
  // Dos plat contre la tôle ; dessus bombé.
  doux(s, [[-P / 2, -H / 2], [P / 2, -H / 2], [P / 2, H / 2 - r * 0.4], [P / 2 - r, H / 2], [-P / 2, H / 2]], r * 0.55)
  const profil = (long: number, m: THREE.Material, x: number) => {
    const g = new THREE.ExtrudeGeometry(s, { depth: long, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -long / 2).rotateY(-Math.PI / 2).scale(-1, 1, 1)
    // Le miroir remet l'avant du profil vers +Z ; il retourne aussi les faces.
    const p = g.getAttribute('position') as THREE.BufferAttribute, q = new THREE.Vector3(), w = new THREE.Vector3()
    for (let i = 0; i < p.count; i += 3) { q.fromBufferAttribute(p, i + 1); w.fromBufferAttribute(p, i + 2); p.setXYZ(i + 1, w.x, w.y, w.z); p.setXYZ(i + 2, q.x, q.y, q.z) }
    g.computeVertexNormals()
    // Un pli donne le bon sens : on vérifie que le profil regarde vers +Z.
    return objet(g, m, [x, 0, 0])
  }
  const laque = unie('#e8eae9', 0.32), corps = profil(L - 2 * e, laque, 0)
  for (const c of [-1, 1]) corps.add(profil(e, unie('#c9cecd', 0.45), c * (L / 2 - e / 2)))
  corps.add(bloc([L - 2 * e, 2, P * 0.5], unie('#8d9596', 0.5), [0, H * 0.18, P * 0.24], 0.8))
  return corps
}
export function storeBarre([L, H, P]: V3) {
  const b = bloc([L, H, P], unie('#e8eae9', 0.32), [0, 0, 0], 4)
  b.add(bloc([L - 4, 2.2, 1], unie('#7f8889', 0.6), [0, H * 0.22, P / 2 - 0.4]), bloc([L - 4, 2.2, 1], unie('#7f8889', 0.6), [0, -H * 0.3, P / 2 - 0.4]))
  return b
}

const alu = () => matiere('alu noir', () => new THREE.MeshStandardMaterial({ color: '#23282b', metalness: 0.35, roughness: 0.42 }))
export const HAUT_BARRE = 34
/** Écartement des pieds et des traverses d'une galerie, d'un bout à l'autre. */
export function traverses(P: number) { const n = Math.max(3, Math.round(P / 420) + 1); return Array.from({ length: n }, (_, k) => -P / 2 + 45 + ((P - 90) * k) / (n - 1)) }
export const pieds = (P: number) => { const t = traverses(P); return t.length > 5 ? [t[0], t[Math.floor(t.length / 2)], t[t.length - 1]] : [t[0], t[t.length - 1]] }

export function galerie([L, H, P]: V3) {
  const m = alu(), h = HAUT_BARRE, y = H / 2 - h / 2, corps = bloc([L - 30, h * 0.72, 44], m, [0, 0, 0], 8)
  const z = traverses(P)
  corps.geometry.translate(0, y - h * 0.14, z[0])
  for (const t of z.slice(1)) corps.add(bloc([L - 30, h * 0.72, 44], m, [0, y - h * 0.14, t], 8))
  for (const s of [-1, 1]) {
    corps.add(bloc([30, h, P], m, [s * (L / 2 - 15), y, 0], 9))
    for (const t of pieds(P)) corps.add(bloc([26, H - h * 0.6, 60], m, [s * (L / 2 - 15), -h * 0.3, t], 5))
  }
  // Déflecteur à l'avant, sous la première traverse.
  corps.add(objet(new THREE.BoxGeometry(L - 60, Math.max(8, (H - h) * 0.62), 3), unie('#171b1d', 0.55), [0, y - h * 0.5 - (H - h) * 0.3, P / 2 - 24], [-0.45, 0, 0]))
  return corps
}
export function barres([L, H, P]: V3) {
  const m = metal('alu'), h = Math.min(30, H * 0.5), y = H / 2 - h / 2, b = 60
  const barre = (z: number) => {
    const s = new THREE.Shape().absellipse(0, 0, b / 2, h / 2, 0, Math.PI * 2, false, 0), g = new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false, curveSegments: 28 }).translate(0, 0, -L / 2).rotateY(Math.PI / 2)
    const o = objet(g, m, [0, y, z])
    for (const c of [-1, 1]) o.add(bloc([12, h + 2 > H ? h : h + 2, b + 2 > P ? P : b], unie(NOIR, 0.5), [c * (L / 2 - 6), -1, 0], 4), bloc([70, H - h * 0.6, 46], unie(NOIR, 0.5), [c * (L / 2 - 75), -y - h * 0.3 + 0.01, 0], 6))
    return o
  }
  const a = barre(0)
  a.geometry.translate(0, y, -P / 2 + b / 2)
  a.position.set(0, 0, 0)
  for (const c of a.children) c.position.add(new THREE.Vector3(0, y, -P / 2 + b / 2))
  a.add(barre(P / 2 - b / 2))
  return a
}

/** Film mince : ses faces sont quadrillées pour épouser le toit. */
export function panneauSouple([L, H, P]: V3) {
  const nx = 14, nz = 28, corps = objet(new THREE.BoxGeometry(L, H, P, nx, 1, nz), unie('#1c2126', 0.4))
  corps.add(objet(new THREE.PlaneGeometry(L - 50, P - 50, nx, nz), cellules(L, P, true), [0, H / 2 + 0.6, 0], [-Math.PI / 2, 0, 0]))
  corps.add(bloc([110, 4.4, 80], plastique(), [0, H / 2, P / 2 - 60], 1.5))
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) corps.add(rond(5, 0.6, metal('zingue'), [sx * (L / 2 - 12), H / 2 + 0.3, sz * (P / 2 - 12)]))
  return corps
}
