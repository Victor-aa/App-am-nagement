import { Box3, Vector3 } from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { matricePiece } from '../src/modele/controles'
import type { Piece } from '../src/modele/types'
import { MATERIAUX_DE_BASE } from '../src/modele/materiaux'
import { construireMeuble, MODELES } from '../src/modele/meublesPrets'
import { toutOuvert } from '../src/modele/ouvertures'
import { listeDebit } from '../src/modele/debit'
import { dessinerAppareil } from '../src/scene/appareils'
import { dessinerPrise } from '../src/scene/prises'
import { geometriePiece, groupeMeuble, ouvrirGroupe } from '../src/scene/pieces3d'

// Les textures se dessinent sur un canevas, absent hors du navigateur.
beforeAll(() => {
  const ctx = new Proxy({}, { get: (_, c) => (c === 'createImageData' ? (l: number, h: number) => ({ data: new Uint8ClampedArray(4 * l * h) }) : () => ({ addColorStop() {} })), set: () => true })
  ;(globalThis as { document?: unknown }).document ??= { createElement: () => ({ getContext: () => ctx }) }
})

describe('rendu des meubles', () => {
  for (const mod of MODELES)
    it(`${mod.nom} : le dessin garde les cotes exactes et ne change ni le débit ni les achats`, () => {
      const m = construireMeuble(mod, MATERIAUX_DE_BASE)
      const avant = JSON.stringify([m, listeDebit([{ meuble: m }])])
      for (const p of m.pieces) {
        const g = geometriePiece(p)
        g.computeBoundingBox()
        const t = g.boundingBox!.getSize(new Vector3()).toArray()
        t.forEach((x, a) => expect(x, `${p.nom}, axe ${a}`).toBeCloseTo(p.taille[a], 2))
        expect(g.boundingBox!.getCenter(new Vector3()).length(), p.nom).toBeLessThan(0.01)
      }
      const groupe = groupeMeuble(m, MATERIAUX_DE_BASE)
      ouvrirGroupe(groupe, m, toutOuvert(m))
      ouvrirGroupe(groupe, m, {})
      // Chaque objet cliquable renvoie à une pièce du meuble, ou à rien.
      const ids = new Set(m.pieces.map((p) => p.id))
      groupe.traverse((o) => { if (o.userData.piece) expect(ids.has(o.userData.piece)).toBe(true) })
      for (const p of m.pieces.filter((q) => q.genre === 'equipement')) {
        const mesh = groupe.children.find((o) => o.userData.piece === p.id)!
        const b = new Box3().setFromObject(mesh), attendu = new Box3().setFromCenterAndSize(new Vector3(), new Vector3(...p.taille)).applyMatrix4(matricePiece(p).setPosition(0, 0, 0)).max
        const c = new Vector3().applyMatrix4(matricePiece(p))
        expect(b.min.clone().sub(c).add(attendu).toArray().every((x) => x > -3), p.nom).toBe(true)
        expect(b.max.clone().sub(c).sub(attendu).toArray().every((x) => x < 3), p.nom).toBe(true)
      }
      expect(JSON.stringify([m, listeDebit([{ meuble: m }])])).toBe(avant)
    })

  it('le robinet rabattable passe sous les lattes quand la cuisine est rentrée', () => {
    const m = construireMeuble(MODELES.find((x) => x.id === 'peignecuisine')!, MATERIAUX_DE_BASE)
    const g = groupeMeuble(m, MATERIAUX_DE_BASE)
    const plan = m.pieces.find((p) => p.nom.startsWith('Plan de travail'))!
    const lattes = Math.min(...m.pieces.filter((p) => p.nom.startsWith('Latte')).map((p) => p.pos[1]))
    const haut = () => new Box3().setFromObject(g.children.find((o) => o.userData.piece === plan.id)!).max.y
    ouvrirGroupe(g, m, {})
    g.updateMatrixWorld(true)
    expect(haut()).toBeLessThan(lattes)
    ouvrirGroupe(g, m, toutOuvert(m))
    g.updateMatrixWorld(true)
    expect(haut()).toBeGreaterThan(lattes)
  })

  it('chaque prise a son propre dessin, dans son encombrement', () => {
    for (const [nom, t] of [['Prise USB-A et USB-C 12 V', 60], ['Prise allume-cigare 12 V', 60], ['Prise 230 V', 80]] as const) {
      const o = dessinerPrise({ nom, taille: [t, t, 45] } as unknown as Piece)!
      const b = new Box3().setFromObject(o)
      b.getSize(new Vector3()).toArray().forEach((x, a) => expect(x, `${nom}, axe ${a}`).toBeCloseTo([t, t, 45][a], 0))
    }
    expect(dessinerPrise({ nom: 'Kit prise extérieure', taille: [80, 80, 45] } as unknown as Piece)).toBeNull()
  })

  for (const mod of MODELES.filter((m) => m.id.startsWith('eq')))
    it(`${mod.nom} : chaque modèle vendu a un dessin réaliste, à ses vraies cotes`, () => {
      for (const v of mod.modeles ?? [{ nom: mod.nom, taille: mod.taille, params: {} }]) {
        const [p] = construireMeuble(mod, MATERIAUX_DE_BASE, v).pieces, o = dessinerAppareil(p)
        expect(o, v.nom).not.toBeNull()
        const b = new Box3().setFromObject(o!)
        b.min.toArray().forEach((x, a) => expect(Math.abs(x + p.taille[a] / 2), `${v.nom}, axe ${a}, ${x} pour ${-p.taille[a] / 2}`).toBeLessThan(4))
        b.max.toArray().forEach((x, a) => expect(Math.abs(x - p.taille[a] / 2), `${v.nom}, axe ${a}, ${x} pour ${p.taille[a] / 2}`).toBeLessThan(4))
      }
    })
})
