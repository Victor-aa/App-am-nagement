// Autonomie en eau et en gaz : ce qui part chaque jour, et combien de jours tiennent les réserves placées dans le van.
import { reglagesPoids, reservoir } from './poids'
import type { Projet, ReglagesEauGaz } from './types'

/** Valeurs de départ, à ajuster par l'utilisateur. Repères relevés en décembre 2026 :
 *  - environ 10 litres par jour et par personne sans douche, 10 à 15 de plus avec (https://syskb.com/eau-van-reservoir-pompe-filtration/) ;
 *  - boire au moins 1,5 à 2 litres par jour (Anses). Le partage entre les usages et le nombre de douches sont estimés. */
const USAGES: { cle: string; nom: string; litres: number; usee: boolean; note?: string }[] = [
  { cle: 'boire', nom: 'Boisson et cuisine', litres: 3, usee: false, note: 'Davantage s’il fait chaud.' },
  { cle: 'vaisselle', nom: 'Vaisselle', litres: 4, usee: true },
  { cle: 'toilette', nom: 'Toilette et mains', litres: 3, usee: true },
  { cle: 'douche', nom: 'Douche', litres: 10, usee: true, note: 'Décoche si tu te douches dehors.' },
]
const DOUCHES = 3

/** Grammes par heure pour un feu à fond : 107 pour une plaque encastrée (Thetford Topline SHB922), 146 à 160 pour un réchaud portable
 *  de 2 à 2,2 kW (Campingaz Combo et Camp'Bistro). La durée de cuisson est estimée. */
const PLAQUE = 107, RECHAUD = 150
const minutesCuisson = (personnes: number) => 20 + 10 * personnes

export interface LigneEau {
  cle: string
  nom: string
  /** Par personne et par jour, par douche, ou pour tout le van si la ligne est ajoutée à la main. */
  litres: number
  /** Cette eau finit dans le réservoir d'eaux usées. */
  usee: boolean
  parJour: number
  /** D'où vient `parJour`, en clair ; absent pour une ligne ajoutée à la main. */
  calcul?: string
  note?: string
  libre?: boolean
}
export interface LigneGaz { cle: string; nom: string; grammes: number; heures: number; parJour: number; libre?: boolean }

/** Litres pour l'eau, grammes pour le gaz. `jours` vaut Infinity quand rien ne vide la réserve. */
export interface Reserve { nombre: number; quantite: number; parJour: number; jours: number; conseil: number }
export type NomReserve = 'propre' | 'usee' | 'gaz'

export interface AlerteEauGaz { cle: string; grave: boolean; texte: string }

export interface BilanEauGaz {
  personnes: number
  /** Rien dans le van ne concerne l'eau ni le gaz. */
  vide: boolean
  eau: LigneEau[]
  gaz: LigneGaz[]
  reserves: Record<NomReserve, Reserve>
  /** Première réserve à demander un arrêt ; null si aucune n'est placée ou ne se vide. */
  premiere: NomReserve | null
  /** Au moins un appareil demande une bouteille, et non une cartouche. */
  plaque: boolean
  alertes: AlerteEauGaz[]
}

export function reglagesEauGaz(p: Projet) {
  const douchette = p.instances.some((i) => i.meuble.pieces.some((x) => /^douchette/i.test(x.nom)))
  return { jours: 3, douches: douchette ? DOUCHES : 0, usages: {}, eauAutres: [], cuisson: {}, gazAutres: [], ...p.eauGaz } satisfies ReglagesEauGaz
}

export const textePersonnes = (n: number) => `${n} personne${n > 1 ? 's' : ''}`

/** « 2 personnes × 1 douche par jour × 5 L » : les nombres que l'utilisateur a saisis, dans l'ordre du calcul. */
function calcul(personnes: number, parFois: number, douches?: number) {
  const debut = textePersonnes(personnes), fin = `${parFois.toLocaleString('fr-FR')} L`
  if (douches === undefined) return `${debut} × ${fin}`
  const parJour = douches % 7 === 0 && douches > 0, n = parJour ? douches / 7 : douches, compte = `${n.toLocaleString('fr-FR')} douche${n >= 2 ? 's' : ''}`
  return parJour ? `${debut} × ${compte} par jour × ${fin}` : `${debut} × ${compte} par semaine × ${fin}${douches ? ', divisé par 7 jours' : ''}`
}

/** Arrondi vers le bas : on n'annonce jamais plus que ce que la réserve tient. */
export function texteJours(n: number) {
  if (n === Infinity) return 'ne se vide pas'
  if (n > 90) return 'plus de 3 mois'
  if (n < 1) return n < 1 / 24 ? 'moins d’une heure' : `${Math.floor(n * 24 + 1e-6)} h`
  const x = n < 10 ? Math.floor(n * 10 + 1e-6) / 10 : Math.floor(n + 1e-6)
  return `${x.toLocaleString('fr-FR')} jour${x >= 2 ? 's' : ''}`
}

/** Grammes de gaz contenus dans une bouteille ou une cartouche, lus dans son nom. */
export function grammesGaz(nom: string) {
  const m = /^(?:bouteille|cartouche) de gaz.*?(\d+(?:[.,]\d+)?) (kg|g)\b/i.exec(nom)
  return m ? Math.round(Number(m[1].replace(',', '.')) * (m[2].toLowerCase() === 'kg' ? 1000 : 1)) : 0
}

export function bilanEauGaz(p: Projet): BilanEauGaz {
  const r = reglagesEauGaz(p), personnes = reglagesPoids(p).passagers + 1
  const pieces = p.instances.flatMap((i) => i.meuble.pieces.filter((x) => x.genre === 'equipement' && !x.compris))
  const nombre = (m: RegExp) => pieces.filter((x) => m.test(x.nom)).length
  const usages: Record<string, { litres?: number; usee?: boolean }> = r.usages, cuisson: { grammes?: number; minutes?: number } = r.cuisson

  const eau: LigneEau[] = [
    ...USAGES.map((u): LigneEau => {
      const litres = usages[u.cle]?.litres ?? u.litres
      return { ...u, litres, usee: usages[u.cle]?.usee ?? u.usee, parJour: litres * personnes * (u.cle === 'douche' ? r.douches / 7 : 1), calcul: calcul(personnes, litres, u.cle === 'douche' ? r.douches : undefined) }
    }),
    ...r.eauAutres.map((a): LigneEau => ({ cle: a.id, nom: a.nom, litres: a.litres, usee: a.usee, parJour: a.litres, libre: true })),
  ]
  const plaques = nombre(/^plaque de cuisson gaz/i), rechauds = nombre(/^réchaud/i)
  const gaz: LigneGaz[] = r.gazAutres.map((a) => ({ cle: a.id, nom: a.nom, grammes: a.grammes, heures: a.heures, parJour: a.grammes * a.heures, libre: true }))
  if (plaques + rechauds) {
    const grammes = cuisson.grammes ?? (plaques ? PLAQUE : RECHAUD), heures = (cuisson.minutes ?? minutesCuisson(personnes)) / 60
    gaz.unshift({ cle: 'cuisson', nom: 'Cuisson', grammes, heures, parJour: grammes * heures })
  }

  // L'eau d'un chauffe-eau n'en sort que poussée par celle du réservoir : elle ne compte pas comme réserve.
  const cuves = pieces.flatMap((x) => (/^chauffe-eau/i.test(x.nom) ? [] : reservoir(x) ?? []))
  const contenus = pieces.map((x) => grammesGaz(x.nom)).filter(Boolean)
  const somme = (l: number[]) => l.reduce((s, n) => s + n, 0)
  const reserve = (quantites: number[], parJour: number, pas: number): Reserve => {
    const quantite = somme(quantites)
    return { nombre: quantites.length, quantite, parJour, jours: parJour > 0 ? quantite / parJour : Infinity, conseil: Math.ceil((parJour * r.jours) / pas - 1e-6) * pas }
  }
  const reserves = {
    propre: reserve(cuves.filter((c) => !c.usee).map((c) => c.litres), somme(eau.map((l) => l.parJour)), 1),
    usee: reserve(cuves.filter((c) => c.usee).map((c) => c.litres), somme(eau.map((l) => (l.usee ? l.parJour : 0))), 1),
    gaz: reserve(contenus, somme(gaz.map((l) => l.parJour)), 10),
  }
  const { propre, usee } = reserves
  const premiere = (['propre', 'usee', 'gaz'] as const).filter((k) => reserves[k].nombre && reserves[k].jours < Infinity)
    .reduce<NomReserve | null>((a, k) => (a && reserves[a].jours <= reserves[k].jours ? a : k), null)

  const evier = p.instances.some((i) => i.meuble.quincaillerie.some((q) => /^évier/i.test(q.nom))), robinet = evier || nombre(/^douchette/i) > 0
  const alertes: AlerteEauGaz[] = []
  const alerter = (cle: string, grave: boolean, texte: string) => alertes.push({ cle, grave, texte })
  if (robinet && !propre.nombre) alerter('propre|absente', false, 'Aucune réserve d’eau propre n’est placée dans le van.')
  if (propre.nombre && propre.jours < 1) alerter('propre|courte', false, `Ton eau propre ne tient pas une journée : ${litres(propre.quantite)} pour ${litres(propre.parJour)} par jour.`)
  if (robinet && !usee.nombre && usee.parJour > 0) alerter('usee|absente', false, 'Rien n’est prévu pour récupérer les eaux usées.')
  if (usee.nombre && propre.nombre && usee.jours < propre.jours * 0.98)
    alerter('usee|avant', false, `Les eaux usées débordent avant la fin de l’eau propre : ${texteJours(usee.jours)} contre ${texteJours(propre.jours)}. Pense à les vider en route.`)
  if (plaques + rechauds && !contenus.length) alerter('gaz|absent', false, 'Aucune bouteille ni cartouche de gaz n’est placée pour la cuisson.')
  if (contenus.length && plaques && !nombre(/^bouteille de gaz/i)) alerter('gaz|plaque', true, 'Une plaque de cuisson encastrée se branche sur une bouteille de gaz, pas sur une cartouche.')
  if (contenus.length && nombre(/^réchaud.*à cartouche/i) && !nombre(/^cartouche de gaz longue/i)) alerter('gaz|cartouche', true, 'Ton réchaud à cartouche demande une cartouche longue, à encliqueter.')

  return { personnes, vide: !robinet && !cuves.length && !contenus.length && !gaz.length && !p.eauGaz, eau, gaz, reserves, premiere, plaque: plaques > 0, alertes }
}

const litres = (n: number) => `${(Math.round(n * 10) / 10).toLocaleString('fr-FR')} L`
