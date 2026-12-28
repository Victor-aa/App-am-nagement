// Matières des meubles : bois, chants, stratifiés, tissus et métaux. Les textures sont dessinées une fois, à la demande.
import * as THREE from 'three'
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

/** Longueur et largeur de bois couvertes par une image, en mm. */
export const TRAME_BOIS: [number, number] = [1500, 750]

type Essence = 'peuplier' | 'bouleau' | 'okoume' | 'chene' | 'sapin'
interface Dessin { cernes: number; ondule: number; force: number; fibre: number; pores: number; teinte: [number, number, number]; graine: number }
// `teinte` : ce que le veinage retire au rouge, au vert et au bleu de la couleur du matériau.
const ESSENCES: Record<Essence, Dessin> = {
  peuplier: { cernes: 9, ondule: 2.2, force: 0.1, fibre: 0.09, pores: 0, teinte: [0.55, 0.8, 1.15], graine: 11 },
  bouleau: { cernes: 8, ondule: 2.6, force: 0.09, fibre: 0.08, pores: 0.05, teinte: [0.6, 0.9, 1.2], graine: 23 },
  okoume: { cernes: 12, ondule: 1.2, force: 0.1, fibre: 0.2, pores: 0.24, teinte: [0.8, 1, 1.05], graine: 37 },
  chene: { cernes: 16, ondule: 2, force: 0.17, fibre: 0.2, pores: 0.3, teinte: [0.75, 0.95, 1.1], graine: 41 },
  sapin: { cernes: 34, ondule: 1.7, force: 0.24, fibre: 0.1, pores: 0, teinte: [0.4, 0.8, 1.35], graine: 53 },
}

const bois = memo((cle) => {
  const d = ESSENCES[cle as Essence]
  const large = bruit(2, 6, d.graine), moyen = bruit(9, 17, d.graine + 1), fibre = bruit(14, 300, d.graine + 2), fin = bruit(60, 512, d.graine + 3), nuage = bruit(4, 4, d.graine + 4)
  return image(1024, 512, (x, y) => {
    const r = y * d.cernes + large(x, y) * d.ondule + moyen(x, y) * d.ondule * 0.16
    const t = r - Math.floor(r)
    // Le bois d'été fonce peu à peu, puis la cerne s'arrête net.
    const cerne = t < 0.93 ? (t / 0.93) ** 3 : (1 - t) / 0.07
    const k = d.force * cerne + d.fibre * fibre(x, y) + 0.05 * nuage(x, y) + (fin(x, y) > 0.8 ? d.pores * (fin(x, y) - 0.8) * 5 * (0.4 + 0.6 * cerne) : 0)
    return d.teinte.map((q) => Math.max(0, 1.02 - k * q)) as [number, number, number]
  })
})

/** Tranche de contreplaqué : plis alternés, joints de colle, et quelques petits manques. */
const plis = memo((cle) => {
  const n = Number(cle), long = bruit(90, n, 5), court = bruit(256, 1, 9), manque = bruit(40, n, 17)
  return image(1024, 64, (x, y) => {
    const p = y * n, i = Math.min(n - 1, Math.floor(p)), bord = Math.min(p - i, i + 1 - p)
    const debout = i % 2 === 1
    let k = debout ? 0.26 + 0.16 * court(x, 0) : 0.05 + 0.1 * long(x, (i + 0.5) / n)
    if (bord < 0.09 && i > 0 && i < n - 1) k += 0.22
    if (debout && manque(x, (i + 0.5) / n) > 0.94) k += 0.3
    return [1 - k * 0.75, 1 - k, 1 - k * 1.2]
  })
})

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
export const TRAME_TISSU = 96
const toile = memo((cle) => {
  const n = 32, chine = bruit(64, 128, 83), chine2 = bruit(128, 64, 89), couleur = cle === 'couleur'
  return image(512, 512, (x, y) => {
    const u = x * n, v = y * n, dessus = (Math.floor(u) + Math.floor(v)) % 2 === 0
    const fil = dessus ? Math.sin((v % 1) * Math.PI) * (0.6 + 0.4 * Math.sin((u % 1) * Math.PI)) : Math.sin((u % 1) * Math.PI) * (0.6 + 0.4 * Math.sin((v % 1) * Math.PI))
    if (!couleur) return [fil, fil, fil]
    const k = 0.74 + 0.16 * fil + 0.14 * (dessus ? chine(x, y) : chine2(x, y))
    return [k, k, k]
  }, couleur)
})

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
    case 'bois': return new THREE.MeshStandardMaterial({ ...base, map: bois(detail), bumpMap: bois(detail), bumpScale: 0.5, roughness: detail === 'chene' ? 0.5 : 0.62 })
    case 'plis': return new THREE.MeshStandardMaterial({ ...base, map: plis(detail), roughness: 0.85 })
    case 'bout': return new THREE.MeshStandardMaterial({ ...base, map: bout(''), roughness: 0.9 })
    case 'grain': return new THREE.MeshStandardMaterial({ ...base, map: grain(detail), roughness: 0.8 })
    case 'tissu': return new THREE.MeshStandardMaterial({ ...base, map: toile('couleur'), bumpMap: toile('relief'), bumpScale: 0.9, roughness: 0.95 })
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
