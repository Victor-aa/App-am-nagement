// Schéma électrique : à quoi se branche chaque appareil placé dans le van, avec quel câble et quel fusible.
// Les courants, sections et calibres sont ceux de la liste de courses (equipements.ts) : les deux disent toujours la même chose.
import { listeDebit } from './debit'
import { bilanElectrique, CONVERTISSEUR_MAX } from './electricite'
import { calibreFusible, chuteCable, courantDe, nomCable, nomFusible, sectionCable, SECTION_PANNEAU } from './equipements'
import { construireMeuble, modele, varianteQuiSuffit } from './meublesPrets'
import type { Instance, Projet, V3 } from './types'

/** Un câble : le numéro écrit sur le schéma et ce qu'il faut savoir pour le poser. */
export interface Fil {
  numero: number
  de: string
  vers: string
  genre: '12V' | 'solaire' | '230V' | 'masse'
  amperes: number | null
  /** Longueur aller, en mètres ; null quand l'application ne la connaît pas. */
  metres: number | null
  /** La longueur n'a pas été choisie dans les options : elle est supposée. */
  suppose?: boolean
  section: number | null
  /** Calibres, du départ vers l'arrivée. */
  fusibles: number[]
  /** Tension perdue, en % de 12 V. */
  chute: number | null
  /** Le câble prévu ne va pas jusque-là : longueur qu'il faudrait au moins. */
  minimum?: number
}
export interface Bloc {
  nom: string
  /** Ce qui est branché dessus sans câble à poser. */
  branche?: string
  /** Modèle de la bibliothèque à ajouter : l'élément est indispensable mais n'est pas dans le van. */
  absent?: string
  /** Vers ce qui l'alimente, ou vers ce qu'il recharge. */
  fil: Fil | null
  enfants: Bloc[]
}
export interface Manque { modele: string; params?: Record<string, number>; nom: string; raison: string }
export interface Cablage {
  batteries: Bloc[]
  /** Chargeurs en roulant. */
  route: Bloc[]
  /** Régulateurs, et leurs panneaux. */
  solaires: Bloc[]
  bornes: Bloc[]
  tableaux: Bloc[]
  /** Gros appareils branchés sur la barre, sans passer par le tableau. */
  directs: Bloc[]
  convertisseurs: Bloc[]
  /** Dans l'ordre de leur numéro. */
  fils: Fil[]
  manque: Manque[]
  /** Articles nécessaires que la liste de courses ne compte pas. */
  aPrevoir: { nom: string; quantite: number | null; note?: string }[]
  /** `cle` : ce que seul le câblage voit ; le reste vient de l'autonomie électrique. */
  alertes: { grave: boolean; texte: string; cle?: string }[]
  /** Ce qui n'est pas dessiné, et pourquoi. */
  horsSchema: string[]
}

const DEPARTS = 6
/** Longueur supposée quand rien ne la donne. */
const METRES = 3
/** Au-delà, un appareil ajouté à la main n'est pas supposé marcher en 12 V. */
const WATTS_12V = 120
/** Au-delà, un appareil 12 V ajouté à la main va sur la barre : le tableau n'est câblé que pour 30 A. */
const WATTS_TABLEAU = 240
/** Compartiment moteur : du capot au début du chargement, en mm, estimé. */
const CABINE = 1500

/** Un appareil placé dans le van. */
interface Pose { nom: string; ou: V3 | null; metres: number | null; params: Record<string, number>; absent?: string; branche?: string; amperes?: number }

const milieu = (i: Instance): V3 => [i.pos[0], i.pos[1] + i.meuble.taille[1] / 2, i.pos[2]]
/** Chemin le long des parois, en mètres. */
const chemin = (a: V3 | null, b: V3 | null) => (a && b ? a.reduce((s, x, k) => s + Math.abs(x - b[k]), 0) / 1000 : null)
const demi = (m: number) => Math.ceil(m * 2 - 1e-6) / 2
const fr = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 })

export function cablage(p: Projet): Cablage | null {
  const poses: Pose[] = p.instances.flatMap((i) => {
    const params = i.meuble.params ?? {}, ou = milieu(i), propre = i.meuble.pieces.filter((x) => !x.compris).length === 1
    const objets = i.meuble.pieces.filter((x) => x.genre === 'equipement' && !x.compris)
    return [
      ...objets.map((x): Pose => ({ nom: x.nom, ou, metres: propre ? params.cable || null : null, params })),
      // La pompe d'un évier est vendue avec son robinet : elle n'est qu'un article du meuble.
      ...i.meuble.quincaillerie.filter((q) => /^robinet.* et pompe/i.test(q.nom)).map((): Pose => ({ nom: `Pompe, ${i.meuble.nom}`, ou, metres: null, params: {}, amperes: courantDe('Pompe à eau')!.amperes })),
    ]
  })
  const prendre = (r: RegExp) => poses.filter((x) => r.test(x.nom))
  const manque: Manque[] = [], horsSchema: string[] = [], fils: Fil[] = [], alertes: Cablage['alertes'] = []
  const ajouter = (id: string, raison: string, params?: Record<string, number>): Pose => {
    const m = modele(id)!, meuble = construireMeuble(m, p.materiaux, { params })
    manque.push({ modele: id, params, nom: m.nom, raison })
    return { nom: meuble.pieces[0].nom, ou: null, metres: meuble.params?.cable || null, params: meuble.params ?? {}, absent: id }
  }

  const batteries = prendre(/^batterie/i), route = prendre(/^chargeur en roulant/i), panneaux = prendre(/^panneau solaire/i), regulateurs = prendre(/^régulateur solaire/i)
  const bornes = prendre(/^chargeur secteur/i), tableaux = prendre(/^tableau 12 ?V/i), convertisseurs = prendre(/^convertisseur/i), prises230 = prendre(/^prise 230 ?V/i)
  const allume = prendre(/^prise allume-cigare/i), glacieres = prendre(/^glacière/i), directs = prendre(/^(chauffage|chauffe-eau)/i), spots = prendre(/^spot led/i)
  const consommateurs = [...prendre(/^(réfrigérateur|frigo)/i), ...prendre(/^pompe/i), ...prendre(/^prise usb/i)]
  for (const g of glacieres) {
    if (g.params.branchement !== 1) { consommateurs.push(g); continue }
    const libre = allume.find((x) => !x.branche)
    if (libre) libre.branche = g.nom
    else allume.push({ ...ajouter('eqallumecigare', 'La glacière se branche dessus. Tu peux aussi choisir « Câble direct » dans ses options.'), branche: g.nom })
  }
  consommateurs.push(...allume)
  const secteur = (p.electricite?.autres ?? []).filter((a) => a.secteur && a.watts > 0), wattsSecteur = Math.max(0, ...secteur.map((a) => a.watts))
  for (const l of bilanElectrique(p).lignes) if (l.aPlacer) horsSchema.push(`${l.nom} : compté dans l’autonomie, mais pas encore placé dans le van.`)
  for (const a of p.electricite?.autres ?? []) {
    if (a.secteur) { if (a.watts > 0) horsSchema.push(`${a.nom}, ${a.watts} W : se branche sur une prise 230 V.`) }
    else if (a.secteur === false && a.watts > WATTS_TABLEAU) directs.push({ nom: a.nom, ou: null, metres: null, params: {}, amperes: a.watts / 12 })
    else if (a.secteur === undefined && a.watts > WATTS_12V) horsSchema.push(`${a.nom}, ${a.watts} W : ajouté à la main dans l’autonomie, trop puissant pour être supposé en 12 V.`)
    else if (a.watts > 0) consommateurs.push({ nom: a.nom, ou: null, metres: null, params: {}, amperes: a.watts / 12 })
  }

  const departs = consommateurs.length + (spots.length ? 1 : 0)
  if (!(batteries.length + route.length + panneaux.length + regulateurs.length + bornes.length + tableaux.length + convertisseurs.length + prises230.length + directs.length + departs + secteur.length)) return null

  if (!batteries.length) batteries.push(ajouter('eqbatterie', 'Tout se branche sur elle.'))
  const voulus = Math.ceil(departs / DEPARTS), avait = tableaux.length
  while (tableaux.length < voulus) tableaux.push(ajouter('eqtableau', avait ? `Il y a ${departs} départs pour ${avait * DEPARTS} places.` : 'Il protège chaque appareil avec son propre fusible.'))
  if (panneaux.length && !regulateurs.length) {
    const m = modele('eqmppt')!, puissance = panneaux.reduce((s, x) => s + Number(/(\d+) ?W/i.exec(x.nom)?.[1] ?? 0), 0)
    regulateurs.push(ajouter('eqmppt', 'Un panneau ne se branche jamais directement sur la batterie.', { puissance: varianteQuiSuffit(m, { puissance })!.params.puissance }))
  }
  if ((prises230.length || (secteur.length && wattsSecteur <= CONVERTISSEUR_MAX)) && !convertisseurs.length)
    convertisseurs.push(ajouter('eqconvertisseur', 'Il fabrique le 230 V des prises.', wattsSecteur ? { puissance: varianteQuiSuffit(modele('eqconvertisseur')!, { puissance: wattsSecteur })!.params.puissance } : undefined))

  /** Longueur prévue, et celle qu'il faudrait au moins si elle est trop courte pour la place de l'appareil. */
  const longueur = (prevue: number | null, distance: number | null) => prevue === null ? { metres: distance === null ? METRES : Math.max(1, demi(distance)), suppose: true }
    : { metres: prevue, ...(distance !== null && distance > prevue + 0.25 && { minimum: demi(distance) }) }
  const poser = (f: Omit<Fil, 'numero' | 'chute'>): Fil => {
    const chute = f.genre === '12V' && f.amperes && f.metres && f.section ? (chuteCable(f.amperes, f.metres, f.section) / 12) * 100 : null
    fils.push({ ...f, numero: fils.length + 1, chute })
    return fils[fils.length - 1]
  }
  const fil12 = (x: Pose, de: string, vers: string, vois: V3 | null, o: { amperes?: number; fusibles?: number; distance?: number | null } = {}): Fil => {
    const c = courantDe(x.nom), amperes = o.amperes ?? x.amperes ?? c?.amperes ?? 5
    const l = longueur(x.metres, o.distance === undefined ? chemin(x.ou, vois) : o.distance)
    const fusible = x.amperes === undefined && o.amperes === undefined && c ? c.fusible : calibreFusible(amperes)
    return poser({ de, vers, genre: '12V', amperes, ...l, section: sectionCable(amperes, l.metres), fusibles: Array<number>(o.fusibles ?? 1).fill(fusible) })
  }
  const bloc = (x: Pose, fil: Fil | null, enfants: Bloc[] = []): Bloc => ({ nom: x.nom, ...(x.absent && { absent: x.absent }), ...(x.branche && { branche: x.branche }), fil, enfants })
  const barre = batteries[0].ou, BARRE = 'Barre +'

  // Les barres sont supposées à côté de la première batterie.
  const rBatteries = batteries.map((x) => bloc(x, fil12(x, x.nom, BARRE, barre)))
  const rRoute = route.map((x) => {
    // Du compartiment moteur au chargeur, puis à la barre.
    const avant = x.ou ? (Math.max(0, p.vehicule.chargement.longueur / 2 - x.ou[2]) + CABINE) / 1000 : null
    return bloc(x, fil12(x, 'Batterie du véhicule', `${x.nom}, puis barre +`, barre, { fusibles: 2, distance: avant === null ? null : avant + (chemin(x.ou, barre) ?? 0) }))
  })
  const rSolaires = regulateurs.map((x, k) => {
    const fil = fil12(x, x.nom, BARRE, barre)
    return bloc(x, fil, panneaux.filter((_, n) => n % regulateurs.length === k).map((q) => bloc(q, poser({
      de: q.nom, vers: x.nom, genre: 'solaire', amperes: null, ...longueur(x.params.solaire || null, chemin(q.ou, x.ou)), section: SECTION_PANNEAU, fusibles: [],
    }))))
  })
  const rBornes = bornes.map((x) => bloc(x, fil12(x, x.nom, BARRE, barre)))
  const groupes: { x: Pose; tous: Pose[] }[] = consommateurs.map((x) => ({ x, tous: [x] }))
  if (spots.length) groupes.unshift({ x: { ...spots[0], nom: spots.length > 1 ? `Spots LED 12 V × ${spots.length}` : spots[0].nom, amperes: spots.length > 1 ? spots.length * 0.5 : undefined }, tous: spots })
  const lesSpots: { fil: Fil; tous: Pose[] } = { fil: null!, tous: spots }
  const rTableaux = tableaux.map((t, k) => {
    const nom = tableaux.length > 1 ? `Tableau 12 V n° ${k + 1}` : 'Tableau 12 V', fil = fil12(t, BARRE, nom, barre)
    return bloc(t, fil, groupes.slice(k * DEPARTS, (k + 1) * DEPARTS).map(({ x, tous }) => {
      const f = fil12(x, nom, x.nom, t.ou)
      if (tous === spots && spots.length > 1) {
        // Chaque spot a son propre câble depuis le départ commun : le plus long décide.
        const l = spots.map((s) => longueur(s.metres, chemin(s.ou, t.ou)) as Pick<Fil, 'minimum' | 'suppose'> & { metres: number }), min = Math.max(0, ...l.map((s) => s.minimum ?? 0))
        f.metres = Math.max(...l.map((s) => s.metres)); f.suppose = l.some((s) => s.suppose); f.section = sectionCable(0.5, f.metres); f.chute = (chuteCable(0.5, f.metres, f.section) / 12) * 100
        if (min) f.minimum = min; else delete f.minimum
        lesSpots.fil = f
      }
      return bloc(x, f)
    }))
  })
  const rDirects = directs.map((x) => bloc(x, fil12(x, BARRE, x.nom, barre)))
  const rConvertisseurs = convertisseurs.map((x, k) => bloc(x, fil12(x, BARRE, x.nom, barre), prises230.filter((_, n) => n % convertisseurs.length === k).map((q) => bloc(q, poser({
    de: x.nom, vers: q.nom, genre: '230V', amperes: null, ...longueur(q.metres, chemin(q.ou, x.ou)), section: 1.5, fusibles: [],
  })))))
  const grosse = Math.max(...rBatteries.map((b) => b.fil!.section!))
  poser({ de: 'Barre −', vers: 'Carrosserie du van', genre: 'masse', amperes: null, metres: null, section: grosse, fusibles: [] })

  // Ce que le schéma demande et que la liste de courses ne compte pas encore.
  const besoins = new Map<string, number>(), achats = new Map(listeDebit(p.instances).achats.map((a) => [a.nom, a.quantite]))
  const compter = (nom: string, n: number) => besoins.set(nom, (besoins.get(nom) ?? 0) + n)
  const visiter = (b: Bloc, x: 'tableau' | 'barre' | 'spots') => {
    if (b.absent || !b.fil) return
    const { genre, metres, section, fusibles } = b.fil
    if (genre === '230V') compter('Câble souple 230 V 3 × 1,5 mm²', Math.ceil(metres!))
    else if (b.fil === lesSpots.fil) for (const s of spots) { const m = longueur(s.metres, null).metres; compter(nomCable(sectionCable(0.5, m)), Math.ceil(2 * m)) }
    else if (genre === '12V') compter(nomCable(section!), Math.ceil(2 * metres!))
    for (const f of fusibles) compter(nomFusible(f), 1)
    if (x === 'barre') lames += fusibles.filter((f) => f <= 25).length
  }
  let lames = 0
  for (const b of [...rBatteries, ...rRoute, ...rSolaires, ...rBornes, ...rTableaux, ...rDirects, ...rConvertisseurs]) visiter(b, 'barre')
  for (const b of rTableaux) for (const e of b.enfants) visiter(e, 'tableau')
  for (const b of rConvertisseurs) for (const e of b.enfants) visiter(e, 'barre')
  for (const r of rSolaires) if (!r.absent && r.enfants.length) compter(nomCable(SECTION_PANNEAU), Math.max(...r.enfants.map((e) => Math.ceil(2 * e.fil!.metres!))))
  const aPrevoir: Cablage['aPrevoir'] = [...besoins].flatMap(([nom, n]) => { const reste = n - (achats.get(nom) ?? 0); return reste > 0 ? [{ nom, quantite: reste }] : [] })
  aPrevoir.sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true }))
  aPrevoir.push({ nom: 'Barres de raccordement avec capot', quantite: 2, note: 'une pour le +, une pour le −' })
  if (lames) aPrevoir.push({ nom: lames > 1 ? 'Porte-fusibles étanches pour fusibles lames' : 'Porte-fusible étanche pour fusible lame', quantite: lames, note: 'pour les fusibles hors du tableau' })
  const enY = rSolaires.reduce((s, r) => s + Math.max(0, r.enfants.length - 1), 0)
  if (enY) aPrevoir.push({ nom: `Paire${enY > 1 ? 's' : ''} de raccords en Y pour panneaux solaires`, quantite: enY, note: 'panneaux identiques, branchés en parallèle' })
  aPrevoir.push({ nom: `Câble de masse ${fr(grosse)} mm² avec cosses`, quantite: 1, note: 'de la barre − à un point de masse de la carrosserie' })
  aPrevoir.push({ nom: 'Cosses, gaine annelée et passe-fils', quantite: null, note: 'un câble ne frotte jamais contre une tôle nue' })

  const dire = (cle: string, grave: boolean, texte: string) => alertes.push({ cle, grave, texte })
  for (const a of bilanElectrique(p).alertes) if (a.branchement) alertes.push({ grave: a.grave, texte: a.texte })
  for (const [k, t] of rTableaux.entries()) {
    const a = t.enfants.reduce((s, e) => s + e.fil!.amperes!, 0), nom = rTableaux.length > 1 ? `le tableau n° ${k + 1}` : 'le tableau'
    if (a > t.fil!.amperes!) dire(`tableau|${k}`, true, `Tout allumé en même temps, il passerait environ ${Math.ceil(a)} A dans ${nom}, dont le câble est compté pour ${t.fil!.amperes} A : à faire recalculer, ou branche un gros appareil sur la barre.`)
  }
  const courts = fils.filter((f) => f.minimum)
  if (courts.length) dire('court', false, `Câble${courts.length > 1 ? 's' : ''} sans doute trop court${courts.length > 1 ? 's' : ''} pour la place des appareils : ${courts.map((f) => `n° ${f.numero} (${fr(f.metres!)} m prévus, au moins ${fr(f.minimum!)} m)`).join(', ')}. Change « Longueur du câble » dans les options de l’appareil : la section et la liste de courses suivent.`)
  // Au-delà de la plus grosse section, la perte dépasse les 2,5 % voulus.
  for (const f of fils) if (f.chute !== null && f.chute > 2.55) dire(`perte|${f.de}|${f.vers}`, true, `Le câble n° ${f.numero} perd ${fr(f.chute)} % de la tension, même en ${fr(f.section!)} mm² : rapproche l’appareil de la batterie.`)
  const capacites = new Set(batteries.map((b) => b.nom))
  if (capacites.size > 1) dire('batteries', true, 'Des batteries différentes ne se branchent pas ensemble : prends le même modèle, du même âge.')

  return { batteries: rBatteries, route: rRoute, solaires: rSolaires, bornes: rBornes, tableaux: rTableaux, directs: rDirects, convertisseurs: rConvertisseurs, fils, manque, aPrevoir, alertes, horsSchema }
}

/** Ordre de montage : la batterie est toujours la dernière, sauf avant le panneau solaire. */
export function etapesBranchement(c: Cablage): string[] {
  const a = (r: RegExp) => [...c.directs, ...c.route].some((b) => r.test(b.nom)), n = (l: Bloc[]) => l.map((b) => `n° ${b.fil!.numero}`).join(' et ')
  return [
    `Tout est coupé : fusibles retirés, coupe-batterie ouvert${c.solaires.length ? ', panneau solaire débranché ou couvert' : ''}${c.bornes.length ? ', aucune prise de camping reliée' : ''}.`,
    'Fixe les appareils, puis passe les câbles sous gaine. Protège chaque trou dans la tôle par un passe-fil.',
    'Raccorde tous les câbles noirs : chaque appareil à la barre −, puis la barre − à la carrosserie, sur une tôle nue et propre.',
    'Raccorde les câbles rouges en partant des appareils et en revenant vers la barre +, porte-fusibles vides.',
    ...(c.route.length ? [`Pour le chargeur en roulant, débranche d’abord la batterie du véhicule. Pose un fusible à chaque bout du câble ${n(c.route)}, au plus près de chaque batterie. Sa notice dit comment il sait que le moteur tourne : sur un véhicule récent, un fil en plus peut être nécessaire.`] : []),
    'Contrôle au multimètre : aucun contact entre + et −, et chaque câble au bon endroit.',
    `Raccorde ${c.batteries.length > 1 ? 'les batteries' : 'la batterie'} en dernier : le +, puis le −. Pose le fusible principal, puis ferme le coupe-batterie.`,
    ...(c.solaires.length ? ['Pose le fusible du régulateur solaire, attends qu’il s’allume, et seulement après branche le panneau. Pour démonter, fais l’inverse : le panneau d’abord.'] : []),
    'Pose les autres fusibles un par un, et essaie chaque appareil avant de passer au suivant.',
    ...(a(/^chauffage/i) ? ['Ne coupe jamais le courant du chauffage avant la fin de son refroidissement : éteins-le, attends l’arrêt du ventilateur, puis seulement ouvre le coupe-batterie.'] : []),
  ]
}
