import type { Ligne } from '../modele/debit'
import { surfacePiece } from '../modele/debit'
import type { Materiau, Reglages } from '../modele/types'
import { optimiserBarres, optimiserPanneaux, type Resultat, type ResultatBarres } from './decoupe'

export interface PlanMateriau {
  materiau: Materiau
  lignes: Ligne[]
  panneaux?: Resultat
  barres?: ResultatBarres
  /** m² nets pour un panneau, mètres pour une barre. */
  besoin: number
  nombre: number
  poids: number
  cout: number | null
}

export interface Demande { lignes: Ligne[]; materiaux: Materiau[]; reglages: Reglages; dureeMs: number }

export function calculerPlans({ lignes, materiaux, reglages, dureeMs }: Demande): PlanMateriau[] {
  const utilises = materiaux.filter((m) => lignes.some((l) => l.materiau === m.id))
  const nbPanneaux = Math.max(1, utilises.filter((m) => m.genre === 'panneau').length)
  return utilises.map((materiau): PlanMateriau => {
    const siennes = lignes.filter((l) => l.materiau === materiau.id)
    if (materiau.genre === 'barre') {
      const pieces = siennes.flatMap((l) => Array.from({ length: l.quantite }, () => ({ cle: l.repere, longueur: l.l })))
      const barres = optimiserBarres(pieces, materiau.longueur, reglages.trait)
      const besoin = pieces.reduce((s, p) => s + p.longueur, 0) / 1000
      return {
        materiau, lignes: siennes, barres, besoin, nombre: barres.barres.length,
        poids: (besoin * materiau.epaisseur * materiau.largeur * materiau.densite) / 1e6,
        cout: materiau.prix === null ? null : barres.barres.length * materiau.prix,
      }
    }
    const pieces = siennes.flatMap((l) =>
      Array.from({ length: l.quantite }, () => ({
        // Le veinage d'un panneau court dans sa longueur : une pièce veinée suivant v est donc couchée.
        cle: l.repere, l: l.fil === 'v' ? l.h : l.l, h: l.fil === 'v' ? l.l : l.h, tournable: l.fil === 'libre',
      })))
    const panneaux = optimiserPanneaux(pieces, { l: materiau.longueur, h: materiau.largeur, trait: reglages.trait, bord: reglages.bord }, dureeMs / nbPanneaux)
    const besoin = siennes.reduce((s, l) => s + l.quantite * surfacePiece(l.l, l.h, l.decoupes, l.contour), 0)
    return {
      materiau, lignes: siennes, panneaux, besoin, nombre: panneaux.panneaux.length,
      poids: (besoin * materiau.epaisseur * materiau.densite) / 1000,
      cout: materiau.prix === null ? null : panneaux.panneaux.length * materiau.prix,
    }
  })
}
