// Dessine l'isolation et l'habillage choisis, contre la tôle, dans le repère de l'aménagement (mm, plancher fini à y = 0).
// Les noms des groupes comptent : Carrosserie s'en sert pour les couper avec leur paroi et les rendre transparents.
import * as THREE from 'three'
import { largeurA, reculA } from '../modele/controles'
import { baiePorte, coucheVide, epaisseurDe, produitDe, vehiculeTole } from '../modele/habillage'
import type { Couche, Materiau, Point, Vehicule } from '../modele/types'
import { matieresBois, tissu, TRAME_BOIS, TRAME_TISSU, unie } from './matieres'

const LAME = 100, RAINURE = 3
interface Aspect { face: THREE.Material; chant: THREE.Material; trame: number; /** Largeur des lames d'un lambris. */ lames?: number }

/** Ce qu'on voit une fois tout posé : la dernière couche. */
function aspect(c: Couche): Aspect {
  const r = produitDe(c, 'revetement'), p = produitDe(c, 'panneau')
  const bois = (nom: string, couleur: string, epaisseur: number) => matieresBois({ nom, epaisseur } as Materiau, couleur, false)
  const chant = p ? bois(p.id === 'lambris10' ? 'pin' : p.nom, p.couleur, p.epaisseur)[1] : unie('#8d8f90', 0.9)
  if (r?.id === 'feutrine') return { face: tissu(r.couleur), chant: tissu(r.couleur), trame: TRAME_TISSU }
  if (r) return { face: bois('chêne', r.couleur, 3)[0], chant, trame: TRAME_BOIS[0], lames: 180 }
  if (p) return { face: bois(p.id === 'lambris10' ? 'pin' : p.nom, p.couleur, p.epaisseur)[0], chant, trame: TRAME_BOIS[0], lames: p.id === 'lambris10' ? LAME : undefined }
  const nu = produitDe(c, 'isolant') ?? produitDe(c, 'tasseau')!
  return { face: unie(nu.couleur, 0.95), chant: unie(nu.couleur, 0.95), trame: 1000 }
}

class Faces {
  private p: number[] = []
  private uv: number[] = []
  /** Quadrilatère a b c d, avec les coordonnées de texture de chaque coin en mm. */
  quad(pts: [number, number, number][], uv: Point[], trame: number) {
    for (const i of [0, 1, 2, 0, 2, 3]) { this.p.push(...pts[i]); this.uv.push(uv[i][0] / trame, uv[i][1] / trame) }
  }
  mesh(m: THREE.Material) {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.computeVertexNormals()
    return new THREE.Mesh(g, m)
  }
}

/** Ligne avec une rainure tous les `lames` mm, creusée vers la tôle ; `creux` donne la direction en chaque point. */
function rainurer(ligne: Point[], lames: number | undefined, creux: Point): Point[] {
  if (!lames) return ligne
  const r: Point[] = [ligne[0]]
  let parcouru = 0, prochaine = lames
  for (let k = 1; k < ligne.length; k++) {
    const [a, b] = [ligne[k - 1], ligne[k]], l = Math.hypot(b[0] - a[0], b[1] - a[1])
    const en = (d: number, e: number): Point => [a[0] + ((b[0] - a[0]) * d) / l + creux[0] * e, a[1] + ((b[1] - a[1]) * d) / l + creux[1] * e]
    while (prochaine + RAINURE < parcouru + l) {
      const d = prochaine - parcouru
      if (d > RAINURE) r.push(en(d - RAINURE, 0), en(d, RAINURE), en(d + RAINURE, 0))
      prochaine += lames
    }
    parcouru += l
    r.push(b)
  }
  return r
}

/** Panneau tiré le long du véhicule : `ligne` est sa face visible en coupe, dont `dehors` donne le côté tôle. */
function tirer(groupe: THREE.Group, a: Aspect, ligne: Point[], ep: number, dehors: Point, troncons: [number, number][]) {
  const face = new Faces(), chant = new Faces()
  const vers = ([x, y]: Point): Point => [x + dehors[0] * ep, y + dehors[1] * ep]
  for (const [z0, z1] of troncons) {
    let v = 0
    for (let k = 1; k < ligne.length; k++) {
      const [p, q] = [ligne[k - 1], ligne[k]], w = v + Math.hypot(q[0] - p[0], q[1] - p[1])
      face.quad([[...p, z0], [...p, z1], [...q, z1], [...q, z0]], [[z0, v], [z1, v], [z1, w], [z0, w]], a.trame)
      const [p2, q2] = [vers(p), vers(q)]
      for (const z of [z0, z1]) chant.quad([[...p, z], [...q, z], [...q2, z], [...p2, z]], [[v, 0], [w, 0], [w, ep], [v, ep]], a.trame)
      v = w
    }
    // Les deux bords longs : bas et haut d'une paroi, ou bord de la baie de porte.
    for (const p of [ligne[0], ligne[ligne.length - 1]]) { const p2 = vers(p); chant.quad([[...p, z0], [...p, z1], [...p2, z1], [...p2, z0]], [[z0, 0], [z1, 0], [z1, ep], [z0, ep]], a.trame) }
  }
  groupe.add(face.mesh(a.face), chant.mesh(a.chant))
}

/** Habillage du projet, ou null s'il n'y en a pas. */
export function dessinerHabillage(v: Vehicule): THREE.Group | null {
  if (!v.habille) return null
  const h = v.habille.choix, c = v.chargement, L = c.longueur / 2, H = c.hauteur, tout = new THREE.Group()
  const groupe = (nom: string) => { const g = new THREE.Group(); g.name = nom; tout.add(g); return g }
  // Un isolant logé dans les creux n'a pas d'épaisseur : il est dessiné juste devant la tôle.
  const ep = (x: Couche) => Math.max(1.5, epaisseurDe(x)), avance = (x: Couche) => ep(x) - epaisseurDe(x)
  if (!coucheVide(h.parois)) {
    const x = h.parois!, a = aspect(x), g = groupe('parois_habillage'), e = ep(x)
    const porte = baiePorte(vehiculeTole(v)), linteau = porte ? porte.hauteur - epaisseurDe(h.plancher) : 0
    const bornes = (y0: number, y1: number) => [y0, ...(c.profil ?? []).map((p) => p.hauteur).filter((y) => y > y0 && y < y1).sort((p, q) => p - q), y1]
    // Sous une lunette inclinée, le haut du panneau s'arrête avant la vitre.
    const droit = c.recul?.filter((p) => !p.recul).at(-1)?.hauteur ?? H
    for (const s of [1, -1] as const) {
      const pan = (y0: number, y1: number, t: [number, number][]): void => {
        if (y0 < droit && y1 > droit) { pan(y0, droit, t); return pan(droit, y1, t) }
        const fond = y1 > droit ? reculA(v, y1) - L : -L
        t = t.map(([p, q]) => [Math.max(p, fond), q])
        const utiles = t.filter(([p, q]) => q - p > 1)
        if (y1 - y0 < 1 || !utiles.length) return
        tirer(g, a, rainurer(bornes(y0, y1).map((y): Point => [s * (largeurA(v, y) / 2 - avance(x)), y]), a.lames, [s, 0]), e, [s, 0], utiles)
      }
      if (porte?.cote === s) { pan(0, linteau, [[-L, porte.z0], [porte.z1, L]]); pan(linteau, H, [[-L, L]]) }
      else pan(0, H, [[-L, L]])
    }
  }
  if (!coucheVide(h.plafond)) {
    const x = h.plafond!, a = aspect(x), l = largeurA(v, H) / 2 + epaisseurDe(h.parois), y = H - avance(x)
    tirer(groupe('plafond_habillage'), a, rainurer([[-l, y], [l, y]], a.lames, [0, 1]), ep(x), [0, 1], [[reculA(v, H) - L, L]])
  }
  if (!coucheVide(h.plancher)) {
    const x = h.plancher!, a = aspect(x), l = largeurA(v, 0) / 2 + epaisseurDe(h.parois), y = avance(x)
    // Un rouleau n'a pas de joint : seule son image montre des lames.
    tirer(groupe('plancher_habillage'), a, [[-l, y], [l, y]], ep(x), [0, -1], [[-L, L]])
  }
  return tout
}
