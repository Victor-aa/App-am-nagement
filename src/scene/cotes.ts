import * as THREE from 'three'
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'

const materiau = (couleur: string) => new THREE.LineBasicMaterial({ color: couleur, depthTest: false, transparent: true })
const TRAITS = { cote: materiau('#c0562a'), espace: materiau('#2c5f4c') }

export const mm = (v: number) => (Math.round(v * 10) / 10).toLocaleString('fr-FR')

/** Ligne de cote entre a et b, déportée de `ecart`, avec ses attaches et sa valeur. */
export function cote(a: THREE.Vector3, b: THREE.Vector3, ecart: THREE.Vector3, genre: keyof typeof TRAITS = 'cote', texte?: string): THREE.Object3D {
  const g = new THREE.Group()
  const a2 = a.clone().add(ecart), b2 = b.clone().add(ecart)
  const dir = b.clone().sub(a).normalize()
  const travers = ecart.lengthSq() > 1 ? ecart.clone().normalize() : Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)
  const pts = [a2, b2]
  if (ecart.lengthSq() > 1) pts.push(a, a2.clone().addScaledVector(travers, 15), b, b2.clone().addScaledVector(travers, 15))
  for (const p of [a2, b2]) {
    const o = dir.clone().add(travers).multiplyScalar(9)
    pts.push(p.clone().sub(o), p.clone().add(o))
  }
  const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), TRAITS[genre])
  l.renderOrder = 10
  g.add(l)
  const el = document.createElement('div')
  el.className = `cote cote-${genre}`
  el.textContent = texte ?? mm(a.distanceTo(b))
  const et = new CSS2DObject(el)
  et.position.copy(a2).add(b2).multiplyScalar(0.5)
  g.add(et)
  return g
}

/** Largeur, hauteur et profondeur d'une boîte locale, transformées par `m`. */
export function cotesBoite(taille: THREE.Vector3, m: THREE.Matrix4, deport: number): THREE.Object3D[] {
  const p = (x: number, y: number, z: number) => new THREE.Vector3(x * taille.x, y * taille.y, z * taille.z).applyMatrix4(m)
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).transformDirection(m).multiplyScalar(deport)
  return [
    cote(p(0, 0, 1), p(1, 0, 1), v(0, 0, 1)),
    cote(p(1, 0, 1), p(1, 1, 1), v(1, 0, 0)),
    cote(p(1, 0, 0), p(1, 0, 1), v(1, 0, 0)),
  ]
}
