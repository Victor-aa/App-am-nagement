import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { amenagerExemple } from '../src/modele/exemple'
import { MATERIAUX_DE_BASE } from '../src/modele/materiaux'
import { vehiculeDepuisCotes, COTES_DE_DEPART } from '../src/modele/maquette'
import { construireMeuble, modele } from '../src/modele/meublesPrets'
import { circulation, ouvertureLibre, portesDe } from '../src/modele/passages'
import type { Projet, V3, Vehicule } from '../src/modele/types'
import { habiller } from '../src/modele/habillage'
import { aerationRequise, approximations, aRegler, verifier } from '../src/modele/verification'

const { vehicules } = JSON.parse(readFileSync('public/vehicules/catalogue.json', 'utf8')) as { vehicules: Vehicule[] }
const van = (id: string) => vehicules.find((v) => v.id === id)!
const kangoo = van('renault-kangoo-2-maxi'), ducato = van('fiat-ducato-l3h2')
type Pose = [modele: string, pos: V3, rotY: number, taille?: V3, params?: Record<string, number>]
const projet = (v: Vehicule, l: Pose[] = [], o: Partial<Projet> = {}): Projet => ({
  version: 1, nom: 'x', vehicule: v, materiaux: MATERIAUX_DE_BASE, reglages: { trait: 3, bord: 0 },
  instances: l.map(([id, pos, rotY, taille, params], k) => ({ id: `${id}${k}`, meuble: construireMeuble(modele(id)!, MATERIAUX_DE_BASE, { taille, params }), pos, rotY })), ...o,
})
const cles = (p: Projet) => verifier(p).map((c) => c.cle)
const trouver = (p: Projet, debut: string) => verifier(p).find((c) => c.cle.startsWith(debut))
/** Gauche du véhicule : x positif. Un meuble tourné à 270° y est dos à la paroi. */
const cloison = (x: number, z: number, long: number): Pose => ['cloison', [x, 0, z], 90, [long, 1150, 42]]

describe('largeur des passages', () => {
  it('mesure un couloir entre deux cloisons à 2 cm près', () => {
    for (const w of [300, 460, 620]) {
      const l = projet(ducato, [cloison(w / 2 + 21, 0, 2000), cloison(-w / 2 - 21, 0, 2000)]).instances
      expect(Math.abs(circulation(l, ducato).largeurJusqua(0, 0) - w), String(w)).toBeLessThanOrEqual(20)
    }
  })
  it('ne passe que par les portes', () => {
    const vide = circulation([], ducato)
    expect(vide.entree('laterale')).toBeGreaterThan(1000)
    expect(vide.entree('arriere')).toBeGreaterThan(1000)
    expect(circulation([], ducato, []).largeurJusqua(0, 0)).toBe(0)
    expect(circulation([], ducato, ['laterale']).largeurJusqua(0, 0)).toBeGreaterThan(1000)
  })
  it.each(vehicules.map((v) => [v.id, v] as const))('%s : vide, ses portes sont libres et rien n’est signalé', (_n, v) => {
    for (const nom of ['laterale', 'arriere'] as const) {
      const { libre } = ouvertureLibre([], v, nom), p = portesDe(v)![nom]!
      expect(libre!.largeur).toBeGreaterThan(p.largeur - 21)
      expect(circulation([], v, [nom]).entree(nom)).toBeGreaterThan(500)
    }
    expect(verifier(projet(v)).filter((c) => c.theme !== 'poids')).toEqual([])
  })
})

describe('portes du van', () => {
  it('un van isolé et vide ne déclenche rien, et le plancher fini réduit la hauteur des portes', () => {
    for (const nu of vehicules) {
      const v = habiller(nu, { parois: { isolant: 'mousse19', panneau: 'cp5' }, plafond: { isolant: 'mousse19', panneau: 'cp5' }, plancher: { isolant: 'xps20', panneau: 'okoume15' } })
      expect(verifier(projet(v)).filter((c) => c.theme !== 'poids'), nu.id).toEqual([])
      if (nu.portes?.arriere) expect(portesDe(v)!.arriere!.hauteur).toBeCloseTo(nu.portes.arriere.hauteur - 35, 1)
    }
  })
  // La porte latérale du Ducato est à droite, centrée sur z = 1238.
  const mur: Pose = ['basportes', [-650, 0, 1200], 90, [1300, 1700, 500]]
  it('signale la porte latérale bouchée, et ce qui la bouche', () => {
    const c = trouver(projet(ducato, [mur]), 'issue|laterale')!
    expect(c).toMatchObject({ niveau: 'attention', instance: 'basportes0' })
    expect(c.texte).toContain('« Meuble bas à portes »')
  })
  it('ne dit rien du même meuble sur le côté sans porte', () => {
    expect(cles(projet(ducato, [['basportes', [650, 0, 1200], 270, [1300, 1700, 500]]])).filter((c) => /^(issue|entree|acces|butee)/.test(c))).toEqual([])
  })
  it('un meuble bas laisse sortir, sans laisser entrer à pied', () => {
    const l = cles(projet(ducato, [['basportes', [-650, 0, 1200], 90, [1300, 700, 500]]]))
    expect(l).toContain('entree|laterale')
    expect(l.some((c) => c.startsWith('issue'))).toBe(false)
  })
  it('un lit au fond ne bouche pas l’arrière ; aucune sortie est grave', () => {
    const lit: Pose = ['lit', [0, 0, -900], 0]
    expect(cles(projet(ducato, [lit])).some((c) => c.startsWith('issue'))).toBe(false)
    expect(trouver(projet(ducato, [mur, ['basportes', [0, 0, -1600], 0, [1700, 1800, 450]]]), 'issue|aucune')?.niveau).toBe('grave')
  })
  it('un véhicule importé sans portes connues est dit, pas deviné', () => {
    const v = { ...ducato, portes: undefined }
    expect(cles(projet(v, [mur])).some((c) => c.startsWith('issue'))).toBe(false)
    expect(approximations(projet(v)).map((a) => a.texte).join()).toContain('n’est pas connue')
  })
  it('connaît les portes d’un van créé à ses cotes', () => {
    const v = vehiculeDepuisCotes(COTES_DE_DEPART)
    expect(portesDe(v)!.laterale).toMatchObject({ largeur: 1000, cote: 'droite', z: 750 })
    expect(portesDe(vehiculeDepuisCotes({ ...COTES_DE_DEPART, porteLaterale: null }))!.laterale).toBeUndefined()
  })
})

describe('accès aux meubles', () => {
  it('signale un meuble qu’on ne peut pas atteindre, puis un passage étroit, puis rien', () => {
    const face = (x: number) => projet(ducato, [['tiroirs', [700, 0, 0], 270], cloison(x, 0, 2500)])
    // Façade à x = 475 : le vide restant est de 154, 379 puis 804 mm.
    expect(trouver(face(300), 'acces')).toMatchObject({ instance: 'tiroirs0', niveau: 'attention' })
    const deux = projet(ducato, [['tiroirs', [700, 0, 0], 270], ['tiroirs', [700, 0, 550], 270], cloison(300, 0, 2000), cloison(300, 1000, 1700)])
    expect(trouver(deux, 'acces')).toMatchObject({ cle: 'acces|tiroirs0|tiroirs1', instance: undefined })
    expect(cles(face(75))).toContain('passage|etroit')
    expect(cles(face(-350)).some((c) => /^(acces|passage)/.test(c))).toBe(false)
  })
  it('un tiroir contre la paroi bute ; vers la porte ouverte, non', () => {
    const vers = (z: number) => projet(ducato, [['tiroirs', [-650, 0, z], 270]])
    expect(trouver(vers(-1300), 'butee')?.texte).toContain('la paroi')
    expect(trouver(vers(1238), 'butee')).toBeUndefined()
  })
})

describe('gaz et air', () => {
  const plaque: Pose = ['eqplaque', [500, 700, 0], 270], aerer: Pose[] = [['eqlanterneau', [0, 1950, 0], 0], ['eqaerateur', [0, 1950, 600], 0], ['eqaerateur', [0, 1950, -600], 0], ['eqgrille', [900, 20, -1500], 270]]
  it('demande de l’air en haut et en bas dès qu’il y a du gaz', () => {
    const p = projet(ducato, [plaque])
    expect(trouver(p, 'air|haute')).toMatchObject({ niveau: 'grave', ajouter: ['eqlanterneau', 'eqaerateur'] })
    expect(trouver(p, 'air|basse')!.niveau).toBe('grave')
    expect(cles(p)).toContain('co|absent')
    const q = projet(ducato, [plaque, ...aerer, ['eqco', [850, 800, 0], 270]])
    expect(cles(q).filter((c) => /^(air|co)/.test(c))).toEqual([])
  })
  it('compte la surface et la hauteur de pose', () => {
    expect(trouver(projet(ducato, [plaque, aerer[0]]), 'air|haute')).toMatchObject({ niveau: 'attention', texte: 'Aération en haut trop petite : 80 cm² sur 125 cm².' })
    const haute = projet(ducato, [plaque, ['eqgrille', [900, 600, 0], 270]])
    expect(cles(haute)).toEqual(expect.arrayContaining(['air|basse', 'air|place|eqgrille1']))
    expect([aerationRequise(kangoo, true), aerationRequise(ducato, true)]).toEqual([{ haute: 100, basse: 15 }, { haute: 125, basse: 20 }])
  })
  it('sans gaz ni lit, ne demande rien', () => { expect(cles(projet(ducato, [['etagere', [700, 0, 0], 270]])).filter((c) => /^(air|gaz|co)/.test(c))).toEqual([]) })
  it('signale un placard trop bas au-dessus du feu', () => {
    const sous = (y: number) => projet(ducato, [plaque, ['placardhaut', [500, y, 0], 270]])
    expect(trouver(sous(1100), 'feu')?.texte).toContain('30 cm')
    expect(trouver(sous(1320), 'feu')).toBeUndefined()
  })
  it('la cuisine qui sort par l’arrière n’a rien au-dessus d’elle', () => { expect(trouver(amenagerExemple(projet(kangoo)), 'feu')).toBeUndefined() })
})

describe('la liste', () => {
  it('réunit placement, solidité, eau, électricité et poids, les plus graves d’abord', () => {
    const p = projet(kangoo, [['cuisine', [400, 0, 0], 270], ['basportes', [400, 0, 100], 270], ['eqfrigo', [-400, 0, 800], 90]], { masses: { [kangoo.id]: { ptac: 1500, vide: 1490 } } })
    const l = verifier(p)
    expect(new Set(l.map((c) => c.theme))).toEqual(new Set(['place', 'passage', 'solidite', 'eau', 'electricite', 'poids']))
    const rang = l.map((c) => ['grave', 'attention', 'conseil'].indexOf(c.niveau))
    expect(rang).toEqual([...rang].sort())
    expect(new Set(l.map((c) => c.cle)).size).toBe(l.length)
    expect(l.filter((c) => c.theme !== 'solidite').every((c) => !/undefined|NaN|Infinity/.test(JSON.stringify(c)))).toBe(true)
  })
  it('l’exemple du guide n’a rien de grave', () => { expect(verifier(amenagerExemple(projet(kangoo))).filter((c) => c.niveau === 'grave')).toEqual([]) })
  it('un point mis de côté ne compte plus, et sa clé survit à un petit déplacement', () => {
    const a = projet(ducato, [['basportes', [800, 0, 0], 270]]), c = aRegler(a)[0]
    expect(c.cle).toMatch(/^place/)
    const b = projet(ducato, [['basportes', [790, 0, 0], 270]], { vus: [c.cle] })
    expect(verifier(b).map((x) => x.cle)).toContain(c.cle)
    expect(aRegler(b).map((x) => x.cle)).not.toContain(c.cle)
  })
  it('ouvrir un meuble ne relance pas le calcul, le déplacer oui', () => {
    const p = projet(ducato, [['basportes', [650, 0, 0], 270]]), l = verifier(p)
    expect(verifier({ ...p, instances: p.instances.map((i) => ({ ...i, ouvert: { porte1: 1 } })) })).toBe(l)
    expect(verifier({ ...p, instances: p.instances.map((i) => ({ ...i, pos: [600, 0, 0] as V3 })) })).not.toBe(l)
  })
})
