// Dialogue avec le service des comptes (Supabase) : connexion par code, puis lecture et écriture des documents.
import { ecrireJson, lireJson, pont } from '../plateforme'

export interface Session { jeton: string; renouvellement: string; /** Fin de validité du jeton, en ms. */ fin: number; utilisateur: string; email: string }
export interface LigneDistante { id: string; revision: number; supprime: boolean }

export const SERVICE = __COMPTE__.url ? __COMPTE__ : null

type Motif = 'reseau' | 'session' | 'code' | 'attente' | 'email' | 'plein' | 'service'
const PHRASES: Record<Motif, string> = {
  reseau: 'Connexion impossible. Vérifie ta connexion internet, puis réessaie.',
  session: 'Ta connexion a expiré. Reconnecte-toi pour reprendre la synchronisation.',
  code: 'Ce code n’est pas le bon, ou il a expiré. Vérifie-le ou demande un nouveau code.',
  attente: 'Trop de demandes en peu de temps. Attends quelques minutes, puis réessaie.',
  email: 'Le code n’a pas pu être envoyé à cette adresse. Vérifie-la, puis réessaie.',
  plein: 'Un projet n’a pas pu être envoyé : il est trop gros, ou ton compte est plein. Il reste enregistré sur cet appareil.',
  service: 'Le service des comptes ne répond pas bien. Réessaie plus tard.',
}
export class ErreurCompte extends Error {
  constructor(readonly motif: Motif, detail?: unknown) { super(PHRASES[motif], { cause: detail }) }
}
export const expliquer = (e: unknown) => (e instanceof ErreurCompte ? e.message : 'Un problème est survenu. Réessaie plus tard.')

const FICHIER = 'compte.json'
let session: Session | null = null
export const lireSession = async () => (session = await lireJson<Session | null>(FICHIER, null))
async function garderSession(s: Session | null) {
  session = s
  if (s) await ecrireJson(FICHIER, s)
  else await pont.supprimer(FICHIER)
}

async function appeler(chemin: string, o: { methode?: string; corps?: unknown; jeton?: string; prefere?: string } = {}) {
  let r: Response
  try {
    r = await fetch(`${SERVICE!.url}${chemin}`, {
      method: o.methode ?? 'GET', cache: 'no-store', signal: AbortSignal.timeout(30000),
      headers: { apikey: SERVICE!.cle, 'content-type': 'application/json', ...(o.jeton && { authorization: `Bearer ${o.jeton}` }), ...(o.prefere && { prefer: o.prefere }) },
      body: o.corps === undefined ? undefined : JSON.stringify(o.corps),
    })
  } catch (e) { throw new ErreurCompte('reseau', e) }
  const texte = await r.text().catch((e) => { throw new ErreurCompte('reseau', e) })
  let corps: unknown = null
  try { corps = texte ? JSON.parse(texte) : null } catch { if (r.ok) throw new ErreurCompte('service', texte.slice(0, 200)) }
  return { ok: r.ok, statut: r.status, corps }
}
type Reponse = Awaited<ReturnType<typeof appeler>>
const echec = (r: Reponse, motif: Motif = 'service') => new ErreurCompte(r.statut === 429 ? 'attente' : motif, r.corps)

interface Jetons { access_token: string; refresh_token: string; expires_in: number; user: { id: string; email?: string } }
const enSession = (x: unknown): Session => {
  const j = x as Jetons
  if (!j?.access_token || !j.refresh_token || !j.user?.id) throw new ErreurCompte('service', 'jetons absents')
  return { jeton: j.access_token, renouvellement: j.refresh_token, fin: Date.now() + j.expires_in * 1000, utilisateur: j.user.id, email: j.user.email ?? '' }
}

/** Envoie un code à cette adresse. Le compte est créé à la première connexion. */
export async function demanderCode(email: string) {
  const r = await appeler('/auth/v1/otp', { methode: 'POST', corps: { email, create_user: true } })
  if (!r.ok) throw echec(r, r.statut >= 500 ? 'service' : 'email')
}
export async function verifierCode(email: string, code: string): Promise<Session> {
  const r = await appeler('/auth/v1/verify', { methode: 'POST', corps: { type: 'email', email, token: code } })
  if (!r.ok) throw echec(r, r.statut >= 500 ? 'service' : 'code')
  const s = enSession(r.corps)
  await garderSession(s)
  return s
}

// Un jeton de renouvellement ne sert qu'une fois : les appels simultanés partagent le même renouvellement.
let renouvellement: Promise<string> | null = null
const renouveler = () => (renouvellement ??= (async () => {
  const s = session
  if (!s) throw new ErreurCompte('session')
  const r = await appeler('/auth/v1/token?grant_type=refresh_token', { methode: 'POST', corps: { refresh_token: s.renouvellement } })
  // Une déconnexion pendant l'appel reste une déconnexion.
  if (session !== s) throw new ErreurCompte('session')
  if (!r.ok) {
    if (r.statut !== 400 && r.statut !== 401 && r.statut !== 403) throw echec(r)
    await garderSession(null)
    throw new ErreurCompte('session', r.corps)
  }
  const n = enSession(r.corps)
  await garderSession(n)
  return n.jeton
})().finally(() => { renouvellement = null }))

async function demander(chemin: string, o: Omit<Parameters<typeof appeler>[1] & object, 'jeton'> = {}) {
  if (!session) throw new ErreurCompte('session')
  const jeton = session.fin - Date.now() > 60000 ? session.jeton : await renouveler()
  const r = await appeler(chemin, { ...o, jeton })
  return r.statut === 401 ? appeler(chemin, { ...o, jeton: await renouveler() }) : r
}

const DOCS = '/rest/v1/documents'
const PAR_PAGE = 1000
/** Compte au maximum, ou document trop gros (contrainte 23514). */
const estPlein = (c: unknown) => { const e = c as { message?: string; code?: string } | null; return e?.message === 'compte_plein' || e?.code === '23514' }
const refus = (r: Reponse) => echec(r, r.statut === 401 ? 'session' : estPlein(r.corps) ? 'plein' : 'service')

export const depot = {
  async lister(): Promise<LigneDistante[]> {
    const tout: LigneDistante[] = []
    for (;;) {
      const r = await demander(`${DOCS}?select=id,revision,supprime&order=id&limit=${PAR_PAGE}&offset=${tout.length}`)
      if (!r.ok || !Array.isArray(r.corps)) throw refus(r)
      tout.push(...(r.corps as LigneDistante[]))
      if (!r.corps.length || r.corps.length < PAR_PAGE) return tout
    }
  },
  async lire(id: string): Promise<{ revision: number; contenu: string } | null> {
    const r = await demander(`${DOCS}?select=revision,contenu&supprime=is.false&id=eq.${encodeURIComponent(id)}`)
    if (!r.ok || !Array.isArray(r.corps)) throw refus(r)
    return r.corps[0] ?? null
  },
  /** Écrit si le document en est toujours à cette révision (null : il n'existe pas encore). Renvoie la nouvelle révision, ou null s'il a changé entre-temps. */
  async ecrire(id: string, contenu: string | null, revision: number | null): Promise<number | null> {
    const valeurs = { contenu: contenu ?? '', supprime: contenu === null }
    const r = revision === null
      ? await demander(`${DOCS}?select=revision`, { methode: 'POST', corps: { id, ...valeurs }, prefere: 'return=representation' })
      : await demander(`${DOCS}?select=revision&id=eq.${encodeURIComponent(id)}&revision=eq.${revision}`, { methode: 'PATCH', corps: valeurs, prefere: 'return=representation' })
    if (r.statut === 409) return null
    if (!r.ok || !Array.isArray(r.corps)) throw refus(r)
    return (r.corps[0] as { revision: number } | undefined)?.revision ?? null
  },
}
export type Depot = typeof depot

export async function deconnecter() {
  const s = session
  await garderSession(null)
  if (s) await appeler('/auth/v1/logout?scope=local', { methode: 'POST', jeton: s.jeton }).catch(() => {})
}
export async function effacerCompte() {
  const r = await demander('/rest/v1/rpc/supprimer_compte', { methode: 'POST', corps: {} })
  if (!r.ok) throw refus(r)
  await garderSession(null)
}
