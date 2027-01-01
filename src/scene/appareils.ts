// Appareils achetés, dessinés en vraie grandeur dans leur encombrement. La face visible regarde vers +Z. Aucune marque n'est dessinée.
import * as THREE from 'three'
import { CAISSON_FROID } from '../modele/equipements'
import type { Piece, V3 } from '../modele/types'
import { bloc, objet, rond, tour } from './garnitures'
import { metal, unie } from './matieres'
import * as d from './dessins-dehors'
import { dessinerPrise } from './prises'

type P2 = [number, number]
const AVANT: V3 = [Math.PI / 2, 0, 0], COTE: V3 = [0, 0, Math.PI / 2]
const SOMBRE = '#111415'

/* Formes */

/** Polygone dont chaque angle est arrondi. */
export function doux<T extends THREE.Path>(s: T, pts: P2[], r: number): T {
  const n = pts.length
  pts.forEach((b, i) => {
    const a = pts[(i + n - 1) % n], c = pts[(i + 1) % n]
    const la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), k = Math.min(r, la / 2.01, lc / 2.01)
    const p: P2 = [b[0] + ((a[0] - b[0]) * k) / la, b[1] + ((a[1] - b[1]) * k) / la], q: P2 = [b[0] + ((c[0] - b[0]) * k) / lc, b[1] + ((c[1] - b[1]) * k) / lc]
    if (i) s.lineTo(...p); else s.moveTo(...p)
    s.quadraticCurveTo(b[0], b[1], ...q)
  })
  s.closePath()
  return s
}
export const rect = (x0: number, y0: number, x1: number, y1: number): P2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]

/** Contour épaissi selon Z, centré, aux arêtes arrondies de `r`. */
export function coque(contour: THREE.Shape, p: number, r: number, m: THREE.Material, pos?: V3) {
  const b = Math.min(r, p / 2 - 0.5)
  const g = new THREE.ExtrudeGeometry(contour, { depth: p - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 5, curveSegments: 10 })
  g.translate(0, 0, b - p / 2)
  return objet(g, m, pos)
}
/** Tige qui suit des points. */
function tige(pts: V3[], r: number, m: THREE.Material, ferme = false, tension = 0.25) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), ferme, 'catmullrom', tension)
  return objet(new THREE.TubeGeometry(c, pts.length * 8, r, 10, ferme), m)
}
/** Bouchon à visser cranté, posé à la hauteur `y`. */
function bouchon(r: number, h: number, couleur: string, x: number, y: number, z = 0) {
  const m = unie(couleur, 0.42)
  const b = tour([[0, h], [r * 0.86, h], [r * 0.95, h - 1.2], [r * 0.97, h - 3], [r * 0.97, 0]], m)
  const n = Math.max(12, Math.round(r))
  for (let k = 0; k < n; k++) { const t = (k / n) * Math.PI * 2; b.add(objet(new THREE.BoxGeometry(r * 0.06, h * 0.72, (r * Math.PI) / n), m, [Math.cos(t) * r * 0.97, h * 0.4, Math.sin(t) * r * 0.97], [0, -t, 0])) }
  b.position.set(x, y, z)
  return b
}
const vis = (x: number, y: number, z: number, r = 3) => {
  const v = rond(r, 1.4, metal('zingue'), [x, y, z], AVANT)
  v.add(bloc([r * 1.3, 1.5, r * 0.3], unie(SOMBRE, 0.8), [0, 0.05, 0]))
  return v
}
/** Fentes d'aération sombres. */
const ouies = (n: number, l: number, h: number, pas: number, pos: V3, debout = false) =>
  Array.from({ length: n }, (_, k) => { const d = (k - (n - 1) / 2) * pas; return bloc(debout ? [h, l, 1.4] : [l, h, 1.4], unie(SOMBRE, 0.9), [pos[0] + (debout ? d : 0), pos[1] + (debout ? 0 : d), pos[2]], 0.6) })

const memo = new Map<string, THREE.Material>()
export function matiere<T extends THREE.Material>(cle: string, f: () => T): T {
  let m = memo.get(cle)
  if (!m) memo.set(cle, (m = f()))
  return m as T
}

/** Image dessinée une fois. Sans écran (essais automatiques), la couleur seule reste. */
function imprime(cle: string, l: number, h: number, dessiner: (g: CanvasRenderingContext2D, l: number, h: number) => void, options: THREE.MeshPhysicalMaterialParameters = {}) {
  return matiere(`image ${cle} ${l} ${h}`, () => {
    if (typeof document === 'undefined') return new THREE.MeshStandardMaterial({ color: '#dfe4e2', roughness: 0.5 })
    const c = document.createElement('canvas')
    c.width = l
    c.height = h
    const g = c.getContext('2d')
    if (g) dessiner(g, l, h)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    return new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.45, ...options })
  })
}
const texte = (g: CanvasRenderingContext2D, s: string, x: number, y: number, taille: number, couleur: string, gras = 600, place: CanvasTextAlign = 'left') => {
  g.fillStyle = couleur
  g.font = `${gras} ${taille}px "Segoe UI", system-ui, Arial, sans-serif`
  g.textAlign = place
  g.textBaseline = 'middle'
  g.fillText(s, x, y)
}
/** Étiquette plate, collée sur la face avant. */
const etiquette = (l: number, h: number, m: THREE.Material, pos: V3) => objet(new THREE.PlaneGeometry(l, h), m, pos)

/** Plastique laiteux d'un bidon, à travers lequel on devine le niveau. */
const laiteux = () => matiere('laiteux', () => new THREE.MeshPhysicalMaterial({ color: '#e9efee', roughness: 0.42, transparent: true, opacity: 0.56, clearcoat: 0.25, clearcoatRoughness: 0.5, side: THREE.DoubleSide, depthWrite: false }))
const liquide = (couleur: string) => matiere(`eau ${couleur}`, () => new THREE.MeshStandardMaterial({ color: couleur, roughness: 0.2, transparent: true, opacity: 0.75 }))
/** Bidon translucide : seul son contenu porte une ombre. */
const translucide = <T extends THREE.Mesh>(m: T) => { m.castShadow = false; m.renderOrder = 2; return m }

/* Eau */

/** Bidon moulé : épaulement avec bouchon à gauche, poignée prise dans la masse à droite. */
function jerrican([L, H, P]: V3, couleur: string, o: { robinet?: boolean } = {}) {
  const avance = o.robinet ? Math.min(34, P * 0.2) : 0, p = P - avance, r = Math.min(20, p * 0.16, L * 0.08)
  const haut = H / 2, epaule = haut - Math.min(36, H * 0.13), rb = Math.min(46, p * 0.31, L * 0.16), prise = Math.min(30, H * 0.09)
  const x1 = -L / 2 + rb * 2 + Math.min(24, L * 0.08)
  const contour = doux(new THREE.Shape(), [[-L / 2, -haut], [L / 2, -haut], [L / 2, haut - H * 0.05], [L / 2 - L * 0.06, haut], [x1 + L * 0.05, haut], [x1, epaule], [-L / 2, epaule]], r * 1.5)
  const g = x1 + L * 0.09, d = L / 2 - Math.max(24, L * 0.1), yt = haut - Math.min(27, H * 0.085)
  const poignee = d - g > 45 && r > 4
  if (poignee) contour.holes.push(doux(new THREE.Path(), rect(g, yt - prise, d, yt).reverse(), prise / 2))
  const corps = translucide(coque(contour, p - 6, r, laiteux()))
  corps.geometry.translate(0, 0, -avance / 2)
  const eau = (poignee ? yt - prise : epaule) - Math.max(10, H * 0.06)
  corps.add(coque(doux(new THREE.Shape(), rect(-L / 2 + 5, -haut + 5, L / 2 - 5, eau), r), p - 16, r * 0.8, liquide(couleur), [0, 0, -avance / 2]))
  // Nervures moulées, qui raidissent les deux grandes faces.
  const bas = -haut + H * 0.13, n = 3, zone = eau - bas - H * 0.05
  for (const s of [-1, 1]) for (let k = 0; k < n; k++) corps.add(translucide(bloc([L * 0.74, Math.min(16, H * 0.05), 7], matiere('relief', () => new THREE.MeshStandardMaterial({ color: '#eef3f2', roughness: 0.4, transparent: true, opacity: 0.28, depthWrite: false })), [0, bas + (zone * (k + 0.5)) / n, s * (p / 2 - 3.5) - avance / 2], 3)))
  corps.add(rond(rb * 0.86, 7, unie('#dfe6e5', 0.5), [-L / 2 + rb + r * 0.7, epaule + 3, -avance / 2]))
  corps.add(bouchon(rb, Math.min(24, haut - epaule - 6), '#24282a', -L / 2 + rb + r * 0.7, epaule + 5, -avance / 2))
  if (o.robinet) {
    const y = -haut + Math.min(48, H * 0.14), z = P / 2, m = unie('#f0f2f1', 0.35)
    corps.add(rond(17, 6, unie('#2b6f9a', 0.4), [0, y, z - avance + 1], AVANT), rond(9, avance - 6, m, [0, y, z - avance / 2 - 3], AVANT), rond(7.5, 24, m, [0, y - 8, z - 9]), bloc([34, 6, 9], unie('#2b6f9a', 0.4), [0, y + 13, z - 9], 2.5), rond(4, 10, unie('#2b6f9a', 0.4), [0, y + 8, z - 9]))
  }
  return corps
}

/** Bidon pliable : des soufflets empilés, une anse et un robinet. */
function souple([L, H, P]: V3, couleur: string) {
  const anse = Math.min(34, H * 0.16), h = H - anse, n = 6, e = h / n, bas = -H / 2
  const m = matiere('souple', () => new THREE.MeshPhysicalMaterial({ color: '#e3ecee', roughness: 0.25, transparent: true, opacity: 0.55, clearcoat: 0.4, side: THREE.DoubleSide, depthWrite: false }))
  const pts: P2[] = []
  for (let k = 0; k < n; k++) pts.push([k ? 0.93 : 0.86, k * e], [1, (k + 0.5) * e])
  pts.push([0.9, h])
  // Un pli tous les `e` : la section carrée arrondie se resserre puis s'élargit.
  const tours = 40, carre = (t: number) => { const c = Math.cos(t), s = Math.sin(t), q = (Math.abs(c) ** 5 + Math.abs(s) ** 5) ** (-1 / 5); return [c * q, s * q] }
  const nappe = (l: P2[], fx: number, fz: number) => {
    const pos: number[] = [], idx: number[] = []
    for (const [k, y] of l) for (let i = 0; i <= tours; i++) { const [c, s] = carre((i / tours) * Math.PI * 2); pos.push(c * k * fx, bas + y, s * k * fz) }
    for (let j = 0; j < l.length - 1; j++) for (let i = 0; i < tours; i++) { const a = j * (tours + 1) + i, b = a + tours + 1; idx.push(a, b, a + 1, b, b + 1, a + 1) }
    for (const [j, sens] of [[0, 1], [l.length - 1, -1]] as const) {
      const c = pos.length / 3
      pos.push(0, bas + l[j][1], 0)
      for (let i = 0; i < tours; i++) { const a = j * (tours + 1) + i; idx.push(...(sens > 0 ? [c, a, a + 1] : [c, a + 1, a])) }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    return g
  }
  const corps = translucide(objet(nappe(pts, L / 2, P / 2), m))
  corps.add(objet(nappe(pts.slice(0, -3), L / 2 - 4, P / 2 - 4), liquide(couleur)))
  const y = H / 2 - anse, rb = Math.min(27, L * 0.13)
  corps.add(bouchon(rb, Math.min(17, anse * 0.6), '#2b6f9a', -L * 0.22, y))
  corps.add(tige([[L * 0.02, y, 0], [L * 0.05, y + anse - 6, 0], [L * 0.32, y + anse - 6, 0], [L * 0.35, y, 0]], 5, unie('#2b6f9a', 0.45)))
  return corps
}

const nervure = () => matiere('nervure', () => new THREE.MeshPhysicalMaterial({ color: '#e6eceb', roughness: 0.45, transparent: true, opacity: 0.5, depthWrite: false }))
function reservoir([L, H, P]: V3, couleur: string) {
  const cap = Math.min(20, H * 0.12), h = H - cap, r = Math.min(26, h * 0.22), y = H / 2 - cap
  const corps = translucide(bloc([L - 6, h, P - 6], laiteux(), [0, 0, 0], r))
  corps.geometry.translate(0, -cap / 2, 0)
  corps.add(bloc([L - 20, h * 0.68, P - 20], liquide(couleur), [0, -H / 2 + 6 + h * 0.34, 0], r * 0.7))
  const n = Math.max(2, Math.round(L / 170))
  for (let k = 1; k < n; k++) for (const s of [-1, 1]) corps.add(translucide(bloc([16, h * 0.76, 7], nervure(), [(k / n - 0.5) * L, -cap / 2, s * (P / 2 - 3.5)], 3)))
  const rt = Math.min(62, P * 0.24, L * 0.16)
  corps.add(rond(rt * 1.12, 3, unie('#d5dcdb', 0.5), [L * 0.26, y + 1, 0]), bouchon(rt, cap - 3, '#24282a', L * 0.26, y + 2))
  // Mise à l'air libre sur le dessus, puisage et vidange en façade.
  corps.add(rond(9, cap - 4, unie('#2b6f9a', 0.4), [-L * 0.36, y + (cap - 4) / 2, -P * 0.2]))
  for (const x of [-0.38, -0.26]) corps.add(rond(11, 5, unie('#24282a', 0.5), [L * x, -H / 2 + Math.min(26, h * 0.3), P / 2 - 2.5], AVANT), rond(6, 6, unie('#0d0f10', 0.7), [L * x, -H / 2 + Math.min(26, h * 0.3), P / 2 - 2.6], AVANT))
  return corps
}
/** Réservoir rond, fait pour la place de la roue de secours. */
function reservoirRond([L, H, P]: V3, couleur: string) {
  const R = Math.min(L, P) / 2, cap = Math.min(20, H * 0.12), h = H - cap, b = -H / 2, r = Math.min(30, h * 0.2)
  const pts = (k: number, bas: number, haut: number): P2[] => [[0, haut], [k - r, haut], [k - r * 0.3, haut - r * 0.3], [k, haut - r], [k, bas + r], [k - r * 0.3, bas + r * 0.3], [k - r, bas], [0, bas]]
  const corps = translucide(tour(pts(R, b, b + h), laiteux()))
  corps.add(tour(pts(R - 9, b + 7, b + h * 0.7), liquide(couleur)))
  for (let k = 0; k < 8; k++) { const t = (k / 8) * Math.PI * 2; corps.add(translucide(objet(new THREE.BoxGeometry(R * 0.5, 5, 14), nervure(), [Math.cos(t) * R * 0.62, b + h + 1, Math.sin(t) * R * 0.62], [0, -t, 0]))) }
  corps.add(bouchon(Math.min(60, R * 0.24), cap - 2, '#24282a', 0, b + h + 1), rond(9, cap - 6, unie('#2b6f9a', 0.4), [R * 0.35, b + h + cap / 2 - 3, R * 0.25]))
  corps.scale.set(L / (2 * R), 1, P / (2 * R))
  return corps
}

/* Gaz */

const peinture = (couleur: string) => matiere(`peinture ${couleur}`, () => new THREE.MeshPhysicalMaterial({ color: couleur, roughness: 0.38, metalness: 0.15, clearcoat: 0.6, clearcoatRoughness: 0.25 }))
/** Bande imprimée autour d'un cylindre, le texte tourné vers +Z. */
function bande(r: number, h: number, y: number, titre: string, sous: string, fond: string) {
  const l = 1024, k = Math.max(64, Math.round((l * h) / (2 * Math.PI * r)))
  const m = imprime(`bande ${titre} ${sous} ${fond}`, l, k, (g) => {
    g.fillStyle = fond
    g.fillRect(0, 0, l, k)
    g.fillStyle = '#d9862f'
    g.fillRect(0, k * 0.84, l, k * 0.07)
    for (const x of [0, l / 2, l]) { texte(g, titre, x, k * 0.4, Math.min(k * 0.36, 50), '#f6f7f6', 700, 'center'); texte(g, sous, x, k * 0.4 + Math.min(k * 0.28, 44), Math.min(k * 0.15, 26), '#dfe6e8', 500, 'center') }
  }, { roughness: 0.35, metalness: 0.1, clearcoat: 0.5 })
  return objet(new THREE.CylinderGeometry(r, r, h, 48, 1, true), m, [0, y, 0])
}

function cartouche([L, H, P]: V3, nom: string) {
  const R = Math.min(L, P) / 2, b = -H / 2, vh = Math.min(15, H * 0.18), epaule = Math.min(R * 0.42, H * 0.3), y = H / 2 - vh, f = y - epaule
  const corps = tour([[0, y], ...bombe(R * 0.2, y, R * 0.985, f, 12), [R, f - 2], [R, f - 4], [R * 0.985, f - 5.5], [R * 0.985, b + 6], [R, b + 4.5], [R, b + 1.5], [R * 0.95, b], [R * 0.86, b + 1], [R * 0.8, b + 5], [0, b + 9]], peinture('#33505e'))
  corps.add(bande(R * 0.99, f - b - 14, (f + b) / 2, `GAZ ${/(\d+) ?g/.exec(nom)?.[1] ?? ''} g`, 'Butane et propane', '#33505e'))
  // Coupelle sertie et valve filetée.
  corps.add(tour([[0, 0], [R * 0.3, 0], [R * 0.3, 1.8], [R * 0.25, 3], [0, 3]], metal('zingue')))
  corps.children[1].position.y = y - 1
  corps.add(rond(5.6, vh - 1, metal('laiton'), [0, y + vh / 2, 0]))
  for (let k = 0; k < 4; k++) corps.add(objet(new THREE.TorusGeometry(5.6, 0.45, 5, 24), metal('laiton'), [0, y + vh * 0.4 + k * 1.7, 0], AVANT))
  return corps
}
function cartoucheLongue([L, H, P]: V3, nom: string) {
  const R = Math.min(L, P) / 2, b = -H / 2, cap = H * 0.13, y = H / 2 - cap, f = y - R * 0.34
  const corps = tour([[0, y], [R * 0.6, y], [R * 0.8, y - R * 0.1], [R * 0.96, f], [R, f - 1.5], [R, f - 4], [R * 0.965, f - 6], [R * 0.965, b + 6], [R, b + 4], [R, b + 1], [R * 0.93, b], [R * 0.8, b + 6], [0, b + 10]], metal('zingue'))
  corps.add(bande(R * 0.975, f - b - 14, (f + b) / 2, `GAZ ${/(\d+) ?g/.exec(nom)?.[1] ?? ''} g`, 'Butane', '#7c3b30'))
  corps.add(tour([[0, H / 2], [R * 0.56, H / 2], [R * 0.6, H / 2 - 2], [R * 0.64, y], [0, y]], unie('#c9402f', 0.38)))
  return corps
}

/** Quart d'ellipse, du sommet au flanc : `x0` et `x1` rayons, `y0` et `y1` hauteurs. */
const bombe = (x0: number, y0: number, x1: number, y1: number, n = 10): P2[] => Array.from({ length: n + 1 }, (_, k) => { const a = (k / n) * (Math.PI / 2); return [x0 + (x1 - x0) * Math.sin(a), y1 + (y0 - y1) * Math.cos(a)] })
/** Fût d'acier soudé : deux fonds bombés, une soudure au milieu, un pied. */
function fut(R: number, b: number, h: number, m: THREE.Material) {
  const d = Math.min(R * 0.5, h * 0.32), y = b + h
  const corps = tour([...bombe(0, y, R, y - d, 14), ...bombe(0, b + d * 0.1, R, b + d, 14).reverse()], m)
  corps.add(tour([[R * 0.74, b + d * 0.45], [R * 0.74, b + 1], [R * 0.7, b], [R * 0.67, b + 1], [R * 0.67, b + d * 0.4]], m))
  corps.add(objet(new THREE.TorusGeometry(R - 0.3, 1.4, 6, 60), m, [0, b + h * 0.5, 0], AVANT))
  return corps
}
function bouteillePetite([L, H, P]: V3) {
  const R = Math.min(L, P) / 2, anse = Math.min(48, H * 0.24), h = H - anse, m = peinture('#3b6a80'), corps = fut(R - 1.6, -H / 2, h, m), y = -H / 2 + h
  // Poignée en couronne, tenue par trois pattes.
  const ra = R * 0.5
  corps.add(objet(new THREE.TorusGeometry(ra, Math.min(6, anse * 0.16), 10, 40), m, [0, H / 2 - Math.min(6, anse * 0.16), 0], AVANT))
  for (let k = 0; k < 3; k++) { const t = (k / 3) * Math.PI * 2 + Math.PI / 6; corps.add(objet(new THREE.BoxGeometry(4, anse + 6, R * 0.24), m, [Math.cos(t) * ra, H / 2 - anse / 2 - 5, Math.sin(t) * ra], [0, -t, 0])) }
  corps.add(rond(R * 0.2, 6, metal('zingue'), [0, y + 1, 0]), rond(R * 0.12, anse * 0.55, metal('laiton'), [0, y + anse * 0.28, 0]))
  corps.add(etiquetteRonde(R, -H / 2, h, 'GAZ BUTANE', '#3b6a80'))
  return corps
}
/** Bande posée sur la partie droite du fût, sous sa soudure. */
const etiquetteRonde = (R: number, bas: number, h: number, t: string, fond: string) => { const d = Math.min(R * 0.5, h * 0.32), e = Math.min(h * 0.22, h / 2 - d - 3); return bande(R - 0.9, e, bas + h / 2 + e / 2 + 1.5, t, 'Tenir debout', fond) }
function bouteilleGrande([L, H, P]: V3) {
  const R = Math.min(L, P) / 2, col = Math.min(140, H * 0.27), h = H - col * 0.8, m = peinture('#41707f'), corps = fut(R - 1.6, -H / 2, h, m), y = -H / 2 + h
  // Collerette ouverte devant, qui protège le robinet et sert de poignée.
  const rc = R * 0.62, ouvert = 1.5
  const cm = matiere('collerette', () => { const c = peinture('#41707f').clone(); c.side = THREE.DoubleSide; return c })
  corps.add(objet(new THREE.CylinderGeometry(rc, rc, col, 40, 1, true, ouvert / 2, Math.PI * 2 - ouvert), cm, [0, H / 2 - col / 2 - 3, 0]))
  corps.add(tige(Array.from({ length: 17 }, (_, k): V3 => { const t = ouvert / 2 + (k / 16) * (Math.PI * 2 - ouvert); return [Math.sin(t) * rc, H / 2 - 4, Math.cos(t) * rc] }), 4, m, false, 0.5))
  corps.add(rond(R * 0.13, 10, metal('zingue'), [0, y + 2, 0]), rond(R * 0.07, col * 0.42, metal('laiton'), [0, y + col * 0.22, 0]), rond(R * 0.055, R * 0.3, metal('laiton'), [0, y + col * 0.24, R * 0.15], AVANT))
  corps.add(bouchon(R * 0.17, col * 0.14, '#1c2022', 0, y + col * 0.44))
  return corps
}
function bouteilleCube([L, H, P]: V3) {
  const h = H * 0.76, m = unie('#41707f', 0.45), corps = bloc([L, h, P], m, [0, 0, 0], Math.min(40, L * 0.14))
  corps.geometry.translate(0, -(H - h) / 2, 0)
  const y = -H / 2 + h, haut = H / 2
  const arche = doux(new THREE.Shape(), rect(-L * 0.42, y - 24, L * 0.42, haut), 34)
  arche.holes.push(doux(new THREE.Path(), rect(-L * 0.27, y + 4, L * 0.27, haut - Math.min(26, H * 0.075)).reverse(), 16))
  for (const s of [-1, 1]) corps.add(coque(arche, Math.min(34, P * 0.12), 8, m, [0, 0, s * P * 0.26]))
  corps.add(rond(L * 0.11, 16, metal('zingue'), [0, y + 6, 0]), rond(L * 0.055, 34, metal('laiton'), [0, y + 26, 0]))
  corps.add(bloc([L * 0.62, h * 0.42, 3], unie('#355d6a', 0.5), [0, -H / 2 + h * 0.48, P / 2 - 1], 1.4))
  corps.add(etiquette(L * 0.5, L * 0.16, imprime('cube', 512, 164, (g, a, b) => { g.fillStyle = '#355d6a'; g.fillRect(0, 0, a, b); texte(g, 'GAZ BUTANE', a / 2, b / 2, 70, '#f3f6f5', 700, 'center') }), [0, -H / 2 + h * 0.48, P / 2 + 0.8]))
  return corps
}

/* Cuisson */

/** Brûleur : couronne percée, chapeau, et support en fil d'acier. `y` est le dessus de la table, `haut` celui du support. */
function bruleur(x: number, z: number, r: number, y: number, haut: number) {
  const g = new THREE.Group(), h = haut - y, rb = Math.min(r * 0.42, 42)
  const coupelle = tour([[0, 1.2], [r * 0.72, 1.2], [r * 0.78, 2.2], [r * 0.82, 0.8], [r * 0.82, 0], [0, 0]], metal('inox'))
  coupelle.position.y = y + 0.3
  const base = tour([[0, h * 0.52], [rb * 0.82, h * 0.52], [rb * 0.98, h * 0.4], [rb, h * 0.16], [rb * 0.7, 0], [0, 0]], metal('alu'))
  base.position.y = y + 1
  const chapeau = tour([[0, h * 0.2], [rb * 0.7, h * 0.18], [rb * 0.84, h * 0.08], [rb * 0.84, 0], [0, 0]], unie('#17191a', 0.55))
  chapeau.position.y = y + h * 0.52
  g.add(coupelle, base, chapeau)
  for (let k = 0; k < 20; k++) { const t = (k / 20) * Math.PI * 2; g.add(objet(new THREE.BoxGeometry(1.2, h * 0.16, 2), unie('#0c0d0e', 0.9), [Math.cos(t) * rb, y + h * 0.36, Math.sin(t) * rb], [0, -t, 0])) }
  g.position.set(x, 0, z)
  return g
}
/** Grille en fonte ou en fil au-dessus d'un feu. */
function grille(x: number, z: number, l: number, p: number, y: number, haut: number, e = 5) {
  const g = new THREE.Group(), m = unie('#1a1c1d', 0.6), a = l / 2, b = p / 2
  g.add(tige([[-a, y + e, -b], [a, y + e, -b], [a, y + e, b], [-a, y + e, b]], e * 0.55, m, true, 0.06))
  for (let k = 0; k < 4; k++) {
    const t = (k * Math.PI) / 2, c = Math.round(Math.cos(t)), s = Math.round(Math.sin(t)), R = c ? a : b, q = Math.min(l, p) * 0.13
    g.add(tige([[c * R, y + e, s * R], [c * R * 0.92, haut - e / 2, s * R * 0.92], [c * (R + q) / 2, haut - e / 2, s * (R + q) / 2], [c * q, haut - e / 2, s * q]], e / 2, m, false, 0.12))
  }
  g.position.set(x, 0, z)
  return g
}
function bouton(x: number, y: number, z: number, r: number, vers: 'avant' | 'haut', h = 14) {
  const b = tour([[0, h], [r * 0.8, h], [r * 0.9, h - 1.2], [r * 0.96, 2], [r, 0], [0, 0]], unie('#1b1e20', 0.4))
  b.add(bloc([r * 0.22, 1, r * 1.4], unie('#e6e9e8', 0.5), [0, h - 0.1, -r * 0.1], 0.3))
  b.position.set(x, y, z)
  if (vers === 'avant') b.rotation.x = Math.PI / 2
  return b
}

function rechaud([L, H, P]: V3, pliable = false) {
  const n = L > P * 1.4 ? 2 : 1, table = pliable ? H * 0.42 : H * 0.6, haut = pliable ? H * 0.68 : H, b = -H / 2, y = b + table
  const corps = bloc([L, table - 9, P - 16], unie('#2f3a3f', 0.42), [0, 0, 0], Math.min(9, table * 0.2))
  corps.geometry.translate(0, b + 7 + (table - 9) / 2, -8)
  corps.add(bloc([L - 10, 3, P - 28], metal('inox'), [0, y - 1.5, -8], 1.4))
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) corps.add(rond(9, 8, unie(SOMBRE, 0.9), [sx * (L / 2 - 22), b + 4, sz * (P / 2 - 32) - 6]))
  const r = Math.min(P * 0.34, (L / n) * 0.36)
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * (L - 16)
    corps.add(bruleur(x, -P * 0.06, r, y, b + haut), grille(x, -P * 0.06, r * 2, r * 2, y, b + haut), bouton(x, b + 7 + (table - 9) / 2, P / 2 - 17, Math.min(17, table * 0.32), 'avant', 15))
  }
  if (pliable) {
    // Pare-vent : un volet au dos et deux sur les côtés.
    const h = H - table, m = unie('#2f3a3f', 0.42)
    corps.add(bloc([L - 6, h, 2.4], m, [0, y + h / 2 - 1, -P / 2 + 4], 1))
    for (const s of [-1, 1]) corps.add(bloc([2.4, h * 0.94, P * 0.8], m, [s * (L / 2 - 2), y + h * 0.47 - 1, -P * 0.06], 1))
  } else for (const s of [-1, 1]) corps.add(tige([[s * (L / 2 - 1.5), b + table * 0.5, -P * 0.2], [s * (L / 2 + 0.5), b + table * 0.5, 0], [s * (L / 2 - 1.5), b + table * 0.5, P * 0.12]], 2, metal('zingue')))
  return corps
}
/** Petit réchaud rond à quatre pieds, relié à la bouteille par un tuyau. */
function rechaudRond([L, H, P]: V3) {
  const R = Math.min(L, P) / 2, b = -H / 2, corps = tour([[0, b + H * 0.3], [R * 0.52, b + H * 0.3], [R * 0.6, b + H * 0.24], [R * 0.6, b + H * 0.12], [0, b + H * 0.12]], metal('inox'))
  corps.add(bruleur(0, 0, R * 0.7, b + H * 0.3, H / 2))
  for (let k = 0; k < 4; k++) {
    const t = (k * Math.PI) / 2, c = Math.cos(t), s = Math.sin(t)
    corps.add(tige([[c * R * 0.5, b + H * 0.2, s * R * 0.5], [c * R * 0.84, b + H * 0.16, s * R * 0.84], [c * (R - 4), b + 3.5, s * (R - 4)]], 3.4, metal('zingue')))
    corps.add(tige([[c * (R - 4), b + 3.5, s * (R - 4)], [c * (R - 5), H / 2 - 4, s * (R - 5)], [c * R * 0.6, H / 2 - 2.6, s * R * 0.6], [c * R * 0.2, H / 2 - 2.6, s * R * 0.2]], 2.6, metal('zingue'), false, 0.12))
  }
  corps.add(rond(4, R * 0.35, metal('laiton'), [R * 0.72, b + H * 0.22, 0], COTE))
  return corps
}
/** Réchaud de table : le feu à gauche, le logement de la cartouche à droite. */
function rechaudCartouche([L, H, P]: V3) {
  const b = -H / 2, table = H * 0.66, y = b + table, corps = bloc([L, table - 8, P - 12], unie('#20262a', 0.38), [0, 0, 0], 14)
  corps.geometry.translate(0, b + 8 + (table - 8) / 2, -6)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) corps.add(rond(10, 9, unie(SOMBRE, 0.9), [sx * (L / 2 - 26), b + 4.5, sz * (P / 2 - 32) - 4]))
  const lf = L * 0.68, xf = -L / 2 + lf / 2 + 6, xc = L / 2 - (L - lf) / 2 - 2, r = Math.min(lf, P) * 0.4
  corps.add(bloc([lf - 10, 3, P - 30], metal('inox'), [xf, y, -6], 1.4), bruleur(xf, -6, r, y + 1, H / 2), grille(xf, -6, r * 2, r * 2, y + 1, H / 2, 6))
  // Trappe bombée du logement, avec sa charnière et son loquet.
  const rc = (L - lf) * 0.42, trappe = objet(new THREE.CylinderGeometry(rc, rc, P - 34, 28, 1, false, 0, Math.PI), unie('#2b3338', 0.35), [xc, y - 4, -6])
  trappe.rotation.set(Math.PI / 2, 0, Math.PI / 2, 'ZXY')
  trappe.scale.set(0.5, 1, 1)
  corps.add(trappe, bouton(xc, b + 8 + (table - 8) / 2, P / 2 - 15, Math.min(19, table * 0.3), 'avant', 13))
  return corps
}
/** Plaque encastrée : seul le dessus dépasse du plan de travail. */
function plaque([L, H, P]: V3, n: number) {
  const b = -H / 2, saillie = Math.min(34, H * 0.34), y = H / 2 - saillie
  const verre = matiere('verre noir', () => new THREE.MeshPhysicalMaterial({ color: '#0f1214', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05 }))
  const corps = bloc([L, 6, P], verre, [0, 0, 0], 2.6)
  corps.geometry.translate(0, y - 3, 0)
  corps.add(bloc([L - 44, y - 6 - b, P - 44], metal('zingue'), [0, (b + y - 6) / 2, 0], 4))
  const bande = Math.min(78, n === 1 ? P * 0.24 : L * 0.16)
  const zones: [number, number, number][] = n === 1 ? [[0, -bande / 2, Math.min(L, P - bande) * 0.42]]
    : n === 2 ? [-1, 1].map((s) => [-bande / 2 + s * (L - bande) * 0.25, 0, Math.min((L - bande) * 0.23, P * 0.42)])
      : [[-bande / 2 - (L - bande) * 0.25, P * 0.02, (L - bande) * 0.23], [-bande / 2 + (L - bande) * 0.25, -P * 0.23, P * 0.21], [-bande / 2 + (L - bande) * 0.25, P * 0.24, P * 0.21]]
  zones.forEach(([x, z, r], k) => {
    corps.add(bruleur(x, z, r * 0.95, y, H / 2), grille(x, z, r * 2, r * 2, y, H / 2, 7))
    corps.add(n === 1 ? bouton(0, y, P / 2 - bande / 2, 18, 'haut', saillie * 0.62) : bouton(L / 2 - bande / 2, y, (k - (n - 1) / 2) * Math.min(80, P * 0.26), Math.min(18, bande * 0.3), 'haut', saillie * 0.62))
  })
  return corps
}

/* Froid */

const ecran = (t: string) => imprime(`ecran ${t}`, 256, 96, (g, l, h) => { g.fillStyle = '#0b0e10'; g.fillRect(0, 0, l, h); texte(g, t, l / 2, h / 2 + 3, 56, '#8fd8ff', 600, 'center') }, { roughness: 0.15, clearcoat: 1 })

function frigo([L, H, P]: V3) {
  const pp = Math.min(46, P * 0.12), bas = Math.min(74, H * 0.12), corps = bloc([L, H, P - pp - 4], unie('#2b3134', 0.5), [0, 0, 0], 5)
  corps.geometry.translate(0, 0, -(pp + 4) / 2)
  const zf = P / 2, hp = H - bas - 5, yp = H / 2 - hp / 2 - 1
  corps.add(bloc([L - 14, H - 14, 8], unie(SOMBRE, 0.95), [0, 0, zf - pp - 3]))
  // Porte pleine avec un cadre, et une poignée creusée sur le bord.
  const porte = bloc([L - 2, hp, pp - 4], unie('#3a4246', 0.36), [0, yp, zf - 4 - (pp - 4) / 2], 6)
  const face = coque(doux(new THREE.Shape(), rect(-L / 2 + 13, yp - hp / 2 + 13, L / 2 - 13, yp + hp / 2 - 13), 8), 6, 2, unie('#454e53', 0.3), [0, 0, zf - 4.2])
  corps.add(porte, face)
  const hg = Math.min(170, hp * 0.36), xg = L / 2 - 38
  corps.add(bloc([26, hg, 5], unie('#0d1011', 0.7), [xg, yp, zf - 2.6], 2.4), bloc([7, hg - 8, 5], metal('alu'), [xg + 10, yp, zf - 1.4], 2.2))
  corps.add(bloc([L - 6, bas - 4, pp * 0.5], unie('#1d2224', 0.55), [0, -H / 2 + bas / 2, zf - pp * 0.62], 3), ...ouies(Math.max(3, Math.round(bas / 11)), L * 0.68, 3, 7, [0, -H / 2 + bas / 2, zf - pp * 0.37]))
  corps.add(etiquette(46, 17, ecran('5 °C'), [-L / 2 + 52, yp + hp / 2 - 34, zf - 1]))
  return corps
}
function glaciere([L, H, P]: V3) {
  const hc = Math.min(92, H * 0.2), pied = 9, m = unie('#5d676b', 0.55), corps = bloc([L - 22, H - hc - pied - 3, P - 20], m, [0, 0, 0], 20)
  corps.geometry.translate(0, (pied - hc - 3) / 2, 0)
  const yc = H / 2 - hc, n = L > 800 ? 2 : 1, noir = unie('#23292c', 0.5), bas = -H / 2 + pied
  corps.add(bloc([L - 30, 6, P - 28], unie(SOMBRE, 0.95), [0, yc - 1.5, 0]))
  for (let k = 0; k < n; k++) {
    const l = L / n - (n > 1 ? 3 : 0), x = ((k + 0.5) / n - 0.5) * L
    corps.add(bloc([l, hc, P], noir, [x, yc + hc / 2, 0], 16), bloc([l - 70, 5, P - 74], unie('#30383c', 0.6), [x, H / 2 - 1.6, 0], 2.2))
    corps.add(bloc([74, 34, 9], unie('#15191b', 0.4), [x, yc - 2, P / 2 - 5.5], 4), bloc([46, 5, 4], metal('alu'), [x, yc + 5, P / 2 - 1.8], 1.8))
  }
  // Angles renforcés, façade de commande, grille du compresseur et poignées.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) corps.add(bloc([34, H - hc - pied - 24, 34], noir, [sx * (L / 2 - 22), (yc + bas) / 2 - 2, sz * (P / 2 - 21)], 12), rond(14, pied + 4, unie(SOMBRE, 0.9), [sx * (L / 2 - 50), -H / 2 + (pied + 4) / 2, sz * (P / 2 - 44)]))
  const y = yc - Math.min(62, H * 0.16)
  corps.add(bloc([Math.min(150, L * 0.3), 46, 6], unie('#15191b', 0.35), [-L * 0.2, y, P / 2 - 9], 2.8), etiquette(50, 19, ecran('4 °C'), [-L * 0.2 - 28, y, P / 2 - 5.8]))
  for (const k of [0, 1]) corps.add(rond(6.5, 2, unie('#3a4347', 0.4), [-L * 0.2 + 26 + k * 24, y, P / 2 - 5.6], AVANT))
  corps.add(...ouies(7, Math.min(110, L * 0.2), 4, 11, [L * 0.23, (yc + bas) / 2 - 12, P / 2 - 9.6]))
  for (const s of [-1, 1]) {
    const a = P * 0.2, x = s * (L / 2 - 11), yh = yc - Math.min(46, H * 0.12)
    corps.add(tige([[x, yh, -a], [s * (L / 2 - 5), yh - 3, -a * 0.8], [s * (L / 2 - 5), yh - 3, a * 0.8], [x, yh, a]], 5, noir, false, 0.2))
  }
  return corps
}

/* Glacière à tiroir : chaque fonction dessine une pièce du meuble. Formes relevées sur les photos du vendeur, sans son logo. */

const laque = () => unie('#1b1d1f', 0.42)
/** Tôle pliée, sans arrondi : les pièces voisines se raccordent sans joint. */
const toleFroid = (t: V3) => bloc(t, laque())
/** Compartiment du compresseur, avec ses grilles et sa prise à l'arrière. */
function dosFroid([L, H, P]: V3) {
  // Le caisson du compresseur dépasse derrière la caisse, plus étroit et plus bas qu'elle. Ses grilles sont sur ses deux flancs, son dos est plein.
  const { largeur: l, hauteur: h, profondeur: p } = CAISSON_FROID, caisse = P - p, y = -H / 2 + h / 2, zc = -P / 2 + p / 2
  const corps = bloc([L, H, caisse], laque())
  corps.geometry.translate(0, 0, P / 2 - caisse / 2)
  corps.add(bloc([l, h, p], laque(), [0, y, zc]))
  for (const s of [-1, 1]) {
    for (const dz of [-1, 1]) for (let k = 0; k < 14; k++) corps.add(bloc([1.4, 4, 44], unie('#050606', 0.95), [s * l / 2, y - h * 0.36 + k * h * 0.055, zc + 8 + dz * 26], 0.6))
    for (const v of [-0.3, -0.38]) corps.add(rond(4, 2, metal('zingue'), [s * L / 2, v * H, P / 2 - 24], COTE))
  }
  corps.add(bloc([44, 26, 3], unie(SOMBRE, 0.7), [l * 0.3, y - h * 0.25, -P / 2 + 0.5], 1.2))
  return corps
}
/** Couvercle plat, et bandeau avancé qui porte les commandes à gauche. */
function dessusFroid([L, H, P]: V3) {
  const lip = 58, corps = bloc([L - 10, H, P - 20], laque())
  corps.geometry.translate(0, 0, -10)
  corps.add(bloc([L, H, lip], unie('#1b1d1f', 0.36), [0, 0, P / 2 - lip / 2], 9))
  const l = 176, h = 25
  corps.add(bloc([l + 4, h + 3, 3], unie('#08090a', 0.18), [-L / 2 + 22 + l / 2, 0, P / 2 - 1], 1.2))
  corps.add(etiquette(l, h, imprime('commandes froid', 1408, 200, (g, a, b) => {
    g.fillStyle = '#08090a'
    g.fillRect(0, 0, a, b)
    g.lineWidth = 7
    g.strokeStyle = '#e9eeef'
    const cercle = (x: number) => { g.beginPath(); g.arc(x, b / 2, 56, 0, Math.PI * 2); g.stroke() }
    for (const x of [100, 340, 1040, 1290]) cercle(x)
    g.beginPath(); g.arc(100, b / 2 + 4, 24, -Math.PI * 0.3, Math.PI * 1.3); g.stroke()
    g.beginPath(); g.moveTo(100, b / 2 - 32); g.lineTo(100, b / 2); g.stroke()
    g.beginPath(); g.arc(340, b / 2, 18, 0, Math.PI * 2); g.stroke()
    for (let k = 0; k < 8; k++) { const t = (k * Math.PI) / 4; g.beginPath(); g.moveTo(340 + Math.cos(t) * 24, b / 2 + Math.sin(t) * 24); g.lineTo(340 + Math.cos(t) * 34, b / 2 + Math.sin(t) * 34); g.stroke() }
    for (const x of [1040, 1290]) { g.beginPath(); g.moveTo(x - 27, b / 2); g.lineTo(x + 27, b / 2); g.stroke() }
    g.beginPath(); g.moveTo(1040, b / 2 - 27); g.lineTo(1040, b / 2 + 27); g.stroke()
    texte(g, '4 °C', 690, b / 2 + 6, 118, '#bfe6ff', 600, 'center')
    g.fillStyle = '#4db4ff'
    for (const x of [480, 900]) { g.beginPath(); g.arc(x, b / 2 - 28, 11, 0, Math.PI * 2); g.fill() }
  }, { roughness: 0.18, clearcoat: 1 }), [-L / 2 + 22 + l / 2, 0, P / 2 + 0.7]))
  return corps
}
/** Façade : poignée creusée au milieu, sous un loquet argenté, et deux fines rainures. */
function facadeFroid([L, H, P]: V3) {
  const l = 98, h = 66, haut = H / 2 - 22, contour = doux(new THREE.Shape(), rect(-L / 2, -H / 2, L / 2, H / 2), 9)
  contour.holes.push(doux(new THREE.Path(), rect(-l / 2, haut - h, l / 2, haut).reverse(), 5))
  const corps = coque(contour, P, 5, unie('#1b1d1f', 0.4))
  corps.add(bloc([l + 8, h + 8, 6], unie('#0c0d0e', 0.6), [0, haut - h / 2, -P / 2 + 7]))
  const creux = bloc([l - 2, 5, P - 10], unie('#141617', 0.5), [0, haut - h + 11, 0], 2)
  creux.rotation.x = 0.5
  const loquet = bloc([l - 5, 28, 8], metal('alu'), [0, haut - 17, P / 2 - 5], 3)
  loquet.rotation.x = -0.12
  corps.add(creux, loquet, bloc([l - 22, 1.6, 1.4], unie('#6f777a', 0.5), [0, haut - 22, P / 2 - 0.8]))
  for (const y of [-H * 0.14, -H * 0.27]) corps.add(bloc([L - 6, 1.6, 1], unie('#050606', 0.9), [0, y, P / 2 - 0.3]))
  corps.add(bloc([34, 3, 12], unie(SOMBRE, 0.8), [0, H / 2 - 1, 0], 1))
  return corps
}
/** Bac isolé blanc, deux séparations en fil et une glissière de chaque côté. */
function bacFroid([L, H, P]: V3) {
  const g = 11, l = L - 2 * g, e = 25, h = H, blanc = unie('#eef1f1', 0.38), b = -H / 2, fond = 36
  const corps = bloc([l, fond, P], blanc)
  corps.geometry.translate(0, b + fond / 2, 0)
  for (const s of [-1, 1]) {
    corps.add(bloc([e, h - fond, P], blanc, [s * (l / 2 - e / 2), b + fond + (h - fond) / 2, 0], 3))
    corps.add(bloc([g - 2, 45, P], metal('zingue'), [s * (l / 2 + (g - 2) / 2), -H * 0.05, 0], 1.5), bloc([2, 20, P - 8], unie('#3b4144', 0.5), [s * (l / 2 + g - 1.6), -H * 0.05, 0]))
    for (let k = 0; k < 4; k++) corps.add(bloc([2, h * 0.36, 5], unie('#d5dbdb', 0.5), [s * (l / 2 - e - 0.4), h * 0.18, P * (k * 0.2 - 0.3)], 0.8))
  }
  // Le devant du bac est la face intérieure de la façade.
  corps.add(bloc([l - 2 * e, h - fond, 1.5], blanc, [0, b + fond + (h - fond) / 2, P / 2 - 1]), bloc([l - 2 * e + 4, h - fond, e], blanc, [0, b + fond + (h - fond) / 2, -P / 2 + e / 2], 3))
  const fil = unie('#f7f9f9', 0.3), a = l / 2 - e - 5, bas = b + fond + 4, y = H / 2 - 16
  for (const z of [-0.1, 0.2]) {
    corps.add(tige([[-a, bas, P * z], [-a, y, P * z], [a, y, P * z], [a, bas, P * z]], 2.2, fil, true, 0.03))
    for (let k = 1; k < 8; k++) corps.add(rond(1.5, y - bas, fil, [-a + (2 * a * k) / 8, (bas + y) / 2, P * z]))
  }
  return corps
}

/* Électricité */

function batterie([L, H, P]: V3, nom: string) {
  const borne = Math.min(16, H * 0.09), h = H - borne, couvercle = Math.min(34, h * 0.17), y = H / 2 - borne, m = unie('#22282b', 0.5)
  const corps = bloc([L, h - couvercle - 1.5, P], m, [0, 0, 0], 6)
  corps.geometry.translate(0, -H / 2 + (h - couvercle - 1.5) / 2, 0)
  corps.add(bloc([L - 5, 5, P - 5], unie(SOMBRE, 0.95), [0, y - couvercle - 0.8, 0]), bloc([L, couvercle, P], unie('#2b3236', 0.45), [0, y - couvercle / 2, 0], 6))
  // Nervures aux deux bouts, et poignées de corde rabattues.
  for (const s of [-1, 1]) for (let k = -2; k <= 2; k++) corps.add(bloc([2.4, h * 0.5, P * 0.07], m, [s * (L / 2 - 0.4), -H / 2 + h * 0.36, k * P * 0.17], 1))
  const xb = L / 2 - Math.min(30, L * 0.13), zb = P / 2 - Math.min(34, P * 0.24)
  for (const [s, c] of [[-1, '#b3261e'], [1, '#101314']] as const) {
    corps.add(rond(Math.min(14, P * 0.11), borne * 0.45, unie(c, 0.45), [s * xb, y + borne * 0.2, zb]), rond(Math.min(8, P * 0.07), borne * 0.75, metal('laiton'), [s * xb, y + borne * 0.37, zb]))
    corps.add(objet(new THREE.CylinderGeometry(5, 5, borne * 0.3, 6), metal('zingue'), [s * xb, H / 2 - borne * 0.15, zb]))
    corps.add(tige([[s * (L / 2 - 14), y - 1, -P * 0.3], [s * (L / 2 - 16), y + borne * 0.5, -P * 0.16], [s * (L / 2 - 16), y + borne * 0.5, P * 0.02], [s * (L / 2 - 14), y - 1, P * 0.12]], Math.min(3.6, borne * 0.28), unie('#111415', 0.85)))
  }
  const ah = /([\d,]+) ?Ah/.exec(nom)?.[1], l = L * 0.78, he = (h - couvercle) * 0.62, px = 768, py = Math.round((px * he) / l)
  corps.add(etiquette(l, he, imprime(`batterie ${ah}`, px, py, (g) => {
    g.fillStyle = '#e9edeb'
    g.fillRect(0, 0, px, py)
    g.fillStyle = '#2e7d5b'
    g.fillRect(0, 0, px, py * 0.2)
    texte(g, 'LITHIUM LiFePO4', 34, py * 0.105, py * 0.12, '#ffffff', 700)
    texte(g, ah ? `${ah} Ah` : 'Batterie', 34, py * 0.47, py * 0.3, '#1d2426', 700)
    texte(g, ah ? `12,8 V   ${Math.round(Number(ah.replace(',', '.')) * 12.8)} Wh` : '12,8 V', 36, py * 0.76, py * 0.125, '#4a5559', 500)
    texte(g, '−', px * 0.93, py * 0.46, py * 0.3, '#1d2426', 700, 'center')
    texte(g, '+', px * 0.8, py * 0.46, py * 0.3, '#b3261e', 700, 'center')
  }), [0, -H / 2 + (h - couvercle) * 0.5, P / 2 + 0.3]))
  return corps
}

/** Régulateur ou chargeur : radiateur à ailettes, capot, bornier et voyants. */
function boitier([L, H, P]: V3) {
  const fond = P * 0.34, m = metal('alu'), corps = bloc([L, H * 0.94, 4], m, [0, 0, 0], 1.6)
  corps.geometry.translate(0, 0, -P / 2 + 2)
  const n = Math.max(7, Math.round(L / 9))
  for (let k = 0; k < n; k++) corps.add(bloc([2.2, H * 0.88, fond - 4], m, [((k + 0.5) / n - 0.5) * L * 0.94, 0, -P / 2 + 4 + (fond - 4) / 2]))
  const zc = P / 2 - (P - fond) / 2, bas = Math.min(30, H * 0.22), capot = '#33424a'
  corps.add(bloc([L * 0.98, H - bas, P - fond], unie(capot, 0.42), [0, bas / 2, zc], Math.min(7, P * 0.12)))
  // Bornier en retrait : une vis par borne.
  corps.add(bloc([L * 0.94, bas - 1, (P - fond) * 0.72], unie('#15191b', 0.55), [0, -H / 2 + bas / 2, zc - (P - fond) * 0.14], 2))
  const b = Math.max(4, Math.min(8, Math.round(L / 24))), z = P / 2 - (P - fond) * 0.28
  for (let k = 0; k < b; k++) { const x = ((k + 0.5) / b - 0.5) * L * 0.86; corps.add(bloc([(L * 0.86) / b - 3, bas * 0.62, 1.4], unie('#2f8a55', 0.5), [x, -H / 2 + bas * 0.5, z], 0.6), vis(x, -H / 2 + bas * 0.56, z + 1, Math.min(3.4, L / b / 6))) }
  corps.add(bloc([L * 0.5, H * 0.3, 1], unie('#283339', 0.35), [-L * 0.14, bas / 2 + H * 0.1, P / 2 - 0.2], 0.4))
  for (const [k, c] of ['#54c17a', '#e3a63a', '#5aa9e6'].entries()) corps.add(rond(Math.min(2.4, H * 0.02), 1, unie(c, 0.25), [L * 0.3, bas / 2 + H * (0.18 - k * 0.09), P / 2 + 0.1], AVANT))
  return corps
}

function convertisseur([L, H, P]: V3, nom: string) {
  const m = metal('noir'), corps = bloc([L * 0.94, H * 0.86, P - 12], unie('#30373a', 0.45), [0, 0, 0], 3)
  corps.geometry.translate(0, 0, -1)
  const n = Math.max(8, Math.round(L / 14))
  for (let k = 0; k < n; k++) corps.add(bloc([3, H, P - 16], m, [((k + 0.5) / n - 0.5) * L * 0.9, 0, -1], 1))
  corps.add(bloc([L, H, 5], unie('#262c2f', 0.5), [0, 0, P / 2 - 5.5], 2), bloc([L, H, 5], unie('#262c2f', 0.5), [0, 0, -P / 2 + 3], 2))
  // Façade : prise 230 V à gauche, interrupteur, voyant et ouïes du ventilateur.
  const z = P / 2 - 3, k = Math.min(1, (H - 6) / 48), prise = new THREE.Group()
  prise.add(rond(22, 3, unie('#f1f0eb', 0.35), [0, 0, 1], AVANT), rond(18.5, 1, unie('#dddbd3', 0.5), [0, 0, 2.2], AVANT))
  for (const s of [-1, 1]) prise.add(rond(2.7, 0.6, unie('#0c0d0d', 0.9), [s * 9.5, 0, 2.8], AVANT))
  prise.add(rond(2.3, 1.2, metal('chrome'), [0, 10, 2.4], AVANT))
  prise.scale.set(k, k, 1)
  prise.position.set(-L * 0.3, 0, z)
  corps.add(prise, bloc([18 * k, 26 * k, 4], unie('#b3261e', 0.4), [-L * 0.06, 0, z + 0.8], 1.8), rond(2.6, 1.6, unie('#54c17a', 0.25), [L * 0.04, H * 0.18, z + 0.4], AVANT))
  corps.add(...ouies(Math.max(5, Math.round((L * 0.28) / 8)), H * 0.55, 3, 8, [L * 0.28, 0, z - 0.2], true))
  const w = /(\d+) ?W/.exec(nom)?.[1]
  if (w) corps.add(etiquette(L * 0.13, L * 0.045, imprime(`onduleur ${w}`, 256, 88, (g, a, b) => { g.fillStyle = '#262c2f'; g.fillRect(0, 0, a, b); texte(g, `${w} W`, a / 2, b / 2, 62, '#e6eaea', 600, 'center') }), [L * 0.04, -H * 0.16, z + 0.2]))
  return corps
}

function tableau([L, H, P]: V3) {
  const corps = bloc([L * 0.92, H * 0.9, P - 14], unie('#1b1f21', 0.6), [0, 0, 0], 3), z = P / 2 - 7
  corps.geometry.translate(0, 0, -7)
  corps.add(bloc([L, H, 5], unie('#262c2f', 0.38), [0, 0, z - 2.5], 2.2))
  const l = Math.min(L * 0.13, H * 0.3), h = H * 0.42
  for (let k = 0; k < 6; k++) {
    const x = ((k + 0.5) / 6 - 0.5) * L * 0.9
    corps.add(bloc([l, h, 3], unie('#0f1213', 0.6), [x, H * 0.06, z + 0.6], 1.4))
    const b = bloc([l - 4, h - 5, 6], unie('#2f373b', 0.32), [x, H * 0.06, z + 2.6], 1.8)
    b.rotation.x = k < 3 ? 0.09 : -0.09
    corps.add(b, bloc([l * 0.4, 2.2, 1], unie(k < 3 ? '#54c17a' : '#3b4549', 0.3), [x, H * 0.06 + h * 0.3, z + (k < 3 ? 6 : 6.4)], 0.4), bloc([l, H * 0.08, 0.8], unie('#dfe5e4', 0.5), [x, -H * 0.27, z + 0.2], 0.3))
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) corps.add(vis(sx * (L / 2 - 7), sy * (H / 2 - 7), z + 0.3, 2.6))
  return corps
}

/** Cellules d'un panneau solaire ; `noir` : le fond ne se voit pas entre elles. */
export function cellules(L: number, P: number, noir = false) {
  const nx = Math.max(2, Math.round(L / 172)), nz = Math.max(3, Math.round(P / 172))
  return imprime(`cellules ${nx} ${nz} ${noir}`, nx * 128, nz * 128, (g, l, h) => {
    g.fillStyle = noir ? '#12171d' : '#d5dbde'
    g.fillRect(0, 0, l, h)
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = i * 128 + 2, z = j * 128 + 2, c = 13
      const t = g.createLinearGradient(x, z, x + 124, z + 124)
      t.addColorStop(0, '#16223a')
      t.addColorStop(1, '#0e1729')
      g.fillStyle = t
      // Cellules aux coins coupés, comme les plaquettes monocristallines.
      g.beginPath()
      g.moveTo(x + c, z); g.lineTo(x + 124 - c, z); g.lineTo(x + 124, z + c); g.lineTo(x + 124, z + 124 - c); g.lineTo(x + 124 - c, z + 124); g.lineTo(x + c, z + 124); g.lineTo(x, z + 124 - c); g.lineTo(x, z + c)
      g.fill()
      g.fillStyle = 'rgba(190,200,212,.55)'
      for (let k = 1; k <= 4; k++) g.fillRect(x + (k * 124) / 5, z, 1.6, 124)
      g.fillStyle = 'rgba(150,165,185,.12)'
      for (let k = 0; k < 31; k++) g.fillRect(x, z + k * 4, 124, 1)
    }
  }, { roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04 })
}
function panneau([L, H, P]: V3) {
  const cadre = Math.min(35, H * 0.72), y = H / 2 - cadre / 2, alu = metal('alu')
  const corps = bloc([L - 4, cadre - 5, P - 4], unie('#e2e6e6', 0.6), [0, 0, 0])
  corps.geometry.translate(0, y - 1, 0)
  corps.add(objet(new THREE.PlaneGeometry(L - 22, P - 22), cellules(L, P), [0, y + cadre / 2 - 2, 0], [-Math.PI / 2, 0, 0]))
  corps.add(objet(new THREE.PlaneGeometry(L - 6, P - 6), unie('#1a2028', 0.2), [0, y + cadre / 2 - 2.6, 0], [-Math.PI / 2, 0, 0]))
  for (const s of [-1, 1]) corps.add(bloc([9, cadre, P], alu, [s * (L / 2 - 4.5), y, 0], 1.2), bloc([L - 18, cadre, 9], alu, [0, y, s * (P / 2 - 4.5)], 1.2))
  // Cornières collées sur le toit, aux quatre coins.
  const a = Math.min(120, L * 0.2), h = H - 3
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) corps.add(bloc([a, h - 6, 12], unie('#e9ecec', 0.45), [sx * (L / 2 - a / 2), -1.5 - 3, sz * (P / 2 - 5)], 3), bloc([12, h - 6, a], unie('#e9ecec', 0.45), [sx * (L / 2 - 5), -1.5 - 3, sz * (P / 2 - a / 2)], 3))
  return corps
}

function spot([L, H, P]: V3) {
  const R = Math.min(L, P) / 2, b = -H / 2
  const corps = tour([[0, H / 2], [R * 0.78, H / 2], [R * 0.78, b + H * 0.28], [R, b + H * 0.24], [R, b + H * 0.1], [R * 0.94, b], [R * 0.76, b + 0.6], [R * 0.72, b + H * 0.14], [0, b + H * 0.14]], metal('alu'))
  const lampe = matiere('lampe', () => new THREE.MeshStandardMaterial({ color: '#fff6df', emissive: '#ffe2a8', emissiveIntensity: 0.9, roughness: 0.6 }))
  corps.add(rond(R * 0.71, 1, lampe, [0, b + H * 0.12, 0]))
  return corps
}

/* Eau courante, chauffage et sécurité */

function pompe([L, H, P]: V3) {
  const b = -H / 2, r = Math.min(H * 0.36, P * 0.34), y = b + H * 0.16 + r, x0 = -L / 2, m = unie('#1e2325', 0.42)
  // Moteur couché, tête blanche à droite, contacteur dessus, pied à plots souples.
  const corps = rond(r, L * 0.6, m, [0, 0, 0])
  corps.geometry.rotateZ(Math.PI / 2).translate(x0 + L * 0.31, y, 0)
  corps.add(rond(r * 0.9, 5, metal('zingue'), [x0 + 3, y, 0], COTE), rond(r * 1.04, 7, metal('alu'), [x0 + L * 0.58, y, 0], COTE))
  const tete = unie('#d9dddc', 0.4), xt = x0 + L * 0.77
  corps.add(bloc([L * 0.3, r * 2.1, r * 2.1], tete, [xt, y, 0], 10), bloc([L * 0.05, r * 2, r * 2], unie('#2b6f9a', 0.42), [x0 + L * 0.95, y, 0], 6))
  for (const sy of [-1, 1]) for (const sz of [-1, 1]) corps.add(rond(3, 2, metal('zingue'), [L / 2 - 1, y + sy * r * 0.75, sz * r * 0.75], COTE))
  corps.add(bloc([L * 0.17, H / 2 - (y + r) + 4, r], unie('#15191b', 0.5), [xt, (H / 2 + y + r) / 2 - 2, 0], 3))
  for (const s of [-1, 1]) { const l = P / 2 - r; corps.add(rond(9, l, unie('#15191b', 0.5), [xt, y, s * (r + l / 2)], AVANT), rond(6.5, l * 0.4, metal('laiton'), [xt, y, s * (P / 2 - l * 0.2)], AVANT)) }
  corps.add(bloc([L * 0.52, 4, P * 0.86], metal('noir'), [x0 + L * 0.34, b + H * 0.12, 0], 1.5))
  for (const sx of [0.12, 0.56]) for (const sz of [-1, 1]) corps.add(rond(10, H * 0.1, unie('#33393c', 0.9), [x0 + L * sx, b + H * 0.05, sz * P * 0.34]))
  return corps
}

function douchette([L, H, P]: V3) {
  const e = P * 0.42, blanc = unie('#eef0ee', 0.32), zc = -P / 2 + e, corps = bloc([L * 0.9, H * 0.92, e - 6], unie('#d9dddb', 0.5), [0, 0, 0], 6)
  corps.geometry.translate(0, 0, -P / 2 + (e - 6) / 2)
  const cadre = doux(new THREE.Shape(), rect(-L / 2, -H / 2, L / 2, H / 2), 14)
  cadre.holes.push(doux(new THREE.Path(), rect(-L * 0.39, -H * 0.42, L * 0.39, H * 0.42).reverse(), 9))
  corps.add(coque(cadre, 8, 2.4, blanc, [0, 0, zc - 4]), bloc([L * 0.8, H * 0.86, 2], unie('#c3c9c7', 0.6), [0, 0, zc - 5]))
  // Flexible enroulé, puis pommeau accroché.
  for (let k = 0; k < 3; k++) corps.add(objet(new THREE.TorusGeometry(Math.min(L, H) * (0.3 - k * 0.012), 4.6, 9, 44), metal('chrome'), [0, -H * 0.1, zc + 1 + k * 7]))
  const g = new THREE.Group()
  g.add(rond(9, H * 0.42, blanc, [0, -H * 0.1, 0], undefined, 11), rond(8, 9, metal('chrome'), [0, -H * 0.33, 0]))
  const tete = tour([[0, 9], [20, 8], [25, 3], [25, -4], [22, -7], [0, -7]], blanc)
  tete.rotation.x = Math.PI / 2 + 0.25
  tete.position.set(0, H * 0.2, 6)
  tete.scale.setScalar(Math.min(1, L / 150))
  for (let k = 0; k < 18; k++) { const t = k * 2.4, r = 4.6 * Math.sqrt(k); tete.add(rond(1.1, 0.8, unie('#2b3134', 0.7), [Math.cos(t) * r, 9 - (r > 18 ? 1 : 0.4), Math.sin(t) * r])) }
  g.add(tete)
  g.position.z = P / 2 - 24
  corps.add(g, bloc([16, 26, P - e - 20], unie('#c3c9c7', 0.5), [0, H * 0.02, zc + (P - e - 20) / 2], 4))
  return corps
}

function chauffeEau([L, H, P]: V3) {
  const blanc = unie('#e8ebea', 0.35), cylindre = Math.abs(H - P) < 4 && H < L * 0.7, saillie = 14, z = P / 2 - (cylindre ? 0 : saillie)
  let corps: THREE.Mesh
  if (cylindre) {
    const r = H / 2 - 5
    corps = tour([[0, L / 2 - 16], [r * 0.7, L / 2 - 17], [r * 0.93, L / 2 - 24], [r, L / 2 - 40], [r, -L / 2 + 24], [r * 0.93, -L / 2 + 8], [r * 0.7, -L / 2 + 1], [0, -L / 2]], blanc)
    corps.geometry.rotateZ(-Math.PI / 2)
    for (const s of [-1, 1]) corps.add(objet(new THREE.TorusGeometry(r + 1.6, 2.4, 6, 48), metal('inox'), [s * L * 0.24, 0, 0], [0, Math.PI / 2, 0]), bloc([22, 6, P * 0.8], metal('inox'), [s * L * 0.24, -H / 2 + 3, 0], 1.5))
  } else {
    corps = bloc([L - 16, H, P - saillie], blanc, [0, 0, 0], Math.min(22, H * 0.09))
    corps.geometry.translate(-8, 0, -saillie / 2)
    corps.add(bloc([L * 0.7, H * 0.7, 4], unie('#dce0df', 0.4), [-8, 0, z - 0.6], 1.4))
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) corps.add(vis(sx * L * 0.31 - 8, sy * H * 0.31, z + 1.4))
    corps.add(tourne(tour([[0, saillie - 3], [15, saillie - 3], [17, saillie - 5], [19, 0], [0, 0]], unie('#2b3236', 0.4)), [-L * 0.16, 0, z + 1]), rond(3, 1.4, unie('#e3a63a', 0.25), [L * 0.12, 0, z + 1.4], AVANT))
  }
  // Arrivée d'eau froide en bas, sortie d'eau chaude en haut.
  for (const [s, c] of [[-1, '#2b6f9a'], [1, '#b3392e']] as const) corps.add(rond(9, 15, metal('laiton'), [L / 2 - 8, s * H * 0.24, 0], COTE), rond(12, 5, unie(c, 0.45), [L / 2 - 14, s * H * 0.24, 0], COTE))
  return corps
}
function tourne<T extends THREE.Object3D>(o: T, pos: V3) { o.rotation.x = Math.PI / 2; o.position.set(...pos); return o }

function chauffage([L, H, P]: V3) {
  const pied = H * 0.16, h = H - pied, r = Math.min(h, P) * 0.36, y = pied / 2, m = unie('#2e3538', 0.46)
  const corps = bloc([L * 0.78, h, P], m, [0, 0, 0], Math.min(34, h * 0.28))
  corps.geometry.translate(0, y, 0)
  corps.add(bloc([L * 0.34, 3, P * 0.5], unie('#3b4448', 0.4), [-L * 0.1, H / 2 - 0.6, 0], 1.2))
  for (const s of [-1, 1]) {
    // Aspiration et sortie d'air : une buse, sa grille et l'ombre du conduit.
    corps.add(rond(r * 1.12, L * 0.06, m, [s * L * 0.41, y, 0], COTE), rond(r, L * 0.07, unie('#262c2f', 0.5), [s * (L / 2 - L * 0.035), y, 0], COTE), rond(r * 0.88, 1, unie('#08090a', 0.95), [s * (L / 2 + 0.2), y, 0], COTE))
    for (let k = 0; k < 4; k++) corps.add(objet(new THREE.BoxGeometry(1.6, r * 1.76, 2.6), unie('#3d474b', 0.5), [s * (L / 2 + 0.6), y, 0], [(k * Math.PI) / 4, 0, 0]))
    corps.add(objet(new THREE.TorusGeometry(r * 0.5, 1.2, 6, 30), unie('#3d474b', 0.5), [s * (L / 2 + 0.4), y, 0], [0, Math.PI / 2, 0]))
  }
  // Semelle, arrivée d'air et échappement sous l'appareil.
  corps.add(bloc([L * 0.4, 5, P * 0.8], metal('alu'), [L * 0.06, -H / 2 + pied - 2, 0], 2))
  for (const [x, c] of [[-0.04, 'zingue'], [0.12, 'inox']] as const) corps.add(rond(Math.min(12, P * 0.1), pied, metal(c), [L * x, -H / 2 + pied / 2, P * 0.12]))
  corps.add(rond(3.4, pied, metal('laiton'), [L * 0.22, -H / 2 + pied / 2, -P * 0.16]))
  return corps
}

function detecteur([L, H, P]: V3) {
  const corps = bloc([L, H, P - 2], unie('#f0f1ef', 0.36), [0, 0, 0], Math.min(9, P * 0.24)), z = P / 2 - 2
  corps.geometry.translate(0, 0, -1)
  corps.add(...ouies(6, H * 0.46, 2.4, 6, [-L * 0.27, 0, z - 0.2], true))
  corps.add(rond(H * 0.13, 2.4, unie('#d5dad8', 0.4), [L * 0.31, 0, z + 0.4], AVANT))
  for (const [k, c] of ['#54c17a', '#b3261e'].entries()) corps.add(rond(1.9, 1.2, unie(c, 0.3), [L * 0.08 + k * 9, H * 0.22, z + 0.2], AVANT))
  corps.add(etiquette(L * 0.2, L * 0.1, imprime('co', 256, 128, (g, l, h) => { g.fillStyle = '#f0f1ef'; g.fillRect(0, 0, l, h); texte(g, 'CO', l / 2, h / 2, 96, '#39444a', 700, 'center') }), [L * 0.1, -H * 0.08, z + 0.15]))
  return corps
}

/** Fenêtre de toit : cadre blanc et dôme fumé. */
function lanterneau([L, H, P]: V3) {
  const cadre = H * 0.4, corps = bloc([L, cadre, P], unie('#eceeec', 0.42), [0, 0, 0], Math.min(16, cadre * 0.4))
  corps.geometry.translate(0, -H / 2 + cadre / 2, 0)
  corps.add(bloc([L * 0.88, H * 0.62, P * 0.88], matiere('dome', () => new THREE.MeshPhysicalMaterial({ color: '#39454a', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 })), [0, H * 0.19, 0], Math.min(24, H * 0.28)))
  for (const s of [-1, 1]) corps.add(bloc([L * 0.12, 6, 14], unie('#2b3236', 0.5), [s * L * 0.28, -H / 2 + cadre + 2, P / 2 - 10], 2))
  return corps
}
/** Champignon posé sur une embase percée. */
function aerateur([L, H, P]: V3) {
  const R = Math.min(L, P) / 2, b = -H / 2, blanc = unie('#eceeec', 0.4)
  const corps = tour([[0, b + H], [R * 0.5, b + H * 0.96], [R * 0.86, b + H * 0.78], [R, b + H * 0.5], [R * 0.97, b + H * 0.42], [0, b + H * 0.42]], blanc)
  corps.add(rond(R * 0.84, H * 0.44, unie(SOMBRE, 0.9), [0, b + H * 0.22, 0]), rond(R * 0.96, H * 0.12, blanc, [0, b + H * 0.06, 0]))
  return corps
}
function grilleAeration([L, H, P]: V3) {
  const corps = bloc([L, H, P - 2], metal('alu'), [0, 0, 0], Math.min(4, P * 0.2)), z = P / 2 - 2
  corps.geometry.translate(0, 0, -1)
  const n = Math.max(2, Math.floor((H * 0.76) / 10))
  corps.add(...ouies(n, L * 0.82, 4.6, 10, [0, 0, z + 0.2]))
  for (const s of [-1, 1]) corps.add(vis(s * (L / 2 - 8), 0, z + 0.6, 2.6))
  return corps
}

/** Tube rond, dans le sens de sa longueur, avec ses bouts plus fins qui entrent dans les embases. */
function piedTable([l, h, p]: V3) {
  const k = [l, h, p].indexOf(Math.max(l, h, p)), long = [l, h, p][k], r = Math.min(...[l, h, p].filter((_, i) => i !== k)) / 2, bout = Math.min(40, long / 4)
  // La géométrie est tournée, pas l'objet : c'est la pièce qui porte la rotation.
  const troncon = (rayon: number, h: number, m: THREE.Material, d = 0) => {
    const o = rond(rayon, h, m)
    if (k === 0) o.geometry.rotateZ(Math.PI / 2)
    else if (k === 2) o.geometry.rotateX(Math.PI / 2)
    o.position.setComponent(k, d)
    return o
  }
  const corps = troncon(r, long - 2 * bout, metal('alu'))
  for (const s of [-1, 1]) corps.add(troncon(r * 0.94, bout, metal('zingue'), (s * (long - bout)) / 2))
  return corps
}
/** Embase ronde vissée à plat, avec le logement du tube au milieu. */
function embaseTable([l, h, p]: V3, sens = 1) {
  const r = Math.min(l, p) / 2
  const profil: P2[] = [[0, -h / 2], [r, -h / 2], [r, -h / 2 + 3], [r * 0.5, h / 2], [r * 0.37, h / 2], [r * 0.36, -h / 2 + 4], [0, -h / 2 + 4]]
  const corps = tour(profil, metal('alu'))
  for (let k = 0; k < 4; k++) { const t = (k + 0.5) * Math.PI / 2; corps.add(rond(4, 1.5, metal('zingue'), [Math.cos(t) * r * 0.82, sens * (-h / 2 + 8), Math.sin(t) * r * 0.82])) }
  // Sous la planche, l'embase est la même, tête en bas.
  if (sens < 0) corps.geometry.rotateX(Math.PI)
  return corps
}

/* Choix du dessin */

type Dessin = (t: V3, p: Piece) => THREE.Mesh
const eau = (p: Piece) => p.couleur ?? '#7fb0c9'
const DESSINS: Record<string, Dessin> = {
  'pied-table': piedTable, 'embase-table': (t) => embaseTable(t), 'embase-table-dessous': (t) => embaseTable(t, -1),
  jerrican: (t, p) => jerrican(t, eau(p)), 'jerrican-plat': (t, p) => jerrican(t, eau(p)), 'jerrican-robinet': (t, p) => jerrican(t, eau(p), { robinet: true }), 'bidon-souple': (t, p) => souple(t, eau(p)),
  reservoir: (t, p) => reservoir(t, eau(p)), 'reservoir-rond': (t, p) => reservoirRond(t, eau(p)),
  cartouche: (t, p) => cartouche(t, p.nom), 'cartouche-longue': (t, p) => cartoucheLongue(t, p.nom), 'bouteille-petite': bouteillePetite, bouteille: bouteilleGrande, 'bouteille-cube': bouteilleCube,
  rechaud: (t) => rechaud(t), 'rechaud-pliable': (t) => rechaud(t, true), 'rechaud-rond': rechaudRond, 'rechaud-cartouche': rechaudCartouche,
  'plaque-1': (t) => plaque(t, 1), 'plaque-2': (t) => plaque(t, 2), 'plaque-3': (t) => plaque(t, 3),
  frigo, glaciere, 'tiroir-froid-dos': dosFroid, 'tiroir-froid-dessus': dessusFroid, 'tiroir-froid-tole': toleFroid, 'tiroir-froid-facade': facadeFroid, 'tiroir-froid-bac': bacFroid, batterie: (t, p) => batterie(t, p.nom), boitier, convertisseur: (t, p) => convertisseur(t, p.nom), tableau, panneau, spot,
  pompe, douchette, 'chauffe-eau': chauffeEau, chauffage, detecteur, lanterneau, aerateur, 'grille-aeration': grilleAeration,
  'fenetre-projetable': d.fenetreProjetable, 'fenetre-coulissante': d.fenetreCoulissante, 'fenetre-collee': d.fenetreCollee, vitre: d.vitre, 'vitre-coulissante': d.vitreCoulissante,
  'lanterneau-cadre': d.lanterneauCadre, dome: d.dome, store: d.store, 'store-barre': d.storeBarre, galerie: d.galerie, barres: d.barres, 'panneau-souple': d.panneauSouple,
}
/** Appareils des meubles prêts, reconnus à leur nom. */
const NOMS: [RegExp, string][] = [
  [/^jerrican/i, 'jerrican'], [/^réservoir/i, 'reservoir'], [/^(réfrigérateur|frigo)/i, 'frigo'], [/^glacière/i, 'glaciere'], [/^batterie/i, 'batterie'],
  [/^réchaud/i, 'rechaud'], [/^plaque de cuisson/i, 'plaque-2'], [/^chauffe-eau/i, 'chauffe-eau'], [/^chauffage/i, 'chauffage'], [/^bouteille de gaz/i, 'bouteille-petite'],
]
/** Plus petite cote sous laquelle les détails n'auraient plus de place. */
const PLANCHER: Record<string, number> = { 'embase-table': 10, 'embase-table-dessous': 10, spot: 10, 'tiroir-froid-tole': 5, 'tiroir-froid-facade': 20, 'tiroir-froid-dessus': 30, 'grille-aeration': 12, aerateur: 20, panneau: 20, detecteur: 25, boitier: 25, convertisseur: 30, 'fenetre-projetable': 3, 'fenetre-coulissante': 3, 'fenetre-collee': 3, vitre: 1, 'vitre-coulissante': 1, 'lanterneau-cadre': 4, dome: 4, 'store-barre': 5, 'panneau-souple': 1 }

/** Dessin d'un appareil dans son encombrement, ou null si la pièce n'en est pas un. */
export function dessinerAppareil(p: Piece): THREE.Mesh | null {
  const prise = dessinerPrise(p)
  if (prise) return prise
  const n = p.dessin && DESSINS[p.dessin] ? p.dessin : NOMS.find(([r]) => r.test(p.nom))?.[1]
  return n && Math.min(...p.taille) >= (PLANCHER[n] ?? 45) ? DESSINS[n](p.taille, p) : null
}
