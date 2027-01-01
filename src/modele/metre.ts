// Mètre libre : ce que l'on mesure dans le van au point visé, avec les meubles déjà posés. En mm, plancher à y = 0.
import * as THREE from 'three'
import { boitesPassages, largeurA, niveaux, pencheA, reculA } from './controles'
import type { Axe, V3, Vehicule } from './types'

export interface Trait { a: V3; b: V3; nom: string }
/** Rectangle occupé par un meuble, tel qu'on le voit de face. */
export interface Silhouette { min: V3; max: V3; nom?: string }

const NOMS = ['Largeur', 'Hauteur', 'Longueur'], PAROI = 'Hauteur jusqu’à la paroi'
const vec = (p: V3) => new THREE.Vector3(...p)

/**
 * Faces intérieures du van aux cotes du projet. Elles ne se touchent que de l'intérieur :
 * de dehors, le rayon les traverse, comme le regard à travers une paroi retirée.
 */
export function coque(v: Vehicule): THREE.Group {
  const g = new THREE.Group(), c = v.chargement, L = c.longueur / 2, H = c.hauteur, matiere = new THREE.MeshBasicMaterial()
  const face = (nom: string, pts: V3[], vers: V3) => {
    const p = pts.map(vec), n = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0]))
    if (n.dot(vec(vers)) < 0) p.reverse()
    const geo = new THREE.BufferGeometry().setFromPoints(p)
    geo.setIndex(p.slice(2).flatMap((_, k) => [0, k + 1, k + 2]))
    const m = new THREE.Mesh(geo, matiere)
    m.name = nom
    m.userData.contour = p
    g.add(m)
  }
  const ys = niveaux(v), fond = (y: number) => reculA(v, y) - L, tete = (y: number) => L - pencheA(v, y)
  const bas = largeurA(v, 0) / 2, haut = largeurA(v, H) / 2
  face('plancher', [[-bas, 0, -L], [bas, 0, -L], [bas, 0, L], [-bas, 0, L]], [0, 1, 0])
  face('plafond', [[-haut, H, fond(H)], [haut, H, fond(H)], [haut, H, tete(H)], [-haut, H, tete(H)]], [0, -1, 0])
  for (let k = 1; k < ys.length; k++) {
    const y0 = ys[k - 1], y1 = ys[k], x0 = largeurA(v, y0) / 2, x1 = largeurA(v, y1) / 2
    for (const s of [-1, 1]) face('paroi', [[s * x0, y0, fond(y0)], [s * x0, y0, tete(y0)], [s * x1, y1, tete(y1)], [s * x1, y1, fond(y1)]], [-s, 0, 0])
    for (const [z0, z1] of [[fond(y0), fond(y1)], [tete(y0), tete(y1)]]) face('bout', [[-x0, y0, z0], [x0, y0, z0], [x1, y1, z1], [-x1, y1, z1]], [0, 0, z0 === fond(y0) ? 1 : -1])
  }
  for (const b of boitesPassages(v)) {
    const p = (x: number, y: number, z: number): V3 => [b.centre[0] + (x * b.taille[0]) / 2, b.centre[1] + (y * b.taille[1]) / 2, b.centre[2] + (z * b.taille[2]) / 2], s = -Math.sign(b.centre[0])
    face('passage', [p(-1, 1, -1), p(1, 1, -1), p(1, 1, 1), p(-1, 1, 1)], [0, 1, 0])
    face('passage', [p(s, -1, -1), p(s, 1, -1), p(s, 1, 1), p(s, -1, 1)], [s, 0, 0])
    for (const z of [-1, 1]) face('passage', [p(-1, -1, z), p(1, -1, z), p(1, 1, z), p(-1, 1, z)], [0, 0, z])
  }
  g.updateMatrixWorld(true)
  return g
}

/** Direction où mesurer depuis une face : droit vers le haut, le côté ou le bout ; un meuble posé de biais garde la sienne. */
export function directionDepuis(normale: THREE.Vector3, duVan: boolean): THREE.Vector3 {
  const a = normale.toArray().map(Math.abs), k = a[1] > 0.7 ? 1 : a[0] >= a[2] ? 0 : 2
  const plat = new THREE.Vector3(normale.x, 0, normale.z).normalize()
  if (k !== 1 && !duVan && Math.max(Math.abs(plat.x), Math.abs(plat.z)) < 0.995) return plat
  return new THREE.Vector3().setComponent(k, Math.sign(normale.getComponent(k)) || 1)
}

/** Nom de la distance entre deux points : une direction du van, ou simplement « Distance » en biais. */
export function nommer(a: V3, b: V3): string {
  const d = a.map((x, k) => Math.abs(x - b[k])), libres = d.filter((x) => x > 1)
  return libres.length === 1 ? NOMS[d.findIndex((x) => x > 1)] : 'Distance'
}

/** Espace libre depuis un point, tout droit jusqu'au premier obstacle. */
export function espaceLibre(point: THREE.Vector3, dir: THREE.Vector3, obstacles: THREE.Object3D[], depuis = ''): Trait | null {
  const t = new THREE.Raycaster(point.clone().addScaledVector(dir, 0.5), dir).intersectObjects(obstacles, true).find((x) => (x.object as THREE.Mesh).isMesh)
  if (!t || t.distance < 0.5) return null
  const a = point.toArray() as V3, b = point.clone().addScaledVector(dir, t.distance + 0.5).toArray() as V3, bouts = [depuis, t.object.name]
  const nom = nommer(a, b)
  // Près d'un bord, la paroi penche : elle arrête la mesure avant le plafond.
  const fin = nom === 'Hauteur' && bouts.includes('paroi') ? PAROI : nom === 'Distance' ? nom : `${nom} libre`
  return { a, b, nom: bouts.includes('plancher') && bouts.includes('plafond') ? 'Hauteur sous plafond' : fin }
}

/**
 * En vue de face (dessus, côté, arrière) : les deux cotes qui passent par le point visé, jusqu'à ce qu'on voit autour.
 * Sur un meuble, ce sont les siennes. `axe` est la direction du regard ; `meubles` va du plus proche au plus lointain.
 */
export function croix(v: Vehicule, axe: Axe, point: V3, meubles: Silhouette[]): Trait[] {
  const c = v.chargement, r = v.passagesRoue, [x, y, z] = point
  const dans = (b: Silhouette, k: number) => point[k] >= b.min[k] && point[k] <= b.max[k]
  const axes = ([0, 1, 2] as Axe[]).filter((k) => k !== axe)
  const trait = (k: Axe, min: number, max: number, nom: string): Trait => {
    const a: V3 = [...point], b: V3 = [...point]
    a[k] = min; b[k] = max
    return { a, b, nom }
  }
  const vise = meubles.find((b) => axes.every((k) => dans(b, k)))
  if (vise) return axes.map((k) => trait(k, vise.min[k], vise.max[k], `${NOMS[k]} du ${vise.nom ?? 'meuble'}`))
  if (y < 0 || y > c.hauteur || z > c.longueur / 2 - pencheA(v, y) || z < reculA(v, y) - c.longueur / 2 || (axe !== 0 && Math.abs(x) > largeurA(v, y) / 2)) return []
  const roue = r && axe !== 0 && (axe === 2 || Math.abs(z - r.z) < r.longueur / 2) ? { bord: c.largeur / 2 - r.largeur, haut: r.hauteur } : null
  if (roue && y < roue.haut && Math.abs(x) > roue.bord) return []
  return axes.map((k) => {
    let min = reculA(v, y) - c.longueur / 2, max = c.longueur / 2 - pencheA(v, y)
    if (k === 0) { max = roue && y < roue.haut ? Math.min(roue.bord, largeurA(v, y) / 2) : largeurA(v, y) / 2; min = -max }
    if (k === 1) {
      min = 0; max = c.hauteur
      if (axe === 2) {
        // Près d'une paroi qui penche, c'est elle qui arrête la mesure.
        const large = (h: number) => largeurA(v, h) / 2 >= Math.abs(x) && z >= reculA(v, h) - c.longueur / 2 && z <= c.longueur / 2 - pencheA(v, h)
        for (max = y; max < c.hauteur && large(max + 1);) max++
        for (min = y; min > 0 && large(min - 1);) min--
        max = Math.min(c.hauteur, max); min = Math.max(0, min)
        if (roue && Math.abs(x) > roue.bord) min = Math.max(min, roue.haut)
      }
    }
    let libre = true
    const penche = k === 1 && max < c.hauteur
    const autre = axes.find((a) => a !== k)!
    for (const b of meubles) {
      if (!dans(b, autre)) continue
      if (b.max[k] <= point[k] && b.max[k] > min) { min = b.max[k]; libre = false }
      if (b.min[k] >= point[k] && b.min[k] < max) { max = b.min[k]; libre = false }
    }
    return trait(k, min, max, k === 1 && libre && min === 0 && max === c.hauteur ? 'Hauteur sous plafond' : penche && libre ? PAROI : `${NOMS[k]} libre`)
  }).filter((t) => t.a.some((a, k) => Math.abs(a - t.b[k]) > 0.5))
}

export const longueurDe = (t: Trait) => vec(t.a).distanceTo(vec(t.b))

/** Ce que fait une distance en biais dans chaque direction ; vide si elle est droite. */
export function detail(t: Trait): { nom: string; valeur: number }[] {
  const d = t.a.map((a, k) => ({ nom: NOMS[k], valeur: Math.abs(a - t.b[k]) })).filter((x) => x.valeur > 1)
  return d.length > 1 ? d : []
}
