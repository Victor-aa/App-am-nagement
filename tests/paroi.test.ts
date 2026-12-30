import { readFileSync } from 'node:fs'
import { Matrix3, Vector3 } from 'three'
import { OBB } from 'three/addons/math/OBB.js'
import { describe, expect, it } from 'vitest'
import { adaptation, instanceReelle } from '../src/modele/adaptation'
import { controler, largeurA, largeurPour, matriceInstance, matricePiece } from '../src/modele/controles'
import { listeDebit, surfacePiece } from '../src/modele/debit'
import { sommets } from '../src/modele/formes'
import { MATERIAUX_DE_BASE } from '../src/modele/materiaux'
import { construireMeuble, MODELES } from '../src/modele/meublesPrets'
import { mouvements, toutOuvert } from '../src/modele/ouvertures'
import type { Instance, Meuble, Piece, V3, Vehicule } from '../src/modele/types'
import { calculerPlans } from '../src/optim/plan'

const catalogue = (JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8')) as { vehicules: Vehicule[] }).vehicules
const kangoo = catalogue.find((v) => v.id === 'renault-kangoo-2-maxi')!
const modele = (id: string, taille?: V3) => construireMeuble(MODELES.find((m) => m.id === id)!, MATERIAUX_DE_BASE, { taille })

/** Meuble plaqué contre la paroi, comme le fait le bouton. */
function plaquer(meuble: Meuble, v: Vehicule, rotY = 270, z = 0, y = 0, jeu = 5): Instance {
  const i: Instance = { id: 'i', meuble, pos: [0, y, z], rotY, adapte: { jeu } }
  const demi = meuble.taille[rotY % 180 ? 2 : 0] / 2
  return { ...i, pos: [Math.max(0, largeurPour(i, y, v) / 2 - demi), y, z] }
}
const placer = (meuble: Meuble, v: Vehicule) => Math.max(0, Math.min(v.chargement.hauteur - meuble.taille[1], 0))

const volume = (p: Piece) => { const m = matricePiece(p); return new OBB(new Vector3().setFromMatrixPosition(m), new Vector3(...p.taille).multiplyScalar(0.5).subScalar(0.6), new Matrix3().setFromMatrix4(m)) }

describe('adapter à la paroi', () => {
  for (const v of [kangoo, catalogue.find((x) => x.id === 'fiat-ducato-l2h2')!])
    for (const mod of MODELES.filter((m) => m.categorie !== 'Équipements'))
      for (const rotY of [270, 0, 15]) for (const z of [0, -438])
        it(`${v.modele}, ${mod.nom}, ${rotY}°, z ${z} : rien ne dépasse, rien ne se chevauche`, () => {
          const m = modele(mod.id)
          const bas = mod.poseHauteur ? v.chargement.hauteur - m.taille[1] : placer(m, v)
          const i = plaquer(m, v, rotY, z, Math.max(0, bas))
          const a = adaptation(i, v)!
          const b = a.meuble
          expect(b.taille).toEqual(m.taille)
          const etats = [undefined, Object.fromEntries((b.ouvertures ?? []).filter((o) => o.genre === 'lit').map((o) => [o.id, 1]))]
          for (const e of etats) {
            const mv = mouvements(b, e)
            for (const p of b.pieces.filter((x) => x.genre !== 'equipement')) {
              expect(Math.min(...p.taille), p.nom).toBeGreaterThan(0)
              const mp = matriceInstance(i).multiply((mv.get(p.id) ?? matricePiece(p).identity()).clone()).multiply(matricePiece(p))
              const r = v.passagesRoue!
              for (const s of sommets(p)) {
                const q = s.applyMatrix4(mp)
                expect(Math.abs(q.x), `${p.nom} dans la paroi`).toBeLessThanOrEqual(largeurA(v, q.y) / 2 - 5 + 1.2)
                expect(q.y, `${p.nom} dans le plafond`).toBeLessThanOrEqual(v.chargement.hauteur + 0.8)
                const roue = Math.abs(q.x) > v.chargement.largeur / 2 - r.largeur + 1 && q.y < r.hauteur - 1 && Math.abs(q.z - r.z) < r.longueur / 2 - 1
                expect(roue, `${p.nom} dans le passage de roue`).toBe(false)
              }
            }
          }
          for (let j = 0; j < b.pieces.length; j++) for (let k = j + 1; k < b.pieces.length; k++) {
            const p = b.pieces[j], q = b.pieces[k]
            // Une pièce inclinée se compare avec sa vraie forme.
            if (p.rot.some(Boolean) || q.rot.some(Boolean)) { expect(volume(p).intersectsOBB(volume(q)), `${p.nom} et ${q.nom}`).toBe(false); continue }
            const commun = [0, 1, 2].every((x) => Math.min(p.pos[x] + p.taille[x], q.pos[x] + q.taille[x]) - Math.max(p.pos[x], q.pos[x]) > 0.8)
            expect(commun, `${p.nom} et ${q.nom}`).toBe(false)
          }
          for (const p of b.pieces) if (p.genre === 'panneau') expect(p.taille[p.axe]).toBe(m.pieces.find((x) => x.id === p.id)!.taille[p.axe])
          for (const o of b.ouvertures ?? []) for (const e of o.etapes) for (const id of e.pieces) expect(b.pieces.some((p) => p.id === id)).toBe(true)
          expect(toutOuvert(b)).toBeDefined()
        })

  it('suit la pente : les côtés prennent la forme de la paroi et le dessus devient moins profond', () => {
    const m = modele('basportes', [600, 900, 400])
    const i = plaquer(m, kangoo, 270, 700)
    const b = adaptation(i, kangoo)!.meuble
    const cote = b.pieces.find((p) => p.nom === 'Côté gauche')!
    expect(cote.contour!.length).toBeGreaterThan(4)
    const dessus = b.pieces.find((p) => p.nom === 'Dessus')!
    expect(dessus.contour).toBeUndefined()
    // Dessus à 900 mm : la paroi y est plus proche que le jeu de 5 mm ne le laisse au plus large.
    const recul = (largeurPour(i, 0, kangoo) - (largeurA(kangoo, 900) - 10)) / 2 - 5
    expect(m.pieces.find((p) => p.nom === 'Dessus')!.taille[2] - dessus.taille[2] - recul).toBeLessThan(1)
    expect(controler([{ ...i, adapte: undefined }], kangoo).map((a) => a.texte).join()).toContain('traverse la paroi')
    expect(controler([instanceReelle(i, kangoo)], kangoo)).toEqual([])
  })
  it('contourne le passage de roue', () => {
    const m = modele('etagere', [900, 600, 300])
    const i = plaquer(m, kangoo, 270, -438)
    expect(controler([{ ...i, adapte: undefined }], kangoo).some((a) => a.texte.includes('passage'))).toBe(true)
    expect(controler([instanceReelle(i, kangoo)], kangoo)).toEqual([])
  })
  it('se recalcule quand la paroi est corrigée et ne touche jamais au meuble d’origine', () => {
    const m = modele('basportes', [600, 900, 400]), copie = structuredClone(m)
    const i = plaquer(m, kangoo, 270, 700)
    const forme = (v: Vehicule) => adaptation(i, v)!.meuble.pieces.find((p) => p.nom === 'Côté gauche')!.contour
    const mesure = structuredClone(kangoo)
    mesure.chargement.profil![3].largeur -= 60
    expect(forme(mesure)).not.toEqual(forme(kangoo))
    expect(adaptation(i, kangoo)!.meuble.pieces.length).toBeGreaterThan(5)
    expect(m).toEqual(copie)
  })
  it('garde les creux d’un profil qui se resserre puis s’élargit', () => {
    const v = structuredClone(kangoo)
    v.passagesRoue = null
    v.chargement.profil = [{ hauteur: 0, largeur: 1400 }, { hauteur: 400, largeur: 1300 }, { hauteur: 800, largeur: 1400 }]
    const b = adaptation(plaquer(modele('basportes', [600, 800, 400]), v, 270, 0), v)!.meuble
    const c = b.pieces.find((p) => p.nom === 'Côté gauche')!
    expect(c.contour!.some(([u, y]) => Math.abs(y - 400) < 2 && u > 20)).toBe(true)
    expect(c.taille[1]).toBe(800)
  })
  it('raccourcit les tiroirs et leurs glissières', () => {
    const m = modele('tiroirs', [500, 800, 450])
    const r = adaptation(plaquer(m, kangoo, 270, -438), kangoo)!
    expect(r.notes.join()).toContain('raccourci')
    const total = (x: Meuble) => x.quincaillerie.filter((q) => q.nom.includes('glissières')).reduce((s, q) => s + q.quantite, 0)
    expect(total(r.meuble)).toBe(total(m))
    expect(r.meuble.quincaillerie).not.toEqual(m.quincaillerie)
  })
  it('reporte la forme dans la liste de débit, la surface et le plan', () => {
    const i = plaquer(modele('basportes', [600, 900, 400]), kangoo, 270, 700)
    const avant = listeDebit([i]).lignes, { lignes } = listeDebit([instanceReelle(i, kangoo)])
    const cote = lignes.find((l) => l.nom.startsWith('Côté gauche'))!
    expect(cote.quantite).toBe(2)
    expect(cote.contour).toBeDefined()
    expect(surfacePiece(cote.l, cote.h, [], cote.contour)).toBeLessThan((cote.l * cote.h) / 1e6)
    const besoin = (l: typeof lignes) => calculerPlans({ lignes: l, materiaux: MATERIAUX_DE_BASE, reglages: { trait: 3, bord: 0 }, dureeMs: 20 }).reduce((s, p) => s + p.besoin, 0)
    expect(besoin(lignes)).toBeLessThan(besoin(avant))
  })
  it('un véhicule sans parois inclinées ne change rien au meuble', () => {
    const v: Vehicule = { ...kangoo, passagesRoue: null, chargement: { ...kangoo.chargement, profil: undefined } }
    const m = modele('cuisine')
    expect(adaptation(plaquer(m, v), v)!).toMatchObject({ notes: [], changees: [] })
  })
  it('vérifie par échantillonnage que le bois retiré était bien dans la paroi', () => {
    // On ne doit pas retirer plus que nécessaire : juste sous le contour, un point enlevé est à moins de 7 mm de la paroi.
    const m = modele('basportes', [600, 900, 400]), i = plaquer(m, kangoo, 270, 700)
    const p = adaptation(i, kangoo)!.meuble.pieces.find((x) => x.nom === 'Côté gauche')!
    const mp = matriceInstance(i).multiply(matricePiece(p))
    const pente = p.contour!.filter(([u, y]) => u < 200 && y > 0)
    for (const [u, y] of pente) {
      const q = new Vector3(0, y - p.taille[1] / 2, u - p.taille[2] / 2).applyMatrix4(mp)
      expect(largeurA(kangoo, q.y) / 2 - Math.abs(q.x)).toBeLessThan(7)
    }
  })
})
