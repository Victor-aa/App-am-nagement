// Toutes les longueurs sont en millimètres.
// Repère d'un meuble : x = largeur, y = hauteur, z = profondeur (façade vers +z), origine au coin bas arrière gauche.
// Repère de l'aménagement : origine au centre du plancher de chargement, y vers le haut, +z vers l'avant du véhicule.

import type { CotesMaquette } from './maquette'

export type V3 = [number, number, number]
export type Axe = 0 | 1 | 2
export type Point = [number, number]

export type GenreMateriau = 'panneau' | 'barre'

export interface Materiau {
  id: string
  nom: string
  genre: GenreMateriau
  /** Panneau : épaisseur. Barre : plus petit côté de la section. */
  epaisseur: number
  /** Panneau : longueur du format vendu. Barre : longueur vendue. */
  longueur: number
  /** Panneau : largeur du format vendu. Barre : grand côté de la section. */
  largeur: number
  /** kg/m³ */
  densite: number
  /** Prix saisi par l'utilisateur pour le panneau entier ou la barre entière ; null : le prix indicatif sert, s'il y en a un. */
  prix: number | null
  couleur: string
  /** Le décor ou le veinage impose l'orientation des pièces. */
  fil: boolean
}

export interface Decoupe {
  id: string
  forme: 'rect' | 'rond'
  /** Rectangle : coin bas gauche. Rond : centre. */
  u: number
  v: number
  /** Rectangle : longueur sur u. Rond : diamètre. */
  l: number
  h: number
}

/** Face d'un appareil qui doit respirer, dans le repère du meuble. Sur son axe, min et max sont égaux : c'est le plan de la grille. */
export interface Grille { nom: string; axe: 0 | 2; signe: 1 | -1; min: V3; max: V3 }
/** Place à garder libre devant les grilles d'un appareil : en dessous de `mini` il chauffe, à `conseil` il est à l'aise (mm). */
export interface Aeration { grilles: Grille[]; mini: number; conseil: number; source: string }

export type GenrePiece = 'panneau' | 'barre' | 'equipement'

export interface Piece {
  id: string
  nom: string
  genre: GenrePiece
  /** Vide pour un équipement (objet acheté, jamais découpé). */
  materiau: string
  taille: V3
  /** Coin minimal, avant rotation. */
  pos: V3
  /** Degrés, autour du centre de la pièce. */
  rot: V3
  /** Panneau : axe de l'épaisseur. Barre : axe de la longueur. */
  axe: Axe
  /** Sens du veinage dans le plan (u, v) de la pièce. */
  fil: 'libre' | 'u' | 'v'
  decoupes: Decoupe[]
  /** Forme d'un panneau recoupé, dans son plan (u, v) ; absente s'il est rectangulaire. Calculée, jamais enregistrée. */
  contour?: Point[]
  couleur?: string
  /** kg, pour un équipement. */
  poids?: number
  /** Dessin réaliste de l'équipement ; à défaut, il est déduit de son nom. */
  dessin?: string
  /** Détail d'un équipement, acheté avec lui : il n'est pas compté à part. */
  compris?: boolean
  /** Bloc à modeler : façade et zone auxquelles la pièce appartient, « avant/z1 ». */
  zone?: string
}

export type CoteBloc = 'avant' | 'arriere' | 'gauche' | 'droite'
export type FaceBloc = CoteBloc | 'dessus'
/** `long` : tiroir qui prend toute la profondeur du bloc. `vide` : façade enlevée. */
export type GenreZone = 'panneau' | 'tiroir' | 'long' | 'porte' | 'vide'
/** Partie d'une façade de bloc, et ce qu'on y met. */
export interface ZoneBloc {
  id: string
  genre: GenreZone
  /** Tiroir ordinaire : profondeur souhaitée de sa caisse. */
  profondeur?: number
  /** Placard ou façade enlevée. */
  tablettes?: number
  battants?: 1 | 2
  charniere?: 'gauche' | 'droite' | 'haut' | 'bas'
}
/** Façade coupée en colonnes (de gauche à droite) ou en rangs (de bas en haut) ; `parts` sont leurs proportions. */
export interface CoupeBloc { sens: 'colonnes' | 'rangs'; parts: number[]; zones: NoeudBloc[] }
export type NoeudBloc = ZoneBloc | CoupeBloc
export type DessusBloc = 'panneau' | 'lattes' | 'couvercle' | 'vide'
/** Ce que l'utilisateur a fait d'un bloc ; une face absente est un panneau plein. */
export interface ReglagesBloc {
  faces?: Partial<Record<CoteBloc, NoeudBloc>>
  dessus?: DessusBloc
  /** Le dessus devient un lit peigne : une latte sur deux sort de ce côté, de `sortie` mm. */
  peigne?: { face: CoteBloc; sortie: number }
}

export type GenreOuverture = 'porte' | 'tiroir' | 'couvercle' | 'lit' | 'table'

/** Un mouvement simple. Pivot et axe sont donnés meuble fermé, dans le repère du meuble. */
export interface Etape {
  pieces: string[]
  type: 'tourner' | 'glisser'
  axe: Axe
  pivot: V3
  /** Degrés ou millimètres, signés. */
  valeur: number
  /** Part de la course totale (0 à 1) pendant laquelle l'étape se joue. */
  de: number
  a: number
}

/** Ce qui s'ouvre d'un seul geste. Les étapes d'une même pièce s'appliquent dans l'ordre de la liste. */
export interface Ouverture { id: string; nom: string; genre: GenreOuverture; etapes: Etape[] }

export interface Quincaillerie { nom: string; quantite: number }

export interface ChoixMateriaux { structure: string; facade: string; fond: string }

export interface Meuble {
  id: string
  nom: string
  categorie: string
  taille: V3
  pieces: Piece[]
  quincaillerie: Quincaillerie[]
  ouvertures?: Ouverture[]
  /** Présent tant que le meuble suit un modèle paramétrable ; retiré dès qu'une pièce est modifiée à la main. */
  modele?: string
  params?: Record<string, number>
  materiaux?: ChoixMateriaux
  /** Façades d'un bloc à modeler. */
  bloc?: ReglagesBloc
  /** Se pose sur le toit du véhicule, et non dedans. */
  toit?: boolean
  /** Se pose sur un flanc ou une porte arrière, à l'extérieur. */
  flanc?: boolean
  /** Matériaux emportés avec le meuble quand il va dans la bibliothèque. */
  materiauxInclus?: Materiau[]
}

/** Un tiroir d'un meuble posé. */
export interface Dans { meuble: string; ouverture: string }
export interface Instance {
  id: string
  meuble: Meuble
  /** Centre de la base du meuble. */
  pos: V3
  /** Degrés autour de la verticale. */
  rotY: number
  /** Avancement de chaque ouverture, de 0 (fermée) à 1 (ouverte). */
  ouvert?: Record<string, number>
  /** Meuble recoupé pour suivre la paroi ; `jeu` est l'espace laissé, en mm. */
  adapte?: { jeu: number }
  /** Poids de ce qui est rangé dedans, en kg. */
  contenu?: number
  /** L'utilisateur ne compte pas ce meuble dans le volume de rangement. */
  horsRangement?: boolean
  /** Tiroir où l'objet est posé : il sort avec lui. `pos` est sa place quand ce tiroir est fermé. */
  dans?: Dans
  /** Matelas ajusté au meuble qui le porte : il en suit la taille, la place et le dépliage. `seul` : sans couvrir les blocs voisins. null : l'utilisateur le veut libre. */
  sur?: { id: string; seul?: boolean } | null
}

export interface Chargement {
  longueur: number
  largeur: number
  hauteur: number
  /** Centre du plancher de chargement dans le repère du GLB (mm). */
  position: { x: number; y: number; z: number }
  profil?: { hauteur: number; largeur: number }[]
  /** Arrière incliné d'une voiture : de combien la limite arrière avance, selon la hauteur. Absent : arrière droit. */
  recul?: { hauteur: number; recul: number }[]
  /** Dossier qui ferme l'avant et penche vers l'arrière : de combien la limite avant recule, selon la hauteur. Absent : avant droit. */
  penche?: { hauteur: number; recul: number }[]
}

/** Passages libres des portes de chargement. `z` : milieu de la porte latérale, depuis le centre du plancher. `battante` : portes de voiture, une de chaque côté. */
export interface Portes { laterale?: { largeur: number; hauteur: number; cote: 'droite' | 'gauche'; z: number; battante?: boolean }; arriere?: { largeur: number; hauteur: number; hayon?: boolean } }

export interface PassagesRoue { longueur: number; largeur: number; hauteur: number; z: number }

/** Cotes relevées dans le vrai véhicule, telles que mesurées. */
export interface Releve {
  /** Valeurs en mm, par clé de mesure ; une mesure absente n'a pas été prise. */
  valeurs: Record<string, number>
  /** Hauteurs auxquelles la largeur est relevée, plafond exclu. */
  hauteurs: number[]
  /** Isolation et habillage encore à poser, déduits des mesures. */
  habillage: { parois: number; plancher: number; plafond: number }
  /** Cotes du véhicule avant le relevé : elles complètent ce qui n'a pas été mesuré. */
  base: { chargement: Chargement; passagesRoue: PassagesRoue | null }
  /** Date d'application. */
  date?: number
}

export type Surface = 'parois' | 'plafond' | 'plancher'

/** Ce qui est posé sur une surface, de la tôle vers l'intérieur : identifiants des produits de habillage.ts. */
export interface Couche {
  isolant?: string
  tasseau?: string
  panneau?: string
  revetement?: string
  /** Profondeur des creux de la tôle où l'isolant se loge sans prendre de place, en mm. */
  creux?: number
  /** Surface à couvrir en m², si l'utilisateur corrige celle calculée. */
  surface?: number
}
export interface Habillage extends Partial<Record<Surface, Couche>> {
  /** Garnir aussi la porte latérale et les portes arrière. */
  portes?: boolean
}

export type Silhouette = 'fourgonnette' | 'van' | 'fourgon'

export interface Vehicule {
  id: string
  marque: string
  modele: string
  variante: string
  annees?: string
  fichier: string | null
  dimensions: { longueur: number; largeur: number; hauteur: number }
  chargement: Chargement
  passagesRoue: PassagesRoue | null
  /** Ouvertures de chargement ; absentes d'un véhicule importé. */
  portes?: Portes
  /** Banquette arrière d'une voiture. `place` : longueur qu'elle prend une fois relevée ; `penche` : forme de son dossier. */
  banquette?: { place: number; penche: { hauteur: number; recul: number }[]; relevee?: boolean }
  /** Distance entre les essieux ; absente d'un véhicule importé. */
  empattement?: number
  /** Champs du catalogue, donnés à l'utilisateur pour qu'il sache quoi mesurer. */
  rang?: number
  categorie?: string
  notes?: string | string[]
  cotes_estimees?: string[]
  source?: string
  licence?: string
  auteur?: string
  approximatif?: boolean
  /** Véhicule ajouté par l'utilisateur : le GLB est dans ses données. */
  perso?: boolean
  /** Van dessiné par l'application à partir des cotes saisies : il n'a pas de GLB. */
  maquette?: CotesMaquette
  releve?: Releve
  /** Isolation du projet : `chargement` et `passagesRoue` sont alors ceux du van fini, et `nu` garde ceux d'avant. */
  habille?: { nu: { chargement: Chargement; passagesRoue: PassagesRoue | null }; choix: Habillage }
  /** Ajustements appliqués au GLB importé. */
  ajustement?: { echelle: number; rotX: number; rotY: number; decalage: V3 }
}

export interface Reglages {
  /** Largeur du trait de scie. */
  trait: number
  /** Bande retirée sur chaque bord du panneau. */
  bord: number
}

/** Masses du véhicule en kg, saisies par l'utilisateur. */
export interface Masses {
  /** Poids maximal autorisé, chargé : ligne F.2 de la carte grise. */
  ptac?: number
  /** Poids à vide, sans conducteur : ligne G.1. */
  vide?: number
  /** Part du poids à vide lue sous les roues avant, à la bascule. */
  videAvant?: number
  /** Maximum de chaque essieu, sur la plaque du constructeur. */
  essieuAvant?: number
  essieuArriere?: number
}

/** Ce qu'on emporte en voyage. Eau en % de remplissage, le reste en kg. */
export interface ReglagesPoids {
  /** En plus du conducteur. */
  passagers?: number
  personne?: number
  eauPropre?: number
  eauUsee?: number
  affaires?: number
  habillage?: number
}

/** Usage électrique. Les valeurs absentes sont celles proposées par l'application. */
export interface ReglagesElectricite {
  /** Mois du voyage, de 1 à 12. */
  mois?: number
  region?: 'nord' | 'centre' | 'sud' | 'espagne'
  /** Part de la puissance du panneau vraiment récupérée, en %. */
  rendement?: number
  /** Part de la batterie que l'on accepte de vider, en %. */
  utile?: number
  /** Heures de route par jour. */
  route?: number
  /** Jours à tenir sans recharge. */
  jours?: number
  /** Réglages par appareil, voir cleReglage dans electricite.ts. */
  appareils?: Record<string, { watts?: number; heures?: number }>
  /** Appareils ajoutés à la main. */
  autres?: { id: string; nom: string; watts: number; heures: number; /** Voir APPAREILS dans electricite.ts. */ type?: string; /** En 230 V par le convertisseur, ou en 12 V ; absent : inconnu. */ secteur?: boolean }[]
  /** Équipements de la bibliothèque comptés avant d'être placés dans le van, par clé d'usage. */
  prevus?: string[]
}

/** Usage de l'eau et du gaz. Les valeurs absentes sont celles proposées par l'application. */
export interface ReglagesEauGaz {
  /** Jours à tenir sans remplir, vider ni changer de bouteille. */
  jours?: number
  /** Douches par personne et par semaine. */
  douches?: number
  /** Réglages par usage, voir USAGES dans eauGaz.ts. */
  usages?: Record<string, { litres?: number; usee?: boolean }>
  /** Usages ajoutés à la main, en litres par jour pour tout le van. */
  eauAutres?: { id: string; nom: string; litres: number; usee: boolean }[]
  /** Grammes par heure pour un feu à fond, et minutes de feu par jour. */
  cuisson?: { grammes?: number; minutes?: number }
  /** Appareils à gaz ajoutés à la main ; grammes et heures de marche par jour. */
  gazAutres?: { id: string; nom: string; grammes: number; heures: number }[]
}

export type Corps = 'homme' | 'femme'
export type Posture = 'debout' | 'assis' | 'allonge'

/** Mesures d'une personne. */
export type Gabarit = Pick<Personnage, 'corps' | 'taille' | 'buste'>

/** Personne à taille réelle, posée dans le van pour vérifier la place. Elle ne compte ni dans le poids ni dans les achats. */
export interface Personnage {
  id: string
  nom: string
  corps: Corps
  /** Pieds nus, en mm. */
  taille: number
  /** Hauteur assise, de l'assise au sommet du crâne, en mm. Absente : celle d'une personne moyenne de cette taille. */
  buste?: number
  posture: Posture
  /** Debout : entre les pieds. Assis : sous le bassin, à hauteur du siège. Allongé : milieu du corps, à hauteur du matelas. */
  pos: V3
  /** Degrés autour de la verticale ; à 0 le personnage regarde vers l'avant, ou a la tête à l'arrière. */
  rotY: number
}

/** Préparation du dossier d'homologation en camping-car : ce que l'application ne peut pas deviner. */
export interface ReglagesHomologation {
  /** Places assises en roulant, conducteur compris : ligne S.1 de la carte grise. */
  places?: number
  /** Siège, banquette ou embase tournante ajouté ou modifié, et utilisé en roulant. */
  sieges?: boolean
  /** Montant, traverse, cloison de cabine, toit relevable ou suspension modifiés. */
  structure?: boolean
  /** Pièces du dossier déjà réunies, par numéro. */
  pretes?: number[]
}

export interface Projet {
  version: 1
  nom: string
  vehicule: Vehicule
  instances: Instance[]
  personnages?: Personnage[]
  materiaux: Materiau[]
  reglages: Reglages
  /** Prix saisis par l'utilisateur pour la quincaillerie et les équipements, par nom d'article. */
  prix?: Record<string, number>
  poids?: ReglagesPoids
  electricite?: ReglagesElectricite
  eauGaz?: ReglagesEauGaz
  /** Points de la vérification que l'utilisateur a mis de côté, par clé. */
  vus?: string[]
  homologation?: ReglagesHomologation
  /** Masses saisies, par identifiant de véhicule. */
  masses?: Record<string, Masses>
}

let compteur = 0
export const nouvelId = (prefixe = 'o') =>
  `${prefixe}${Date.now().toString(36)}${(compteur++).toString(36)}${Math.random().toString(36).slice(2, 6)}`

/** Axes (u, v) du plan d'un panneau selon l'axe de son épaisseur. */
export const axesPlan = (axe: Axe): [Axe, Axe] => (axe === 0 ? [2, 1] : axe === 1 ? [0, 2] : [0, 1])
