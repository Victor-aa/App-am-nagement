// Le compte relié à l'application : ce que l'écran montre, et quand synchroniser.
import { create } from 'zustand'
import { allerAccueil, atelierEnCours, dire, rangerMeubles, recevoirProjet, sauverProjet, separerProjet, supprimerProjet, useEtat, type ProjetRange } from '../etat/etat'
import { passer } from '../modele/partage'
import { nouvelId, type Meuble } from '../modele/types'
import { ecrireJson, lireJson, pont } from '../plateforme'
import { deconnecter, depot, effacerCompte, ErreurCompte, expliquer, lireSession, SERVICE, verifierCode, type Session } from './service'
import { carnetVide, synchroniser, type Appareil, type Carnet, type Codage } from './synchro'

interface EtatCompte { email: string | null; enCours: boolean; /** Dernière synchronisation réussie. */ derniere: number | null; erreur: string | null }
export const useCompte = create<EtatCompte>()(() => ({ email: null, enCours: false, derniere: null, erreur: null }))

const CARNET = 'synchro.json'
let carnet: Carnet | null = null

const enBase64 = (o: Uint8Array) => { let s = ''; for (let i = 0; i < o.length; i += 32768) s += String.fromCharCode(...o.subarray(i, i + 32768)); return btoa(s) }
const codage: Codage = {
  ecrire: async (t) => enBase64(await passer(new TextEncoder().encode(t), new CompressionStream('deflate-raw'))),
  lire: async (t) => new TextDecoder().decode(await passer(Uint8Array.from(atob(t), (c) => c.charCodeAt(0)), new DecompressionStream('deflate-raw'), 5e7)),
}

const genre = (id: string) => [id.slice(0, 6), id.slice(7)] as ['projet' | 'meuble', string]
/** Retirés par la synchronisation elle-même, et non par l'utilisateur. */
const retraits = new Set<string>()

const appareil: Appareil = {
  async lire() {
    await sauverProjet()
    const { projets, meublesPerso } = useEtat.getState()
    return new Map([...projets.map((p) => [`projet/${p.id}`, JSON.stringify(p)] as const), ...meublesPerso.map((m) => [`meuble/${m.id}`, JSON.stringify(m)] as const)])
  },
  relire(cle) {
    const [g, id] = genre(cle), e = useEtat.getState()
    if (g === 'projet' && id === e.projetId && e.modifie) return 'modifié'
    const x = g === 'projet' ? e.projets.find((p) => p.id === id) : e.meublesPerso.find((m) => m.id === id)
    return x && JSON.stringify(x)
  },
  libre: (cle) => { const e = useEtat.getState(); return cle !== `projet/${e.projetId}` || !atelierEnCours(e) },
  verifier(cle, contenu) {
    const [g] = genre(cle), x = JSON.parse(contenu)
    if (g === 'projet' ? !x.projet?.vehicule || !Array.isArray(x.projet.instances) : !Array.isArray(x.pieces)) throw new Error('Contenu inattendu')
  },
  async recevoir(cle, contenu) {
    const [g, id] = genre(cle), x = JSON.parse(contenu) as ProjetRange | Meuble
    if (g === 'projet') {
      const p = x as ProjetRange, ouvert = useEtat.getState().projetId === id
      await recevoirProjet({ ...p, id })
      if (ouvert) dire('Ce projet a été modifié sur un autre appareil : voici sa dernière version.')
    } else {
      const m = { ...(x as Meuble), id }
      await rangerMeubles((l) => (l.some((y) => y.id === id) ? l.map((y) => (y.id === id ? m : y)) : [...l, m]))
    }
  },
  async retirer(cle) {
    const [g, id] = genre(cle)
    retraits.add(cle)
    try {
      if (g === 'meuble') return await rangerMeubles((l) => l.filter((m) => m.id !== id))
      if (useEtat.getState().projetId === id) { await allerAccueil(); dire('Ce projet a été supprimé sur un autre appareil.') }
      await supprimerProjet(id)
    } finally { retraits.delete(cle) }
  },
  async separer(cle) {
    const [g, id] = genre(cle)
    if (g === 'projet') return separerProjet(id)
    await rangerMeubles((l) => l.flatMap((m) => (m.id === id ? [m, { ...m, id: nouvelId('m'), nom: `${m.nom} (autre version)` }] : [m])))
  },
  garder: (c) => (c === carnet ? ecrireJson(CARNET, c) : Promise.resolve()),
}

let marche: Promise<boolean> | null = null
let aRefaire = false
/** Synchronise maintenant. Un appel pendant une synchronisation en demande une autre juste après. Renvoie vrai si tout est à jour. */
export function synchroniserMaintenant(): Promise<boolean> {
  if (marche) { aRefaire = true; return marche }
  const c = carnet
  if (!c) return Promise.resolve(false)
  useCompte.setState({ enCours: true })
  marche = (async () => {
    try {
      do {
        aRefaire = false
        const b = await synchroniser(appareil, depot, codage, c, () => carnet === c)
        if (b.separes) dire('Un projet ou un meuble avait changé sur deux appareils. Les deux versions sont gardées.')
      } while (aRefaire && carnet === c)
      if (carnet !== c) return false
      useCompte.setState({ derniere: Date.now(), erreur: null })
      return true
    } catch (e) {
      if (carnet !== c) return false
      console.warn('Synchronisation interrompue', e)
      if (e instanceof ErreurCompte && e.motif === 'session') { carnet = null; useCompte.setState({ email: null }) }
      useCompte.setState({ erreur: expliquer(e) })
      return false
    } finally { marche = null; useCompte.setState({ enCours: false }) }
  })()
  return marche
}

async function relier(s: Session) {
  const c = await lireJson<Carnet | null>(CARNET, null)
  carnet = c?.utilisateur === s.utilisateur ? c : carnetVide(s.utilisateur)
  useCompte.setState({ email: s.email, erreur: null, derniere: null })
}

export async function seConnecter(email: string, code: string) {
  await relier(await verifierCode(email, code))
  await synchroniserMaintenant()
}

/** Avec `retirer`, les projets et meubles de cet appareil sont enlevés, une fois sûr que le compte les a. */
export async function seDeconnecter(retirer: boolean) {
  if (retirer) {
    if (atelierEnCours(useEtat.getState())) throw new Error('Termine ou abandonne d’abord le meuble en cours dans l’atelier.')
    if (useEtat.getState().projetId) await allerAccueil()
    if (!(await synchroniserMaintenant())) throw new Error('Tes projets n’ont pas tous pu être envoyés dans ton compte. Rien n’a été retiré de cet appareil.')
  }
  await attendre()
  if (retirer) {
    for (const cle of (await appareil.lire()).keys()) await appareil.retirer(cle)
    await pont.supprimer(CARNET)
  }
  await deconnecter()
  useCompte.setState({ email: null, erreur: null, derniere: null })
}
/** Supprime le compte et ce qu'il garde en ligne. Les projets restent sur cet appareil. */
export async function supprimerCompte() {
  await effacerCompte()
  await attendre()
  await pont.supprimer(CARNET)
  useCompte.setState({ email: null, erreur: null, derniere: null })
}
/** Arrête la synchronisation, et laisse finir l'écriture en cours. */
async function attendre() { carnet = null; await marche }

const PAUSE = 4000, RYTHME = 120000
/** Reprend la connexion gardée, puis synchronise après chaque changement, au retour sur la page et toutes les deux minutes. */
export function brancherCompte(): () => void {
  if (!SERVICE) return () => {}
  const arret = new AbortController(), { signal } = arret
  let t: ReturnType<typeof setTimeout> | undefined
  const bientot = (delai: number) => { clearTimeout(t); t = setTimeout(() => void synchroniserMaintenant(), delai) }
  const visible = () => { if (!document.hidden) bientot(300) }
  void lireSession().then(async (s) => { if (s && !signal.aborted) { await relier(s); void synchroniserMaintenant() } }).catch((e) => console.error('Compte illisible', e))
  const oublier = useEtat.subscribe((e, avant) => {
    if (!carnet || (e.projets === avant.projets && e.meublesPerso === avant.meublesPerso)) return
    const c = carnet, restent = new Set([...e.projets.map((p) => `projet/${p.id}`), ...e.meublesPerso.map((m) => `meuble/${m.id}`)])
    const partis = [...avant.projets.map((p) => `projet/${p.id}`), ...avant.meublesPerso.map((m) => `meuble/${m.id}`)]
      .filter((cle) => !restent.has(cle) && !retraits.has(cle) && !c.supprimes.includes(cle))
    if (partis.length) { c.supprimes.push(...partis); void appareil.garder(c).catch((x) => console.error(x)) }
    bientot(PAUSE)
  })
  document.addEventListener('visibilitychange', visible, { signal })
  addEventListener('online', visible, { signal })
  const rythme = setInterval(() => { if (!document.hidden) void synchroniserMaintenant() }, RYTHME)
  return () => { arret.abort(); oublier(); clearTimeout(t); clearInterval(rythme); carnet = null }
}
