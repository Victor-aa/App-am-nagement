import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/scene/pieces3d', () => ({ photo: () => 'png' }))
vi.mock('../src/scene/SceneAmenagement', () => ({ aimanter: (_i: unknown, pos: unknown) => pos }))
vi.mock('../src/plateforme', () => ({ ecrireJson: async () => {}, lireJson: async (_n: string, d: unknown) => d, pont: {} }))

import { SUJETS_CONNUS } from '../src/claude/assistant'
import { executer } from '../src/claude/outils'
import { projetVide, useEtat, VEHICULE_DE_SECOURS } from '../src/etat/etat'
import { amenagerExemple } from '../src/modele/exemple'
// @ts-expect-error fichier CommonJS de la partie Electron, sans types
import assistant from '../electron/outils-assistant.cjs'
// @ts-expect-error fichier CommonJS de la partie Electron, sans types
import complets from '../electron/outils.cjs'

interface Outil { name: string; inputSchema: { properties: Record<string, { enum?: string[] }> } }
const { OUTILS } = assistant as { OUTILS: Outil[] }
const dire = async (outil: string, args = {}) => {
  const r = await executer(outil, args)
  if (r.erreur) throw new Error(r.erreur)
  return r.texte!
}
const refus = async (outil: string, args = {}) => (await executer(outil, args)).erreur ?? ''
const poses = () => useEtat.getState().projet.instances
const autre = { id: 'p2', modifie: 1, projet: { ...projetVide(VEHICULE_DE_SECOURS), nom: 'Fourgon d’été' } }

beforeEach(() => useEtat.setState({ projetId: 'p1', projets: [{ id: 'p1', modifie: 2, projet: projetVide(VEHICULE_DE_SECOURS) }, autre], projet: projetVide(VEHICULE_DE_SECOURS), passe: [], futur: [], meublesPerso: [], atelier: null, onglet: 'amenagement', selection: null, modifie: false }))

describe('outils de l’assistant vocal', () => {
  it('sont tous exécutables, sans doublon avec ceux de Claude, et restent courts', async () => {
    for (const o of OUTILS) expect(await refus(o.name)).not.toContain('Outil inconnu')
    const noms = (complets as { OUTILS: Outil[] }).OUTILS.map((o) => o.name)
    expect(OUTILS.filter((o) => noms.includes(o.name))).toEqual([])
    // Un petit modèle local relit cette liste à chaque demande.
    expect(JSON.stringify(OUTILS).length).toBeLessThan(6000)
  })
  it('répond à tous les sujets annoncés, sur un projet vide comme rempli', async () => {
    expect(OUTILS.find((o) => o.name === 'van_question')!.inputSchema.properties.sujet.enum).toEqual(SUJETS_CONNUS)
    for (const plein of [false, true]) {
      if (plein) useEtat.setState((e) => ({ projet: amenagerExemple(e.projet) }))
      for (const sujet of SUJETS_CONNUS) {
        const t = await dire('van_question', { sujet })
        expect(t).not.toMatch(/undefined|NaN|Infinity|null/)
        expect(t.length).toBeLessThan(4000)
      }
    }
    expect(await dire('van_question', { sujet: 'courses' })).toMatch(/Total estimé : [\d\s\u202f]+ euros/)
  }, 30000)
  it('résume le projet et numérote les meubles de même nom', async () => {
    await dire('van_ajouter', { meuble: 'meuble à tiroirs' })
    await dire('van_ajouter', { meuble: 'meuble à tiroirs' })
    const t = await dire('van_resume')
    expect(t).toMatch(/n° 1[^]*n° 2/)
    expect(t).toContain('Fourgon d’été')
    expect(await refus('van_retirer', { meuble: 'tiroirs' })).toContain('Demande à l’utilisateur lequel')
    expect(poses()).toHaveLength(2)
    await dire('van_retirer', { meuble: `${poses()[0].meuble.nom} n° 2` })
    expect(poses()).toHaveLength(1)
  })
  it('ajoute du côté demandé, à la taille demandée, annulable en une fois', async () => {
    for (const [cote, signe] of [['droite', -1], ['gauche', 1]] as const) {
      const t = await dire('van_ajouter', { meuble: 'meuble à tiroirs', cote, largeur_cm: '80' })
      expect(t).toContain(`à ${cote}`)
      expect(t).toContain('Il tient à cette place.')
      expect(Math.sign(poses()[0].pos[0])).toBe(signe)
      expect(poses()[0].meuble.taille[0]).toBe(800)
      await dire('van_annuler')
      expect(poses()).toEqual([])
    }
    expect(await dire('van_annuler')).toContain('rien à annuler')
  })
  it('déplace et redimensionne en gardant le dos contre la paroi', async () => {
    await dire('van_ajouter', { meuble: 'meuble à tiroirs', cote: 'gauche' })
    const dos = () => poses()[0].pos[0] + poses()[0].meuble.taille[2] / 2
    const avant = dos()
    await dire('van_modifier', { meuble: 'tiroirs', profondeur_cm: 35 })
    expect(poses()[0].meuble.taille[2]).toBe(350)
    expect(dos()).toBeCloseTo(avant, 0)
    const z = poses()[0].pos[2]
    await dire('van_deplacer', { meuble: 'tiroirs', direction: 'arriere', distance_cm: 20 })
    expect(poses()[0].pos[2]).toBeCloseTo(z - 200, 0)
    await dire('van_deplacer', { meuble: 'tiroirs', direction: 'droite' })
    expect(poses()[0]).toMatchObject({ rotY: 90 })
    expect(poses()[0].pos[0]).toBeLessThan(0)
  })
  it('signale une taille impossible et un meuble qui ne tient pas', async () => {
    expect(await dire('van_ajouter', { meuble: 'meuble à tiroirs', hauteur_cm: 900 })).toContain('n’est pas possible')
    expect(await dire('van_deplacer', { meuble: 'tiroirs', direction: 'avant', distance_cm: 500 })).toContain('Problème de place')
    expect(await refus('van_modifier', { meuble: 'tiroirs', largeur_cm: 'grand' })).toContain('centimètres')
  })
  it('pose une fenêtre du côté demandé', async () => {
    await dire('van_ajouter', { meuble: 'fenêtre projetable 700 × 510', cote: 'droite' })
    expect(poses()[0].rotY).toBe(270)
  })
  it('comprend les mots courants et propose au lieu de choisir', async () => {
    expect(await dire('van_chercher', { mots: 'frigo' })).toContain('Réfrigérateur')
    expect((await dire('van_chercher', { mots: 'batterie 100 ampères' })).split('\n')).toHaveLength(2)
    expect(await refus('van_ajouter', { meuble: 'batterie' })).toContain('100 Ah')
    expect((await refus('van_ajouter', { meuble: 'piscine' })).length).toBeLessThan(700)
    expect(poses()).toEqual([])
    expect(await dire('van_ajouter', { meuble: 'batterie 100 Ah' })).toContain('« Batterie auxiliaire 100 Ah »')
  })
  it('signale un chevauchement même quand l’autre meuble a été posé avant', async () => {
    await dire('van_ajouter', { meuble: 'meuble à tiroirs', cote: 'gauche' })
    await dire('van_ajouter', { meuble: 'étagère ouverte', cote: 'gauche' })
    const [a, b] = poses(), d = (a.pos[2] - b.pos[2]) / 10
    expect(await dire('van_deplacer', { meuble: 'étagère', direction: d > 0 ? 'avant' : 'arriere', distance_cm: Math.abs(d) })).toContain('se chevauchent')
  })
  it('ouvre un projet par son nom, sans accents, et ne devine pas', async () => {
    expect(await refus('van_ouvrir_projet', { nom: 'bateau' })).toContain('Fourgon d’été')
    await dire('van_ouvrir_projet', { nom: 'fourgon ete' })
    expect(useEtat.getState().projetId).toBe('p2')
  })
  it('demande un projet quand aucun n’est ouvert', async () => {
    useEtat.setState({ projetId: null })
    expect(await dire('van_resume')).toContain('Aucun projet')
    expect(await refus('van_ajouter', { meuble: 'frigo' })).toContain('Aucun projet')
  })
})
