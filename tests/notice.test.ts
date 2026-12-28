import { describe, expect, it } from 'vitest'
import { instanceReelle } from '../src/modele/adaptation'
import { reperer } from '../src/modele/debit'
import { MATERIAUX_DE_BASE } from '../src/modele/materiaux'
import { construireMeuble, MODELES } from '../src/modele/meublesPrets'
import { notice, seMonte, vissage, type Notice } from '../src/modele/notice'
import { ouvertureSimple } from '../src/modele/ouvertures'
import type { Instance, Meuble, Piece, V3, Vehicule } from '../src/modele/types'

const MONTABLES = MODELES.filter((m) => seMonte(construireMeuble(m, MATERIAUX_DE_BASE)))
const somme = (l: { nom: string; quantite: number }[]) => {
  const r: Record<string, number> = {}
  for (const q of l) r[q.nom] = (r[q.nom] ?? 0) + q.quantite
  return r
}

/** Chaque pièce est posée une fois, chaque article de la liste employé une fois, et rien ne se visse dans une pièce absente. */
function verifier(m: Meuble, n: Notice) {
  expect(n.reperes).toEqual(reperer(m, 1).reperes)
  const poses = new Map<string, number>()
  for (const e of n.etapes) {
    const presentes = new Set([...e.pieces, ...e.deja])
    for (const j of e.joints) { expect(presentes.has(j.de) && presentes.has(j.vers), `${m.nom}, ${e.titre}`).toBe(true); if (j.nombre) expect(j.longueur).toBeGreaterThan(0) }
    for (const t of vissage(e, n.reperes)) expect(t).not.toMatch(/undefined|NaN/)
    expect(JSON.stringify([e.titre, e.consignes, e.cotes, e.percages])).not.toMatch(/undefined|NaN|Infinity/)
    // Une partie mobile s'assemble d'abord, puis se monte : seul le montage compte.
    if (e.cle !== 'percage' && !e.titre.match(/^Assemble (le|les|la partie mobile|«)/)) for (const id of e.pieces) poses.set(id, (poses.get(id) ?? 0) + 1)
  }
  for (const p of m.pieces.filter((x) => !x.compris)) expect(poses.get(p.id), `${m.nom} : ${p.nom}`).toBe(1)
  expect(somme([...n.etapes.flatMap((e) => e.quincaillerie), ...n.enTrop])).toEqual(somme(m.quincaillerie))
}

describe('notice de montage', () => {
  it.each(MONTABLES.map((m) => [m.nom, m] as const))('%s : complète à toutes les tailles', (_n, mod) => {
    for (const taille of [mod.taille, mod.min, mod.max]) {
      const m = construireMeuble(mod, MATERIAUX_DE_BASE, { taille }), n = notice(m, 1)
      verifier(m, n)
      expect([n.aPrevoir, n.enTrop], `${taille}`).toEqual([[], []])
      expect(n.etapes.flatMap((e) => e.alertes).join()).not.toMatch(/ressortiraient|où visser/)
      for (const e of n.etapes.filter((x) => !['percage', 'fixation', 'equipement', 'couchage'].includes(x.cle))) {
        // Tout entre sans rien traverser, sauf la première pièce, qui attend les autres.
        const sans = e.pieces.filter((id) => !e.sorties[id])
        expect(sans.length, `${e.titre} ${taille}`).toBeLessThanOrEqual(e.deja.length ? 0 : 1)
      }
    }
  })

  it('assemble une fois les tiroirs identiques, et visse leur façade par l’intérieur', () => {
    const m = construireMeuble(MODELES.find((x) => x.id === 'tiroirs')!, MATERIAUX_DE_BASE), n = notice(m, 0)
    expect(n.etapes.filter((e) => e.titre.startsWith('Assemble les 4')).map((e) => [e.fois, e.pieces.length])).toEqual([[4, 5]])
    const f = n.etapes.find((e) => e.cle === 'facade')!
    const nom = (id: string) => m.pieces.find((p) => p.id === id)!.nom
    expect(f.joints.map((j) => [nom(j.de), nom(j.vers)])).toEqual([1, 2, 3, 4].map((k) => [`Tiroir ${k}, avant`, `Tiroir ${k}, façade`]))
    expect(Object.keys(somme(f.quincaillerie)).sort()).toEqual(['Loquets push-lock', 'Vis 4 × 25 mm'])
  })

  it('pose l’étagère à rebord par l’arrière, avant le fond', () => {
    const n = notice(construireMeuble(MODELES.find((x) => x.id === 'etagere')!, MATERIAUX_DE_BASE), 0)
    const cles = n.etapes.map((e) => e.cle)
    expect(cles.indexOf('etagere')).toBeLessThan(cles.indexOf('fond'))
    expect(Object.values(n.etapes.find((e) => e.cle === 'etagere')!.sorties)[0]).toEqual([0, 0, -1])
  })

  const panneau = (id: string, nom: string, axe: 0 | 1 | 2, taille: V3, pos: V3, rot: V3 = [0, 0, 0]): Piece =>
    ({ id, nom, genre: 'panneau', materiau: 'peuplier15', taille, pos, rot, axe, fil: 'libre', decoupes: [] })
  const cree: Meuble = {
    id: 'm', nom: 'Niche', categorie: 'Mes meubles', taille: [500, 400, 315], quincaillerie: [],
    pieces: [
      panneau('a', 'Côté', 0, [15, 400, 300], [0, 0, 0]), panneau('b', 'Côté', 0, [15, 400, 300], [485, 0, 0]),
      panneau('c', 'Tablette', 1, [470, 15, 300], [15, 0, 0]), panneau('d', 'Tablette', 1, [470, 15, 300], [15, 385, 0]),
      panneau('e', 'Porte', 2, [496, 396, 15], [2, 2, 300]),
    ],
  }
  it('convient à un meuble créé, et dit la quincaillerie que sa liste oublie', () => {
    const m = { ...cree, ouvertures: [ouvertureSimple([cree.pieces[4]], 'gauche', 'Porte')] }
    const n = notice(m, 1)
    verifier(m, n)
    expect(n.etapes.map((e) => e.cle)).toEqual(['percage', 'caisse', 'porte', 'fixation'])
    expect(n.aPrevoir.map((q) => q.nom).sort()).toEqual(['Charnières invisibles', 'Loquets push-lock', 'Vis 4 × 40 mm'])
    expect(n.etapes[1].joints).toHaveLength(4)
  })
  it('garde les articles inconnus, accepte une pièce inclinée, imbriquée ou seule', () => {
    const m: Meuble = { ...cree, quincaillerie: [{ nom: 'Aimant de porte', quantite: 1 }, { nom: 'Ruban LED', quantite: 2 }, { nom: 'Vis 4 × 40 mm', quantite: 50 }],
      pieces: [...cree.pieces, panneau('f', 'Biais', 1, [200, 15, 100], [100, 200, 50], [0, 0, 30]), panneau('g', 'Prise', 0, [15, 100, 100], [5, 100, 100])] }
    verifier(m, notice(m, 1))
    expect(notice(m, 1).etapes.flatMap((e) => e.alertes).join()).toMatch(/ne s’appuie/)
    verifier({ ...cree, pieces: [cree.pieces[0]] }, notice({ ...cree, pieces: [cree.pieces[0]] }, 1))
  })

  it('suit les pièces recoupées selon la paroi', () => {
    const v: Vehicule = {
      id: 'v', marque: '', modele: '', variante: '', fichier: null, dimensions: { longueur: 4600, largeur: 1830, hauteur: 1800 },
      chargement: { longueur: 2100, largeur: 1500, hauteur: 1250, position: { x: 0, y: 0, z: 0 }, profil: [{ hauteur: 0, largeur: 1500 }, { hauteur: 600, largeur: 1500 }, { hauteur: 1250, largeur: 1100 }] },
      passagesRoue: { longueur: 700, largeur: 150, hauteur: 250, z: 0 },
    }
    for (const mod of MONTABLES) {
      const meuble = construireMeuble(mod, MATERIAUX_DE_BASE)
      const i: Instance = { id: 'i', meuble, pos: [750 - meuble.taille[2] / 2, 0, 0], rotY: 270, adapte: { jeu: 5 } }
      const reel = instanceReelle(i, v).meuble
      verifier(reel, notice(reel, 1, { recoupe: ['x'] }))
    }
  })
})
