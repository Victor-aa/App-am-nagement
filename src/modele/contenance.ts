import { reservoir } from './poids'
import type { Meuble, Piece, V3 } from './types'

const ECRIT = /(\d+(?:[.,]\d+)?)(\s?(?:l|litres?)\b)/i
const CONTENANT = /^(r[ée]servoir|jerrican|bidon|cuve|chauffe-eau|r[ée]frig[ée]rateur|glaci[èe]re)/i

export const volumeLitres = (t: V3) => (t[0] * t[1] * t[2]) / 1e6

/** Litres d'une cuve, d'un jerrican, d'un chauffe-eau, d'un réfrigérateur ou d'une glacière ; null pour le reste. */
export function contenance(p: Piece): number | null {
  if (p.genre !== 'equipement' || p.compris || !CONTENANT.test(p.nom)) return null
  const ecrit = ECRIT.exec(p.nom)
  return ecrit ? Number(ecrit[1].replace(',', '.')) : reservoir(p)?.litres ?? null
}

/** Litres d'un équipement fait d'un seul appareil. Un meuble qui contient une cuve n'en est pas une. */
export const contenanceMeuble = (m: Meuble) => (m.pieces.length === 1 ? contenance(m.pieces[0]) : null)

/** Ce que les dimensions extérieures peuvent contenir au plus. Un bidon souple gonfle : ses cotes ne le limitent pas. */
export const contenanceMaxi = (p: Piece) => p.dessin === 'bidon-souple' ? Infinity : volumeLitres(p.taille) * (p.dessin === 'reservoir-rond' ? Math.PI / 4 : 1)

/** Une pièce étirée hors de son modèle : les litres écrits dans son nom suivent son volume. */
export function suivreVolume(avant: Piece, apres: Piece): Piece {
  const l = contenance(avant), rapport = volumeLitres(apres.taille) / volumeLitres(avant.taille)
  if (l === null || !Number.isFinite(rapport) || Math.abs(rapport - 1) < 1e-9) return apres
  return { ...apres, nom: apres.nom.replace(ECRIT, (_, _n, unite) => `${String(Math.max(0.1, Math.round(l * rapport * 10) / 10)).replace('.', ',')}${unite}`) }
}
