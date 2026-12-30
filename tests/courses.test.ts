import { describe, expect, it } from 'vitest'
import { listeCourses } from '../src/modele/courses'
import { listeDebit } from '../src/modele/debit'
import { calibreFusible, EQUIPEMENTS, sectionCable } from '../src/modele/equipements'
import { MATERIAUX_DE_BASE } from '../src/modele/materiaux'
import { encombrementOuvert, toutOuvert } from '../src/modele/ouvertures'
import { construireMeuble, modele, MODELES, suivreModele, varianteDe, type ModeleMeuble } from '../src/modele/meublesPrets'
import { article, prixIndicatifMateriau } from '../src/modele/prix'
import type { Meuble } from '../src/modele/types'
import { calculerPlans } from '../src/optim/plan'

const construire = (m: ModeleMeuble, taille = m.taille) => construireMeuble(m, MATERIAUX_DE_BASE, { taille })
const debiter = (meuble: Meuble) => listeDebit([{ meuble }])
const lignes = (c: ReturnType<typeof listeCourses>) => c.rayons.flatMap((r) => r.lignes)

/** Pièces hors de l'encombrement, vides, ou qui se traversent. */
function defauts(m: Meuble) {
  const r: string[] = []
  m.pieces.forEach((p, i) => {
    if (p.taille.some((t) => !(t > 0)) || p.pos.some((x, a) => x < -0.1 || x + p.taille[a] > m.taille[a] + 0.1)) r.push(`${p.nom} sort de ${m.nom}`)
    for (const q of m.pieces.slice(i + 1)) if ([0, 1, 2].every((a) => Math.min(p.pos[a] + p.taille[a], q.pos[a] + q.taille[a]) - Math.max(p.pos[a], q.pos[a]) > 0.6)) r.push(`${p.nom} traverse ${q.nom}`)
  })
  return r
}

describe('équipements', () => {
  it.each(EQUIPEMENTS.map((m) => [m.nom, m] as const))('%s : dessin correct à toutes les tailles, un seul appareil acheté', (_n, m) => {
    for (const taille of [m.taille, m.min!, m.max!]) expect(defauts(construire(m, taille))).toEqual([])
    expect(construire(m).pieces.filter((p) => !p.compris).length).toBeGreaterThan(0)
  })
  it.each(EQUIPEMENTS.filter((m) => m.modeles).map((m) => [m.nom, m] as const))('%s : chaque modèle vendu a un prix, et celui de départ en est un', (_n, m) => {
    expect(varianteDe(m, construire(m))).toBeDefined()
    for (const v of m.modeles!) {
      const meuble = construireMeuble(m, MATERIAUX_DE_BASE, v)
      expect(meuble.taille, v.nom).toEqual(v.taille)
      expect(varianteDe(m, meuble), v.nom).toBe(v)
      expect(meuble.pieces[0].poids, v.nom).toBeGreaterThan(0)
      expect(article(meuble.pieces[0].nom, true).prix, meuble.pieces[0].nom).toBeGreaterThan(0)
    }
  })
  it('une batterie de plus grande capacité est plus grosse et plus lourde', () => {
    const l = modele('eqbatterie')!.modeles!, volume = (v: (typeof l)[number]) => v.taille[0] * v.taille[1] * v.taille[2]
    for (let k = 1; k < l.length; k++) { expect(volume(l[k])).toBeGreaterThan(volume(l[k - 1])); expect(l[k].params.poids).toBeGreaterThan(l[k - 1].params.poids) }
  })
  it('l’appareil suit l’option qui change, sauf s’il est aux cotes de l’utilisateur', () => {
    const m = modele('eqbatterie')!, b = construireMeuble(m, MATERIAUX_DE_BASE, {})
    expect(suivreModele(m, b, { capacite: 180 })).toMatchObject({ taille: [341, 235, 160], params: { capacite: 180, poids: 18.4 } })
    expect(suivreModele(m, b, { cable: 3 })).toMatchObject({ taille: b.taille, params: { cable: 3, poids: 10.3 } })
    expect(suivreModele(m, { ...b, taille: [400, 200, 200] }, { capacite: 200 })).toMatchObject({ taille: [400, 200, 200], params: { capacite: 200, poids: 10.3 } })
    const j = modele('eqjerrican')!
    expect(suivreModele(j, construireMeuble(j, MATERIAUX_DE_BASE), { forme: 2 })).toMatchObject({ taille: [380, 380, 180], params: { litres: 20 } })
    expect(construireMeuble(m, MATERIAUX_DE_BASE, { params: { capacite: 120 } }).taille).toEqual([352, 189, 174])
  })
  it('un équipement posé avant l’arrivée des modèles garde sa taille et son contenu', () => {
    const eau = construireMeuble(modele('eqeau')!, MATERIAUX_DE_BASE, { taille: [800, 300, 300], params: { poids: 4 } })
    expect([eau.taille, eau.pieces[0].nom]).toEqual([[800, 300, 300], 'Réservoir d’eau 72 L'])
    const g = construireMeuble(modele('eqglaciere')!, MATERIAUX_DE_BASE, { taille: [580, 450, 360], params: { cable: 3, poids: 12 } })
    expect([g.pieces[0].nom, g.quincaillerie.length]).toEqual(['Glacière à compression 36 L', 2])
  })
  it('la glacière tiroir garde ses cotes de vente, et se branche au choix sur une prise ou en direct', () => {
    const m = modele('eqglacieretiroir')!, g = construireMeuble(m, MATERIAUX_DE_BASE, { taille: [600, 400, 500] })
    expect([g.taille, g.pieces.filter((p) => !p.compris).map((p) => p.nom), g.quincaillerie.length]).toEqual([[440, 257, 731], ['Glacière tiroir AAOBOSI 31 L'], 0])
    expect(construireMeuble(m, MATERIAUX_DE_BASE, { params: { branchement: 0 } }).quincaillerie).toHaveLength(2)
    expect(encombrementOuvert(g, toutOuvert(g))[2]).toBe(731 + 440)
  })
  it('protège chaque câble par un fusible adapté', () => {
    for (let a = 1; a <= 100; a++) for (const m of [0.5, 3, 8]) {
      const s = sectionCable(a, m), f = calibreFusible(a)
      expect(f).toBeGreaterThan(a)
      expect(f / s).toBeLessThanOrEqual(6)
      if (s < 50) expect((2 * m * a * 0.017) / s).toBeLessThanOrEqual(0.3)
    }
    expect(sectionCable(5, 4)).toBe(2.5)
    expect(sectionCable(100, 1)).toBe(35)
  })
  it('compte la batterie avec ce qui la raccorde', () => {
    expect(debiter(construire(MODELES.find((m) => m.id === 'eqbatterie')!)).achats.map((a) => [a.nom, a.quantite])).toEqual(expect.arrayContaining([['Batterie lithium 100 Ah', 1], ['Coupe-batterie', 1], ['Câble souple 12 V 35 mm²', 2], ['Fusible MEGA 125 A avec porte-fusible', 1]]))
  })
})

describe('prix indicatifs', () => {
  it('existent pour chaque matériau, au prorata du format', () => {
    for (const m of MATERIAUX_DE_BASE) expect(prixIndicatifMateriau(m), m.id).toBeGreaterThan(0)
    const m = MATERIAUX_DE_BASE.find((x) => x.id === 'peuplier15')!
    expect(prixIndicatifMateriau({ ...m, longueur: m.longueur / 2 })).toBeCloseTo(prixIndicatifMateriau(m)! / 2, 1)
    expect(prixIndicatifMateriau({ ...m, epaisseur: 18 })).toBeNull()
  })
  it('couvrent la bibliothèque, sauf les articles sans prix relevé', () => {
    const sans = new Set(MODELES.flatMap((m) => [m.taille, m.min!, m.max!].flatMap((taille) => debiter(construire(m, taille)).achats))
      .filter((a) => article(a.nom, a.equipement).prix === null).map((a) => a.nom.replace(/\d+/g, 'N')))
    expect([...sans].sort()).toMatchInlineSnapshot(`
      [
        "Ferrures de pivot déporté",
        "Loquets de maintien en position relevée",
        "Poignée de tirage",
        "Sangle de levage",
        "Seau inox",
        "Tuyau de gaz N,N m",
      ]
    `)
  })
})

describe('liste de courses', () => {
  const { lignes: debit, achats } = debiter(construire(MODELES.find((m) => debiter(construire(m)).lignes.length > 3)!))
  const plans = calculerPlans({ lignes: debit, materiaux: MATERIAUX_DE_BASE, reglages: { trait: 3, bord: 0 }, dureeMs: 50 })
  it('réunit le bois et la quincaillerie, avec un total', () => {
    const c = listeCourses(plans, achats, MATERIAUX_DE_BASE)
    expect(c.rayons[0].nom).toBe('Bois et panneaux')
    expect(c.total).toBeCloseTo(lignes(c).reduce((s, l) => s + (l.total ?? 0), 0))
    expect(c.total).toBeGreaterThan(50)
  })
  it('arrondit au lot entier et garde le prix de l’utilisateur, même nul', () => {
    const vis = [{ nom: 'Vis 4 × 40', quantite: 151, equipement: false }]
    expect(lignes(listeCourses([], vis, []))[0]).toMatchObject({ total: 15.98, saisi: false, note: '2 lots de 150' })
    expect(lignes(listeCourses([], vis, [], { 'Vis 4 × 40': 5 }))[0]).toMatchObject({ total: 10, saisi: true })
    expect(listeCourses([], vis, [], { 'Vis 4 × 40': 0 })).toMatchObject({ total: 0, sansPrix: 0, indicatifs: 0 })
  })
  it('signale un article inconnu sans l’oublier', () => {
    expect(listeCourses([], [{ nom: 'Objet rare', quantite: 1, equipement: true }], [])).toMatchObject({ total: 0, sansPrix: 1 })
  })
})
