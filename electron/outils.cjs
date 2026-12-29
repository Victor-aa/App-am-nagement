// Outils proposés à Claude. Leur exécution est dans src/claude/outils.ts, côté fenêtre.

const v3 = (description) => ({ type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description })
const texte = (description) => ({ type: 'string', description })
const DESTINATION = {
  type: 'string', enum: ['bibliotheque', 'vehicule', 'les_deux'],
  description: 'Où mettre le meuble : « bibliotheque » (Mes meubles), « vehicule » (posé dans le projet ouvert) ou « les_deux ». Par défaut : bibliotheque.',
}
const POSITION = v3('Position dans le véhicule [x, y, z] en mm du centre de la base du meuble. Sans position, une place libre est cherchée.')
const ROTATION = { type: 'number', description: 'Rotation autour de la verticale, en degrés. 0 : façade vers l’avant du véhicule. 90 : façade vers +x (dos contre la paroi -x). 270 : façade vers -x (dos contre la paroi +x).' }
const CHOIX_MATERIAUX = {
  type: 'object', additionalProperties: false, description: 'Identifiants de matériaux (panneaux) par rôle.',
  properties: { structure: texte('Caisson'), facade: texte('Portes et façades'), fond: texte('Fonds') },
}
const PIECES = {
  type: 'array', minItems: 1, maxItems: 300,
  description: 'Toutes les pièces du meuble, dans le repère du meuble.',
  items: {
    type: 'object', additionalProperties: false, required: ['nom', 'genre', 'taille', 'pos'],
    properties: {
      nom: texte('Nom clair en français, par exemple « Côté gauche »'),
      genre: { type: 'string', enum: ['panneau', 'barre', 'equipement'], description: 'panneau : découpé dans une plaque. barre : tasseau, latte ou profilé. equipement : objet acheté, jamais découpé (matelas, frigo).' },
      materiau: texte('Identifiant du matériau, obligatoire pour un panneau ou une barre'),
      taille: v3('Dimensions [x, y, z] en mm. L’épaisseur d’un panneau et la section d’une barre doivent être celles du matériau.'),
      pos: v3('Coin minimal [x, y, z] en mm, avant rotation'),
      axe: { type: 'string', enum: ['x', 'y', 'z'], description: 'Panneau : axe de son épaisseur. Barre : axe de sa longueur. Déduit de la taille quand c’est sans ambiguïté.' },
      rot: v3('Rotation [x, y, z] en degrés autour du centre de la pièce, 0 par défaut'),
      fil: { type: 'string', enum: ['libre', 'u', 'v'], description: 'Sens du veinage dans le plan (u, v) de la pièce' },
      decoupes: {
        type: 'array', maxItems: 50,
        description: 'Trous et entailles d’un panneau, dans son plan (u, v) : (z, y) si l’épaisseur est selon x, (x, z) selon y, (x, y) selon z. Origine au coin minimal de la pièce.',
        items: {
          type: 'object', additionalProperties: false, required: ['forme', 'u', 'v', 'l'],
          properties: {
            forme: { type: 'string', enum: ['rect', 'rond'] },
            u: { type: 'number', description: 'rect : coin minimal ; rond : centre' }, v: { type: 'number', description: 'rect : coin minimal ; rond : centre' },
            l: { type: 'number', description: 'rect : dimension selon u ; rond : diamètre' }, h: { type: 'number', description: 'rect : dimension selon v' },
          },
        },
      },
      couleur: texte('Équipement seulement : couleur #rrggbb'),
      poids: { type: 'number', description: 'Équipement seulement : poids en kg' },
    },
  },
}
const QUINCAILLERIE = {
  type: 'array', maxItems: 100, description: 'Articles à acheter : vis, charnières, glissières…',
  items: { type: 'object', additionalProperties: false, required: ['nom', 'quantite'], properties: { nom: texte('Article'), quantite: { type: 'number' } } },
}
const OUVERTURES = {
  type: 'array', maxItems: 50,
  description: 'Portes, couvercles et tiroirs qui s’ouvrent dans l’application. Remplace toutes les ouvertures du meuble ; une liste vide les retire.',
  items: {
    type: 'object', additionalProperties: false, required: ['nom', 'sens', 'pieces'],
    properties: {
      nom: texte('Par exemple « Porte gauche » ou « Tiroir 1 »'),
      sens: { type: 'string', enum: ['gauche', 'droite', 'haut', 'bas', 'tiroir'], description: 'Côté de la charnière vu de face : gauche, droite, haut (porte relevante, ou couvercle si la pièce est à plat) ou bas (abattant). tiroir : glisse vers l’avant.' },
      pieces: { type: 'array', items: { type: 'string' }, minItems: 1, description: 'Noms exacts des pièces qui bougent ensemble. Pour un tiroir : façade, côtés, avant, arrière et fond.' },
    },
  },
}
const outil = (name, title, description, properties = {}, required = [], lecture = false) => ({
  name, title, description, inputSchema: { type: 'object', properties, required, additionalProperties: false },
  annotations: { title, readOnlyHint: lecture, destructiveHint: false, openWorldHint: false },
})

const OUTILS = [
  outil('voir_amenagement', 'Voir l’aménagement', 'Donne le projet ouvert et la liste des projets, le véhicule et ses cotes intérieures, les meubles posés, ceux de la bibliothèque de l’utilisateur, les matériaux disponibles, les problèmes de placement et la vérification du projet (portes, passages, gaz, aération, eau). À appeler en premier.', {}, [], true),
  outil('ouvrir_projet', 'Ouvrir un projet', 'Ouvre un projet de la liste donnée par voir_amenagement. Le projet en cours est enregistré avant. À utiliser quand aucun projet n’est ouvert ou quand l’utilisateur nomme un autre projet.', { id: texte('Identifiant du projet') }, ['id']),
  outil('lister_modeles', 'Lister les meubles prêts', 'Liste les modèles paramétrables fournis avec l’application : dimensions limites et options.', {}, [], true),
  outil('lire_meuble', 'Lire un meuble', 'Renvoie toutes les pièces d’un meuble posé, de la bibliothèque ou d’un modèle prêt, avec une image.', { id: texte('Identifiant du meuble') }, ['id'], true),
  outil('voir_image', 'Voir une image', 'Image 3D d’un meuble, ou de tout l’aménagement si aucun identifiant n’est donné.', {
    id: texte('Identifiant du meuble'), vue: { type: 'string', enum: ['avant', 'arriere', 'dessus'], description: 'Par défaut : avant (trois quarts)' },
    ouvert: { type: 'boolean', description: 'Vrai pour montrer portes, tiroirs et lits ouverts' },
  }, [], true),
  outil('creer_meuble', 'Créer un meuble', 'Crée un meuble sur mesure, pièce par pièce. Renvoie une image et les anomalies à corriger.', {
    nom: texte('Nom du meuble'), pieces: PIECES, ouvertures: OUVERTURES, quincaillerie: QUINCAILLERIE, destination: DESTINATION, position: POSITION, rotation: ROTATION,
  }, ['nom', 'pieces']),
  outil('creer_depuis_modele', 'Créer depuis un meuble prêt', 'Crée un meuble à partir d’un modèle prêt (voir lister_modeles). À préférer quand un modèle correspond : ses options restent réglables dans l’application.', {
    modele: texte('Identifiant du modèle'), nom: texte('Nom du meuble'), taille: v3('Largeur, hauteur, profondeur en mm'),
    options: { type: 'object', additionalProperties: { type: 'number' }, description: 'Options du modèle, par leur clé' },
    materiaux: CHOIX_MATERIAUX, destination: DESTINATION, position: POSITION, rotation: ROTATION,
  }, ['modele']),
  outil('modifier_meuble', 'Modifier un meuble', 'Modifie un meuble posé ou de la bibliothèque. « pieces » remplace toute la liste des pièces, et les ouvertures suivent les pièces de même nom ; « taille » étire le meuble en gardant les épaisseurs.', {
    id: texte('Identifiant du meuble'), nom: texte('Nouveau nom'), taille: v3('Largeur, hauteur, profondeur en mm'), pieces: PIECES, ouvertures: OUVERTURES, quincaillerie: QUINCAILLERIE,
    options: { type: 'object', additionalProperties: { type: 'number' }, description: 'Pour un meuble qui suit encore un modèle prêt' }, materiaux: CHOIX_MATERIAUX,
  }, ['id']),
  outil('placer_meuble', 'Placer un meuble', 'Pose dans le véhicule un meuble de la bibliothèque, ou déplace un meuble déjà posé.', { id: texte('Identifiant du meuble'), position: POSITION, rotation: ROTATION }, ['id']),
  outil('retirer_du_vehicule', 'Retirer du véhicule', 'Retire un meuble posé dans le véhicule. La bibliothèque n’est pas touchée, et l’utilisateur peut annuler avec Ctrl+Z.', { id: texte('Identifiant du meuble posé') }, ['id']),
  outil('ajouter_materiau', 'Ajouter un matériau', 'Ajoute un matériau absent de la liste, seulement si l’utilisateur en demande un.', {
    nom: texte('Nom, avec l’épaisseur ou la section'), genre: { type: 'string', enum: ['panneau', 'barre'] },
    epaisseur: { type: 'number', description: 'Panneau : épaisseur. Barre : petit côté de la section.' },
    largeur: { type: 'number', description: 'Panneau : largeur du format vendu. Barre : grand côté de la section.' },
    longueur: { type: 'number', description: 'Longueur vendue' }, densite: { type: 'number', description: 'kg/m³' },
    couleur: texte('#rrggbb'), fil: { type: 'boolean', description: 'Vrai si le décor impose le sens des pièces' },
  }, ['nom', 'genre', 'epaisseur', 'largeur', 'longueur', 'densite']),
]

const CONSIGNES = `Atelier Van est l'application de l'utilisateur pour concevoir l'aménagement de son van. Ces outils agissent en direct dans la fenêtre ouverte.
Toutes les longueurs sont en millimètres.
Repère d'un meuble : x = largeur, de gauche à droite vu de face ; y = hauteur ; z = profondeur, façade vers +z ; origine au coin bas arrière gauche.
Repère du véhicule : origine au centre du plancher de chargement, y vers le haut, +z vers l'avant du véhicule, +x vers le côté gauche (conducteur en France), -x vers le côté droit.
L'utilisateur peut avoir plusieurs projets, un par véhicule ou par essai. voir_amenagement dit lequel est ouvert : tes meubles vont dans celui-là. Si aucun n'est ouvert ou s'il parle d'un autre, ouvre le bon avec ouvrir_projet ; en cas de doute, demande-lui.
Méthode : appelle voir_amenagement, puis pars d'un modèle prêt s'il convient, sinon décris chaque pièce. Les pièces se touchent sans se chevaucher : une tablette entre deux côtés mesure la largeur moins deux épaisseurs. Laisse 2 mm de jeu autour des portes et façades, et 13 mm de chaque côté d'un tiroir pour les glissières. Déclare dans « ouvertures » chaque porte, couvercle et tiroir, et vérifie-les avec voir_image et ouvert à vrai. Compte la quincaillerie.
Fenêtre, store, lanterneau, galerie, barres et panneaux solaires se posent dehors : l'application les colle d'elle-même au toit ou au flanc. Pour une fenêtre ou un store, la rotation choisit le côté : 90 = gauche (+x), 270 = droite (-x), 180 = arrière.
Regarde l'image renvoyée et corrige les anomalies avant d'annoncer que c'est fait. Si l'utilisateur ne donne pas une cote, choisis une valeur usuelle qui tient dans son véhicule et dis-la-lui.
Certaines cotes de véhicule sont estimées : rappelle de les mesurer avant de couper.`

module.exports = { OUTILS, CONSIGNES }
