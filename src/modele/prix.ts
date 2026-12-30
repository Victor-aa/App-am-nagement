// Prix indicatifs, toutes taxes comprises, relevés en ligne chez des vendeurs français. Ils donnent un ordre de grandeur :
// l'utilisateur les remplace par les siens. Pour les mettre à jour, reprendre chaque source et changer RELEVE.
import { MATERIAUX_DE_BASE } from './materiaux'
import type { Materiau } from './types'

export const RELEVE = 'décembre 2026'

const PERIGORD = 'https://www.perigordbois.fr/peuplier/896-contreplaque-peuplier-standard-2500x1220x10-mm-240.html'
const TASSEAUX = 'https://www.leroymerlin.fr/produits/menuiserie/panneau-planche-et-materiaux-bois/tasseau-et-latte-a-lambris/tasseau-sapin-petits-noeuds-rabote-p.html'

/** Prix du format vendu de base, par matériau. `note` : ce que le prix relevé a de différent. */
const MATERIAUX: Record<string, { prix: number; source: string; note?: string }> = {
  peuplier15: { prix: 100.71, source: PERIGORD },
  peuplier10: { prix: 72.03, source: PERIGORD },
  peuplier5: { prix: 44.78, source: PERIGORD },
  bouleau15: { prix: 167.35, source: 'https://www.smbois.com/p/contreplaque-bouleau-15-mm', note: 'taxe non précisée par le vendeur' },
  bouleau21: { prix: 218.49, source: 'https://www.smbois.com/p/contreplaque-bouleau-21mm', note: 'taxe non précisée par le vendeur' },
  bouleau12: { prix: 144.72, source: 'https://www.smbois.com/p/contreplaque-bouleau-12mm', note: 'taxe non précisée par le vendeur' },
  okoume15: { prix: 109.91, source: 'https://www.perigordbois.fr/okoume/889-contreplaque-okoume-standard-2500x1220x15-mm-232.html' },
  mdf16: { prix: 49.9, source: 'https://www.leroymerlin.fr/produits/panneau-mdf-naturel-ep-18-mm-x-l-250-x-l-122-cm-69130586.html', note: 'relevé en 18 mm' },
  melamine16: { prix: 94.53, source: 'https://www.leadermat.com/bois-panneaux-mob-bardages/panneaux-dagencement/panneaux-melamines/panneau-melamine-egger-280-x-4' },
  melaminechene16: { prix: 151, source: 'https://www.nature-bois-concept.com/boutique/panneau/decoratif/melamine-decor/', note: 'relevé en 19 mm' },
  hpl13: { prix: 499, source: 'https://structur-al.com/produit/stratifie-compact-blanc-10mm/', note: 'relevé en 10 mm, au m²' },
  tasseau27: { prix: 6.19, source: 'https://www.leroymerlin.fr/produits/tasseau-sapin-petits-noeuds-rabote-27-x-27-mm-l-2-4-m-61536020.html' },
  tasseau45: { prix: 13.9, source: TASSEAUX, note: 'relevé en 44 × 44 mm' },
  latte18: { prix: 10.9, source: TASSEAUX, note: 'relevé en 21 × 70 mm' },
  latte27: { prix: 13.5, source: 'https://www.bricodepot.fr/p/3663602859543/tasseau-en-sapin-du-nord-rabote-l-2-40-m-section-27-x-70-mm' },
  montant95: { prix: 14.96, source: 'https://www.boisnature-shop.com/bois-dossature-rabote-faces-45-95-mm-sapin-epicea-xml-355_363_395-1893.html', note: 'bois d’ossature, vendu en 5,40 m' },
  alu30: { prix: 56.39, source: 'https://fr.rs-online.com/web/p/tubes-et-profiles-de-structures/7613284' },
}

/** Prix indicatif d'un matériau, au prorata du format ; null si sa section ou son épaisseur a changé, ou s'il n'est pas connu. */
export function prixIndicatifMateriau(m: Materiau): number | null {
  const p = MATERIAUX[m.id], base = MATERIAUX_DE_BASE.find((x) => x.id === m.id)
  if (!p || !base || m.epaisseur !== base.epaisseur || (m.genre === 'barre' && m.largeur !== base.largeur)) return null
  const part = m.genre === 'barre' ? m.longueur / base.longueur : (m.longueur * m.largeur) / (base.longueur * base.largeur)
  return Math.round(p.prix * part * 100) / 100
}
export const notePrixMateriau = (m: Materiau) => MATERIAUX[m.id]?.note
export const prixMateriau = (m: Materiau) => m.prix ?? prixIndicatifMateriau(m)

export const RAYONS = ['Isolation et habillage', 'Quincaillerie', 'Électricité', 'Cuisine', 'Eau', 'Chauffage et sécurité', 'Couchage', 'Extérieur', 'Autres équipements'] as const
export type Rayon = (typeof RAYONS)[number]

export interface Article {
  rayon: Rayon
  /** Prix d'un lot ; null si aucun prix n'a été relevé. */
  prix: number | null
  /** Nombre d'unités vendues ensemble. */
  lot: number
  /** L'unité comptée est le mètre. */
  metre?: boolean
  /** L'unité comptée est le m² ; c'est le nom de ce qui se vend entier, pour `lot` m². */
  surface?: string
  note?: string
}

interface Regle {
  motif: RegExp
  rayon: Rayon
  /** Fonction des nombres captés par le motif. */
  prix: number | null | ((...n: number[]) => number | null)
  source: string
  lot?: number
  metre?: boolean
  surface?: string
  note?: string
}

/** Prix du plus petit modèle vendu qui convient ; au-delà du plus grand, pas de prix. */
const palier = (t: [number, number][]) => (n: number) => t.find(([v]) => v >= n)?.[1] ?? null

/** Pareil, mais au-delà du plus grand modèle son prix sert de repère. */
const auPlus = (t: [number, number][]) => (n: number) => palier(t)(Math.min(n, t[t.length - 1][0]))

const H2R = 'https://www.h2r-equipements.com/'
const MCC = 'https://www.mon-camping-car.com/'
const ISOLATION = 'Isolation et habillage'
const COULISSES = 'https://www.leroymerlin.fr/produits/quincaillerie/quincaillerie-du-meuble/compas-verin-coulisseau-coulisse/coulisse-pour-tiroir/coulisse-a-bille-sortie-totale-p.html'
const CHARNIERES = 'https://www.leroymerlin.fr/produits/quincaillerie/quincaillerie-du-meuble/charniere-fiche-et-paumelle/charniere-de-porte-charniere-de-meuble/charniere-a-visser-p.html?p=4'
const FUSIBLES = `${H2R}337-fusible-et-disjoncteur-dc-12v-camping-car-et-van`
const N = '(\\d+(?:,\\d+)?)'

/** La première règle qui correspond au nom de l'article l'emporte. */
const REGLES: Regle[] = [
  // Isolation et habillage, au m² ; `lot` est la surface d'un rouleau, d'un paquet ou d'un panneau.
  { motif: /^Mousse isolante adhésive 10 mm$/, rayon: ISOLATION, prix: 167, lot: 10, surface: 'rouleau', source: `${MCC}armaflex-af-auto-adhesifs-10-mm-10m2-armacell.html` },
  { motif: /^Mousse isolante adhésive 19 mm$/, rayon: ISOLATION, prix: 125, lot: 6, surface: 'rouleau', source: `${MCC}armaflex-af-auto-adhesifs-19-mm-6m2-armacell.html` },
  { motif: /^Mousse isolante adhésive 32 mm$/, rayon: ISOLATION, prix: 135, lot: 3, surface: 'rouleau', source: `${MCC}armaflex-af-auto-adhesifs-32-mm-3m2-armacell.html` },
  // Le vendeur donne le prix du paquet, pas sa surface : 15 plaques de 0,5 m² est l'usage pour cette épaisseur.
  { motif: /^Liège expansé 20 mm$/, rayon: ISOLATION, prix: 128.7, lot: 7.5, surface: 'paquet', note: 'surface du paquet à vérifier', source: `${H2R}liege-a-projeter-et-a-poser-pour-van-et-fourgon/25096-29748-amorim-plaque-de-liege-expanse.html` },
  { motif: /^Fibre de bois souple 40 mm$/, rayon: ISOLATION, prix: 27.97, lot: 7.02, surface: 'paquet', source: 'https://www.bricodepot.fr/p/3434550684422/fibre-de-bois-40mm-multi-usage-38-r-1-05-1-22m-x-0-575m-10-panneaux' },
  { motif: /^Chanvre, lin et coton 45 mm$/, rayon: ISOLATION, prix: 94, lot: 10.08, surface: 'paquet', source: `${H2R}isolation-pour-camping-car-fourgon/22788-31658-biofib-trio.html` },
  { motif: /^Polystyrène extrudé 20 mm$/, rayon: ISOLATION, prix: 3.52, lot: 0.75, surface: 'panneau', source: 'https://www.bricodepot.fr/p/8437007530049/panneau-de-polystyrene-extrude-lambda-32-l-1-25-x-l-0-60-m-ep-20-mm-xps' },
  { motif: /^Polystyrène extrudé 30 mm$/, rayon: ISOLATION, prix: 4.87, lot: 0.75, surface: 'panneau', source: 'https://www.bricodepot.fr/p/8437007530056/panneau-de-polystyrene-extrude-xps-l-1-25-x-l-0-60-m-ep-30-mm' },
  { motif: /^Latte d’habillage/, rayon: ISOLATION, prix: MATERIAUX.latte18.prix, note: MATERIAUX.latte18.note, source: MATERIAUX.latte18.source },
  { motif: /^Tasseau d’habillage/, rayon: ISOLATION, prix: MATERIAUX.tasseau27.prix, source: MATERIAUX.tasseau27.source },
  { motif: /^Lambris pin 10 mm$/, rayon: ISOLATION, prix: 19.98, lot: 2, surface: 'botte', source: 'https://www.bricodepot.fr/p/3297060013096/lambris-en-bois-de-pin-maritime-noueux-l-2-m-l-10-cm-ep-10-mm' },
  { motif: /^Panneau d’habillage peuplier 5 mm$/, rayon: ISOLATION, prix: MATERIAUX.peuplier5.prix, lot: 3.05, surface: 'panneau', source: PERIGORD },
  { motif: /^Panneau d’habillage peuplier 10 mm$/, rayon: ISOLATION, prix: MATERIAUX.peuplier10.prix, lot: 3.05, surface: 'panneau', source: PERIGORD },
  { motif: /^Panneau d’habillage okoumé 5 mm$/, rayon: ISOLATION, prix: 42.9, lot: 3.05, surface: 'panneau', source: 'https://www.bricomarche.com/p/panneau-contreplaque-okoume-interieur-2500x1220x5mm/3760002269511' },
  { motif: /^Plancher peuplier 15 mm$/, rayon: ISOLATION, prix: MATERIAUX.peuplier15.prix, lot: 3.05, surface: 'panneau', source: PERIGORD },
  { motif: /^Plancher okoumé 15 mm$/, rayon: ISOLATION, prix: MATERIAUX.okoume15.prix, lot: 3.05, surface: 'panneau', source: MATERIAUX.okoume15.source },
  { motif: /^Moquette murale extensible$/, rayon: ISOLATION, prix: 49.48, lot: 10, surface: 'rouleau', note: 'prix en promotion, 85 € sinon', source: `${MCC}moquette-extensible-d-habillage-en-feutrine-10m-gris-clair.html` },
  { motif: /^Sol vinyle en rouleau$/, rayon: ISOLATION, prix: 9.99, lot: 1, surface: 'm²', note: 'vendu à la coupe', source: 'https://www.castorama.fr/sol-vinyle-rouleau-booster-boston-effet-bois-miel-l-2m-gerflor/5063022626868_CAFR.prd' },

  // Quincaillerie
  { motif: /^Vis \d/, rayon: 'Quincaillerie', prix: 7.99, lot: 150, source: 'https://www.leroymerlin.fr/produits/quincaillerie/cheville-vis-clou-et-boulon/vis/vis-inox/vis-bois-4x40-p.html' },
  { motif: new RegExp(`^Paires? de glissières forte charge.* ${N} mm$`), rayon: 'Quincaillerie', prix: palier([[500, 33.43], [1250, 65.9]]), source: COULISSES },
  { motif: new RegExp(`^Paires? de glissières.* ${N} mm$`), rayon: 'Quincaillerie', prix: palier([[250, 7.9], [350, 9.49], [450, 10.49], [500, 10.9], [600, 13.9], [700, 15.5], [1250, 65.9]]), source: COULISSES },
  { motif: /^Charnières? invisibles?$/, rayon: 'Quincaillerie', prix: 35.99, lot: 12, source: 'https://www.leroymerlin.fr/produits/12-charnieres-invisibles-diam-35-mm-demi-recouvrement-110-67553395.html' },
  { motif: /^Charnières? piano/, rayon: 'Quincaillerie', prix: 6.49, source: 'https://www.bricodepot.fr/p/3274596040123/charniere-a-piano-en-acier-laitonne-pour-tout-element-a-amenager-h-96-cm-l-3-2-cm' },
  { motif: /^Charnières? de (pied|couvercle)/, rayon: 'Quincaillerie', prix: 11.18, lot: 4, source: CHARNIERES },
  { motif: /^Loquets? push-lock$/, rayon: 'Quincaillerie', prix: 4.99, source: 'https://www.mon-camping-car.com/bouton-poussoir-mini-push-lock-20-mm-entraxe-de-36-mm-chrome.html' },
  { motif: /^Taquets? d’étagère$/, rayon: 'Quincaillerie', prix: 2.99, lot: 20, source: 'https://www.leroymerlin.fr/produits/20-taquets-etagere-a-enfoncer-acier-gris-diam-5-mm-66471034.html' },
  { motif: /^Vérins? à gaz$/, rayon: 'Quincaillerie', prix: 4.9, source: 'https://www.leroymerlin.fr/produits/quincaillerie/quincaillerie-du-meuble/pied-de-meuble/accessoires-pour-pied-de-meuble/verin-a-gaz-p.html?p=3' },
  { motif: /^Équerres? 60 mm$/, rayon: 'Quincaillerie', prix: 6.19, source: 'https://www.bricodepot.fr/p/3283889295218/equerre-de-chaise-60-mm' },
  { motif: new RegExp(`^Tringle de penderie ${N} mm$`), rayon: 'Quincaillerie', prix: palier([[1000, 6.99]]), source: 'https://www.castorama.fr/tringle-de-penderie-ronde-acier-chrome-1-8-x-100-cm/3454975816024_CAFR.prd' },
  { motif: /^Grille d’aération$/, rayon: 'Quincaillerie', prix: 17.9, source: 'https://www.mon-camping-car.com/grille-aeration-inox-76-x-152-mm-avec-moustiquaire.html' },

  { motif: /^Pied de table amovible/, rayon: 'Quincaillerie', prix: 59.99, lot: 2, note: 'tube de 70 cm avec ses embases : vérifie la longueur', source: 'https://mon-camping-car.com/pied-de-table-amovible-pour-camping-car-et-bateau-avec-embases-set-de-2.html' },

  // Électricité
  // Au-delà du plus grand modèle relevé, le prix suit la capacité.
  { motif: new RegExp(`^Batterie lithium ${N} Ah$`), rayon: 'Électricité', prix: (ah) => palier([[20, 280], [50, 391.81], [100, 499], [150, 749], [200, 800.4], [300, 1253.04]])(ah) ?? Math.round(ah * 4.18), source: 'https://www.camping-car-plus.com/high-tech-electricite/source-d-energie/batteries-lithium/batterie-lithium-12v-easy+-150ah-12161.html et https://www.mon-camping-car.com/lifepo4-battery-12-8v-300ah-ng.html' },
  { motif: /^Batterie auxiliaire$/, rayon: 'Électricité', prix: 499, note: 'lithium 100 Ah', source: `${H2R}329-batterie-pour-camping-car-van-et-fourgon-amenage` },
  { motif: /^Coupe-batterie$/, rayon: 'Électricité', prix: 20.4, source: `${H2R}1164-coupe-circuit-fourgon-amenage-camping-car` },
  { motif: /^Tableau 12 V à 6 interrupteurs$/, rayon: 'Électricité', prix: 29.1, source: `${H2R}336-tableau-electrique-de-camping-car` },
  { motif: /^Boîte à fusibles 6 départs$/, rayon: 'Électricité', prix: 12.65, source: FUSIBLES },
  { motif: /^Fusible lame/, rayon: 'Électricité', prix: 0.3, source: FUSIBLES },
  { motif: /^Fusible MIDI/, rayon: 'Électricité', prix: 9.9, source: FUSIBLES },
  { motif: /^Fusible MEGA/, rayon: 'Électricité', prix: 19.9, source: FUSIBLES },
  { motif: new RegExp(`^Câble souple 12 V ${N} mm²$`), rayon: 'Électricité', metre: true, note: 'moitié rouge, moitié noir', prix: palier([[1.5, 0.9], [2.5, 2.05], [4, 2.45], [6, 2.95], [10, 3.85], [16, 5.95], [25, 8.2], [35, 12.3], [50, 19.7]]), source: `${H2R}1254-cable-electrique-camping-car-et-fourgon` },
  { motif: /^Chargeur en roulant DC-DC 30 A$/, rayon: 'Électricité', prix: 186.3, source: `${H2R}19923-victron-orion-tr-smart-12-12-30a.html` },
  { motif: new RegExp(`^Panneau solaire ${N} W$`), rayon: 'Électricité', prix: palier([[75, 121.6], [100, 82.1], [120, 92.85], [150, 179.6], [170, 140.3], [200, 123.1], [220, 144], [285, 215.2], [300, 194]]), source: `${H2R}325-panneau-solaire-rigide-de-camping-car-van-et-fourgon` },
  { motif: /^Kit de cornières pour panneau solaire$/, rayon: 'Électricité', prix: 29, note: 'colle en plus', source: `${H2R}1281-accessoire-panneau-solaire-camping-car-et-fourgon` },
  { motif: /^Passe-toit étanche$/, rayon: 'Électricité', prix: 12.5, source: `${H2R}1281-accessoire-panneau-solaire-camping-car-et-fourgon` },
  { motif: /^Régulateur solaire MPPT 75\/15$/, rayon: 'Électricité', prix: 59, source: `${H2R}1068-regulateur-de-charge-camping-car-et-fourgon` },
  { motif: /^Régulateur solaire MPPT 100\/20$/, rayon: 'Électricité', prix: 84.5, source: `${H2R}1068-regulateur-de-charge-camping-car-et-fourgon` },
  { motif: /^Régulateur solaire MPPT 100\/30$/, rayon: 'Électricité', prix: 130, source: `${H2R}1068-regulateur-de-charge-camping-car-et-fourgon` },
  { motif: new RegExp(`^Chargeur secteur 230 V ${N} A$`), rayon: 'Électricité', prix: palier([[5, 82], [10, 116.45], [15, 112.5], [30, 161.55]]), source: `${H2R}327-chargeur-de-batterie-230-v-camping-car-et-van` },
  { motif: /^Kit prise extérieure 230 V/, rayon: 'Électricité', prix: 167.79, source: 'https://www.mon-camping-car.com/kit-de-connexion-230v-16a-p17-carbest.html' },
  { motif: new RegExp(`^Convertisseur pur sinus ${N} W$`), rayon: 'Électricité', prix: palier([[200, 84], [300, 89.9], [650, 208.2], [1000, 245.35]]), source: `${H2R}328-convertisseur-dc-ac-camping-car-et-van` },
  { motif: /^Spot LED 12 V$/, rayon: 'Électricité', prix: 9.9, source: `${H2R}1475-spot-et-plafonnier-camping-car-et-van` },
  { motif: /^Prise USB-A et USB-C 12 V$/, rayon: 'Électricité', prix: 16.75, source: `${H2R}797-prise-et-fiche-dc-allume-cigare-12v-usb` },
  { motif: /^Prise allume-cigare 12 V$/, rayon: 'Électricité', prix: 17.65, source: `${H2R}797-prise-et-fiche-dc-allume-cigare-12v-usb` },
  { motif: /^Prise 230 V$/, rayon: 'Électricité', prix: 11.88, source: 'https://www.mon-camping-car.com/prise-de-courant-murale-blanc-haba.html' },
  { motif: /^Câble souple 230 V 3 × 1,5 mm²$/, rayon: 'Électricité', metre: true, prix: 1.79, note: 'vendu par 10 m', source: 'https://www.bricodepot.fr/p/3170230008033/cable-electrique-h05vvf-3g1-5mm-blanc-10-m' },

  // Cuisine
  { motif: new RegExp(`^Réfrigérateur à compression ${N} L$`), rayon: 'Cuisine', prix: palier([[50, 519], [90, 949]]), source: 'https://www.camping-car-plus.com/chaud-froid-gaz/refrigerateurs-clim/refrigerateurs-a-compression/refrigerateur-encastrable-a-compresseur-carbest-lr-50l-11110.html' },
  { motif: /^Réfrigérateur/, rayon: 'Cuisine', prix: 519, note: 'modèle de 50 litres', source: 'https://www.camping-car-plus.com/chaud-froid-gaz/refrigerateurs-clim/refrigerateurs-a-compression/refrigerateur-encastrable-a-compresseur-carbest-lr-50l-11110.html' },
  { motif: new RegExp(`^Glacière à compression ${N} L$`), rayon: 'Cuisine', prix: palier([[20, 218], [25, 261.4], [35, 298.9], [45, 349], [50, 342.85], [75, 1099]]), source: `${H2R}363-glaciere-electrique-camping-car` },
  { motif: /^Glacière tiroir AAOBOSI 31 L$/, rayon: 'Cuisine', prix: 269.99, source: 'https://www.vanlifemaison.com/tout-pour-le-van/frigo/aaobosi-31l-tiroir-frigo-electrique-a-compression.html' },
  { motif: /^Glacière$/, rayon: 'Cuisine', prix: 298.9, note: 'à compression, 35 litres', source: `${H2R}363-glaciere-electrique-camping-car` },
  { motif: /^Réchaud 1 feu rond$/, rayon: 'Cuisine', prix: 39, source: `${H2R}424-rechaud-plein-air-camping-car` },
  { motif: /^Réchaud 1 feu à cartouche$/, rayon: 'Cuisine', prix: 49.8, source: `${H2R}424-rechaud-plein-air-camping-car` },
  { motif: /^Réchaud 1 feu/, rayon: 'Cuisine', prix: 48.05, source: `${H2R}424-rechaud-plein-air-camping-car` },
  { motif: /^Réchaud 2 feux pliable$/, rayon: 'Cuisine', prix: 96, source: `${H2R}424-rechaud-plein-air-camping-car` },
  { motif: /^Réchaud( 2 feux.*)?$/, rayon: 'Cuisine', prix: 65.05, source: `${H2R}424-rechaud-plein-air-camping-car` },
  { motif: new RegExp(`^Plaque de cuisson gaz ${N} feux?$`), rayon: 'Cuisine', prix: palier([[1, 239.9], [2, 249], [3, 339]]), source: `${H2R}366-plaque-de-cuisson-gaz-camping-car-van` },
  { motif: new RegExp(`^Cartouche de gaz longue ${N} g$`), rayon: 'Cuisine', prix: 4.29, source: 'https://www.hubo.be' },
  { motif: new RegExp(`^Cartouche de gaz à visser ${N} g$`), rayon: 'Cuisine', prix: palier([[100, 5.95], [230, 5.99], [1000, 7.95]]), source: 'https://www.lecyclo.com/products/cartouche-power-gas-primus' },
  { motif: new RegExp(`^Bouteille de gaz butane ${N} kg`), rayon: 'Cuisine', prix: palier([[0.4, 20.2], [1.8, 25.5], [2.75, 33.55], [6, 24.15], [10, 33.8], [13, 41.31]]), note: 'première bouteille en plus', source: 'https://selectra.info/energie/propane/bouteilles/butane et https://selectra.info/energie/propane/fournisseurs/campingaz/bouteilles' },
  { motif: /^Détendeur butane 28 mbar$/, rayon: 'Cuisine', prix: 23.35, source: `${H2R}1953-detendeur-gaz-camping-car-van` },
  { motif: /^Tuyau de gaz/, rayon: 'Cuisine', prix: null, source: '' },
  { motif: /^Évier/, rayon: 'Cuisine', prix: 74, source: `${H2R}375-lavabo-evier-pour-camping-car-fourgon` },

  // Eau
  { motif: /^Robinet.* et pompe/, rayon: 'Eau', prix: 110.1, note: 'pompe comprise', source: `${H2R}1553-robinet-bec-camping-car-et-van` },
  { motif: /^Pompe à eau 12 V$/, rayon: 'Eau', prix: 72, source: `${H2R}2839-shurflo-2095-7-lmin-12v.html` },
  { motif: new RegExp(`^Réservoir d’eau(?:x usées)? rond ${N} L$`), rayon: 'Eau', prix: 159, note: 'modèle de 53 litres', source: `${H2R}1530-reservoir-eau-propre-camping-car-et-van` },
  { motif: new RegExp(`^Réservoir d’eau(?:x usées)? ${N} L$`), rayon: 'Eau', prix: palier([[15, 107.15], [24, 117.05], [40, 81.1], [45, 69.9], [51, 72.9], [64, 84.9], [74, 79], [96, 114], [119, 129]]), source: `${H2R}1530-reservoir-eau-propre-camping-car-et-van` },
  { motif: /^Réservoir d’eau( |x|$)|^Réservoir d’eaux usées$/, rayon: 'Eau', prix: 69.9, note: 'modèle de 45 litres', source: `${H2R}1530-reservoir-eau-propre-camping-car-et-van` },
  { motif: new RegExp(`^Jerrican à poignée ${N} L`), rayon: 'Eau', prix: palier([[5, 13.45], [10, 14.6], [13, 17.8], [16, 22.35], [19, 27.65], [20, 24.4], [30, 28.85]]), source: `${H2R}1151-jerrican-et-bidon-d-eau-camping-car-et-fourgon` },
  { motif: new RegExp(`^Jerrican plat ${N} L`), rayon: 'Eau', prix: palier([[12, 24.45], [13, 30.1]]), source: `${H2R}1151-jerrican-et-bidon-d-eau-camping-car-et-fourgon` },
  { motif: new RegExp(`^Jerrican à robinet ${N} L`), rayon: 'Eau', prix: palier([[20, 14.9]]), source: `${H2R}1151-jerrican-et-bidon-d-eau-camping-car-et-fourgon` },
  { motif: new RegExp(`^Jerrican souple ${N} L`), rayon: 'Eau', prix: palier([[10, 9.95], [15, 10.9], [20, 13.65]]), source: `${H2R}1151-jerrican-et-bidon-d-eau-camping-car-et-fourgon` },
  { motif: /^Jerrican 10 L/, rayon: 'Eau', prix: 12.3, source: `${H2R}1151-jerrican-et-bidon-d-eau-camping-car-et-fourgon` },
  { motif: /^Douchette/, rayon: 'Eau', prix: 55.05, source: 'https://www.mon-camping-car.com/categorie-prise-de-douche-exterieur-1.html' },
  { motif: new RegExp(`^Chauffe-eau 12 V ${N} litres$`), rayon: 'Eau', prix: palier([[3, 287], [6, 315], [10, 199]]), source: `${H2R}1566-chauffe-eau-electriques-camping-car-et-van` },
  { motif: /^Tuyau d’eau/, rayon: 'Eau', metre: true, prix: 2, source: `${H2R}1145-flexible-tuyau-d-eau-camping-car-et-fourgon` },
  { motif: /^Seau/, rayon: 'Eau', prix: null, source: '' },

  // Chauffage et sécurité
  { motif: /^Chauffage au gazole 4 kW$/, rayon: 'Chauffage et sécurité', prix: 699, source: `${H2R}360-chauffage-a-air-pulse-diesel-camping-car-van` },
  { motif: /^Chauffage/, rayon: 'Chauffage et sécurité', prix: 509, note: 'au gazole, 2 kW', source: `${H2R}360-chauffage-a-air-pulse-diesel-camping-car-van` },
  { motif: /^Lanterneau 40 × 40/, rayon: 'Chauffage et sécurité', prix: 159, source: `${H2R}lanterneau-camping-car-et-fourgon/7415-dometic-mini-heki-fl.html` },
  { motif: /^Aérateur de toit/, rayon: 'Chauffage et sécurité', prix: 8.2, note: 'modèle de 28 cm²', source: `${H2R}354-aerateur-de-toit-camping-car-et-fourgon` },
  { motif: /^Grille d’aération \d+ cm²$/, rayon: 'Chauffage et sécurité', prix: 7, note: 'modèle de 42 cm²', source: `${H2R}353-grille-d-aeration-pour-camping-car-et-fourgon` },
  { motif: /^Détecteur de monoxyde/, rayon: 'Chauffage et sécurité', prix: 31, source: `${H2R}759-controle-securite-gaz-pour-camping-car` },

  // Extérieur
  { motif: new RegExp(`^Fenêtre projetable ${N} × ${N} mm$`), rayon: 'Extérieur', prix: (l, h) => auPlus([[0.107, 261.3], [0.246, 299], [0.258, 329], [0.261, 339], [0.35, 349], [0.358, 329], [0.433, 426], [0.459, 465]])((l * h) / 1e6), source: `${H2R}baies-fenetres-pour-camping-car/4884-dometic-seitz-baie-s7p-projetable.html` },
  { motif: new RegExp(`^Fenêtre coulissante ${N} × ${N} mm$`), rayon: 'Extérieur', prix: (l, h) => auPlus([[0.15, 169.15], [0.21, 211.65], [0.32, 239], [0.5, 185.99], [0.9, 335.9]])((l * h) / 1e6), source: `${MCC}categorie-baies-coulissantes.html` },
  { motif: new RegExp(`^Vitre collée ${N} × ${N} mm$`), rayon: 'Extérieur', prix: (l, h) => auPlus([[0.55, 99], [0.751, 129], [0.796, 149], [0.931, 139]])((l * h) / 1e6), note: 'faite pour un modèle de fourgon précis', source: `${H2R}18848-carbest-baie-laterale-arriere-ducato-x250-x290.html` },
  { motif: new RegExp(`^Store à coffre ${N} m$`), rayon: 'Extérieur', prix: auPlus([[1.85, 699.99], [2.31, 691.99], [2.63, 683.99], [3.08, 759.99], [3.23, 809.99], [3.48, 849.99], [3.75, 889.99], [3.98, 867.99], [4.48, 983.99]]), source: 'https://www.camping-car-plus.com/camping-stores/stores-et-auvents/stores-de-parois-fiamma/store-fiamma-f45s-noir-7638.html' },
  { motif: new RegExp(`^Store léger ${N} m$`), rayon: 'Extérieur', prix: auPlus([[1.83, 469.99], [2.23, 474.99], [2.53, 499.99], [2.73, 479.99], [3.03, 514.99]]), source: 'https://www.camping-car-plus.com/camping-stores/stores-et-auvents/stores-de-toit-fiamma/store-fiamma-f35-pro-titanium-royal-grey-7688.html' },
  { motif: new RegExp(`^Galerie de toit ${N} × `), rayon: 'Extérieur', prix: auPlus([[230, 635], [298, 1695]]), note: 'change beaucoup selon le véhicule', source: 'https://www.dometic.com/fr-fr/produit/fca-van-l2-h2-136-wb-high-roof-van-rack-kit-bp' },
  { motif: /^Barres de toit/, rayon: 'Extérieur', prix: 166, note: 'relevé pour un Kangoo', source: 'https://accessauto4x4.com/en/roof-bars/38911-roof-bars-renault-kangoo-2008-2020-transversal-aluminum-2-bars-100kgs.html' },
  { motif: new RegExp(`^Panneau solaire souple ${N} W$`), rayon: 'Électricité', prix: auPlus([[105, 179.99], [210, 246]]), source: `${MCC}panneau-solaire-souple-100w-vechline.html` },
  { motif: /^Mastic d’étanchéité$/, rayon: 'Extérieur', prix: 10.5, source: `${H2R}colle-mastic-pour-camping-car/5725-6076-sika-sikaflex-221.html` },
  { motif: /^Colle pour vitrage$/, rayon: 'Extérieur', prix: 16.89, source: `${MCC}sikaflex-555-colle-vitrage.html` },
  { motif: /^Colle de carrosserie$/, rayon: 'Extérieur', prix: 14.9, source: `${H2R}colle-mastic-pour-camping-car/5763-sika-sikaflex-252.html` },

  // Couchage : mousse à la découpe, 8 € par m² et par cm d'épaisseur.
  { motif: new RegExp(`^(?:Matelas|Coussin|Dossier).*? ${N} × ${N} × ${N} mm$`), rayon: 'Couchage', note: 'mousse seule, sans housse', prix: (a, b, e) => Math.round(((a * b) / 1e6) * (e / 10) * 8 * 100) / 100, source: 'https://polpal-mousse.fr/products/mousse-polyether-sg35-sur-mesure' },
]

export function article(nom: string, equipement: boolean): Article {
  for (const r of REGLES) {
    const m = r.motif.exec(nom)
    if (!m) continue
    const n = m.slice(1).map((x) => Number(x?.replace(',', '.')))
    return { rayon: r.rayon, prix: typeof r.prix === 'function' ? r.prix(...n) : r.prix, lot: r.lot ?? 1, metre: r.metre, surface: r.surface, note: r.note }
  }
  return { rayon: equipement ? 'Autres équipements' : 'Quincaillerie', prix: null, lot: 1 }
}
