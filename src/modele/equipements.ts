// Équipements achetés : électricité, cuisine, eau, chauffage. Chacun apporte ses câbles, fusibles et tuyaux à la liste de courses.
import type { Contexte, ModeleMeuble, Parametre } from './meublesPrets'
import type { V3 } from './types'

/** Sections de câble (mm²) et calibres de fusible (A) courants. */
const SECTIONS = [1.5, 2.5, 4, 6, 10, 16, 25, 35, 50]
const CALIBRES = [2, 3, 5, 7.5, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100, 125, 150, 200]
/** Chute de tension admise : 2,5 % de 12 V. */
const CHUTE = 0.3
const CUIVRE = 0.017

export const calibreFusible = (amperes: number) => CALIBRES.find((c) => c >= amperes * 1.25) ?? CALIBRES[CALIBRES.length - 1]

/** Section pour un courant et une longueur aller en mètres : 3 A par mm² au plus, et 2,5 % de chute, aller et retour. */
export const sectionCable = (amperes: number, metres: number) =>
  SECTIONS.find((s) => s >= amperes / 3 && (2 * metres * amperes * CUIVRE) / s <= CHUTE) ?? SECTIONS[SECTIONS.length - 1]

const fr = (n: number) => String(n).replace('.', ',')
export const nomCable = (section: number) => `Câble souple 12 V ${fr(section)} mm²`
export const nomFusible = (calibre: number) =>
  calibre <= 25 ? `Fusible lame ${fr(calibre)} A` : `Fusible ${calibre <= 100 ? 'MIDI' : 'MEGA'} ${calibre} A avec porte-fusible`

/** Un circuit 12 V : câble rouge et noir sur la longueur choisie, et son fusible. */
function circuit(c: Contexte, amperes: number, o: { fusible?: number; fusibles?: number } = {}) {
  const metres = c.param('cable')
  if (metres) c.quinc(nomCable(sectionCable(amperes, metres)), Math.ceil(2 * metres))
  c.quinc(nomFusible(o.fusible ?? calibreFusible(amperes)), o.fusibles ?? 1)
}

/** Volume en parts de l'encombrement : coin minimal puis coin maximal, et couleur. */
type Volume = [string, V3, V3, string]
function objet(c: Contexte, nom: string, ...volumes: Volume[]) {
  const t: V3 = [c.L, c.H, c.P]
  volumes.forEach(([detail, a, b, couleur], k) => {
    const taille = t.map((x, i) => x * (b[i] - a[i])) as V3
    c.equipement(k ? `${nom}, ${detail}` : nom, taille, t.map((x, i) => x * a[i]) as V3, couleur, k ? 0 : c.param('poids'), k > 0)
  })
}

const q = (cle: string, nom: string, min: number, max: number, defaut: number, pas: number, unite: string): Parametre => ({ cle, nom, min, max, defaut, pas, unite })
const poids = (kg: number) => q('poids', 'Poids', 0, 200, kg, 1, 'kg')
const cable = (m: number) => q('cable', 'Longueur du câble', 0, 15, m, 0.5, 'm')
const tuyau = (m: number) => q('tuyau', 'Longueur du tuyau', 0, 15, m, 0.5, 'm')

const RAISON = 'en dessous, aucun appareil ne tient : reporte la taille du tien'
type Description = Pick<ModeleMeuble, 'id' | 'nom' | 'categorie' | 'description' | 'taille' | 'params' | 'construire'> & Partial<ModeleMeuble>
const eq = (d: Description): ModeleMeuble => ({ min: [20, 20, 20], max: [2000, 2000, 2000], raisons: [RAISON, RAISON, RAISON], ...d })

const ELEC = 'Électricité', CUISINE = 'Cuisine', EAU = 'Eau', CHAUFFAGE = 'Chauffage et sécurité'
const TUYAU = 'Tuyau d’eau potable souple'

export const EQUIPEMENTS: ModeleMeuble[] = [
  eq({
    id: 'eqbatterie', nom: 'Batterie auxiliaire', categorie: ELEC, description: 'Batterie lithium, coupe-batterie et fusible principal',
    taille: [344, 202, 172], params: [q('capacite', 'Capacité', 50, 300, 100, 10, 'Ah'), cable(1), poids(16)],
    construire(c) {
      objet(c, `Batterie lithium ${c.param('capacite')} Ah`,
        ['', [0, 0, 0], [1, 0.9, 1], '#3e4a4d'], ['borne +', [0.08, 0.9, 0.35], [0.18, 1, 0.65], '#b3372a'], ['borne -', [0.82, 0.9, 0.35], [0.92, 1, 0.65], '#20292b'])
      circuit(c, 100)
      c.quinc('Coupe-batterie', 1)
    },
  }),
  eq({
    id: 'eqtableau', nom: 'Tableau électrique 12 V', categorie: ELEC, description: 'Interrupteurs et boîte à fusibles pour tous les appareils', poseHauteur: 700,
    taille: [180, 130, 80], params: [cable(2), poids(1)],
    construire(c) {
      objet(c, 'Tableau 12 V à 6 interrupteurs', ['', [0, 0, 0], [1, 1, 0.85], '#2f3a3c'],
        ...[0, 1, 2, 3, 4, 5].map((k): Volume => [`interrupteur ${k + 1}`, [0.08 + 0.145 * k, 0.3, 0.85], [0.19 + 0.145 * k, 0.7, 1], '#dfe5e4']))
      circuit(c, 30)
      c.quinc('Boîte à fusibles 6 départs', 1)
    },
  }),
  eq({
    id: 'eqdcdc', nom: 'Chargeur en roulant', categorie: ELEC, description: 'Recharge la batterie avec l’alternateur, 12 V 30 A', poseHauteur: 300,
    taille: [186, 130, 70], params: [cable(3), poids(2)],
    construire(c) {
      objet(c, 'Chargeur en roulant DC-DC 30 A', ['', [0, 0, 0], [1, 1, 0.7], '#1f5f9e'], ['radiateur', [0.05, 0.25, 0.7], [0.95, 0.95, 1], '#2a74ba'])
      // Un fusible à chaque bout : les deux batteries peuvent alimenter un court-circuit.
      circuit(c, 40, { fusible: 60, fusibles: 2 })
    },
  }),
  eq({
    id: 'eqsolaire', nom: 'Panneau solaire', categorie: ELEC, description: 'Se pose sur le toit du véhicule', toit: true, auCentre: true,
    taille: [515, 54, 1665], params: [q('puissance', 'Puissance', 100, 300, 170, 10, 'W'), poids(10)],
    construire(c) {
      objet(c, `Panneau solaire ${c.param('puissance')} W`, ['', [0, 0.4, 0], [1, 1, 1], '#17233a'],
        ...[[0, 0], [0.9, 0], [0, 0.94], [0.9, 0.94]].map(([x, z], k): Volume => [`cornière ${k + 1}`, [x, 0, z], [x + 0.1, 0.4, z + 0.06], '#d9dedd']))
      c.quinc('Kit de cornières pour panneau solaire', 1)
      c.quinc('Passe-toit étanche', 1)
    },
  }),
  eq({
    id: 'eqmppt', nom: 'Régulateur solaire', categorie: ELEC, description: 'Entre le panneau solaire et la batterie, type MPPT', poseHauteur: 300,
    taille: [100, 113, 40], params: [q('puissance', 'Puissance des panneaux', 100, 440, 170, 10, 'W'), cable(2), q('solaire', 'Câble jusqu’au panneau', 0, 15, 4, 0.5, 'm'), poids(1)],
    construire(c) {
      const w = c.param('puissance'), [nom, a] = w <= 220 ? ['75/15', 15] as const : w <= 290 ? ['100/20', 20] as const : ['100/30', 30] as const
      objet(c, `Régulateur solaire MPPT ${nom}`, ['', [0, 0, 0], [1, 1, 0.8], '#1f5f9e'], ['bornier', [0.05, 0.03, 0.8], [0.95, 0.22, 1], '#20292b'])
      circuit(c, a)
      if (c.param('solaire')) c.quinc(nomCable(6), Math.ceil(2 * c.param('solaire')))
    },
  }),
  eq({
    id: 'eqchargeur', nom: 'Chargeur secteur 230 V', categorie: ELEC, description: 'Recharge sur une borne de camping, 15 A, avec prise et protection', poseHauteur: 300,
    taille: [235, 108, 65], params: [cable(1), poids(2)],
    construire(c) {
      objet(c, 'Chargeur secteur 230 V 15 A', ['', [0, 0, 0], [1, 1, 0.85], '#1f5f9e'], ['voyants', [0.65, 0.35, 0.85], [0.9, 0.7, 1], '#dfe5e4'])
      circuit(c, 15)
      c.quinc('Kit prise extérieure 230 V et différentiel 30 mA', 1)
    },
  }),
  eq({
    id: 'eqconvertisseur', nom: 'Convertisseur 230 V', categorie: ELEC, description: 'Du 230 V à partir de la batterie, pour un ordinateur par exemple', poseHauteur: 100,
    taille: [240, 90, 160], params: [q('puissance', 'Puissance', 200, 1000, 300, 100, 'W'), cable(1), poids(3)],
    construire(c) {
      const w = c.param('puissance')
      objet(c, `Convertisseur pur sinus ${w} W`, ['', [0, 0, 0], [1, 1, 0.92], '#3e4a4d'], ['prise', [0.12, 0.2, 0.92], [0.42, 0.8, 1], '#eef0ee'])
      // Rendement de 85 % sous 12 V.
      circuit(c, w / 12 / 0.85)
    },
  }),
  eq({
    id: 'eqspot', nom: 'Spot LED', categorie: ELEC, description: 'Éclairage 12 V à fixer sous le plafond', poseHauteur: 5000,
    taille: [70, 20, 70], params: [cable(3), poids(0)],
    construire(c) {
      objet(c, 'Spot LED 12 V', ['', [0, 0.3, 0], [1, 1, 1], '#c9d0cf'], ['verre', [0.15, 0, 0.15], [0.85, 0.3, 0.85], '#fff3cf'])
      circuit(c, 0.5)
    },
  }),
  eq({
    id: 'equsb', nom: 'Prise USB 12 V', categorie: ELEC, description: 'Recharge de téléphone, USB-A et USB-C', poseHauteur: 700,
    taille: [60, 60, 45], params: [cable(3), poids(0)],
    construire(c) {
      objet(c, 'Prise USB-A et USB-C 12 V', ['', [0, 0, 0], [1, 1, 0.8], '#2f3a3c'], ['port A', [0.2, 0.55, 0.8], [0.8, 0.75, 1], '#dfe5e4'], ['port C', [0.3, 0.25, 0.8], [0.7, 0.4, 1], '#dfe5e4'])
      circuit(c, 4)
    },
  }),

  eq({
    id: 'eqfrigo', nom: 'Réfrigérateur à compression', categorie: CUISINE, description: 'Environ 50 litres, 12 V',
    taille: [380, 532, 482], params: [cable(3), poids(18)],
    construire(c) {
      objet(c, 'Réfrigérateur à compression', ['', [0, 0, 0], [1, 1, 0.92], '#5b686b'], ['porte', [0, 0.02, 0.925], [1, 0.98, 0.97], '#77868a'], ['poignée', [0.1, 0.86, 0.971], [0.6, 0.9, 1], '#20292b'])
      circuit(c, 5)
    },
  }),
  eq({
    id: 'eqglaciere', nom: 'Glacière', categorie: CUISINE, description: 'Glacière à compression, environ 35 litres, 12 V',
    taille: [580, 450, 360], params: [cable(3), poids(12)],
    construire(c) {
      objet(c, 'Glacière', ['', [0.06, 0, 0], [0.94, 0.8, 1], '#8c9a9c'], ['couvercle', [0.03, 0.8, 0], [0.97, 1, 1], '#5b686b'],
        ['poignée gauche', [0, 0.6, 0.3], [0.06, 0.7, 0.7], '#3e4a4d'], ['poignée droite', [0.94, 0.6, 0.3], [1, 0.7, 0.7], '#3e4a4d'])
      circuit(c, 5)
    },
  }),
  eq({
    id: 'eqrechaud', nom: 'Réchaud', categorie: CUISINE, description: 'Réchaud à gaz portable, 2 feux', poseHauteur: 0,
    taille: [560, 90, 320], params: [poids(3)],
    construire(c) { feux(c, 'Réchaud', '#4a5557') },
  }),
  eq({
    id: 'eqplaque', nom: 'Plaque de cuisson gaz', categorie: CUISINE, description: '2 feux, à encastrer dans un plan de travail',
    taille: [530, 100, 326], params: [poids(5)],
    construire(c) { feux(c, 'Plaque de cuisson gaz 2 feux', '#aab4b6') },
  }),
  eq({
    id: 'eqgaz', nom: 'Bouteille de gaz', categorie: CUISINE, description: 'Bouteille 907 avec détendeur et tuyau',
    taille: [203, 280, 203], params: [poids(6)],
    construire(c) {
      objet(c, 'Bouteille de gaz butane 907, recharge', ['', [0, 0, 0], [1, 0.85, 1], '#1f5f9e'], ['robinet', [0.35, 0.85, 0.35], [0.65, 1, 0.65], '#c9d0cf'])
      c.quinc('Détendeur butane 28 mbar', 1)
      c.quinc('Tuyau de gaz 1,5 m', 1)
    },
  }),

  eq({
    id: 'eqeau', nom: 'Réservoir d’eau', categorie: EAU, description: 'Eau propre, environ 45 litres',
    taille: [500, 300, 300], params: [poids(4)],
    construire(c) { objet(c, 'Réservoir d’eau', ['', [0, 0, 0], [1, 0.93, 1], '#7fb0c9'], ['bouchon', [0.1, 0.93, 0.35], [0.3, 1, 0.65], '#2f6d8c']) },
  }),
  eq({
    id: 'eqeausale', nom: 'Réservoir d’eaux usées', categorie: EAU, description: 'Récupère l’eau de l’évier, environ 45 litres',
    taille: [500, 300, 300], params: [poids(4)],
    construire(c) { objet(c, 'Réservoir d’eaux usées', ['', [0, 0, 0], [1, 0.93, 1], '#8d9793'], ['bouchon', [0.1, 0.93, 0.35], [0.3, 1, 0.65], '#4f5a57']) },
  }),
  eq({
    id: 'eqpompe', nom: 'Pompe à eau', categorie: EAU, description: 'Pompe automatique 12 V, 7 litres par minute ; inutile si ton évier compte déjà la sienne',
    taille: [197, 112, 127], params: [cable(3), tuyau(3), poids(2)],
    construire(c) {
      objet(c, 'Pompe à eau 12 V', ['', [0, 0, 0.1], [0.6, 0.9, 0.9], '#20292b'], ['tête', [0.6, 0, 0], [1, 1, 1], '#c9d0cf'])
      circuit(c, 6)
      c.quinc(TUYAU, Math.ceil(c.param('tuyau')))
    },
  }),
  eq({
    id: 'eqdouchette', nom: 'Douchette', categorie: EAU, description: 'Coffret à encastrer avec flexible, dedans ou à l’arrière', poseHauteur: 500,
    taille: [150, 200, 90], params: [tuyau(2), poids(1)],
    construire(c) {
      objet(c, 'Douchette avec coffret et flexible', ['', [0, 0, 0], [1, 1, 0.5], '#eef0ee'], ['pommeau', [0.25, 0.65, 0.5], [0.75, 0.9, 1], '#aab4b6'], ['manche', [0.4, 0.1, 0.5], [0.6, 0.65, 0.8], '#aab4b6'])
      c.quinc(TUYAU, Math.ceil(c.param('tuyau')))
    },
  }),
  eq({
    id: 'eqchauffeeau', nom: 'Chauffe-eau', categorie: EAU, description: 'Ballon de 10 litres, 12 V 200 W',
    taille: [400, 290, 270], params: [cable(3), tuyau(2), poids(6)],
    construire(c) {
      objet(c, 'Chauffe-eau 12 V 10 litres', ['', [0, 0, 0], [1, 1, 0.93], '#dfe5e4'], ['commande', [0.35, 0.4, 0.93], [0.65, 0.6, 1], '#3e4a4d'])
      circuit(c, 200 / 12)
      c.quinc(TUYAU, Math.ceil(c.param('tuyau')))
    },
  }),

  eq({
    id: 'eqchauffage', nom: 'Chauffage', categorie: CHAUFFAGE, description: 'Chauffage à air au gazole, 2 kW',
    taille: [310, 130, 120], params: [cable(3), poids(3)],
    construire(c) {
      objet(c, 'Chauffage', ['', [0.08, 0, 0], [0.92, 1, 1], '#495355'], ['entrée d’air', [0, 0.2, 0.2], [0.08, 0.8, 0.8], '#20292b'], ['sortie d’air', [0.92, 0.2, 0.2], [1, 0.8, 0.8], '#20292b'])
      circuit(c, 10)
    },
  }),
  eq({
    id: 'eqco', nom: 'Détecteur de monoxyde de carbone', categorie: CHAUFFAGE, description: 'Indispensable avec du gaz ou un chauffage', poseHauteur: 800,
    taille: [120, 70, 40], params: [poids(0)],
    construire(c) { objet(c, 'Détecteur de monoxyde de carbone', ['', [0, 0, 0], [1, 1, 0.85], '#eef0ee'], ['témoin', [0.4, 0.4, 0.85], [0.6, 0.6, 1], '#c2410c']) },
  }),
]

function feux(c: Contexte, nom: string, couleur: string) {
  objet(c, nom, ['', [0, 0, 0], [1, 0.7, 1], couleur],
    ['feu gauche', [0.1, 0.7, 0.25], [0.4, 1, 0.8], '#20292b'], ['feu droit', [0.6, 0.7, 0.25], [0.9, 1, 0.8], '#20292b'])
}
