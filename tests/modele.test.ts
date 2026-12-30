import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MATERIAUX_DE_BASE } from '../src/modele/materiaux'
import { bornesTaille, construireMeuble, MODELES, optionsLimitees } from '../src/modele/meublesPrets'
import { bornes, etirer } from '../src/modele/etirer'
import { listeDebit, surfacePiece } from '../src/modele/debit'
import { controler, largeurEntre, matriceInstance } from '../src/modele/controles'
import { controlerOuvertures, encombrementOuvert, mouvements, nettoyerOuvertures, ouvertureSimple, peigneSimple, toutOuvert } from '../src/modele/ouvertures'
import { matricePiece } from '../src/modele/controles'
import { Matrix3, Matrix4, Vector3 } from 'three'
import { OBB } from 'three/addons/math/OBB.js'
import { peigneDe } from '../src/modele/bloc'
import type { Meuble, Piece, V3, Vehicule } from '../src/modele/types'

const mats = MATERIAUX_DE_BASE

/** Les huit combinaisons de tailles extrêmes : un meuble doit rester faisable partout entre ses limites. */
const coinsTaille = (m: (typeof MODELES)[number]) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [0, 1, 2].map((a) => ((k >> a) & 1 ? m.max[a] : m.min[a])) as V3)

describe('meubles prêts', () => {
  for (const m of MODELES)
    for (const [cas, taille] of [['défaut', m.taille], ...coinsTaille(m).map((t) => [t.join(' × '), t])] as [string, V3][])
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
          // Les pièces inclinées sont vérifiées plus bas, avec leur vraie forme.
          if (p.rot.some(Boolean) || q.rot.some(Boolean)) continue
          const commun = [0, 1, 2].every((a) => Math.min(p.pos[a] + p.taille[a], q.pos[a] + q.taille[a]) - Math.max(p.pos[a], q.pos[a]) > 0.6)
          expect(commun, `${p.nom} et ${q.nom}`).toBe(false)
        }
      })
})

describe('limites de taille', () => {
  it('chaque minimum est expliqué', () => {
    for (const m of MODELES.filter((x) => x.categorie !== 'Équipements')) expect(m.raisons?.every((r) => r.length > 10), m.nom).toBe(true)
  })
  it('le bloc cuisine descend sous 350 mm de profondeur', () => {
    const b = construireMeuble(MODELES.find((x) => x.id === 'cuisine')!, mats, { taille: [1000, 880, 300] })
    expect(b.taille[2]).toBe(300)
    expect(optionsLimitees(b, mats).map((o) => [o.cle, o.valeur])).toEqual([['evierP', 200]])
  })
  it('un lit pliant étroit ne peut pas être trop haut : ses pieds dépasseraient', () => {
    const m = MODELES.find((x) => x.id === 'litportefeuille')!
    const b = construireMeuble(m, mats, { taille: [600, 500, 950] })
    const { max, raisonMax } = bornesTaille(m, b, mats)
    expect(max[1]).toBeLessThan(m.max[1])
    expect(raisonMax[1]).toContain('pieds')
  })
})

describe('ouvertures', () => {
  const obb = (m: Meuble, d: ReturnType<typeof mouvements>) => m.pieces.map((p) => {
    const mat = (d.get(p.id) ?? new Matrix4()).clone().multiply(matricePiece(p))
    return new OBB(new Vector3().setFromMatrixPosition(mat), new Vector3(...p.taille).multiplyScalar(0.5).subScalar(0.6).max(new Vector3(0.05, 0.05, 0.05)), new Matrix3().setFromMatrix4(mat))
  })
  const cas = MODELES.flatMap((m) => {
    const extremes = m.params.length ? [Object.fromEntries(m.params.map((q) => [q.cle, q.min])), Object.fromEntries(m.params.map((q) => [q.cle, q.max]))] : []
    return [m.taille, ...coinsTaille(m)].flatMap((taille) => [undefined, ...extremes].map((params) => construireMeuble(m, mats, { taille, params }))).filter((b) => b.ouvertures!.length)
  })
  for (const b of cas)
    it(`${b.nom} ${b.taille.join(' × ')} ${JSON.stringify(b.params)} : rien ne se traverse, fermé, ouvert ou séparément`, () => {
      expect(new Set(b.ouvertures!.map((o) => o.id)).size).toBe(b.ouvertures!.length)
      for (const etat of [{}, toutOuvert(b), ...b.ouvertures!.map((o) => ({ [o.id]: 1 }))]) {
        const boites = obb(b, mouvements(b, etat))
        for (let i = 0; i < boites.length; i++) {
          const pts = boites[i]
          const bas = pts.center.y - pts.halfSize.dot(new Vector3(...[0, 1, 2].map((k) => Math.abs(pts.rotation.elements[k * 3 + 1])) as V3))
          // Un store est accroché en haut du van : sa barre descend plus bas que lui.
          if (!b.flanc) expect(bas, `${b.pieces[i].nom} sous le plancher`).toBeGreaterThan(-0.1)
          for (let j = i + 1; j < boites.length; j++)
            expect(boites[i].intersectsOBB(boites[j]), `${b.pieces[i].nom} et ${b.pieces[j].nom} (${Object.keys(etat)})`).toBe(false)
        }
      }
    })
  it('les lits atteignent la taille demandée une fois dépliés', () => {
    const deplie = (id: string) => { const b = construireMeuble(MODELES.find((m) => m.id === id)!, mats); return encombrementOuvert(b, { [b.ouvertures!.find((o) => o.genre === 'lit')!.id]: 1 }) }
    expect(deplie('peignelong')[2]).toBe(1900)
    expect(deplie('peignelarg')[2]).toBe(1150)
    expect(deplie('peignecuisine')[2]).toBe(1150)
    expect(deplie('litportefeuille')[2]).toBe(1900)
    expect(deplie('litdeuxassises')[2]).toBe(1900)
    expect(deplie('dinette').slice(0, 1)).toEqual([1900])
  })
  it('le lit à deux assises : l’assise mobile reste à plat, le milieu monte, et la nuit tout est au même niveau', () => {
    const b = construireMeuble(MODELES.find((m) => m.id === 'litdeuxassises')!, mats), o = b.ouvertures!.find((x) => x.genre === 'lit')!
    const coussins = b.pieces.filter((q) => /^Coussin/.test(q.nom)), dessus = b.pieces.find((q) => q.nom.startsWith('Coussin d’assise ext'))!
    const haut = (q: (typeof b.pieces)[number], t: number) => {
      const m4 = (mouvements(b, { [o.id]: t }).get(q.id) ?? new Matrix4()).clone().multiply(matricePiece(q))
      return Math.max(...[-1, 1].flatMap((y) => [-1, 1].map((z) => new Vector3(0, (y * q.taille[1]) / 2, (z * q.taille[2]) / 2).applyMatrix4(m4).y)))
    }
    const y = dessus.pos[1] + dessus.taille[1]
    expect(coussins).toHaveLength(4)
    for (const q of coussins) expect(haut(q, 1), q.nom).toBeCloseTo(y, 3)
    for (const t of [0, 0.2, 0.4, 0.6, 0.8]) {
      expect(haut(coussins.find((q) => q.nom.startsWith('Coussin d’assise int'))!, t)).toBeCloseTo(y, 3)
      expect(haut(coussins.find((q) => q.nom.startsWith('Coussin de dossier int'))!, t)).toBeGreaterThan(y + 20)
    }
  })
  it('le lit à deux assises : les tiroirs sortent vers les portes arrière, à l’opposé du lit', () => {
    const b = construireMeuble(MODELES.find((m) => m.id === 'litdeuxassises')!, mats)
    const z = (genre: string) => b.ouvertures!.filter((o) => o.genre === genre).map((o) => {
      const ids = o.etapes[0].pieces, mv = mouvements(b, { [o.id]: 1 })
      return new Vector3().setFromMatrixPosition(mv.get(ids[0])!.clone().multiply(matricePiece(b.pieces.find((q) => q.id === ids[0])!))).z - new Vector3().setFromMatrixPosition(matricePiece(b.pieces.find((q) => q.id === ids[0])!)).z
    })
    expect(z('tiroir')).toHaveLength(2)
    for (const d of z('tiroir')) expect(d).toBeLessThan(-600)
    expect(z('lit')[0]).toBeGreaterThan(500)
  })
  it('la cuisine coulissante tient dans le Kangoo 2 Maxi, lit déplié et tiroir sorti par les portes arrière', () => {
    const v = (JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8')) as { vehicules: (Vehicule & { portes: { arriere: { largeur: number; hauteur: number } } })[] }).vehicules.find((x) => x.id === 'renault-kangoo-2-maxi')!
    const m = MODELES.find((x) => x.id === 'peignecuisine')!
    for (const cote of [1, -1]) {
      const b = construireMeuble(m, mats, { params: { sortie: cote > 0 ? 0 : 1 } })
      const i = { id: 'i', meuble: b, pos: [cote * (largeurEntre(v, 0, b.taille[1]) / 2 - b.taille[2] / 2), 0, -(v.chargement.longueur - b.taille[0]) / 2] as V3, rotY: cote > 0 ? 270 : 90 }
      expect(controler([i], v)).toEqual([])
      expect(controlerOuvertures([i], v)).toEqual([])
      const tiroir = b.ouvertures!.find((o) => o.nom === 'Tiroir cuisine')!
      const mv = mouvements(b, { [tiroir.id]: 1 })
      for (const p of b.pieces.filter((q) => tiroir.etapes[0].pieces.includes(q.id))) for (const s of [-1, 1]) for (const h of [-1, 1]) {
        const c = new Vector3(0, (h * p.taille[1]) / 2, (s * p.taille[2]) / 2).applyMatrix4(matriceInstance(i).multiply(mv.get(p.id)!).multiply(matricePiece(p)))
        expect(c.z, p.nom).toBeLessThan(-v.chargement.longueur / 2 + 20)
        expect(Math.abs(c.x), p.nom).toBeLessThan(v.portes.arriere.largeur / 2)
        expect(c.y, p.nom).toBeLessThan(v.portes.arriere.hauteur)
      }
    }
  })
  it('garde les mêmes identifiants quand le meuble est recalculé', () => {
    const m = MODELES.find((x) => x.id === 'cuisine')!
    expect(construireMeuble(m, mats).ouvertures!.map((o) => o.id)).toEqual(construireMeuble(m, mats, { taille: [1200, 900, 500] }).ouvertures!.map((o) => o.id))
  })
  it('suit le meuble étiré et oublie les pièces supprimées', () => {
    const b: Meuble = { ...construireMeuble(MODELES.find((x) => x.id === 'basportes')!, mats), modele: undefined }
    const r = etirer(b, [1000, 700, 600])
    const porte = r.pieces.find((q) => q.nom === 'Porte 2')!
    const e = r.ouvertures![1].etapes[0]
    expect(e.pivot[0]).toBeCloseTo(porte.pos[0] + porte.taille[0], 0)
    expect(e.pivot[2]).toBe(600)
    expect(nettoyerOuvertures({ ...r, pieces: r.pieces.filter((q) => q !== porte) }).ouvertures).toHaveLength(1)
  })
  it('ouvre une façade faite à la main vers l’avant', () => {
    const b = construireMeuble(MODELES.find((x) => x.id === 'basportes')!, mats, { params: { portes: 1 } })
    const porte = b.pieces.find((q) => q.nom === 'Porte')!
    for (const sens of ['gauche', 'droite', 'haut', 'bas'] as const) {
      const o = ouvertureSimple([porte], sens)
      const c = new Vector3(400, 350, 392).applyMatrix4(mouvements({ ...b, ouvertures: [o] }, { [o.id]: 1 }).get(porte.id)!)
      expect(c.z, sens).toBeGreaterThan(650)
    }
  })
  it('glisse vers les quatre côtés et fait un lit peigne avec ses propres lattes', () => {
    const boite = (nom: string, pos: V3, taille: V3): Piece => ({ id: nom, nom, genre: 'barre', materiau: 'x', axe: 0, pos, taille, rot: [0, 0, 0], fil: 'libre', decoupes: [] })
    const planche = boite('Planche', [0, 0, 0], [600, 20, 400])
    expect((['tiroir', 'tiroirarriere', 'tiroirdroite', 'tiroirgauche'] as const).map((x) => ouvertureSimple([planche], x).etapes[0]).map((e) => [e.axe, e.valeur])).toEqual([[2, 400], [2, -400], [0, 600], [0, -600]])
    const lattes = Array.from({ length: 8 }, (_, k) => boite(`L${k}`, [k * 80, 375, 0], [70, 20, k % 2 ? 680 : 700]))
    // La traverse ne touche que les lattes paires et sort avec elles, vers l’avant.
    const traverse = boite('Traverse', [0, 330, 690], [560, 45, 30]), pied = boite('Pied', [0, 0, 690], [45, 330, 30])
    const l = peigneSimple([...lattes, traverse, pied])
    if (typeof l === 'string') throw new Error(l)
    expect(l.genre).toBe('lit')
    expect(l.etapes[0]).toMatchObject({ type: 'glisser', axe: 2, valeur: 530 })
    expect(l.etapes[0].pieces.sort()).toEqual(['L0', 'L2', 'L4', 'L6', 'Pied', 'Traverse'])
    expect(peigneDe({ ouvertures: [l] } as Meuble)).toEqual({ face: 'avant', sortie: 530 })
    expect(peigneSimple(lattes.slice(0, 2))).toContain('quatre lattes')
    expect(peigneSimple(lattes.map((p, k) => ({ ...p, pos: [k * 70, 375, 0] as V3 })))).toContain('1 mm')
  })
  it('signale une porte bloquée par le meuble d’en face', () => {
    const v: Vehicule = { id: 'x', marque: '', modele: '', variante: '', fichier: null, dimensions: { longueur: 5000, largeur: 2000, hauteur: 2500 }, chargement: { longueur: 3000, largeur: 1800, hauteur: 1900, position: { x: 0, y: 600, z: 0 } }, passagesRoue: null }
    const meuble = construireMeuble(MODELES.find((x) => x.id === 'basportes')!, mats)
    const a = { id: 'a', meuble, pos: [0, 0, -700] as V3, rotY: 0 }
    expect(controlerOuvertures([a, { id: 'b', meuble, pos: [0, 0, 600], rotY: 180 }], v)).toEqual([])
    expect(controlerOuvertures([a, { id: 'b', meuble, pos: [0, 0, 0], rotY: 180 }], v)).toHaveLength(4)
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
