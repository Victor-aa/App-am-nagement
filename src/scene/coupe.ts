import * as THREE from 'three'

export const LOIN = 1e6
export type Points = [number, number, number]

/** Ce que les parois retirées enlèvent à la carrosserie, dans le repère de l'aménagement (mm, plancher à y = 0). */
export interface Coupe {
  /** Seuils au-delà desquels une paroi est retirée : toit (y), gauche (x), droite (-x), arrière (-z). LOIN quand elle reste. */
  murs: THREE.Vector4
  /** Début de la cabine : tout ce qui est devant reste entier. */
  avant: number
  /** Passage de roue arrière gardé entier : z et y du centre, rayon. */
  roue: THREE.Vector3
  /** Découpes des fenêtres, partagées par toutes les matières du véhicule. */
  trous?: Trous
}

/** Nombre de découpes que l'image sait faire à la fois. */
export const TROUS_MAX = 12
/** Chaque découpe : du véhicule fermé vers son repère (z vers dehors) ; demi-largeur, demi-hauteur, rayon des angles et profondeur. */
export interface Trous { matrices: THREE.IUniform<THREE.Matrix4[]>; tailles: THREE.IUniform<THREE.Vector4[]>; nombre: THREE.IUniform<number> }
export const sansTrou = (): Trous => ({
  matrices: { value: Array.from({ length: TROUS_MAX }, () => new THREE.Matrix4()) }, tailles: { value: Array.from({ length: TROUS_MAX }, () => new THREE.Vector4()) }, nombre: { value: 0 },
})
const VIDE = sansTrou()
const DEVANT = 160

/** Le point, pris portes fermées, tombe-t-il dans une découpe ? Même calcul que dans l'image. */
export function perce(t: Trous, p: THREE.Vector3) {
  const q = new THREE.Vector3()
  for (let i = 0; i < t.nombre.value; i++) {
    q.copy(p).applyMatrix4(t.matrices.value[i])
    const { x, y, z: r, w } = t.tailles.value[i]
    if (q.z > DEVANT || q.z < -w) continue
    const a = Math.abs(q.x) - x + r, b = Math.abs(q.y) - y + r
    if (Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) < r) return true
  }
  return false
}
const IMMOBILE = { value: new THREE.Matrix4() }

/** Hauteur sous laquelle la carrosserie reste en place : le plancher, et l'arrondi de l'aile autour de la roue. */
export function hauteurGardee(c: Coupe, z: number) {
  const d = z - c.roue.x, r = c.roue.z
  return Math.abs(d) < r ? Math.max(0, c.roue.y + Math.sqrt(r * r - d * d)) : 0
}

/** Le point est-il enlevé ? Même calcul que dans l'image. Une porte ouverte part avec sa paroi, sans garder son bas ; `marge` enlève aussi ce qui penche vers l'intérieur (un hayon). */
export function enleve(c: Coupe, p: THREE.Vector3, basGarde = true, marge = 0) {
  if (p.z > c.avant) return false
  if (p.y > c.murs.x) return true
  return (p.x > c.murs.y || -p.x > c.murs.z || -p.z > c.murs.w - marge) && (!basGarde || p.y > hauteurGardee(c, p.z))
}

const FONCTION = /* glsl */ `
  varying vec3 vCoupe; uniform vec4 murs; uniform float avant, basGarde, marge; uniform vec3 roue;
  bool enleve(vec3 p) {
    if (p.z > avant) return false;
    if (p.y > murs.x) return true;
    if (p.x <= murs.y && -p.x <= murs.z && -p.z <= murs.w - marge) return false;
    return basGarde < .5 || (p.y > 0. && length(p.zy - roue.xy) > roue.z);
  }
  varying vec3 vTrou; uniform mat4 trous[${TROUS_MAX}]; uniform vec4 taillesTrous[${TROUS_MAX}]; uniform int nombreTrous;
  bool perce(vec3 p) {
    for (int i = 0; i < ${TROUS_MAX}; i++) {
      if (i >= nombreTrous) break;
      vec3 q = (trous[i] * vec4(p, 1.)).xyz; vec4 t = taillesTrous[i];
      if (q.z > ${DEVANT}. || q.z < -t.w) continue;
      vec2 d = abs(q.xy) - t.xy + t.z;
      if (length(max(d, 0.)) + min(max(d.x, d.y), 0.) < t.z) return true;
    }
    return false;
  }`

const suivies = new WeakMap<THREE.Material, (p: THREE.Vector3) => boolean>()
const decoupes = new WeakMap<THREE.Material, { cle: string; refaire: (m: THREE.Material) => void }>()
const numeros = new WeakMap<object, number>()
let dernier = 0
const numero = (o: object) => { if (!numeros.has(o)) numeros.set(o, ++dernier); return numeros.get(o)! }

/** Ce qu'il faut refaire sur une matière de remplacement (calcul des ombres) pour qu'elle garde la même découpe. */
export const decoupe = (m: THREE.Material) => decoupes.get(m)

/** Retire d'une matière ce que la coupe enlève. S'ajoute à ce que la matière change déjà au dessin (son grain). */
/** `ecart` ramène un point d'une porte ouverte à sa place fermée : sa fenêtre part avec elle. */
export function couper(m: THREE.Material, c: Coupe, basGarde: { value: number }, marge = 0, ecart: { value: THREE.Matrix4 } = IMMOBILE) {
  const t = c.trous ?? VIDE
  const avantCompile = m.onBeforeCompile, cle = m.customProgramCacheKey.call(m)
  m.onBeforeCompile = (s, r) => {
    avantCompile.call(m, s, r)
    Object.assign(s.uniforms, { murs: { value: c.murs }, avant: { value: c.avant }, roue: { value: c.roue }, basGarde, marge: { value: marge }, ecart, trous: t.matrices, taillesTrous: t.tailles, nombreTrous: t.nombre })
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCoupe, vTrou; uniform mat4 ecart;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvCoupe = (modelMatrix * vec4(transformed, 1.)).xyz; vTrou = (ecart * vec4(vCoupe, 1.)).xyz;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>${FONCTION}`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (enleve(vCoupe) || perce(vTrou)) discard;')
  }
  m.customProgramCacheKey = () => `coupe-${cle}`
  decoupes.set(m, { cle: `coupe ${numero(basGarde)} ${marge} ${numero(ecart)}`, refaire: (x) => couper(x, c, basGarde, marge, ecart) })
  suivies.set(m, (p) => enleve(c, p, basGarde.value > 0.5, marge) || (t.nombre.value > 0 && perce(t, p.clone().applyMatrix4(ecart.value))))
}

/** Retire ce qui est à moins de `axe` du milieu du véhicule, ou devant `fin` : l'essieu, le tablier. */
export function borner(m: THREE.Material, axe: number, fin: number) {
  const avantCompile = m.onBeforeCompile, cle = m.customProgramCacheKey.call(m)
  m.onBeforeCompile = (s, r) => {
    avantCompile.call(m, s, r)
    s.uniforms.bornes = { value: new THREE.Vector2(axe, fin) }
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vBorne;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvBorne = (modelMatrix * vec4(transformed, 1.)).xz;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vBorne; uniform vec2 bornes;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (abs(vBorne.x) < bornes.x || vBorne.y > bornes.y) discard;')
  }
  m.customProgramCacheKey = () => `borne-${cle}`
  decoupes.set(m, { cle: `borne ${axe} ${fin}`, refaire: (x) => borner(x, axe, fin) })
}

/** Vrai quand la coupe laisse voir ce point de l'objet. */
export const reste = (m: THREE.Material, p: THREE.Vector3) => !suivies.get(m)?.(p)

/**
 * Peau extérieure de la carrosserie le long d'une suite de droites parallèles à l'axe `vers`.
 * Chaque droite passe par (a, b) sur les deux autres axes, a croissant. Renvoie le point le plus éloigné du centre, de chaque côté.
 */
export function peau(meshes: THREE.Mesh[], axes: [number, number, number], droites: [number, number][]): { max: number; min: number }[] {
  const [ia, ib, ic] = axes, r = droites.map(() => ({ max: -Infinity, min: Infinity }))
  const pas = (droites[droites.length - 1][0] - droites[0][0]) / (droites.length - 1), a0 = droites[0][0]
  const s = [0, 1, 2].map(() => new THREE.Vector3())
  for (const m of meshes) {
    m.updateWorldMatrix(true, false)
    const pos = m.geometry.getAttribute('position'), index = m.geometry.index
    const pts = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) s[0].fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).toArray(pts, i * 3)
    const n = index ? index.count : pos.count
    for (let t = 0; t < n; t += 3) {
      const [i, j, k] = [0, 1, 2].map((e) => (index ? index.getX(t + e) : t + e) * 3)
      const xa = pts[i + ia], xb = pts[j + ia], xc = pts[k + ia]
      const de = Math.max(0, Math.ceil((Math.min(xa, xb, xc) - a0) / pas)), a = Math.min(droites.length - 1, Math.floor((Math.max(xa, xb, xc) - a0) / pas))
      if (de > a) continue
      const ya = pts[i + ib], yb = pts[j + ib], yc = pts[k + ib], aire = (xb - xa) * (yc - ya) - (xc - xa) * (yb - ya)
      if (Math.abs(aire) < 1e-6) continue
      for (let q = de; q <= a; q++) {
        const [x, y] = droites[q]
        const u = ((x - xa) * (yc - ya) - (xc - xa) * (y - ya)) / aire, v = ((xb - xa) * (y - ya) - (x - xa) * (yb - ya)) / aire
        if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue
        const z = pts[i + ic] + u * (pts[j + ic] - pts[i + ic]) + v * (pts[k + ic] - pts[i + ic])
        if (z > r[q].max) r[q].max = z
        if (z < r[q].min) r[q].min = z
      }
    }
  }
  return r
}

/** Bande de surface entre deux bords parcourus ensemble. */
export function bande(bords: [Points, Points][]): THREE.BufferGeometry {
  const p: number[] = [], ordre: number[] = []
  bords.forEach(([a, b], i) => { p.push(...a, ...b); if (i) { const k = i * 2; ordre.push(k - 2, k - 1, k, k, k - 1, k + 1) } })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setIndex(ordre)
  g.computeVertexNormals()
  return g
}
