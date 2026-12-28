import { aireForme, formePanneau } from './formes'
import type { Axe, Decoupe, Instance, Materiau, Meuble, Piece, Point } from './types'
import { axesPlan } from './types'

/** Un groupe de pièces identiques à débiter. */
export interface Ligne {
  repere: string
  nom: string
  meuble: string
  quantite: number
  materiau: string
  /** Panneau : dimensions u et v. Barre : longueur et 0. */
  l: number
  h: number
  fil: Piece['fil']
  decoupes: Decoupe[]
  /** Panneau recoupé : sa forme dans le rectangle l × h, et l'axe de son épaisseur dans le meuble. */
  contour?: Point[]
  axe?: Axe
}

export interface Achat { nom: string; quantite: number; equipement: boolean }

const lettre = (i: number): string => (i >= 26 ? lettre(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26))

export function dimensionsPlan(p: Piece): [number, number] {
  const [u, v] = axesPlan(p.axe)
  return [p.taille[u], p.taille[v]]
}

export function listeDebit(instances: Pick<Instance, 'meuble'>[]): { lignes: Ligne[]; achats: Achat[] } {
  const lignes: Ligne[] = []
  const achats = new Map<string, Achat>()
  const ajouter = (nom: string, q: number, equipement: boolean) => achats.set(nom, { nom, quantite: (achats.get(nom)?.quantite ?? 0) + q, equipement })
  instances.forEach(({ meuble }, i) => {
    const groupes = new Map<string, Ligne>()
    for (const p of meuble.pieces) {
      if (p.genre === 'equipement') { if (!p.compris) ajouter(p.nom, 1, true); continue }
      const [l, h] = p.genre === 'barre' ? [p.taille[p.axe], 0] : dimensionsPlan(p)
      const cle = JSON.stringify([p.materiau, l, h, p.fil, p.decoupes.map(({ id: _, ...d }) => d), p.contour && [p.axe, p.contour]])
      const g = groupes.get(cle)
      if (g) {
        g.quantite++
        if (!g.nom.split(', ').includes(p.nom) && g.nom.length < 60) g.nom += `, ${p.nom.charAt(0).toLowerCase()}${p.nom.slice(1)}`
      } else {
        groupes.set(cle, { repere: `${lettre(i)}${groupes.size + 1}`, nom: p.nom, meuble: meuble.nom, quantite: 1, materiau: p.materiau, l, h, fil: p.fil, decoupes: p.decoupes, ...(p.contour && { contour: p.contour, axe: p.axe }) })
      }
    }
    lignes.push(...groupes.values())
    for (const q of meuble.quincaillerie) ajouter(q.nom, q.quantite, false)
  })
  return { lignes, achats: [...achats.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'fr')) }
}

/** Surface nette en m² ; les découpes supposées ne pas se chevaucher. */
export function surfacePiece(l: number, h: number, decoupes: Decoupe[], contour?: Point[]) {
  if (contour) return aireForme(formePanneau(l, h, decoupes, contour)) / 1e6
  const vide = decoupes.reduce((s, d) => s + (d.forme === 'rond' ? (Math.PI * d.l * d.l) / 4 : d.l * d.h), 0)
  return Math.max(0, l * h - vide) / 1e6
}

export function poidsPiece(p: Piece, materiaux: Materiau[]): number {
  if (p.genre === 'equipement') return p.poids ?? 0
  const m = materiaux.find((x) => x.id === p.materiau)
  if (!m) return 0
  if (p.genre === 'barre') return (p.taille[0] * p.taille[1] * p.taille[2] * m.densite) / 1e9
  const [l, h] = dimensionsPlan(p)
  return (surfacePiece(l, h, p.decoupes, p.contour) * m.epaisseur * m.densite) / 1000
}

export const poidsMeuble = (m: Meuble, materiaux: Materiau[]) => m.pieces.reduce((s, p) => s + poidsPiece(p, materiaux), 0)
