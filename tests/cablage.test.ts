import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { cablage, etapesBranchement, type Bloc } from '../src/modele/cablage'
import { listeDebit } from '../src/modele/debit'
import { EQUIPEMENTS, nomCable, nomFusible } from '../src/modele/equipements'
import { MATERIAUX_DE_BASE } from '../src/modele/materiaux'
import { construireMeuble, modele, MODELES } from '../src/modele/meublesPrets'
import { verifier } from '../src/modele/verification'
import type { Projet, ReglagesElectricite, V3, Vehicule } from '../src/modele/types'

const { vehicules } = JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8')) as { vehicules: Vehicule[] }
type Pose = string | [string, Record<string, number>] | [string, Record<string, number>, V3]
const projet = (poses: Pose[], electricite?: ReglagesElectricite): Projet => ({
  version: 1, nom: 'x', vehicule: vehicules.find((v) => v.id === 'renault-kangoo-2-maxi')!, materiaux: MATERIAUX_DE_BASE, reglages: { trait: 3, bord: 0 }, electricite,
  instances: poses.map((x, k) => { const [id, params, pos] = typeof x === 'string' ? [x] : x; return { id: String(k), pos: pos ?? [0, 0, 0], rotY: 0, meuble: construireMeuble(modele(id)!, MATERIAUX_DE_BASE, { params }) } }),
})
const schema = (poses: Pose[], e?: ReglagesElectricite) => cablage(projet(poses, e))!
const COMPLET: Pose[] = ['eqbatterie', 'eqtableau', 'eqdcdc', 'eqsolaire', 'eqmppt', 'eqchargeur', 'eqconvertisseur', 'eqprise230', 'eqprise230', 'eqallumecigare', 'equsb', 'eqspot', 'eqspot', 'eqspot', 'eqfrigo', 'eqglaciere', 'eqpompe', 'eqchauffeeau', 'eqchauffage']
const noms = (l: Bloc[]) => l.map((b) => b.nom)
const absents = (poses: Pose[]) => schema(poses).manque.map((m) => m.modele)

describe('schéma électrique', () => {
  it('n’existe pas sans appareil électrique', () => {
    expect(cablage(projet([]))).toBeNull()
    expect(cablage(projet(['eqgaz', 'eqjerrican']))).toBeNull()
  })

  it('branche chaque appareil au bon endroit', () => {
    const c = schema(COMPLET)
    expect(c.manque).toEqual([])
    expect(noms(c.directs)).toEqual(['Chauffe-eau 12 V 10 litres', 'Chauffage au gazole 2 kW'])
    expect(noms(c.tableaux[0].enfants)).toEqual(['Spots LED 12 V × 3', 'Réfrigérateur à compression 50 L', 'Pompe à eau 12 V', 'Prise USB-A et USB-C 12 V', 'Prise allume-cigare 12 V'])
    expect(c.tableaux[0].enfants[4].branche).toMatch(/^Glacière/)
    expect(noms(c.solaires[0].enfants)).toEqual(['Panneau solaire 170 W'])
    expect(c.convertisseurs[0].enfants).toHaveLength(2)
    expect(c.fils.map((f) => f.numero)).toEqual(c.fils.map((_, k) => k + 1))
  })

  it('demande les mêmes câbles et fusibles que la liste de courses', () => {
    const c = schema(COMPLET)
    expect(c.aPrevoir.filter((a) => /^(Câble souple|Fusible)/.test(a.nom))).toEqual([])
    // Seuls les fusibles des spots réunis sur un départ sont en trop.
    for (const f of c.fils) if (f.genre === '12V') expect(listeDebit(projet(COMPLET).instances).achats.map((a) => a.nom)).toEqual(expect.arrayContaining([nomCable(f.section!), ...f.fusibles.map(nomFusible)]))
  })

  it('reprend tout équipement qui apporte un câble, dans tous ses modèles', () => {
    for (const m of EQUIPEMENTS.filter((x) => x.params.some((q) => q.cle === 'cable'))) for (const v of m.modeles ?? [{ params: {} }]) {
      const params = { ...v.params, ...(m.params.some((q) => q.cle === 'branchement') && { branchement: 0 }) }, p = projet([[m.id, params]]), c = cablage(p)!
      expect(c, m.nom).not.toBeNull()
      expect(c.fils.some((f) => f.de.startsWith(p.instances[0].meuble.pieces[0].nom) || f.vers.startsWith(p.instances[0].meuble.pieces[0].nom) || (m.id === 'eqtableau' && f.vers === 'Tableau 12 V')), m.nom).toBe(true)
      expect(c.aPrevoir.filter((a) => /^(Câble souple|Fusible)/.test(a.nom)), m.nom).toEqual([])
    }
  })

  it('un fusible laisse passer l’appareil et protège le câble', () => {
    for (const cable of [0.5, 1, 3, 6, 10, 15]) for (const m of EQUIPEMENTS.filter((x) => x.params.some((q) => q.cle === 'cable'))) for (const v of m.modeles ?? [{ params: {} }]) {
      for (const f of schema([[m.id, { ...v.params, cable }]]).fils) if (f.genre === '12V') for (const a of f.fusibles) {
        expect(a, f.vers).toBeGreaterThanOrEqual(f.amperes!)
        expect(a / f.section!, `${f.de}, ${f.vers}`).toBeLessThanOrEqual(5)
      }
    }
  })

  it('dit ce qui manque', () => {
    expect(absents(['eqspot'])).toEqual(['eqbatterie', 'eqtableau'])
    expect(absents(['eqbatterie', 'eqsolaire'])).toEqual(['eqmppt'])
    expect(schema(['eqbatterie', ['eqsolaire', { puissance: 285 }]]).manque[0].params).toEqual({ puissance: 290 })
    expect(absents(['eqbatterie', 'eqprise230'])).toEqual(['eqconvertisseur'])
    expect(absents(['eqbatterie', 'eqtableau', 'eqglaciere'])).toEqual(['eqallumecigare'])
    expect(absents(['eqbatterie', 'eqtableau', ...Array<Pose>(7).fill('equsb')])).toEqual(['eqtableau'])
    expect(absents(['eqbatterie', 'eqtableau', ...Array<Pose>(7).fill('eqspot')])).toEqual([])
    // Ajouter ce qui manque suffit.
    for (const poses of [['eqspot'], ['eqsolaire', 'eqprise230'], ['eqglaciere']] as Pose[][])
      expect(schema([...poses, ...schema(poses).manque.map((m): Pose => [m.modele, m.params ?? {}])]).manque).toEqual([])
  })

  it('compte la pompe d’un évier, que la liste de courses ne câble pas', () => {
    const avec = MODELES.filter((m) => construireMeuble(m, MATERIAUX_DE_BASE).quincaillerie.some((q) => /pompe/.test(q.nom)))
    expect(avec.length).toBeGreaterThan(0)
    for (const m of avec) {
      const c = schema(['eqbatterie', 'eqtableau', m.id])
      expect(noms(c.tableaux[0].enfants).filter((n) => n.startsWith('Pompe')), m.nom).toHaveLength(1)
      expect(c.aPrevoir.map((a) => a.nom)).toContain(nomFusible(7.5))
    }
  })

  it('prévient quand le câble ne va pas jusqu’à l’appareil', () => {
    const c = schema([['eqbatterie', {}, [0, 0, -1000]], ['eqtableau', {}, [0, 0, -1000]], ['equsb', { cable: 1 }, [500, 0, 900]]])
    expect(c.fils.find((f) => f.vers.startsWith('Prise USB'))!.minimum).toBe(2.5)
    expect(c.alertes.map((a) => a.texte).join()).toContain('trop court')
    expect(schema(['eqbatterie', 'eqtableau', 'equsb']).alertes).toEqual([])
  })

  it('prévient des mélanges et des surcharges', () => {
    const t = (poses: Pose[]) => schema(poses).alertes.map((a) => a.texte).join('\n')
    expect(t(['eqbatterie', ['eqbatterie', { capacite: 200 }]])).toContain('batteries différentes')
    expect(t(['eqbatterie', 'eqtableau', 'eqallumecigare', 'eqallumecigare', 'eqallumecigare', 'eqfrigo'])).toContain('35 A')
    expect(t(['eqbatterie', ['eqsolaire', { puissance: 300 }], 'eqmppt'])).toContain('admet 220 W')
    expect(t([['eqbatterie', { cable: 10 }]])).toContain('perd')
  })

  it('place les appareils ajoutés à la main, sauf les plus puissants', () => {
    const c = schema(['eqbatterie', 'eqtableau'], { autres: [{ id: 'a', nom: 'Ventilateur', watts: 24, heures: 4 }, { id: 'b', nom: 'Bouilloire', watts: 1000, heures: 1 }] })
    expect(c.tableaux[0].enfants[0]).toMatchObject({ nom: 'Ventilateur', fil: { amperes: 2, suppose: true } })
    expect(c.horsSchema.join()).toContain('Bouilloire')
  })

  it('branche chaque appareil de la liste selon sa tension', () => {
    const autres = [{ id: 'a', nom: 'Cafetière 12 V', watts: 170, heures: 1, secteur: false }, { id: 'b', nom: 'Gros 12 V', watts: 400, heures: 1, secteur: false }, { id: 'c', nom: 'Grille-pain', watts: 800, heures: 1, secteur: true }]
    const c = schema(['eqbatterie', 'eqtableau'], { autres, prevus: ['frigo'] })
    expect(c.tableaux[0].enfants.map((x) => x.nom)).toEqual(['Cafetière 12 V'])
    expect(c.directs.map((x) => x.nom)).toEqual(['Gros 12 V'])
    expect(c.manque).toMatchObject([{ modele: 'eqconvertisseur', params: { puissance: 1000 } }])
    expect(c.horsSchema.join()).toMatch(/Réfrigérateur.*pas encore placé.*Grille-pain.*prise 230 V/)
  })

  it('branche le panneau après la batterie', () => {
    const l = etapesBranchement(schema(COMPLET)), rang = (r: RegExp) => l.findIndex((t) => r.test(t))
    expect(rang(/en dernier/)).toBeLessThan(rang(/régulateur solaire, attends/))
    expect(rang(/chauffage/)).toBeGreaterThan(0)
    expect(etapesBranchement(schema(['eqbatterie'])).join()).not.toMatch(/panneau|chauffage|roulant/)
  })
})

describe('dans la vérification du projet', () => {
  it('ajoute ce que seul le câblage voit, sans redire le reste', () => {
    const l = verifier(projet(['eqbatterie', 'eqspot', ['eqsolaire', { puissance: 300 }], 'eqmppt'])).filter((c) => c.theme === 'electricite')
    expect(l.filter((c) => c.cle.startsWith('cablage')).map((c) => c.cle)).toEqual(['cablage|tableau'])
    expect(l.filter((c) => c.texte.includes('admet 220 W'))).toHaveLength(1)
    expect(new Set(l.map((c) => c.cle)).size).toBe(l.length)
  })
})
