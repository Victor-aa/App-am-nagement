// Autonomie électrique : ce que les appareils consomment par jour, ce que tient la batterie, ce que rapportent le soleil et la route.
import { amperesBatterie } from './equipements'
import type { Projet, ReglagesElectricite } from './types'

/** Soleil reçu à plat, kWh par m² et par jour, de janvier à décembre : moyennes 2001 à 2025, NASA POWER, relevées en décembre 2026
 *  (https://power.larc.nasa.gov, paramètre ALLSKY_SFC_SW_DWN). « Centre » est la moyenne de Nantes et de Lyon. */
export const REGIONS = {
  nord: { nom: 'Nord de la France (Lille)', soleil: [0.85, 1.55, 2.79, 4.4, 5.1, 5.54, 5.35, 4.49, 3.43, 2.01, 1.01, 0.68] },
  centre: { nom: 'Centre de la France (Nantes, Lyon)', soleil: [1.21, 2.08, 3.33, 4.67, 5.44, 6.18, 6.11, 5.25, 4.08, 2.45, 1.43, 1.03] },
  sud: { nom: 'Sud de la France (Marseille)', soleil: [1.81, 2.78, 4.11, 5.37, 6.43, 7.4, 7.41, 6.38, 4.83, 3.12, 2, 1.57] },
  espagne: { nom: 'Espagne (Madrid)', soleil: [2.12, 3.05, 4.25, 5.45, 6.55, 7.47, 7.78, 6.76, 5.18, 3.49, 2.32, 1.92] },
} as const
export type Region = keyof typeof REGIONS
export const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

type Saison = 'froid' | 'doux' | 'chaud'
const saisonDe = (mois: number): Saison => (mois <= 3 || mois >= 11 ? 'froid' : mois >= 6 && mois <= 8 ? 'chaud' : 'doux')

/** Tension d'une batterie lithium LiFePO4. */
const VOLTS = 12.8
const RENDEMENT_CONVERTISSEUR = 0.85
/** Plus gros convertisseur de la bibliothèque. */
export const CONVERTISSEUR_MAX = 1000
const AMPERES_ROUTE = 30, AMPERES_BORNE = 15
/** Puissance de panneaux admise par chaque régulateur, en 12 V. */
const REGULATEURS: Record<string, number> = { '75/15': 220, '100/20': 290, '100/30': 440 }
/** Watts d'un panneau rigide par m² de toit : 170 W pour 515 × 1665 mm. */
const WATTS_PAR_M2 = 198

interface Usage {
  cle: string
  /** Modèle de la bibliothèque, pour le placer dans le van. */
  modele?: string
  nom: string
  motif: RegExp
  watts: number
  /** Heures de marche réelle par jour. */
  heures: number | Record<Saison, number>
  /** Le nombre d'articles ne change pas la consommation. */
  unique?: boolean
  /** Passe par le convertisseur, qui en perd une partie. */
  secteur?: boolean
  note?: string
  /** Part de la durée selon le modèle, lue dans son nom. */
  part?: (nom: string) => number
}

/** Valeurs de départ, estimées. Glacière : 0,77 Ah par heure à 32 °C (Dometic CFX5 35). Chauffage : 10 à 30 W (fiches Autoterm Air 2D et
 *  Webasto Air Top 2000). Chauffe-eau : 10 litres de 15 à 50 °C demandent environ 400 Wh. */
const USAGES: Usage[] = [
  { cle: 'frigo', modele: 'eqfrigo', nom: 'Réfrigérateur', motif: /^(réfrigérateur|frigo)/i, watts: 45, heures: 8, note: 'Il s’arrête quand il est froid : compte plus par forte chaleur.' },
  { cle: 'glaciere', modele: 'eqglaciere', nom: 'Glacière', motif: /^glacière/i, watts: 45, heures: 5, note: 'Elle s’arrête quand elle est froide.' },
  { cle: 'chauffage', modele: 'eqchauffage', nom: 'Chauffage', motif: /^chauffage/i, watts: 20, heures: { froid: 10, doux: 4, chaud: 0 }, note: 'Le ventilateur seul : la chaleur vient du gazole. Un réglage par saison.' },
  { cle: 'chauffeeau', modele: 'eqchauffeeau', nom: 'Chauffe-eau', motif: /^chauffe-eau/i, watts: 200, heures: 2, note: '2 h : environ un ballon de 10 litres chauffé.', part: (nom) => Number(/(\d+) litres/.exec(nom)?.[1] ?? 10) / 10 },
  { cle: 'spot', modele: 'eqspot', nom: 'Spot LED', motif: /^spot led/i, watts: 3, heures: { froid: 5, doux: 4, chaud: 3 }, note: 'Un réglage par saison.' },
  { cle: 'usb', modele: 'equsb', nom: 'Prise USB', motif: /^prise usb/i, watts: 10, heures: 3, note: 'Environ deux téléphones par jour.' },
  { cle: 'pompe', modele: 'eqpompe', nom: 'Pompe à eau', motif: /^(pompe à eau|robinet.* et pompe)/i, watts: 60, heures: 0.1, unique: true, note: '0,1 h : six minutes d’eau.' },
  { cle: 'secteur', nom: 'Appareils branchés en 230 V', motif: /^convertisseur/i, watts: 60, heures: 2, unique: true, secteur: true, note: 'Un ordinateur portable, par exemple.' },
]

interface Appareil { type: string; nom: string; watts: number; heures: number; secteur?: boolean; note?: string }

/** Appareils courants qui ne sont pas dans la bibliothèque du van. Puissances et durées de départ estimées, sauf : cafetière 12 V de 170 W
 *  (vendue par camping-car-plus.com, pearl.fr), bouilloire 12 V de 100 à 200 W et machine à capsules de 1200 à 1500 W (mon-camping-car.com),
 *  cafetière filtre de 800 W et bouilloire de 2000 W (selectra.info), Starlink Mini de 25 à 40 W (sa fiche), ventilateur de toit de 24 W
 *  au plus (MaxxFan, 2 A). Relevé en décembre 2026. Chauffer un litre d'eau de 15 à 100 °C demande environ 100 Wh. */
export const APPAREILS: { groupe: string; usages?: string[]; appareils: Appareil[] }[] = [
  { groupe: 'Cuisine', usages: ['frigo', 'glaciere'], appareils: [
    { type: 'cafetiere12', nom: 'Cafetière 12 V', watts: 170, heures: 0.5, note: 'Une demi-heure : une cafetière de 4 à 6 tasses.' },
    { type: 'capsules', nom: 'Machine à café à capsules', watts: 1300, heures: 0.1, secteur: true },
    { type: 'cafetiere230', nom: 'Cafetière filtre 230 V', watts: 800, heures: 0.2, secteur: true },
    { type: 'bouilloire12', nom: 'Bouilloire 12 V', watts: 150, heures: 0.7, note: '0,7 h : environ un litre.' },
    { type: 'bouilloire230', nom: 'Bouilloire 230 V', watts: 2000, heures: 0.1, secteur: true, note: '0,1 h : environ deux litres.' },
    { type: 'induction', nom: 'Plaque à induction', watts: 2000, heures: 0.5, secteur: true, note: 'Un feu, à pleine puissance.' },
    { type: 'microondes', nom: 'Micro-ondes', watts: 1200, heures: 0.1, secteur: true, note: 'Il tire plus que la puissance de cuisson affichée.' },
    { type: 'grillepain', nom: 'Grille-pain', watts: 800, heures: 0.1, secteur: true },
    { type: 'multicuiseur', nom: 'Multicuiseur ou friteuse à air', watts: 1000, heures: 0.5, secteur: true },
    { type: 'mixeur', nom: 'Mixeur', watts: 400, heures: 0.1, secteur: true },
  ] },
  { groupe: 'Eau, chauffage et confort', usages: ['pompe', 'chauffeeau', 'chauffage', 'spot'], appareils: [
    { type: 'ventilateur', nom: 'Ventilateur 12 V', watts: 15, heures: 6 },
    { type: 'ventilateurtoit', nom: 'Ventilateur de toit', watts: 24, heures: 5, note: 'À la vitesse maximale : beaucoup moins à faible vitesse.' },
    { type: 'couverture', nom: 'Couverture chauffante 12 V', watts: 50, heures: 4 },
    { type: 'climatiseur', nom: 'Climatiseur', watts: 1000, heures: 4, secteur: true, note: 'Plutôt pour une borne de camping.' },
    { type: 'sechecheveux', nom: 'Sèche-cheveux', watts: 1800, heures: 0.1, secteur: true },
    { type: 'aspirateur', nom: 'Aspirateur à main 12 V', watts: 100, heures: 0.1 },
  ] },
  { groupe: 'Écrans et recharge', usages: ['usb'], appareils: [
    { type: 'ordinateur', nom: 'Ordinateur portable', watts: 60, heures: 2, secteur: true },
    { type: 'television', nom: 'Télévision 12 V', watts: 25, heures: 2 },
    { type: 'starlink', nom: 'Internet par satellite Starlink Mini', watts: 35, heures: 4 },
    { type: 'routeur', nom: 'Routeur 4G ou 5G', watts: 10, heures: 6 },
    { type: 'drone', nom: 'Chargeur de drone ou d’appareil photo', watts: 40, heures: 1, secteur: true },
    { type: 'velo', nom: 'Chargeur de vélo électrique', watts: 120, heures: 4, secteur: true, note: '4 h : environ une batterie de 500 Wh.' },
  ] },
]
export const usageDe = (cle: string) => USAGES.find((u) => u.cle === cle)!
export const appareilDe = (type?: string) => APPAREILS.flatMap((g) => g.appareils).find((a) => a.type === type)

export interface LigneConso {
  cle: string
  nom: string
  nombre: number
  /** Pour un seul appareil. */
  watts: number
  heures: number
  wh: number
  estime: boolean
  note?: string
  /** Ajouté à la main, sans équipement placé dans le van. */
  libre?: boolean
  /** Équipement de la bibliothèque compté ici sans être placé dans le van : son modèle. */
  aPlacer?: string
  /** Passe par le convertisseur 230 V ; absent quand on ne le sait pas. */
  secteur?: boolean
}
export interface AlerteElectrique { grave: boolean; texte: string; /** Touche au branchement : elle est reprise à côté du schéma électrique. */ branchement?: boolean }

export interface BilanElectrique {
  lignes: LigneConso[]
  /** Wh par jour. */
  conso: number
  batterie: { nombre: number; ah: number; utiles: number }
  panneaux: number
  /** Wh par jour, pour le mois choisi. */
  soleil: number
  route: number
  /** Jours ; Infinity quand rien ne vide la batterie. */
  sansRecharge: number
  avecRecharge: number
  /** Production et consommation de chaque mois. */
  annee: { soleil: number; conso: number }[]
  /** Panneaux qu'il faut au total ce mois-ci, et leur surface en m². */
  conseilPanneaux: number
  surface: number
  surfaceToit: number
  /** Ah qu'il faut pour tenir le nombre de jours voulu sans recharge. */
  conseilBatterie: number
  /** Heures pour remplir la batterie vide ; null sans chargeur. */
  rechargeRoute: number | null
  rechargeBorne: number | null
  alertes: AlerteElectrique[]
}

export const reglagesElectricite = (p: Projet) => ({ mois: 7, region: 'centre' as Region, rendement: 70, utile: 80, route: 0, jours: 2, appareils: {}, autres: [], prevus: [], ...p.electricite }) satisfies ReglagesElectricite

/** Nom sous lequel est gardé le réglage d'un appareil : un par saison quand l'usage en dépend. */
export function cleReglage(cle: string, mois: number) {
  const u = USAGES.find((x) => x.cle === cle)
  return u && typeof u.heures === 'object' ? `${cle}.${saisonDe(mois)}` : cle
}

function articles(p: Projet) {
  const l = new Map<string, number>()
  const ajouter = (nom: string, n: number) => l.set(nom, (l.get(nom) ?? 0) + n)
  for (const { meuble } of p.instances) {
    for (const x of meuble.pieces) if (x.genre === 'equipement' && !x.compris) ajouter(x.nom, 1)
    for (const q of meuble.quincaillerie) ajouter(q.nom, q.quantite)
  }
  return [...l]
}

function consommation(p: Projet, liste: [string, number][], mois: number): LigneConso[] {
  const r = reglagesElectricite(p), prevus: string[] = r.prevus, autres: NonNullable<ReglagesElectricite['autres']> = r.autres
  const lignes = USAGES.flatMap((u): LigneConso[] => {
    const trouves = liste.reduce((s, [nom, n]) => s + (u.motif.test(nom) ? n : 0), 0)
    if (!trouves && !prevus.includes(u.cle)) return []
    const s = (r.appareils as NonNullable<ReglagesElectricite['appareils']>)[cleReglage(u.cle, mois)] ?? {}, nombre = u.unique ? 1 : trouves || 1
    // Les appareils 230 V nommés un par un remplacent l'estimation générale, sauf si elle a été réglée.
    if (u.secteur && s.watts === undefined && s.heures === undefined && autres.some((a) => a.secteur)) return []
    const part = u.part && trouves ? liste.reduce((x, [nom, n]) => x + (u.motif.test(nom) ? n * u.part!(nom) : 0), 0) / trouves : 1
    const watts = s.watts ?? u.watts, heures = s.heures ?? Math.round((typeof u.heures === 'object' ? u.heures[saisonDe(mois)] : u.heures) * part * 10) / 10
    return [{ cle: u.cle, nom: u.nom, nombre, watts, heures, wh: (nombre * watts * heures) / (u.secteur ? RENDEMENT_CONVERTISSEUR : 1), estime: s.watts === undefined || s.heures === undefined, note: u.note, ...(u.secteur && { secteur: true }), ...(!trouves && { aPlacer: u.modele }) }]
  })
  return [...lignes, ...autres.map((a): LigneConso => {
    const x = appareilDe(a.type)
    return { cle: a.id, nom: a.nom, nombre: 1, watts: a.watts, heures: a.heures, wh: (a.watts * a.heures) / (a.secteur ? RENDEMENT_CONVERTISSEUR : 1), estime: x?.watts === a.watts && x.heures === a.heures, libre: true, secteur: a.secteur, note: x?.note }
  })]
}

const total = (l: LigneConso[]) => l.reduce((s, x) => s + x.wh, 0)
const dizaine = (n: number) => Math.ceil(Math.round(n * 100) / 1000) * 10
const jours = (utiles: number, perte: number) => (perte > 0 ? utiles / perte : Infinity)

export function bilanElectrique(p: Projet): BilanElectrique {
  const r = reglagesElectricite(p), liste = articles(p)
  const somme = (motif: RegExp, valeur: (m: RegExpExecArray) => number) => liste.reduce((s, [nom, n]) => { const m = motif.exec(nom); return s + (m ? n * valeur(m) : 0) }, 0)
  const nombre = (motif: RegExp) => somme(motif, () => 1)
  const lignes = consommation(p, liste, r.mois), conso = total(lignes)

  const BATTERIE = /^batterie(?:.*?(\d+) ?Ah)?/i
  const ah = somme(BATTERIE, (m) => Number(m[1] ?? 100))
  const batterie = { nombre: nombre(BATTERIE), ah, utiles: (ah * VOLTS * r.utile) / 100 }
  const panneaux = somme(/^panneau solaire.*?(\d+) ?W\b/i, (m) => Number(m[1]))
  /** Heures de plein soleil utilisables par jour : 1 kWh/m² fait donner à un panneau sa puissance pendant une heure. */
  const heures = REGIONS[r.region].soleil.map((s) => (s * r.rendement) / 100)
  const chargeurs = nombre(/^chargeur en roulant/i), borne = somme(/^chargeur secteur(?:.*?(\d+) A$)?/i, (m) => Number(m[1] ?? AMPERES_BORNE))
  const wattsRoute = chargeurs * AMPERES_ROUTE * VOLTS, wattsBorne = borne * VOLTS
  const soleil = panneaux * heures[r.mois - 1], route = wattsRoute * r.route

  const conseilPanneaux = dizaine(Math.max(0, conso - route) / heures[r.mois - 1])
  const conseilBatterie = dizaine((conso * r.jours) / VOLTS / (r.utile / 100))

  const alertes: AlerteElectrique[] = []
  const alerter = (grave: boolean, texte: string, branchement = false) => alertes.push({ grave, texte, ...(branchement && { branchement }) })
  if (conso > 0 && !ah) alerter(false, 'Aucune batterie n’est placée dans le van : ajoutes-en une pour alimenter tes appareils.')
  if (ah && jours(batterie.utiles, conso - soleil - route) < 1) alerter(true, 'La batterie se vide en moins d’une journée.')
  const admis = somme(/^régulateur solaire.*?(\d+\/\d+)/i, (m) => REGULATEURS[m[1]] ?? 0), regulateurs = nombre(/^régulateur solaire/i)
  if (panneaux && !regulateurs) alerter(true, 'Il manque un régulateur solaire : un panneau ne se branche jamais directement sur la batterie.')
  else if (admis && panneaux > admis) alerter(true, `Le régulateur solaire admet ${admis} W, pour ${panneaux} W de panneaux. Choisis un modèle plus puissant dans ses options.`, true)
  if (panneaux && !ah) alerter(false, 'Le panneau solaire n’a pas de batterie à charger.')
  const convertisseur = Math.max(0, ...liste.map(([nom]) => Number(/^convertisseur.*?(\d+) ?W\b/i.exec(nom)?.[1] ?? 0)))
  if (nombre(/^prise 230 ?V/i) && !convertisseur) alerter(true, 'Une prise 230 V ne marche qu’avec un convertisseur 230 V branché sur la batterie : ajoutes-en un.')
  if (nombre(/^prise allume-cigare/i) < p.instances.filter((i) => i.meuble.modele === 'eqglaciere' && i.meuble.params?.branchement === 1).length)
    alerter(false, 'La glacière se branche sur une prise allume-cigare 12 V : ajoutes-en une, ou choisis « Câble direct » dans ses options.')
  const secteurs = lignes.filter((l) => l.secteur && l.watts > 0).sort((a, b) => b.watts - a.watts), gros = secteurs[0]
  const besoin = gros && (gros.libre ? `« ${gros.nom} » demande ${gros.watts} W en 230 V` : `Tes appareils en 230 V demandent ${gros.watts} W`)
  if (gros && gros.watts > CONVERTISSEUR_MAX) alerter(true, `${besoin} : aucun convertisseur de la bibliothèque ne suffit (${CONVERTISSEUR_MAX} W au plus). À garder pour une borne de camping ; sinon, prends du 12 V ou du gaz.`, true)
  else if (gros && !convertisseur) alerter(true, `${besoin} : ajoute un convertisseur 230 V au moins aussi puissant.`)
  else if (gros && gros.watts > convertisseur) alerter(true, `${besoin} : le convertisseur s’arrête à ${convertisseur} W.`, true)
  else if (secteurs.reduce((s, l) => s + l.watts, 0) > convertisseur) alerter(false, `Tes appareils en 230 V dépassent ensemble les ${convertisseur} W du convertisseur : ne les allume pas tous en même temps.`)
  const amperes = (lignes.reduce((s, l) => s + (l.secteur ? 0 : l.nombre * l.watts), 0) + Math.max(convertisseur, gros?.watts ?? 0) / RENDEMENT_CONVERTISSEUR) / 12
  const admisBatterie = somme(BATTERIE, (m) => amperesBatterie(Number(m[1] ?? 100)))
  if (ah && amperes > admisBatterie) alerter(true, `Tout allumé en même temps, il passerait environ ${Math.round(amperes)} A. Le câble et le fusible de batterie de la liste de courses sont comptés pour ${admisBatterie} A : à faire recalculer.`, true)

  return {
    lignes, conso, batterie, panneaux, soleil, route, alertes, conseilPanneaux, conseilBatterie,
    sansRecharge: jours(batterie.utiles, conso), avecRecharge: jours(batterie.utiles, conso - soleil - route),
    annee: heures.map((h, k) => ({ soleil: panneaux * h, conso: total(consommation(p, liste, k + 1)) })),
    surface: conseilPanneaux / WATTS_PAR_M2,
    // Un quart de la largeur est perdu sur les bords arrondis.
    surfaceToit: (p.vehicule.chargement.longueur * p.vehicule.dimensions.largeur * 0.75) / 1e6,
    rechargeRoute: ah && wattsRoute ? batterie.utiles / wattsRoute : null, rechargeBorne: ah && wattsBorne ? batterie.utiles / wattsBorne : null,
  }
}

/** « mars à octobre », « juin, août » : les mois où le panneau couvre toute la consommation. */
export function moisCouverts(b: BilanElectrique): string {
  const ok = b.annee.map((m) => m.soleil > 0 && m.soleil >= m.conso)
  if (ok.every(Boolean)) return 'toute l’année'
  const suites: string[] = []
  for (let k = 0; k < 12; k++) {
    if (!ok[k] || ok[(k + 11) % 12]) continue
    let n = 0
    while (ok[(k + n + 1) % 12]) n++
    suites.push(n ? `${n > 1 ? (/^[ao]/.test(MOIS[k]) ? 'd’' : 'de ') : ''}${MOIS[k]}${n > 1 ? ' à ' : ' et '}${MOIS[(k + n) % 12]}` : MOIS[k])
  }
  return suites.join(', ')
}
