import { describe, expect, it } from 'vitest'
import { optimiserBarres, optimiserPanneaux, type ADecouper, type Format, type Resultat } from '../src/optim/decoupe'

function verifier(pieces: ADecouper[], f: Format, r: Resultat) {
  expect(r.panneaux.flatMap((p) => p.placees.map((x) => x.cle)).sort()).toEqual(pieces.map((p) => p.cle).filter((c) => !r.impossibles.includes(c)).sort())
  for (const { placees, coupes } of r.panneaux) {
    for (const p of placees) {
      expect(p.x).toBeGreaterThanOrEqual(f.bord)
      expect(p.x + p.l).toBeLessThanOrEqual(f.l - f.bord + 1e-6)
      expect(p.y + p.h).toBeLessThanOrEqual(f.h - f.bord + 1e-6)
      const src = pieces.find((q) => q.cle === p.cle)!
      expect([p.l, p.h]).toEqual(p.tournee ? [src.h, src.l] : [src.l, src.h])
      if (p.tournee) expect(src.tournable).toBe(true)
      // Aucun trait de scie ne doit entamer une pièce.
      for (const c of coupes) {
        const [a0, a1, b0, b1] = c.sens === 'x' ? [p.x, p.x + p.l, p.y, p.y + p.h] : [p.y, p.y + p.h, p.x, p.x + p.l]
        const mord = c.pos < a1 - 1e-6 && c.pos + f.trait > a0 + 1e-6 && c.de < b1 - 1e-6 && c.a > b0 + 1e-6
        expect(mord).toBe(false)
      }
    }
    for (let i = 0; i < placees.length; i++) for (let j = i + 1; j < placees.length; j++) {
      const a = placees[i], b = placees[j], k = f.trait - 1e-6
      expect(a.x + a.l + k <= b.x || b.x + b.l + k <= a.x || a.y + a.h + k <= b.y || b.y + b.h + k <= a.y).toBe(true)
    }
  }
}

const f: Format = { l: 2500, h: 1220, trait: 3, bord: 0 }

describe('découpe des panneaux', () => {
  it('est réalisable sur 40 tirages au hasard', () => {
    let g = 1
    const h = (n: number) => { g = (g * 48271) % 2147483647; return g % n }
    for (let t = 0; t < 40; t++) {
      const pieces = Array.from({ length: 5 + h(35) }, (_, i) => ({ cle: `p${i}`, l: 60 + h(1200), h: 60 + h(700), tournable: h(3) > 0 }))
      const ff = { ...f, bord: h(2) * 10 }
      verifier(pieces, ff, optimiserPanneaux(pieces, ff, 1000, 60))
    }
  })
  it('trouve le découpage exact de quatre quarts de panneau', () => {
    const pieces = [1, 2, 3, 4].map((i) => ({ cle: `${i}`, l: 1248, h: 608, tournable: true }))
    expect(optimiserPanneaux(pieces, f, 200).panneaux).toHaveLength(1)
  })
  it('respecte le sens du fil et signale les pièces trop grandes', () => {
    const r = optimiserPanneaux([{ cle: 'a', l: 1000, h: 1500, tournable: false }, { cle: 'b', l: 1000, h: 1500, tournable: true }], f, 50)
    expect(r.impossibles).toEqual(['a'])
    expect(r.panneaux[0].placees[0].tournee).toBe(true)
  })
})

describe('découpe des barres', () => {
  it('compte le trait de scie', () => {
    const p = (n: number, longueur: number) => Array.from({ length: n }, (_, i) => ({ cle: `${i}`, longueur }))
    expect(optimiserBarres(p(2, 1200), 2400, 3).barres).toHaveLength(2)
    expect(optimiserBarres(p(2, 1198), 2400, 3).barres).toHaveLength(1)
  })
})
