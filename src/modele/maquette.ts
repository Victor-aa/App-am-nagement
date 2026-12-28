// Van créé à partir des cotes saisies, quand le modèle n'est pas dans la bibliothèque.
import type { Silhouette, Vehicule } from './types'
import { nouvelId } from './types'

/** Épaisseur des portes arrière, entre la zone de chargement et l'arrière du véhicule. */
export const PORTE_ARRIERE = 90

/** Écarts courants entre l'intérieur et l'extérieur, relevés sur les véhicules du catalogue. */
export const SILHOUETTES: Record<Silhouette, { nom: string; exemple: string; plancher: number; cabine: number; flancs: number; toit: number; porte: number; cabineMin: number }> = {
  fourgonnette: { nom: 'Fourgonnette', exemple: 'taille Kangoo, Berlingo', plancher: 590, cabine: 2460, flancs: 350, toit: 58, porte: 660, cabineMin: 2000 },
  van: { nom: 'Van compact', exemple: 'taille Trafic, Transporter', plancher: 560, cabine: 2330, flancs: 280, toit: 58, porte: 1000, cabineMin: 2000 },
  fourgon: { nom: 'Grand fourgon', exemple: 'taille Ducato, Master', plancher: 560, cabine: 2210, flancs: 190, toit: 50, porte: 1250, cabineMin: 1850 },
}

export interface CotesMaquette {
  nom: string
  silhouette: Silhouette
  longueur: number
  /** Au plancher, puis au plafond. */
  largeur: number
  largeurHaut: number
  hauteur: number
  passages: { entre: number; longueur: number; hauteur: number; arriere: number } | null
  porteLaterale: number | null
  /** Cotes extérieures ; null tant qu'elles sont déduites de l'intérieur. */
  plancher: number | null
  longueurHors: number | null
  largeurHors: number | null
  hauteurHors: number | null
}

export const COTES_DE_DEPART: CotesMaquette = {
  nom: 'Mon van', silhouette: 'van', longueur: 2500, largeur: 1660, largeurHaut: 1450, hauteur: 1400,
  passages: { entre: 1260, longueur: 850, hauteur: 300, arriere: 550 }, porteLaterale: 1000,
  plancher: null, longueurHors: null, largeurHors: null, hauteurHors: null,
}

/** Limites en deçà desquelles l'intérieur demandé ne tiendrait pas dans la carrosserie. */
export function limites(c: CotesMaquette) {
  const s = SILHOUETTES[c.silhouette], plancher = c.plancher ?? s.plancher
  return {
    longueurHors: c.longueur + PORTE_ARRIERE + s.cabineMin,
    largeurHors: Math.max(c.largeur, c.largeurHaut) + 120,
    hauteurHors: plancher + c.hauteur + 40,
    porteLaterale: Math.floor(Math.max(300, Math.min(c.longueur - 100, c.passages ? c.longueur - c.passages.arriere - c.passages.longueur : c.longueur * 0.6)) / 10) * 10,
  }
}

/** Cotes extérieures : celles saisies, sinon déduites, sans jamais descendre sous les limites. */
export function exterieur(c: CotesMaquette) {
  const s = SILHOUETTES[c.silhouette], l = limites(c), plancher = c.plancher ?? s.plancher
  return {
    plancher,
    longueurHors: Math.max(l.longueurHors, c.longueurHors ?? c.longueur + PORTE_ARRIERE + s.cabine),
    largeurHors: Math.max(l.largeurHors, c.largeurHors ?? Math.max(c.largeur, c.largeurHaut) + s.flancs),
    hauteurHors: Math.max(l.hauteurHors, c.hauteurHors ?? plancher + c.hauteur + s.toit),
  }
}

export function vehiculeDepuisCotes(c: CotesMaquette, id = nouvelId('v')): Vehicule {
  const e = exterieur(c), large = Math.max(c.largeur, c.largeurHaut), p = c.passages
  return {
    id, marque: '', modele: c.nom, variante: 'Maquette à tes cotes', fichier: null, perso: true,
    dimensions: { longueur: e.longueurHors, largeur: e.largeurHors, hauteur: e.hauteurHors },
    chargement: {
      longueur: c.longueur, largeur: large, hauteur: c.hauteur,
      position: { x: 0, y: e.plancher, z: Math.round(-e.longueurHors / 2 + PORTE_ARRIERE + c.longueur / 2) },
      // Parois droites jusqu'à mi-hauteur, puis inclinées vers le plafond, comme sur la plupart des vans.
      ...(c.largeur !== c.largeurHaut && { profil: [{ hauteur: 0, largeur: c.largeur }, { hauteur: Math.round(c.hauteur * 0.5), largeur: c.largeur }, { hauteur: c.hauteur, largeur: c.largeurHaut }] }),
    },
    passagesRoue: p && { longueur: p.longueur, largeur: Math.max(0, (large - p.entre) / 2), hauteur: p.hauteur, z: Math.round(p.arriere + p.longueur / 2 - c.longueur / 2) },
    maquette: c,
  }
}
