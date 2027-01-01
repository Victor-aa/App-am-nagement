// Fait suivre à l'intérieur d'un GLB du catalogue les cotes corrigées par l'utilisateur. L'extérieur et les portes ne bougent pas :
// le déplacement est complet dans la zone de chargement et s'éteint en allant vers la tôle.
import * as THREE from 'three'
import { largeurA } from '../modele/controles'
import type { Vehicule } from '../modele/types'

const INTERIEUR = /^(plancher|parois_interieures|plafond_interieur|banquette_\w+)$/i
const VOISINS = /^(parois_avant|carrosserie)$/i
const PASSAGES = /^(passages?_de_roue|roues)$/i

const borner = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
/** 1 jusqu'à `a`, 0 à partir de `b`. */
const fondu = (x: number, a: number, b: number) => borner((b - x) / (b - a), 0, 1)
const entre = (a: number, b: number, t: number) => a + (b - a) * t

/** Déplacement d'un point de l'intérieur, en mm, dans le repère du véhicule. */
export function deformation(o: Vehicule, v: Vehicule) {
  const a = o.chargement, b = v.chargement
  const sol0 = a.position.y, dSol = b.position.y - sol0
  const ar0 = a.position.z - a.longueur / 2, av0 = ar0 + a.longueur, ar1 = b.position.z - b.longueur / 2, av1 = ar1 + b.longueur
  const r0 = o.passagesRoue, r1 = v.passagesRoue
  const e0 = r0 ? a.largeur / 2 - r0.largeur : 0, e1 = r1 ? b.largeur / 2 - r1.largeur : e0
  const p0 = r0 ? a.position.z + r0.z - r0.longueur / 2 : 0, p1 = r1 ? b.position.z + r1.z - r1.longueur / 2 : p0
  return (p: THREE.Vector3, passage: boolean): THREE.Vector3 => {
    const x = Math.abs(p.x), h = p.y - sol0, dans = borner(h, 0, a.hauteur)
    const demi0 = largeurA(o, dans) / 2, demi1 = largeurA(v, (dans * b.hauteur) / a.hauteur) / 2
    const force = fondu(x, demi0 + 25, demi0 + 100) * fondu(-h, 0, 150) * fondu(h, a.hauteur + 30, a.hauteur + 45)
      * fondu(ar0 - p.z, 0, 60) * fondu(p.z - av0, 0, 200)
    const paroi = (demi1 - demi0) * Math.min(1, x / demi0)
    const t = (p.z - ar0) / a.longueur
    let dx = paroi, dy = dSol + dans * (b.hauteur / a.hauteur - 1)
    let dz = entre(ar1 - ar0, av1 - av0, borner(t, 0, 1))
    if (r0 && r1 && (passage || (h < r0.hauteur + 60 && x > e0 - 5 && x < demi0 && p.z > p0 - 30 && p.z < p0 + r0.longueur + 30))) {
      const long = borner(p.z - p0, 0, r0.longueur)
      dx = entre(e1 - e0, paroi, borner((x - e0) / Math.max(1, demi0 - e0), 0, 1))
      dy = dSol + borner(h, 0, r0.hauteur) * (r1.hauteur / r0.hauteur - 1)
      dz = p1 - p0 + long * (r1.longueur / r0.longueur - 1)
    }
    return new THREE.Vector3(Math.sign(p.x) * dx, dy, dz).multiplyScalar(force)
  }
}

const pareil = (a: Vehicule, b: Vehicule) => JSON.stringify([a.chargement, a.passagesRoue]) === JSON.stringify([b.chargement, b.passagesRoue])

/** `modele` est la scène brute du GLB, en mètres. */
export function ajusterInterieur(modele: THREE.Object3D, origine: Vehicule, v: Vehicule) {
  if (pareil(origine, v)) return
  const deplacer = deformation(origine, v)
  modele.updateMatrixWorld(true)
  const versModele = modele.matrixWorld.clone().invert()
  modele.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const noms: string[] = []
    for (let p: THREE.Object3D | null = mesh; p && p !== modele; p = p.parent) noms.push(p.name)
    const passage = noms.some((n) => PASSAGES.test(n))
    if (!passage && !noms.some((n) => INTERIEUR.test(n) || VOISINS.test(n))) return
    const m = versModele.clone().multiply(mesh.matrixWorld), inverse = m.clone().invert()
    const g = mesh.geometry.clone(), source = g.getAttribute('position'), pos = new Float32Array(source.count * 3), q = new THREE.Vector3()
    for (let i = 0; i < source.count; i++) {
      q.fromBufferAttribute(source, i).applyMatrix4(m).multiplyScalar(1000)
      q.add(deplacer(q, passage)).multiplyScalar(0.001).applyMatrix4(inverse).toArray(pos, i * 3)
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.boundingBox = g.boundingSphere = null
    mesh.geometry = g
  })
}
