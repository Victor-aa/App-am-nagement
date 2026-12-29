import { instancesReelles } from './adaptation'
import { listeDebit } from './debit'
import { achatsHabillage } from './habillage'
import type { Projet } from './types'

/** Pièces à découper et articles à acheter d'un projet, habillage compris. */
export function achatsDe(projet: Projet) {
  const d = listeDebit(instancesReelles(projet))
  return { lignes: d.lignes, achats: [...d.achats, ...achatsHabillage(projet.vehicule)] }
}
