// Banquette arrière d'une voiture : rabattue, elle prolonge le coffre ; relevée, la place s'arrête à son dossier.
import type { Chargement, PassagesRoue, Vehicule } from './types'

export const banquetteRelevee = (v: Vehicule) => !!v.banquette?.relevee

/**
 * Décalage vers l'avant, dans le repère de la zone, de tout ce qui ne bouge pas dans la voiture quand on passe
 * de `avant` à `apres` : le centre de la zone recule avec elle. Nul pour deux véhicules différents.
 */
export function glissement(avant: Vehicule, apres: Vehicule): number {
  if (avant.id !== apres.id || !apres.banquette) return 0
  return ((Number(banquetteRelevee(apres)) - Number(banquetteRelevee(avant))) * apres.banquette.place) / 2
}

/** Le véhicule, donné sans son isolation, avec sa banquette relevée ou rabattue. Les cotes corrigées ou mesurées restent. */
export function reglerBanquette(nu: Vehicule, relevee: boolean): Vehicule {
  const b = nu.banquette
  if (!b || banquetteRelevee(nu) === relevee) return nu
  const s = relevee ? 1 : -1, d = s * b.place
  const zone = ({ penche: _, ...c }: Chargement): Chargement => ({
    ...c, longueur: c.longueur - d, position: { ...c.position, z: c.position.z - d / 2 }, ...(relevee && { penche: b.penche }),
  })
  const roues = (r: PassagesRoue | null) => r && { ...r, z: r.z + d / 2 }
  const l = nu.portes?.laterale, m = nu.releve
  return {
    ...nu, banquette: { ...b, relevee }, chargement: zone(nu.chargement), passagesRoue: roues(nu.passagesRoue),
    ...(l && { portes: { ...nu.portes, laterale: { ...l, z: l.z + d / 2 } } }),
    ...(m && { releve: {
      ...m, base: { chargement: zone(m.base.chargement), passagesRoue: roues(m.base.passagesRoue) },
      valeurs: m.valeurs.longueur === undefined ? m.valeurs : { ...m.valeurs, longueur: m.valeurs.longueur - d },
    } }),
  }
}
