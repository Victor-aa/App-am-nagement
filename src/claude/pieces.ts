import { bornes } from '../modele/etirer'
import { ouvertureSimple, reglerCourse, type SensOuverture } from '../modele/ouvertures'
import type { Axe, Decoupe, Materiau, Meuble, Ouverture, Piece, V3 } from '../modele/types'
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

const SENS: SensOuverture[] = ['gauche', 'droite', 'haut', 'bas', 'tiroir']

/** Ouvertures décrites par Claude, qui désigne les pièces par leur nom. */
export function lireOuvertures(entrees: unknown, pieces: Piece[]): Ouverture[] {
  if (!Array.isArray(entrees)) throw new Error('« ouvertures » doit être une liste.')
  const prises = new Set<string>()
  return entrees.map((e: { nom: string; sens: SensOuverture; pieces: string[] }) => {
    const refuser = (t: string) => new Error(`Rien n’a été enregistré. Ouverture « ${e?.nom ?? 'sans nom'} » : ${t}`)
    if (typeof e?.nom !== 'string' || !e.nom.trim()) throw refuser('le nom manque')
    if (!SENS.includes(e.sens)) throw refuser(`« sens » doit être ${SENS.join(', ')}`)
    if (!Array.isArray(e.pieces) || !e.pieces.length) throw refuser('« pieces » doit donner au moins un nom de pièce')
    const inconnue = e.pieces.find((n) => !pieces.some((p) => p.nom === n))
    if (inconnue !== undefined) throw refuser(`aucune pièce ne s’appelle « ${inconnue} »`)
    const choisies = pieces.filter((p) => e.pieces.includes(p.nom))
    for (const p of choisies) {
      if (prises.has(p.id)) throw refuser(`« ${p.nom} » appartient déjà à une autre ouverture`)
      prises.add(p.id)
    }
    return ouvertureSimple(choisies, e.sens, e.nom.trim().slice(0, 80))
  })
}

/** Sens d'une ouverture faite d'un seul mouvement ; null pour un mécanisme composé, comme un lit. */
export function sensDe(o: Ouverture): SensOuverture | null {
  const [e] = o.etapes
  if (o.etapes.length !== 1 || o.genre === 'lit') return null
  if (e.type === 'glisser') return e.axe === 2 && e.valeur > 0 ? 'tiroir' : null
  if (e.axe === 1) return e.valeur < 0 ? 'gauche' : 'droite'
  return e.axe === 0 ? (e.valeur < 0 ? 'haut' : 'bas') : null
}

const nomsDe = (ids: string[], pieces: Piece[]) => [...new Set(pieces.filter((p) => ids.includes(p.id)).map((p) => p.nom))]

export const decrireOuvertures = (m: Meuble) => (m.ouvertures ?? []).map((o) => ({
  nom: o.nom, sens: sensDe(o) ?? 'mécanisme composé, non modifiable ici', pieces: nomsDe(o.etapes.flatMap((e) => e.pieces), m.pieces),
}))

/** Rattache les ouvertures d'un meuble à ses nouvelles pièces, reconnues par leur nom. */
export function suivreOuvertures(m: Meuble, pieces: Piece[]): { ouvertures: Ouverture[]; notes: string[] } {
  const notes: string[] = []
  const ouvertures = (m.ouvertures ?? []).flatMap((o): Ouverture[] => {
    const memes = (ids: string[]) => { const noms = nomsDe(ids, m.pieces); return pieces.filter((p) => noms.includes(p.nom)) }
    const toutes = o.etapes.flatMap((e) => e.pieces)
    const restantes = memes(toutes)
    if (nomsDe(toutes, m.pieces).length > new Set(restantes.map((p) => p.nom)).size) notes.push(`L’ouverture « ${o.nom} » a perdu des pièces : redonne « ouvertures » si besoin.`)
    if (!restantes.length) return []
    const sens = sensDe(o)
    if (sens) {
      // Une distance ou un angle réglé à la main reste tel quel.
      const n = ouvertureSimple(restantes, sens, o.nom), regle = o.etapes[0].valeur, defaut = ouvertureSimple(m.pieces.filter((p) => toutes.includes(p.id)), sens).etapes[0].valeur
      return [{ ...(Math.abs(regle - defaut) > 1 ? reglerCourse(n, Math.abs(regle)) : n), id: o.id }]
    }
    notes.push(`Le mécanisme « ${o.nom} » garde ses anciens points de rotation : vérifie-le avec voir_image et ouvert à vrai.`)
    return [{ ...o, etapes: o.etapes.map((e) => ({ ...e, pieces: memes(e.pieces).map((p) => p.id) })).filter((e) => e.pieces.length) }]
  })
  return { ouvertures, notes }
}
