// Relevé des cotes du vrai véhicule : ce qu'il faut mesurer, le contrôle des valeurs et la maquette corrigée qui en sort.
import { largeurA } from './controles'
import { SILHOUETTES } from './maquette'
import type { Chargement, PassagesRoue, Releve, Silhouette, Vehicule } from './types'

export type CleMesure = string
export type Schema = 'cote' | 'arriere' | 'dessus'

export interface Mesure {
  cle: CleMesure
  numero: number
  nom: string
  schema: Schema
  /** Comment la prendre, en une ou deux phrases. */
  geste: string
  /** Ce qui fausse souvent la mesure. */
  piege: string
  /** Pour une largeur : hauteur au-dessus du plancher, ou null au ras du plafond. */
  hauteur?: number | null
}

/** Épaisseur de toit minimale entre le plafond et l'extérieur, pour que l'intérieur dessiné ne perce pas la carrosserie. */
const TOIT = 35
const mm = (x: number) => Math.round(x).toLocaleString('fr-FR')

export const cleLargeur = (h: number | null) => (h === null ? 'largeur_plafond' : `largeur_${h}`)

/** Hauteurs où relever la largeur : le plancher, des paliers réguliers, puis le plafond. */
export function hauteursDeReleve(hauteur: number): number[] {
  const pas = Math.max(300, Math.ceil(hauteur / 5 / 100) * 100)
  const h: number[] = []
  for (let y = 0; y < hauteur - 150; y += pas) h.push(y)
  return h
}

/** Cotes dont part le relevé : celles du véhicule avant toute mesure. */
export const baseDe = (v: Vehicule): Releve['base'] => v.releve?.base ?? { chargement: v.chargement, passagesRoue: v.passagesRoue }

export const releveVide = (v: Vehicule): Releve => {
  const base = baseDe(v)
  return { valeurs: {}, hauteurs: hauteursDeReleve(base.chargement.hauteur), habillage: { parois: 0, plancher: 0, plafond: 0 }, base }
}

export function mesures(v: Vehicule, r: Pick<Releve, 'hauteurs'>): Mesure[] {
  const l: Omit<Mesure, 'numero'>[] = [
    {
      cle: 'longueur', nom: 'Longueur du plancher', schema: 'cote',
      geste: 'Ferme les portes arrière. Pose le mètre au sol, de la cloison (ou du dos des sièges) à la garniture des portes.',
      piege: 'Si la cloison ou les dossiers penchent vers l’arrière, mesure aussi à mi-hauteur et garde la plus petite valeur.',
    },
    {
      cle: 'hauteur', nom: 'Hauteur sous plafond', schema: 'cote',
      geste: 'Mesure du plancher au plafond, au milieu du van, sous l’arceau le plus bas.',
      piege: 'Prends-la près des portes puis près de la cabine, et garde la plus petite valeur.',
    },
  ]
  if (v.passagesRoue) l.push(
    {
      cle: 'entre', nom: 'Entre les passages de roue', schema: 'dessus',
      geste: 'Mesure au sol, d’un passage de roue à l’autre.',
      piege: 'Cherche l’endroit le plus étroit : les passages sont souvent bombés.',
    },
    {
      cle: 'passage_arriere', nom: 'Des portes au passage de roue', schema: 'dessus',
      geste: 'Portes arrière fermées, mesure au sol de leur garniture jusqu’au début du passage de roue.',
      piege: 'Le début, c’est là où la tôle quitte le plancher, pas le sommet de l’arrondi.',
    },
    {
      cle: 'passage_longueur', nom: 'Longueur du passage de roue', schema: 'dessus',
      geste: 'Mesure au sol, du début à la fin du passage, dans le sens de la longueur du van.',
      piege: 'Compte aussi les pattes et les soudures qui empêcheraient de poser un meuble.',
    },
    {
      cle: 'passage_hauteur', nom: 'Hauteur du passage de roue', schema: 'arriere',
      geste: 'Pose une règle à plat sur le point le plus haut du passage, puis mesure du plancher à la règle.',
      piege: 'Mesure les deux côtés et garde la plus grande valeur.',
    },
  )
  l.push(
    ...[...r.hauteurs, null].map((h): Omit<Mesure, 'numero'> => ({
      cle: cleLargeur(h), hauteur: h, schema: 'arriere',
      nom: h === null ? 'Largeur au plafond' : h === 0 ? 'Largeur au plancher' : `Largeur à ${mm(h)} mm de haut`,
      geste: h === null ? 'Mesure d’une paroi à l’autre, juste sous le plafond, là où l’arrondi commence.'
        : h === 0 ? `Mesure au ras du sol, d’une paroi à l’autre${v.passagesRoue ? ', devant ou derrière les passages de roue' : ''}.`
          : `Marque ${mm(h)} mm au-dessus du plancher sur chaque paroi avec du ruban de masquage, puis mesure d’une marque à l’autre.`,
      piege: 'Prends-la à deux endroits de la longueur et garde la plus petite. Vise les montants, pas les creux de la tôle.',
    })),
  )
  return l.map((m, i) => ({ ...m, numero: i + 1 }))
}

/** Écart moyen entre la vraie paroi et la paroi estimée à une hauteur, d'après les largeurs déjà mesurées. */
function ecart(h: number, connus: [number, number][]): number {
  if (!connus.length) return 0
  if (h <= connus[0][0]) return connus[0][1]
  for (let i = 1; i < connus.length; i++) if (h <= connus[i][0]) {
    const [a, x] = connus[i - 1], [b, y] = connus[i]
    return x + ((y - x) * (h - a)) / (b - a)
  }
  return connus.at(-1)![1]
}

/** Cotes de la tôle nue : chaque valeur mesurée, sinon l'estimation recalée sur les mesures voisines. */
export function cotesRelevees(v: Vehicule, r: Releve): Record<CleMesure, number> {
  const { chargement: c, passagesRoue: p } = r.base, m = r.valeurs
  const hauteur = m.hauteur ?? c.hauteur, longueur = m.longueur ?? c.longueur
  const estimee = (h: number | null) => largeurA({ ...v, chargement: c }, h ?? c.hauteur)
  const niveaux = [...r.hauteurs, null]
  const y = (h: number | null) => h ?? hauteur
  const connus = niveaux.flatMap((h): [number, number][] => { const x = m[cleLargeur(h)]; return x === undefined ? [] : [[y(h), x - estimee(h)]] }).sort((a, b) => a[0] - b[0])
  const res: Record<CleMesure, number> = { longueur, hauteur }
  for (const h of niveaux) res[cleLargeur(h)] = m[cleLargeur(h)] ?? Math.round(estimee(h) + ecart(y(h), connus))
  if (p) {
    res.entre = m.entre ?? Math.round(c.largeur - 2 * p.largeur)
    res.passage_longueur = m.passage_longueur ?? p.longueur
    res.passage_hauteur = m.passage_hauteur ?? p.hauteur
    res.passage_arriere = m.passage_arriere ?? Math.round(p.z - p.longueur / 2 + c.longueur / 2)
  }
  return res
}

/** Une valeur impossible bloque ; une valeur surprenante se confirme. `enCm` propose la conversion. */
export interface Doute { texte: string; bloque: boolean; enCm?: boolean }

export function douter(m: Mesure, v: Vehicule, r: Releve, valeur: number): Doute | null {
  const attendu = cotesRelevees(v, { ...r, valeurs: {} })[m.cle]
  const c = cotesRelevees(v, { ...r, valeurs: { ...r.valeurs, [m.cle]: valeur } })
  const proche = (x: number) => Math.abs(x - attendu) <= Math.max(80, attendu * 0.25)
  const min = m.cle.startsWith('passage') ? (m.cle === 'passage_arriere' ? 0 : 20) : 300
  if (!proche(valeur) && proche(valeur * 10)) return { texte: `As-tu lu des centimètres ? ${valeur.toLocaleString('fr-FR')} cm font ${mm(valeur * 10)} mm.`, bloque: valeur < min, enCm: true }
  if (valeur < min || valeur > 9000) return { texte: `Une cote de ${mm(valeur)} mm n’est pas possible ici. Elle doit être entre ${mm(min)} et ${mm(9000)} mm.`, bloque: true }
  if (m.cle.startsWith('passage_') && m.cle !== 'passage_hauteur' && c.passage_arriere + c.passage_longueur > c.longueur)
    return { texte: `Le passage de roue finirait à ${mm(c.passage_arriere + c.passage_longueur)} mm des portes, au-delà de la longueur du plancher (${mm(c.longueur)} mm).`, bloque: true }
  if (m.cle === 'longueur' && r.base.passagesRoue && c.passage_arriere + c.passage_longueur > valeur)
    return { texte: `Le passage de roue finit à ${mm(c.passage_arriere + c.passage_longueur)} mm des portes : le plancher ne peut pas être plus court.`, bloque: true }
  if (m.cle === 'passage_hauteur' && valeur >= c.hauteur) return { texte: `Le passage de roue ne peut pas être aussi haut que le plafond (${mm(c.hauteur)} mm).`, bloque: true }
  if (m.cle === 'entre' && valeur > c.largeur_0) return { texte: `C’est plus que la largeur au plancher (${mm(c.largeur_0)} mm). Vérifie les deux mesures.`, bloque: true }
  if (m.cle === 'largeur_0' && r.base.passagesRoue && c.entre > valeur) return { texte: `C’est moins que l’espace entre les passages de roue (${mm(c.entre)} mm). Vérifie les deux mesures.`, bloque: true }
  const e = valeur - attendu
  if (Math.abs(e) > Math.max(60, attendu * 0.08)) return { texte: `C’est ${mm(Math.abs(e))} mm de ${e > 0 ? 'plus' : 'moins'} que la cote attendue (${mm(attendu)} mm). Mesure une deuxième fois pour en être sûr.`, bloque: false }
  return null
}

const ESTIMATIONS: Record<string, (r: Releve) => boolean> = {
  profil_parois: (r) => [...r.hauteurs, null].every((h) => r.valeurs[cleLargeur(h)] !== undefined),
  passage_roue_longueur: (r) => r.valeurs.passage_longueur !== undefined,
  passage_roue_hauteur: (r) => r.valeurs.passage_hauteur !== undefined,
}

/** Tout ce qui sert à placer et recouper les meubles a été mesuré. */
export const toutMesure = (v: Vehicule) => !!v.releve && mesures(v, v.releve).every((m) => v.releve!.valeurs[m.cle] !== undefined)

/** Le véhicule aux cotes relevées, habillage à venir déduit. */
export function vehiculeMesure(v: Vehicule, r: Releve): Vehicule {
  const c = cotesRelevees(v, r), { parois, plancher, plafond } = r.habillage, avant = r.base.chargement
  const hauteur = Math.round(c.hauteur - plancher - plafond)
  // Les largeurs sont relevées depuis la tôle du plancher ; le plancher fini est plus haut.
  const brut = [...r.hauteurs.filter((h) => h < c.hauteur - 30), null].map((h) => ({ hauteur: h ?? c.hauteur, largeur: c[cleLargeur(h)] }))
  const profilBrut: Chargement['profil'] = Object.keys(r.valeurs).some((k) => k.startsWith('largeur_')) || !avant.profil?.length
    ? brut : avant.profil.map((p) => ({ hauteur: Math.round((p.hauteur * c.hauteur) / avant.hauteur), largeur: p.largeur }))
  const nu: Vehicule = { ...v, chargement: { ...avant, profil: profilBrut } }
  const niveaux = [0, ...profilBrut.map((p) => p.hauteur - plancher).filter((h) => h > 0 && h < hauteur), hauteur]
  const profil = niveaux.map((h) => ({ hauteur: h, largeur: Math.round(largeurA(nu, h + plancher) - 2 * parois) }))
  const largeur = Math.max(...profil.map((p) => p.largeur))
  // Le toit extérieur est connu : une hauteur plus grande que prévu veut dire que le plancher est plus bas.
  const sol = Math.min(avant.position.y, v.dimensions.hauteur - TOIT - c.hauteur) + plancher
  const passagesRoue: PassagesRoue | null = r.base.passagesRoue && {
    longueur: c.passage_longueur, hauteur: Math.max(0, c.passage_hauteur - plancher), largeur: Math.max(0, (largeur - c.entre) / 2),
    z: c.passage_arriere + c.passage_longueur / 2 - c.longueur / 2,
  }
  const reste = (v.cotes_estimees ?? []).filter((x) => !ESTIMATIONS[x]?.(r))
  const n: Vehicule = {
    ...v, approximatif: v.approximatif && !toutMesure({ ...v, releve: r }), cotes_estimees: v.cotes_estimees && reste, releve: r, passagesRoue,
    chargement: {
      ...avant, longueur: c.longueur, largeur, hauteur, profil,
      ...(avant.recul && { recul: avant.recul.map((p) => ({ ...p, hauteur: Math.round((p.hauteur * c.hauteur) / avant.hauteur) - plancher })) }),
      ...(avant.penche && { penche: avant.penche.map((p) => ({ ...p, hauteur: p.hauteur - plancher })) }),
      // Les portes arrière ne bougent pas : c'est depuis elles que l'on mesure.
      position: { x: avant.position.x, y: Math.round(sol), z: avant.position.z + (c.longueur - avant.longueur) / 2 },
    },
  }
  if (v.maquette) n.maquette = {
    ...v.maquette, longueur: c.longueur, hauteur, largeur: profil[0].largeur, largeurHaut: profil.at(-1)!.largeur, plancher: n.chargement.position.y,
    passages: passagesRoue && { entre: c.entre, longueur: c.passage_longueur, hauteur: passagesRoue.hauteur, arriere: c.passage_arriere },
  }
  return n
}

/** Allure du véhicule sur les schémas. */
export const silhouetteDe = (v: Vehicule): Silhouette => v.maquette?.silhouette ?? (v.dimensions.hauteur > 2200 ? 'fourgon' : v.dimensions.hauteur > 1880 || v.dimensions.longueur > 4750 ? 'van' : 'fourgonnette')
export const nomSilhouette = (v: Vehicule) => SILHOUETTES[silhouetteDe(v)].nom
