import type { Axe, ChoixMateriaux, Decoupe, Materiau, Meuble, Piece, Quincaillerie, V3 } from './types'
import { nouvelId } from './types'

export interface Parametre { cle: string; nom: string; min: number; max: number; pas: number; defaut: number; unite?: string }

export interface ModeleMeuble {
  id: string
  nom: string
  categorie: string
  description: string
  taille: V3
  min: V3
  max: V3
  params: Parametre[]
  /** Hauteur de pose par défaut au-dessus du plancher. */
  poseHauteur?: number
  /** Pièce maîtresse posée au centre, dans l'axe du véhicule, plutôt que contre une paroi. */
  auCentre?: boolean
  materiaux?: Partial<ChoixMateriaux>
  construire: (c: Contexte) => void
}

const CHOIX_DEFAUT: ChoixMateriaux = { structure: 'peuplier15', facade: 'peuplier15', fond: 'peuplier5' }
const JEU = 2

class Contexte {
  pieces: Piece[] = []
  quincaillerie = new Map<string, number>()
  readonly L: number
  readonly H: number
  readonly P: number
  private p: Record<string, number>
  private choix: ChoixMateriaux
  private materiaux: Materiau[]
  constructor(taille: V3, p: Record<string, number>, choix: ChoixMateriaux, materiaux: Materiau[]) {
    ;[this.L, this.H, this.P] = taille
    this.p = p
    this.choix = choix
    this.materiaux = materiaux
  }

  param(cle: string) { return this.p[cle] ?? 0 }
  mat(id: string) {
    const m = this.materiaux.find((x) => x.id === id)
    if (!m) throw new Error(`Matériau introuvable : ${id}`)
    return m
  }
  ep(role: keyof ChoixMateriaux) { return this.mat(this.choix[role]).epaisseur }

  /** Panneau posé par son coin minimal ; a et b sont ses dimensions sur les deux axes du plan, dans l'ordre x, y, z. */
  panneau(nom: string, role: keyof ChoixMateriaux, axe: Axe, pos: V3, a: number, b: number, decoupes: Omit<Decoupe, 'id'>[] = []) {
    if (a < 5 || b < 5) return
    const e = this.ep(role)
    const taille: V3 = axe === 0 ? [e, a, b] : axe === 1 ? [a, e, b] : [a, b, e]
    const m = this.mat(this.choix[role])
    // Veinage : vertical sur les pièces debout, dans la largeur sur les pièces à plat.
    const fil = !m.fil ? 'libre' : axe === 1 ? 'u' : 'v'
    this.pieces.push({
      id: nouvelId('p'), nom, genre: 'panneau', materiau: m.id, taille, pos, rot: [0, 0, 0], axe, fil,
      decoupes: decoupes.map((d) => ({ ...d, id: nouvelId('d') })),
    })
  }
  barre(nom: string, materiau: string, axe: Axe, pos: V3, longueur: number, aPlat: Axe = 1) {
    if (longueur < 5) return
    const m = this.mat(materiau)
    const taille: V3 = [m.largeur, m.largeur, m.largeur]
    taille[axe] = longueur
    taille[aPlat === axe ? ((axe + 1) % 3) as Axe : aPlat] = m.epaisseur
    this.pieces.push({ id: nouvelId('p'), nom, genre: 'barre', materiau, taille, pos, rot: [0, 0, 0], axe, fil: 'libre', decoupes: [] })
  }
  equipement(nom: string, taille: V3, pos: V3, couleur: string, poids = 0) {
    this.pieces.push({ id: nouvelId('p'), nom, genre: 'equipement', materiau: '', taille, pos, rot: [0, 0, 0], axe: 1, fil: 'libre', decoupes: [], couleur, poids })
  }
  quinc(nom: string, quantite: number) {
    if (quantite > 0) this.quincaillerie.set(nom, (this.quincaillerie.get(nom) ?? 0) + quantite)
  }

  /** Côtés, dessus, dessous et fond ; renvoie le volume intérieur. */
  caisson(o: { y0?: number; H?: number; P?: number; x0?: number; L?: number; dessus?: boolean; fond?: boolean } = {}) {
    const { y0 = 0, x0 = 0, L = this.L, P = this.P, dessus = true, fond = true } = o
    const H = o.H ?? this.H - y0
    const e = this.ep('structure')
    const f = fond ? this.ep('fond') : 0
    this.panneau('Côté gauche', 'structure', 0, [x0, y0, f], H, P - f)
    this.panneau('Côté droit', 'structure', 0, [x0 + L - e, y0, f], H, P - f)
    this.panneau('Dessous', 'structure', 1, [x0 + e, y0, f], L - 2 * e, P - f)
    if (dessus) this.panneau('Dessus', 'structure', 1, [x0 + e, y0 + H - e, f], L - 2 * e, P - f)
    if (fond) this.panneau('Fond', 'fond', 2, [x0, y0, 0], L, H)
    this.quinc('Vis 4 × 40 mm', dessus ? 16 : 10)
    return { x: x0 + e, y: y0 + e, z: f, l: L - 2 * e, h: H - (dessus ? 2 : 1) * e, p: P - f }
  }
  etageres(v: ReturnType<Contexte['caisson']>, n: number, retrait = 20) {
    const e = this.ep('structure')
    const pas = (v.h - n * e) / (n + 1)
    for (let i = 0; i < n; i++) this.panneau(n > 1 ? `Étagère ${i + 1}` : 'Étagère', 'structure', 1, [v.x, Math.round(v.y + (i + 1) * pas + i * e), v.z], v.l, v.p - retrait)
    this.quinc('Taquets d’étagère', n * 4)
  }
  portes(n: number, x: number, y: number, l: number, h: number, relevante = false) {
    const lp = Math.floor((l - JEU * (n + 1)) / n)
    for (let i = 0; i < n; i++)
      this.panneau(n > 1 ? `Porte ${i + 1}` : 'Porte', 'facade', 2, [x + JEU + i * (lp + JEU), y + JEU, this.P - this.ep('facade')], lp, h - 2 * JEU)
    this.quinc('Charnières invisibles', n * 2)
    if (relevante) this.quinc('Vérins à gaz', n * 2)
    this.quinc('Loquets push-lock', n)
  }
  tiroirs(nombre: number, x: number, y: number, l: number, h: number, interieur: { x: number; l: number; z: number; p: number }) {
    // Sous 85 mm de façade, la caisse du tiroir ne rentre plus : on en met moins.
    const n = Math.max(1, Math.min(nombre, Math.floor(h / 85)))
    const e = this.ep('structure')
    const ef = this.ep('fond')
    const hf = Math.floor((h - JEU * (n + 1)) / n)
    const GLISSIERE = 13
    const lt = interieur.l - 2 * GLISSIERE
    const pt = Math.floor((interieur.p - 10) / 50) * 50
    for (let i = 0; i < n; i++) {
      const yf = y + JEU + i * (hf + JEU)
      const nom = n > 1 ? `Tiroir ${i + 1}` : 'Tiroir'
      const ht = Math.max(50, hf - 45)
      const x0 = interieur.x + GLISSIERE
      const y0 = yf + 22
      const z0 = interieur.z + interieur.p - pt
      this.panneau(`${nom}, façade`, 'facade', 2, [x + JEU, yf, this.P - this.ep('facade')], l - 2 * JEU, hf)
      this.panneau(`${nom}, côté gauche`, 'structure', 0, [x0, y0 + ef, z0], ht, pt)
      this.panneau(`${nom}, côté droit`, 'structure', 0, [x0 + lt - e, y0 + ef, z0], ht, pt)
      this.panneau(`${nom}, avant`, 'structure', 2, [x0 + e, y0 + ef, z0 + pt - e], lt - 2 * e, ht)
      this.panneau(`${nom}, arrière`, 'structure', 2, [x0 + e, y0 + ef, z0], lt - 2 * e, ht)
      this.panneau(`${nom}, fond`, 'fond', 1, [x0, y0, z0], lt, pt)
    }
    this.quinc(`Paires de glissières à billes ${pt} mm`, n)
    this.quinc('Loquets push-lock', n)
    this.quinc('Vis 4 × 30 mm', n * 12)
  }
}

const p = (cle: string, nom: string, min: number, max: number, defaut: number, pas = 1, unite?: string): Parametre => ({ cle, nom, min, max, defaut, pas, unite })

export const MODELES: ModeleMeuble[] = [
  {
    id: 'cuisine', nom: 'Bloc cuisine', categorie: 'Cuisine', description: 'Plan de travail avec évier, tiroirs et porte',
    taille: [1000, 880, 450], min: [600, 500, 350], max: [2400, 1100, 700],
    params: [p('tiroirs', 'Tiroirs', 1, 5, 3), p('evierL', 'Largeur évier', 0, 600, 360, 10, 'mm'), p('evierP', 'Profondeur évier', 0, 450, 300, 10, 'mm')],
    construire(c) {
      const e = c.ep('structure'), ef = c.ep('facade')
      const hc = c.H - e
      const v = c.caisson({ H: hc, P: c.P - ef, dessus: false })
      const lg = Math.round(c.L / 2)
      c.panneau('Séparation', 'structure', 0, [lg - Math.round(e / 2), v.y, v.z], v.h, v.p)
      c.panneau('Traverse avant', 'structure', 1, [v.x, hc - e, v.z + v.p - 80], lg - Math.round(e / 2) - v.x, 80)
      const xd = lg - Math.round(e / 2) + e
      const ld = c.L - e - xd
      c.tiroirs(c.param('tiroirs'), 0, 0, lg, hc, { x: v.x, l: lg - Math.round(e / 2) - v.x, z: v.z, p: v.p })
      c.portes(1, lg, 0, c.L - lg, hc)
      const el = Math.min(c.param('evierL'), ld - 40), ep = Math.min(c.param('evierP'), c.P - 100)
      const trou = el > 50 && ep > 50
      c.panneau('Plan de travail', 'structure', 1, [0, c.H - e, 0], c.L, c.P,
        trou ? [{ forme: 'rect', u: Math.round(xd + (ld - el) / 2), v: Math.round((c.P - ep) / 2), l: el, h: ep }] : [])
      if (trou) c.quinc('Évier à encastrer avec bonde', 1)
      if (trou) c.quinc('Robinet et pompe 12 V', 1)
    },
  },
  {
    id: 'basportes', nom: 'Meuble bas à portes', categorie: 'Rangement', description: 'Caisson fermé avec étagères réglables',
    taille: [800, 700, 400], min: [250, 200, 200], max: [2400, 2000, 800],
    params: [p('portes', 'Portes', 1, 4, 2), p('etageres', 'Étagères', 0, 6, 1)],
    construire(c) {
      const v = c.caisson({ P: c.P - c.ep('facade') })
      c.etageres(v, c.param('etageres'))
      c.portes(c.param('portes'), 0, 0, c.L, c.H)
    },
  },
  {
    id: 'tiroirs', nom: 'Meuble à tiroirs', categorie: 'Rangement', description: 'Tiroirs sur glissières à billes',
    taille: [500, 700, 450], min: [250, 200, 250], max: [1200, 1400, 900],
    params: [p('tiroirs', 'Tiroirs', 1, 8, 4)],
    construire(c) {
      const v = c.caisson({ P: c.P - c.ep('facade') })
      c.tiroirs(c.param('tiroirs'), 0, 0, c.L, c.H, { x: v.x, l: v.l, z: v.z, p: v.p })
    },
  },
  {
    id: 'placardhaut', nom: 'Placard haut', categorie: 'Rangement', description: 'Portes relevantes, à fixer sous le pavillon',
    taille: [1000, 300, 300], min: [300, 180, 150], max: [3000, 600, 500], poseHauteur: 850,
    params: [p('portes', 'Portes', 1, 5, 2)],
    construire(c) {
      const e = c.ep('structure'), n = c.param('portes')
      const v = c.caisson({ P: c.P - c.ep('facade') })
      for (let i = 1; i < n; i++) c.panneau(`Séparation ${i}`, 'structure', 0, [Math.round((c.L * i) / n - e / 2), v.y, v.z], v.h, v.p)
      c.portes(n, 0, 0, c.L, c.H, true)
    },
  },
  {
    id: 'colonne', nom: 'Colonne penderie', categorie: 'Rangement', description: 'Armoire haute avec tringle et étagère basse',
    taille: [400, 1150, 450], min: [250, 700, 300], max: [1000, 2000, 700],
    params: [p('bas', 'Hauteur du bas', 100, 800, 300, 10, 'mm')],
    construire(c) {
      const e = c.ep('structure')
      const v = c.caisson({ P: c.P - c.ep('facade') })
      const yb = Math.min(c.param('bas'), c.H - 300)
      c.panneau('Étagère basse', 'structure', 1, [v.x, yb, v.z], v.l, v.p)
      c.portes(1, 0, 0, c.L, yb + Math.round(e / 2))
      c.portes(1, 0, yb + Math.round(e / 2), c.L, c.H - yb - Math.round(e / 2))
      c.quinc(`Tringle de penderie ${v.l} mm`, 1)
    },
  },
  {
    id: 'etagere', nom: 'Étagère ouverte', categorie: 'Rangement', description: 'Tablettes avec rebord anti-chute',
    taille: [600, 800, 250], min: [200, 200, 120], max: [2400, 2000, 600],
    params: [p('etageres', 'Tablettes', 0, 8, 2), p('rebord', 'Rebord', 0, 120, 50, 5, 'mm')],
    construire(c) {
      const e = c.ep('structure'), n = c.param('etageres'), r = c.param('rebord')
      const v = c.caisson()
      c.etageres(v, n, r ? e : 0)
      const pas = (v.h - n * e) / (n + 1)
      if (r) for (let i = 0; i < n; i++) c.panneau(`Rebord ${i + 1}`, 'structure', 2, [v.x, Math.round(v.y + (i + 1) * pas + i * e), c.P - e], v.l, r)
    },
  },
  {
    id: 'lit', nom: 'Lit fixe avec soute', categorie: 'Couchage', description: 'Sommier à lattes sur caissons, soute dessous', auCentre: true,
    taille: [1200, 480, 1900], min: [600, 200, 1000], max: [2000, 1200, 2200],
    params: [p('matelas', 'Matelas', 0, 200, 100, 10, 'mm'), p('appuis', 'Appuis', 2, 5, 3)],
    construire(c) {
      const e = c.ep('structure'), latte = c.mat('latte18'), n = c.param('appuis'), m = c.param('matelas')
      const hs = c.H - m
      const ha = hs - latte.epaisseur
      for (let i = 0; i < n; i++) c.panneau(`Appui ${i + 1}`, 'structure', 0, [Math.round((i * (c.L - e)) / (n - 1)), 0, 0], ha, c.P)
      const nb = Math.max(2, Math.floor((c.P + 55) / (latte.largeur + 55)))
      for (let i = 0; i < nb; i++) c.barre(`Latte ${i + 1}`, latte.id, 0, [0, ha, Math.round((i * (c.P - latte.largeur)) / (nb - 1))], c.L)
      if (m) c.equipement(`Matelas ${c.L} × ${c.P} × ${m} mm`, [c.L, m, c.P], [0, hs, 0], '#c9d4d2', Math.round((c.L * c.P * m * 35) / 1e9 * 10) / 10)
      c.quinc('Vis 4 × 40 mm', nb * n)
      c.quinc('Équerres 60 mm', n * 2)
    },
  },
  {
    id: 'banquette', nom: 'Banquette coffre', categorie: 'Couchage', description: 'Assise relevable avec rangement dessous',
    taille: [1100, 460, 500], min: [400, 250, 300], max: [2200, 700, 900],
    params: [p('coussin', 'Coussin', 0, 150, 80, 10, 'mm')],
    construire(c) {
      const e = c.ep('structure'), m = c.param('coussin')
      const hc = c.H - m - e
      const f = c.ep('fond')
      c.panneau('Côté gauche', 'structure', 0, [0, 0, f], hc, c.P - f - e)
      c.panneau('Côté droit', 'structure', 0, [c.L - e, 0, f], hc, c.P - f - e)
      c.panneau('Dessous', 'structure', 1, [e, 0, f], c.L - 2 * e, c.P - f - e)
      c.panneau('Fond', 'fond', 2, [0, 0, 0], c.L, hc)
      c.panneau('Face avant', 'facade', 2, [0, 0, c.P - e], c.L, hc)
      c.panneau('Assise', 'structure', 1, [0, hc, 0], c.L, c.P)
      if (m) c.equipement(`Coussin ${c.L} × ${c.P} × ${m} mm`, [c.L, m, c.P], [0, hc + e, 0], '#8fa9a4', Math.round((c.L * c.P * m * 35) / 1e9 * 10) / 10)
      c.quinc('Charnière piano 1000 mm', Math.ceil(c.L / 1000))
      c.quinc('Vis 4 × 40 mm', 18)
    },
  },
  {
    id: 'table', nom: 'Table', categorie: 'Couchage', description: 'Plateau sur deux piètements',
    taille: [700, 700, 450], min: [300, 300, 250], max: [1600, 900, 900],
    params: [],
    construire(c) {
      const e = c.ep('structure'), s = c.mat('tasseau27').epaisseur
      const x1 = 60, x2 = c.L - 60 - s
      for (const [i, x] of [x1, x2].entries()) {
        const cote = i ? 'droit' : 'gauche'
        c.barre(`Pied arrière ${cote}`, 'tasseau27', 1, [x, s, 50], c.H - e - 2 * s)
        c.barre(`Pied avant ${cote}`, 'tasseau27', 1, [x, s, c.P - 50 - s], c.H - e - 2 * s)
        c.barre(`Semelle ${cote}`, 'tasseau27', 2, [x, 0, 20], c.P - 40)
        c.barre(`Traverse ${cote}`, 'tasseau27', 2, [x, c.H - e - s, 20], c.P - 40)
      }
      c.panneau('Plateau', 'structure', 1, [0, c.H - e, 0], c.L, c.P)
      c.quinc('Vis 4 × 50 mm', 12)
    },
  },
  {
    id: 'frigo', nom: 'Meuble pour réfrigérateur', categorie: 'Cuisine', description: 'Niche ventilée et tiroir au-dessus',
    taille: [530, 880, 520], min: [350, 500, 350], max: [900, 1300, 800],
    params: [p('nicheH', 'Hauteur de la niche', 300, 900, 560, 5, 'mm')],
    construire(c) {
      const e = c.ep('structure'), ef = c.ep('facade')
      const v = c.caisson({ P: c.P - ef, fond: false })
      const hn = Math.min(c.param('nicheH'), v.h - e - 90)
      const yt = v.y + hn
      c.panneau('Tablette sur niche', 'structure', 1, [v.x, yt, 0], v.l, v.p)
      c.panneau('Traverse arrière', 'structure', 2, [v.x, v.y, 0], v.l, 100)
      c.tiroirs(1, 0, yt, c.L, c.H - yt, { x: v.x, l: v.l, z: v.z, p: v.p })
      c.quinc('Grille d’aération', 2)
    },
  },
  {
    id: 'coffreroue', nom: 'Coffre de passage de roue', categorie: 'Structure', description: 'Habille le passage de roue, sans dessous',
    taille: [800, 330, 220], min: [300, 150, 100], max: [1600, 700, 600],
    params: [],
    construire(c) {
      const e = c.ep('structure')
      c.panneau('Côté gauche', 'structure', 0, [0, 0, 0], c.H - e, c.P - e)
      c.panneau('Côté droit', 'structure', 0, [c.L - e, 0, 0], c.H - e, c.P - e)
      c.panneau('Face avant', 'facade', 2, [0, 0, c.P - e], c.L, c.H - e)
      c.panneau('Dessus', 'structure', 1, [0, c.H - e, 0], c.L, c.P)
      c.quinc('Vis 4 × 40 mm', 12)
    },
  },
  {
    id: 'cloison', nom: 'Cloison', categorie: 'Structure', description: 'Panneau vertical raidi par des tasseaux',
    taille: [700, 1150, 42], min: [200, 300, 42], max: [2000, 2100, 42],
    params: [p('passage', 'Largeur du passage', 0, 800, 0, 10, 'mm')],
    construire(c) {
      const s = c.mat('tasseau27').epaisseur, pas = Math.min(c.param('passage'), c.L - 200)
      c.panneau('Panneau', 'structure', 2, [0, 0, s], c.L, c.H,
        pas > 50 ? [{ forme: 'rect', u: Math.round((c.L - pas) / 2), v: 0, l: pas, h: c.H - 150 }] : [])
      c.barre('Montant gauche', 'tasseau27', 1, [0, 0, 0], c.H)
      c.barre('Montant droit', 'tasseau27', 1, [c.L - s, 0, 0], c.H)
      c.barre('Traverse haute', 'tasseau27', 0, [s, c.H - s, 0], c.L - 2 * s)
      c.quinc('Vis 4 × 35 mm', 16)
    },
  },
  {
    id: 'toilettes', nom: 'Coffre toilettes sèches', categorie: 'Structure', description: 'Caisson avec assise percée et couvercle',
    taille: [420, 430, 450], min: [340, 300, 380], max: [700, 600, 700],
    params: [p('trou', 'Diamètre du trou', 180, 300, 240, 10, 'mm')],
    construire(c) {
      const e = c.ep('structure')
      const hc = c.H - 2 * e
      c.panneau('Côté gauche', 'structure', 0, [0, 0, e], hc, c.P - 2 * e)
      c.panneau('Côté droit', 'structure', 0, [c.L - e, 0, e], hc, c.P - 2 * e)
      c.panneau('Dessous', 'structure', 1, [e, 0, e], c.L - 2 * e, c.P - 2 * e)
      c.panneau('Arrière', 'structure', 2, [0, 0, 0], c.L, hc)
      c.panneau('Face avant', 'facade', 2, [0, 0, c.P - e], c.L, hc)
      const d = Math.min(c.param('trou'), c.L - 80, c.P - 80)
      c.panneau('Assise', 'structure', 1, [0, hc, 0], c.L, c.P, [{ forme: 'rond', u: Math.round(c.L / 2), v: Math.round(c.P / 2), l: d, h: d }])
      c.panneau('Couvercle', 'facade', 1, [0, c.H - e, 0], c.L, c.P)
      c.quinc('Charnières de couvercle', 4)
      c.quinc('Seau inox', 1)
    },
  },
  ...(
    [
      ['eqfrigo', 'Réfrigérateur à compression', [470, 530, 450], '#5b686b', 18],
      ['eqeau', 'Réservoir d’eau', [500, 300, 300], '#7fb0c9', 4],
      ['eqbatterie', 'Batterie auxiliaire', [330, 220, 175], '#3e4a4d', 25],
      ['eqglaciere', 'Glacière', [580, 450, 360], '#8c9a9c', 12],
      ['eqrechaud', 'Réchaud', [340, 90, 280], '#4a5557', 2],
      ['eqchauffage', 'Chauffage', [310, 130, 120], '#495355', 3],
    ] as [string, string, V3, string, number][]
  ).map(([id, nom, taille, couleur, poids]): ModeleMeuble => ({
    id, nom, categorie: 'Équipements', description: 'Volume à acheter, non découpé', taille, min: [50, 30, 50], max: [2000, 2000, 2000],
    params: [p('poids', 'Poids', 0, 200, poids, 1, 'kg')],
    construire(c) { c.equipement(nom, [c.L, c.H, c.P], [0, 0, 0], couleur, c.param('poids')) },
  })),
]

export const modele = (id: string | undefined) => MODELES.find((m) => m.id === id)

const borner = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/** Reconstruit un meuble prêt à partir de son modèle, de sa taille et de ses options. */
export function construireMeuble(
  m: ModeleMeuble, materiaux: Materiau[],
  o: { id?: string; nom?: string; taille?: V3; params?: Record<string, number>; materiaux?: ChoixMateriaux } = {},
): Meuble {
  const taille = (o.taille ?? m.taille).map((t, i) => Math.round(borner(t, m.min[i], m.max[i]))) as V3
  const params = Object.fromEntries(m.params.map((q) => [q.cle, borner(o.params?.[q.cle] ?? q.defaut, q.min, q.max)]))
  const choix = { ...CHOIX_DEFAUT, ...m.materiaux, ...o.materiaux }
  const c = new Contexte(taille, params, choix, materiaux)
  m.construire(c)
  return {
    id: o.id ?? nouvelId('m'), nom: o.nom ?? m.nom, categorie: m.categorie, taille, pieces: c.pieces,
    quincaillerie: [...c.quincaillerie].map(([nom, quantite]): Quincaillerie => ({ nom, quantite })),
    modele: m.id, params, materiaux: choix,
  }
}
