import { tailler, useEtat } from '../etat/etat'
import { bornesTaille, modele } from '../modele/meublesPrets'
import type { Meuble, V3 } from '../modele/types'
import { cotesPermises, nombre, REFUS_ETIRER } from './commun'

/** Redimensionne un meuble à la souris, et dit quelle limite l'arrête. */
export function taillerJusquA(m: Meuble, taille: V3): { meuble: Meuble; butee: string | null } {
  const meuble = tailler(m, taille), mod = modele(m.modele)
  const a = taille.findIndex((t, k) => Math.abs(t - m.taille[k]) > 0.5 && Math.abs(t - meuble.taille[k]) > 0.5)
  if (a < 0) return { meuble, butee: null }
  if (!mod) return { meuble, butee: REFUS_ETIRER }
  const b = cotesPermises(bornesTaille(mod, m, useEtat.getState().projet.materiaux), a)
  return { meuble, butee: taille[a] < meuble.taille[a] ? `Minimum ${nombre(b.min)} mm : ${b.raisonMin}.` : `Maximum ${nombre(b.max)} mm : ${b.raisonMax}.` }
}
