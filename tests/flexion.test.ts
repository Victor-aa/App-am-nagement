import { describe, expect, it } from 'vitest'
import { barreChargee, PlaqueAppuyee, type Plaque } from '../src/modele/flexion'

const D = 1e6, nu = 0.3
const plaque = (l: number, h: number, o: Partial<Plaque> = {}): Plaque => ({ l, h, D, DT: (D * (1 - nu)) / 2, nu, appuis: [], raidisseurs: [], plein: () => true, reperes: { u: [], v: [] }, ...o })
const gauche = { u0: 0, u1: 0, v0: 0, v1: 400 }, droite = { u0: 800, u1: 800, v0: 0, v1: 400 }
const tout = (l: number, h: number, q: number) => [{ zone: { u0: 0, u1: l, v0: 0, v1: h }, force: q * l * h }]
/** Écart relatif avec la formule des manuels. */
const pres = (x: number, y: number, tol = 0.04) => expect(Math.abs(x / y - 1), `${x} au lieu de ${y}`).toBeLessThan(tol)

describe('flexion', () => {
  it('retrouve la poutre posée sur deux appuis, chargée partout', () => {
    const e = new PlaqueAppuyee(plaque(800, 400, { nu: 0, DT: D / 2, appuis: [gauche, droite] })).charger(tout(800, 400, 0.001))
    pres(e.fleche, (5 * 0.001 * 800 ** 4) / (384 * D))
    pres(e.moment, (0.001 * 800 ** 2) / 8)
    expect(e.portee).toBe(800)
  })

  it('retrouve la plaque carrée posée sur ses quatre côtés', () => {
    const c = 600, bords = [{ u0: 0, u1: 0, v0: 0, v1: c }, { u0: c, u1: c, v0: 0, v1: c }, { u0: 0, u1: c, v0: 0, v1: 0 }, { u0: 0, u1: c, v0: c, v1: c }]
    const e = new PlaqueAppuyee(plaque(c, c, { appuis: bords })).charger(tout(c, c, 0.001))
    // Timoshenko, table 8 : 0,00406 q a⁴ / D et 0,0479 q a².
    pres(e.fleche, (0.00406 * 0.001 * c ** 4) / D)
    pres(e.moment, 0.0479 * 0.001 * c ** 2, 0.06)
  })

  it('retrouve la plaque carrée posée sur trois côtés, le quatrième libre', () => {
    const c = 600, bords = [{ u0: 0, u1: 0, v0: 0, v1: c }, { u0: c, u1: c, v0: 0, v1: c }, { u0: 0, u1: c, v0: 0, v1: 0 }]
    const e = new PlaqueAppuyee(plaque(c, c, { appuis: bords })).charger(tout(c, c, 0.001))
    // Timoshenko, table 40 : 0,01286 q a⁴ / D au milieu du bord libre.
    pres(e.fleche, (0.01286 * 0.001 * c ** 4) / D)
  })

  it('un tasseau raidit la planche et reçoit son moment', () => {
    const EI = 4e8
    const r = { long: 'u' as const, pos: 200, de: 0, a: 800, EI, appuis: [[0, 0], [800, 800]] as [number, number][] }
    const nue = new PlaqueAppuyee(plaque(800, 400, { nu: 0, DT: D / 2, appuis: [gauche, droite] })).charger(tout(800, 400, 0.001))
    const raidie = new PlaqueAppuyee(plaque(800, 400, { nu: 0, DT: D / 2, appuis: [gauche, droite], raidisseurs: [r] })).charger(tout(800, 400, 0.001))
    // Le tasseau est aussi raide que la planche entière : ils se partagent la charge.
    pres(raidie.fleche, nue.fleche / 2, 0.12)
    pres(raidie.raidisseurs[0], (0.001 * 400 * 800 ** 2) / 8 / 2, 0.12)
  })

  it('refuse une planche qui ne tient pas', () => {
    expect(new PlaqueAppuyee(plaque(800, 400)).stable).toBe(false)
    expect(new PlaqueAppuyee(plaque(800, 400, { appuis: [gauche] })).stable).toBe(false)
    expect(new PlaqueAppuyee(plaque(800, 400, { appuis: [gauche, droite] })).stable).toBe(true)
  })

  it('retrouve la barre sur deux et trois appuis', () => {
    const EI = 3e8, l = 1000, F = 500
    const deux = barreChargee(l, EI, [[0, 0], [l, l]], 1, () => F)!
    pres(deux.fleche, (F * l ** 3) / (48 * EI))
    pres(deux.moment, (F * l) / 4)
    const trois = barreChargee(l, EI, [[0, 0], [500, 500], [l, l]], 1, () => F)!
    // Deux travées égales : 0,2074 F L sous la charge la plus défavorable.
    pres(trois.moment, 0.2074 * F * 500, 0.03)
    expect(trois.portee).toBeCloseTo(500)
    expect(barreChargee(l, EI, [[0, 0]], 1, () => F)).toBeNull()
  })
})
