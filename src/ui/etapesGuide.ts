import type { Onglet } from '../etat/etat'
import { bilanElectrique } from '../modele/electricite'
import { toutMesure } from '../modele/mesures'
import { bilanPoids } from '../modele/poids'
import type { Instance, Projet } from '../modele/types'

export interface Vu { projet: Projet; onglet: Onglet; selection: string | null }
export interface EtapeVisite {
  titre: string
  texte: string
  /** Ce qu'on lit à la place sur un écran tactile. */
  doigt?: string
  /** Ce que la carte désigne, du plus précis au plus large. */
  cibles?: string[]
  onglet: Onglet
  /** Il faut un meuble choisi : la colonne de droite montre alors ses réglages. */
  choisir?: boolean
  /** Au contraire, aucun meuble ne doit être choisi : la colonne de droite montre alors le résumé. */
  resume?: boolean
  /** Vrai quand la personne a fait ce qui est demandé. */
  fait?: (avant: Projet, vu: Vu) => boolean
  /** L'étape suivante s'ouvre d'elle-même, car ce qui était désigné n'est plus à l'écran. */
  enchaine?: boolean
}

const autre = (avant: Projet, p: Projet, change: (a: Instance, b: Instance) => boolean) =>
  p.instances.some((i) => { const a = avant.instances.find((x) => x.id === i.id); return !!a && change(a, i) })

/** Meuble que la visite fait ajouter puis modifier. */
export const A_AJOUTER = 'placardhaut'

export const VISITE: EtapeVisite[] = [
  { titre: 'Fais le tour du van', onglet: 'amenagement', cibles: ['.vue .toile'],
    texte: 'Voici un Kangoo avec un lit et une cuisine cachée dessous. Glisse avec la souris pour tourner autour, et approche-toi avec la molette. Pour te décaler, garde Espace appuyé et bouge la souris.',
    doigt: 'Voici un Kangoo avec un lit et une cuisine cachée dessous. Glisse un doigt pour tourner autour, écarte deux doigts pour t’approcher, et glisse-les ensemble pour te décaler.' },
  { titre: 'Ouvre les meubles', onglet: 'amenagement', cibles: ['[data-guide=ouvrir]'],
    texte: 'Clique sur « Ouvrir tous les meubles » : le lit se déplie et la cuisine sort par l’arrière.',
    fait: (_, { projet: p }) => p.instances.some((i) => Object.values(i.ouvert ?? {}).some((v) => v > 0.5)) },
  { titre: 'Ajoute un placard', onglet: 'amenagement', cibles: [`[data-guide="${A_AJOUTER}"]`, '[data-guide=bibliotheque]'],
    texte: 'Clique sur « Placard haut » dans la bibliothèque. Il se place tout seul contre une paroi, là où il reste de la place.',
    fait: (a, { projet: p }) => p.instances.some((i) => !a.instances.some((x) => x.id === i.id)) },
  { titre: 'Change sa taille', onglet: 'amenagement', choisir: true, cibles: ['[data-guide=dimensions]'],
    texte: 'Écris 800 dans « Largeur », puis appuie sur Entrée. Toutes les pièces de bois sont recalculées. À la souris : bouton « Taille », puis tire une poignée.',
    doigt: 'Écris 800 dans « Largeur », puis ferme le clavier. Toutes les pièces de bois sont recalculées. Tu peux aussi tirer les poignées du meuble, avec le bouton « Taille » dans la vue.',
    fait: (a, { projet: p }) => autre(a, p, (x, y) => x.meuble.taille.some((t, k) => t !== y.meuble.taille[k])) },
  { titre: 'Déplace-le', onglet: 'amenagement', choisir: true, cibles: ['.vue .toile'],
    texte: 'Fais-le glisser dans le van, ou pousse-le avec une flèche : il se colle aux parois et aux autres meubles. S’il gêne ou ne rentre pas, l’application le dit dans la colonne de droite.',
    doigt: 'Fais-le glisser dans le van : il se colle aux parois et aux autres meubles. Seul le meuble choisi bouge ; touche-le d’abord s’il ne l’est pas. S’il gêne ou ne rentre pas, « Réglages » le dit.',
    fait: (a, { projet: p }) => autre(a, p, (x, y) => x.pos.some((t, k) => t !== y.pos[k])) },
  { titre: 'Surveille le poids', onglet: 'amenagement', resume: true, cibles: ['[data-guide=poids]'],
    texte: 'Ce que ton van peut encore porter, et si la charge est bien répartie. Pour ton van, donne les chiffres de ta carte grise : ceux de départ sont estimés.' },
  { titre: 'Crée tes propres meubles', onglet: 'amenagement', cibles: ['[data-guide=creer]'],
    texte: 'Si aucun meuble prêt ne te convient, ce bouton ouvre l’atelier : tu y assembles tes panneaux et tes barres, pièce par pièce. Tu l’essaieras plus tard.' },
  { titre: 'Mesure ton vrai van', onglet: 'amenagement', cibles: ['.mesurer'],
    texte: 'Les cotes des véhicules sont en partie estimées. Avant d’acheter ou de couper du bois, relève les tiennes avec ce bouton : il te guide mesure par mesure.' },
  { titre: 'Passe au bois', onglet: 'amenagement', cibles: ['[data-guide=onglet-decoupe]'], enchaine: true,
    texte: 'Clique sur « Bois et découpe » pour voir ce qu’il faut acheter et comment le couper.',
    fait: (_, { onglet }) => onglet === 'decoupe' },
  { titre: 'Tes courses et tes plans', onglet: 'decoupe', cibles: ['.debit > .panneau'],
    texte: 'La liste de courses est ici, avec des prix indicatifs que tu peux changer. À côté, les plans montrent où couper chaque panneau en perdant le moins de bois. Tout s’exporte en PDF.' },
  { titre: 'Passe au montage', onglet: 'decoupe', cibles: ['[data-guide=onglet-notice]'], enchaine: true,
    texte: 'Clique sur « Montage » : chaque meuble a sa notice, étape par étape.',
    fait: (_, { onglet }) => onglet === 'notice' },
  { titre: 'À toi de jouer', onglet: 'notice',
    texte: 'Tu as vu tout le parcours. Crée ton projet avec ton van, ou continue à modifier cet exemple. Le bouton « Guide », en haut, reste là si tu as un doute.' },
]

export interface EtapeProjet {
  id: string
  titre: string
  texte: string
  /** Même consigne, quand on commande au doigt. */
  doigt?: string
  cible: string
  onglet: Onglet
  /** La section n'existe que dans le résumé, quand aucun meuble n'est choisi. */
  resume?: boolean
  /** null : rien ne permet de savoir si c'est fait. */
  faite: (p: Projet, alertes: number) => boolean | null
}

/** Le parcours complet, de la page blanche au van terminé. */
export const PARCOURS: EtapeProjet[] = [
  { id: 'van', titre: 'Choisir ton van', onglet: 'amenagement', cible: '.plaque', faite: () => true,
    texte: 'Un modèle de la liste, tes propres cotes ou un fichier 3D. Tu peux en changer ici.' },
  { id: 'meubles', titre: 'Placer les meubles', onglet: 'amenagement', cible: '[data-guide=bibliotheque]', faite: (p) => p.instances.length > 0,
    texte: 'Clique sur un meuble prêt pour le poser, puis change sa taille à droite. Ou crée le tien avec « Créer un meuble ».',
    doigt: 'Touche un meuble prêt pour le poser, puis change sa taille dans « Réglages ». Ou crée le tien avec « Créer un meuble ».' },
  { id: 'verifier', titre: 'Vérifier le projet', onglet: 'amenagement', resume: true, cible: '[data-guide=verification]', faite: (p, alertes) => p.instances.length > 0 && !alertes,
    texte: 'Une liste signale ce qui coince : meubles qui se touchent, portes bouchées, passages trop étroits, aération oubliée.' },
  { id: 'mesurer', titre: 'Mesurer ton van', onglet: 'amenagement', cible: '.mesurer', faite: (p) => toutMesure(p.vehicule),
    texte: 'À faire avant d’acheter ou de couper : les cotes de départ sont en partie estimées. Les meubles suivent tes mesures.' },
  { id: 'habillage', titre: 'Isoler et habiller', onglet: 'amenagement', resume: true, cible: '[data-guide=habillage]', faite: (p) => !!p.vehicule.habille,
    texte: 'Choisis l’isolant, les panneaux et le sol : leur épaisseur est retirée de la place pour tes meubles.' },
  { id: 'personnages', titre: 'Voir si tu tiens dedans', onglet: 'amenagement', resume: true, cible: '[data-guide=personnages]', faite: (p) => !!p.personnages?.length,
    texte: 'Entre ta taille : l’application te montre dans le van, debout, assis et allongé, et dit ce qui te manque.' },
  { id: 'rangement', titre: 'Compter tes rangements', onglet: 'amenagement', resume: true, cible: '[data-guide=rangement]', faite: () => null,
    texte: 'Combien de litres tu peux ranger dans tes tiroirs, tes placards et tes coffres.' },
  { id: 'poids', titre: 'Contrôler le poids', onglet: 'amenagement', resume: true, cible: '[data-guide=poids]', faite: (p) => { const b = bilanPoids(p); return !b.masses.ptacEstime && !b.masses.videEstime && !b.alertes.length },
    texte: 'Donne les chiffres de ta carte grise : une surcharge ou une charge mal répartie est signalée ici.' },
  { id: 'electricite', titre: 'Prévoir l’électricité', onglet: 'amenagement', resume: true, cible: '[data-guide=electricite]', faite: (p) => { const b = bilanElectrique(p); return b.batterie.ah > 0 && b.conso > 0 && !b.alertes.length },
    texte: 'Place une batterie et tes appareils : tu vois ici combien de temps tu tiens, et quel panneau solaire prévoir.' },
  { id: 'eaugaz', titre: 'Prévoir l’eau et le gaz', onglet: 'amenagement', resume: true, cible: '[data-guide=eaugaz]', faite: () => null,
    texte: 'Place un réservoir ou une bouteille de gaz : tu vois ici combien de jours tu tiens.' },
  { id: 'homologation', titre: 'Préparer l’homologation', onglet: 'amenagement', resume: true, cible: '[data-guide=homologation]', faite: () => null,
    texte: 'Si tu veux passer ton van en camping-car sur la carte grise, prépare ton dossier ici.' },
  { id: 'decoupe', titre: 'Acheter et couper le bois', onglet: 'decoupe', cible: '[data-guide=onglet-decoupe]', faite: () => null,
    texte: 'Dans cet onglet : la liste de courses avec des prix indicatifs, et les plans de découpe à emporter en PDF.' },
  { id: 'montage', titre: 'Monter les meubles', onglet: 'notice', cible: '[data-guide=onglet-notice]', faite: () => null,
    texte: 'Dans cet onglet : une notice dessinée pour chaque meuble, avec ses pièces, ses vis et ses outils.' },
  { id: 'images', titre: 'Montrer ton van', onglet: 'amenagement', cible: '[data-guide=images]', faite: () => null,
    texte: 'De belles images de ton van, à enregistrer. Le bouton « Partager », en haut, donne un lien pour le visiter en 3D.' },
]
