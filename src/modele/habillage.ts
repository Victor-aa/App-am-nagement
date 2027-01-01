// Isolation et habillage du van : ce qu'on pose sur la tôle, la place que cela prend, les surfaces, le poids et les achats.
// Le véhicule d'un projet isolé a les cotes du van fini ; celles d'avant sont gardées dans `habille.nu`.
import { largeurA } from './controles'
import type { Achat } from './debit'
import { vehiculeMesure } from './mesures'
import type { Chargement, Couche, Habillage, Surface, Vehicule } from './types'

export const SURFACES: Surface[] = ['parois', 'plafond', 'plancher']
export const NOMS_SURFACES: Record<Surface, string> = { parois: 'Parois', plafond: 'Plafond', plancher: 'Plancher' }

/** Un produit de l'habillage. Son nom est aussi celui de l'article à acheter, dont le prix est dans prix.ts. */
export interface Produit {
  id: string
  nom: string
  /** mm */
  epaisseur: number
  /** kg par m² posé */
  poids: number
  /** Résistance : conductivité en W/(m·K), pour un isolant. */
  lambda?: number
  pour: Surface[]
  couleur: string
}
const PARTOUT = SURFACES, HAUT: Surface[] = ['parois', 'plafond'], SOL: Surface[] = ['plancher']
const produit = (id: string, nom: string, epaisseur: number, poids: number, pour: Surface[], couleur: string, lambda?: number): Produit => ({ id, nom, epaisseur, poids, pour, couleur, lambda })
const isolant = (id: string, nom: string, epaisseur: number, densite: number, lambda: number, pour: Surface[], couleur: string) =>
  produit(id, `${nom} ${epaisseur} mm`, epaisseur, (epaisseur * densite) / 1000, pour, couleur, lambda)

// Conductivités et densités relevées en décembre 2026 : fiches Armacell et Amorim, vendeurs cités dans prix.ts, syskb.com pour les densités
// du polystyrène extrudé et de la fibre de bois. Densité de la mousse (60 kg/m³) : estimée, aucune fiche lisible ne la donne.
export const ISOLANTS: Produit[] = [
  isolant('mousse10', 'Mousse isolante adhésive', 10, 60, 0.033, PARTOUT, '#2b2e30'),
  isolant('mousse19', 'Mousse isolante adhésive', 19, 60, 0.033, PARTOUT, '#2b2e30'),
  isolant('mousse32', 'Mousse isolante adhésive', 32, 60, 0.033, HAUT, '#2b2e30'),
  isolant('liege20', 'Liège expansé', 20, 110, 0.04, PARTOUT, '#5c4433'),
  isolant('bois40', 'Fibre de bois souple', 40, 50, 0.038, HAUT, '#b08a5c'),
  isolant('chanvre45', 'Chanvre, lin et coton', 45, 30, 0.038, HAUT, '#b5a88c'),
  isolant('xps20', 'Polystyrène extrudé', 20, 33, 0.032, PARTOUT, '#d9c07a'),
  isolant('xps30', 'Polystyrène extrudé', 30, 33, 0.033, PARTOUT, '#d9c07a'),
]

/** Entraxe des tasseaux qui portent les panneaux. */
export const ENTRAXE = 500
const LONGUEUR_TASSEAU = 2.4
const tasseau = (id: string, nom: string, e: number, l: number) => produit(id, nom, e, ((e * l * 450) / 1e6) * (1000 / ENTRAXE), PARTOUT, '#e8c78e')
export const TASSEAUX: Produit[] = [
  tasseau('latte18', 'Latte d’habillage 18 × 70 mm, 2,40 m', 18, 70),
  tasseau('tasseau27', 'Tasseau d’habillage 27 × 27 mm, 2,40 m', 27, 27),
]

const bois = (id: string, nom: string, e: number, densite: number, pour: Surface[], couleur: string) => produit(id, nom, e, (e * densite) / 1000, pour, couleur)
export const PANNEAUX: Produit[] = [
  // 11 kg pour 2,1 m² chez Leroy Merlin.
  produit('lambris10', 'Lambris pin 10 mm', 10, 5.2, HAUT, '#e2bd80'),
  bois('cp5', 'Panneau d’habillage peuplier 5 mm', 5, 450, HAUT, '#ead9b8'),
  bois('okoume5', 'Panneau d’habillage okoumé 5 mm', 5, 500, HAUT, '#c08a66'),
  bois('cp10', 'Panneau d’habillage peuplier 10 mm', 10, 450, PARTOUT, '#e6d2ac'),
  bois('cp15', 'Plancher peuplier 15 mm', 15, 450, SOL, '#e3cda4'),
  bois('okoume15', 'Plancher okoumé 15 mm', 15, 500, SOL, '#c08a66'),
]
export const REVETEMENTS: Produit[] = [
  produit('feutrine', 'Moquette murale extensible', 4.4, 0.3, HAUT, '#9a9d9f'),
  // Poids estimé : les vendeurs ne le donnent pas.
  produit('vinyle', 'Sol vinyle en rouleau', 2.6, 1.8, SOL, '#b98f5f'),
]

type Etage = 'isolant' | 'tasseau' | 'panneau' | 'revetement'
export const ETAGES: { cle: Etage; nom: string; aucun: string; liste: Produit[] }[] = [
  { cle: 'isolant', nom: 'Isolant', aucun: 'Aucun', liste: ISOLANTS },
  { cle: 'tasseau', nom: 'Tasseaux', aucun: 'Aucun, fixé sur la tôle', liste: TASSEAUX },
  { cle: 'panneau', nom: 'Panneau', aucun: 'Aucun', liste: PANNEAUX },
  { cle: 'revetement', nom: 'Revêtement', aucun: 'Aucun', liste: REVETEMENTS },
]
export const produitDe = (c: Couche | undefined, cle: Etage) => ETAGES.find((e) => e.cle === cle)!.liste.find((p) => p.id === c?.[cle])
const produits = (c: Couche | undefined) => ETAGES.flatMap(({ cle }) => { const p = produitDe(c, cle); return p ? [p] : [] })
export const coucheVide = (c: Couche | undefined) => !produits(c).length
export const habillageVide = (h: Habillage | undefined) => !h || SURFACES.every((s) => coucheVide(h[s]))

const arrondi = (x: number) => Math.round(x * 10) / 10

/** Place prise, en mm : l'isolant se loge entre les tasseaux et dans les creux de la tôle, le reste s'ajoute. */
export function epaisseurDe(c: Couche | undefined): number {
  const e = (cle: Etage) => produitDe(c, cle)?.epaisseur ?? 0
  return arrondi(Math.max(0, e('isolant') - (c?.creux ?? 0), e('tasseau')) + e('panneau') + e('revetement'))
}

/** Résistance thermique de l'isolant seul, en m²·K/W. */
export const resistance = (c: Couche | undefined) => { const p = produitDe(c, 'isolant'); return p?.lambda ? p.epaisseur / 1000 / p.lambda : 0 }

/** Van dont on retire ces épaisseurs, sur chaque paroi, au plancher et au plafond. */
export function retirer(v: Vehicule, { parois, plafond, plancher }: Record<Surface, number>): Vehicule {
  const c = v.chargement, r = v.passagesRoue
  if (!parois && !plafond && !plancher) return v
  const hauteur = arrondi(Math.max(100, c.hauteur - plancher - plafond))
  const large = (y: number) => arrondi(Math.max(100, largeurA(v, y + plancher) - 2 * parois))
  const profil: Chargement['profil'] = (c.profil?.length ?? 0) < 2 ? undefined
    : [0, ...c.profil!.map((p) => arrondi(p.hauteur - plancher)).filter((h) => h > 0 && h < hauteur).sort((a, b) => a - b), hauteur].map((h) => ({ hauteur: h, largeur: large(h) }))
  const largeur = profil ? Math.max(...profil.map((p) => p.largeur)) : large(0)
  // Les passages de roue ne sont pas habillés : l'espace entre eux ne change pas, mais ils dépassent moins.
  const saillie = r ? (largeur - (c.largeur - 2 * r.largeur)) / 2 : 0
  return {
    ...v, chargement: { ...c, hauteur, largeur, profil, ...(c.recul && { recul: c.recul.map((p) => ({ ...p, hauteur: p.hauteur - plancher })) }), ...(c.penche && { penche: c.penche.map((p) => ({ ...p, hauteur: p.hauteur - plancher })) }), position: { ...c.position, y: c.position.y + plancher } },
    passagesRoue: r && saillie > 0 && r.hauteur > plancher ? { ...r, largeur: saillie, hauteur: arrondi(r.hauteur - plancher) } : null,
  }
}

/** Le véhicule tel que l'utilisateur l'a choisi ou mesuré, sans l'isolation du projet. */
export function vehiculeNu(v: Vehicule): Vehicule {
  if (!v.habille) return v
  const { habille, ...reste } = v
  return { ...reste, ...habille.nu }
}

/** Les épaisseurs notées pendant les mesures cèdent la place aux matériaux choisis pour la même surface. */
function avantPose(nu: Vehicule, h: Habillage): Vehicule {
  const note = nu.releve?.habillage
  if (!note || !SURFACES.some((s) => note[s] && !coucheVide(h[s]))) return nu
  const habillage = { ...note }
  for (const s of SURFACES) if (!coucheVide(h[s])) habillage[s] = 0
  return { ...vehiculeMesure(nu, { ...nu.releve!, habillage }), releve: nu.releve, maquette: nu.maquette }
}

/** Le véhicule avant isolation, à ses cotes de tôle : c'est lui que montre le modèle 3D. */
export const vehiculeTole = (v: Vehicule) => (v.habille ? avantPose(vehiculeNu(v), v.habille.choix) : v)

/** Le véhicule une fois isolé et habillé. `nu` ne doit pas l'être déjà. */
export function habiller(nu: Vehicule, choix: Habillage | undefined): Vehicule {
  if (!choix || habillageVide(choix)) return nu
  const fini = retirer(avantPose(nu, choix), Object.fromEntries(SURFACES.map((s) => [s, epaisseurDe(choix[s])])) as Record<Surface, number>)
  return { ...fini, habille: { nu: { chargement: nu.chargement, passagesRoue: nu.passagesRoue }, choix } }
}

/** Ouverture de la porte latérale dans la paroi droite ; z compté depuis le centre du plancher. */
export function baiePorte(v: Vehicule): { z0: number; z1: number; hauteur: number; cote: 1 | -1 } | null {
  const demi = v.chargement.longueur / 2, p = v.portes?.laterale, m = v.maquette?.porteLaterale
  // Banquette relevée, les portes latérales d'une voiture ne donnent plus sur le coffre.
  if (p && v.banquette?.relevee) return null
  if (p) return { z0: Math.max(-demi, p.z - p.largeur / 2), z1: Math.min(demi, p.z + p.largeur / 2), hauteur: Math.min(p.hauteur, v.chargement.hauteur), cote: p.cote === 'gauche' ? 1 : -1 }
  return m ? { z0: demi - m, z1: demi, hauteur: v.chargement.hauteur * 0.94, cote: -1 } : null
}

/** Surfaces à couvrir en m², d'après les cotes de la tôle. */
export function surfacesDe(v: Vehicule): Record<Surface | 'portes', number> {
  const t = vehiculeTole(v), c = t.chargement, r = t.passagesRoue
  const ys = [0, ...(c.profil ?? []).map((p) => p.hauteur).filter((h) => h > 0 && h < c.hauteur).sort((a, b) => a - b), c.hauteur]
  // Longueur de la paroi le long de sa courbe.
  const tour = ys.slice(1).reduce((s, y, k) => s + Math.hypot(y - ys[k], (largeurA(t, y) - largeurA(t, ys[k])) / 2), 0)
  const porte = baiePorte(t), baie = porte ? (porte.z1 - porte.z0) * porte.hauteur : 0
  const arche = r ? r.longueur * r.hauteur : 0
  const m2 = (x: number) => Math.round(Math.max(0, x) / 1e4) / 100
  return {
    parois: m2(2 * tour * c.longueur - baie - 2 * arche),
    plafond: m2(largeurA(t, c.hauteur) * c.longueur),
    plancher: m2(largeurA(t, 0) * c.longueur - (r ? 2 * r.longueur * Math.max(0, r.largeur - (c.largeur - largeurA(t, 0)) / 2) : 0)),
    // Portes arrière : la largeur au plafond, pour rester en deçà des montants.
    portes: m2(baie + (t.portes?.arriere ? t.portes.arriere.largeur * t.portes.arriere.hauteur : largeurA(t, c.hauteur) * c.hauteur * 0.94)),
  }
}

/** Surface retenue : celle saisie, sinon celle calculée. */
export function surfaceDe(v: Vehicule, h: Habillage, s: Surface, calculees = surfacesDe(v)) {
  return h[s]?.surface ?? Math.round((calculees[s] + (s === 'parois' && h.portes ? calculees.portes : 0)) * 100) / 100
}

/** Poids posé, en kg, ou null si le projet n'a pas d'habillage choisi. */
export function poidsHabillage(v: Vehicule): number | null {
  if (!v.habille) return null
  const h = v.habille.choix, m2 = surfacesDe(v)
  return Math.round(SURFACES.reduce((t, s) => t + surfaceDe(v, h, s, m2) * produits(h[s]).reduce((k, p) => k + p.poids, 0), 0))
}

/** Part achetée en plus pour les coupes et les erreurs ; H2R conseille 15 à 20 %. */
export const CHUTES = 0.15

/** Matériaux à acheter, chutes comprises : en m², ou en nombre de tasseaux. */
export function achatsHabillage(v: Vehicule): Achat[] {
  if (!v.habille) return []
  const h = v.habille.choix, m2 = surfacesDe(v), total = new Map<string, number>()
  for (const s of SURFACES) for (const p of produits(h[s])) total.set(p.nom, (total.get(p.nom) ?? 0) + surfaceDe(v, h, s, m2) * (1 + CHUTES))
  return [...total].filter(([, x]) => x > 0).map(([nom, x]) => ({
    nom, equipement: false,
    quantite: TASSEAUX.some((t) => t.nom === nom) ? Math.ceil((x * 1000) / ENTRAXE / LONGUEUR_TASSEAU) : Math.ceil(x * 10) / 10,
  }))
}
