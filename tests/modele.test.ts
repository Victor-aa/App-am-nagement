import { describe, expect, it } from 'vitest'
import { MATERIAUX_DE_BASE } from '../src/modele/materiaux'
import { construireMeuble, MODELES } from '../src/modele/meublesPrets'
import { bornes, etirer } from '../src/modele/etirer'
import { listeDebit, surfacePiece } from '../src/modele/debit'
import { controler } from '../src/modele/controles'
import type { Meuble, V3, Vehicule } from '../src/modele/types'

const mats = MATERIAUX_DE_BASE

describe('meubles prêts', () => {
  for (const m of MODELES)
    for (const [cas, taille] of [['défaut', m.taille], ['minimum', m.min], ['maximum', m.max]] as [string, V3][])
      it(`${m.nom}, taille ${cas} : tient dans son encombrement et respecte les épaisseurs`, () => {
        const b = construireMeuble(m, mats, { taille })
        const e = bornes(b.pieces)
        for (const a of [0, 1, 2]) {
          expect(e.min[a]).toBeGreaterThanOrEqual(-0.01)
          expect(e.max[a]).toBeLessThanOrEqual(b.taille[a] + 0.01)
        }
        for (const p of b.pieces) {
          expect(Math.min(...p.taille)).toBeGreaterThan(0)
          if (p.genre === 'panneau') expect(p.taille[p.axe]).toBe(mats.find((x) => x.id === p.materiau)!.epaisseur)
        }
        // Deux pièces d'un même meuble ne doivent jamais occuper le même volume.
        for (let i = 0; i < b.pieces.length; i++) for (let j = i + 1; j < b.pieces.length; j++) {
          const p = b.pieces[i], q = b.pieces[j]
          const commun = [0, 1, 2].every((a) => Math.min(p.pos[a] + p.taille[a], q.pos[a] + q.taille[a]) - Math.max(p.pos[a], q.pos[a]) > 0.6)
          expect(commun, `${p.nom} et ${q.nom}`).toBe(false)
        }
      })
})

describe('étirer un meuble libre', () => {
  const base = construireMeuble(MODELES.find((m) => m.id === 'basportes')!, mats, { taille: [800, 700, 400] })
  const libre: Meuble = { ...base, modele: undefined }
  it('garde les épaisseurs et les assemblages', () => {
    const r = etirer(libre, [1100, 900, 500])
    expect(r.taille).toEqual([1100, 900, 500])
    const e = bornes(r.pieces)
    expect(e.max.map(Math.round)).toEqual([1100, 900, 500])
    const dessous = r.pieces.find((p) => p.nom === 'Dessous')!
    expect(dessous.pos[0]).toBe(15)
    expect(dessous.taille[0]).toBe(1070)
    for (const p of r.pieces) expect(p.taille[p.axe]).toBe(mats.find((x) => x.id === p.materiau)!.epaisseur)
  })
  it('revient à sa taille de départ', () => {
    const r = etirer(etirer(libre, [1100, 700, 400]), [800, 700, 400])
    r.pieces.forEach((p, i) => p.taille.forEach((t, a) => expect(Math.abs(t - libre.pieces[i].taille[a])).toBeLessThanOrEqual(1)))
  })
})

describe('débit', () => {
  it('regroupe les pièces identiques et additionne la quincaillerie', () => {
    const m = construireMeuble(MODELES.find((x) => x.id === 'basportes')!, mats)
    const { lignes, achats } = listeDebit([{ meuble: m }, { meuble: m }])
    const cotes = lignes.filter((l) => l.nom.startsWith('Côté gauche'))
    expect(cotes.map((l) => l.quantite)).toEqual([2, 2])
    expect(cotes.map((l) => l.repere[0])).toEqual(['A', 'B'])
    expect(achats.find((a) => a.nom === 'Charnières invisibles')!.quantite).toBe(8)
  })
  it('retire les découpes de la surface', () => {
    expect(surfacePiece(1000, 500, [{ id: 'd', forme: 'rect', u: 0, v: 0, l: 200, h: 100 }])).toBeCloseTo(0.48)
  })
})

describe('contrôles de placement', () => {
  const v: Vehicule = {
    id: 'x', marque: '', modele: '', variante: '', fichier: null, dimensions: { longueur: 5000, largeur: 2000, hauteur: 2500 },
    chargement: { longueur: 3000, largeur: 1800, hauteur: 1900, position: { x: 0, y: 600, z: 0 } },
    passagesRoue: { longueur: 800, largeur: 200, hauteur: 300, z: 0 },
  }
  const meuble = construireMeuble(MODELES.find((m) => m.id === 'eqfrigo')!, mats, { taille: [400, 400, 400] })
  const inst = (id: string, x: number, z: number, rotY = 0) => ({ id, meuble, pos: [x, 0, z] as V3, rotY })
  it('accepte deux meubles côte à côte et signale un chevauchement', () => {
    expect(controler([inst('a', 0, 0), inst('b', 400, 0)], v)).toEqual([])
    expect(controler([inst('a', 0, 0), inst('b', 380, 0)], v).map((a) => a.instance)).toEqual(['a'])
  })
  it('signale la paroi et le passage de roue', () => {
    expect(controler([inst('a', 750, 1200)], v)[0].texte).toContain('paroi de 50 mm')
    expect(controler([inst('a', 650, 0)], v)[0].texte).toContain('passage de roue')
  })
  it('tient compte de la rotation', () => {
    expect(controler([inst('a', 0, 0, 45), inst('b', 410, 0)], v)).toHaveLength(1)
  })
})
