// Masses des véhicules : celles de la carte grise, sinon un ordre de grandeur publié, toujours signalé comme estimé.
import type { Masses, Vehicule } from './types'

interface Publiee { ptac: number; vide: number; toit?: number; note: string; source: string }

const BROCHURE_KANGOO = 'https://cdn.group.renault.com/ren/fr/product-plans/brochures/kangoo-express-et-kangoo-z-e/Brochure_Kangoo_VU_ZE.pdf'

/**
 * Relevé en décembre 2026. Un véhicule absent n'a pas de valeur : d'une version à l'autre, l'écart est trop grand pour en proposer une.
 * `vide` est sans conducteur, réservoir de carburant plein, comme la ligne G.1 de la carte grise.
 */
const PUBLIEES: Record<string, Publiee> = {
  'renault-kangoo-2-maxi': { ptac: 2200, vide: 1435, toit: 100, note: 'Renault publie de 2 110 à 2 200 kg au maximum et de 1 357 à 1 540 kg à vide selon la version', source: BROCHURE_KANGOO },
  'renault-kangoo-2-l1': { ptac: 1950, vide: 1345, toit: 100, note: 'Renault publie 1 950 kg au maximum (2 100 kg avec la charge utile augmentée) et de 1 255 à 1 430 kg à vide', source: BROCHURE_KANGOO },
  // L'Argus compte le conducteur (75 kg) dans ses 2 010 kg à vide.
  'fiat-ducato-l2h2': { ptac: 3500, vide: 1935, note: 'L’Argus donne ces masses pour un 35 MH2 de 140 ch ; elles changent beaucoup d’une version à l’autre', source: 'https://www.largus.fr/fiche-technique/Fiat/Ducato+Fg/III/2022/Fourgon/35+MH2+H3-Power+140ch-2679463.html' },
}

/** Le projet d'exemple emploie une copie d'un véhicule du catalogue, avec un identifiant à part. */
export const publiee = (v: Vehicule): Publiee | undefined => PUBLIEES[v.id.replace(/^exemple-/, '')]

/** Fourgons du catalogue à roues arrière motrices : leurs roues avant ont moins besoin de poids. */
const PROPULSION = /sprinter|vito|iveco-daily/

/** Part du poids total que l'avant doit garder pour diriger et freiner (guide Volkswagen pour les aménageurs, Crafter, 2024). */
export const avantMinimal = (v: Vehicule) => (PROPULSION.test(v.id) ? 0.33 : 0.4)

export interface MassesUtiles {
  ptac: number | null
  vide: number | null
  /** Vrai pour une valeur que l'utilisateur n'a pas saisie. */
  ptacEstime: boolean
  videEstime: boolean
  /** Poids à vide porté par les roues avant. */
  videAvant: number | null
  videAvantEstime: boolean
  essieuAvant: number | null
  essieuArriere: number | null
  toit: number | null
}

export function massesDe(v: Vehicule, saisies: Masses = {}): MassesUtiles {
  const p = publiee(v)
  const vide = saisies.vide ?? p?.vide ?? null
  return {
    ptac: saisies.ptac ?? p?.ptac ?? null, ptacEstime: saisies.ptac === undefined,
    vide, videEstime: saisies.vide === undefined,
    // Le moteur est à l'avant : environ 60 % du poids à vide, 55 % si les roues arrière sont motrices.
    videAvant: saisies.videAvant ?? (vide === null ? null : Math.round(vide * (PROPULSION.test(v.id) ? 0.55 : 0.6))), videAvantEstime: saisies.videAvant === undefined,
    essieuAvant: saisies.essieuAvant ?? null, essieuArriere: saisies.essieuArriere ?? null, toit: p?.toit ?? null,
  }
}
