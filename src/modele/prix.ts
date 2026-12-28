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
  bouleau12: { prix: 144.72, source: 'https://www.smbois.com/p/contreplaque-bouleau-12mm', note: 'taxe non précisée par le vendeur' },
  okoume15: { prix: 109.91, source: 'https://www.perigordbois.fr/okoume/889-contreplaque-okoume-standard-2500x1220x15-mm-232.html' },
  mdf16: { prix: 49.9, source: 'https://www.leroymerlin.fr/produits/panneau-mdf-naturel-ep-18-mm-x-l-250-x-l-122-cm-69130586.html', note: 'relevé en 18 mm' },
  melamine16: { prix: 94.53, source: 'https://www.leadermat.com/bois-panneaux-mob-bardages/panneaux-dagencement/panneaux-melamines/panneau-melamine-egger-280-x-4' },
  melaminechene16: { prix: 151, source: 'https://www.nature-bois-concept.com/boutique/panneau/decoratif/melamine-decor/', note: 'relevé en 19 mm' },
  hpl13: { prix: 499, source: 'https://structur-al.com/produit/stratifie-compact-blanc-10mm/', note: 'relevé en 10 mm, au m²' },
  tasseau27: { prix: 6.19, source: 'https://www.leroymerlin.fr/produits/tasseau-sapin-petits-noeuds-rabote-27-x-27-mm-l-2-4-m-61536020.html' },
  tasseau45: { prix: 13.9, source: TASSEAUX, note: 'relevé en 44 × 44 mm' },
  latte18: { prix: 10.9, source: TASSEAUX, note: 'relevé en 21 × 70 mm' },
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

export const RAYONS = ['Quincaillerie', 'Électricité', 'Cuisine', 'Eau', 'Chauffage et sécurité', 'Couchage', 'Autres équipements'] as const
export type Rayon = (typeof RAYONS)[number]

export interface Article {
  rayon: Rayon
  /** Prix d'un lot ; null si aucun prix n'a été relevé. */
  prix: number | null
  /** Nombre d'unités vendues ensemble. */
  lot: number
  /** L'unité comptée est le mètre. */
  metre?: boolean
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
  note?: string
}

/** Prix du plus petit modèle vendu qui convient ; au-delà du plus grand, pas de prix. */
const palier = (t: [number, number][]) => (n: number) => t.find(([v]) => v >= n)?.[1] ?? null

const H2R = 'https://www.h2r-equipements.com/'
const COULISSES = 'https://www.leroymerlin.fr/produits/quincaillerie/quincaillerie-du-meuble/compas-verin-coulisseau-coulisse/coulisse-pour-tiroir/coulisse-a-bille-sortie-totale-p.html'
const CHARNIERES = 'https://www.leroymerlin.fr/produits/quincaillerie/quincaillerie-du-meuble/charniere-fiche-et-paumelle/charniere-de-porte-charniere-de-meuble/charniere-a-visser-p.html?p=4'
const FUSIBLES = `${H2R}337-fusible-et-disjoncteur-dc-12v-camping-car-et-van`
const N = '(\\d+(?:,\\d+)?)'

/** La première règle qui correspond au nom de l'article l'emporte. */
const REGLES: Regle[] = [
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

  // Électricité
  { motif: new RegExp(`^Batterie lithium ${N} Ah$`), rayon: 'Électricité', prix: (ah) => Math.round(ah * 6.991), source: `${H2R}329-batterie-pour-camping-car-van-et-fourgon-amenage` },
  { motif: /^Batterie auxiliaire$/, rayon: 'Électricité', prix: 699.1, note: 'lithium 100 Ah', source: `${H2R}329-batterie-pour-camping-car-van-et-fourgon-amenage` },
  { motif: /^Coupe-batterie$/, rayon: 'Électricité', prix: 20.4, source: `${H2R}1164-coupe-circuit-fourgon-amenage-camping-car` },
  { motif: /^Tableau 12 V à 6 interrupteurs$/, rayon: 'Électricité', prix: 29.1, source: `${H2R}336-tableau-electrique-de-camping-car` },
  { motif: /^Boîte à fusibles 6 départs$/, rayon: 'Électricité', prix: 12.65, source: FUSIBLES },
  { motif: /^Fusible lame/, rayon: 'Électricité', prix: 0.3, source: FUSIBLES },
  { motif: /^Fusible MIDI/, rayon: 'Électricité', prix: 9.9, source: FUSIBLES },
  { motif: /^Fusible MEGA/, rayon: 'Électricité', prix: 19.9, source: FUSIBLES },
  { motif: new RegExp(`^Câble souple 12 V ${N} mm²$`), rayon: 'Électricité', metre: true, note: 'moitié rouge, moitié noir', prix: palier([[1.5, 0.9], [2.5, 2.05], [4, 2.45], [6, 2.95], [10, 3.85], [16, 5.95], [25, 8.2], [35, 12.3], [50, 19.7]]), source: `${H2R}1254-cable-electrique-camping-car-et-fourgon` },
  { motif: /^Chargeur en roulant DC-DC 30 A$/, rayon: 'Électricité', prix: 186.3, source: `${H2R}19923-victron-orion-tr-smart-12-12-30a.html` },
  { motif: new RegExp(`^Panneau solaire ${N} W$`), rayon: 'Électricité', prix: palier([[100, 82.1], [120, 92.85], [160, 113.25], [170, 140.3], [190, 141.85], [220, 144], [250, 161], [300, 194]]), source: `${H2R}325-panneau-solaire-rigide-de-camping-car-van-et-fourgon` },
  { motif: /^Kit de cornières pour panneau solaire$/, rayon: 'Électricité', prix: 29, note: 'colle en plus', source: `${H2R}1281-accessoire-panneau-solaire-camping-car-et-fourgon` },
  { motif: /^Passe-toit étanche$/, rayon: 'Électricité', prix: 12.5, source: `${H2R}1281-accessoire-panneau-solaire-camping-car-et-fourgon` },
  { motif: /^Régulateur solaire MPPT 75\/15$/, rayon: 'Électricité', prix: 59, source: `${H2R}1068-regulateur-de-charge-camping-car-et-fourgon` },
  { motif: /^Régulateur solaire MPPT 100\/20$/, rayon: 'Électricité', prix: 84.5, source: `${H2R}1068-regulateur-de-charge-camping-car-et-fourgon` },
  { motif: /^Régulateur solaire MPPT 100\/30$/, rayon: 'Électricité', prix: 130, source: `${H2R}1068-regulateur-de-charge-camping-car-et-fourgon` },
  { motif: /^Chargeur secteur 230 V 15 A$/, rayon: 'Électricité', prix: 112.5, source: `${H2R}327-chargeur-de-batterie-230-v-camping-car-et-van` },
  { motif: /^Kit prise extérieure 230 V/, rayon: 'Électricité', prix: 167.79, source: 'https://www.mon-camping-car.com/kit-de-connexion-230v-16a-p17-carbest.html' },
  { motif: new RegExp(`^Convertisseur pur sinus ${N} W$`), rayon: 'Électricité', prix: palier([[200, 84], [300, 89.9], [1000, 189]]), source: `${H2R}328-convertisseur-dc-ac-camping-car-et-van` },
  { motif: /^Spot LED 12 V$/, rayon: 'Électricité', prix: 9.9, source: `${H2R}1475-spot-et-plafonnier-camping-car-et-van` },
  { motif: /^Prise USB-A et USB-C 12 V$/, rayon: 'Électricité', prix: 16.75, source: `${H2R}797-prise-et-fiche-dc-allume-cigare-12v-usb` },

  // Cuisine
  { motif: /^Réfrigérateur/, rayon: 'Cuisine', prix: 519, note: 'modèle de 50 litres', source: 'https://www.camping-car-plus.com/chaud-froid-gaz/refrigerateurs-clim/refrigerateurs-a-compression/refrigerateur-encastrable-a-compresseur-carbest-lr-50l-11110.html' },
  { motif: /^Glacière$/, rayon: 'Cuisine', prix: 298.9, note: 'à compression, 35 litres', source: `${H2R}363-glaciere-electrique-camping-car` },
  { motif: /^Réchaud 1 feu/, rayon: 'Cuisine', prix: 48.05, source: `${H2R}424-rechaud-plein-air-camping-car` },
  { motif: /^Réchaud( 2 feux.*)?$/, rayon: 'Cuisine', prix: 75.9, source: `${H2R}424-rechaud-plein-air-camping-car` },
  { motif: /^Plaque de cuisson gaz 2 feux$/, rayon: 'Cuisine', prix: 249, source: `${H2R}366-plaque-de-cuisson-gaz-camping-car-van` },
  { motif: /^Bouteille de gaz butane 907/, rayon: 'Cuisine', prix: 33.55, note: 'première bouteille en plus', source: 'https://selectra.info/energie/propane/fournisseurs/campingaz/bouteilles/r907' },
  { motif: /^Détendeur butane 28 mbar$/, rayon: 'Cuisine', prix: 23.35, source: `${H2R}1953-detendeur-gaz-camping-car-van` },
  { motif: /^Tuyau de gaz/, rayon: 'Cuisine', prix: null, source: '' },
  { motif: /^Évier/, rayon: 'Cuisine', prix: 74, source: `${H2R}375-lavabo-evier-pour-camping-car-fourgon` },

  // Eau
  { motif: /^Robinet.* et pompe/, rayon: 'Eau', prix: 110.1, note: 'pompe comprise', source: `${H2R}1553-robinet-bec-camping-car-et-van` },
  { motif: /^Pompe à eau 12 V$/, rayon: 'Eau', prix: 72, source: `${H2R}2839-shurflo-2095-7-lmin-12v.html` },
  { motif: /^Réservoir d’eau( |x|$)|^Réservoir d’eaux usées$/, rayon: 'Eau', prix: 69.9, note: 'modèle de 45 litres', source: `${H2R}1530-reservoir-eau-propre-camping-car-et-van` },
  { motif: /^Jerrican 10 L/, rayon: 'Eau', prix: 12.3, source: `${H2R}1151-jerrican-et-bidon-d-eau-camping-car-et-fourgon` },
  { motif: /^Douchette/, rayon: 'Eau', prix: 55.05, source: 'https://www.mon-camping-car.com/categorie-prise-de-douche-exterieur-1.html' },
  { motif: /^Chauffe-eau 12 V 10 litres$/, rayon: 'Eau', prix: 199, source: `${H2R}1566-chauffe-eau-electriques-camping-car-et-van` },
  { motif: /^Tuyau d’eau/, rayon: 'Eau', metre: true, prix: 2, source: `${H2R}1145-flexible-tuyau-d-eau-camping-car-et-fourgon` },
  { motif: /^Seau/, rayon: 'Eau', prix: null, source: '' },

  // Chauffage et sécurité
  { motif: /^Chauffage$/, rayon: 'Chauffage et sécurité', prix: 509, note: 'au gazole, 2 kW', source: `${H2R}360-chauffage-a-air-pulse-diesel-camping-car-van` },
  { motif: /^Détecteur de monoxyde/, rayon: 'Chauffage et sécurité', prix: 31, source: `${H2R}759-controle-securite-gaz-pour-camping-car` },

  // Couchage : mousse à la découpe, 8 € par m² et par cm d'épaisseur.
  { motif: new RegExp(`^(?:Matelas|Coussin|Dossier).*? ${N} × ${N} × ${N} mm$`), rayon: 'Couchage', note: 'mousse seule, sans housse', prix: (a, b, e) => Math.round(((a * b) / 1e6) * (e / 10) * 8 * 100) / 100, source: 'https://polpal-mousse.fr/products/mousse-polyether-sg35-sur-mesure' },
]

export function article(nom: string, equipement: boolean): Article {
  for (const r of REGLES) {
    const m = r.motif.exec(nom)
    if (!m) continue
    const n = m.slice(1).map((x) => Number(x?.replace(',', '.')))
    return { rayon: r.rayon, prix: typeof r.prix === 'function' ? r.prix(...n) : r.prix, lot: r.lot ?? 1, metre: r.metre, note: r.note }
  }
  return { rayon: equipement ? 'Autres équipements' : 'Quincaillerie', prix: null, lot: 1 }
}
