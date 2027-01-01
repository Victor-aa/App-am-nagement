// Équipements achetés : électricité, cuisine, eau, chauffage. Chacun apporte ses câbles, fusibles et tuyaux à la liste de courses.
import { BORDS } from './fenetres'
import type { Contexte, ModeleMeuble, Parametre, Variante } from './meublesPrets'
import type { Aeration, V3 } from './types'

/** Sections de câble (mm²) et calibres de fusible (A) courants. */
const SECTIONS = [1.5, 2.5, 4, 6, 10, 16, 25, 35, 50]
const CALIBRES = [2, 3, 5, 7.5, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100, 125, 150, 200]
/** Chute de tension admise : 2,5 % de 12 V. */
const CHUTE = 0.3
const CUIVRE = 0.017
/** Câble du panneau solaire au régulateur, en mm². */
export const SECTION_PANNEAU = 6

export const calibreFusible = (amperes: number) => CALIBRES.find((c) => c >= amperes * 1.25) ?? CALIBRES[CALIBRES.length - 1]

/** Volts perdus dans un câble, aller et retour. */
export const chuteCable = (amperes: number, metres: number, section: number) => (2 * metres * amperes * CUIVRE) / section

/** Section pour un courant et une longueur aller en mètres : 3 A par mm² au plus, et 2,5 % de chute, aller et retour. */
export const sectionCable = (amperes: number, metres: number) =>
  SECTIONS.find((s) => s >= amperes / 3 && chuteCable(amperes, metres, s) <= CHUTE) ?? SECTIONS[SECTIONS.length - 1]

const fr = (n: number) => String(n).replace('.', ',')
export const nomCable = (section: number) => `Câble souple 12 V ${fr(section)} mm²`
export const nomFusible = (calibre: number) =>
  calibre <= 25 ? `Fusible lame ${fr(calibre)} A` : `Fusible ${calibre <= 100 ? 'MIDI' : 'MEGA'} ${calibre} A avec porte-fusible`

/** Courant pour lequel sont comptés le câble et le fusible d'une batterie : une petite ne donne pas plus que sa capacité en une heure. */
export const amperesBatterie = (ah: number) => Math.min(100, ah)

/** Courant de chaque appareil, reconnu par son nom ; `fusible` quand le fabricant en impose un. La liste de courses et le schéma électrique partent d'ici. */
const COURANTS: { motif: RegExp; amperes: number | ((n: number) => number); fusible?: number }[] = [
  { motif: /^batterie(?:.*?(\d+) ?Ah)?/i, amperes: (ah) => amperesBatterie(ah || 100) },
  { motif: /^tableau 12 ?V/i, amperes: 30 },
  { motif: /^chargeur en roulant/i, amperes: 40, fusible: 60 },
  { motif: /^régulateur solaire.*\/(\d+)/i, amperes: (a) => a },
  { motif: /^chargeur secteur.*?(\d+) A$/i, amperes: (a) => a },
  // Rendement de 85 % sous 12 V.
  { motif: /^convertisseur.*?(\d+) ?W/i, amperes: (w) => w / 12 / 0.85 },
  { motif: /^prise allume-cigare/i, amperes: 10 },
  { motif: /^prise usb/i, amperes: 4 },
  { motif: /^spot led/i, amperes: 0.5 },
  { motif: /^(réfrigérateur|frigo|glacière)/i, amperes: 5 },
  { motif: /^(pompe à eau|robinet.* et pompe)/i, amperes: 6 },
  { motif: /^chauffe-eau/i, amperes: 200 / 12 },
  { motif: /^chauffage/i, amperes: 10 },
]
export function courantDe(nom: string): { amperes: number; fusible: number } | null {
  for (const c of COURANTS) {
    const m = c.motif.exec(nom)
    if (!m) continue
    const amperes = typeof c.amperes === 'number' ? c.amperes : c.amperes(Number(m[1] ?? 0))
    return { amperes, fusible: c.fusible ?? calibreFusible(amperes) }
  }
  return null
}

/** Le circuit 12 V de l'appareil qu'on vient de poser : câble rouge et noir sur la longueur choisie, et son fusible. */
function circuit(c: Contexte, fusibles = 1) {
  const { amperes, fusible } = courantDe(c.pieces[c.pieces.length - 1].nom)!
  const metres = c.param('cable')
  if (metres) c.quinc(nomCable(sectionCable(amperes, metres)), Math.ceil(2 * metres))
  c.quinc(nomFusible(fusible), fusibles)
}

/** Un appareil acheté : un seul volume, que src/scene/appareils.ts dessine d'après `dessin`. */
function objet(c: Contexte, nom: string, dessin: string, couleur: string) {
  c.equipement(nom, [c.L, c.H, c.P], [0, 0, 0], couleur, c.param('poids'))
  c.pieces[c.pieces.length - 1].dessin = dessin
}

const q = (cle: string, nom: string, min: number, max: number, defaut: number, pas: number, unite: string): Parametre => ({ cle, nom, min, max, defaut, pas, unite })
const poids = (kg: number, nom = 'Poids') => q('poids', nom, 0, 200, kg, 0.1, 'kg')
const litres = (defaut: number, max: number, volume: number): Parametre => ({ ...q('litres', 'Contenance', 1, max, defaut, 1, 'L'), volume })
const choix = (cle: string, nom: string, defaut: number, ...noms: string[]): Parametre => ({ cle, nom, min: 0, max: noms.length - 1, defaut, pas: 1, choix: noms })
/** Modèle vendu : nom, largeur, hauteur et profondeur en mm, poids en kg, puis ses options. */
const v = (nom: string, L: number, H: number, P: number, kg: number, params: Record<string, number> = {}): Variante => ({ nom, taille: [L, H, P], params: { ...params, poids: kg } })
const cable = (m: number) => q('cable', 'Longueur du câble', 0, 15, m, 0.5, 'm')
const tuyau = (m: number) => q('tuyau', 'Longueur du tuyau', 0, 15, m, 0.5, 'm')

const RAISON = 'en dessous, aucun appareil ne tient : reporte la taille du tien'
type Description = Pick<ModeleMeuble, 'id' | 'nom' | 'categorie' | 'description' | 'taille' | 'params' | 'construire'> & Partial<ModeleMeuble>
// Tailles, poids et prix des modèles : relevés chez les vendeurs en décembre 2026, les pages sont citées dans prix.ts.
const eq = (d: Description): ModeleMeuble => ({ min: [20, 20, 20], max: [2000, 2000, 2000], raisons: [RAISON, RAISON, RAISON], ...d })

const AAOBOSI: [number, number, number] = [440, 257, 731]
const COTE_VENDUE = 'c’est la cote du modèle vendu, elle ne change pas'

const ELEC = 'Électricité', CUISINE = 'Cuisine', EAU = 'Eau', CHAUFFAGE = 'Chauffage et sécurité', DEHORS = 'Extérieur'
const TUYAU = 'Tuyau d’eau potable souple'
const fcapa = (c: Contexte, cle: string) => String(Math.round(c.param(cle) * 100) / 100).replace('.', ',')

const RESERVOIRS = [
  v('15 L, plat', 380, 140, 290, 2, { forme: 0, litres: 15 }), v('24 L, plat', 500, 120, 400, 2.5, { forme: 0, litres: 24 }),
  v('40 L, très plat', 990, 100, 400, 5.5, { forme: 0, litres: 40 }), v('45 L', 480, 260, 400, 4, { forme: 0, litres: 45 }),
  v('51 L, long', 705, 200, 405, 4.5, { forme: 0, litres: 51 }), v('64 L', 710, 260, 400, 5, { forme: 0, litres: 64 }),
  v('74 L', 700, 300, 400, 5.5, { forme: 0, litres: 74 }), v('96 L', 900, 300, 400, 6.5, { forme: 0, litres: 96 }), v('119 L', 880, 300, 500, 8, { forme: 0, litres: 119 }),
  v('53 L, rond (place de la roue de secours)', 620, 225, 620, 5.5, { forme: 1, litres: 53 }),
]
const reservoir = (id: string, nom: string, piece: string, description: string, couleur: string) => eq({
  id, nom, categorie: EAU, description, taille: [480, 260, 400], modeles: RESERVOIRS, mesure: 'litres',
  params: [litres(45, 600, 1), choix('forme', 'Forme', 0, 'Rectangulaire', 'Ronde'), poids(4, 'Poids vide')],
  construire(c) { const rond = c.param('forme'); objet(c, `${piece}${rond ? ' rond' : ''} ${c.param('litres')} L`, rond ? 'reservoir-rond' : 'reservoir', couleur) },
})

const JERRICANS: [string, string, string][] = [['À poignée', 'à poignée', 'jerrican'], ['Plat', 'plat', 'jerrican-plat'], ['À robinet', 'à robinet', 'jerrican-robinet'], ['Souple, pliable', 'souple', 'bidon-souple']]
const RECHAUDS: [string, string, string][] = [['1 feu, rond', 'Réchaud 1 feu rond', 'rechaud-rond'], ['1 feu, à cartouche', 'Réchaud 1 feu à cartouche', 'rechaud-cartouche'], ['2 feux', 'Réchaud 2 feux', 'rechaud'], ['2 feux, pliable', 'Réchaud 2 feux pliable', 'rechaud-pliable']]
const BOUTEILLES: [string, string][] = [['Petite, à poignée', 'bouteille-petite'], ['Grande, à collerette', 'bouteille'], ['Cube', 'bouteille-cube']]

const metres = (mm: number) => (Math.round(mm / 10) / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2 })
/** Fenêtres vendues par leur découpe ; une vitre collée, par son verre. */
const FENETRES: [string, string][] = [['Fenêtre projetable', 'fenetre-projetable'], ['Fenêtre coulissante', 'fenetre-coulissante'], ['Vitre collée', 'fenetre-collee']]
const fenetre = (genre: number, l: number, h: number, kg: number, dehors?: [number, number]) => {
  const b = genre === 2 ? 0 : BORDS[FENETRES[genre][1]]
  return v(`${['Projetable', 'Coulissante', 'Fixe, collée'][genre]}, ${l} × ${h}`, dehors?.[0] ?? l + b, dehors?.[1] ?? h + b, [24, 24, 8][genre], kg, { genre })
}
/** Longueur du coffre et avancée de la toile. */
const store = (genre: number, L: number, avancee: number, kg: number) => v(`${metres(L)} m, ${genre ? 'léger, ' : ''}avancée ${metres(avancee)} m`, L, genre ? 80 : 120, 95, kg, { genre, avancee })

/** Caisson du compresseur de la glacière à tiroir, derrière la caisse : plan coté du D31 (734 de long, dont 569 de caisse) ; hauteur relevée sur les photos. */
export const CAISSON_FROID = { largeur: 351, hauteur: 215, profondeur: 165 }
/** Ses grilles sont sur les deux flancs du caisson. Derrière, le dos est plein, mais la notice demande de l'espace autour de tout le caisson. */
function aerationTiroirFroid([L]: V3): Aeration {
  const { largeur: l, hauteur: h, profondeur: p } = CAISSON_FROID, x0 = (L - l) / 2, x1 = x0 + l
  return {
    mini: 50, conseil: 100,
    source: 'Repère : la notice de l’Airxcel D31, un appareil presque identique, demande au moins 5 à 10 cm autour du compresseur. AAOBOSI ne publie pas la sienne : vérifie dans celle livrée avec l’appareil.',
    grilles: [
      { nom: 'Derrière', axe: 2, signe: -1, min: [x0, 0, 0], max: [x1, h, 0] },
      { nom: 'Côté gauche', axe: 0, signe: -1, min: [x0, 0, 0], max: [x0, h, p] },
      { nom: 'Côté droit', axe: 0, signe: 1, min: [x1, 0, 0], max: [x1, h, p] },
    ],
  }
}

export const EQUIPEMENTS: ModeleMeuble[] = [
  eq({
    id: 'eqbatterie', nom: 'Batterie auxiliaire', categorie: ELEC, description: 'Lithium, de 20 à 300 Ah, avec coupe-batterie et fusible principal',
    taille: [278, 190, 175], params: [q('capacite', 'Capacité', 5, 600, 100, 10, 'Ah'), cable(1), poids(10.3)], mesure: 'capacite',
    modeles: [
      v('20 Ah', 182, 165, 77, 2.9, { capacite: 20 }), v('50 Ah', 199, 188, 147, 7, { capacite: 50 }), v('100 Ah', 278, 190, 175, 10.3, { capacite: 100 }),
      v('150 Ah', 352, 189, 174, 13.7, { capacite: 150 }), v('200 Ah', 341, 235, 160, 18.4, { capacite: 200 }), v('300 Ah', 447, 206, 205, 29, { capacite: 300 }),
    ],
    construire(c) {
      objet(c, `Batterie lithium ${c.param('capacite')} Ah`, 'batterie', '#3e4a4d')
      circuit(c)
      c.quinc('Coupe-batterie', 1)
    },
  }),
  eq({
    id: 'eqtableau', nom: 'Tableau électrique 12 V', categorie: ELEC, description: 'Interrupteurs et boîte à fusibles pour tous les appareils', poseHauteur: 700,
    taille: [180, 130, 80], params: [cable(2), poids(1)],
    construire(c) {
      objet(c, 'Tableau 12 V à 6 interrupteurs', 'tableau', '#2f3a3c')
      circuit(c)
      c.quinc('Boîte à fusibles 6 départs', 1)
    },
  }),
  eq({
    id: 'eqdcdc', nom: 'Chargeur en roulant', categorie: ELEC, description: 'Recharge la batterie avec l’alternateur, 12 V 30 A', poseHauteur: 300,
    taille: [186, 130, 70], params: [cable(3), poids(1.8)],
    construire(c) {
      objet(c, 'Chargeur en roulant DC-DC 30 A', 'boitier', '#35424a')
      // Un fusible à chaque bout : les deux batteries peuvent alimenter un court-circuit.
      circuit(c, 2)
    },
  }),
  eq({
    id: 'eqsolaire', nom: 'Panneau solaire', categorie: ELEC, description: 'De 75 à 300 W, se pose sur le toit du véhicule', toit: true, auCentre: true,
    taille: [515, 54, 1665], params: [q('puissance', 'Puissance', 50, 300, 170, 10, 'W'), poids(10)], mesure: 'puissance',
    modeles: [
      v('75 W', 535, 50, 740, 6.3, { puissance: 75 }), v('100 W', 460, 41, 1135, 6.2, { puissance: 100 }), v('120 W', 580, 41, 1065, 7.7, { puissance: 120 }), v('150 W', 560, 35, 1310, 8.2, { puissance: 150 }),
      v('170 W, étroit', 515, 54, 1665, 10, { puissance: 170 }), v('200 W', 580, 41, 1740, 12.6, { puissance: 200 }), v('220 W', 680, 54, 1665, 12.9, { puissance: 220 }),
      v('285 W', 750, 35, 1900, 15.7, { puissance: 285 }), v('300 W', 885, 54, 1695, 16.6, { puissance: 300 }),
    ],
    construire(c) {
      objet(c, `Panneau solaire ${c.param('puissance')} W`, 'panneau', '#17233a')
      c.quinc('Kit de cornières pour panneau solaire', 1)
      c.quinc('Passe-toit étanche', 1)
    },
  }),
  eq({
    id: 'eqmppt', nom: 'Régulateur solaire', categorie: ELEC, description: 'Entre le panneau solaire et la batterie, type MPPT', poseHauteur: 300,
    taille: [100, 113, 40], params: [q('puissance', 'Puissance des panneaux', 50, 440, 220, 10, 'W'), cable(2), q('solaire', 'Câble jusqu’au panneau', 0, 15, 4, 0.5, 'm'), poids(0.5)], mesure: 'puissance',
    modeles: [v('15 A, jusqu’à 220 W', 100, 113, 40, 0.5, { puissance: 220 }), v('20 A, jusqu’à 290 W', 100, 113, 60, 0.7, { puissance: 290 }), v('30 A, jusqu’à 440 W', 186, 130, 70, 1.3, { puissance: 440 })],
    construire(c) {
      const w = c.param('puissance'), nom = w <= 220 ? '75/15' : w <= 290 ? '100/20' : '100/30'
      objet(c, `Régulateur solaire MPPT ${nom}`, 'boitier', '#35424a')
      circuit(c)
      if (c.param('solaire')) c.quinc(nomCable(SECTION_PANNEAU), Math.ceil(2 * c.param('solaire')))
    },
  }),
  eq({
    id: 'eqchargeur', nom: 'Chargeur secteur 230 V', categorie: ELEC, description: 'Recharge sur une borne de camping, avec prise extérieure et protection', poseHauteur: 300,
    taille: [235, 108, 65], params: [q('amperes', 'Courant de charge', 1, 30, 15, 1, 'A'), cable(1), poids(1.3)], mesure: 'amperes',
    modeles: [v('5 A', 182, 81, 45, 0.9, { amperes: 5 }), v('10 A', 190, 105, 60, 0.9, { amperes: 10 }), v('15 A', 235, 108, 65, 1.3, { amperes: 15 }), v('25 A', 240, 140, 75, 1.9, { amperes: 25 })],
    construire(c) {
      objet(c, `Chargeur secteur 230 V ${c.param('amperes')} A`, 'boitier', '#35424a')
      circuit(c)
      c.quinc('Kit prise extérieure 230 V et différentiel 30 mA', 1)
    },
  }),
  eq({
    id: 'eqconvertisseur', nom: 'Convertisseur 230 V', categorie: ELEC, description: 'Fabrique du 230 V à partir de la batterie ; indispensable pour une prise 230 V', poseHauteur: 100,
    taille: [210, 52, 120], params: [q('puissance', 'Puissance', 200, 1000, 300, 50, 'W'), cable(1), poids(1.1)], mesure: 'puissance',
    modeles: [v('300 W, pour un ordinateur', 210, 52, 120, 1.1, { puissance: 300 }), v('650 W', 325, 105, 230, 5.5, { puissance: 650 }), v('1000 W', 362, 117, 232, 7.4, { puissance: 1000 })],
    construire(c) {
      objet(c, `Convertisseur pur sinus ${c.param('puissance')} W`, 'convertisseur', '#3e4a4d')
      circuit(c)
    },
  }),
  eq({
    id: 'eqprise230', nom: 'Prise 230 V', categorie: ELEC, description: 'Pour brancher un ordinateur par exemple ; elle a besoin d’un convertisseur', poseHauteur: 700,
    taille: [80, 80, 45], params: [q('cable', 'Câble jusqu’au convertisseur', 0, 15, 2, 0.5, 'm'), poids(0.1)],
    construire(c) {
      objet(c, 'Prise 230 V', 'prise', '#f1f0eb')
      if (c.param('cable')) c.quinc('Câble souple 230 V 3 × 1,5 mm²', Math.ceil(c.param('cable')))
    },
  }),
  eq({
    id: 'eqallumecigare', nom: 'Prise allume-cigare 12 V', categorie: ELEC, description: 'Pour une glacière ou un accessoire de voiture, 10 A', poseHauteur: 700,
    taille: [60, 60, 45], params: [cable(3), poids(0.1)],
    construire(c) {
      objet(c, 'Prise allume-cigare 12 V', 'prise', '#2f3a3c')
      circuit(c)
    },
  }),
  eq({
    id: 'equsb', nom: 'Prise USB 12 V', categorie: ELEC, description: 'Recharge de téléphone, USB-A et USB-C', poseHauteur: 700,
    taille: [60, 60, 45], params: [cable(3), poids(0.1)],
    construire(c) {
      objet(c, 'Prise USB-A et USB-C 12 V', 'prise', '#2f3a3c')
      circuit(c)
    },
  }),
  eq({
    id: 'eqspot', nom: 'Spot LED', categorie: ELEC, description: 'Éclairage 12 V à fixer sous le plafond', poseHauteur: 5000,
    taille: [70, 20, 70], params: [cable(3), poids(0.1)],
    construire(c) {
      objet(c, 'Spot LED 12 V', 'spot', '#c9d0cf')
      circuit(c)
    },
  }),

  eq({
    id: 'eqfrigo', nom: 'Réfrigérateur à compression', categorie: CUISINE, description: '50 ou 90 litres, 12 V',
    taille: [380, 532, 482], params: [litres(50, 200, 0.51), cable(3), poids(18)], mesure: 'litres',
    modeles: [v('50 L', 380, 532, 482, 18, { litres: 50 }), v('90 L', 419, 976, 485, 24, { litres: 90 })],
    construire(c) {
      objet(c, `Réfrigérateur à compression ${c.param('litres')} L`, 'frigo', '#5b686b')
      circuit(c)
    },
  }),
  eq({
    id: 'eqglaciere', nom: 'Glacière', categorie: CUISINE, description: 'Glacière à compression 12 V, de 20 à 75 litres',
    taille: [540, 455, 379], mesure: 'litres',
    params: [litres(35, 150, 0.38), { ...choix('branchement', 'Branchement', 1, 'Câble direct', 'Prise allume-cigare'), ancien: 0 }, cable(3), poids(12)],
    modeles: [
      v('20 L', 585, 292, 335, 11, { litres: 20 }), v('25 L', 480, 425, 329, 10.5, { litres: 25 }), v('35 L', 540, 455, 379, 12, { litres: 35 }), v('45 L, deux bacs', 600, 506, 400, 17, { litres: 45 }),
      v('50 L', 610, 550, 370, 14.7, { litres: 50 }), v('75 L, deux bacs', 892, 472, 495, 27.8, { litres: 75 }),
    ],
    construire(c) {
      objet(c, `Glacière à compression ${c.param('litres')} L`, 'glaciere', '#8c9a9c')
      // Sur l'allume-cigare, le câble et le fusible sont ceux de la prise.
      if (!c.param('branchement')) circuit(c)
    },
  }),
  // Référence D31A. Cotes de la fiche énergie du fabricant (440 × 257 × 730) et de l'annonce (439 × 248 × 731) : la plus grande de chaque est gardée,
  // pour que l'emplacement prévu suffise dans les deux cas. Poids : fiche du vendeur. Intérieur du bac : 327 × 149 × 444. Course du tiroir estimée sur les photos.
  eq({
    id: 'eqglacieretiroir', nom: 'Glacière tiroir AAOBOSI 31 L', categorie: CUISINE, description: 'Glacière à compression 12 V qui s’ouvre comme un tiroir ; 31 litres annoncés, 24 sur l’étiquette énergie',
    taille: AAOBOSI, min: AAOBOSI, max: AAOBOSI, raisons: [COTE_VENDUE, COTE_VENDUE, COTE_VENDUE],
    params: [choix('branchement', 'Branchement', 1, 'Câble direct', 'Prise allume-cigare'), cable(3), poids(19.5)],
    aeration: aerationTiroirFroid,
    construire(c) {
      const noir = '#1b1d1f', face = 34, bandeau = 44, bac = 470, bord = 5, tole = 13, dos = c.P - face - bac - 5, zf = c.P - face
      const piece = (nom: string, taille: [number, number, number], pos: [number, number, number], dessin: string, kg = 0, compris = true) => { c.equipement(nom, taille, pos, noir, kg, compris); c.pieces[c.pieces.length - 1].dessin = dessin }
      piece('Glacière tiroir AAOBOSI 31 L', [c.L - 2 * bord, c.H, dos], [bord, 0, 0], 'tiroir-froid-dos', c.param('poids'), false)
      // Sur l'allume-cigare, le câble et le fusible sont ceux de la prise.
      if (!c.param('branchement')) circuit(c)
      const h = c.H - bandeau
      piece('Dessus et commandes', [c.L, bandeau, c.P - dos], [0, h, dos], 'tiroir-froid-dessus')
      piece('Dessous', [c.L - 2 * bord, 8, zf - dos], [bord, 0, dos], 'tiroir-froid-tole')
      for (const [cote, x] of [['gauche', bord], ['droit', c.L - bord - tole]] as const) piece(`Côté ${cote}`, [tole, h - 8, zf - dos], [x, 8, dos], 'tiroir-froid-tole')
      const mobiles = c.groupe(() => {
        piece('Façade du tiroir', [c.L, h - 3, face], [0, 0, zf], 'tiroir-froid-facade')
        piece('Bac', [c.L - 2 * (bord + tole + 2), 190, bac], [bord + tole + 2, 12, zf - bac], 'tiroir-froid-bac')
      })
      c.ouverture('Tiroir', 'tiroir', [{ pieces: mobiles, type: 'glisser', axe: 2, pivot: [0, 0, 0], valeur: 440, de: 0, a: 1 }])
    },
  }),
  eq({
    id: 'eqrechaud', nom: 'Réchaud', categorie: CUISINE, description: 'Réchaud à gaz portable, 1 ou 2 feux', poseHauteur: 0,
    taille: [600, 80, 310], params: [choix('forme', 'Type', 2, ...RECHAUDS.map((r) => r[0])), poids(1.7)],
    modeles: [v('1 feu, rond', 210, 50, 210, 0.5, { forme: 0 }), v('1 feu, à cartouche longue', 340, 115, 280, 1.1, { forme: 1 }), v('2 feux', 600, 80, 310, 1.7, { forme: 2 }), v('2 feux, pliable', 480, 100, 220, 2.6, { forme: 3 })],
    construire(c) { const [, nom, dessin] = RECHAUDS[c.param('forme')]; objet(c, nom, dessin, '#4a5557') },
  }),
  eq({
    id: 'eqplaque', nom: 'Plaque de cuisson gaz', categorie: CUISINE, description: '1, 2 ou 3 feux, à encastrer dans un plan de travail',
    taille: [530, 100, 326], params: [q('feux', 'Nombre de feux', 1, 3, 2, 1, ''), poids(5)], mesure: 'feux',
    modeles: [v('1 feu', 352, 119, 322, 3.5, { feux: 1 }), v('2 feux', 530, 100, 326, 5, { feux: 2 }), v('3 feux', 570, 115, 450, 7, { feux: 3 })],
    construire(c) { const n = c.param('feux'); objet(c, `Plaque de cuisson gaz ${n} ${n > 1 ? 'feux' : 'feu'}`, `plaque-${n}`, '#aab4b6') },
  }),
  eq({
    id: 'eqcartouche', nom: 'Cartouche de gaz', categorie: CUISINE, description: 'Petite cartouche jetable de 100 à 450 g, pour un réchaud portable',
    taille: [107, 84, 107], params: [q('gaz', 'Gaz contenu', 50, 1000, 230, 10, 'g'), choix('forme', 'Type', 0, 'À visser', 'Longue, à encliqueter'), poids(0.4)], mesure: 'gaz',
    modeles: [v('100 g', 90, 70, 90, 0.2, { forme: 0, gaz: 100 }), v('230 g', 107, 84, 107, 0.4, { forme: 0, gaz: 230 }), v('450 g', 107, 137, 107, 0.7, { forme: 0, gaz: 450 }), v('220 g, longue', 71, 203, 71, 0.4, { forme: 1, gaz: 220 })],
    construire(c) { const longue = c.param('forme'); objet(c, `Cartouche de gaz ${longue ? 'longue' : 'à visser'} ${c.param('gaz')} g`, longue ? 'cartouche-longue' : 'cartouche', '#5d7f8c') },
  }),
  eq({
    id: 'eqgaz', nom: 'Bouteille de gaz', categorie: CUISINE, description: 'Bouteille rechargeable de 0,4 à 13 kg, avec détendeur et tuyau',
    taille: [202, 250, 202], params: [q('gaz', 'Gaz contenu', 0.4, 13, 2.75, 0.05, 'kg'), choix('forme', 'Forme', 0, ...BOUTEILLES.map((b) => b[0])), poids(6.2, 'Poids pleine')], mesure: 'gaz',
    modeles: [
      v('0,4 kg', 110, 161, 110, 1.4, { forme: 0, gaz: 0.4 }), v('1,8 kg', 202, 188, 202, 4.7, { forme: 0, gaz: 1.8 }), v('2,75 kg', 202, 250, 202, 6.2, { forme: 0, gaz: 2.75 }),
      v('6 kg', 310, 310, 310, 13, { forme: 1, gaz: 6 }), v('6 kg, cube', 280, 350, 280, 13, { forme: 2, gaz: 6 }), v('13 kg', 300, 580, 300, 25, { forme: 1, gaz: 13 }),
    ],
    construire(c) {
      objet(c, `Bouteille de gaz butane ${fcapa(c, 'gaz')} kg, recharge`, BOUTEILLES[c.param('forme')][1], '#5d7f8c')
      c.quinc('Détendeur butane 28 mbar', 1)
      c.quinc('Tuyau de gaz 1,5 m', 1)
    },
  }),

  eq({
    id: 'eqjerrican', nom: 'Jerrican d’eau', categorie: EAU, description: 'De 5 à 30 litres : à poignée, plat, à robinet ou souple',
    taille: [285, 305, 170], mesure: 'litres',
    params: [litres(10, 60, 0.68), choix('forme', 'Forme', 0, ...JERRICANS.map((j) => j[0])), choix('usee', 'Contenu', 0, 'Eau propre', 'Eaux usées'), poids(0.6, 'Poids vide')],
    modeles: [
      v('5 L, à poignée', 250, 260, 110, 0.3, { forme: 0, litres: 5 }), v('10 L, à poignée', 285, 305, 170, 0.6, { forme: 0, litres: 10 }), v('13 L, à poignée', 280, 350, 170, 0.7, { forme: 0, litres: 13 }),
      v('16 L, à poignée', 280, 410, 170, 0.8, { forme: 0, litres: 16 }), v('19 L, à poignée', 280, 460, 170, 0.9, { forme: 0, litres: 19 }), v('20 L, large', 290, 400, 260, 1, { forme: 0, litres: 20 }), v('30 L, large', 290, 540, 260, 1.4, { forme: 0, litres: 30 }),
      v('12 L, plat', 420, 260, 120, 0.8, { forme: 1, litres: 12 }), v('13 L, très plat', 400, 360, 120, 0.9, { forme: 1, litres: 13 }), v('20 L, à robinet', 380, 380, 180, 0.7, { forme: 2, litres: 20 }),
      v('10 L, souple', 200, 200, 200, 0.2, { forme: 3, litres: 10 }), v('15 L, souple', 230, 230, 230, 0.2, { forme: 3, litres: 15 }), v('20 L, souple', 280, 280, 250, 0.3, { forme: 3, litres: 20 }),
    ],
    construire(c) {
      const [, nom, dessin] = JERRICANS[c.param('forme')], usee = c.param('usee')
      objet(c, `Jerrican ${nom} ${c.param('litres')} L ${usee ? 'eaux usées' : 'eau propre'}`, dessin, usee ? '#8d9793' : '#7fb0c9')
    },
  }),
  reservoir('eqeau', 'Réservoir d’eau', 'Réservoir d’eau', 'Eau propre, de 15 à 119 litres, rectangulaire ou rond', '#7fb0c9'),
  reservoir('eqeausale', 'Réservoir d’eaux usées', 'Réservoir d’eaux usées', 'Récupère l’eau de l’évier, de 15 à 119 litres', '#8d9793'),
  eq({
    id: 'eqpompe', nom: 'Pompe à eau', categorie: EAU, description: 'Pompe automatique 12 V, 7 litres par minute ; inutile si ton évier compte déjà la sienne',
    taille: [197, 112, 127], params: [cable(3), tuyau(3), poids(2)],
    construire(c) {
      objet(c, 'Pompe à eau 12 V', 'pompe', '#20292b')
      circuit(c)
      c.quinc(TUYAU, Math.ceil(c.param('tuyau')))
    },
  }),
  eq({
    id: 'eqdouchette', nom: 'Douchette', categorie: EAU, description: 'Coffret à encastrer avec flexible, dedans ou à l’arrière', poseHauteur: 500,
    taille: [150, 200, 90], params: [tuyau(2), poids(1)],
    construire(c) {
      objet(c, 'Douchette avec coffret et flexible', 'douchette', '#eef0ee')
      c.quinc(TUYAU, Math.ceil(c.param('tuyau')))
    },
  }),
  eq({
    id: 'eqchauffeeau', nom: 'Chauffe-eau', categorie: EAU, description: 'Ballon de 3, 6 ou 10 litres, 12 V 200 W',
    taille: [400, 290, 270], params: [litres(10, 30, 0.32), cable(3), tuyau(2), poids(6, 'Poids vide')], mesure: 'litres',
    modeles: [v('3 L, rond', 330, 160, 160, 1, { litres: 3 }), v('6 L', 330, 240, 230, 1.7, { litres: 6 }), v('10 L', 400, 290, 270, 6, { litres: 10 })],
    construire(c) {
      objet(c, `Chauffe-eau 12 V ${c.param('litres')} litres`, 'chauffe-eau', '#dfe5e4')
      circuit(c)
      c.quinc(TUYAU, Math.ceil(c.param('tuyau')))
    },
  }),

  eq({
    id: 'eqchauffage', nom: 'Chauffage', categorie: CHAUFFAGE, description: 'Chauffage à air au gazole, 2 ou 4 kW',
    taille: [310, 145, 119], params: [q('puissance', 'Puissance', 2, 4, 2, 2, 'kW'), cable(3), poids(2.9)], mesure: 'puissance',
    modeles: [v('2 kW', 310, 145, 119, 2.9, { puissance: 2 }), v('4 kW', 371, 140, 150, 4.6, { puissance: 4 })],
    construire(c) {
      objet(c, `Chauffage au gazole ${c.param('puissance')} kW`, 'chauffage', '#495355')
      circuit(c)
    },
  }),
  // Surfaces d'aération données par les vendeurs ; hauteur de l'aérateur et poids des trois articles estimés.
  eq({
    id: 'eqlanterneau', nom: 'Lanterneau', categorie: DEHORS, description: 'Fenêtre de toit 40 × 40 cm avec aération permanente', toit: true, auCentre: true,
    taille: [530, 90, 480], params: [q('aeration', 'Aération permanente', 0, 400, 80, 5, 'cm²'), poids(3)],
    construire(c) {
      const cadre = c.H * 0.4, b = Math.min(c.L, c.P) * 0.06
      c.equipement(`Lanterneau 40 × 40, aération ${c.param('aeration')} cm²`, [c.L, cadre, c.P], [0, 0, 0], '#e9ecea', c.param('poids'))
      c.pieces[0].dessin = 'lanterneau-cadre'
      const dome = c.groupe(() => c.equipement('Dôme', [c.L - 2 * b, c.H - cadre, c.P - 2 * b], [b, cadre, b], '#39454a', 0, true))
      c.pieces[1].dessin = 'dome'
      c.ouverture('Dôme', 'couvercle', [{ pieces: dome, type: 'tourner', axe: 0, pivot: [0, cadre, b], valeur: -45, de: 0, a: 1 }])
    },
  }),
  eq({
    id: 'eqaerateur', nom: 'Aérateur de toit', categorie: CHAUFFAGE, description: 'Petite aération permanente en forme de champignon', toit: true, auCentre: true,
    taille: [205, 40, 205], params: [q('aeration', 'Aération', 1, 400, 28, 1, 'cm²'), poids(0.3)],
    construire(c) { objet(c, `Aérateur de toit ${c.param('aeration')} cm²`, 'aerateur', '#e9ecea') },
  }),
  eq({
    id: 'eqgrille', nom: 'Grille d’aération', categorie: CHAUFFAGE, description: 'À poser à moins de 10 cm du plancher, pour l’air et le gaz', poseHauteur: 20,
    taille: [200, 100, 20], params: [q('aeration', 'Aération', 1, 400, 42, 1, 'cm²'), poids(0.1)],
    construire(c) { objet(c, `Grille d’aération ${c.param('aeration')} cm²`, 'grille-aeration', '#c9cfce') },
  }),
  eq({
    id: 'eqco', nom: 'Détecteur de monoxyde de carbone', categorie: CHAUFFAGE, description: 'Indispensable avec du gaz ou un chauffage', poseHauteur: 800,
    taille: [120, 70, 40], params: [poids(0.2)],
    construire(c) { objet(c, 'Détecteur de monoxyde de carbone', 'detecteur', '#eef0ee') },
  }),
  eq({
    id: 'eqfenetre', nom: 'Fenêtre', categorie: DEHORS, description: 'Projetable, coulissante ou fixe, sur un flanc ou une porte arrière', flanc: true,
    taille: [588, 493, 24], min: [200, 150, 5], max: [1550, 725, 60], params: [choix('genre', 'Type', 0, 'Projetable', 'Coulissante', 'Fixe, collée'), poids(4.5)],
    modeles: [
      fenetre(0, 280, 380, 2.9), fenetre(0, 490, 500, 4), fenetre(0, 560, 465, 4.5), fenetre(0, 700, 510, 4.8), fenetre(0, 750, 465, 4.8),
      fenetre(0, 818, 315, 4.6, [843, 343]), fenetre(0, 960, 450, 5.6), fenetre(0, 985, 465, 6.1),
      // Le vendeur ne donne pas le poids des coulissantes : 17 kg par m², comme les autres.
      fenetre(1, 500, 300, 2.6), fenetre(1, 600, 350, 3.6), fenetre(1, 700, 300, 3.6), fenetre(1, 800, 400, 5.4), fenetre(1, 1000, 500, 8.5), fenetre(1, 1500, 600, 15),
      fenetre(2, 826, 665, 5.3), fenetre(2, 1128, 665, 7.3), fenetre(2, 1360, 585, 8.5), fenetre(2, 1400, 665, 9),
    ],
    construire(c) {
      const g = c.param('genre'), [nom, dessin] = FENETRES[g], b = g === 2 ? 0 : BORDS[dessin], e = Math.min(8, c.P / 3)
      const piece = (n: string, taille: [number, number, number], pos: [number, number, number], d: string, kg = 0, compris = false) => { c.equipement(n, taille, pos, '#2b3236', kg, compris); c.pieces[c.pieces.length - 1].dessin = d }
      const titre = `${nom} ${c.L - b} × ${c.H - b} mm`
      if (g === 2) piece(titre, [c.L, c.H, c.P], [0, 0, 0], dessin, c.param('poids'))
      else if (g === 1) {
        // Un vantail fixe, l'autre glisse derrière lui.
        const t = b / 2 + 4, l = (c.L - 2 * t) / 2 + 12
        piece(titre, [c.L, c.H, c.P - e], [0, 0, e], dessin, c.param('poids'))
        const vantail = c.groupe(() => piece('Vantail coulissant', [l, c.H - 2 * t, e], [t, t, 0], 'vitre-coulissante', 0, true))
        c.ouverture('Vantail', 'couvercle', [{ pieces: vantail, type: 'glisser', axe: 0, pivot: [0, 0, 0], valeur: c.L - 2 * t - l, de: 0, a: 1 }])
      } else {
        piece(titre, [c.L, c.H, c.P - e], [0, 0, 0], dessin, c.param('poids'))
        const vitre = c.groupe(() => piece('Vitre', [c.L - 16, c.H - 16, e], [8, 8, c.P - e], 'vitre', 0, true))
        c.ouverture('Vitre', 'couvercle', [{ pieces: vitre, type: 'tourner', axe: 0, pivot: [0, c.H - 8, c.P - e], valeur: -50, de: 0, a: 1 }])
      }
      c.quinc(g === 2 ? 'Colle pour vitrage' : 'Mastic d’étanchéité', 1)
    },
  }),
  eq({
    id: 'eqstore', nom: 'Store', categorie: DEHORS, description: 'Fixé en haut d’un flanc, au-dessus de la porte latérale', flanc: true,
    taille: [2630, 120, 95], min: [1200, 60, 60], max: [4480, 200, 160],
    params: [choix('genre', 'Type', 0, 'Coffre rigide', 'Léger'), q('avancee', 'Avancée de la toile', 800, 3000, 2000, 50, 'mm'), poids(19.5)],
    modeles: [
      store(0, 1850, 1000, 11.5), store(0, 2310, 1500, 16.5), store(0, 2630, 2000, 19.5), store(0, 3080, 2500, 23), store(0, 3230, 2500, 23), store(0, 3480, 2500, 25), store(0, 3750, 2500, 26), store(0, 3980, 2500, 27), store(0, 4480, 2500, 29.5),
      store(1, 1830, 1800, 8.5), store(1, 2230, 2250, 10.5), store(1, 2530, 2250, 11.5), store(1, 2730, 2250, 13), store(1, 3030, 2250, 14),
    ],
    construire(c) {
      const e = 14, a = c.param('avancee')
      c.equipement(`Store ${c.param('genre') ? 'léger' : 'à coffre'} ${metres(c.L)} m`, [c.L, c.H, c.P - e], [0, 0, 0], '#e9ebea', c.param('poids'))
      c.pieces[0].dessin = 'store'
      const barre = c.groupe(() => c.equipement('Barre frontale', [c.L - 8, c.H - 12, e], [4, 6, c.P - e], '#e9ebea', 0, true))
      c.pieces[1].dessin = 'store-barre'
      c.ouverture('Store', 'couvercle', [{ pieces: barre, type: 'glisser', axe: 2, pivot: [0, 0, 0], valeur: a, de: 0, a: 1 }, { pieces: barre, type: 'glisser', axe: 1, pivot: [0, 0, 0], valeur: -Math.round(a * 0.14), de: 0, a: 1 }])
    },
  }),
  eq({
    id: 'eqgalerie', nom: 'Galerie de toit', categorie: DEHORS, description: 'Porte des panneaux solaires ou des bagages', toit: true, auCentre: true,
    taille: [1260, 127, 2300], min: [800, 60, 900], max: [1700, 250, 3600], params: [poids(25)],
    modeles: [v('Fourgonnette, 2,30 × 1,26 m', 1260, 127, 2300, 25), v('Fourgon, 2,97 × 1,57 m', 1565, 127, 2974, 31.5)],
    construire(c) { objet(c, `Galerie de toit ${Math.round(c.P / 10)} × ${Math.round(c.L / 10)} cm`, 'galerie', '#23282b') },
  }),
  eq({
    id: 'eqbarres', nom: 'Barres de toit', categorie: DEHORS, description: 'Deux barres, pour un panneau solaire ou des bagages', toit: true, auCentre: true,
    taille: [1260, 90, 1000], min: [800, 60, 400], max: [1700, 250, 2500], params: [poids(5.4)],
    construire(c) { objet(c, 'Barres de toit, la paire', 'barres', '#b9bfc2') },
  }),
  eq({
    id: 'eqsouple', nom: 'Panneau solaire souple', categorie: DEHORS, description: '100 W, collé sur le toit dont il suit la forme', toit: true, auCentre: true,
    taille: [570, 3, 1240], min: [300, 2, 400], params: [q('puissance', 'Puissance', 50, 300, 100, 10, 'W'), poids(1.8)],
    construire(c) { objet(c, `Panneau solaire souple ${c.param('puissance')} W`, 'panneau-souple', '#17233a'); c.quinc('Colle de carrosserie', 2); c.quinc('Passe-toit étanche', 1) },
  }),
]
