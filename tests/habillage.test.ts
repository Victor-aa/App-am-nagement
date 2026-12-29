import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../src/scene/SceneAmenagement', () => ({ aimanter: (_i: unknown, pos: unknown) => pos }))
vi.mock('../src/plateforme', () => ({ ecrireJson: async () => {}, lireJson: async (_n: string, d: unknown) => d, pont: {} }))

import { avecCotes, avecHabillage, projetVide } from '../src/etat/etat'
import { hauteurToit, largeurA } from '../src/modele/controles'
import { listeCourses } from '../src/modele/courses'
import { achatsHabillage, baiePorte, epaisseurDe, ETAGES, habiller, ISOLANTS, poidsHabillage, surfacesDe, vehiculeNu, vehiculeTole } from '../src/modele/habillage'
import { construireMeuble, modele } from '../src/modele/meublesPrets'
import { releveVide, vehiculeMesure } from '../src/modele/mesures'
import { bilanPoids, reglagesPoids } from '../src/modele/poids'
import { article } from '../src/modele/prix'
import type { Habillage, Instance, Vehicule } from '../src/modele/types'

const { vehicules } = JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8')) as { vehicules: Vehicule[] }
const kangoo = vehicules.find((v) => v.id === 'renault-kangoo-2-maxi')!
const COMPLET: Habillage = {
  parois: { isolant: 'mousse19', panneau: 'cp5' }, plafond: { isolant: 'mousse19', panneau: 'lambris10' }, plancher: { isolant: 'xps20', panneau: 'okoume15', revetement: 'vinyle' },
}

describe('isolation et habillage', () => {
  it('additionne les couches, l’isolant entre les tasseaux et dans les creux', () => {
    expect(epaisseurDe({ isolant: 'mousse19', panneau: 'cp5' })).toBe(24)
    expect(epaisseurDe({ isolant: 'mousse19', tasseau: 'tasseau27', panneau: 'cp5' })).toBe(32)
    expect(epaisseurDe({ isolant: 'chanvre45', tasseau: 'latte18', panneau: 'cp5', creux: 30 })).toBe(23)
    expect(epaisseurDe({ isolant: 'mousse19', creux: 40 })).toBe(0)
    expect(epaisseurDe(undefined)).toBe(0)
  })

  it('retire les épaisseurs des cotes et garde l’espace entre les passages de roue', () => {
    const v = habiller(kangoo, COMPLET), c = v.chargement
    expect(c.hauteur).toBeCloseTo(1190 - 29 - 37.6)
    expect(c.position.y).toBeCloseTo(588 + 37.6)
    for (const y of [0, 200, 700, 1000]) expect(largeurA(v, y)).toBeCloseTo(largeurA(kangoo, y + 37.6) - 48, 0)
    expect(c.largeur - 2 * v.passagesRoue!.largeur).toBeCloseTo(kangoo.chargement.largeur - 2 * kangoo.passagesRoue!.largeur)
    expect(v.passagesRoue!.hauteur).toBeCloseTo(300 - 37.6)
    expect(vehiculeNu(v)).toEqual(kangoo)
    expect(habiller(kangoo, {})).toBe(kangoo)
  })

  it.each(vehicules.map((v) => [v.id, v] as const))('%s : surfaces et porte plausibles', (_id, v) => {
    const s = surfacesDe(v), c = v.chargement, p = baiePorte(v)!
    expect(s.plancher).toBeLessThanOrEqual((c.longueur * c.largeur) / 1e6)
    expect(s.plafond).toBeGreaterThan(1)
    expect(s.parois).toBeGreaterThan((c.longueur * c.hauteur) / 1e6)
    expect(s.parois).toBeLessThan((2.2 * c.longueur * c.hauteur) / 1e6)
    expect(p.z1).toBeGreaterThan(p.z0)
    // L'isolation ne change pas les surfaces, prises sur la tôle.
    expect(surfacesDe(habiller(v, COMPLET))).toEqual(s)
  })

  it('compte le poids et les achats, tous avec un prix', () => {
    const v = habiller(kangoo, { plafond: { isolant: 'mousse19', surface: 10 } })
    expect(poidsHabillage(v)).toBe(11)
    expect(achatsHabillage(v)).toEqual([{ nom: 'Mousse isolante adhésive 19 mm', quantite: 11.5, equipement: false }])
    const l = listeCourses([], achatsHabillage(v), []).rayons[0]
    expect([l.nom, l.lignes[0].quantite, l.lignes[0].note, l.total]).toEqual(['Isolation et habillage', '11,5 m²', '2 rouleaux de 6 m²', 250])
    for (const e of ETAGES) for (const p of e.liste) { expect(article(p.nom, false).prix, p.nom).toBeGreaterThan(0); expect(article(p.nom, false).rayon).toBe('Isolation et habillage') }
    expect(ISOLANTS.every((p) => p.lambda)).toBe(true)
  })

  it('une même matière sur deux surfaces s’achète ensemble', () => {
    const v = habiller(kangoo, { parois: { isolant: 'mousse19', surface: 3 }, plafond: { isolant: 'mousse19', surface: 2 } })
    expect(achatsHabillage(v)).toEqual([{ nom: 'Mousse isolante adhésive 19 mm', quantite: 5.8, equipement: false }])
  })

  it('le poids des matériaux remplace l’estimation et la saisie', () => {
    const p = { ...projetVide(kangoo), poids: { habillage: 99, passagers: 0 } }
    const q = avecHabillage(p, COMPLET).projet
    expect(reglagesPoids(q).habillage).toBe(poidsHabillage(q.vehicule))
    expect(reglagesPoids(q).passagers).toBe(0)
    expect(bilanPoids(q).parGenre.find((g) => g.genre === 'habillage')!.kg).toBe(poidsHabillage(q.vehicule))
    expect(avecHabillage(q, {}).projet.vehicule).toEqual(kangoo)
  })

  it('décale les meubles posés contre la paroi, et ce qui est sur le toit', () => {
    const meuble = construireMeuble(modele('eqbatterie')!, projetVide(kangoo).materiaux)
    const i: Instance = { id: 'a', meuble, pos: [largeurA(kangoo, 0) / 2 - meuble.taille[2] / 2, 0, -900], rotY: 270 }
    const t: Instance = { id: 't', meuble: { ...meuble, toit: true }, pos: [0, hauteurToit(kangoo), 0], rotY: 0 }
    const { projet: q, bilan } = avecHabillage({ ...projetVide(kangoo), instances: [i, t] }, COMPLET)
    expect(q.instances[0].pos[0]).toBeLessThan(i.pos[0] - 15)
    expect(q.instances[0].pos[1]).toBe(0)
    expect(q.instances[1].pos[1]).toBeCloseTo(hauteurToit(kangoo) - 37.6)
    expect(bilan.deplaces).toContain('a')
  })

  it('suit les cotes corrigées, sans retirer deux fois l’isolation notée pendant les mesures', () => {
    const r = { ...releveVide(kangoo), valeurs: { hauteur: 1200 }, habillage: { parois: 30, plancher: 20, plafond: 10 } }
    const mesure = { ...vehiculeMesure(kangoo, r), releve: r }
    const q = avecCotes(avecHabillage(projetVide(kangoo), { plafond: { panneau: 'cp5' } }).projet, mesure).projet.vehicule
    // Le plafond choisi (5 mm) remplace les 10 mm notés ; le plancher noté reste déduit.
    expect(q.chargement.hauteur).toBe(1200 - 20 - 5)
    expect(vehiculeTole(q).chargement.hauteur).toBe(1180)
    expect(vehiculeNu(q).chargement).toEqual(mesure.chargement)
    expect(q.chargement.largeur).toBe(mesure.chargement.largeur)
  })
})
