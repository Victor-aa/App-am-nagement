// Matières des meubles : bois, chants, stratifiés, tissus et métaux. Bois et tissus viennent de photos ; le reste est dessiné une fois, à la demande.
import * as THREE from 'three'
import bouleau from '../assets/matieres/bouleau.jpg'
import chants from '../assets/matieres/chants.jpg'
import chene from '../assets/matieres/chene.jpg'
import okoume from '../assets/matieres/okoume.jpg'
import peuplier from '../assets/matieres/peuplier.jpg'
import sapin from '../assets/matieres/sapin.jpg'
import toileRelief from '../assets/matieres/toile-relief.jpg'
import toileImage from '../assets/matieres/toile.jpg'
import type { Materiau } from '../modele/types'

const suite = (graine: number) => () => ((graine = (graine * 16807) % 2147483647) / 2147483647)

/** Bruit lissé qui se raccorde bord à bord : `nx` et `ny` sont le nombre de cases dans l'image. */
function bruit(nx: number, ny: number, graine: number) {
  const h = suite(graine)
  const v = Float32Array.from({ length: nx * ny }, h)
  const doux = (t: number) => t * t * (3 - 2 * t)
  return (x: number, y: number) => {
    const fx = x * nx, fy = y * ny, ix = Math.floor(fx), iy = Math.floor(fy)
    const tx = doux(fx - ix), ty = doux(fy - iy)
    const x0 = ix % nx, x1 = (ix + 1) % nx, y0 = (iy % ny) * nx, y1 = ((iy + 1) % ny) * nx
    const a = v[y0 + x0] + (v[y0 + x1] - v[y0 + x0]) * tx, b = v[y1 + x0] + (v[y1 + x1] - v[y1 + x0]) * tx
    return a + (b - a) * ty
  }
}

function image(l: number, h: number, pixel: (x: number, y: number) => [number, number, number], couleur = true) {
  const c = document.createElement('canvas')
  c.width = l
  c.height = h
  const g = c.getContext('2d')!
  const d = g.createImageData(l, h)
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < l; i++) {
    const p = pixel(i / l, j / h)
    d.data[k++] = p[0] * 255; d.data[k++] = p[1] * 255; d.data[k++] = p[2] * 255; d.data[k++] = 255
  }
  g.putImageData(d, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  if (couleur) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

const memo = <T>(f: (cle: string) => T) => {
  const m = new Map<string, T>()
  return (cle: string) => { let v = m.get(cle); if (v === undefined) m.set(cle, (v = f(cle))); return v }
}

/** Longueur et largeur de bois, en mm, couvertes par une unité des coordonnées de texture. */
export const TRAME_BOIS: [number, number] = [1000, 1000]
/** Longueur de chant couverte par une unité, en mm. */
export const TRAME_CHANT = 400

type Essence = 'peuplier' | 'bouleau' | 'okoume' | 'chene' | 'sapin'
/** Photos de vrais bois et tissus : fichier, et longueur réelle photographiée en mm. Voir src/assets/matieres/LICENCES.md. */
const PHOTOS: Record<Essence, [string, number]> = {
  peuplier: [peuplier, 1000], bouleau: [bouleau, 1000], okoume: [okoume, 1000], chene: [chene, 1830], sapin: [sapin, 700],
}

const attentes: Promise<unknown>[] = []
function photo(url: string, couleur = true) {
  const t = new THREE.Texture()
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  if (couleur) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  attentes.push(new THREE.ImageLoader().loadAsync(url).then((i) => { t.image = i; t.needsUpdate = true }).catch(() => {}))
  return t
}
/** Une photo répétée autrement : l'image n'est envoyée qu'une fois à la carte graphique. */
function repeter(t: THREE.Texture, u: number, v: number) {
  const c = t.clone()
  c.repeat.set(u, v)
  if (t.image) c.needsUpdate = true
  return c
}
const photos = memo((cle) => photo(cle))
const reliefs = memo((cle) => photo(cle, false))

/** À attendre avant le premier dessin. Une photo illisible laisse la couleur unie du matériau. */
export async function matieresPretes() {
  for (const [f] of Object.values(PHOTOS)) photos(f)
  photos(chants); photos(toileImage); reliefs(toileRelief)
  await Promise.all(attentes)
}

const bois = memo((cle) => {
  const [f, mm] = PHOTOS[cle as Essence]
  return repeter(photos(f), TRAME_BOIS[0] / mm, TRAME_BOIS[1] / mm)
})

/** Tranche de contreplaqué : la photo montre 128 plis, on n'en garde que le nombre de l'épaisseur. */
const plis = memo((cle) => repeter(photos(chants), TRAME_CHANT / 260, Number(cle) / 128))

/** Bout d'un tasseau : les cernes vues en coupe. */
const bout = memo(() => {
  const n = bruit(8, 8, 71)
  return image(128, 128, (x, y) => {
    const r = Math.hypot(x - 0.3, y + 0.7) * 11 + n(x, y) * 0.5, t = r - Math.floor(r)
    const k = 0.14 + 0.3 * t ** 2
    return [1 - k * 0.6, 1 - k * 0.9, 1 - k * 1.3]
  })
})

const grain = memo((cle) => {
  const force = Number(cle), a = bruit(256, 256, 61), b = bruit(40, 40, 67)
  return image(256, 256, (x, y) => { const k = 1 - force * (0.7 * a(x, y) + 0.3 * b(x, y)); return [k, k, k] })
})

/** Côté d'un carré de tissu, en mm. */
export const TRAME_TISSU = 271

export type Metal = 'inox' | 'chrome' | 'zingue' | 'noir' | 'alu' | 'laiton'
const METAUX: Record<Metal, THREE.MeshStandardMaterialParameters> = {
  inox: { color: '#c3c8ca', metalness: 0.85, roughness: 0.3 },
  chrome: { color: '#dfe3e5', metalness: 0.95, roughness: 0.12 },
  zingue: { color: '#a9b0b3', metalness: 0.75, roughness: 0.42 },
  noir: { color: '#22272a', metalness: 0.2, roughness: 0.48 },
  alu: { color: '#c2c8cb', metalness: 0.75, roughness: 0.38 },
  laiton: { color: '#b9974e', metalness: 0.85, roughness: 0.32 },
}
export const metal = memo((cle) => new THREE.MeshStandardMaterial(METAUX[cle as Metal])) as (m: Metal) => THREE.MeshStandardMaterial

const memoMatiere = memo((cle) => {
  const [genre, couleur, detail] = cle.split('|')
  const base = { color: couleur }
  switch (genre) {
    case 'bois': return new THREE.MeshStandardMaterial({ ...base, map: bois(detail), bumpMap: bois(detail), bumpScale: 0.6, roughness: 0.52 })
    case 'plis': return new THREE.MeshStandardMaterial({ ...base, map: plis(detail), roughness: 0.85 })
    case 'bout': return new THREE.MeshStandardMaterial({ ...base, map: bout(''), roughness: 0.9 })
    case 'grain': return new THREE.MeshStandardMaterial({ ...base, map: grain(detail), roughness: 0.8 })
    case 'tissu': return new THREE.MeshStandardMaterial({ ...base, map: photos(toileImage), normalMap: reliefs(toileRelief), normalScale: new THREE.Vector2(1.6, 1.6), roughness: 0.95 })
    default: return new THREE.MeshStandardMaterial({ ...base, roughness: Number(detail) })
  }
})
export const unie = (couleur: string, roughness = 0.5) => memoMatiere(`unie|${couleur}|${roughness}`)
export const tissu = (couleur: string) => memoMatiere(`tissu|${couleur}|`)

const plus = (couleur: string, k: number) => `#${new THREE.Color(couleur).multiplyScalar(k).getHexString()}`

/** Matières de la face et du chant d'un panneau, ou de la face et du bout d'une barre. */
export function matieresBois(m: Materiau | undefined, couleur: string, barre: boolean): [THREE.Material, THREE.Material] {
  const nom = `${m?.id ?? ''} ${m?.nom ?? ''}`.toLocaleLowerCase('fr')
  if (barre) {
    if (/alu|acier|métal/.test(nom)) return [metal('alu'), metal('alu')]
    return [memoMatiere(`bois|${couleur}|sapin`), memoMatiere(`bout|${couleur}|`)]
  }
  if (/hpl|stratifié|compact/.test(nom)) return [memoMatiere(`unie|${couleur}|0.42`), memoMatiere(`unie|#1d2022|0.5`)]
  if (/mdf|médium/.test(nom)) return [memoMatiere(`grain|${couleur}|0.1`), memoMatiere(`grain|${plus(couleur, 0.82)}|0.22`)]
  if (/mélaminé|melamin/.test(nom)) {
    const face = /chêne|chene|bois|noyer|frêne|hêtre/.test(nom) ? memoMatiere(`bois|${couleur}|chene`) : memoMatiere(`unie|${couleur}|0.38`)
    return [face, face]
  }
  const essence: Essence = /okoum/.test(nom) ? 'okoume' : /bouleau/.test(nom) ? 'bouleau' : /chêne|chene/.test(nom) ? 'chene' : /sapin|pin\b|épicéa/.test(nom) ? 'sapin' : 'peuplier'
  // Le bouleau a des plis fins, les autres contreplaqués des plis d'environ 2,5 mm, toujours en nombre impair.
  const e = m?.epaisseur ?? 15, n = Math.max(3, Math.round(e / (essence === 'bouleau' ? 1.4 : 2.4)))
  return [memoMatiere(`bois|${couleur}|${essence}`), memoMatiere(`plis|${plus(couleur, 0.95)}|${n % 2 ? n : n - 1}`)]
}
