// Résistance des matériaux : valeurs publiées, prises prudentes. Un matériau ajouté par l'utilisateur est reconnu à son nom.
import type { Materiau } from './types'

export interface Resistance {
  famille: string
  /** Module d'élasticité en flexion, MPa. */
  E: number
  /** Module de cisaillement, MPa ; absent : matériau sans fil, il se déduit de E. */
  G?: number
  /** Résistance caractéristique en flexion, MPa : 19 pièces sur 20 font mieux. */
  f: number
  gamma: number
  /** Part de la résistance disponible sous une personne (quelques heures), et sous un cahot (un instant). */
  kPersonne: number
  kCahot: number
  /** Ce que la flèche gagne avec les années, pour une charge laissée en place. */
  fluage: number
  source: string
}

// Eurocode 5, tableaux 3.1, 3.2 et 2.3, classe de service 2 : un van n'est pas chauffé en permanence et la condensation y est courante.
const BOIS = { gamma: 1.3, kPersonne: 0.9, kCahot: 1.1, fluage: 0.8 }
const CONTREPLAQUE = { gamma: 1.2, kPersonne: 0.9, kCahot: 1.1, fluage: 1 }
const FIBRES = { gamma: 1.3, kPersonne: 0.45, kCahot: 0.8, fluage: 3 }

/** Contreplaqués : valeur du sens le plus faible, car les plans de découpe peuvent tourner les pièces. Cisaillement pris à E / 12, l'ordre de grandeur des contreplaqués publiés. */
const FAMILLES: [RegExp, Resistance][] = [
  [/bouleau/i, { ...CONTREPLAQUE, famille: 'contreplaqué bouleau', E: 7000, G: 580, f: 38, source: 'Riga Wood, Plywood Handbook, tableaux 4.4 et 4.9 (12 et 15 mm poncés)' }],
  [/okoum/i, { ...CONTREPLAQUE, famille: 'contreplaqué okoumé', E: 3460, G: 290, f: 18.7, source: 'fiche technique Samse 7592, contreplaqué 100 % okoumé, 15 mm' }],
  [/peuplier|contreplaqu|multipli/i, { ...CONTREPLAQUE, famille: 'contreplaqué peuplier', E: 3100, G: 260, f: 29, source: 'fiche technique Bonzano peuplier (Eurabo), 15 mm ; une autre fiche annonce le double' }],
  [/mdf|m[ée]dium/i, { ...FIBRES, famille: 'MDF', E: 2200, f: 20, source: 'fiche Finsa Mediland, 12 à 19 mm (EN 622-5)' }],
  [/m[ée]lamin|agglom|particule/i, { ...FIBRES, famille: 'panneau de particules', E: 1600, f: 11, source: 'Pfleiderer DecoBoard P2 et Swiss Krono (EN 312, P2)' }],
  [/compact|hpl/i, { gamma: 1.3, kPersonne: 0.9, kCahot: 1, fluage: 0.5, famille: 'stratifié compact', E: 9000, f: 80, source: 'Pfleiderer Duropal compact ; tenue dans le temps estimée' }],
  // Profilé creux : ramené à une section pleine de même taille (inertie de 2,8 cm⁴ pour 30 × 30).
  [/profil[ée] alu|alu.*\d+ ?× ?\d+/i, { gamma: 1.1, kPersonne: 1, kCahot: 1, fluage: 0, famille: 'profilé aluminium', E: 29000, f: 66, source: 'Munk, profilé 30 × 30 ; alliage courant à 160 MPa' }],
]
const SAPIN: Resistance = { ...BOIS, famille: 'bois massif', E: 9000, f: 18, source: 'EN 338, classe C18 : les tasseaux du commerce ne sont pas classés' }
const INCONNU: Resistance = { ...FIBRES, famille: 'matériau inconnu', E: 1600, f: 11, source: 'compté comme le panneau courant le plus faible' }

/**
 * Plus grand écart entre deux appuis pour un dessus sans traverse, en mm : une personne s'y couche ou y pose la main
 * sans qu'il plie trop. Calé sur le calcul de solidité (peuplier 15 mm, matelas posé dessus), pour choisir l'épaisseur.
 */
export function porteeDessus(m: Materiau): number {
  const r = resistance(m), t = m.epaisseur / 15
  return Math.floor(Math.min(475 * Math.sqrt((r.E / 3100) * t ** 3), 1000 * ((r.f * r.kPersonne) / r.gamma / 21.75) * t ** 2))
}

/** `connu` est faux quand rien, dans le nom, ne dit de quoi il s'agit. */
export function resistance(m: Materiau): Resistance & { connu: boolean } {
  const r = FAMILLES.find(([motif]) => motif.test(m.nom))?.[1]
  if (r) return { ...r, connu: true }
  if (/sapin|[ée]pic[ée]a|\bpin\b|douglas|ch[êe]ne|h[êe]tre|fr[êe]ne|ch[âa]taignier|massif/i.test(m.nom)) return { ...SAPIN, connu: true }
  return { ...(m.genre === 'barre' ? SAPIN : INCONNU), connu: false }
}
