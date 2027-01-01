// Vérification du projet : une seule liste, qui réunit les contrôles de placement, de passage, de gaz, d'eau, d'électricité et de poids.
import { instancesReelles, paroiEstimee } from './adaptation'
import { bilanAir } from './aeration'
import { cablage } from './cablage'
import { auMoment, couchages, pointsPieces } from './comparaison'
import { controler, largeurA } from './controles'
import { bilanEauGaz } from './eauGaz'
import { bilanElectrique } from './electricite'
import { dehors, verifierDehors } from './exterieur'
import { toutMesure } from './mesures'
import { controlerOuvertures, faceDe, montees, mouvements } from './ouvertures'
import { circulation, nomsPortes, ouvertureLibre, portesDe, signePorte, type Circulation } from './passages'
import { bilanPoids, reservoir } from './poids'
import { verifierSolidite } from './solidite'
import type { Instance, Meuble, Ouverture, Projet, Vehicule } from './types'

export type Theme = 'place' | 'passage' | 'solidite' | 'gaz' | 'eau' | 'electricite' | 'poids' | 'exterieur'
export const NOMS_THEMES: Record<Theme, string> = {
  place: 'Place des meubles', passage: 'Portes et passages', solidite: 'Solidité', gaz: 'Gaz, air et chauffage', eau: 'Eau', electricite: 'Électricité', poids: 'Poids et équilibre', exterieur: 'Extérieur',
}
/** grave : à corriger avant de construire. attention : à regarder. conseil : bon à savoir, pas forcément un défaut. */
export type Niveau = 'grave' | 'attention' | 'conseil'

export interface Constat {
  /** Reste la même d'un calcul à l'autre : aucune cote dedans. */
  cle: string
  theme: Theme
  niveau: Niveau
  texte: string
  /** Quoi faire. */
  aide?: string
  /** Meuble concerné, choisi au clic. */
  instance?: string
  /** Ce qui est estimé, ou d'où vient le repère. */
  estime?: string
  /** Modèles de la bibliothèque qui règlent le problème. */
  ajouter?: string[]
}

/** Repères repris d'une liste de contrôle pour l'homologation, qui résume les normes NF EN 721 (aération) et NF EN 1646-1 (issues). */
export const SOURCE_REPERES = 'https://www.h2r-equipements.com/img/cms/CHECKLIST%20-%20normes%20AFNOR%20VASP%20H2R%20Equipements.pdf'
const PASSAGE = 450, ISSUE = 500
/** En dessous, on ne se glisse plus : repère choisi ici. */
const INFRANCHISSABLE = 300
/** Entre le haut d'un feu et ce qui le surplombe : notice Thetford Topline SHB900 (2025). */
const SUR_FEU = 500

const cm = (mm: number) => `${Math.round(mm / 10)} cm`
const sansNombre = (t: string) => t.replace(/[\d\s\u202f,.]+/g, ' ').trim()
const liste = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} et ${l.at(-1)}`)
const nomDe = (l: Instance[], id: string) => `« ${l.find((i) => i.id === id)?.meuble.nom} »`

/* Place */

/** Direction dans laquelle s'ouvre une porte ou un tiroir, dans le repère du meuble. */
const sens = (m: Meuble, o: Ouverture) => ({ avant: [0, 1], arriere: [0, -1], droite: [1, 0], gauche: [-1, 0] })[faceDe(m, o)]

interface Butee { i: Instance; o: Ouverture; mur: string }
/** Portes et tiroirs qui s'ouvrent vers une paroi pleine : le contrôle des ouvertures laisse passer tout ce qui sort du véhicule. */
function butees(instances: Instance[], v: Vehicule): Butee[] {
  const portes = portesDe(v), c = v.chargement, JEU = 10
  if (!portes) return []
  const obstacle = (x: number, y: number, z: number): string | null => {
    if (z > c.longueur / 2 + JEU) return v.banquette?.relevee ? 'la banquette relevée' : 'la cloison de la cabine'
    const { laterale: l, arriere: a } = portes
    if (z < -c.longueur / 2 - JEU) return a && Math.abs(x) <= a.largeur / 2 + JEU && y <= a.hauteur + JEU ? null : a?.hayon ? 'l’encadrement du hayon' : 'l’encadrement des portes arrière'
    if (Math.abs(x) <= largeurA(v, y) / 2 + JEU) return null
    return l && Math.sign(x) === signePorte(l) && Math.abs(z - l.z) <= l.largeur / 2 + JEU && y <= l.hauteur + JEU ? null : 'la paroi'
  }
  // Ce qui est rangé dans un tiroir s'ouvre une fois ce tiroir sorti.
  const sortis = montees(instances.map((x) => ({ ...x, ouvert: Object.fromEntries(instances.filter((y) => y.dans?.meuble === x.id).map((y) => [y.dans!.ouverture, 1])) })))
  return sortis.flatMap((i): Butee[] => {
    if (dehors(i.meuble)) return []
    const ferme = new Set(pointsPieces({ ...i, ouvert: {} }).filter((x) => x.points.some((p) => obstacle(p.x, p.y, p.z))).map((x) => x.piece.id))
    return (i.meuble.ouvertures ?? []).filter((o) => o.genre !== 'lit' && o.genre !== 'table').flatMap((o): Butee[] => {
      const mobiles = new Set(o.etapes.flatMap((e) => e.pieces))
      for (const t of [0.25, 0.5, 0.75, 1]) for (const { piece, points } of pointsPieces({ ...i, ouvert: { [o.id]: t } })) {
        // Une pièce qui dépasse déjà, fermée, est signalée par le contrôle de placement.
        if (!mobiles.has(piece.id) || ferme.has(piece.id)) continue
        const mur = points.map((p) => obstacle(p.x, p.y, p.z)).find(Boolean)
        if (mur) return [{ i, o, mur }]
      }
      return []
    })
  })
}

function place(p: Projet): Constat[] {
  const l = instancesReelles(p), v = p.vehicule
  const constat = (niveau: Niveau, aide?: string) => (a: { instance: string; texte: string }): Constat =>
    ({ cle: `place|${a.instance}|${sansNombre(a.texte)}`, theme: 'place', niveau, instance: a.instance, texte: `${nomDe(l, a.instance)} ${a.texte}.`, aide })
  const murs = new Map<string, Butee[]>()
  for (const b of butees(l, v)) murs.set(`${b.i.id}|${b.mur}`, [...(murs.get(`${b.i.id}|${b.mur}`) ?? []), b])
  return [
    ...controler(l, v).map(constat('grave')),
    ...controlerOuvertures(l, v).map(constat('attention')),
    ...[...murs].map(([cle, [b, ...autres]]): Constat => ({
      cle: `butee|${cle}`, theme: 'place', niveau: 'attention', instance: b.i.id,
      texte: `« ${b.i.meuble.nom} » : ${liste([b, ...autres].map((x) => `« ${x.o.nom} »`))} ${autres.length ? 'butent' : 'bute'} contre ${b.mur} avant de s’ouvrir en entier.`,
      aide: 'Tourne le meuble ou éloigne-le de cet endroit.',
    })),
  ]
}

/* Portes et passages */

/** Le jour, une planche ou une table amovible s'enlève pour passer : elle ne ferme aucun chemin. */
const sansPlanches = (l: Instance[]) => l.filter((i) => !i.meuble.ouvertures?.some((o) => o.genre === 'table'))

function issues(p: Projet): Constat[] {
  const portes = portesDe(p.vehicule)
  // Banquette relevée, on n'entre pas dans le coffre : il n'y a pas d'issue à garder.
  if (!portes || !p.instances.length || p.vehicule.banquette?.relevee) return []
  const noms = (['laterale', 'arriere'] as const).filter((n) => portes[n])
  /** Portes par lesquelles une personne peut encore sortir, debout ou en se glissant. */
  const etat = (q: Projet, nuit = false) => {
    const l = nuit ? instancesReelles(q) : sansPlanches(instancesReelles(q))
    return noms.map((nom) => {
      const { libre, gene } = ouvertureLibre(l, q.vehicule, nom), porte = portes[nom]!
      // Une porte plus petite que le repère reste une sortie si rien ne l'encombre.
      const assez = !!libre && Math.min(libre.largeur, libre.hauteur) >= Math.min(ISSUE, porte.largeur - 20, porte.hauteur - 20)
      return { nom, sort: assez, gene, l }
    })
  }
  const estime = `Repère : une sortie d’au moins ${ISSUE / 10} × ${ISSUE / 10} cm dont le bas est à moins de 90 cm du plancher (NF EN 1646-1, d’après la liste de contrôle H2R).`
  const res: Constat[] = [], jour = etat(auMoment(p, 'jour'))
  const par = (e: (typeof jour)[number]) => (e.gene.length ? ` par ${liste(e.gene.map((id) => nomDe(e.l, id)))}` : '')
  if (jour.every((e) => !e.sort)) res.push({
    cle: 'issue|aucune', theme: 'passage', niveau: 'grave', texte: 'Aucune porte ne reste libre : on ne peut ni entrer dans l’espace aménagé ni en sortir.',
    aide: 'Dégage au moins une des portes. La cabine n’est pas comptée comme une sortie.', estime, instance: jour.flatMap((e) => e.gene)[0],
  })
  else {
    for (const e of jour) {
      if (!e.sort) res.push({
        cle: `issue|${e.nom}`, theme: 'passage', niveau: 'attention', instance: e.gene[0], texte: `${nomsPortes(p.vehicule)[e.nom].bouchee}${par(e)}.`,
        aide: 'Il ne reste qu’une sortie. Garde une issue de secours sur un autre côté que la porte d’entrée.', estime,
      })
      // Un lit au fond d'un van est courant : l'arrière ne sert alors pas à entrer.
      else if (e.nom === 'laterale' && e.gene.length && circulation(e.l, p.vehicule, ['laterale']).entree('laterale') < INFRANCHISSABLE) res.push({
        cle: 'entree|laterale', theme: 'passage', niveau: 'conseil', instance: e.gene[0], texte: `Par ${nomsPortes(p.vehicule).laterale.nom}, on n’entre plus à pied${par(e) && `, gêné${par(e)}`}.`,
        aide: 'Il reste de quoi se glisser. Décale ce qui gêne si tu veux entrer par là.',
      })
    }
    if (couchages(p).length) {
      const nuit = etat(auMoment(p, 'nuit'), true)
      if (nuit.every((e) => !e.sort)) res.push({
        cle: 'issue|nuit', theme: 'passage', niveau: 'grave', texte: 'La nuit, lit déplié, aucune porte ne reste libre : tu ne pourrais pas sortir vite en cas de feu.',
        aide: 'Garde une des portes dégagée quand le lit est déplié. La cabine n’est pas comptée comme une sortie.', estime, instance: nuit.flatMap((e) => e.gene)[0],
      })
    }
  }
  return res
}

/** Largeur du passage jusque devant une porte ou un tiroir ; 0 si l'on ne peut pas s'y tenir. */
function devant(i: Instance, o: Ouverture, c: Circulation): number {
  const mobiles = new Set(o.etapes.flatMap((e) => e.pieces)), [sx, sz] = sens(i.meuble, o), a = (i.rotY * Math.PI) / 180
  const dx = sx * Math.cos(a) + sz * Math.sin(a), dz = -sx * Math.sin(a) + sz * Math.cos(a)
  const pieces = pointsPieces({ ...i, ouvert: {} }), pts = pieces.filter((x) => mobiles.has(x.piece.id)).flatMap((x) => x.points)
  if (!pts.length) return Infinity
  const bout = (l: typeof pts) => Math.max(...l.map((p) => p.x * dx + p.z * dz))
  // Une façade un peu en retrait, sous un plateau ou des lattes : on se tient devant le meuble entier.
  const loin = Math.min(bout(pieces.flatMap((x) => x.points)), bout(pts) + 200), cotes = pts.map((p) => -p.x * dz + p.z * dx)
  let mieux = 0
  for (let t = Math.min(...cotes) + 10; t < Math.max(...cotes); t += 40) for (let d = 30; d <= 500; d += 20) {
    const x = dx * (loin + d) - dz * t, z = dz * (loin + d) + dx * t
    if (c.pris(x, z)) break
    mieux = Math.max(mieux, c.largeurJusqua(x, z))
  }
  return mieux
}

function acces(p: Projet): Constat[] {
  const jour = auMoment(p, 'jour'), l = sansPlanches(instancesReelles(jour))
  const aServir = l.filter((i) => !dehors(i.meuble) && i.meuble.ouvertures?.some((o) => o.genre === 'porte' || o.genre === 'tiroir'))
  if (!aServir.length) return []
  const murs = new Set(butees(l, p.vehicule).map((b) => `${b.i.id}|${b.o.id}`))
  const c = circulation(l, p.vehicule), res: Constat[] = [], etroits: { i: Instance; largeur: number }[] = [], fermes: { i: Instance; noms: string[] }[] = []
  for (const i of aServir) {
    // Un placard en hauteur s'atteint par-dessus ce qui est posé dessous.
    const servies = i.meuble.ouvertures!.filter((o) => (o.genre === 'porte' || o.genre === 'tiroir') && !murs.has(`${i.id}|${o.id}`) && basDe(i, o) < 800)
    const largeurs = servies.map((o) => ({ o, w: devant(i, o, c) }))
    const bloquees = largeurs.filter((x) => x.w < INFRANCHISSABLE)
    if (bloquees.length) fermes.push({ i, noms: bloquees.map((x) => `« ${x.o.nom} »`) })
    const serre = largeurs.filter((x) => x.w >= INFRANCHISSABLE && x.w < PASSAGE - 20)
    if (serre.length) etroits.push({ i, largeur: Math.min(...serre.map((x) => x.w)) })
  }
  if (fermes.length) res.push({
    cle: ['acces', ...fermes.map((x) => x.i.id).sort()].join('|'), theme: 'passage', niveau: 'attention', instance: fermes.length === 1 ? fermes[0].i.id : undefined,
    texte: `On n’accède pas à ${fermes.length === 1 ? `${liste(fermes[0].noms)} de « ${fermes[0].i.meuble.nom} »` : liste(fermes.map((x) => `« ${x.i.meuble.nom} »`))} : le passage pour y aller fait moins de ${cm(INFRANCHISSABLE)}.`,
    aide: 'Écarte ou tourne un des meubles, sauf si tu comptes t’en servir depuis le lit ou la banquette d’à côté.', estime: 'Repère choisi par l’application. Lits repliés, tables démontées, meubles fermés, en entrant par les portes du van.',
  })
  if (etroits.length) res.push({
    cle: 'passage|etroit', theme: 'passage', niveau: 'conseil', instance: etroits.length === 1 ? etroits[0].i.id : undefined,
    texte: `Passage étroit, environ ${cm(Math.min(...etroits.map((x) => x.largeur)))}, pour atteindre ${liste(etroits.map((x) => `« ${x.i.meuble.nom} »`))}.`,
    aide: `Vise au moins ${cm(PASSAGE)} de large pour circuler sans te tourner.`, estime: 'Repère de 45 cm : passage vers les sorties, d’après la liste de contrôle H2R.',
  })
  return res
}
function basDe(i: Instance, o: Ouverture) {
  const mobiles = new Set(o.etapes.flatMap((e) => e.pieces))
  return Math.min(...pointsPieces({ ...i, ouvert: {} }).filter((x) => mobiles.has(x.piece.id)).flatMap((x) => x.points.map((q) => q.y)))
}

/* Gaz, air et chauffage */

/** Surfaces d'aération haute (toit) et basse, en cm², selon la surface hors tout du véhicule. */
export function aerationRequise(v: Vehicule, gaz: boolean): { haute: number; basse: number } {
  const m2 = (v.dimensions.longueur * v.dimensions.largeur) / 1e6
  const [, haute, basse] = [[5, 100, gaz ? 15 : 10], [10, 100, 15], [15, 125, 20], [20, 150, 25], [Infinity, 200, 30]].find(([max]) => m2 < max || max === Infinity)!
  return { haute, basse }
}

/** Aérations placées : au toit, en haut d'une paroi (comptées pour moitié), et à moins de 10 cm du plancher. */
export function aerationPlacee(p: Projet): { haute: number; basse: number; malPlacees: Instance[] } {
  const r = { haute: 0, basse: 0, malPlacees: [] as Instance[] }
  for (const i of p.instances) for (const x of i.meuble.pieces) {
    const m = /^(?:lanterneau|aérateur|grille d’aération).*?(\d+) cm²/i.exec(x.nom)
    if (!m) continue
    const bas = i.pos[1] + x.pos[1], cm2 = Number(m[1])
    if (i.meuble.toit) r.haute += cm2
    else if (bas >= 1800) r.haute += cm2 / 2
    else if (bas <= 100) r.basse += cm2
    else r.malPlacees.push(i)
  }
  return r
}

export const FLAMME = /^(réchaud|plaque de cuisson)/i, RESERVE = /^(bouteille|cartouche) de gaz/i, CHAUFFAGE = /^chauffage/i

function gazEtAir(p: Projet): Constat[] {
  const res: Constat[] = [], l = instancesReelles(p), v = p.vehicule
  const trouver = (r: RegExp) => l.filter((i) => i.meuble.pieces.some((x) => x.genre === 'equipement' && r.test(x.nom)))
  const flammes = trouver(FLAMME), reserves = trouver(RESERVE), chauffages = trouver(CHAUFFAGE), gaz = flammes.length + reserves.length > 0
  const dort = couchages(p).length > 0
  if (gaz || dort) {
    const faut = aerationRequise(v, gaz), a = aerationPlacee(p)
    const estime = `Repère : ${faut.haute} cm² au toit et ${faut.basse} cm² près du plancher pour un van de cette taille (NF EN 721, d’après la liste de contrôle H2R). La norme fait foi.`
    const manque = (cote: 'haute' | 'basse') => {
      if (a[cote] >= faut[cote]) return
      const ou = cote === 'haute' ? 'en haut' : 'en bas', aucune = !a[cote]
      res.push({
        cle: `air|${cote}`, theme: 'gaz', niveau: !gaz ? 'conseil' : aucune ? 'grave' : 'attention',
        texte: aucune ? (gaz ? `Il y a du gaz dans le van, mais aucune aération ${ou}.` : `Aucune aération ${ou} n’est prévue, alors qu’on dort dans le van.`) : `Aération ${ou} trop petite : ${Math.round(a[cote])} cm² sur ${faut[cote]} cm².`,
        aide: cote === 'haute' ? 'Ajoute un lanterneau ou des aérateurs de toit qui ne se ferment pas : ils évacuent l’air vicié et l’humidité.'
          : `Ajoute une grille qui ne se ferme pas, à moins de 10 cm du plancher${gaz ? ' : le gaz est plus lourd que l’air et doit pouvoir sortir par le bas' : ''}.`,
        estime, ajouter: cote === 'haute' ? ['eqlanterneau', 'eqaerateur'] : ['eqgrille'],
      })
    }
    manque('haute')
    manque('basse')
    for (const i of a.malPlacees) res.push({
      cle: `air|place|${i.id}`, theme: 'gaz', niveau: 'conseil', instance: i.id, texte: `« ${i.meuble.nom} » n’est pas comptée : elle est entre le bas et le haut de la paroi.`,
      aide: 'Pose-la à moins de 10 cm du plancher, ou à plus de 1,80 m.',
    })
  }
  if ((flammes.length || chauffages.length) && !trouver(/^détecteur de monoxyde/i).length) res.push({
    cle: 'co|absent', theme: 'gaz', niveau: 'attention', instance: (chauffages[0] ?? flammes[0]).id, texte: `Il manque un détecteur de monoxyde de carbone, avec ${chauffages.length ? 'un chauffage' : 'une cuisson au gaz'} à bord.`,
    aide: 'Ce gaz mortel n’a pas d’odeur. Place le détecteur près du couchage.', ajouter: ['eqco'],
  })
  const bouteilles = trouver(/^bouteille de gaz/i)
  if (bouteilles.length) res.push({
    cle: 'gaz|coffre', theme: 'gaz', niveau: 'conseil', instance: bouteilles[0].id, texte: 'La bouteille de gaz doit être debout, attachée, dans un coffre étanche côté habitacle et ouvert vers l’extérieur par le bas.',
    aide: 'L’application ne peut pas le contrôler. Prévois une grille d’au moins 100 cm² dans le bas du coffre, que la bouteille ne bouche pas, et fais vérifier l’installation.', estime: 'NF EN 1949, d’après la liste de contrôle H2R.',
  })
  if (flammes.length && !reserves.length) res.push({ cle: 'gaz|reserve', theme: 'gaz', niveau: 'conseil', instance: flammes[0].id, texte: 'Aucune bouteille ni cartouche de gaz n’est placée pour alimenter la cuisson.', aide: 'Prévois sa place dès maintenant : c’est ce qui manque le plus souvent.', ajouter: ['eqgaz', 'eqcartouche'] })
  return [...res, ...surLeFeu(l, v)]
}

/** Ce qui surplombe un réchaud ou une plaque de trop près, tiroir de cuisson sorti. */
function surLeFeu(l: Instance[], v: Vehicule): Constat[] {
  const fixes = new Map(l.map((i) => [i.id, pointsPieces({ ...i, ouvert: {} })]))
  return l.flatMap((i): Constat[] => i.meuble.pieces.filter((x) => x.genre === 'equipement' && FLAMME.test(x.nom)).flatMap((feu): Constat[] => {
    const ouvert = Object.fromEntries((i.meuble.ouvertures ?? []).filter((o) => o.genre !== 'lit' && o.etapes.some((e) => e.pieces.includes(feu.id))).map((o) => [o.id, 1]))
    const mobiles = mouvements(i.meuble, ouvert)
    const boite = (pts: { x: number; y: number; z: number }[]) => (['x', 'y', 'z'] as const).map((a) => [Math.min(...pts.map((q) => q[a])), Math.max(...pts.map((q) => q[a]))])
    const propres = pointsPieces({ ...i, ouvert }), [fx, fy, fz] = boite(propres.find((x) => x.piece.id === feu.id)!.points)
    let pres = { ecart: SUR_FEU - 5, nom: '' }
    for (const x of l) for (const { piece, points } of x.id === i.id ? propres : fixes.get(x.id)!) {
      if (dehors(x.meuble) || piece.id === feu.id || (x.id === i.id && mobiles.has(piece.id) && mobiles.has(feu.id))) continue
      const [bx, by, bz] = boite(points), ecart = by[0] - fy[1]
      if (ecart >= -5 && ecart < pres.ecart && bx[0] < fx[1] - 5 && bx[1] > fx[0] + 5 && bz[0] < fz[1] - 5 && bz[1] > fz[0] + 5) pres = { ecart: Math.max(0, ecart), nom: x.id === i.id ? `« ${piece.nom} »` : `« ${x.meuble.nom} »` }
    }
    // Hors du van, tiroir sorti par l'arrière, il n'y a pas de plafond.
    const plafond = v.chargement.hauteur - fy[1], dedans = (fz[0] + fz[1]) / 2 > -v.chargement.longueur / 2
    if (dedans && plafond >= 0 && plafond < pres.ecart) pres = { ecart: plafond, nom: 'le plafond' }
    if (!pres.nom) return []
    // Un réchaud portable posé seul se range dans un meuble : il n'y a danger que si l'on cuisine là.
    const seul = i.meuble.pieces.length === 1 && /^réchaud/i.test(feu.nom)
    return [{
      cle: `feu|${i.id}|${feu.nom}`, theme: 'gaz', niveau: seul ? 'conseil' : 'attention', instance: i.id,
      texte: `Au-dessus du feu de « ${i.meuble.nom} », il n’y a que ${cm(pres.ecart)} jusqu’à ${pres.nom}.`,
      aide: `${seul ? 'Ne cuisine pas à cet endroit : range-le là, et sers-t’en ailleurs. ' : ''}Laisse ${cm(SUR_FEU)}, ou protège le dessous avec un matériau qui ne brûle pas. La notice de ton appareil donne sa vraie distance.`,
      estime: 'Repère : notice d’une plaque Thetford pour camping-car.',
    }]
  }))
}

/** Appareils à compresseur dont les grilles manquent de place, ou enfermés sans sortie d'air. */
function airAutour(p: Projet): Constat[] {
  return p.instances.flatMap((i): Constat[] => {
    const b = bilanAir(p, i.id)
    if (!b) return []
    const { mini, conseil, source } = b.aeration, res: Constat[] = []
    // Sous le centimètre, on arrondit vers le bas : 4,6 cm ne font pas 5.
    const dire = (l: typeof b.espaces) => liste(l.map((e) => `${Math.floor(e.libre / 10)} cm ${e.grille.nom === 'Derrière' ? 'derrière' : `du ${e.grille.nom.toLowerCase()}`}`))
    const trop = b.espaces.filter((e) => e.libre < mini), juste = b.espaces.filter((e) => e.libre < conseil)
    const aide = `${i.dans ? 'Décale l’appareil dans son tiroir, ou agrandis le tiroir' : 'Écarte l’appareil de ce qui le serre'}. Le bouton « Laisser la place pour l’air » de ses réglages cherche une place. Sans air, le compresseur chauffe et consomme plus.`
    if (juste.length) res.push({
      cle: `aeration|${i.id}`, theme: 'place', niveau: trop.length ? 'attention' : 'conseil', instance: i.id, aide, estime: source,
      texte: trop.length ? `« ${i.meuble.nom} » manque d’air : ${dire(trop)}, au lieu de ${cm(mini)} au moins.` : `« ${i.meuble.nom} » a juste assez d’air : ${dire(juste)}. Vise ${cm(conseil)}.`,
    })
    if (b.ferme) res.push({
      cle: `aeration|ferme|${i.id}`, theme: 'place', niveau: 'attention', instance: i.id, estime: source,
      texte: `Autour de « ${i.meuble.nom} », l’air chaud du compresseur n’a pas de sortie${i.dans ? ' : le tiroir est fermé de tous les côtés' : ''}.`,
      aide: 'Perce une entrée d’air en bas et une sortie en haut dans le meuble, près du compresseur, ou ajoute un petit ventilateur 12 V. L’application tient compte des découpes que tu fais dans l’atelier.',
    })
    return res
  })
}

/* Eau, électricité, poids */

function eau(p: Projet): Constat[] {
  const pieces = p.instances.flatMap((i) => i.meuble.pieces), r = pieces.map(reservoir).filter((x) => x !== null)
  const evier = p.instances.find((i) => i.meuble.quincaillerie.some((q) => /^évier/i.test(q.nom)))
  if (!evier) return []
  const res: Constat[] = []
  if (!r.some((x) => !x.usee)) res.push({ cle: 'eau|propre', theme: 'eau', niveau: 'conseil', instance: evier.id, texte: 'Il y a un évier, mais aucune réserve d’eau propre.', aide: 'Place un jerrican ou un réservoir.', ajouter: ['eqjerrican', 'eqeau'] })
  if (!r.some((x) => x.usee)) res.push({ cle: 'eau|usee', theme: 'eau', niveau: 'conseil', instance: evier.id, texte: 'Rien n’est prévu pour récupérer l’eau de l’évier.', aide: 'Place un réservoir d’eaux usées, ou un jerrican réglé sur « Eaux usées ».', ajouter: ['eqeausale'] })
  return res
}

/** Réserves mal choisies ou trop courtes ; leur absence est déjà signalée par eau et gazEtAir. */
function reservesEauGaz(p: Projet): Constat[] {
  return bilanEauGaz(p).alertes.filter((a) => !/\|absente?$/.test(a.cle)).map((a) => ({
    cle: `reserve|${a.cle}`, theme: a.cle.startsWith('gaz') ? 'gaz' : 'eau', niveau: a.grave ? 'attention' : 'conseil', texte: a.texte,
    ...(a.cle === 'gaz|plaque' && { ajouter: ['eqgaz'] }), ...(!a.grave && { estime: 'Consommations estimées tant que tu ne les as pas réglées, dans « Eau et gaz ».' }),
  }))
}

const repris = (theme: Theme, l: { grave: boolean; texte: string }[], estime?: string): Constat[] =>
  l.map((a) => ({ cle: `${theme}|${sansNombre(a.texte)}`, theme, niveau: a.grave ? 'grave' : 'attention', texte: a.texte, estime }))

function poids(p: Projet): Constat[] {
  const b = bilanPoids(p)
  return repris('poids', b.alertes, b.masses.ptacEstime || b.masses.videEstime ? 'Calculé sans les chiffres de ta carte grise.' : undefined)
}

/** Ce que seul le schéma électrique voit ; batterie, régulateur et convertisseur absents sont déjà signalés par l'autonomie. */
function cables(p: Projet): Constat[] {
  const c = cablage(p), estime = 'Courants et trajets estimés. Le détail est dans l’onglet Montage, « Schéma électrique ».'
  if (!c) return []
  return [
    ...c.alertes.flatMap((a): Constat[] => (a.cle ? [{ cle: `cablage|${a.cle}`, theme: 'electricite', niveau: a.grave ? 'attention' : 'conseil', texte: a.texte, estime }] : [])),
    ...c.manque.filter((m) => m.modele === 'eqtableau').slice(0, 1).map((m): Constat => ({ cle: 'cablage|tableau', theme: 'electricite', niveau: 'conseil', texte: `Il manque un tableau électrique 12 V. ${m.raison}`, ajouter: ['eqtableau'], estime })),
  ]
}

/** Dans la liste, chaque planche est précédée du nom de son meuble. */
const solidite = (p: Projet): Constat[] => verifierSolidite(p).map((c) => ({ ...c, texte: `${nomDe(p.instances, c.instance!)} : ${c.texte}` }))

/** Contrôles réunis dans la liste. Pour en ajouter un : une fonction `(p: Projet) => Constat[]`, et une ligne ici. */
export const SOURCES: ((p: Projet) => Constat[])[] = [place, airAutour, issues, acces, solidite, gazEtAir, eau, reservesEauGaz, (p) => repris('electricite', bilanElectrique(p).alertes, 'Consommations estimées tant que tu ne les as pas réglées.'), cables, poids, verifierDehors]

const ORDRE: Record<Niveau, number> = { grave: 0, attention: 1, conseil: 2 }
let dernier: { p: Projet; l: Constat[] } | null = null

/** Ouvrir une porte ou mettre un point de côté ne change rien aux contrôles, qui supposent eux-mêmes ce qui est ouvert. */
function memeProjet(a: Projet, b: Projet) {
  if (a === b) return true
  const memes = <T extends object>(x: T, y: T, sauf: (keyof T)[]) => ([...new Set([...Object.keys(x), ...Object.keys(y)])] as (keyof T)[]).every((k) => sauf.includes(k) || x[k] === y[k])
  return memes(a, b, ['instances', 'vus', 'nom', 'prix', 'homologation']) && a.instances.length === b.instances.length && a.instances.every((i, k) => i === b.instances[k] || memes(i, b.instances[k], ['ouvert']))
}

/** Tous les constats du projet, les plus graves d'abord. */
export function verifier(p: Projet): Constat[] {
  if (dernier && memeProjet(dernier.p, p)) return dernier.l
  const vues = new Set<string>()
  const l = SOURCES.flatMap((f) => f(p)).filter((c) => !vues.has(c.cle) && vues.add(c.cle)).sort((a, b) => ORDRE[a.niveau] - ORDRE[b.niveau])
  dernier = { p, l }
  return l
}

/** Constats qui demandent une action : ni conseils, ni points mis de côté. */
export const aRegler = (p: Projet) => verifier(p).filter((c) => c.niveau !== 'conseil' && !p.vus?.includes(c.cle))

/** Ce qui repose sur des cotes ou des chiffres estimés : la vérification ne vaut pas mieux qu'eux. */
export function approximations(p: Projet): { quoi: 'mesurer' | 'poids'; texte: string }[] {
  const v = p.vehicule, m = bilanPoids(p).masses, l: ReturnType<typeof approximations> = []
  if (!toutMesure(v)) l.push({ quoi: 'mesurer', texte: `Les cotes du van ${paroiEstimee(v) ? 'sont en partie estimées' : 'viennent de la bibliothèque'} : mesure le tien avant d’acheter ou de couper.` })
  if (!v.portes) l.push({ quoi: 'mesurer', texte: v.maquette ? 'La place et la taille des portes sont déduites de tes cotes.' : 'La place des portes n’est pas connue pour ce véhicule : les portes bouchées ne sont pas contrôlées.' })
  if (m.ptacEstime || m.videEstime) l.push({ quoi: 'poids', texte: m.ptac === null || m.vide === null ? 'La charge maximale n’est pas contrôlée : il manque les chiffres de ta carte grise.' : 'La charge maximale est estimée : donne les chiffres de ta carte grise.' })
  return l
}
