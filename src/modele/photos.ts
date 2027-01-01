// Points de vue tout prêts, formats et décors des images du van aménagé. Distances en mm, dans le repère de l'aménagement.
import type { V3, Vehicule } from './types'

export type Carrosserie = 'entier' | 'ouvert' | 'meubles'
export type Porte = 'laterale' | 'arriere'
export interface Prise { id: string; nom: string; van: Carrosserie; portes: Porte[] }

export const PRISES: Prise[] = [
  { id: 'ouvert', nom: 'Van ouvert', van: 'ouvert', portes: [] },
  { id: 'arriere', nom: 'Portes arrière', van: 'entier', portes: ['arriere'] },
  { id: 'dedans', nom: 'Intérieur', van: 'entier', portes: ['arriere'] },
  { id: 'cabine', nom: 'Depuis la cabine', van: 'entier', portes: ['arriere'] },
  { id: 'laterale', nom: 'Porte latérale', van: 'entier', portes: ['laterale'] },
  { id: 'dessus', nom: 'Vu de dessus', van: 'ouvert', portes: [] },
  { id: 'exterieur', nom: 'Extérieur', van: 'entier', portes: [] },
  { id: 'meubles', nom: 'Meubles seuls', van: 'meubles', portes: [] },
]

/** Sur une voiture, les vues des portes portent le nom de son hayon et de ses portes latérales. */
export const nommerPrise = (p: Prise, v: Vehicule): Prise =>
  p.id === 'arriere' && v.portes?.arriere?.hayon ? { ...p, nom: 'Hayon ouvert' } : p.id === 'laterale' && v.portes?.laterale?.battante ? { ...p, nom: 'Portes latérales' } : p

export const FORMATS = [
  { id: 'paysage', nom: 'Paysage', aide: '16:9, pour un écran ou un site', l: 16, h: 9 },
  { id: 'photo', nom: 'Photo', aide: '3:2, pour imprimer', l: 3, h: 2 },
  { id: 'carre', nom: 'Carré', aide: '1:1, pour les réseaux sociaux', l: 1, h: 1 },
  { id: 'portrait', nom: 'Portrait', aide: '4:5, pour les réseaux sociaux', l: 4, h: 5 },
] as const
export type Format = (typeof FORMATS)[number]

/** Largeur et hauteur en pixels, d'après le grand côté. */
export const pixels = (f: Pick<Format, 'l' | 'h'>, grand: number): [number, number] => {
  const e = grand / Math.max(f.l, f.h)
  return [Math.round(f.l * e), Math.round(f.h * e)]
}

export interface Regard { oeil: V3; cible: V3; /** Angle vertical, en degrés. */ angle: number; dedans: boolean }

export type Boite = { min: V3; max: V3 }
/** Le véhicule entier, puis la zone à aménager. */
export function boites(v: Vehicule): { van: Boite; zone: Boite } {
  const { position: p, largeur, longueur, hauteur } = v.chargement, d = v.dimensions
  return {
    van: { min: [-d.largeur / 2 - p.x, -p.y, -d.longueur / 2 - p.z], max: [d.largeur / 2 - p.x, d.hauteur - p.y, d.longueur / 2 - p.z] },
    zone: { min: [-largeur / 2, 0, -longueur / 2], max: [largeur / 2, hauteur, longueur / 2] },
  }
}

const moins = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const scalaire = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const unite = (a: V3): V3 => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n] }
const croix = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

/** Recule dans la direction donnée jusqu'à voir toute la boîte, avec une marge autour. */
export function cadrer(b: Boite, depuis: V3, angle: number, aspect: number, marge = 1.1): Regard {
  const cible = b.min.map((x, k) => (x + b.max[k]) / 2) as V3
  const dir = unite(depuis), droite = unite(croix([0, 1, 0], dir)), haut = croix(dir, droite)
  const tv = Math.tan((angle * Math.PI) / 360) / marge, th = tv * aspect
  let recul = 0
  for (let k = 0; k < 8; k++) {
    const c = moins([k & 1 ? b.max[0] : b.min[0], k & 2 ? b.max[1] : b.min[1], k & 4 ? b.max[2] : b.min[2]], cible)
    recul = Math.max(recul, scalaire(c, dir) + Math.max(Math.abs(scalaire(c, droite)) / th, Math.abs(scalaire(c, haut)) / tv))
  }
  return { oeil: cible.map((x, k) => x + dir[k] * recul) as V3, cible, angle, dedans: false }
}

const reunir = (a: Boite, b: Boite | null): Boite => (b ? { min: a.min.map((x, k) => Math.min(x, b.min[k])) as V3, max: a.max.map((x, k) => Math.max(x, b.max[k])) as V3 } : a)

/** Portes du van à ouvrir parce qu'un meuble ouvert passe à travers. */
export function portesTraversees(v: Vehicule, meubles: Boite | null): Porte[] {
  if (!meubles) return []
  const { zone } = boites(v), r: Porte[] = []
  if (meubles.min[0] < zone.min[0] - 60) r.push('laterale')
  if (meubles.min[2] < zone.min[2] - 60) r.push('arriere')
  return r
}

/** Où se place l'appareil photo pour une prise de vue. */
export function regardDe(id: string, v: Vehicule, aspect: number, meubles: Boite | null = null, dehors: Boite | null = null): Regard {
  const brut = boites(v)
  // Un tiroir sorti du van ou ce qui est posé sur la carrosserie reste dans l'image.
  const van = reunir(reunir(brut.van, meubles), dehors), zone = reunir(brut.zone, meubles && { min: meubles.min, max: [meubles.max[0], Math.min(meubles.max[1], brut.van.max[1]), meubles.max[2]] })
  const { hauteur: H, longueur: P } = v.chargement
  // Un grand angle garde à peu près la même largeur de champ dans tous les formats.
  const large = Math.min(74, (Math.atan(Math.tan((42 * Math.PI) / 180) / aspect) * 360) / Math.PI)
  const oeil = Math.min(1600, H * 0.8)
  const entre = (z0: number, z1: number, gonfle = 0): Boite => ({ min: [zone.min[0] - gonfle, van.min[1], z0], max: [zone.max[0] + gonfle, van.max[1], z1] })
  switch (id) {
    case 'arriere': return cadrer(entre(van.min[2], 0, 550), [-0.42, 0.24, -1], 30, aspect, 1.02)
    case 'dedans': return { oeil: [0, oeil, -P / 2 - 700], cible: [0, H * 0.42, P / 2], angle: large, dedans: true }
    case 'cabine': return { oeil: [0, Math.min(1650, H * 0.9), P / 2 + 120], cible: [0, H * 0.3, -P / 2], angle: large, dedans: true }
    case 'laterale': return cadrer(van, [-1, 0.2, 0.2], 26, aspect, 1.04)
    case 'dessus': return cadrer({ min: [zone.min[0], 0, zone.min[2]], max: [zone.max[0], H, zone.max[2] + 500] }, [-0.02, 1, -0.0001], 24, aspect, 1.12)
    case 'exterieur': return cadrer(van, [-1.05, 0.3, 1], 26, aspect, 1)
    case 'meubles': return cadrer(meubles ?? zone, [-1, 0.62, -0.95], 26, aspect, 1.12)
    default: return cadrer({ min: [zone.min[0], van.min[1], zone.min[2]], max: [zone.max[0], H, van.max[2]] }, [-1, 0.72, -0.9], 26, aspect, 1.06)
  }
}

export interface Ambiance { id: string; nom: string; sol: string; mur: string; halo: number; /** Lampes du van allumées, lumière du dehors baissée. */ soir?: boolean; /** Texte clair sur ce fond. */ clair?: boolean }
export const AMBIANCES: Ambiance[] = [
  { id: 'studio', nom: 'Studio clair', sol: '#dcd8d0', mur: '#f6f3ed', halo: 0.12 },
  { id: 'sable', nom: 'Sable', sol: '#c9b89c', mur: '#eadfcb', halo: 0.16 },
  { id: 'sapin', nom: 'Sapin', sol: '#2f5546', mur: '#1f3d31', halo: 0.35, clair: true },
  { id: 'soir', nom: 'Soirée', sol: '#262b38', mur: '#141824', halo: 0.5, soir: true, clair: true },
]
