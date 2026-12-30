import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../src/plateforme', () => ({ ecrireJson: async () => {}, lireJson: async (_: string, d: unknown) => d, pont: null }))
import { annuler, changerInstance, deplacerInstance, dupliquerInstance, ouvrir, poserMeuble, projetOuvert, projetVide, rangerDans, reconstruire, supprimerInstance, tournerInstance, useEtat, VEHICULE_DE_SECOURS } from '../src/etat/etat'
import { controler } from '../src/modele/controles'
import { construireMeuble, modele } from '../src/modele/meublesPrets'
import { controlerOuvertures, montees } from '../src/modele/ouvertures'
import { ranger, tiroirsDe } from '../src/modele/tiroirs'
import type { V3 } from '../src/modele/types'

const projet = () => useEtat.getState().projet
const lire = (id: string) => projet().instances.find((i) => i.id === id)!
const vu = (id: string) => montees(projet().instances).find((i) => i.id === id)!.pos
const fabriquer = (id: string, params: Record<string, number> = {}, taille?: V3) => construireMeuble(modele(id)!, projet().materiaux, { id: 'm', nom: modele(id)!.nom, taille: taille ?? modele(id)!.taille, params })
/** Le lit à cuisine coulissante, contre les portes arrière, et son grand tiroir. */
function lit(contenu = 2) {
  const id = poserMeuble(fabriquer('peignecuisine', { contenu }))!
  return { id, tiroir: lire(id).meuble.ouvertures!.find((o) => o.nom === 'Tiroir cuisine')!.id }
}
const caisse = (taille: V3 = [300, 200, 250]) => poserMeuble({ id: 'c', nom: 'Caisse', categorie: 'Perso', taille, pieces: [{ id: 'p', nom: 'Caisse', genre: 'equipement', materiau: '', taille, pos: [0, 0, 0], rot: [0, 0, 0], axe: 1, fil: 'libre', decoupes: [] }], quincaillerie: [] })!
const alertes = () => [...controler(projet().instances, projet().vehicule), ...controlerOuvertures(projet().instances, projet().vehicule)]

beforeEach(() => useEtat.setState({ projetId: 'p', projet: projetVide(VEHICULE_DE_SECOURS), passe: [], futur: [], atelier: null, onglet: 'amenagement', selection: null, message: null }))

describe('objets rangés dans un tiroir', () => {
  it('range la vraie glacière dans un bloc de 300 mm, et refait les blocs d’un projet plus ancien', () => {
    const bloc = poserMeuble(construireMeuble(modele('bloc')!, projet().materiaux, { taille: [1800, 300, 600], bloc: { faces: { gauche: { id: 'gauche', genre: 'long' } } } }))
    const g = poserMeuble(construireMeuble(modele('eqglacieretiroir')!, projet().materiaux))
    rangerDans(g, { meuble: bloc, ouverture: 'gauche' })
    const pose = () => projet().instances.find((x) => x.id === g)!
    expect(pose().dans).toEqual({ meuble: bloc, ouverture: 'gauche' })
    expect(controler(projet().instances, projet().vehicule).filter((a) => a.instance === g)).toEqual([])
    // Ancien bloc : son tiroir de 197 mm était plus haut perché.
    const vieux = structuredClone(projet()), b = vieux.instances.find((x) => x.id === bloc)!
    for (const p of b.meuble.pieces) if (p.nom.startsWith('Grand tiroir')) p.pos[1] += 15
    vieux.instances.find((x) => x.id === g)!.pos[1] += 15
    const neuf = projetOuvert(vieux)
    expect(neuf.instances.find((x) => x.id === g)!.pos[1]).toBe(pose().pos[1])
    expect(neuf.instances.find((x) => x.id === bloc)!.meuble.pieces.map((p) => p.pos)).toEqual(projet().instances.find((x) => x.id === bloc)!.meuble.pieces.map((p) => p.pos))
  })
  it('garde la cuisine et loge une glacière tiroir de 731 mm, ou un tiroir entier vide', () => {
    const glaciere = { ...fabriquer('eqjerrican'), nom: 'Glacière tiroir', taille: [440, 257, 731] as V3 }
    const place = (params: Record<string, number>) => {
      const id = poserMeuble(fabriquer('peignecuisine', params))!, t = tiroirsDe(projet()).find((x) => x.porteur.id === id && x.ouverture.nom === 'Tiroir cuisine')!
      const r = ranger(projet(), { id: 'x', meuble: glaciere, pos: [0, 0, 0], rotY: 0 }, t)
      supprimerInstance(id)
      return r
    }
    expect(place({ contenu: 0 })).toMatch(/ne tient pas.*options de ce meuble/)
    expect(place({ contenu: 1, cuisine: 1150 })).toHaveProperty('pos')
    expect(place({ contenu: 2 })).toHaveProperty('pos')
  })

  it('sort avec le tiroir et revient avec lui', () => {
    const l = lit(), c = caisse()
    rangerDans(c, { meuble: l.id, ouverture: l.tiroir })
    const ferme = lire(c).pos
    expect(Math.hypot(...vu(c).map((x, a) => x - ferme[a]))).toBeCloseTo(1000, 0)
    expect(alertes().filter((a) => a.instance === c || a.texte.includes('Caisse'))).toEqual([])
    ouvrir({ [l.id]: { [l.tiroir]: 0 } })
    expect(vu(c)).toEqual(ferme)
  })

  it('suit le meuble déplacé, tourné ou dupliqué', () => {
    const l = lit(), c = caisse()
    rangerDans(c, { meuble: l.id, ouverture: l.tiroir })
    const ecart = () => lire(c).pos.map((x, a) => x - lire(l.id).pos[a]), avant = ecart()
    changerInstance(l.id, { pos: [0, 0, 60] })
    ecart().forEach((x, a) => expect(x).toBeCloseTo(avant[a], 0))
    tournerInstance(l.id)
    expect(lire(c).dans?.meuble).toBe(l.id)
    expect(controler([lire(l.id), lire(c)], projet().vehicule).filter((a) => a.texte.includes('chevauche'))).toEqual([])
    dupliquerInstance(l.id)
    expect(projet().instances).toHaveLength(4)
    expect(projet().instances[3].dans?.meuble).toBe(projet().instances[2].id)
  })

  it('entre dans un tiroir ouvert où on le lâche, et en sort de même', () => {
    const l = lit(), c = caisse()
    ouvrir({ [l.id]: { [l.tiroir]: 1 } })
    const p = lire(l.id), m = tiroirsDe(projet()).find((t) => t.dans.ouverture === l.tiroir)!
    const centre = montees([p, { ...lire(c), pos: ranger(projet(), lire(c), m) as never && (ranger(projet(), lire(c), m) as { pos: V3 }).pos, dans: m.dans }])[1].pos
    deplacerInstance(c, [centre[0], 0, centre[2]])
    expect(lire(c).dans).toEqual({ meuble: l.id, ouverture: l.tiroir })
    vu(c).forEach((x, a) => expect(x).toBeCloseTo(centre[a], 0))
    deplacerInstance(c, [centre[0], vu(c)[1], centre[2] - 3000])
    expect(lire(c).dans).toBeUndefined()
    expect(lire(c).pos[1]).toBe(0)
  })

  it('emporte à l’ouverture ce qui était déjà posé dedans, puis s’annule', () => {
    const l = lit(), c = caisse()
    const r = ranger(projet(), lire(c), tiroirsDe(projet()).find((t) => t.dans.ouverture === l.tiroir)!) as { pos: V3; rotY: number }
    changerInstance(c, { pos: [r.pos[0], 0, r.pos[2]], rotY: r.rotY })
    expect(lire(c).dans).toBeUndefined()
    ouvrir({ [l.id]: { [l.tiroir]: 1 } })
    expect(lire(c).dans?.ouverture).toBe(l.tiroir)
    annuler()
    expect(lire(c).dans).toBeUndefined()
  })

  it('explique pourquoi un objet ne tient pas', () => {
    const l = lit(), haut = caisse([300, 900, 250]), large = caisse([1500, 100, 1500])
    rangerDans(haut, { meuble: l.id, ouverture: l.tiroir })
    expect(useEtat.getState().message?.texte).toMatch(/900 mm de haut/)
    rangerDans(large, { meuble: l.id, ouverture: l.tiroir })
    expect(useEtat.getState().message?.texte).toMatch(/il lui faut 1.500 × 1.500 mm/)
    expect(lire(haut).dans ?? lire(large).dans).toBeUndefined()
  })

  it('se serrent sans se chevaucher', () => {
    const l = lit(), ids = [caisse(), caisse(), caisse()]
    for (const c of ids) rangerDans(c, { meuble: l.id, ouverture: l.tiroir })
    expect(ids.every((c) => lire(c).dans)).toBe(true)
    expect(controler(projet().instances, projet().vehicule).filter((a) => ids.includes(a.instance) || a.texte.includes('Caisse'))).toEqual([])
  })

  it('reste dans le van quand le meuble est supprimé ou perd son tiroir', () => {
    const l = lit(), c = caisse()
    rangerDans(c, { meuble: l.id, ouverture: l.tiroir })
    changerInstance(l.id, { meuble: reconstruire(lire(l.id).meuble, { params: { cuisine: 900 } }) })
    expect(lire(c).dans?.meuble).toBe(l.id)
    supprimerInstance(l.id)
    expect(lire(c).dans).toBeUndefined()
    expect(lire(c).pos[1]).toBe(0)
  })
})
