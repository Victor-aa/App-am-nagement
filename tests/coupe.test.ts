import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { bande, couper, decoupe, enleve, hauteurGardee, LOIN, peau, reste, type Coupe } from '../src/scene/coupe'

const coupe = (murs: [number, number, number, number]): Coupe => ({ murs: new THREE.Vector4(...murs), avant: 1000, roue: new THREE.Vector3(-400, -250, 400) })
const p = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

describe('parois retirées', () => {
  const c = coupe([1200, 700, LOIN, LOIN])
  it('enlève la paroi et le toit au-dessus de l’espace à aménager', () => {
    expect(enleve(c, p(800, 600, 500))).toBe(true)
    expect(enleve(c, p(0, 1250, 0))).toBe(true)
    expect(enleve(c, p(-800, 600, 500))).toBe(false)
  })
  it('garde entiers la cabine, l’avant et les bas de caisse', () => {
    expect(enleve(c, p(800, 600, 1200))).toBe(false)
    expect(enleve(c, p(0, 1250, 1200))).toBe(false)
    expect(enleve(c, p(800, -100, 500))).toBe(false)
  })
  it('garde l’aile autour de la roue', () => {
    expect(hauteurGardee(c, -400)).toBe(150)
    expect(enleve(c, p(800, 140, -400))).toBe(false)
    expect(enleve(c, p(800, 160, -400))).toBe(true)
  })
  it('emporte le bas d’une porte ouverte', () => expect(enleve(c, p(800, -100, 500), false)).toBe(true))
  it('emporte un hayon incliné avec l’arrière', () => {
    const a = coupe([LOIN, LOIN, LOIN, 900])
    expect(enleve(a, p(0, 900, -600))).toBe(false)
    expect(enleve(a, p(0, 900, -600), true, 700)).toBe(true)
  })
})

describe('tranche de la tôle', () => {
  it('trouve la peau extérieure et relie ses bords', () => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(200, 100, 400))
    m.position.x = 10
    const r = peau([m], [2, 1, 0], [[-150, 0], [0, 0], [150, 0], [300, 0]])
    expect(r.slice(0, 3).map((x) => [Math.round(x.min), Math.round(x.max)])).toEqual([[-90, 110], [-90, 110], [-90, 110]])
    expect(r[3].max).toBe(-Infinity)
    expect(bande([[[0, 0, 0], [1, 0, 0]], [[0, 0, 1], [1, 0, 1]]]).index!.count).toBe(6)
  })
})

describe('matière de remplacement pour les ombres', () => {
  it('garde la découpe de la matière d’origine', () => {
    const c = coupe([1200, 700, LOIN, LOIN]), bas = { value: 1 }
    const [a, b, autre, seule] = [0, 1, 2, 3].map(() => new THREE.MeshStandardMaterial())
    couper(a, c, bas); couper(b, c, bas); couper(autre, c, { value: 1 })
    expect(decoupe(a)!.cle).toBe(decoupe(b)!.cle)
    expect(decoupe(a)!.cle).not.toBe(decoupe(autre)!.cle)
    expect(decoupe(seule)).toBeUndefined()
    const l = new THREE.MeshBasicMaterial()
    decoupe(a)!.refaire(l)
    expect(reste(l, p(800, 600, 500))).toBe(false)
    expect(reste(l, p(800, 600, 1200))).toBe(true)
  })
})
