import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => vi.stubGlobal('window', {}))

import { projetVide } from '../src/etat/etat'
import { amenagerExemple, vehiculeExemple } from '../src/modele/exemple'
import { MATERIAUX_DE_BASE } from '../src/modele/materiaux'
import { construireMeuble, modele, MODELES } from '../src/modele/meublesPrets'
import { originaux } from '../src/modele/originaux'
import { ecrireLien, lireLien } from '../src/modele/partage'
import type { Projet, Vehicule } from '../src/modele/types'

const { vehicules } = JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8')) as { vehicules: Vehicule[] }
beforeAll(() => { for (const v of vehicules) originaux.set(v.id, v); const e = vehiculeExemple(vehicules)!; originaux.set(e.id, e) })
/** Identifiants remplacés par leur rang : ceux des pièces sont tirés au hasard. */
const visible = (p: Projet) => {
  const ids = new Map(p.instances.flatMap((i) => [i.id, i.meuble.id, ...i.meuble.pieces.flatMap((x) => [x.id, ...x.decoupes.map((d) => d.id)])]).map((id, k) => [id, k]))
  return JSON.parse(JSON.stringify({ nom: p.nom, vehicule: p.vehicule, instances: p.instances.map((i) => ({ ...i, meuble: { ...i.meuble, quincaillerie: 0 } })) }), (_, v) => ids.get(v) ?? v)
}

describe('visite par lien', () => {
  it('rend le même van et les mêmes meubles, en restant court', async () => {
    const p = amenagerExemple(projetVide(vehicules[0])), t = await ecrireLien(p)
    expect(visible(await lireLien(t))).toEqual(visible(p))
    expect(t).toMatch(/^[\w-]+$/)
    expect(t.length).toBeLessThan(1500)
  })

  it('écrit tous les meubles prêts par leurs réglages', async () => {
    const instances = MODELES.map((m, k) => ({ id: `i${k}`, meuble: construireMeuble(m, MATERIAUX_DE_BASE), pos: [0, 0, 0] as [number, number, number], rotY: 0 }))
    const p = { ...projetVide(vehicules[3]), instances }, t = await ecrireLien(p)
    expect(visible(await lireLien(t))).toEqual(visible(p))
    expect(t.length / MODELES.length).toBeLessThan(150)
  })

  it('garde un meuble modifié pièce par pièce, et les cotes corrigées', async () => {
    const m = construireMeuble(modele('bloc')!, MATERIAUX_DE_BASE)
    m.pieces[0].pos[0] += 7
    const v = { ...vehicules[0], chargement: { ...vehicules[0].chargement, hauteur: 1201 } }
    const p = { ...projetVide(v), instances: [{ id: 'i', meuble: m, pos: [1, 2, 3] as [number, number, number], rotY: 90 }] }
    expect(visible(await lireLien(await ecrireLien(p)))).toEqual(visible(p))
  })

  it('n’emporte ni prix, ni poids, ni dossier, ni relevé', async () => {
    const v = { ...vehicules[0], releve: { valeurs: { a: 1 } } } as unknown as Vehicule
    const p: Projet = { ...projetVide(v), prix: { Vis: 9 }, poids: { passagers: 2 } as Projet['poids'], homologation: { places: 2 }, masses: {} }
    const r = await lireLien(await ecrireLien(p))
    for (const k of ['prix', 'poids', 'homologation', 'masses'] as const) expect(r[k]).toBeUndefined()
    expect(r.vehicule.releve).toBeUndefined()
  })

  it('refuse un lien coupé ou un véhicule inconnu, et ne charge que les fichiers du catalogue', async () => {
    const t = await ecrireLien(amenagerExemple(projetVide(vehicules[0])))
    await expect(lireLien(t.slice(0, 200))).rejects.toThrow()
    await expect(lireLien('')).rejects.toThrow()
    const perso = { ...vehicules[0], id: 'x', perso: true, fichier: '../../ailleurs.glb' }
    expect((await lireLien(await ecrireLien(projetVide(perso)))).vehicule.fichier).toBeNull()
  })
})
