import { readFileSync } from 'node:fs'
import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { listeCourses } from '../src/modele/courses'
import { listeDebit } from '../src/modele/debit'
import { auMoment, couchages } from '../src/modele/comparaison'
import { controler, matricePiece } from '../src/modele/controles'
import { MATERIAUX_DE_BASE as MAT } from '../src/modele/materiaux'
import { construireMeuble, modele, optionsLimitees } from '../src/modele/meublesPrets'
import { notice } from '../src/modele/notice'
import { controlerOuvertures, mouvements } from '../src/modele/ouvertures'
import { videEntreMeubles } from '../src/modele/planche'
import { decorDe } from '../src/modele/personnage'
import { constatsMeuble, soliditeMeuble } from '../src/modele/solidite'
import { verifier } from '../src/modele/verification'
import type { Instance, Meuble, Projet, V3, Vehicule } from '../src/modele/types'

const kangoo = (JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8')) as { vehicules: Vehicule[] }).vehicules.find((v) => v.id === 'renault-kangoo-2-maxi')!
const mod = modele('planchetable')!
const planche = (o: Parameters<typeof construireMeuble>[2] = {}) => construireMeuble(mod, MAT, o)
const caisson = (taille: V3) => construireMeuble(modele('basportes')!, MAT, { taille })
/** Les deux caissons bas de part et d'autre d'une allée de 380 mm, comme dans le projet de Victor. */
const lit = (): Instance[] => [
  { id: 'd', meuble: caisson([1820, 300, 500]), pos: [470, 0, -147.5], rotY: 270 },
  { id: 'g', meuble: caisson([1430, 300, 560]), pos: [-440, 0, -342.5], rotY: 90 },
]
const projet = (instances: Instance[]) => ({ version: 1, nom: 'x', vehicule: kangoo, instances, materiaux: MAT, reglages: { trait: 3, bord: 0 } }) as Projet
const poser = (l: Instance[], id: string, params: Record<string, number> = {}): Instance => {
  const v = videEntreMeubles(projet(l))!
  return { id, meuble: planche({ taille: v.taille, params }), pos: v.pos, rotY: v.rotY }
}
/** Boîte d'une pièce, planche sortie du lit. */
const sortie = (m: Meuble, nom: RegExp) => {
  const p = m.pieces.find((x) => nom.test(x.nom))!, t = mouvements(m, { [m.ouvertures![0].id]: 1 }).get(p.id)!.clone().multiply(matricePiece(p))
  const pts = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => new Vector3((x * p.taille[0]) / 2, (y * p.taille[1]) / 2, (z * p.taille[2]) / 2).applyMatrix4(t).toArray())))
  return { min: [0, 1, 2].map((a) => Math.min(...pts.map((q) => q[a]))), max: [0, 1, 2].map((a) => Math.max(...pts.map((q) => q[a]))) }
}

describe('planche et table', () => {
  it('dans le lit, elle est à fleur des caissons', () => {
    const p = planche().pieces.find((x) => x.nom === 'Planche de lit')!
    expect(p.pos[1] + p.taille[1]).toBe(300)
  })
  it('en table, le pied est droit, au milieu, et porte le plateau', () => {
    const m = planche(), plateau = sortie(m, /^Planche/), pied = sortie(m, /^Pied/), embase = sortie(m, /sous la planche/)
    expect(plateau.max[1]).toBeCloseTo(580)
    expect(pied.min[1]).toBeCloseTo(20)
    expect(pied.max[1]).toBeCloseTo(embase.min[1])
    expect(embase.max[1]).toBeCloseTo(plateau.min[1])
    expect((pied.min[0] + pied.max[0]) / 2).toBeCloseTo(300)
    expect((pied.min[2] + pied.max[2]) / 2).toBeCloseTo(300)
  })
  it('rangée, elle tient debout le long du caisson et libère l’allée', () => {
    for (const [jour, epaisseur] of [[1, 110], [0, 50]]) {
      const m = planche({ params: { jour } }), p = sortie(m, /^Planche/)
      expect(p.min[1]).toBeCloseTo(0)
      expect(p.max[1]).toBeCloseTo(596)
      const loin = Math.max(...m.pieces.filter((x) => mouvements(m, { [m.ouvertures![0].id]: 1 }).has(x.id)).map((x) => sortie(m, new RegExp(`^${x.nom}$`)).max[0]))
      expect(loin).toBeLessThan(epaisseur)
    }
  })
  it('explique une table trop haute pour ranger son pied', () => {
    const m = planche({ params: { dessus: 500 } })
    expect(optionsLimitees(m, MAT)[0]).toMatchObject({ cle: 'dessus', raison: 'le pied doit se ranger sous la planche' })
    const petite = planche({ taille: [300, 300, 300] })
    expect(optionsLimitees(petite, MAT)).toEqual([{ cle: 'jour', valeur: 0, raison: 'pour ranger le pied dessous, la planche doit faire au moins 360 × 365 mm' }])
    expect(petite.taille).toEqual([300, 300, 300])
    expect(petite.pieces.some((p) => p.genre === 'equipement')).toBe(false)
  })
  it('prend la place vide entre deux caissons, l’une après l’autre', () => {
    const l = lit()
    for (const id of ['a', 'b']) {
      const i = poser(l, id)
      expect(i.meuble.taille).toEqual([380, 300, 600])
      l.push(i)
    }
    expect(l[2].pos).toEqual([30, 0, 72.5])
    expect(controler(l, kangoo).filter((a) => ['a', 'b'].includes(a.instance) || /Planche/.test(a.texte))).toEqual([])
    expect(controlerOuvertures([l[0], l[1], l[2]], kangoo).filter((a) => a.instance === 'a')).toEqual([])
    expect(videEntreMeubles(projet([]))).toBeNull()
    expect(videEntreMeubles(projet(lit()), [30, -500])!.pos).toEqual([30, 0, -500])
    expect(videEntreMeubles(projet(lit()), [600, 900])).toBeNull()
  })
  it('se monte ou se range dans l’allée du Kangoo sans rien heurter', () => {
    for (const jour of [0, 1, 2]) {
      const l = lit(), i = poser(l, 'a', { jour })
      expect(controlerOuvertures([...l, i], kangoo).filter((a) => a.instance === 'a'), String(jour)).toEqual([])
    }
  })
  it('revient dans le lit la nuit, et ne compte ni comme un lit ni comme un obstacle le jour', () => {
    const l = lit(), sans = projet(l), avec = projet([...l, poser(l, 'a')]), o = avec.instances[2].meuble.ouvertures![0].id
    expect([auMoment(avec, 'jour'), auMoment(avec, 'nuit')].map((p) => p.instances[2].ouvert![o])).toEqual([1, 0])
    expect(couchages(avec)).toEqual(couchages(sans))
    const passage = (p: Projet) => verifier(p).filter((c) => c.theme === 'passage').map((c) => c.texte)
    expect(passage(avec)).toEqual(passage(sans))
    const montee = projet([...l, { ...avec.instances[2], ouvert: { [o]: 1 } }])
    expect(decorDe(montee, 1).lits).toEqual(['a'])
    expect(decorDe(montee, 0).lits).toEqual([])
  })
  it('porte une personne sur une allée étroite, et prévient sur une grande portée', () => {
    const constats = (taille: V3) => { const m = planche({ taille }); return constatsMeuble(m, MAT, soliditeMeuble(m, MAT)) }
    expect(constats([380, 300, 600])).toEqual([])
    expect(constats([1100, 300, 600]).map((c) => c.texte).join()).toContain('Planche de lit')
  })
  it('compte un seul pied dans les courses, avec ses embases, et aucun sans pied', () => {
    const achats = (jour: number) => listeDebit([{ meuble: planche({ params: { jour } }) }]).achats
    const pied = achats(2).filter((a) => a.equipement)
    expect(pied.map((a) => [a.nom, a.quantite])).toEqual([['Pied de table amovible 525 mm', 1]])
    expect(listeCourses([], pied, MAT).rayons[0].lignes[0].prix).toBe(59.99)
    expect(achats(0).filter((a) => a.equipement)).toEqual([])
  })
  it('la notice dit de poser la planche sans la visser et de la bloquer en roulant', () => {
    const e = notice(planche(), 0).etapes.find((x) => x.cle === 'table')!
    expect(e.consignes.join()).toContain('sans la visser')
    expect(e.alertes.join()).toContain('En roulant')
  })
})
