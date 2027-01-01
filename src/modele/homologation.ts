// Dossier d'homologation en camping-car (genre VASP, carrosserie CARAVANE) : ce que demande l'administration, et où en est le projet.
import { instancesReelles } from './adaptation'
import { couchages } from './comparaison'
import { portesDe, signePorte } from './passages'
import { bilanPoids, chassis, reglagesPoids, reservoir } from './poids'
import type { Instance, Projet, ReglagesHomologation } from './types'
import { aerationPlacee, aerationRequise, FLAMME, verifier } from './verification'

/** Jour où les règles ci-dessous ont été relues dans les sources. À changer avec elles. */
export const RELEVE_LE = '29 décembre 2026'
export const SOURCES_VASP = {
  fiche: { nom: 'Fiche nationale « Aménagement de véhicules », version du 18 mars 2026', url: 'https://www.ecologie.gouv.fr/politiques-publiques/fiches-constitution-dossier-limmatriculation-mise-circulation-vehicules' },
  questions: { nom: 'Questions fréquentes des DREAL sur la réception de véhicules, septembre 2026', url: 'https://www.auvergne-rhone-alpes.developpement-durable.gouv.fr/foire-aux-questions-reception-de-vehicules-a20731.html' },
  dossier: { nom: 'Dossier « van aménagé » de la DREAL Pays de la Loire, 2026', url: 'https://www.pays-de-la-loire.developpement-durable.gouv.fr/constituer-mon-dossier-de-demande-d-homologation-a6860.html' },
  carteGrise: { nom: 'Service-public : véhicule modifié et carte grise', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F1478' },
} as const

export const reglagesHomologation = (p: Projet): Required<ReglagesHomologation> =>
  ({ places: reglagesPoids(p).passagers + 1, sieges: false, structure: false, pretes: [], ...p.homologation })

/** oui : trouvé dans le projet. voir : l'application ne peut pas trancher. non : il manque. */
export type Reponse = 'oui' | 'voir' | 'non'
export interface Point { cle: string; nom: string; etat: Reponse; texte: string }

const pieces = (p: Projet) => p.instances.flatMap((i) => i.meuble.pieces.map((x) => ({ i, x })))
/** Équipements du projet dont le nom correspond, sans doublon. */
const equipements = (p: Projet, r: RegExp) => [...new Set(pieces(p).filter(({ x }) => x.genre === 'equipement' && r.test(x.nom)).map(({ x }) => x.nom))]
const GAZ = /^(bouteille|cartouche) de gaz/i
/** Le réchaud d'un meuble tout fait est au gaz, sauf s'il est nommé autrement. */
export const auGaz = (p: Projet) => equipements(p, GAZ).length > 0 || equipements(p, FLAMME).some((n) => !/induction|électrique|alcool/i.test(n))

/** Les quatre équipements qui font d'un véhicule un camping-car au sens de la règle. */
export function equipementsRequis(p: Projet): Point[] {
  const nomme = (r: RegExp) => p.instances.some((i) => r.test(i.meuble.nom) || i.meuble.pieces.some((x) => r.test(x.nom)))
  const table = nomme(/\btable\b/i), siege = nomme(/banquette|dînette|fauteuil|\bsiège|coussin d’assise/i)
  const feux = pieces(p).filter(({ x }) => x.genre === 'equipement' && /^(réchaud|plaque)/i.test(x.nom))
  // Un réchaud posé seul n'est tenu par aucun meuble.
  const fixe = feux.some(({ i, x }) => i.meuble.pieces.length > 1 || /^plaque/i.test(x.nom)), lits = couchages(p).length
  const range = p.instances.some((i) => i.meuble.ouvertures?.some((o) => o.genre === 'porte' || o.genre === 'tiroir' || o.genre === 'couvercle') || /étagère|placard|coffre|soute|penderie/i.test(i.meuble.nom))
  return [
    { cle: 'sieges', nom: 'Des sièges et une table', etat: table ? (siege ? 'oui' : 'voir') : 'non',
      texte: table ? siege ? 'La table peut se démonter facilement.' : 'La table est là, mais pas de siège autour. Demande à ta DREAL si les sièges de la cabine suffisent.'
        : siege ? 'Il manque une table. Elle peut se démonter facilement.' : 'Il manque une table et de quoi s’asseoir. La table peut se démonter facilement.' },
    { cle: 'couchage', nom: 'Un couchage', etat: lits ? 'oui' : 'non', texte: lits ? 'Il peut se former avec les sièges.' : 'Il manque un lit. Il peut se former avec les sièges.' },
    { cle: 'cuisine', nom: 'Un coin cuisine', etat: fixe ? 'oui' : feux.length ? 'voir' : 'non',
      texte: feux.length && !fixe ? 'Le réchaud est posé seul : il doit être fixé, par exemple dans un meuble.'
        : `${feux.length ? '' : 'Il manque de quoi cuire. '}Un point chaud est obligatoire, un point d’eau non. La cuisine peut ne servir que depuis l’extérieur.` },
    { cle: 'rangement', nom: 'Des rangements', etat: range ? 'oui' : 'non', texte: range ? 'Placards, tiroirs ou coffres fixés au van.' : 'Il manque un placard, des tiroirs ou un coffre.' },
  ]
}

export interface PoidsHomologation {
  /** Van aménagé, pleins d'eau propre, de carburant et de gaz faits, sans personne à bord ; null si le poids à vide est inconnu. */
  ordre: number | null
  /** Ce qui reste une fois toutes les places occupées. */
  utile: number | null
  /** Ce qui doit rester au minimum : 10 kg par place et par mètre de long. */
  minimum: number
  estime: boolean
}

/** Critère de masse de la catégorie M1 pour une autocaravane (règlement UE 2018/858), comme dans le tableur officiel. */
export function poidsHomologation(p: Projet): PoidsHomologation {
  const b = bilanPoids(p), { ptac, vide, ptacEstime, videEstime } = b.masses, { places } = reglagesHomologation(p)
  const construit = b.parGenre.filter((g) => ['meubles', 'equipements', 'ferrures', 'habillage'].includes(g.genre)).reduce((s, g) => s + g.kg, 0)
  // Pleins à 100 %, quel que soit le réglage du voyage ; les eaux usées se pèsent vides.
  const eau = pieces(p).map(({ x }) => reservoir(x)).reduce((s, r) => s + (r && !r.usee ? r.litres : 0), 0)
  const ordre = vide === null ? null : vide + construit + eau
  return { ordre, utile: ordre === null || ptac === null ? null : ptac - ordre - 75 * places, minimum: 10 * (places + p.vehicule.dimensions.longueur / 1000), estime: ptacEstime || videEstime }
}

const kg = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} kg`
const liste = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} et ${l.at(-1)}`)

/** Ce que l'administration ou l'organisme de contrôle regardera, et que le projet permet déjà de juger. */
export function controles(p: Projet): Point[] {
  const gaz = auGaz(p), m = poidsHomologation(p), l: Point[] = []
  const faut = aerationRequise(p.vehicule, gaz), a = aerationPlacee(p), aere = a.haute >= faut.haute && a.basse >= faut.basse
  l.push({ cle: 'poids', nom: 'Charge restante', etat: m.utile === null || (m.estime && m.utile >= m.minimum) ? 'voir' : m.utile >= m.minimum ? 'oui' : 'non',
    texte: m.utile === null ? `Donne les lignes F.2 et G.1 de ta carte grise. Toutes les places occupées, il doit rester au moins ${kg(m.minimum)}.`
      : `${m.utile < 0 ? `Il manque ${kg(-m.utile)}` : `Il reste ${kg(m.utile)}`} avec toutes les places occupées, pour ${kg(m.minimum)} demandés au moins.${m.estime ? ' Calculé avec des poids de carte grise estimés.' : ''}` })
  l.push({ cle: 'air', nom: 'Aération permanente (NF EN 721)', etat: aere ? 'oui' : 'non',
    texte: `En haut : ${Math.round(a.haute)} cm² sur ${faut.haute}. En bas : ${Math.round(a.basse)} cm² sur ${faut.basse}. Repères d’un vendeur spécialisé, la norme fait foi.` })
  if (gaz) l.push({ cle: 'gaz', nom: 'Installation de gaz (NF EN 1949)', etat: 'voir', texte: 'Contrôlée sur place par l’organisme agréé. Demande-lui ses exigences avant de construire le coffre à gaz.' })
  const vitres = equipements(p, /^(lanterneau|fenêtre|baie|vitre|hublot)/i)
  if (vitres.length) l.push({ cle: 'vitres', nom: 'Vitres et lanterneaux', etat: 'voir', texte: `${liste(vitres.map((n) => n.split(',')[0]))} : achète un modèle qui porte le marquage E et 43R.` })
  const chauffage = equipements(p, /^chauffage/i)
  if (chauffage.length) l.push({ cle: 'chauffage', nom: 'Chauffage', etat: 'voir', texte: 'Il doit porter les marquages E avec 122R et 10R. Le bois et les granulés sont refusés.' })
  if (reglagesHomologation(p).sieges) l.push({ cle: 'angles', nom: 'Devant les sièges utilisés en roulant', etat: 'voir', texte: 'Aucune arête vive ni partie saillante dangereuse devant le siège le plus reculé.' })
  const graves = verifier(p).filter((c) => c.niveau === 'grave' && !p.vus?.includes(c.cle)).length
  if (graves) l.push({ cle: 'verification', nom: 'Vérification du projet', etat: 'non', texte: `${graves > 1 ? `${graves} points sont` : 'Un point est'} encore à corriger dans la vérification du projet.` })
  return l
}

/** Appareils qui peuvent marcher en roulant : la compatibilité électromagnétique est à justifier pour chacun. */
export const enRoulant = (p: Projet) => equipements(p, /^(réfrigérateur|glacière|régulateur solaire|chargeur en roulant|convertisseur|chauffage|chauffe-eau|pompe à eau)/i)

export interface PieceDossier {
  numero: number
  nom: string
  texte: string
  /** Faux quand le projet n'en a pas besoin. */
  requise: boolean
  /** Fournie par l'application, dans le PDF. */
  jointe?: boolean
}

/** Les seize pièces de la fiche nationale, dans son ordre et avec ses numéros. */
export function piecesDossier(p: Projet): PieceDossier[] {
  const r = reglagesHomologation(p), gaz = auGaz(p), chauffage = equipements(p, /^chauffage/i).length > 0, roulant = enRoulant(p)
  const troue = equipements(p, /^(lanterneau|fenêtre|baie|vitre|hublot|aérateur)/i).length > 0
  const reglements = [troue && 'vitres et lanterneaux (R43)', roulant.length && 'appareils électriques (R10)', chauffage && 'chauffage (R122)', r.sieges && 'sièges et ceintures (R14, R16, R17)'].filter((x) => typeof x === 'string')
  return [
    { numero: 1, nom: 'Demande de réception', requise: true, texte: 'Formulaire de la fiche nationale, à remplir et à signer.' },
    { numero: 2, nom: 'Copie de la carte grise', requise: true, texte: 'Bien lisible.' },
    { numero: 3, nom: 'Certificat de conformité du van d’origine', requise: true, texte: 'Le « COC », ou la notice descriptive barrée de rouge pour un véhicule plus ancien. Le constructeur peut en fournir une copie, parfois payante.' },
    { numero: 4, nom: 'Attestation de travaux', requise: true, texte: 'Formulaire signé par la personne qui a fait l’aménagement : toi, si tu l’as construit.' },
    { numero: 5, nom: 'Accord du constructeur', requise: r.structure, texte: r.structure ? 'À demander avant de commencer : sans lui, la modification peut être refusée.'
      : troue ? 'Pas demandé tant que tes ouvertures ne touchent ni montant ni traverse. Sinon, il faut cet accord avant de découper.' : 'Pas demandé pour un simple aménagement.' },
    { numero: 6, nom: 'Tableau des justificatifs réglementaires', requise: true, texte: `Modèle « catégorie M1 » de la fiche nationale.${reglements.length ? ` Pour ton projet, relève les numéros d’homologation : ${liste(reglements)}.` : ''} Un store, un marchepied ou un attelage ajouté s’y déclare aussi.` },
    { numero: 7, nom: 'Photos', requise: true, texte: 'Le van de trois quarts avant et de trois quarts arrière, puis l’intérieur aménagé.' },
    { numero: 8, nom: 'Contrôle technique', requise: true, texte: 'Le procès-verbal, encore valable le jour du dépôt, si ton van a plus de 4 ans.' },
    { numero: 9, nom: 'Plan coté', requise: true, jointe: true, texte: 'Dessiné par l’application, dans le PDF. Vérifie chaque cote sur le van fini et ajoute la place des sièges et le volume des coffres.' },
    { numero: 10, nom: 'Bulletins de pesée', requise: true, texte: 'Trois pesées sur une balance contrôlée : avant, total, arrière. Van aménagé et sans personne, pleins de carburant et d’eau propre faits, bouteille de gaz pleine, eaux usées vides.' },
    { numero: 11, nom: 'Calcul de répartition des charges', requise: true, texte: 'Tableur de la fiche nationale. Les distances à l’essieu avant sont dans le plan de l’application.' },
    { numero: 12, nom: 'Rapports d’essais des sièges et ceintures', requise: r.sieges, texte: r.sieges ? 'Demande-les au vendeur avant d’acheter. Il faut aussi l’attestation de la personne qui les a posés.' : 'Pas demandés si tu gardes les sièges d’origine sans les modifier.' },
    { numero: 13, nom: `Certificat ${gaz ? 'gaz et aération (NF EN 1949 et NF EN 721)' : 'aération (NF EN 721)'}`, requise: true, texte: `Pour un aménagement fait soi-même, délivré par Qualigaz ou Bureau Veritas.${gaz ? '' : ' Sans gaz à bord, seule l’aération est concernée.'}` },
    { numero: 14, nom: 'Autorisation d’utiliser les rapports d’essais', requise: r.sieges, texte: r.sieges ? 'Donnée par le fabricant des sièges, si les rapports ne sont pas au nom de l’installateur.' : 'Pas demandée sans siège ajouté.' },
    { numero: 15, nom: 'Rapport d’installation du chauffage', requise: chauffage, texte: chauffage ? 'Modèle à remplir, avec la fiche d’homologation et une photo du marquage de l’appareil.' : 'Pas de chauffage dans ton projet.' },
    { numero: 16, nom: 'Marquage des appareils électriques', requise: roulant.length > 0, texte: roulant.length ? `Une photo du marquage E avec 10R de chaque appareil qui peut marcher en roulant. À vérifier : ${liste(roulant)}.` : 'Aucun appareil concerné dans ton projet.' },
  ]
}

export const ETAPES: { titre: string; texte: string }[] = [
  { titre: 'Avant de construire', texte: 'Montre ton projet à la DREAL de ta région (DRIEAT en Île-de-France) et à l’organisme de contrôle. Leurs demandes peuvent varier.' },
  { titre: 'Pendant les travaux', texte: 'Garde les factures, les notices et une photo de chaque marquage avant qu’il soit caché.' },
  { titre: 'Van fini', texte: 'Fais passer le contrôle gaz et aération, puis fais peser le van.' },
  { titre: 'Dépôt du dossier', texte: 'Envoie-le à la DREAL de ton lieu d’habitation. Le rendez-vous n’est donné que si le dossier est complet.' },
  { titre: 'Présentation du van', texte: 'Apporte les originaux, 86,90 € (en général par chèque) et la plaque de transformation déjà posée. Modèle dans la fiche nationale.' },
  { titre: 'Nouvelle carte grise', texte: 'Demande-la en ligne avec le procès-verbal. La modification est à déclarer dans le mois qui suit la fin des travaux. Préviens aussi ton assureur.' },
]

export interface ElementPlan {
  numero: number
  id: string
  nom: string
  taille: [number, number, number]
  /** Dessous de l'élément, au-dessus du plancher. */
  pose: number
  /** Du milieu de l'élément à l'essieu avant ; positif vers l'arrière. */
  essieu: number
  litres: number | null
  toit: boolean
  /** Posé contre un côté du van, à l'extérieur. */
  flanc: boolean
}

/** Éléments à montrer sur le plan, de l'avant vers l'arrière. Les prises, spots et petits accessoires sont laissés de côté. */
export function elementsPlan(p: Projet): ElementPlan[] {
  const { avant } = chassis(p.vehicule)
  const utile = (i: Instance) => i.meuble.taille[0] * i.meuble.taille[1] * i.meuble.taille[2] >= 2e6 || i.meuble.pieces.some((x) => reservoir(x) || GAZ.test(x.nom))
  return instancesReelles(p).filter(utile).sort((a, b) => b.pos[2] - a.pos[2]).map((i, k) => {
    const eau = i.meuble.pieces.map(reservoir).filter((x) => x !== null)
    return { numero: k + 1, id: i.id, nom: i.meuble.nom, taille: i.meuble.taille, pose: i.pos[1], essieu: avant - i.pos[2], litres: eau.length ? Math.round(eau.reduce((s, e) => s + e.litres, 0)) : null, toit: !!i.meuble.toit, flanc: !!i.meuble.flanc }
  })
}

/** Portes de l'espace aménagé, avec leur distance à l'essieu avant. */
export function portesPlan(p: Projet): { nom: string; largeur: number; hauteur: number; essieu: number }[] {
  const portes = portesDe(p.vehicule), { avant } = chassis(p.vehicule)
  if (!portes) return []
  return [
    ...(portes.laterale ? [{ nom: `${portes.laterale.battante ? 'Porte latérale arrière' : 'Porte latérale'}, à ${signePorte(portes.laterale) < 0 ? 'droite' : 'gauche'}`, largeur: portes.laterale.largeur, hauteur: portes.laterale.hauteur, essieu: avant - portes.laterale.z }] : []),
    ...(portes.arriere ? [{ nom: portes.arriere.hayon ? 'Hayon' : 'Portes arrière', largeur: portes.arriere.largeur, hauteur: portes.arriere.hauteur, essieu: avant + p.vehicule.chargement.longueur / 2 }] : []),
  ]
}
