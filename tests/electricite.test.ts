import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { APPAREILS, appareilDe, bilanElectrique, cleReglage, CONVERTISSEUR_MAX, moisCouverts, REGIONS, usageDe } from '../src/modele/electricite'
import { MATERIAUX_DE_BASE } from '../src/modele/materiaux'
import { construireMeuble, modele, MODELES } from '../src/modele/meublesPrets'
import type { Projet, ReglagesElectricite, Vehicule } from '../src/modele/types'

const { vehicules } = JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8')) as { vehicules: Vehicule[] }
type Pose = string | [string, Record<string, number>]
const projet = (poses: Pose[], electricite?: ReglagesElectricite): Projet => ({
  version: 1, nom: 'x', vehicule: vehicules.find((v) => v.id === 'renault-kangoo-2-maxi')!, materiaux: MATERIAUX_DE_BASE, reglages: { trait: 3, bord: 0 }, electricite,
  instances: poses.map((x, k) => { const [id, params] = typeof x === 'string' ? [x, undefined] : x; return { id: String(k), pos: [0, 0, 0], rotY: 0, meuble: construireMeuble(modele(id)!, MATERIAUX_DE_BASE, { params }) } }),
})
const bilan = (poses: Pose[], e?: ReglagesElectricite) => bilanElectrique(projet(poses, e))
const textes = (poses: Pose[], e?: ReglagesElectricite) => bilan(poses, e).alertes.map((a) => a.texte).join('\n')
const frigo100 = { frigo: { watts: 50, heures: 10 } }

describe('autonomie électrique', () => {
  it('compte la consommation et l’autonomie', () => {
    const b = bilan(['eqfrigo', ['eqbatterie', { capacite: 100 }]], { appareils: frigo100 })
    expect(b.conso).toBe(500)
    expect(b.batterie.utiles).toBeCloseTo(1024)
    expect(b.sansRecharge).toBeCloseTo(2.048)
    expect(b.avecRecharge).toBe(b.sansRecharge)
    // 500 Wh pendant 2 jours, dans 80 % d'une batterie de 12,8 V : 97,7 Ah.
    expect(b.conseilBatterie).toBe(100)
    // 500 Wh / (6,11 × 70 %) : 116,9 W.
    expect(b.conseilPanneaux).toBe(120)
  })

  it('le panneau conseillé suffit, et 10 W de moins ne suffisent pas, dans chaque région et chaque mois', () => {
    for (const region of Object.keys(REGIONS) as (keyof typeof REGIONS)[]) for (let mois = 1; mois <= 12; mois++) {
      const e = { region, mois, appareils: { frigo: { watts: 20, heures: 5 } } }, w = bilan(['eqfrigo'], e).conseilPanneaux
      const produit = (x: number) => (x * REGIONS[region].soleil[mois - 1] * 0.7)
      expect(produit(w)).toBeGreaterThanOrEqual(100)
      expect(produit(w - 10)).toBeLessThan(100)
    }
  })

  it('le soleil et la route rechargent, seulement avec le matériel', () => {
    const base: Pose[] = ['eqfrigo', 'eqbatterie'], e = { appareils: frigo100, route: 1 }
    expect(bilan(base, e).route).toBe(0)
    expect(bilan([...base, 'eqdcdc'], e).route).toBeCloseTo(384)
    expect(bilan([...base, 'eqdcdc'], e).rechargeRoute).toBeCloseTo(1024 / 384)
    expect(bilan([...base, 'eqchargeur'], e).rechargeBorne).toBeCloseTo(1024 / 192)
    expect(bilan([...base, ['eqsolaire', { puissance: 200 }], 'eqmppt'], e).avecRecharge).toBe(Infinity)
    expect(bilan(['eqbatterie']).sansRecharge).toBe(Infinity)
  })

  it('reconnaît tous les appareils électriques des meubles prêts', () => {
    const vus = Object.fromEntries(MODELES.flatMap((m) => { const l = bilan([m.id], { mois: 1 }).lignes.map((x) => x.cle); return l.length ? [[m.id, l]] : [] }))
    expect(vus).toMatchObject({ eqfrigo: ['frigo'], eqglaciere: ['glaciere'], eqglacieretiroir: ['glaciere'], eqchauffage: ['chauffage'], eqchauffeeau: ['chauffeeau'], eqspot: ['spot'], equsb: ['usb'], eqpompe: ['pompe'], eqconvertisseur: ['secteur'] })
    // Dans les autres meubles, seule la pompe de l'évier consomme.
    for (const [id, l] of Object.entries(vus)) if (!id.startsWith('eq')) expect(l, id).toEqual(['pompe'])
    expect(Object.keys(vus).some((id) => !id.startsWith('eq'))).toBe(true)
  })

  it('multiplie les spots, mais pas l’eau pompée', () => {
    expect(bilan(['eqspot', 'eqspot']).conso).toBe(2 * bilan(['eqspot']).conso)
    expect(bilan(['eqpompe', 'eqpompe']).conso).toBe(bilan(['eqpompe']).conso)
  })

  it('garde un réglage de chauffage par saison', () => {
    expect(cleReglage('chauffage', 1)).toBe(cleReglage('chauffage', 12))
    expect(cleReglage('chauffage', 1)).not.toBe(cleReglage('chauffage', 7))
    expect(cleReglage('frigo', 1)).toBe('frigo')
    const e = { appareils: { [cleReglage('chauffage', 1)]: { heures: 24 } } }
    expect(bilan(['eqchauffage'], { ...e, mois: 1 }).conso).toBe(480)
    expect(bilan(['eqchauffage'], { ...e, mois: 7 }).conso).toBe(0)
  })

  it('compte les appareils ajoutés à la main et les pertes du convertisseur', () => {
    expect(bilan([], { autres: [{ id: 'a', nom: 'Ventilateur', watts: 25, heures: 4 }] }).conso).toBe(100)
    expect(bilan(['eqconvertisseur']).conso).toBeCloseTo(120 / 0.85)
  })

  it('prévient de ce qui manque ou ne va pas ensemble', () => {
    expect(textes([])).toBe('')
    expect(textes(['eqfrigo'])).toContain('Aucune batterie')
    expect(textes(['eqbatterie', 'eqprise230'])).toContain('convertisseur')
    expect(textes(['eqbatterie', 'eqprise230', 'eqconvertisseur'])).toBe('')
    expect(textes(['eqbatterie', 'eqglaciere'])).toContain('allume-cigare')
    expect(textes(['eqbatterie', 'eqglaciere', 'eqallumecigare'])).toBe('')
    expect(textes(['eqbatterie', ['eqglaciere', { branchement: 0 }]])).toBe('')
    expect(textes(['eqbatterie', 'eqsolaire'])).toContain('Il manque un régulateur')
    expect(textes(['eqbatterie', 'eqsolaire', 'eqmppt'])).toBe('')
    expect(textes(['eqbatterie', ['eqsolaire', { puissance: 300 }], 'eqmppt'])).toContain('admet 220 W, pour 300 W')
    expect(textes(['eqbatterie', 'eqconvertisseur'], { appareils: { secteur: { watts: 800 } } })).toContain('s’arrête à 300 W')
    expect(textes(['eqbatterie', ['eqconvertisseur', { puissance: 1000 }], 'eqchauffeeau'])).toContain('à faire recalculer')
    expect(textes([['eqbatterie', { capacite: 50 }], 'eqchauffeeau'], { appareils: { chauffeeau: { heures: 5 } } })).toContain('moins d’une journée')
  })

  it('nomme les mois couverts, même à cheval sur l’année', () => {
    const b = (ok: number[]) => moisCouverts({ annee: Array.from({ length: 12 }, (_, k) => ({ soleil: ok.includes(k + 1) ? 2 : 1, conso: 1.5 })) } as never)
    expect(b([4, 5, 6, 7])).toBe('d’avril à juillet')
    expect(b([11, 12, 1])).toBe('de novembre à janvier')
    expect(b([6, 7])).toBe('juin et juillet')
    expect(b([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])).toBe('toute l’année')
    expect(b([])).toBe('')
  })

  describe('liste des appareils courants', () => {
    const autre = (type: string, id = type) => { const { nom, watts, heures, secteur } = appareilDe(type)!; return { id, nom, watts, heures, type, secteur: !!secteur } }

    it('est sans doublon, et ses équipements se placent vraiment dans le van', () => {
      const l = APPAREILS.flatMap((g) => g.appareils)
      expect(new Set(l.map((a) => a.type)).size).toBe(l.length)
      for (const a of l) expect(a.watts > 0 && a.heures > 0, a.nom).toBe(true)
      for (const cle of APPAREILS.flatMap((g) => g.usages ?? [])) expect(bilan([usageDe(cle).modele!]).lignes.map((x) => x.cle), cle).toEqual([cle])
      expect(CONVERTISSEUR_MAX).toBe(Math.max(...modele('eqconvertisseur')!.modeles!.map((v) => v.params.puissance)))
    })

    it('compte un frigo avant de le placer, puis une seule fois', () => {
      const e = { prevus: ['frigo'], appareils: frigo100 }
      expect(bilan([], e).lignes[0]).toMatchObject({ cle: 'frigo', wh: 500, aPlacer: 'eqfrigo' })
      expect(bilan(['eqfrigo'], e).conso).toBe(500)
      expect(bilan(['eqfrigo'], e).lignes[0].aPlacer).toBeUndefined()
      expect(bilan([], { prevus: ['chauffeeau'] }).conso).toBe(400)
    })

    it('compte les pertes du 230 V, sans ajouter l’estimation générale', () => {
      expect(bilan([], { autres: [autre('cafetiere12')] }).conso).toBeCloseTo(85)
      expect(bilan(['eqconvertisseur'], { autres: [autre('ordinateur')] }).conso).toBeCloseTo(120 / 0.85)
      expect(bilan(['eqconvertisseur'], { autres: [autre('ordinateur')], appareils: { secteur: { heures: 1 } } }).conso).toBeCloseTo(180 / 0.85)
    })

    it('dit quel convertisseur il faut', () => {
      const t = (poses: Pose[], ...types: string[]) => textes(['eqbatterie', ...poses], { autres: types.map((x) => autre(x)), route: 0 })
      expect(t([], 'ordinateur')).toContain('ajoute un convertisseur')
      expect(t(['eqconvertisseur'], 'ordinateur')).toBe('')
      expect(t(['eqconvertisseur'], 'cafetiere230')).toContain('s’arrête à 300 W')
      expect(t([['eqconvertisseur', { puissance: 1000 }]], 'cafetiere230', 'grillepain')).toContain('ne les allume pas tous')
      expect(t([['eqconvertisseur', { puissance: 1000 }]], 'induction')).toContain('aucun convertisseur de la bibliothèque')
    })
  })
})
