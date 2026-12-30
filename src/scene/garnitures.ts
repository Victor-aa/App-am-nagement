// Ce qui habille un meuble à l'écran : poignées, charnières, glissières, évier, coussins, appareils.
// Rien d'ici n'entre dans les cotes, le débit ni les achats : tout est déduit des pièces et de la quincaillerie du meuble.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { matricePiece } from '../modele/controles'
import { formePanneau } from '../modele/formes'
import { faceDe } from '../modele/ouvertures'
import type { Axe, CoteBloc, Etape, Meuble, Ouverture, Piece, V3 } from '../modele/types'
import { dessinerAppareil } from './appareils'
import { metal, tissu, TRAME_TISSU, unie } from './matieres'

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const droite = (p: Piece) => p.rot.every((r) => Math.abs(r) < 1e-6)
const borner = (v: number, a: number, b: number) => Math.min(Math.max(a, b), Math.max(a, v))

export function objet(g: THREE.BufferGeometry, m: THREE.Material, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0]) {
  const o = new THREE.Mesh(g, m)
  o.position.set(...pos)
  o.rotation.set(...rot)
  o.castShadow = o.receiveShadow = true
  return o
}
export const bloc = (t: V3, m: THREE.Material, pos?: V3, r = 0) => objet(r ? new RoundedBoxGeometry(...t, 2, Math.min(r, ...t.map((x) => x / 2 - 0.01))) : new THREE.BoxGeometry(...t), m, pos)
export const rond = (r: number, h: number, m: THREE.Material, pos?: V3, rot?: V3, r2 = r) => objet(new THREE.CylinderGeometry(r2, r, h, 28), m, pos, rot)
export const groupe = (...o: THREE.Object3D[]) => new THREE.Group().add(...o)
/** Profil tourné autour de la verticale. */
export const tour = (pts: [number, number][], m: THREE.Material) => objet(new THREE.LatheGeometry((pts[0][1] > pts[pts.length - 1][1] ? [...pts].reverse() : pts).map(([x, y]) => new THREE.Vector2(x, y)), 48), m)

/* Coussins */

const TISSU = /matelas|coussin|dossier/i
export const estCoussin = (p: Piece) => p.genre === 'equipement' && TISSU.test(p.nom)

/** Coordonnées de texture en vraie grandeur, selon la direction de chaque face. */
function trame(g: THREE.BufferGeometry, pas: number) {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv') as THREE.BufferAttribute
  for (let i = 0; i < p.count; i += 3) {
    const s = [0, 1, 2].map((a) => Math.abs(n.getComponent(i, a) + n.getComponent(i + 1, a) + n.getComponent(i + 2, a)))
    const a = s.indexOf(Math.max(...s)), u = a === 0 ? 2 : 0, v = a === 1 ? 2 : 1
    for (let k = i; k < i + 3; k++) uv.setXY(k, p.getComponent(k, u) / pas, p.getComponent(k, v) / pas)
  }
}

/**
 * Housse remplie de mousse : le milieu de chaque grande face touche la cote, les bords plongent vers la couture,
 * et la surface garde quelques creux d'usage. Aucun point ne dépasse de l'encombrement.
 */
function housse(taille: V3, axe: number, r: number, bombe: number) {
  const rangs = taille.map((t) => {
    const m = Math.max(1, Math.min(24, Math.round((t - 2 * r) / 45))), d = t / 2 - r
    return [...[0, 1, 2, 3].map((k) => -t / 2 + (r * k) / 4), ...Array.from({ length: m + 1 }, (_, k) => -d + (2 * d * k) / m), ...[1, 2, 3, 4].map((k) => d + (r * k) / 4)]
  })
  const boite = new THREE.BoxGeometry(1, 1, 1, ...(rangs.map((x) => x.length - 1) as V3))
  boite.deleteAttribute('uv'); boite.deleteAttribute('normal')
  const g = mergeVertices(boite, 1e-4), pos = g.getAttribute('position') as THREE.BufferAttribute
  const [a, b] = [0, 1, 2].filter((k) => k !== axe), q = V(0, 0, 0), c = V(0, 0, 0)
  for (let i = 0; i < pos.count; i++) {
    for (let k = 0; k < 3; k++) q.setComponent(k, rangs[k][Math.round((pos.getComponent(i, k) + 0.5) * (rangs[k].length - 1))])
    for (let k = 0; k < 3; k++) c.setComponent(k, borner(q.getComponent(k), -(taille[k] / 2 - r), taille[k] / 2 - r))
    q.sub(c)
    if (q.lengthSq() > 0) q.setLength(r)
    q.add(c)
    const ua = q.getComponent(a), ub = q.getComponent(b), h = q.getComponent(axe) / (taille[axe] / 2)
    const plein = (u: number, t: number) => 1 - Math.min(1, Math.abs(u) / (t / 2)) ** 3
    const creux = 1 - plein(ua, taille[a]) * plein(ub, taille[b])
    const usage = 0.5 + 0.25 * (Math.sin(ua / 83 + ub / 141) + Math.sin(ub / 67 - ua / 190 + 2))
    q.setComponent(axe, q.getComponent(axe) - Math.sign(h) * Math.abs(h) * bombe * (creux + 0.22 * usage * (1 - creux)))
    pos.setXYZ(i, q.x, q.y, q.z)
  }
  g.computeVertexNormals()
  const f = g.toNonIndexed()
  f.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(f.getAttribute('position').count * 2), 2))
  boite.dispose(); g.dispose()
  return f
}

function coussin(p: Piece): THREE.Mesh {
  const [L, H, P] = p.taille
  const e = Math.min(L, H, P), axe = p.taille.indexOf(e)
  const r = Math.min(20, e * 0.26), bombe = Math.min(17, e * 0.19)
  const g = housse(p.taille, axe, r, bombe)
  trame(g, TRAME_TISSU)
  const corps = objet(g, tissu(p.couleur ?? '#8fa9a4'))
  // Passepoil : un cordon cousu sur le tour des deux grandes faces.
  const [a, b] = [0, 1, 2].filter((k) => k !== axe)
  const retrait = r * 0.29 + 1.2, cordon = Math.min(3.2, r * 0.25)
  const la = p.taille[a] / 2 - retrait, lb = p.taille[b] / 2 - retrait, rc = Math.min(r, la, lb)
  const pts: THREE.Vector3[] = []
  for (const [sa, sb, d] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let k = 0; k <= 4; k++) {
    const t = (d + k / 4) * (Math.PI / 2)
    pts.push(new THREE.Vector3().setComponent(a, sa * (la - rc) + Math.cos(t) * rc).setComponent(b, sb * (lb - rc) + Math.sin(t) * rc))
  }
  const chemin = new THREE.CurvePath<THREE.Vector3>()
  pts.forEach((q, i) => { const s = pts[(i + 1) % pts.length]; if (q.distanceTo(s) > 0.01) chemin.add(new THREE.LineCurve3(q, s)) })
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(chemin.curves.map((c) => (c as THREE.LineCurve3).v1), true, 'catmullrom', 0), chemin.curves.length * 2, cordon, 6, true)
  const teinte = unie(`#${new THREE.Color(p.couleur ?? '#8fa9a4').multiplyScalar(0.8).getHexString()}`, 0.9)
  for (const s of [-1, 1]) corps.add(objet(tube, teinte, V(0, 0, 0).setComponent(axe, s * (e / 2 - retrait - bombe * 0.93)).toArray()))
  return corps
}

/** Dessin d'un équipement, centré sur sa pièce. */
export function meshEquipement(p: Piece): THREE.Mesh {
  if (estCoussin(p)) return coussin(p)
  return dessinerAppareil(p) ?? bloc(p.taille, unie(p.couleur ?? '#6b7c80', 0.55), [0, 0, 0], Math.min(6, Math.min(...p.taille) * 0.1))
}

/* Quincaillerie */

type Mouvements = Map<string, THREE.Matrix4>
interface Atelier {
  m: Meuble
  g: THREE.Group
  meshes: Map<string, THREE.Mesh>
  /** Objet immobile, ou recalculé à chaque mouvement si `maj` est donné. */
  poser: (o: THREE.Object3D, maj?: (mv: Mouvements) => void) => void
}

/** Accroche un objet à une pièce, en donnant sa place dans le repère du meuble. */
function accrocher(a: Atelier, p: Piece, o: THREE.Object3D, pos: V3) {
  o.position.set(...pos.map((v, k) => v - p.pos[k] - p.taille[k] / 2) as V3)
  o.traverse((x) => { x.userData.piece = p.id })
  a.meshes.get(p.id)?.add(o)
}

/** Tend un objet, long de 1 selon Y, entre deux points. */
function tendre(o: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  const d = b.clone().sub(a), l = d.length()
  o.position.copy(a).addScaledVector(d, 0.5)
  o.quaternion.setFromUnitVectors(V(0, 1, 0), d.divideScalar(l || 1))
  o.scale.y = l
}

/** Tiroir qui sort par un bout du meuble : +1 vers la droite, -1 vers la gauche, 0 s'il sort par l'avant. */
const parLeBout = (o: Ouverture) => (o.genre === 'tiroir' && o.etapes[0].type === 'glisser' && o.etapes[0].axe === 0 ? Math.sign(o.etapes[0].valeur) : 0)

const facadeDe = (m: Meuble, o: Ouverture) => {
  const ids = new Set(o.etapes.flatMap((e) => e.pieces))
  const l = m.pieces.filter((p) => ids.has(p.id) && p.genre === 'panneau' && p.axe === 2 && droite(p))
  return l.sort((a, b) => b.pos[2] + b.taille[2] - a.pos[2] - a.taille[2])[0]
}

function poussoir() {
  const g = tour([[0, 4.5], [11, 4.5], [11.5, 3.6], [12, 3.4], [15, 3.2], [16.5, 1.8], [17, 0]], metal('noir'))
  g.rotation.x = Math.PI / 2
  const b = tour([[0, 9], [8.5, 9], [10, 7.6], [10.4, 3]], metal('inox'))
  g.add(b)
  return groupe(g)
}
function barre(l: number, debout: boolean) {
  const g = groupe(rond(5, l, metal('noir'), [0, 0, 27]), ...[-1, 1].map((s) => rond(4, 27, metal('noir'), [0, s * (l / 2 - 16), 13.5], [Math.PI / 2, 0, 0])))
  if (!debout) g.rotation.z = Math.PI / 2
  return groupe(g)
}

/** Vrai si le point est dans la matière du panneau, à 20 mm au moins de ses bords. */
function dansPanneau(p: Piece, x: number, y: number) {
  const f = formePanneau(p.taille[0], p.taille[1], p.decoupes, p.contour)
  const dans = (px: number, py: number) => f.some(([ext, ...trous]) => {
    const test = (r: [number, number][]) => r.reduce((s, [ax, ay], i) => { const [bx, by] = r[(i + 1) % r.length]; return ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax ? !s : s }, false)
    return test(ext) && !trous.some(test)
  })
  return [[0, 0], [20, 0], [-20, 0], [0, 20], [0, -20]].every(([dx, dy]) => dans(x - p.pos[0] + dx, y - p.pos[1] + dy))
}

/** Tiroir sur glissières forte charge : elles sont plus épaisses que les autres. */
function lourd(m: Meuble, o: Ouverture) {
  if (o.genre !== 'tiroir') return false
  const ids = new Set(o.etapes.flatMap((e) => e.pieces)), debout = m.pieces.filter((p) => p.genre === 'panneau' && p.axe === 0 && droite(p))
  const c = debout.filter((p) => ids.has(p.id)).sort((p, q) => p.pos[0] - q.pos[0])[0]
  return !!c && debout.some((p) => { const d = c.pos[0] - p.pos[0] - p.taille[0]; return !ids.has(p.id) && d >= 17 && d <= 25 && Math.min(p.pos[1] + p.taille[1], c.pos[1] + c.taille[1]) - Math.max(p.pos[1], c.pos[1]) > 20 })
}

function poignee(a: Atelier, o: Ouverture, f: Piece, pousser: boolean) {
  const [L, H] = f.taille, [x0, y0] = f.pos, e = o.etapes[0]
  if (lourd(a.m, o)) { accrocher(a, f, barre(Math.min(220, L * 0.5), false), [x0 + L / 2, y0 + H - Math.min(70, H / 2), f.pos[2] + f.taille[2]]); return }
  let x = x0 + L / 2, y = y0 + H / 2, debout = false
  if (Math.min(L, H) < 45) return
  if (o.genre === 'tiroir') y = H < 150 ? y : y0 + H - 48
  else if (e.axe === 1) {
    x = Math.abs(e.pivot[0] - x0) < L / 2 ? x0 + L - Math.min(38, L / 3) : x0 + Math.min(38, L / 3)
    y = borner(850, y0 + Math.min(60, H / 2), y0 + H - Math.min(60, H / 2))
    debout = true
  } else y = Math.abs(e.pivot[1] - y0) < H / 2 ? y0 + H - Math.min(34, H / 3) : y0 + Math.min(34, H / 3)
  if (!dansPanneau(f, x, y)) { x = x0 + L / 2; y = y0 + H / 2; if (!dansPanneau(f, x, y)) return }
  accrocher(a, f, pousser ? poussoir() : barre(Math.min(140, (debout ? H : L) * 0.5), debout), [x, y, f.pos[2] + f.taille[2]])
}

const pointMobile = (mv: Mouvements, id: string, p: THREE.Vector3) => { const d = mv.get(id); return d ? p.clone().applyMatrix4(d) : p.clone() }

/** Charnières invisibles : boîtier dans la porte, embase sur le côté, bras entre les deux. */
function charnieres(a: Atelier, e: Etape, f: Piece) {
  const px = e.pivot[0], sens = Math.abs(px - f.pos[0]) < f.taille[0] / 2 ? 1 : -1
  const [y0, H, zd] = [f.pos[1], f.taille[1], f.pos[2]]
  const cote = a.m.pieces.find((p) => p.genre === 'panneau' && p.axe === 0 && droite(p) && !p.contour && p.pos[0] - 6 <= px && p.pos[0] + p.taille[0] + 6 >= px && p.pos[1] < y0 + H / 2 && p.pos[1] + p.taille[1] > y0 + H / 2)
  if (!cote || f.taille[0] < 90 || f.contour) return
  const xi = sens > 0 ? cote.pos[0] + cote.taille[0] : cote.pos[0]
  const retrait = H < 260 ? H * 0.25 : 90
  for (const y of [y0 + retrait, y0 + H - retrait]) {
    if (y < cote.pos[1] + 25 || y > cote.pos[1] + cote.taille[1] - 25) continue
    const xb = xi + sens * 20
    accrocher(a, f, groupe(rond(17.5, 1.5, metal('zingue'), [0, 0, -0.7], [Math.PI / 2, 0, 0]), bloc([48, 13, 1.5], metal('zingue'), [0, 0, -0.8])), [xb, y, zd])
    const zf = zd - 38
    a.poser(objet(new RoundedBoxGeometry(9, 14, 52, 1, 1.5), metal('zingue'), [xi + sens * 5, y, zf - 20]))
    const bras = objet(new THREE.BoxGeometry(5, 1, 12), metal('zingue'))
    a.poser(bras, (mv) => tendre(bras, V(xi + sens * 9, y, zf), pointMobile(mv, f.id, V(xb, y, zd - 1))))
  }
}

/** Vérins à gaz d'une porte relevante. */
function verins(a: Atelier, e: Etape, f: Piece) {
  const haut = e.pivot[1], zd = f.pos[2], arriere = Math.min(...a.m.pieces.map((p) => p.pos[2]))
  const course = Math.min(170, (zd - arriere) * 0.65), prise = Math.min(130, f.taille[1] * 0.5)
  if (course < 60) return
  for (const s of [-1, 1]) {
    const x = s < 0 ? f.pos[0] + 28 : f.pos[0] + f.taille[0] - 28
    const fixe = V(x, haut - Math.min(55, f.taille[1] * 0.25), zd - course), mobile = V(x, haut - prise, zd - 6)
    const repos = fixe.distanceTo(mobile)
    const tige = objet(new THREE.CylinderGeometry(3, 3, 1, 12), metal('chrome')), corps = objet(new THREE.CylinderGeometry(7, 7, 1, 16), metal('noir'))
    a.poser(rond(5, 14, metal('zingue'), fixe.toArray(), [0, 0, Math.PI / 2]))
    accrocher(a, f, rond(5, 14, metal('zingue'), [0, 0, 0], [0, 0, Math.PI / 2]), mobile.toArray())
    a.poser(tige, (mv) => tendre(tige, fixe, pointMobile(mv, f.id, mobile)))
    a.poser(corps, (mv) => { const b = pointMobile(mv, f.id, mobile); tendre(corps, fixe, fixe.clone().lerp(b, (repos * 0.78) / fixe.distanceTo(b))) })
  }
}

/** Glissières à billes : un profil sur le meuble, un sur le tiroir, et un entre les deux qui sort à moitié. */
function glissieres(a: Atelier, o: Ouverture, f: Piece) {
  const ids = new Set(o.etapes.flatMap((e) => e.pieces))
  // `n` est l'axe du jeu entre le tiroir et le meuble, `g` celui de la course.
  const n: Axe = 0, g: Axe = 2
  const cotes = a.m.pieces.filter((p) => ids.has(p.id) && p.genre === 'panneau' && p.axe === n && droite(p) && !p.contour)
  if (cotes.length !== 2) return
  cotes.sort((p, q) => p.pos[n] - q.pos[n])
  const lourde = lourd(a.m, o)
  const trois = (vn: number, y: number, vg: number): V3 => [vn, y, vg]
  cotes.forEach((c, k) => {
    const s = k ? 1 : -1, H = c.taille[1], P = c.taille[g]
    const nc = k ? c.pos[n] + c.taille[n] : c.pos[n]
    const h = Math.min(lourde ? 66 : 42, H * 0.7), y = lourde ? c.pos[1] + 12 + h / 2 : c.pos[1] + H / 2
    // Le montant qui porte la glissière : s'il est loin, il n'y a rien à quoi la fixer.
    const jeu = Math.min(...a.m.pieces.filter((p) => !ids.has(p.id) && p.genre === 'panneau' && p.axe === n && p.pos[1] < y && p.pos[1] + p.taille[1] > y)
      .map((p) => (k ? p.pos[n] - nc : nc - p.pos[n] - p.taille[n])).filter((d) => d > 5))
    if (!(jeu <= 40)) return
    const vg = c.pos[g] + P / 2, vn = (d: number) => nc + s * d
    a.poser(bloc(trois(2, h, P), metal('zingue'), trois(vn(jeu - 1), y, vg)))
    accrocher(a, c, bloc(trois(3, h * 0.5, P), metal('zingue')), trois(vn(1.5), y, vg))
    const milieu = bloc(trois(Math.max(2, jeu - 6), h * 0.72, P), metal('inox'), trois(vn(jeu / 2), y, vg))
    a.poser(milieu, (mv) => { const d = mv.get(f.id); milieu.position.setComponent(g, vg + (d ? d.elements[12 + g] / 2 : 0)) })
  })
}

/* Évier, robinet, seau, tringle */

/** Surface tendue entre des rectangles arrondis successifs. */
function cuve(niveaux: { l: number; p: number; r: number; y: number }[]) {
  const N = 6, tours = niveaux.map(({ l, p, r, y }) => [[1, 1], [-1, 1], [-1, -1], [1, -1]].flatMap(([sx, sz], q) =>
    Array.from({ length: N + 1 }, (_, k) => { const t = (q + k / N) * (Math.PI / 2); return V(sx * (l / 2 - r) + Math.cos(t) * r, y, sz * (p / 2 - r) + Math.sin(t) * r) })))
  const n = tours[0].length, pos: number[] = [], idx: number[] = []
  for (const t of tours) for (const q of t) pos.push(q.x, q.y, q.z)
  for (let j = 0; j + 1 < tours.length; j++) for (let i = 0; i < n; i++) {
    const a = j * n + i, b = j * n + ((i + 1) % n), c = a + n, d = b + n
    idx.push(a, c, b, b, c, d)
  }
  const fond = (tours.length - 1) * n
  for (let i = 1; i + 1 < n; i++) idx.push(fond, fond + i + 1, fond + i)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

function evier(a: Atelier, plan: Piece, rabattable: boolean) {
  const d = plan.decoupes.filter((q) => q.forme === 'rect').sort((p, q) => q.l * q.h - p.l * p.h)[0]
  if (!d || Math.min(d.l, d.h) < 80) return
  const y = plan.pos[1] + plan.taille[1], cx = plan.pos[0] + d.u + d.l / 2, cz = plan.pos[2] + d.v + d.h / 2
  const bas = Math.min(...a.m.pieces.map((p) => p.pos[1]))
  const h = Math.min(150, y - bas - 60), bord = Math.min(14, d.u, d.v, plan.taille[0] - d.u - d.l, plan.taille[2] - d.v - d.h)
  const [l, p] = [d.l, d.h], r = Math.min(l, p) * 0.16
  // Le bord reste assez carré pour couvrir les angles de la découpe.
  const rb = Math.min(r + bord, 3 * bord)
  const deux = metal('inox').clone()
  deux.side = THREE.DoubleSide
  const corps = objet(cuve([
    { l: l + 2 * bord, p: p + 2 * bord, r: rb, y: 0.2 }, { l: l + 2 * bord - 2, p: p + 2 * bord - 2, r: Math.max(1, rb - 1), y: 2.2 }, { l: l - 6, p: p - 6, r, y: 2.2 },
    { l: l - 12, p: p - 12, r, y: -3 }, { l: l - 22, p: p - 22, r, y: -h * 0.8 }, { l: l - 40, p: p - 40, r, y: -h * 0.96 }, { l: l - 70, p: p - 70, r: r * 0.7, y: -h },
  ]), deux)
  corps.add(rond(26, 2, metal('chrome'), [0, -h + 1, 0]), rond(17, 2.4, metal('noir'), [0, -h + 1.2, 0]))
  accrocher(a, plan, groupe(corps), [cx, y, cz])
  // Le robinet se place derrière la cuve, ou à côté si la place manque.
  const derriere = d.v - bord, aGauche = d.u - bord, aDroite = plan.taille[0] - d.u - d.l - bord
  const lieu: [number, number, number] | null = derriere >= 40 ? [cx, plan.pos[2] + derriere / 2, 0]
    : aGauche >= 45 ? [plan.pos[0] + d.u - bord - 24, cz, Math.PI / 2] : aDroite >= 45 ? [plan.pos[0] + d.u + d.l + bord + 24, cz, -Math.PI / 2] : null
  if (!lieu) return
  const [x, z, angle] = lieu, portee = Math.min(150, (angle ? l : p) / 2 + 30), k = rabattable ? 0.82 : 1
  const col = new THREE.CatmullRomCurve3([V(0, 30, 0), V(0, 130 * k, 0), V(0, 178 * k, portee * 0.16), V(0, 200 * k, portee * 0.5), V(0, 180 * k, portee * 0.88), V(0, 150 * k, portee)])
  const mat = groupe(rond(15, 40, metal('chrome'), [0, 24, 0]), objet(new THREE.TubeGeometry(col, 36, 8, 14), metal('chrome')),
    rond(9.5, 14, metal('chrome'), [0, 146 * k, portee]), rond(5, 52, metal('chrome'), [0, 34, -20], [1.2, 0, 0]))
  const robinet = groupe(rond(21, 6, metal('chrome'), [0, 3, 0]), mat)
  robinet.rotation.y = angle
  accrocher(a, plan, robinet, [x, y, z])
  const o = rabattable && a.m.ouvertures?.find((q) => parLeBout(q) && q.etapes[0].pieces.includes(plan.id))
  if (!o) return
  // Couché quand le tiroir est rentré, le col se redresse sur la fin de la course.
  const { valeur } = o.etapes[0]
  mat.position.y = 16
  for (const c of mat.children) c.position.y -= 16
  a.poser(new THREE.Object3D(), (mv) => {
    const t = Math.min(1, Math.max(0, (Math.abs(mv.get(plan.id)?.elements[12] ?? 0) / Math.abs(valeur) - 0.7) / 0.3))
    mat.rotation.z = Math.sign(valeur) * (Math.PI / 2) * (1 - t * t * (3 - 2 * t))
  })
}

function seau(a: Atelier, assise: Piece) {
  const d = assise.decoupes.find((q) => q.forme === 'rond')
  if (!d) return
  const h = assise.pos[1] - Math.min(...a.m.pieces.map((p) => p.pos[1])) - 40, r = d.l / 2 - 6
  if (h < 80 || r < 40) return
  const m = metal('inox').clone()
  m.side = THREE.DoubleSide
  const o = tour([[0, 0], [r * 0.78, 0], [r * 0.82, 4], [r, h - 6], [r + 5, h - 4], [r + 5, h], [r, h]], m)
  o.position.set(assise.pos[0] + d.u, assise.pos[1] - h - 4, assise.pos[2] + d.v)
  a.poser(o)
}

function tringle(a: Atelier) {
  const cotes = a.m.pieces.filter((p) => p.genre === 'panneau' && p.axe === 0 && droite(p)).sort((p, q) => p.pos[0] - q.pos[0])
  if (cotes.length < 2) return
  const [g, d] = [cotes[0], cotes[cotes.length - 1]], x0 = g.pos[0] + g.taille[0], x1 = d.pos[0]
  const y = Math.min(g.pos[1] + g.taille[1], d.pos[1] + d.taille[1]) - 75, z = g.pos[2] + g.taille[2] / 2
  a.poser(groupe(rond(12.5, x1 - x0, metal('chrome'), [(x0 + x1) / 2, y, z], [0, 0, Math.PI / 2]), ...[x0 + 3, x1 - 3].map((x) => rond(20, 6, metal('chrome'), [x, y, z], [0, 0, Math.PI / 2]))))
}

/** Le jeu autour d'une façade fermée est sombre, comme en vrai : une lame cachée dans l'épaisseur en garnit le fond. */
function joint(a: Atelier, f: Piece) {
  if (f.contour || f.genre !== 'panneau') return
  const o = bloc(f.taille.map((x, k) => (k === f.axe ? 1.5 : x + 3.6)) as V3, unie('#4b3a2b', 0.95))
  o.geometry.translate(...(V(0, 0, 0).setComponent(f.axe, 2 - f.taille[f.axe] / 2).toArray()))
  o.matrixAutoUpdate = false
  o.matrix.copy(matricePiece(f))
  o.userData.piece = f.id
  a.poser(o, (mv) => { o.visible = !mv.get(f.id) })
}

/** Toile, bras et pieds d'un store : ils suivent sa barre. */
function store(a: Atelier, coffre: Piece) {
  const barre = a.m.pieces.find((p) => p.dessin === 'store-barre'), o = a.m.ouvertures?.[0]
  if (!barre || !o) return
  const [L, H, P] = a.m.taille, avancee = o.etapes[0].valeur || 1, n = 16, blanc = unie('#dfe3e2', 0.35), gris = metal('alu')
  const grille = new THREE.PlaneGeometry(1, 1, 1, n), toile = objet(grille, toileStore()), pos = grille.getAttribute('position') as THREE.BufferAttribute
  const tige = (r: number, m: THREE.Material) => objet(new THREE.CylinderGeometry(r, r, 1, 16), m)
  const cotes = [-1, 1].map((s) => ({ s, bras: [bloc([34, 1, 22], blanc), bloc([28, 1, 19], blanc)], coude: rond(19, 34, gris), pied: tige(12, blanc), bas: tige(9, gris), semelle: bloc([110, 8, 60], unie('#22282b', 0.6), [0, 0, 0], 3) }))
  const tout = groupe(toile, ...cotes.flatMap((c) => [...c.bras, c.coude, c.pied, c.bas, c.semelle]))
  tout.traverse((x) => { x.userData.piece = coffre.id })
  a.poser(tout, (mv) => {
    const e = mv.get(barre.id)?.elements, z = e ? e[14] : 0, t = z / avancee
    tout.visible = t > 0.015
    if (!tout.visible) return
    const yb = barre.pos[1] + barre.taille[1] * 0.72 + e![13], zb = barre.pos[2] + z, ya = H * 0.62, za = P * 0.6
    for (let k = 0; k <= n; k++) for (const c of [0, 1]) {
      const u = k / n, creux = -Math.sin(u * Math.PI) * 26 * t
      pos.setXYZ(k * 2 + c, c ? L - 45 : 45, ya + (yb - ya) * u + creux, za + (zb - za) * u)
    }
    pos.needsUpdate = true
    const uv = grille.getAttribute('uv') as THREE.BufferAttribute
    for (let k = 0; k <= n; k++) for (const c of [0, 1]) uv.setXY(k * 2 + c, (c * (L - 90)) / 600, ((k / n) * z) / 600)
    uv.needsUpdate = true
    grille.computeVertexNormals()
    grille.computeBoundingSphere()
    const portee = avancee * 0.515, sol = (a.g.userData.sol as number | undefined) ?? -2050
    for (const { s, bras, coude, pied, bas, semelle } of cotes) {
      const A = V(s < 0 ? 95 : L - 95, H * 0.3, P * 0.7), B = V(s < 0 ? 130 : L - 130, barre.pos[1] + barre.taille[1] * 0.3 + e![13], zb), d = B.clone().sub(A)
      const plie = Math.sqrt(Math.max(0, portee * portee - d.lengthSq() / 4)), C = A.clone().add(B).multiplyScalar(0.5).add(V(-s * plie, 0, 0))
      tendre(bras[0], A, C); tendre(bras[1], C, B)
      coude.position.copy(C)
      // Les pieds se déplient à la fin de la course.
      const k = Math.max(0, Math.min(1, (t - 0.6) / 0.4)), haut = V(s < 0 ? 60 : L - 60, barre.pos[1] + 14 + e![13], zb + barre.taille[2] / 2), fin = haut.y + (sol - haut.y) * k
      for (const x of [pied, bas, semelle]) x.visible = k > 0.03
      if (k > 0.03) { tendre(pied, haut, V(haut.x, haut.y + (fin - haut.y) * 0.55, haut.z)); tendre(bas, V(haut.x, haut.y + (fin - haut.y) * 0.5, haut.z), V(haut.x, fin, haut.z)); semelle.position.set(haut.x, fin + 4, haut.z); semelle.visible = k > 0.97 }
    }
  })
}
let toileFaite: THREE.Material | null = null
/** Toile grise, un peu translucide sous le soleil. */
function toileStore() {
  if (!toileFaite) { const m = tissu('#8d989b').clone(); m.side = THREE.DoubleSide; toileFaite = m }
  return toileFaite
}

/** Le même atelier, tourné pour que cette face soit l'avant : poignées et ferrures se dessinent toujours de face. */
function tourne(a: Atelier, face: CoteBloc): Atelier {
  if (face === 'avant') return a
  const angle = { droite: -90, arriere: 180, gauche: 90 }[face], r = new THREE.Matrix4().makeRotationY((angle * Math.PI) / 180), inverse = r.clone().invert()
  const pt = (p: V3) => V(...p).applyMatrix4(r).toArray()
  const m: Meuble = {
    ...a.m,
    pieces: a.m.pieces.map((p) => {
      if (!droite(p)) return p
      const u = pt(p.pos), v = pt(p.pos.map((x, k) => x + p.taille[k]) as V3), pos = u.map((x, k) => Math.min(x, v[k])) as V3
      const enTravers = face !== 'arriere'
      return { ...p, pos, taille: enTravers ? [p.taille[2], p.taille[1], p.taille[0]] : p.taille, axe: enTravers && p.axe !== 1 ? ((2 - p.axe) as Axe) : p.axe, decoupes: [], contour: p.contour && enTravers ? undefined : p.contour }
    }),
    ouvertures: a.m.ouvertures?.map((o) => ({ ...o, etapes: o.etapes.map((e): Etape => {
      if (e.axe === 1) return { ...e, pivot: pt(e.pivot) as V3 }
      const d = V(0, 0, 0).setComponent(e.axe, 1).applyMatrix4(r).toArray(), k = Math.abs(d[0]) > 0.5 ? 0 : 2
      return { ...e, axe: k, pivot: pt(e.pivot) as V3, valeur: e.valeur * Math.sign(d[k]) }
    }) })),
  }
  const envers = (o: THREE.Object3D) => { const w = groupe(o); w.applyMatrix4(inverse); return w }
  return {
    m, g: a.g,
    meshes: new Map([...a.meshes].map(([id, mesh]) => [id, { add: (o: THREE.Object3D) => { const w = envers(o); w.userData.piece = id; mesh.add(w) } } as unknown as THREE.Mesh])),
    poser: (o, maj) => a.poser(envers(o), maj && ((mv) => maj(new Map([...mv].map(([id, d]) => [id, r.clone().multiply(d).multiply(inverse)]))))),
  }
}

/** Ajoute au groupe d'un meuble ce que sa liste d'achats annonce. */
export function garnir(g: THREE.Group, m: Meuble, meshes: Map<string, THREE.Mesh>) {
  const a: Atelier = { m, g, meshes, poser: (o, maj) => { if (maj) { o.userData.maj = maj; maj(new Map()) } g.add(o) } }
  const achete = (r: RegExp) => m.quincaillerie.some((q) => q.quantite > 0 && r.test(q.nom))
  const pousser = achete(/push/i)
  for (const o of m.ouvertures ?? []) {
    if (o.genre !== 'porte' && o.genre !== 'tiroir') continue
    const b = tourne(a, faceDe(m, o)), t = b.m.ouvertures!.find((x) => x.id === o.id)!, f = facadeDe(b.m, t), e = t.etapes[0]
    if (!f) continue
    poignee(b, t, f, pousser)
    joint(a, m.pieces.find((p) => p.id === f.id)!)
    if (o.genre === 'tiroir') { if (o.etapes.length === 1 && e.type === 'glisser' && e.axe !== 1) glissieres(b, t, f) }
    else if (e.type === 'tourner' && e.axe === 1) charnieres(b, e, f)
    else if (e.type === 'tourner' && e.axe === 0 && e.pivot[1] > f.pos[1] + f.taille[1] / 2 && achete(/vérins/i)) verins(b, e, f)
  }
  const aPlat = m.pieces.filter((p) => p.genre === 'panneau' && p.axe === 1 && droite(p) && !p.contour)
  if (achete(/évier/i)) { const plan = aPlat.filter((p) => p.decoupes.some((d) => d.forme === 'rect')).sort((p, q) => q.pos[1] - p.pos[1])[0]; if (plan) evier(a, plan, achete(/rabattable/i)) }
  if (achete(/seau/i)) { const assise = aPlat.find((p) => p.decoupes.some((d) => d.forme === 'rond')); if (assise) seau(a, assise) }
  if (achete(/tringle/i)) tringle(a)
  const coffre = m.pieces.find((p) => p.dessin === 'store')
  if (coffre) store(a, coffre)
}
