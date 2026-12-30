import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { completerMateriaux, MATERIAUX_DE_BASE as MAT } from '../src/modele/materiaux'
import { construireMeuble, MODELES, modele } from '../src/modele/meublesPrets'
import { resistance } from '../src/modele/resistance'
import { constatsMeuble, modeleRenforce, niveau, soliditeMeuble, verifierSolidite } from '../src/modele/solidite'
import { verifier } from '../src/modele/verification'
import type { Instance, Meuble, Piece, Projet, V3, Vehicule } from '../src/modele/types'

const { vehicules } = JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8')) as { vehicules: Vehicule[] }
const kangoo = vehicules.find((v) => v.id === 'renault-kangoo-2-maxi')!
let n = 0
const piece = (nom: string, taille: V3, pos: V3, materiau = 'peuplier15', genre: Piece['genre'] = 'panneau'): Piece =>
  ({ id: `p${n++}`, nom, genre, materiau, taille, pos, rot: [0, 0, 0], axe: taille.indexOf(Math.min(...taille)) as 0 | 1 | 2, fil: 'libre', decoupes: [] })
const meuble = (pieces: Piece[]): Meuble => ({ id: `m${n++}`, nom: 'Essai', categorie: 'Essai', taille: [2000, 800, 400], pieces, quincaillerie: [] })
/** Une étagère de `l` mm entre deux côtés. */
const etagere = (l: number, materiau = 'peuplier15', e = 15) => meuble([
  piece('Côté gauche', [15, 800, 400], [0, 0, 0]), piece('Côté droit', [15, 800, 400], [l + 15, 0, 0]),
  piece('Étagère', [l, e, 400], [15, 400, 0], materiau),
])
const constats = (m: Meuble, materiaux = MAT) => constatsMeuble(m, materiaux, soliditeMeuble(m, materiaux))
const instance = (id: string, m: Meuble, pos: V3 = [0, 0, 0]): Instance => ({ id, meuble: m, pos, rotY: 0 })
const projet = (instances: Instance[]) => ({ version: 1, nom: 'x', vehicule: kangoo, instances, materiaux: MAT, reglages: { trait: 3, bord: 0 } }) as Projet

describe('Meubles de la bibliothèque', () => {
  it.each(MODELES.map((m) => [m.id, m] as const))('%s : rien de trop faible à sa taille de départ, et tout est porté', (_, m) => {
    const x = construireMeuble(m, MAT), b = soliditeMeuble(x, MAT)
    expect(b.sansAppui.map((p) => p.nom)).toEqual([])
    expect(b.verifiees.filter((v) => niveau(v) && niveau(v) !== 'conseil').map((v) => v.piece.nom)).toEqual([])
  })
  it.each(MODELES.map((m) => [m.id, m] as const))('%s : des nombres finis de la plus petite à la plus grande taille', (_, m) => {
    for (const taille of [m.min, m.max]) for (const v of soliditeMeuble(construireMeuble(m, MAT, { taille } as never), MAT).verifiees) {
      expect(Number.isFinite(v.effort) && Number.isFinite(v.fleche) && Number.isFinite(v.portee)).toBe(true)
    }
  })
  it('les lits vérifient bien leurs lattes', () => {
    for (const id of ['lit', 'peignelong', 'peignelarg', 'litdeuxassises']) {
      expect(soliditeMeuble(construireMeuble(modele(id)!, MAT), MAT).verifiees.some((v) => v.usage === 'couchage' && /latte/i.test(v.piece.nom))).toBe(true)
    }
  })
})

describe('Planche trop fine pour sa portée', () => {
  it('une étagère courte ne dit rien, la même en long prévient et propose une solution', () => {
    expect(constats(etagere(450))).toEqual([])
    const [c] = constats(etagere(1500))
    expect(c.texte).toContain('« Étagère »')
    expect(c.texte.replace(/\s/g, ' ')).toContain('1 500 mm sans appui')
    expect(c.aide).toMatch(/appui/)
    expect(c.estime).toMatch(/indicatif/)
  })
  it('un tasseau au milieu suffit', () => {
    const m = etagere(1000)
    expect(constats(m)).toHaveLength(1)
    m.pieces.push(piece('Séparation', [15, 400, 400], [500, 0, 0]))
    expect(constats({ ...m })).toEqual([])
  })
  it('une planche plus épaisse plie moins', () => {
    const f = (mat: string, e: number) => soliditeMeuble(etagere(900, mat, e), MAT).verifiees.find((v) => v.piece.nom === 'Étagère')!.fleche
    expect(f('peuplier10', 10)).toBeGreaterThan(2 * f('peuplier15', 15))
  })
  it('des lattes minces sur un mètre risquent de casser sous une personne', () => {
    const m = construireMeuble(modele('lit')!, MAT, { taille: modele('lit')!.max } as never)
    expect(constats(m).some((c) => c.niveau === 'grave' && /Latte.*sous une personne/.test(c.texte))).toBe(true)
  })
  it('une planche qui ne touche rien est signalée comme non vérifiée', () => {
    const m = etagere(600)
    m.pieces[2] = { ...m.pieces[2], taille: [500, 15, 400], pos: [65, 400, 0] }
    expect(constats(m).map((c) => c.texte).join()).toMatch(/ne voit pas ce qui porte « Étagère »/)
  })
  it('un matériau inconnu est compté au plus faible', () => {
    const r = resistance({ ...MAT[0], id: 'x', nom: 'Panneau mystère' })
    expect(r.connu).toBe(false)
    for (const m of MAT.filter((x) => x.genre === 'panneau')) expect(r.f).toBeLessThanOrEqual(resistance(m).f)
  })
  it.each(MAT.map((m) => [m.nom, m] as const))('« %s » est reconnu', (_, m) => { expect(resistance(m).connu).toBe(true) })
})

describe('Dans le projet', () => {
  it('la vérification du projet reprend l’alerte, avec le nom du meuble', () => {
    const c = verifier(projet([instance('a', etagere(1500))])).find((x) => x.theme === 'solidite')!
    expect(c.texte).toMatch(/^« Essai » : « Étagère »/)
    expect(c.instance).toBe('a')
  })
  it('la même alerte garde sa clé quand la cote change', () => {
    const cles = (l: number) => verifierSolidite(projet([instance('a', etagere(l))])).map((c) => c.cle)
    expect(cles(1400)).toEqual(cles(1500))
    expect(cles(1400)[0]).not.toMatch(/\d{3}/)
  })
  it('un meuble lourd posé sur un autre compte dans sa charge', () => {
    const bas = () => meuble([piece('Côté gauche', [15, 700, 400], [0, 0, 0]), piece('Côté droit', [15, 700, 400], [715, 0, 0]), piece('Dessus', [730, 15, 400], [0, 700, 0], 'bouleau15')])
    const lourd = meuble([{ ...piece('Batterie', [300, 200, 300], [0, 0, 0], '', 'equipement'), poids: 90 } as Piece])
    const pire = (l: Instance[]) => verifierSolidite(projet(l)).filter((c) => c.instance === 'bas')
    expect(pire([instance('bas', bas())])).toEqual([])
    const avec = pire([instance('bas', bas()), instance('haut', lourd, [200, 715, 50])])
    expect(avec[0].texte).toContain('90 kg')
  })
  it('un lit enregistré avant son renforcement est à remplacer', () => {
    const neuf = construireMeuble(modele('peignelarg')!, MAT)
    const vieux = { ...neuf, pieces: neuf.pieces.map((p) => (p.nom === 'Traverse mobile' ? { ...p, materiau: 'tasseau45', pos: [p.pos[0], p.pos[1] + p.taille[1] - 45, p.pos[2]] as V3, taille: [p.taille[0], 45, 45] as V3 } : /^Pied mobile/.test(p.nom) ? { ...p, taille: [45, p.taille[1] + 50, 45] as V3 } : p)) }
    const l = constats(vieux)
    expect(l[0].niveau).toBe('grave')
    expect(l[0].aide).toMatch(/renforcé/)
    expect(constats(modeleRenforce(vieux, MAT)!)).toEqual([])
    expect(modeleRenforce(neuf, MAT)).toBeNull()
  })
  it('un projet ancien reçoit les nouvelles sections de bois, sans perdre ses réglages', () => {
    const vieux = MAT.filter((m) => m.id !== 'latte27' && m.id !== 'montant95').map((m) => (m.id === 'peuplier15' ? { ...m, nom: 'Mon panneau' } : m))
    const l = completerMateriaux(vieux)
    expect(l.map((m) => m.id)).toEqual(expect.arrayContaining(['latte27', 'montant95']))
    expect(l.find((m) => m.id === 'peuplier15')!.nom).toBe('Mon panneau')
    expect(completerMateriaux(l)).toHaveLength(l.length)
  })
})
