import { bornes } from '../modele/etirer'
import type { Axe, Decoupe, Materiau, Piece, V3 } from '../modele/types'
import { axesPlan, nouvelId } from '../modele/types'

export interface PieceDecrite {
  nom: string; genre: Piece['genre']; materiau?: string; taille: V3; pos: V3; axe?: 'x' | 'y' | 'z'; rot?: V3
  fil?: Piece['fil']; decoupes?: Omit<Decoupe, 'id'>[]; couleur?: string; poids?: number
}

const AXES = ['x', 'y', 'z']
export const estV3 = (v: unknown): v is V3 => Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(x) && Math.abs(x) <= 20000)
const proche = (a: number, b: number) => Math.abs(a - b) <= 0.11

/** Transforme la description de Claude en pièces ; toutes les erreurs sont signalées d'un coup. */
export function lirePieces(entrees: unknown, materiaux: Materiau[]): Piece[] {
  if (!Array.isArray(entrees) || !entrees.length || entrees.length > 300) throw new Error('« pieces » doit contenir de 1 à 300 pièces.')
  const erreurs: string[] = []
  const pieces = entrees.map((e: PieceDecrite, k) => {
    const refuser = (t: string) => { erreurs.push(`Pièce ${k + 1} (${e?.nom ?? 'sans nom'}) : ${t}`); return null }
    try { return lirePiece(e, materiaux) } catch (x) { return refuser((x as Error).message) }
  })
  if (erreurs.length) throw new Error(`Rien n’a été enregistré.\n${erreurs.join('\n')}`)
  return pieces as Piece[]
}

function lirePiece(e: PieceDecrite, materiaux: Materiau[]): Piece {
  if (!e || typeof e.nom !== 'string' || !e.nom.trim()) throw new Error('le nom manque')
  if (!estV3(e.taille) || e.taille.some((t) => t < 1)) throw new Error('« taille » doit être [x, y, z] en mm, au moins 1')
  if (!estV3(e.pos)) throw new Error('« pos » doit être [x, y, z] en mm')
  if (e.rot !== undefined && !estV3(e.rot)) throw new Error('« rot » doit être [x, y, z] en degrés')
  if (e.axe !== undefined && !AXES.includes(e.axe)) throw new Error('« axe » doit être x, y ou z')
  const taille: V3 = [...e.taille]
  const commun = { id: nouvelId('p'), nom: e.nom.trim().slice(0, 80), pos: [...e.pos] as V3, rot: [...(e.rot ?? [0, 0, 0])] as V3 }

  if (e.genre === 'equipement') {
    if (e.couleur !== undefined && !/^#[0-9a-f]{6}$/i.test(e.couleur)) throw new Error('« couleur » doit être au format #rrggbb')
    const poids = Number.isFinite(e.poids) ? Math.max(0, e.poids!) : 0
    return { ...commun, genre: 'equipement', materiau: '', taille, axe: 1, fil: 'libre', decoupes: [], couleur: e.couleur ?? '#6b7c80', poids }
  }
  if (e.genre !== 'panneau' && e.genre !== 'barre') throw new Error('« genre » doit être panneau, barre ou equipement')
  const m = materiaux.find((x) => x.id === e.materiau && x.genre === e.genre)
  if (!m) throw new Error(`matériau « ${e.materiau ?? ''} » inconnu ; choix : ${materiaux.filter((x) => x.genre === e.genre).map((x) => x.id).join(', ')}`)

  /** Le panneau a l'épaisseur du matériau sur cet axe ; la barre a sa section sur les deux autres. */
  const convient = (a: Axe) => {
    if (e.genre === 'panneau') return proche(taille[a], m.epaisseur)
    const [s, t] = ([0, 1, 2] as Axe[]).filter((x) => x !== a).map((x) => taille[x]).sort((x, y) => x - y)
    return proche(s, m.epaisseur) && proche(t, m.largeur)
  }
  const possibles = ([0, 1, 2] as Axe[]).filter(convient)
  const voulu = e.axe ? (AXES.indexOf(e.axe) as Axe) : null
  if (!possibles.length || (voulu !== null && !possibles.includes(voulu)))
    throw new Error(e.genre === 'panneau'
      ? `${m.nom} fait ${m.epaisseur} mm d’épaisseur : la taille${voulu === null ? ' sur un des axes' : ` selon ${e.axe}`} doit valoir ${m.epaisseur}`
      : `${m.nom} a une section de ${m.epaisseur} × ${m.largeur} mm : les deux dimensions hors longueur doivent valoir cela`)
  if (voulu === null && possibles.length > 1) throw new Error('précise « axe », plusieurs lectures sont possibles')
  const axe = voulu ?? possibles[0]
  const decoupes = (e.decoupes ?? []).map((d) => lireDecoupe(d, taille, axe, e.genre))
  const fil = e.fil && ['libre', 'u', 'v'].includes(e.fil) ? e.fil : e.genre === 'barre' || !m.fil ? 'libre' : axe === 1 ? 'u' : 'v'
  return { ...commun, genre: e.genre, materiau: m.id, taille, axe, fil, decoupes }
}

function lireDecoupe(d: Omit<Decoupe, 'id'>, taille: V3, axe: Axe, genre: Piece['genre']): Decoupe {
  if (genre !== 'panneau') throw new Error('seul un panneau peut avoir des découpes')
  if (!d || (d.forme !== 'rect' && d.forme !== 'rond')) throw new Error('la forme d’une découpe est rect ou rond')
  const h = d.forme === 'rond' ? d.l : d.h
  if (![d.u, d.v, d.l, h].every(Number.isFinite) || d.l <= 0 || h <= 0) throw new Error('une découpe demande u, v, l (et h pour un rect) en mm')
  const [au, av] = axesPlan(axe)
  const r = d.forme === 'rond' ? d.l / 2 : 0
  const [u0, u1, v0, v1] = r ? [d.u - r, d.u + r, d.v - r, d.v + r] : [d.u, d.u + d.l, d.v, d.v + h]
  if (u1 <= 0 || v1 <= 0 || u0 >= taille[au] || v0 >= taille[av]) throw new Error(`une découpe est hors du panneau (plan ${AXES[au]}, ${AXES[av]} : ${taille[au]} × ${taille[av]} mm)`)
  return { id: nouvelId('d'), forme: d.forme, u: d.u, v: d.v, l: d.l, h }
}

/** Chevauchements et pièces isolées. Les pièces inclinées ne sont pas contrôlées entre elles. */
export function anomalies(pieces: Piece[]): string[] {
  const res: string[] = []
  const droite = (p: Piece) => p.rot.every((r) => Math.abs(r) < 1e-6)
  // Encombrement réel, rotations comprises.
  const boites = pieces.map((p) => bornes([p]))
  const ecart = (i: number, j: number) => Math.max(...[0, 1, 2].map((a) => Math.max(boites[i].min[a], boites[j].min[a]) - Math.min(boites[i].max[a], boites[j].max[a])))
  const groupe = pieces.map((_, i) => i)
  const racine = (i: number): number => (groupe[i] === i ? i : (groupe[i] = racine(groupe[i])))
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
    const e = ecart(i, j)
    if (e < -0.6 && droite(pieces[i]) && droite(pieces[j])) res.push(`« ${pieces[i].nom} » et « ${pieces[j].nom} » se chevauchent de ${Math.round(-e * 10) / 10} mm`)
    // 15 mm : jeu normal d'un tiroir sur ses glissières.
    if (e <= 15) groupe[racine(i)] = racine(j)
  }
  const tailles = new Map<number, number>()
  pieces.forEach((_, i) => tailles.set(racine(i), (tailles.get(racine(i)) ?? 0) + 1))
  const principal = [...tailles].sort((a, b) => b[1] - a[1])[0]?.[0]
  pieces.forEach((p, i) => { if (racine(i) !== principal) res.push(`« ${p.nom} » ne touche pas le reste du meuble`) })
  return res.length > 30 ? [...res.slice(0, 30), `et ${res.length - 30} autres anomalies`] : res
}
