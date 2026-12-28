import type { Vehicule } from './types'

/**
 * Véhicules du catalogue tels que livrés, sans les corrections de l'utilisateur : leurs cotes sont celles du GLB.
 * Rempli au démarrage.
 */
export const originaux = new Map<string, Vehicule>()
