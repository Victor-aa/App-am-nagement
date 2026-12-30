import { describe, expect, it } from 'vitest'
import { Matrix3, Matrix4, Vector3 } from 'three'
import { OBB } from 'three/addons/math/OBB.js'
import { changerZone, COTES_BLOC, couperZone, feuilles, noeudDe, peigneDe, retirerZone, taillerZone, zoneDe, zonesVues } from '../src/modele/bloc'
import { matricePiece } from '../src/modele/controles'
import { bornes } from '../src/modele/etirer'
import { MATERIAUX_DE_BASE as MAT } from '../src/modele/materiaux'
import { bornesTaille, construireMeuble, echecsBloc, modele, optionsLimitees } from '../src/modele/meublesPrets'
import { notice } from '../src/modele/notice'
import { faceDe, mouvements } from '../src/modele/ouvertures'
import { niveau, soliditeMeuble } from '../src/modele/solidite'
import type { CoteBloc, GenreZone, Meuble, ReglagesBloc, V3, ZoneBloc } from '../src/modele/types'

const BLOC = modele('bloc')!
const faire = (bloc?: ReglagesBloc, taille: V3 = BLOC.taille, params?: Record<string, number>) => construireMeuble(BLOC, MAT, { taille, bloc, params })
const z = (face: CoteBloc, c: Partial<ZoneBloc>, b?: ReglagesBloc, id: string = face) => changerZone(b, face, id, c)

/** Hasard rejouable, pour des blocs toujours pareils d'un essai à l'autre. */
const hasard = (graine: number) => () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648 }
function auHasard(graine: number): { bloc: ReglagesBloc; taille: V3; params: Record<string, number> } {
  const r = hasard(graine * 7919 + 13), parmi = <T,>(l: readonly T[]) => l[Math.floor(r() * l.length)]
  let b: ReglagesBloc = {}
  for (const face of COTES_BLOC) if (r() < 0.6) {
    for (let k = Math.floor(r() * 4); k > 0; k--) b = couperZone(b, face, parmi(feuilles(noeudDe(b, face))).id, parmi(['colonnes', 'rangs'] as const))
    for (const f of feuilles(noeudDe(b, face)))
      b = z(face, { genre: parmi<GenreZone>(['panneau', 'tiroir', 'long', 'porte', 'vide', 'tiroir']), tablettes: parmi([0, 1, 3]), battants: parmi([1, 2] as const), charniere: parmi(['gauche', 'droite', 'haut', 'bas'] as const) }, b, f.id)
  }
  b.dessus = parmi(['panneau', 'panneau', 'lattes', 'couvercle', 'vide'] as const)
  if (r() < 0.35) b.peigne = { face: parmi(COTES_BLOC), sortie: 100 + r() * 1500 }
  const t = (k: number) => Math.round(BLOC.min[k] + (BLOC.max[k] - BLOC.min[k]) * r() * (r() < 0.5 ? 0.4 : 1))
  const taille: V3 = [t(0), t(1), t(2)]
  if (Math.max(taille[0], taille[2]) > 1200) taille[1] = Math.min(taille[1], 1200)
  return { bloc: b, taille, params: { dessous: r() < 0.3 ? 0 : 1 } }
}

const obb = (m: Meuble, etat: Record<string, number>) => {
  const d = mouvements(m, etat)
  return m.pieces.map((p) => {
    const mat = (d.get(p.id) ?? new Matrix4()).clone().multiply(matricePiece(p))
    return new OBB(new Vector3().setFromMatrixPosition(mat), new Vector3(...p.taille).multiplyScalar(0.5).subScalar(0.6), new Matrix3().setFromMatrix4(mat))
  })
}

function verifier(m: Meuble) {
  const b = bornes(m.pieces)
  for (const a of [0, 1, 2]) { expect(b.min[a]).toBeGreaterThanOrEqual(-0.01); expect(b.max[a]).toBeLessThanOrEqual(m.taille[a] + 0.01) }
  const ids = m.ouvertures!.map((o) => o.id)
  expect(new Set(ids).size).toBe(ids.length)
  for (const p of m.pieces) expect(p.taille.every(Number.isInteger) && Math.min(...p.taille) > 0, `${p.nom} ${p.taille}`).toBe(true)
  for (const etat of [{}, ...ids.map((o) => ({ [o]: 1 }))]) {
    const l = obb(m, etat)
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (l[i].intersectsOBB(l[j])) expect.fail(`${m.pieces[i].nom} et ${m.pieces[j].nom} (${Object.keys(etat)})`)
  }
}

describe('bloc à modeler', () => {
  it.each(Array.from({ length: 400 }, (_, i) => i))('bloc au hasard %i : tient dans sa taille, rien ne se traverse, tout se monte et se débite', (g) => {
    const { bloc, taille, params } = auHasard(g), m = faire(bloc, taille, params)
    verifier(m)
    const n = notice(m, 0)
    expect([n.aPrevoir, n.enTrop]).toEqual([[], []])
    for (const p of m.pieces.filter((x) => x.genre === 'panneau')) {
      const mat = MAT.find((x) => x.id === p.materiau)!, [a, b] = [0, 1, 2].filter((k) => k !== p.axe).map((k) => p.taille[k])
      expect(Math.max(a, b) <= mat.longueur && Math.min(a, b) <= mat.largeur, `${p.nom} ${a} × ${b}`).toBe(true)
    }
    for (const p of m.pieces.filter((x) => x.genre === 'barre')) expect(Math.max(...p.taille)).toBeLessThanOrEqual(MAT.find((x) => x.id === p.materiau)!.longueur)
    expect(soliditeMeuble(m, MAT).sansAppui.map((p) => p.nom)).toEqual([])
    // Chaque zone est faite, ou l'application dit pourquoi elle ne l'est pas.
    const refus = new Set(echecsBloc(m, MAT).map((e) => e.zone))
    for (const f of COTES_BLOC) for (const x of feuilles(noeudDe(bloc, f))) if (['tiroir', 'long', 'porte'].includes(x.genre)) expect(m.ouvertures!.some((o) => o.id.startsWith(x.id)) || refus.has(x.id), x.id).toBe(true)
  })

  const nom = (m: Meuble, n: string) => m.pieces.find((p) => p.nom === n)
  const rangees = (n: number, face: CoteBloc, genre: GenreZone) => {
    let b: ReglagesBloc = {}
    for (let i = 1; i < n; i++) b = couperZone(b, face, feuilles(noeudDe(b, face))[0].id, 'colonnes')
    for (const f of feuilles(noeudDe(b, face))) b = z(face, { genre }, b, f.id)
    return b
  }

  it('un bloc neuf est une simple caisse fermée', () => {
    expect(faire().pieces.map((p) => p.nom).sort()).toEqual(['Côté droit', 'Côté gauche', 'Dessous', 'Dessus', 'Façade arrière', 'Façade avant', 'Traverse du dessus 1', 'Traverse du dessus 2'])
    expect(faire().ouvertures).toEqual([])
  })
  it('un grand tiroir prend toute la longueur du bloc, un tiroir ordinaire 500 mm', () => {
    const long = faire(rangees(2, 'avant', 'long'), [1200, 400, 1900]), court = faire(z('avant', { genre: 'tiroir' }), [500, 400, 1900])
    expect(long.ouvertures!.map((o) => [o.nom, o.etapes[0].valeur])).toEqual([['Grand tiroir 1', 1850], ['Grand tiroir 2', 1850]])
    expect(court.ouvertures![0].etapes[0].valeur).toBe(500)
    expect(long.quincaillerie).toContainEqual({ nom: 'Paires de glissières forte charge verrouillables 1850 mm', quantite: 2 })
  })
  it.each(COTES_BLOC)('un tiroir et une porte s’ouvrent du côté %s', (face) => {
    for (const genre of ['tiroir', 'long', 'porte'] as const) for (const charniere of ['gauche', 'droite', 'haut', 'bas'] as const) {
      const m = faire(z(face, { genre, charniere })), o = m.ouvertures![0]
      expect(faceDe(m, o)).toBe(face)
      const p = m.pieces.find((x) => o.etapes[0].pieces.includes(x.id))!, d = mouvements(m, { [o.id]: 1 }).get(p.id)!
      const c = new Vector3().setFromMatrixPosition(d.clone().multiply(matricePiece(p))), [a, s] = { avant: [2, 1], arriere: [2, -1], droite: [0, 1], gauche: [0, -1] }[face]
      const v = c.getComponent(a)
      expect(s > 0 ? v > m.taille[a] : v < 0, `${genre} ${charniere} ${c.toArray()}`).toBe(true)
    }
  })
  it('enlever une façade laisse la place vide, et la remettre redonne le même bloc', () => {
    const vide = faire(z('avant', { genre: 'vide' }))
    expect(nom(vide, 'Façade avant')).toBeUndefined()
    expect(faire(z('avant', { genre: 'panneau' }, vide.bloc)).pieces.map((p) => [p.nom, p.pos])).toEqual(faire().pieces.map((p) => [p.nom, p.pos]))
  })
  it('dans un bloc de 300 mm, le tiroir garde 250 mm et la glacière passe', () => {
    const libre = (m: Meuble) => {
      const o = m.ouvertures![0].etapes[0].pieces, fond = m.pieces.find((p) => o.includes(p.id) && p.nom.endsWith('fond'))!, haut = fond.pos[1] + fond.taille[1]
      return Math.min(...m.pieces.filter((p) => !o.includes(p.id) && p.pos[1] >= haut && [0, 2].every((a) => Math.min(p.pos[a] + p.taille[a], fond.pos[a] + fond.taille[a]) - Math.max(p.pos[a], fond.pos[a]) > 1)).map((p) => p.pos[1])) - haut
    }
    const cote = (m: Meuble) => m.pieces.find((p) => p.nom.includes('iroir') && p.nom.endsWith('côté gauche'))!.taille[1]
    const glaciere = 257
    for (const face of COTES_BLOC) for (const genre of ['tiroir', 'long'] as const) {
      const m = faire(z(face, { genre }), [700, 300, 700])
      expect(cote(m)).toBeGreaterThanOrEqual(250)
      expect(libre(m)).toBeGreaterThanOrEqual(glaciere)
    }
    // Large ouverture : le dessus s'épaissit au lieu de prendre une traverse, et reste solide.
    for (const [taille, face] of [[[1200, 300, 700], 'avant'], [[1800, 300, 600], 'gauche'], [[1900, 300, 1000], 'gauche']] as [V3, CoteBloc][]) {
      const m = faire(z(face, { genre: 'long' }), taille)
      expect(cote(m)).toBeGreaterThanOrEqual(250)
      expect(m.pieces.filter((p) => p.nom.startsWith('Traverse'))).toEqual([])
      expect(soliditeMeuble(m, MAT).verifiees.filter((v) => v.piece.nom === 'Dessus' && niveau(v))).toEqual([])
    }
    // Trop large pour se passer de traverse : l'application propose de couper la façade.
    const large = faire(z('avant', { genre: 'long' }), [1800, 300, 600]), coupe = faire(rangees(2, 'avant', 'long'), [1800, 300, 600])
    expect(echecsBloc(large, MAT)).toEqual([expect.objectContaining({ conseil: true, raison: expect.stringContaining('colonnes') })])
    expect(cote(coupe)).toBeGreaterThanOrEqual(250)
    // Lit peigne : le tiroir qui sort par le bout ne perd que l'épaisseur des lattes.
    const lit = faire({ ...z('gauche', { genre: 'long' }), peigne: { face: 'avant', sortie: 440 } }, [1800, 300, 600])
    expect(libre(lit)).toBeGreaterThanOrEqual(245)
  })
  it('dit pourquoi un tiroir ne rentre pas, au lieu de le faire en silence', () => {
    const m = faire({ ...z('avant', { genre: 'long' }), faces: { avant: { id: 'avant', genre: 'long' }, arriere: { id: 'arriere', genre: 'tiroir' } } })
    expect(m.ouvertures).toHaveLength(1)
    expect(echecsBloc(m, MAT)).toEqual([expect.objectContaining({ face: 'arriere', zone: 'arriere', raison: expect.stringContaining('déjà prise') })])
    expect(echecsBloc(faire(z('avant', { genre: 'tiroir' }), [600, 400, 200]), MAT)[0].raison).toContain('200 mm')
  })
  it('coupe, règle et réunit des zones', () => {
    let b = couperZone(couperZone(undefined, 'avant', 'avant', 'colonnes'), 'avant', 'avant', 'colonnes')
    const vues = () => zonesVues(faire(b), MAT).filter((x) => x.face === 'avant')
    expect(vues().map((x) => x.l)).toEqual([400, 400, 400])
    b = taillerZone(b, 'avant', 'avant', 'colonnes', 400, 600)!
    expect(vues().map((x) => x.l)).toEqual([600, 300, 300])
    expect(taillerZone(b, 'avant', 'avant', 'rangs', 385, 200)).toBeNull()
    expect(taillerZone(b, 'avant', 'avant', 'colonnes', 600, 1190)).toBeNull()
    b = retirerZone(retirerZone(b, 'avant', 'avant'), 'avant', vues()[1].id)
    expect(vues()).toHaveLength(1)
    expect(zoneDe(b, 'avant', vues()[0].id)?.genre).toBe('panneau')
  })
  it('la taille maximale tient compte du format des panneaux', () => {
    const m = faire(undefined, [2400, 400, 700]), b = bornesTaille(BLOC, m, MAT)
    expect(b.max[1]).toBe(1200)
    expect(b.raisonMax[1]).toContain('second bloc')
  })
  it('devient un lit peigne du côté choisi, sans dépasser l’appui des lattes', () => {
    for (const face of COTES_BLOC) {
      const m = faire({ peigne: { face, sortie: 500 } }, [1000, 400, 1200])
      expect(peigneDe(m)).toEqual({ face, sortie: 500 })
      verifier(m)
    }
    const m = faire({ peigne: { face: 'avant', sortie: 3000 } }, [1900, 400, 700])
    expect(peigneDe(m)!.sortie).toBe(550)
    expect(optionsLimitees(m, MAT)).toEqual([{ cle: 'peigne', valeur: 550, raison: 'les lattes doivent garder 150 mm d’appui' }])
  })
  it('les grands blocs portent un matelas et deux personnes', () => {
    const cas: [V3, ReglagesBloc][] = [
      [[1900, 400, 1200], {}], [[1200, 400, 1900], rangees(2, 'avant', 'long')], [[1900, 400, 1200], { ...rangees(3, 'avant', 'long'), dessus: 'lattes' }],
      [[1900, 400, 700], { ...rangees(2, 'avant', 'long'), peigne: { face: 'avant', sortie: 550 } }], [[2400, 400, 2000], { ...z('avant', { genre: 'vide' }), dessus: 'lattes' }],
    ]
    for (const [taille, bloc] of cas) {
      const m = faire(bloc, taille), [L, H, P] = taille, plus = peigneDe(m)?.sortie ?? 0
      const mousse = (p: number) => [{ min: [0, H, 0] as V3, max: [L, H + 120, p] as V3 }], b = soliditeMeuble(m, MAT, { couchages: [mousse(P), mousse(P + plus)] })
      expect(b.sansAppui.map((p) => p.nom)).toEqual([])
      expect(b.verifiees.filter(niveau).map((v) => v.piece.nom), `${taille}`).toEqual([])
      expect(b.verifiees.some((v) => v.usage === 'couchage')).toBe(true)
    }
  })
})
