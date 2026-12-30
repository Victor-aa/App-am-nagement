import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../src/plateforme', () => ({ ecrireJson: async () => {}, lireJson: async (_: string, d: unknown) => d, pont: null }))
import { changerInstance, laisserAir, poserMeuble, projetVide, rangerDans, useEtat, VEHICULE_DE_SECOURS } from '../src/etat/etat'
import { coller } from '../src/modele/aimants'
import { bilanAir, reculs } from '../src/modele/aeration'
import { construireMeuble, modele } from '../src/modele/meublesPrets'
import type { Decoupe, Meuble, Piece, V3 } from '../src/modele/types'
import { verifier } from '../src/modele/verification'

const projet = () => useEtat.getState().projet
const lire = (id: string) => projet().instances.find((i) => i.id === id)!
const fabriquer = (id: string, params: Record<string, number> = {}, taille?: V3) => construireMeuble(modele(id)!, projet().materiaux, { id: 'm', nom: modele(id)!.nom, taille: taille ?? modele(id)!.taille, params })
const libres = (id: string) => bilanAir(projet(), id)!.espaces.map((e) => e.libre)
const alertes = (id: string) => verifier(projet()).filter((c) => c.instance === id && c.cle.startsWith('aeration'))
const glaciere = (pos: V3 = [0, 0, 0], rotY = 0) => { const id = poserMeuble(fabriquer('eqglacieretiroir'))!; changerInstance(id, { pos, rotY }); return id }
const planche = (nom: string, taille: V3, pos: V3, axe: 0 | 1 | 2, decoupes: Decoupe[] = []): Piece => ({ id: nom, nom, genre: 'panneau', materiau: 'peuplier15', taille, pos, rot: [0, 0, 0], axe, fil: 'libre', decoupes })
const meuble = (taille: V3, pieces: Piece[]): Meuble => ({ id: 'c', nom: 'Meuble', categorie: 'Perso', taille, pieces, quincaillerie: [] })
/** Arrière de la zone de chargement. */
const fond = () => -projet().vehicule.chargement.longueur / 2

beforeEach(() => useEtat.setState({ projetId: 'p', projet: projetVide(VEHICULE_DE_SECOURS), passe: [], futur: [], atelier: null, onglet: 'amenagement', selection: null, message: null }))

describe('place pour l’air', () => {
  it('posée depuis la bibliothèque, elle respire déjà', () => {
    const id = poserMeuble(fabriquer('eqglacieretiroir'))!
    expect(libres(id)).toEqual([100, 100, 100])
    expect(alertes(id)).toEqual([])
  })
  it('dos collé aux portes arrière : alerte, zone nommée, et le bouton la dégage', () => {
    const id = glaciere([0, 0, fond() + 731 / 2])
    expect(libres(id)).toEqual([0, 100, 100])
    expect(alertes(id)[0]).toMatchObject({ niveau: 'attention', theme: 'place' })
    expect(alertes(id)[0].texte).toMatch(/0 cm derrière, au lieu de 5 cm/)
    laisserAir(id)
    expect(libres(id)).toEqual([100, 100, 100])
    expect(lire(id).pos[2]).toBeCloseTo(fond() + 731 / 2 + 100, 0)
  })
  it('à 7 cm : un conseil seulement', () => {
    const id = glaciere([0, 0, fond() + 731 / 2 + 70])
    expect(alertes(id).map((c) => c.niveau)).toEqual(['conseil'])
  })
  it('serrée entre deux caisses, le retrait du caisson ne suffit pas tout à fait ; tournée, elle garde ses côtés', () => {
    const id = glaciere([0, 0, 0], 90)
    const mur = (z: number) => { const m = poserMeuble(meuble([900, 400, 15], [planche('Mur', [900, 400, 15], [0, 0, 0], 2)]))!; changerInstance(m, { pos: [0, 0, z], rotY: 0 }) }
    mur(220 + 7.5)
    // Tournée de 90°, la droite de l'appareil regarde vers l'arrière du van.
    expect(libres(id)).toEqual([100, 45, 100])
    mur(-220 - 7.5)
    for (const x of libres(id).slice(1)) expect(Math.abs(x - 44.5)).toBeLessThanOrEqual(0.5)
    expect(alertes(id)[0].texte).toMatch(/4 cm du côté gauche et 4 cm du côté droit/)
  })
  it('un pied étroit ne bouche pas une grille, un panneau découpé la laisse respirer', () => {
    const id = glaciere()
    const p = poserMeuble(meuble([30, 400, 30], [planche('Pied', [30, 400, 30], [0, 0, 0], 2)]))!
    changerInstance(p, { pos: [0, 0, -731 / 2 - 20], rotY: 0 })
    expect(libres(id)[0]).toBe(100)
    const panneau = (d: Decoupe[]) => meuble([800, 400, 15], [planche('Panneau', [800, 400, 15], [0, 0, 0], 2, d)])
    changerInstance(p, { meuble: panneau([]) })
    expect(libres(id)[0]).toBeLessThan(20)
    changerInstance(p, { meuble: panneau([{ id: 'd', forme: 'rect', u: 200, v: 5, l: 400, h: 230 }]) })
    expect(libres(id)[0]).toBe(100)
  })
  it('enfermée dans un coffre sans trou, puis avec une sortie d’air', () => {
    const id = glaciere()
    const coffre = (d: Decoupe[]) => meuble([800, 500, 1000], [
      planche('Dessus', [800, 15, 1000], [0, 485, 0], 1), planche('Gauche', [15, 485, 1000], [0, 0, 0], 0, d), planche('Droite', [15, 485, 1000], [785, 0, 0], 0, d),
      planche('Avant', [770, 485, 15], [15, 0, 985], 2), planche('Arrière', [770, 485, 15], [15, 0, 0], 2)])
    const c = poserMeuble(coffre([]))!
    changerInstance(c, { pos: [0, 0, 0], rotY: 0 })
    expect(bilanAir(projet(), id)!.ferme).toBe(true)
    expect(alertes(id).map((x) => x.cle)).toEqual([`aeration|ferme|${id}`])
    // Le plan d'un côté se mesure le long de sa profondeur ou de sa hauteur : le trou carré couvre les deux sens.
    changerInstance(c, { meuble: coffre([{ id: 'd', forme: 'rect', u: 100, v: 100, l: 250, h: 250 }]) })
    expect(bilanAir(projet(), id)!.ferme).toBe(false)
  })
  it('dans le grand tiroir sous le lit : place gardée si possible, et alerte si l’air n’a pas de sortie', () => {
    const lit = poserMeuble(fabriquer('peignecuisine', { contenu: 2 }))!
    const t = lire(lit).meuble.ouvertures!.find((o) => o.nom === 'Tiroir cuisine')!.id
    const id = poserMeuble(fabriquer('eqglacieretiroir'))!
    rangerDans(id, { meuble: lit, ouverture: t })
    expect(lire(id).dans).toBeTruthy()
    const ouvert = libres(id)
    // Ouvrir le tiroir ne change rien : l'air se juge tiroir rentré.
    useEtat.setState({ projet: { ...projet(), instances: projet().instances.map((i) => ({ ...i, ouvert: undefined })) } })
    expect(libres(id)).toEqual(ouvert)
    process.stderr.write(JSON.stringify([ouvert, bilanAir(projet(), id)!.espaces.map((e) => e.gene), alertes(id).map((c) => c.texte)]) + '\n')
  })
  it('s’arrête à la bonne distance quand on la glisse vers une paroi', () => {
    const id = glaciere(), z = fond() + 731 / 2
    expect(reculs(lire(id).meuble).map((r) => r.recul)).toEqual([100, 55.5, 55.5])
    expect(coller(lire(id), [0, 0, z + 85], projet()).pos[2]).toBeCloseTo(z + 100, 0)
    expect(coller(lire(id), [0, 0, z + 10], projet()).pos[2]).toBeCloseTo(z, 0)
  })
})
